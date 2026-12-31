---
paths:
  - "tools/autopilot/src/project*.js"
  - "tools/autopilot/src/api-ledger*.js"
  - "tools/autopilot/src/daemon.js"
  - "tools/autopilot/src/phases.js"
  - "tools/autopilot/src/*-io.js"
  - "tools/autopilot/src/builtin-tasks.js"
  - "tools/autopilot/src/learnings.js"
  - "tools/autopilot/bin/**"
  - "bin/bot-*"
  - "docs/autopilot/github-api.md"
---

# autopilot — GitHub API 予算・認証経路の規約

daemon は常駐で GitHub をポーリングするため、**API レート予算が設計制約**
（実測で Bot の GraphQL 残 0 に到達した実績がある）。`tools/autopilot/` に GitHub への
問い合わせ・書き込みを追加するときは以下を守る。実装は `tools/autopilot/src/project.js` に
集約されている。

## 1. トークン分散（読み書きで別トークン）

- **書き込み**（コメント・ラベル・Draft/Ready・Project 編集・close）= **Bot トークン**
  （`project.botToken()` → `bin/bot-token`。名義が見える操作は Bot 名義）。
- **読み取り**（一覧・PR/Issue 情報・レビュー状態・アクティビティ）= **`project.readToken()`**。
  解決順: env `AUTOPILOT_READ_TOKEN` → env `GH_TOKEN` → `gh auth token` → Bot フォールバック。
  `AUTOPILOT_READS=bot` で従来動作（読みも Bot）に戻せる。
- **例外: 俯瞰ボード再取得の読み取り**（`refreshBoard` の listItems キャッシュミス時 / enrichment /
  head-PR 補完）= **`project.boardToken()`（既定 Bot）**。これは *表示専用で可視な成果物を
  生まない* 読み取りなので、read（個人）トークンの GraphQL 予算に一点集中させず、遊んでいる
  Bot の GraphQL 予算へ振り分けて実効予算を分散する。dispatch 判断の tick 系 read（listItems /
  getIssueStates）は従来どおり `readToken()` のまま。`AUTOPILOT_BOARD_READS=read` で従来へ戻せる。
- **例外: 読み取りのトークンが上限に当たったとき**（#2690）= `project.js` の `gh()`（`ghWithReadFallback`）が
  **その 1 回を Bot で流し直し**、応答の `X-RateLimit-Reset`（取れなければ 1 時間）まで読み取りのトークンを
  「使い切り」と覚えて、そのあいだは `readToken()` も Bot を返す。期限を過ぎたら読み取りのトークンに戻る。
  切りかえるのは読み取りだけ（書き込みは初めから Bot）。判断は `phases.js` の純粋関数
  （`shouldRetryReadWithBot` / `readExhaustionFromError` / `isReadExhausted`）に置き、gh の呼び出しごとに
  自前で流し直しを書かない。
- **例外: 書いた人の権限の問い合わせ**（`collaborators/{login}/permission`・#4624）= `project.js` の
  `getRepoPermission`（`fetchRepoPermission`）が、渡されたトークンによらず **Bot トークン**で引く。
  コンテナの読み取りのトークンは公開リポジトリを読むだけの PAT で、この API は 403 になる（人間を信用せずにコメントを読み捨てる）。
  Bot が取れなければ渡されたトークンで引く。覚え（1 時間）があるので Bot の予算への影響は小さい。404 でない失敗
  （403・5xx・通信）は覚えない（人間を「信用しない」まま覚えない）。呼び出し元は `resolvePermissions` に読み取りのトークンを渡したままでよい。
- 上記の例外以外で、新しい読み取りを Bot トークンで書く / 新しい書き込みを個人トークンで書くのは
  逸脱（前者は予算の一点集中の逆・名義の混同、後者は名義の混在）。

## 1b. 俯瞰ボード再取得の GraphQL 節約（read 一点集中の緩和）

`refreshBoard`（`listItems` / enrichment）は read の最大消費源だった（`listItems` は REST＋ETag になり、変わっていなければ 0 点・下の 2.）。
以下を守る（純粋関数 `shouldReuseItemsCache` / `shouldRefreshBoardPeriodic` + daemon の I/O）:

