---
paths:
  - "packages/scratch-gui/"
  - "packages/scratch-gui/*"
  - "packages/scratch-gui/**/*"
description: "scratch-gui の基本的な開発コマンド、ビルド、ディレクトリ構成。Docker コマンド、ビルド手順、パッケージ構成を参照する際に使用。"
---

# scratch-gui Development

**CRITICAL**: All npm commands for scratch-gui MUST be run inside Docker containers using the `app` service.

## Package Commands

All commands are run from `/app/packages/scratch-gui` inside the container.

### Installation

```bash
docker compose run --rm app bash -c "cd /app/packages/scratch-gui && npm install"
```

### Development Server

The development server is started automatically via the monorepo root:

```bash
docker compose up app
```

Access at: http://localhost:8601

### Build

```bash
# Development build (faster, for integration testing)
docker compose run --rm app bash -c "cd /app/packages/scratch-gui && npm run build:dev"

# Production build
docker compose run --rm app bash -c "cd /app/packages/scratch-gui && npm run build"

# Standalone build (embeddable version)
docker compose run --rm app bash -c "cd /app/packages/scratch-gui && npm run build:dist-standalone"
```

**Note**: Production builds take ~300 seconds. Use `build:dev` for development and testing.

## Key Directories

- `src/`: React components and application code
  - `containers/ruby-tab/`: Ruby code editor integration (Monaco Editor + tab switching)
  - `lib/ruby-to-blocks-converter/`: Ruby AST → Scratch blocks conversion logic
  - `lib/ruby-generator/`: Scratch blocks → Ruby code generation
  - `lib/prism-parser.js`: `@ruby/prism` WebAssembly loader (browser + Node.js)
  - `lib/ruby-parser.js`: High-level Ruby parsing interface
- `test/`: Test files
  - `test/unit/`: Unit tests (jest)
  - `test/integration/`: Integration tests (jest + Selenium)
  - `test/smoke/`: Smoke tests

## Google Drive Integration

Setup instructions: `docs/google-api-setup.md`

Required environment variables:
- `GOOGLE_CLIENT_ID`: OAuth 2.0 client ID
- `GOOGLE_API_KEY`: API key for Picker API

Set in `.env` file at project root and restart container:

```bash
docker compose restart app
```

## PWA (Progressive Web App)

PWA としてインストールできるように、Web App Manifest だけを出す（`webpack.config.js` の
`pwaManifestPlugin()`・`webpack-pwa-manifest`）。service worker（Workbox の GenerateSW）と
precache は出さない。`pages/service-worker.js` は、以前に登録された service worker を外すための
もの（自分を登録解除してキャッシュを消すだけ）で、fetch ハンドラを足さない。オフライン対応を
入れるときは、CloudFront からの配信に合う形で別に設計する（全ファイルの precache に戻さない）。

## Rubytee (AI Code Assistant)

Rubytee（ルビティー）は Anthropic Claude API を利用した AI 機能。コードタブの「生成AI に相談」の
［ルビティーにまかせる］から使う（Ruby タブの Ruby・ふりがなモードでも同じパネルから出る。ルビティー専用のボタンやチャットは無い）。全体は `docs/rubytee/README.md`。

### Key Files

| ファイル | 説明 |
|---------|------|
| `src/lib/genai-takeover.js` | ルビティーに送る文の組み立て・relay の呼び出し（ジョブの問い合わせ） |
| `src/containers/genai-concierge.jsx` | 「生成AI に相談」のパネル（［ルビティーにまかせる］は `genai-answer-steps.jsx`） |

### 同意は先生側（生徒の画面では取らない）

AI 機能はクラス管理で先生が有効にしたクラスの生徒だけが使える。条件は先生が有効にするときに
確かめるので、［ルビティーにまかせる］は同意画面を出さずにすぐ始まる（生徒向けの同意ダイアログと
`smalruby:rubyteeConsent` は廃止）。開発用の `?features=genai` は dev server とブランチプレビュー
だけで効く（`isGenaiDevFlag`）。

### Environment Variables

- `RUBYTEE_RELAY_ENDPOINT`: Relay API のエンドポイント URL（webpack で注入、monorepo root `.env` に設定）
- ローカル開発: stg エンドポイントを使用（prod は CORS で localhost を許可しない）

## Smalruby 独自コードの実装規約（現行実装から導出）

### Redux reducer の登録は `smalruby-registry.ts` 経由

- Smalruby 独自 reducer は **`src/reducers/smalruby-registry.ts`** の `smalrubyReducers` /
  `smalrubyInitialState` に登録する。upstream の `gui.ts` は registry を spread する
  マーカー付き 3 行だけで済む（upstream 差分を増やさない）。
- **既存例外**: `block-display` と `extension-filter` の 2 つは歴史的経緯で `gui.ts` に
  直接 import されている（しかもマーカー外）。**この形式を真似ない**（新規は registry 経由）。
