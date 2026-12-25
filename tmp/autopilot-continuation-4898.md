<!-- autopilot-continuation issue=4898 phase=implement iteration=1 -->
## 完了済み
- 実装はコミット e6eab395f7（`fix(lessons): show the script of hint 1 on the first screen`）。まだ push していない。PR も無い。
  - `packages/scratch-gui/src/lib/lessons/start-script.js`（探す・位置を決める純粋関数）と `use-start-script.js`（開いたときに 1 回だけ動かす hook）。`containers/lesson-mode.jsx` から呼ぶ。`blocks.jsx` は変えていない。
  - `courses.js` に `startScript` の印（表の 10 個 + 3-2 + 3-1 の計 12 チャレンジ）。
  - `hint-targets.js` の `computeHintPlacement`: よけられる所が 1 つも無いときも「左の端」を試す（1024×768 の 4-1・5-1）。
  - `docs/lessons/README.md` を更新。
- RED: 実装の前に unit の 2 ファイルはモジュールが無くて落ちた。integration の 2 件（1-4 は頭の y=1169、2-3 は y=-323 で画面の外）も、直す前のコードの dev server に当てて落ちた。
- GREEN: `start-script`・`use-start-script`・`hint-targets` の unit 129 件。integration の 2 件は、最後のコードの dev server に当てた一時の写しで通った（写しは消した）。`file://` のビルドでは、最後のコードをまだ流していない（CI で確かめる）。
- 画面の測定（頭が写り、吹き出しに 40px より多く隠れない）: 最後のコードで、ja-Hira は 1300×800 と 1024×768 の全 12 個が OK。ja / en は 1024×768 の 6 個（1-4・2-1・2-2・3-1・4-1・5-1）が OK。
  ja / en の 1300×800 の全 12 個と、1024×768 の残りの 6 個は、上の余白を 24px → 12px に変える前のコードで OK（変えたあとは測っていない）。
## 残タスク
- docs の画像 1102・1104・1105・1106 の撮り直し。`BUG_REPORT_API_ENDPOINT` の無い dev server では撮影の道具が止まり、1 枚も撮り直せていない。
- 最後のコードで `courses.test.js`・`lesson-mode.test.jsx` と `bin/lint-changed` を流し直す（途中のコードでは、2 つのテストは通った。lint は propTypes の 1 件を直し、そのファイルだけ通した）。
- push と Draft PR の作成。
## 次の一手
1. `bin/lint-changed` と上の 2 つのテストを流す。
2. `BUG_REPORT_API_ENDPOINT=<任意の URL> npm start` で dev server を起動し、`ONLY=1102,1104,1105,1106 DOCS_SHOTS=1 node tools/playwright-verify/capture-lessons-completed-toast.mjs` で撮り直して目で確かめる。`node tmp/measure2.mjs fin 1300x800 ja,en` で測り直す（tmp の道具は git の外）。
3. `[skip preview]` を付けてコミットし、`bin/autopilot-push --base topic/lessons-lm`、Draft PR（base `topic/lessons-lm`・`Closes #4898`）を作る。
   - 「## 期待値を変えたテスト」: `courses.test.js` のチャレンジの既定値に `startScript: null` を足した（項目が増えたため）。
   - `decisions` に書くこと: 3-1 にも印を付けた。Blockly のスクロールの限りで、1300×800 の 2-2・2-3・3-1・3-3・4-2 は、頭は吹き出しの上に見えるが、その下の部分は左の端の約 59px が吹き出しに隠れる（Issue の案の 40px を超える）。
     1300×600（授業 PC・DoD の外）では、パレットを指す 7 個（2-1・2-2・2-3・3-1・3-3・4-2・4-3）で頭も 59px 隠れる（余白を変える前の測定）。
## 継続して安全か
はい。dev server とブラウザは止めた。作業はすべてコミット済みで、外への書きこみ（push・PR・コメント）はしていない。
