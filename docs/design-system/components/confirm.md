# 確認

上流の値は tag `v13.7.2`。ファイルは `packages/scratch-gui/src/components/` から。

スプライト・コスチューム・音を削除するときに、項目の横に出る紫の吹き出し。共通の `confirmation-prompt/`（吹き出しの形・矢印の位置は `modal-with-arrow/`）に、`delete-confirmation-prompt/` が削除用のクラスを重ねる。見本: [`0402-delete-sprite-confirm.png`](../screenshots/0402-delete-sprite-confirm.png)。

## 形

| 部分 | 共通（`confirmation-prompt.css`） | 削除（`delete-confirmation-prompt.css` の上書き） | トークン | 実測（スプライトの削除） |
|---|---|---|---|---|
| 吹き出し（`.modal-container` + `.body`） | 地 `$looks-secondary`・角丸 0.5rem・余白 0.75rem・中の間 0.9375rem | 余白 `1rem 1.5rem`・中の間 0。幅 290px（`delete-confirmation-prompt.jsx` の `modalWidth`） | `$color-primary`・`$radius-medium` | 一致（290×170・8px） |
| 文（`.label`） | 白・1rem・太さ 700・行の高さ 1.5rem・中央 | 1.25rem・上 1rem・下 1.5rem | `$color-surface` | 一致（20px・700） |
| 決めるボタン（`.confirm-button`） | 地 白・文字 `$looks-secondary`・角丸 2.5rem・余白 `0.5rem 1rem`・文字 0.75rem の 700・アイコン 1.5rem | どちらのボタンも `.button-row-button`: 地 白・文字 `$looks-secondary`・枠 `1px solid $ui-black-transparent`・角丸 2rem・余白 `0.75rem 1rem`・0.85rem の 600・幅 47% | `$color-surface`・`$color-primary`・`$color-border`・`$font-size-dialog` | 削除の値と一致（32px・12px 16px・13.6px・600） |
| やめるボタン（`.cancel-button`） | 地なし・枠 `0.0625rem solid $ui-white`・文字 白 | 同上（決めるボタンと同じ白いボタンになる） | | 一致 |

削除の確認では「はい」「いいえ」が**同じ見た目**になる（どちらも白い地に紫の文字）。

## 状態

| 状態 | 値 | 実測 |
|---|---|---|
| ホバー | — | 変化なし |
| フォーカス | `.confirm-button:focus, .cancel-button:focus { outline: auto }`（ブラウザの既定の輪） | `outline-style: auto` |
| 押した・選ばれた・押せない | — | |

## 独自の画面で使うとき

- 取り消せない操作の確認は、この吹き出し（`ConfirmationPrompt`）か、ふつうのモーダル + 主ボタン・副ボタン（[`README.md`](README.md) の「独自の画面で使う形」）にする。
- 紫の地の上のボタンは、決める方を白い地・紫の文字、やめる方を白い枠・白い文字にする（共通の `confirmation-prompt.css` の形）。削除の確認のように同じ見た目にはしない。
- ふつうのモーダルで確かめる例は、設定の「すべての設定と記録をリセット」（`components/reset-all-dialog/`。見本: [`0107-reset-all-dialog-1280x800.png`](../screenshots/0107-reset-all-dialog-1280x800.png)）。幅は `$size-dialog-width`、本文は 14px、右下に［キャンセル］（副ボタン）と決める方（主ボタン）。まとめて消す操作なので、はじめのフォーカスは［キャンセル］に置く。決める方を押せないときは、理由と、その場でできること（［コンピューターに保存する］）をオレンジの枠と同じ注意の色で本文の下に出す。
- フォーカスは紫の地の上なので、白い線 `outline: 2px solid $color-surface; outline-offset: 2px;` を `:focus-visible` で引く（白は紫に対して 4.7:1。上流のプロジェクトの題名の欄の白 25% の輪は 1.56:1 で足りないので使わない。[`README.md`](README.md) の「フォーカス」）。
- 手本は、コードタブの通知の「すべてのブロックを使う」（`dncl-mode-notice/dncl-mode-notice.jsx`。[`0116-exit-prompt-1280x800.png`](../../dncl/screenshots/0116-exit-prompt-1280x800.png)）。幅は 300px。`ConfirmationPrompt` は最初のフォーカスを選べないので、やめる方の `label` に渡した要素の `ref` から、その `button` にフォーカスを移す（上流の部品は変えない）。
- 日本語の文は、語の途中で折れないように、文を `lang` の付いた要素で包み（ページの `<html>` に `lang` が無いため）、`text-wrap: balance; word-break: auto-phrase;` を付ける（手本と同じ。対応しないブラウザでは、語の途中で折れることがある）。

