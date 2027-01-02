# ボタン

上流の値は tag `v13.7.2`。ファイルは `packages/scratch-gui/src/components/` から。独自の画面で使う形は [`README.md`](README.md) の「独自の画面で使う形」。

## ボタンの土台（`button/button.css` の `.outlined-button`）

`button/button.jsx`（`ButtonComponent`）が使う。**色を持たない**土台で、使う側が色を決める。

| 状態 | 値 | トークン |
|---|---|---|
| ふつう | 角丸 `$form-radius`（0.25rem）・太字・左右の余白 0.75rem・`background` / `border` / `color` は `inherit`・`cursor: pointer` | `$radius-small`・`$font-weight-bold` |
| アイコン | 高さ 1.5rem・文字との間 0.5rem | 直書き・`$space-medium` |
| ホバー・押した・選ばれた・押せない・フォーカス | — | — |

## 主ボタン・副ボタン（ダイアログのボタン）

部品になっておらず、`prompt/prompt.css` などに書き写されている（書き写している場所は [`README.md`](README.md) の「上流で部品になっていないもの」）。基準は `prompt/prompt.css` の `.button-row button`。見本: [`0401-variable-prompt.png`](../screenshots/0401-variable-prompt.png)。

| 状態 | 主ボタン（`.ok-button`） | 副ボタン | トークン | 実測 |
|---|---|---|---|---|
| ふつう | 地 `$looks-secondary`・文字 白・枠なし（`border: $looks-secondary` は色だけの指定で、線の種類が無いので枠は描かれない） | 地 白・枠 `1px solid $ui-black-transparent`・文字の色は決めていない（ブラウザの既定の黒） | `$color-primary`・`$color-surface`・`$color-border` | 一致。主ボタン 52×39px・副ボタン 104×44px（主ボタンだけ枠が無いぶん低い） |
| 共通 | 余白 `0.75rem 1rem`・角丸 `0.25rem`・文字 `0.85rem`・太さ `600`（`custom-procedures.css` は `bold`）・ボタンの間 0.5rem | | `$radius-small`・`$font-size-dialog` | 一致（12px 16px・4px・13.6px・600） |
| ホバー | — | — | | 変化なし |
| 押した | — | — | | |
| 選ばれた | — | — | | |
| 押せない | —（`connection-modal.css` の `.connection-button:disabled` だけ地 `$looks-transparent`） | — | `$color-primary-transparent` | |
| フォーカス | —（ブラウザの既定の輪） | — | | `outline: auto 1px rgb(16, 16, 16)` |

## アイコンボタン（`icon-button/icon-button.css` の `.container`）

アイコンの下に文字が付く縦長のボタン。音のエディターの道具のボタン（コピー・貼り付けなど。`.tool-button`）と効果のボタン（速く・遅くなど。`.effect-button`）が使う。どちらも `sound-editor/sound-editor.css` で文字の色と大きさを上書きしている（2 つの違いと押せない状態は [`../sound-editor.md`](../sound-editor.md) の「道具のボタン・効果のボタン」）。

| 状態 | 値（`icon-button.css`） | トークン | 実測（音のエディターの効果のボタン `.effect-button`） |
|---|---|---|---|
| ふつう | 文字 `$looks-secondary`・0.75rem・角丸 0.5rem・地と枠なし・ボタンの間 1.25rem | `$color-primary`・`$font-size-small`・`$radius-medium` | 文字 `rgb(87, 94, 117)`・10px・余白 `4px 0`・60×44px（`.effect-button` が `$text-primary`・0.625rem・余白 `0.25rem 0` に上書き） |
| ホバー | — | | 変化なし |
| 押した | 地 `$looks-light-transparent` | 別名なし | 一致（`rgba(133, 92, 214, 0.15)`） |
| 選ばれた | — | | |
| 押せない | `.disabled`: 不透明度 0.5・`pointer-events: none` | | 一致（0.5。音のエディターの道具のボタン。[`../sound-editor.md`](../sound-editor.md)） |
| フォーカス | — | | |

## 切り替えボタン（`toggle-buttons/toggle-buttons.css`）

