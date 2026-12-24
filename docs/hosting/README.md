# 本番 smalruby.app の配信（GitHub Pages → S3 + CloudFront）

> **🆕 Smalruby 独自** — 本番のエディタ（`https://smalruby.app/`）をどこから、どう配信するか。GitHub Pages から AWS の S3 + CloudFront へ移した計画と手順。
>
> **いまの状態**: 段 11 まで済んだ。本番は S3 + CloudFront だけから配信し、CI は GitHub Pages へ出さない。`smalruby/smalruby.app` の Pages は無効にした（リポジトリ・組織の Verified domain・`_github-pages-challenge-smalruby` の TXT は残す）。

この文書は「移す前の構成」「移した後の構成」「切り替えと戻し方」「キャッシュと PWA」「費用」「人間がやる作業」をまとめた設計書。進め方の単位（sub-issue）は親 Issue #1931 にある。配信基盤の CDK の細かい作りは [`docs/infra/smalruby-web-hosting.md`](../infra/smalruby-web-hosting.md)。

## なぜ移すか

- GitHub Pages への依存をなくす。ビルドしたものを S3 に置くだけにする（別リポジトリへの push や `.nojekyll` / `CNAME` の管理が要らなくなる）。
- アクセスログの記録や、必要になったときのフィルタリング（WAF）ができる。
- キャッシュの長さやヘッダを自分たちで決められ、配信の規模もこちらで調整できる。

ブランチプレビュー（`https://preview.smalruby.app/<slug>/`）は先に S3 + CloudFront へ移してあり、本番はその仕組みを土台にする。

## いまの配信（移す前）

```
ブラウザ ── https://smalruby.app/ ──▶ お名前.com の DNS（01〜04.dnsv.jp）
                                       │  smalruby.app  A ×4 → 185.199.108〜111.153
                                       ▼
                                   GitHub Pages（リポジトリ smalruby/smalruby.app）
```

| 項目 | いまの値 |
|---|---|
| レジストラ / DNS | どちらもお名前.com。ネームサーバーは `01〜04.dnsv.jp` |
| 配信 | GitHub Pages。`.github/workflows/ci-cd.yml` の `build-and-deploy` が、develop への push のたびに `packages/scratch-gui/dist` を外部リポジトリ `smalruby/smalruby.app` へ push する（`cname: smalruby.app`）。続けて管理 SPA（`packages/admin/build`）を `admin/` に置く |
| 証明書 | GitHub Pages が Let's Encrypt で自動発行（CAA で `letsencrypt.org` を許可している） |
| キャッシュ | GitHub Pages の既定（全ファイル `Cache-Control: max-age=600`）。自分たちでは変えられない |
| `api.smalruby.app` | お名前.com から Route 53 のゾーンへ NS で委任済み（API 群のカスタムドメイン） |
| `preview.smalruby.app` | お名前.com から Route 53 のゾーンへ NS で委任済み（ブランチプレビュー） |

## 移した後の構成

```
ブラウザ ── https://smalruby.app/ ──▶ Route 53（smalruby.app のゾーン）
                                       │  smalruby.app  A / AAAA（ALIAS）→ CloudFront
                                       ▼
                                   CloudFront ──(OAC)──▶ S3（非公開・バージョニングあり）
                                       │  viewer-request: /  → /index.html、/admin → /admin/（拡張子の無い URL は /<path>/ へ 301）
                                       │                  /gui.<hash>.js → .br / .gz（Accept-Encoding による）
                                       │  証明書: ACM（us-east-1・DNS 検証）
                                       └─ viewer-response: HSTS / nosniff、圧縮版に Vary: Accept-Encoding
```

| 項目 | 移した後 |
|---|---|
| レジストラ | お名前.com のまま（Route 53 Domains への移管は別の Issue #1346 で、2027-04 に行う） |
| DNS | Route 53 の `smalruby.app` のゾーン（`infra/smalruby-web-hosting` の prod ステージ・`RETAIN`）。お名前.com のネームサーバーの設定を Route 53 の 4 本に変える |
| 配信 | S3 + CloudFront（`infra/smalruby-web-hosting` の prod ステージ）。CI がビルドを S3 に置く |
| 証明書 | ACM（us-east-1）。Route 53 のゾーンで DNS 検証する |
| `api.` / `preview.` | `smalruby.app` のゾーンへまとめ、委任と子のゾーンを消した（段 12）。レコードは全部 `smalruby.app` のゾーンにある |

prod ステージのリソースは、`infra/smalruby-web-hosting/lib/web-hosting-stack.ts` の `createSiteDelivery()` にある。最初は独自ドメインも DNS も付けず、CloudFront の既定のドメイン（`*.cloudfront.net`）でしか見えない形で作った。段 7 で `smalruby.app` の証明書と代替ドメインを付けるが、apex の A が GitHub Pages を向いている間は利用者のリクエストが CloudFront に来ないので、いまの本番には何も起きない。

## 証明書と代替ドメイン（段 7）

ネームサーバーが Route 53 に変わった（段 6）あとに、prod の CloudFront へ次を足す。

| もの | 値 |
|---|---|
| ACM 証明書 | `smalruby.app`（SAN なし）。CloudFront 用なので us-east-1。`DnsValidatedCertificate` で作り、段 2 のゾーンで DNS 検証する（スタックは分けない。プレビューと同じ形） |
| 代替ドメイン | `smalruby.app` だけ。`www.smalruby.app` は今は無いので足さない（要るなら別に決める） |
| TLS | 1.2 以上（`TLSv1.2_2021`）・SNI |

- 段 6 の前に足すと、公開 DNS から検証の CNAME が引けず、デプロイが証明書を待ち続けて失敗する。
- ディストリビューションへの設定の追加なので、**置き換え（replacement）にはならない**。`cdk diff` は証明書のカスタムリソース（と Lambda・ロール）の追加と、`SiteDistribution` の `Aliases` / `ViewerCertificate` の追加だけになる。追加だけの差分なので、develop へのマージで `Deploy Infra` が prod に出す。
- apex の A は GitHub Pages のまま変えない（段 9）。代替ドメインを付けても、DNS が CloudFront を向くまで利用者のリクエストは来ない。
- 出したあとに確かめること: Output `SiteCertificateArn` の証明書が `ISSUED`（`aws acm describe-certificate --region us-east-1 --certificate-arn <値>`）、`curl -sI --resolve smalruby.app:443:<CloudFront の IP> https://smalruby.app/` が CloudFront から返る。

### GitHub Pages から引き継ぐもの

| もの | どうするか |
|---|---|
| `index.html` やハッシュ付きのアセット | CI が `dist` をそのまま S3 に置く（GitHub Pages と同じ中身） |
| `/admin/`（管理 SPA） | CI が `admin/` に置く。本体の片付け（下の「前のビルドのファイルを残す」）で消えないよう、本体の片付けでは `admin/` を除く |
| `/.well-known/microsoft-identity-association.json` | `packages/scratch-gui/legal/.well-known/` からビルドに入る。ドットで始まるディレクトリも同期の対象にする（Microsoft のパブリッシャー検証に要る） |
| `/privacy-policy.html`・`/privacy-policy-en.html`・`/privacy-policy-kids.html`・`/terms-of-service.html`（法的な文書） | `packages/scratch-gui/legal/` からビルドに入る。プライバシーポリシーは日本語が正文で、英語版（参考訳）と子ども向けのやさしい説明（ひらがな）を並べて置く。保存期間などを変えたら 3 つとも直す |
| `/auth-redirect.html`（Microsoft ログインの戻り先） | ビルドに入っている。オリジンが同じなので Microsoft / Google の設定は変えない |
| `/about.html` などの静的ページ | ビルドに入っている。拡張子付きの URL はそのまま返す。`/about` のように拡張子を省いた URL は開けない（`/about/` へ 301 したあと 404 ページになる。下の「拡張子の無い URL」） |
| `/404.html`（存在しないファイルのページ） | ビルドに入っている（`packages/scratch-gui/pages/404.html`）。CloudFront のエラー応答が中身に使う（下の「存在しないファイル」） |
| HSTS ヘッダ | CloudFront の viewer-response 関数で付ける（定額プランは応答ヘッダポリシーを使えないため。`.app` は HSTS preload 済みなので、ブラウザはもともと HTTPS でしか来ない） |
| `CNAME` / `.nojekyll` | GitHub Pages 専用なので S3 には要らない |

