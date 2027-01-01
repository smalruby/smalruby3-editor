# smalruby-web-hosting (Web 配信基盤インフラ)

> **🆕 Smalruby 独自** — Smalruby の Web フロントエンドを AWS（S3 + CloudFront）から配信するための基盤。

## 概要

`infra/smalruby-web-hosting/` は、Smalruby の GUI を AWS から配信するための CDK プロジェクト。
最初の用途はブランチプレビュー（`preview.smalruby.app/<slug>/`）。

stg ステージに、プレビューの配信基盤（S3 + CloudFront + ACM 証明書 + CI 用 IAM ロール）を置く。
`preview.smalruby.app` の DNS は、prod のスタックが持つ `smalruby.app` のゾーンにある（下の「DNS」）。
プレビューを S3 に置くのは CI（下の「CI のプレビュー」。このプロジェクトは置き場所と配信の仕組みだけを作る）。

## ステージごとのリソース

| Stage | スタック名 | リソース |
|---|---|---|
| stg | `SmalrubyWebHostingStack-stg` | S3 バケット、CloudFront、ACM 証明書（us-east-1。`smalruby.app` のゾーンで検証）、証明書の検証の CNAME（`smalruby.app` のゾーン）、CI 用 IAM ロール |
| prod | `SmalrubyWebHostingStack` | 本番 smalruby.app の配信基盤（S3 バケット、CloudFront、ACM 証明書（us-east-1）、CI 用 IAM ロール）と、パブリックホストゾーン `smalruby.app`（お名前.com のレコードを写したもの）。CloudFront には代替ドメイン `smalruby.app` が付いており、apex の A / AAAA は CloudFront の ALIAS（下の「本番の配信基盤（prod）」「ホストゾーン `smalruby.app`（prod）」） |
| その他（stg2 等） | `SmalrubyWebHostingStack-<stage>` | なし |

- プレビューは stg の API を見るので、プレビュー用の資源は **stg ステージ**に置く。
- `Deploy Infra` は develop へのマージで prod にも出す。prod でプレビュー用のリソースができないよう、
  プレビュー用の資源は stg だけに作る（同じ名前の資源が複数あると、どれが本物か分からなくなる）。
- prod には本番（smalruby.app）の配信基盤と `smalruby.app` のゾーンだけを作る。stg2 などほかのステージでは何も作らない。

## 以前のホストゾーン `preview.smalruby.app`（やめた）

以前は stg のスタックがパブリックホストゾーン `preview.smalruby.app`（論理 ID `PreviewHostedZone`・`RETAIN`）を持ち、
お名前.com（のちに `smalruby.app` のゾーン）から NS で委任していた。ゾーンをまとめる段（`docs/hosting/README.md` の段 12）で、
委任の NS を消し（#2881）、子のゾーンをスタックから外した（#2883）。

- `RETAIN` だったので、スタックから外してもゾーンそのものは AWS に残る。もう委任されていないので誰も引かない。
  **人間が** `zone-merge-check.mjs` で写し漏れが無いことを確かめてから、NS / SOA 以外のレコードを消してゾーンを消す
  （ゾーンは月 0.5 USD かかる）。
- 外したときに、子のゾーンの中の A / AAAA（`PreviewAliasA` / `PreviewAliasAAAA`）は CloudFormation が消す。
  子のゾーンは委任されていないので、外から見える答えは変わらない。
- 同じ名前のゾーンを作り直さない（`PreviewHostedZone` を足し戻さない）。親のゾーンにレコードを置けば足りる。

## プレビューの配信基盤

```
ブラウザ ── https://preview.smalruby.app/<slug>/ ──▶ CloudFront ──(OAC)──▶ S3 (private)
                                                    │  viewer-request: /<slug>/ → /<slug>/index.html、/<slug>/gui.js → .br / .gz
                                                    │  viewer-response: 圧縮版に Vary: Accept-Encoding
                                                    └─ 証明書: ACM (us-east-1)
```

### S3 バケット

| 項目 | 値 |
|---|---|
| 公開設定 | **Block Public Access 全部 ON**。読めるのは CloudFront（OAC）だけ。`enforceSSL` |
| キー | `<slug>/...`（プレビュー）と、ルートの `auth-redirect.html` / `auth-redirect.js` |
| ライフサイクル | 最後に置いてから **365 日**経ったオブジェクトを消す（消し忘れの保険。主な片付けはブランチ削除時の CI ジョブ）。未完了のマルチパートアップロードは 7 日で破棄 |
| `removalPolicy` | `DESTROY`（CI から作り直せるため。`autoDeleteObjects` は付けないので、オブジェクトが残っている間はバケットの削除が失敗して止まる） |

ライフサイクルはオブジェクト単位（そのオブジェクトを最後に put した日から数える）。CI が
`aws s3 sync` で差分だけ上げると、変わっていないファイルは古い日付のまま残るので、1 年以上
続くブランチでは一部のファイルだけが消えうる。長く続くブランチがあるときは、全ファイルを
置き直す（`aws s3 cp --recursive`）。

### CloudFront

