# Let Space switch the checkboxes of the editor

- User Story: smalruby/smalruby3-editor#4786（追加の決定: #4984）
- Status: accepted
- Date: 2026-12-24
- Upstream: packages/scratch-gui/src/lib/vm-listener-hoc.jsx, packages/scratch-gui/test/unit/util/vm-listener-hoc.test.jsx, packages/scratch-gui/src/components/gui/gui.jsx

Sorry, this is written in Japanese.

# エディタのチェックボックスを Space で切りかえられるようにする

upstream の `vm-listener-hoc.jsx` の `handleKeyUp` は、対象が `document` / `body` でない `keyup` をすべて `preventDefault()` する。
ブラウザは、チェックボックスを `Space` の `keyup` の既定の動きで切りかえるので、エディタの中のチェックボックスは、
`Tab` でフォーカスが届いても `Space` で切りかわらない（`Enter` では、もともと切りかわらない）。キーボードだけでは操作できない。

## 判断基準や制限

* `keyup` は、いつも VM に届ける。ほかの場所で押し始めたキーが、押したままになるのを防ぐため。
* ボタン（`<button>`）を `Space` で押せるようにはしない。ボタンをマウスで押した直後に、ゲームのつもりで `Space` を押すことが多く、もう一度押されると困る。
* upstream のファイルの変更を少なくする。

## 選択肢

* `handleKeyUp` で、チェックボックスのときだけ `preventDefault()` しない
* チェックボックスごとに、`Space` で自分を切りかえる処理を足す
* いまのままにする

## 決定

**採用:** `handleKeyUp` で、チェックボックスのときだけ `preventDefault()` しない

* VM に知らせたあとで抜けるので、キーの通知は upstream のまま。
* チェックボックスをマウスで押した直後に `Space` を押すと、もう一度切りかわる。ブラウザの標準の動きなので受け入れる。
* スイッチ（`ToggleSwitch`）は `<button>` なので対象にならない。これまでどおり、自分で `Space` を扱う。
* upstream が `keyup` の `preventDefault()` をやめるか絞ったら、この差を戻すかを見直す。

## 追加の決定: 右の列のボタンは、マウスで押したあとにフォーカスを外す

upstream の `handleKeyDown` は、フォーカスのある部品で押したキーを VM に渡さない。そのため、右の列（ステージ・練習ゲーム・
コンソール・スプライトの一覧）のボタンをマウスで押した直後は、`Space` がゲームに届かず、スイッチはもう一度切りかわっていた。

**採用:** 右の列を包む `<aside>`（`gui.jsx`）の `onClick` で、マウスか指で押した `<button>` のフォーカスを外す（`lib/release-button-focus.js`）

* キーを渡さない upstream の決まり（`handleKeyDown`）は変えない。フォーカスを外せば、次のキーは `body` に届いて VM に渡る。
* キーボードで押したとき（`click` の `detail` が 0）はフォーカスを外さない。`Tab` で移って `Space`・`Enter` で押す動きは変わらない。
* 右の列の全体に 1 か所で付ける。upstream の止める・ステージの大きさのボタンにも、これから足すボタンにも効き、
  upstream のファイルの差は `gui.jsx` の 1 か所で済む。
* 外すのは、押した `<button>` にフォーカスが残っているときだけ。入力欄、押すとフォーカスをほかへ移すボタン、
  右の列から開いたモーダルの中のボタンはそのまま。
* Studuino モードの下の札のリンクは、押すと自分が消えるので、もう片方の札のリンクへフォーカスを移している。
  これもキーボードで押したときだけにして、マウスで押したあとの `Space` をゲームに届ける（`studuino-right-column.jsx`）。
* 練習用の基板のタッチセンサーの「押す」ボタンも同じ。マウスで押したあとの `Space` は、センサーではなくゲームに届く。
  `Tab` で移れば、これまでどおり `Space`・`Enter` を押しているあいだセンサーを押せる。
* マウスで押したあとの `Tab` は、押したボタンの次から続く（Chromium で確認。`blur()` しても、ブラウザは `Tab` の始まりの位置を覚えている）。
  ただし、マウスで開いたモーダルを閉じたあと（「練習ゲームと本番の違いを見る」など）は、画面の最初からになる。
  モーダルが、開く前にフォーカスのあった所（`body`）へ戻すため。閉じたあとの `Space` をゲームに届けるほうを選んだ。
* 対象外:
  * スプライトの一覧の項目（`<div role="button">`）。スイッチとボタンではなく、選ぶための一覧なので、upstream のままにする。
  * 右の列の外（ルビータブと日本語タブのツールバー・メニューバー）。文字を打つ画面の部品で、ゲームの操作の続きに押すものではない。
  * スプライトと背景を選ぶ画面を閉じたあと。upstream が、開いたボタンへフォーカスを戻す（`contexts/modal-focus-context.jsx`）ので、
    そのままにする。
  * 右の列のチェックボックス。上の決定のまま、マウスで押したあともフォーカスが残る。
* upstream が、フォーカスのある部品のキーも VM に渡すように変えたら、この差を外せるかを見直す。

選ばなかった案:

* `ToggleSwitch`・`>_`・練習ゲームのボタンに 1 つずつ足す: 同じ列のほかのボタンに残り、新しいボタンで忘れやすい。
* `mousedown` を `preventDefault()` してフォーカスを動かさない: コードのエディタにフォーカスがあると残ってしまい、`Space` が空白として入る。
* `handleKeyDown` で、ボタンの `Space` も VM に渡す: キーボードでボタンを押すたびに、ゲームも動いてしまう。

## 各選択肢の良い点と悪い点

### `handleKeyUp` で、チェックボックスのときだけ `preventDefault()` しない

* `+` 1 か所の直しで、エディタのすべてのチェックボックス（upstream の画面・これから足すものを含む）に効く
* `-` upstream のファイルに、マーカーで囲んだ差が入る

### チェックボックスごとに、`Space` で自分を切りかえる処理を足す

* `+` `vm-listener-hoc.jsx` を変えなくてよい
* `-` 10 以上の画面に同じ処理が要り、新しい画面で忘れやすい。upstream の画面のファイルも変えることになる

### いまのままにする

* `+` 何も変えなくてよい
* `-` キーボードだけで操作する人が、設定を変えられない
