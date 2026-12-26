# コードタブ

上流の値は tag `v13.7.2`。ファイルは `packages/scratch-gui/src/components/` から。

- **値の正は上流の CSS**（`git show v13.7.2:packages/scratch-gui/src/components/<部品>/<部品>.css`）。ブロックのパレットの中は scratch-blocks `v2.1.19` の `src/css.ts` と、その元の Blockly 12.4.1・`@blockly/continuous-toolbox` の CSS。
- 「実測」は撮影スクリプト（`tools/playwright-verify/capture-design-system.mjs` の `code-tab`・`code-tab-large-stage`・`monitor`）で 1366×1024 の画面から取った計算済みの値。上流の CSS と同じなら「一致」と書く。
- **スモウルビーの既定のステージは「中」**（上流は「大」）。ステージ・スプライトの情報・ターゲットの一覧の実測は、「大」に切りかえた `code-tab-large-stage` の値（下の「ステージの大きさ」）。
- タブ・切り替えボタン・入力欄・スプライトの項目は共通部品の文書に書いた（[`components/tabs.md`](components/tabs.md)・[`components/buttons.md`](components/buttons.md)・[`components/inputs.md`](components/inputs.md)・[`components/cards.md`](components/cards.md)）。ブロックとカテゴリの色（`--colour-*` の値・3 つの色のモード）は [`blocks.md`](blocks.md)。
- 見本: [`0201-code-tab-1366x1024.png`](screenshots/0201-code-tab-1366x1024.png)（画面全体。はじめて開いた端末の画面。スモウルビーの既定の「中」のステージ。Ruby・日本語のタブはスモウルビーの追加。パレットの ◀・カメラ・バックパックは「便利な機能を使ってみる」が入のときだけ、コードの上の「不具合を報告」はルビー・日本語のタブのときだけ出るので、この見本には写らない。[`textbook-layout.md`](textbook-layout.md)）

## 画面の割り付け（`gui/gui.css`）

| 部分 | 値 | トークン | 実測 |
|---|---|---|---|
| 本体（`.body-wrapper`） | 高さ `calc(100% - $menu-bar-height)`・地 `$ui-primary`・中は `box-sizing: border-box` | `$color-background` | |
| 2 列（`.flex-wrapper`） | 左にエディター、右にステージとターゲットの列 | | |
| エディターの列（`.editor-wrapper`） | `flex-basis: calc(1024px - 408px - (($space + $stage-standard-border-width) * 2))`（= 598px）・のこりの幅に広がる・縮まない。幅 1024px の画面でステージの列が 408px になるように決めた値 | | |
| タブの並び（`.tab-list`） | [`components/tabs.md`](components/tabs.md) | | |
| ステージとターゲットの列（`.stage-and-target-wrapper`） | 左右の余白 `$space`。幅はステージの幅で決まる | `$space-medium` | |
| ターゲットの一覧の箱（`.target-wrapper`） | 上の余白 `$space`・のこりの高さに広がる | `$space-medium` | 一致（上 8px） |
| アラートの置き場（`.alerts-container`） | 上から 53px・中央・`z-index: $z-index-alerts` | | |

## ブロックのパレット・カテゴリ・スクリプトエリア

見本: [`0204-category-menu.png`](screenshots/0204-category-menu.png)（カテゴリの一覧。上流の 9 つ）

### 枠（`blocks/blocks.css`）

| 部分 | 値 | トークン | 実測 |
|---|---|---|---|
| 全体の枠（`.injectionDiv`） | 枠 `1px solid $ui-black-transparent`・右の上下だけ角丸 `$space` | `$color-border`・`$radius-medium` | 一致（`0 8px 8px 0`） |
| カテゴリの一覧（`.blocklyToolbox`） | 右と下に `1px solid $ui-black-transparent`（scratch-blocks の `#ddd` を上書き）・高さ `calc(100% - 3.25rem)`（下の拡張機能のボタンの分）・スクロールバーを出さない | `$color-border` | （幅 60px） |
| フライアウト（`.blocklyFlyout`） | 右に `1px solid $ui-black-transparent` | `$color-border` | （幅 250px。タブの並びと同じ幅） |
| スクリプトエリアの地（`.blocklyMainBackground`） | 線を引かない（`stroke: none`。scratch-blocks の `#c6c6c6` を消す） | | |
| ドラッグで落とせるとき（`.drag-over:after`） | 全体に `$drop-highlight` を不透明度 0.75 で重ねる・動き `all 0.25s ease` | `$transition-standard` | （撮っていない） |
| ドラッグ中のブロック（`.blocklyBlockDragSurface`） | `z-index: $z-index-drag-layer`（1000） | | |

### カテゴリの一覧（scratch-blocks `css.ts`・`@blockly/continuous-toolbox`）

| 部分・状態 | 値 | 実測 |
|---|---|---|
| 一覧（`.blocklyToolbox`） | 地 `--colour-toolbox`・文字 `--colour-toolboxText`・`"Helvetica Neue", Helvetica, sans-serif`・`z-index: 40`（ドラッグ中のブロックがかぶさる） | 一致（白・`rgb(87, 94, 117)`・40） |
| 項目（`.blocklyToolboxCategory`） | 上下の余白 `0.375rem`・中央ぞろえ・`cursor: pointer` | 一致（6px 0・60×48px） |
| 色の丸（`.categoryBubble`） | 1.25rem の丸・下に 0.125rem。塗りはカテゴリの `colourPrimary`、枠は `1px solid` カテゴリの `colourTertiary`（`lib/make-toolbox-xml.js` の `secondaryColour`。ブロックの枠と同じ色） | 一致（20×20px・動きは塗り `rgb(76, 151, 255)`・枠 `rgb(51, 115, 204)`） |
| 名前（`.blocklyToolboxCategoryLabel`） | 文字 0.65rem・幅 60px・中央ぞろえ・折り返す | 一致（10.4px） |
| 拡張機能の絵（`.categoryIconBubble`） | 1.25rem の画像 | （撮っていない） |
| ホバー | 文字 `#4c97ff`（scratch-blocks の後ろの規則。前の規則の `--colour-toolboxHover` と同じ値）・地 `rgba(255, 255, 255, .2)`（Blockly の既定。白い地の上なので見えない） | 一致（`rgb(76, 151, 255)`） |
| 選ばれた（`.blocklyToolboxSelected`） | 地 `--colour-toolboxSelected` | 一致（`rgb(233, 238, 242)`） |
| 押した・押せない・フォーカス | — | |

上流の `blocks.css` は名前の文字を `.scratchCategoryMenuItemLabel { font-size: 0.65rem }` で決めているが、scratch-blocks v2 はこのクラスを出さない。効いているのは scratch-blocks の `.blocklyToolboxCategoryLabel` の `.65rem`（同じ値）。

### 拡張機能のボタン（`extension-button/extension-button.css`）

カテゴリの一覧の下の紫のボタン。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう（`.extension-button-container`） | 3.75rem × 3.25rem・地と枠 `$looks-secondary`（`1px solid`）・`z-index: $z-index-extension-button`（42）・上に 15px の影（`linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.15))`） | `$color-primary` | 一致（60×52px・42） |
| アイコン | 1.75rem | | |
| フォーカス | `:focus-visible { outline: revert }`（ブラウザの既定の輪） | | 一致（`outline: auto 1px rgb(16, 16, 16)`） |
| ホバー・押した・押せない | — | | |

### フライアウト（scratch-blocks `css.ts`）

| 部分・状態 | 値 | 実測 |
|---|---|---|
| 地（`.blocklyFlyoutBackground`） | 塗り `--colour-flyout`・`fill-opacity: .8` | |
| カテゴリの見出し（`.blocklyFlyoutLabelText`） | 14pt の太字・`#575E75`・`"Helvetica Neue", Helvetica, sans-serif` | 一致（18.67px・700） |
| ボタン（「変数を作る」など。`.blocklyFlyoutButtonBackground`） | 線 `#c6c6c6`・ホバーで塗り白・文字 `--colour-textFieldText`。大きさは文字で決まる | （「変数を作る」は 160×41。フライアウトの縮尺 0.675 で 108×28px に写る） |
| チェックボックス（モニターを出す。`.blocklyFlyoutCheckbox`） | 25×25（`checkbox_bubble.ts` の `CHECKBOX_SIZE`）・ブロックとの間 12（`CHECKBOX_MARGIN`）・チェックしたら塗り `--colour-toolboxHover` | 一致（縮尺 0.675 で 17×17px に写る） |
| スクロールバー | つまみ `#bbb`・ホバー `#aaa`（灰色の地の上なので、スクリプトエリアより濃い） | |

### スクリプトエリア