| 項目 | 値 |
|---|---|
| 代替ドメイン | `preview.smalruby.app`（証明書は us-east-1 の ACM。`DnsValidatedCertificate` でこのゾーンを使って DNS 検証する） |
| オリジン | S3 + OAC（Origin Access Control） |
| viewer-request（CloudFront Functions） | `/<slug>/` や `/<slug>/x/` → `.../index.html`。`/<slug>` のように末尾 `/` も拡張子も無いものは `/<slug>/` へ 301（クエリ文字列は保つ）。gui の JS（`/<slug>/gui.js`・`/<slug>/gui.<hash>.js`）は `Accept-Encoding` に応じて事前圧縮版の `.br`（優先）/ `.gz` へ書きかえる（ヘッダが無い・どちらも受け取らないときはそのまま）。それ以外はそのまま（`infra/smalruby-web-hosting/lib/functions/preview-viewer-request.js`。規則は `docs/hosting/README.md` の「URI の書きかえと `Vary`」） |
| viewer-response（CloudFront Functions） | `Content-Encoding` のある応答（事前圧縮版）に `Vary: Accept-Encoding` を付ける（`lib/functions/preview-viewer-response.js`。HSTS などほかのヘッダは付けない） |
| キャッシュ | `Cache-Control` の無いオブジェクトはエッジで **60 秒**、`Cache-Control` があればそれに従う（最長 1 年）。キャッシュキーにクエリ文字列・ヘッダ・Cookie を含めない |
| その他 | HTTPS へリダイレクト、TLS 1.2 以上、HTTP/2 と HTTP/3、Price Class 200（日本を含む） |

**CI がアップロードするときの約束**（キャッシュを効かせるため）:

- `index.html` などハッシュの付かないファイル（`auth-redirect.html` / `auth-redirect.js` /
  `sw.js` など）は `Cache-Control: max-age=0, s-maxage=60` を付ける。エッジには 60 秒だけ残り、
  ブラウザは毎回確かめ直す。`Cache-Control` を付けないとエッジは既定の 60 秒になるが、ブラウザが
  `Last-Modified` から勝手に鮮度を見積もって古い `index.html` を使い続けることがある。
  `no-cache` だけを付けるとエッジにも残らない（MinTTL が 0 のため）。
- ファイル名にハッシュが付いたもの（`*.<hash>.js`、`static/assets/*.<hash>.*`。
  `/\.[0-9a-f]{8,}\./`）と、パスに版や `assetId`（md5）があるもの（`static/monaco/<版>/**`、
  `static/smalruby-assets/<md5>.*`）は `Cache-Control: public, max-age=31536000, immutable` を付ける。
  ブロックのアイコン（`static/blocks-media/**`）は `public, max-age=86400, stale-while-revalidate=604800`。
  判定は `scripts/cache-policy.mjs` の 1 か所（表と理由は `docs/hosting/README.md` の「キャッシュ」）。
- 置き直しても invalidation しない（費用を抑えるため）。名前の変わらないファイルは `s-maxage=60` なので、およそ 1 分で届く（`scripts/cache-policy.mjs` の `PREVIEW_CACHE_CONTROL`）。
- gui の JS（プレビューは `gui.js`、本番は `gui.<hash>.js`）は、事前に圧縮した `.br`（brotli q11）と
  `.gz`（gzip -9）も隣に置く。CloudFront は 10,000,000 バイトを超えるファイルを圧縮しないため。
  `Content-Type: text/javascript`・`Content-Encoding: br` / `gzip`・元と同じ `Cache-Control` を
  `aws s3 cp` で明示し、`index.html` より前に置く。作り方と理由は `docs/hosting/README.md` の
  「事前圧縮した gui の JS」。viewer-request 関数が gui の JS をこの `.br` / `.gz` へ書きかえるので、
  圧縮版が無いと br / gzip を受け取るブラウザには 404 になる（`scripts/precompress-assets.mjs` を通さずに置かない）。

### Microsoft ログインの戻り先 `/auth-redirect.html`

Microsoft ログインは `window.location.origin + '/auth-redirect.html'` に戻る
（`packages/scratch-gui/src/lib/microsoft-auth.js`）。プレビューでは origin が
`https://preview.smalruby.app` なので、**バケットのルート**に `auth-redirect.html` と、それが読む
`auth-redirect.js` を置けば配信される（CloudFront Function は拡張子付きのパスを素通しする）。
置くのは CI の役目。

### DNS

`preview.smalruby.app` のレコードは、すべて `smalruby.app` のゾーン（prod のスタックの `SiteHostedZone`）にある。
**ワイルドカードは作らない**（`docs/security/github-pages-subdomain-takeover.md`）。

stg のスタックは `smalruby.app` のゾーンに、証明書の検証の CNAME を書く。
ゾーンはホストゾーン ID の定数 `SITE_ZONE_ID`（`lib/site-zone-records.ts`）で参照する
（`fromLookup` は CI の synth に AWS の認証が無いので使わない）。

| 名前 | 型 | TTL | 置き方 | 内容 |
|---|---|---|---|---|
| `_28c9….preview.smalruby.app` | CNAME | 60 | stg のスタック（論理 ID `PreviewCertificateValidationInSiteZone`） | `PreviewCertificate` の DNS 検証。値は定数 `PREVIEW_CERTIFICATE_VALIDATION_RECORD`（`DnsValidatedCertificate` は名前と値を外に出さないので、子のゾーンの値を写した） |
| `preview.smalruby.app` | A / AAAA | — | **CDK の外** | ALIAS → プレビューの CloudFront（Output `PreviewDistributionDomainName`）。委任を消す段（#2881）で、人間が委任の NS の削除と同じ変更バッチで作った |

