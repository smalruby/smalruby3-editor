---
paths:
  - "tools/autopilot/**"
  - "bin/autopilot-*"
  - "bin/bot-*"
  - "docs/autopilot/**"
  - ".claude/skills/autopilot/**"
  - ".claude/skills/check-autopilot/**"
---

# autopilot — 開発規約（コード規約・不変条件）

`tools/autopilot/`（+ `bin/autopilot-worktree` / `bin/autopilot-push` /
`tools/autopilot/prompts/`）を変更するときの規約。**現行実装から導出した事実**であり、
ここから逸脱するコードはレビューで指摘する。

> **docs との役割分担**: 機能の全体像・運用手順は `docs/autopilot/README.md`、
> モニターの画面は、欄ごとの `docs/autopilot/screens/`（画面を変えたら、その欄のファイルを直す）、
> 状態遷移の正準表は `docs/autopilot/state-machine.md`、プロンプト⇔Runner の契約は
> `docs/autopilot/autonomous-contract.md`。**本 rules は「コードを書く/レビューするときの
> 規約と不変条件」に限定**し、docs の内容を繰り返さない。

> **ほかの 3 つを読むきっかけ**（合うファイルを触ると読み込まれる。差分だけを読むとき・新しいファイルを足すときは自分で Read する）:
> GitHub への問い合わせ・書き込みを足すなら `github-api.md`、手順書・ディレクティブ・worktree・push を変えるなら `prompts.md`、
> 状態・ラベル・bot コメントの目印を変えるなら `state-and-labels.md`。

## レイヤリング不変条件（最重要）

各モジュールの責務は固定されている。**判断ロジックと I/O を混ぜない**。