| 部分・状態 | 値 | 実測 |
|---|---|---|
| 地 | `--colour-workspace`（色のモードの `workspace`） | |
| 方眼（`containers/blocks.jsx` の `defaultOptions.grid`） | 間隔 40・線の長さ 2・色 `#ddd` | |
| はじめの縮尺 | `BLOCKS_DEFAULT_SCALE` = 0.675（`lib/layout-constants.js`） | |
| スクロールバー | つまみ `--colour-scrollbar`・ホバー `--colour-scrollbarHover` | |
| 拡大・縮小・元に戻す（`.blocklyZoom > image`） | ふつう 不透明度 1・ホバー 0.75・押した 0.6 | 一致（36×36px・ホバー 0.75） |

## ステージの上の段（`stage-header/stage-header.css` ほか）

見本: [`0202-stage-header.png`](screenshots/0202-stage-header.png)（「大」のステージ。大きさのボタンの真ん中「中」はスモウルビーの追加）

| 部分・状態 | 値 | トークン | 実測 |
|---|---|---|---|
| 段（`.stage-menu-wrapper`） | 高さ `$stage-menu-height`（2.75rem）・上下の余白 `$space`・左右に分ける | `$space-medium` | 一致（44px・8px 0） |
| 緑の旗（`green-flag/green-flag.css` の `.green-flag`） | 2rem・余白 0.375rem・角丸 0.25rem | `$radius-small` と同じ値（直書き） | 一致（32×32px・6px・4px） |
| 緑の旗のホバー | 地 `$looks-light-transparent` | 別名なし | 一致（`rgba(133, 92, 214, 0.15)`） |
| 緑の旗の動いている間（`.is-active`） | 地 `$looks-transparent` | `$color-primary-transparent` | （撮っていない） |
| 止める（`stop-all/stop-all.css` の `.stop-all`） | 緑の旗と同じ形・不透明度 0.5。動いている間（`.is-active`）は 1。ホバーは地 `$looks-light-transparent` | | 一致（0.5・ホバー `rgba(133, 92, 214, 0.15)`） |
| ターボモード（`turbo-mode/turbo-mode.css`） | 文字 0.625rem の太字 `$control-primary`・余白 0.25rem | `$font-size-xsmall`・`$font-weight-bold` | （撮っていない） |
| 大きさのボタンの並び（`.stage-size-row`） | ボタンの間 0.25rem。並びの中の箱は地 `$ui-white`・角丸 `$form-radius`（半透明の選ばれた色を白の上に重ねるため） | | |
| 大きさのボタン | 切り替えボタン（[`components/buttons.md`](components/buttons.md)） | | |
| 全画面のボタン（`.stage-button`） | `calc(2rem + 2px)` の正方形・枠 `1px solid $ui-black-transparent`・角丸 `$form-radius`・地 `$ui-white`・余白 0.375rem。`button/button.css` の土台を重ねているので太字 | `$color-border`・`$radius-small`・`$color-surface` | 一致（34×34px・4px） |
| 全画面のボタンの押した（`:active`） | 地 `$looks-transparent` | `$color-primary-transparent` | 一致（`rgba(133, 92, 214, 0.35)`） |
| 目立たせるとき（`.stage-button-highlighted`） | 角丸 4px・輪 `0 0 0 2px $motion-primary` | | （撮っていない） |
| 全画面の時の段（`.stage-header-wrapper-overlay`） | 地 `rgb(232, 237, 241)`（直書き。ペイントエディターの `$ui-background-blue` と同じ値）・`z-index: $z-index-stage-header` | | （撮っていない） |
| 全画面のボタンのホバー、旗・止める・全画面のボタンのフォーカス | — | | |

## ステージ（`stage/stage.css`・`stage-wrapper/stage-wrapper.css`）

### ステージの大きさ（`lib/layout-constants.js`・`lib/screen-utils.js`）

| 大きさ | 倍率 | 大きさ（px） | いつ |
|---|---|---|---|
| 大（`large`） | 1 | 480 × 360 | 「大」を選んでいて、画面の幅が 1096px 以上（`fullSizeMinWidth`） |
| 大・狭い画面（`largeConstrained`） | 0.85 | 408 × 306 | 「大」を選んでいて、画面の幅が 1096px より狭い |
| 小（`small`） | 0.5 | 240 × 180 | 「小」を選んだとき |

上流の既定は「大」。スモウルビーは「中」（0.75・360 × 270）を足して既定にしている（下の「スモウルビーの追加」）。

### ステージの部品

| 部分・状態 | 値 | トークン | 実測（大） |
|---|---|---|---|
| ステージ（`.stage`） | 枠 `$stage-standard-border-width`（0.0625rem）`solid $ui-black-transparent`・角丸 `$space`・はみ出しを隠す・枠は大きさに含めない（`content-box`） | `$color-border`・`$radius-medium` | 一致（480×360px + 枠 1px・8px） |
| 全画面（`.stage.full-screen`） | 枠 `$stage-full-screen-border-width`（0.1875rem）`solid rgb(126, 133, 151)`（直書き）。まわり（`.stage-wrapper.full-screen`）は地 `$ui-white`・余白 `$stage-full-screen-stage-padding`・`z-index: $z-index-stage-wrapper-overlay` | | （撮っていない） |
| 色を拾う間（`.color-picker-background`） | ステージに `rgba(0, 0, 0, 0.55)` を重ねる | | |
| ドラッグ中のスプライト（`.dragging-sprite`） | 影 `drop-shadow(5px 5px 5px $ui-black-transparent)`・`z-index: $z-index-dragging-sprite` | | |
| 一覧で選んだスプライトを知らせる枠（`.frame`。`containers/target-highlight.jsx`） | 地 `$looks-transparent`・枠 `2px solid $looks-secondary`・角丸 0.5rem。0.75 秒で消える | `$color-primary-transparent`・`$color-primary`・`$radius-medium` | |
| 緑の旗を押して始める（`.green-flag-overlay`。VM が動き出す前 = `isStarted` が偽のときだけ） | 全体に `rgba(0,0,0,0.25)`・中央に 5rem の丸（地 `rgba(255,255,255,0.75)`・枠 `3px solid $ui-white`） | | |

### 質問（「〜と聞いて待つ」。`question/question.css`）

| 部分・状態 | 値 | トークン |
|---|---|---|
| 箱（`.question-container`） | 外の余白 `$space`・枠 `2px solid $ui-black-transparent`・角丸 `$space`・余白 1rem・地 白 | `$color-border`・`$radius-medium`・`$space-large` |
| 質問の文字（`.question-label`） | 0.75rem の太字 `$text-primary`・下に `$space` | `$font-size-small`・`$color-text` |
| 入力欄 | 丸い小さい入力欄（[`components/inputs.md`](components/inputs.md)）の太さをふつうに、右にボタンの場所を空ける。フォーカスの輪は 3px | |
| 送るボタン（`.question-submit-button`） | `calc(2rem - $space)` の丸・地 `$looks-secondary`・文字 白 | `$color-primary` |

### モニター（`monitor/monitor.css`）

見本: [`0205-monitor.png`](screenshots/0205-monitor.png)（「x座標」のふつうの表示）

| 部分・状態 | 値 | トークン | 実測 |
|---|---|---|---|
| 箱（`.monitor-container`） | 地 `$ui-primary`・枠 `1px solid $ui-black-transparent`・角丸 `calc($space / 2)`・文字 0.75rem・動き `box-shadow 0.2s`・`z-index: $z-index-monitor`（48） | `$color-background`・`$color-border`・`$radius-small`・`$font-size-small` | 一致（`rgb(230, 240, 255)`・4px・12px・48） |
| 名前（`.label`） | 太字・外の余白 `0 5px` | | 一致 |
| 値（`.value`） | 幅 40px 以上・角丸 `calc($space / 2)`・余白 `0 2px`。地はカテゴリの色（色のモードの `colourPrimary`）、文字は色のモードの `text`（JS で付ける） | | 一致（動きは `rgb(76, 151, 255)`・白） |
| 大きい表示（`.large-value`） | 文字 1rem・高さ 1.4rem 以上・幅 3rem 以上 | `$font-size-base` | （撮っていない） |
| ドラッグ中（`.dragging`） | 影 `3px 3px 5px #888888`（直書き）・`z-index: $z-index-monitor-dragging` | | （撮っていない） |
| リスト（`.list-header`・`.list-body`・`.list-footer`） | 見出しと下の段は地 白・0.75rem の太字 `$text-primary`。中は地 `$ui-primary`。項目（`.list-value`）は枠 `1px solid $ui-black-transparent`・角丸 `calc($space / 2)`・高さ 22px | | （撮っていない） |

モニターはステージの縮尺に合わせて縮む（`.monitor-list-scaler`）。見本はステージが「大」のときの大きさ。

## スプライトの情報（`sprite-info/sprite-info.css`・`forms/label.css`）

見本: [`0203-target-pane.png`](screenshots/0203-target-pane.png) の上の段（「大」のステージ）、[`0503-input-form.png`](screenshots/0503-input-form.png)（スモウルビーの「中」の詰めた並び）

