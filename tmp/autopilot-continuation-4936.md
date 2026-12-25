<!-- autopilot-continuation issue=4936 phase=implement iteration=1 -->
## 完了済み
- 実装はブランチにコミット済み（push・PR はまだ）。
  - 問いの札: `partQuizPanelPlace` が画面の端とサイドレールから 16px 内側に収める。向きを変えたら測り直す。
  - 課題バー: スマホだけ横に動かせる（`mobile-gui.css` の 5b）。課題の文は 8rem 以上。次のチャレンジで始めにもどる。
  - 名前の札: レールの右に置く。レールの中の部分は真横だけ。重なる札・見えていない小さな部分の札は出さない。
  - Issue に無かったが直したもの（下の「決めたこと」）。
- docs（`docs/lessons/README.md` の本文・テストの表、`docs/design-system/tokens.md`）を直した。
- 単体テスト: 途中の版で関係する 8 ファイル 270 件が通った。そのあと直した分は `part-names.test.js` と
  `lesson-part-quiz.test.jsx`（45 件）だけを流して通った。ほかの 6 ファイルは最後の版では流していない。
- 結合テスト `smalruby-lesson-phone.test.js`（最後の版のビルド）: クイズに最後まで答える試験は通った。
  「fit (ja / ja-Hira / en)」の 3 件は**まだ落ちる**（下）。

## 残タスク
1. 結合テストの 3 件: 名前の札の出る `blocks-l0-drag-cat`（2 つめのループ）で、課題の文を押して開いた全文の
   左上の点（文の左上から 8px）に、別のものが重なっている（`seen: false`。375×667、ja-Hira は 414×896）。
   原因は未確認。名前の札（層 489）が、タップで開いた全文（470）の上に出ているためと見ている（「緑の旗」の札が左上に来る）。
2. 直したら `cd packages/scratch-gui && npm run build:dev`（混んでいると 5〜13 分）→ 結合テスト → 残りの画面で
   名前の札・バーのボタンまで通るか見る（いまは最初の失敗で止まり、それより先の画面は確かめていない）。
3. PC: 1300×600 の問いの札・バー・名前の札の位置は、途中の版で直す前と全部同じ値だった。768×1024 は直す前の値を
   測っていない。`smalruby-lesson0.test.js`・`smalruby-lesson-task-bar-*.test.js`・`mobile-portrait.test.js` は未実行。
4. スクリーンショット: `docs/lessons/screenshots/` にスマホの問いの札・名前の札を足し、README の表にのせる。
   既にある SP の画像（0202・0204・0402・0403・0407・0408・0415・0731・0732）も、見え方が変わるものを撮り直す。
5. `test/jest-sequencer.js` の `SLOW_TESTS` に結合テストの重さを足す（通ってから測る）。
6. `bin/lint-changed`・`node packages/scratch-gui/scripts/check-z-index.mjs`（未実行）→ 最後のコミットに `[skip preview]` →
   `bin/autopilot-push --base topic/assignments-4764` → draft PR（`Closes #4936`）→ このファイルと tmp の一時ファイルを消す。

## 次の一手
- 残タスク 1 から。`node tmp/probe-4936.cjs <名前> ja 320x568 375x667`（worktree の root で）で位置と画像が取れる
  （tmp は git の外。消えていれば作り直す）。

## PR 本文に書くこと
- RED の確認: 実装の前に、`part-quiz.test.js` の「keeps the panel 16px inside the right edge」「16px to the right of the side
  rail」「fills the usable width」、`part-names.test.js` の「stay to the right of the side rail」「sit beside their button」
  「no free place is left out」「scrolled out of the task bar」の 7 件が落ちた。結合テストの 3 件は、320×568 で問いの札が
  右へ出て（`right: false`）落ちた。
- RED を確かめずに実装のあとで足したテスト: `lesson-part-quiz.test.jsx` のサイドレールの 4 件、`part-quiz.test.js` の 44px、
  `part-names.test.js` の「not put beside it」「drawn out of the screen」、結合テストのクイズに答える試験。
  クイズがスマホで 3 問目から進まないことは、直す前のビルドで測るスクリプトでだけ確かめた。
- 既にあるテストの期待値は変えていない（z-index の順の一覧に新しい層を 1 つ足した）。

## 決めたこと（結果の decisions に入れる）
- スマホでは「どこでしょう？」が 3 問目（音タブ）で止まっていた（サイドレールが受け皿より上の層）。レールの中のクリックを
  答えとして受け、タブは切りかえない。☰ だけは押せる。
- 「スプライトペイン」はスマホの画面に無いので、レールの「スプライト」を答えにした（`HINT_TARGETS.SPRITE_LIST`。
  ヒントの吹き出しも同じボタンを指すようになる）。
- 縦向きで数 px しか見えないスクリプトエリアは、画面の端から 44px までを正解にした。
- 課題バーは PC でもクイズのあいだ受け皿の下にあり押せなかった（docs は「押せる」）。クイズのあいだだけ上の層に出した（PC も）。
- 緑の旗の札は、縦向きの 320px で小さくしたヒントの札と重なるので出さない。

## 継続して安全か
はい。変更は GUI とその docs・テストだけ。作業ツリーに未コミットの変更は無い。dev server は起動していない。
