# 標準課題の原本（assignments/src/）

スモウルビー標準課題（`assignments/<単元>/`）の PDF の**原本**と、PDF を作るスクリプトです。
ここにあるものは、課題と同じく CC0 1.0 です（[`../LICENSE`](../LICENSE)）。
サイト（`smalruby.app/assignments/`）には出しません（`packages/scratch-gui/webpack.config.js` のコピーで `src/` を外しています）。
標準課題の決まりごと（URL・名前・版・目録の形）は [`docs/standard-assignments/README.md`](../../docs/standard-assignments/README.md) を見てください。

## ここに置くもの・置かないもの

- **置くもの**: 公開する資料の原本だけ。ワークシートの HTML、紙面の画像、ルビータブのコード、ルーブリックの HTML、
  PDF を作るスクリプトと公開のスクリプト、直し方の手順書。
- **置かないもの**: 期末のテストの問題・答え・採点の資料、生徒の作品や名前、見本の作品（sb3）とそれを作るスクリプト、
  教科書の本文。これらは非公開の `education` リポジトリにあり、**このリポジトリには決して足しません**。
  原本の中にも、それらへの参照（ファイル名・置き場・出版社名）を書きません。
- 生成物（PDF・PowerPoint・確認用の PNG）は各単元の `out/` にでき、git には入れません。`out/assignments/<単元>/` の下は、公開の置き場（`assignments/<単元>/`）と同じ形（`<時間>/student/`・`<時間>/teacher/`・`teacher/rubric.pdf`）にします。

[`check-public.mjs`](check-public.mjs) が、原本に公開してはいけない語が残っていないかを検査します。
描画のスクリプトは PDF を作る前にこれを呼び、語が残っていたら止まります。単独でも流せます。

```bash
node assignments/src/check-public.mjs
```

## 単元

| ディレクトリ | 課題 | 原本 | 手順書 |
|---|---|---|---|
| [`d3-keisoku-seigyo-10h/`](d3-keisoku-seigyo-10h/) | `sensor-control`（中学校 技術 D(3) 計測・制御） | `worksheet.html`・`rubric.html` | [`WORKFLOW.md`](d3-keisoku-seigyo-10h/WORKFLOW.md) |
| [`d2-bidirectional-content-8h/`](d2-bidirectional-content-8h/) | `chat`（中学校 技術 D(2) 双方向性のあるコンテンツ） | `worksheet.html`・`rubric.html` | [`WORKFLOW.md`](d2-bidirectional-content-8h/WORKFLOW.md) |
| [`d2-bidirectional-content-10h-2027/`](d2-bidirectional-content-10h-2027/) | `chat-2027`（同じ単元の 2027年度版・10 時間） | `worksheet.html`・`rubric.html` | [`WORKFLOW.md`](d2-bidirectional-content-10h-2027/WORKFLOW.md) |
| [`hs-koshien-2h/`](hs-koshien-2h/) | `koshien`（高校 2 時間の特別授業 スモウルビー甲子園にちょうせん） | `worksheet.html`（練習マップは練習ゲームの `mock-maps.js` を読んで描く） | [`WORKFLOW.md`](hs-koshien-2h/WORKFLOW.md) |
| [`first-step/`](first-step/) | `kyou-kara-programmer` の `first-step`（小学校 はじめの一歩） | `map.html`（スモウルビーの地図）・`script.html`（最初の 5 分の台本） | このファイル |
| [`es-lesson-plan/`](es-lesson-plan/) | 小学生向けのコースの標準課題（指導案。まだ公開していない） | `template.html`（雛形）・`math5-polygon.html`（見本: 算数 5 年「正多角形と円」）・`music3-rhythm.html`（音楽 3 年「リズムをつくろう」）・`social4-region.html`（社会 4 年「都道府県の様子」）・`science6-microbit.html`（理科 6 年「電気の利用」）・`class5-catch-game.html`（学級活動・総合 5 年「キャッチゲームをつくろう」）・`lesson-plan.css` | 下の「小学生向けの指導案」 |
| [`hs-info1/`](hs-info1/) | 高校 情報I の 2 単元（まだ公開していない）: `algorithm/`（アルゴリズムとプログラミング・8 時間）・`network/`（ネットワークとデータ・6 時間） | 各単元の `worksheet.html`（「先生用」で記入例と指導メモ）・`rubric.html`（評価規準・ルーブリック・指導計画）。見た目は `worksheet.css`・`rubric.css` を共有 | 下の「高校の単元」 |
| [`hs-info1-worksheet/`](hs-info1-worksheet/) | 高校 情報Ⅰ のプログラミング以外の単元のワークシート（まだ公開していない） | `template.html`（雛形）・`w01-binary.html`〜`w05-random-simulation.html`（見本）・`correspondence.html`（研修用教材との対応表）・`worksheet.css`・`worksheet.js` | 下の「高校 情報Ⅰ のワークシート」 |
| [`hs-ja-python/`](hs-ja-python/) | 高校 情報I のワークシートの資料（日本語の表記と Python の対応表。まだ公開していない） | `table.json`（表のデータ）→ `table.html`（`build.mjs` が作る） | 下の「日本語の表記と Python の対応表」 |
| [`hs-kyotsu-practice/`](hs-kyotsu-practice/) | 高校 情報I の練習問題（共通テストの形の自作の練習問題。まだ公開していない） | `problems.json`（問題のデータ）→ `practice.html`・`answers.html`（`build.mjs` が作る） | 下の「共通テストの形の練習問題」 |

