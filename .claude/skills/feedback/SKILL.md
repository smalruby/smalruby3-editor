---
name: feedback
description: Google Form のフィードバック（Google Spreadsheet からコピー）を GitHub Discussions の Feedback カテゴリに転記する。
argument-hint: "<TSV形式のフィードバックデータ（スプレッドシートからコピー）>"
---

# /feedback - フィードバック転記ワークフロー

Google Form 経由で収集されたユーザーフィードバックを、`smalruby/smalruby3-editor` の GitHub Discussions の Feedback カテゴリに転記する。

## 先に知っておくこと

- **投稿先**は `smalruby/smalruby3-editor` の Discussions の Feedback カテゴリ（以前の `smalruby3-develop` ではない）。
  使う id は次のとおり（変わったら、下の「id の調べ方」で取り直して、ここを直す）。

  | 何 | id |
  |---|---|
  | repository（smalruby3-editor） | `R_kgDOQ6YjUw` |
  | category Feedback | `DIC_kwDOQ6YjU84DNuMT` |
  | label `close` | `LA_kwDOQ6YjU88AAAADJeq9JA` |

- **書きこみの名義**: Bot（GitHub App）は Discussions に書く権限が無い（`Resource not accessible by integration` で断られる）。
  Discussion の作成・コメント・題名の変更・ラベルは、**ホストの Claude が人間の名義の gh**（`env -u GH_TOKEN gh ...`）で行う。
  コンテナの AI は書けない（コンテナには人間の書きこみのトークンが無い）ので、ホストで動かす。
  読み取り（重複チェック・id の取得）は `bin/bot-gh` でもよい。
- **作業ファイル**はセッションの scratchpad（作業用のディレクトリ。以下 `$SCRATCH`）に置き、`/tmp` に置かない。
- **答え方**: Discussions は報告者にあまり見られない。要望には、**画面・機能の改善で応えることを先にする**
  （Issue にする・人間と相談してモックアップを作る）。転記は記録として行い、回答のコメントは人間と相談して決める。
  特に、授業の画面を変えてほしい・元に戻してほしいという要望は、`.claude/rules/ui-mockup-first.md` に従って人間と相談する。

id の調べ方:

```bash
bin/bot-gh api graphql -f query='query { repository(owner: "smalruby", name: "smalruby3-editor") {
  id discussionCategories(first: 20) { nodes { id name } } labels(first: 50, query: "close") { nodes { id name } } } }'
```

投稿先は **smalruby/smalruby3-editor** の Discussions（https://github.com/smalruby/smalruby3-editor/discussions/categories/feedback ）。
旧リポジトリ smalruby3-develop の Discussions は写し終えたので使わない（`docs/discussions/README.md`）。

> **ホストの Claude で動かす。devcontainer（autopilot が動く場所）では動かさない。** コンテナの `gh` は公開リポジトリを読むだけのトークンで、
> Bot（GitHub App）も Discussions に書けない（`docs/discussions/README.md` の「権限」）。回答のスプレッドシートは利用者のメールアドレスを含むので、
> ホストと Google だけで扱う（`docs/forms/README.md` の「回答の扱い」）。

## 入力データ形式

`$ARGUMENTS` には Google Spreadsheet からコピーした TSV（タブ区切り）データを受け取る。

フォームの中身の正は `tools/forms/definitions/feedback.json`（手順は `docs/forms/README.md`）。
回答のスプレッドシートの列は、次の並び（タブ区切り）。後ろの列は、空のことが多い。

```
タイムスタンプ<TAB>メールアドレス<TAB>お問い合わせの種類<TAB>お問い合わせの内容[<TAB>不具合が発生するプログラム[<TAB>メールアドレス（任意）[<TAB>連絡先のメールアドレス]]]
```

- 2 列目の「メールアドレス」は、フォームがメールを集めていたころ（Google のログインが要った）の列。
  いまはメールを集めず（ログインなしで送れる）、ふつうの質問「メールアドレス（任意）」と、学校の相談だけの「連絡先のメールアドレス」で聞く。
  そのため新しい回答では 2 列目は空になり、メールは 6 列目か 7 列目に入る（どちらも空のこともある）。
- 1 行目に見出しの行があれば、列は見出しの名前で読む（並びが変わっても読みちがえない）。見出しの行は転記しない。

