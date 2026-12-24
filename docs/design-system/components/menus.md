# メニュー

上流の値は tag `v13.7.2`。ファイルは `packages/scratch-gui/src/components/` から。

## メニューバーの項目（`menu-bar/menu-bar.css` の `.menu-bar-item`）

見本: [`0101-menu-bar.png`](../screenshots/0101-menu-bar.png)（「レッスン」「クラス」はスモウルビーの追加）。メニューバーそのものは高さ `$menu-bar-height`（3rem）・地 `$looks-secondary`・文字 0.75rem の太字（[`../tokens.md`](../tokens.md)）。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう | 文字 白・余白 `0 0.25rem`（ファイルのまとまりの中は `0 0.75rem`・間 0.25rem） | `$color-surface` | 一致（余白 0 12px） |
| ホバー（`.hoverable:hover`） | 地 `$ui-black-transparent` | `$color-border`（同じ値。意味は「暗く重ねる」） | 一致（`rgba(0, 0, 0, 0.15)`） |
| 選ばれた（`.active`。メニューを開いている間） | 地 `$ui-black-transparent` | 同上 | 一致 |
| 押せない（`.disabled`） | 不透明度 0.5。`<li>`（`MenuItem` の `className`）に付ける。押せない理由を出すときは、`<li>` に `title`（ツールチップ）と `aria-disabled` も付ける（設定の「便利な機能を使ってみる」） | | （撮っていない） |
| 押した・フォーカス | — | | |

## メニュー（`menu/menu.css`）

メニューバーから開くメニュー（ファイル・編集）。見本: [`0102-menu-file.png`](../screenshots/0102-menu-file.png)。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう（`.menu`） | 地 `$looks-secondary`・文字 白・枠 `1px solid $ui-black-transparent`・角丸 `0 0 8px 8px`（上はメニューバーにつながる）・影 `0 8px 8px 0 $ui-black-transparent`・幅 186〜260px | `$color-primary`・`$color-border` | 一致（205px 幅） |
| ふつう（`.menu-item`） | 行の高さ 34px・余白 `0 10px`・文字 .75rem の太字 | `$font-size-small`・`$font-weight-bold` | 一致（35px = 34px + 区切りの線） |
| 区切り（`.menu-section`） | 上に `1px solid $ui-black-transparent` | `$color-border` | 一致 |
| ホバー・選ばれた（`.active`）・開いている（`.expanded`） | 地 `$ui-black-transparent` | | 一致（ホバー `rgba(0, 0, 0, 0.15)`） |
| 子のメニュー（`.submenu`） | 角丸 8px・項目にホバーで開く | | （撮っていない） |
| 押した・押せない・フォーカス | — | | |

## 右クリックのメニュー（`context-menu/context-menu.css`）

スプライト・コスチューム・音の右クリック（Radix の ContextMenu）。見本: [`0506-context-menu.png`](../screenshots/0506-context-menu.png)。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう（`.context-menu-content`） | 地 白・枠 `1px solid $ui-black-transparent`・角丸 `calc($space / 2)`（0.25rem。先に書いた 6px は後ろの指定で上書きされる）・影 `0 0 5px 1px $ui-black-transparent`・上下の余白 5px・出るときの動き `opacity 0.2s ease` | `$color-surface`・`$color-border`・`$radius-small` | 一致（4px） |
| ふつう（`.menu-item`） | 高さ 25px・文字 13px `$text-primary`・余白 `0 40px 0 12px` | `$color-text` | 一致 |
| 区切り（`.menu-item-bordered`） | 上に `1px solid $ui-black-transparent` | `$color-border` | 一致 |
| ホバー・キーボードで選ぶ（`[data-highlighted]`） | 地 `$looks-secondary`・文字 白 | `$color-primary`・`$color-surface` | 一致 |
| 危ない操作（`.menu-item-danger[data-highlighted]`） | 地 `$error-primary` | 別名なし | （撮っていない） |
| 押した・押せない | — | | |

メニューの種類で、選ばれた項目の見せ方が違う（メニューバーのメニューは暗く重ねる、右クリックのメニューは紫で塗る）。独自の画面のメニューは、紫の地の上なら前者、白い地の上なら後者に合わせる。

## ツールバーが欄に入りきらないとき（日本語タブの「問題の約束」）

エディタのツールバーは、**中身の幅でエディタの欄を押し広げない**。押し広げると、右の列（ステージ・スプライトの一覧）が画面からはみ出し、本体が横にスクロールする（1024×768 の iPad の横持ちで起きた）。入りきらないときは、次の順で部品を逃がす。

- **見せたいもの（いまの状態）は、近くの帯に文字で残す**。日本語タブの「問題の約束: 添字は 0 から」は、エディタの上の緑の帯の言葉の名前の右に、区切りの線（白 50%）を挟んで出す。帯が狭いときは省略記号で切る。
- **操作は `⋯` メニューの先頭の項目にする**（「問題の約束を変える…」。下に区切り）。帯（高さ 28px）に押す部品を置かない。押せる高さが 44px に届かないため。メニューの項目は、文字だけのリンクより大きく、行の幅いっぱいを押せる。
- **それでも入りきらないときは、次の部品も `⋯` メニューへ移す**（768×1024 の iPad の縦持ちで、日本語タブでは「行番号と罫線」のスイッチ、レッスン中のルビータブでは「自動置換」のスイッチ）。スイッチはメニューでも**スイッチの項目**にする（ツールバーと同じつまみの形・`role="switch"`・`aria-checked`）。入 / 切が見えないふつうの項目にすると、いまどちらかが分からないため。項目は区切りの上に置く（日本語タブでは「問題の約束を変える…」の下、ルビータブではメニューの先頭）。レッスンのヒントが指す部品（「命令一覧」のスイッチ）は移さない。外す順は決めておき（日本語タブは問題の約束 → 「行番号と罫線」、ルビータブはスプライト切替 → 「自動置換」）、欄が広がると後から外したものから戻す（`toolbar-fit.js` の `nextFitLevel`）。
- **最後の手段は、部品のあいだの余白を半分にする**（`.modNarrowSpaces`）。文字の長いひらがなの表示の iPad の縦持ちなど、部品を移してもまだ入りきらないときだけ。文字とボタンの大きさは変えない。
- 入りきるときは、いつもの形（ツールバーの中に状態と操作）に戻す。切りかえの幅は決め打ちせず、ツールバーの中身の幅を測って決める（言葉・パターンで文の長さが変わるため）。
- 2 段に折り返す・文字を 2 行にする・小さくする、はしない。エディタが低くなる・読みにくくなるため（モックアップで比べて決めた）。

