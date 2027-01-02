# スマホ: スプライトタブ（`mobile-sprite-panel`）

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」
- **部品**: `mobile-sprite-panel/mobile-sprite-panel.jsx`（`packages/scratch-gui/src/components/`）

![sprite panel](../screenshots/09-sprite-panel.png)

サイドレールの「スプライト」をタップすると編集エリアにオーバーレイで開く。upstream `<TargetPane>` を再利用しつつ、`<SpriteLibrary>` モーダルだけは抑止 (二重描画回避: `hideSpriteLibrary` prop を upstream `target-pane.jsx` に追加)。

| パーツ                       | data-testid                                            | 役割                                                            |
| ---------------------------- | ------------------------------------------------------ | --------------------------------------------------------------- |
| パネル全体                   | `mobile-sprite-panel`                                  | コンテナ                                                        |
| スプライト情報 (上部)        | upstream `<SpriteInfo>`                                | 名前 / x / y / 表示・非表示 / 大きさ / 向き                     |
| スプライト一覧 (左の大エリア) | upstream `<SpriteList>`                                | スプライト選択 / 削除 (× アイコン)                              |
| 「+」 FAB (左下)             | upstream `<ActionMenu>`                                | スプライト追加 (Choose / Paint / Surprise / Upload)             |
| ステージ列 (右 80px)         | upstream `<StageSelector>`                             | ステージ背景の管理 + 「+」 で背景追加                           |

`stageSize="middle"` を強制してフルセットの SpriteInfo (大きさ・向き含む) を表示。PC の右ペイン 270px 幅では `small` で名前 + x/y のみだったので、SP の方がリッチ。

スプライト一覧・追加の FAB・ステージ列は、upstream のセレクタで指す。
