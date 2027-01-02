# 使い方のページ（docs/ の先生と学習者向けのページを smalruby.app に公開する）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

`docs/` にある先生と学習者向けのページ（もとは GitHub の wiki にあったもの）を、smalruby.app の「使い方」（`/guide/`）として、
検索で見つかる公開のページにする。見た目と土台（ビルド・GTM・検索の決まり）は「学校で導入する」（`docs/school-setup/README.md`）と
標準課題の先生向けのページにそろえる。

## 原本は docs/ の 1 つだけ

- 文の原本は `docs/` の Markdown。**公開のページ（`guide/**/index.html`）は手で直さない**。
  原本を直したら `node guide/src/build.mjs` で作り直し、原本と作ったページを同じコミットに入れる。
- 作り直し忘れは 2 つの検査で止める。
  - **コミット前のフック**（`.githooks/pre-commit`）の `scripts/check-guide-sources.mjs --staged`。ビルドは各ページの頭のコメントに
    原本のパスと sha256 を書く（`sourceStamp`）。検査は stage した原本の sha256 と比べ、ずれていればコミットを止める。
    node だけで動く（`marked` も node_modules も要らない）。ルートの `npm run lint`（`lint:guide`）でも流れる。
  - **CI の unit テスト**（`packages/scratch-gui/test/unit/guide-pages.test.js`）が `guide/src/build.mjs --check` を呼び、
    ページを丸ごと作り直して比べる（`build.mjs` の変更・リンクの先のファイルが消えたことも捕まえる）。
  - `ci-cd.yml` は `docs/**` だけを変えた PR では動かない（paths-ignore）。原本だけを直した PR は unit テストが流れないが、
    どの PR でも動く `repo-checks.yml` が `npm run lint:guide` を流すので、フックを飛ばしたコミットもそこで止まる。
- 変換は `marked`（scratch-gui の依存にあるもの）で行う。原本の `# 見出し`（h1）は使わず、ページの題名に置きかえる。

## 公開しているページ

| URL | 原本 | 題名 |
|---|---|---|
| `https://smalruby.app/guide/` | （`guide/src/build.mjs` の中） | 使い方（一覧） |
| `https://smalruby.app/guide/blocks-and-ruby/` | `docs/ruby-editor/blocks-and-ruby.ja.md` | ブロックと Ruby の対応 |
| `https://smalruby.app/guide/artec-robo/` | `docs/extension-smalrubot-s1/guide.ja.md` | アーテックロボの使い方 |
| `https://smalruby.app/guide/first-screen/` | `docs/design-system/first-screen.ja.md` | 最初の画面の変わったところ（先生へのお知らせの行き先） |
| `https://smalruby.app/guide/kirakira-ruby/` | `docs/lessons/kirakira-ruby.ja.md` と `guide/src/kirakira-ruby.json` | 小学生から楽しむ きらきら Ruby プログラミング（本の紹介） |
| `https://smalruby.app/guide/high-school-joho/` | `docs/lessons/high-school-joho.ja.md` と `guide/src/high-school-joho.json` | 高校の「情報」を、スモウルビーで学ぶ（無料）（高校生向けの案内） |

- **URL は一度出したら変えない**（標準課題・学校で導入すると同じ考え方）。ページの名前（`dir`）は `guide/src/build.mjs` の `GUIDES` にある。
- エディターの拡張機能の一覧のアーテックロボ（と前の名前のスモウルボットS1）のカードの「?」（`helpLink`）は、`/guide/artec-robo/` を開く
  （`packages/scratch-gui/src/lib/libraries/extensions/index.jsx`）。
- 検索に載せる一覧（`scripts/seo/pages.json`）・sitemap・狙う語（`docs/seo/README.md`）にも入れてある。

## リンクの付けかえ

原本の Markdown のリンクは、GitHub で読んでも公開のページで読んでも開けるように、ビルドで付けかえる（`resolveLink`）。

| 原本のリンク | 公開のページでは |
|---|---|
| ほかの使い方のページの原本（例: `../ruby-editor/blocks-and-ruby.ja.md`） | そのページ（`../blocks-and-ruby/`） |
| そのほかの `docs/` のファイル（言語仕様・開発者向けの README など） | GitHub の `develop` のファイル（新しいタブ） |
| 外の URL | そのまま（新しいタブ・外へのリンクの印） |

