# Let Space switch the checkboxes of the editor

- User Story: smalruby/smalruby3-editor#4786
- Status: accepted
- Date: 2026-12-24
- Upstream: packages/scratch-gui/src/lib/vm-listener-hoc.jsx, packages/scratch-gui/test/unit/util/vm-listener-hoc.test.jsx

Sorry, this is written in Japanese.

# エディタのチェックボックスを Space で切りかえられるようにする

upstream の `vm-listener-hoc.jsx` の `handleKeyUp` は、対象が `document` / `body` でない `keyup` をすべて `preventDefault()` する。
ブラウザは、チェックボックスを `Space` の `keyup` の既定の動きで切りかえるので、エディタの中のチェックボックスは、
`Tab` でフォーカスが届いても `Space` で切りかわらない（`Enter` では、もともと切りかわらない）。キーボードだけでは操作できない。

## 判断基準や制限

* `keyup` は、いつも VM に届ける。ほかの場所で押し始めたキーが、押したままになるのを防ぐため。
* ボタン（`<button>`）の動きは変えない。ボタンをマウスで押した直後に、ゲームのつもりで `Space` を押すことが多く、もう一度押されると困る。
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