## 共通の確認のモーダル

スモウルビー独自。**画面全体にかかわること**（いまの作品を置きかえる・ページを読み込み直す・外のサイトを開くなど）を確かめるときに使う、ふつうのモーダル + 主ボタン・副ボタン。`confirm-dialog/confirm-dialog.jsx`。押したボタンのすぐ横で聞くときは、上の吹き出しにする（使い分けは [`README.md`](README.md) の「警告と確認の使い分け」）。

![共通の確認のモーダル](../screenshots/0405-confirm-dialog.png)

### 使い方

部品を画面に置かずに、`lib/confirm-dialog.js` の `askConfirm` を呼んで答えを待つ。文は react-intl の定義（`defineMessages` の値）で渡すので、`intl` を持たない処理からも聞ける。受け手（`containers/confirm-dialog-host.jsx`）は `gui.jsx` に 1 つ置いてある。

```js
import { askConfirm } from '../lib/confirm-dialog';

// messages は { title, body, confirm } と、「やめる」のほかの文字にするときだけ cancel
if (await askConfirm(messages)) replaceProject();
```

- `window.confirm` と違って**待つあいだも画面は動いている**。答えが来たときに、始めたときの前提（いまの作品・モード・取り消されていないか）がまだ正しいかを確かめてから続ける。
- 一度に出す問いは 1 つ。次の問いが来たら、前の問いは「やめる」になる。受け手がいないときも「やめる」になる。

### 組み立て

| 部分 | 決まり | トークン |
|---|---|---|
| 枠・ヘッダー | 共有の `Modal`（[`modal.md`](modal.md)）。見出しは、何をするところかの短い言葉（「レッスンを始める」） | — |
| 幅 | 448px（狭い画面では画面の幅 - 2rem まで）。スマホの画面では、ほかのモーダルと同じく全画面 | `$size-dialog-width` |
| 本文 | 何が起きるかを 1〜2 文で書く。14px・余白 上下 1.25rem 左右 1.5rem | `$font-size-medium`・`$space-dialog` |
| ボタン（右下） | 左にやめる方（副ボタン。ふつうは「やめる」、あとで決められるときは「あとで」「このまま」）、右に決める方（主ボタン。何が起きるかの動詞） | [`README.md`](README.md) の「独自の画面で使う形」 |
| フォーカス | 開いたときはやめる方。閉じたら、開く前にフォーカスがあったものへ戻す | |
| 閉じ方 | Esc・閉じるボタン・ブラウザの「戻る」は、やめる方と同じ | |

`data-testid` は `confirm-dialog`（本文）・`confirm-dialog-cancel`・`confirm-dialog-confirm`。

| 場面 | 決める方 / やめる方 | 聞く所 |
|---|---|---|
| レッスンを始めて作品を置きかえる | 置きかえて始める / やめる | `containers/lesson-mode.jsx` |
| Ruby タブで v1 の書き方を見つけた | v1に切りかえる / このまま | `containers/ruby-tab.jsx` |
| 新しい版の知らせ | 読み込み直す / あとで | `components/menu-bar/menu-bar.jsx` |
| フィードバックのフォームを開く | フォームを開く / やめる | `lib/feedback-confirm.js` |
| 表示の設定をリセット（設定のメニュー・スマホのドロワー） | 最初に戻す / やめる | `components/menu-bar/textbook-settings-items.jsx` の `askResetDisplay` |
| 日本語タブの添字を 1 からに書きかえる | 書きかえる / やめる | `containers/ruby-tab/dncl-index-setting.js` |

## モーダルの中の確かめる知らせ

スモウルビー独自。**ほかのモーダルが開いているとき**に、その中の操作を確かめる形。モーダルの上にもう 1 つモーダルを重ねない。`confirm-notice/confirm-notice.jsx`。見本: [`../../mesh-v2/screenshots/0112-seat-not-chosen-notice-1300x600.png`](../../mesh-v2/screenshots/0112-seat-not-chosen-notice-1300x600.png)・[`../../dncl/screenshots/0117-problem-settings-request-1280x800.png`](../../dncl/screenshots/0117-problem-settings-request-1280x800.png)。

