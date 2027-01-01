# infra のデプロイ経路

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された仕組み

CDK プロジェクト（`infra/*`）を stg / prod へ反映する経路をまとめる。**どちらも GitHub Actions
`Deploy Infra`（`.github/workflows/deploy-infra-stg.yml`）から出す**。

| 環境 | いつ | 対象 | 直列化 |
|---|---|---|---|
| **stg** | PR に `deploy-stg` ラベル / develop への push / 手動起動 | 変更された infra プロジェクト | `concurrency` でスタック単位にキュー |
| **prod** | **develop へのマージ（push）で、stg が全部成功したあと** | 変更された infra プロジェクトのうち、prod と差分があるもの | 同上（`infra-deploy-prod-<project>`） |
| prod（例外） | 自動デプロイが「削除・置き換え」を検知して止めたとき | 止まったプロジェクトを 1 つずつ | 同上。**人間**が `Deploy Infra` を手で起動して承認する（下の「削除・置き換えを人間の承認で出す」）。手元からの `cdk deploy` は予備 |

## なぜ分けるのか

stg は**共有資源**で、人間と複数の autopilot worker が同時に触りうる。ローカルから各自が
`cdk deploy` すると、片方のデプロイ中にもう片方が入って CloudFormation の更新が中断する。
Actions に集約すれば `concurrency`（`cancel-in-progress: false`）でキュー化でき、
**実行中のデプロイを打ち切らずに**直列化できる。CloudFormation 自身も同一スタックの同時
UPDATE を拒否するので、二重の保険になる。

prod も同じ理由で Actions に寄せる。手作業だと、マージの前後どちらで出したか・出し忘れが
人によってぶれる。infra は「**後方互換な変更だけを GUI より先に develop へ入れる**」運用
（`.claude/rules/infra/development.md` の infra-first）なので、マージしたら自動で prod に出してよい
（授業で使う infra は授業の時間の外。下の「授業の時間」）。
そのうえで、壊しうる変更は機械的に止める（下の「prod の安全装置」）。

## 使い方

### マージ前に stg で確認したい（DoD）

1. PR に **`deploy-stg`** ラベルを付ける。
2. `Deploy Infra` が走り、**変更された infra プロジェクトだけ**が stg へ出る。
3. workflow が PR に「どの SHA を stg に出したか」をコメントする。
4. **そのコメントの SHA が自分の PR のものであることを確認してから**動作確認する。
   別の PR があとからデプロイすると上書きされる（その場合は**もう一度ラベルを付ける**）。

> **ラベルは 1 回きりの操作**。run の完了時に workflow が自動で外す（成功・失敗どちらでも）。
> 付けっぱなしだと push のたびに再デプロイされてしまうため、外す作業は人間に任せていない。
> もう一度 stg に載せたいときは、そのつど付け直す。

### マージ後

`develop` への push に `infra/**` の変更が含まれていれば自動で stg へ出る。これにより
**stg が PR ブランチの状態のまま取り残されない**。

### prod へ出す（自動）

develop へのマージで、stg のあとに `[<project>] deploy prod` が走る。

1. `cdk diff --context stage=prod` を取り、ジョブの要約（Summary）に残す。
2. **差分が無ければ**何もしない。
3. **削除（`[-] AWS::...`）や置き換え（`requires replacement` / `may be replaced`）を含む**なら、
   出さずに失敗する（下の「prod の安全装置」）。
   ただし `AWS::Lambda::Version` の削除は除く。エイリアス経由で呼ぶ Lambda（`currentVersion`）は
   コードを変えるたびに新しいバージョンを作って古いものを消すので、通常のコード更新で必ず出る。
4. それ以外は `cdk deploy --context stage=prod` する。
5. 全プロジェクトが成功したら、マージした PR が `Refs #N` で参照している **🧱 infra の Issue を閉じる**。
   後続の GUI Issue（`autopilot-after: #N`）はこれを待っているので、ここで動き出す。
