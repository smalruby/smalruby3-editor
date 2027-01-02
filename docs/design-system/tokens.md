# トークン

上流（Scratch）の GUI のデザイントークンの一覧と、スモウルビーの独自の画面のための別名（`smalruby-tokens.css`）・重なり順（`smalruby-z-index.css`）の一覧。

- **値の正は上流 scratch-editor tag `v13.7.2` の CSS**（`packages/scratch-gui/src/css/`）。下の値は tag から取り出したもの（`git show v13.7.2:packages/scratch-gui/src/css/<ファイル>`）。
- トークンは **PostCSS の変数**（`postcss-simple-vars`。書き方は Sass と同じ `$name`）だけ。CSS のカスタムプロパティ（`--*`）は無い。例外はブロックの色で、scratch-blocks が実行時に `--colour-*` を書き出す（[`blocks.md`](blocks.md)）。
- 「使う CSS」は、tag の `src/` の CSS のうち、そのトークンを参照するファイルの数（`src/css/` 自身は数えない）。0 は CSS からは使わず、JS の値と合わせるためだけにあるもの。

## スモウルビーとの差

上流のトークンのファイルとの差は 2 か所だけ。

| トークン | 上流 v13.7.2 | スモウルビー | マーカー | わけ |
|---|---|---|---|---|
| `$z-index-alerts` | `490` | `520` | あり（`=== Smalruby: alerts above modals so session-expired is visible ===`） | クラスのセッション切れのアラートを、モーダルより上に出す |
| `$ui-red` | （無い） | `hsla(0, 100%, 50%, 1)`（`#FF0000`） | あり（`microbitMore firmware update`） | microbitMore のファームウェア更新の UI（`connection-modal.css`）が 1 か所使う |

## 色（`colors.css`・上流 41 個）

値の正は `hsla(...)`。16 進は `hsla(...)` から計算した値（ブラウザが描く色で、撮影スクリプトの実測と同じ）。不透明度が 1 でないものは、16 進の色をその不透明度で重ねる。

上流の `colors.css` のコメントにも 16 進が書いてあるが、6 つ（`$ui-primary`・`$ui-orange`・`$ui-alert-orange`・`$motion-primary`・`$looks-secondary-dark`・`$control-primary`）は計算と 1 ずれる（丸め方の違い）。この表は計算の値にそろえ、ずれるものはコメントの値を「メモ」に書いた。ほかの文書の 16 進も計算の値で書く（ブロックの色は JS に 16 進で書かれた値なので、そのまま写す。[`blocks.md`](blocks.md)）。

| トークン | 値 | 16 進 | 使う CSS | メモ |
|---|---|---|---|---|
| `$ui-primary` | `hsla(215, 100%, 95%, 1)` | `#E6F0FF` | 7 | 画面の地の淡い青（コメントは `#E5F0FF`） |
| `$ui-secondary` | `hsla(215, 75%, 95%, 1)` | `#E9F1FC` | 3 | フルスクリーンのモーダルの地 |
| `$ui-tertiary` | `hsla(215, 50%, 90%, 1)` | `#D9E3F2` | 3 | |
| `$ui-modal-overlay` | `hsla(215, 100%, 65%, 0.9)` | `#4D97FF` × 0.9 | 4 | モーダルの後ろ |
| `$ui-alert-overlay` | `hsla(215, 100%, 65%, 0.4)` | `#4D97FF` × 0.4 | 1 | |
| `$ui-white` | `hsla(0, 100%, 100%, 1)` | `#FFFFFF` | 36 | |
| `$ui-white-dim` | `hsla(0, 100%, 100%, 0.75)` | `#FFFFFF` × 0.75 | 2 | |
| `$ui-white-transparent` | `hsla(0, 100%, 100%, 0.25)` | `#FFFFFF` × 0.25 | 7 | |
| `$ui-transparent` | `hsla(0, 100%, 100%, 0)` | `#FFFFFF` × 0 | 1 | 透明 |
| `$ui-black-transparent` | `hsla(0, 0%, 0%, 0.15)` | `#000000` × 0.15 | 36 | 枠線・区切り線 |
| `$ui-black-transparent-10` | `hsla(0, 0%, 0%, 0.10)` | `#000000` × 0.1 | 2 | |
| `$ui-green` | `hsla(163, 85%, 35%, 1)` | `#0DA57A` | 1 | |
| `$ui-green-2` | `hsla(163, 85%, 40%, 1)` | `#0FBD8C` | 1 | |
| `$ui-orange` | `hsla(37, 96%, 55%, 1)` | `#FAA61E` | 1 | コメントは `#FAA51D` |
| `$ui-alert-orange` | `hsla(32, 100%, 94%, 1)` | `#FFF1E0` | 1 | 注意のアラートの地（コメントは `#FFF0DF`） |
| `$text-primary` | `hsla(225, 15%, 40%, 1)` | `#575E75` | 20 | 本文の文字 |
| `$text-primary-transparent` | `hsla(225, 15%, 40%, 0.75)` | `#575E75` × 0.75 | 3 | |
| `$motion-primary` | `hsla(215, 100%, 65%, 1)` | `#4D97FF` | 6 | コメントは `#4C97FF`（ブロックの動きの色 `#4C97FF` とも 1 ずれる） |
| `$motion-tertiary` | `hsla(215, 60%, 50%, 1)` | `#3373CC` | 0 | |
| `$looks-secondary` | `hsla(260, 60%, 60%, 1)` | `#855CD6` | 38 | 主の色（メニューバー・主ボタン・選ばれた状態） |
| `$looks-transparent` | `hsla(260, 60%, 60%, 0.35)` | `#855CD6` × 0.35 | 18 | フォーカスの輪・ホバーの枠 |
| `$looks-light-transparent` | `hsla(260, 60%, 60%, 0.15)` | `#855CD6` × 0.15 | 6 | |
| `$looks-secondary-dark` | `hsla(260, 42%, 51%, 1)` | `#714EB7` | 1 | コメントは `#714EB6` |
| `$red-primary` | `hsla(20, 100%, 55%, 1)` | `#FF661A` | 3 | |
| `$red-tertiary` | `hsla(20, 100%, 45%, 1)` | `#E64D00` | 2 | |
| `$sound-primary` | `hsla(300, 53%, 60%, 1)` | `#CF63CF` | 1 | |
| `$sound-tertiary` | `hsla(300, 48%, 50%, 1)` | `#BD42BD` | 1 | |
| `$control-primary` | `hsla(38, 100%, 55%, 1)` | `#FFAB1A` | 2 | コメントは `#FFAB19` |
| `$data-primary` | `hsla(30, 100%, 55%, 1)` | `#FF8C1A` | 7 | 注意のアラートの枠 |
| `$pen-primary` | `hsla(163, 85%, 40%, 1)` | `#0FBD8C` | 3 | |
| `$pen-transparent` | `hsla(163, 85%, 40%, 0.25)` | `#0FBD8C` × 0.25 | 1 | |
| `$pen-tertiary` | `hsla(163, 86%, 30%, 1)` | `#0B8E69` | 1 | |
| `$error-primary` | `hsla(30, 100%, 55%, 1)` | `#FF8C1A` | 3 | |
| `$error-light` | `hsla(30, 100%, 70%, 1)` | `#FFB366` | 1 | |
| `$error-transparent` | `hsla(30, 100%, 55%, 0.25)` | `#FF8C1A` × 0.25 | 2 | |
| `$extensions-primary` | `hsla(163, 85%, 40%, 1)` | `#0FBD8C` | 4 | |
| `$extensions-tertiary` | `hsla(163, 85%, 30%, 1)` | `#0B8E69` | 2 | 成功のアラートの枠 |
| `$extensions-transparent` | `hsla(163, 85%, 40%, 0.35)` | `#0FBD8C` × 0.35 | 2 | |
| `$extensions-light` | `hsla(163, 57%, 85%, 1)` | `#C3EFE2`（計算） | 1 | 成功のアラートの地 |
| `$membership-blue` | `hsla(215, 60%, 46%, 1)` | `#2F6ABC` | 1 | |
| `$drop-highlight` | `hsla(215, 100%, 77%, 1)` | `#8ABBFF`（計算） | 4 | ドロップ先の強調 |