| 部分・状態 | 値 | トークン | 実測（大） |
|---|---|---|---|
| 箱（`.sprite-info`） | 余白 0.75rem・地 白・文字 `$text-primary`・上だけ角丸 `$space`・下に `1px solid $ui-black-transparent` | `$color-surface`・`$color-text`・`$radius-medium`・`$color-border` | 一致（12px・`8px 8px 0 0`・400×135px） |
| 並び | 1 段目に名前・x・y、2 段目に表示する・大きさ・向き（`.row`。両端にそろえる）。1 段目の下に 0.5rem | | |
| ラベル（`.input-label`） | 0.625rem の太字・右に 0.5rem。2 つめの書き方（`.input-label-secondary`）は太さふつう | `$font-size-xsmall`・`$font-weight-bold` | 一致（10px・700） |
| ラベルの置き場所 | 日本語など横に広い言葉（`isWideLocale`）では入力欄の上に置く（`Label` の `above`）。「表示する」のラベルは「大」のときだけ | | |
| x・y のアイコン（`.icon-wrapper`） | `calc(2rem + 2px)` の正方形・余白 0.5rem | | |
| 入力欄 | 丸い小さい入力欄（[`components/inputs.md`](components/inputs.md)）。名前は幅 8rem（`.sprite-input`）、x・y は `.input-small`（3rem）、大きさ・向きは 4rem（`.larger-input input`） | | |
| 表示する・隠す | 切り替えボタン（[`components/buttons.md`](components/buttons.md)） | | |
| 小さいステージのとき | 名前の段と x・y の段の 2 段だけ | | |

向きを変える吹き出し（`direction-picker/`）はこの文書では撮っていない。

## ターゲットの一覧（`target-pane/target-pane.css`・`sprite-selector/`・`stage-selector/`）

見本: [`0203-target-pane.png`](screenshots/0203-target-pane.png)（「大」のステージ。スプライトの一覧と、右のステージの欄）

### スプライトの一覧（`sprite-selector/sprite-selector.css`）

| 部分・状態 | 値 | トークン | 実測（大） |
|---|---|---|---|
| 並べ方（`target-pane.css`） | スプライトの一覧（のこりの幅）とステージの欄（`.stage-selector-wrapper`: 幅 72px・左に `calc($space / 2)`）を横に並べる | | |
| 一覧（`.sprite-selector`） | 地 `$ui-secondary`・枠 `1px solid $ui-black-transparent`（下は無し）・上だけ角丸 `$space`・右に `calc($space / 2)` | `$color-border`・`$radius-medium` | 一致（`rgb(233, 241, 252)`・`8px 8px 0 0`・402px） |
| 項目の置き場（`.sprite-wrapper`） | 1 行に `$sprites-per-row`（5）個: 幅 `calc((100% / 5) - $space)`・4rem〜6rem・高さ 4rem 以上・まわり `calc($space / 2)` | | 一致（70×64px・まわり 4px） |
| スクロールする部分（`.scroll-wrapper`） | 高さ `calc(100% - $sprite-info-height)` | | |
| 項目（スプライト） | [`components/cards.md`](components/cards.md) の「スプライトの項目」 | | |
| 削除のボタン（`delete-button/delete-button.css` の `.delete-button-visible`） | 1.75rem の丸・地 `$looks-secondary`・文字 白・輪 `0 0 0 2px $looks-transparent`・動き `all 0.15s ease-out`。押したあと（`.delete-button-clicked`）は地 `$data-primary` | `$color-primary`・`$color-primary-transparent`・`$radius-round` | （撮っていない） |
| ドラッグで落とせるとき（`.scroll-wrapper-dragging`・`.raised`） | 地 `$drop-highlight`。`.raised` はホバーで `scale(1.05)` + 0.5 秒ゆれる・動き `all 0.25s ease` | `$transition-standard` | |
| ブロックを受け取ったとき（`.receivedBlocks`） | 0.25 秒だけ光る（`box-shadow: 0 0 10px #7fff1e`） | | |

### 追加のボタン（`action-menu/action-menu.css`）

スプライトの一覧（右から `1rem`・下から `0.75rem`）とステージの欄（下から `0.75rem`）の下の丸いボタン。マウスを乗せると上に選べるボタンが並ぶ。

| 部分・状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう（`.main-button`） | `$main-button-size`（2.75rem）の丸・地 `$looks-secondary`・輪 `0 0 0 4px $looks-transparent`・`z-index: $z-index-add-button`（46） | `$color-primary`・`$color-primary-transparent` | 一致（44×44px・46） |
| ホバー | 地 `$extensions-primary`（緑）・`scale(1.1)`・輪 6px。動きは `transition: transform, box-shadow 0.5s`（上流の書き方のまま。輪だけ 0.5 秒で動き、大きさはすぐ変わる） | 別名なし | 一致（`rgb(15, 189, 140)`・`matrix(1.1, 0, 0, 1.1, 0, 0)`・輪 6px） |
| 選べるボタン（`.more-button`） | `$more-button-size`（2.25rem）・地 `$looks-secondary-dark`・開くときの動き `max-height 1s`。上の端だけ丸い | `$color-primary-dark` | （撮っていない） |
| ボタンのホバー（`.button:hover`） | 地 `$extensions-primary`。まだ使えないもの（`.coming-soon`）は `$data-primary` | | |
| ボタンの名前の吹き出し（`.tooltip`） | 地 `$extensions-primary`・枠 `1px solid hsla(0, 0%, 0%, .1)`・角丸 `$form-radius`・影 `0 0 .5rem hsla(0, 0%, 0%, .25)`・`z-index: $z-index-tooltip` | `$radius-small`・`$shadow-raised` | （撮っていない） |
| フォーカス | `.button` に `outline: none`（フォーカスの見た目を消している） | | |

### ステージの欄（`stage-selector/stage-selector.css`）

| 部分・状態 | 値 | トークン | 実測（大） |
|---|---|---|---|
| ふつう（`.stage-selector`） | 地 白・文字 `$text-primary`・枠 `1px solid $ui-black-transparent`（下は無し）・上だけ角丸 `$space`・動き `all 0.25s ease`・`cursor: pointer` | `$color-surface`・`$color-border`・`$radius-medium`・`$transition-standard` | 一致（72px 幅・`8px 8px 0 0`） |
| 見出し（`.header`） | 高さ `calc($stage-menu-height - 2px)`・地 白・下に `1px solid $ui-black-transparent`・上だけ角丸 `$space` | | 一致（42px） |
| 見出しの文字（`.header-title`） | 0.625rem の太字 `$text-primary` | `$font-size-xsmall`・`$font-weight-bold` | 一致（10px・700） |
| 「背景」（`.label`） | 0.6rem・上 0.75rem 下 0.25rem | | 一致（9.6px・12px 0 4px） |
| 背景の数（`.count`） | 0.625rem・余白 `0.3rem 0.75rem` | | 一致（10px・4.8px 12px） |
| 背景の絵（`.costume-canvas`） | 最大 64×48px・枠 `1px solid $ui-black-transparent`・角丸 .25rem・内側の影 `inset 0 0 4px $ui-black-transparent` | `$radius-small` | 一致（64×48px・4px） |
| ホバー | 枠 `$looks-secondary` | `$color-primary` | 一致（`rgb(133, 92, 214)`） |
| 選ばれた（`.is-selected`） | 上の角丸 .625rem・枠 `$looks-secondary`・輪 `0 0 0 4px $looks-transparent`・見出しの地 `$looks-secondary`・見出しの文字 白 | `$color-primary`・`$color-primary-transparent` | （撮っていない） |
| ドラッグで落とせるとき・ブロックを受け取ったとき | スプライトの一覧と同じ（`.raised`・`.receivedBlocks`） | | |
| 押した・押せない・フォーカス | — | | |

## バックパック（`backpack/backpack.css`）

スクリプトエリアの下の欄（`backpackVisible` のときだけ出る。上流のプレイグラウンドとスモウルビーは出している）。

| 部分 | 値 | トークン |
|---|---|---|
| 見出し（`.backpack-header`） | 上に 0.5rem・枠 `1px solid $ui-black-transparent`・地 `$ui-white`・余白 0.25rem・文字 0.85rem `$text-primary`・中央・右上だけ角丸 `$space`・動き 0.2s | `$color-border`・`$color-surface`・`$font-size-dialog`・`$color-text` |
| 一覧（`.backpack-list`） | 右に `1px solid $ui-black-transparent`・高さ 5.5rem 以上・横にスクロール | |

## コンソールを出しているときの右の列（`japanese-right-column/`・`smalruby-console/`）

見本: [`../dncl/screenshots/0107-right-column-console-1366x768.png`](../dncl/screenshots/0107-right-column-console-1366x768.png)（同意したモックアップの案 C）

