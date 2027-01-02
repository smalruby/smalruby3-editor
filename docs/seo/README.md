# 検索から人を集める（公開するページ・狙う検索語・sitemap・Search Console）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

smalruby.app の静的なページ（標準課題・学校で導入する・使い方・紹介のページ）を、先生・学校が検索で見つけられるようにするための決まり。
どのページを検索に載せるか、ページごとにどの語を狙うか、`<head>` に何を書くか、sitemap・robots.txt・Search Console・GA4 での確かめ方をまとめる。
毎月の振り返り（検索の数を見て、題名・説明・ページを直す）は、「SEO の月次」の人間待ちの Issue で行う（毎月 1 日に autopilot が作る。その定期タスクは #4238 で作る）。

## 検索に載せるページ

一覧の正は **`scripts/seo/pages.json`**。ここに載せたページが sitemap に入る。公開する静的な HTML は、
`pages`（載せる）か `exclude`（載せない・理由つき）のどちらかに必ず入れる（`packages/scratch-gui/test/unit/seo-pages.test.js` が確かめる）。

### smalruby.app

| URL | ページ | 狙う語（日本語） | 狙う語（英語） | 着地の考え方 |
|---|---|---|---|---|
| `/` | エディター | スモウルビー、Smalruby、Ruby プログラミング 無料 ブラウザ | Smalruby, Ruby block programming | 名前で探した人。すぐ使えるエディターへ |
| `/en/` | エディター（英語の入口） | — | Smalruby, Ruby block programming, blocks to Ruby | 英語圏で名前を探した人。中身は `/` と同じエディターで、画面は英語が既定 |
| `/about.html` | スモウルビーの紹介 | 中学校 プログラミング 教材、技術科 プログラミング ソフト、Ruby ふりがな、DNCL 練習 | Ruby for kids, block to text programming | 道具を比べている先生。特長と使い方の紹介 |
| `/assignments/` | 標準課題（先生向けの入口） | プログラミング 授業 指導案、プログラミング ワークシート 無料、評価規準 プログラミング | free programming lesson plans | 授業の素材を探している先生 |
| `/assignments/es/` | 標準課題（小学校） | 小学校 プログラミング 授業 指導案、小学校 プログラミング ワークシート | elementary programming lessons | 小学校の先生 |
| `/assignments/jhs/` | 標準課題（中学校） | 技術科 D(2) 双方向性のあるコンテンツ、技術科 D(3) 計測・制御 プログラミング、中学校 技術 プログラミング 指導案 | junior high programming curriculum | 技術科の先生。学習指導要領の項目名で探す |
| `/assignments/hs/` | 標準課題（高校） | 情報I プログラミング 授業、共通テスト用プログラム表記 練習、DNCL 授業 | high school informatics programming | 情報科の先生 |
| `/assignments/kyou-kara-programmer/teacher/` | きょうからプログラマー（先生用） | 小学校 プログラミング はじめて 授業 | — | 単元の名前・題材で探した先生 |
| `/assignments/chat/teacher/` | 双方向性のあるコンテンツ（チャット・先生用） | 双方向性のあるコンテンツ チャット 授業、技術科 ネットワーク プログラミング 教材 | — | D(2) の題材で探した先生 |
| `/assignments/chat-2027/teacher/` | 双方向性のあるコンテンツ（だれかのためのチャット・2027年度版・先生用） | 双方向性のあるコンテンツ 問題の発見 チャット 授業、技術科 ネットワーク プログラミング 10時間 教材 | — | D(2) の題材で探した先生 |
| `/assignments/sensor-control/teacher/` | 計測・制御（先生用） | 計測・制御 プログラミング 授業、技術科 センサー モーター 教材 | — | D(3) の題材で探した先生 |
| `/assignments/koshien/teacher/` | スモウルビー甲子園にちょうせん（先生用） | スモウルビー甲子園 授業、情報I プログラミング ワークシート、高校 プログラミング 特別授業 | — | 高校の特別授業の題材で探した先生 |
| `/school/` | 学校で導入する | プログラミング ソフト 学校 導入 設定、スモウルビー フィルタリング 許可、Chromebook プログラミング 設定 | — | 導入の準備をしている先生・管理業者 |
| `/school/mesh/` | メッシュの説明 | プログラミング 通信 複数 PC、スモウルビー メッシュ、Scratch 通信 授業 | Smalruby mesh | 端末どうしの通信を授業で使いたい先生 |
| `/guide/` | 使い方（一覧） | スモウルビー 使い方、スモウルビー Ruby 書き方 | Smalruby guide | 使い方を探している先生・学習者。各ページへ |
| `/guide/blocks-and-ruby/` | ブロックと Ruby の対応 | Scratch Ruby 変換、ブロック Ruby 対応表、ブロックからテキスト プログラミング | Scratch blocks to Ruby | ブロックから Ruby へ進みたい先生・学習者 |
| `/guide/artec-robo/` | アーテックロボの使い方 | アーテックロボ プログラミング、Studuino Ruby、Studuino ブラウザ、計測・制御 ライントレーサー | Studuino Ruby | アーテックロボを授業で使う技術科の先生 |
| `/guide/first-screen/` | 最初の画面の変わったところ | スモウルビー クラス 参加 出ない、スモウルビー バックパック、スモウルビー 画面 戻す | Smalruby first screen | 画面が変わって困っている先生。お知らせのボタンからも来る |
| `/guide/kirakira-ruby/` | 小学生から楽しむ きらきら Ruby プログラミング（本の紹介） | きらきら Ruby プログラミング、スモウルビー 本、小学生 Ruby 本 | — | 本を探している人と、本を読みながらいまのスモウルビーを使う人 |
| `/guide/high-school-joho/` | 高校の「情報」を、スモウルビーで学ぶ（無料） | スモウルビー 高校 情報、情報I プログラミング 練習 無料、共通テスト プログラム 変数 表 | — | 中学校の授業で知った生徒と、話を聞いた高校生。すぐ始められるレッスンへ |
| `/mesh-self-sensor.html` | メッシュの変更のお知らせ | スモウルビー メッシュ センサーの値 | — | 使っている先生への知らせ |