横に並んだ四角いボタン。ステージの大きさ・スプライトの表示の切り替え。表示の切り替えに使う形で、道具・モードの切り替えには使わない（[`README.md`](README.md) の「選ぶボタン（2 つの形の使い分け）」）。見本: [`0502-toggle-buttons.png`](../screenshots/0502-toggle-buttons.png)。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう | 34×34px・枠 `1px solid $ui-black-transparent`（となりとの間は 1 本）・両端だけ角丸 `$form-radius`・アイコンは灰色で半透明（`filter: grayscale(100%) opacity(.5)`） | `$color-border`・`$radius-small` | 一致（34×34・4px 0 0 4px） |
| ホバー | — | | 変化なし |
| 押した | 地 `$looks-transparent` | `$color-primary-transparent` | 一致（`rgba(133, 92, 214, 0.35)`） |
| 選ばれた | `[aria-pressed='true']`: 地 `$looks-light-transparent`・アイコンの色が戻る | 別名なし | 一致（`rgba(133, 92, 214, 0.15)`） |
| 押せない | `.disabled .button`: `cursor: default` だけ | | |
| フォーカス | `:focus::before` に `1px solid $looks-secondary` の枠（`top`〜`left` を `-1px` にして、ボタンの枠に重ねて紫に塗り替える。外に足すのではない）。`outline: none` | `$color-primary` | 一致（`::before` の枠 `1px solid rgb(133, 92, 214)`） |

## スイッチ（独自。`toggle-switch/toggle-switch.jsx`）

上流に無い部品。**1 つのものを表示する / しない（使う / 使わない）を、押すたびに入れ替える**ときに使う（日本語タブのツールバーの「行番号と罫線」・`ruby-toolbar-rules`、日本語タブのツールバーの「命令一覧」・`ruby-toolbar-command-list`、ルビータブと日本語タブのツールバーの「自動置換」・`ruby-toolbar-auto-correct`、甲子園の練習ゲームの「広いログ」・`koshien-practice-game-wide-journal`。ツールバーに入りきらないときは `⋯` メニューのスイッチの項目にする・[`menus.md`](menus.md)）。アイコンだけのボタンの地の色で ON / OFF を表すと、人間にも見分けられなかったので、1 つのことの ON / OFF はスイッチにそろえる。形は VS Code の設定のトグル（つまみが左右に動く丸いトラック）を手本にし、色は主の色にそろえた。