| モジュール | 責務 | 禁止事項 |
|---|---|---|
| `src/phases.js` | 判断ロジックの**純粋関数のみ**（フェーズ選択・ゲート解除・watchdog 判断・ラベル差分・sticky 計画・ディレクティブ解析・サニタイズ） | I/O・時計（`Date.now()`）・乱数を持ち込まない。時刻は ms epoch / ISO 文字列を**引数で受け** `toMs` で正規化する。例外は目印を信じる Bot の設定（`autopilotBot`）だけ: 読み込みのときに env の `AUTOPILOT_BOT_LOGIN` / `AUTOPILOT_BOT_ID` を読み、daemon が起動のときに 1 回 `setAutopilotBot` で決め直す（#2911。判定の関数の呼び出し元が多く、worker の `node -e` にも同じ値を届けるため）。ほかの可変の状態・env の読み取りを足さない |
| `src/scheduler.js` | 並列の計画（重さの推定・上限と空きメモリ・CPU）と優先度の並べ替えの**純粋関数のみ** | /proc・`os.loadavg`・GitHub を読まない（daemon が読んで値を渡す）。時計を持ち込まない |
| `src/contract.js` | 結果ペイロード（`AUTOPILOT_RESULT_FILE`）の検証。`TOKENS` / `SIGNALS` / `validateResult` | スキーマを変えるときは `docs/autopilot/autonomous-contract.md` §2 と**対で更新** |
| `src/project.js` | GitHub（Projects v2 / Issue / PR / ラベル / sticky）への **gh CLI ラッパ**。GitHub I/O はここに集約 | 判断ロジックを書かない（純粋な選別・整形は phases.js へ） |
| `src/daemon.js` | 常駐 tick のオーケストレーション（poll → dispatch → `apply*` ステップ群 → face sync）と HTTP 制御 | 判定は phases.js の純粋関数を呼ぶ。直接 GitHub を叩かず project.js を使う |
| `src/runner.js` | worker（子 claude）の起動・キー送信・watchdog ループ。blocked は `blocked-handler.js` に任せる | 判断は `phases.js` の `evaluate` / `shouldResend` / `shouldSignalCheckpoint`（純粋）と `blocked.js` に委ねる。tmux / herdr のコマンドを直接書かない |
| `src/dev-server.js` / `src/dev-server-io.js` | 手元の dev server をコンテナで 1 つまでにする判断の**純粋関数**（引数・始めてよいか・持ち主の文） / 番人の I/O（鍵のポート・期限・プロセスグループの停止）。CLI は `bin/dev-server`（#5567） | 純粋関数の側に I/O・時計を持ち込まない（`now` と空きメモリは引数）。ほかの作業場・人間の dev server を止める判断を足さない |
| `src/shared-browser.js` / `src/shared-browser-io.js` / `src/shared-browser-hook.js` | 画面の確かめのブラウザを使い回す判断の**純粋関数**（使い回せる起動か・人数と枚数の上限と順番） / 番人と頼み方の I/O / `chromium.launch` を替える仕込み（#5575） | 仕込みは worker の**すべての node** が読む。playwright が読まれるまで何もせず、失敗したら必ず元の動きに戻す。重い `require` を頭に足さない |
| `src/outside-text.js` / `src/outside-text-io.js` | 外の人の文を worker に見せないための見分け（gh の引数の分け方・応答から書き手を拾う・止めた説明）の**純粋関数** / worker の `gh` の代わりに動く関所と、daemon の会話の確かめ | 純粋関数の側に I/O・時計を持ち込まない。確かめられないときに見せる側へ倒さない。関所の標準出力・標準エラー・記録に、外の人の文を出さない。worker の読み方を足したら `classifyGhCall` に当たるかをテストで確かめる |
| `src/terminal.js` | 端末の backend（herdr / tmux）。`launch` / `snapshot` / `sendLine` / `sendKeys` / `killSession` / `listSessions` / `shutdown` を同じ形で持つ | 判断を書かない。新しい端末操作は両方の backend に足す |
| `src/blocked.js` | blocked の画面の判定・AI 判定の読み取り・人間の答えの確認・端末設定の解釈（**純粋関数**） | I/O・時計を持ち込まない |
| `src/blocked-handler.js` / `src/blocked-hub.js` / `src/blocked-panel.js` | 1 worker の blocked の扱い（答える・一時停止・待った時間）/ 止まっている worker の置き場と `/blocked` の HTTP / モニターの欄 | daemon・monitor への差分は呼び出しだけにする |
| `src/http-guard.js` | HTTP の受け付けの守り（Host / Origin の許可・合言葉の照合）の**純粋関数** | 合言葉の生成・ファイル書き出しを持ち込まない（daemon が行う）。守りは startHttp のルーティングの手前の 1 か所だけで呼ぶ |
| `src/settings.js` | worker 起動設定のロード・マージ・コマンド組み立て・run 資産スナップショット | — |
| `src/worker-rules.js` | フェーズごとに読み込む `.claude/rules` の表（`WORKER_RULES`）と、外した決まりの案内を作る**純粋関数** + 案内の書き出し | 判断を settings.js に書かない。`paths:` の無い決まりを足したら、この表にも足す（`worker-rules.test.js` が見張る） |
| `src/monitor.js` | Web モニタ（**自己完結 HTML**。外部 CDN / 外部リソース参照は devcontainer の egress allowlist で死ぬので不可） | — |
| `src/epic-summary.js` / `src/current-status.js` | EPIC ごとのまとめ・見込み・現在地の材料とテンプレートの描画の**純粋関数**。`renderEpicGroupsHtml` はモニタへ `fn.toString()` で埋め込むので**モジュールの外を参照しない** | I/O・`Date.now()` を持ち込まない（`now` を引数で受ける） |
| `src/epic-story.js` | EPIC の本文の「## ストーリー」の検査・節の置きかえと、子からストーリーをたどる行の**純粋関数**（#5318）。I/O は `bin/epic-story`、分解を止めるのは `bin/epic-topic ensure` | I/O を持ち込まない。項目（`STORY_ITEMS`）・形を変えたら `docs/autopilot/epic-story.md` と対で直す |
| `src/epic-verify.js` | 合意した受け入れ基準の検証の結果の検査と、節の描画の**純粋関数**。I/O は `bin/epic-verify`、分解を止めるのは `bin/epic-topic ensure`（終了コード 4） | I/O を持ち込まない。形を変えたら `.claude/skills/epic-design/verify.md` と対で直す |
| `src/deferral.js` | sub-issue のレビューの相談と見送りを、人間に出さずに後続の EPIC の Issue にする判断の**純粋関数**と、その手順 `applyDeferrals`（I/O は `deps`・#5391）。呼ぶのは epic-flow.js（判断）と epic-merge.js（実行） | epic-flow.js を require しない（循環する）。決め方を変えたら `docs/autopilot/decision-promises.md` と対で直す |
| `src/release-page.js` | リリース確認の確認ページ（artifact）のデータの下書き・描画・答えの読み取り・URL の状態の**純粋関数** | I/O・`Date.now()` を持ち込まない（URL の状態ファイルと答えの書き込みは `release-check-http.js`） |
| `src/release-view.js` / `src/release-view-http.js` / `src/release-shots-io.js` / `src/monitor-release-view.js` | モニターの中の確認の画面（#6075）。どの絵を並べるかの**純粋関数** / `GET /release-check/page`・`/shot` / 撮った画面の置き場の読み書き（`bin/release-shots`）と合意した絵の読み取り / 窓の見た目 | 純粋関数の側に I/O・時計を持ち込まない。本文に書かれたパスをそのまま開かない（名前の形を確かめ、決めた置き場だけ）。iframe に `allow-same-origin` を付けない |
| `src/release-marks.js` | 確認の画面で絵に付けた印の形と数の検査・場所の言葉・コメントの行の**純粋関数**（#6077） | 印の形の検査を別に書かない（書きかけ・答え・コメントの読み取りが `cleanMarks` を通す）。絵があるかは `release-shots-io.js` で確かめる |
| `src/release-version.js` / `src/release-version-io.js` | 版が変わったとき、どの観点を見直すか・次の回へ引き継ぐかの**純粋関数**（#6078） / 手元の git での比べ・見た版の覚え（`release-versions.json`）・確かめ直しの始め方 | 見直す観点を別の所で決めない（画面・受け口・`bin/release-related` が `touchedPoints` を通す）。決められないものを、見直さない側に倒さない。変わったファイルを GitHub の API で読まない |
| `src/release-reply.js` / `src/release-reply-io.js` | ［気になる］と気づきへの AI の返事: 形の検査・そろったか・やりとり・もう一度出す観点の**純粋関数**（#6079） / 板の item への重ね方。書く口は `bin/release-reply` | 返事がそろったかを別の所で決めない（`replyStatus` を通す）。観点は番号でなく題でつなぐ。板のために GitHub を別に読まない |
| `src/release-approve.js` / `src/release-approve-io.js` / `src/release-left.js` | 「認める」の 3 つの文・［まだ出さない］の理由と案の読み書きの**純粋関数**（#6080） / 版が変わったときの合わせ方と理由の受け口 / 確認が済む前にマージされたとき、残った気になる所をフォローアップへ移す。案を書く口は `bin/release-plan` | Approve・マージをしない。マージに気づく経路を足さない（`applyReleaseMergedEpics` だけ）。確かめを板の読み直しのたびに呼ばない（GitHub を 8 回ほど読む） |
| `src/release-turn.js` / `src/release-draft.js` / `src/release-draft-io.js` / `src/release-review-http.js` | 確認の画面で答えてよい番か・書きかけの合わせ方の**純粋関数** / 書きかけの置き場と `POST /release-check/draft` / 答えを受ける `POST /release-check/review`（#6076） | 答える経路を足しても、番の判断を別に書かない（`answerTurn`・`talkTurn` を通す）。GitHub を読めないときに受け取る側へ倒さない。`TURN_CLIENT_FNS` はモニターへ埋め込むのでモジュールの外を参照しない |
| `src/ask.js` | `bin/autopilot-ask` の I/O（入力の JSON・Bot での質問のコメント・daemon の `POST /questions`） | 判断を書かない（形の検証は `phases.js` の `normalizeAskInput`、コメントは `monitor-answers.js` の `writeQuestionsComment`）。Bot のトークンが取れなければ書かない |
| `src/release-timing.js` / `src/release-timing-io.js` | リリース確認の人間の回にかかった時間の記録・めやす・表の**純粋関数** / 記録のファイルの読み書き | 純粋関数の側に I/O・時計を持ち込まない。人間の作業の時刻を、公開の Issue・PR に書かない。測るために人間の操作を増やさない |
| `src/monitor-actions.js` | モニターの操作（POST）の失敗の記録と、`?async=1` の時間のかかる操作を 202 で先に返して後ろで続ける仕組み（#2873）。startHttp の守りのあとの 1 か所（`trackHttpAction`）で応答を写す。失敗は直近 50 件を状態の置き場へ書き出して再起動しても残し、daemon のログの該当の行を添える（#2875）。後ろの処理はメモリだけ | 各口のコードに記録を書き足さない（あとから足す POST にも自動でかかる形を保つ）。記録の失敗で応答を止めない。文は `sanitizeForSurface` を通す |
| `src/monitor-failures.js` | 失敗の一覧と「AI に調べてもらう」の依頼文の**純粋関数**（#2875）。`FAILURE_CLIENT_FNS` はモニターへ `fn.toString()` で埋め込むので**モジュールの外を参照しない**（一緒に埋める `sanitizeForSurface` は呼んでよい） | 依頼文を `sanitizeForSurface` を通さずに作らない |
| `src/monitor-ops.js` | モニターの操作の一覧（`MONITOR_OPERATIONS`）と、操作の部品（monitor.js の `runOp`）の判断の**純粋関数**（#2874）。`OPS_CLIENT_FNS` はモニターへ `fn.toString()` で埋め込むので**モジュールの外を参照しない** | モニターの POST を `runOp` の外で送らない（`opPost` の 1 か所だけ）。操作を足したら一覧も足す（`test/monitor-ops.test.js`） |
| `src/monitor-desk.js` / `src/monitor-desk-view.js` | 作業机の「次の 1 件」と「そのあと」の判断の**純粋関数**（`DESK_CLIENT_FNS` をモニターへ埋め込む・#6028） / その見た目（CSS とスクリプトの断片の文字列） | 判断の側に I/O・時計を持ち込まない（今日の日付は引数）。人間が何をするか（ボタン・押すと起きること）は human-action.js に置き、ここに二重に書かない。題名・本文は `esc` か `linkIssueRefs` を通す |
| `src/epic-design-gate.js` | 設計がまだの EPIC を始めさせない判断の**純粋関数**（合意の行・`designBlock`・始める段・#6029）。画面のボタンと daemon の口（`/delegate`・`/answer`・`/inject`）が同じものを使う | phases.js を require しない（循環する）。始める口を足したら `freshDesignBlock` で本文を読み直す |
| `src/screen-sort.js` / `src/screen-sort-io.js` | 小さな PR を、画面をだれが確かめるかで分ける**純粋関数**（#6117） / PR の目印のコメントと板への重ね方 | worker の書いた種類をそのまま使わない（`decideSort` が事実から決め直す）。決められないものを軽いほうに倒さない。エディタのファイルかを別に決めない（`release-gate.mjs` を読む）。板のために、覚えている PR のコメントを読み直さない |
| `src/screen-view.js` / `src/screen-view-http.js` | 小さな PR の確認の画面に何を並べるかの**純粋関数**（#6118） / 画面のデータと `POST /screen-check/open` | 2 つめの画面を作らない（`release-check` のテンプレートに `monitor.small` を渡す）。GitHub を読めないときも、絵は開く（答える所だけを閉じる）。絵を点の番号で探さない（題で探す） |
| `src/screen-check.js` / `src/screen-check-io.js` | 小さな PR の答え・回・引き継ぎ・もう一度見る点の**純粋関数**（#6119） / 答えを PR に書く・版の見張り・残った言葉の Issue | 目印・返事・引き継ぎの判断を EPIC と別に作らない（`release-check`・`release-reply`・`release-version` の関数を使う）。板の読み直しで GitHub を読み足さない。決められないものを［よい］のままに倒さない |
| `src/screen-switch-io.js` | 人間が「PR を見る」の行を画面の確認に替える受け口（#6121）。判断は `screen-sort.js` の `switchSort` | 取り消しの口を足さない。GitHub を読めないときに替えない。学びの新しい置き場を作らない |
| `src/screen-approve.js` / `src/screen-approve-io.js` / `src/screen-fix-io.js` | 小さな PR の「認める」の確かめ・文・［まだ出さない］のやりとりの**純粋関数**（#6120） / PR を読み直しての確かめと理由の受け口 / CI の失敗とコンフリクトの直しの始め方 | 3 つの文・理由の形を EPIC と別に作らない（`release-approve.js` を使う）。Approve・マージをしない。同じ版で 2 度直させない。CI に気づくための読み取りを板の読み直しに足さない |
| `src/monitor-flow.js` / `src/monitor-flow-view.js` | 「EPIC の流れ」の段・番・言葉・順番の判断の**純粋関数**（`FLOW_CLIENT_FNS` をモニターへ埋め込む・#6029） / その見た目 | 人間の番かを別に決めない（`deskModel` の行を使う）。カードにボタンを置かない |
| `src/monitor-design-queue.js` / `src/monitor-design-queue-view.js` / `src/design-order-io.js` | 「次に設計する EPIC」の並びと言葉の**純粋関数**（モニターへ埋め込む・#6124） / 作業机の欄の見た目 / ビューの順番の読み直しと `POST /design-order/sync` | 設計の順番を別に並べない（`designQueue` を通した `flowModel` の `design` を使う）。ビューを読む口を別に作らない（`refreshDesignOrder`） |
| `src/design.js` / `src/design-io.js` / `src/monitor-design-view.js` | モニターから頼む設計の段と番の**純粋関数**（`designStep`・#6126） / 記録（`design/<EPIC>.json`）・worker・`POST /design/ask` / 設計中の枠の見た目 | 段の移り方を `designStep` の外で決めない（操作を足すときは `STEPS` と state-machine.md の表を対で直す）。番を画面で決め直さない（`designView`）。会話の設計の印（`epic-turn`）に書かない。GitHub に書くのは `design-handoff-io.js` だけ |
| `src/design-back.js` | 設計を前の答えまで戻す・やめる・閉じられて休む・止まった回数の**純粋関数**（#6137） | `designStep` の `STEPS` からだけ呼ぶ。AI の番で状態を変えるときは必ず回（`run`）を進める（前の worker の結果を使わないため）。取り消した答えを `answers` に残さない（`undone` へ） |
| `src/design-host.js` / `src/design-host-io.js` | 相談のページからホストへの頼みの検査・様子・指示書の文の**純粋関数**（#6139） / `notes/host-handoff/` の指示書と `RESULT.md` の受け渡し | GitHub に書かない（公開しないことが写る）。結果の文を指示として AI に渡さない・人間が見て送る前に段を進めない。モニターで押したことをホストの作業の承認にしない |
| `src/design-ahead.js` | 相談は 1 つずつ・次の EPIC は案まで（`ahead`）・案を先の相談に合わせて直すか の**純粋関数**（#6141） | 「いま相談中か」を記録や画面で別に持たない（`talksOf` で全部の記録から数える）。ボタンと daemon の受け方を別に決めない（`askPlan`） |
| `src/design-verify.js` / `src/design-verify-io.js` / `src/design-check.js` | 設計の検証の区切り・合意した内容・変わる所・合格の判断の**純粋関数**（#6131） / `design/<EPIC>-verify/` と worktree のあいだの受け渡し・`epic-verify` の走らせ方 / 案と結果の欄の検査の**純粋関数** | 合格を worker の結果から決めない（`ran` だけ）。場面を書く worker に渡すものを足さない（e4）。AI が書いた試作・場面を、daemon の環境・権限のまま動かさない。合意した文を `agreedOf` の外で書きかえない |
| `src/design-handoff.js` / `src/design-handoff-io.js` | 渡す前の確かめ（公開しないこと・ほかの設計との食い違い）・書く本文・書き直す間の判断の**純粋関数**（#6136） / 段階 → なに待ち → 本文 → 🙋 → Status の順の書きこみ | 順を変えない・本文を 2 回に分けて書かない（半分だけで分解が始まる）。人間が書いた言葉を書く文に入れない。公開しないことの中身の一覧をどこにも置かない |
| `src/design-answer.js` / `src/design-page.js` / `src/frame-page.js` | 相談の答えの合わせ方・送れない理由・次の段の**純粋関数**（ページとモニターへ埋め込む・#6128） / 枠の中の相談のページの HTML / 枠の `sandbox` と応答の頭（確認の画面と共通） | 枠に `allow-same-origin` を付けない。枠からの知らせを `cleanDesignMessage` を通さずに使わない。案の文をモニター側の HTML に入れない |
| `src/monitor-board.js` | 右の［表］の行がだれの番かの**純粋関数**（`BOARD_CLIENT_FNS` をモニターへ埋め込む・#6060） | 番を 🙋・Status から決め直さない（`deskModel` の行と `flowModel` のカードを写す）。`boardRows` にも判断を足さない |
| `src/aside.js` / `src/aside-io.js` | 作業机の「いまはやらない」。いまの用の鍵・隠すか・片づけの**純粋関数** / 記録（`aside.json`）と `POST /aside` | 作業机に出る行の種類を足したら、`boardNeeds` にも用の鍵を足す（無いと外せない。`aside.test.js` が見張る） |
| `src/away.js` / `src/away-io.js` / `src/monitor-away.js` | 席を離れているときの知らせ。いまの番・知らせるか・片づけの**純粋関数** / 記録（`away.json`）・30 秒ごとの確かめ・`POST /away` / タブの題・Mac の通知・お知らせの窓（#6122） | 番を別に数えない（`deskModel` の行と `boardNeeds` の鍵を使う）。知らせに質問の中身とモニターのリンクを書かない。人間の名前を直書きしない。モニターをさわったことの入口を足すときは `touchMonitor` を呼ぶ |
| `src/github-answers.js` / `src/github-answers-io.js` | GitHub に書いた答えの受け取り・先の答えの判断の**純粋関数** / 覚え（`settled-answers.json`）と読み取り・あとの答えへの返事（#6122） | 🙋 が外れていないコメントだけで動かさない（I3）。信用する書き手のコメントだけを読む |
| `src/finished.js` / `src/finished-io.js` / `src/monitor-finished.js` | マージしたものが本番に出たか・いつまで覚えるかの**純粋関数** / GitHub の読み取りと記録（`finished.json`）・`POST /finished/seen` / 画面の言葉と「小さなタスクのいま」の**純粋関数**（モニターへ埋め込む） | run の成功だけで本番に出たとみなさない（授業の時間は上げる段が飛ばされる）。デプロイの workflow のジョブ・段の名前を変えたら `finished.js` の定数も直す（`finished.test.js` が見張る） |
| `src/epic-turn.js` / `src/epic-turn-http.js` | 「AI が確かめ中・直し中・設計中」「設計の相談の答え待ち」の印の判断の**純粋関数**（#6030） / 印のコメントの書きかえ・板への重ね方・`POST /epic-turn/answered`。セッションの口は `bin/epic-turn` | 純粋関数の側で phases.js を require しない（循環する）。worker に印を書かせない（実行中の一覧で分かる）。止まったかを画面の時計で決めない（daemon が板を読めたときだけ） |
| `src/host-turn.js` / `src/host-turn-http.js` | ホストの手が要るものがだれの番か・外の人が作った Issue の題名の置きかえの**純粋関数**（#6032） / 会話の読み取り・板への重ね方・`POST /host-turn/check`。ホストの AI が人間のコメントだけを読む口は `bin/host-request` | 外の人の文は時刻だけを使い、返す値に入れない。読めないあいだは時計で様子を変えない。対象が無ければ GitHub を読まない |
| `src/monitor-host.js` / `src/monitor-host-view.js` | 「🖥 ホストですること」の行と手順の判断の**純粋関数**（`HOST_CLIENT_FNS` をモニターへ埋め込む・#6032） / 手順の案内の窓の見た目 | 人間のコメントを Bot の名義で代わりに送る口を足さない |
| `src/monitor-topline.js` | モニターの上の帯（状態の 1 行）の札の文字とツールチップの**純粋関数**（#2935）。`TOPLINE_CLIENT_FNS` はモニターへ `fn.toString()` で埋め込むので**モジュールの外を参照しない**（ほかの関数も呼ばない） | I/O・`Date.now()` を持ち込まない（`now` を引数で受ける） |
| `src/current-status-job.js` | 現在地の job の I/O（worker の起動・状態ファイル・改善メモ）。daemon から呼ぶ割り込み型の job | 判断を書かない（`planCurrentStatusOutcome` を呼ぶ） |
| `src/talk.js` | 話したこと（言葉・画像・AI の返事・様子）の判断の**純粋関数**（#6130）。めやす・様子・次に読むもの・返事の形・次の AI に渡すもの | I/O・時計を持ち込まない。`late`（めやすを過ぎた）を置き場に書かない（`talkPhase` を通す）。欄を足したら `docs/autopilot/talk.md` の表も直す |
| `src/talk-io.js` / `src/talk-sort-job.js` / `src/talk-tools.js` | 話したことの置き場と `/talks*` / 見分ける worker の起動と材料 / worker に渡す道具（`bin/talk-mcp`） | 話した言葉をログ・エラーの文に出さない。書けなかったのに 200 を返さない。worker に、コマンドを動かす道具・書きこみの道具・トークンを渡さない。見分けの決まりをコードに書かない（`prompts/parts/talk-sorting.md` だけ） |
| `src/monitor-talk.js` / `src/monitor-talk-view.js` | 「新しいアイデアを話す」の行き先・欄・そろったか・作業机の行の**純粋関数**（`TALK_CLIENT_FNS` をモニターへ埋め込む・#6133） / 窓の見た目 | 書く欄（`#talkbox`）を描き直しの HTML に入れない。1 つの話への操作は `talkOp` を通し、見ていた `rev` を送る。話した言葉は `esc` か `lr` を通す |
| `src/talk-public.js` / `src/image-clean.js` | 話したことのうち GitHub に出る文・公開しない言葉の印・画像の選び / 画像から位置などを落とす**純粋関数**（#6134） | 画面が見せる文と daemon が書く文を別々に組み立てない。人間の言葉は `talkQuote` を通す。埋め込む関数に `<!--` を生で書かない |
| `src/talk-make.js` / `src/monitor-talk-make-view.js` | GitHub に作る順番と、書く直前の言葉の見直し / 窓の確かめる所 | 始めてよい形にするのは最後の 1 歩だけ。1 歩ごとに置き場へ書く。見直せなかったら書かない。話した言葉をログ・プロセスの引数に出さない |
| `src/talk-similar.js` / `src/talk-add.js` | 似たものの様子・足せるか・本文への足し方・書いたあとの確かめの**純粋関数** / EPIC の本文に足す順番（#6135） | 様子の見分けを別に作らない（`flowStage`・`hasAgreementLine` を使う）。足せるかを板だけで決めて書かない（書く直前に読み直す）。もとの本文を変えない。書いたあとの確かめを省かない |
| `src/talk-split.js` / `src/talk-propose.js` / `src/monitor-talk-shape-view.js` | 頼みを分ける・分けたものの順番の**純粋関数** / 作る前の案の**純粋関数** / 窓のうち、聞く・案から選ぶ・分ける・案を先に見る所（#6140） | 分けたものの `split.whole`（言葉の全部）を、公開する文・AI の材料に入れない。案を待たせるかの判断を別に書かない（`talkFirst` を通す） |
| `src/talk-task.js` / `src/talk-task-io.js` / `src/talk-host.js` / `src/monitor-talk-hand-view.js` | 定期タスクの予定の読み方と本文の**純粋関数** / 作る画面の URL と、人間が作ったタスクとの結び付け / ホストの Claude に貼る文の**純粋関数** / 窓の見た目（#6138） | Bot の名義でタスクを作らない。読めない予定を近いものに替えない。書き手を確かめる前に話と結ばない。置いてある `paste` を作り直さない |
| `src/monitor-task-last.js` / `src/monitor-task-last-view.js` | タスクの最後に人間かホストがすることの中身・貼る文の**純粋関数**（モニターへ埋め込む） / 窓の見た目（#6138） | 🙋 を使わない（無いことがゴーサイン）。見えていない回を済みにしない |
| `src/daemon-log.js` | daemon の動作ログの直近の行（1 行の整形・機密を伏せる・リングバッファ）の**純粋関数**と、log を包む薄い `teeDaemonLog`（#2668）。`daemonLogClock` はモニターへ `fn.toString()` で埋め込むので**モジュールの外を参照しない** | 時計を持ち込まない（`teeDaemonLog` は時計を引数で受ける） |
| `src/api-ledger.js` | GitHub API の呼び出しの記録の**純粋関数**（gh の引数の書きかえ・応答の頭の読み取り・記録の 1 行・集計）。`renderApiUsageHtml` はモニターへ `fn.toString()` で埋め込むので**モジュールの外を参照しない**（#2697） | I/O・時計を持ち込まない |
| `src/project-rest.js` | Project の項目を REST＋ETag で読むための**純粋関数**（パス・Link・応答の頭の読み取り・REST の項目を item-list の形にする・#2698） | I/O を持ち込まない（gh の呼び出しと ETag の覚えは project.js の `listItemsRest`） |
| `src/api-ledger-io.js` | 記録の I/O（gh を走らせて追記・`withApiScope` の文脈・`/api-usage` の読み取り）。`project.js` の `gh()` と daemon から呼ぶ | 判断を書かない（api-ledger.js へ）。記録の失敗で gh の呼び出しを止めない |
| `src/deps-drift.js` | 共有の node_modules と develop の lock のずれの判断（比べ直しの鍵・モニターの札と直し方）の**純粋関数**（#4088）。比べ方は `lockfile.js` を使う | I/O・時計を持ち込まない（lock の読み取りと時刻は daemon の `checkDepsDrift` が渡す）。`npm ci` を自動で流す判断を足さない |
| `src/usage.js` / `src/version.js` / `src/pw-check.js` | usage ファイル読取 / 稼働バージョン・更新検知 / headless UI 確認ヘルパー | — |
| `src/learnings.js` / `src/tasks.js` | 学び（M6/R1）の判断・タスクの予定（cron）の計算の**純粋関数** | phases.js と同じ（I/O・時計・乱数なし） |
| `src/fyi-skips.js` / `src/fyi-skips-io.js` | 見送った FYI の台帳（鍵 `<分野>/<種類>`・くり返しの数え方）の**純粋関数** / 置き場（main checkout の `tmp/autopilot-fyi-skips.jsonl`）の読み書き（#3911） | 純粋関数の側に I/O・時計を持ち込まない。鍵の種類を足したら `docs/autopilot/release-check.md` の「見送った FYI の台帳」も直す |
| `src/consultation.js` | 人間に出す相談の評価（先生と生徒への影響・根拠・学びとの照らし合わせ など）がそろっているかの検査の**純粋関数**（#5319）。モニターの質問・結果の `questions`・`followUps` の `mode:"ask"`・リリース確認の観点・確認ページの決定待ち（#5331）の 5 つの出口が同じものを呼ぶ | I/O・時計を持ち込まない。`contract.js` / `phases.js` / `release-check.js` を読み込まない（循環する）。欄を変えたら `docs/autopilot/consultation.md` の「相談の評価」と `autonomous-contract.md` §2.3 も直す |
| `src/credentials.js` | Bot の鍵と読むだけの PAT の期限の見張りの判断の**純粋関数**（応答の頭・日付の読み取り・知らせの段・Issue の文・`credentialAlertPlan`・#3355） | phases.js と同じ（I/O・時計・乱数なし）。トークンや鍵の中身を入力にしない |
| `phone-gate/rules.js` / `phone-gate/signed.js` / `phone-gate/allow.js` / `phone-gate/gate.js` / `phone-gate/monitor-link.js` | スマホの入口（ホストで動く中継・#6123・#6125）の決まりと署名の**純粋関数** / モニターへ通す口・項目の一覧の**純粋関数** / 2 つの口 / モニターへの通信 | **モニターへ通すものは `allow.js` の外で足さない**（止める・割りこむ・記録・マージ・ホストの作業の答えは足さない）。**ホストで動くので、共有の checkout・コンテナのコードを読まない**。iPhone の口に、覚えさせる操作を足さない。記録に QR コードの文字・4 けた・番地・Mac の名前・鍵を書かない。コンテナから来たものを、iPhone の鍵と同じオリジンで動かさない（`docs/autopilot/phone-gate.md`） |
| `phone-gate/turns.js` / `phone-gate/web/desk.js` / `phone-gate/web/design.js` / `phone-gate/web/talk.js` / `phone-gate/web/view-frame.html` | iPhone の番の画面（#6127）。一覧・行き先・答えの**純粋関数** / 画面 / 設計の相談（#6297） / 新しいアイデア（#6298。公開の文と押せるかは `talk-public.js` の関数をそのまま使う） / 確認の画面と相談のページの枠 | 番を別に数えない（作業机の関数を `/shared.js` で渡す。足りない材料は `away-io.js` の `deskInputs` に足す）。動くものが無いうちは、ボタンも欄も置かない。枠の `sandbox` に `allow-same-origin` を足さない。確認の窓の共通の動きは `monitor-release-view.js` の `RELEASE_VIEW_CORE` を直す |
| `src/answer-draft.js` / `phone-gate/web/keep.js` / `src/monitor-answer-view.js` | 質問の書きかけと送り方の判断の**純粋関数**（`ANSWER_CLIENT_FNS` を iPhone と Mac の両方へ埋め込む・#6129） / iPhone に残す所 / Mac のモニターの側 | 届いた・替わった・聞くの判断を画面ごとに書かない（`draftStep` を通す）。受け付けただけで書きかけを消さない（届いた番号で消す）。質問が替わったかを文で決めない（`round`）。番の一覧・質問の文を iPhone に保存しない |
| `src/seo-monthly.js` | 「SEO の月次」の人間待ちの Issue の判断の**純粋関数**（JST の月・その月の Issue の見分け・本文・`seoMonthlyPlan`・#4238）。実行は `learn-tasks.js` の `runSeoMonthly` | phases.js と同じ（I/O・時計・乱数なし） |
| `src/recheck.js` | 外のものを待つ Issue の確かめ直しの判断の**純粋関数**（本文の `autopilot-recheck:`・Bot の目印・次の日と間隔・選び方・結果ごとの計画・#4287）。実行は `learn-tasks.js` の `runRecheck` | phases.js と同じ（I/O・時計・乱数なし）。次の日・回数を daemon の状態ファイルに持たない（Bot の目印が正） |
| `src/task-issues.js` | タスクの Issue（Kind=Task）の本文の予定（`autopilot-task-at:` など）と、Bot の目印（`<!-- autopilot-task … -->`）の判断の**純粋関数**（形の誤りの文・次の予定と回数・本文の sha256 とゴーサイン・次にすることの `taskStepPlan`・コメントの文・#4643・#4644）。cron の読み方は `tasks.js` を使う | phases.js と同じ（I/O・時計・乱数なし。sha256 の計算はしてよい）。次の予定・回数を daemon の状態ファイルに持たない（Bot の目印が正）。🙋 を付ける前に `waiting` の目印を書かない（`taskGoState` は 🙋 が無いことをゴーサインと読む） |
| `src/task-issues-io.js` | タスクの Issue を動かす I/O（読む・🙋 で聞く・worker を起こす / 組みこみを動かす・結果を書く・#4644）。daemon の tick から `applyTaskIssues`、HTTP から `handleTaskIssuesHttp`（`POST /tasks/draft`・#4647）だけを呼ぶ | 判断を書かない（task-issues.js へ）。書く順（🙋 → `waiting` の目印、`running` の目印 → worker）と読む順（コメント → 🙋 と本文 → 書き手）を変えない。始める直前に、最後に 🙋 を外した人を `hitlReleasePlan` で確かめる（書きこみの権限がある人間だけ・#5042）。Bot の名義でタスクを作る・ゴーサインを出す口を足さない。メモリの控えを正にしない |
| `src/monitor-task-issues.js` | モニターの「🗓 タスク」の一覧の判断と HTML・作るフォームの値の直し方の**純粋関数**（#4647）。`TASK_ISSUE_CLIENT_FNS` はモニターへ `fn.toString()` で埋め込むので**モジュールの外を参照しない** | I/O・`Date.now()` を持ち込まない（`now` を引数で受ける）。題・本文・結果を `taskEsc` を通さずに HTML に入れない |
| `src/builtin-tasks.js` / `src/builtin-tasks-io.js` | 組みこみのタスクの一覧・Issue の本文（手で行う手順つき）・下書きの計画の**純粋関数** / 下書きを出す I/O（GitHub に書かない。`bin/autopilot-tasks-to-issues`・#4646） | 組みこみを足すときは `tasks.js` の `BUILTIN_TASKS`・`BUILTIN_CATALOG`・`runBuiltinTask` を対で足す。前に何をしたかを手元のファイルに持たない（Bot の目印から見つけ直す）。何度動かしても同じ結果になるように作る（途中で落ちたら動かしなおすため） |
| `src/credentials-io.js` | 期限の事実を集める I/O（応答の頭・`rotated-at`・鍵のファイルの更新日時）と `bin/credential-expiry` の本体 | 判断を書かない（credentials.js へ）。`.pem` の中身・トークンの値を読まない・出さない。PAT の頭は `gh` の `exactToken` で読む（Bot へ切りかえない） |
| `src/learn-tasks.js` | 学びの I/O・組みこみのタスクの実行（`runBuiltinTask`）・Issue のフェーズではない worker（`runDetachedWorker`）・`/learnings*` `/tasks*`。daemon の startHttp と `task-issues-io.js` からだけ呼ぶ | 判断を書かない（learnings.js・credentials.js などへ）。タスクの記録をファイルに書かない。GitHub は project.js 経由 |