- **listItems の重複排除**: `tick` が取得した item スナップショットを `state.itemsCache` に保存し、
  直後に走る `refreshBoard` は十分新しければ（既定 interval の半分以内）**再取得しない**。
  `POST /refresh` は `forceFetch=true` で明示的に取り直す。
- **listItems の使い回し（#2705）**: `project.listItems` の入口で、直近 60 秒に取った一覧を使い回し、取りに行っている
  最中なら結果を分け合う（判断は `listItemsMemoAction`）。daemon が Project を書く関数（`setField`・`addIssue`・
  `editLabels`）は `invalidateItemsMemo()` で覚えを捨てる。**Project の項目を書く関数を新しく足すときも、書いたあとに
  `invalidateItemsMemo()` を呼ぶ**（呼ばないと、60 秒のあいだ古い一覧で判断する）。
- **未観測時の抑制**: 定期（main loop）の board 追従は `maybeRefreshBoardPeriodic` を通し、
  直近に `GET /board` が読まれていない間は board の read を撃たない。ただしトラッカー sticky が
  古くなり過ぎないよう、アップキープ間隔（既定 30 分）を超えたら 1 度は走らせる。
  `POST /refresh`・`POST /tick` 直後・起動時はこの判定を通さず常に実行する。

## 2. GraphQL / REST の使い分け（別枠予算の並行活用）

- **バッチ読み**（複数 issue の enrichment・closed 状態一括確認・レビュー状態）=
  **GraphQL**（alias で 50〜100 件/回にまとめる。例: `getIssueStates`）。
- **単発読み**（PR 情報 `/pulls/N`・Issue メタ `/issues/N`・コメント一覧）= **REST**
  （例: `getIssueMeta` は body/labels/state を REST 1 回で取る。GraphQL の
  `gh issue view` を 2 回呼ぶより安い）。
- N 件ループで単発 GraphQL を N 回叩く実装は逸脱（alias バッチにするか REST へ）。
- **何度も読む一覧**（Project の項目 `listItems`）= **REST＋ETag**（#2698）。ページごとに `ETag` を daemon の
  メモリに**トークンごとに**覚え、次から `If-None-Match` を送る（ほかのトークンの ETag を送ると 200 になる）。
  **304（変わっていない）は上限に数えない**ので、変わっていなければ 0 点
  （`gh project item-list` は GraphQL で 1 回約 100 点）。正規化は `project-rest.js` の `restItemToGhItem` →
  `normalizeProjectItem` で item-list と同じ形にする。`AUTOPILOT_ITEMS_READS=graphql` で従来へ戻せる。
  ETag を使うときは `gh api --include` を呼び出し側で付けて頭を読む（gh は 304 を終了コード 1 で返すので、
  `e.stdout` の状態で見分ける）。`gh project item-list` を新しく足さない（`findItemId` も `listItems` を使う）。

## 3. 問い合わせ対象の限定

- リポジトリ横断の広い問い合わせは **`🤖 autopilot` ラベル付き限定**にする
  （label healing がラベルを毎 tick 担保しているので絞ってよい）。
  例外は closed 確認の、ラベルが付く前の New Item で daemon が担当するもの（`selectClosedCheckIssues`・数が少ない）と、
  モニターの答えの置き場にあって Project に無いもの（`selectUnlistedAnswerIssues`・同じまとめ読みに番号を足すだけ）。
- **終端 Status（Close / Done）は定常問い合わせから除外**（`selectClosedCheckIssues` /
  `TERMINAL_STATUSES`）。「リポジトリ全体の closed 一覧を毎 tick 取得」のような
  全量スキャンを復活させない（旧実装で予算を枯渇させた）。

## 4. 書き込みは差分時のみ

- sticky コメントは **内容が変わったときだけ PATCH**（`stickyUpsertPlan` の `skip`）。
- ラベル同期は item-list が返す値を再利用し、面同期のための再取得をしない。
- 「毎 tick 同じ内容を上書きする」書き込みは逸脱（冪等 = 書かない、が正）。

## 5. 残量監視と自動退避

- `gh api rate_limit` は**レート消費なし**。tick ごとに Bot / 個人の両方を確認し、
  `rateLimitPlan`（純粋関数）で計画を立てる: **最小残量 < 200 で低優先処理
  （PR 面投影・俯瞰ボード更新）を自動スキップ**、< 500 で warn。dispatch・merge 検知は継続。