6. 失敗したら、マージした PR に「prod に出せなかった」とコメントする（infra の Issue は開いたまま）。

stg が 1 つでも失敗したら prod には進まない。

### 授業の時間（授業で使う infra）

授業で使う infra の prod は、授業の時間
（repo の Variables の `CLASS_HOURS`。既定 `mon-fri 08:00-17:00`・日本時間）には出さない（`docs/adr/0011-deploy-to-production-outside-class-hours.ja.md`）。
対象は `smalruby-mesh-v2`・`smalruby-web-hosting`・`smalruby-classroom`・`smalruby-api`・`smalruby-rubytee-relay`
（正は `scripts/release-gate.mjs` の `PROTECTED_INFRA_DIRS`）。`smalruby-bug-report`・`smalruby-admin` などは対象外で、マージのあとすぐ出る。

1. `[<project>] deploy prod` が、出す直前に `scripts/release-gate.mjs --window --projects <project>` で時刻を見る。
   授業の時間なら、`cdk diff` も `cdk deploy` もせずに終わる（ほかのプロジェクトはそのまま出る）。
2. `prod に出した infra Issue を閉じる` が、マージした PR に `⏳ prod-after-school` を付け、PR と 🧱 infra の Issue に
   「まだ出していない」とコメントする。Issue は閉じない（後続の GUI Issue は待ったまま）。
3. 定期実行（schedule。1 時間に 4 回頼むが、GitHub が間引くので数時間あくことがある）が、授業の時間の外に、そのラベルの PR の授業で使う infra だけを prod へ出す（stg は push のときに済んでいる）。
   出せたら Issue を閉じ、ラベルを外す。失敗したら PR に知らせてラベルを外す（くり返さない。人間が見て出す）。
   定期実行は stg を通さずに develop の先頭を出すので、その PR のマージのあとに同じプロジェクトが develop で変わっていたら
   出さない（あとの変更が stg を通ったかを確かめられないため）。PR に知らせてラベルを外し、あとの変更の Deploy Infra（stg → prod）に任せる。
   その PR の 🧱 infra の Issue は、prod に出たのを確かめてから人間が閉じる。
   ラベルの付いた PR のファイルに授業で使う infra が無いとき（名前を変えたファイルの前のパスも見る）も、出すものが無いので
   PR に知らせてラベルを外す。PR のファイルを読めなかったときは、ラベルを残したまま失敗にして、次の定期実行でやり直す。
4. 1 と 3 で `scripts/release-gate.mjs --window` が失敗したとき・出力を読めないとき（空・JSON でない・値が無い・形が違う）は、
   「授業の時間の外」・「出す」の側に倒さずに、段を失敗で終えて `::error` に理由を出す（授業で使う infra は prod へ出さない）。

急ぐときは、上の手動の起動（`projects` に 1 つ・`allow_risky_prod`）で、差分を読んで承認すれば授業の時間でも出せる。

### prod の安全装置（削除・置き換え）

リソースの削除や置き換えは、いま動いている prod の画面や、古い画面を開いたままの生徒、
保存済みのデータを壊しうる。infra-first の運用では「削除・改名は GUI が移行したあとに別の
Issue で（Contract）」なので、自動デプロイでは出さない。止まったら人間が差分を読み、
問題が無ければ、下の「削除・置き換えを人間の承認で出す」で出す。

出したら、残っている 🧱 infra の Issue は人間が閉じる。

### 削除・置き換えを人間の承認で出す（手動起動）

prod の `.env` の正は Environment `prod` の Secrets で、手元には置かない。そのため、止まった変更も
`Deploy Infra` から出す。**人間が** 1 プロジェクトずつ手で起動する（Bot は `workflow_dispatch` ができない）。

```bash
gh workflow run 'Deploy Infra' --repo smalruby/smalruby3-editor --ref develop \
  -f projects=<project> -f allow_risky_prod=true
```