- 英語の語は、エディターの英語の入口（`/en/`）と、smalruby.jp/en/（英語の紹介のページ）・GitHub の英語の README（`docs/github-presence/`）が受ける。smalruby.app に英語の紹介のページは作らない。
- 語は「先生が検索の箱に打つ言葉」で選ぶ。学習指導要領の項目名（D(2)・D(3)・情報I）と、教材の種類（指導案・ワークシート・評価規準）を組み合わせる。

### 載せないページ

`scripts/seo/pages.json` の `exclude` に理由と一緒に書く。

- **生徒向けの単元の入口**（`/assignments/<単元>/`）: 先生が配る URL から開くページ。検索の着地は先生用のページ（`<単元>/teacher/`）にする。説明と OGP は付ける（共有されたときのため）。
  ただし sitemap に入れなくても、検索の結果に出ることがある（「smalruby」で「きょうからプログラマー（小学校）」が出た）。検索から来た人がそのまま
  スモウルビーを試せるように、生徒向けの入口と先生用の単元のページには、その単元のレッスンを開くリンク（`?lesson=<コース id>`）を置く
  （決まりは [`docs/standard-assignments/README.md`](../standard-assignments/README.md) の「単元のレッスン」）。
- **法的な文書**（プライバシーポリシー・利用規約）: 検索で集める対象ではない。止めもしない（`noindex` を付けない）。
- **`/404.html`**（`noindex`）・**`/auth-redirect.html`**（ログインの戻り先）・**`/admin/`**（管理の画面）: robots.txt で止める（`/404.html` を除く）。

### smalruby.jp（紹介のサイト）