- `rate_limit` の口の答えより、**実際の応答の上限のエラーを優先**する（同じ人の別のトークンの消費を数えず、
  残り 3054 と答えたのに実際は 0 だった例がある）。「使い切り」のあいだは `withReadExhaustion` で read の
  GraphQL を残り 0 として `rateLimitPlan` に渡し、低い優先の処理を止める。
- 人間のボタンの口が上限で失敗したら、gh のコマンド行を返さず、`rateLimitSurfaceMessage` で何が起きたかと
  戻る時刻を返す。
- **新しい定期ポーリングタイマーを安易に追加しない**。俯瞰ボードの再取得（当時の `listItems` ≈
  100 GraphQL ポイント/回）を 60 秒タイマーで回した旧実装は、read トークンの GraphQL 予算
  5000/h を単独で超過した。更新はオンデマンド（`POST /refresh`）か tick 便乗にする。
  ブラウザ側のポーリングは**キャッシュ（`GET /board`）を読むだけ**にして GitHub に触らせない。

## 6. すべての呼び出しを記録する（呼び出し元の名前を付ける・#2697）

- GitHub への呼び出しは **`project.js` の `gh()` を通す**（`execFile('gh', ...)` を新しく直に書かない）。`gh()` が
  `tmp/autopilot-api-ledger.jsonl` に 1 行ずつ記録する（判断は `api-ledger.js`、書き出しは `api-ledger-io.js`）。
- **新しい呼び出しには `caller`（関数の名前）を必ず付ける**: `gh(args, { token, caller: 'getIssueStates' })`。
  `deps.gh` で差し替える関数でも同じ（`test/api-ledger.test.js` が `{ token }` だけの呼び出しを落とす）。
- daemon の新しい大きな処理（tick の外から走るもの）は `apiLedgerIo.withApiScope('<名前>', fn)` で包み、記録の
  呼び出し元が `<名前>:<関数>` になるようにする。
- 記録に秘密（引数・URL・本文・エラーの文）を入れない。名前は `sanitizeCallerName` を通る。
- 何がどれだけ使っているかは `GET /api-usage`・モニターの ⋯「API の使い方」で見る。予算を減らす変更の前後で比べる。

## 認証まわりの規約

- worker（プロンプト）の gh 操作は `bin/bot-gh ...`、コミットは
  `bin/bot-git`、push は `bin/autopilot-push`（`.claude/rules/github-app-bot.md` と
  `.claude/rules/autopilot/prompts.md` を参照）。**共有 `.git/config` を書き換えない**。
- **worker に人間の個人のトークンを渡さない**（#2908・脅威 T6）。runner が `phases.js` の
  `workerLaunchEnv`（環境から落とす）と `workerLaunchCommand`（`env -u ...` で包む）を通して起動する。
  対象の名前は `PERSONAL_TOKEN_ENV_KEYS`（`GH_TOKEN` / `GITHUB_TOKEN` / `AUTOPILOT_READ_TOKEN`）。
  worker を起こす経路を新しく足すときも、この 2 つを通す。個人のトークンは daemon の読み取り
  （`readToken()`）だけが使う。
- プロンプトに素の `gh` を書かない（`bin/bot-gh` だけ。`GH_TOKEN="$(bin/bot-token)" gh` の形も使わない）。
  worker から呼ぶ道具（`tools/autopilot/bin/*`）も、gh は `bin/bot-gh` で呼ぶ。
- Bot 秘密鍵はローカルの `~/.config/smalruby-bot/private-key.pem`（ホストのファイルを read-only でマウント）。
  コンテナは AWS にログインしない（`bin/bot-token` は Secrets Manager を読まない）。
  鍵の替え方は `docs/github-app-bot/README.md` の「鍵のローテーション」。
- daemon は interval ごとに認証ヘルスチェックし、bot トークン取得不能で
  **auto-pause**（`pausedBy: "auth"`）、回復で auto-resume。**人間が押した pause を
  auth 系の自動 resume で上書きしない**こと（`pausedBy` の区別を保つ）。
- 運用手順（Bot のトークンが取れないとき・auto-pause と回復）は `docs/autopilot/daemon.md` の「認証の無人運用」。
