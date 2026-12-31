---
name: autopilot
description: autopilot の総合サポート。初期設定（必要情報のインタビュー → 起動スクリプト tmp/autopilot_up.sh の生成 → 認証確認の上 Claude が起動/再起動）、Issue の enroll ショートカット（本文や末尾に「enroll autopilot」）、トラブル診断（check-autopilot へ委譲）、運用中の操作支援。「init autopilot」「autopilot開始」「go autopilot」「play autopilot」「enroll autopilot」「update autopilot」など、autopilot と一緒にやろうと汲み取れるひとことで起動する。
---

# autopilot — 総合サポートスキル

ユーザーが autopilot に関する短い呼びかけをしたときに起動し、**モードを判定**して対応する。
このスキルは**人間と対話するセッション用**（autopilot worker のプロンプトではないので、
不足情報は遠慮なく AskUserQuestion でインタビューしてよい）。

参照ドキュメント: `docs/autopilot/README.md`（全体）/ `docs/autopilot/state-machine.md`（状態遷移）/
`docs/autopilot/autonomous-contract.md`（worker 契約）。

> autopilot の規約（`.claude/rules/autopilot/`）は、合うファイルを読むまで読み込まれない。要るものだけを Read する:
> 状態・ラベルを変える操作と Blocked の復旧は `state-and-labels.md`、コードを直すときは `development.md`（ほかの 2 つを読むきっかけもそこにある）。

## モード判定

| ユーザーの発話（例） | モード |
|---|---|
| `init autopilot` / `autopilot開始` / `go autopilot` / `play autopilot` / 「autopilot を使いたい・始めたい」 | **A: 初期化 & 起動サポート** |
| メッセージや Issue 下書きの本文・末尾に `enroll autopilot` | **B: Issue enroll ショートカット** |
| `check autopilot` / `check autopilot #N` / 「止まってる」「Blocked になってる」等のトラブル | **C: 診断（check-autopilot スキルへ委譲）** |
| 「EPIC #N を確認したい」「決定ページを作って」・決定ページに答えた | **E: EPIC の決定ページ** |
| 「毎朝〜して」「〜時に〜して」（決まった時刻に行う仕事。Kind=Task の Issue にする） | **タスク**（下の節） |
| その他の autopilot に関する質問・操作依頼 | **D: 運用サポート** |

迷ったら daemon の状態（`curl -s localhost:8787/board`）を先に見て、未起動なら A、
異常があれば C、正常稼働なら D と判断する。

---

## A・B・E: 手順は別のファイル

始める前に、そのモードのファイルをこのスキルのフォルダから Read する。

| モード | 読むもの |
|---|---|
| A: 初期化 & 起動サポート（起動スクリプトが無いときも） | `setup.md` |
| B: Issue enroll ショートカット | `enroll.md` |
| E: EPIC の決定ページ | `epic-page.md` |

---

## C: 診断（check-autopilot へ委譲）

トラブル対応は **`check-autopilot` スキル**の手順に従う（Skill ツールで `check-autopilot` を
起動するか、`.claude/skills/check-autopilot/SKILL.md` を読んでそのまま実行する）。
`check autopilot #N` の形なら該当 Issue の Blocked 診断を必ず行う。

---

## D: 運用サポート（セッション常駐）

初期化後・稼働中は、このセッションで次を支援する:

- **状態の要約**: `curl -s localhost:8787/board` を読み、Board の状態・実行中・Blocked を
  日本語で要約する（モニタ URL も添える）
- **操作**（人間の依頼があったとき）: `POST /tick`（今すぐ確認）/ `/pause` / `/resume` /
  `/stop?issue=N` / `/inject?issue=N&phase=<p>`。破壊的な stop / inject は実行前に確認する
- **起動 / 再起動 / 更新反映（update autopilot）**: Claude が実行してよい（末尾の規約に従う）。
  「update autopilot」は `git pull`（develop）→ 再起動で最新スナップショットを反映する
- **enroll 依頼**（B）や **トラブル**（C）を検知したら該当モードへ
- **質問対応**: 状態遷移・HITL 解除・ディレクティブ等は `docs/autopilot/` を根拠に答える

## タスク（1 回・定期）

人間が「毎朝〜を確かめて」「明日 9 時に〜して」と言ったら、タスクの Issue（Kind=Task）の**下書き**を作って人間に渡す。
**Bot の名義（`bin/bot-gh`）で作ったタスク・Bot が 🙋 を外したタスクは動かない**ので、作るのも 🙋 を外すのも人間が GitHub で行う。
本文の行頭に `autopilot-task-cron:` か `autopilot-task-at:`、残りにさせることを書く。人間が作り、`🙋 HITL` と担当を付け、Project #4 に入れて
Kind=Task（先に）・Status=Backlog にすると、daemon がすぐに聞く。人間が 🙋 を外すと、予定どおりに行う。
公開の Issue なので、秘密や個人情報を書かない。組みこみのタスク（期限の見張り・SEO の月次など）の下書きは
`tools/autopilot/bin/autopilot-tasks-to-issues` で出す。書き方は `docs/autopilot/learnings-and-tasks.md` の「タスク」。

## 起動/再起動は Claude が実行してよい

`tmp/autopilot_up.sh` が用意されていれば、**daemon の起動・再起動・更新反映は Claude が
自分で実行してよい**（従来「人間のみ」だったが解禁）。ただし次を守る:

- **Bot のトークンが取れなくても起動してよい**: daemon はモニタを立てて起動待ち（`booting: true`）になり、
  トークンが取れると自分で稼働を始める（#1510）。
- **Bot の鍵を置くのは人間のみ**: 鍵はホストのファイル。鍵が無い・替えたときは、人間がホストの `~/.config/smalruby-bot/private-key.pem` に新しい鍵を置く（手順は `docs/github-app-bot/README.md` の「鍵のローテーション」）のを人間に頼む。
- **起動**: `bash tmp/autopilot_up.sh`（tmux 未起動なら新規起動・既起動なら no-op）。
- **再起動 / 更新反映（update autopilot）**: `curl -X POST -H "X-Autopilot-Token: $(cat /tmp/autopilot-http-token-<PORT>)" localhost:<PORT>/shutdown` →
  必要なら `/app` で `git pull origin develop` → `bash tmp/autopilot_up.sh`。走行中 worker が
  あれば中断されるので、**完了を待つか中断可否を人間に確認**する。
- **POST には合言葉が要る**: daemon は 127.0.0.1 だけで待ち、POST はヘッダ `X-Autopilot-Token` が無いと 403。
  合言葉は `/tmp/autopilot-http-token-<PORT>`（0600）にある。中身を出力・コミットしない（`$(cat ...)` で渡す）。
  GET（`/status` / `/board` / `/log`）は合言葉なしで読める。
- **起動後は必ず疎通確認**: `curl -s localhost:<PORT>/status` で paused / authError / booting / boot commit を確認して報告する。
- スクリプトが無い場合は `setup.md` の手順で `tmp/autopilot_up.sh` を生成してから起動する。

## 注意

- Project の Status / AI Status を Claude が直接書き換えない（単一ライターは daemon。
  例外は `enroll.md` の enroll 時の初期フィールド設定、および Blocked 復旧時の再ルートのみ）。
- 秘密（トークン・鍵・SSO 情報）を出力・コミットに含めない。
