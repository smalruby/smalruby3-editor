---
name: bug-report
description: プログラム不具合報告 (smalruby-bug-report) を DynamoDB から取得し、添付作品を S3 からダウンロードして GitHub Issue 化し、対応後に状態・返信を報告者へ書き戻す。管理者の追加/削除も行う。
argument-hint: "[サブコマンド: list | show <reportId> | issue <reportId> | reply <reportId> | admins | add-admin <email> | remove-admin <email>] [stg|prod（デフォルト: prod）]"
---

# /bug-report - 不具合報告トリアージワークフロー

> **ホストの Claude で動かす。devcontainer（autopilot が動く場所）では動かさない。** 本番のデータを見るため。コンテナの AWS のユーザーは Bot の鍵しか読めない（`.claude/rules/host-handoff.md` の「コンテナとホストの役割」）。

`infra/smalruby-bug-report` に届いたプログラム不具合報告を、開発者 (管理者) が
処理するためのワークフロー。**AWS クレデンシャル必須**（DynamoDB / S3 を直接操作する）。
報告者のアプリ内「私の不具合報告」には、ここで書き戻した `status` / `developerReply`
がそのまま表示される。

> 機能全体の設計は `docs/bug-report/README.md`、バックエンド詳細は
> `.claude/rules/infra/smalruby-bug-report.md` を参照。
> 関連 Issue: #731。

## 前提

- AWS クレデンシャル (devcontainer ではなく **ホスト側**で実行する)
- リージョン: `ap-northeast-1`
- テーブル名 / バケット名はステージで変わる:
  | リソース | prod | stg |
  |----------|------|-----|
  | 報告テーブル | `BugReports` | `BugReports-stg` |
  | 管理者テーブル | `BugReportAdmins` | `BugReportAdmins-stg` |
  | 作品バケット | `smalruby-bug-report` | `smalruby-bug-report-stg` |

以下では `$T` = 報告テーブル, `$A` = 管理者テーブル, `$B` = バケット, `$R` = `ap-northeast-1` とする。
prod がデフォルト。`stg` が引数で指定されたら `-stg` サフィックス付きを使う。

## 個人情報の取り扱い (重要)

- 報告には `ownerEmail`（報告者のメール）が含まれる。**GitHub Issue 本文にメールアドレスをそのまま書かない**。`/feedback` スキルと同様にマスキングする（例 `exa***@***.jp`）。
- 添付作品 (sb3) や説明文に個人情報が含まれうる。Issue には作品を直接添付せず、ローカルにダウンロードして開発者が手元で確認する。
- 報告者への返信 (`developerReply`) は子どもが読む前提でやさしい日本語にする。

---

## Phase 1: 未対応の報告を一覧する (`list`)

`open` / `in_progress` の報告を新しい順に表示する。

```bash
aws dynamodb query \
  --region ap-northeast-1 \
  --table-name BugReports \
  --index-name entityType-createdAt-index \
  --key-condition-expression "entityType = :e" \
  --expression-attribute-values '{":e":{"S":"bugReport"}}' \
  --scan-index-forward false \
  --output json
```

各報告について以下を表で示す: `reportId`(先頭8桁) / `status` / `createdAt` / `ownerProvider` /
`projectName` / 説明文の先頭60字 / `developerReply` の有無。`ownerEmail` はマスクして表示。

**`hiddenByOwner` バッジ**: `hiddenByOwner === true` の報告には 🙈「報告者が一覧から非表示」を
付ける。報告者はもうこの報告を自分の一覧で見ていない（「もういいや」or「対応済みと判断」）が、
**サーバーには残っており対応は継続できる**。クローズ (`wont_fix`) してよいかの判断材料にする。
非表示でも勝手に消さない — 報告者の意思とサーバー保持は別物。

`status` でフィルタしたい場合はクライアント側で絞る (open のみ等)。

---

## Phase 2: 1 件の詳細表示と作品ダウンロード (`show <reportId>`)