1. stg に出す（Environment `stg-infra` の承認。stg はもう最新なら差分は無い）。
2. `[<project>] prod diff（削除・置き換えを含む）` が prod の `cdk diff` をジョブの要約に出す。**出さない。**
3. `prod に削除・置き換えを出す承認` が Environment `prod-risky` で止まる。人間は 2. の要約を読み、
   想定した差分だけなら承認する（違えば Reject）。
4. `[<project>] deploy prod（削除・置き換えを含む）` が、もう一度 `cdk diff` を取って 2. と同じかを確かめ
   （`scripts/infra/normalize-cdk-diff.mjs` で進み具合の行を除いて比べる）、同じときだけ `cdk deploy` する。
   承認のあいだに prod やコードが変わっていたら、出さずに止まる（もう一度起動して読み直す）。

- `allow_risky_prod` のときは `projects` に 1 つだけ指定する（2 つ以上だと選定で止まる）。差分を 1 つずつ読むため。
- 1 つ出すごとに、そのプロジェクトのドメインが応答することを確かめてから次を起動する。
- develop へのマージ（push）の動きは変わらない（削除・置き換えがあれば止まる）。
- `prod-risky` は承認のためだけの Environment で、AWS のロールも Secrets も持たない。AWS に触れるのは、
  これまでと同じ Environment `prod` を通るジョブだけ（ロールの信頼条件を変えなくてよい）。
- 手元から出す（ホスト用の clone で `.env.prod` を置いて `cdk deploy`）のは、workflow が使えないときの予備にする。

### 作品をスマホで開ける時間を変える（Variables の `PLAY_SHARE_MINUTES`）

クラスの作品をスマホで開ける時間は、repo の Variables の `PLAY_SHARE_MINUTES`（分）で変えられる。コードは直さない。
無い・空・数でない・0 以下のときは 60 分、上限は 1 日（読み方の正は `infra/smalruby-classroom/lambda/play-share-lib.ts` の `playShareSeconds`）。

1. 人間が Variables に数字を入れる（Settings → Secrets and variables → Actions → Variables）。
   Environment の `stg-infra` / `prod` に同じ名前の Variables を置くと、その段ではそちらが使われる。
2. **Variables を変えただけでは、Lambda に届かない。** 次のどちらかで `smalruby-classroom` が出たときに届く。
   - 次に `infra/smalruby-classroom` の変更が develop に入ったとき（stg → prod。prod は授業の時間の外）。
   - すぐ届けたいとき: 人間が手で起動する。stg に出たあと、prod の差分を読んで承認する（上の「削除・置き換えを人間の承認で出す」と同じ流れ）。

     ```bash
     gh workflow run 'Deploy Infra' --repo smalruby/smalruby3-editor --ref develop \
       -f projects=smalruby-classroom -f allow_risky_prod=true
     ```

- 手動の起動では、承認を待つあいだに Variables を変えない。承認した差分と変わるので、出さずに止まる。
- `Deploy Infra` から出すときは Variables だけを見る。stg / prod の `.env` の Secrets に `PLAY_SHARE_MINUTES` を書いても使われない
  （workflow が渡した値が、空でも `.env` より先に決まるため）。
- 予備の、手元から出すときは、反対に Variables を読まない。`.env` に同じ数字を書いてから出す（書かないと 60 分に戻る）。

## 初期セットアップ（人間の作業・1 回だけ）

workflow は前提が未設定だと**理由を明示して失敗する**。以下を用意する。

### 1. GitHub OIDC 用の IAM ロール

AWS 側に GitHub の OIDC プロバイダ（`token.actions.githubusercontent.com`）と、そこから
AssumeRole できるデプロイ用ロールを作る。信頼ポリシーは**このリポジトリに絞る**。