- reducer ファイルの形: action type は `'scratch-gui/<domain>/<ACTION>'` prefix、
  `reducer as default` + `initialState as <domain>InitialState` + action creators を
  named export（例: `src/reducers/dncl-mode.js`）。

### localStorage キーは `smalruby:` prefix + SSR ガード

- キーは **`smalruby:<camelCaseName>`**（例: `smalruby:dnclMode` / `smalruby:rubyVersion` /
  `smalruby:classroom`）。モジュール定数化して使う。
- アクセスは必ず `typeof window !== 'undefined' && window.localStorage` ガード付き。
- **settings モジュールパターン**: ユーザー設定は `src/lib/settings/<name>/` に
  `index.js`（定数 + `defineMessages` + map）と `persistence.js`
  （`STORAGE_KEY = 'smalruby:<name>'` + `detectXxx()` / `persistXxx()`）を対で置く
  （ruby-version / display-mode / theme / color-mode が同構造）。新しいユーザー設定は
  この形に合わせる。

### URL パラメータの正典パーサは `src/lib/url-params.js`

- URL パラメータは **`getUrlParams()`（キャッシュ付き）に一元化**されている。個別に
  `URLSearchParams` を直接パースする実装を追加しない（新パラメータは url-params.js に足す）。
- 現行パラメータ: `no_beforeunload` / `tab` / `ruby_version` / `rubyMode`（alias:
  DNCL=`dncl|dnclv2|ja|japanese`、furigana=`rubi|furigana`）/ `features` / `classcode`
  （`clearClasscode()` で一回消費）/ `devlogin` / `welcome` / `class_hours`
  （`lib/class-hours.js` が呼ぶたびに読む。その画面のあいだだけ）/ `assignments_date`（標準課題の並べ方の日付）。
- メッシュの `mesh` / `force_polling` は scratch-vm の `scratch3_mesh_v2/utils.js` が読む（url-params.js には無い）。

### エラーのお知らせは、同じものを直るまでくり返し出さない

- 自動でくり返すもの（自動保存・つなぎ直し・定期的な問い合わせなど）の**エラーのお知らせを足す・直すときは、
  `src/lib/error-notices.js` の `ErrorNotices` を使う**（人間の決め・2027-01-01。授業中に、生徒が大量のエラーに困らないようにするため）。
  失敗したら `notices.failed(alertId, { scope, show, byUser })`、うまくいったら `notices.recovered({ scope })` を呼ぶだけで、
  出すかどうかは部品が決める。自分で「もう知らせた」の印を作らない。
- 人が自分で押した操作の失敗は `byUser: true`（毎回知らせる）。作品・保存先などが替わったら、`scope` を変える（また知らせる）。
- 使わなくてよいのは、人が押したときにだけ起きるエラー・一度失敗したら自動では試し直さないもの・お知らせを出さず状態の表示だけを変えるもの。
- いまあるほかのお知らせは、触るときに入れる（まとめて替えない）。例と詳しい決まりは
  `docs/design-system/components/alerts.md` の「同じエラーは、直るまで 1 回だけ」。

### コンポーネント規約

- 新規は**関数コンポーネント + hooks**（`ruby-toolbar.jsx` / `classroom-modal.jsx` の形。
  memory の feedback とも一致）。`propTypes` はファイル末尾。CSS Modules
  （`import styles from './x.css'`）。
- コンテナの HOC ファイルは **`-hoc.jsx` サフィックス**（`ruby-to-blocks-converter-hoc.jsx` 等）。
- 大型モーダルはフェーズ別サブコンポーネントに分割する（`classroom-modal/` の
  `student-*.jsx` / `teacher-*.jsx` が先例）。
- モーダル本文の背景色は必須（`.claude/rules/scratch-gui/modals.md`）、操作要素には
  data-testid（`.claude/rules/scratch-gui/e2e-test.md`）。

### フォームの選択を切り替えたら、関連する入力は既定値に戻す

- 選択（使う/使わない、種類の選び直し など）を切り替えたら、**その選択に従属する入力
  （選んだ種類・URL・確認チェック など）は既定値に戻す**。前に入れた値やチェックを
  黙って引き継がない — 先生が見直さないまま、以前の確認が新しい状態に効いてしまう。
  保存時も同じで、「使わない」で保存したら従属する値（確認など）は保存側でも消す。
- 以前の値を残してよいのは、**残す理由をその場で決めた特別な場合だけ**。残すときは
  コードコメントと docs に理由を書く（例: 同じ選択に戻したときに入力済みの URL を残す、
  と仕様で決めた場合）。
- 設定画面の**要約表示は保存済みの値**を出し、未保存の変更があるときは「まだ保存して
  いない」ことを明示する。保存ボタンが別の場所（フォームの下など）にあるときは、
  入力欄の近くに「下の［保存］で確定します」のように確定の仕方を書く。