### 拡張子の無い URL

本番の viewer-request 関数は、どのディレクトリに `index.html` があるかの一覧を持たずに、URL の形だけで決める。

| URL | 返すもの |
|---|---|
| `/`、`/admin/` のように末尾が `/` | `.../index.html` |
| `/x.js`、`/about.html` のように最後の部分に拡張子がある | そのまま |
| `/admin`、`/about`、`/assignments/LICENSE` のように最後の部分に拡張子が無い | `/<path>/` へ 301（クエリ文字列は保つ） |
| `/ja.html`（前の配信の日本語の入口。ルートのものだけ） | `/` へ 301（クエリ文字列は保つ） |

`/admin` → `/admin/` は管理 SPA のために要る（相対パスでアセットを読むので、`/` 無しのままだと 1 階層上を見てしまう）。一方、`/about` は `/about/` → `/about/index.html` を探して 404 ページになる。**拡張子の無いページの URL は使えない**ので、サイト内のリンクは `about.html` のように `.html` 付きで書く（GitHub Pages は `/about` に `about.html` を返していたが、CloudFront Functions からは S3 にファイルがあるかを問い合わせられず、そうするには `index.html` を持つディレクトリの一覧を関数に持つ必要があるため、持たないことにした）。`/assignments/LICENSE` のような拡張子の無いファイルも URL では開けない（サイトからはリンクしていない）。

`/ja.html` は、前の配信のころの URL を学校の端末のブックマークなどで使い続けていて 404 になっていたので `/` へ転送する（前の配信で言語の入口はこれだけで、`en.html` などは無かった）。Location は同じホストの `/` にする。

規則はプレビュー（`preview.smalruby.app/<slug>/`）と同じなので、関数のコードは同じファイル（`lib/functions/preview-viewer-request.js`）を使う。関数のリソースは本番とプレビューで別にする（定額プランの配信には、ほかの配信に付いている CloudFront Functions を付けられない）。

### 存在しないファイル

存在しないファイルは S3 が 403 を返す（OAC では一覧を見せないため。GitHub Pages は GitHub の 404 ページを返す）。これを 404 にするため、ビルドに 404 ページ `404.html` を入れてある（`packages/scratch-gui/pages/404.html`。ほかのページと同じく `pages/` からトップレベルにコピーされ、CI がハッシュ無しの規則で `Cache-Control: max-age=0, s-maxage=60` を付けて S3 に置く）。CDK からは置かない（CI の片付けで、ビルドに無いハッシュの無いファイルは消える）。配信には CloudFront のカスタムエラー応答で、オリジンの 403 / 404 を応答コード 404・ページ `/404.html` にする。エラー応答のページが 403 にならないよう、**404 ページが本番に出てから（`https://smalruby.app/404.html` が 200 になってから）エラー応答を足す**。404 ページはどの階層の URL（`/a/b/c` など）にも返るので、中のアセットとリンクは `/` から始まる絶対パスで書く（相対パスにしない）。検索に載らないよう `noindex` を付けている。SPA は `/` の `index.html` だけでパスのルーティングを持たず、管理 SPA はハッシュのルーティングなので、403 を 404 に変えても壊れない。

## 進める順番

**同時に 2 つ以上を動かさない**。DNS・証明書・向き先を 1 つずつ変え、それぞれ確かめてから次へ進む。

| 段 | 内容 | 担当 | 本番への影響 |
|---|---|---|---|
| 1 | 🧱 prod に S3 / CloudFront / CI 用ロールを作る（独自ドメインなし） | AI | なし（誰も見ない） |
| 2 | 🧱 prod に `smalruby.app` のパブリックホストゾーンを作り、お名前.com のレコードを写す（`RETAIN`） | AI | なし（ネームサーバーを変えるまで誰も見ない） |
| 3 | お名前.com と Route 53 の両方に直接問い合わせて、全レコードが一致することを照合するスクリプト | AI | なし |
| 4 | CI: `build-and-deploy` で、GitHub Pages と並べて S3 にも置く | 人間（`.github/workflows/` は Bot で push できない） | なし |
| 5 | 🧱 CloudFront のアクセスログを残す | AI | なし |
| 6 | 夜間にお名前.com のネームサーバーを Route 53 の 4 本へ変える | 人間 | DNS の応答元が変わる（中身は同じ） |
| 7 | 🧱 `smalruby.app` の証明書（us-east-1）と CloudFront の代替ドメインを付ける | AI | なし（apex はまだ GitHub Pages） |
| 8 | S3 / CloudFront の中身と GitHub Pages の中身を照合するスクリプト | AI | なし |
| 9 | 🧱 apex の A / AAAA を CloudFront の ALIAS に変える PR を作る | AI | マージした時点で切り替わる |
| 10 | 夜間に 9 の PR をマージして切り替え、確かめる（だめなら戻す） | 人間 | 本番の配信元が変わる |
| 11 | 2 週間ほど様子を見てから GitHub Pages を止める | 人間 | なし |
| 12 | 🧱 `api.` と `preview.` のゾーンを `smalruby.app` にまとめる（さらに分けて進める） | AI + 人間 | 慎重に 1 スタックずつ |

🧱 は infra の変更（後方互換・develop 宛て・PR は `Refs`）。develop へマージすると `Deploy Infra` が stg → prod に出す（`.claude/rules/infra/development.md`）。**削除・置き換えを含む差分は自動では出ず、人間が承認つきの手動起動で出す**（`docs/infra-deploy/README.md` の「削除・置き換えを人間の承認で出す」）。9 はレコードの値を変える更新（置き換えではない）なので、マージした時点で prod に出る。そのため 9 の PR は人間が夜間にマージする。

### 段 12 のゾーンのまとめ方（二重に書く）

`api.smalruby.app` の下の API（rubytee-relay・classroom・bug-report・admin・mesh-v2 など）は、まず**子のゾーンと親のゾーンの両方に**同じレコードを書く。

1. 各スタックが、子のゾーンの ALIAS に加えて、親のゾーン `smalruby.app` にも同じ名前の ALIAS と、証明書の検証 CNAME を書く（共有の部品。いまは `infra/shared/zone-records.ts`）。親に `api.smalruby.app` の委任の NS があるあいだは、親に置いた `x.api.smalruby.app` のレコードは応答されない（委任が勝つ）ので、見えない変更になる。
2. 検証 CNAME も写すのは、子のゾーンをやめて証明書を親で検証し直すとき、同じ値で通るようにするため。CloudFormation は検証レコードの名前と値を返さないので、ACM の DescribeCertificate をカスタムリソースで読んで書く。mesh-v2（AppSync）の証明書は us-east-1 にあるので、そのリージョンで読む（部品の `certificateRegion`）。
3. 全部のスタックがそろったら、委任の NS を消して親のレコードに応答を引き継ぎ、子のゾーンを消す（削除を含むので別の段・人間が承認つきの手動起動で出す）。
4. 委任を消したあと、API 系のスタック（rubytee-relay・classroom・bug-report・admin・mesh-v2・smalruby-api）を `smalruby.app` のゾーンだけにする（下の「スタックを `smalruby.app` のゾーンだけにする」）。そのあとで子のゾーンを消す。

