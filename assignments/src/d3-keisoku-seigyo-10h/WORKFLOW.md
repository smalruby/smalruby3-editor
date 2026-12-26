# ワークシートの直し方（計測・制御（sensor-control））

**`worksheet.html` が原本**。PDF と PowerPoint（`.pptx`）は HTML から作る（PDF・PowerPoint・PNG は `out/` にでき、git に入れない。公開の置き場へは公開スクリプトが写す）。HTML を直したら、PDF と一緒に `.pptx` も作り直す。
全体の決まり（公開してよいもの・版の上げ方）は [`../README.md`](../README.md)。

```
worksheet.html  ←── 原本（ここを手で直す）
   ├─ images/*.png  … ブロック画像・エディタの全体図・部品の写真
   └─ ruby/*.rb     … ルビータブの実物のコード（HTML の <pre class="ruby"> に貼る元）
```

## 1. 授業で使うページ

ワークシートは 13 ページ（0〜12）。課題ごとに次のページを PDF にする（`render-assignments.mjs` の `HOURS`）。

| 課題 | ページ |
|---|---|
| `sensor-control-intro`（第 1 時） | 0（見通し）・1（計測・制御システム）・2（スモウルビー復習） |
| `sensor-control-sensor-led`（第 2 時） | 3（機器の接続）・4（センサーと LED） |
| `sensor-control-auto-light`（第 3 時） | 5（自動点灯 LED ライト） |
| `sensor-control-motor`（第 4 時） | 6（モーター・サーボ・トルク） |
| `sensor-control-iot`（第 5 時） | 7（IoT・メッシュ） |
| `sensor-control-problem-solving`（第 6〜10 時） | 8（課題設定）・9（構想）・10（制作とデバッグ）・11（発表・評価）・12（改善・まとめ） |

- 既定は生徒用。画面上部のバーの「先生用」にチェックを入れると、空欄に答えが赤字で入り、
  ふりかえり枠が指導メモに入れ替わる（`body.teacher`）。
- 印刷するときは A4 縦・余白なし・「背景のグラフィック」を ON。

評価規準とルーブリックは `rubric.html`（シリーズの `rubric.pdf`）。

## 2. 直して確かめる

1. `worksheet.html` を直す。
2. 見た目を確かめる（`out/preview/` に PDF とページごとの PNG ができる）:
   ```bash
   node assignments/src/d3-keisoku-seigyo-10h/render-preview.mjs
   ```
3. 出力される各ページの高さを見る。**`794x1123 px` が A4 1 枚**。超えたページは印刷で次のページへあふれるので、
   内容を詰めるか、そのページの `<section class="sheet">` に `dense` クラスを付ける（文字を 1 段小さくする）。

### ブロック画像やプログラムを変えるとき

ブロック画像（`images/s*.png`（ブロック画像）と `ruby/s*.rb`）は、見本の作品をスモウルビーで開いて headless で撮ったもの（手で描きかえない）。
見本の作品と撮影のスクリプトは公開しない資料に置いてある。撮り直したら、`images/` と `ruby/` を置きかえ、
HTML の `<pre class="ruby">` を `ruby/*.rb` の中身に合わせる。

## 3. 変更しやすいポイント（HTML の構造）

| 直したいもの | 場所 |
|---|---|
| シリーズ名（スモウルビー・オン・中学校） | 各ページの `<div class="banner">`。小学校版・高校版はここを差し替える |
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
| 画像の大きさ | CSS の `.blocks img` / `.two img` / `.two.compact img` / `.annot img` の `max-height` |
| 2 ページの画面図の番号（①〜⑨） | `<div class="annot">` 内の `<span class="mk">` の `left`/`top`（**画像に対する %**）。`.mk.sm` は小さい版 |
| 2 ページの名前表 | `<table class="names">`。**説明は 1 行に収まる長さにする**（折り返すとページがあふれる） |

**入力・処理・出力の色**は CSS 変数 `--in` / `--proc` / `--out` で一括変更できる。

## 4. 気をつけること

- 光センサーのしきい値は教室ごとに違う（反射光を測るため）。4 ページで生徒に実測させる。
- ページの余裕は少ない（content の上限はおよそ 1070px）。何か足すときは `.parts img` / `img.ports` /
  `.two.compact img` の `max-height` で相殺する。
- 先生用は指導メモが長いページ（0・7・12）がぎりぎり。メモを足すとページが増える。
- ライセンスは CC0 1.0。原本に、公開しない資料（見本の作品のファイル・テスト・教科書）への参照を書かない
  （`../check-public.mjs` が描画の前に検査して止める）。
