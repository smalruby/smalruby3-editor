# スマホ: ルビータブ（日本語タブも）

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」
- **Playwright での操作**: [`playwright.md`](../playwright.md) の「6」

![ruby tab](../screenshots/08-ruby.png)

Monaco Editor + ルビーツールバー。ツールバーは、SP / desktop で同じ data-testid が使える。

| パーツ                       | data-testid                                  | 役割                                                       |
| ---------------------------- | -------------------------------------------- | ---------------------------------------------------------- |
| ▶ 実行                       | `ruby-toolbar-execute`                       | 実行 (サイドレールの ▶ と機能重複)                         |
| Undo / Redo                  | `ruby-toolbar-undo` / `ruby-toolbar-redo`    | 元に戻す / やり直す                                         |
| 検索 (🔍)                    | `ruby-toolbar-search`                        | テキスト検索                                                |
| 自動置換                     | `ruby-toolbar-auto-correct`                  | 自動置換のスイッチ                                          |
| 前/次のスプライト            | `ruby-toolbar-prev-sprite` / `ruby-toolbar-next-sprite`  | スプライト切替                                              |
| ふりがな (mode tab)          | `ruby-toolbar-mode-furigana`                 | ふりがなモード                                              |
| Ruby (mode tab)              | `ruby-toolbar-mode-ruby`                     | Ruby モード                                                 |
| ・・・ (もっと)              | `ruby-toolbar-more-menu`                     | 保存 / クラス挿入 / プレビュー / 自動置換設定               |
| ・・・ の中 | `ruby-toolbar-menu-download` | Ruby スクリプト保存 |
| ・・・ の中 | `ruby-toolbar-menu-insert-class` | クラス挿入 |
| ・・・ の中 | `ruby-toolbar-menu-preview` | プレビュー |
| ・・・ の中 | `ruby-toolbar-menu-auto-correct-settings` | 自動置換設定 |
| ・・・ の中 | `ruby-toolbar-menu-auto-correct` | 自動置換のスイッチの項目（ツールバーに入りきらないときだけ。日本語タブではひらがなの表示の 744×1133 など） |
| 行番号と罫線 | `ruby-toolbar-rules` | 行番号と罫線のスイッチ（日本語タブ） |
| ・・・ の中 | `ruby-toolbar-menu-rules` | 行番号と罫線のスイッチの項目（日本語タブ・⋯ メニュー） |
| スプライトを名前で検索 | `ruby-toolbar-sprite-search` | スプライト検索 (SP 非表示) |

PC のルビーツールバーには「スプライトを名前で検索」入力欄があるが、SP では `display: none` で省略 (横幅不足)。スプライト切替は ← / → ボタンとスプライトタブ経由。

**ツールバーが欄に入りきらないとき**: `ruby-toolbar-prev-sprite` / `ruby-toolbar-next-sprite` / `ruby-toolbar-sprite-search` は、ツールバーが欄に入りきらないとき（768×1024 の iPad の縦持ちで、日本語の表示のときなど）は DOM から外れる（`docs/ruby-editor/README.md` の「ruby-toolbar の操作」）。

768×1024 の日本語タブでは、問題の約束を外してもまだ入りきらないので、`ruby-toolbar-rules` も DOM から外れ、`⋯` メニューの `ruby-toolbar-menu-rules`（`role="switch"`・`aria-checked`）で切りかえる（`docs/dncl/tab.md` の「日本語タブのツールバーとメニュー」）。

**日本語タブのコンソール**: 日本語タブではステージの代わりにコンソールを出すが、SP の編集中はステージの欄ごと隠れているので見えない。そこで、日本語タブのプログラムが `表示する` で行を出したり `【外部からの入力】` で答えを待ったりしたら、**全画面ステージ ([コードタブ](code.md)の「▶ で全画面ステージ」と同じ再生の画面) に移して**コンソールと入力欄を見せる (`src/components/mobile-gui/use-console-play-view.js`)。行の表示で移るのは 1 回の実行で 1 度だけ (全画面解除で編集に戻ったあとは、続きの行で引き戻さない)。答えの待ちは、答えをコンソールでしか入れられないので毎回移る。サイドレールの ⏹ で止めて編集に戻る。
