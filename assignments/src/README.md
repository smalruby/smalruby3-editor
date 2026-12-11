# 標準課題の原本（assignments/src/）

スモウルビー標準課題（`assignments/<課題の ID>/`）の PDF の**原本**と、PDF を作るスクリプトです。
ここにあるものは、課題と同じく CC0 1.0 です（[`../LICENSE`](../LICENSE)）。
サイト（`smalruby.app/assignments/`）には出しません（`packages/scratch-gui/webpack.config.js` のコピーで `src/` を外しています）。
標準課題の決まりごと（ID・版・JSON の形）は [`docs/standard-assignments/README.md`](../../docs/standard-assignments/README.md) を見てください。

## ここに置くもの・置かないもの

- **置くもの**: 公開する資料の原本だけ。ワークシートの HTML、紙面の画像、ルビータブのコード、ルーブリックの HTML、
  PDF を作るスクリプトと公開のスクリプト、直し方の手順書。
- **置かないもの**: 期末のテストの問題・答え・採点の資料、生徒の作品や名前、見本の作品（sb3）とそれを作るスクリプト、
  教科書の本文。これらは非公開の `education` リポジトリにあり、**このリポジトリには決して足しません**。
  原本の中にも、それらへの参照（ファイル名・置き場・出版社名）を書きません。
- 生成物（PDF・確認用の PNG）は各単元の `out/` にでき、git には入れません。公開する PDF は `assignments/<課題の ID>/` に置きます。

[`check-public.mjs`](check-public.mjs) が、原本に公開してはいけない語が残っていないかを検査します。
描画のスクリプトは PDF を作る前にこれを呼び、語が残っていたら止まります。単独でも流せます。

```bash
node assignments/src/check-public.mjs
```

## 単元

| ディレクトリ | 課題 | 原本 | 手順書 |
|---|---|---|---|
| [`d3-keisoku-seigyo-10h/`](d3-keisoku-seigyo-10h/) | `jhs-tech-d3-control-*`（中学校 技術 D(3) 計測・制御） | `worksheet.html`・`rubric.html` | [`WORKFLOW.md`](d3-keisoku-seigyo-10h/WORKFLOW.md) |
| [`d2-bidirectional-content-8h/`](d2-bidirectional-content-8h/) | `jhs-tech-d2-chat-*`（中学校 技術 D(2) 双方向性のあるコンテンツ） | `worksheet.html`・`rubric.html` | [`WORKFLOW.md`](d2-bidirectional-content-8h/WORKFLOW.md) |
| [`hs-koshien-2h/`](hs-koshien-2h/) | `hs-pg-koshien-ni-chousen-*`（高校 2 時間の特別授業 スモウルビー甲子園にちょうせん） | `worksheet.html`（練習マップは練習ゲームの `mock-maps.js` を読んで描く） | [`WORKFLOW.md`](hs-koshien-2h/WORKFLOW.md) |
| [`first-step/`](first-step/) | `es-pg-kyou-kara-programmer-01-first-step`（小学校 はじめの一歩） | `map.html`（スモウルビーの地図）・`script.html`（最初の 5 分の台本） | このファイル |
| [`es-lesson-plan/`](es-lesson-plan/) | 小学生向けのコースの標準課題（指導案。まだ公開していない） | `template.html`（雛形）・`math5-polygon.html`（見本: 算数 5 年「正多角形と円」）・`music3-rhythm.html`（音楽 3 年「リズムをつくろう」）・`social4-region.html`（社会 4 年「都道府県の様子」）・`science6-microbit.html`（理科 6 年「電気の利用」）・`class5-catch-game.html`（学級活動・総合 5 年「キャッチゲームをつくろう」）・`lesson-plan.css` | 下の「小学生向けの指導案」 |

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
  公開（`assignments/<課題の ID>/` に置く）は、コースができてレッスンの ID が決まってから、そのコースの Issue で行います。

## 直し方

1. 原本の HTML を直す。画像は各単元の `images/`、ルビーのコードは `ruby/`。
   ブラウザで HTML を開けば、そのまま見た目を確かめられます（ワークシートは画面上部の「先生用」で先生用に切り替わる）。
2. ワークシートは、ページが A4 1 枚に収まっているかを確かめる（`out/preview/` に PDF とページの PNG ができる）。

   ```bash
   node assignments/src/d3-keisoku-seigyo-10h/render-preview.mjs
   node assignments/src/d2-bidirectional-content-8h/render-preview.mjs
   node assignments/src/hs-koshien-2h/render-preview.mjs
   ```

3. 「はじめの一歩」の画面の写真を撮り直すときは `node assignments/src/first-step/capture-screens.mjs`
   （既定は https://smalruby.app/ 。`BASE_URL` に PR のプレビューの URL を渡すと、出す前の画面を撮れる）。

スクリプトはリポジトリのどこから流してもよく、パスは各スクリプトの置き場から決まります。
chromium は playwright のもの（`channel: 'chromium'`）を使います。

## PDF を作り直す

```bash
node assignments/src/d3-keisoku-seigyo-10h/render-assignments.mjs   # rubric.pdf も作る
node assignments/src/d2-bidirectional-content-8h/render-assignments.mjs   # rubric.pdf も作る
node assignments/src/hs-koshien-2h/render-assignments.mjs
node assignments/src/first-step/render.mjs
```

できた PDF は各単元の `out/assignments/` に入ります。いま公開しているものと文字が同じかは、
`pdftotext -layout` の結果を比べて確かめます（画像の縮め方などでファイルの中身は毎回少し変わるので、ファイルの一致では比べない）。

## 公開する（版を上げる）

一度置いた版のディレクトリ（`assignments/<課題の ID>/<版>/`）は変えません。直したら新しい版で置きます。

```bash
python3 assignments/src/d3-keisoku-seigyo-10h/publish-assignments.py assignments 0.1.2 --only=jhs-tech-d3-control-02-sensor-led
python3 assignments/src/d2-bidirectional-content-8h/publish-assignments.py assignments 0.1.2
python3 assignments/src/hs-koshien-2h/publish-assignments.py assignments 0.1.1
python3 assignments/src/first-step/publish.py assignments 0.1.3
```

- `assignments/<ID>/<版>/` に PDF と `assignment.json`（`series.json`）を置き、`assignments/<ID>/`（最新）を同じ中身にします。
  既にある版のディレクトリは上書きしません。課題の説明（タイトル・めあて・レッスン）は公開のスクリプトの中に書いてあります。
- `--replace-unreleased`（d3・d2・hs-koshien-2h）: その版がまだ develop に無い（PR がマージされていない）ときだけ置き直します。
- `--only=<ID>,...`（d3・d2・hs-koshien-2h）: 直した課題だけ版を上げます（シリーズの ID も書けます）。
- 版を上げたら、`assignments/index.json` の版をそろえ、`packages/scratch-gui/test/unit/standard-assignments.test.js` を流します。
