# ワークシートの直し方（スモウルビー甲子園にちょうせん（hs-pg-koshien-ni-chousen））

高校生向けの 2 時間の特別授業のワークシート。**`worksheet.html` が原本**。PDF は HTML から作る（PDF・PNG は git に入れない）。
全体の決まり（公開してよいもの・版の上げ方）は [`../README.md`](../README.md)。

ワークシートは穴埋めではなく、授業の PC（1300×600）の小さな画面と一緒に**手もとで見る道具**にする。
ページは少ないほどよい（3〜6 ページ。いまは 4 ページ）。

```
worksheet.html  ←── 原本（ここを手で直す）
   └─ ../../../packages/scratch-vm/src/extensions/koshien/mock-maps.js
        … 練習マップ（練習ゲームのデータをそのまま読んで方眼に描く。写さない）
```

## 1. 授業で使うページ

課題ごとに次のページを PDF にする（`render-assignments.mjs` の `HOURS`）。

| ページ | 中身 | 課題 |
| --- | --- | --- |
| 0 チートシート | 操作のしかた（拡張機能・緑の旗と停止・パネル・「すべて」と「じぶん」・ツールチップ・ログ・練習設定・「AI を試す」と「AI を保存」）と、命令の一覧（ブロックの表示名と Ruby の `koshien.*`） | `hs-pg-koshien-ni-chousen-01-search-goal`（1 時間目・レッスン 1〜6） |
| 1 座標の方眼 | 練習マップ「そうげん」と白紙の 17×17 の方眼（X・Y は 0〜16） | 同上 |
| 2 作戦シート（提出） | ルールと点数の早見表・作戦を考える欄・アクティビティ図の枠・対戦の記録 | `hs-pg-koshien-ni-chousen-02-strategy`（2 時間目・レッスン 7〜11 と対戦） |
| 3 練習マップ集 | すいろ・くら・めいろと、レッスンごとのマップと相手 AI | 同上 |

- 既定は生徒用。画面上部のバーの「先生用」にチェックを入れると、記入例が赤字で入り、指導メモ（時間配分・つまずきやすいところ・
  パネルでのデバッグのしかた）が出る（`body.teacher`）。先生用の方眼には、レッスン 1・2 の決まった道（3:2 → 8:9）を赤くぬる。
- 印刷するときは A4 縦・余白なし・「背景のグラフィック」を ON。

## 2. 直して確かめる

1. `worksheet.html` を直す。
2. 見た目を確かめる（`out/preview/` に PDF とページごとの PNG ができる）:
    ```bash
    node assignments/src/hs-koshien-2h/render-preview.mjs
    ```
3. 出力される各ページの高さを見る。**`794x1123 px` が A4 1 枚**。先生用は記入例と指導メモが入るので、生徒用より先にあふれる。
4. PDF を作って公開する（版の上げ方は [`../README.md`](../README.md)）:
    ```bash
    node assignments/src/hs-koshien-2h/render-assignments.mjs
    python3 assignments/src/hs-koshien-2h/publish-assignments.py assignments <版>
    ```

## 3. 気をつけること

- **練習マップは `mock-maps.js` のものだけ**（スモウルビーのオリジナル）。公式の対戦マップは載せない。練習マップを直したら、PDF を作り直して版を上げる。
- ルールと点数・命令の振る舞いの正は `docs/extension-koshien/README.md`（「関連ブロック」「練習ゲームのルール」「練習マップ」）。
  ブロックの名前はパレットの表示名（`packages/scratch-vm/src/extensions/koshien/translations.json`）、Ruby は「AI を保存」が出す形にそろえる。
- 記入例の変数・リストの名前は、コースの決まり（`docs/lessons/README.md` の「スモウルビー甲子園にちょうせん」。リスト「アイテム」「通らない座標」・変数「ターン」など）にそろえる。
- 壊せる壁は斜線の模様にしない（PDF が数倍に大きくなる）。単色に × を書く。
- 公開の情報だけを使う。ゲームサーバーのソース・試験・採点の資料にふれない（`.claude/rules/education-content.md`）。
