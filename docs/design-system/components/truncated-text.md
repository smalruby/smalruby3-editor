# 省略した文字の全体

スモウルビー独自。「…」で省略した名前などの**全体を、ホバーでもタップでも、すぐ下に出す**部品。学校の Chromebook では、マウスを使わずに画面をタップして操作することが多く、ブラウザの `title`（ホバーだけ）では全体を読めないため。

ファイルは `packages/scratch-gui/src/components/truncated-text/`（`TruncatedText`）。

見本: [`../screenshots/0514-truncated-text.png`](../screenshots/0514-truncated-text.png)（1300×600。甲子園の練習ゲームの下の札。下にすき間が無いので、すぐ上に出ている）

## 動き

| 操作 | 動き |
|---|---|
| ホバー（マウス） | 乗せているあいだ出す。全体の上へマウスを移しても消えない |
| タップ（指・ペン） | 出す。もう一度タップするか、ほかの所をタップすると消える。出ている全体をタップしても消えない |
| キーボード | 省略しているあいだだけ Tab で止まり、止まると出す。Esc で消える（まわりのモーダルは閉じない。クラス管理では、開いている部品の一覧（`use-escape-layer.js`）に入って消える） |
| 読み上げ | 「…」は見た目だけで、文字は全部読み上げられる。ツールチップは二重に読まれないよう `aria-hidden` にする |
| 省略していないとき | 何も出さず、Tab でも止まらない |
| スクロール・窓の大きさの変更 | 消す（文字と離れてしまうため）。関係のない所のスクロール（練習ゲームのログなど）では消さない |

## 場所と見た目

| 項目 | 値 | わけ |
|---|---|---|
| 場所 | 文字のすぐ下・左をそろえる。**下に入らないときは、すぐ上**。左右と上下は窓の端から 8px 内側に収める | 画面の下の端にある札では、下に出すと窓の外にはみ出す |
| 地・枠・影 | `$color-surface`・`1px solid $color-border`・`$shadow-raised`・角丸 `$radius-small` | 白い小さな札。操作を求めないので、目立つ色にしない |
| 文字 | `$color-text`・`$font-size-medium`・行の高さ 1.5。長いときは折り返す | |
| 幅 | 20rem まで（狭い画面では窓の幅 - 1rem） | |
| 重なり順 | `$z-index-truncated-text`（スマホは `$z-index-mobile-truncated-text`） | モーダルの中の文字にも使えるように、モーダルの上・アラートの下 |

## 使い方

```jsx
<TruncatedText as="b" className={styles.name}>
    {name}
</TruncatedText>
```

- 省略の CSS（`overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`）は、使う側の `className` に書く。「…」を描く要素そのものを `TruncatedText` にする。
- `className` に `:focus-visible` の線（[`README.md`](README.md) の「フォーカス」）を足す。
- **`title` を付けない**（ブラウザのツールチップと二重に出る）。
- **押すと何かが起きるもの（ボタン・リンク・スプライトの項目など）の中には使わない。** タップの動きが変わってしまう。
- 1 行の省略だけを見分ける。`line-clamp` で何行かに切る文字には使えない。
- 押せない項目の理由を伝えるためには使わない（`.claude/rules/user-content-settings.md` のまま）。

## 使っている所

- 甲子園の練習ゲームの下の札の名前（`koshien-right-column/`）
- コンソールの下の札の「〈名前〉のプログラム」（`japanese-right-column/`）
- クラス管理のメンバーの詳細の作品名（`classroom-modal/teacher-member-detail.jsx`。省略するのは、低い画面で知らせか前のコメントがあるときだけ）
- 先生の課題の採点の課題名（`classroom-modal/teacher-evaluation.jsx`。高さが 500px 以下の画面で縮む）
