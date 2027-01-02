# autopilot — 手順書・決まり・スキルの地図（ブラッシュアップの手引き）

> autopilot の全体は [`README.md`](README.md)。手順書を書くときの決まりは `.claude/rules/autopilot/prompts.md`、worker との契約は [`autonomous-contract.md`](autonomous-contract.md)。

AI に読ませる文がどこにあり、いつ読まれ、どれだけトークンを使うかをまとめる。直すときは、ここから始める。

## 1. worker が読むもの（読む順）

| 層 | 中身 | いつ | 直す所 |
|---|---|---|---|
| 1. 起動時の決まり | `CLAUDE.md` と、フェーズに要る `.claude/rules` | 毎回 | `src/worker-rules.js` の `WORKER_RULES`（どのフェーズに要るか） |
| 2. 外した決まりの案内 | 外した決まりの一覧・読むきっかけ・いつも守ること | 毎回（system prompt に足す） | 同じ表の `when` と `must`（文は自動で作る） |
| 3. 手順書 | `prompts/autopilot-<フェーズ>.md` | 毎回（最初に Read） | そのファイル |
| 4. 条件つきの手順 | `prompts/parts/*.md` | 手順書に書いたきっかけのとき | そのファイルと、指している手順書の 1〜3 行 |
| 5. `paths:` 付きの決まり | `.claude/rules/<分野>/` | 合うファイルを Read・Edit したとき（レビューは `scopedRuleFilesFor` で選んで読む） | 決まりの頭の `paths:` と `scripts/check-rule-paths.mjs` の `MUST_LOAD` |
| 6. docs | `docs/autopilot/*.md`・`docs/personas/` など | 手順書が指したとき | そのファイル |

- 1〜2 は**要求のたびに送られる**。1 回の作業は 10〜20 回ほど要求するので、ここを 1 減らすと、3〜6 を 1 減らすより効く。
- スキルの一覧と claude.ai のコネクター（Google Drive など）は、worker では切ってある（`src/settings.js` の `workerContext`）。
  手順書は Read で読むので、スキルは要らない。コネクターは、公開リポジトリの文を読んで動く worker を、人間の Drive などに届かせないためにも切る。
  artifact の道具（`mcp__claude-artifacts__*`）はコネクターではないので、切っても使える。
- 人間のメモリの目次は読み込まない。worker に要る知識は、メモリではなく手順書か docs に書く（[`compromise.md`](compromise.md) の「worker を人間のメモリに触れさせない」）。
- daemon は起動時に 2〜4 を写す（`snapshotRunAssets`）。**直したら、daemon を再起動するまで効かない。** 1 と 5 は worktree のブランチのものを読む。
- 写しが作れなかったとき・CLI の単発の実行では、決まりを外さずに全部を読む。

## 2. 手順書

| 手順書 | すること | 条件つきで読む parts |
|---|---|---|
| `triage` | 種類・大きさ・次の段を決める | `ask-human` |
| `understand` / `discuss` | 要件をはっきりさせる / 人間と方針を相談する | `ask-human` |
| `decompose` | EPIC を子に分ける | `ask-human` |
| `implement` | TDD で実装し、Draft PR を作る | `ask-human`・`workflow-files` |
| `review` | 敵対的レビューと直し | `ask-human`・`screen-sort` |
| `address-review` | 人間の指示・Must・落ちた CI に対応する | `ask-human`・`learnings-reason`・`screen-sort`・`small-pr-answers` |
| `verify` | DoD を画面で確かめる。「人間が先に見る」小さな PR は、前とあとの画面を撮る | `ask-human`・`small-pr-screens` |
| `resolve-conflict` | コンフリクトと取りこみの CI を直す | — |
| `release-check` | EPIC のリリース確認 | 段ごとに `release-check-collect` / `-verify` / `-result` |
| `recheck`・`task` | 外のものの確かめ直し・タスクの Issue | — |
| `learnings`・`learnings-review` | 学びを PR にする・PR の前に見直す | — |
| `design` | モニターから頼まれた EPIC の設計を 1 段だけ進める（GitHub に書かない。書くのは daemon・#6126） | — |
| `design-scenes` | その検証の場面を、仕様書だけを読んで書く。会話・試作・EPIC の番号を知らない別の worker（#6131） | — |
| `current-status`・`release-answer` | 現在地のページ・確認ページの答えを写す（Issue に属さない job） | — |
| `talk-propose` | 作る前に、人間に見せる案を書く（Issue に属さない job。`talk-sort` と同じ道具だけ） | いつも `talk-public` |
| `talk-answer` | EPIC・小さなタスクの所と「新しいアイデアを話す」で聞かれたことに答える（Issue に属さない job。`talk-sort` の道具に `note` が増える） | — |
| `talk-sort` | 人間が話したことの行き先を見分ける（Issue に属さない job。Bash も書きこみも使えない・[`talk.md`](talk.md)） | いつも `talk-sorting`・`talk-public` |