- 証明書 `PreviewCertificate` は `smalruby.app` のゾーンで検証する（#2883）。検証するゾーンを子から親に変えたとき、
  `DnsValidatedCertificate` のカスタムリソースは新しい証明書を出し、配信の証明書を差し替え、古い証明書を消す。
  検証の CNAME は親にあるので、新しい証明書はすぐに発行される。
- **A / AAAA を CDK の外に置く理由**: CloudFormation の Route 53 のレコードは取り込み（import）ができず、
  同じ名前のレコードがあると作るときに「すでにある」で失敗する。手で消してから作ると、配信の更新（数分）を待つあいだ
  `preview.smalruby.app` が引けない。`deleteExisting` は CDK で非推奨（失敗するとレコードが消えたままになる）。
  そこで、#2881 で作ったものをそのまま使う。
- **CloudFront の配信を作り直したとき**（論理 ID の変更などで置き換えになったとき）は、A / AAAA の向き先が古い配信のままになる。
  人間が Output `PreviewDistributionDomainName` に合わせて、Route 53 のコンソールか `change-resource-record-sets` で
  A / AAAA の向き先を直す（ALIAS の HostedZoneId は CloudFront の `Z2FDTNDATAQYW2`）。
- 委任を消す段（#2881）の決め: A / AAAA を親に作れるのは委任の NS を消したあと。CloudFormation では「消す」と「作る」を
  同時に出せず、あいだに `preview.smalruby.app` が引けない時間ができる。そこで、`api` と同じく**人間が 1 つの変更バッチで**
  「`preview.smalruby.app` の NS を DELETE」と「A / AAAA（ALIAS。向き先は子のゾーンの頂点の A / AAAA と同じ CloudFront）を CREATE」を出す
  （`docs/hosting/README.md` の段 12）。委任の NS（`SITE_DELEGATIONS`）はそのために `RemovalPolicy.RETAIN` にしてあり、
  手で消したあとで定義を消しても、CloudFormation は消えた NS を消しに行かない（管理から外すだけ）。
- 証明書の検証レコードは、ドメインとアカウントで決まる。証明書を作り直しても値は変わらないが、変わったときは定数も直す。

### CI 用 IAM ロール（GitHub OIDC）

| 項目 | 値 |
|---|---|
| 信頼 | アカウントに作成済みの OIDC プロバイダ `token.actions.githubusercontent.com`（`Deploy Infra` と共用。アカウントに 1 つしか作れないので参照するだけ）。`aud = sts.amazonaws.com` かつ `sub` が `repo:smalruby/smalruby3-editor:*` |
| 権限 | このバケットの `s3:ListBucket` / `s3:PutObject` / `s3:DeleteObject`、このディストリビューションの `cloudfront:CreateInvalidation` / `cloudfront:GetInvalidation` だけ |
| セッション | 最長 1 時間 |

### Output

| Output | 用途 |
|---|---|
| `PreviewDeployRoleArn` | CI が AssumeRole するロール（Environment `stg` の Variables に登録する） |
| `PreviewBucketName` | プレビューを置くバケット |
| `PreviewDistributionId` | invalidation の対象 |
| `PreviewDistributionDomainName` | CloudFront のドメイン（ALIAS の向き先。確認用） |

```bash
aws cloudformation describe-stacks --stack-name SmalrubyWebHostingStack-stg \
  --query "Stacks[0].Outputs" --output table
```

### 動作確認（手で置いて見る）

```bash
BUCKET=<PreviewBucketName>
echo '<h1>preview test</h1>' > /tmp/index.html
aws s3 cp /tmp/index.html "s3://$BUCKET/test/index.html" --content-type text/html
curl -sI https://preview.smalruby.app/test/   # 200
curl -sI https://preview.smalruby.app/test    # 301 → /test/
aws s3 rm "s3://$BUCKET/test/index.html"
```

## 本番の配信基盤（prod）

本番 `https://smalruby.app/` を GitHub Pages から移すための置き場所。計画・切り替えの手順・戻し方・費用は
[`docs/hosting/README.md`](../hosting/README.md)。CloudFront には `smalruby.app` の証明書と代替ドメインを
付け、**apex の A / AAAA を CloudFront の ALIAS にしてある**（段 9）。この変更が prod に出た時点で、利用者の
リクエストは GitHub Pages ではなく CloudFront に来る。戻し方は [`docs/hosting/README.md`](../hosting/README.md) の「戻し方」。