例:
```
2026/02/26 11:53:55	example@example.ed.jp	機能要望	｛なにかと言っているとき｝というブロックが欲しいです。
```

- メールが無い新しい回答では、2 列目が空になる（タブが 2 つ続く）。例:
  ```
  2026/12/18 9:04:07		不具合報告	ヒント通りにやってもできない
  ```
- 貼り付けの途中でタブが空白に化けることがある（`2026/12/18 9:04:07        不具合報告` のように空白が並ぶ）。
  タブが 1 つも無いときは、**2 つ以上続く空白**を列の区切りとして読む。空白の数では空の列を数えられないので、
  タイムスタンプ・種類（フォームの選択肢）・内容の順に、値の形で列を当てる（メールの形の値があればメールの列）。
  読み方に迷う行は、Phase 4 で人間に読み取った列を見せて確かめる。
- 内容やプログラムに改行があると、スプレッドシートからのコピーでは `"` で囲まれた複数行になる。`"` で囲まれた中の改行とタブは、列の区切りとして扱わない。
- 列の並びがちがう（フォームの質問を足した・並べかえた）ときは、先に `tools/forms/definitions/feedback.json` を見て、このスキルを直す。
- 複数行の場合はバッチ処理する。

---

## Phase 1: データのパースと検証

1. `$ARGUMENTS` をタブ文字で分割してパースする（上の `"` の決まりと、タブが空白に化けたときの決まりに従う）
2. 各行が 4〜7 列（タイムスタンプ、メールアドレス、種類、内容、プログラム、メールアドレス（任意）、連絡先のメールアドレス）であることを検証する。
   メールは 2 列目・6 列目・7 列目のうち、空でない最初のものを使う（無ければ「メールなし」）
3. **種類が「学校での導入・設定の相談（公開しません）」の行は転記しない**。Phase 4 で「転記しない行」として人間に示し、
   人間がメールで返す（学校の名前や設定の相談は公開しない約束をフォームに書いている）
4. パースに失敗した場合はエラーを表示し、正しい形式を案内する:
   ```
   データの形式が正しくありません。Google Spreadsheet の行をそのままコピー＆ペーストしてください。
   形式: タイムスタンプ<TAB>メールアドレス<TAB>お問い合わせの種類<TAB>お問い合わせの内容[<TAB>不具合が発生するプログラム[<TAB>メールアドレス（任意）[<TAB>連絡先のメールアドレス]]]
   ```

---

## Phase 2: 重複チェック

転記済みのフィードバックを二重に作成しないよう、既存の Discussion を確認する。

```bash
bin/bot-gh api graphql -f query='
  query {
    repository(owner: "smalruby", name: "smalruby3-editor") {
      discussions(categoryId: "DIC_kwDOQ6YjU84DNuMT", first: 50, orderBy: {field: CREATED_AT, direction: DESC}) {
        nodes {
          title
        }
      }
    }
  }
'
```

各行のタイムスタンプ（`YYYY/MM/DD HH:MM` 部分）が既存 Discussion のタイトルに含まれている場合はスキップ候補とする。

---

## Phase 3: Discussion の内容生成

各フィードバック行について以下を生成する。

### メールアドレスのマスク処理

本人が「自分の報告だ」と確かめられて、ほかの人には誰か分からない程度に伏せる。
本人が見分ける一番の手がかりは日時と原文なので、伏せ字は確かめの補助と考え、名前が分からないほうを優先する。

- **ローカルパート（`@` の前）**: 先頭 2 文字と最後の 1 文字を残し、あいだを `***` にする
  - 4 文字以下のときは先頭 1 文字だけを残す（`abc` → `a***`）
  - 先頭を 3 文字にしない。名前入りのアカウント（`tsujimura.kosuke...`）で名字が当てられるため
- **ドメイン（`@` の後）**:
  - 末尾の区分（`ed.jp` / `ac.jp` / `co.jp` / `ne.jp` / `or.jp` / `go.jp` / `lg.jp` / `<都道府県>.jp`。どれでもなければ最後のラベル）を残す
  - その直前のラベル（学校・市を表す部分）の先頭 3 文字だけを残し、`***<先頭3文字>***.<末尾の区分>` にする
  - それより前のラベル（`g.` / `i.` / `school.` / `city.` など）は出さない
  - 誰でも作れるメール（`gmail.com` / `icloud.com` / `outlook.com` / `outlook.jp` / `hotmail.com` / `yahoo.co.jp` / `yahoo.com`）はドメインをそのまま出す
