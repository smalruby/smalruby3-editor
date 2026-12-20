# Emit PROJECT_CHANGED only when a comment event changes the comment

- User Story: smalruby/smalruby3-editor#3832
- Status: accepted
- Date: 2026-12-19
- Upstream: packages/scratch-vm/src/engine/blocks.js

Sorry, this is written in Japanese.

# コメントの値が変わったときだけ「作品が変わった」にする

upstream の scratch-vm の `Blocks.blocklyListen` は、コメントのイベント（`block_comment_move`・`block_comment_collapse`・
`block_comment_resize`・`block_comment_change` と、`comment_*` の同じもの）を受けるたびに、値が変わったかを見ずに
`PROJECT_CHANGED` を出す。

scratch-blocks（Blockly v12）は、スプライトを切りかえたときや、ほかのタブからコードのタブへ戻ったとき
（`workspaceUpdate`）に、ブロックのコメントを描きなおし、VM がすでに持っている値のままのイベントを出す
（comments.sb3 では切りかえのたびに 8 つ）。そのため、人が何も編集していないのに「変更あり」になり、
パソコンのファイルへの自動保存（`docs/computer-file/README.md`）が 30 秒後にファイルを書いていた。

## 判断基準や制限

- 人が本当に変えたもの（コメントを動かす・畳む・大きさを変える・文を変える、ブロックを動かす）は、これまでどおり変更として数える。
- upstream のファイルの変更は小さくし、マーカーで囲む。
- スプライトを足したときのように、人の入力と本物の変更のあいだに描きなおしが挟まる経路で、本物の変更を落とさない。

## 選択肢

* VM で、コメントの値が変わらないイベントでは `PROJECT_CHANGED` を出さない
* GUI の保存先のコントローラーで、`workspaceUpdate` の直後の変更を、人の入力が来るまで数えない
* scratch-blocks を直して、描きなおしでイベントを出さないようにする

## 決定

**採用:** VM で、コメントの値が変わらないイベントでは `PROJECT_CHANGED` を出さない

* 値は今までどおり VM に書く。変わったかどうかだけを見て、変わらなければ `PROJECT_CHANGED` を出さない。
* 位置は 1 ピクセルに満たない差を「変わらない」とみなす。Scratch で保存した作品はコメントの位置を小数（例 839.24）で持ち、
  scratch-blocks は整数の位置（839）で描くので、読み込みのときに編集中でなかったスプライトへ初めて切りかえると、
  差が 1 ピクセルに満たない移動が出る。
* あわせて、Smalruby の `scratch-blocks-comment-icon-patch.js` の `captureNaturalAnchor` が、描く前の仮の位置を VM に
  黙って書いていたのをやめる（VM にまだ位置の無いコメント＝ Ruby から作ったもの（0, 0）だけを取りこむ）。
  仮の位置が書かれると、そのあとの `block_comment_move`（描いた本来の位置）が「値が変わった」ことになり、上の直しが効かない。

## 各選択肢の良い点と悪い点

### VM で、値が変わらないイベントでは出さない

* `+` 値で決めるので、どの経路の描きなおしにも効き、本物の変更を落とさない。
* `+` 変更は blocks.js の 4 か所に、比べる 1 行と `if` を足すだけ。
* `-` upstream の振る舞い（いつも出す）と違う。取りこみのときに、この ADR を「意図した乖離」として読む。

### GUI で、workspaceUpdate の直後を数えない

* `+` upstream のファイルを変えない。
* `-` スプライトを足すときのように、人の入力のあとに描きなおしが挟まる経路で、本物の変更を落とす。
* `-` 時間で決めるので、遅い PC で漏れる。

### scratch-blocks を直す

* `+` 根本から直る。
* `-` scratch-blocks は upstream の npm のパッケージで、Smalruby では直せない。