#### スタックを `smalruby.app` のゾーンだけにする

- ドメイン名の土台は `API_BASE_DOMAIN`（既定 `api.smalruby.app`）、レコードを書くゾーンは `ROUTE53_ZONE_NAME`（既定 `smalruby.app`）。ドメイン名とゾーン名を別に決める。古い `ROUTE53_PARENT_ZONE_NAME` / `ROUTE53_EXTRA_ZONE_NAME` はもう読まない（`.env.<stage>` に残っていても害は無い。消してよい）。studuino-hex は smalruby-api のドメインに mapping を足すだけなので、`API_BASE_DOMAIN` だけを読む。
- 1 で親に書いた ALIAS と検証 CNAME を**本線にする**。コンストラクトの id を `ExtraZoneRecords` のまま残し、論理 ID を引き継ぐ。id を変えると、CloudFormation が同じ名前のレコードを新しく作ろうとして「already exists」で落ちる。検証 CNAME を消すと、証明書の更新が通らなくなる。
- 証明書は `smalruby.app` のゾーンで検証し直す。検証の `HostedZoneId` が変わるので**証明書は置き換え**になる。新しい証明書の検証 CNAME は、同じドメインなので名前も値も前と同じで、親のゾーンにもうある（ACM は UPSERT する）。カスタムドメイン（`AWS::ApiGatewayV2::DomainName`）は、証明書の ARN の更新だけで済む（置き換えにならない）。
- **mesh-v2 だけは証明書を変えない**。AppSync の `AWS::AppSync::DomainName` は証明書の ARN を変えると置き換えになり、同じ名前なので作り直せずに落ちる。そのため prod・stg の証明書（us-east-1）は CDK の外で持ち、スタックは ARN で読みこむ（`lib/mesh-v2-stack.ts` の `EXISTING_CERTIFICATE_ARNS`）。更新の検証は、1 で親に書いた検証 CNAME で通る。
  - 作ったときのカスタムリソース（`DnsValidatedCertificate`）は、子のゾーンの ID を持っていたので外した。外す前に RemovalPolicy RETAIN を出し、カスタムリソースを消しても証明書が消えないようにしてから、ARN で読みこむ形に替えた（2 回のデプロイ。AppSync には触れないので、メッシュは止まらない）。
  - 新しい stage のドメインは、スタックが `smalruby.app` のゾーンで検証する証明書を作る。
- 子のゾーンの ALIAS（`ApiAliasRecord`）は消える。委任はもう無いので、応答には影響しない。

**`cdk diff` に出るもの**（スタックごと。これ以外が出たら止める）:

- `[-] AWS::Route53::RecordSet ApiAliasRecord`（子のゾーンの ALIAS の削除）
- `AWS::CertificateManager::Certificate ApiCertificate` の置き換え（mesh-v2 には出ない）
- `AWS::ApiGatewayV2::DomainName` の証明書 ARN の更新（mesh-v2 には出ない。`AWS::AppSync::DomainName` が出たら止める）
- `Custom::AWS`（`CertificateValidationLookup`）の更新（読む証明書の ARN が変わる。mesh-v2 には出ない）
- `ExtraZoneRecords` の `ApiAliasRecord` と `CertificateValidationRecord` は**変わらない**こと

**出し方**（削除・置き換えを含むので `Deploy Infra` は prod で止まる。人間が承認つきの手動起動で出す）:

1. stg は develop へのマージで `Deploy Infra` が出す（stg は削除・置き換えでも止まらない）。出たら、各スタックのカスタムドメインに `curl -sI` して応答があること、`aws acm list-certificates` で新しい証明書が `ISSUED` で `InUse` なことを確かめる。
2. prod は **21:00〜翌 7:00** に、**1 スタックずつ** `Deploy Infra` を手で起動する（`projects=<1 つ>`・`allow_risky_prod=true`）。要約の `cdk diff` が上の差分だけなことを確かめてから Environment `prod-risky` を承認する（`docs/infra-deploy/README.md` の「削除・置き換えを人間の承認で出す」）。
3. 1 スタック出すたびに、そのカスタムドメインが応答すること（mesh-v2 は `dig graphql.api.smalruby.app A +short` と、エディタでメッシュにつながること）を確かめてから次へ進む。
4. 古い証明書は、置き換えの最後の片付けで消える。API Gateway が古い証明書を手放す前だと「in use」で消せないことがある。片付けの失敗ではスタックは戻らず `UPDATE_COMPLETE` になるので、少し待ってから `aws acm list-certificates` で `InUse` でない古い証明書を確かめ、ACM から手で消す。
5. smalruby-api の prod（`api.smalruby.app`）は import しているので、CDK はレコードも証明書も持たない。差分は出ない。
6. 新しく立てるスタック（新しい stage）では、ACM が先に検証 CNAME を作るので、`ROUTE53_MANAGE_VALIDATION_RECORD=false` にする（スタックで持とうとすると「already exists」で落ちる）。

#### `api.smalruby.app` そのもの（smalruby-api の prod）

smalruby-api は stg（`stg.api.smalruby.app`）だけを上の 1 のとおり親にも書く。prod の `api.smalruby.app` は親に書かない。

- `api.smalruby.app` は委任の名前そのもの。親の `smalruby.app` のゾーンに同じ名前の NS（委任）があるあいだは、同じ名前の A を作れない（Route 53 が NS と並べることを拒む）。
- prod のカスタムドメイン・証明書・子のゾーンの A は CDK の外にある（スタックは import しているだけ・`.claude/rules/infra/smalruby-api.md`）。
- 親の `api` の A（ALIAS）も、これまでどおり **CDK の外**で持つ。CDK に持たせると、委任を消す段の自動デプロイの順番（NS を消してから A を作る）に縛られ、そのあいだ `api.smalruby.app` が引けなくなる。

そのため、**委任を消す段**で次を人間が行う（3 の段の手順に入れる）。

1. 先に、子のゾーンにある prod の証明書の検証 CNAME（`_<…>.api.smalruby.app`。CDK の外で作ったもの）を親のゾーンへ写す。委任の下の名前なので、委任があるあいだも作れる（見えない変更）。`zone-merge-check.mjs` が写し漏れを出す。
2. 親のゾーンで、**1 つの変更バッチ**（`aws route53 change-resource-record-sets`）として「`api.smalruby.app` の NS を DELETE」と「`api.smalruby.app` の A（ALIAS。向き先は子のゾーンの A と同じ API Gateway のリージョンのドメイン。`.env.prod` の `IMPORTED_REGIONAL_DOMAIN_NAME` / `IMPORTED_REGIONAL_HOSTED_ZONE_ID`）を CREATE」を出す。変更バッチは全部が通るか全部が通らないかなので、A の無い時間ができない。
3. `dig @<smalruby.app の NS> api.smalruby.app A` で ALIAS の IP が返ること、`curl -sI https://api.smalruby.app/mesh-domain` が 200 を返すことを確かめる。

`preview.smalruby.app` も同じ流れにする。2 の変更バッチを `preview.smalruby.app` の NS の DELETE と A / AAAA（ALIAS。向き先は子のゾーンの頂点の A / AAAA と同じ CloudFront）の CREATE で出し、3 は `dig @<smalruby.app の NS> preview.smalruby.app A` と、プレビューの URL が開くことで確かめる（証明書の検証 CNAME は #2879 で親に置いてある）。委任の NS は CDK で `RemovalPolicy.RETAIN` にしてあるので、手で消したあとで `SITE_DELEGATIONS` から外しても、CloudFormation は管理から外すだけで消しに行かない（`docs/infra/smalruby-web-hosting.md`）。