- 例:
  - `s20180513@g.musashino-city.ed.jp` → `s2***3@***mus***.ed.jp`
  - `tanaka.taro@school.example-city.ed.jp` → `ta***o@***exa***.ed.jp`
  - `20192590@manabi.city.fukuyama.hiroshima.jp` → `20***0@***fuk***.hiroshima.jp`
  - `kc801164@kgc.keio.ac.jp` → `kc***4@***kei***.ac.jp`
  - `nabi.example@gmail.com` → `na***e@gmail.com`

### タイトル生成

```
YYYY/MM/DD HH:MM [お問い合わせの種類] お問い合わせの内容（50文字以内）
```

- タイムスタンプから秒を除去（`HH:MM` まで）
- お問い合わせの内容が50文字以内の場合はそのまま使用
- 50文字を超える場合は、内容を読んで50文字以内に要約する

### 本文生成

```markdown
YYYY/MM/DD HH:MM:SS に <マスク済みメール> からの smalruby.app への<お問い合わせの種類（ひらがな表記）>をいただきました。

\```text
<お問い合わせの内容（原文そのまま）>
\```

開発チームからの回答をお待ち下さい。
```

メールが無い行は、1 行目を「YYYY/MM/DD HH:MM:SS に smalruby.app への<お問い合わせの種類（ひらがな表記）>をいただきました。」にする（「<マスク済みメール> からの」を除く）。

プログラム（5 列目）があれば、内容のコードブロックのあとに、次を足す（無ければ足さない）:

```markdown
不具合が発生するプログラム:

\```ruby
<プログラム（原文そのまま）>
\```
```

**お問い合わせの種類の表記変換（タイトル→本文）:**

フォームの選択肢（`tools/forms/definitions/feedback.json`）ごと:

- ご不明な点 → ご質問
- 不具合報告 → 不具合報告
- 機能要望 → 機能要望
- その他 → お問い合わせ
- 学校での導入・設定の相談（公開しません） → 転記しない（Phase 1）
- 上記以外（「その他」が自由記入だった時期の答えなど）→ そのまま使用

---

## Phase 4: ユーザー確認

生成した Discussion のタイトルと本文をユーザーに提示し、承認を求める。

複数行の場合は全件をまとめて表示する。

```
以下の Discussion を作成します。よろしいですか？

---
### Discussion 1
**title:** 2026/02/26 11:53 [機能要望] ｛なにかと言っているとき｝というブロックが欲しいです。

**body:**
2026/02/26 11:53:55 に ex***e@***exa***.ed.jp からの smalruby.app への機能要望をいただきました。

(内容省略)
---

「OK」「はい」などで承認してください。修正が必要な場合はお知らせください。
```

ユーザーの明示的な承認を得てから Phase 5 へ進む。

---

## Phase 5: Discussion の作成

承認後、ホストの Claude が人間の名義の gh（`env -u GH_TOKEN gh api graphql`）で Discussion を作成する（Bot は Discussions に書けない。「先に知っておくこと」）。

**重要**: `-f body="$BODY"` は本文中の `%` や `!` が zsh でエスケープ問題を起こすため、必ず `-F` オプションでファイルから直接読み込む。

1. GraphQL クエリを `$SCRATCH/feedback-graphql-query.txt` に書き出す（初回のみ）:

```
mutation($title: String!, $body: String!) { createDiscussion(input: { repositoryId: "R_kgDOQ6YjUw", categoryId: "DIC_kwDOQ6YjU84DNuMT", title: $title, body: $body }) { discussion { url } } }
```

2. 各 Discussion の本文を Write ツールで `$SCRATCH/feedback-discussion-body-N.md` に書き出す

3. `-F` オプションでファイルを直接参照して API を呼び出す:

```bash
env -u GH_TOKEN gh api graphql \
  -F query=@"$SCRATCH/feedback-graphql-query.txt" \
  -F title='<タイトル>' \
  -F body=@"$SCRATCH/feedback-discussion-body-N.md"

rm "$SCRATCH/feedback-discussion-body-N.md"
```

4. 全件完了後にクエリファイルを削除:

```bash
rm "$SCRATCH/feedback-graphql-query.txt"
```