- **共有の部品**: `packages/scratch-gui/src/components/toggle-switch/toggle-switch.jsx` の `ToggleSwitch`（`checked`・`label`・`title`・`data-testid`・`onClick`）を使う。見た目は同じディレクトリの `toggle-switch.css` だけに書き、使う所の CSS に写しを作らない。高さは `size` で選ぶ（既定の `medium` は 32px でツールバー用、`small` は 24px で文字の行に並べるとき用、`form` はフォームの設定の行用。`form` はトラック 35×19px・ON が操作の青 `$color-action`・ラベル `$font-size-dialog` の太字で、クラスの設定の「作品をスマホで見せる」・`classroom-class-play-share` が使う）。メニューの項目をスイッチにするときは、項目に `role="switch"` と `aria-checked` を付け、直下に `SwitchTrack`（トラックとつまみだけ）を置く。クラス管理の先生の画面（`class-ai-settings.jsx`）のルビティーは、見た目が `form` と同じ別の部品のまま。
- **切り替えボタンとの使い分け**: 2 つ以上の**並んだ選択肢から 1 つ選ぶ**（ステージの大きさ・スプライトの表示する / しない）は切り替えボタン。**1 つのことの ON / OFF だけ**で、ラベルに「何を」を書けば足りるもの（「行番号と罫線」「命令一覧」「自動置換」）はスイッチ。スイッチのラベルには「表示する」「使う」のような動詞を付けず、ON で何が見える・何が効くかの名前だけを書く（VS Code の設定と同じ）。
- **道具・モードの切り替えには使わない**（[`README.md`](README.md) の「選ぶボタン」）。スイッチで切りかえてよいのは、見た目だけが変わるもの、または設定のように使う / 使わないを決めるもの（自動置換）で、押したあとの操作（何を押す・どこを触る）が変わらないもの。
- **意味づけ**: `<button type="button" role="switch" aria-checked="true|false">`。ラベルはボタンの中の文字（トラックは `aria-hidden`）。ツールチップ（`title`）に、ON で何が起きるかを 1 文で書く。
- **キーボード**: `Tab` で止まり、`Space` / `Enter` で 1 回ずつ入れ替える。エディタは、画面の部品（`body` そのものとチェックボックス以外）で起きた `keyup` の既定の動きを止めるので（`lib/vm-listener-hoc.jsx`。チェックボックスは [`inputs.md`](inputs.md) の「チェックボックス」）、`<button>` のままでは `Space` が効かない。`ToggleSwitch` が、自分の上で押し始めて離した `Space` で自分を押す（`keyup` は VM にも届く）。スイッチのほかの `<button>` には足していないので、`Enter` で押す（ボタンを押した直後にゲームのつもりで `Space` を押しても、もう一度押されない）。**右の列**（ステージ・練習ゲーム・コンソール・スプライトの一覧）のボタンとスイッチは、マウスか指で押すとフォーカスが外れ、続けて押した `Space` はゲームに届く（`lib/release-button-focus.js` を右の列の全体に 1 か所で付けてある。部品ごとに書かない）。キーボードで押したときはフォーカスが残る。押すと自分が消えるリンク（右の列の下の札）は、キーボードで押したときだけ、元に戻せる部品（もう片方の札のリンクか、旗の横の出し直せるボタン）へフォーカスを移す（`lib/use-strip-link-focus.js`・`studuino-right-column.jsx`）。理由は [`ADR 0012`](../../adr/0012-let-space-switch-checkboxes.ja.md)。エディタのフォーカスを動かさないときは `mousedown` を `preventDefault()` する（マウスで押してもフォーカスは動かず、キーボードでは止まれる）。

| 状態 | 値 | トークン |
|---|---|---|
| ふつう（OFF） | 全体: 高さ 32px（ツールバーのアイコンボタンと同じ。`size="small"` は 24px）・余白 `0 6px`・地なし。トラック: 28×16px・角丸 8px・地 `$ui-white`・枠 `1px solid $text-primary-transparent`。つまみ: 10px の丸・`$text-primary-transparent`・左。ラベル: 12px・太さ 600・`$text-primary` | `$color-surface`・`$color-text-muted`・`$color-text` |
| ON（`aria-checked='true'`） | トラック: 地と枠 `$looks-secondary`。つまみ: `$ui-white`・右へ 12px（`transform`。0.2 秒） | `$color-primary`・`$color-surface` |
| ホバー | 全体の地 `hsla(0, 0%, 0%, 0.05)`（ツールバーのアイコンボタンのホバーと同じ） | 直書き |
| 押した | — | |
| 押せない | — | |
| フォーカス | `:focus-visible`: `outline: 2px solid $looks-secondary`・`outline-offset: 2px`（[`README.md`](README.md) の「フォーカス」） | `$color-primary` |
| 右から左（`[dir='rtl']`） | つまみは右から始まり、ON で左へ動く | |
| ダーク | エディタのまわりの画面にダークの見た目は無い（ブロックの色の `dark` も画面から選べない。[`../blocks.md`](../blocks.md)）。ダークを足すときは、トラックの OFF の地を画面の地に、枠とつまみを補助の文字の色にそろえ、ON は主の色のまま | |

OFF のトラックの枠とつまみ（`$text-primary-transparent`）は白の上で 3.6:1 で、部品の境目に要る 3:1 を満たす。

## タグボタン（`tag-button/tag-button.css`）