**新しい判断ロジックを追加する手順**: ① phases.js に純粋関数として書く → ② `test/` に
unit テストを付ける → ③ daemon/runner から呼ぶ。逆順（daemon に inline で判定を書く）は
逸脱。既存の `apply*` ステップ（`applyMergeProgression` / `applyClosedReconcile` /
`applyDodHandoffs` / `applyLabelHealing` / `applyAfterWaitLabels` / `applyPrProjection`）は
すべて「選別・計画 = phases.js 純粋関数、実行 = daemon + project.js」の形になっている。

## worker の端末と blocked の不変条件

- **autopilot が止まるときは worker を全部一緒に止める**（daemon の `exit` で `shutdownTerminal`。herdr は
  session ごと、tmux はその daemon が起こした worker だけ）。worker を daemon の外に残す実装にしない。
- **人間を待っているあいだは watchdog の時計（`tMax`・checkpoint）を進めない**（`activeElapsedMs`）。
- blocked に**自動で答えるのは「今回だけ」の選択肢**。「always allow」「switch to auto mode」を選ぶ規則・判定にしない。
  NG の規則（`NG_RULES`）は広めに取り、迷ったら人間を待つ側に倒す。
- 人間の答えとして送れるキーは `ALLOWED_KEYS` だけ（任意のキー列・制御文字を送らせない）。