**決まり**: **コンソールを使うなら、コンソールだけ。スプライトや背景（ステージ）を使うなら、コンソールは出さない。** コンソールを出しているあいだは、どのタブ（コード・コスチューム・音・ルビー・日本語）でも、コンソールを右の列の高さいっぱいに出し、ステージとスプライト・背景の一覧の代わりにする。一覧は下の 1 行の札の後ろに隠し、札の「スプライトと背景を見る」は、コンソールを隠してステージと一覧を見せる（コンソールと一覧を同時には出さない）。日本語タブのあいだは右の列をいつもコンソールにし、`>_` のボタンをいつも出す（隠すとステージを見せ、一覧は札の後ろのまま）。

**理由**: コンソールとスプライトの一覧を同時に出すと、コンソールを読み書きしているつもりで一覧に触れ、編集の対象が黙って変わる事故（ステージを選ぶ・削除する・ドラッグする）が起きる。日本語モードは、キャラクターを動かさないターミナルのようなプログラムを書く場所（[`../dncl/design.md`](../dncl/design.md)）なので、右の列をいつもコンソールにし、出力と入力を縦に長く読めるようにする。札は「何が隠れているか」と「いつでも戻れる」ことを見せる。ステージ・スプライトとコンソールを一緒に使う形は、コンソールというより動作のログを扱う画面として別に考える。

| 部分・状態 | 値 | トークン | 理由 |
|---|---|---|---|
| 右の列の幅 | ステージの幅（小 240・中 360・大 480・狭い画面の大 408）にステージの左右の枠（1px ずつ）を足したもの。コンソールを出しても隠しても同じ幅で、旗・止める・`>_` と札が動かない。大きさのボタンの見た目はそのまま、意味を「右の列の幅」に読みかえる | `getStageDimensions` | 新しい部品を足さない。エディタの列の決め方を変えない |
| コンソール（`.console.in-column`） | 右の列の高さいっぱい（上の段と札を除く）・角丸 `$radius-medium`。上の端は左のスクリプトエリアの上の端（タブの下の端）と同じ高さ（縦の短い画面ではタブの列が 2.25rem に低くなるので、エディタのステージの見出しも、右の列に何を出していても 2.25rem に縮める。ボタン（2rem + 2px）は見出しに収まり、下の欄に隠れず、列を切りかえても上下に動かない）。地は暗い色のまま（ステージに重ねるときと同じ） | `$radius-medium` | 端末らしさ。ライト・ダークのどちらでも同じに見える。日本語タブの緑はエディタの帯だけに使う（色の意味を増やさない）。左右の欄の上の端がそろうと、すき間が目立たない |
| ［ステージにもどる］ | 右の列に出すときは出さない（ステージに重ねる全画面・プレーヤーだけ） | | `>_` と札があるので重ねない |
| `>_` のボタン | 止めるの右。緑の旗・止めると同じ 2rem の四角・角丸 0.25rem・ホバーの地 `$looks-light-transparent`。出しているあいだは「押した」の地 `$looks-transparent`。ツールチップは「コンソールを隠す / コンソールを出す」。隠しているあいだに出た行の数を札で出す | `$radius-small`・`$looks-light-transparent`・`$looks-transparent` | 旗・止めると並ぶ操作として同じ形にする。日本語タブのあいだいつも出すので、閉じて開き直せなくなることが無い |
| `>_` で隠したとき | 右の列の幅のステージを見せる。日本語タブ以外では、いつものステージと一覧に戻る | | キャラクターを動かすプログラムを日本語で試したい人の逃げ道 |
| 入力を待つとき | 日本語タブでは、隠していてもコンソールを出す。ほかのタブでは、隠していればステージの質問の欄で答える（コンソールを出していれば、コンソールで答える） | | 答えられないまま止まるのを防ぐ。ほかのタブの「聞いて待つ」はキャラクターを動かすプログラムに多く、ステージを隠すと動きが見えなくなる |
| 下の札（`.strip`） | 左の下の「バックパック」の見出し（`backpack.css` の `.backpack-header`）と同じ形: 地 `$ui-white`・枠 `1px solid $ui-black-transparent`・上の左右の角丸 `$space`・余白 0.25rem 0.625rem・上に 0.5rem・下はあけず窓の下の端に付ける・文字 0.85rem。名前は太字、「スプライトと背景を見る」は文字リンクの青（`$color-action`）と下線 | `$color-action` | 左右の下の帯が同じ高さ・同じ形で並び、札が浮いて見えない。新しい色は足さない。上流の `$motion-primary` は白に 2.9:1 で小さい文字には薄い |
| 札を押したとき | コンソールを出していれば、コンソールを隠してステージと一覧を見せる。日本語タブでコンソールを隠しているときは、その場で一覧を開き（ステージの下）、もう一度押すと閉じる（「スプライトと背景を隠す」）。コンソールを出し直すと一覧は閉じる | | コンソールと一覧を同時に出さない。選んだスプライトの日本語に切りかわり、札の名前も変わる |
| タブを移ったとき | コード・コスチューム・音のタブへ移っても、出し入れの状態はそのまま（出していれば、そのタブでもコンソールだけ）。ルビータブを開くと、いつものステージと一覧に戻る（`>_` で出せば、ルビータブでもコンソールだけ）。甲子園の作品では、`>_` で出したコンソールはルビータブでも出したまま（下の「甲子園の練習ゲームの右の列」） | | 人が隠したもの・出したものを勝手に変えない |
| スマホ（MobileGui） | 札は出さない（MobileSpritePanel が同じ役割）。`>_` は再生の画面（全画面）でだけ出す。右の列のほかの形はここでは扱わない（別に決める） | | 編集中の右の列は幅 0 で、画面の外に描かれていた |

## Studuino モードの右の列（`studuino-right-column/`）

同意したモックアップ: https://claude.ai/artifact/D5bAWoz3BLtctsNbRkBtps（置き方 = 右の列いっぱい・並べ方 = 1 列・札 = 出す）

**決まり**: **Studuino モードでは、右の列を練習用の基板にする。** プログラムは Studuino で動くので、ステージとスプライトの代わりに、練習用の基板を右の列の高さいっぱいに出す（上の「コンソールを出しているときの右の列」と同じ置き方）。スプライトと背景の一覧は下の 1 行の札の後ろに隠し、札の「スプライトと背景を見る」で、基板の代わりにステージと一覧を見せる。そのあいだは札が「練習用の基板にもどす」になる。基板とステージ・一覧を同時には出さない。

**理由**: コードエリアの右上に重ねた小さいパネル（幅 224px）は、ブロックを隠し、文が詰まった。右の列ならステージの幅が取れ、コードエリアもふさがない。コンソールと同じ形にすると、新しい置き方を覚えなくてよい。コスチューム・音・ステージのスプライトを見たい人のために、札で戻れるようにする。

| 部分・状態 | 値 | トークン | 理由 |
|---|---|---|---|
| 右の列の幅 | 列の幅いっぱい。少なくともステージの幅（小 240・中 360・大 480）にステージの左右の枠を足したもの（コンソールと同じ） | `getStageDimensions`（最小の幅） | 基板を出しても隠しても、旗・止める・書きこみのボタンが動かない。小さいステージでは列がステージより広いので、ステージの幅にすると右に空きができる |
| 基板（`.column-panel`） | 右の列の高さいっぱい（札を除く）。上の端は左のスクリプトエリアの上の端と同じ高さ（コンソールと同じ）。白い欄の形: 地 `$color-surface`・枠 `1px solid $color-border`・角丸 `$radius-medium`。本文だけがスクロールする | `$color-surface`・`$color-border`・`$radius-medium` | 「独自の画面で使う形」の白い欄。部品が多くても見出しと下の一言が見える |
| 見出し | 「練習用の基板」（0.8125rem 太字）と、その下に「旗を押すと、この基板で試せます」（`$font-size-small`・`$color-text-muted`）。地は薄い緑 `$color-success-background`、下に枠の線 | `$color-success-background` | Studuino モードの札・書きこみのボタンと同じ緑の系統。緑の地に白い文字は小さい文字に薄いので、薄い緑の地に本文の色 |
| 並べ方 | 1 列。センサー（入力）の段の下に、仕事を行う部分（出力）の段。どのステージの大きさでも同じ | | 人間の答え（「1 列がよい」）。小さいステージでも同じ形で、目の動きが上から下の 1 本 |
| 下の一言 | 「Studuino に書きこむと、本物の基板で動きます。」（`$font-size-small`・`$color-text-muted`・上に枠の線） | | 試すことと書きこむことの違いを、基板の上で伝える |
| 下の札 | コンソールの札（`.strip`）と同じ形。「〈名前〉・ステージは隠れています。」+ 文字リンク「スプライトと背景を見る」。ステージを編集しているときは「ステージは隠れています。」。ステージと一覧を見せているあいだは「ステージとスプライトを出しています。」+「練習用の基板にもどす」 | `$color-action` ほか（コンソールの札と同じ） | 新しい部品を足さない。何が隠れているかと、いつでも戻れることを見せる |
| ［押す］ | 文字を変えず、色（拡張機能の緑の地・白い文字）と凹み（内側の影）で押したことを示す（`aria-pressed`。#3102 の形） | | 行の幅が変わらず、押しているあいだに文が動かない |
| タブを移ったとき | どのタブ（コード・コスチューム・音・ルビー）でも基板を出す。札で見せたステージと一覧は、タブを移ってもそのまま。日本語タブは Studuino モードと重ねない（見張りがコードタブへ移す）ので、日本語の誤りで残ったときも日本語タブの右の列のまま | | 人が出したものを勝手に変えない。日本語タブの右の列は子を札の後ろに隠すので、基板を出すと空の列になる |
| コンソール・全画面・プレーヤー | コンソールを出していればコンソールだけ（Studuino モードのパレットはコンソールを隠すので、ふつうは出ない）。全画面・プレーヤーでは、いつものステージ | | コンソールの決まりと同じ優先 |
| スマホ（MobileGui） | 扱わない（基板を置かない。これまでと同じ） | | 書きこみも MobileGui には出さない |