## 大きさ（`units.css`・17 個）

| トークン | 値 | 使う CSS | メモ |
|---|---|---|---|
| `$space` | `0.5rem` | 25 | 余白の基本 |
| `$sprites-per-row` | `5` | 1 | |
| `$menu-bar-height` | `3rem` | 4 | メニューバーの高さ（48px） |
| `$sprite-info-height` | `6rem` | 1 | |
| `$stage-menu-height` | `2.75rem` | 4 | |
| `$library-header-height` | `3.125rem` | 2 | |
| `$library-filter-bar-height` | `2.5rem` | 3 | |
| `$stage-standard-border-width` | `0.0625rem` | 2 | |
| `$stage-full-screen-border-width` | `0.1875rem` | 1 | |
| `$stage-full-screen-stage-padding` | `0.1875rem` | 1 | |
| `$form-radius` | `calc($space / 2)`（= `0.25rem`） | 9 | 入力欄・ボタンの角丸 |
| `$full-size` | `1095px` | 0 | `layout-constants.js` と合わせる |
| `$full-size-paint` | `1249px` | 1 | `layout-constants.js` と合わせる |
| `$menu-bar-standard-font-size` | `0.75rem` | 2 | |
| `$menu-bar-large-font-size` | `0.875rem` | 1 | |
| `$menu-bar-button-size` | `2rem` | 2 | |
| `$menu-bar-item-max-width` | `12rem` | 2 | |

## 文字（`typography.css`）

変数は無く、要素の規則が 3 つだけ。

| 対象 | 値 |
|---|---|
| `body` の `font-family` | `"Helvetica Neue", Helvetica, Arial, sans-serif` |
| `h2` | `font-size: 1.5rem`・`font-weight: bold` |
| `p` | `font-size: 1rem`・`line-height: 1.5em` |

## 重なり順（z-index）

画面全体の重なり（global stack）の順。値の正は 2 つのファイル。

- 上流の層: `packages/scratch-gui/src/css/z-index.css`（上流のまま。変えない）。
- スモウルビーの層: `packages/scratch-gui/src/css/smalruby-z-index.css`（上流のファイルを読み込み、意味の名前で足す）。
  `smalruby-tokens.css` がこのファイルを読み込むので、独自の画面は `smalruby-tokens.css` を読み込めば両方を使える。

`postcss-simple-vars` は足し算ができないので、トークンの値は数で書き、同じ層は別名（`$z-index-menu-bar-balloon: $z-index-loader;`）で表す。
層の上下の約束は、値の差ではなく下の表と unit テスト（`packages/scratch-gui/test/unit/css/smalruby-z-index.test.js`）で守る。

### 決まり

- **画面全体の重なりに関わる値は、必ずトークンで書く。** Smalruby のファイル（`.prettierignore` のホワイトリストの CSS）と、
  上流のファイルの Smalruby のマーカーの中で、3 桁以上の z-index を数で書く（`$z-index-xxx: 9000;` のように変数へ数で入れるのも同じ）と、検査（`packages/scratch-gui/scripts/check-z-index.mjs`。scratch-gui の `npm run lint:z-index`・
  `bin/lint-changed`・CI の lint）が落ちる。部品の中だけの重なり（2 桁までの小さな値で、その部品の中の並びだけを決めるもの）は直書きでよい。
- **新しい層は、下の表と `smalruby-z-index.css` のトークンを同じ PR で足す。** 層の順の約束を足したら、unit テストの並びにも足す。
- **モーダルや幕の重なりを上げるときは、その上に出るもの（Google Picker・アラート・トースト）を表で確かめる。**
  スマホのモーダルの幕を 10000 に上げたとき、Google Picker（既定でおよそ 1001）がその下に隠れてフォルダを選べなくなった。
- 上流のファイルの元の直書き（`debug-modal.css` の 510・`oldtimey-mode.css` の 500）はそのままにする。上流のファイルに Smalruby が
  足した行は、マーカーの中でトークンを使う。

