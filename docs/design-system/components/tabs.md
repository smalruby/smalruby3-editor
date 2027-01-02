# タブ

上流の値は tag `v13.7.2`。ファイルは `packages/scratch-gui/src/components/gui/gui.css`（react-tabs の見た目を上書きしている）。

コード・コスチューム・音のエディターのタブ。見本: [`0501-tabs.png`](../screenshots/0501-tabs.png)（4 つめの Ruby タブはスモウルビーの追加なので写していない）。スモウルビーの 5 つのタブ（日本語のタブはルビーのタブの下に重なる）は [`0513-tabs-japanese.png`](../screenshots/0513-tabs-japanese.png)。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| 並び（`.tab-list`） | 高さ `$stage-menu-height`（2.75rem）・幅 250px（ブロックのパレットに合わせる）・下にそろえる・文字 0.80rem の太さ 500 | 別名なし | （スモウルビーの変更で幅が広がる。下の注） |
| ふつう（`.tab`） | 高さ 80%・角丸 `1rem 1rem 0 0`・枠 `1px solid $ui-black-transparent`・余白 `0.125rem 1.25rem 0`・文字 0.75rem `$text-primary-transparent`・地 `$ui-tertiary`・となりと 0.5rem 重ねる（左が上） | `$color-border`・`$font-size-small`・`$color-text-muted` | 一致（16px 16px 0 0・12px・`rgb(217, 227, 242)`） |
| アイコン | 幅 1.375rem・灰色（`grayscale(100%)`） | | |
| ホバー | 地 `$ui-primary` | `$color-background` | 一致（`rgb(230, 240, 255)`） |
| 選ばれた（`.is-selected`） | 高さ 90%・文字 `$looks-secondary`・地 `$ui-white`・いちばん上に重ねる・アイコンの色が戻る | `$color-primary`・`$color-surface` | 一致（高さ 35px → 40px） |
| フォーカス（選ばれたタブ） | 輪を消している（`outline: none; box-shadow: none`） | | |
| 押した・押せない | — | | |

注: スモウルビーは `.tab-list-container` を足して Ruby タブを並べ、低い画面ではタブを 36px に縮める（`gui.css` のマーカーの中）。値は上流の CSS を正にする。

独自の画面でタブを作るときは、この形（白い選ばれたタブ・紫の文字・淡い青のホバー）に合わせる（クラス管理は例外で、下の「クラス管理のタブ」の形にする）。フォーカスは消さずに、[`README.md`](README.md) の「フォーカス」の形（`:focus-visible` で `outline: 2px solid $color-primary; outline-offset: 2px;`）で付ける。

## クラス管理のタブ（`classroom-modal/classroom-tab.jsx`）

スモウルビー独自。クラス管理は Google Classroom と同じ**下に線**のタブにする（上のエディターのタブの形ではない）。課題の採点の右の［基準］［形］［生徒］（`.eval-inner-tab`）も同じ最小の幅にする（縦の余白だけ 1300×600 に収めるため `0.3rem` と小さい）。クラスの中の［ストリーム］［授業］、課題の［説明］［メンバー］［進み具合］、みんなの課題の［すべて］［自分の投稿］が使う。

| 状態 | 値 | トークン |
|---|---|---|
| 並び（`.tab-list`・`role="tablist"`） | 横に並べて下にそろえる・タブの間 0.25rem・下に `1px solid $color-border` の線・下の余白 0.75rem。右端に「⋮」や［⚙ クラスの設定］などのボタンを置くときは、tablist の中に入れず、tablist と同じ行の flex に `margin-left: auto` で置く（線は行が引く。`.class-tabs-row`）。タブでないものを矢印キー・読み上げのタブの並びに混ぜないため | `$color-border` |
| ふつう（`.tab`） | 地と枠なし・下に透明な 3px の線・余白 `0.5rem 1rem`・最小の幅 80px（文字は中央）・文字 14px の太字 `$color-text`。ラベルの長さで幅が変わり、短いラベルのタブが押しにくくならないよう、最小の幅をそろえる | `$size-tab-indicator`・`$size-tab-min-width`・`$font-size-medium`・`$font-weight-bold`・`$color-text` |
| ホバー | 文字 `$color-action` | `$color-action` |
| 選ばれた（`.tab-selected`・`aria-selected="true"`） | 文字と下の 3px の線を `$color-action` に（並びの 1px の線に重ねる） | `$color-action`・`$size-tab-indicator` |
| フォーカス | `:focus-visible` で `outline: 2px solid $color-action; outline-offset: -2px`（並びの線と重ならないよう内側） | |
| 押した・押せない | — | |

キーボード: Tab で入るのは選ばれたタブだけ（ほかは `tabIndex=-1` のロービング）。左右の矢印で同じ並びのタブへフォーカスが動き（端で反対側へ回る）、Home・End で最初・最後へ。選ぶのは Enter / Space（手動で選ぶ方式。タブを選ぶとメンバーの取得などが始まる画面があるので、矢印だけでは選ばない）。並びの中のタブではないボタン（⋮ など）は矢印では飛ばす。押せない（`disabled`）タブには、選ばれたタブでも Tab で入らない（`tabIndex=-1`）。Safari では react-modal が Tab の行き先を決め、`tabindex="0"` なら押せないボタンも数えるので、残すとその手前でフォーカスが止まる。押せるようになれば、すぐ元に戻る。

### 紫の帯の中のタブ（`ClassroomTab` の `onPrimary`）

クラスの中のタブ（［ストリーム］［授業］［いまの様子］［採点］・`classroom-modal/teacher-class-tabs.jsx` の `inHeader`）は、幅 1024px 以上のとき、クラス管理の紫のヘッダー（`$color-primary`）の中に、帯の高さいっぱいで置く。どの画面でも同じ場所にあるので、✕ で戻らずに移れる。`$color-action` は紫の上で 1:1 ほどになり読めないので、上の表の青は使わない。

| 状態 | 値 | トークン |
|---|---|---|
| 並び（`.tab-list-on-primary`・`role="tablist"`） | 帯の高さいっぱい（50px）・タブの間は空けない・下の線は引かない | |
| ふつう（`.tab-on-primary`） | 地なし・余白は左右 1rem・文字 14px の太字の白（帯の上で 4.7:1）。薄くしない（薄くすると 4.5:1 に足りない）。上と下に透明な 4px の線（文字を帯の真ん中に置くため） | `$color-surface`・`$size-tab-indicator-on-primary` |
| ホバー | 地を少し暗く | `$color-tab-on-primary-hover` |
| 選ばれた（`.tab-on-primary-selected`・`aria-selected="true"`） | 下に白い 4px の線・地を暗く（文字は 5.7:1） | `$color-surface`・`$color-tab-on-primary-selected` |
| フォーカス | `:focus-visible` で `outline: 2px solid $color-surface; outline-offset: -4px`（帯からはみ出さないよう内側） | `$color-surface` |
| 押せない（`disabled`） | 全体を 60% に薄く | |

- キーボードは「クラス管理のタブ」と同じ。選ばれたタブが無い画面（クラスの設定）では、先頭のタブに Tab で入る（`focusable`）。
- 画面を移ってもタブの左端が動かないように、タブより左の幅はクラス名と組だけで決める（右の空きで伸び縮みさせない）。空きが足りないときは、タブの右の［⚙ クラスの設定］が ⚙ だけに縮む。
- 1023px 以下では帯に入りきらないので、本文の上の行に「クラス管理のタブ」の形で出す。