## 小学生向けの指導案

小学校ではワークシート（印刷物）をほとんど使わず、先生はコンピュータだけで授業を進めます。児童の画面の流れはレッスン
（課題バーとヒント）が受け持つので、小学生向けの標準課題は、先生が読む**指導案**（A4 縦・数ページ）1 つにします。

- 雛形 [`es-lesson-plan/template.html`](es-lesson-plan/template.html) の項目: 0. 見出し・1. 単元目標・2. プログラミング教育での主なねらい・
  3. 本時のねらい・4. 指導計画・5. 準備・6. 授業展開（45 分）・7. 評価（ルーブリック）・8. 書籍の紹介・9. 教科とのつながり・発問の例・10. 参考。
- 各コースの指導案は、雛形を写して `es-lesson-plan/<コース>.html` を作り、緑の「書くこと」の枠を消して中身を書きます。
  見本は第 5 章の [`math5-polygon.html`](es-lesson-plan/math5-polygon.html)。見た目は `lesson-plan.css` を共有します。
- 発展のチャレンジ（4・5）のための時間は取らず、授業展開の留意点に「早くできた子は、発展のチャレンジへ進むよう伝える」と書くだけにします。
- 書籍の指導案の文は写しません（項目の形だけを参考にします）。参考には書名と章名だけを書きます。
- PDF は `node assignments/src/es-lesson-plan/render.mjs`（ファイル名を渡すとそれだけ）で `es-lesson-plan/out/` にできます。
  公開（`assignments/<単元>/` に置く）は、コースができてレッスンの ID が決まってから、そのコースの Issue で行います。それまでは目録の `upcoming`（準備中）に載せます。

## 高校の単元

高校「情報I」の標準課題は、2 単元を [`hs-info1/`](hs-info1/) に置いています。1 時間 = 1 ページのワークシート（0 ページは単元の見通し）と、
評価規準・ルーブリック・指導計画（先生用・3 ページ）です。

- `algorithm/`: アルゴリズムとプログラミング（情報I (3) ア(イ)・イ(イ)・8 時間）。プログラムは日本語タブの**共通テスト用プログラム表記**に合わせた書き方で、
  すべて自作のもの（大学入試センターの問題は写さない）。毎時「予想 → 実行 → 照らし合わせ → 直す」の順で、トレース表を実行の前に書く。
  配列は添字が 1 から始まる約束（冒頭の 1 行目のコメント）で書く。
- `network/`: ネットワークとデータ（情報I (4) と (3) ア(イ)・6 時間）。メッシュでつながりを設計してクラスのデータを集め、表計算ソフトで整理・分析して伝える。
  例のデータは作った数で、実在の人の記録ではない。送る値には個人を特定する情報を入れない設計にしている。
- ワークシートの「レッスン」の枠は、情報I のコースの名前で書いています。コースができてレッスンの ID が決まったら、名前を合わせて公開します
  （公開のスクリプトを足し、目録の `upcoming` から `units` へ移す）。それまでは目録の `upcoming`（準備中）のままです。
- 確かめ方: `node assignments/src/hs-info1/render-preview.mjs [algorithm|network]` で、`<単元>/out/preview/` に生徒用・先生用・評価規準の PDF と
  ページの PNG ができます。A4 1 枚を超えたページがあると知らせて、終了コード 1 で終わります（先に `check-public.mjs` の検査もします）。