### PC の画面の層（下から上）

PC・iPad の画面（デスクトップの GUI）。上流の層のあいだに、レッスン・クラス管理などの層が入る。

| トークン | 値 | 何を出すか | なぜその順か |
|---|---|---|---|
| （ツールボックス）〜 `$z-index-stage-question` | `40`〜`49` | ブロックの画面・ステージの部品 | 上流の層（下の「上流の層」） |
| `$z-index-lesson-quiz-shield` | `459` | レッスンのクイズのあいだの受け皿 | 下の画面を押せなくし、上のヒント・課題バーは押せるようにする |
| `$z-index-lesson-hint-minimized` | `460` | 小さくしたヒントの札・「ヒントを見てみよう」 | 受け皿の上、課題バーの全文の下（全文を隠さない） |
| `$z-index-lesson-task-bar-over-quiz` | `460`（`$z-index-lesson-hint-minimized` の別名） | レッスンのクイズのあいだの課題バー | 受け皿の上（「ヒント」「レッスンをおえる」などを押せるように） |
| `$z-index-lesson-task-bar-pinned` | `470` | 課題バーの全文のパネル（開いたまま） | 小さくしたヒントの札の上 |
| `$z-index-lesson-readiness-check` | `471` | じゅんびチェックのパネル | 課題バーの全文の上、ツールバーの開くメニューの下（問いを出したままメニューを開いても、項目が隠れない） |
| `$z-index-ruby-toolbar-popup` | `479` | Ruby タブ・日本語タブのツールバーの開くメニュー（スプライトの候補・`⋯`） | エディタ（Monaco）と、開いたままの課題バーの全文・じゅんびチェックのパネルの上（出したままキーボードでメニューを開いても、項目が隠れない）。「できた！」の下 |
| `$z-index-card` | `480` | チュートリアルのカード・「できた！」など（上流） | |
| `$z-index-tooltip-overlay` | `481` | 吹き出しの幕（上流） | |
| `$z-index-floating-panel` | `485` | 動かせるパネルの幕（先生のパネル・アクティビティ図） | メニューバーのメニューとモーダルの下。マウスの操作は後ろへ通す |
| `$z-index-lesson-part-names` | `489` | 部分の名前の札の幕 | 吹き出しを読みながら操作するので、吹き出しと課題バーの下 |
| `$z-index-lesson-task-bar-pinned-over-names` | `490`（`$z-index-tooltip` の別名） | 名前の札が出ているあいだの、課題バーの全文のパネル（開いたまま） | 札が課題の文を隠さないように札の上 |
| `$z-index-tooltip` | `490` | 吹き出し・ヒントの吹き出し（上流） | |
| `$z-index-menu-bar` | `491` | メニューバー・課題バー（上流） | |
| `$z-index-lesson-readiness-offer` | `495` | 「先にじゅんびチェックをする？」 | 自動で出るヒントに隠れないよう吹き出しと課題バーの上、モーダルの下 |
| `$z-index-menu-bar-balloon` | `500`（= `$z-index-loader`） | メニューバーから出す吹き出し（ウェルカム・「提出しよう」）と、iPad の縦での新しい版の知らせ | メニューバーの上、モーダルの下 |
| `$z-index-modal-overlay` / `$z-index-modal` | `501` / `510` | モーダルの幕・モーダル（上流） | デバッグのモーダルの幕も 510（上流の直書き） |
| `$z-index-truncated-text` | `511` | 「…」で省略した文字の全体（[`components/truncated-text.md`](components/truncated-text.md)） | モーダルの中の文字にも使うので、モーダルの上、アラートの下 |
| `$z-index-alerts` | `520` | アラート（スモウルビーで 490 から上げた） | セッション切れをモーダルの上に出す |
| `$z-index-toast` | `600` | トースト（操作の結果の知らせ・先生の退室依頼） | モーダルとアラートの上 |
| `$z-index-drag-layer` | `1000` | ドラッグの層（上流） | |
| `$z-index-ruby-value-report` | `1000`（= `$z-index-drag-layer`） | Ruby タブの値の吹き出し | エディタの外へ出ても見える |
| `$z-index-stage-header` など | `1010`〜`5000` | ドラッグ中・色を選ぶ・全画面のステージ（上流） | |
| `$z-index-context-menu` | `10000` | 右クリックのメニュー（上流） | いつも一番上 |
| `$z-index-classroom-projection` | `10000`（= `$z-index-context-menu`） | クラス管理の［⛶ 映す］の画面 | 画面全体をおおう |
| `$z-index-classroom-crash` | `10000`（= `$z-index-context-menu`） | エディタの外に置いたクラス管理が落ちたときの再読み込みの画面 | 画面全体をおおう。全画面のステージ・スマホのバー・サイドレール・ドロワーの上 |

モーダルの中だけの重なり（全体ではモーダルの 510 の中に収まる）:

| トークン | 値 | 何を出すか |
|---|---|---|
| `$z-index-teacher-header-menu` | `1000` | 先生のモーダルのヘッダーの開くメニュー（アバター・お知らせのボタン・ログアウトの確認） |
| `$z-index-teacher-notifications-panel` | `1001` | お知らせのパネル（ベルの下） |
| `$z-index-teacher-notifications-popup` | `1002` | お知らせのパネルの中の開くメニュー |

### スマホの画面の層（下から上）

スマホの画面（`body.smalruby-mobile-mode`。MobileGui。横長で使う）。上のバー・サイドレールなどを、タブの中身と PC の層（モーダルの 510・トーストの 600 も含む）の上に置く。モーダルの幕を 10000 に上げるので、PC でモーダルの上に出すアラートとトーストも、スマホのときだけ幕の上に上げる。

