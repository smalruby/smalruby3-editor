# ワークシートの直し方（双方向性のあるコンテンツ（jhs-tech-d2-chat））

**`worksheet.html` が原本**。PDF は HTML から作る（PDF・PNG は git に入れない）。
全体の決まり（公開してよいもの・版の上げ方）は [`../README.md`](../README.md)。

```
worksheet.html  ←── 原本（ここを手で直す）
   ├─ images/*.png  … ブロック画像・エディタの全体図・部品の写真
   └─ ruby/*.rb     … ルビータブの実物のコード（HTML の <pre class="ruby"> に貼る元）
```

## 1. 授業で使うページ

ワークシートは 12 ページ（0〜11）。課題ごとに次のページを PDF にする（`render-assignments.mjs` の `HOURS`）。

| 課題 | ページ |
|---|---|
| `jhs-tech-d2-chat-01-intro`（第 1 時） | 0・1・2 |
| `jhs-tech-d2-chat-02-input-output`（第 2 時） | 3 |
| `jhs-tech-d2-chat-03-message`（第 3 時） | 4 |
| `jhs-tech-d2-chat-04-mesh`（第 4 時） | 5 |
| `jhs-tech-d2-chat-05-find-problems`（第 5 時） | 6 |
| `jhs-tech-d2-chat-06-design`（第 6 時） | 7 |
| `jhs-tech-d2-chat-07-build-debug`（第 7 時） | 8 |
| `jhs-tech-d2-chat-08-evaluate-improve`（第 8 時） | 9・10・11 |

評価規準とルーブリックは `rubric.html`（シリーズの `rubric.pdf`）。

- 既定は生徒用。画面上部のバーの「先生用」にチェックを入れると、空欄に答えが赤字で入り、
  ふりかえり枠が指導メモに入れ替わる（`body.teacher`）。
- 印刷するときは A4 縦・余白なし・「背景のグラフィック」を ON。

## 2. 直して確かめる

1. `worksheet.html` を直す。
2. 見た目を確かめる（`out/preview/` に PDF とページごとの PNG ができる）:
   ```bash
   node assignments/src/d2-bidirectional-content-8h/render-preview.mjs
   ```
3. 出力される各ページの高さを見る。**`794x1123 px` が A4 1 枚**。超えたページは印刷で次のページへあふれるので、
   内容を詰めるか、そのページの `<section class="sheet">` に `dense` クラスを付ける（文字を 1 段小さくする）。

### ブロック画像やプログラムを変えるとき

ブロック画像（`images/p*.png`（ブロック画像）と `ruby/p*.rb`）は、見本の作品をスモウルビーで開いて headless で撮ったもの（手で描きかえない）。
見本の作品と撮影のスクリプトは公開しない資料に置いてある。撮り直したら、`images/` と `ruby/` を置きかえ、
HTML の `<pre class="ruby">` を `ruby/*.rb` の中身に合わせる。

## 3. 変更しやすいポイント（HTML の構造）

| 直したいもの | 場所 |
|---|---|
| シリーズ名（スモウルビー・オン・中学校） | 各ページの `<div class="banner">`。小学校版・高校版はここを差し替える |
| **単元名のチップ（左上の黒い帯）** | 各ページの `<span class="unit">`。CSS は `.banner .unit`。**印刷したとき、どちらの単元のワークシートか左上でひと目で分かるようにするためのもの**（双方向コンテンツ / 計測・制御） |
| 記名欄（学年・組・番・氏名・**参加コード**） | `<div class="name-line">`。幅は `.nm`（氏名 40mm）/ `.cd`（参加コード 36mm） |
| 生徒に考えさせる枠（★） | `<div class="ask">` |
| 課題番号（先生の確認欄は付けない） | `<div class="task">` |
| めあて / ふりかえり（**先生の確認はここだけ**） | `<div class="goal">` / `<div class="foot-eval">`（`.teacher` が先生の確認） |
| 教員用メモ | `<div class="teacher-note">`（**先生用のときだけ表示**。ふりかえり枠と入れ替わる） |
| 空欄の答え（赤字） | 空欄の中に `<span class="ans">答え</span>` を入れる。先生用のときだけ赤字で表示 |
| 括弧の中の空欄 | `<span class="ans-in"><span class="ans">答え</span></span>` |
| 記入欄の高さ | `.rules div`（8.4mm＝1 行）／`.write`（16mm）/`.sm`(12)/`.lg`(28)/`.xl`(45)／`.blank`(6.6mm) |
| フッタ（出典・ライセンス） | `<div class="foot">` |
| ページ全体の詰め具合 | `<section class="sheet dense">` の `dense` の有無 |
| 画像の大きさ | CSS の `.blocks img` / `.two img` / `.annot img` の `max-height`。**プログラムのブロック画像は `max-height` で縛らない**（列に余白があっても小さいままになり、印刷で判読できなくなる）。列幅いっぱいに広げるか、`.two.progpair img` のように `max-width` で上限を決める |
| プログラム画像が小さくて読めない | まず**紙面での実寸(mm)と原寸比**を測る。**原寸比 0.7 未満は印刷で判読しづらい**。行の高さは「背の高い方の画像」で決まるので、**低い方は幅を広げてもページは伸びない**（ただ取り）|
| 2 ページの画面図の番号（①〜⑨） | `<div class="annot">` 内の `<span class="mk">` の `left`/`top`（**画像に対する %**）。`.mk.sm` は小さい版 |
| 2 ページの名前表 | `<table class="names">`。**説明は 1 行に収まる長さにする**（折り返すとページがあふれる） |

**入力・処理・出力の色**は CSS 変数 `--in` / `--proc` / `--out` で一括変更できる。

## 4. 気をつけること

- キャラクターはスモウルビーのシマラビ・シマネコ（Scratch のキャラクターは CC0 にできないので使わない）。
- 記入欄を広げたため、どのページも余裕が少ない（content の上限はおよそ 1070px）。
  何か足すときは画面図の `max-height`・`.two.compact img`・`.names td`・`.flow td` の `line-height` を削って相殺する。
- 画面図の番号マーカーは画像に対する % 指定なので、`editor-overview.png` を撮り直すとずれる。撮り直したら座標を測り直す。
- ライセンスは CC0 1.0。原本に、公開しない資料（見本の作品のファイル・テスト・教科書）への参照を書かない
  （`../check-public.mjs` が描画の前に検査して止める）。