`zone-merge-check.mjs` は子の頂点の A（`api.smalruby.app` の A、`preview.smalruby.app` の A / AAAA）も親と比べる。そのため、**委任の NS を消す前**の 1 回目は、`api.smalruby.app` の A と `preview.smalruby.app` の A / AAAA の `MISSING` の 3 件が必ず出る（親では NS と並べられないため）。1 回目はこの 3 件だけが出ることを確かめてから 2 の変更バッチを出し、**子のゾーンを消す前**の 2 回目は、何も出ずに終了コード 0 になることを確かめる。

#### `preview.smalruby.app` の子のゾーンをやめる段（#2883）

web-hosting の stg のスタックから子のゾーン `PreviewHostedZone` を外し、プレビューの証明書を親のゾーンで検証し直す。

`Deploy Infra` が削除・置き換えで止まるのは prod だけで、**stg は止まらない**。この変更は stg のスタックだけを変える（prod のテンプレートは変わらない）ので、develop へのマージ（または PR の `deploy-stg` ラベル）でそのまま stg に出る。そのため 1 と 2 は**マージの前**（`deploy-stg` ラベルを付ける前）に人間が行う。

1. **マージの前に** `zone-merge-check.mjs` の 2 回目を走らせ、何も出ないことを確かめる。出したあとは、子のゾーンの中の A / AAAA を CloudFormation が消すので、照合が意味を持たなくなる。
2. **マージの前に** ホスト用の clone で PR のブランチを取り、`cdk diff --context stage=stg` で、消えるのが `PreviewHostedZone`（RETAIN なので管理から外れるだけ）と子のゾーンの中の `PreviewAliasA` / `PreviewAliasAAAA` だけであること、`PreviewCertificate` のカスタムリソースの `HostedZoneId` が `smalruby.app` のゾーンに変わることを確かめる。マージすると `Deploy Infra` が stg に出す。証明書は新しく発行され、配信の証明書が差し替わり、古い証明書は消える。
3. 出たら、`curl -sI https://preview.smalruby.app/develop/` が 200 を返し、証明書が新しいもの（`openssl s_client -connect preview.smalruby.app:443 -servername preview.smalruby.app` の発行日）になったことを確かめる。
4. 残ったゾーン `preview.smalruby.app` は、NS / SOA 以外のレコードを消してからゾーンを消す（Route 53 のコンソールか `aws route53 delete-hosted-zone`）。

`preview.smalruby.app` の A / AAAA は、これからも **CDK の外**に置く（`docs/infra/smalruby-web-hosting.md` の「DNS」）。

## DNS の切り替え（段 6）

### 前提

- 段 2 のゾーンに、お名前.com のレコードがすべて写っている。写すのは次のもの（お名前.com から改めてエクスポートし、差分を確かめる）:
  - `smalruby.app` A ×4（GitHub Pages。Route 53 では TTL を 300 にしておく。戻しやすくするため）
  - `smalruby.app` TXT（`google-site-verification=...`。Search Console の所有確認）
  - `_github-pages-challenge-smalruby.smalruby.app` TXT（GitHub の組織のドメイン検証。**消さない**。`docs/security/github-pages-subdomain-takeover.md` の Layer 1）
  - `smalruby.app` CAA ×6（amazon.com / amazonaws.com / amazontrust.com / awstrust.com / letsencrypt.org / issuewild `;`）
  - `api.smalruby.app` NS ×4、`preview.smalruby.app` NS ×4（委任をそのまま写す）
  - `everdiary.smalruby.app` A は使っていないので写さない（人間が確かめ、お名前.com からも消した）
- 段 3 のスクリプトで、両方のネームサーバーの応答が一致している（照合はホストか GitHub Actions で行う。コンテナからは任意の DNS サーバーへ問い合わせられない）。
- DNSSEC は無効のまま（有効なら先に外す）。

### 手順

1. **前日**: お名前.com 側の各レコードの TTL を 300 に下げる（戻すときに早く効くように）。
2. **当日 21:00 以降**: お名前.com のドメインプロテクションを解除する（承認メール）。
3. お名前.com で `smalruby.app` のネームサーバーを、段 2 の Output の 4 本に変える。
4. ドメインプロテクションを元に戻す。
5. `dig NS smalruby.app @<TLD のネームサーバー>` で新しい 4 本が返ること、`https://smalruby.app/` と API（`api.smalruby.app` 配下）とプレビューが開けることを確かめる。

### 戻し方

- ネームサーバーを `01〜04.dnsv.jp` に戻すだけ。**お名前.com のレコードは、レジストラを移すまで消さない**（両方に書いておく決まり）。
- 切り替えから 2 日ほどは、キャッシュによって古いネームサーバーと新しいネームサーバーの両方が使われる。この間はどちらのゾーンのレコードも変えない。

## apex の向き先の切り替え（段 9・10）

### 前提

- 段 6 から 2 日以上たち、Route 53 だけが使われている。
- 段 7 の証明書が発行済みで、CloudFront に `smalruby.app` が代替ドメインとして付いている。
- 段 4 の並行デプロイで、S3 と GitHub Pages に**同じコミットのビルド**が置かれている。段 8 のスクリプトで中身が一致している。
- CloudFront のドメインを `Host` 付きで叩いて、本番として動くことを確かめてある（例: `curl -sI --resolve smalruby.app:443:<CloudFront の IP> https://smalruby.app/`）。

### 手順

1. **当日 21:00 以降**に、人間が段 9 の PR をマージする。`Deploy Infra` が prod に出し、apex の A が CloudFront の ALIAS に変わり、AAAA の ALIAS が足される。
2. 切り替えの前後 1 時間は develop へマージしない（並行デプロイで両方に同じビルドがある状態を保つ）。
3. 確かめること: `dig A smalruby.app` が CloudFront の IP、`curl -sI https://smalruby.app/` に `x-cache` / `via: ... cloudfront` が付く、エディタが開く、ログイン（Google / Microsoft）、作品の保存と読み込み、メッシュ、管理画面 `/admin/`、`/.well-known/microsoft-identity-association.json` が JSON で返る。
4. 翌朝（授業の前）にもう一度確かめる。

### 戻し方

- **急ぐとき**: Route 53 のコンソールで apex の A を GitHub Pages の 4 つの IP に戻し、AAAA を消す（TTL 300 なので数分で効く）。落ち着いたら段 9 の PR を revert して、CDK とコンソールの差をなくす。
- **急がないとき**: 段 9 の PR を revert してマージする（`Deploy Infra` が prod に出す）。
- 段 11 で GitHub Pages を止めたので、DNS を戻すだけでは配信が戻らない。戻すには、`smalruby/smalruby.app` の Pages を有効にし、`build-and-deploy` に GitHub Pages への配置を足し直す必要がある。

### 戻れなくなる点

お名前.com のゾーンには ALIAS が書けないので、apex は GitHub Pages を向いたまま残る。段 11 で GitHub Pages を止めたあとは、ネームサーバーをお名前.com に戻すと本番が見えなくなる。GitHub Pages を止めるのは、Route 53 と CloudFront で十分に動いたと分かってからにする。

## `api.` と `preview.` のゾーンをまとめる（段 12）

`api.smalruby.app` と `preview.smalruby.app` のレコードを `smalruby.app` のゾーンに作り直したあと、委任の NS と子のゾーンを消す。消す前に、子のゾーンのレコードが全部親のゾーンにあることを `scripts/hosting/zone-merge-check.mjs` で確かめる（CDK の外で手で作ったレコードも拾う）。

