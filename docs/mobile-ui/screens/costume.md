# スマホ: コスチュームタブ

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」
- **部品**: `mobile-paint-toolbar-toggle/mobile-paint-toolbar-toggle.jsx`（`packages/scratch-gui/src/components/`）
- **Playwright での操作**: [`playwright.md`](../playwright.md) の「4.6」

## 上部ツールバー表示

![costume toolbar shown](../screenshots/05-costume-toolbar-shown.png)

横並びの paint editor。上部にツールバー (フロート配置)、左に縦のペイントツール、右に canvas、下部に bitmap 切替 + zoom。

| パーツ                                | data-testid / セレクタ                                       | 役割                                                                                           |
| ------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| 上部ツールバー (フロート)              | `[class*="paint-editor_editor-container-top"]`               | 名前 / undo/redo / 反転 / Z 順 / 色 / 線幅 / コピー / 貼付 / 削除 / 上下反転                  |
| ▲ トグル (ツールバー下端中央)         | `mobile-paint-toolbar-toggle`                                | タップでツールバーを折りたたむ                                                                |
| ペイントツール (左の縦アイコン群)     | `[class*="paint-editor_mode-selector"]` 内 `.button`         | selector / lasso / brush / eraser / fill / text / line / oval / rectangle                     |
| canvas (中央大エリア)                  | `canvas.paper-canvas_paper-canvas`                            | 描画領域                                                                                      |
| ビットマップに変換                     | upstream のボタン                                             | bitmap/vector 切替                                                                             |
| ズーム Q-/=/Q+                         | upstream `[class*="paint-editor_zoom-controls"]`             | canvas 拡大縮小                                                                                |
| コスチューム一覧 (左端列)              | upstream `[class*="selector_wrapper"]`                        | コスチューム選択 (左列 80px に縮小)                                                            |

**動作 (タップに応じて自動制御)**:

- タブ進入時: ツールバー展開状態
- canvas クリック (描画開始): 自動でツールバー折りたたみ
- ペイントツールタップ (mode-selector): 自動でツールバー展開
- ▼/▲ ハンドル: 手動切替

**設計意図**: PC は固定上部ツールバーで縦スペースを犠牲にする前提だが、SP は縦が 390px しかないので、**描画開始時は自動でツールバーを退避** して canvas を最大化する。ペイントツール (ブラシなど) を選び直すときは展開を戻すことで、操作中の指の動きと UI 表示を一致させる。

## 上部ツールバー折りたたみ

![costume toolbar collapsed](../screenshots/06-costume-toolbar-collapsed.png)

▼ ハンドルをタップした状態。ツールバー消失で canvas + ペイントツール + bitmap/zoom が縦 100% で見える。

| パーツ                  | data-testid                       | 役割                  |
| ----------------------- | --------------------------------- | --------------------- |
| ▼ トグル (上端中央)     | `mobile-paint-toolbar-toggle`     | タップで再展開        |

ペイントツールの位置はツールバー有無に関わらず固定 (= 展開時の位置)。指の下から逃げないようにするため。