| トークン | 値 | 何を出すか | なぜその順か |
|---|---|---|---|
| `$z-index-mobile-sprite-panel` | `100` | スプライトのタブの一覧 | タブの中身（Blockly のツールボックス 40 など）を覆う |
| `$z-index-mobile-paint-toolbar-toggle` | `100` | 絵のエディタのツールバーを開け閉めするボタン | 絵のエディタの上の段（1 + sticky）の上 |
| `$z-index-mobile-backpack` | `200` | 画面の下に開くバックパック | スプライトの一覧の上（落とす先として見える）、ツールバーの開くメニュー（`$z-index-ruby-toolbar-popup` の 479）とドラッグの層（1000）の下 |
| `$z-index-mobile-bar` | `9000` | 上のバー・下のタブ | タブの中身・エディタ・Monaco の上 |
| `$z-index-mobile-side-rail` | `9200` | 左のサイドレール | バーの上 |
| `$z-index-lesson-quiz-reveal-on-rail` | `9210` | レッスンのクイズで、サイドレールの中の正しい場所を光らせる枠 | サイドレールの上・案内の下 |
| `$z-index-mobile-notice` | `9300` | スマホの使い方の案内 | サイドレールの上、ドロワーの下（操作を塞がない） |
| `$z-index-mobile-drawer-backdrop` / `$z-index-mobile-drawer` | `9500` / `9501` | ドロワー（メニュー）の幕とドロワー | 下の層をすべて隠す |
| `$z-index-mobile-react-modal-overlay` | `9999` | react-modal の幕（スマホのときだけ上流の 510 から上げる） | ドロワーの上 |
| `$z-index-mobile-modal-overlay` | `10000` | 共有の Modal の幕・ウェルカム | モーダルのあいだはサイドレールを押せない |
| `$z-index-mobile-truncated-text` | `10001` | 「…」で省略した文字の全体（スマホのときだけ 511 から上げる） | モーダルの幕の上、アラートの下 |
| `$z-index-mobile-orientation-gate` | `10000`（= `$z-index-mobile-modal-overlay`） | 横向きにしてもらう画面 | 横向きにするまで先へ進めない |
| `$z-index-mobile-alerts` | `10050` | アラート（スマホのときだけ PC の 520 から上げる。`mobile-gui.css`） | PC と同じく、10000 に上げたモーダルの幕の上に出す（セッション切れの知らせ・保存の失敗など）。Google Picker の下 |
| `$z-index-mobile-toast` | `10060` | トースト（スマホのときだけ PC の 600 から上げる。`mobile-gui.css`） | PC と同じく、モーダルとアラートの上 |
| `$z-index-google-picker-backdrop` / `$z-index-google-picker` | `10100` / `10101` | Google Picker の幕と Picker（スマホのときだけ） | モーダルから開くので、モーダルの幕の上 |

### 外のライブラリの層

外のライブラリが body の直下に出す画面は、ライブラリの既定の z-index で出る。Smalruby のモーダルより上に出す必要があるときは、
上の表に層を足し、`smalruby-z-index.css` のトークンで上げる（スマホの画面だけなど、要る所に限る）。

| ライブラリ | 既定の z-index | 出し方 | Smalruby の扱い |
|---|---|---|---|
| Google Picker（`.picker-dialog-bg`・`.picker-dialog`） | およそ `1001`（Google が決める） | body の直下 | PC はそのまま（モーダル 510 の上に出る）。スマホはモーダルの幕（10000）の下に隠れるので、`$z-index-google-picker-backdrop` / `$z-index-google-picker` に上げる（`mobile-gui.css`） |

### 上流の層（`z-index.css`）

上流のファイルの値。部品の中だけの `z-index` はここに無い。上から下へ、値の小さい順。

| トークン | 値 | 使う CSS | メモ |
|---|---|---|---|
| （ツールボックス） | `40` | — | scratch-blocks の中で決まる |
| `$z-index-extension-button` | `42` | 1 | |
| `$z-index-stage-indicator` | `45` | 1 | |
| `$z-index-add-button` | `46` | 1 | |
| `$z-index-tooltip` | `47` → **`490`** | 3 | 上流のファイルに 2 回ある。後ろの `490` が効く |
| `$z-index-monitor` | `48` | 1 | |
| `$z-index-stage-question` | `49` | 1 | |
| `$z-index-card` | `480` | 1 | チュートリアルのカード |
| `$z-index-tooltip-overlay` | `481` | 1 | |
| `$z-index-alerts` | `490`（スモウルビーは **`520`**） | 1 | 上の「スモウルビーとの差」 |
| `$z-index-menu-bar` | `491` | 2 | |
| `$z-index-loader` | `500` | 1 | |
| `$z-index-modal-overlay` | `501` | 1 | |
| `$z-index-modal` | `510` | 5 | |
| `$z-index-drag-layer` | `1000` | 2 | ブロックのドラッグも 1000（`blocks.css`） |
| `$z-index-monitor-dragging` | `1010` | 1 | |
| `$z-index-dragging-sprite` | `1020` | 1 | |
| `$z-index-stage-color-picker-background` | `2000` | 1 | |
| `$z-index-stage-with-color-picker` | `2010` | 1 | |
| `$z-index-stage-header` | `5000` | 1 | |
| `$z-index-stage-wrapper-overlay` | `5000` | 2 | |
| `$z-index-context-menu` | `10000` | 1 | 右クリックのメニューはいつも一番上 |

## くり返し出る直書きの値（トークンの候補）

上流でも、部品の CSS にはトークンを使わない直書きの値が多い。そのうち、くり返し出るものをトークンの候補にした。「別名」の列は `smalruby-tokens.css` で名前を付けたもの。

数え方: tag `v13.7.2` の `packages/scratch-gui/src/` の CSS（`src/css/` を除く 88 ファイル）で、コメントを除き、その値を使うプロパティ（角丸は `border-radius`、文字の大きさは `font-size` など。色はどのプロパティでも）の値の中に出る回数と、出るファイルの数を数えた。`.5rem` のように先頭の 0 を省いた書き方も同じ値として数え、`0.5rem 0.5rem 0 0` のように 1 つの宣言に 2 回出るものは 2 回と数える。