| リソース | 内容 |
|---|---|
| S3 バケット `SiteBucket` | Block Public Access 全部 ON・`enforceSSL`・**バージョニングあり**。上書き・削除された古い版は 30 日で消し、残った削除マーカーも片付ける。**いまの版は期限で消さない**（プレビューとの違い）。`removalPolicy` は **`RETAIN`**（下の「本番のバケットを RETAIN にする理由」） |
| CloudFront `SiteDistribution` | 代替ドメインは `smalruby.app` だけ（`www.smalruby.app` は今は無いので付けない）。証明書は `SiteCertificate`、TLS 1.2 以上（`TLSv1.2_2021`）・SNI。オリジンは S3 + OAC。viewer-request はプレビューと同じコード（`lib/functions/preview-viewer-request.js`）の別の関数 `SiteViewerRequest`（定額プランの配信には、ほかの配信に付いている関数を付けられない）。`/` → `/index.html`、拡張子の無い URL（`/admin` など）は `/<path>/` へ 301、前の配信の入口 `/ja.html` は `/` へ 301（規則は `docs/hosting/README.md` の「拡張子の無い URL」）。gui の JS（`/gui.<hash>.js`）は `Accept-Encoding` に応じて事前圧縮版の `.br` / `.gz` へ書きかえる（「URI の書きかえと `Vary`」）。存在しないファイル（S3 が返す 403 と 404）は、カスタムエラー応答で `/404.html` を応答コード 404 で返す（エラーのキャッシュは 60 秒。`SITE_NOT_FOUND_PAGE_PATH` / `SITE_ERROR_CACHING_MIN_TTL_SECONDS`。ページはビルドの `packages/scratch-gui/pages/404.html`）。CloudFront の定額プラン（Pro）に入れるため、カスタムのキャッシュポリシーと応答ヘッダポリシーは使わない（定額プランでは使えない）。キャッシュポリシーは AWS 管理の `CachingOptimized`（キーはプレビューと同じくクエリ文字列・ヘッダ・Cookie なし・gzip / br。TTL は CI が付ける `Cache-Control` に従う。**`Cache-Control` が無いと既定の 1 日**になる点がプレビューと違う）。HSTS（1 年・`includeSubDomains` なし）と `X-Content-Type-Options: nosniff` は viewer-response 関数（`lib/functions/site-viewer-response.js`）で付ける。同じ関数が、`Content-Encoding` のある応答（事前圧縮版）に `Vary: Accept-Encoding` も付ける（関数はオリジンのエラー（4xx / 5xx）と viewer-request 関数が返す 301 では動かないので、それらには付かない）。HTTP/2 と HTTP/3、Price Class は All（定額プランは料金クラスを持たない）。配信は定額プラン Pro に入っている。WAF の Web ACL（`SITE_WEB_ACL_ARN`・`CreatedByCloudFront-...`）はプランが作って配信に付けたもので、CDK は作らず `webAclId` で ARN を参照するだけ（消さない・中身を変えない。外すとプランの条件から外れる。変えるときはコンソールでプランと付いている Web ACL を確かめてから定数を書き換える）。標準ログ（従来の S3 配信・Cookie なし）を `SiteLogBucket` の `cloudfront/smalruby.app/` に出す |
| ACM 証明書 `SiteCertificate` | `smalruby.app`（SAN なし）。CloudFront 用なので us-east-1 に、`DnsValidatedCertificate` で作り、`SiteHostedZone` で DNS 検証する（検証の CNAME はこのゾーンに書かれる）。スタックは分けない。ネームサーバーを Route 53 に変えてから足した（変える前だと検証が終わらず、デプロイが証明書を待ち続けて失敗する。プレビューの「証明書を後から足した理由」と同じ） |
| S3 バケット `SiteLogBucket` | アクセスログ専用。Block Public Access 全部 ON・SSE-S3・`enforceSSL`。標準ログは ACL で書き込まれるので Object Ownership は `BucketOwnerPreferred`（ACL を無効にしない）。`SITE_ACCESS_LOG_RETENTION_DAYS`（30 日）を過ぎたログは消す。バージョニングなし・`removalPolicy` は `DESTROY`（ログが無くても配信は止まらない。中身が残っている間は削除が失敗して止まる）。方式を選んだ理由と個人情報の扱いは [`docs/hosting/README.md`](../hosting/README.md) の「アクセスログ（段 5）」 |
| CI 用ロール `SiteDeployRole` | 既存の GitHub OIDC プロバイダを参照。信頼は `repo:smalruby/smalruby3-editor:ref:refs/heads/develop` と `...:environment:prod` だけ（プレビューより狭い）。権限はこのバケットの `ListBucket` / `PutObject` / `DeleteObject` と、このディストリビューションの invalidation だけ |

### 本番のバケットを RETAIN にする理由

データ保持の決まり（`.claude/rules/infra/development.md`）では、ビルドから作り直せるバケットは `DESTROY` に
する。本番の配信バケットはその**例外**で `RETAIN` にする。中身は作り直せるが、切り替え後に消えると
smalruby.app がその場で止まるため、スタックの削除や論理 ID の変更（CloudFormation から見ると削除 + 新規作成）
で消えないようにする。

- 残ったバケットを使い直すときは、スタックが無い状態で `npx cdk import --context stage=prod` を実行し、
  `SiteBucket` に残ったバケットの名前を渡す（人間が手元で行う）。
- 要らなくなって消すときは、中身（古い版と削除マーカーを含む）を空にしてから、人間がコンソールか CLI で消す。
- 古い版を残す日数（いまは 30 日）は人間が決める値。案: 切り替えから 1 か月は 30 日のまま、落ち着いたら
  7〜14 日に縮めて保存の費用を抑える。

代替ドメインと証明書は、既存のディストリビューションへの**設定の追加**で、置き換え（replacement）にはならない
（論理 ID `SiteDistribution` を変えない）。代替ドメインを付けても、DNS が CloudFront を向くまで利用者のリクエストは
来ない。apex を CloudFront の ALIAS に変えるのは段 9 の別の変更。

| Output | 用途 |
|---|---|
| `SiteDeployRoleArn` | CI が AssumeRole するロール（repo の Variables `SITE_DEPLOY_ROLE_ARN` に登録する） |
| `SiteBucketName` | ビルドを置くバケット（`SITE_BUCKET_NAME`） |
| `SiteDistributionId` | invalidation の対象（`SITE_DISTRIBUTION_ID`） |
| `SiteDistributionDomainName` | CloudFront のドメイン（切り替え前の確認用） |
| `SiteCertificateArn` | `smalruby.app` の証明書（us-east-1）。発行状態の確認に `aws acm describe-certificate --region us-east-1 --certificate-arn <値>` |
| `SiteLogBucketName` | アクセスログのバケット（調べるときに `aws s3 ls s3://<値>/cloudfront/smalruby.app/`） |

