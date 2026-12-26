# 入力欄

上流の値は tag `v13.7.2`。ファイルは `packages/scratch-gui/src/components/` から。

## 丸い小さい入力欄（`forms/input.css` の `.input-form`）

スプライトの情報（名前・x・y・大きさ・向き）など、画面の中の小さい入力欄。見本: [`0503-input-form.png`](../screenshots/0503-input-form.png)。

| 状態 | 値 | トークン | 実測（スプライトの名前） |
|---|---|---|---|
| ふつう | 高さ 2rem・余白 `0 0.75rem`・文字 0.625rem の太字 `$text-primary`・枠 `1px solid $ui-black-transparent`・角丸 2rem・`outline: none`・動き `0.25s ease-out` | `$font-size-xsmall`・`$font-weight-bold`・`$color-text`・`$color-border` | 一致（32px・10px・700・32px） |
| ふつう（`.input-small`） | 幅 3rem・余白 `0 0.5rem`・中央ぞろえ（x・y などの数） | | （撮っていない） |
| ホバー | 枠 `$looks-secondary` | `$color-primary` | 一致（`rgb(133, 92, 214)`） |
| フォーカス | 枠 `$looks-secondary`・輪 `0 0 0 0.25rem $looks-transparent` | `$color-primary`・`$color-primary-transparent` | 一致（輪 `rgba(133, 92, 214, 0.35) 0 0 0 4px`） |
| 押した・選ばれた・押せない | — | | |

独自の画面の入力欄は、この形（ホバーとフォーカスの紫の枠と輪）を基準にし、`:focus` で `outline: 2px solid transparent` を残す（上流の `outline: none` のままだと、強制カラーモードで輪の `box-shadow` が消えてフォーカスが見えない。[`README.md`](README.md) の「フォーカス」）。フォーカスが分かるのは枠の色の変化（白に対して 1.4:1 → 4.7:1）による。角丸は用途で選ぶ（画面の中の小さい欄は 2rem、ダイアログの中の大きい欄は `$radius-small`）。

コスチュームタブ（ペイントエディター）の入力欄は、scratch-paint が持つこの CSS の古い写しで、文字の大きさ・枠の色が違い、ホバーの紫の枠が無い（[`../paint.md`](../paint.md) の「写しの部品」）。独自の画面は、こちらの GUI の形にそろえる。

## ダイアログの入力欄（`prompt/prompt.css` の `.variable-name-text-input`）

変数・リストを作るときの名前の欄。見本: [`0401-variable-prompt.png`](../screenshots/0401-variable-prompt.png)。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう | 幅 100%・高さ 3rem・余白 `0 1rem`・枠 `1px solid $ui-black-transparent`・角丸 5px・文字 `.875rem`・`$text-primary-transparent` | `$color-border`・`$font-size-medium`・`$color-text-muted` | 一致（48px・5px・14px） |
| フォーカス | —（書いていない。ブラウザの既定の輪が出る） | | `outline: auto 1px rgb(16, 16, 16)` |
| ホバー・押した・選ばれた・押せない | — | | |

開くと自動でフォーカスされるので、ふつうの値は撮影スクリプトでフォーカスを外してから読んでいる（`blurFirst`）。

ラベルは `.label`（太さ 500・下に 0.75rem）。

## 絞り込み（`filter/filter.css` の `.filter` と `.filter-input`）

ライブラリのヘッダーの下の検索欄。見本: [`0504-library-filter-bar.png`](../screenshots/0504-library-filter-bar.png)。

| 状態 | 値 | トークン | 実測 |
|---|---|---|---|
| ふつう（枠 `.filter`） | 地 白・角丸 10rem・高さ `$library-filter-bar-height`（2.5rem） | `$color-surface` | 一致（160px・40px） |
| ふつう（入力 `.filter-input`） | 地と枠なし・文字 0.75rem `$text-primary`・余白 `.625rem 2rem .625rem 3rem`（左に虫めがね）。プレースホルダーは 0.875rem・不透明度 0.5 | `$font-size-small`・`$color-text` | 一致（12px・10px 32px 10px 48px） |
| フォーカス | `.filter:focus-within`: 輪 `0 0 0 .25rem $looks-transparent` | `$color-primary-transparent` | 一致（輪 4px） |
| フォーカス・入力あり（`library/library.css`） | `.filter-input:focus` と `.filter-input:not([value=""])`: 入力欄の幅が 11.5rem → 18.75rem に広がる（`transition: .2s`）。枠 `.filter` もいっしょに広がる | | 一致（184px → 300px） |
| 入力あり（`.is-active`） | 右の × のボタンが出る（`opacity: 1`）。× はホバーで `scale(1.2)` | | （撮っていない） |
| ホバー・押した・押せない | — | | |

## チェックボックス（`<input type="checkbox">`）

- **キーボード**: `Tab` で止まり、`Space` で 1 回ずつ切りかわる（`Enter` では切りかわらない。ブラウザの標準の動き）。ブラウザの標準の `<input type="checkbox">` を使えば、`Space` のための処理を自分で書かなくてよい。エディタは画面の部品で起きた `keyup` の既定の動きを止めるが、チェックボックスだけは止めない（`lib/vm-listener-hoc.jsx`。理由は [`ADR 0012`](../../adr/0012-let-space-switch-checkboxes.ja.md)）。
- マウスで押したあともフォーカスは残るので、続けて `Space` を押すともう一度切りかわる。
- `<button>` は `Space` では押されない（`Enter` で押す）。1 つのことの ON / OFF をボタンで作るときは、`Space` でも押せる `ToggleSwitch` を使う（[`buttons.md`](buttons.md) の「スイッチ」）。

## 入力の誤り（バリデーションのエラー）

入力した値が受け付けられない（https でない URL・範囲の外の番号など）ときの見せ方。どの画面でも同じにする。

| 何に | どうする | トークン |
|---|---|---|
| 欄の下（または横）のエラーの文 | 何が違うかを 1 文で書き、赤い文字にする | `$color-error`（白に 5.6:1） |
| 誤りのある入力欄 | 枠を赤にする。`[aria-invalid='true']` のセレクタで付け、誤りの条件と枠の色がずれないようにする | `$color-error` |
| 読み上げ | 誤りのある欄に `aria-invalid="true"` と `aria-describedby="<エラーの文の id>"` を付ける（id は `useId()`）。直ったら両方を外す | |
| 畳んだ設定の 1 行の要約 | 誤りの部分だけを `$color-error` にする（ほかの値は補助の文字の色のまま） | `$color-error` |
| エラーの囲み（操作が失敗したとき） | 淡い赤の地・赤い枠・濃い赤の見出し（本文の文字は `$color-text`） | `$color-error-background` / `$color-error-border` / `$color-error-strong` |

- 赤を使うのは入力の誤りと、失敗して対処が要るときだけ。取り消せる操作の確認（`$color-confirm-*`）や注意（`$color-warning`）には使わない（クラス管理の R4）。
- 色だけに頼らず、何が違うかを文で書く（色覚の違いでも分かるように）。
- 例: クラス管理の「課題を共有」の補足資料の URL（`.shared-form-url-error`・`.shared-form-advanced-error`）、クラスの AI の URL（`class-ai-settings.css` の `.url-error`）、生徒の座席番号（`.seat-number-input`・`.error-text`。`.error-text` は `ErrorDisplay` の 1 行のエラーと共用）。