- 相対のリンクの先のファイルが無いと、ビルドが落ちる（リンク切れのまま出さない）。
- 表は横に動かせる枠（`.scroll`）で包む（スマホの幅で表がはみ出さない）。
  表の中のコードは折り返し、1 列目には幅の下限（5.5em）を付ける。どちらもどの幅でも効かせる（`@media` に入れない）。
  コードを折り返さないと、コードが幅を取り、中くらいの幅（スマホの横・タブレットの縦）で 1 列目が 1〜2 文字ずつの縦書きになる。
- 原本の HTML のコメント（書く人向けのメモ）は、公開のページに出さない。

## 本の紹介ページ

`GUIDES` の項目に `book`（`guide/src/` の JSON）があるページは、頭に書影・札・著者・ボタンを並べる（`renderBook`）。レッスン表のお知らせの本のカードが開く。

- **文**は Markdown。最初の `##` より前の文が、書影の横の解説になる。`<!-- book:lessons -->` の所に、レッスンと章の表（「レッスン → 本」の順）が入る。
- **書誌・書影・章とコースの対応**は JSON。対応の正は `courses.js` の「関連する教材」（`kirakira-ruby-ch*`）で、JSON とずれると
  `guide-pages.test.js` が落ちる。コースを足す・教材を変えるときは、JSON も直して作り直す。コースの名前は `assignments/src/pages/site.json` から取る。
- **書影**（`guide/kirakira-ruby/cover.jpg`・幅 720px）は、撮影の情報（Exif など）を消した写真を使う（テストで確かめる）。
  元の写真はリポジトリに入れない。本の中身（ページ）の写しは載せない（`docs/lessons/announcements.md` の「画像を使ってよいもの」）。
- 「いまの画面とちがうところ」には、確かめられるものだけを書く。「本が出たころの書き方」は、エディターが本の書き方として見分けるもの
  （`v1-detection.js`）に限る（テストで確かめる）。

## 画像

- 画像は `guide/<dir>/images/` に置き、原本から相対のパス（例: `../../guide/first-screen/images/join-class.png`）で指す。
  `docs/` に写しを置かないので、ずれない。GitHub で原本を読むときも出る。
- 2 倍の大きさの PNG で撮る。ビルド（`renderImage`）が大きさを読み、半分の大きさで出す（スマホでは幅に合わせて縮む）。
  説明の文（alt）が無い・置き場が違うと、ビルドが落ちる。
- 「最初の画面の変わったところ」の画像は `guide/src/capture-first-screen-images.mjs` で撮る。設定のメニューや最初の画面を変えたら、
  プレビューから撮り直し、ページを作り直す。

  ```bash
  node tools/playwright-verify/on-preview.mjs --pr <PR> guide/src/capture-first-screen-images.mjs
  node guide/src/build.mjs
  ```

## 画面の項目の名前

「最初の画面の変わったところ」では、**画面の項目の名前だけを「」で囲む**（強調や話し言葉には使わない）。`guide-pages.test.js` が、
「」の中を文言の表（`src/locales/ja.js` と、upstream の `scratch-l10n`）と鍵で比べるので、項目の名前を変えると落ちる。
ふつうの言葉としても書く「バックパック」だけは「」を付けず、`FIRST_SCREEN_PLAIN_NAMES` で同じように比べる。
落ちたら、原本の文と、テストの名前の一覧（`FIRST_SCREEN_NAMES`・`FIRST_SCREEN_PLAIN_NAMES`）と、画像を直す。画像がいまの画面と合うかは、機械では見ない。

## 高校生向けの案内のページ

`GUIDES` の項目に `landing`（`guide/src/` の JSON）があるページは、左に見出し・文・始めるボタン、右にレッスンの画面の写しを並べ、
その下にコースのカードを置く（`renderLanding`）。中学校の授業で知った生徒・話を聞いた高校生が、ここからレッスンを始める。

- **文**は Markdown。最初の `##` より前の文が左の列に入り、`<!-- landing:start -->` の所に始めるボタン、`<!-- landing:courses -->` の所にカードが入る。
  検索に出る題は `title`、ページの見出しは `heading`、パンくずは `crumb`。
- **コースを足すとき**は、JSON の `courses` に 1 行（`course`・`lessons`・`about`）足して作り直す。名前・教科・学年は `assignments/src/pages/site.json` から取る。
  高校の「情報」のコースが JSON に無い・レッスンの数が `courses.js` とちがうと、`guide-pages.test.js` が落ちる。