```bash
# メタデータ
aws dynamodb get-item --region ap-northeast-1 --table-name BugReports \
  --key '{"reportId":{"S":"<reportId>"}}' --output json

# 作品とスクショをローカル (tmp/bug-report/<reportId>/) にダウンロード
mkdir -p tmp/bug-report/<reportId>
aws s3 cp s3://smalruby-bug-report/<reportId>/project.sb3 tmp/bug-report/<reportId>/ --region ap-northeast-1
aws s3 cp s3://smalruby-bug-report/<reportId>/thumbnail.png tmp/bug-report/<reportId>/ --region ap-northeast-1
# screenshotCount 個のスクショ
aws s3 cp s3://smalruby-bug-report/<reportId>/ tmp/bug-report/<reportId>/ --recursive --exclude "*" --include "screenshot-*.png" --region ap-northeast-1
```

- `tmp/` 配下に保存する（`.gitignore` 済み）。
- 説明文・`appContext`（rubyVersion, url 等）・`userAgent` を整形して表示し、再現の手がかりにする。
- ダウンロードした `project.sb3` は smalruby エディタにドラッグ&ドロップ、または
  `http://localhost:8601` で開いて再現確認する。

---

## Phase 3: GitHub Issue 化する (`issue <reportId>`)

報告を smalruby/smalruby3-editor の Issue にする。本文は **Write ツールで一時ファイル**に
書いてから `gh issue create --body-file` で作成する（シェルエスケープ回避。git-workflow.md 参照）。

### 公開の Issue に書かないこと（必ず守る）

smalruby3-editor は**公開リポジトリ**で、報告者の多くは子ども。説明には名前・学校名・クラスが入ることがある。
同意の画面は「説明の要点（個人情報をのぞいたもの）を、開発の記録として公開することがある」とだけ伝えている。

- **報告者の説明（`description`）をそのまま引用しない**（`> <description>` の形で写さない）。
  AI が、再現に要る事実（どの画面で・何をしたら・どうなったか・期待したこと）だけを、AI の言葉で要約して書く。
- 次の情報は、要約にも、ほかのどの欄にも書かない:
  - 名前（ニックネーム・アカウント名を含む）・学校名・学年とクラス・席番号
  - メールアドレス（**マスクした形でも書かない**）
  - URL のクエリ（`?classcode=...` など。URL はパスまでにする）・参加コード・クラスコード
  - 作品の中のスプライト名・変数名などに個人を特定できる語が入っているときは、その語も書かない
- 要約できない・要約すると意味が変わる説明は、「説明の原文は bug-report のストレージを参照」とだけ書く。
- 原文は bug-report のストレージ（DynamoDB の `BugReports`。管理者だけが見られる）にある。Issue から原文を参照するときは
  reportId で辿れるようにする。
- 迷ったら書かない。

Issue 本文テンプレート:

```markdown
## 不具合報告 (bug-report #<reportId 先頭8桁>)

報告日時: <createdAt>
Rubyバージョン: <appContext.rubyVersion>
環境: <userAgent>

## 内容（AI による要約）

<再現に要る事実だけを、AI の言葉で 1〜5 行。個人情報を書かない。報告者の説明をそのまま引用しない>

説明の原文は bug-report のストレージを参照（管理者のみ）。

## 添付

- 作品 / サムネ / スクショは bug-report ストレージに保管（管理者のみアクセス可）。
  ローカル確認: `tmp/bug-report/<reportId>/`
- reportId: `<reportId>`（フル）

## 再現確認

- [ ] 作品を開いて再現した
- [ ] 原因を特定した
```

- 報告者のログインの種類（`ownerProvider`）とメールアドレスは Issue に書かない。報告者への連絡は Phase 4 の
  書き戻し（アプリ内「私の不具合報告」）で行う。
- 作成の前に、本文を読み直して上の「書かないこと」が入っていないかを確かめる。

作成後、Issue 番号を報告に紐づけたい場合は `developerReply` の下書きに含めず、対応完了時に
Phase 4 で報告者向けのやさしい返信を書く（Issue URL は内部管理用、報告者には出さない）。

---

## Phase 4: 状態と返信を書き戻す (`reply <reportId>`)

報告者のアプリ内「私の不具合報告」に反映される。`status` を `resolved` / `wont_fix` に
すると **対応完了後 N 日 (RESOLVED_TTL_DAYS) で自動削除** される（TTL が付く）。

