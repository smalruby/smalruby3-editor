# 文字リンク

スモウルビー独自。独自の画面（モーダルの中の文・説明の中・ボタンのとなり）に置く、文字だけのリンクの色と形。`<a>` でも、見た目がリンクの `<button>` でも同じ。ファイルは `packages/scratch-gui/src/components/` から。上流（Scratch）の画面のリンクは変えない。

見本: [`../../welcome/screenshots/0101-welcome-modal-desktop.png`](../../welcome/screenshots/0101-welcome-modal-desktop.png)（「スモウルビーについて詳しく」「あとで見る」）、[`../../genai-consult/screenshots/0104-copy.png`](../../genai-consult/screenshots/0104-copy.png)（「中身を見る・直す」など）。

## 決まり

| 状態 | 値 | わけ |
|---|---|---|
| ふつう | 文字 `$color-action`（`#3373CC`） | 白に 4.7:1。主ボタンの紫（`$color-primary`）と見分けられる。上流の青 `$motion-primary` は白に 2.9:1 で、小さい文字が読めない |
| 淡い色の地の上 | 文字 `$color-action-dark`（`#2F6ABC`） | 淡い地の上の `$color-action` は 4.5:1 に届かない（淡い紫 `#f1ecfb`・淡い青 `$color-background` に 4.1:1、淡い緑 `#e8f7ee`・エラーの枠の淡い赤に 4.3:1、確認の枠の淡い灰色 `#f7f8fb` に 4.4:1）。濃いほうはどれも 4.6:1 以上 |
| 下線 | いつも付ける（`text-decoration: underline`） | 色だけに頼らず、押せると分かる。スマホにはホバーが無い |
| ホバー | 文字 `$color-action-dark` | 淡い色の地の上では、はじめから濃いほうなので変わらない |
| フォーカス | `:focus-visible` で `outline: 2px solid $color-action; outline-offset: 2px` | リンクと同じ青。クラス管理のボタンと同じ形 |
| 訪問済み | 色を変えない | 一度開いたかどうかは、どの画面でも使わない |
| 文字の大きさ・太さ | まわりの文に合わせる。画面ごとの決まりがあればそれに従う | |

```css
@import '../../css/smalruby-tokens.css';

.link {
    color: $color-action;
    text-decoration: underline;
}

.link:hover {
    color: $color-action-dark;
}

.link:focus-visible {
    outline: 2px solid $color-action;
    outline-offset: 2px;
}
```

- **クラスの無い `<a>` を置かない。** 色を決めないと、ブラウザの既定の青（`#0000EE`。訪問済みは紫）になる。
- `<button>` で書くときは `padding: 0; border: none; background: none; cursor: pointer; font: inherit` を足す。
- 新しいタブで開くリンクには、外部リンクのアイコンを付ける（[`buttons.md`](buttons.md) の「外部リンクのアイコン」）。
- 同じリンクを白い地と淡い色の地の両方に置くときは、淡い地の側だけを濃いほうにする（`.error-box .error-action-link`、生徒の画面の小さなリンクは `StudentTextLink` の `onTint`、高校の「情報」の知らせも `onTint`）。
- 高校の「情報」の知らせ（`high-school-joho-notice/`）は、行の余りの幅にだけ出す 1 行のリンク。行の高さもとなりのものの場所も変えず、1 行に入らなければ知らせのほうを出さない。
- リンクを足したら、`packages/scratch-gui/test/unit/css/text-links.test.js` の一覧に足す（色・下線・ホバー・フォーカスを検査する）。

## わざと目立たせない操作

まとめて消す操作などは、押しまちがえないように、**本文の色（`$color-text`）+ 下線**のままにする。青にしない。

- 例: 「すべて消して切り替える…」（`studuino-mode-switch-dialog`）、「すべて「つながない」にする」（`studuino-port-settings-modal`）、クラス一覧のログアウト。

## 別の決まりがあるもの

| もの | 決まり |
|---|---|
| 押せる注意書き | 注意の色 + 下線（[`confirm.md`](confirm.md) の「押せる注意書き」） |
| レッスン表の「関連する教材」・お知らせ | 帯の色に合わせた濃い色（[`carousel.md`](carousel.md)） |
| コードの上の「不具合を報告」 | 補助の文字の色。ホバーで下線（[`../code-tab.md`](../code-tab.md)） |
| 生成 AI の案で変わるブロックの行（`genai-concierge.css` の `.changes a`） | まわりの文字の色を引き継ぐ + 下線 |
| 「もどる」・パンくず | ホバーで下線 |
| クラス管理のカードの課題名・標準課題の知らせのボタン・採点の作品の見出し | 青い文字だけ（課題名はホバーで下線）。文の中のリンクではなく、カードの題名・文字のボタン・開け閉めの見出しなので、いつもの下線は付けない |
| ボタンの形のリンク | [`buttons.md`](buttons.md) |
