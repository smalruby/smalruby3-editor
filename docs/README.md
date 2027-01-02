# smalruby3-editor 機能ドキュメント

smalruby3-editor の機能ドキュメントは **ユーザーストーリー単位** で 1 機能 = 1 ディレクトリにまとめている。

各 `docs/<feature>/` は scratch-gui を起点に、scratch-vm（拡張機能・ランタイム）、`infra/`（API・relay）、`ruby/`（gem）を**横断的に参照**する統合ドキュメント。「この機能を知りたければここだけ見れば OK」を目指す。

体系の設計経緯と運用方針は **Issue [#610](https://github.com/smalruby/smalruby3-editor/issues/610)** および **`.claude/rules/documentation.md`** を参照。

## 先生と学習者向けのページ

スモウルビーを使う先生と学習者に向けて書いたページ。ほかのページ（開発者向け）より、やさしい言葉で書いている。

- [ブロックと Ruby の対応](ruby-editor/blocks-and-ruby.ja.md) — ブロックと Ruby の行き来のしかたと、よく使うブロックの Ruby の書き方（公開: `https://smalruby.app/guide/blocks-and-ruby/`）
- [アーテックロボの使い方](extension-smalrubot-s1/guide.ja.md) — Studuino を準備して、ブロックや Ruby で動かす（公開: `https://smalruby.app/guide/artec-robo/`）
- [最初の画面の変わったところ](design-system/first-screen.ja.md) — 先生向け。「クラス」・便利な機能の出し方と、表示の戻し方（公開: `https://smalruby.app/guide/first-screen/`）
- [小学生から楽しむ きらきら Ruby プログラミング](lessons/kirakira-ruby.ja.md) — 本の紹介。いまの画面とちがうところと、レッスンのつづきを学べる本の章（公開: `https://smalruby.app/guide/kirakira-ruby/`）
- [高校の「情報」を、スモウルビーで学ぶ（無料）](lessons/high-school-joho.ja.md) — 高校の「情報」を学べるコースの案内（公開: `https://smalruby.app/guide/high-school-joho/`）

この 4 つは smalruby.app の「使い方」（`/guide/`）として公開している。作り方と決まりは [`docs-site/`](docs-site/README.md)。
- [Smalruby 言語仕様](smalruby-language-spec.ja.md) / [拡張機能](smalruby-language-spec-extensions.ja.md) — 使える Ruby の書き方と、すべての命令の一覧

## 機能ドキュメント一覧

> 凡例:
> - 🆕 **Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能
> - 🔧 **upstream 改良** — upstream にあるが Smalruby で機能を改良・拡張している
> - ⬆️ **upstream そのまま** — upstream の実装をほぼそのまま利用
> - ⏳ 執筆未着手 / ✏️ 執筆中 / ✅ 執筆完了

### A. コアエディタ系

| 機能 | upstream 区分 | 状態 |
|---|---|---|
| [`project-management/`](project-management/) — プロジェクト新規作成・読込・保存・タイトル編集・URL ローダー・SB3 ダウンロード | 🔧 改良 | ✅ |
| [`block-editor/`](block-editor/) — ブロックパレット・ツールボックス・ワークスペース・変数モニター・カスタムブロック | 🔧 改良 | ✅ |
| [`stage/`](stage/) — ステージ表示・緑旗/停止・ステージサイズ・背景・watermark・表示モード | 🔧 改良 | ✅ |
| [`sprite/`](sprite/) — スプライト一覧・選択・追加・座標/向き/サイズ編集 | ⬆️ そのまま | ✅ |
| [`costume/`](costume/) — コスチュームタブ・ペイントエディタ・コスチュームライブラリ・コスチューム操作ブロック | ⬆️ そのまま | ✅ |
| [`sound/`](sound/) — 音タブ・サウンドエディタ・サウンドライブラリ・録音・音操作ブロック | ⬆️ そのまま | ✅ |

### B. Smalruby 独自エディタ機能

| 機能 | upstream 区分 | 状態 |
|---|---|---|
| [`ruby-editor/`](ruby-editor/) — Ruby タブ・Monaco・ruby-toolbar・ruby-generator・ruby-to-blocks-converter | 🆕 独自 | ✅ |
| [`furigana/`](furigana/) — ふりがな表示モード | 🆕 独自 | ✅ |
| [`dncl/`](dncl/) — 日本語プログラミング (DNCL) モード | 🆕 独自 | ✅ |
| [`rubytee/`](rubytee/) — ルビティー（「生成AI に相談」の［ルビティーにまかせる］。scratch-gui + infra 統合） | 🆕 独自 | ✅ |
| [`backpack/`](backpack/) — バックパック (mesh v1 → v2 移行ロジック含む) | 🔧 改良 | ✅ |

### C. 統合・連携機能

| 機能 | upstream 区分 | 状態 |
|---|---|---|
| [`google-drive/`](google-drive/) — Google Drive 保存・読込 | 🆕 独自 | ✅ |
| [`classroom/`](classroom/) — クラスルーム機能 | 🆕 独自 | ✅ |
| [`play/`](play/) — 作品をスマホで見せる: QR コードと合言葉を出す窓と、開いた作品を動かすスマホのページ（`/play/`）。先生向けの説明は[手引き](classroom/teacher-guide.md#作品をスマホで見せる) | 🆕 独自 | ✅ |
| [`standard-assignments/`](standard-assignments/) — 標準課題（`assignments/`。授業 1 時間ごとのワークシート・評価規準を CC0 で公開） | 🆕 独自 | ✏️ |
| [`mesh-v2/`](mesh-v2/) — Mesh v2 ネットワーク | 🆕 独自 | ✅ |
| [`device-connection/`](device-connection/) — connection-modal 共通基盤 | 🔧 改良 | ✅ |

### D. 拡張機能

| 機能 | upstream 区分 | 状態 |
|---|---|---|
| [`extension-music/`](extension-music/) | ⬆️ そのまま (Smalruby ランタイム ✅) | ✅ |
| [`extension-pen/`](extension-pen/) | ⬆️ そのまま (Smalruby ランタイム ✅) | ✅ |
| [`extension-video-sensing/`](extension-video-sensing/) | ⬆️ そのまま | ✅ |
| [`extension-face-sensing/`](extension-face-sensing/) | ⬆️ そのまま | ✅ |
| [`extension-text2speech/`](extension-text2speech/) | ⬆️ そのまま | ✅ |
| [`extension-translate/`](extension-translate/) | ⬆️ そのまま | ✅ |
| [`extension-makeymakey/`](extension-makeymakey/) (`defaultHidden: true`) | ⬆️ そのまま | ✅ |
| [`extension-microbit/`](extension-microbit/) (`defaultHidden: true`) | ⬆️ そのまま | ✅ |
| [`extension-microbit-more/`](extension-microbit-more/) | 🆕 独自 | ✅ |
| [`extension-gdxfor/`](extension-gdxfor/) (`defaultHidden: true`) | ⬆️ そのまま | ✅ |
| [`extension-ev3/`](extension-ev3/) (`defaultHidden: true`) | ⬆️ そのまま | ✅ |
| [`extension-boost/`](extension-boost/) (`defaultHidden: true`) | ⬆️ そのまま | ✅ |
| [`extension-wedo2/`](extension-wedo2/) (`defaultHidden: true`) | ⬆️ そのまま | ✅ |
| [`extension-mesh-v2/`](extension-mesh-v2/) | 🆕 独自 | ✅ |
| [`extension-smalrubot-s1/`](extension-smalrubot-s1/)（アーテックロボ・Studuino 基板／旧 スモウルボットS1） | 🆕 独自 | ✅ |
| [`studuino-mode/`](studuino-mode/) — Studuino モード（プログラムを hex にして Studuino 単体で動かす。設計） | 🆕 独自 | ✏️ |
| [`extension-koshien/`](extension-koshien/) | 🆕 独自 | ✅ |
| [`extension-smalruby-ruby/`](extension-smalruby-ruby/) | 🆕 独自 | ✅ |
| [`extension-tm2scratch/`](extension-tm2scratch/) | 🆕 独自 | ✅ |
| [`extension-g2s/`](extension-g2s/) | 🆕 独自 | ✅ |
| [`extension-speech2text/`](extension-speech2text/) | ⬆️ そのまま (GUI 未登録) | ✅ |

### E. UI 基盤・体験

| 機能 | upstream 区分 | 状態 |
|---|---|---|
| [`mobile-ui/`](mobile-ui/) — モバイル/タブレット UI 全般（旧 `docs/sp/`） | 🆕 独自 | ✅ |
| [`menu-bar/`](menu-bar/) — メニューバー・言語切替・アカウントメニュー・「?」メニュー（チュートリアル / デバッグの入口） | 🔧 改良 | ✅ |
| [`tutorial/`](tutorial/) — cards・tips-library・tutorial-onboarding・classroom-tutorial | 🔧 改良 | ✅ |
| [`lessons/`](lessons/) — コース › レッスン › チャレンジのデータ・端末への記録・レッスンモード | 🆕 独自 | ✏️ |
| [`alerts/`](alerts/) — alerts・crash-message・error-boundary・coming-soon・browser/webgl-modal | ⬆️ そのまま | ✅ |
| [`settings/`](settings/) — Ruby バージョン切替・各種設定永続化 | 🔧 改良 | ✅ |
| [`screenshot/`](screenshot/) — blocks-screenshot・ruby-screenshot | 🆕 独自 | ✅ |
| [`design-system/`](design-system/) — 上流の GUI のデザイントークン・部品の形と、独自の画面のための別名（`smalruby-tokens.css`） | 🔧 改良 | ✏️ |
| [`analytics/`](analytics/) — GA の計測（GTM / GA4 の設定のいまの状態・新しい計測を足す手順） | 🔧 改良 | ✅ |

### F. 開発者向け（パッケージ内部仕様 / インフラ）

| ドキュメント | 内容 |
|---|---|
| [`scratch-vm/`](scratch-vm/) — VM 内部仕様 (Runtime / Sequencer / Thread / Target / Blocks / Extensions / Serialization / Blocks Runtime) | 開発者向け（Issue #620 完了） |
| [`infra/`](infra/) — AWS CDK インフラ全体 (mesh-v2 / rubytee-relay / classroom / smalruby-api の横断ドキュメント) | 開発者・運用向け（Issue #625） |
| [`hosting/`](hosting/) — 本番 smalruby.app の配信（GitHub Pages → S3 + CloudFront の計画・切り替えと戻し方・費用） | 開発者・運用向け |
| [`repo-stats/`](repo-stats/) — GitHub の star と訪問（views・clones・参照元）の記録と月ごとのまとめ | 運用向け |
| [`smalruby3-gem/`](smalruby3-gem/) — Ruby SDL2 デスクトップランタイム (`ruby/smalruby3/`) | gem 開発者向け（Issue #625 Phase 2） |
| [`scratch-render/`](scratch-render/) — WebGL ステージレンダラー内部仕様 | レンダラー開発者向け（Issue #625 Phase 4） |
| [`scratch-svg-renderer/`](scratch-svg-renderer/) — SVG 前処理パッケージ内部仕様 | レンダラー開発者向け（Issue #625 Phase 4） |

### その他

- [`personas/`](personas/) — ペルソナ（技術の先生・中 2 の生徒）と、機能を見る 3 つの観点（機能性・安全性・操作性）。設計・レビュー・リリース確認の 2 回目で使う
- [`github-presence/`](github-presence/) — GitHub のリポジトリの見た目（英語と日本語の README の画像・説明・topics・social preview の案と撮り直し方）
- [`discussions/`](discussions/) — GitHub Discussions（Feedback・Announcements・ADR・General）の使いかた・id・ラベル。置き場は smalruby3-editor だけ
- [`outreach/`](outreach/) — 発信の候補（awesome リスト・記事・SNS・Ruby と教育のコミュニティ）の一覧と決まり、英語と日本語の文案。投稿は人間がする
- [`seo/`](seo/) — 検索から人を集める（検索に載せるページの一覧・狙う検索語・`<head>` の決まり・sitemap と robots.txt・Search Console・GA4 での確かめ方）
- [`ads/`](ads/) — Google 検索広告を出すかの検討の材料（Ad Grants の条件・狙う語・広告の文・飛び先と計測・費用と効果の見込み・設定の手順）
- [`docs-site/`](docs-site/) — `docs/` の先生と学習者向けのページを smalruby.app の「使い方」（`/guide/`）として公開するしくみ（ビルド・URL・リンクの付けかえ）
- [`school-setup/`](school-setup/) — 学校で導入するときの設定（通信を許可する宛先・Google の管理コンソール・Chrome のポリシー・Microsoft Entra ID）。学校の管理者に伝える表
- [`security/data-placement.md`](security/data-placement.md) — データの置き場の方針（一時的な状態はブラウザ・一人ひとりの情報をサーバーに持たない）
- [`architecture-overview.md`](architecture-overview.md) — モノレポ全体のアーキテクチャ概要 (パッケージ・インフラ・gem の関係 1 枚図)
- [`adr/`](adr/) — Architecture Decision Records (Smalruby 独自の ADR)
- [`maintenance/host-development.md`](maintenance/host-development.md) — ホスト（人間の Mac）で作業するときの手引き（道具の版・重いときの見方・ディスクの片づけ）
- [`maintenance/ci-runners.md`](maintenance/ci-runners.md) — GitHub Actions の runner の版固定（`ubuntu-latest` を使わない）
- `smalruby-language-spec*.md` — Smalruby 言語仕様（機能 docs とは別カテゴリ）
- `smalruby-dncl-spec.ja.md` — DNCL モードの言語仕様
- [`../CONTRIBUTING.md`](../CONTRIBUTING.md) — 新規参加者向けの入口

## ドキュメント執筆テンプレート

新しい機能ドキュメントを書くときは [`_template.md`](_template.md) をコピーして使う。