| 種類 | 値 | 出る数（回 / ファイル） | 別名 |
|---|---|---|---|
| 角丸 | `0.25rem`（= `$form-radius`） | 19 / 15 | `$radius-small` |
| 角丸 | `0.5rem` | 11 / 10 | `$radius-medium` |
| 角丸 | `50%`・`100%`（丸） | 8 / 6・12 / 7 | `$radius-round` |
| 文字の大きさ | `0.85rem` | 13 / 10 | `$font-size-dialog` |
| 文字の大きさ | `0.625rem` | 12 / 8 | `$font-size-xsmall` |
| 文字の大きさ | `0.875rem` | 15 / 12 | `$font-size-medium`（= `$menu-bar-large-font-size`） |
| 文字の大きさ | `0.75rem` | 14 / 10 | `$font-size-small`（= `$menu-bar-standard-font-size`） |
| 文字の大きさ | `1rem` | 7 / 6 | `$font-size-base` |
| 文字の太さ | `bold`（ほかに書き方ゆれの `bolder` 8 / 8・`700` 8 / 5・`600` 6 / 5・`500` 5 / 5） | 39 / 26 | `$font-weight-bold` |
| 影 | `0 0 .5rem hsla(0, 0%, 0%, .25)` | 3 / 2（library-item の「近日公開」の札 `.coming-soon-text`・action-menu の吹き出し `.tooltip`） | `$shadow-raised` |
| 動き | `all 0.25s ease` | 7 / 6 | `$transition-standard` |
| 動き | `all 0.15s ease-out` | 4 / 3 | （まだ付けない） |
| 余白 | `0.25rem`・`0.5rem`・`1rem`（`$space` があるのに直書き。`margin`・`padding`） | 46 / 17・78 / 28・50 / 23 | `$space-small`・`$space-medium`・`$space-large` |
| 色 | `hsla(0, 0%, 0%, .25)` | 4 / 3 | （まだ付けない。影の中で使う） |
| 色 | `hsla(0, 0%, 0%, .1)`（= `$ui-black-transparent-10`） | 5 / 2 | （上流の名前を使う） |
| 色 | `#7fff1e`（ドラッグ中の光る枠） | 4 / 2（sprite-selector・stage-selector） | （まだ付けない） |
| 色 | `rgb(232, 237, 241)`（= ペイントの `$ui-background-blue`） | 1 / 1（stage-header） | （まだ付けない。[`paint.md`](paint.md)） |

その画面だけの値（meter の 6 色、waveform の色、debug-modal の `24px`・`16px`、close-button のオレンジの影、alert の `#555` など）はトークンにしない。各画面の文書に書く。

## 意味の名前の別名（`smalruby-tokens.css`）

独自の画面は、上流の名前の代わりにこの名前で書く。上流の名前を使ってもよい（どちらも同じ値になる）。