| 部分 | 決まり | トークン |
|---|---|---|
| 置き場 | そのモーダルのボタンの並びの代わりに出す（ボタンは一度に 1 組。授業の PC の高さ 600px でもはみ出さない）。まわりの余白は置く側で決める | |
| 地・線 | 注意の色の組。左（文字の始まる側）に 4px の線、反対側の角だけ丸くする。赤は使わない | `$color-warning-background`・`$color-warning`・`$radius-medium` |
| 文 | 何が起きているか → どうすればよいか、の順に 1〜2 文。14px | `$font-size-medium`・`$color-text` |
| ボタン（右下） | 左に［やめる］（副ボタン）、右に決める方（主ボタン。何が起きるかの動詞）。新しいタブで開くときは外部リンクのアイコンを付ける | [`README.md`](README.md) の「独自の画面で使う形」 |
| フォーカス | 出したときは［やめる］。消えたら、押したものへ戻す（無くなっていればモーダルへ） | |
| Esc | ［やめる］と同じ。知らせだけを閉じ、モーダルは閉じない | |

`data-testid` は、渡した `testId` と、その後ろに `-cancel`・`-confirm` を付けたもの。

| 場面 | 決める方 | 部品 |
|---|---|---|
| メッシュで、選ばれていない席のグループにつなぐ | つなぐ | `connection-modal/mesh-v2-scanning-step.jsx` |
| 「問題の約束」で、ほかの約束を頼む | フォームを開く | `problem-settings-modal/problem-settings-modal.jsx` |
| 生徒の「クラス」で、スターター・提出物を開いて、保存していない作品を置きかえる | 置きかえて開く | `classroom-modal/student-replace-confirm.jsx` |
| 「作品をスマホで見せる」で、いまのメッシュのグループから抜けて、スマホとつなぐ | 抜けて、スマホとつなぐ | `play-share-modal/play-share-modal.jsx` |

## クラス管理の確認

スモウルビー独自。クラス管理（先生の画面）で「〜しますか？」と聞くときは、場面で次の 2 つの形を使い分ける。お手本は Google Classroom の確認のダイアログ。ブラウザの `confirm()` は使わない。

| 場面 | 形 | 部品 | 例 |
|---|---|---|---|
| **画面を離れる・取り消せない・外のサイトへ出る** | **確認のダイアログ**（画面の中央・後ろを灰色でおおう） | `classroom-modal/classroom-confirm-dialog.jsx` の `ClassroomConfirmDialog` | カードの ⋮ からのアーカイブ（[`0235-class-card-archive-confirm.png`](../../classroom/screenshots/0235-class-card-archive-confirm.png)）、みんなの課題の補足資料を開く、みんなの課題の通報（理由の欄を入れる）、標準課題から作成で作成済みの時間を含めて作る（[`0277-board-standard-created-confirm.png`](../../classroom/screenshots/0277-board-standard-created-confirm.png)） |
| **フォームの中で、押したボタンのすぐ近くで聞く** | **オレンジの枠**（その場に淡いオレンジの枠が開く） | `classroom-modal.css` の `.confirm-note` | クラスの設定のアーカイブ（[`0215-class-archive-confirm.png`](../../classroom/screenshots/0215-class-archive-confirm.png)）、課題詳細の ✕ の「変更を破棄しますか？」 |

- **枠も動きもなく文字が置きかわる形は使わない。** 押したあとに何が起きたか分からないため（みんなの課題の補足資料で、リリース確認で人間が NG にした形）。

### 確認のダイアログの組み立て