## 高校 情報Ⅰ のワークシート（プログラミング以外の単元）

高校の情報Ⅰでは、プログラミング（いまの学習指導要領の (3) のプログラミング）は日本語モードのレッスンのコースが受け持ち、
それ以外の単元（いまの (1)(2)(4) と、(3) のコンピュータの仕組み・モデル化とシミュレーション）は紙と表計算のワークシートで扱います。
教科書の章立ては会社ごとに違うので、文部科学省の「高等学校情報科『情報Ⅰ』教員研修用教材」の章と学習で対応をとります。

- 雛形 [`hs-info1-worksheet/template.html`](hs-info1-worksheet/template.html): A4 縦・1 枚 = 1 つの題・50 分。項目は めあて・1. 確かめよう・2. やってみよう（手で・表計算で）・
  3. 考えよう（「手で解く → 空欄をうめる → 条件を変えて広げる」）・ふりかえり・教員用メモ・フッタ（研修用教材の章と学習・いまの学習指導要領・次の情報Ⅰ（仮称）・情報処理学会のテーマ）。
- 見本: `w01-binary.html`（2 進・16 進・ビットの演算・誤り検出）・`w02-data-analysis.html`（尺度・グラフの選び方・相関と因果・回帰と残差・欠けている値）・
  `w03-open-data.html`（オープンデータ）・`w04-information-system.html`（情報システムの流れの図）・`w05-random-simulation.html`（表計算での乱数のシミュレーション）。
- 対応表 [`hs-info1-worksheet/correspondence.html`](hs-info1-worksheet/correspondence.html): 研修用教材の第 1〜4 章と、ワークシート・コースの対応。ワークシートを足したら、ここにもリンクを足します。
- 生徒用と先生用は 1 つのファイルです。答えは `.ans`、記入例は `.ex`、丸を付ける正解は `.pick`、教員用メモは `.teacher-note` に書き、先生用だけに出ます（画面の上の切りかえか、URL の `?teacher`）。
- 表計算の関数は、Google スプレッドシートと Microsoft Excel のどちらでも同じに動くものだけを使います。数値の例は自作し、教科書・共通テストの問題は写しません。
- PDF は `node assignments/src/hs-info1-worksheet/render.mjs`（ファイル名を渡すとそれだけ）で `hs-info1-worksheet/out/` に生徒用と先生用ができます。紙面からはみ出すと止まります。
- 形の検査: `node --test assignments/src/hs-info1-worksheet/check.test.mjs`（ワークシートの一覧・フッタの 3 つの項目・対応表のリンク・公開してはいけない語）。
- 公開（`assignments/<単元>/` に置く）は、高校の標準課題の単元を決めるときに行います。それまでは原本だけです。

## 日本語の表記と Python の対応表

高校の情報I で、スモウルビーの日本語モード（共通テスト用プログラム表記）で書いたプログラムを、Python ではどう書くかを
並べた表です（A4 縦・2 枚）。高校の単元のワークシートに資料として載せます。

- 表のデータは [`hs-ja-python/table.json`](hs-ja-python/table.json)。1 行は、項目・日本語のプログラム・Python のプログラム・出力・
  気をつけること（Python とのちがい）の組です。`page` で、その表を何枚目に載せるかを決めます。
- 原本の [`table.html`](hs-ja-python/table.html) は `build.mjs` が `table.json` から作ります。手で直さず、`table.json` を直して作り直します。
- どの行も、日本語のプログラムを日本語モードで動かしたときと、Python のプログラムを python3 で動かしたときに「出力」を表示することを、
  `packages/scratch-gui/test/unit/lib/dncl/dncl-python-table.test.js` が確かめます（`table.html` が作り直しと同じかも確かめます）。
  入力のある行（`stdin`）は、日本語のほうは Ruby への変換だけを確かめます。
- 日本語のプログラムは、日本語モードが書き出す標準の形（字下げと行末の `:`）で書きます。ただし「比べる・組み合わせる」の行だけは、共通テストの問題文に出る `≧` を見せるために全角の記号で書きます（日本語モードは `≧` も `>=` も読み、書き出すときは `>=` にそろえます）。共通テストの問題は写しません（記法をまねた自作の例だけ）。