**`hiddenByOwner = false` を必ず併せて立てる**: 報告者がすでに一覧から非表示にしていても、
状態変更・返信は見せたいので再表示する。API ハンドラ (`PATCH /admin/bug-reports/{id}`) は
自動でこれを行うが、ここでの DynamoDB 直接更新では **手動で含める**（漏らすと、開発者が
対応したのに報告者の一覧に出てこない）。

```bash
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
TTL=$(( $(date +%s) + 30*24*60*60 ))   # resolved/wont_fix のときだけ付与

# resolved にして返信を書き戻す例（hiddenByOwner=false で再表示も込み）
aws dynamodb update-item --region ap-northeast-1 --table-name BugReports \
  --key '{"reportId":{"S":"<reportId>"}}' \
  --update-expression "SET #st = :st, developerReply = :dr, hiddenByOwner = :unhidden, updatedAt = :ua, #ttl = :ttl" \
  --expression-attribute-names '{"#st":"status","#ttl":"ttl"}' \
  --expression-attribute-values "{
    \":st\":{\"S\":\"resolved\"},
    \":dr\":{\"S\":\"<やさしい日本語の返信>\"},
    \":unhidden\":{\"BOOL\":false},
    \":ua\":{\"S\":\"$NOW\"},
    \":ttl\":{\"N\":\"$TTL\"}
  }"
```

- `in_progress` にするだけ（返信なし）なら `developerReply` と `#ttl` を省く。`hiddenByOwner = :unhidden`
  は **状態だけ更新するときも残す**（再表示のため）。
- `status` は `open` / `in_progress` / `resolved` / `wont_fix` のいずれか。
- 返信文は子ども向け。例:「ほうこくありがとう！◯◯がなおりました。さいしんよみこみでつかえます。」

書き戻し後、報告者が同じ Google/Microsoft アカウントでログインして「私の不具合報告」を
開くと、新しい状態と返信が表示されることを確認する（任意。Playwright で stg 検証可能）。

---

## Phase 5: 管理者の管理 (`admins` / `add-admin <email>` / `remove-admin <email>`)

複数管理者の基盤。管理者は **verified email** で照合される（`BugReportAdmins` テーブル +
`BOOTSTRAP_ADMIN_EMAILS` env）。ブートストラップ管理者はテーブルに行が無くても管理者。

```bash
# 一覧
aws dynamodb scan --region ap-northeast-1 --table-name BugReportAdmins --output json

# 追加（email は小文字に正規化して保存）
aws dynamodb put-item --region ap-northeast-1 --table-name BugReportAdmins \
  --item "{\"email\":{\"S\":\"$(echo '<email>' | tr '[:upper:]' '[:lower:]')\"},\"addedBy\":{\"S\":\"<自分のemail>\"},\"addedAt\":{\"S\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}}"

# 削除（ブートストラップ管理者は env 由来なのでテーブル削除しても管理者のまま）
aws dynamodb delete-item --region ap-northeast-1 --table-name BugReportAdmins \
  --key "{\"email\":{\"S\":\"$(echo '<email>' | tr '[:upper:]' '[:lower:]')\"}}"
```

将来 in-app 管理ダッシュボード UI が入ると、これらは管理者本人が GUI から実行できる
ようになる（本スキルは当面の運用手段）。

---

## 注意・ハマりどころ

- **メールのマスキングを忘れない**: Issue・ログに生のメールを残さない。
- **TTL は terminal status のときだけ**: `open`/`in_progress` に戻すと TTL を REMOVE する
  （API の PATCH は自動でそうするが、CLI で直接触るときは手動で消す: `REMOVE #ttl`）。
- **prod / stg の取り違え注意**: デフォルト prod。stg を触るときは必ず `-stg` サフィックス。
- **S3 は presigned のみ公開**: バケットは Block Public Access 全 ON。`aws s3 cp` は
  クレデンシャル経由でアクセスする（presigned URL は不要）。
- **ダウンロードファイルは `tmp/` 配下**に置く（リポジトリを汚さない）。
