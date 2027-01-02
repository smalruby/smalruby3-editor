# Smalruby Marker Blocks (scratch-gui)

upstream ファイルに追加した Smalruby 固有コードのマーカー一覧。
マーカーの書式・ルールは `.claude/rules/code-style.md` の「Smalruby Marker Comments」を参照。

> このファイルは `.claude/` の外（`docs/maintenance/`）に置く。実装中に頻繁に編集するため、
> Claude Code の「設定ファイル編集」確認プロンプトで自動実行が止まらないようにするのが目的。

**重要**: Smalruby 固有ファイル（`packages/scratch-gui/.prettierignore` のホワイトリストに含まれるファイル）には
マーカー不要。このファイルに記載するのは **upstream ファイルに埋め込んだマーカーのみ**。

マーカーを追加・削除した場合は、下記の一覧を更新すること。

## マーカーを付けるもの・付けないもの

基準は upstream の tag `v13.7.2`（`.upstream-merge-history.json` の `lastMerge.upstreamCommit`）との差分。
目的は、upstream のマージでぶつかったときに「どこがスモウルビーの変更か」がすぐ分かること。

**付ける**（`// === Smalruby: Start of <機能名> ===` / `End` のペア。JSX の子の位置では `{/* ... */}`）:

- スモウルビーで足した行（import・処理・JSX・propTypes・mapStateToProps / mapDispatchToProps の項目）。
- upstream の行を書きかえた・包みなおした行（null の確認を足した、条件を足した など）。
- upstream の行を消したところ。消した行の代わりに、Start / End の間に「upstream はここで何をしていたか」を
  1 行のコメントで残す（例: `Upstream calls this.props.onRequestCloseFile() here.`）。
- 1 行だけの追加もペアにする（単一行のインラインは Start / End の数の検査に入らないため）。

**付けない**（機械的な変更）:

- パッケージ名の置きかえ（`@scratch/scratch-vm` → `@smalruby/scratch-vm` など）・import の名前の変更・import の並べかえ。
- JSDoc・コメントの言いかえだけの変更。
- 末尾のカンマ・空行・インデントだけの変更（後ろに行を足したための `,` も含む）。
- `eslint-disable` のコメントを消しただけの変更、未使用の変数を `_x` にしただけの分割代入の名前の変更。
- チュートリアル（`src/lib/libraries/decks/`・`tutorial-tags.js`・カードの部品）は upstream の v13.7.2 のまま使う。スモウルビーの変更を足さない（足すときはマーカーを付けてこの一覧に載せる）。

付けるときは、コードの動きを変えない（コメントの行だけを足す）。

## 現在のマーカー一覧