```bash
# 何も出ずに終了コード 0 なら、子のレコードは全部親にある
node scripts/hosting/zone-merge-check.mjs --parent smalruby.app \
  --child api.smalruby.app --child preview.smalruby.app --profile admin
```

- 走らせるのは、**委任の NS を消す前**と、**子のゾーンを消す前**の 2 回。どちらも、何も出ずに終了コード 0 になってから消す。ただし委任の NS を消す前の 1 回目は、子の頂点の `api.smalruby.app` の A と `preview.smalruby.app` の A / AAAA の `MISSING` だけは出てよい（親では委任の NS と並べられず、NS の削除と同じ変更バッチで作るため。段 12 の「`api.smalruby.app` そのもの」）。
- 読むだけ（`aws route53 list-hosted-zones-by-name` と `list-resource-record-sets`）。ホストで走らせる（`aws sso login` が要る。コンテナでは AWS にログインしない）。
- 比べ方・出力・終了コードは [`verify-scripts.md`](verify-scripts.md) の「ゾーンをまとめる前の照合」。

## 本番へ出す時間

`CI/CD` の `build-and-deploy` は、本番（S3）へ上げる直前に `scripts/release-gate.mjs --window` で時刻を見て、
授業の時間（repo の Variables の `CLASS_HOURS`。既定 `mon-fri 08:00-17:00`・日本時間）には上げない
（`docs/adr/0011-deploy-to-production-outside-class-hours.ja.md`）。

- 授業の時間に develop へマージしたとき: ビルドだけして、ジョブの要約に「マージしたが、まだ出していない」と書く。
- 定期実行（`release-gate` のジョブ。1 時間に 4 回頼むが、GitHub が間引くので数時間あくことがある）: 授業の時間の外なら、本番の `version.json` の `commitId` と develop の最新の差を
  `release-gate.mjs` で分け、エディタが変わる変更があるときだけ develop の最新をビルドして出す。無ければ何もしない。
  先に `scripts/release-gate.test.mjs` を流すので、このテストはエディタのファイルに頼らない（落ちると定期実行が毎回止まり、本番へ出なくなる）。
  テストが落ちたとき・`--window` が失敗したとき・出力を読めないとき（空・JSON でない・値が無い・形が違う）・変更を分けられないときは、出す側に倒さずに段を失敗で終え、
  ログ（落ちたテストの名前と出力の末尾）・`::error`・ジョブの要約（「本番へ出す時間（定期実行）」）に
  「定期実行の判定を止めた。… 本番は develop より古いままかもしれない」と理由を出す。定期実行の run が赤くなっていたら、この要約を見る。
  `build-and-deploy` の「授業の時間の確認」も、`--window` が失敗したとき・出力を読めない（空を含む）ときは、本番へ出さずに `::error` に理由を出して失敗で終える。
  エディタの `class-hours.js` と比べるテストは `scripts/release-gate-editor.test.mjs` に分け、PR の lint（`test:ci-scripts`）だけで流す。
- 急ぐとき: 人間が `CI/CD` を develop で手動起動し、`deploy_during_class_hours` を付けると、授業の時間でも出す。
- お昼の休みには出さない。
- マージしたのにまだ出ていないかは、develop への push の run の要約（「本番へ出す時間」）か、本番の
  `https://smalruby.app/version.json` の `commitId` と develop の最新を比べて見分ける（`.claude/rules/merge-and-release.md` の
  「マージしたのに、まだ出ていないとき」）。

## キャッシュ

本番（`build-and-deploy`）とブランチのプレビュー（`preview-deploy`）は、どちらも **`scripts/cache-policy.mjs`** でビルドを分けて置く（判定はこのファイルの 1 か所だけ。テストは `scripts/cache-policy.test.mjs`）。

| ファイル | `Cache-Control` | 理由 |
|---|---|---|
| ファイル名にハッシュが付いたもの（`/\.[0-9a-f]{8,}\./`。`gui.<hash>.js`、`static/assets/*.<hash>.*` など） | `public, max-age=31536000, immutable` | 中身が変わると名前が変わる |
| monaco（`static/monaco/<版>/**`） | `public, max-age=31536000, immutable` | ディレクトリに monaco-editor の版が入る（`webpack.config.js` の `MONACO_VS_DEST`）。版を上げるとパスが変わる |
| Smalruby のコスチューム（`static/smalruby-assets/<md5>.<拡張子>`） | `public, max-age=31536000, immutable` | 名前がコスチュームの `assetId`（`md5ext`）。`assetId` は Scratch の CDN にある同じ絵の md5 で、手元のファイルの md5 と違うものもある。**絵を変えるときは、ファイルを置きかえずに新しい `assetId`（名前）にする**（同じ名前のまま中身を変えると、ブラウザに 1 年残る） |
| ブロックのアイコン（`static/blocks-media/**`） | `public, max-age=86400, stale-while-revalidate=604800` | scratch-blocks のファイルで、名前に版もハッシュも無く、scratch-blocks を上げると同じ名前のまま中身が変わりうる。1 日は確かめ直さず、そのあと 7 日は古いものを見せながら裏で確かめる |
| それ以外（`index.html`、`service-worker.js`、`version.json`、`auth-redirect.*`、`.well-known/*`、`admin/index.html` など） | `max-age=0, s-maxage=60` | ブラウザは毎回確かめ直し、CloudFront には 60 秒だけ置く。デプロイがすぐ届く |

- 長くキャッシュするのは、**中身が変わるとパスも変わるもの**だけ。名前の変わらない入口のファイルは毎回確かめ直す。
- ブロックのアイコンをビルドでハッシュ付きの名前にしなかったのは、scratch-blocks と upstream の GUI のファイルが名前で参照しているため（変えると upstream のファイルの変更が増える）。アイコンは古くても動きが壊れないので、短めの長さで十分とした。
- 304（ブラウザのキャッシュの確かめ直し）も CloudFront のリクエストに数える。定額プランの上限（月 1,000 万リクエスト）に先に近づくのはリクエスト数なので、確かめ直しの多い monaco・smalruby-assets・blocks-media を上のように長くした（授業の時間の 304 は全体の約半分だった）。
- `.wasm` / `.mjs` / `.hex` は、上の長さのまま `Content-Type` を明示して置き直す。

- CloudFront のキャッシュポリシーは AWS 管理の `CachingOptimized`（`Cache-Control` があれば従う・最長 1 年。クエリ文字列・ヘッダ・Cookie はキーに含めない）。定額プランはカスタムのキャッシュポリシーを使えないため。**`Cache-Control` が無いオブジェクトはエッジに 1 日残る**（プレビューの 60 秒と違う）ので、CI は上の表のとおり全ファイルに `Cache-Control` を付けて置く。
- 本番の CI は置いたあとに `/*` を invalidation する（1 回 1 パスとして数えるので、月 1,000 パスの無料枠に十分収まる）。
- **ブランチのプレビューは invalidation しない**。PR の CI のたびに 2 パス（develop は 4 パス）を出すと、autopilot の PR の多い月は
  無料枠を大きく超えるため。そのかわり、プレビューは名前の変わらないファイルをエッジに長く置かない表（`PREVIEW_CACHE_CONTROL`）で置く。
  上の表と違うのはブロックのアイコンだけで、`public, max-age=86400, s-maxage=60, stale-while-revalidate=604800`（CloudFront には 60 秒）。
  ほかの名前の変わらないファイルはもともと `s-maxage=60` なので、デプロイはおよそ 1 分でプレビューに届く。