```bash
aws cloudformation describe-stacks --stack-name SmalrubyWebHostingStack \
  --query "Stacks[0].Outputs" --output table
```

手で置いて確かめる（prod のバケットなので、確かめたら消す）:

```bash
BUCKET=<SiteBucketName>
DOMAIN=<SiteDistributionDomainName>
echo '<h1>site test</h1>' > /tmp/index.html
aws s3 cp /tmp/index.html "s3://$BUCKET/index.html" --content-type text/html \
  --cache-control 'max-age=0, s-maxage=60'
curl -sI "https://$DOMAIN/"   # 200・strict-transport-security が付く
aws s3 rm "s3://$BUCKET/index.html"
```

### CI からの配置

`.github/workflows/ci-cd.yml` の `build-and-deploy` は、develop への push のたびに、ビルドをこのバケットに置く。
本番の配置先はここだけ（GitHub Pages への配置は段 11 で外した）。

- repo の Variables `SITE_DEPLOY_ROLE_ARN` / `SITE_BUCKET_NAME` / `SITE_DISTRIBUTION_ID` のどれかが無いときは、
  ジョブを落とす（本番へ出せないことに気づけるように）。
- ジョブに `id-token: write` を足すため、ジョブの `permissions` で workflow の権限（`contents` / `issues` /
  `pull-requests` の write）も書き直している（ジョブに書くと workflow の分は引き継がれない）。
- 置き方はプレビューと同じ「CI がアップロードするときの約束」（`scripts/cache-policy.mjs`）: ハッシュ・版・md5 が
  パスにあるものは `public, max-age=31536000, immutable`、ブロックのアイコンは 1 日、それ以外は `max-age=0, s-maxage=60`。`.wasm` / `.mjs` / `.hex` は
  `Content-Type` を明示する。gui の JS の `.br` / `.gz` も置く（上の約束の最後の項目）。最後に
  新しいビルドに無いものを片付ける（ハッシュ付きと版付きの Monaco は最後に置いてから 14 日残す。
  `scripts/prune-old-assets.mjs`・`docs/hosting/README.md` の「前のビルドのファイルを残す」）。
- 本体（`packages/scratch-gui/dist`）はバケットの直下、管理 SPA（`packages/admin/build`）は `admin/` に置く。
  本体の片付けは `admin/` を除き、管理 SPA の片付けは `admin/` の中だけに効く。
  `.well-known/` などドットで始まるものも置く。GitHub Pages 用の `.nojekyll` と `CNAME` は置かない。
- 置いたあとに `/*` を invalidation する。

## ホストゾーン `smalruby.app`（prod）

本番のドメイン `smalruby.app` の DNS を、お名前.com から Route 53 へ移すためのゾーン（`docs/hosting/README.md` の段 2）。
お名前.com のネームサーバーを、このゾーンの NS 4 本に変えるまで（人間が夜間に行う）、誰もこのゾーンを引かない。
だから作っただけでは、いまの本番には何も起きない。

| 項目 | 値 |
|---|---|
| 種類 | パブリックホストゾーン（論理 ID `SiteHostedZone`） |
| `removalPolicy` | **`RETAIN`** — 作り直すと NS が変わり、お名前.com に登録したネームサーバーと食い違う |
| Output `SiteHostedZoneNameServers` | NS 4 本（カンマ区切り）。お名前.com のネームサーバーの設定に使う |
| Output `SiteHostedZoneId` | ホストゾーン ID |

写したレコード（値は `infra/smalruby-web-hosting/lib/site-zone-records.ts`。お名前.com のエクスポートと同じ値）:

| 名前 | 型 | 数 | TTL | 内容 |
|---|---|---|---|---|
| `smalruby.app` | A | ALIAS | — | CloudFront `SiteDistribution`（段 9）。論理 ID は GitHub Pages の IP（185.199.108〜111.153・TTL 300）を書いていたときと同じ `SiteApexA` のまま（置き換えではなく更新にするため。変えない） |
| `smalruby.app` | AAAA | ALIAS | — | CloudFront `SiteDistribution`（段 9 で足した。論理 ID `SiteApexAAAA`） |
| `smalruby.app` | TXT | 1 | 300 | `google-site-verification=...`（Search Console の所有確認） |
| `_github-pages-challenge-smalruby.smalruby.app` | TXT | 1 | 3600 | GitHub の組織のドメイン検証。**消さない**（`docs/security/github-pages-subdomain-takeover.md`） |
| `smalruby.app` | CAA | 6 | 3600 | `issue` amazon.com / amazonaws.com / amazontrust.com / awstrust.com / letsencrypt.org、`issuewild ";"` |

`api.smalruby.app` と `preview.smalruby.app` の委任の NS は、ゾーンをまとめる段（#2881）で消した。そのかわりに置いた `api.smalruby.app` の A と `preview.smalruby.app` の A / AAAA（ALIAS）は CDK の外にある（`docs/hosting/README.md` の段 12）。

写さないもの: apex の NS / SOA（Route 53 のものになる）、`everdiary.smalruby.app` A（使っていないことを人間が確かめ、お名前.com からも消した）。ワイルドカードは作らない。

