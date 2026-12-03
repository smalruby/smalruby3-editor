# autopilot モニタ スクリーンショット

autopilot モニタ（`tools/autopilot/src/monitor.js` の Web UI）の動作イメージ。
`/board` に代表的なデータ（稼働バージョン + `tools/autopilot` の更新あり状態）を与えて
レンダリングしたもの。

| ファイル | 内容 |
| --- | --- |
| `monitor-version-footer.png` | フッターに稼働バージョン `branch @ shortCommit` を常時表示。更新があるときは `⬆️ 更新あり（N 件）` バッジを表示（#885） |
| `monitor-update-modal.png` | 更新バッジ押下で開く更新手順モーダル。`update autopilot` 指示のコピー、手動更新手順、`tools/autopilot` の差分コミット一覧（#885） |
| `monitor-d-wide-light.png` / `monitor-d-wide-dark.png` | 並べ方 D「作業机＋表」（1440×900）。左に答えが要る質問・学び・人間待ち、右に EPIC ごとの Issues（#2404） |
| `monitor-board-solo-priority.png` | Issues の並び。EPIC に属さない Issue は優先度ごとのまとまりにし、同じ優先度の EPIC の下に置く（P1 の EPIC → P2 の EPIC → EPIC に属さない · P2 → P3 の EPIC → EPIC に属さない · P3）（#2411） |
| `monitor-d-phone.png` | 幅 400px のとき。欄をタブに切りかえる（#2404） |
| `monitor-fix-instruction-light.png` / `monitor-fix-instruction-dark.png` | 「AI に直してもらう」のダイアログ。PR のいちばん新しい round の bot の指摘を整形して見せ、下のコメント欄に直してほしいことを書いて送る（空では送れない）（#2415） |
| `monitor-release-check-row-light.png` / `monitor-release-check-row-dark.png` | 「作業机」のリリース確認の行。札「リリース確認」、プレビューへのリンク、「確認の結果を書く」ボタン（#2430） |
| `monitor-release-check-dialog-light.png` / `monitor-release-check-dialog-dark.png` | 「確認の結果を書く」のダイアログ。観点（R1, R2, …）ごとに OK / NG とメモ、全体のコメントを書いて送る（#2430） |
| `monitor-board-sticky-before.png` / `monitor-board-sticky-after.png` | Issues を横にスクロールする前と、右端までスクロールして行の ⋯ を開いたところ。開閉・Issue · PR・題名の 3 列は左に残る（#2527） |
| `monitor-board-sticky-after-dark.png` / `monitor-board-sticky-phone-dark.png` | 同じくダーク（1280px）と、幅 400px で右端までスクロールしたところ（#2527） |
| `monitor-for-you-conflict-light.png` / `monitor-for-you-conflict-dark.png` | 「作業机」で、Review の PR が base とコンフリクトしている行。主ボタンは「コンフリクトを解消してもらう」（`POST /resolve-conflict`）（#2524） |
| `monitor-global-menu-closed.png` | 上の行の「⋯」から「tick を 1 回走らせる」を選んだ直後。メニューはすぐ閉じ、「tick を頼みました」のトーストが出る（#2525） |
| `monitor-heading-icon.png` | 上の行の見出しのアイコン（虹色の ∞ + A・ダーク・3 倍に拡大）（#2413） |
| `monitor-daemon-log.png` | 下の帯に流す daemon の動作ログの最新の行（時刻つき・入りきらないときは `…`）と、押して全文をツールチップで出したところ（#2668） |
| `monitor-desk-split-light.png` | 左「作業机」と右「Issues」の見出し（机・行の並びのアイコン）。Issues が interval の 2 倍より古いときの「HH:MM 時点（古い）」（注意の色）（#2681） |
| `monitor-desk-fresh-dark.png` | ダーク。tick 中・ボードの取り直し中に、両方の見出しに回る印と「更新中…」（#2681） |
| `monitor-desk-dragging.png` | 仕切りをドラッグしているところ。仕切りが AI の色になり、下に「684px · 49%」（#2681） |
| `monitor-desk-closed.png` | 仕切りを左端まで引いて閉じたところ。机のアイコンと件数の帯（#2681） |
| `monitor-desk-phone.png` | スマホの幅（390px）。仕切りは出さず、タブは「作業机」「Issues」のアイコンつき（#2681） |
| `monitor-question-marks-wide.png` / `monitor-question-marks-narrow.png` | 「答えが要る」の質問（幅 1400・800）。選択肢の頭は key ではなく並び順の印（A・B…）。「AI に任せる」は推奨を「Q1: B・Q2: A」で言う（#2808） |
