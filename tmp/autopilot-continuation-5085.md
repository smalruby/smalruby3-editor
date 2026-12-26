<!-- autopilot-continuation issue=5085 phase=implement iteration=1 -->
## 完了済み
- 実装（`hint-targets.js` の `HINT_GROUPS`・`TWO_PLACES_GROUP`・`steps[].alsoTarget` 18 ページ・aside / clearance の計算の削除・照らし方）。
- 単体テストの書きかえ。RED（実装の前に 517 件中 18 件が落ちた。記録は `tmp/red.txt`）。命令一覧のページのテストも、先に 1 件落ちるのを見てから直した。
  最後に流したもの: hint-targets・components/lesson-hint・containers/lesson-hint の 199 件が通過。
- `docs/lessons/README.md`・`docs/design-system/components/lesson-hint.md`・画像の撮り直し（1300×600・ja）。
- モックアップとの比較画像 `docs/lessons/screenshots/pr-5085-mock-vs-impl.png`（5 場面とも同じ位置）。PR には、この画像を足したコミットの raw URL で載せ、あとのコミットで消す。
- ja の測定（下の表）。変えた後は、変える前に測った吹き出しの大きさから式で計算した値。見本 11 チャレンジ 52 行の実測と比べ、45 行が一致。違った 7 行は、変える前の測定の読み違い（800px の画面の高さを読んだ）で、実測は画面の中に収まっていた。

| ja | ページ | 前 | 後（計算） |
|---|---|---|---|
| 1300×800 | 486 | 207 | 51（ルビーのエディタ 41・両方を使う 10） |
| 1300×600 | 486 | 208 | 77（ルビーのエディタ 67・両方を使う 10） |

- 数え方: 押す場所と見る場所の面積の 1 割より多く隠れるページ。スクリプトエリアは、置いてあるスクリプトの面積。ルビーのエディタはエディタの面積（モックアップと同じ）。1 段目で済んだ「動かして見る」のページ・図を読むページ・レッスン 0 は入っていない。
- 残る理由: ルビーのエディタは幅 500 前後の吹き出し（ブロックと Ruby を並べる）で、エディタの右端が 1〜2 割隠れる。両方を使う 10 ページは、始めから入っているスクリプトにかかる（モックアップで「いまと同じ位置」と決めた場所。6〜7 割隠れる）。

## 残タスク
- integration テスト 2 ファイル（`smalruby-lessons-hint`・`smalruby-lessons-start-script`）。書きかえたが、**170 秒で終わらず、結果はまだ無い**。1 ファイルずつ流す（`packages/scratch-gui/build` を使う）。
- ja-Hira と en の測定、レッスン 0 の測定、スマホ（844×390）の前後が同じことの確かめ。どれもまだ測っていない。
- 変えたファイルの単体テスト（use-start-script・read-diagram・courses・published-courses・lesson-mode を含む）と `bin/lint-changed` の最後の確認。
- レッスン 0（0528〜0531 など）と 1101・07xx の画像が、新しい位置と合っているかの確かめと撮り直し。`docs/lessons/design.md` の古い記述の確かめ。
- 比較画像と、この引き継ぎのファイルをブランチから消し、push して Draft PR（base は topic/lessons-lm）を作る。後片付け（`packages/scratch-gui/build`・`tmp/build-*`）。
- 結果の `decisions`: ルビータブの ▶（14）を左下のグループに入れた／「命令一覧」を見せる 1 ページ（ruby1-l0-command-list の 1）は、左の一覧が隠れるのでグループに入れない／拡張機能のボタンをパレットのグループに入れた／両方を使うページは `alsoTarget` の印で決めた（18）／表に無い場所はそばのまま／ルビータブは暗くせず輪だけ／図を読むページは 1 段目のまま。

## 次の一手
- 測る道具: `node tmp/measure.mjs <build のディレクトリ> <ja|ja-Hira|en> <pc|sp> <並列> <id の正規表現か -> <名前>` → `tmp/m-<名前>.json`（チャレンジごとに保存）。数えるのは `python3 tmp/predict.py <言語>`（`m-before-<言語>.json` を読む）。変える前のビルドは `tmp/build-before`。
- **並列は 4 まで。測定・ビルド・テスト・撮影を重ねない**（8 並列とビルドを重ねて、どれも 10 分止まった）。1 行およそ 1 秒なので、言語ごとに分け、id の正規表現で 1 分くらいずつに切る。時間が足りなければ、測った範囲を PR にそのまま書く。
- まず integration テストを 1 ファイルずつ流し、次に PR を Draft で作り、測定は最後に本文へ足す。

## 継続して安全か
はい: 変更はすべてコミット済みで、公開したコースの id・並び・文言・判定は変えていない。人間の判断を待つものは無い。