```json
{
  "Effect": "Allow",
  "Principal": { "Federated": "arn:aws:iam::<account-id>:oidc-provider/token.actions.githubusercontent.com" },
  "Action": "sts:AssumeRoleWithWebIdentity",
  "Condition": {
    "StringEquals": { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },
    "StringLike": { "token.actions.githubusercontent.com:sub": "repo:smalruby/smalruby3-editor:*" }
  }
}
```

権限は CDK デプロイに必要な範囲（CloudFormation・S3 のアセットバケット・各サービス）。
**prod スタックを触らせない**なら、リソースやスタック名で条件を付ける。

作成したロール ARN を **repo Variables `AWS_DEPLOY_ROLE_ARN`** に登録する
（Settings → Secrets and variables → Actions → Variables）。

### 2. stg の env を Secrets に登録

`.env.stg` は gitignored なので CI からは見えない。**プロジェクトごとに**、`.env.stg` の中身を
そのまま **Environment `stg-infra` の Secrets** に入れる（repo の Secrets には入れない。下の 3.）。

| Secret 名 | 中身 |
|---|---|
| `INFRA_STG_DOTENV_SMALRUBY_ADMIN` | `infra/smalruby-admin/.env.stg` の全文 |
| `INFRA_STG_DOTENV_SMALRUBY_CLASSROOM` | 同上 |
| `INFRA_STG_DOTENV_SMALRUBY_BUG_REPORT` | 同上 |
| `INFRA_STG_DOTENV_SMALRUBY_MESH_V2` | 同上（`.env.stg`） |
| `INFRA_STG_DOTENV_SMALRUBY_RUBYTEE_RELAY` | 同上 |
| `INFRA_STG_DOTENV_SMALRUBY_API` | 同上 |
| `INFRA_STG_DOTENV_SMALRUBY_WEB_HOSTING` | 同上（中身は `STAGE=stg` だけでよい） |
| `INFRA_STG_DOTENV_SMALRUBY_STUDUINO_HEX` | 同上（秘密は無い。中身は `STAGE=stg` だけでよい） |

登録していないプロジェクトは、デプロイしようとした時点で**そのプロジェクトのジョブだけ**が
「何を登録すべきか」を示して失敗する（他のプロジェクトは進む）。

prod 用は **Environment `prod` の Secrets** に入れる（下の 4.）。repo Secrets には入れない。

### 3. GitHub Environment `stg-infra`

**Settings → Environments → New environment** で `stg-infra` を作る（**ブラウザで行う**）。
**Required reviewers に人間（メンテナー）を入れる**。stg のデプロイは PR のブランチのコードを AWS のデプロイの
ロールで動かすので、autopilot の worker（Bot）が `deploy-stg` のラベルを付けても、人間が Actions の画面で承認するまで動かない
（autopilot の脅威の洗い出しの T11。worker が操られたときに、自分のコードを AWS の権限で動かせないようにする）。

workflow の stg のデプロイのジョブは `environment: stg-infra` を使い、**AWS 側の信頼条件も
`sub = repo:smalruby/smalruby3-editor:environment:stg-infra` に依存している**（この Environment を
通るジョブ以外は AssumeRole できない）。`AWS_DEPLOY_ROLE_ARN` もこの Environment の Variables に置く。
プレビューのデプロイ（`ci-cd.yml` の `preview-deploy`）は、承認を挟まない別の Environment `stg` を使う。Environment があるとデプロイ履歴が GitHub 上に残り、
必要なら保護ルール（対象ブランチの制限・レビュー必須）も足せる。

> **API では作らない。** `PUT /repos/{owner}/{repo}/environments/{name}` は
> **`administration=write`** を要求する（`X-Accepted-Github-Permissions` で確認済み）。
> これはブランチ保護やリポジトリ設定の変更まで含む強い権限なので、この一度きりの操作のために
> トークンへ付与しない。`bin/gh-admin` 用の PAT には **Secrets / Variables の書き込みだけ**を
> 持たせる（`.claude/rules/github-app-bot.md`）。

### 4. GitHub Environment `prod`（prod の自動デプロイ）