## 甲子園の練習ゲームの右の列

同意したモックアップ: https://claude.ai/artifact/2RCNL9vu4LGV6YwZ2pFogk（もどす所 = 旗の横のボタン・並べ方 = 縦・ステージを見ているときの旗 = 練習ゲームを出す・浮かぶパネル = なくす）。このうち「ステージを見ているときの旗」は、あとの人間の答えで「緑の旗では右の列を変えない」に変わった（下の表の「緑の旗・「ゲームサーバへ接続する」」が正）。

**決まり**: **スモウルビー甲子園の拡張機能を入れたら、右の列を練習ゲームにする。** ステージとスプライトの代わりに、練習ゲーム（盤面・点数・ログ）を右の列の高さいっぱいに出す（上の「Studuino モードの右の列」と同じ置き方）。
- コンソールは自動では出さない。`>_` で出せる。コンソールを閉じると、出す前の右の列（練習ゲームか、札で見せたステージ）に戻る。
- 札の「スプライトと背景を見る」でステージと一覧を見せると、練習ゲームは隠れる。旗の横の練習ゲームのボタン（`>_` と同じ形）で、また出る。
- **人が閉じたものは、人が出すまで出し直さない。** 練習ゲーム・コンソールの出し入れは、人の操作（練習ゲームのボタン・メニュー・札・`>_`）だけで変わり、タブを移る・作品を読み込む・緑の旗で動かすなどのきっかけでは変えない。
- 練習ゲームとステージ・一覧を同時には出さない。
- コードエリアやステージの上に重ねて出さない。

**理由**: コードエリアやステージの上に重ねると、ブロックやステージを隠す。甲子園のプログラムはキャラクターを動かさず、ゲームサーバ（練習ではゲームの見本）と話すので、ステージより練習ゲームを見る時間が長い。コンソール・Studuino モードと同じ形にすると、新しい置き方を覚えなくてよい。もどす所は、旗・止める・`>_` と並ぶボタンだけにした（人間の答え）。ステージを見ているときは、一覧をいつもどおりにして札を出さないので、ステージを使う人の画面がふだんと変わらない。

| 部分・状態 | 値 | トークン | 理由 |
|---|---|---|---|
| 右の列の幅と見出しの高さ | 列の幅いっぱい。少なくともステージの幅（小 240・中 360・大 480）にステージの左右の枠を足したもの（Studuino の基板と同じ）。練習ゲームの中身と下の札の文は列を広げない（`contain: inline-size`。札の名前は「…」で切り、`title` で名前の全体を出す）。ステージの見出しの高さは、ステージ・練習ゲーム・コンソールのどれを出していても同じ（縦の短い画面ではいつも 2.25rem） | `getStageDimensions`（最小の幅） | 練習ゲームを出しても隠しても、旗・止める・`>_`・練習ゲームのボタンが横にも縦にも動かない |
| 練習ゲームの欄 | 右の列の高さいっぱい（札を除く）。上の端は左のスクリプトエリアの上の端と同じ高さ。白い欄の形: 地 `$color-surface`・枠 `1px solid $color-border`・角丸 `$radius-medium` | `$color-surface`・`$color-border`・`$radius-medium` | Studuino の基板と同じ「独自の画面で使う形」の白い欄 |
| 見出し | 「練習ゲーム」（0.8125rem 太字）と、右に状態の小さい札（まだ始めていません・対戦中・ゴール！・止めました）。地は薄い緑 `$color-success-background`、下に枠の線 | `$color-success-background` | Studuino の基板の見出しと同じ形。状態は文字で出し、色だけに頼らない |
| 並べ方 | 縦: 盤面 → 点数（ターン・自分と相手の点数）→ ログ。盤面は欄の幅に合わせ、ログが残りの高さを使ってスクロールする。どのステージの大きさでも同じ。ただし列が低いとき（授業の PC の 1300×600 など）は、点数とログ（少なくとも 3rem）が列に収まるところまで盤面を縮める（`boardTileSize`） | | 人間の答え（「縦」）。目の動きが上から下の 1 本。小さいステージでは盤面のマスが小さくなる（240px で 1 マス 14px ほど）が、縦横比は 1:1 のまま |
| 盤面・点数・ログの中身 | マップチップの画像・自分と相手の色・未探索のマスを暗くする・「すべて / じぶん」の切りかえ・ルールのエラーを赤で出すログ | `$motion-primary`・`$error-primary` ほか | |
| ログを広げる | 盤面のすぐ下の点数の行の右、「すべて / じぶん」の右にスイッチ「広いログ」（[`components/buttons.md`](components/buttons.md) の「スイッチ」・`role="switch"`・`aria-checked`。高さは点数の行に合わせて 1.5rem）。ツールチップは「ON にすると、ログの欄を縦に広げます」。ON のあいだ「じぶん」「あいて」の欄を隠し、ログがその分だけ縦に伸びる。盤面の大きさは変えない（`boardTileSize` に渡す盤面の下の高さ `rest` には、隠した欄の最後の高さを入れたままにする）。広げたかどうかは練習ゲームの部品の中だけに持ち、Redux・ブラウザには残さない | `$looks-secondary`・`$text-primary-transparent`（スイッチと同じ） | 授業の PC（1300×600）ではログが 2 行ほどしか見えない。ポップアップのころの「Expand」と同じ広げ方（同意したモックアップ: https://claude.ai/artifact/PNU9W3ByLadcQX3Sdoemn2 の案 A）。見た目だけを変える 1 つの ON / OFF なのでスイッチ。ログの見出しの横に置くと、欄を隠したときに見出しごと上へ動いてスイッチがぴょこぴょこするので、動かない点数の行に置く。盤面の大きさも変えないので、ON / OFF でスイッチ・盤面・点数の行が動かない |
| ログの送り方 | 対戦中は新しい行が見えるように送る。ゲームが終わったときに足された行（ゴールしました・ゲームは終わりました）までは送り、そのあとは送らない。タブを移って欄が出し直されたときは、いちばん下（新しい行）を見せる。**エラーで AI が止まったとき**は、いちばん下ではなく、止めたエラーの行の初めを欄のいちばん上に見せる（出し直されたときと、「広いログ」などで欄の高さが変わったときも同じ。自分でスクロールしたあとは、高さが変わっても引き戻さない） | | 結果はログの最後にある。終わったあとに読んでいる途中で引き戻さない。エラーの行は「何がいけないか」から始まり、欄の高さより長いことが多いので、いちばん下へ送ると肝心の初めが隠れる |
| 始める前 | 盤面の代わりに「緑の旗を押すと、練習ゲームが始まります。（「ゲームサーバへ接続する」のブロックから動きます）」 | | 何をすれば始まるかを、その場で伝える |
| 本番との違い | 欄のいちばん下に、文字リンク「練習ゲームと本番の違いを見る」（右寄せ・`$color-action` の色・下線・上に枠の線）。押すと共有のモーダルで違いの一覧を開く。一覧はグループに分けて見せる（再現しないこと・本番では止まることがある書き方・結果が違うもの・練習ゲームだけが止まる書き方・ブロックと本番で値が違うもの）。一覧の文は画面の翻訳のファイルに置き、`docs/extension-koshien/README.md` の表と同じかをテストで確かめる | `$color-action` | 人間の答え（置き場 = 欄の下のリンク）。盤面・点数・ログの操作と混ざらず、いつでも同じ場所にある。グループに分けると、自分の書き方がどれに当たるかを探しやすい |
| 練習ゲームのボタン | `>_` の右。緑の旗・止める・`>_` と同じ 2rem の四角・角丸 0.25rem・ホバーの地 `$looks-light-transparent`。出しているあいだは「押した」の地 `$looks-transparent`。ツールチップは「練習ゲームを出しています / 練習ゲームを出す」。絵は盤面のマス目 | `$radius-small`・`$looks-light-transparent`・`$looks-transparent` | `>_` と同じ形にして、旗・止めると並ぶ操作にする。甲子園の拡張機能を入れているあいだだけ出す |
| 下の札 | 練習ゲームを出しているあいだだけ。コンソールの札（`.strip`）と同じ形で「〈名前〉・ステージは隠れています。」+ 文字リンク「スプライトと背景を見る」。文は「…」で省略せず、収まらないときは 2 行まで折り返す（3 行にはならない。列が狭いステージの中・小のほか、大でも長い名前では 2 行になる）。リンクは 1 行のまま右に置く。文がリンクの横に 10rem を取れないとき（ステージの小。リンクの長いひらがな・英語では中でも）は、リンクを文の下の行に回して（右寄せのまま）、文に列の幅を使わせる。そのため、とても長い名前でも文は 2 行に収まる。リンクを下の行に回すかどうかは文の長さでなく列の幅で決まるので、小と、ひらがな・英語の中では、文が 1 行のとき（短い名前や、ステージを編集しているときの「ステージは隠れています。」だけの文）でもリンクは下の行に回る。とても長い名前は名前だけを「…」で省略し、名前の長さで列を広げない（`koshien-right-column.css`） | `$color-action` ほか（コンソールの札と同じ） | 何が隠れているかを見せる。「ステージは隠れています」が読めないと、スプライトが見えない理由が伝わらないので、コンソールの札（1 行で省略）と違って折り返す。リンクを文の横に置いたままだと、小ではリンクが列の幅の 6 割ほどを取り、文が 4 行に折れて「隠れていま／す。」と読みにくかった。ステージを見ているあいだは札を出さず、一覧はステージの下にいつもどおり出す（もどすのは練習ゲームのボタン） |
| `>_` を押したとき | コンソールだけを出す（練習ゲームは隠れる）。もう一度押してコンソールを閉じると、出す前の形（練習ゲームか、札で見せたステージ）に戻る。閉じたコンソールは、人が `>_` で出すまで日本語タブでも出さない | | コンソールの決まり（コンソールを使うならコンソールだけ）と同じ。練習ゲームを閉じてステージを見ていた人に、`>_` を閉じただけで練習ゲームを出し直さない（人間の答え） |
| コンソールの札の「スプライトと背景を見る」 | コンソールを閉じて、ステージと一覧を出す（練習ゲームは出さない）。旗の横のボタンは「練習ゲームを出す」になる。コンソールは人が閉じたものとして、日本語タブでも出さない | | 札は「スプライトと背景を見る」と言っているので、押したら一覧が出る。練習ゲームに戻すのは旗の横のボタンとメニュー |
| 緑の旗・「ゲームサーバへ接続する」 | 右の列は変えない。ステージを見ているときは、ステージのまま動かす | | 人が閉じた練習ゲームを、動かしただけで出し直さない（人間の答え。以前は旗で練習ゲームを出していた） |
| メニュー | 「スモウルビー甲子園」のメニューの「練習ゲームを出す」で、右の列に練習ゲームを出す | | ボタンを見落としても戻れる |
| タブを移ったとき | どのタブ（コード・コスチューム・音・ルビー）でも練習ゲームを出す。札で見せたステージと一覧も、`>_` で出したコンソールも、タブを移ってもそのまま（ルビーのタブでも閉じない）。日本語タブを開くと、初めは右の列をコンソールにする（人が `>_`・札・練習ゲームのボタンでコンソールを閉じたあとは、人が出すまでコンソールにしない）。日本語タブでも練習ゲームのボタンとメニューを出し、押すとコードのタブと同じ形の練習ゲーム（下の札・`>_`・「スプライトと背景を見る」の決まりも同じ）になる。スプライトや背景を選び直しても、コンソールに戻さない。練習ゲーム・札で見せたステージのあいだは、日本語タブの札（「〈名前〉のプログラム」）を出さず、甲子園の列にゆずる。日本語タブを離れると、日本語タブが出したコンソールを隠し、行く前の状態（練習ゲーム・札で見せたステージ・`>_` で出したコンソール）に戻す。日本語タブの中でボタン・`>_`・札で切りかえたときは、離れても切りかえたもののまま。日本語モードでも、日本語タブ以外ではコンソールを自動では出さない | | 人が出したものを勝手に変えない（Studuino の基板と同じ）。日本語タブのコンソールは日本語タブのためのもので、人が `>_` で開いたものではない。日本語で書いた AI の動きも、練習ゲームで確かめられるようにする（人間の判定） |
| 全画面・プレーヤー | いつものステージ。練習ゲームは出さない | | 全画面はステージを見せる所 |
| スマホ（MobileGui） | 扱わない | | 甲子園はパソコンで使う |