```bash
node assignments/src/hs-ja-python/build.mjs    # table.json → table.html
node assignments/src/hs-ja-python/render.mjs   # out/hs-ja-python.pdf と out/preview/page-<N>.png（2 枚に収まらなければ止まる）

## 共通テストの形の練習問題

高校の情報I で、大学入学共通テストのプログラミングの問題と同じ表記（共通テスト用プログラム表記）で書いた、自作の練習問題です。
大学入試センターの問題は写さず、表記と問い方の形（行番号・空欄・解答群・問題の約束）だけをまねています。

- 1 セットは A4 縦 1 枚で、「1 手で解く（トレース表・実行回数・出力）→ 2 空欄を埋める → 3 広げる」の 3 段です。
  実行回数は、トレースの機能を使わずに「手で数える」問いにしています。
- 問題のデータは [`hs-kyotsu-practice/problems.json`](hs-kyotsu-practice/problems.json)。セットごとに、問題文・問題の約束・
  用意された関数・プログラム（空欄は `【ア】`）・空欄の解答群と答え・3 段の問い・解説を書きます。問いの種類（`kind`）は
  `trace`（その行を実行する直前の値の表）・`count`（その行の実行回数）・`output`（データを変えたときの出力）・`blanks`・
  `extend`（プログラムを足す・替える・用意された関数を自分で定義する）・`count-formula`（実行回数を表す式）です。
- 生徒用の [`practice.html`](hs-kyotsu-practice/practice.html) と先生用の [`answers.html`](hs-kyotsu-practice/answers.html) は
  `build.mjs` が `problems.json` から作ります。手で直さず、`problems.json` を直して作り直します。
- `packages/scratch-gui/test/unit/lib/dncl/dncl-kyotsu-practice.test.js` が、日本語モードと同じ道で VM で動かして、
  答えを入れたプログラムが問題の出力を表示すること・**ほかの選択肢では同じ出力にならない（答えが 1 つに決まる）**こと・
  トレース表と実行回数の答えが実際と同じことを確かめます。問題を足したら、このテストで答えを確かめます
  （ほかの選択肢がたまたま同じ出力になることがあるので、そのときは選択肢かデータを替えます）。

```bash
node assignments/src/hs-kyotsu-practice/build.mjs    # problems.json → practice.html・answers.html
node assignments/src/hs-kyotsu-practice/render.mjs   # out/ に PDF 2 つと out/preview/ に PNG（1 枚に収まらなければ止まる）
```

## 生徒向けの単元の入口

`assignments/<単元>/index.html`（`/assignments/<単元>/`）は、[`unit-page.mjs`](unit-page.mjs) が目録（`assignments/index.json`）と各時間の `assignment.json` の `lessons` から作ります。
「今日」に出すレッスンの名前は [`lesson-names.json`](lesson-names.json) から引きます。時間の `lessons` を変えて開くレッスンが変わったら、ここにもレッスンの文言（`packages/scratch-gui/src/lib/lessons/*.locale.js` の `ja`）と同じ名前を足します（ずれると単体テストが落ちます）。
手で直さず、スクリプトを直して作り直します（単元の公開スクリプトは自分で作り直します）。

```bash
node assignments/src/unit-page.mjs assignments
```

### 単元のページからレッスンを開くリンク

単元とレッスンのコースの対応は `pages/site.json` の `lessons`（`unit` と `course`）に書きます。
生徒向けの単元の入口（`unit-page.mjs`）・先生用の単元のページと学校の種類のページ（`pages/build.mjs`）は、
この対応から `?lesson=<コース id>` のリンクと、添え書き（`lessonNote`。パソコンかタブレットで開いてもらうため）を作ります。
HTML に直書きしません。`lessons` に無い単元にはリンクを出しません。コース id は公開した id（`lesson-ids.js`）だけを使います。
決まりの正は [`docs/standard-assignments/README.md`](../../docs/standard-assignments/README.md) の「単元のレッスン」です。

学校の種類のページ（`es/`・`jhs/`・`hs/`）と入口（`index.html`）のレッスンは、`pages/site.json` の `courses`（コース id・表示名・言語・教科・学年）と
`entranceLesson`・`editorLinks` から `pages/build.mjs` が作ります。学校の種類の `grades` と学年が重なるコースを並べ、合うコースが無い学校の種類には
エディタを開くボタンを出します。表示名・言語・教科・学年はエディタのレッスン表（`courses.js`・`lessons.locale.js`）にそろえ、コース id は公開した id だけを使います
（ずれるとテストが落ちます）。決まりの正は同じ README の「学校の種類のページと入口のレッスン」です。

### 先生用の単元のページの並び

`assignments/<単元>/teacher/index.html` は、`pages/build.mjs` が目録と `pages/site.json`・`pages/course-of-study.json` から作ります（手で直しません）。

```bash
node assignments/src/pages/build.mjs
```

年度の札・「前の年度版」・前後の年度版への案内は、目録の `schoolYear` と `replaces` から作ります。開いた日で変わるので、ページに
並べ方のスクリプトを埋めこみます（決まりは `packages/scratch-gui/src/lib/standard-assignment-editions.js` の 1 か所だけ。[`editions.cjs`](editions.cjs) が取り出します）。

タブ（時間ごとの資料・評価規準・生徒に配る・学習指導要領）の下に、「この資料の使い方」「<学校の種類>のほかの単元」「スモウルビーについて」の順に並びます。
「スモウルビーについて」の文は `pages/site.json` の `about` に書きます。共同研究の年数（「7 年目」）は `about.record` の 1 か所だけなので、年度が変わったらここを直して作り直します。
単元ごとの「授業の進め方」（時間ごとの流れと、困ったとき）は `pages/site.json` の `plans` に書きます。
タブ「学習指導要領」の文は `pages/course-of-study.json` に書きます。単元を足したらここにも足し、教材を公開したときと告示が出たときに、smalruby.jp の学習指導要領のページとそろえて見直します。
決まりの正は [`docs/standard-assignments/README.md`](../../docs/standard-assignments/README.md) の「単元のページの並び」と「学習指導要領とのつながり」です。

## 直し方

1. 原本の HTML を直す。画像は各単元の `images/`、ルビーのコードは `ruby/`。
   ブラウザで HTML を開けば、そのまま見た目を確かめられます（ワークシートは画面上部の「先生用」で先生用に切り替わる）。
2. ワークシートは、ページが A4 1 枚に収まっているかを確かめる（`out/preview/` に PDF とページの PNG ができる）。

   ```bash
   node assignments/src/d3-keisoku-seigyo-10h/render-preview.mjs
   node assignments/src/d2-bidirectional-content-8h/render-preview.mjs
   node assignments/src/d2-bidirectional-content-10h-2027/render-preview.mjs
   node assignments/src/hs-koshien-2h/render-preview.mjs
   ```

3. 「はじめの一歩」の画面の写真を撮り直すときは `node assignments/src/first-step/capture-screens.mjs`
   （既定は https://smalruby.app/ 。`BASE_URL` に PR のプレビューの URL を渡すと、出す前の画面を撮れる）。

スクリプトはリポジトリのどこから流してもよく、パスは各スクリプトの置き場から決まります。
chromium は playwright のもの（`channel: 'chromium'`）を使います。

## PDF を作り直す

```bash
node assignments/src/d3-keisoku-seigyo-10h/render-assignments.mjs   # rubric.pdf と .pptx も作る
node assignments/src/d2-bidirectional-content-8h/render-assignments.mjs   # rubric.pdf と .pptx も作る
node assignments/src/d2-bidirectional-content-10h-2027/render-assignments.mjs   # rubric.pdf と .pptx も作る
node assignments/src/hs-koshien-2h/render-assignments.mjs   # .pptx も作る
node assignments/src/first-step/render.mjs
```

ワークシートの描画スクリプトは、PDF の横に同じページの PowerPoint（`worksheet.pptx`。Google スライドに直せる）も作る
（[`worksheet-slides.mjs`](worksheet-slides.mjs) が紙面を撮って記入欄を測り、[`pptx.mjs`](pptx.mjs) が依存なしで .pptx を書く）。
`--slides-only` を付けると、.pptx だけを作り直す（PDF を変えずに .pptx だけを直したいとき。公開中の PDF を `out/` に写してから公開する）。
形と記入欄の決まりは [`docs/standard-assignments/README.md`](../../docs/standard-assignments/README.md) の「ワークシートの PowerPoint」。

**フォント**: 紙面は Noto Sans CJK JP で描く（公開中の PDF もこれ）。無い環境では別の字形になって、紙面が A4 からはみ出す
（.pptx の描画は「taller than A4」と警告を出す）。devcontainer では `apt-get install fonts-noto-cjk` で入れ、
`~/.config/fontconfig/fonts.conf` で `Noto Sans JP` を `Noto Sans CJK JP` に向ける。

```xml
<fontconfig>
  <alias><family>Noto Sans JP</family><prefer><family>Noto Sans CJK JP</family></prefer></alias>
</fontconfig>
```

できた PDF は各単元の `out/assignments/` に入ります。いま公開しているものと文字が同じかは、
`pdftotext -layout` の結果を比べて確かめます（画像の縮め方などでファイルの中身は毎回少し変わるので、ファイルの一致では比べない）。

## 公開する（版を上げる）

一度置いた版のディレクトリ（`assignments/<単元>/v<版>/`）は変えません。直したら単元の版を上げて置きます。
版は単元で 1 つで、1 時間だけ直しても単元の版を上げます。

```bash
python3 assignments/src/d3-keisoku-seigyo-10h/publish-assignments.py assignments 1.0.1
python3 assignments/src/d2-bidirectional-content-8h/publish-assignments.py assignments 1.0.1
python3 assignments/src/d2-bidirectional-content-10h-2027/publish-assignments.py assignments 1.0.1
python3 assignments/src/hs-koshien-2h/publish-assignments.py assignments 1.0.1
python3 assignments/src/first-step/publish.py assignments 1.0.1
```

- `assignments/<単元>/v<版>/` に PDF と `unit.json`・`<時間>/assignment.json` を置き、`assignments/<単元>/`（最新）を同じ中身にします。
  `assignments/index.json` の、その単元の項目も書きかえます（ほかの単元・`upcoming`・`moved` はそのまま）。
  既にある版のディレクトリは上書きしません。`UNIT` には年度（`schoolYear`）を必ず書きます（無いと止まります。新しい年度版の足し方は `docs/standard-assignments/README.md` の「年度版」）。単元と時間の説明（タイトル・めあて・レッスン・学習指導要領）は公開のスクリプトの `UNIT`・`TIMES` に書いてあります。
- 置き方は 5 つのスクリプトが [`publish_unit.py`](publish_unit.py) を共有しています。使えない名前（`v` で始まり数字が続く名前・`student`・`teacher`・`index`・`src`・`es`・`jhs`・`hs`）を渡すと止まります。
- **紙面が変わっていない資料は、前の版のファイルを `out/assignments/<単元>/` に写してから公開します。** 描き直した PDF・PowerPoint は、
  紙面が同じでもファイルの中身が少し変わるので、そのまま公開すると、目録の `contentVersion`（中身が最後に変わった版）が全部の時間で上がり、
  クラス管理が、変わっていない時間にも「新しい版」を知らせてしまいます。変わっていないことは `pdftotext -layout` で確かめてから写します。
- `--replace-unreleased`: その版がまだ develop に無い（PR がマージされていない）ときだけ置き直します。
- 置いたら `packages/scratch-gui/test/unit/standard-assignments.test.js` を流します。

### 単元・時間の名前を変える

1. 公開のスクリプトの `UNIT`・`TIMES` の名前を変え、`assignments/index.json` の `moved` に古い名前と新しい名前を足します
   （単元は `{"kind": "unit", "from": "<古い単元>", "to": "<新しい単元>"}`、時間は `{"kind": "time", "from": "<古い id>", "to": "<新しい id>"}`）。
2. 古い名前の版より新しい版で公開します（単元の名前を変えても、版の番号は古い名前の版の続きにします。
   時間をほかの単元へ移すときは、移す先の単元を、移す元の単元の古い版より新しい版で公開します）。公開のスクリプトは、古い名前の置き場にある版のフォルダ（`assignments/<古い単元>/v<版>/<古い時間>/`）を、
   新しい名前の置き場の同じ版（`assignments/<新しい単元>/v<版>/<新しい時間>/`）へ写します（`carry_moved_versions`）。
   写しの `assignment.json` は `id`・`unit`・`name` だけが新しい名前になり、ほかは古い版のままです。
   クラス管理は課題に残した id を `moved` でたどって、新しい名前の置き場の残した版を読むので、この写しが無いと 404 になります。
   写す版が公開する版と同じか新しいとき、写す先に別の中身の時間がある（版の番号がぶつかる）ときは、何も置かずに止まります。
3. 古い名前の置き場は変えず、消しません（前から配った URL をそのまま開けるように）。