ライブラリの絞り込みの丸いボタン。見本: [`0504-library-filter-bar.png`](../screenshots/0504-library-filter-bar.png)。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう | 地 `$looks-secondary`・文字 白・角丸 1.375rem・高さ `$library-filter-bar-height`（2.5rem）・余白 `.625rem 1rem` | `$color-primary`・`$color-surface` | 一致（22px・40px・10px 16px） |
| ホバー | — | | 変化なし |
| 押した | — | | |
| 選ばれた | `.active`: 地 `$data-primary`（オレンジ） | `$color-warning` と同じ値（意味は違うので別名は使わない） | 一致（`rgb(255, 140, 26)`） |
| 押せない | — | | |
| フォーカス | `:focus-visible`: ブラウザの既定の輪を `outline-offset: -2px` で内側に寄せる（並びの `overflow: hidden` で切れないように） | | 一致（`outline: auto`・offset `-2px`） |

## 閉じるボタン（`close-button/close-button.css`）

モーダルのヘッダー・アラートの右の丸いボタン。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう（`.large`） | 1.75rem の丸・地 `$ui-black-transparent`・輪 `0 0 0 2px $ui-black-transparent`・動き `all 0.15s ease-out` | `$color-border`・`$radius-round` | 一致（28×28・2px） |
| ふつう（`.large.orange`） | 地と輪 `hsla(29, 100%, 54%, 0.2)`（アラートの注意で使う） | 直書き | 一致（`rgba(255, 134, 20, 0.2)`） |
| ふつう（`.small`） | 0.825rem の丸・地 `$looks-secondary`・文字 白 | `$color-primary` | （撮っていない） |
| ホバー（`.large`） | `transform: scale(1.1, 1.1)`・輪が 4px に | | 一致（輪 4px・`matrix(1.1, 0, 0, 1.1, 0, 0)`） |
| 押した・選ばれた・押せない・フォーカス | — | | |

キーボードでは `Enter` と `Space` で押せる（上流は `div role="button"` でキーを受けないので、マーカー `close button keyboard` で足している）。

## クラス管理のボタン（`classroom-modal/classroom-button.jsx`）

スモウルビー独自。クラス管理（先生）と生徒の「クラス」のボタンは、どれも同じクラス（`classroom-modal.css` の `.primary-button` / `.secondary-button` / `.text-button` / `.danger-button`）を使う。新しく書くときは、このクラスを選ぶ `ClassroomButton` の `variant` で書く。形は上の「主ボタン・副ボタン」（Scratch のダイアログのボタン）にそろえ、主の色だけクラス管理の操作の青（`$color-action`）にする。

| 状態 | 主（`variant="primary"`） | 副（`variant="secondary"`） | テキスト（`variant="text"`） | トークン |
|---|---|---|---|---|
| ふつう | 地 `$color-action`・枠 `1px solid $color-action-dark`・文字 白 | 地 白・枠 `1px solid $color-border`・文字 `$color-action` | 地も枠も無し・文字 `$color-action`・左右の余白 0.625rem | `$color-action`・`$color-action-dark`・`$color-surface`・`$color-border` |
| 共通 | 高さ 36px 以上（`min-height`）・左右の余白 1rem・角丸 4px・文字 14px の太字・アイコンとの間 0.25rem・折り返さない（`white-space: nowrap`） | | | `$size-button-height`・`$radius-small`・`$font-size-medium`・`$font-weight-bold`・`$space-small` |
| ホバー・押した | 地 `$color-action-dark` | 地 `$color-background`・文字 `$color-action-dark` | 地 `$color-background`・文字 `$color-action-dark` | 淡い青の地の上の `$color-action` は 4.1:1 で足りないので、文字を濃い青（4.7:1）にする |
| 押せない | 地 `$color-disabled`・文字 `$color-disabled-text`・枠なし・`cursor: not-allowed` | 主と同じ | 箱にせず、文字だけ `$color-disabled-text` | `$color-disabled`・`$color-disabled-text` |
| フォーカス | `:focus-visible` で `outline: 2px solid $color-action; outline-offset: 2px` | | | |