## 依存規約

- **Node.js 標準モジュールのみ**（`fs` / `path` / `os` / `http` / `child_process` /
  `timers/promises` / `util`）。`package.json` に `dependencies` を**追加しない**
  （現在 dependencies なし・`private: true`・`license: MIT`）。
- 例外: `src/pw-check.js` の `require('playwright')` は monorepo root の `node_modules`
  から解決する（autopilot 自身はインストールしない）。
- CommonJS（`'use strict'` + `require` / `module.exports`）。ESM にしない。
- `module.exports` はファイル末尾に集約する（既存全ファイルの形）。
- **長い待ち（worker・`runPhase`）をまたいで同じ Bot のトークンを使わない**。寿命は 1 時間で、`bin/bot-token` は残り 5 分まで
  同じものを返すので、待つあいだに切れて 401 になる。書きこみの直前に `project.botToken()` を取り直す（#5071）。
- JSDoc は日本語で「なぜ」を書く（既存スタイル）。定数にも由来 Issue 番号を残す。

## テスト規約

- **`node --test`**（`cd tools/autopilot && node --test`）。テストランナー・アサーション
  ライブラリを追加しない（`node:test` + `node:assert`）。
- テストは `tools/autopilot/test/*.test.js`。**純粋関数中心**に書く。
- I/O を持つ関数（daemon / project / runner / version）は **`deps` 引数の注入**で
  差し替えてテストする（例: `version.js` の `deps.execFileP`、daemon の各
  `apply*(items, cfg, state, log, deps = {})`）。実 GitHub / 実 tmux に触るテストを書かない。
