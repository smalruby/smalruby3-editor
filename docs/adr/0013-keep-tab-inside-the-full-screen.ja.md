# Keep the Tab key inside the full screen

- User Story: smalruby/smalruby3-editor#5105
- Status: accepted
- Date: 2026-12-26
- Upstream: packages/scratch-gui/src/components/stage-wrapper/stage-wrapper.jsx, packages/scratch-gui/src/components/stage/stage.jsx

Sorry, this is written in Japanese.

# 全画面のあいだ、Tab で裏の見えない部品へ行かないようにする

upstream の全画面は、ステージを画面いっぱいに重ねるだけで、裏のエディタの部品はそのまま残る。そのため、上の帯の最後のボタン
（全画面をやめる）で `Tab` を押すと、見えないスプライトの名前の欄などへフォーカスが移り、どこを操作しているか分からなくなる。

## 判断基準や制限

* 見た目と、マウス・指の操作は変えない。
* 全画面より手前に見えているもの（メッシュの「状態と履歴」の窓・スマホの左のサイドレールとドロワー）へは、`Tab` で行ける。
* 全画面をやめたら、もとどおり全部の部品へ行ける。
* upstream のファイルの変更を少なくする。

## 選択肢

* A: 全画面のあいだ、裏の部品にブラウザの `inert` を付ける
* B: `Tab` の `keydown` を受けて、次の部品を自分で決める（フォーカスのわな）
* C: 裏の部品を CSS の `visibility: hidden` で隠す

## 決定

**採用:** A。`StageWrapper` に付けたフック（`lib/use-full-screen-inert.js`）が、ステージから `body` までの外側の部品に `inert` を付け、
全画面をやめたら外す

* 部品の一覧を持たず、重なり順（`z-index`）で決める。全画面の層（`$z-index-stage-wrapper-overlay`）より上のものだけを残すので、
  あとからエディタに部品を足しても、ここを直さなくてよい。全画面のあいだに出てきた部品（トーストなど）・手前へ移った窓にも効く。
* react-modal の画面は、自分の中に `Tab` を閉じこめるので、対象にしない。
* 全画面に入る前に裏の部品（コードのエディタなど）にあったフォーカスは外れる。次のキーはゲームに届く。
* 全画面のコンソールの下にあるモニター（スライダー・リスト）も見えないので、コンソールを出しているあいだは `inert` にする（`stage.jsx`）。
* スマホのドロワーは、閉じているあいだも画面の外に描いてある。全画面より上の層なので上の決まりでは残ってしまう。閉じているあいだは、
  ドロワーが自分で `inert` を付ける（`mobile-drawer.jsx`。Smalruby のファイル）。全画面でないときも、閉じたドロワーへ `Tab` で行かなくなる。
* コンソールを閉じたあとのフォーカスの行き先（ADR 0012）は変えない。行き先は全画面の上の帯なので、`inert` にならない。
* `inert` を知らない古いブラウザ（Safari 15.4 まで・Chrome 101 まで・Firefox 111 まで）では、これまでどおり裏へ行く。ほかは変わらない。
* upstream が全画面の `Tab` を直したら、この差を外す。

選ばなかった案:

* B: 入力欄・スライダー・ブラウザの外へ出る動きまで自分でまねることになり、抜けやすい。スクリーンリーダーは裏を読めるまま。
* C: 中の部品が `visibility: visible` を持つと見えてしまい、行けてしまう。手前の部品を 1 つずつ戻す CSS も要る。