- 上流の独自の画面の形（紫の主ボタン・ホバーなし）との違い: クラス管理は青を主の色にしているので、主・フォーカスの色を `$color-action` にする。Google Classroom の先生に見慣れた形にそろえるため、ホバーで地を少し濃くする。
- 副ボタンの文字は、上の「独自の画面で使う形」（`$color-text`）と違って青にする。作り替えの設計で人間が「この案でよい」と答えたモックの副ボタン（白地・枠・青の文字）に合わせたもので、主ボタンと同じ色の文字で「押せるもの」とひと目で分かるようにするため。
- 主ボタンは 1 画面に 1 つ（クラス管理の R2）。カードの下の「採点」「⚙ 設定」のような軽い操作はテキストボタンにする。
- `variant="danger"`（採点を離れる確認の［戻る］だけ）は形だけ同じにしてあり、色は画面ごとの Issue で R4 に合わせて見直す。
- 並べ方（副が左・主が右）は `TeacherScreen` / `TeacherSubView` の `footer` が持つ（`teacher-view-layout.jsx`。決まりは `.claude/rules/scratch-gui/classroom-ui.md`）。

## 生徒の「クラス」の主ボタンと導線の行（`classroom-modal/student-main-button.jsx`・`student-text-link.jsx`）

スモウルビー独自。生徒の「クラス」のモーダルは、先生の画面（上の `ClassroomButton` を右下に並べる形）と違い、
**主ボタン 1 つを横幅いっぱい**（`StudentMainButton`・地 `$color-action`・高さはふつうの主ボタンより大きい 1.05rem の太字）にし、
ほかの操作は**主ボタンの下の 1 行の文字リンク**（`StudentTextLink`・`$color-action`・0.8rem・下線）にまとめる。
置き場の決まり（縦の順・導線の行の並び・右上は × だけ・確認の 2 つの形）の正は
[生徒の画面の決まり](../../classroom/screens/common-student.md)の「4. 置き場をそろえる」。

| 部品 | 値 | トークン |
|---|---|---|
| 主ボタンと導線の行のあいだ | 8px | `$space-medium` |
| 中身と主ボタン・今日の課題のカードとほかの部品のあいだ | 16px | `$space-large` |
| 導線の行の中のリンクのあいだ | 横 1rem・折り返したときの縦 4px | `$space-small` |
| 導線の行の並び | 左寄せ。左から「もどる系 → 画面を移るもの → この課題の操作」。「クラスから出る」だけ右端（`.link-row-end`・`margin-left: auto`） | |

- 今日以外の課題（前回・いまの課題）には、主ボタンと同じ重さのボタン（白地の枠のボタンを含む）を付けない。操作は文字リンクにする
  （生徒は「いちばん上の大きなボタンを押す」ので、ボタンが 2 つあると押す前に迷う）。
- 番号の確認・退室依頼・提出の確認も同じ形（主ボタンが先・横幅いっぱい、「選び直す」「やめる」は下の左）。画面を離れる確認だけは
  [`confirm.md`](confirm.md) のダイアログ（右下に決める方）にする。

## 外部リンクのアイコン（`external-link-icon/external-link-icon.jsx`）

スモウルビー独自。**新しいタブで開くリンク・ボタン**（`target="_blank"`、または押すと `window.open` で新しいタブを開くもの）には、文字の後ろにこのアイコンを付ける。クラス管理では、補足資料・利用規約・プライバシーポリシー・生成 AI の［試す］・Google Classroom で開く・補足資料の確認の［開く］に付いている。エディタでは、不具合の報告の説明のプライバシーポリシー、ファームウェアの書きこみの「Mac App Store で開く」、日本語タブの「問題の約束」の「ほかの約束を頼む」の知らせの［フォームを開く］、生成 AI のコンシェルジュの「コピーして〜を開く」（まだ開いていないとき）と「〜をもう一度開く」、Studuino の書きこみのダイアログのライセンスの「Artec」「GitHub」に付いている。