- プレビューは**中身の変わったファイルだけを置き直す**（`scripts/preview-upload-plan.mjs`）。S3 の一覧の `ETag` と手元のファイルの MD5
  （大きなファイルは分割のときの値）を比べ、同じなら置かない（CI の 1 回で約 2,000 個置いていたのが、変わった数十個になる）。
  `Cache-Control` などの決まりを変えたときは、その指紋が前のデプロイと違うので、次のデプロイで全部を 1 回置き直す。

### 前のビルドのファイルを残す

デプロイの前から開いていたタブ、ホーム画面に置いた iPad、キャッシュに残った古い `index.html` は、**前のビルドの名前で**
部品（chunk・manifest・画像など）を後から読みに来る。新しいビルドに無いファイルをデプロイですぐ消すと、これが 404 になり、
授業の途中で機能を初めて開いたときに動かない（本番へは授業の時間の外に出すが、開いたままのタブは次の授業でも使われる）。そのため CI は、置いたあとの片付けで
次のように消す（`scripts/prune-old-assets.mjs`。本番の本体・管理 SPA・プレビューで同じ決まり）:

| ファイル | 新しいビルドに無いとき |
|---|---|
| 新しいビルドにあるもの | 消さない（いま置いたもの） |
| 名前にハッシュがあるもの（`/\.[0-9a-f]{8,}\./`。キャッシュの決まりと同じ）、版付きの Monaco（`static/monaco/<版>/vs/...`） | **最後に置いてから 14 日**を過ぎたら消す。それまでは残す |
| それ以外（`index.html`・ハッシュの無い名前） | すぐ消す（これまでどおり） |

- 14 日にしたのは、iPad のホーム画面や開きっぱなしのタブが前のビルドを読みに来るのは長くても数日で、授業の週をまたいでも
  足りる長さだから。ハッシュ付きのファイルは中身が変わると名前が変わるので、残しても新しいビルドと混ざらない。
- 「最後に置いてから」は、本番では S3 のオブジェクトの更新日時（`LastModified`）で数える。本番は新しいビルドにもあるファイルを毎回置き直すので、
  使っているあいだは日付が進む。
- プレビューは変わらないファイルを置き直さないので、`LastModified` は最初に置いた日のままになる。そこでプレビューは、
  **各ファイルが最後にビルドにあった時刻**を履歴（`<slug>/.deploy-history.json`。片付けは消さない）に残し、`LastModified` と履歴の遅いほうで数える
  （`--history` / `--history-out`）。履歴は片付けのあとに置き直し、`no-store` で置く。CI のロールは S3 のオブジェクトを読めないので、
  履歴はプレビューの URL から読む。読めないとき（初めて・壊れたとき）は全部を置き直し、更新日時で数える（安全な側）。
- ただし、**いま置きかえたビルド（直前のビルド）のファイルは、日数に関係なく次のデプロイまで残す**。長い休みのあいだ
  デプロイが無く、直前のデプロイから 14 日を過ぎていても、休み明けのデプロイで前のビルドがすぐ消えないようにするため。
  直前のビルドは、新しいビルドに無いハッシュ付きのファイルのうち、いちばん新しい更新日時から 1 時間以内のもの
  （1 回のデプロイは数分で置き終わる）。
- 片付けは `aws s3api list-objects-v2` で一覧を取り、スクリプトが消すものを決め、`aws s3api delete-objects` で消す
  （`aws s3 sync --delete` は日付を見られないので使わない）。デプロイのロールの権限は `sync --delete` のときと同じ（一覧と削除）。
- 版の入らない前の Monaco のパス（`/static/monaco/vs/loader.js` など。Monaco を版付きのパスに移す前のビルド）は、
  もう S3 に無く、置き直すには前の Monaco を別に持つ必要があるので、扱わない（4 日で 183 件。版付きに移ってからのビルドが
  広まれば減る）。
- テストは `scripts/prune-old-assets.test.mjs`（CI の事前圧縮の段で一緒に流す）。

### 決まった場所のアイコン

ブラウザと iPadOS は HTML と関係なく `/favicon.ico` と `/apple-touch-icon*.png` を取りに来るので、ビルドの直下に置く
（`webpack.config.js` のコピー。新しく描かず、既存の `static/favicon.ico` と `static/pwa-icon.png` を使う）:
`favicon.ico`・`apple-touch-icon.png`・`apple-touch-icon-precomposed.png`・`apple-touch-icon-152x152.png`・
`apple-touch-icon-152x152-precomposed.png`。HTML の `<link rel="apple-touch-icon">` は PWA の manifest のプラグインが入れる
（180×180）。名前にハッシュが無いので `max-age=0, s-maxage=60` で置かれる。

### 事前圧縮した gui の JS

CloudFront は **1,000〜10,000,000 バイトのファイルしか自動で圧縮しない**（[Serving compressed files](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/ServingCompressedFiles.html)）。エディタ本体の `gui.<hash>.js` は約 25 MB あるので、そのままでは無圧縮で送られる（GitHub Pages は gzip で約 7.7 MB）。また CloudFront がその場でかける br は brotli の q1〜q2 程度と弱い。設計の出発点は #2198。

そのため CI が、S3 に置く直前に gui の JS を事前に圧縮して、元のファイルの隣に置く:

| 置くもの | 中身 | ヘッダ |
|---|---|---|
| `gui.<hash>.js.br`（プレビューは `gui.js.br`） | brotli quality 11（ウィンドウ 24 ビット）。プレビューは quality 9（約 30 秒が約 3 秒になり、大きさは 1 割ほど増える） | `Content-Type: text/javascript`、`Content-Encoding: br`、`Cache-Control` は元と同じ |
| `gui.<hash>.js.gz`（プレビューは `gui.js.gz`） | gzip -9 | `Content-Type: text/javascript`、`Content-Encoding: gzip`、`Cache-Control` は元と同じ |

- 圧縮は `scripts/precompress-assets.mjs`（node の `zlib` だけ。依存なし）。解いて元と同じになることを確かめてから書く。テストは `scripts/precompress-assets.test.mjs`（CI の同じ段で流す）。
- 対象は**トップレベルの `gui.js` / `gui.<hash>.js` だけ**。ほかのファイルは 10 MB 未満で CloudFront が圧縮するので、手間（br q11 は 25 MB で約 30 秒）をかけない。ほかに 10,000,000 バイトを超えるファイル（`.map` を除く。ソースマップは DevTools しか読まない）が出てきたら、CI が `::warning::` を出す。そのときは対象に足すか、ビルドで分ける。
- `aws s3 sync` は拡張子からヘッダを推測するので、`.br` / `.gz` は `aws s3 cp` でヘッダを明示して置く。置く順番は「ハッシュ付きのファイル → `.br` / `.gz` → `index.html` などハッシュの無いもの」。
- 圧縮版はビルドの出力（本番は `dist`、プレビューは `build`）の中に作る。本番では GitHub Pages へ出したあとに作るので、GitHub Pages には載らない。最後の片付けは、出力にある圧縮版を消さず、古い gui の圧縮版は古い `gui.<hash>.js` と同じく 14 日残してから消す（下の「前のビルドのファイルを残す」）。
- 圧縮版を `Accept-Encoding` に応じて返すのは viewer-request の CloudFront Function（URI を `.br` / `.gz` に書きかえる）。オリジンの応答に `Content-Encoding` があれば CloudFront は圧縮し直さないので、置いたものがそのまま返る。

#### URI の書きかえと `Vary`

viewer-request 関数（`infra/smalruby-web-hosting/lib/functions/preview-viewer-request.js`。本番とプレビューで同じコード）が、gui の JS の URI に `.br` / `.gz` を足す:

| 条件 | 書きかえ |
|---|---|
| URI が gui の JS（`/gui.js`・`/gui.<hash>.js`、プレビューは `/<slug>/gui.js`・`/<slug>/gui.<hash>.js`。正規表現 `^/(?:[^/]+/)?gui(?:\.[0-9a-f]{8,})?\.js$`）で、`Accept-Encoding` に `br` がある | `<URI>.br` |
| 同じく、`br` は無いが `gzip` がある | `<URI>.gz` |
| `Accept-Encoding` が無い・`br` も `gzip` も無い（`identity` だけ、`*` だけを含む） | 書きかえない（無圧縮の元のファイル） |
| ほかのファイル | 書きかえない（10 MB 未満なので CloudFront がその場で圧縮する） |

- 並び順や `q` の大小にかかわらず br を優先する。`q=0`（`br;q=0` など）は「受け取らない」と読む。
- 対象は `scripts/precompress-assets.mjs` が圧縮するもの（ビルドの出力のトップレベルの gui の JS）だけにしてある。**圧縮版が S3 に無い URI へ書きかえると 404 になる**ので、対象を広げるときはスクリプトと関数を一緒に変える。事前圧縮を入れる前のビルドのまま残っているプレビューは `gui.js.br` が無く、br / gzip を受け取るブラウザでは開かない。develop を取り込んで push し直せば直る。
- `Accept-Encoding` を落とすプロキシ（SSL 検査つきのフィルタなど）経由では書きかえが起きないので、無圧縮の元のファイルが返る（壊れない）。
- キャッシュは本番は `CachingOptimized`、プレビューは自前のポリシーのまま。キャッシュキーは URI と正規化した `Accept-Encoding` なので、書きかえた URI（`.br` / `.gz`）ごとに別にキャッシュされ、取り違えは起きない。
- S3 も CloudFront も、事前圧縮した応答には `Vary` を付けない。途中のキャッシュが br をほかのクライアントへ渡さないよう、viewer-response 関数が **`Content-Encoding` のある応答に `Vary: Accept-Encoding` を付ける**（すでに含むなら足さない）。本番は `lib/functions/site-viewer-response.js`（HSTS / nosniff と一緒）、プレビューは `lib/functions/preview-viewer-response.js`（`Vary` だけ。関数のリソースは配信ごとに別）。

確かめ方（CloudFront を直接たたく。DNS が CloudFront を向いていなくても使える）:

```sh
IP=$(dig +short d12gb4o1ln0uqd.cloudfront.net | head -1)
GUI=$(curl -s --resolve smalruby.app:443:$IP https://smalruby.app/ | grep -o 'gui\.[0-9a-f]*\.js' | head -1)
for ae in br gzip identity; do
  curl -s -o /dev/null --resolve smalruby.app:443:$IP -H "Accept-Encoding: $ae" \
    -D - -w "[$ae] %{http_code} %{size_download}\n" "https://smalruby.app/$GUI" |
    grep -iE '^(content-encoding|vary|cache-control)|^\['
done
# 解いた中身が無圧縮と同じか
curl -s --resolve smalruby.app:443:$IP -H 'Accept-Encoding: br' "https://smalruby.app/$GUI" | brotli -d | sha256sum
curl -s --resolve smalruby.app:443:$IP -H 'Accept-Encoding: identity' "https://smalruby.app/$GUI" | sha256sum
```

プレビューは `https://preview.smalruby.app/<slug>/gui.js` を同じように取る。
- S3 はバージョニングを有効にし、上書き・削除された古い版を 30 日残す（CI の誤りで消えたファイルを戻すため。日数は人間が決める値）。いまの版は期限で消さない（プレビューと違う点）。バケットは本番の配信元なので `RETAIN`（スタックを消しても残る）。

## アクセスログ（段 5）

本番の CloudFront（`SiteDistribution`）のアクセスログを、ログ専用の S3 バケット `SiteLogBucket` に残す。

| 項目 | 内容 |
|---|---|
| 方式 | CloudFront の**標準ログ（従来の S3 配信）** |
| 置き場所 | `SiteLogBucket` の `cloudfront/smalruby.app/` 以下（gzip のファイルが数分〜1 時間ごとに届く） |
| バケット | 非公開（Block Public Access 全部 ON）・SSE-S3 で暗号化・SSL のみ。CI 用ロールからは触れない |
| 保持期間 | **30 日で消す**（人間が決めた値）。`infra/smalruby-web-hosting/lib/web-hosting-stack.ts` の `SITE_ACCESS_LOG_RETENTION_DAYS` だけを変えれば、バケットのライフサイクルが追従する |
| Cookie | 記録しない（`logIncludesCookies: false`） |

### 標準ログ（従来）を選んだ理由

- **費用**: 従来の方式は、ログを S3 に届けること自体は無料で、かかるのは S3 の保存とリクエストだけ。新しい方式（v2。CloudWatch Logs の配信の仕組みを使う）は、S3 へ届けたログの量に応じて料金がかかる。
- **手間**: 従来の方式は CloudFront のディストリビューションに設定を足すだけ（ディストリビューションの置き換えにならない）。v2 は配信元の設定を us-east-1 に作る必要があるが、このスタックは ap-northeast-1 で、スタックを分けない決まり（`Deploy Infra` が `cdk deploy` をスタック名なしで呼ぶため）がある。
- **引き換え**: 従来の方式は CloudFront がバケットの ACL を使って書き込むので、ログのバケットだけ ACL を無効にせず `BucketOwnerPreferred` にする（書かれたログの持ち主はこのアカウントになる）。ACL の相手は CloudFront のログ配信用アカウントで、公開ではないので Block Public Access は全部 ON のまま使える。
- v2 にしかない機能（項目の選択、Parquet、CloudWatch Logs や Firehose への配信）が必要になったら、そのときに移る。

### 個人を特定しうる情報の扱い

- 標準ログには、利用者の **IP アドレス**、要求した URL（クエリ文字列を含む。`?tab=ruby` など）、User-Agent、Referer が入る。Cookie は記録しない。エディタはログインの情報や作品の中身を URL に入れないので、それらはログに入らない。
- ログは障害の調査と、転送量・利用の傾向をつかむためだけに使う。**ログを外へ出さない**（Issue・PR・チャットに IP アドレスや生のログを貼らない。集計した数だけを書く）。
- 読めるのはこの AWS アカウントの管理者だけ（バケットは非公開、CI 用ロールの権限にも入れない）。
- 保持期間を過ぎたものは S3 のライフサイクルで自動で消える。期間を延ばすときは、使い道と見合うかを人間が決める。
- `SiteDistribution` には WAF の Web ACL（`CreatedByCloudFront-...`）が付いている。CloudFront の定額プラン（Pro）が配信を入れたときに作ったもので、料金はプランに含まれる。CDK は作らず、ARN を `webAclId` で参照するだけ（`SITE_WEB_ACL_ARN`）。消したり中身を変えたりしない。ルールを足すなどのフィルタリングは、必要になったら別に決める。

## PWA / service worker

エディタは **Web App Manifest だけで PWA としてインストールできる**ようにしている（`index.html` が `manifest.<hash>.json` を読む）。service worker の登録と precache はしない（全ファイルを precache すると、端末ごとに 60〜100 MB を CloudFront から読むことになり、配信の量に見合わないため）。オフラインで使う仕組みは、別に設計する。