- 状態・トリガー（`phaseForItem` / ゲート解除 / Status・AI Status の集合）を変えたら
  `test/state-machine.test.js` の網羅テストを必ず更新する
  （手順は `.claude/rules/autopilot/state-and-labels.md`）。

## worker 設定（settings.js）の規約

- 設定の基底は `DEFAULT_SETTINGS`（推奨構成: **実装・レビュー系 = opus、分類・対話系 =
  sonnet**）。マージ順（後勝ち）は
  `DEFAULT_SETTINGS ← tools/autopilot/settings.json（repo 共通・コミット可）←
  ~/.config/autopilot/settings.json（開発者ごと。env AUTOPILOT_SETTINGS で場所変更可）`。
- `phases` はフェーズ単位 shallow merge、配列（`addDirs` / `args` 等）は**置き換え**
  （`mergeSettings`）。この挙動を変えない。
- permission モードは **`auto`**。root では `bypassPermissions` が使えず（参考にしたガイドラインでも避ける）、
  `acceptEdits` は確認プロンプトで worker が停止した実績があるため。
  **`auto` のとき `--allowedTools` / `permissions.allow` を出力しない**
  （classifier が判定を握るため機能しない。`buildClaudeCommand` の `allowlistApplies` 分岐）。
- `effort` は `DEFAULT_SETTINGS` では **opt-in**（既定 null。指定すると `--effort` フラグに
  なり、未対応の Claude Code では起動が壊れるため既定では出さない）。
  ただし **repo `tools/autopilot/settings.json` が全フェーズに `model: "opus"` +
  明示 `effort` を設定して上書き**している（実装・分類系 = medium、understand/decompose/
  review/address-review/discuss = high、`default` catch-all = medium）。理由: ①`--effort` を
  渡さないと worker が**グローバル `~/.claude/settings.json` の `effortLevel`（環境により
  xhigh）を漏れ継承**し、小タスクで過剰にコストを消費していた ②triage/discuss は sonnet
  だと Large 誤判定 → 不要な decompose を誘発するため opus 必須（過去 feedback）。
  effort レベルを変えるときはこの JSON を編集する（`DEFAULT_SETTINGS` ではなく repo settings が
  真実）。`--effort` 非対応の Claude Code を使う開発者は `~/.config/autopilot/settings.json`
  で phase の effort を null に戻して無効化できる。