複数行の場合は1件ずつ作成し、各 Discussion の URL を記録する。
人間の名義で書くので、auto mode の確認で止まることがある。止まったら、ほかの件を先に済ませ、最後に人間の承認を得てから 1 回だけ呼び直す。

---

## Phase 6: 結果報告

作成した Discussion の URL をまとめてユーザーに報告する。
要望（特に画面の変更）は、転記で終わらせず、どう応えるか（Issue にする・人間と相談する）の案を続けて人間に出す。

```
以下の Discussion を作成しました:

1. [2026/02/26 11:53 [機能要望] ブロックが欲しい](URL)
2. ...

スキップした行（重複）:
- (該当行があれば表示)
```

---

## 回答コメントの投稿（転記後の運用）

作成済みの Discussion に開発チームの回答を投稿する場合（`$ARGUMENTS` に Discussion URL と回答方針が渡される場合）は、以下のルールに従う。

### 回答の前に

Discussions は報告者にあまり見られない。回答のコメントよりも、要望に応える画面・機能の改善を先に進める。
コメントは、対応の Issue ができた・直してデプロイしたなど、伝える中身ができたときに書く。
書きこみ（コメント・題名・ラベル）はすべて人間の名義の gh（`env -u GH_TOKEN gh`）で行う。

### 回答の言語

フィードバック原文が英語の場合は英語で回答する（指示があればそれに従う）。

### 対応するもの

1. `smalruby/smalruby3-editor` に Issue を作成する（Feedback の Discussion URL を「関連」として本文に記載）
2. Discussion へのコメントに Issue URL を含める

### 対応しないもの（「対応しません」「予定はありません」と回答するもの）

回答コメントの投稿に加えて、**必ず以下の 2 つを行う**:

1. **タイトルに「【回答済み】」prefix を付与する**（既存タイトルの先頭にそのまま付ける）:

   ```bash
   env -u GH_TOKEN gh api graphql -f query='mutation { updateDiscussion(input: { discussionId: "<discussion-node-id>", title: "【回答済み】<元のタイトル>" }) { discussion { title } } }'
   ```

2. **`close` ラベルを付与する**（label ID: `LA_kwDOQ6YjU88AAAADJeq9JA`）:

   ```bash
   env -u GH_TOKEN gh api graphql -f query='mutation { addLabelsToLabelable(input: { labelableId: "<discussion-node-id>", labelIds: ["LA_kwDOQ6YjU88AAAADJeq9JA"] }) { clientMutationId } }'
   ```

### 対応完了したもの（修正がデプロイされたもの）

修正完了・デプロイ済みを伝えるフォローアップコメント（PR リンク + 変更内容の要約 + リロード依頼）を投稿した上で、**必ず以下の 2 つを行う**:

1. **タイトルに「【修正済み】」prefix を付与する**（mutation は上記「対応しないもの」と同じ。prefix のみ異なる）
2. **`close` ラベルを付与する**（同上）

prefix の使い分け: 「【回答済み】」= 対応しないと回答してクローズ、「【修正済み】」= 修正を完了してクローズ。

### コメント投稿方法

本文は Write ツールで `$SCRATCH/comment-N.md` に書き出し、`-F body=@` で投稿する（Phase 5 と同じ理由）:

```bash
env -u GH_TOKEN gh api graphql \
  -F query='mutation($discussionId: ID!, $body: String!) { addDiscussionComment(input: { discussionId: $discussionId, body: $body }) { comment { url } } }' \
  -F discussionId='<discussion-node-id>' \
  -F body=@"$SCRATCH/comment-N.md"
```

discussion の node ID は以下で取得できる:

```bash
bin/bot-gh api graphql -f query='query { repository(owner: "smalruby", name: "smalruby3-editor") { discussion(number: <N>) { id title body url } } }'
```

投稿前に、全コメント・Issue の内容をユーザーに提示して承認を得ること（Phase 4 と同様）。

---

## エラーハンドリング

- GraphQL API エラーが発生した場合はエラー内容を表示し、リトライするか確認する
- `Resource not accessible by integration` は Bot のトークンで書こうとしたとき。人間の名義の gh（`env -u GH_TOKEN gh`）で書く
- 人間の名義の認証エラーの場合は、ホストで `env -u GH_TOKEN gh auth status` の実行を案内する