- お名前.com 側のレコードを変えたら、ここも同じ値にする（ネームサーバーを変えるまでは両方に書いておく決まり）。
  照合は `scripts/hosting/dns-compare.mjs`（`docs/hosting/verify-scripts.md`）で、お名前.com のエクスポートと
  `cdk synth` の結果、または両方のネームサーバーへの問い合わせを比べる。
- NS の値は末尾に `.` を付けて書く（ゾーン名を足した相対名と読まれないように）。
- apex の A / AAAA は CloudFront の ALIAS（段 9）。本番の向き先が変わる変更なので、PR は人間が夜間にマージした。
  お名前.com のゾーンには ALIAS が書けないので、ここから先はお名前.com のエクスポートと apex の A が一致しない（照合では apex の A / AAAA を除いて見る）。

NS はデプロイ後に次で確認する:

```bash
aws cloudformation describe-stacks --stack-name SmalrubyWebHostingStack \
  --query "Stacks[0].Outputs[?starts_with(OutputKey, 'SiteHostedZone')]" --output table
```

### `smalruby.app` のゾーンを作り直すとき（RETAIN の後始末）

ゾーンは `RETAIN` なので、スタックを消しても、論理 ID やスタック名が変わって CloudFormation が
「削除 + 新規作成」と判断しても、**古いゾーンは AWS に残る**。Route 53 は同じ名前のゾーンをいくつでも作れるため、
そのまま出し直すと **NS の違う 2 つ目のゾーンが黙ってできる**。作り直さないのが基本
（論理 ID `SiteHostedZone`・スタック名 `SmalrubyWebHostingStack`・ゾーン名を変えない）。やむを得ないときは、
まず同名のゾーンがいくつあるかを確かめる:

```bash
aws route53 list-hosted-zones-by-name --dns-name smalruby.app \
  --query "HostedZones[?Name=='smalruby.app.'].[Id,Config.Comment]" --output table
```

**注意**: `RETAIN` なのはゾーンだけで、レコードは `DESTROY`。NS を切り替えたあとにスタックを消すと、apex の A などが消えて smalruby.app が止まる。作り直すときは、ゾーンを `cdk import` で取り込んでから deploy する。

そのうえで次のどちらかを選ぶ（どちらも人間が手元で行う）。

- **残ったゾーンを取り込む（NS が変わらない。こちらを優先）**: スタックが無い状態で
  `npx cdk import --context stage=prod` を実行し、`SiteHostedZone` に残ったゾーンの ID を渡す。
  お名前.com のネームサーバーはそのままでよい。
- **残ったゾーンを消して作り直す（NS が変わる）**: お名前.com のネームサーバーをまだ変えていないときだけ選ぶ。
  変えたあとに消すと、`smalruby.app` も `api.` / `preview.` も引けなくなる。残ったゾーンの NS / SOA 以外の
  レコードを消してからゾーンを消し、`Deploy Infra` で出し直す。新しい NS 4 本（Output `SiteHostedZoneNameServers`）を
  使う。

## CI のプレビュー

| 何を | どこで |
|---|---|
| ビルドして置く | `.github/workflows/ci-cd.yml` の `preview-deploy`（PR と develop への push） |
| 片付ける | `.github/workflows/preview-cleanup.yml`（PR を閉じたとき・週 1 回・手動） |
| slug | `scripts/preview-slug.mjs`（テストは `scripts/preview-slug.test.mjs`。ジョブの中でも走らせる） |

`preview-deploy` の流れ:

1. **エンドポイントが stg を向いているか確かめる**。Environment `stg` に値が無いと repo の値（prod）で
   黙ってビルドされ、プレビューが本番のデータを読み書きしてしまう。`MESH_GRAPHQL_ENDPOINT` /
   `RUBYTEE_RELAY_ENDPOINT` / `CLASSROOM_API_ENDPOINT` / `BUG_REPORT_API_ENDPOINT` /
   `SCRATCH_API_PROXY_ENDPOINT` のホストが 1 つでも `stg.` で始まらなければ、ビルドせずにジョブを失敗させる
   （値は secret なので出さず、名前だけを出す）。
2. ブランチ名から slug を作る（`develop` は `develop`。正規化で名前が変わるブランチには元の名前の
   ハッシュ 8 桁が付く。規則は `.claude/rules/infra/development.md` の「ブランチプレビューで確かめる」）。
3. **stg の値**で `npm run build` する。ジョブは `environment: stg` で動くので、Environment `stg` に置いた
   Secrets / Variables（エンドポイント・メッシュの API キー・`SCRATCH_API_PROXY_ENDPOINT`）が repo の
   同名の値より優先される。prod と同じ値（Google / Microsoft のクライアント ID・メッセージ長・メッシュの
   間隔）は repo の値をそのまま使う。値の一覧は `docs/infra/stg-prod-differences.md` の「GUI のビルド値」。
4. `PUBLIC_PATH=/<slug>/` で `postbuild.mjs` を走らせ、fetch-worker のパスを絶対パスにする
   （ビルド自体は相対パスなので、置き場所を選ばない）。