- 実装時もレビュー時も、上に反するフォームは指摘を待たずに直す（レビューでは [Must]）。

### i18n（Smalruby 文字列の追加）

- `src/locales/index.js` が scratch-l10n の editor-msgs に `en` / `ja` / `ja-Hira` を
  `Object.assign` で上書き合成する。追加はフラットな `{'gui.x.y': '訳'}` を各言語ファイルへ。
- **新しいキーは `en.js` / `ja.js` / `ja-Hira.js` の 3 ファイルすべてに追加する**（1 つでも
  欠けたら未完成）。`en.js` は `defaultMessage` と同じ文言でよいが省略しない — 「`defaultMessage`
  があるから en は不要」と判断して漏らす事故が繰り返し起きたため必須にした。
  - 実装時: キーを足したら `git diff -U0 -- src/locales/` で 3 ファイルに同じキーが入ったか確かめる。
  - レビュー時: diff で追加された翻訳キーが 3 ファイルに揃っていなければ **[Must]**（下の例外を除く）。
  - 既存キーには `en.js` に無いものが残っている（過去に任意扱いだった分）。既存分の穴埋めは
    この規約の対象外で、新しく足すキーだけ 3 ファイル揃える。
  - **例外: クラス管理の先生の画面だけが使う `gui.classroom*` のキーは `en.js` / `ja.js` の 2 ファイル**に置き、
    `ja-Hira.js` には置かない（先生の画面は ja-Hira でも ja の文言で出すため。`docs/classroom/README.md` の
    「「にほんご」（ひらがな）の設定のときの言語」）。生徒の画面が使う `gui.classroom*` のキーは 3 ファイルに置く。
    `test/unit/lib/classroom-ja-hira-catalog.test.js` が過不足を見張る（先生の画面のキーを ja-Hira に足すと落ちる）。
- `defineMessages` の id 名前空間は **`gui.<featureCamel>.<key>`**（`gui.rubyToolbar.*` /
  `gui.classroom.*` 等）。id は ja.js / ja-Hira.js のキーと一致させる。

## Prettier (Code Formatting)

Smalruby 固有ファイルのみに Prettier を適用。upstream ファイルは `.prettierignore` で除外。

**新しい Smalruby 固有ファイルを追加した場合は、`packages/scratch-gui/.prettierignore` のホワイトリストに追加すること**（`.prettierignore` が対象ファイルの唯一の真実 #820）。

```bash
# フォーマット実行
docker compose run --rm app bash -c "cd packages/scratch-gui && npm run format"

# フォーマットチェック
docker compose run --rm app bash -c "cd packages/scratch-gui && npm run format:check"
```

## 授業 PC（1300×600）で確かめる条件

授業のパソコンの画面は **1300×600**。画面の収まり（スクロールしない・確定のボタンが見える・入力欄が押せる）を
確かめる・レビューするときの条件は次のとおり。

- **ステージが小・中サイズのときが対象**（中が既定。`STAGE_DISPLAY_SIZES.small` / `.middle`）。
- **大サイズ（`large`）は対象外**。1300×600 で大きいステージを選んで、ステージの下のスプライトの領域などが
  画面の外に出ても不具合として扱わない（選んだ生徒がブラウザ全体のズームを変えるなどして対応する前提）。
  大サイズで収まらないことを理由に Must / Question にしない。
- クラス管理の画面の決まりは [`classroom-ui.md`](classroom-ui.md) の R6、レッスンは `docs/lessons/design.md` の
  「使われる場面」も参照。

## SP / iPad 対応のレビュー観点

`gui.css` / `gui.jsx` / `menu-bar.css` / `playground/index.css` / `mobile-*` コンポーネント / `responsive-gui*` / `use-is-narrow-screen*` / `use-is-mobile-gui*` / `mobile-orientation-gate-state*` / `palette-toggle/` を変更した場合、または新しいモーダルやボタンを追加した場合は、SP (スマホ) と iPad のリグレッション確認が必要。

- 影響範囲とレビュー観点: [`.claude/rules/scratch-gui/mobile-ui.md`](mobile-ui.md)
- Playwright での確認手順: [`docs/mobile-ui/playwright.md`](../../../docs/mobile-ui/playwright.md)
- 設計意図: [`docs/mobile-ui/ui-ux.md`](../../../docs/mobile-ui/ui-ux.md)・画面ごとの説明と data-testid: `docs/mobile-ui/screens/`

## Development Notes

- The webpack config loads environment variables from monorepo root `.env` file
- Hot module replacement (HMR) is enabled in development mode
- The app uses scratch-blocks (Blockly fork) for visual block programming
- CSS modules are used for styling (except raw.css files and driver.js)
- Unit tests use jest with jsdom environment (configured in `package.json`)
- The `@ruby/prism` WASM module requires special jest transform configuration (see `package.json`)