1. **Settings → Environments → New environment** で `prod` を作る（ブラウザで行う。理由は 3. と同じ）。
2. **Deployment branches** を **`develop` だけ**に制限する（PR ブランチから prod 用の権限に
   届かないようにする）。必要なら **Required reviewers** を付けると、prod へ出す直前に人間の
   承認を挟める。
3. AWS に **prod 用の IAM ロール**を作る。信頼ポリシーは Environment で絞る:

   ```json
   "StringEquals": {
     "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
     "token.actions.githubusercontent.com:sub": "repo:smalruby/smalruby3-editor:environment:prod"
   }
   ```

   権限は stg 用と同じく CDK デプロイに必要な範囲（同じアカウントなら stg 用ロールを流用せず、
   prod 用を分けると「stg の権限で prod を触れない」状態を保てる）。
4. Environment `prod` の **Variables** に `AWS_DEPLOY_ROLE_ARN`（3. のロール ARN）を登録する。
   ジョブが `environment: prod` のとき、Environment の値が repo Variables より優先される。
5. Environment `prod` の **Secrets** に、プロジェクトごとの prod 用 `.env` の全文を登録する:

   | Secret 名 | 中身 |
   |---|---|
   | `INFRA_PROD_DOTENV_SMALRUBY_ADMIN` | `infra/smalruby-admin/.env.prod` |
   | `INFRA_PROD_DOTENV_SMALRUBY_CLASSROOM` | `infra/smalruby-classroom/.env.prod` |
   | `INFRA_PROD_DOTENV_SMALRUBY_BUG_REPORT` | `infra/smalruby-bug-report/.env.prod` |
   | `INFRA_PROD_DOTENV_SMALRUBY_MESH_V2` | `infra/smalruby-mesh-v2/.env.prod`（旧名 `.env.production` のままでも中身は同じ） |
   | `INFRA_PROD_DOTENV_SMALRUBY_RUBYTEE_RELAY` | `infra/smalruby-rubytee-relay/.env.prod` |
   | `INFRA_PROD_DOTENV_SMALRUBY_API` | prod 用の `.env`（無ければ `STAGE=prod` の 1 行） |
   | `INFRA_PROD_DOTENV_SMALRUBY_WEB_HOSTING` | `infra/smalruby-web-hosting/.env.prod`（`STAGE=prod` だけでよい） |
   | `INFRA_PROD_DOTENV_SMALRUBY_STUDUINO_HEX` | `STAGE=prod` だけでよい（秘密は無い） |

   ```bash
   bin/gh-admin secret set INFRA_PROD_DOTENV_SMALRUBY_CLASSROOM --env prod < infra/smalruby-classroom/.env.prod
   ```

   **`DEV_BYPASS_TOKEN` を入れない**（prod に設定されていると stack が throw して失敗する）。

未設定のまま develop に infra の変更が入ると、prod のジョブが「何を登録すべきか」を示して
失敗し、マージした PR にその旨をコメントする（stg は出る）。

### 5. GitHub Environment `prod-risky`（削除・置き換えの承認）

「削除・置き換えを人間の承認で出す」の承認だけに使う。

1. **Settings → Environments → New environment** で `prod-risky` を作る（ブラウザで行う。理由は 3. と同じ）。
2. **Required reviewers に人間（メンテナー）を入れる**。「Prevent self-review」は付けない
   （起動するのも承認するのも同じ人間なので、付けると承認できない）。
3. **Deployment branches** を **`develop` だけ**に制限する。
4. Variables・Secrets は入れない。AWS の信頼条件にも足さない（このジョブは AWS に触れない）。

## 関連

- 規約: `.claude/rules/infra/development.md`（デプロイ経路・infra-first の手順）
- autopilot: `.claude/rules/autopilot/prompts.md`（worker は `cdk deploy` を実行しない）
- workflow: `.github/workflows/deploy-infra-stg.yml`