| 部分 | 決まり | トークン |
|---|---|---|
| 後ろのおおい | 画面全体（`position: fixed`）を灰色の青でおおう | `$color-dialog-backdrop` |
| 箱 | 幅 448px（狭い画面では画面の幅 - 2rem まで）・白・角丸 0.5rem・影・余白 上下 1.25rem 左右 1.5rem | `$size-dialog-width`・`$color-surface`・`$radius-medium`・`$shadow-dialog`・`$space-dialog` |
| 問い（上） | 「〜しますか？」。17px の太字。ダイアログの名前（`aria-labelledby`） | `$font-size-heading-small`・`$font-weight-bold` |
| 説明（問いの下） | 何が起きるか・どこへ行くか。14px | `$font-size-medium` |
| ボタン（右下） | 左に［キャンセル］（副ボタン）、右に決める方（主ボタン・青）。取り消せない削除は決める方を赤（`confirmVariant="danger"`・クラス管理の R4）。アーカイブのように元に戻せるものは青 | [`buttons.md`](buttons.md) の「クラス管理のボタン」 |
| フォーカス | 開いたときに決める方にフォーカス | |
| 閉じ方 | ［キャンセル］で閉じる。閉じたら、開いたボタンへフォーカスを戻す。Esc は［キャンセル］と同じ（先生のクラス管理の Esc の決まり: いちばん内側に開いているものだけを閉じる）。処理中は両方のボタンが押せず（`aria-busy`）、Esc でも閉じない | |
| 動き | 後ろのおおいがふわっと出て、箱が少し大きくなりながら出る（0.15 秒）。`prefers-reduced-motion: reduce` では動かさない | `$motion-confirm` |
| 入力欄を置く | 説明のかわりに入力欄を置いてよい（みんなの課題の通報の理由）。入力欄にはじめからフォーカス（`focusConfirm={false}` と入力欄の `autoFocus`）、入力が足りないあいだは決める方を押せない（`confirmDisabled`）。ラベルの横に補助の文字（例:「（必須・200字まで）」）、プレースホルダーは「例: …」だけ（クラス管理の R1）。IME の変換中の Esc は変換を終えるだけで、ダイアログを閉じない（クラス管理も隠さない） | |
| 送って失敗したとき | ダイアログは開いたままにし、失敗の文を説明（入力欄）の下・ボタンの上に出す（`ErrorDisplay`。新しく作るものは、失敗のあいだだけ `role="alert"` で囲んで読み上げる。いまはみんなの課題の通報）。入れた値は消さず、もう一度押せば送り直せる。画面の上のエラーには出さない（後ろのおおいの向こうで読めないため・二重に出さない）。開き直す・［キャンセル］で前の失敗は消す。例: クラスの作成・カードの ⋮ からのアーカイブ・みんなの課題の通報 | |
| 外のサイトへ出る | 決める方は新しいタブで開くリンク（`confirmHref`）。外部リンクのアイコンを付け、押したらダイアログも閉じる。説明に開く先の名前（例: docs.google.com）を出す | [`buttons.md`](buttons.md) の「外部リンクのアイコン」 |

### オレンジの枠の決まり

- 地 `$color-confirm-background`・文字 `$color-confirm-text`・角丸 `$radius-medium`（[`../tokens.md`](../tokens.md)）。並び（余白・幅）は各画面のクラスで決める。
- 出てくるときに、上から高さが開く短い動き（0.15 秒・`$motion-confirm`）を付け、何が起きたかを分かるようにする。`prefers-reduced-motion: reduce` では動かさない。
- 赤は使わない。取り消せない操作の確定のボタンだけを赤にする（クラス管理の R4）。

### 押せる注意書き

フォームの中で「このままでは〜できない」理由を知らせ、押すと原因の場所へ移る短い文。確認（〜しますか？）ではなく、足りないものを知らせる注意なので、オレンジの枠と同じ注意の色を使う。

| 部分 | 決まり | トークン |
|---|---|---|
| 置き場 | 確定のボタンの並び（［アーカイブ］［保存］など）の左。押せないボタンと同じ行に置く。理由があるあいだだけ出す | |
| 文字 | 「〜すると保存できます」のように、何をすればよいかを書く。12px | `$font-size-small` |
| 色 | 注意の色。下線を付けて押せることを示す。地・枠は付けない | `$color-confirm-text` |
| 押したとき | 原因の場所（足りないチェックなど）へスクロールし、そこへフォーカスを移す | |
| 要素 | `<button type="button">`（キーボードでも押せる）。地・枠・余白を消して文字だけに見せる | |

- **文字リンクの青（`$color-action`）とは使い分ける。** 青の文字リンクは、ほかの画面・ほかの操作へ進むためのもの。押せる注意書きは、いまのフォームの中で足りないものへ案内するもの。
- 赤は使わない（クラス管理の R4）。

| いまある場所 | 部品 |
|---|---|
| クラスの設定の下端の［アーカイブ］［保存］の左の「生成AI の条件にチェックすると保存できます」「ルビティーの条件にチェックすると保存できます」 | `classroom-modal.css` の `.class-settings-save-hint`（`teacher-class-list.jsx`） |

- 課題名の欄の下の「Enter か欄の外をクリックで保存」（`.assignment-name-save-hint`）は、押せない使い方の説明なので、この部品ではない。