| ファイル | 機能名 | 説明 |
|----------|--------|------|
| `src/lib/audio/audio-buffer-player.js` | null-safe AudioContext (issue #633) | `?tab=sounds` 直接遷移時 (user gesture 前) に `SharedAudioContext` が createBuffer を持たない空オブジェクトを返しても crash しないよう、buffer を遅延生成にする。`buffer` getter / `ensureBuffer` / `_hasAudioContext` の追加と `play` のガード。`SharedAudioContext` 自体は変更しない (autoplay policy の既知不具合回避) |
| `src/lib/download-blob.js` | mobile-friendly download strategy (issue #833) | iOS/iPadOS Safari は anchor `download` 属性を無視するため、スクショ等の DL が無反応になる。`isAppleMobile` / `chooseDownloadStrategy` (純粋関数) / `makeFile` / `openBlobInNewTab` を追加し、モバイルでは Web Share API → 新規タブの順でフォールバック。デスクトップは anchor click のまま変更なし |
| `src/lib/detect-locale.js` | case-insensitive locale matching | URL (`?locale=` / `?lang=`) とブラウザの言語を、大文字・小文字を区別せずに対応言語と比べ、対応言語の正しい表記で返す（`ja-hira` → `ja-Hira`）。upstream は小文字にしてから `includes` で比べるため、`ja-Hira` のような大文字を含む言語に一致しない。`findSupportedLocale` の追加と 2 か所の比較（3 ペア） |
| `src/lib/detect-locale.js` | replace query-string with URLSearchParams | `query-string`（脆弱性のある `decode-uri-component` に依存）の代わりに、`URLSearchParams` で読む `src/lib/url-query.js`（Smalruby 固有）の default export を import する。呼び出し（`queryString.parse` / `queryString.stringify`）は upstream のまま（import の 1 ペア。`docs/adr/0009-replace-query-string-with-url-search-params.ja.md`） |
| `src/lib/detect-locale.js` | English editor entry | エディターの英語のページ（`/en/`・`/en/index.html`・プレビューの `/<slug>/en/`）では、`?locale=` が無ければブラウザの言語によらず英語にする `isEnglishEditorPath` とその判定（2 ペア・`docs/seo/README.md`） |
| `src/lib/throttled-property-hoc.jsx` | deliver the last throttled value | 間引く時間の中に届いた最後の値を、時間が過ぎたら描く（upstream は捨てる）。エディタを開いた直後に、作業場の右上のスプライトの薄い絵が出ないことがあるのを防ぐ。スプライトの一覧とステージの絵も同じ部品を使う（2 ペア） |
| `test/unit/util/throttled-property-hoc.test.jsx` | deliver the last throttled value | `src/lib/throttled-property-hoc.jsx` の同じマーカーのテスト（import と describe の 2 ペア） |
| `src/lib/query-parser-hoc.jsx` | replace query-string with URLSearchParams | `query-string`（脆弱性のある `decode-uri-component` に依存）の代わりに、`URLSearchParams` で読む `src/lib/url-query.js`（Smalruby 固有）の default export を import する。呼び出し（`queryString.parse` / `queryString.stringify`）は upstream のまま（import の 1 ペア。`docs/adr/0009-replace-query-string-with-url-search-params.ja.md`） |
| `src/lib/save-project-to-server.js` | replace query-string with URLSearchParams | `query-string`（脆弱性のある `decode-uri-component` に依存）の代わりに、`URLSearchParams` で読む `src/lib/url-query.js`（Smalruby 固有）の default export を import する。呼び出し（`queryString.parse` / `queryString.stringify`）は upstream のまま（import の 1 ペア。`docs/adr/0009-replace-query-string-with-url-search-params.ja.md`） |
| `test/unit/util/detect-locale.test.js` | case-insensitive locale matching | `src/lib/detect-locale.js` の同じマーカーのテスト。scratch-l10n の import と、大文字・小文字を区別しない比べ方の describe（2 ペア） |
| `test/unit/util/detect-locale.test.js` | English editor entry | `src/lib/detect-locale.js` の同じマーカーのテスト。`/en/` ではブラウザが日本語でも英語、`?locale=` が勝つ、ほかのパスはブラウザに従う（1 ペア） |
| `test/unit/util/tutorial-from-url.test.js` | replace query-string with URLSearchParams | `query-string`（脆弱性のある `decode-uri-component` に依存）の代わりに、`URLSearchParams` で読む `src/lib/url-query.js`（Smalruby 固有）の default export を import する。呼び出し（`queryString.parse` / `queryString.stringify`）は upstream のまま（import の 1 ペア。`docs/adr/0009-replace-query-string-with-url-search-params.ja.md`） |
| `src/reducers/gui.ts` | Redux state registry | Smalruby reducer の import |
| `src/reducers/gui.ts` | initial state | Smalruby 初期 state の展開 |
| `src/reducers/gui.ts` | reducers | Smalruby reducer の登録 |
| `src/containers/sprite-library.jsx` | localized library sprite names | 「スプライトを選ぶ」の一覧で、コースのキャラクター（Shimaraby / Shimacat）を言語の名前（シマラビ / シマネコ）にする（import・`localizeSprites`・render の 3 ペア）。一覧の名前・検索・足したスプライトの名前がそろう。名前の表は `src/lib/lessons/sprite-names.js`（`docs/lessons/source-files.md`） |
| `src/containers/connection-modal.jsx` | smalrubot firmware flash | SmalrubotS1 ファームウェア書き込みの import、ハンドラー、props |
| `src/containers/connection-modal.jsx` | meshV2 initial step feature | Mesh v2 接続初期ステップ |
| `src/containers/connection-modal.jsx` | meshV2 connected message feature | Mesh v2 接続済みメッセージ |
| `src/containers/connection-modal.jsx` | meshV2 back button feature | Mesh v2 戻るボタン |
| `src/components/connection-modal/connection-modal.jsx` | smalrubot firmware flash | SmalrubotS1 ファームウェアボタン propType |
| `src/components/connection-modal/connection-modal.jsx` | network filter detection feature | ネットワークフィルター検出 |
| `src/reducers/modals.js` | smalrubot firmware modal | ファームウェアモーダル開時に接続モーダルを自動で閉じる |
| `src/reducers/modals.js` | lessons library | レッスン表のモーダル `lessonsLibrary`（定数・初期状態・`openLessonsLibrary` / `closeLessonsLibrary` の定義と export。`docs/lessons/lesson-table.md`） |
| `src/components/connection-modal/connection-modal.jsx` | meshV2 initial step feature | Mesh v2 初期ステップ UI |
| `src/components/connection-modal/connection-modal.jsx` | smalrubotS1 dedicated flow | SmalrubotS1 専用フロー (PHASES、ステップ振り分け、propTypes) |
| `src/containers/connection-modal.jsx` | smalrubotS1 dedicated flow | SmalrubotS1 専用フロー (initial phase 判定、ハンドラー、props) |
| `src/containers/connection-modal.jsx` | meshV2 seat connect feature | 出席番号でつながる（phase 切り替え・ハンドラー・待ち合わせ中は接続済み画面へ移らない・エラーは番号画面が表示・props） |
| `src/components/connection-modal/connection-modal.jsx` | meshV2 seat connect feature | 出席番号でつながる（PHASES、番号画面の表示、propTypes） |
| `src/components/connection-modal/connected-step.jsx` | meshV2 seat connect feature | 接続済み画面の「そろい具合」の 1 行 |
| `src/components/connection-modal/connected-step.jsx` | meshV2 connected message feature | Mesh v2 接続済みステップ UI |
| `src/components/menu-bar/menu-bar.jsx` | smalrubot firmware menu | アーテックロボのメニュー（`menu-smalrubot-s1`）のレンダリング（拡張機能を読みこんだときだけ出す）と、開く・閉じるの Redux 接続（`onClickSmalrubotS1` / `onRequestCloseSmalrubotS1`）。ファームウェアの書きこみはメニューに置かない（接続の画面の「先生用」と失敗の画面から行う） |
| `src/components/menu-bar/menu-bar.jsx` | studuino mode menu | アーテックロボのメニューの中身（`StuduinoModeMenuItems`: 「つないで動かす／書きこんで動かす」の 2 択と「入出力の設定」）・メニューバーの名前の横の札（`StuduinoModeChip`）と、`handleChooseStuduinoMode`（いまと同じ使い方を選んだら閉じるだけ。入った直後に入出力の設定を開く）・`handleOpenStuduinoPortSettings`・`studuinoMode` / `onOpenStuduinoPortSettings` の propType と Redux 接続。切り替える前に使えないブロックを確かめ、あれば切り替えずにダイアログを開く（`checkModeSwitch`・`onOpenStuduinoSwitchDialog`・`studuinoSettings`）。メニューは Web Serial が無くても出す（`docs/studuino-mode/README.md`） |
| `src/components/gui/gui.jsx` | smalrubot firmware modal | SmalrubotS1 ファームウェアモーダルの import と配置 |
| `src/components/gui/gui.jsx` | classroom modal | 「作品をスマホで見せる」の窓 `PlayShareModal` の import と配置も含む。クラスルームモーダルの import と配置（モーダル非表示中は退室依頼の見張り `ClassroomKickRequestWatcher` と、読み直したあとに「おかえりなさい」を自動で出す `ClassroomWelcomeBackAutoOpen` を代わりにマウント）。先生のクラス管理は `ClassroomTeacherModalHost` で置く（いちど開いたらログイン中は隠して残す。`ResponsiveGui` の入口では `<GUI>` の外の `ClassroomTeacherModalAboveGui` が置き、ここは何も描かない）。先生の部品（`ClassroomTeacherKickAlerts`・`ClassroomTeacherPanel`・`ClassroomTeacherModalHost`）は `ClassroomTeacherIntl` で包む（`ja-Hira` でも漢字で出す。`docs/classroom/README.md`）。`teacherWorkBarVisible` の destructure・propType |
| `src/components/gui/gui.jsx` | bug report modal | プログラム不具合報告モーダルの import、`legalLinks` の「不具合を報告」リンク、`<BugReportModal />` 配置、`handleBugReportClick` ハンドラ、`onOpenBugReportModal` prop/propType、props 伝播防止リスト |
| `src/containers/gui.jsx` | bug report modal | `openBugReportModal` の import、`onOpenBugReportModal` を Redux `openBugReportModal()` にマップ |
| `src/components/modal/modal.css` | default modal background | `.modal-content` (非フルスクリーン) に既定背景 `$ui-white` を付与し、本文背景の設定漏れでも青いオーバーレイが透けないようにする (案X)。`background-clip: padding-box` で枠（白 25%）の下は塗らず、枠は上流と同じ淡い青に見せる |
| `src/components/gui/gui.jsx` | meshV2 classroom binding | クラス状態に応じて Mesh v2 ドメインを参加コードに固定する常時マウントの binding と、課題に入っているか・全画面かをメッシュに知らせる `MeshBoostContext`（`containers/mesh-boost-context.jsx`） |
| `src/components/gui/gui.jsx` | mesh status popup | メッシュの「状態と履歴」ウィンドウ（`containers/mesh-status-popup.jsx`）の import と、エディターとプレイヤーのツリー（`StageWrapper` 内）への常時マウント（`docs/mesh-v2/status-window.md`） |
| `src/components/stage-header/stage-header.jsx` | mesh status button | 緑の旗・停止（`Controls`）とメッシュのボタン（`MeshStatusButton`）を 1 つのまとまり（`controlsGroup`）に入れる。通常表示と全画面の 2 か所 + import |
| `src/components/stage-header/stage-header.jsx` | mesh boost indicator | メッシュブーストのロケット（`MeshBoostIndicator`・`components/mesh-boost-indicator/`）を、**全画面のときだけ** `Controls` の次に置く（通常表示には置かない）+ import |
| `src/components/stage-header/stage-header.jsx` | console button | コンソールのボタン（`SmalrubyConsoleButton`）をメッシュのボタンの後ろに置く。通常表示と全画面の 2 か所 + import。全画面をやめるボタンに `data-testid`（`stage-header-unfullscreen`。キーボードでコンソールを閉じたあとのフォーカスの行き先）を付ける 1 か所 |
| `src/components/stage-header/stage-header.jsx` | koshien practice game button | 甲子園の練習ゲームのボタン（`KoshienPracticeGameButton`・`components/koshien-practice-game-button/`）を、通常表示の `>_` の右に置く（全画面には置かない）+ import |
| `src/components/stage-header/stage-header.jsx` | studuino write button | Studuino モード（書きこんで動かす）のときだけ、旗・止めるの後ろに「Studuino に書きこむ」のボタン（`StuduinoWriteButton`）を置く。通常表示と全画面の 2 か所 + import |
| `src/components/stage-header/stage-header.jsx` | right column top | エディタ（全画面・プレーヤーでない）のとき（`asHighAsTabs`）、通常表示の `.stage-menu-wrapper` に `.as-high-as-tabs` を付ける（分割代入と propType も） |
| `src/components/stage-header/stage-header.css` | right column top | 縦の短い画面（`max-height: 800px`）で `.as-high-as-tabs` のとき、見出しを左のタブの列と同じ 2.25rem に縮める（上下の余白 1px でボタン 2rem + 2px が収まる）。右の列の上の端を左のスクリプトエリアの上の端にそろえ、基板がボタンを隠さない。右の列がステージでも同じ高さにして、列を切りかえてもボタンが上下に動かない（`docs/design-system/code-tab.md`） |
| `src/containers/stage-header.jsx` | right column top | `isHeaderAsHighAsTabs`（全画面・プレーヤーでないか）を `asHighAsTabs` にマップ・named export |
| `src/components/stage/stage.jsx` | console | ステージの上にコンソール（`SmalrubyConsole`）を重ね、質問と答えの口を渡す。コンソールの表示中はステージの質問の欄を出さない（`consoleVisible`）。日本語タブでは、コンソールを右の列に描き（`inColumn`）、その表示中はステージを隠す（`consoleInColumn` → `.hidden-for-console`）。import・分割代入・propTypes |
| `src/components/stage/stage.css` | console | 日本語タブでコンソールを出しているあいだ、ステージを隠す（`.stage-wrapper.hidden-for-console`）。大きさを保ったまま列の外へ出して `visibility: hidden` にする（`display: none` だとモニターが大きさ 0 で並びに入らない） |
| `src/containers/stage.jsx` | console | `vm` をステージのコンポーネントへ渡す・`consoleVisible` を `state.scratchGui.smalrubyConsole.visible` にマップ・`consoleInColumn`（日本語タブで全画面でもプレイヤーだけでもないとき）をマップ・`shouldComponentUpdate` で `consoleInColumn` / `consoleVisible` の変化を描き直しに入れる（propTypes も）・`componentDidUpdate` で、隠れて 0×0 のステージの canvas をステージの大きさのままにする（`stageCanvasSize`。0×0 だと提出・保存のサムネイルが空になる）・`JAPANESE_TAB_INDEX` と `stageCanvasSize` の import |
| `src/components/gui/gui.jsx` | Japanese right column | スプライトと背景の一覧（`.target-wrapper`）を `JapaneseRightColumn` で包む（日本語タブのあいだは、コンソールの置き場・札を足し、一覧を隠す）。import |
| `src/components/gui/gui.jsx` | studuino practice board in the right column | スプライトと背景の一覧（`.target-wrapper`）を `StuduinoRightColumn`（`components/studuino-right-column/`）で包む（`JapaneseRightColumn` の内側）。Studuino モードでは練習用の基板を右の列の高さいっぱいに出し、一覧を下の札の後ろに隠す（`docs/design-system/code-tab.md` の「Studuino モードの右の列」）。import と配置 |
| `src/components/stage/stage.jsx` | studuino practice board in the right column | 練習用の基板を右の列に出しているあいだ（`studuinoBoardInColumn`）、ステージを `.hidden-for-console` で隠す（大きさは保つ）。分割代入・class・propTypes |
| `src/containers/stage.jsx` | studuino practice board in the right column | `studuinoBoardInColumn` を `isStuduinoBoardInColumn(state)`（`reducers/studuino-mode.js`）にマップ・`shouldComponentUpdate` の比較・propTypes・import |
| `src/components/gui/gui.jsx` | koshien practice game in the right column | スプライトと背景の一覧を `KoshienRightColumn`（`components/koshien-right-column/`）で包む（`StuduinoRightColumn` の内側）。甲子園の拡張機能を入れたら、練習ゲームを右の列の高さいっぱいに出し、一覧を下の札の後ろに隠す（`docs/design-system/code-tab.md` の「甲子園の練習ゲームの右の列」）。import と配置 |
| `src/components/gui/gui.jsx` | release button focus | 右の列（`stageAndTargetWrapper` の `<aside>`）の `onClick` に `releaseButtonFocus`（`lib/release-button-focus.js`）を付け、マウスか指で押したボタンのフォーカスを外す（続けて押した `Space` をゲームに届けるため。import と合わせて 2 ペア。`docs/adr/0012-let-space-switch-checkboxes.ja.md`） |
| `src/components/stage-wrapper/stage-wrapper.jsx` | full screen tab order | 全画面のあいだ、裏の部品へ `Tab` で行かないようにする `useFullScreenInert`（`lib/use-full-screen-inert.js`）の import・呼び出し・`componentRef`（3 ペア。`docs/adr/0013-keep-tab-inside-the-full-screen.ja.md`） |
| `src/components/stage/stage.jsx` | full screen tab order | 全画面のコンソールを出しているあいだ、その下のモニター（スライダー・リスト）を `inert` にする（同じ ADR） |
| `src/components/stage/stage.jsx` | koshien practice game in the right column | 練習ゲームを右の列に出しているあいだ（`koshienGameInColumn`）、ステージを `.hidden-for-console` で隠す（大きさは保つ）。分割代入・class・propTypes |
| `src/containers/stage.jsx` | koshien practice game in the right column | `koshienGameInColumn` を `isKoshienGameInColumn(state)`（`reducers/koshien-mock-panel.js`）にマップ・`shouldComponentUpdate` の比較・propTypes・import |
| `src/components/menu-bar/menu-bar.jsx` | mesh status popup | メッシュのメニューの「状態と履歴を見る」（`menu-bar-mesh-status`）と、`openMeshV2StatusPopup` の import・`onOpenMeshV2StatusPopup` の dispatch と propType |
| `src/components/connection-modal/connected-step.jsx` | mesh status popup | メッシュの接続済み画面の［状態と履歴］ボタン（`mesh-v2-open-status`）の import と配置 |
| `src/components/connection-modal/connection-modal.jsx` | mesh header design system | メッシュの接続のモーダルだけ、ヘッダーの題を太字 1.2rem にし（`.mesh-v2-header-title`）、ヘルプをヘッダーに置かず、どの画面でも本文の下に `MeshV2HelpRow`（`mesh-v2-help-row.jsx`・`meshV2-help`）を出す。その import と `extensionId` の propType（`docs/design-system/components/modal.md` の「つなぐ画面」） |
| `src/components/gui/gui.jsx` | lesson goal watcher | レッスンモードのあいだ VM を見張り、チャレンジの「できた」を判定して記録・「できた！」を出す常時マウントのコンテナ（`containers/lesson-goal-watcher.jsx`）の import と配置 |
| `src/components/gui/gui.jsx` | backpack contents watcher | バックパックに中身があるかを `textbookLayout.backpackHasContents` に知らせ続ける常時マウントのコンテナ（`containers/backpack-contents-watcher.jsx`）の import と配置。中身があるあいだは便利な機能を切にできない（`docs/design-system/textbook-layout.md`） |
| `src/components/gui/gui.jsx` | reset all dialog | 「すべての設定と記録をリセット」の確かめの画面（`containers/reset-all-dialog.jsx`。開いているときだけ描く）の import と配置（`docs/design-system/textbook-layout.md`） |
| `src/components/gui/gui.jsx` | block activity diagram | ブロックを右クリック →「アクティビティ図」の項目をブロックのメニューに足し、そのスクリプトの図をパネルに描く常時マウントのコンテナ（`containers/block-activity-diagram.jsx`）の import と配置 |
| `src/components/gui/gui.jsx` | studuino practice board | Studuino の拡張機能を読みこんだときだけ出す練習用の基板のパネル（`containers/studuino-practice-board.jsx`。document.body への portal。通常モードだけ。Studuino モードの基板は右の列）の import と配置。MobileGui には置かない |
| `src/components/gui/gui.jsx` | save target | 保存先（パソコンのファイル・Google ドライブ）を VM につなぐ常時マウントのコンテナ（`containers/save-target-sync.jsx`。何も描かない。作品が差しかわったら保存先を外す・`docs/computer-file/README.md`）と、つながったパソコンのファイルへの自動保存（`containers/computer-file-auto-save.jsx`。何も描かない）、保存の知らせ（注意のアラート）と上書きの問い（確認のダイアログ）の受け手（`containers/computer-file-prompts.jsx`）の import と配置。MobileGui も中でこの GUI を描くので、スマホでも働く |
| `src/components/gui/gui.jsx` | google admin policy notice | Google のログインが学校の管理者に止められた（`admin_policy_enforced`）ときの、先生への案内の画面（`containers/google-admin-policy-notice.jsx`。開いているときだけ描く・`docs/google-drive/README.md`）の import と配置。MobileGui も中でこの GUI を描くので、スマホでも働く |
| `src/components/gui/gui.jsx` | japanese mode project mark | 日本語モードで作った作品の印（`extensionStorage.smalrubyJapaneseMode`）を日本語で書いているかに合わせて書き、印のある作品を開いたら日本語のタブへ移す常時マウントのコンテナ（`containers/dncl-project-mode-sync.jsx`。何も描かない）の import と配置（`docs/dncl/settings.md` の「作品の印」） |
| `src/components/gui/gui.jsx` | studuino mode | VM の Studuino の設定（extensionStorage）を redux（`studuinoMode`）へ写す常時マウントのコンテナ（`containers/studuino-mode-sync.jsx`。何も描かない）と入出力の設定のモーダル（`containers/studuino-port-settings-modal.jsx`。開いているときだけ描く）、使えないブロックの印と件数（`containers/studuino-unusable-blocks.jsx`）、切り替えられないときのダイアログ（`containers/studuino-mode-switch-dialog.jsx`）、書きこみのモーダル（`containers/studuino-write-modal.jsx`）の import と配置。MobileGui には置かない |
| `src/components/gui/gui.jsx` | welcome modal | 初回訪問者向けウェルカムモーダル HOC の import と配置、`onShowWelcomeModal` prop |
| `src/containers/gui.jsx` | welcome modal | `onShowWelcomeModal` を Redux `openWelcomeModal()` にマップ |
| `src/components/gui/gui.jsx` | DNCL mode notice | DnclModeNotice コンポーネントの import・配置・`onRequestExitDnclMode` prop |
| `src/components/gui/gui.jsx` | lesson mode | レッスンモードのコンテナ `LessonMode`（課題バー + チャレンジを開く流れ）と GA 計測のコンテナ `LessonAnalytics`（描画しない）、クラスの課題へ進み具合を送るコンテナ `LessonProgressSync`（本人の確認のダイアログだけ描画する）の import。答えを書く問題のあいだ右の列を差しかえる `LessonAnswer`（`JapaneseRightColumn` を包む）と、左の列を縮める `editorBesideAnswers`。メニューバーと本体（`flexWrapper`）のあいだへの常時マウント（課題バーを画面の幅いっぱいに出す）。`lessonTaskBarVisible` の destructure・propType と、本体に `bodyWrapperWithLessonTaskBar` を付ける classNames（`docs/lessons/lesson-mode.md`） |
| `src/containers/gui.jsx` | lesson mode | `getCurrentChallenge` の import と、`lessonTaskBarVisible`（チャレンジを開いているか）の state マッピング |
| `src/components/gui/gui.css` | lesson mode | `.body-wrapper-with-lesson-task-bar`: 課題バー（2.5rem）が出ているあいだ本体の高さをその分縮める（narrow-height・メニューバーなしの組み合わせも）。`--lesson-task-bar-height` は、iPad の縦で新しい版の知らせを課題バーの上へよける高さ（`update-notification.css` が読む） |
| `src/components/gui/gui.jsx` | classroom teacher work bar | 先生がクラス管理から作品を開いている間の「戻る帯」`ClassroomTeacherWorkBar` の import（classroom modal の import の中）と、レッスンの課題バーの下への常時マウント（`ClassroomTeacherIntl` で包む）。本体に `bodyWrapperWithTeacherWorkBar` を付ける classNames（`docs/classroom/screens/README.md`） |
| `src/containers/gui.jsx` | classroom teacher work bar | `isTeacherWorkBarVisible` の import と、classroom modal のマッピングの中の `teacherWorkBarVisible` |
| `src/components/gui/gui.css` | classroom teacher work bar | `.body-wrapper-with-teacher-work-bar`: 戻る帯（2.25rem）が出ているあいだ本体の高さをその分縮める（課題バー・narrow-height・メニューバーなしの組み合わせも） |
| `src/components/gui/gui.jsx` | lessons library | レッスン表のコンテナ `LessonsLibrary` の import と、他のモーダルと並ぶ場所（`WelcomeModalHOC` の次）への常時マウント（`docs/lessons/lesson-table.md`） |
| `src/containers/gui.jsx` | DNCL mode notice | `onRequestExitDnclMode` を Redux `setDnclMode(false)` + `requestExternalExitDnclMode()` にマップ |
| `src/components/gui/gui.jsx` | genai concierge | 「生成AI に相談」の顔（`GenaiConcierge`）の import とスクリプトエリアへの常時マウント。表示条件はコンテナ側で判定（`docs/genai-consult/README.md`） |
| `src/components/extension-button/extension-button.jsx` | studuino mode extension button | Studuino モードのとき［拡張機能を追加］を描かない（D13。`studuinoMode` の分割代入・早期の `return null`・propType）。`src/components/gui/gui.jsx`（`studuinoMode` を受けて渡す・propType）と `src/containers/gui.jsx`（`isStuduinoMode` の import と `mapStateToProps`）にも同じ名前のマーカーがある |
| `src/components/gui/gui.jsx` | Redux action props prevention | Redux action props の伝播防止 |
| `src/components/gui/gui.jsx` | url loader loading state (#972) | URL ローダーモーダルのローディング状態 `urlLoaderLoading`（URLLoaderHOC 注入）を destructure し、`<URLLoaderModal loading>` 2 箇所へ伝播 + propType。ロード中に「開く」/入力を無効化しスピナー表示する UX 用（1 行インライン ×4） |
| `src/components/gui/gui.jsx` | iPad portrait narrow desktop stage size | 744〜1023px viewport で stage を small に強制 (issue #572 Phase 3-C, #599 で 768→744 拡張) |
| `src/components/gui/gui.css` | iPad portrait narrow desktop layout | 744〜1023px viewport で editor-wrapper の flex-basis を緩める (issue #572 Phase 3-C, #599 で 768→744 拡張) |
| `src/components/gui/gui.css` | iPad portrait legal links cleanup | 744〜1023px viewport でコードの上のリンク（いまは「不具合を報告」だけ。`.feedback-link`）を非表示 (issue #600, #599 で 768→744 拡張) |
| `src/components/gui/gui.css` | narrow-height vertical chrome compression | max-height: 800px で body-wrapper / tab-list の高さを圧縮 (issue #600) |
| `src/components/menu-bar/menu-bar.css` | narrow-height menu bar compression | max-height: 800px で menu-bar 48→40px に圧縮 (issue #600) |
| `src/components/menu-bar/menu-bar.css` | classroom teacher menu | 右端の「クラス管理」ボタンの余白 |
| `src/playground/index.css` | narrow viewport vertical scroll lock | 狭幅画面で縦スクロールを overflow-y: clip で抑止 (issue #572 Phase 1) |
| `src/playground/index.css` | iPad portrait min-width relax | 744〜1023px viewport の min-width: 1024px を緩めて横スクロールを抑止 (issue #572 Phase 3-C, #599 で 768→744 拡張) |
| `src/containers/gui.jsx` | smalrubot firmware modal | SmalrubotS1 ファームウェアモーダル state マッピング |
| `src/containers/gui.jsx` | classroom modal | クラスルームモーダル state マッピング |
| `src/containers/gui.jsx` | classcode auto-open | クラスコード URL パラメーターによるモーダル自動オープン |
| `src/components/menu-bar/menu-bar.jsx` | classroom button | クラスルームボタンの import、レンダリング、Redux 接続。ラベルの横の印は `ClassroomMenuStatus`（レッスンの課題の進み具合の ○ / 2/4 / ✓ だけ。ふつうの課題では何も出さない）。その右に参加中はいつも `ClassroomMenuSubmitButton`（「提出する」/「提出済み ✓」/「返却済み ✓」。提出の状態はこのボタンで表す） |
| `src/components/menu-bar/menu-bar.jsx` | play share menu | 「ファイル」メニューのいちばん下の「作品をスマホで見せる…」（`playShareAvailable` = `selectPlaySource` があるときだけ）。propTypes と Redux 接続は 1 行のマーカー、import は classroom button のマーカーの中 |
| `src/components/menu-bar/menu-bar.jsx` | classroom teacher menu | 先生用「クラス管理」メニューを右端（? の左）に置く（`ClassroomTeacherIntl` で包み、`ja-Hira` でも漢字で出す。import は classroom button のマーカーの中）。先生ログイン中はウェルカムの吹き出しを出さない（welcome tooltip マーカー内）・`classroomTeacherLoggedIn` の Redux 接続 |
| `src/components/menu-bar/menu-bar.jsx` | welcome tooltip | About (`?`) ボタンの左隣にウェルカムバルーンを描画。`buildAboutMenu` 内に `WelcomeTooltip` 配置 + `position: relative` 化、`handleClickWelcomeTooltip` ハンドラ追加、`onShowWelcomeModal` 用 mapDispatchToProps 追加。先生ログイン中・レッスンモード中・生徒がクラスに参加中は吹き出しを出さない（参加中は iPad の幅で「提出する」を覆うため） |
| `src/components/menu-bar/menu-bar.jsx` | version update notification / version update notification messages / version update notification UI | 新しい版の知らせ（ロゴのハッチと、タブの右に出す緑の札 `UpdateNotification`）。`createVersionChecker` で版を確かめ、出すか・待つかは `lib/update-notification.js`（保存していない変更があるとき・生徒がクラスに参加しているあいだ・先生のログイン中・授業の時間（`isClassHours`）は待つ）。`updateNotificationState` / `applyUpdateNotification` / `handleUpdateAvailable` / `handleUpdateNotificationClick`（読み込み直す前の確認は `askConfirm`）。import は replace Scratch logos with Smalruby logo マーカーの中 |
| `src/components/menu-bar/menu-bar.jsx` | help menu | 「チュートリアル」「デバッグ」をメニューバーのボタンから「?」メニューの項目へ移す。`buildHelpMenuItems`（チュートリアル `menu-bar-help-tutorials`・デバッグ `menu-bar-help-debug`・バージョン `menu-bar-help-version` と `onClickAbout` の項目）を `lib/help-menu.js` の `arrangeHelpMenu` で `HELP_MENU_SECTIONS` の並びのまとまりに分け、まとまりごとに `MenuSection` で描く（upstream の `onClickAbout.map` の置きかえ）。`ariaMessages.version` / `versionDevelopment`、`handleClickVersion`（`versionChecker.check()`）、import。`?` の div に `data-testid="menu-bar-about"`、upstream のボタン群（と先頭の `Divider`）・`helpIcon` / `debugIcon` import を削除 |
| `src/components/menu/menu.jsx` | menu item analytics | `MenuItem` の `analyticsId` prop（分割代入・propTypes）。付いた項目は、押すと `lib/menu-item-analytics.js` の `trackMenuItem` で GA4 に送ってから `onClick` を呼ぶ。先生のログイン中かは `MenuItemAnalyticsContext` で受け取る（`docs/menu-bar/README.md` の「GA の計測」） |
| `src/components/menu-bar/menu-bar.jsx` | menu item analytics | import・ファイルと編集のメニューの upstream の項目の `analyticsId`・`MenuItemAnalyticsContext.Provider`（`classroomTeacherLoggedIn`）で Box の中を包む・「レッスン」「クラス」のボタンの `handleClickLessons` / `handleClickClassroom`（bindAll を含む）。Smalruby の項目（Google ドライブ・Scratch から読み込む・ルビーを作る・「?」）の `analyticsId` は、それぞれの既存のマーカーの中 |
| `src/components/menu-bar/preference-menu.jsx` | menu item analytics | `PreferenceMenu` / `PreferenceItem` の `analyticsId` prop を、選ぶ項目の `MenuItem` に渡す（開くだけの項目には付けない） |
| `src/components/menu-bar/language-menu.jsx` | menu item analytics | 言語の項目の `MenuItem` に `analyticsId="settings_language"` |
| `src/components/menu-bar/settings-menu.jsx` | menu item analytics | テーマ・カラーモードの `PreferenceMenu` の `analyticsId`（ルビー・表示モード・ブロック表示・クラス管理は既存のマーカーの中） |
| `src/components/menu/menu.jsx` | menu item data-testid | `MenuItem` が `data-testid` prop を `<li>` に渡す（props の分割代入・`<li>` の属性・propTypes の 3 箇所）。integration テスト / Playwright がメニュー項目を直接指せるようにする |
| `src/components/menu/menu.jsx` | menu item disabled attributes | `MenuItem` が `title` と `aria-disabled` の prop を `<li>` に渡す（props の分割代入・`<li>` の属性・propTypes の 3 箇所）。押せない項目の理由のツールチップを、項目の左右の余白まで出す（設定の「便利な機能を使ってみる」） |
| `src/containers/menu-bar-hoc.jsx` | help menu | 「?」メニューのチュートリアル項目用に `onOpenTipsLibrary` を mapDispatchToProps で供給（upstream は menu-bar.jsx 側で直接 dispatch） |
| `src/components/menu-bar/menu-bar.jsx` | lessons button | upstream の「チュートリアル」ボタンがあった場所（区切り線の間）に「レッスン」ボタン（`menu-bar-lessons`。`lessonsIcon` = `icon--tutorials.svg`）を置く（吹き出しは出さない）。`ariaMessages.lessons`、`onOpenLessonsLibrary` / `lessonModeActive` の propTypes |
| `src/containers/menu-bar-hoc.jsx` | lessons button | `lessonModeActive`（`isLessonMode`。レッスンモード中はウェルカムバルーンを出さない）と `onOpenLessonsLibrary`（`openMenuLessonsLibrary`。課題に参加中は課題だけのレッスン表）を供給。`mergeProps` を `mergeMenuLessonsProps` にして、`menuLessonsProps` の値を `onOpenLessonsLibrary` に結びつける |
| `src/components/menu-bar/settings-menu.jsx` | classroom management menu | クラス管理メニューアイテムの import、レンダリング、Redux 接続 |
| `src/components/menu-bar/settings-menu.jsx` | v1 switch prevention | module / class（`@ruby:module_source` / `@ruby:class`）を使っているとき Ruby v1 へ切りかえさせない。注釈は `src/lib/ruby-markers.js` の `isRubyV2Comment` で読む（import・ハンドラ・それが使う `vm`・知らせを出す `onShowCannotSwitchToV1Alert`（分割代入・propTypes・`mapStateToProps`・`mapDispatchToProps`）） |
| `src/components/menu-bar/settings-menu.jsx` | display mode menu | 表示モード (自動/PC/スマホ) 切替。テーマ/Ruby と同じ `PreferenceMenu` サブメニュー形式 + 専用アイコン。`useDisplayMode` hook + `persistDisplayMode` の import、ハンドラ、Redux (open/close) 接続、レンダリング (Issue #865) |
| `src/reducers/menus.js` | display mode menu | `PreferenceMenu` サブメニューの開閉用 Redux state (`displayModeMenu`)。定数/rootMenu への登録/initialState/open・close・selector の追加 (Issue #865) |
| `webpack.config.js` | classroom API | CLASSROOM_API_ENDPOINT 環境変数注入 |
| `webpack.config.js` | studuino compile API | STUDUINO_COMPILE_ENDPOINT 環境変数注入（Studuino モードの hex を作る API・`docs/studuino-mode/README.md`） |
| `webpack.config.js` | scratch api proxy endpoint | SCRATCH_API_PROXY_ENDPOINT 環境変数注入 |
| `webpack.config.js` | self-hosted Monaco Editor (#1171) | Monaco 本体 (`min/vs`) を版付きの `static/monaco/<版>/vs` へコピーする定数（版は monaco-editor の package.json から読む）・CopyWebpackPlugin パターン・`DefinePlugin` の `process.env.MONACO_VS_SUBPATH` 注入 |
| `webpack.config.js` | lazy tutorial images | 上流のチュートリアルの画像（`src/lib/libraries/decks/` の png・gif・jpg）を `gui.js` に埋めこまず `static/assets/decks/` にファイルで出す規則（最初の訪問で読まず、チュートリアルを開いたときだけ読む） |
| `src/lib/tutorial-from-url.js` | unknown tutorial url analytics | `?tutorial=` の値に合うチュートリアルが無いとき、`lib/tutorial-url-analytics.js` で GA に送る（import と呼び出しの 2 ペア。`docs/analytics/README.md`） |
| `webpack.config.js` | copy-webpack-plugin 14 (#1320) | dist の `libraries/*.json` コピーで、copy-webpack-plugin 7 で廃止された `flatten: true` の代わりに `to: 'libraries/[name][ext]'` を使う |
| `webpack.config.js` | standard assignments | リポジトリの `assignments/`（標準課題・CC0）を `assignments/` へコピーする CopyWebpackPlugin パターン。名前に年度の無い単元は、年度を付けた別名（`assignments/chat-2026/` など）へもコピーする（`assignments/src/editions.cjs`）。HTML には、コピーするときにビルドの GTM（`GTM_ID`・`GTM_ENV_AUTH`）を差しこむ（`school/src/gtm.cjs`。検索から来た人を GA4 で数える・`docs/seo/README.md`） |
| `webpack.config.js` | GTM in static pages | `pages/` のコピー（`about.html`・`mesh-self-sensor.html` など）で、HTML の GTM の置き場をビルドの GTM に置きかえる（`school/src/gtm.cjs`・`docs/seo/README.md`） |
| `webpack.config.js` | school pages | リポジトリの `school/`（学校の導入のページ・メッシュの説明。`school/src/build.mjs` が作る）を `school/` へコピーする CopyWebpackPlugin パターン（`school/src/` は出さない）。HTML には、コピーするときにビルドの OAuth のクライアント ID（`GOOGLE_CLIENT_ID`・`MICROSOFT_CLIENT_ID`）を差しこみ（`school/src/client-ids.cjs`）、GTM（`GTM_ID`・`GTM_ENV_AUTH`）を差しこむ（`school/src/gtm.cjs`） |
| `webpack.config.js` | guide pages | リポジトリの `guide/`（先生と学習者向けの使い方のページ。`guide/src/build.mjs` が `docs/` の Markdown から作る）を `guide/` へコピーする CopyWebpackPlugin パターン（`guide/src/` は出さない）。HTML には、コピーするときに GTM（`GTM_ID`・`GTM_ENV_AUTH`）を差しこむ（`school/src/gtm.cjs`・`docs/docs-site/README.md`） |
| `webpack.config.js` | PWA install (#2182) | PWA としてインストールできるように Web App Manifest だけを出す `pwaManifestPlugin()`（`webpack-pwa-manifest`。name / icons 192・512 / `start_url` / `display` と iOS の apple-touch-icon）と、開発用ビルド・`dist-html` の 2 箇所の `.addPlugin(pwaManifestPlugin())`。service worker（Workbox）は出さない。以前に登録された service worker は `pages/service-worker.js`（Smalruby 固有ファイル・自分を登録解除してキャッシュを消すだけ）で外す |
| `webpack.config.js` | standard icon paths (#2514) | ブラウザ・iPadOS が HTML と関係なく取りに来る決まった場所（`/favicon.ico`・`/apple-touch-icon.png`・`-precomposed`・`-152x152`・`-152x152-precomposed`）へ、既存の `static/favicon.ico` と `static/pwa-icon.png` をコピーする（404 を減らす）。HTML の `apple-touch-icon` の link は PWA install の `pwaManifestPlugin()` が入れる |
| `webpack.config.js` | Japanese and English editor pages | エディターの日本語のページ（`index.html`）と英語のページ（`en/index.html`）を、同じテンプレートから出す `editorHtmlPlugin(lang)` と、upstream の `HtmlWebpackPlugin`（題名 `Smalruby`）の置きかえ（2 ペア）。題名・説明・hreflang・OGP・JSON-LD は `scripts/editor-head.cjs`（`docs/seo/README.md`） |
| `webpack.config.js` | phone play page | スマホのページ（`/play/`）の別のビルド `webpack.play.config.js`（Smalruby 固有ファイル）を、エディタの設定と並べて `module.exports` の配列にする。ライブラリのビルド（`dist`・`dist-standalone`）には出さない（`docs/play/README.md`） |
| `eslint.config.mjs` | react lifecycle typo detection | `react/no-typos` を error にして getDerivedStateFromProps/Error の static 抜け等を lint で検出 |
| `eslint.config.mjs` | prettier integration | eslintConfigPrettier を最後に置いて prettier と競合する整形ルールを無効化 |
| `src/lib/blocks.js` | gesture recovery import | ジェスチャー復旧モジュールの import |
| `src/lib/blocks.js` | gesture recovery | ジェスチャー復旧ハンドラーのインストール |
| `src/lib/blocks.js` | comment icon patch import | ScratchCommentIcon パッチモジュールの import |
| `src/lib/blocks.js` | comment icon patch | ScratchCommentIcon.fireCreateEvent をオーバーライドして create 後に block_comment_change を re-fire (Blockly v12 の create payload に text が含まれない問題のフォロー) |
| `src/lib/blocks.js` | IME composition patch import | IME 変換ガードモジュールの import (issue #1167) |
| `src/lib/blocks.js` | IME composition patch | `FieldInput.prototype.onHtmlInputKeyDown_` をラップし、IME 変換中の Enter / Escape でフィールドエディタが閉じないようにする (Blockly 12.4.1 のコメント「Trap Enter without IME」が未実装なため) |
| `src/lib/blocks.js` | DNCL mathop menu import | 日本語モードの「数学の関数」のメニューを絞るモジュールの import (issue #2640) |
| `src/lib/blocks.js` | DNCL mathop menu | `operator_mathop` の `init` をラップし、日本語モードのあいだはメニューを開いたときの選択肢を絶対値・切り下げ・切り上げ・平方根に絞る。値の検査と表示は全部の選択肢のまま (issue #2640) |
| `src/lib/blocks.js` | DNCL variable menu import | 日本語モードの変数・リストの選択のメニューを絞るモジュールの import (issue #3540) |
| `src/lib/blocks.js` | DNCL variable menu | `FieldVariable` の `getOptions`（▼）・`FieldDropdown` の `getOptions`（甲子園のブロックの変数・リストの▼だけ）と `data_variable` / `data_listcontents` の右クリックのメニューをラップし、日本語モードでスプライトを編集しているあいだはステージの変数・リストを外す。ブロックがいま選んでいるものは▼に残す (issue #3540) |
| `src/containers/question.jsx` | IME composition guard | 「聞いて待つ」の回答欄で IME 変換確定の Enter が送信にならないようにする (issue #1167) |
| `src/containers/prompt.jsx` | default local scope in Japanese mode | prop `defaultLocal` が真で範囲の選択肢を出すとき、「変数を作る」「リストを作る」の既定を「このスプライトのみ」にする（メッセージは全体のまま。日本語モードはステージの変数を書けない。`docs/dncl/blocks.md` の「関連ブロック」・issue #2641）。state の初期値と propTypes の 2 箇所 |
| `src/containers/prompt.jsx` | IME composition guard | 変数・リスト・ブロック作成ダイアログで IME 変換確定の Enter が OK にならないようにする (issue #1167) |
| `src/containers/slider-prompt.jsx` | IME composition guard | スライダー範囲設定で IME 変換確定の Enter が OK にならないようにする (issue #1167) |
| `src/components/slider-prompt/slider-prompt.jsx` / `slider-prompt.css` / `test/unit/containers/slider-prompt.test.jsx` | slider title wrap | スライダーの範囲の画面の長い見出し（ひらがな）を、閉じるボタンの手前で折り返す。`headerTitle` で見出しを包み（`.title`）、`contentLabel` から折り返しの目印（U+200B）を外す（`docs/design-system/components/modal.md` の「長い見出し」） |
| `src/containers/list-monitor.jsx` | IME composition guard | ステージ上のリスト編集で IME 変換確定の Enter が新規項目挿入にならないようにする (issue #1167) |
| `src/components/prompt/prompt.jsx` | upstream warning fixes | `Modal` に必須の `id`（`prompt`）を渡す。upstream は渡しておらず prop type 警告が出る (issue #1499) |
| `src/components/record-modal/record-modal.jsx` | upstream warning fixes | `Modal` に必須の `id`（`recordModal`）を渡す (issue #1499) |
| `src/components/monitor/list-monitor-scroller.jsx` | upstream warning fixes | リスト項目の入力欄の `autoComplete={false}`（DOM 属性の警告）を `"off"` にする (issue #1499) |
| `src/containers/list-monitor.jsx` | upstream warning fixes | `value` の prop type に配列（リストの項目）を足す。リストモニターには配列が渡るので警告が出ていた (issue #1499) |
| `src/components/forms/buffered-input-hoc.jsx` | IME composition guard | スプライト名 / x / y / 大きさ / 向きの入力で IME 変換確定の Enter が flush + blur にならないようにする (issue #1167) |
| `src/playground/index.ejs` | interactive-widget viewport for Android keyboard | meta viewport に `interactive-widget=resizes-content` を追加。Android Chrome 108+ でキーボード出現時に layout viewport が縮み、`100dvh` 等の dvh 系単位が追従するようになる |
| `src/playground/index.ejs` | search and share meta | エディタ（`/` と `/en/`）の `meta description`・`canonical`・hreflang・OGP・Twitter のカード・JSON-LD。`scripts/editor-head.cjs` が作ったものを出す。検索の結果とリンクの共有に出る文。決まりは `docs/seo/README.md` |
| `src/playground/index.ejs` | page language | `<html lang>` をページの言語（`ja` / `en`）にする |
| `src/playground/index.ejs` | base URL of the English editor | 英語のページ（`/en/`）だけ `<base href="../">` を出し、相対の URL（`gui.js`・`static/` など）を一つ上のフォルダから読む |
| `src/playground/render-gui.jsx` | URL params for Playwright | URL パラメーター import |
| `src/playground/render-gui.jsx` | no_beforeunload URL param | beforeunload 無効化 |
| `src/playground/render-gui.jsx` | MobileGui dispatcher | ResponsiveGui import + GUI を ResponsiveGui に差し替え (issue #572 Phase 2-A) |
| `src/playground/render-gui.jsx` | storage worker timeout HOC | scratch-storage の FetchWorkerTool に 5s タイムアウトを当てる HOC import と compose 配置 (subdir deploy + iOS Safari の Worker hang 対策) |
| `src/playground/render-gui.jsx` | hide project tutorials | `WrappedGui`（Web の分岐）に upstream の `hideTutorialProjects` を渡し、スタータープロジェクト付きのチュートリアル（`requiredProjectId` を持つ「アニメ映画をコーディングしよう」「アドベンチャーゲーム」）を一覧から外す。選ぶと `/projects/<id>/editor` を開くが、smalruby.app にそのパスは無い（`docs/tutorial/README.md`） |
| `src/components/gui/gui.jsx` | about menu | 「?」メニューの項目（`/about.html` を新規タブで開く・ウェルカムモーダル再表示・不具合の報告の画面を開く）の定義（並びの `id` と `testId` 付き）と MenuBar への注入、`aboutMenuMessages.reportBug` |
| `src/components/sprite-info/sprite-info.jsx` | compact middle sprite info | 中サイズのステージ（`STAGE_DISPLAY_SIZES.middle`。Smalruby 独自）のときだけ別の形で描く: 「スプライト」の字なし・x / y は入力欄の左隣・大きさ / 向きはアイコン（`icon--size.svg` / direction-picker の `icon--all-around.svg`。`title` / `aria-label` は `gui.smalruby3.SpriteInfo.sizeIcon` / `directionIcon`）。icon の import・messages・render の分岐（`docs/sprite/README.md`）。x / y の Label の `above`（2 か所） |
| `src/components/sprite-info/sprite-info.css` | compact middle sprite info | 上の詰めた形のスタイル（`.compact` / `.compact-name` / `.label-icon`） |
| `src/components/direction-picker/direction-picker.jsx` | compact middle sprite info | `labelIcon` prop: 渡されたら「向き」の字の代わりにそれを Label に出す（propType も） |
| `src/containers/direction-picker.jsx` | compact middle sprite info | `labelIcon` prop をコンポーネントへ渡す（propType も） |
| `src/components/stage-selector/stage-selector.jsx` | middle stage selector without header | `hideHeader` prop: 渡されたら見出し「ステージ」（`.header`）を描かず、`.no-header` のクラスを付ける（分割代入・className・render・propType の 4 ペア。`docs/stage/README.md`） |
| `src/components/stage-selector/stage-selector.css` | middle stage selector without header | 見出しが無いときの背景の絵の上の余白（`.no-header .costume-canvas`） |
| `src/components/sprite-selector/sprite-selector.jsx` | sprite pane above the back strip | 情報の欄と一覧を `.info-and-list` の div で包む（開きと閉じの 2 ペア）。「スプライトを選ぶ」のメニューは包みの外 |
| `src/components/sprite-selector/sprite-selector.css` | sprite pane above the back strip | `.info-and-list` はふだん `display: contents`（配置を変えない）。Studuino モードで「練習用の基板にもどす」の札が下に出ているあいだ（`data-back-strip`。`studuino-right-column.jsx`）だけ、札の手前で止まりスクロールする箱にする |
| `src/components/target-pane/target-pane.jsx` | middle stage selector without header | 中サイズのステージ（`STAGE_DISPLAY_SIZES.middle`）のとき StageSelector に `hideHeader` を渡す。SP のスプライトのパネルは `keepStageSelectorHeader` で見出しを残す（分割代入・JSX・propType の 3 ペア） |
| `test/integration/backdrops.test.js` / `test/integration/sounds.test.js` | middle stage selector without header | 中サイズのステージ（既定）では見出し「Stage」が無いので、ステージを選ぶのに見出しの代わりに列の「Backdrops」の行（`.label`）を押す |
| `src/components/target-pane/target-pane.jsx` | mobile-sprite-panel suppress-library | MobileSpritePanel が同一ツリーで TargetPane を再描画する際の SpriteLibrary 二重表示を `hideSpriteLibrary` prop で抑止 (issue #572 Phase 2-F) |
| `src/playground/render-gui-standalone.jsx` | URL params for Playwright | URL パラメーター import |
| `src/playground/render-gui-standalone.jsx` | no_beforeunload URL param | beforeunload 無効化 |
| `src/playground/player.jsx` | URL params for Playwright | URL パラメーター import |
| `src/playground/player.jsx` | no_beforeunload URL param | beforeunload 無効化 |
| `src/lib/project-saver-hoc.jsx` | URL params for Playwright | URL パラメーター import |
| `src/lib/project-saver-hoc.jsx` | no_beforeunload URL param | beforeunload 無効化 |
| `src/lib/project-saver-hoc.jsx` | classroom beforeunload guard | クラス管理（教師）/生徒参加モーダル表示中はリロード/タブ閉じで beforeunload 確認ダイアログを出す。`mapStateToProps` の `classroomModalOpen` 導出（`teacherModalVisible \|\| modalVisible`、classroom reducer 不在でも安全）、`leavePageConfirm` の OR 条件、propType、props 伝播防止 (issue #1030) |
| `src/lib/project-fetcher-hoc.jsx` | URL params for Playwright | URL パラメーター import |
| `src/lib/project-fetcher-hoc.jsx` | initial tab from URL param | 初期タブ URL パラメーター |
| `src/lib/titled-hoc.jsx` | keep project title on remount | PC とスマホの画面の入れかえ・言葉の切りかえで GUI が作り直されても、利用者が付けた作品の名前を既定の名前で上書きしない（判断は独自ファイル `src/lib/user-project-title.js`。5 ペア） |
| `src/reducers/editor-tab.js` | initial tab from URL param | 初期タブ URL パラメーター |
| `src/reducers/editor-tab.js` | Japanese tab | 日本語タブ `JAPANESE_TAB_INDEX`（4）と、Ruby タブか日本語タブかを見る `isTextTabIndex`（`docs/dncl/tab.md`） |
| `src/reducers/project-state.js` | restore project state after URL load failure (#972) | Scratch URL 読み込み失敗時に、直前プロジェクトの id + 表示状態へアトミックに復帰する `RESTORE_PROJECT_STATE` アクション/reducer case/`restoreProjectState` action creator（VM 復元内容と redux の projectId 不整合・ERROR 化を防ぐ。4 ペア） |
| `src/reducers/project-state.js` | show a project loaded from a URL (#3667) | URL Loader が VM に読み込んだ作品を、`FETCHING_WITH_ID` を通らずに ID と `SHOWING_WITH_ID` で 1 回で表示する `DONE_LOADING_URL_PROJECT` アクション/reducer case/`doneLoadingUrlProject` action creator（`ProjectFetcherHOC` がトークン無しで取りに行って 403 で画面全体がエラーになるのを防ぐ。4 ペア） |
| `src/reducers/settings.js` | URL params for Playwright | URL パラメーター import |
| `src/reducers/settings.js` | ruby_version URL param | Ruby バージョン URL パラメーター |
| `src/lib/url-params.js` | welcome URL param | `?welcome=1` でウェルカムモーダルを初回ロード時に自動表示 |
| `src/containers/backpack.jsx` | mesh v1 backpack auto-migration | Skyway 停止 (Issue #592) に伴う localStorage バックパックの自動 v1→v2 マイグレーション |
| `src/lib/analytics.js` | extra GA params | `analytics.event` に渡した category / action / label 以外の項目（レッスンの `page` / `seconds` など）を dataLayer の項目として同じ push に入れる（2 ペア: 入れた項目の覚え `pushedExtraKeys` と `event`）。前のイベントで入れた項目は、それを入れないあとのイベントで `undefined` にもどす（GTM は最後の値を覚えるため）。`event` は category で上書きされない（`docs/lessons/analytics.md` の「GA の計測」） |
| `src/containers/controls.jsx` | block_run analytics | 緑旗クリック時に GA4 イベントを発火 (issue #645 Phase 1) |
| `src/containers/connection-modal.jsx` | mesh_v2/smalrubot_s1 connect analytics | 接続成功時に拡張別カテゴリ (`mesh_v2` / `smalrubot_s1`) で GA4 イベントを発火 (issue #645 Phase 1) |
| `src/containers/connection-modal.jsx` | mesh_v2/smalrubot_s1 disconnect analytics | 切断時に拡張別カテゴリで GA4 イベントを発火 (issue #645 Phase 1) |
| `src/lib/calculatePopupPosition.js` | viewport-aware popup flip | LEFT/RIGHT 配置で配置側にポップアップが収まらない場合、反対側にフリップする (issue #671: SP モードのスプライト削除確認ポップアップが画面外で押せない問題への対策) |
| `src/containers/menu.jsx` | iPad menu item click fix | メニュー項目クリック時の `setTimeout` 遅延を 0 → 100ms に拡大。iPadOS Safari は `pointerup` から `click` 発火まで ~16–32ms 程度のラグがあり、setTimeout(0) で close すると `<li>` が click 発火前に unmount され React onClick が skip される問題への対応 |
| `src/containers/blocks.jsx` | palette-toggle initial render | `componentDidMount` 末尾で `_applyPaletteVisibility` を呼び `forceUpdate()` を起動。`this.workspace` はインスタンス変数なので `inject()` 後に再レンダーが走らず、初回 `render()` で workspace=null のまま PaletteToggle がスキップされる問題への対応 (issue #695) |
| `src/containers/blocks.jsx` | iOS flyout touch bleed fix | MobileGui (SP) で「ブロックを作る」タップ時に iOS の SVG タッチイベントが「変数を作る」にも伝播する問題の修正。`handlePromptStart` を 50ms 遅延して `externalProcedureDefCallback` が先に呼ばれた場合にキャンセル (issue #698) |
| `src/containers/blocks.jsx` | DNCL block filtering | `shouldComponentUpdate` に `dnclMode` を追加して日本語モード切り替え時に即時再レンダリングを保証。import・`getToolboxXML` 内フィルター・`mapStateToProps` への `dnclMode` 追加も含む |
| `src/containers/blocks.jsx` | DNCL mathop menu | import と、`componentDidMount`・`componentDidUpdate` で `dnclMode` を `setDnclMathopMenuNarrowed` に伝える (issue #2640) |
| `src/containers/blocks.jsx` | DNCL variable menu | import と、`componentDidMount`・`componentDidUpdate` で日本語モードか（Studuino モードを除く）を `setDnclVariableMenuNarrowed` に伝える (issue #3540) |
| `src/containers/blocks.jsx` | DNCL palette restore | 日本語のタブを何もせずに離れたとき、パレットを日本語のタブを開く前の場所に戻す。コードのタブを離れるときに場所を覚える `_keepPaletteBeforeHide`、`paletteRestoreRequested` を見て戻す `_restorePaletteIfRequested`（`updateToolbox` で拡張機能のスクロールより先に呼ぶ）、`componentDidUpdate` の頼みを受けたときの再描画、propTypes・`mapStateToProps`・`mapDispatchToProps`。import は DNCL block filtering の中、`shouldComponentUpdate` の行は toolbox filters and palette toggle の中 (issue #4404) |
| `src/containers/blocks.jsx` | stale block delete event guard | scratch-blocks v2 の非同期イベント配送で、ワークスペースリロードを跨いで届いた stale な delete イベントが VM のスクリプトを消す問題のガード。`attachVM` で `vm.blockListener` を `createStaleBlockDeleteGuard` でラップ (issue #710)。import も含む |
| `src/containers/blocks.jsx` | Ruby-converted toolbox update deferral | `onWorkspaceUpdate` の fromRuby 分岐の `updateToolbox()` を `Events.disable()` 窓の外 (finally 後) へ移動。窓内では flyout 再構築の create イベントが破棄され、新規変数が `runtime.monitorBlocks` / `flyoutBlocks` に登録されずモニタチェックボックスが無反応になる問題の修正 (issue #719)。フラグ宣言部と実行部の 2 箇所 |
| `src/containers/blocks.jsx` | extension category flyout scroll | `handleExtensionAdded` 末尾で `_pendingScrollToCategoryId` をセット。scratch-blocks v1 は追加カテゴリへ自動でフォーカスしたが v2 continuous toolbox はしないため、post-rebuild で新カテゴリへスクロールさせる (Issue #749 の v13.7.2 再整合で `setBlockStyle` 復元と共存) |
| `src/containers/blocks.jsx` | lesson mode | `getLessonAllowedBlocks` と `allowedBlocksToIds` / `filterDynamicCategoryXmlList` の import と、`mapStateToProps` の `tutorialAllowedBlocks` にレッスンモードのチャレンジの `allowedBlocks` を渡す（チュートリアルは上流のままでパレットを絞らない。`docs/lessons/lesson-mode.md`） |
| `src/containers/blocks.jsx` | lesson dynamic category filtering | 「変数」「ブロック定義」のカテゴリコールバックを `allowedBlocks` で絞り、`applyBlockDefaultsToElements` で初期値を入れるラッパー、`getTutorialAllowedBlockIds`、`getToolboxXML` で `onlyBlocks` と `makeToolboxXML` の最後の引数に渡す部分（`docs/lessons/lesson-mode.md`） |
| `src/containers/blocks.jsx` | DNCL dynamic category filtering | `getDynamicCategoryAllowedIds`。日本語モードでは「変数」「ブロック定義」のカテゴリコールバックも `DNCL_ALLOWED_BLOCKS` で絞る（日本語で書けないブロックを出さない。`docs/dncl/blocks.md` の「関連ブロック」） |
| `src/containers/blocks.jsx` | DNCL stage variables in the palette | `getVariablesCategory`。日本語モードでは「変数」のカテゴリを `lib/dncl/dncl-variables-category.js` で作り、ステージの変数・リストを出さない（Studuino モードは upstream のまま。issue #2641）。import は DNCL block filtering の中 |
| `src/containers/blocks.jsx` | default local scope in Japanese mode | `<Prompt>` に `defaultLocal`（日本語モードでスプライトを編集しているとき真）を渡す（issue #2641） |
| `src/containers/blocks.jsx` | lesson palette block defaults | `lib/lessons/block-defaults.js` の import、`getTutorialBlockDefaults`（`allowedBlocks` に書いたブロックの初期値を locale で選ぶ）、`getToolboxXML` の戻り値に `applyBlockDefaultsToToolboxXml` で初期値を入れる部分（`docs/lessons/lesson-mode.md`） |
| `src/containers/blocks.jsx` | studuino mode palette | Studuino モードのとき、パレットを `lib/studuino-mode.js` の `STUDUINO_ALLOWED_BLOCKS` に絞る（`getTutorialAllowedBlockIds` と `getDynamicCategoryAllowedIds` の先頭で返し、DNCL・レッスンより優先。変数は数値の変数だけ・ブロック定義と拡張機能のカテゴリは隠す）。import・propType・`mapStateToProps` の `studuinoMode`・`shouldComponentUpdate` / `componentDidUpdate` の比較・`getTutorialBlockDefaults`・DNCL の `onlyBlocks`・`makeToolboxXML` の拡張機能を隠す引数（Studuino モードでは `HIDE_ALL_EXTENSIONS` でコンソールも隠す。その import はファイルの先頭の `makeToolboxXML` の import をマーカーで囲む）。パレットの先頭に「アーテックロボ」のカテゴリ（［入出力の設定］ボタン・callbackKey `STUDUINO_PORT_SETTINGS`）を入れる `getStuduinoCategoryXml` とボタンの登録・`onOpenStuduinoPortSettings`（`docs/studuino-mode/README.md`） |
| `src/containers/custom-procedures.jsx` | cat-blocks theme for custom procedures | `setBlocks` で `workspaceConfig.scratchTheme` に catblocks/classic を設定し、定義モーダルのブロックをメインエディタと同じテーマにする (Issue #749 の v13.7.2 再整合で upstream の `workspaceConfig.theme = theme` 採用と共存) |
| `src/containers/stage-header.jsx` | classroom submission thumbnail | クラスルーム参加中の生徒にだけ upstream の「提出サムネイルを設定」ボタンを表示。`isStudentJoined` ヘルパー + import、`manuallySaveThumbnails`/`userOwnsProject` を joined 由来の props にマップ、`onUpdateProjectThumbnail` でキャプチャを redux にキャッシュ、`isStudentJoined` の named export (issue #631) |
| `src/lib/vm-manager-hoc.jsx` | koshien mock config wiring | VM 初期化時に `wireKoshienMockConfig(vm)` を呼び、甲子園拡張機能が練習ゲーム設定（マップ/自機サイド/相手の AI）を読めるよう runtime に getter を差し込む (import + componentDidMount) |
| `src/lib/vm-manager-hoc.jsx` | hold saving while loading | `vm.loadProject` を `holdSavingWhile` で包み、読み込みのあいだ、つながったファイルへの保存を止める (import + loadProject) |
| `src/lib/define-dynamic-block.js` | argumentsByMethod support / argumentsByMethod layout / menu field support | 拡張ブロックの `argumentsByMethod`（メソッドごとの引数定義）と menu フィールドのサポート。undo/redo・プロジェクトロードのため複数回の `domToMutation` を許容 |
| `src/lib/sb-file-uploader-hoc.jsx` | clear Google Drive state on file upload | ローカル sb3 ファイルのアップロード時に Google Drive のロード状態をクリア（`clearGoogleDriveFile` の分割代入と propType を含む 5 ペア） |
| `src/lib/make-toolbox-xml.js` | DNCL hide extensions | DNCL（日本語）モード時にツールボックスから拡張機能カテゴリを隠す（`isDnclExtension` の import と、日本語で書ける拡張機能＝コンソール `smalrubyConsole` と甲子園 `koshien` だけは残す）。`HIDE_ALL_EXTENSIONS`（Studuino モード）を渡すとこれらも隠す（その定義と export も同じ名前のマーカーで囲む） |
| `src/lib/make-toolbox-xml.js` | lesson dynamic category filtering | `isDynamicCategoryAllowed` の import と、引数 `dynamicCategoryIds`（レッスン・チュートリアルの `allowedBlocks`）に変数・ブロック定義の opcode が無ければ「変数」「ブロック定義」のカテゴリを出さない |
| `src/lib/locale-utils.js` | Japanese locale check | 日本語ロケール（ja / ja-Hira）判定ヘルパー |
| `src/lib/legacy-storage.ts` | local sprite assets | スプライトの画像アセットをローカル配信の web store から解決する追加登録 |
| `src/lib/legacy-backpack-storage.ts` | localStorage backpack support | バックパックを localStorage に保存する対応（5 ペア） |
| `src/lib/alerts/index.jsx` | classroom session expired alert | クラスルームのセッション失効アラートの定義 |
| `src/lib/alerts/index.jsx` | Smalrubot S1 renamed alert | 移行期間の前の名前のカード（スモウルボットS1）を選んだときの、名前が変わったことの知らせ（`smalrubotS1Renamed`。2027-11-30 の期限のあとに消す） |
| `src/lib/alerts/index.jsx` | studuino mode japanese alert | Studuino モード（書きこんで動かす）と日本語モードが重なったときの知らせ（`studuinoJapaneseUnavailable`。`containers/studuino-japanese-guard.jsx` が出す・`docs/studuino-mode/README.md`） |
| `src/lib/alerts/index.jsx` | computer file alerts | パソコンのファイルの保存の知らせ（自動保存を止めた・書きこみを止めた端末でダウンロードにした・書けなかった。`computerFile*`。注意・閉じるボタン・時間では消さない）。`computerFileMessages` の import と、置きかえ合う id の一覧（`containers/computer-file-auto-save.jsx`・`containers/computer-file-prompts.jsx` が出す・`docs/computer-file/README.md`） |
| `src/lib/alerts/index.jsx` | google drive save alerts | Google ドライブへの保存中・保存済みの知らせ（`googleDriveSaving`・`googleDriveSaved`。文はメニューバーと同じ id。スマホの画面のドロワー `components/mobile-drawer` が出す・`docs/mobile-ui/ui-ux.md`） |
| `src/components/alerts/alert.jsx` | classroom session expired | セッション失効アラートの表示側 |
| `src/components/alerts/alert.css` | classroom session expired | 「参加しなおす」のボタンを、ひらがなでも 1 行に収める（幅を文字に合わせて広げる） |
| `src/containers/alert.jsx` | classroom session expired | セッション失効アラートのコンテナ側（4 ペア）。先生のログイン切れの帯（`showRejoin` が `teacher`）は `ClassroomTeacherIntl` で包む（`ja-Hira` でも漢字で出す。`inTeacherIntl` で二重に包まない） |
| `src/containers/alerts.jsx` | alerts in class management | 先生のクラス管理を開いているあいだは、エディタの上にアラートを描かず、クラス管理の帯の場所（`inClassManagement`）にだけ描く（render・mapStateToProps の 2 ペアと、引数・propTypes の 1 行のマーカー 4 つ） |
| `src/lib/libraries/extensions/index.jsx` | TM2Scratch extension / AkaDako extension / Ruby String extension / Console extension | 拡張機能ライブラリへの Smalruby 拡張エントリ（各 2 ペア。取り外し可能拡張の分離マーカーと同名系列） |
| `src/components/connection-modal/connection-modal.css` | meshV2 name search / network filter detection feature | mesh v2 グループ名検索 UI とネットワークフィルター検出表示のスタイル |
| `src/components/connection-modal/connection-modal.css` | meshV2 not chosen seat notice | 選ばれていない席のグループにつなぐ前の知らせ（`confirm-notice`）の置き場 |
| `src/components/connection-modal/connection-modal.css` | mesh header design system | メッシュの接続のモーダルの題（太字 1.2rem。本文のヘルプの CSS は独自ファイル `mesh-v2-help-row.css`） |
| `src/components/menu-bar/menu-bar.css` | mesh menu icon design system | メッシュのメニューのアイコンの余白を上流の `.help-icon` とそろえる（右から左の言葉も） |
| `src/containers/scanning-step.jsx` | meshV2 name search / meshV2 scanning step / meshV2 seat numbers | mesh v2 のグループ名検索とスキャンステップの拡張、出席番号の受け渡し（計 6 ペア） |
| `src/components/connection-modal/peripheral-tile.jsx` | customizable name label | ペリフェラルタイルの名前ラベルのカスタマイズ対応（2 ペア） |
| `src/components/menu-bar/project-title-input.jsx` | read-only project title for Google Drive | Google Drive の閲覧専用プロジェクトでタイトル入力を read-only 化（4 ペア） |
| `src/components/menu-bar/project-title-input.jsx` | classroom work name | 利用者が題名の欄で書いた名前を、クラスに提出する「作品の名前」として覚える（ファイルを開いて入った題名と分ける。6 ペア） |
| `src/components/menu-bar/project-title-input.css` | read-only project title for Google Drive | 同機能のスタイル |
| `test/helpers/selenium-helper.js` | getLogs SEVERE filter | `getLogs()` が SEVERE を返さなかった不具合（`entry.level` は `logging.Level` のオブジェクト）を直し、絞り込みと既知の無害なログの一覧を `test/helpers/ignorable-severe-logs.js` の `filterBrowserLogs` に任せる（import と本体の 2 ペア）。他の Smalruby マーカー（extra helpers / no-sandbox など）は従来どおり |
| `test/helpers/selenium-helper.js` | devcontainer egress proxy | devcontainer の出口はプロキシだけ（`.devcontainer/compose.yml`）なので、`HTTPS_PROXY` があれば chromium に `--proxy-server`・`--proxy-bypass-list` を渡す（`test/helpers/browser-proxy-args.js` の `chromeProxyArgs`。CI では何も足さない。import と本体の 2 ペア） |
| `test/helpers/selenium-helper.js` | WebGL via SwiftShader | GPU の無い CI でも WebGL を使えるよう、chromium に `--enable-unsafe-swiftshader`（WebGL の SwiftShader への切り替えを許す。画面の合成まで遅くする `--use-angle=swiftshader` は付けない）を渡す。`loadUri` のあとに WebGL の案内の画面（webgl-modal）が開いていたら、原因の分かるエラーで止める。その確かめより後に案内の画面が出てクリックがふさがれたときも、`enhanceError` が WebGL の様子をエラーに足す（`test/helpers/browser-webgl-args.js`。import・`enhanceError`・引数・`loadUri` の 4 ペア） |
| `src/components/blocks/blocks.css` | palette toggle position | `.blocks` に `position: relative`（ブロックのパレットの ◀ / ▶ のボタンをこの箱に対して置く） |
| `src/components/blocks/blocks.css` | show whole block shape on flyout hover | フライアウトにマウスを乗せている間、長いブロックが右へはみ出して見えるようにする（`clip-path`・RTL 対応）。スクロールバーを左に 4px 離し、ホバー中のスクロールバーの地を不透明度 0.4 にする |
| `src/components/blocks/blocks.css` | v2 toolbox category label selector | カテゴリ名を 0.65rem に縮める規則のクラス名を、scratch-blocks v2.1.19 が描く `.blocklyToolboxCategoryLabel` にする（上流は v1 の `.scratchCategoryMenuItemLabel` のままで効かない） |
| `src/components/library/library.jsx` | extension library key | 拡張機能の項目のキーに `extensionId` を使う |
| `src/containers/extension-library.jsx` | Smalrubot S1 legacy card | 移行期間（2027-11-30 まで）だけ、アーテックロボのカードの後ろに前の名前のカード「スモウルボットS1」を差しこみ、選ばれたら同じ拡張機能 `smalrubotS1` を読みこんで知らせを出す（import・`handleItemSelect`・render・propTypes・mapDispatchToProps の 5 ペア。処理は `src/lib/libraries/extensions/smalrubot-s1/legacy-card.jsx`） |
| `src/components/library/library.jsx` | modal header actions | `headerActions` を `Modal` に渡す（prop と propType） |
| `src/components/library/library.jsx` | library header title | `headerTitle` を `Modal` に渡す（prop と propType）。渡すのは拡張機能を選ぶ画面だけ |
| `src/components/close-button/close-button.jsx` | close button keyboard | 閉じるボタンを `Enter` と `Space` で押せるようにする（上流は `div role="button"` で `onClick` だけ。`handleKeyDown` と `onKeyDown` の 2 ペア） |
| `src/components/modal/modal.jsx` | modal header actions | ヘッダーの右のボタン置き場 `headerActions`（拡張機能のライブラリ・甲子園のテストのモーダルが使う）。描画と propType |
| `src/components/modal/modal.css` | modal header actions | `.header-item-actions`（`headerActions` の置き場。LTR / RTL の余白） |
| `src/components/modal/modal.jsx` | modal header title | `headerTitle` があれば `contentLabel` の代わりに題に出す（機器の接続のモーダルが使う）。描画と propType |
| `src/components/modal/modal.jsx` | modal loading bar | `loading` のときヘッダーの下に読み込み中の帯を出す。`Box` に `styles.box` を付ける。描画と propType |
| `src/components/modal/modal.css` | modal loading bar | `.box { position: relative }`・`.progress-bar`・`.progress-bar-value`・`@keyframes indeterminate` |
| `src/components/modal/modal.css` | modal header image size | `.header-image` を 3rem までに抑える（大きな拡張機能・機器のアイコンでヘッダーが伸びないように） |
| `src/components/custom-procedures/custom-procedures.jsx` | upstream warning fixes | `Modal` に必須の `id`（`customProceduresModal`）を渡す |
| `src/components/connection-modal/update-peripheral-step.jsx` | upstream warning fixes | エラーの `textarea` に子でなく `value` を渡す（React の警告を消す） |
| `src/components/connection-modal/update-peripheral-step.jsx` | microbitMore firmware update | microbitMore の更新が終わったときの文言と「micro:bit を傾けて 25 個の LED を点ける」案内、`extensionId` の propType |
| `src/components/connection-modal/connection-modal.css` | microbitMore firmware update | 上の案内の `.important-instruction`（太字・`$ui-red`） |
| `src/css/colors.css` | microbitMore firmware update | `$ui-red`（`.important-instruction` だけが使う） |
| `src/components/menu-bar/menu-bar.css` | meshV2 menu | メッシュのメニューのアイコン `.mesh-icon` と、状態の表示 `.mesh-v2-domain`・`.mesh-v2-status-multiline`・`.mesh-v2-status-line`（2 か所） |
| `src/components/menu-bar/menu-bar.css` | lessons button | 幅 1024px 以下で文字を消す規則の `.tutorials-label` を、レッスンのボタンの `.learn-label` にする |
| `src/components/menu-bar/menu-bar.css` | Google Drive save status | Google ドライブへの保存の状態 `.save-status`・`.save-status-spinner` |
| `src/components/gui/gui.css` | Ruby tab list container | Ruby タブを含むタブの並び・新しい版の知らせの置き場・右のリンクを包む `.tab-list-container`。中の `.tab-list` の幅を、上流の 250px からタブの並びの幅（`max-content`）にする（後ろに置くものがタブに重ならないように。幅 1023px 以下は 250px のまま） |
| `src/components/gui/gui.css` | Japanese tab stacking | `.tab-list` に `isolation: isolate`。タブの並びを重なりの基準にして、日本語のタブを負の z-index でルビーのタブの下に重ねても押せるようにする（`language-tabs.css` の `.japanese-tab`・`docs/design-system/textbook-layout.md` の「重なりの順」） |
| `src/components/gui/gui.css` | legal links | タブの右の「不具合を報告」のリンク（`.legal-links`・`.feedback-link`、幅 743px 以下で消す規則、幅 1439px 以下で新しい版の知らせが出ているあいだ消す規則）。プライバシーポリシー・フィードバックは「?」のメニューに移した（`docs/design-system/textbook-layout.md`） |
| `src/lib/layout-constants.js` | middle stage size | 「中」のステージ: `STAGE_SIZE_MODES.middle`・`STAGE_DISPLAY_SIZES.middle`・倍率 0.75（3 か所） |
| `src/lib/screen-utils.js` | middle stage size | `resolveStageSize` が「中」を返す |
| `src/reducers/stage-size.js` | middle stage size | ステージの大きさの既定を「中」にする（上流は「大」） |
| `src/components/stage-header/stage-header.jsx` | middle stage size | 「中」のボタンのアイコン・文言・`onSetStageMiddle`（分割代入と propType）・3 つのボタンを `.stage-size-toggle-group` で包む |
| `src/containers/stage-header.jsx` | stage full screen analytics | 全画面のボタンを押した数を GA4 に送る（`lib/stage-full-screen-analytics.js`）。`handleSetStageFull` で送ってから `onSetStageFull` を呼ぶ。`teacherLoggedIn` を map（部品には渡さない） |
| `src/containers/stage-header.jsx` | middle stage size | `onSetStageMiddle` を `setStageSize(STAGE_SIZE_MODES.middle)` にマップ |
| `src/components/stage-header/stage-header.jsx` | Hatti logo | ステージのヘッダーのロゴをハッチにする |
| `src/components/menu-bar/menu-bar.jsx` | google drive / google drive save status / google drive and scratch url loading | Google ドライブの読み込み・保存（HOC・保存ダイアログ・保存中の表示・「直接保存」）と「Scratch から読み込む」のメニュー項目 |
| `src/components/menu-bar/menu-bar.jsx` | koshien menu | スモウルビー甲子園のメニュー（AI の保存・テスト・練習ゲームを出す・練習設定・応募）と保存の状態の表示 |
| `src/components/menu-bar/menu-bar.jsx` | save shortcut | Ctrl+S / ⌘S を `containers/project-save-shortcut.jsx` に任せる（つながったファイルへの上書き・Google ドライブの直ちに保存・「コンピューターに保存する」と同じ。upstream のサーバーへの保存が使えるときは `onClickSave`）。import・`SB3Downloader` で包んだ配置・upstream の `handleKeyPress` の中身を空にして注記（`docs/computer-file/README.md`・ADR 0009） |
| `src/components/menu-bar/menu-bar.jsx` | computer file save status | メニューバーの右の、パソコンのファイルの「直ちに保存」と「保存中」「保存されました」（`containers/computer-file-save-status.jsx`。Google ドライブと同じボタン。押すと `SB3Downloader` の `downloadProject({overwrite: true})`）の import と配置（`docs/computer-file/README.md`） |
| `src/components/menu-bar/menu-bar.jsx` | mesh v2 menu / extension menus | メッシュ・スモウルボット・甲子園などの拡張のメニューの開閉（Redux）と、メッシュの状態の表示・ドメインの同期 |
| `src/components/menu-bar/menu-bar.jsx` | extension load tracking | 拡張の読み込み・接続のイベントを見てメニューバーを描きなおす（`extensionLoadCounter`） |
| `src/components/menu-bar/menu-bar.jsx` | menu toggle / menu auto close | ファイル・編集・設定のメニューを押すたびに開閉する（`toggle*Menu`）。メニューは項目を押すと閉じるので、upstream の `onRequestClose*()` の呼び出しを消したところに注記 |
| `src/components/menu-bar/menu-bar.jsx` | menu bar modal actions / block display modal | 甲子園・URL ローダー・接続・ブロック表示のモーダルを開くアクション |
| `src/components/menu-bar/menu-bar.jsx` | ruby tab / generate ruby from code | Ruby タブへの切りかえ・変換エラーの表示と「コードから Ruby を作る」のメニュー項目 |
| `src/components/menu-bar/menu-bar.jsx` | smalruby menu handlers / smalruby menu props / smalruby menu state / smalruby menu dispatch | 上の機能が使うハンドラーの `bindAll`・propTypes・`mapStateToProps`・`mapDispatchToProps` のまとまり |
| `src/components/menu-bar/menu-bar.jsx` | smalruby profile icon / replace Scratch logos with Smalruby logo / about menu | ハッチのアイコン・ロゴの既定値、About メニューの項目の title を node にする |
| `src/components/menu-bar/menu-bar.jsx` | help menu | upstream の `onOpenTipLibrary` を消したところの注記（`MenuBarHOC` が渡す） |
| `src/containers/blocks.jsx` | only blocks filter / toolbox filters | ツールボックスのブロックを絞る（`only_blocks` のステージのコメント・URL パラメーター・ブロック表示の設定・チュートリアル）と、変わったときの再描画。URL パラメーターは `query-string` の代わりに `src/lib/url-query.js` で読む |
| `src/containers/blocks.jsx` | palette toggle / toolbox filters and palette toggle | ブロックパレットの表示・非表示（ボタン・位置・切りかえ・Redux） |
| `src/containers/blocks.jsx` | blocks screenshot | スクリプトを画像で保存するボタン |
| `src/containers/blocks.jsx` | block display modal / ruby tab | ScratchBlocks を Redux に渡す、Ruby タブ・日本語タブのときはコードタブで値を表示しない（`isTextTabIndex`） |
| `src/containers/blocks.jsx` | Ruby-converted block positioning | Ruby から変換したブロックを並べたあとの中央へのスクロール（コードタブが隠れていたときは後で） |
| `src/containers/blocks.jsx` | scratch-blocks v2 variable prompt / scratch-blocks v2 toolbox / VMScratchBlocks without useCatBlocks / toolbox selection null guard / scratch-blocks v2 my blocks toolbox refresh / toolbox refresh on tab show / toolbox refresh after backpack drop | scratch-blocks v2 に合わせた呼び出し・null の確認・ツールボックスの作りなおし |
| `src/containers/blocks.jsx` | scratch-blocks v2 unmount focus guard | `componentWillUnmount` のフォーカスの確認（scratch-blocks#3460。`postMergeReverts` の意図的な乖離） |
| `src/containers/blocks.jsx` | sensing_online Japanese translation / messages prop type | 「オンライン?」の日本語訳、`messages` の prop type に object を足す |
| `src/components/gui/gui.jsx` | url loader / koshien / ruby tab / block display modal / tips library close | URL ローダー・甲子園のモーダルと練習ゲームの VM 連携・Ruby タブ・ブロック表示のモーダル・チュートリアルを閉じるアクション（import・props・propTypes・JSX）。ruby tab には日本語タブ（`gui-tab-japanese`。Ruby タブのパネルを共有し、日本語タブのパネルは空で隠す）と、言葉の色（`language-tabs.css`）も入る |
| `src/components/gui/gui.jsx` | Japanese tab | 日本語タブのツールチップの文言（`japaneseTabMessages`） |
| `src/components/gui/gui.jsx` | legal links | コードの上の「不具合を報告」のリンク（ルビー・日本語のタブだけ） |
| `src/components/gui/gui.jsx` | feedback link confirm | 「?」のメニューの「フィードバックを送信」で使う `openFeedbackFormAfterConfirm`（`lib/feedback-confirm.js`）の import。確かめてからフォームを開く。項目は textbook layout の中 |
| `src/components/gui/gui.jsx` | confirm dialog | 共通の確認のモーダルの受け手（`containers/confirm-dialog-host.jsx`）の import と常時マウント。`window.confirm` の代わりに `lib/confirm-dialog.js` の `askConfirm` で出す（`docs/design-system/components/confirm.md`） |
| `src/components/gui/gui.jsx` | iPad portrait narrow desktop stage size | `STAGE_DISPLAY_SIZES` の import と、内側の `MediaQuery` を閉じるところ |
| `src/components/gui/gui.jsx` | version update notification slot | タブの並びの右の、新しい版の知らせの置き場 `UpdateNotificationSlot`（`components/update-notification/`）と import |
| `src/components/gui/gui.jsx` | tab list container style / new feature callouts removal | タブの並びの `className`、upstream の `showNewFeatureCallouts` を消したところの注記 |
| `src/containers/gui.jsx` | tab activation handler / onSetPlatform prop rename / set theme | タブ切りかえのハンドラー、`setPlatform` を `onSetPlatform` にした名前、テーマの設定 |
| `src/containers/gui.jsx` | ruby tab / koshien / url loader / tips library close / welcome modal | 上の機能の import・アクション・state。ruby tab は Ruby タブ・日本語タブのどちらでもエディタを出す `rubyTabVisible` と、日本語タブの `japaneseTabActive` / `japaneseTabAvailable`（`lib/lessons/japanese-tab-offered.js`）/ `japaneseTabLocked`（日本語を使わないレッスン） |
| `src/containers/gui.jsx` | Japanese tab | `isJapaneseTabOffered` と `getLessonDnclModeAllowed` の import |
| `src/containers/gui.jsx` | smalruby gui props / smalruby gui state / smalruby modal close actions | 上の機能が使う propTypes・`mapStateToProps`・モーダルを閉じるアクションのまとまり |
| `src/lib/make-toolbox-xml.js` | only_blocks filtering | `only_blocks`（URL パラメーター・ステージのコメント）でツールボックスのブロックを絞る（`parseOnlyBlocks`・`filterBlocks` などの関数・引数・中身の無いカテゴリを出さない組み立て・`filterBlocks` の export）。upstream の `everything` の組み立てと拡張のカテゴリの追加を書きかえたところに注記 |
| `src/lib/make-toolbox-xml.js` | category name message reference | 各カテゴリの名前を `%{BKY_CATEGORY_*}` で書く（upstream は `ScratchMsgs.translate`）。テンプレート文字列の中には書けないので、`return` の前に注記だけのペアを置く（`postMergeReverts` の意図的な乖離） |
| `src/components/menu-bar/settings-menu.jsx` | ruby version menu | 設定のメニューの「Ruby のバージョン」（import・ハンドラ・`PreferenceMenu`・propTypes・Redux） |
| `src/components/menu-bar/settings-menu.jsx` | block display menu | 設定のメニューの「ブロックの表示...」の項目と、それを開く dispatch |
| `src/components/menu-bar/settings-menu.jsx` | smalruby settings menu items | 上の機能のアイコンの import と、分割代入・propTypes のまとまり |
| `src/components/menu-bar/settings-menu.jsx` | settings menu test id | 設定のメニューの `data-testid="settings-menu"` |
| `src/components/menu-bar/settings-menu.jsx` | textbook layout | 便利な機能・クラスに参加・設定のリセットの項目 `textbook-settings-items.jsx`（`TextbookSettingsItems`・`TextbookJoinItem`）の import（1 ペア。差しこむ所は `settings menu order` のペアの中。`docs/design-system/textbook-layout.md`・ADR 0011） |
| `src/components/menu-bar/settings-menu.jsx` | settings menu order | 表示モードの下から最後まで。使う人で分けた並び（生徒 → 便利な機能 → 先生 → 使っていないもの）と、区切りの `MenuSection`。クラスに参加・便利な機能・設定のリセットを差しこみ、クラス管理・ルビー・ブロック表示のペアをこの中に入れる（ブロック表示に `data-testid="settings-block-display"`）。`docs/design-system/textbook-layout.md` の「設定のメニューの並び」 |
| `src/components/menu-bar/preference-menu.jsx` | settings menu order | `PreferenceMenu` が `className` を受けて `MenuItem`（`<li>`）に渡す（分割代入・`MenuItem` の prop・propTypes の 3 ペア）。区切りの `MenuSection` が先頭の項目に付ける線を、先頭がサブメニュー（ルビー）のときも出すため |
| `src/components/menu-bar/menu-bar.jsx` | textbook layout | `isClassHours` の import と `classroomUsed` の propType（1 行のマーカー）。ようこその吹き出しを授業の時間に出さない条件と、「クラス」を一度使ってから出す条件は、それぞれ `welcome tooltip`・`classroom button` のペアの中 |
| `src/components/gui/gui.jsx` | textbook layout | 「?」に「フィードバック」「プライバシーポリシー」を足す（メッセージと項目）。バックパックを便利な機能のときだけ出す。`handyFeatures` の分割代入・propType（1 行のマーカー）。コードの上は `legal links` のペアの中で「不具合を報告」だけをルビーと日本語のタブに出す |
| `test/playwright/backpack-drag-over.spec.js`・`test/playwright/editor-loads.spec.js` | textbook layout | バックパックは便利な機能のときだけ出るので、`?features=handy` を付けて開く（それぞれ 1 ペア） |
| `src/containers/gui.jsx` | textbook layout | `selectHandyFeaturesShown` の import と、`handyFeatures` を `mapStateToProps` に足す（PC とスマホの画面で同じ。バックパックを出すか） |
| `src/containers/blocks.jsx` | textbook layout | `selectHandyFeaturesShown`・`selectPaletteToggleShown` の import、`handyFeatures`・`paletteToggleShown` の分割代入・propType・`mapStateToProps`・`shouldComponentUpdate`（1 行のマーカー）・変わったら作業場を描きなおす `resize`。パレットをたたむ（`palette toggle`）は `paletteToggleShown`（PC は便利な機能のとき・スマホはいつも）、カメラ（`blocks screenshot`）は便利な機能のときだけ、それぞれのペアの中で出す |
| `webpack.config.js` | class hours | ビルドの環境変数 `CLASS_HOURS`（授業の時間。`src/lib/class-hours.js`） |
| `webpack.config.js` | Japanese tab lock | ビルドの環境変数 `JAPANESE_TAB_LOCK_MINUTES`（日本語のタブを押せなくする長さ。`src/lib/japanese-tab-lock.js`） |
| `webpack.config.js` | mesh boost | ビルドの環境変数 `MESH_BOOST`（`off` でメッシュブーストモードを切る。scratch-vm の `src/extensions/scratch3_mesh_v2/boost.js`） |
| `webpack.config.js` | next lesson days | ビルドの環境変数 `NEXT_LESSON_DAYS`（次の時間を提案するまでの日数。`src/lib/classroom-today-assignment.js`） |
| `src/lib/alerts/index.jsx` | Google Drive alerts | Google ドライブの読み込み・保存・ログインの失敗の知らせ（`googleDrive*`・`googleAuth*`。注意・閉じるボタン・時間では消さない）。文と id は `src/lib/google-drive-alerts.js`・`src/lib/google-auth-error.js`（`docs/google-drive/README.md`） |
| `src/lib/alerts/index.jsx` | mesh v1 migration alert | 読み込んだ作品のメッシュ v1 を v2 に置き換えたお知らせ `meshV1AutoMigrated`（青・閉じるボタン。`src/lib/project-loader-utils.js` の `meshV1MigrationAlert` が出す・次の作品の読み込みで閉じる） |
| `src/lib/alerts/index.jsx` | play mesh alerts | スマホとのメッシュのお知らせ（`playMeshJoined`・`playMeshTimeLimit`・`playMeshLost`・`playMeshFailed`。つながった・時間が来た・切れた・つながらなかった）。文は `src/lib/play-mesh-alerts.js`、出すのは `src/containers/use-play-mesh.js`（`docs/play/README.md`） |
| `src/lib/alerts/index.jsx` | lesson tab lock alert | 答えを書く問題のあいだに、使えないタブを押したときのお知らせ `lessonTabLocked`（青・10 秒・閉じるボタン）の import と中身。文は問題のデータの `limits` から作る（`components/lesson-answer/tab-locked-message.jsx`）。空欄を残しておえたときの `lessonBlanksFilled` と、スマホで始めようとしたときの `lessonNeedsLargerScreen`、途中で画面が小さくなったときの `lessonScreenShrunk`（同じ色・秒。文は `answer-notice.jsx`） |
| `src/containers/gui.jsx` | lesson tab lock | コスチューム・音・ルビーのタブを開くアクションを `activateTabUnlessInLesson` に通す（`docs/lessons/answer-problems.md` の「使えるタブと命令一覧」） |
| `src/components/stage/stage.jsx` | lesson mode | 答えを書く問題のあいだ、ステージを隠し（`hiddenForConsole`）、コンソールに `inLesson` を渡す（3 か所） |
| `src/components/stage-header/stage-header.jsx` | lesson mode | 答えを書く問題のあいだ、ステージの上に旗と止めるボタン（`LessonControls`）だけを出す（import・hook・分岐） |
| `src/lib/alerts/index.jsx` | Japanese tab lock alert | 日本語のタブを押せないときのお知らせ `japaneseTabLocked`（青・10 秒・閉じるボタン・「それでも使う」） |
| `src/reducers/alerts.js` | Japanese tab lock | アラートの定義の `showSwitchToJapanese` を出すアラートへ写す |
| `src/components/alerts/alerts.jsx` | Japanese tab lock | `showSwitchToJapanese` をアラートへ渡す |
| `src/components/alerts/alert.jsx` | Japanese tab lock | 「それでも使う」のボタン（「クラスに入り直す」と同じ形。3 ペア） |
| `src/containers/alert.jsx` | Japanese tab lock | ボタンを押したときの `switchToJapaneseAnyway`（`src/lib/japanese-tab-lock-guard.js`。5 ペアと 1 行のマーカー 2 つ） |
| `src/containers/gui.jsx` | Japanese tab lock | タブの切りかえ（クリックと矢印キー）を `activateTabUnlessJapaneseLocked` に通す（import と `onActivateTab`。2 ペア） |
| `src/containers/blocks.jsx` | Japanese tab lock | 日本語で書けないブロックを置いた・クリックしたときに使えない時刻を書く作業場の listener（import と `attachVM`。2 ペア） |
| `src/containers/extension-library.jsx` | Japanese tab lock | 日本語モードで使えない拡張機能を足したときに使えない時刻を書く（import と `handleItemSelect`。2 ペア） |
| `src/reducers/menus.js` | reset settings menu | 「設定のリセット」のサブメニューの開閉（定数・rootMenu・initialState・open / selector・export） |
| `src/reducers/menus.js` | ruby version menu | 「Ruby のバージョン」のサブメニューの開閉（定数・rootMenu・initialState・open / close / selector・export） |
| `src/reducers/menus.js` | menu toggle | メニューを押すたびに開閉する `TOGGLE_MENU`（reducer・`toggleMenu`・`toggleEditMenu` / `toggleFileMenu` / `toggleSettingsMenu`） |
| `src/reducers/menus.js` | extension menus | 甲子園・メッシュ・スモウルボットのメニューの開閉（定数・rootMenu・initialState・open / close / selector・export） |
| `src/reducers/modals.js` | url loader and koshien modals | URL ローダー・甲子園のテスト・甲子園の設定のモーダル（定数・初期状態・open / close・export）。upstream の `closeConnectionModal` と export の順を変えたところに注記 |
| `src/reducers/modals.js` | welcome modal | 初めての人向けのウェルカムモーダル `welcomeModal`（定数・初期状態・open / close・export） |
| `src/containers/extension-library.jsx` | show all extensions | 拡張機能を選ぶ画面の「すべての拡張機能を表示」（`defaultHidden` の拡張を隠す・`?showAllExtensions=`・チェックボックス・`connect` の import と Redux への接続）。upstream は `connect` しないことの注記 |
| `src/containers/extension-library.jsx` | extension library title wrap | 縦のスマホで見出しを「戻る」とチェックのあいだで折り返す。`headerTitle` で見出しを包み（`extension-library.css` の `.title`）、`title` から折り返しの目印（U+200B）を外す（`docs/design-system/components/modal.md` の「長い見出し」） |
| `src/containers/extension-library.jsx` | extension translations | 拡張機能の `setFormatMessage` と `translationMap` を constructor で読む |
| `src/lib/libraries/extensions/index.jsx` | smalruby extensions | スモウルボット・メッシュ・micro:bit More・甲子園のアイコンの import とエントリ（Mesh v1 は終わったので載せない） |
| `src/lib/libraries/extensions/index.jsx` | hidden by default | upstream の拡張のうち、はじめは隠すもの（`defaultHidden: true`・6 か所） |
| `src/lib/alerts/index.jsx` | ruby alerts | Ruby からブロックに変換できない・Ruby のバージョンを変えられない・v1 に切り替えられない（`cannotSwitchToV1`）・この行は実行できない、の知らせ |
| `src/containers/controls.jsx` | ruby to blocks before green flag | 緑の旗を押したら、先に Ruby をブロックに変換してから動かす（`async` の handler・`targetCodeToBlocks`・`intl`・`RubyToBlocksConverterHOC` と `injectIntl` で包む export）。upstream の形を注記 |
| `src/lib/backpack-api.js` | localStorage backpack | サーバーの代わりにブラウザの localStorage にバックパックを置く（読み書き・消す・アセットの URL・各 payload の import と export。キーは `lib/backpack-local-storage.js` から import） |
| `src/containers/backpack.jsx` | localStorage backpack | `host === 'localStorage'` のときはアセットサーバーへの事前保存をしない・token と username の既定値（upstream は null）を注記 |
| `src/components/connection-modal/error-step.jsx` | update peripheral button | 接続のエラー画面にも「デバイスを更新」の案内とボタンを出す（import・案内・ボタン・propType） |
| `src/components/connection-modal/unavailable-step.jsx` | update peripheral button | 接続できない画面にも「デバイスを更新」の案内とボタンを出す（import・案内・ボタン・propType） |
| `src/containers/connection-modal.jsx` | microbitMore update | micro:bit More のファームウェア更新（import・`handleSendUpdate` の振り分け・`canUpdatePeripheral`）。upstream の形を注記 |
| `src/containers/connection-modal.jsx` | connection modal initial phase | 拡張ごとに最初の画面を決める `initialPhase`。upstream の三項演算子を注記 |
| `src/containers/connection-modal.jsx` | network filter detection feature | `handleError(event)` の引数と、Mesh v2 のネットワークフィルター（503）を見分けて専用の画面にする処理 |
| `src/containers/connection-modal.jsx` | meshV2 initial step feature | `userChangedDomain`・`mapStateToProps` を関数の本体にした形（`mapStateToProps` 全体を 1 組で包み、upstream の形を注記。中に `meshV2 seat connect feature` のペア） |
| `src/containers/menu.jsx` | menu item close on click | メニューの項目のクリックで閉じる（`data-close-on-click="false"` なら閉じない）・外のクリックは React の onClick のあとに閉じる。upstream の形を注記。中に `iPad menu item click fix` のペアがある |
| `src/containers/sb3-downloader.jsx` | ruby to blocks before download | 保存の前に Ruby をブロックに変換する（import・`async downloadProject`・`intl` と `targetCodeToBlocks` の propType・export）。upstream の形を注記 |
| `src/containers/sb3-downloader.jsx` | save to computer file | 「コンピューターに保存する」を、使える環境では保存先と名前を選ぶ画面にして、保存したファイルにつなぐ（`lib/save-project-to-computer.js`）。`downloadProject({overwrite: true})`（Ctrl+S）は、つながったファイルに上書きする。import・`downloadProject` の引数・`vm` の propType と mapStateToProps。upstream の形（`saveProjectSb3` → `downloadBlob`）を注記（`docs/computer-file/README.md`・ADR 0009） |
| `src/lib/define-dynamic-block.js` | build interpolation args | 引数の組み立てを関数 `buildInterpolationArgs` に切り出した（関数全体を 1 組で包む。中に `menu field support` のペア） |
| `src/lib/define-dynamic-block.js` | blockinfo attribute case | mutation の `blockinfo` 属性を XML の要素で書き、読むときは小文字にも対応する。upstream の形を注記 |
| `src/lib/project-saver-hoc.jsx` | react 18 lifecycle rename | `componentWillMount` → `UNSAFE_componentWillMount` |
| `src/lib/project-saver-hoc.jsx` | reject with error | アセットの保存の失敗を `new Error(response.code)` で reject する（upstream は文字列） |
| `src/lib/sb-file-uploader-hoc.jsx` | load project with checks | 読み込みを `loadProjectWithChecks`（`project-loader-utils`）に通す（import・呼び出し・`hasMeshV1Project` の propType・メッシュ v1 のお知らせを出す `onMeshV1Checked` の propType と分割代入と mapDispatchToProps）。upstream の形を注記 |
| `src/lib/sb-file-uploader-hoc.jsx` | open computer file | 「コンピューターから読み込む」を、使える環境では `showOpenFilePicker` で開き（`lib/open-computer-file.js`）、`.sb3` なら書きこみの許可を画面を出さずに確かめ（許可は「直ちに保存」を押したときに聞く）、読み込みを名乗って（`claimLoad`）、読み込みのあとにそのファイルにつなぐ（`connectLoadedComputerFile`）。import・`handleStartSelectingFileUpload` の分かれ道・`handlePickedComputerFile`・`onload` の名乗りとつなぎ・`removeFileObjects` の後片付け・選ぶ画面が止められた・失敗したあとに押しなおしてもらう知らせ（`onAskToOpenAgain` の propType・mapDispatchToProps・render の分割代入）（`docs/computer-file/README.md`・ADR 0009） |
| `src/lib/sb-file-uploader-hoc.jsx` | shared file upload owner | 小さい画面の引き出し（`mobile-drawer.jsx`）と `<GUI>` の両方に HOC があるので、読み込みを頼んだ HOC だけがファイルの読み込みの状態を扱い、ほかは取り消さない（モジュールの変数・`handleChange` で持ち主にする所・`handleFinishedLoadingUpload` で持ち主でなければ何もしない所・`removeFileObjects` で外す所の 4 ペア。`handleChange` の所は字下げが 2 段深い） |
| `src/lib/sb-file-uploader-hoc.jsx` | skip file dialog in test mode | テストのときはファイルの選択画面を開かない（`isTest` の分岐・propType・mapStateToProps） |
| `src/lib/sb-file-uploader-hoc.jsx` | studuino lesson load guard | 計測と制御のコース（通常モード専用）の途中に Studuino モードの作品を選んだら、置きかえる前に確かめる（#3111。import・bindAll・`handleChange` の「作品を置きかえますか」のあとの読みこみを `uploadUnlessStuduinoGuarded` で包む所（2 ペア）と、そのメソッド・propType・mapStateToProps・mapDispatchToProps・render の分割代入の 9 ペア）。包む所の中の `clear Google Drive state on file upload` と upstream の `requestProjectUpload` は字下げが 1 段深い |
| `src/lib/vm-listener-hoc.jsx` | checkboxes by Space | `handleKeyUp` で、対象がチェックボックスのときは `preventDefault()` しない（ブラウザが `Space` で切りかえられるように）。VM への通知は upstream のまま（1 ペア。`docs/adr/0012-let-space-switch-checkboxes.ja.md`） |
| `test/unit/util/vm-listener-hoc.test.jsx` | checkboxes by Space | 上の振る舞いのテスト（1 ペア） |
| `src/lib/vm-listener-hoc.jsx` | close connection lost alerts | `PERIPHERAL_CONNECTED` が来たら、つながっている拡張機能の「接続が失われました」の知らせを閉じる（購読・解除・`handlePeripheralConnected`・mapDispatchToProps の 4 ペアと、import・bindAll・render の分割代入・propType の 1 行のマーカー 4 つ。`docs/adr/0014-close-connection-lost-alerts-when-connected.ja.md`） |
| `src/reducers/alerts.js` | close connection lost alerts | 同じ拡張機能の知らせを 1 つだけにする所と、`closeExtensionAlerts`、つなぐ画面を開いたときにもう出ていた知らせに付ける印 `behindConnectionModal`（定数・`SHOW_EXTENSION_ALERT`・reducer・action creator の 4 ペアと、export の 1 行のマーカー） |
| `src/containers/alert.jsx` | close connection lost alerts | ［再接続］を押しただけでは知らせを閉じない（upstream は閉じる）。その拡張機能をつなぐ画面を開いたときにもう出ていた知らせは、画面が開いているあいだ描かない（`isBehindConnectionModal`。`handleOnReconnect`・render・mapStateToProps の 3 ペアと、propType の 1 行のマーカー） |
| `test/unit/util/vm-listener-hoc.test.jsx`・`test/unit/reducers/alerts-reducer.test.js` | close connection lost alerts | 上の振る舞いのテスト |
| `src/components/extension-button/extension-button.jsx` | extension button test id | `data-testid="extension-button"` |

> 注: `src/lib/url-params.js` は Smalruby 固有ファイル（`.prettierignore` ホワイトリスト対象）の
> ため本表の対象外（旧エントリは削除済み。固有ファイル内のマーカーは取り外し可能拡張の
> 分離用で、`.claude/rules/code-style.md` 参照）。

## 機械検査（upstream マージ時に必ず実行）

表は人手で更新するため漏れうる。マージ時は grep での機械検査を併用すること:

```bash
cd packages/scratch-gui
# 1. Start/End ペア整合（数が一致すること）
grep -rl 'Smalruby: Start' src/ webpack.config.js eslint.config.mjs | \
  while read f; do s=$(grep -c 'Smalruby: Start' "$f"); e=$(grep -c 'Smalruby: End' "$f"); \
  [ "$s" != "$e" ] && echo "MISMATCH $f: Start=$s End=$e"; done
# 2. マーカー持ちファイルが本表に載っているか（NOT_IN_DOC のうち
#    .prettierignore ホワイトリスト対象 = Smalruby 固有ファイルは載せなくてよい）
grep -rl 'Smalruby: Start' src/ webpack.config.js eslint.config.mjs | \
  while read f; do grep -q "$f" ../../docs/maintenance/smalruby-markers-gui.md || echo "NOT_IN_DOC: $f"; done
```

## 関連ファイル

マーカーで囲まれたコードが参照するファイル:
- `src/reducers/smalruby-registry.ts` — gui.ts のマーカーから参照
- `src/lib/backpack-mesh-v1-migration.js` — backpack.jsx のマーカーから参照