- `/service-worker.js` には、以前の smalruby3-gui が登録した service worker を外すためだけのもの（`packages/scratch-gui/pages/service-worker.js`）を置く。ブラウザは登録済みの service worker の URL を確かめ直すので、これに入れ替わり、キャッシュを消して自分の登録を解除する。fetch ハンドラは持たない。開いているページは再読み込みしない。
- `service-worker.js` には `max-age=0` を付ける。ブラウザは service worker のスクリプト自体を HTTP キャッシュより優先して確かめ直すが、CloudFront に古いものが長く残らないようにするため。
- **オリジン（`https://smalruby.app`）は変わらない**ので、`localStorage` / IndexedDB とインストール済みの PWA はそのまま引き継がれる。利用者の側で何かする必要は無い。

## 切り替えの時間帯

- 本番の配信に触る作業（段 6・10・11）は **21:00〜翌 7:00** に行う。平日の日中は学校の授業で使っているため。
- 段 1〜5・7・8 は、いまの本番に影響しないので、いつ develop へマージしてもよい（`Deploy Infra` が prod に出すのは、追加だけの差分）。
- 予行演習はしない（演習に使えるドメインが無いため）。代わりに、各段で照合スクリプトと `curl` で確かめてから次へ進む。

## 費用の見積もり

ドル建て・税別。CloudFront の料金は日本のエッジの従量課金で見積もった。金額は切り替える前に AWS の料金ページで確かめ直す。

| 項目 | 見込み | 根拠 |
|---|---|---|
| Route 53 のゾーン | 月 0.5 | `smalruby.app` の 1 つだけ。移す前は `api` と `preview` の 2 つ（月 1.0）で、段 2 で 3 つ（月 1.5）になり、段 12 で子のゾーン 2 つを `smalruby.app` へまとめて消した。ALIAS への問い合わせは無料 |
| ACM の証明書 | 0 | パブリック証明書は無料 |
| S3 の保存 | 月 0.1 未満 | ビルドは 1 版あたり 100〜200 MB。古い版を 30 日残しても数 GB |
| CloudFront のデータ転送 | 月 0〜230 | 毎月 1 TB までは無料。1 日の利用者 3,000 人が平均 10〜30 MB を読むと月 1〜3 TB。1 TB を超えた分は 1 GB あたり約 0.114 |
| CloudFront のリクエストと関数 | 月 0〜30 | 毎月 1,000 万リクエスト・関数 200 万回までは無料。1 回の読み込みで数百のリクエストがあるので、無料枠を超えうる |
| アクセスログ | 月 1 未満 | 標準ログ（従来）は届けるのが無料で、かかるのは S3 の保存と書き込みだけ。月 3,000 万リクエストでもログは gzip で月 数 GB、30 日分を置いて月 0.05〜0.2 程度 |

- 従量課金の上限が読みにくいので、`SiteDistribution`（smalruby.app）は **CloudFront の定額プラン Pro**（月 15 で転送量の上限が十分大きい）に入れてある。プレビューの配信は従量のまま。
  - 定額プランはカスタムのキャッシュポリシー・応答ヘッダポリシーを使えないので、`SiteDistribution` は AWS 管理の `CachingOptimized` + viewer-response 関数・Price Class All にしてある。プランの選択・変更はコンソールで人間が行う（CDK にはプランの設定が無い）。
  - プランに入れると CloudFront が WAF の Web ACL を作って配信に付ける。テンプレートに WebACLId が無いと次の deploy で外れる（またはプランの条件違反で失敗する）ので、CDK はその ARN を `webAclId` に書いている（`lib/web-hosting-stack.ts` の `SITE_WEB_ACL_ARN`）。プランを変える・入れ直すなどで Web ACL が変わったら、コンソールで配信に付いている Web ACL を確かめてから定数を書き換える。
- **AWS Budgets の予算アラート**（例: 月 50 を超えたら通知）を切り替えの前に設定する。
- GitHub Pages は無料なので、移すと費用は増える。理由（依存をなくす・ログ・調整のしやすさ）と見合うかを、転送量を見て判断する。

## 人間がやる作業

| いつ | 作業 |
|---|---|
| 段 1・2・5・7・9・12 | infra の PR をレビューしてマージする（develop へのマージで prod に出る）。段 9 は夜間にマージする |
| 段 1 のあと | prod の Output（`SiteDeployRoleArn` / `SiteBucketName` / `SiteDistributionId`）を repo の Variables に登録する: `bin/gh-admin variable set SITE_DEPLOY_ROLE_ARN --body <値>` など |
| 段 1 のあと | 手で 1 ファイル置いて CloudFront のドメインで見えるか確かめる（[`docs/infra/smalruby-web-hosting.md`](../infra/smalruby-web-hosting.md) の手順） |
| 段 2 の前 | お名前.com から `smalruby.app` のゾーンを改めてエクスポートし、AI に渡す（コンテナからはゾーン転送も任意の DNS への問い合わせもできない） |
| 段 3 のあと | 照合スクリプトをホストか Actions で走らせる |
| 段 4 | `ci-cd.yml` の `build-and-deploy` に S3 への並行デプロイを足す（Bot は `.github/workflows/` を push できない。手順は段 4 の Issue） |
| 段 6 | 前日に TTL を 300 に下げる。当日夜にドメインプロテクションを外し、ネームサーバーを変え、プロテクションを戻す |
| 段 10 | 夜間に段 9 の PR をマージし、確かめる。だめなら戻す |
| 段 11 | GitHub Pages を止める（`build-and-deploy` の GitHub Pages のステップを外し、`smalruby/smalruby.app` の Pages を無効にする）。`_github-pages-challenge-smalruby` の TXT と組織のドメイン検証は残す |
| 切り替えの前 | AWS Budgets の予算アラートを設定する。CloudFront の定額プランを使うか決める |

## 主要ファイル

| ファイル | 役割 |
|---|---|
| `infra/smalruby-web-hosting/lib/web-hosting-stack.ts` | 配信基盤の CDK。prod は `createSiteDelivery()`、stg はプレビュー |
| `infra/smalruby-web-hosting/lib/functions/preview-viewer-request.js` | viewer-request の CloudFront Function のコード（ディレクトリの URL を `index.html` に解決し、拡張子の無い URL を `/<path>/` へ 301、gui の JS を `.br` / `.gz` へ書きかえる）。本番とプレビューで共用（関数のリソースは別） |
| `infra/smalruby-web-hosting/lib/functions/site-viewer-response.js` / `preview-viewer-response.js` | viewer-response の CloudFront Function のコード（本番は HSTS / nosniff と `Vary`、プレビューは `Vary` だけ） |
| `infra/smalruby-web-hosting/test/web-hosting.test.ts` | スタックのテスト |
| `.github/workflows/ci-cd.yml`（`build-and-deploy`） | 本番のビルドと配置 |
| `scripts/precompress-assets.mjs` | gui の JS の `.br` / `.gz` を作る（「事前圧縮した gui の JS」）。テストは `scripts/precompress-assets.test.mjs` |
| `scripts/prune-old-assets.mjs` | デプロイの片付けで消すものを決める（「前のビルドのファイルを残す」）。テストは `scripts/prune-old-assets.test.mjs` |
| `scripts/preview-upload-plan.mjs` | プレビューのデプロイで置き直すファイルを決める（ETag と MD5 を比べる）。テストは `scripts/preview-upload-plan.test.mjs` |
| `scripts/preview-decision.mjs` | CI がプレビューを出すかを決める（`[skip preview]`・ビルドに関わらない PR・手で起動したとき）。テストは `scripts/preview-decision.test.mjs` |
| `docs/infra/smalruby-web-hosting.md` | 配信基盤の CDK の詳細と運用 |
| `docs/security/github-pages-subdomain-takeover.md` | GitHub Pages のサブドメイン乗っ取り対策（検証用 TXT は残す） |
