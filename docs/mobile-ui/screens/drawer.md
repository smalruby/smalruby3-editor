# スマホ: ハンバーガードロワー（`mobile-drawer`）

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」
- **部品**: `mobile-drawer/mobile-drawer.jsx`（`packages/scratch-gui/src/components/`）
- **Playwright での操作**: [`playwright.md`](../playwright.md) の「4.3」

![drawer](../screenshots/10-drawer.png)

サイドレール左上の ☰ をタップすると左から slide-in。
閉じているあいだも画面の外に描いてあるので、`inert` を付けて、`Tab`・スクリーンリーダーで中へ入らないようにしている。

| パーツ                                  | data-testid                                       | 役割                                                              |
| --------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------- |
| ドロワー本体 | `mobile-drawer` | slide-in のパネル |
| 閉じるボタン (×)                        | `mobile-drawer-close`                             | ドロワーを閉じる                                                  |
| 背景タップ                              | `mobile-drawer-backdrop`                          | ドロワーを閉じる                                                  |
| 新しいプロジェクト                      | `mobile-drawer-new`                               | `requestNewProject(false)` を dispatch                            |
| Google Drive から開く                   | `mobile-drawer-open-google-drive`                 | Google Drive 選択                                                  |
| パソコンから開く                        | `mobile-drawer-open-device`                       | upstream `SBFileUploaderHOC` 起動                                  |
| Scratch から開く                        | `mobile-drawer-open-scratch`                      | Scratch URL 入力                                                   |
| 保存                                    | `mobile-drawer-save`                              | PC の「直ちに保存」・Ctrl+S と同じ（つながり先へ保存。無ければ「コンピューターに保存する」） |
| 名前を付けて保存                        | `mobile-drawer-save-as`                           | 新しいファイルに保存（Google ドライブの作品はドライブにコピー、それ以外は「コンピューターに保存する」） |
| ターボモード                            | `mobile-drawer-turbo-mode`                        | turbo mode の on/off                                               |
| クラスルーム                            | `mobile-drawer-classroom`                         | 生徒モードでクラスルーム参加                                       |
| メッシュ                                | `mobile-drawer-mesh`                              | Mesh v2 接続                                                       |
| メッシュの状態と履歴 | `mobile-drawer-mesh-status` | 状態と履歴のウィンドウを開く（meshV2 を読み込んだときだけ） |
| 言語切替                                | `mobile-drawer-locale-${code}`                    | 各 locale の選択 (`ja`, `ja-Hira`, `en` など)                      |
| Ruby バージョン切替                     | `mobile-drawer-ruby-version-${version}`           | Ruby v1 / v2                                                       |
| クラス管理                              | `mobile-drawer-classroom-management`              | 教師モード (教師が認証済みのとき)                                  |
| 便利な機能を使ってみる                  | `mobile-drawer-handy-features`                    | 「設定」の中。PC の設定のメニューと同じ入・切（✓）。`aria-pressed`。バックパックに中身があるあいだは押せない（`aria-disabled`・不透明度 0.5） |
| 設定のリセット                          | `mobile-drawer-toggle-settings-reset`             | 「設定」の中。押すと下の 2 つが開く。バックパックに中身があるあいだも開ける |
| 表示の設定をリセット...                 | `mobile-drawer-reset-display`                     | 「設定のリセット」の中。PC と同じく確かめてから戻す。バックパックに中身があるあいだは非活性（`aria-disabled`・`title` で理由。押しても何も起きない・アラートは出さない） |
| すべての設定と記録をリセット...         | `mobile-drawer-reset-all`                         | 「設定のリセット」の中。ドロワーを閉じて確かめの画面（全画面・`reset-all-dialog`）を開く。バックパックに中身があるあいだは非活性（`aria-disabled`・`title` で理由） |
| トグル系メニュー (アコーディオン)       | `mobile-drawer-toggle-${key}`                     | 開け閉め。`key` は `file-open`・`settings`・`help` と、「設定」の中の `settings-language`・`settings-ruby`・`settings-reset` |
| PC モードに切り替える | `mobile-drawer-switch-to-desktop` | 表示モードを desktop に固定する（[`ui-ux.md`](../ui-ux.md) の「ユーザーによる表示モードの固定」） |
| レッスン | `mobile-drawer-lessons` | レッスン表を開く |
| ヘルプ > スモウルビーについて | `mobile-drawer-help-about` | 「ヘルプ」の中 |
| ヘルプ > ウェルカムをもう一度見る | `mobile-drawer-help-show-welcome` | 「ヘルプ」の中 |
| ヘルプ > 不具合を報告 | `mobile-drawer-help-report-bug` | 「ヘルプ」の中。報告の送り先が設定されているビルドだけ |

クラスに参加中は、ドロワーのいちばん上に「提出する」(`classroom-menu-submit`・`data-placement="drawer"`) が出る（定義は [`docs/classroom/testing.md`](../../classroom/testing.md) の「メニューバー」）。

**設計意図**: PC `<MenuBar>` の機能を SP では **このドロワーに集約**。アコーディオン化することで、横幅 300px 弱でも縦に伸ばさず収まる構成にしてある。

**Google ドライブへの保存の知らせ**: ドロワーの「保存」「名前を付けて保存」で Google ドライブに保存しているあいだは、画面の上のアラート（[`docs/design-system/components/alerts.md`](../../design-system/components/alerts.md) の成功の色）に「プロジェクトを保存中...」（くるくる。`google-drive-saving-alert`）を出し、終わったら「プロジェクトが保存されました。」（`google-drive-saved-alert`。5 秒で消える）に置きかえる。失敗したら「保存中」を閉じる（自動保存がログイン切れで止まったときの知らせは [`docs/google-drive/README.md`](../../google-drive/README.md) の「失敗の知らせ」）。SP にはメニューバーの保存の表示が無く、ドロワーは押すと閉じるため、知らせが無いと子どもが何度も押してコピーを重ねて作ってしまう。スマホモードの案内バーが出ているときは、知らせはバーの下に出る。画面の上のアラートの容器（コンピューターのファイルの知らせを含む）は、左をサイドレールの幅（56px）と 8px だけ空け、右も 8px 空けて、知らせをレールの右から始める（`mobile-gui.css`。余白は案内バーとそろえる）。空けないと、縦向きで画面の幅いっぱいになる知らせの頭がレールの下に隠れる。保存の状態はドロワーを包む `GoogleDriveSaverHOC` が持ち、知らせの判断は `src/lib/google-drive-save-alert.js`、知らせの定義は `src/lib/alerts/index.jsx`（ドロワーの外に出る）。