| 部分 | 決まり |
|---|---|
| 形 | 四角から右上へ矢印が出る形。インラインの SVG（外の CDN は使わない）。線の太さは 1.6（16 の枠に対して） |
| 大きさ | 文字にそろえる（`1em × 1em`・文字との間 0.25em） |
| 色 | 文字の色を引き継ぐ（`currentColor`）。主ボタンの上では白、文字リンクの上では `$color-action` になる |
| 読み上げ | 絵は `aria-hidden`。かわりに見えない文字「（新しいタブで開きます）」を添える（`gui.externalLink.newTab`） |
| 折り返し | アイコンだけが次の行に落ちない。アイコンの直前に改行しないつなぎ（U+2060 WORD JOINER）を CSS の `::before` で置き、つなぎとアイコンを 1 つの span で包む。つなぎは DOM の文字にしないので、リンクの文字と読み上げは変わらない。親が flex（`gap` あり）でも子は 1 つのまま |
| 省略する文の中 | 「…」で省略する文（`text-overflow: ellipsis`）の中に置くときは、リンクの要素に `position: relative` を付ける。見えない文字は `position: absolute` なので、付けないと省略で切られずに先の位置に残り、狭い幅で画面が横に動く |

- 「↗」の文字は使わない（記号だけでは外部リンクだと伝わりにくく、フォントで形も変わる）。
- 文言に「（別タブ）」「（新しいタブ）」と書かない。アイコンと読み上げの文字で伝える。
- 付けないもの: メニューの項目（「?」メニューの「スモウルビーについて」など。`window.open` で開く）と、upstream（Scratch）の画面のリンク（チュートリアルのカード・テレメトリー・クラウド変数の案内・micro:bit のファームウェアの案内・全画面のロゴ）。メニューは項目の形がちがい、upstream の画面は取りこみのときにぶつかるので、いまは付けない。

## 外部アカウントでログインするボタン（`sign-in-button/sign-in-button.jsx`）

スモウルビー独自。Google・Microsoft などのアカウントでログインするボタン。クラス管理（先生）のログインと、不具合の報告のログインが使う。見本: [`../../classroom/screenshots/0201-teacher-login.png`](../../classroom/screenshots/0201-teacher-login.png)（Google のスクリプトが読めないときの形。読めたときは上の Google のボタンが Google の描くボタンに入れかわる）。

Google のボタンは Google（Identity Services の `renderButton`）が描き、見た目は options でしか変えられない。そこで**ほかのログインのボタンを Google のボタンの形にそろえる**。主ボタン・副ボタン（青・紫の塗り）にはしない。ログインの手段は並んだ選択肢で、どれも同じ重さで見せたいことと、Google と Microsoft の決まり（白い地にロゴと文字）に合わせるため。

| 状態 | 値 | トークン |
|---|---|---|
| ふつう | 幅 15rem（240px）・高さ 2.5rem（40px）・地 白・枠 `1px solid $color-border`・角丸 4px・文字 14px・太さ 500・文字の色 `$color-text`。ロゴ（1.125rem）を左に置き、文字はボタンの真ん中に | `$color-surface`・`$color-border`・`$radius-small`・`$font-size-medium`・`$color-text` |
| ホバー・押した | 地 `$color-background` | `$color-background` |
| 押せない | 地 `$color-disabled`・文字 `$color-disabled-text`・`cursor: not-allowed` | `$color-disabled`・`$color-disabled-text` |
| フォーカス | `:focus-visible` で `outline: 2px solid $color-action; outline-offset: 2px`（クラス管理のボタンと同じ） | `$color-action` |
| 並べ方 | 縦に 1 列・真ん中ぞろえ・ボタンの間 0.75rem（`SignInButtonList`）。画面の幅で横に並べ替えない（幅をそろえたまま見せるため） | |

- Google の描くボタンは `theme: 'outline'`・`size: 'large'`（高さ 40px）・`shape: 'rectangular'`・`logo_alignment: 'left'`・`width: 240`（`src/lib/teacher-auth.js` の `GOOGLE_BUTTON_WIDTH_PX`）で出す。幅を変えるときは `sign-in-button.css` の `$sign-in-button-width` と両方を直す。
- ロゴは各社のマークなので色を変えない（トークンにしない）。
- 文字は「〇〇でログイン」にそろえる。Google の描くボタンの文字は Google が決める（ログインしたことのあるブラウザでは「〇〇 でログイン」と名前とメールアドレスが出る）。
- Google のボタンが出るまで（スクリプトの読み込み中・読めなかったとき）は、同じ形の自前の Google のボタンを代わりに出す。押すと Google のボタンを出し直す。