## 日本語にできないブロックの段（`dncl-code-tab-problem/`）

見本: [`../dncl/screenshots/0110-code-tab-problem-1280x800.png`](../dncl/screenshots/0110-code-tab-problem-1280x800.png)。同意したモックアップ: https://claude.ai/artifact/JkywKGTkUUd5m4qHxWZVta

**決まり**: **原因を作った場所で直せるように、知らない画面へ連れていかない。** コードタブから日本語タブへ移るとき、日本語にできないブロックがあれば、コードタブに留める（日本語タブにもルビータブにも移らない）。コードタブの通知の帯（お知らせ）はそのまま残し、**その下にもう 1 段**、注意の色の段を出す。段は、見出し（⚠）・何がいけないか・直し方を、命令の名前ではなく**ブロックの名前**で言う。原因のブロックへスクリプトエリアを動かし、**黄色く光らせる**。いくつもあるときは、見出しに「N こあります（i / N）」を出し、「次へ」で次のブロックへ移って光らせる。

**理由**: ブロックを置いたのはコードタブなのに、ルビータブへ連れていかれると、生徒は何をしていいか分からない。`console` のような、生徒が見たことのない命令の名前では、何を直せばよいか分からない。ブロックは置いた場所で、見えている名前で直してもらう。いまの帯（日本語で書いていること）は変えず、その下に足すので、帯の意味が増えない。光らせる色は、走っているスクリプトを光らせる scratch-blocks の黄色の光（`glowStack`）を使い、上流のファイルを変えない。

| 部分・状態 | 値 | トークン | 理由 |
|---|---|---|---|
| 置き場所 | 通知の帯（`dncl-mode-notice`）の下に続けて出す（右上の同じ箱 `.stack` の中）。帯が出ていないとき（まだ日本語で書いていない作品）は段だけを右上に出す。箱の幅は 32rem まで。狭い画面（iPad の縦向き）では、左端がカテゴリの一覧（62px）の右 8px に来る幅まで（`calc(100% - 70px)`）。入りきらない文は折り返す。重なりの順は `z-index: 35`（パレットのスクロールバー 30 の上・カテゴリの一覧 40 の下） | | カテゴリの一覧は箱より上に重なるので、下に入ると文の頭が読めない。スクロールバーより下だと、文の途中が隠れる |
| 段（`.problem`） | 地 `$color-warning-background`・枠（下と左）`1px solid $color-warning`・左下の角丸 `$radius-medium`・余白 `$space-small $space-medium $space-small 0.75rem`・文字 `$font-size-small` の `$color-text`。帯の下に続くときは、帯の左下の角丸を 0 にする | `$color-warning-background`・`$color-warning`・`$radius-medium`・`$font-size-small` | アラートの「注意」の色の組（[`components/alerts.md`](components/alerts.md)）。お知らせ（帯）と注意（段）で意味を分ける |
| 見出し | `⚠` + 「日本語にできないブロックがあります」。いくつもあるときは「日本語にできないブロックが N こあります（i / N）」。太字 | `$font-weight-bold` | 何が起きたかを 1 行で |
| 文 | 何がいけないか + 直し方（例:「「入力する」のブロックが、それだけで置かれています。「(変数) を (入力する) にする」のように、変数に入れて使ってください。使わないなら消してください。」）。ブロックが分からないときは、日本語タブの誤りの文をそのまま出す | | 直し方まで書く（モックアップで「直し方まで」に決まった） |
| 「次へ」 | 小さい副ボタン（帯の「すべてのブロックを使う」と同じ形）。2 つ以上のときだけ出す。ホバーの枠は `$color-warning` | `$color-surface`・`$color-border`・`$radius-small` | 新しい部品を足さない |
| ブロックの示し方 | `workspace.centerOnBlock` でブロックを真ん中へ動かし、`glowStack` で黄色く光らせる。「次へ」で前のブロックの光を消す。コードタブを離れると光を消す | | 選ぶ（青い枠）より目立ち、走っているときの光と同じ見た目なので新しい色を足さない |
| 消えるとき | 原因のブロックを消す・ほかのスプライトを選ぶ・もう一度日本語タブかルビータブを開く | | 直したら段が消えることで、直せたと分かる |

## 日本語タブのトレースと実行回数（実行回数の札・スイッチ・トレース表・予想の段まで作った形）

