# Keep the first screen like the textbook and show added features only when needed

- User Story: smalruby/smalruby3-editor#4192
- Status: proposed
- Date: 2026-12-18
- Upstream: packages/scratch-gui/src/components/menu-bar/settings-menu.jsx, packages/scratch-gui/src/components/menu-bar/menu-bar.jsx, packages/scratch-gui/src/components/gui/gui.jsx, packages/scratch-gui/src/containers/gui.jsx, packages/scratch-gui/src/containers/blocks.jsx

Sorry, this is written in Japanese.

# 最初の画面を教科書にそろえ、増えた機能は要るときだけ出す

授業では、教科書の「Scratch を始める」画面を見ながら操作する。スモウルビーは Scratch に機能を足してきたので、
最初の画面に教科書に無いボタン（パレットをたたむ・カメラ・「クラス」・コードの上のリンク）が並び、
設定のアイコンも最初期の教科書の「地球儀」と違って、生徒と先生が止まっていた。

## 判断基準や制限

* 検索やブックマークで開いた人には、教科書と同じ、シンプルな画面を出し続ける。画面は 1 つにする（モードで分けない）。
* 増えた機能は消さない。要るときに出せるようにする。
* Chromebook は縦が 600 しかない。舞台の大きさ・スプライトの欄は変えない。
* upstream のファイルの変更は小さくする。

## 選択肢

* A: 1 つの画面のまま、増えた機能を「便利な機能」の入・切と「一度使ったら出す」で隠す。
* B: 「教科書モード」と「ふつうのモード」の 2 つの画面にする。
* C: いまのまま。

## 決定

**採用:** A

* B は、どちらのモードかで画面が変わり、先生が生徒に同じ説明をできなくなる。
* 設定のメニューの中身は upstream のまま、アイコンだけを地球儀に見える形にする。足す項目（便利な機能・クラスに参加・表示を最初に戻す）は
  Smalruby だけの部品 `textbook-settings-items.jsx` にまとめ、upstream のファイルには差しこむ 1 か所だけを足す。
* upstream の「設定」の文字（`gui.menuBar.settings`）は、アイコンの `alt` と `title` に残す。
* 規則と値は `docs/design-system/textbook-layout.md`。これからトップの画面を変えるときは、クラス管理でオンにしたクラスにだけ有効にする。

## 各選択肢の良い点と悪い点

### A

* `+` 検索で開いた人の画面が教科書と同じになる。
* `+` 増えた機能は、設定のメニューの 1 か所から出せる。
* `-` 便利な機能を知らない人は、パレットをたたむ・カメラ・バックパックに気づかない。

### B

* `+` 2 つの画面をそれぞれ作りこめる。
* `-` 同じ URL で画面が違い、説明と問い合わせが難しくなる。

### C

* `+` 変えなくてよい。
* `-` 教科書の手順で止まる生徒・先生が残る。