smalruby.jp（`smalruby/smalruby.github.com`・GitHub Pages）の作業は**ホストだけ**で行う（`.claude/rules/host-handoff.md`）。
ページの一覧・狙う語・sitemap は、ホストの smalruby.github.com の clone で、ホストの Claude と人間がこの表と同じ形で作る。
コンテナの AI は smalruby.jp のファイルを扱わない。

## `<head>` の決まり

検索に載せるページは、どれも次を持つ（`seo-pages.test.js` が確かめる）。

| もの | 決まり |
|---|---|
| `<title>` | `<ページの名前> \| <サイトの名前>`。標準課題は `… \| スモウルビー標準課題`、ほかは `… \| スモウルビー`。狙う語のいちばん大事なものを前に置く。例外: エディター（`/`・`/en/`）は下の「エディターの日本語と英語のページ」の題名、`/about.html` はサイトの名前を前に置く |
| `meta description` | 120 字くらいまで。「誰の・何のページか」と「何ができるか」を 1〜2 文で。検索の結果の説明に出る |
| `link rel="canonical"` | `https://smalruby.app<URL>` の絶対の URL。ブランチのプレビュー（`preview.smalruby.app/<slug>/`）でも本番の URL を指す（プレビューが検索に載らないように）。標準課題の年度を付けた別名（`/assignments/chat-2026/` など）も、年度の無い元の URL を指す。別名は sitemap に入れない |
| OGP | `og:title`・`og:description`・`og:type`（`website` か `article`）・`og:url`（canonical と同じ）・`og:image`・`og:site_name`（`スモウルビー`）・`og:locale`（`ja_JP`）。`twitter:card` は `summary` |
| `meta robots` | 載せるページには `noindex` を付けない |
| GTM | `<head>` の先頭に GTM の置き場（`<!--__SMALRUBY_GTM__-->`）を置く。ビルドのコピーがビルドの GTM に置きかえる（下の「GA4 で確かめる」） |

- OGP の tag は **`scripts/seo/meta.mjs` の `seoMeta`** が作る。標準課題（`assignments/src/pages/build.mjs`・`assignments/src/unit-page.mjs`）と
  学校で導入する（`school/src/build.mjs`）・使い方（`guide/src/build.mjs`）の生成スクリプトが使う。共有のときの画像は `https://smalruby.app/assets/hatti-greeting.png`（`about.html` と同じ）。
- 標準課題の題名・説明と、先生用の単元のページの構造化データ（schema.org の `LearningResource`・JSON-LD）は `assignments/src/search.mjs` が目録から作る（決まりは [`docs/standard-assignments/README.md`](../standard-assignments/README.md) の「題名と説明（検索の語）」）。
- 手で書いたページ（`packages/scratch-gui/pages/about.html`・`mesh-self-sensor.html`）は、同じ tag を手で書く。
  エディターは `packages/scratch-gui/scripts/editor-head.cjs` が作る（下の「エディターの日本語と英語のページ」）。

### エディターの日本語と英語のページ

smalruby.app を検索するのは、ほぼ日本の子ども・先生。そこで、エディターの検索の結果は日本語にし、英語圏の人には英語の結果を出す。
日本語のページと英語のページを別の URL にして `hreflang` で結ぶ（Google が言語ごとに出し分ける決まった方法）。

| | 日本語のページ | 英語のページ |
|---|---|---|
| URL | `https://smalruby.app/`（`index.html`） | `https://smalruby.app/en/`（`en/index.html`） |
| `<html lang>` | `ja` | `en` |
| `<title>` | `スモウルビー（Smalruby）｜学校の授業で使える無料のプログラミング`。日本語の名前を前に置き、タブでも「スモウルビー」が見える | smalruby.jp/en/ の題名と同じ |
| `meta description` | 授業で使うこと・無料・インストールとログインが要らないこと・作っている団体 | smalruby.jp/en/ の説明と同じ |
| OGP | `og:locale` は `ja_JP`、`og:locale:alternate` は `en_US`。`og:site_name` は `スモウルビー` | `og:locale` は `en_US`、`og:locale:alternate` は `ja_JP`。`og:site_name` は `Smalruby` |
| 構造化データ（JSON-LD） | `WebSite`（`name` が `スモウルビー`・`alternateName` が `Smalruby`）・`WebApplication`・`Organization`（NPO 法人 Ruby プログラミング少年団・`https://smalruby.jp/`） | `WebSite`（`name` が `Smalruby`）・`WebApplication`・`Organization`（`url` は `https://smalruby.jp/en/`。詳しい英語の紹介はそこにある） |
| 画面の言語 | ブラウザの言語か `?locale=`（これまでどおり） | `?locale=` が無ければ英語（ブラウザが日本語でも）。`src/lib/detect-locale.js` |