5. GitHub OIDC で `PreviewDeployRoleArn` を AssumeRole し、`s3://<bucket>/<slug>/` に置く。S3 の一覧（`ETag`）と
   手元の MD5 を比べて、**中身の変わったファイルだけ**を置く（`scripts/preview-upload-plan.mjs`）。上の
   「CI がアップロードするときの約束」どおり、キャッシュの長さごとに `Cache-Control` を分けて `aws s3 cp --recursive` で置き
   （その間に `gui.js.br` / `gui.js.gz` を `aws s3 cp` で置く）、最後に本番と同じ決まり（`scripts/prune-old-assets.mjs`）で
   新しいビルドに無いものを片付ける。置き直さないファイルの「最後にビルドにあった時刻」は `<slug>/.deploy-history.json` に残す
   （`docs/hosting/README.md` の「前のビルドのファイルを残す」）。その前に `postbuild.mjs` のあとで
   `scripts/precompress-assets.mjs packages/scratch-gui/build` が `.br` / `.gz` を作る。
6. **develop のときだけ**、バケットのルートに `auth-redirect.html` / `auth-redirect.js` を置く
   （全プレビューが共有するので、ブランチからは上書きしない）。
7. invalidation はしない（名前の変わらないファイルは `s-maxage=60`）。PR なら 1 回だけ URL をコメントする。

- プレビューを出すかは `scripts/preview-decision.mjs` が決める（ほかの CI は、飛ばしてもふつうに流れる）。
  - 起動したコミットのメッセージに **`[skip preview]` だけの行**があれば出さない（文の中で触れただけでは出す）。push はイベントのメッセージを、PR は
    ジョブのトークンで head のコミットのメッセージを API から読む。autopilot の worker は、次に AI のレビューだけが読む
    push にこの印を付ける（`docs/autopilot/autonomous-contract.md` の §5）。
  - **PR の変えたファイルが、エディタのビルドに関わらないものだけ**なら出さない（テスト・`docs/` などの md・lint の設定・
    ほかの workflow・プレビューのジョブが使わないルートの `scripts/`・`.devcontainer/` など。一覧は `isNonBuildPath`）。
    迷うものは出す側に倒す（一覧に無いファイル・ファイルの一覧が読めない・3,000 件を超える PR）。`assignments/`・`school/`・
    `guide/`・`packages/*/static/` などビルドに写る所の md は出す側。
  - develop への push は印が無ければいつも出す。
  - 飛ばしたプレビューは前に出したコミットのまま残る。ジョブは「成功」で終わるので、リリース確認などで最新かを確かめるときは
    `tools/autopilot/bin/preview-status --pr <PR>`（プレビューの `version.json` の `commitId` と PR の head を比べ、
    古ければ `stale`）を使う。`commitId` は PR の head の commit を書く（マージ用の commit ではない）。
- **手でプレビューを出す**: Actions の **CI/CD** を開き、**Run workflow** でブランチを選んで流す。入力の `preview_only`
  （既定は入）のままなら、テストと本番のデプロイ（`build-and-deploy`）は流れず、プレビューだけを必ず作る（印も
  ファイルの判定も見ない）。`preview_only` を切にすると、push と同じく全部のジョブが流れる（develop では本番にも出るので注意）。
  CLI では `gh workflow run ci-cd.yml --ref <branch>`（人間のトークンで。Bot は workflow_dispatch ができない）。

GitHub Pages へのプレビュー（`smalruby.jp/smalruby3-editor/<branch>/`・prod の API）と develop 版
（`smalruby.jp/smalruby3-editor/`）の出力はやめた。入口の `smalruby.jp/smalruby3-editor/` は、`?` と `#` を引き継いで
`https://smalruby.app/` へ転送するページにしてある（gh-pages ブランチの `index.html`）。ほかの残っているファイル
（旧プレビューの一部など）は消さずに置いてあり、CI からはもう更新されない。本番（smalruby.app）は `build-and-deploy` が
S3 + CloudFront へ出す（`docs/hosting/README.md`）。

- ブランチ単位の `concurrency` はワークフロー全体のまま（プレフィックスが分かれているので、
  ブランチ間で競合しない）。
- fork からの PR・`dependabot/` / `renovate/`・`hotfix/` / `main` / `master` では出さない。
- Environment `stg` の Variables `PREVIEW_DEPLOY_ROLE_ARN` / `PREVIEW_BUCKET_NAME` /
  `PREVIEW_DISTRIBUTION_ID`（上の Output の値）が未設定なら、警告を出してプレビューを飛ばす
  （PR は失敗させない）。登録は `bin/gh-admin variable set <NAME> --env stg --body <value>`。

片付け（`preview-cleanup.yml`）:

- PR を閉じたら、その head ブランチの `<slug>/` を消す。
- 片付けでは invalidation しない。消したプレビューがしばらくキャッシュに残っても、閉じた PR のプレビューなので困らない。
  PR を閉じるたびに invalidation すると、月に 3,000 パスほどになり、無料の枠（月 1,000 パス）を超える。
  ロールの `cloudfront:CreateInvalidation` は残してある（使わないだけ）。
- 週 1 回（月曜 03:00 JST）、`git ls-remote --heads` に無いブランチのプレフィックスを消す。
  `develop` とルートのファイル（`auth-redirect.*`）は消さない。消し漏れの保険は上のライフサイクル（365 日）。

## デプロイ

stg / prod とも GitHub Actions の `Deploy Infra`（`.github/workflows/deploy-infra-stg.yml`）から出す
（`.claude/rules/infra/development.md`）。この workflow は repo Secrets の `.env` を使うので、
次の 2 つを登録しておく:

| Secret | 置き場所 | 内容 |
|---|---|---|
| `INFRA_STG_DOTENV_SMALRUBY_WEB_HOSTING` | repo Secrets | `infra/smalruby-web-hosting/.env.stg` |
| `INFRA_PROD_DOTENV_SMALRUBY_WEB_HOSTING` | Environment `prod` の Secrets | `infra/smalruby-web-hosting/.env.prod` |

