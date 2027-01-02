# autopilot モニタ スクリーンショット

autopilot モニタ（`tools/autopilot/src/monitor.js` の Web UI）の動作イメージ。
`/board` に代表的なデータ（稼働バージョン + `tools/autopilot` の更新あり状態）を与えて
レンダリングしたもの。

| ファイル | 内容 |
| --- | --- |
| `monitor-version-footer.png` | フッターに稼働バージョン `branch @ shortCommit` を常時表示。更新があるときは `⬆️ 更新あり（N 件）` バッジを表示（#885） |
| `monitor-update-modal.png` | 更新バッジ押下で開く更新手順モーダル。`update autopilot` 指示のコピー、手動更新手順、`tools/autopilot` の差分コミット一覧（#885） |
| `monitor-d-wide-light.png` / `monitor-d-wide-dark.png` | 並べ方 D「作業机＋表」（1440×900）。左に作業机、右に［表］に切りかえた EPIC ごとの Issues（#2404） |
| `monitor-board-narrow-1470-light.png` / `monitor-board-narrow-1470-dark.png` | Issues の欄（画面 1470px・欄 約 520px）。優先度の帯・開閉・Issue（PR の印）・題名（EPIC の 19/25 と進みの線）・いま・⋯ の 6 列で、横に動かさずに全部見える（#2934） |
| `monitor-board-narrow-1280-light.png` / `monitor-board-narrow-1280-dark.png` | 同じく画面 1280px・欄 約 460px（#2934） |
| `monitor-board-two-line-light.png` | 欄が約 440px より狭いとき。「いま」を題名の下の 2 行目に回す（#2934） |
| `monitor-board-priority-menu-dark.png` | 行の ⋯ の「優先度」。P0〜P3 の 4 つのボタンで、いまの値を押した形（#2934） |
| `monitor-board-solo-priority.png` | Issues の並び。EPIC に属さない Issue は優先度ごとのまとまりにし、同じ優先度の EPIC の下に置く（P1 の EPIC → P2 の EPIC → EPIC に属さない · P2 → P3 の EPIC → EPIC に属さない · P3）（#2411） |
| `phone-gate-pair.png`・`phone-gate-not-trusted.png`・`phone-gate-door.png`・`phone-gate-paired.png`（と `-dark.png`） | スマホの入口。Mac の QR コードと 4 けた・証明書を信じなかったとき・一覧・iPhone の覚えたあと。撮り方は `tools/playwright-verify/verify-phone-gate.mjs`（#6123） |
| `phone-gate-away.png`・`phone-gate-shut.png`・`phone-gate-mistakes.png`・`phone-gate-off.png`（と `-dark.png`） | スマホの入口。ほかの Wi-Fi・人間が閉じた・まちがいが続いた・開いている途中の iPhone（#6125） |
| `phone-gate-door-compare.png` | 入口の開け閉めの、合意した絵（左）と実装した画面（右）（#6125） |
| `phone-gate-compare.png` | スマホの入口の、合意した絵（左）と実装した画面（右）（#6123） |
| `phone-turns-list.png`・`phone-turns-ask.png`・`phone-turns-look.png`・`phone-turns-look-big.png`・`phone-turns-look-send.png`（と `-dark.png`） | iPhone の人間の番の一覧・質問・画面を確かめる・絵を大きくする・答えを送る（幅 390）。撮り方は `tools/playwright-verify/verify-phone-turns.mjs`（#6127） |
| `phone-wait-sending.png`・`phone-wait-look.png`（と `-dark.png`） | iPhone で、返事が来ないとき。答えを送っているあいだ・確認の画面の帯の下の知らせ（#6202） |
| `phone-lost-look.png`（と `-dark.png`） | iPhone で、切れたまま確認の画面を開いたとき。つながると中身が出る（#6235） |
| `phone-turns-kinds.png`（と `-dark.png`） | 番の全部の種類を入れた iPhone の一覧（幅 390）。撮り方は同じ（出力の `kinds-*.png`・#6296） |
| `phone-talk-list.png`・`phone-talk-idea.png`・`phone-talk-marks.png`・`phone-talk-split.png`・`phone-talk-off.png`（と `-dark.png`） | iPhone で新しいアイデアを話す。一覧の欄・決める画面・公開しない言葉・分ける・まだ渡せていない（幅 390）。撮り方は `verify-phone-turns.mjs`（出力の `talk-*`・#6298） |
| `phone-talk-compare.png` | 上の、合意した絵（左）と実装した画面（右） |
| `phone-turns-compare.png` | iPhone の一覧と質問の、合意した絵と実装した画面（#6127） |
| `monitor-flow-light.png` / `monitor-flow-dark.png` / `monitor-flow-phone.png` | 右の「EPIC の流れ」。4 つの段の列（1470×830・スマホの幅）（#6029） |
| `monitor-flow-table.png` | ［表］に切りかえたとき（#6029） |
| `monitor-flow-compare.png` | 合意した絵（左）と実装した画面（右）。上から PC・ダーク・スマホ（#6029） |
| `monitor-design-queue-light.png` / `monitor-design-queue-dark.png` / `monitor-design-queue-phone.png` | 作業机の「次に設計する EPIC」（1470×830・スマホの幅）（#6124） |
| `monitor-design-queue-error.png` | 同じ欄で、GitHub のビューを読めなかったとき（#6124） |
| `monitor-design-crit-light.png` / `monitor-design-crit-dark.png` / `monitor-design-crit-phone.png` | 設計中の枠の相談のページ（見本と基準の段。1470×830・スマホの幅）（#6128） |
| `monitor-design-story-compare.png` / `monitor-design-crit-compare.png` | 合意した絵（左）と実装した枠（右）（#6128） |
| `monitor-design-answer-states.png` | 送れない理由・言葉だけのときの選び・先を越された言葉・広げた見本（#6128） |
| `monitor-design-done-light.png` / `monitor-design-done-dark.png` / `monitor-design-done-phone.png` | autopilot に渡したあとの枠（1470×830・スマホの幅）（#6136） |
| `monitor-design-done-compare.png` | 合意した絵（左）と実装した枠（右）（#6136） |
| `monitor-design-private-light.png` / `monitor-design-private-dark.png` / `monitor-design-private-phone.png` | 公開しないことかもしれない言葉を聞くページ（#6136） |
| `monitor-design-retry.png` | GitHub に 1・2・3 回書けなかったときの枠（#6136） |
| `monitor-design-host-light.png` / `monitor-design-host-dark.png` / `monitor-design-host-phone.png` | 相談のページの「ホストに頼むこと」（1470×830・スマホの幅）（#6139） |
| `monitor-design-host-guide-light.png` / `monitor-design-host-guide-dark.png` / `monitor-design-host-guide-phone.png` | そこから開いた手順の案内（#6139） |
| `monitor-design-host-states.png` | 結果と断りが戻った・頼みだけのページ・取り下げた・ホストで続ける（#6139） |
| `monitor-design-host-compare.png` | 合意した絵（左）と実装した枠（右）（#6139） |
| `monitor-design-queue-compare.png` | 合意した絵（上）と実装した欄（下）（#6124） |
| `monitor-design-ahead-ask.png` / `monitor-design-ahead-light.png` / `monitor-design-ahead-dark.png` / `monitor-design-ahead-phone.png` | 相談中の並び（［ストーリーの案まで頼む］）と、案ができたとき（1470×830・スマホの幅）（#6141） |
| `monitor-design-ahead-wait-light.png` / `monitor-design-ahead-wait-dark.png` / `monitor-design-ahead-wait-phone.png` | 頼んだ案が始まるのを待っているとき。長い文が折り返す（1470×830・スマホの幅）（#6229） |
| `monitor-design-ahead-wait-compare.png` | 同じ札の直す前と直したあと。3 つの文 × 4 つの幅 × ライト・ダーク（#6229） |
| `monitor-design-ahead-turn.png` / `monitor-design-both.png` | 相談が終わって人間の番に出たとき / 相談のページが 2 つあるとき（#6141） |
| `monitor-design-ahead-compare.png` | 合意した絵（上）と実装した欄（下）（#6141） |
| `monitor-d-phone.png` | 幅 400px のとき。欄をタブに切りかえる（#2404） |
| `monitor-for-you-light.png` / `monitor-for-you-dark.png` / `monitor-for-you-phone.png` | 作業机。「次の 1 件」と「そのあと」の 1 列（#6028） |
| `monitor-desk-empty.png` | 作業机に、人間がすることが無いとき（#6028） |
| `monitor-desk-blocked.png` | 返事を待って止まっている worker が「次の 1 件」の上に出たとき（#6028） |
| `monitor-fix-instruction-light.png` / `monitor-fix-instruction-dark.png` | 「AI に直してもらう」のダイアログ。PR のいちばん新しい round の bot の指摘を整形して見せ、下のコメント欄に直してほしいことを書いて送る（空では送れない）（#2415） |
| `release-view-approve-light.png` / `release-view-approve-dark.png` / `release-view-approve-phone.png` | 確認の画面の「認める」。ダークとスマホの幅は、代わりの案が返ったところ（#6080） |
| `monitor-release-plan-back-light.png` | 代わりの案が返った EPIC の行。主ボタンは「確認の画面を開く」（#6101） |
| `release-view-approve-refused-light.png` / `release-view-approve-plan-light.png` / `release-view-approve-done-light.png` | まだ押せないとき・代わりの案・本番に出たあと（書きかけを写せる）（#6080） |
| `monitor-release-check-row-light.png` / `monitor-release-check-row-dark.png` | 「作業机」のリリース確認の行（次の 1 件）。札「確かめる」と、主ボタンの［確かめる］。押すと、モニターの中に確認の画面が開く |
| `monitor-release-check-dialog-light.png` / `monitor-release-check-dialog-dark.png` | 「確認の結果を書く」のダイアログ。観点（R1, R2, …）ごとに OK / NG とメモ、全体のコメントを書いて送る（#2430） |
| `monitor-for-you-conflict-light.png` / `monitor-for-you-conflict-dark.png` | 「作業机」で、Review の PR が base とコンフリクトしている行。主ボタンは「コンフリクトを解消してもらう」（`POST /resolve-conflict`）（#2524） |
| `monitor-topline-1280-light.png` / `monitor-topline-1470-dark.png` | 上の帯を 1 行に収めた形（画面 1280・1470）。状態・札「worker 3/3 · 重 1/1 · 5.4GB ▾」「Claude 36%」「残API 4666」・短い探す欄・実行履歴とタスクの数の付いた小さなボタン・一時停止・⋯（#2935・#3076） |
| `monitor-topline-api-pop-light.png` / `monitor-topline-api-pop-dark.png` | 「残API」の札を押して出る使いかたの窓。トークンごとの用途と REST / GraphQL の残り・枠・戻る時刻（少ないほうを太字）、少なくなったときに休む確認、記録の窓へのつながり（#3076） |
| `monitor-topline-limit-pop-light.png` / `monitor-topline-limit-pop-dark.png` | worker の札を押して出る並列の上限の窓。全体・重いの −/+ と始めない理由の一文。Issues の欄の負荷の行の代わり（#2935） |
| `monitor-global-menu-closed.png` | 上の行の「⋯」から「tick を 1 回走らせる」を選んだ直後。メニューはすぐ閉じ、「tick を頼みました」のトーストが出る（#2525） |
| `monitor-heading-icon.png` | 上の行の見出しのアイコン（虹色の ∞ + A・ダーク・3 倍に拡大）（#2413） |
| `monitor-daemon-log.png` | 下の帯に流す daemon の動作ログの最新の行（時刻つき・入りきらないときは `…`）と、押して全文をツールチップで出したところ（#2668） |
| `monitor-desk-sort-light.png` / `monitor-desk-sort-dark.png` / `monitor-desk-sort-phone.png` | 作業机の「PR を見る」の行に、画面の確認の分け・理由・いつ本番に出るかが出たところ（見本のデータ） |
| `monitor-desk-screen-light.png` / `-dark.png` / `-phone.png` | 作業机の［画面を見る］の行と、「小さなタスクのいま」の撮る順番を待つ行（見本のデータ） |
| `monitor-desk-checked-light.png` / `-dark.png` / `-phone.png` | 作業机の、AI が前と後の画面を確かめた「PR を見る」の行（見本のデータ） |
| `monitor-desk-switch-confirm.png` | 画面の確認に替える前の、行の中の確かめ（見本のデータ） |
| `monitor-screen-checked-light.png` | 「AI が確かめる」小さな PR の確認の画面。答える所が無い（見本のデータ） |
| `monitor-desk-approve-light.png` / `-dark.png` / `-phone.png` / `-blocked.png` | 作業机の小さなタスクの「認める」の行と、CI が落ちて押せないとき（見本のデータ） |
| `monitor-screen-approve-light.png` / `-dark.png` / `-phone.png` | 小さな PR の確認の画面の「認める」（見本のデータ） |
| `monitor-screen-approve-blocked-light.png` / `-dark.png` / `-phone.png` | 同じ画面で、CI が落ちて［GitHub を開く］を押せないとき（見本のデータ） |
| `monitor-screen-last-ask-light.png` / `-dark.png` / `-phone.png` | 小さな PR で、［まだ出さない］の理由で直した所をもう一度見るとき。上に理由と AI の返事が出る（見本のデータ） |
| `monitor-screen-check-back-light.png` / `-dark.png` / `-phone.png` | 小さな PR の確認の画面で、［気になる］を直したあと。前の画面・直す前・直したあとの 3 つと、たたんだ［よい］の点（見本のデータ） |
| `monitor-screen-check-light.png` / `-dark.png` / `-phone.png` / `-three.png` | 小さな PR の確認の画面。見る点 1 つと、3 つ（前がある・もともと無い・撮れなかった。見本のデータ） |
| `monitor-aside-light.png` / `monitor-aside-dark.png` / `monitor-aside-phone.png` | 作業机の「いまはやらない」を開いたところ。次の 1 件の文字のボタンと、そのあとの「↓」 |
| `monitor-aside-empty.png` | 全部を「いまはやらない」に外したとき |
| `monitor-aside-compare.png` | 合意した絵（左）と実装（右）を並べたもの |
| `monitor-away-light.png` / `monitor-away-dark.png` / `monitor-away-phone.png` | 作業机の見出しの［お知らせ］を開いたところ。Mac の通知と、スマホへの知らせの切りかえ、［スマホの入口］となくしたときの手順 |
| `monitor-away-compare.png` | 合意した絵（左）と実装（右）を並べたもの。右の中段は、スマホに届く知らせのもとになる GitHub のコメント |
| `monitor-merged-light.png` / `monitor-merged-dark.png` / `monitor-merged-phone.png` | マージから本番まで。流れのリリースの列の「済み」と「待ち」、作業机の「小さなタスクのいま」 |
| `monitor-merged-past.png` | リリースの列の「前に済んだもの」を開いたところ |
| `monitor-merged-compare.png` | 合意した絵（左）と実装（右）を並べたもの |
| `monitor-host-guide-light.png` / `monitor-host-guide-dark.png` / `monitor-host-guide-phone.png` | ホストですることの手順の案内（1470×830・スマホの幅） |
| `monitor-host-guide-done.png` | してほしいことを送ったあと。済んだ手順に印が付き、貼る 1 行が押せる |
| `monitor-host-guide-ask.png` | ホストへの頼みの案内（2 つの手順） |
| `monitor-host-working.png` | 作業机の「ホストで進めています」 |
| `monitor-host-compare.png` | 合意した絵（左）と実装（右）を並べたもの |
| `monitor-desk-split-light.png` | 左「作業机」と右「Issues」の見出し（机・行の並びのアイコン）。Issues が interval の 2 倍より古いときの「HH:MM 時点（古い）」（注意の色）（#2681） |
| `monitor-desk-fresh-dark.png` | ダーク。tick 中・ボードの取り直し中に、両方の見出しに回る印と「更新中…」（#2681） |
| `monitor-desk-dragging.png` | 仕切りをドラッグしているところ。仕切りが AI の色になり、下に「684px · 49%」（#2681） |
| `monitor-desk-closed.png` | 仕切りを左端まで引いて閉じたところ。机のアイコンと件数の帯（#2681） |
| `monitor-desk-phone.png` | スマホの幅（390px）。仕切りは出さず、タブは「作業机」「Issues」のアイコンつき（#2681） |
| `monitor-question-marks-wide.png` / `monitor-question-marks-narrow.png` | 質問の行（幅 1400・800）。選択肢の頭は key ではなく並び順の印（A・B…）。「AI に任せる」は推奨を「Q1: B・Q2: A」で言う（#2808） |
| `monitor-talk-start-light.png` | 「新しいアイデアを話す」を開いたところ（1470×830） |
| `monitor-talk-idea-light.png` / `monitor-talk-bug-dark.png` / `monitor-talk-phone.png` | 行き先と欄。EPIC・不具合（ダーク）・スマホの幅 |
| `monitor-talk-late.png` | めやすを過ぎて［もう一度頼む］が出たところ |
| `monitor-talk-public-light.png` / `monitor-talk-public-dark.png` / `monitor-talk-public-phone.png` | 公開しないほうがよい言葉・画像の選び・GitHub に出る文（窓の全部・ダーク・スマホの幅） |
| `monitor-talk-public-refused.png` / `monitor-talk-public-made.png` | 押したときの見直しで言葉が見つかったところ / 途中で止まって［続きをする］が出たところ（1470×830） |
| `monitor-talk-public-compare.png` | 合意した絵（左）と、公開する文を確かめる所の実装（右） |
| `monitor-talk-doubt-light.png` | AI が迷った話。種類の並びがはじめから開き、横のボタンは［替えない］ |
| `monitor-talk-similar-light.png` / `monitor-talk-similar-busy.png` | 似ているものと「#N に足す」/ 作っている途中の EPIC だけのとき（足すボタンが無い） |
| `monitor-talk-add-light.png` / `monitor-talk-add-dark.png` / `monitor-talk-add-phone.png` | EPIC に足す前に出る文。ライト・ダーク・スマホの幅 |
| `monitor-talk-add-compare.png` | 合意した絵（左）と、「#N に足す」の実装（右） |
| `monitor-talk-task-light.png` / `monitor-talk-task-dark.png` / `monitor-talk-task-phone.png` / `monitor-talk-task-opened.png` | 定期タスク。予定とだれがするか（1470×830・ダーク・スマホの幅）/ 作る画面を開いたあと |
| `monitor-talk-host-light.png` / `monitor-talk-host-dark.png` / `monitor-talk-host-phone.png` | ホストの Claude に貼る文（1470×830・ダーク・スマホの幅） |
| `monitor-task-last-light.png` / `monitor-task-last-dark.png` / `monitor-task-last-phone.png` | 用意ができたあと、最後に人間・ホストがすることの窓 |
| `monitor-talk-hand-compare.png` | 合意した絵（左）と、定期タスク・最後が人間のもの・貼る文の実装（右） |
| `monitor-talk-ask-light.png` | 種類は小さなタスクと分かっていて、「ここ」がどこかを先に聞く所 |
| `monitor-talk-vague-light.png` / `monitor-talk-which-light.png` / `monitor-talk-split-light.png` / `monitor-talk-split-phone.png` / `monitor-talk-split-one.png` | 案から選ぶ / 何のことかを聞く / 頼みを分ける（スマホの幅も）/ 分けたあとの 1 つめ |
| `monitor-talk-first-light.png` / `monitor-talk-first-dark.png` / `monitor-talk-first-phone.png` / `monitor-talk-first-wait.png` | 作る前の案。届いたところ（窓の全部・ダーク・スマホの幅）/ 待っているところ |
| `monitor-talk-first-1470.png` / `monitor-talk-shape-compare.png` / `monitor-talk-shape-compare-phone.png` | 案が届いたところ（1470×830）/ 合意した絵（左）と実装（右） |
| `monitor-talk-compare.png` | 合意した絵（左）と実装（右）を並べたもの |