| 別名 | 中身 | 用途 |
|---|---|---|
| `$color-primary` | `$looks-secondary` | 主ボタンの塗り・選ばれた状態・メニューバー |
| `$color-primary-dark` | `$looks-secondary-dark` | 主の色の上の枠・押したときの塗り |
| `$color-primary-transparent` | `$looks-transparent` | フォーカスの輪・ホバーの枠 |
| `$color-tab-on-primary-selected` / `$color-tab-on-primary-hover` | 黒の 12% / 6% | 紫の帯（クラス管理のヘッダー）の中のタブの地: 選ばれたタブ / ホバー。白い文字は、帯の上で 4.7:1、選ばれた地で 5.7:1（[`components/tabs.md`](components/tabs.md) の「紫の帯の中のタブ」） |
| `$color-action` | `$motion-tertiary` | 独自の画面の文字リンク（どの画面でも。[`components/links.md`](components/links.md)）と、青を主の色にしている独自の画面（クラス管理）の主ボタン・選ばれたタブ・フォーカス。白に 4.7:1（上流の `$motion-primary` は 2.9:1 で白い文字が読めない）。ホバー・押したときは `$color-action-dark` |
| `$color-action-dark` | `$membership-blue`（`#2F6ABC`） | 操作の青の濃いほう: 文字リンクのホバー、クラス管理の主ボタンの枠・ホバー・押したとき。白に 5.4:1。淡い地の上の青い文字（副ボタンのホバーの淡い青の地、クラスの設定の AI の条件の確認の淡い紫の地 `$color-ai-background` の文字リンク・4.65:1）も、`$color-action` では 4.5:1 に足りないのでこちらにする |
| `$color-text` | `$text-primary` | 本文の文字 |
| `$color-text-muted` | `$text-primary-transparent` | 補助の文字 |
| `$color-surface` | `$ui-white` | 本文・カード・モーダルの本文の背景 |
| `$color-background` | `$ui-primary` | 画面の地 |
| `$color-border` | `$ui-black-transparent` | 枠線・区切り線 |
| `$color-overlay` | `$ui-modal-overlay` | モーダルの後ろ |
| `$color-warning` / `$color-warning-background` | `$data-primary` / `$ui-alert-orange` | 注意（`alert.css` の `.warn`） |
| `$color-success` / `$color-success-background` | `$extensions-tertiary` / `$extensions-light` | 成功（`alert.css` の `.success`） |
| `$color-info` / `$color-info-background` | `$motion-primary` / `$ui-primary` | お知らせ（`alert.css` の `.info-blue`） |
| `$color-suggestion` / `$color-suggestion-background` | `$color-info` / `$color-info-background`（枠 `$motion-primary`・地 `#E5F0FF`） | 提案・お知らせの帯（クラス管理の「提案の帯」。[`components/alerts.md`](components/alerts.md)）。**色は 1 色 1 意味**: 提案・お知らせは青。緑（`$color-success*`）は済んだ知らせと推薦の札だけ。赤は入力の誤りだけ。提案を緑で出すと、済んだ知らせと見分けられず、そこにその色で出す理由が分からなくなる |
| `$color-emphasis` / `$color-emphasis-background` | `#a33d00` / `$ui-alert-orange` | 文言の中の強調（レッスンのヒントの `**…**`）。上流の `$red-tertiary`（`#E64D00`）は淡い地に 3.5:1 で足りないので濃くした値を持つ（地に 5.9:1・白に 6.5:1） |
| `$color-hint-dim` / `$color-hint-press` | `hsla(0, 0%, 0%, 0.5)` / `#f2b500` | レッスンのヒントで照らすときの、残りを暗くする黒と、押す場所を囲む黄色の輪（[`components/lesson-hint.md`](components/lesson-hint.md)）。暗くしても画面の中身が読める濃さ |
| `$color-not-yet-button` / `$color-not-yet-button-text` | `#fff3d6` / `#8a3d00` | 課題バーの［どこがまだ？］の地と文字（6.9:1）。まわりの青と白のボタンと見分ける |
| `$color-not-yet` / `$color-not-yet-text` / `$color-not-yet-line` / `$color-not-yet-tag` | `#ffe3b0` / `#6b2f00` / `#e07a00` / `#b85300` | パネルの、まだの言葉の地・文字（8.3:1）・下線・「まだ」の札の地（白い文字に 4.9:1）。「まちがい」ではないので赤にしない |
| `$color-done-mark` | `#1d7a46` | パネルの、できた言葉の ✓（白に 5.4:1） |
| `$color-highlight-background` | `#fff59d` | 文の中のマーカー（クラス管理の課題のページの `*ことば*`。`classroom-modal.css` の `.assignment-text-highlight`）。黄色の蛍光ペンの地に本文の文字（`$color-text`）で 5.6:1 |
| `$color-boost-background` / `$color-boost-text` / `$color-boost-hover` | `#ffd9b3` / `#4d2600` / `#ffeedd` | メッシュブーストのロケット（[`code-tab.md`](code-tab.md) の「メッシュブーストのロケット」）。ブースト中の札の地と文字（11:1）・休み中のボタンのホバーの地。絵のオレンジにそろえた淡いオレンジ |
| `$color-section-heading-background` | `#F2F2F7` | 一覧を区切る見出しの帯の地（お知らせの「大事なお知らせ」「新しいこと」「あなたへ」。`classroom-teacher-modal/teacher-notifications.css`） |
| `$color-mesh-background` / `$color-mesh-text` / `$color-mesh-surface` / `$color-mesh-border` | `#e4f4fb` / `#0b5a7a` / `#f3fafd` / `#9cc9de` | 先生の画面の、メッシュにつながっている数の札と、まだの番号の枠（[課題の状況](../classroom/screens/teacher-status-panel.md)）、［いまの様子］の席の「未接続」の札（白地に、文字と同じ色の枠）、[映す画面](../classroom/screens/teacher-projection.md#メッシュの様子)の枠と、押しているあいだのボタン。濃い青緑の文字は札の地に 6.7:1・枠の地に 7.2:1 |
| `$color-confirm-background` / `$color-confirm-text` | `hsla(35, 90%, 55%, 0.12)`（白の上で `#FEF3E5`）/ `hsla(30, 60%, 30%, 1)`（`#7A4D1F`） | クラス管理の、フォームの中で聞く確認のオレンジの枠（アーカイブ・退室させる・採点を離れる。`classroom-modal.css` の `.confirm-note`）、押せる注意書き（`.class-settings-save-hint`）、AI の設定の「まだ確認されていません」の注意と「未保存」の印（`class-ai-settings.css` の `.unconfirmed` / `.unsaved`）の文字。ダイアログとの使い分けは [`components/confirm.md`](components/confirm.md) の「クラス管理の確認」）。赤は使わない（クラス管理の R4）。文字は地に 6.5:1 |
| `$color-dialog-backdrop` | `hsla(215, 30%, 20%, 0.35)` | クラス管理の確認のダイアログ（とクラスを作成のダイアログ）の後ろのおおい。画面を暗くしすぎない灰色の青（[`components/confirm.md`](components/confirm.md) の「クラス管理の確認」） |
| `$color-error` | `#c62828` | **入力の誤り**（バリデーションのエラー）の赤: 欄の下のエラーの文と、誤りのある入力欄の枠（[`components/inputs.md`](components/inputs.md) の「入力の誤り」）。操作が失敗して対処が要るときの 1 行のエラーの文（クラス管理の `.error-text`・`.assignment-name-save-error`・`.kick-request-dialog-error`）にも使う。白に 5.6:1・エラーの囲みの地に 5.1:1。入力の誤りは確定できない（いま直す必要がある）ので赤でよい（クラス管理の R4） |
| `$color-error-background` / `$color-error-border` / `$color-error-strong` | `#fff1f2` / `#f2a7ac` / `#a1121b` | エラーの囲み（クラス管理の `classroom-modal.css` の `.error-box`。参加できなかったときなど）の地・枠・見出しの文字。見出しは地に 7.3:1・白に 8.0:1。枠は飾りなので文字のコントラストの対象にしない |
| `$color-expired-background` / `$color-expired-text` / `$color-expired-row-background` | `#eceef3` / `#5c6275` / `#fafbfc` | クラス管理の［授業］の行の、保存期限の切れた課題の灰色の札（砂時計の印）と、その行の地。期限の切れた課題の［全作品ダウンロード］（ボードの開いた中と課題詳細）の hover の地にも `$color-expired-background` を使う（白に約 1.16:1。`$color-expired-row-background` は白に約 1.04:1 で hover に使わない）（[クラス管理の画面カタログ](../classroom/screens/teacher-classwork.md) の「保存期限」）。もう対処できないので赤にしない（R4）。点線の枠は使わない（[`README.md`](README.md) の「点線の使いどころ」）。文字は地に 5.2:1・白に 6.1:1 |
| `$color-attention-action` | `#b35900` | 白い文字を載せるオレンジの塗り（退室依頼の［承認］: トースト・状況のパネル・メンバー詳細）。上流の `$error-primary`（`#FF8C1A`）は白に 2.3:1 で白い文字が読めないので、同じ色相で白に 4.8:1 の濃さをここで持つ |
| `$color-language-ruby` / `$color-language-japanese` | `#cc342d` / `#0a7d5c` | 言葉の色: ルビータブ（赤）と日本語タブ（緑）の選ばれたタブの文字と上の線、日本語タブのエディタの上の帯の地。どちらも白に 5.1:1。ルビーは Ruby のロゴの赤 |
| `$color-japanese-paper` | `#fbf7ec` | 日本語タブのエディタの地（淡い紙の色）。Monaco のテーマは JS で色を持つので、`containers/ruby-tab/constants.js` の `JAPANESE_PAPER_COLOR` と同じ値にする（unit テストで確かめる） |
| `$color-seat-empty` / `$color-seat-empty-text` / `$color-seat-empty-border` | `$ui-white` / `$color-action` / `$color-action` | クラス管理の座席: 空いている席（白地に点線の枠。大きな座席は 2px、状況のパネルは 1px）。文字は白に 4.7:1 |
| `$color-seat-joined` / `$color-seat-joined-text` / `$color-seat-joined-hover` | `#dce8fb` / `#1f3f7a` / `#c6d8f6` | 座席: 使用中（生徒）・参加済み（先生）・レッスンの進めている途中。文字は地に 8.3:1。hover は少し濃い地（文字は 7.1:1） |
| `$color-seat-submitted` / `$color-seat-submitted-text` | `#0a7d5c` / `$ui-white` | 座席: 提出済み（✓）・レッスンのクリア（★）。白い文字は 5.1:1。状況のパネルの席番号は小さな文字（0.625rem）なので 4.5:1 が要り、上流の `$pen-tertiary`（`#0B8E69`・4.1:1）では足りないため、ここで値を持つ |
| `$color-seat-returned` / `$color-seat-returned-text` | `#ffe1bf` / `#7a3e00` | 座席: 返却済み（↩）。文字は地に 6.7:1 |
| `$color-seat-not-started` / `$color-seat-not-started-text` | `#eceef3` / `$text-primary` | 座席: レッスンを始めていない。文字は地に 5.5:1 |
| `$color-presence-1`〜`6` / `$color-presence-1-text`〜`6-text` | `#e8dcfa` / `#4b2a8a`（紫）・`#f6dcf9` / `#6e1f7a`（赤紫）・`#fcdde8` / `#8a1f4b`（桃）・`#f9f3a8` / `#5a4a00`（黄）・`#e6f3c4` / `#3f5208`（黄緑）・`#d2f0f2` / `#0d5660`（水色） | クラス管理の［いまの様子］の課題ごとの色（［授業］の並びの順にくり返す）。席を押すとメンバータブへ移るので、座席の状態の色（参加済み・提出済み・返却・始めていない）と同じ色・近い色を使わない（色相を 20° 以上離し、灰色に見えないようはっきり色を付ける）。文字は地に 6.9:1 以上。検査は `test/unit/css/classroom-presence-colors.test.js` |
| `$color-disabled` / `$color-disabled-text` | `#eceef3` / `#9ca0ad` | クラス管理の押せないボタン（主・副・テキストとも同じ）。押せない部品は WCAG 1.4.3 の対象外なので、はっきり淡くする（文字は地に 2.3:1） |
| `$color-ai-1`〜`$color-ai-6` | `#7b6cf0` `#3fa9e6` `#3cc59a` `#e9b93c` `#ee7f8c` `#b77ad9` | **AI を使うボタン**（「AI に相談」の `AskAiButton`）の虹色の枠（[`components/ask-ai.md`](components/ask-ai.md)）。autopilot のモニターの「AI に任せる」の輪（`--ap-go-1`〜`--ap-go-6` のライト）と同じ 6 色にして、AI を使うものの見た目を 1 つにする。虹色は AI を使うボタンだけに使う。枠は飾りなので文字のコントラストの対象にしない |
| `$color-ai-background` / `$color-ai-text` / `$color-ai-border` | `#f1ecff` / `#4b2a91` / `#b9a3ef` | 「AI に相談」の囲みとボタン（[`components/ask-ai.md`](components/ask-ai.md)）。淡い紫の地（囲み・ボタンに乗せたとき・いまの手順のボタン）・濃い紫の文字（地に 9:1 以上）・囲みの紫の点線の枠。「AI」の印は文字の色を地にして白い文字（10:1）。クラスの設定の「このクラスで使う AI」の欄（`class-ai-settings.css`）も、欄の枠と条件の確認の囲み（左の線と地）にこの紫を使う |
| `$color-step-now` / `$color-step-done` / `$color-step-todo` | `$color-action` / `$color-seat-submitted` / `$color-border` | 縦のステッパーの番号の丸と枠（[`components/inner-stepper.md`](components/inner-stepper.md)）。いまの小手順と枠は操作の青、済んだ小手順は提出済みの緑（白い ✓ が 5.1:1）、まだの小手順は枠線の色 |
| `$color-grade-s` / `$color-grade-a` / `$color-grade-b` / `$color-grade-c` | `#1e4a8c` / `$color-action` / `#9dbce8` / `#dbe6f6` | 評価 S/A/B/C のグラフの色（総合評価の積み上げ帯と点）。S → C の順の評価なので、操作の青の 1 色の濃さで並べる（赤は使わない） |
| `$color-grade-on-dark` / `$color-grade-on-light` | `#ffffff` / `#1a2a4a` | 評価の色の上の文字。S・A の地には白（8.7:1 / 4.7:1）、B・C の地には濃い紺（7.3:1 / 11:1） |
| （クラスの色） | JS の `CLASS_COLORS`（`src/lib/classroom-class-color.js`） | クラス管理のクラスの色の帯。その先生のクラスの一覧から画面の側で選ぶので CSS のトークンにはしない。8 色・どれも白に 4.5:1 以上。決め方は [クラス管理の画面カタログ](../classroom/screens/common-teacher.md) の「クラスの色」 |
| `$space-small` / `$space-medium` / `$space-large` | `calc($space / 2)` / `$space` / `calc($space * 2)` | 余白 0.25rem / 0.5rem / 1rem |
| `$space-dialog` | `1.25rem 1.5rem` | クラス管理の確認のダイアログの内側の余白（上下・左右） |
| `$radius-small` | `$form-radius` | ボタン・入力欄 |
| `$radius-medium` | `0.5rem` | カード・ライブラリの項目・吹き出し |
| `$radius-round` | `50%` | 丸いアイコンボタン・アバター |
| `$size-button-height` / `$size-button-height-small` | `2.25rem`（36px）/ `1.875rem`（30px） | クラス管理のボタンの高さ（`min-height`）。小さいほうはカードの下の文字のボタンなど |
| `$size-tab-indicator` | `3px` | クラス管理の選ばれたタブの下の線 |
| `$size-tab-indicator-on-primary` | `4px` | 紫の帯の中の選ばれたタブの下の線 |
| `$size-stepper-marker` / `$size-stepper-line` | `1.625rem`（26px）/ `2px` | 縦のステッパーの番号の丸の大きさと、枠・丸の輪・縦の線の太さ |
| `$size-tab-min-width` | `5rem`（80px） | クラス管理のタブの最小の幅。「形」のような短いラベルのタブも押しやすい幅にそろえる |
| `$size-ai-border` | `2px` | AI を使うボタンの虹色の枠の太さ（ふつうのボタンの枠は 1px。細いと虹が見えにくいので太くする） |
| `$size-command-list-width` / `$space-command-list-row` / `$size-category-bar` | `15rem`（240px）/ `0.25rem`（4px）/ `4px` | 命令一覧の幅・行の上下の余白・行の左のなかまの色の帯（[`components/command-list.md`](components/command-list.md)） |
| `$size-dialog-width` | `28rem`（448px） | クラス管理の確認のダイアログの幅（狭い画面では画面の幅 - 2rem まで縮む） |
| `$space-toast-edge` / `$size-toast-width` | `1.5rem`（24px）/ `24rem` | クラス管理のトースト（操作の結果の知らせ）の画面の端（左・下）からの余白と幅（[`components/alerts.md`](components/alerts.md) の「知らせの使い分け」） |
| `$duration-toast-enter` | `0.2s` | トーストが出るときの動きの時間（トーストの重なり順 `$z-index-toast` は上の「重なり順（z-index）」） |
| `$color-skeleton` / `$color-skeleton-highlight` | `rgba(87, 94, 117, 0.13)` / `rgba(255, 255, 255, 0.7)` | 読みこみ中の灰色の棒・板の地と、その上を流れる光（[`components/loading.md`](components/loading.md)） |
| `$size-hint-press-ring` / `$radius-hint-press` | `4px` / `6px` | レッスンのヒントで、押す場所を囲む輪の太さと角の丸み |
| `$size-skeleton-text` / `$size-loading-ring` / `$size-loading-ring-line` | `0.8em` / `1.75rem`（28px）/ `3px` | 一部の文字の棒の高さ、全体の形の輪の大きさと線の太さ |
| `$duration-skeleton` / `$delay-loading-show` | `1.4s` / `0.2s` | 光が 1 回流れる時間と、読みこみ中の形を出すまでの待ち（すぐ終わる読みこみでちらつかない） |
| `$size-touch-target` | `2.75rem`（44px） | 指で押す所の最小の大きさ（スマホ・引き出しの行とボタン。WCAG 2.5.5） |
| `$font-size-xsmall` | `0.625rem` | 入力欄のラベル・バッジ |
| `$font-size-small` | `$menu-bar-standard-font-size` | メニューバー・タブ |
| `$font-size-dialog` | `0.85rem` | ダイアログの本文・ボタン |
| `$font-size-medium` | `$menu-bar-large-font-size` | ライブラリ・フィルタ |
| `$font-size-base` | `1rem` | 本文 |
| `$font-size-heading` | `1.5rem` | 見出し |
| `$font-size-heading-small` / `-medium` / `-large` | `1.0625rem`（17px）/ `1.25rem`（20px）/ `1.375rem`（22px） | クラス管理の見出し（カード・右の列 / 生徒の画面 / 画面の見出し）。クラス管理の本文は `$font-size-medium`（14px）、ラベルは `$font-size-small`（12px） |
| `$font-size-projection-heading` / `-body` / `-code` | `2rem`（32px）/ `1.5rem`（24px）/ `10rem`（160px） | クラス管理の「映す」画面（プロジェクターに映す）だけの大きい文字。参加コードは `min(15vw, $font-size-projection-code)` のように狭い画面ではみ出さないようにして使う |
| `$font-weight-bold` | `bold` | 太字 |
| `$shadow-raised` | `0 0 0.5rem hsla(0, 0%, 0%, 0.25)` | 浮いたもの（札・吹き出し） |
| `$transition-standard` | `all 0.25s ease` | ホバー・選択の切り替え |
| `$shadow-dialog` | `0 0.5rem 1.5rem hsla(0, 0%, 0%, 0.2)` | クラス管理の確認のダイアログの影（ページから浮いて見える） |
| `$motion-confirm` | `0.15s` | クラス管理の確認が出てくる動きの時間（ダイアログがふわっと出る・オレンジの枠の高さが開く）。何が起きたかが分かる短さ。`prefers-reduced-motion: reduce` では動かさない |
| `$motion-ai` | `5s` | AI を使うボタンの虹色が 1 周する時間。ゆっくりめぐらせて「AI がやる」ことを示し、急かさない。押せないときと `prefers-reduced-motion: reduce` では止める |

重なり順はこの表に置かず、`smalruby-z-index.css` に置く（上の「重なり順（z-index）」）。独自のモーダルやメニューは上流の `$z-index-modal` などをそのまま使う。

### 名前の付け方のきまり

- `<種類>-<意味>`。種類は `color`・`space`・`size`・`radius`・`font-size`・`font-weight`・`shadow`・`transition`。`size` は部品の高さ・線の太さなど、余白ではない大きさ。
- 大きさの段階は `xsmall`・`small`・`medium`・`large`。用途で決まるものは用途の名前（`dialog`・`heading`）。
- 上流にトークンがあるときは、別名はそれを指す（値を写さない）。上流で直書きのときだけ、ここで値を持つ。
- 上流の名前（`$looks-secondary` など）と、すでにある名前（部品の中だけの `$main-button-size` など）にぶつけない。