同意したモックアップ: https://claude.ai/artifact/FiWPD39TCNGyjUG9UnMesG（見比べのキャンバス: https://claude.ai/artifact/MDqs7rXfGzkB7HVyALG7dR）。
振る舞い（表に行を足すとき・列の並び・数え方・予想の流れ）は [`../dncl/design.md`](../dncl/design.md) の「8. トレースと実行回数」。ここは見た目の値だけを書く。

**決まり**: **行番号と一緒に指して読めるように、エディタの行と表の行を縦に並べる。** トレースはエディタの下に出し、右の列はコンソールのまま変えない（上の「コンソールを出しているときの右の列」）。
ちがいはオレンジで示し、赤は使わない。新しい色は、表の見出しと「合った」の日本語タブの緑の淡い色、実行しているいまの行の地（黄色）、表の行を押して光らせた行の地（紙の色の濃い色）、表の回・行番号の文字の灰色、ちがった欄の「実際: 20」の文字の色だけにする（下の表でトークンの欄が空の値）。
実装のときに `css/smalruby-tokens.css` にトークンとして足し、[`tokens.md`](tokens.md) に載せる（ダークの値も）。

**理由**: 表と行番号が縦に並ぶと、「(07) の行で goukei が変わった」を目で追える。右の列にトレースを入れると、コンソールと切りかえることになり、出力と表を一緒に見られない。
赤は「まちがい」を強く感じさせ、はじめての人の手が止まる。予想とのちがいは直すきっかけなので、注意の色（オレンジ）にする。

| 部分・状態 | 値 | トークン | 理由 |
|---|---|---|---|
| 出し入れ | ツールバーのスイッチ「実行回数とトレース」（「行番号と罫線」の右）。ツールチップは「実行した回数を行番号の横に、変数の値の変化を表に出す」。札は読むモードのときだけ出し、トレースの欄は書くモードでも出したまま（エディタの高さを変えない。振る舞いは [`../dncl/design.md`](../dncl/design.md) の「出し入れ」） | `.switch` | 1 つのものの表示 / 非表示なのでスイッチ（[`components/buttons.md`](components/buttons.md) の「スイッチ」） |
| 置き場 | 左の列の中、エディタの下。境目は `1px solid $ui-black-transparent`。地は `$ui-white` | `$color-border`・`$color-surface` | 行番号と表の行を縦に並べて見られる |
| 実行回数の札 | 行番号の右（Monaco の行の装飾の欄。スイッチを入れているあいだは `lineDecorationsWidth` を 40px にして空けておく）。太字 11px・行の高さ 16px・最小の幅 30px・中央寄せ・角丸 8px・地 `$looks-light-transparent`・文字 `$looks-secondary`（ダークは `#c7b3f2`）。実行する前は空。0 回の札は不透明度 0.35 | `$looks-light-transparent`・`$looks-secondary` | 「(05) は何回」と行番号と一緒に言える。罫線と文字の位置が動かない（数を行の右の端に出す・地の濃さで出す、の案より読みやすかった） |
| 実行しているいまの行 | 行の地 `#fff1c2`（ダークは `#4a3f18`）。エディタの行の装飾 `dncl-step-current`。実行しているあいだプログラム全体にかかる薄い紫（`executing-line`）より前に出す（装飾の `zIndex: 1`。CSS の `z-index` だと文字の上に出て文字が隠れる） | `$color-trace-current` | 1 行ずつ進めたとき、表に増えた行と対で見る |
| 表の行を押して光らせた行 | 行の地 `#f3ecd9`（紙の色を少し濃く。ダークは `#353026`）+ 左の端に 3px の `$looks-secondary` の線。表の側の行も同じ地 | `$color-trace-pick` | 紙の色の上で、いまの行（黄色）と見分けられる |
| 「1 行進める」 | ツールバーの ▶（実行）の右。▶ と同じ高さ 32px のボタン「⤵ 1 行進める」。ボタンは枠 `1px solid $ui-black-transparent`・角丸 `$form-radius`・文字 0.75rem の太字。止まっているあいだは、エディタの下（トレースの欄の上）に「いま (05) を実行したところ（n 歩め）」と「1 行進める」「最後まで」の段（文字 13px・ボタンはトレースの欄の二番目のボタンの形・下に `1px solid $color-border`）。段の高さはトレースの欄（左の列の 38%）の中から取り、エディタの高さと欄の下の端は動かさない。スマホの幅ではどれも 44px | | ▶ と並ぶ操作として同じ形にする |
| 4 つの段（① 予想する ② 実行する ③ 照らし合わせる ④ 直す） | トレースの欄の上に横に並べる。番号は 22px の丸（枠 2px）・文字は太字 13px。いまの段は丸の地 `$looks-secondary` と下の線 3px `$looks-secondary`。済んだ段は丸の地 `$color-language-japanese` と ✓ | `$looks-secondary`・`$color-language-japanese` | いまどこにいるかと、済んだところが一目で分かる |
| トレース表 | 等幅 13px・行の高さ 1.4・罫線 `1px solid $ui-black-transparent`・余白 3px 8px・中央寄せ。見出しは太字・地 `#e3f3ed`（ダークは `#173a30`。日本語タブの緑の淡い色）。回・行番号の列の文字は灰色（`#6f6955`。モックアップの `#9a937f` は白の上で 3:1 に届かず小さい文字に薄いので濃くした）。欄の高さは左の列の 38%（エディタとコマンド一覧はその上で終わり、ズームのボタンも上へ動く） | `$color-trace-head`・`$color-trace-muted` | 手で書く表と同じ形。見出しの緑で日本語タブのものと分かる |
| その回で変わった値 | 太字・文字 `$text-primary` | | 変化が目に入る |
| 変わらなかった値 | 不透明度 0.4 で薄く書く（空欄にしない） | | 空欄だと「値が無い」と読みちがえる。全部同じ濃さだと変化が見えない |
| プログラムを変えたあと（次に実行するまで） | 表と札を不透明度 0.5 で薄くし、表の上に「プログラムが変わりました。もう一度実行すると表が新しくなります」（文字 13px・`$text-primary`）。予想の入力欄は薄くしない | | 前の実行の値だと分かるようにする。予想で書いた値は消さない |
| 表の行のホバー | 地 `$looks-light-transparent`。押すとエディタのその行を光らせる | `$looks-light-transparent` | |
| 予想の入力欄 | 幅 5.2em・中央寄せ・枠 `1px solid $ui-black-transparent`・角丸 4px・地は紙の色・文字 16px（スマホで拡大されない大きさ）。はじめから書いておく値は罫線の色（灰色）で、入力欄にしない | `$color-japanese-paper` | |
| 合った欄 | 地 `#e3f3ed`（ダークは `#173a30`）+ ✓ | | 緑は「合った」だけに使う |
| ちがった欄 | 地 `$ui-alert-orange`・枠 2px `$data-primary`（内側）・押せる。欄の中に「実際: 20」を 11px で（文字 `#a24f00`、ダークは `#ffb366`） | `$color-warning`・`$color-warning-background` | 赤を使わない。押すと、その値を決めた行が光る |
| 「その値を決めた行」の知らせ | 表の下。左に 4px の `$data-primary` の線・地 `$ui-alert-orange`・文字 13px・右の角丸 6px。「5 回めの goukei は (07) の行で決まりました（16 → 20）。エディタで光っている行を読み直してみましょう。」 | `$color-warning`・`$color-warning-background` | 注意のアラート（[`components/alerts.md`](components/alerts.md)）と同じ色 |
| ライト・ダーク | 上の値はどちらでも見えること（ダークの値は括弧の中） | | |
| スマホ（横向き） | エディタの下ではなく、**左にエディタ、右にトレース**を並べる（半分ずつ）。トレースを出しているあいだは、**命令一覧を閉じた形で始める**（半分の幅のエディタに引き出しが重なると、プログラムの行が切れて読めない。ツールバーのスイッチで開ける。閉じたことはブラウザに覚えさせないので、PC の幅では元のまま）。並べているあいだは、**エディタの文字を 12px**（ふだんは 16px）にし、左の幅から折りたたみの印の欄（16px）を無くす（行番号と札で 76px。ふだんは 104px）。844×390 で「i を 0 から 2 まで 1 ずつ増やしながら繰り返す:」（字下げなし）が横に送らずに読める大きさで、13px では収まらない。拡大 / 縮小のボタンで選んだ大きさがあれば、そちらを使う。スイッチを切ると元に戻る。エディタの見えない入力欄は 16px のまま（スマホで拡大されない大きさ）。トレースの表の文字は 0.85 倍（11px）にし、収まらない列は欄の中で横に送る。押す所（トレースの欄のボタン・4 つの段のタブ・「予想で埋めるもの」のラジオをラベルごと・予想の入力欄・表の行・「1 行進める」）は高さ 44px（`$size-touch-target`）。ラジオの丸は 20px。予想の入力欄の文字は 16px のまま（スマホで拡大されない大きさ）。実行回数の札は押さないので小さいままでよい。条件は `use-is-narrow-screen.js` の `NARROW_SCREEN_QUERY` と同じ | `$size-touch-target` | スマホは横向きだけで使うので、下に置く高さが無い（人間の判断） |