| parts | 読むとき |
|---|---|
| `ask-human` | 質問（`questions`）か頼み（`assist`）を返すと決めた・`two-way` を書く |
| `workflow-files` | push が `route=refused` で断られた |
| `learnings-reason` | PR のコメントに `autopilot-learnings-reason-request` の目印がある |
| `screen-sort` | develop 宛ての PR（`AUTOPILOT_EPIC_FLOW` が `1` でない）の結果を書く前 |
| `small-pr-answers` | develop 宛ての PR のコメントに `autopilot-release-review` の目印がある（address-review） |
| `small-pr-screens` | `verify` の手順 2 で `"shoot":true` と出た |
| `release-check-*` | リリース確認の段が決まった |
| `talk-sorting` | 人間が話した言葉の行き先を見分ける（見分けの決まりと手本。人間も直せるよう、手順書と分けてある） |
| `talk-public` | 公開の GitHub に出さないほうがよい言葉（見分けるときと、作る直前の見直しの両方が読む） |

## 3. セッション（人間と対話する AI）が使うもの

| スキル | すること | 分けたファイル |
|---|---|---|
| `autopilot` | 初期設定・enroll・決定ページ・運用 | `setup.md`・`enroll.md`・`epic-page.md`（モードが決まってから読む） |
| `check-autopilot` | 異常の診断と復旧 | — |
| `takeover-worker` | worker を止めてセッションで引き取る | — |
| `release-check` | リリース確認の人間の回 | — |
| `epic-design` | EPIC の設計と合意・後続の始め方 | `redesign.md` |

コードを直すときの決まりは `.claude/rules/autopilot/` の 4 つ。`development.md`（いつも）・`state-and-labels.md`（いつも）・
`prompts.md`（手順書・worktree・起動）・`github-api.md`（GitHub を読み書きするコード）。

## 4. 測る

```bash
tools/autopilot/bin/prompt-map              # 大きさの表（トークンの目安。どのフェーズが何を読むか）
tools/autopilot/bin/prompt-map --usage 3    # 直近 3 日の worker の記録から、実際のトークンの中央値
```

- `--usage` の「最初の要求」が、起動時に読み込む量（層 1〜2 と Claude Code 自身の文）。「cache 読み取り」が 1 回の作業の全体で、いちばん大きい。
- 直した前と後は、**同じくらいの回数の日どうし**で比べる。Issue の大きさで大きくぶれるので、1 回だけの値で決めない。

## 5. 直すときの手順

1. `prompt-map` で大きいものを見つける。`--usage` で、回数の多いフェーズから直す。
2. 文ごとに問う。
   - **ほかの所に同じことが書いてあるか** → 1 か所を残し、ほかは名前で指す。
   - **いつも要るか** → 条件つきなら `parts/` へ。本体に残すのは「いつ読むか」と、読まなくても守ること。
     きっかけは、終了コード・目印の数・段の名前のように、AI が迷わない形にする。迷う形しか無ければ、分けない。
   - **消すと、まちがいが起きるか** → 理由（Issue の番号）が付いた文は、同じ失敗をした跡。消す前に、その Issue を読む。
     コードかテストが見張っているなら、消してよい。
3. 決まりを外す・戻すときは `WORKER_RULES` の `keep` を直す。破ると取り返しがつかないものは `must` に要点を残す。
   `paths:` の無い決まりを新しく足すと `worker-rules.test.js` が落ちるので、どのフェーズに要るかを決めて表に足す。
4. 関係するテストを流す（下の表）。
5. 精度を確かめる。実際の起動コマンドで、条件つきの場面を 1 つ渡し、**正しいファイルを自分で読みに行くか**を見る。
   マージして daemon を再起動したあとは、review の Must の数・Blocked の数・リリース確認の回数が増えていないかを数日見る。
6. 悪くなったら、`~/.config/autopilot/settings.json` に `{"workerContext":{"rules":"all"}}` を書いて再起動すると、決まりは全部読み込む形に戻る。

| 見張り | 何が落ちるか |
|---|---|
| `test/worker-rules.test.js` | 決まりが表に無い・外した決まりが案内に出ない・要点が消えた |
| `test/prompt-parts.test.js` | 切れた参照・どこからも指されない parts・docs の見出しの名前がずれた・絞った決まりが要るファイルで読み込まれない |
| `test/consultation.test.js`・`prompt-*.test.js` など | 手順書に要る文が消えた（本体と parts をつないで見る） |
| `npm run lint:rules` | `paths:` が合わない・起動時の決まりが大きすぎる |
