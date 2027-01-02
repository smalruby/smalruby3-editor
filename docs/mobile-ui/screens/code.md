# スマホ: コードタブ

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」
- **部品**: `palette-toggle/palette-toggle.jsx`（`packages/scratch-gui/src/components/`）
- **Playwright での操作**: [`playwright.md`](../playwright.md) の「4.2」「5」

パレットの開け閉めのボタンは、SP では紫拡大版のスタイルになるが、PC と同じ data-testid で指せる。

## パレット展開

![code palette open](../screenshots/02-code-palette-open.png)

ブロックパレット (左カテゴリリスト + ブロック群) + ワークスペース (右の dotted area) の構成。

| パーツ                                 | data-testid / セレクタ                                          | 役割                                                          |
| -------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| パレットトグル (`<` 紫ハンドル)        | `palette-toggle-button`               | パレット表示/非表示。SP では紫 56×28 に拡大 (タッチ確実化)   |
| カテゴリ一覧                           | `.blocklyToolboxDiv`                                            | upstream Blockly のカテゴリ                                   |
| ブロック一覧                           | `.blocklyFlyout`                                                | upstream Blockly のフライアウト                               |
| ワークスペース                         | `.blocklySvg`                                                   | ブロック配置用                                                |
| ズーム +/-/=                           | upstream の `.blocklyZoom`                                       | ワークスペース拡大縮小                                        |
| 拡張機能追加 (左下 +)                  | `.extension-button-container`                                    | upstream のまま                                                |

**desktop 版との違い**: `gui_tab-list-container` を `display: none`、`gui_stage-and-target-wrapper` を `flex: 0 0 0` で潰し、Mobile では編集に集中した 1 ペインにする。`<MenuBar>` は MobileSideRail に置き換わる。

## パレット折りたたみ

![code palette closed](../screenshots/03-code-palette-closed.png)

`<` ハンドルをタップしてパレットを左に隠した状態。ワークスペースが viewport 全幅に広がる。

| パーツ                          | data-testid                                       | 役割                            |
| ------------------------------- | ------------------------------------------------- | ------------------------------- |
| パレット復活ハンドル (`>` 紫)   | `palette-toggle-button` | タップで再度パレット表示        |
| ワークスペース                  | `.blocklySvg`                                     | 全幅で広がる                    |

**設計意図**: SP の横向きでも 844px しかなく、パレット 200px + ワークスペース 644px ではブロック配置が窮屈。トグルで全幅 788px (= 844 - 56) を取り戻すことで、長いプログラムも組める。トグル位置はサイドレールの紫色と揃え、視認性を上げてある。

PC の画面では、このハンドル・カメラ・バックパックは「便利な機能を使ってみる」が入のときだけ出る（[教科書の画面を崩さない](../../design-system/textbook-layout.md)）。スマホの画面では、狭い画面でコードの場所を空けたいので、このハンドルだけはいつも出す。カメラとバックパックは PC と同じく入のときだけ出す（切りかえはドロワーの「設定」。フラグは PC と共通）。スマホの画面から PC の画面へ移るとき、便利な機能が切なら、たたんだパレットを開く（PC の画面にはハンドルが無いため）。

## ▶ で全画面ステージ

![code fullscreen stage](../screenshots/04-code-fullscreen.png)

▶ をタップするとステージが viewport 全画面で起動 (緑旗自動実行)。サイドレールは残るので「⏹」で戻れる。

| パーツ                       | data-testid                                | 役割                                              |
| ---------------------------- | ------------------------------------------ | ------------------------------------------------- |
| 停止ボタン (⏹ 赤)            | `mobile-side-rail-play`                    | サイドレールに残る。タップで全画面解除 + `vm.stopAll()` |
| ステージ menu の緑旗・赤丸   | upstream `.green-flag` / `.stop-all`       | 全画面でも使える                                  |
| 全画面解除トグル (右上)      | upstream `.full-screen-button`             | upstream のまま                                    |