- ボタンとカードは **同じタブ**で `?lesson=<コース id>` を開く。ログインもクラスも要らない。
- **1024×600 と 1300×650（学校の Chromebook）で、スクロールせずに始めるボタンとその下の文が見える**ようにする。
  スマホ向けの作りは置かない（レッスンがスマホで解けないため）。代わりに、ボタンのすぐ下に、スマホに対応していないことを書く。
- **レッスンの画面の写し**（`guide/high-school-joho/lesson.png`）は、`?lesson=trace-table/trace-table-l1/trace-table-l1-table` を 1300×650 で撮ったもの。
  レッスンの画面が大きく変わったら撮り直す。
- 入口は、使い方の一覧と、標準課題の高校のページ（`site.json` の `studentGuide`）。

![高校生向けの案内のページ（1300×650）](screenshots/0101-high-school-joho-1300x650.png)

## ページを足すとき

1. 原本を `docs/<feature>/` に、検索で見つかる前提で書く（題名・1〜2 文の説明・見出し・ページどうしのリンク）。
2. `guide/src/build.mjs` の `GUIDES` に `dir`・`source`・`title`・`description`・一覧のカードの色と説明を足す。
3. `node guide/src/build.mjs` で作り、`scripts/seo/pages.json` に足して `node scripts/seo/sitemap.mjs` を流す。`docs/seo/README.md` の表に狙う語を足す。
4. `packages/scratch-gui` で `npm exec jest -- --runInBand test/unit/guide-pages.test.js test/unit/seo-pages.test.js` を流す
   （テストの `GUIDES` にもページを足す）。

## 計測

- ページはビルドで GTM が入る（`webpack.config.js` のマーカー `guide pages`・`school/src/gtm.cjs`）。数えるのはページの表示（`page_view`）だけで、
  新しいイベントは足していない（`docs/analytics/README.md` の category の一覧は変わらない）。
- **高校生向けの案内のページは、どこから来たかを URL の印で見る。** 知らせから開くリンクにだけ印を付ける。ほかの印は足さない
  （クラスや生徒が分かるものを入れない）。ページの側は印を読まない。

  | 開いた URL | どこから |
  |---|---|
  | `/guide/high-school-joho/?from=reflection` | 生徒のふりかえりの知らせ |
  | `/guide/high-school-joho/?from=lessons` | レッスン表の知らせ |
  | `/guide/high-school-joho/`（印が無い） | 直接（検索・標準課題の高校のページ・使い方の一覧・URL を打った） |

  - 読み方（GA4）: 「探索」の自由形式で、ディメンションに「ページの場所」（`page_location`。URL が印ごと残る）、指標に「表示回数」を置き、
    「ページの場所」が `/guide/high-school-joho/` を含むものに絞る。「ページとスクリーン」のレポートのページのパスは `?` より後ろを落とすので、印が見えない。
  - 読み直しも 1 回と数える（印が付いた URL を読み直すと、その印のまま 1 回増える）。

## 主要ファイル

| ファイル | 役割 |
|---|---|
| `guide/src/build.mjs` | `docs/` の原本から公開のページを作る（`--check` で確かめる） |
| `guide/src/capture-first-screen-images.mjs` | 「最初の画面の変わったところ」の画像を、いまの画面から撮る |
| `guide/<dir>/images/` | ページの画像（サイトにも出る） |
| `guide/src/kirakira-ruby.json` | 本の紹介ページの書誌・書影・章とコースの対応 |
| `guide/src/high-school-joho.json` | 高校生向けの案内のページの、始めるコース・画像・コースのカード |
| `scripts/check-guide-sources.mjs` | ページの頭の sha256 と原本を比べる（node だけ。コミット前のフックと、`repo-checks.yml` が流す `npm run lint:guide`） |
| `guide/index.html`・`guide/<dir>/index.html` | 作ったもの。smalruby.app の `/guide/` に出る |
| `packages/scratch-gui/webpack.config.js`（マーカー `guide pages`） | `guide/` を `guide/` へコピーし、GTM を差しこむ（`guide/src/` は出さない） |
| `packages/scratch-gui/test/unit/guide-pages.test.js` | ページが原本から作られていること・見た目・題名・リンクの付けかえを確かめる |
| `scripts/check-guide-sources.test.mjs` | 原本の sha256 の検査のテスト（`node --test`） |
