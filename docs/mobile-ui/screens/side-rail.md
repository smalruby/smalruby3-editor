# スマホ: サイドレール（`mobile-side-rail`）

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」
- **部品**: `mobile-side-rail/mobile-side-rail.jsx`（`packages/scratch-gui/src/components/`）
- **Playwright での操作**: [`playwright.md`](../playwright.md) の「4.1」「4.2」

![side rail](../screenshots/02-code-palette-open.png)
*(コードタブと一緒に写った左 56px サイドレール)*

| パーツ              | data-testid                                | 役割                                                                                              |
| ------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| サイドレール全体    | `mobile-side-rail`                         | 入れ物。スマホの画面が出ているかは、これがあるかで見る |
| ハンバーガー (☰)    | `mobile-side-rail-menu`                    | ドロワー (`MobileDrawer`) を開く                                                                  |
| ☰ の印              | `mobile-side-rail-menu-dot`                | 提出の知らせがあるときだけ、☰ に付く。中の「提出する」は[ドロワー](drawer.md)のいちばん上 |
| 実行/停止 (▶ / ⏹)   | `mobile-side-rail-play`                    | ▶: PC の旗と同じく、書きかえた Ruby（日本語）を先にブロックへ変えてから（`src/lib/mobile-run.js`）全画面ステージ起動 + `vm.start()` + `vm.greenFlag()`。まちがいがあれば全画面にせず、ルビー（日本語）タブでまちがいを知らせる / ⏹: `vm.stopAll()` + 全画面解除 |
| コード              | `mobile-side-rail-code`                    | upstream `BLOCKS_TAB_INDEX` に切替                                                                |
| コスチューム        | `mobile-side-rail-costume`                 | upstream `COSTUMES_TAB_INDEX` に切替                                                              |
| 音                  | `mobile-side-rail-sound`                   | upstream `SOUNDS_TAB_INDEX` に切替                                                                |
| ルビー              | `mobile-side-rail-ruby`                    | Smalruby `RUBY_TAB_INDEX` に切替                                                                  |
| スプライト          | `mobile-side-rail-sprite`                  | スプライトパネルオーバーレイを開閉 (Redux ではなく親 state)                                       |
| バックパック        | `mobile-side-rail-backpack`                | バックパックの開閉。便利な機能が入のときだけ出す（PC と同じ。切にしたら開いていたバックパックも閉じる） |

active 状態は `data-active="true"` 属性で表現される (CSS 紫ハイライト)。

**設計意図**: PC では上部 `<MenuBar>` + `<TabList>` + 右ペインの三分割だが、横幅が狭い SP では同じ構成は破綻する。横向き 844×390 で確実に親指の届く左 56px に **すべて集約** したのが MobileSideRail。実行/停止は緑旗+赤丸の **1 ボタン統合** にして、SP では「編集中ステージは隠して必要なときだけ全画面で動かす」を基本フローにした。
