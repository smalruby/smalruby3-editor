# Open and save computer files with the File System Access API where it works

- User Story: smalruby/smalruby3-editor#3388
- Status: accepted
- Date: 2026-12-12
- Upstream: `packages/scratch-gui/src/lib/sb-file-uploader-hoc.jsx`, `packages/scratch-gui/src/containers/sb3-downloader.jsx`, `packages/scratch-gui/src/components/menu-bar/menu-bar.jsx`

Sorry, this is written in Japanese.

# 使えるブラウザでは、パソコンのファイルを File System Access API で開いて保存する

upstream の「コンピューターから読み込む」は `<input type="file">` でファイルを読み、「コンピューターに保存する」は
ダウンロードで保存する。作品を直すたびにダウンロードのファイルが増え（「(1)」が付く）、元のファイルに上書きできない（#3388）。
また upstream の Ctrl+S（⌘S）は、サーバーへの保存（`onClickSave`）を呼ぶ。スモウルビーにはサーバーへの保存が無いので、
Ctrl+S は何も保存しなかった。

## 判断基準や制限

- メニューの見た目（7 項目の文字・並び・幅）は upstream のまま（ADR 0008）。押したあとの手段だけを変える。
- 使えない環境（Safari・Firefox・iPad・iPhone・Android・iframe の中・書きこみを止めた Chromebook）は、いまの形のまま。
- 保存先は 1 か所（`lib/save-target.js`）で持ち、作品が差しかわったら外す（`docs/computer-file/README.md`）。
- upstream のファイルの変更は少なく、マーカーで囲み、中身は独立の部品に切り出す。

## 選択肢

- A: upstream の 3 つのファイルに、File System Access API への分かれ道だけをマーカーで足し、中身は Smalruby の部品に置く
- B: メニューに「上書き保存」などの項目を足し、upstream の項目はそのままにする
- C: upstream の HOC・コンテナを Smalruby のものに置きかえる

## 決定

**採用:** A

- 「使える環境」は、`showOpenFilePicker`・`showSaveFilePicker` があり、トップの窓で動いていることで決める（`lib/computer-file.js`）。
  自動操作のブラウザ（`navigator.webdriver`）はネイティブの選ぶ画面を操作できないので、いまの形にする（integration テストもいまの形を通る）。
- `sb-file-uploader-hoc.jsx`: 使える環境では選ぶ画面で開き（`lib/open-computer-file.js`）、選んだファイルを upstream の step 3
  （`handleChange`）へ渡す。置きかえの確かめ・読み込みは upstream のまま。`.sb3` だけ、読み込みを名乗ってから読み込み、終わったらつなぐ。
- `sb3-downloader.jsx`: Ruby をブロックへ変えたあと、ダウンロードの代わりに `lib/save-project-to-computer.js` を呼ぶ。
  使えない環境では、そこでいまのダウンロードをする。
- `menu-bar.jsx`: upstream の `handleKeyPress`（Ctrl+S でサーバーへ保存）の中身を空にし、`containers/project-save-shortcut.jsx` に任せる。
  サーバーへの保存が使えるとき（`canSave`）は、その部品が upstream と同じ `onClickSave` を呼ぶ。
- B は ADR 0008（メニューの見た目を変えない）に反する。C は upstream の取り込みのたびに、置きかえた HOC へ手で写す手間がかかる。

## 各選択肢の良い点と悪い点

### A

- `+` upstream の流れ（確かめ・読み込み・ダウンロード）が残り、取り込みでぶつかるのは分かれ道の数行だけ。
- `+` 使えない環境の動きが upstream と同じ。
- `-` upstream のファイルに分かれ道のマーカーが 3 か所増える。

### B

- `+` upstream の項目の動きは変わらない。
- `-` メニューの見た目が変わる（ADR 0008 に反する）。

### C

- `+` Smalruby の流れを 1 か所で読める。
- `-` upstream の HOC の直しを取りこみ漏れる。