```bash
bin/gh-admin secret set INFRA_STG_DOTENV_SMALRUBY_WEB_HOSTING < infra/smalruby-web-hosting/.env.stg
bin/gh-admin secret set INFRA_PROD_DOTENV_SMALRUBY_WEB_HOSTING --env prod < infra/smalruby-web-hosting/.env.prod
```

`.env` の中身は `STAGE` だけでよい（`infra/smalruby-web-hosting/.env.example`）。

Secrets が無いままマージすると、`Deploy Infra` のこのプロジェクトのジョブだけが「何を登録すべきか」を
示して失敗する（ほかのプロジェクトは進む）。

### prod のデプロイ

prod には本番の配信基盤（上の「本番の配信基盤（prod）」）と `smalruby.app` のゾーンがある。追加だけの差分なので、develop への
マージで `Deploy Infra` が自動で出す。削除・置き換えを含む差分は自動では出ず、人間が
承認つきの手動起動で出す（[infra のデプロイ経路](../infra-deploy/README.md) の「削除・置き換えを人間の承認で出す」）。
prod にプレビュー用のリソースはできない。


## テスト

```bash
cd infra/smalruby-web-hosting
npm install
npm test                                  # aws-cdk-lib/assertions によるスタックのテスト
npx cdk synth --context stage=stg
npx cdk synth --context stage=prod
```

テストは「stg にゾーンがあり `RETAIN`・論理 ID が変わらない」「NS と ID を Output」
「バケットが非公開・SSL 必須・ライフサイクルあり」「証明書が us-east-1」「CloudFront が OAC・
代替ドメイン・viewer-request 関数つき」「ALIAS にワイルドカードが無い」「CI 用ロールの信頼と権限が
最小」「prod にはプレビュー用の資源が無く、本番の配信基盤（非公開・バージョニングあり・いまの版を消さない・
独自ドメインも証明書も無い・develop だけを信頼するロール）と、アクセスログのバケット（非公開・暗号化・
保持期間で消える・CI 用ロールから触れない）がある」「stg2 には何も作らない」を確かめる。`test/site-zone.test.ts` は「prod に `smalruby.app` のゾーンが 1 つあり `RETAIN`・論理 ID が変わらない」「写した
レコードがお名前.com の値と同じ（apex の A だけ TTL 300）」「apex の NS / SOA・`everdiary`・ワイルドカードが無い」
「stg / stg2 にはこのゾーンが無い」を確かめる。`test/preview-viewer-request.test.ts` は
CloudFront Function の実コード（本番とプレビューで共用）を評価して URI の書き換え（gui の JS の `.br` / `.gz` を含む）を確かめる。
`test/site-viewer-response.test.ts` / `test/preview-viewer-response.test.ts` は viewer-response 関数のヘッダ（HSTS / nosniff・`Vary`）を確かめる。

CI（`.github/workflows/ci-infra.yml` の `[web-hosting] Unit Tests` / `CDK Build & Synth` /
`Security Audit`）が、`infra/**` を変える PR と push で同じテストと、stg / prod 両方の `cdk synth` を行う。

## 主要ファイル

| ファイル | 役割 |
|---|---|
| `infra/smalruby-web-hosting/bin/smalruby-web-hosting.ts` | エントリポイント。stage とスタック名を決める |
| `infra/smalruby-web-hosting/lib/web-hosting-stack.ts` | スタック本体（stg: ホストゾーン・プレビューの配信基盤・CI 用ロール / prod: 本番の配信基盤 `createSiteDelivery()`・ゾーン `createSiteZone()`） |
| `infra/smalruby-web-hosting/lib/site-zone-records.ts` | `smalruby.app` のゾーンに写すレコードの値（お名前.com と同じ） |
| `infra/smalruby-web-hosting/lib/functions/preview-viewer-request.js` | viewer-request の CloudFront Function のコード（ディレクトリの URL → `index.html`、拡張子の無い URL → `/<path>/` へ 301、`/ja.html` → `/` へ 301、gui の JS → `.br` / `.gz`）。本番とプレビューで共用（関数のリソースは別） |
| `infra/smalruby-web-hosting/lib/functions/site-viewer-response.js` | 本番の viewer-response の CloudFront Function のコード（HSTS / nosniff・圧縮版に `Vary`） |
| `infra/smalruby-web-hosting/lib/functions/preview-viewer-response.js` | プレビューの viewer-response の CloudFront Function のコード（圧縮版に `Vary` だけ） |
| `infra/smalruby-web-hosting/test/web-hosting.test.ts` | スタックのテスト |
| `infra/smalruby-web-hosting/test/site-zone.test.ts` | `smalruby.app` のゾーンのテスト（写したレコードの一覧・`RETAIN`・prod だけに作る） |
| `infra/smalruby-web-hosting/test/preview-viewer-request.test.ts` | viewer-request の CloudFront Function のテスト（本番とプレビューで共用） |
| `infra/smalruby-web-hosting/test/site-viewer-response.test.ts` / `preview-viewer-response.test.ts` | viewer-response の CloudFront Function のテスト |
| `.github/workflows/ci-cd.yml`（`preview-deploy`） | プレビューを stg の値でビルドして置く |
| `.github/workflows/preview-cleanup.yml` | プレビューの片付け |
| `scripts/preview-slug.mjs` | ブランチ名 → slug |