- **起動時に読み込むものを増やさない**（`workerContext`）: 決まりはフェーズに要るものだけ・スキルとコネクターは切る。
  起動時の文は要求のたびに送られるので、1 回の作業で 10〜20 倍に効く。一覧・測り方・直し方は `docs/autopilot/prompts.md`。
- env `AUTOPILOT_CLAUDE_CMD` は settings より**最優先**（固定コマンド起動）。
- 壊れた settings JSON は **warn してスキップ**し既定で動き続ける（無人運用優先。
  ロード失敗で daemon を落とさない）。

## 変更の反映は daemon 再起動

daemon はモジュールを**起動時にロード**し、さらに**プロンプト一式 + 解決済み settings を
`<repo>/tmp/autopilot-run-*` へスナップショット**する（`snapshotRunAssets`。`/tmp` に置くと `--add-dir` の信頼の確認で worker が止まる）。つまり `tools/autopilot/` の
コード・プロンプト・settings をいくら編集しても、**走行中の daemon には反映されない**。
変更を効かせるには daemon を再起動する（`POST /shutdown` → 再起動）。
「merge したのに挙動が変わらない」の第一容疑者はこれ。

## ライセンス

`tools/autopilot/**` と `tools/autopilot/prompts/**`、autopilot が使う Smalruby 独自のコマンド
（`bin/autopilot-worktree` / `bin/autopilot-push` / `bin/autopilot-ask` / `bin/bot-token` / `bin/bot-git`）は、
リポジトリ全体の AGPL-3.0 ではなく **MIT ライセンス**（`tools/autopilot/LICENSE`。コマンドの先頭にも
`SPDX-License-Identifier: MIT` を書く）。これらに新規ファイル・コードを追加するときは
MIT のまま置けるか確認する（AGPL なコードのコピー持ち込み不可）。プロンプト /
`docs/autopilot/*.md` の末尾には License セクション（MIT 宣言）を踏襲する。