- **hreflang** は両方のページに同じものを書く: `ja` → `/`、`en` → `/en/`、`x-default` → `/en/`（日本語でも英語でもない人には英語）。
- **英語の題名と説明文の正は smalruby.jp/en/**（英語の紹介のページ。smalruby.jp はホストの作業）。そちらの文を変えたら、`editor-head.cjs` の英語の文もそろえる。
  `smalruby.app/en/` には紹介の文を書かない（エディターの入口だけ）。
- `WebApplication` は `applicationCategory` が `EducationalApplication`・`isAccessibleForFree` が true・`offers` が 0 円。
- 他社の商標（ブロックのエディターの元になった製品の名前）は、どちらの言語の題名・説明・構造化データにも出さない。
- 作り: 同じテンプレート（`src/playground/index.ejs`）から HtmlWebpackPlugin で 2 つのページを出す（`webpack.config.js` のマーカー `Japanese and English editor pages`）。
  題名・説明・hreflang・OGP・JSON-LD は `packages/scratch-gui/scripts/editor-head.cjs` が作り、`index.ejs` のマーカー `search and share meta` に入る。
  `/en/` のページは `<base href="../">` を持ち、`gui.js`・`static/`・`chunks/` などの相対の URL を一つ上のフォルダ（本番は直下、プレビューは `preview.smalruby.app/<slug>/`）から読む。
  ビルドの id の `<meta>` は `scripts/build-id.mjs` が両方のページに書く。
- 本番の配信は、フォルダの URL（`/en/`）で `en/index.html` を返すので、配信（infra）は変えない。

## sitemap と robots.txt

- **`node scripts/seo/sitemap.mjs`** が、一覧から `packages/scratch-gui/pages/sitemap.xml` と `robots.txt` を作る（手で直さない）。
  `--check` で、ディスクのファイルが一覧とずれていないかを見る（テストが呼ぶ）。
- `packages/scratch-gui/pages/` はビルドで smalruby.app の直下へコピーされ、`https://smalruby.app/sitemap.xml`・`https://smalruby.app/robots.txt` になる。
- sitemap に `lastmod` は書かない（正しく保てない値は Google が無視するため）。
- robots.txt は、`pages.json` の `disallow` だけを止め、sitemap の場所を書く。
- ブランチのプレビューにも同じファイルが出るが、`preview.smalruby.app/<slug>/robots.txt` はホストの直下ではないので効かない。プレビューは canonical で本番を指す。

### ページを足すとき

1. ページの `<head>` を上の決まりに合わせる（生成スクリプトのページなら `seoMeta` を使う）。
2. `scripts/seo/pages.json` の `pages` に足す（載せないなら `exclude` に理由と一緒に足す）。
3. この README の表に、URL と狙う語を足す。
4. `node scripts/seo/sitemap.mjs` で作り直し、`npm exec jest -- --runInBand test/unit/seo-pages.test.js`（`packages/scratch-gui` で）を流す。

## Search Console（人間の作業）

所有の確認は人間が行う。AI は手順を用意し、確認のファイルが要るときはその PR を作る。

| サイト | プロパティの種類 | 所有の確認 | sitemap |
|---|---|---|---|
| smalruby.app | ドメイン（`smalruby.app`）。`api.`・`preview.` も含めて見られる | **済み（2026-12-19）**。DNS の TXT レコード。ゾーンは Route 53 の `smalruby.app`（`infra/smalruby-web-hosting`。`docs/hosting/README.md`）。TXT は CDK が持たないレコードなので、デプロイで消えない | **済み（2026-12-21 に送信）**。`https://smalruby.app/sitemap.xml` |
| smalruby.jp | URL プレフィックス（`https://smalruby.jp/`）か ドメイン | **済み（2026-12-19）**。やり直すときは、GitHub Pages なので HTML ファイル（`google<…>.html`）を置くか DNS の TXT。作業はホストで行う | **済み（2026-12-19 に送信）**。ホストで作った sitemap |

手順（smalruby.app。やり直すとき）:

1. 人間が Search Console（`https://search.google.com/search-console`）で「プロパティを追加」→「ドメイン」に `smalruby.app` を入れ、表示された TXT の値を控える。
2. 人間が Route 53 の `smalruby.app` のホストゾーンに、名前 `smalruby.app`・種類 TXT・値（控えたもの）のレコードを足す。
3. 反映を待って（数分〜1 時間）、Search Console で「確認」を押す。
4. 「サイトマップ」に `https://smalruby.app/sitemap.xml` を送り、「成功しました」になるのを確かめる。
5. GA4 の管理 → サービス間のリンク設定 → Search Console のリンクで、smalruby.app のプロパティと GA4 のウェブのデータストリームをつなぐ。
6. 済んだら、この節の表の「所有の確認」に「済み（日付）」を書く。

## GA4 で確かめる（検索から来た人が数えられているか）

- 検索に載せるページは、どれもビルドで GTM が入る。エディターは `index.ejs`、学校で導入すると使い方（`/guide/`）は `school/src/gtm.cjs`、
  標準課題と `pages/` の HTML も同じ `school/src/gtm.cjs` でビルドのコピー（`webpack.config.js` のマーカー `standard assignments`・`GTM in static pages`・`school pages`・`guide pages`）が置きかえる。
  `GTM_ID` は develop のビルド（本番）にだけあるので、プレビューと dev server のページには入らない。
- 数えるのは GTM の GA4 の設定のタグが送るページの表示（`page_view`）。新しいイベントは足していないので、`docs/analytics/README.md` の category の一覧は変わらない。
- 確かめ方（人間・GA4）:
  1. 本番に出たあと、GTM のプレビューで `https://smalruby.app/assignments/` を開き、GA4 の設定のタグが発火して `g/collect` に `en=page_view` が出ることを見る。
  2. GA4 の「レポート → 集客 → トラフィック獲得」で、セッションのデフォルト チャネル グループが `Organic Search` の行を見る。ページの別は「エンゲージメント → ページとスクリーン」に、ランディング ページ（`/assignments/` など）で絞って見る。
  3. Search Console をつないだら、「Search Console → クエリ」で、上の表の狙う語で表示・クリックが出ているかを見る。

## 主要ファイル

| ファイル | 役割 |
|---|---|
| `scripts/seo/pages.json` | 検索に載せるページ（`pages`）・載せないページ（`exclude`）・robots.txt で止めるもの（`disallow`）の正 |
| `scripts/seo/sitemap.mjs` | `sitemap.xml`・`robots.txt` を作る（`--check` で確かめる） |
| `scripts/seo/meta.mjs` | OGP と Twitter のカードの tag を作る `seoMeta` |
| `packages/scratch-gui/pages/sitemap.xml`・`robots.txt` | 作ったもの。smalruby.app の直下に出る |
| `packages/scratch-gui/scripts/editor-head.cjs` | エディターの日本語と英語のページの題名・説明・hreflang・OGP・JSON-LD |
| `packages/scratch-gui/test/unit/seo-pages.test.js` | 一覧・sitemap・robots.txt・各ページの `<head>`・GTM の置き場・この README の表を確かめる |
| `packages/scratch-gui/test/unit/editor-head.test.js` | エディターの 2 つのページの head と、テンプレート・webpack の組み立てを確かめる |