## スモウルビーの追加

上流の値とは分けて記録する。マーカーは `=== Smalruby: ... ===`（一覧は [`../maintenance/smalruby-markers-gui.md`](../maintenance/smalruby-markers-gui.md)）。

| 追加 | 中身 | ファイル | マーカー |
|---|---|---|---|
| Ruby タブ | 4 つめのタブ。タブの並びを `.tab-list-container` で包む | `gui.jsx`・`gui.css` | `Ruby tab list container`（`gui.css`） |
| タブの右のリンク | 不具合の報告だけ。ルビー・日本語のタブのときだけ出す（`.legal-links`・`.feedback-link`: 0.65rem・`$text-primary-transparent`、ホバーで `$text-primary` と下線）。プライバシーポリシー・フィードバックは「?」のメニューに置く（[`textbook-layout.md`](textbook-layout.md)） | `gui.jsx`・`gui.css` | `legal links`（`gui.css`。不具合の報告のリンクは `bug report modal`、iPad の縦向きで消す規則は `iPad portrait legal links cleanup`） |
| 「中」のステージ | 0.75 倍（360 × 270）の大きさを足し、既定にする。大きさのボタンが 3 つになる | `layout-constants.js`・`screen-utils.js`・`stage-header.jsx`・`containers/stage-header.jsx`・`reducers/stage-size.js` | `middle stage size` |
| 「中」のときの詰めた並び | スプライトの情報を 2 段に詰める（`.compact`）。ステージの欄の見出しを出さない（`.no-header`） | `sprite-info.css`・`stage-selector.css` ほか | `compact middle sprite info`・`middle stage selector without header` |
| パレットの ◀ のボタン | ブロックのパレットを閉じる・開く。PC の画面では「便利な機能を使ってみる」が入のときだけ出す（スマホの画面ではいつも。[`textbook-layout.md`](textbook-layout.md)） | `containers/blocks.jsx` ほか | `palette-toggle initial render` ほか |
| ブロックのパレットまわりの `blocks.css` の変更 | ①ホバーの間、ブロックがフライアウトの右へはみ出して見えるようにする（`clip-path`）②カテゴリの名前の規則のクラス名を `.blocklyToolboxCategoryLabel` に変える ③`.blocks` に `position: relative` ④フライアウトのスクロールバーを左に 4px 離す（`margin-left: 4px`）⑤ホバー中のフライアウトで、スクロールバーの地にマウスを乗せたら不透明度 0.4 | `blocks.css` | ①④⑤ `show whole block shape on flyout hover`・② `v2 toolbox category label selector`・③ `palette toggle position` |
| 日本語のタブの重なり | タブの並び（`.tab-list`）を重なりの基準（`isolation: isolate`）にし、日本語のタブ（`.japanese-tab`）を `z-index: -1` にして、ルビーのタブの下に重ねる。ルビーのタブは z-index を持たないまま（上げると音のタブの上に出る）。選んだ日本語のタブは上流の `.tab.is-selected`（4）でいちばん上に出る（[`textbook-layout.md`](textbook-layout.md) の「重なりの順」） | `gui.css`・`language-tabs.css`・`gui.jsx` | `Japanese tab stacking`・`ruby tab` |
| 低い画面での圧縮 | 高さ 800px 以下で、タブの並びを 2.25rem（36px）に縮める | `gui.css` | `narrow-height vertical chrome compression` |
| iPad の縦向き | 幅 744〜1023px でエディターの列を縮められるようにし、ステージを「小」にする | `gui.css`・`gui.jsx` | `iPad portrait narrow desktop layout` ほか |
| レッスンの課題バー | メニューバーの下に 2.5rem の帯を出し、本体をその分縮める | `gui.css` | `lesson mode` |
| コンソールを出しているときの右の列 | コンソールを右の列の高さいっぱいに出し、スプライトと背景の一覧を札の後ろに隠す（上の「コンソールを出しているときの右の列」）。コンソールを出しているあいだはステージを見えなくする（どのタブでも）。`display: none` にせず、大きさを保ったまま列の外へ出して `visibility: hidden` にする（モニターは出したときに自分の大きさを測るので、大きさが 0 だとモニターの並びに入らない） | `gui.jsx`・`stage.jsx`・`stage.css`・`containers/stage.jsx` | `Japanese right column`（`gui.jsx`）・`console` |
| 日本語にできないブロックの段 | コードタブの通知の帯の下に、日本語にできないブロックと直し方を出す（上の「日本語にできないブロックの段」） | `dncl-mode-notice/`・`dncl-code-tab-problem/`・`containers/dncl-code-tab-problem.jsx` | なし（スモウルビーだけのファイル） |
| Studuino モードの右の列 | 練習用の基板を右の列の高さいっぱいに出し、ステージを隠す（上の「Studuino モードの右の列」）。ステージはコンソールと同じく大きさを保ったまま列の外へ出して `visibility: hidden` にする（`.hidden-for-console` を使う） | `gui.jsx`・`stage.jsx`・`containers/stage.jsx` | `studuino practice board in the right column` |
| 甲子園の練習ゲームの右の列 | 練習ゲームを右の列の高さいっぱいに出し、ステージを隠す（上の「甲子園の練習ゲームの右の列」）。ステージは Studuino と同じく `.hidden-for-console` で隠す。旗・止める・`>_` の右に練習ゲームのボタン（通常表示だけ） | `gui.jsx`・`stage.jsx`・`containers/stage.jsx`・`stage-header.jsx` | `koshien practice game in the right column`・`koshien practice game button` |
| Studuino モードの書きこみのボタン（`studuino-write-button/`） | 書きこんで動かすときだけ、旗・止めるの右に「Studuino に書きこむ」の押せるボタンを出す（緑の旗は練習用の基板で試すだけ）。前の札の形のまま: 地 `$ui-white`・枠 `2px solid $extensions-tertiary`・角丸 999px（丸い形）・文字 `$color-text` の `$font-size-small` 太字・行の高さ 1.25rem・余白 0 0.5rem・左に `$space-small`。ホバーとフォーカスで地を `$color-success-background`（薄い緑）にする。ステージが小さいときは縮んで文の終わりを「…」にする（全文は吹き出し）。旗の並び（`controlsGroup`）は `min-width: 0` で縮められる。狭い画面（MobileGui）には出さない。理由: 書きこむことと試すことを別のボタンに分け、書きこみは名前の付いたボタンにする。拡張機能の緑の地に白い文字は 4.1:1 で小さい太字には薄いので、緑は枠にする | `stage-header.jsx`・`mesh-status-button.css` | `studuino write button` |
| アラートの重なり順 | `$z-index-alerts` を 490 → 520 にして、アラート（`.alerts-container`）をモーダル（510）より上に出す（クラスのセッション切れを見せるため。[`tokens.md`](tokens.md) の「スモウルビーとの差」） | `css/z-index.css` | `alerts above modals so session-expired is visible` |

## 独自の画面で使う形

コードタブの上に独自の部品（メッシュの状態の窓など）を置くときは、次の形にそろえる。値は `smalruby-tokens.css` の別名で書く。別名が無いもの（`$looks-light-transparent`・`$ui-secondary` など）は上流の名前を使う。紫の地の上の白い文字は `$color-surface`（白い面の意味）ではなく `$ui-white` で書く。

- **白い欄**（スプライトの情報・ステージの欄の形）: 地 `$color-surface`・枠 `1px solid $color-border`・角丸 `$radius-medium`（画面の端につながる辺は 0）・中の余白 0.75rem か `$space-large`。
- **選ばれた欄・項目**: 枠 `$color-primary` + 輪 `0 0 0 4px $color-primary-transparent`（ステージの欄・スプライトの項目と同じ。[`components/cards.md`](components/cards.md)）。フォーカスはこれと別に `outline` で描く（[`components/README.md`](components/README.md) の「フォーカス」）。
- **小さいアイコンのボタン**（緑の旗の形）: 2rem・余白 0.375rem・角丸 `$radius-small`・ホバーの地 `$looks-light-transparent`・押している間（動いている間）の地 `$color-primary-transparent`。上流の旗・止めるにはフォーカスの書き方が無いので、[`components/README.md`](components/README.md) の「フォーカス」の形（`:focus-visible` で `outline: 2px solid $color-primary; outline-offset: 2px;`）を足す。
- **画面の上に浮かぶ小さい箱**（モニターの形）: 地 `$color-background`・枠 `1px solid $color-border`・角丸 `$radius-small`・文字 `$font-size-small`。重なり順は上流の `z-index.css` の名前を使う（ステージの上なら `$z-index-monitor` の近く、モーダル（`$z-index-modal` 510）より下）。モーダルより上に出すのはアラートだけ（スモウルビーは `$z-index-alerts` を 520 にしている）。
- ステージの大きさを決め打ちしない。スモウルビーの既定は「中」で、上流の既定は「大」。
