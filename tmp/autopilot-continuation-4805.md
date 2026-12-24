<!-- autopilot-continuation issue=4805 phase=implement iteration=1 -->
## 完了済み
- 案内の文を、予想の有無 × 実行前・実行中・入力待ち・1 行ずつ・実行のあとで分けた（`runNoteOf`。en / ja / ja-Hira に 8 つ足した）。
- 入力待ちのフック `useRuntimeAsking`、変えたあと・タブを離れたあとも実行の終わりを伝える `DnclRunCounts#_setRunning`、
  予想があるときは実行が終わってから ③ へ進む `phaseAfterRun` の第 3 引数。
- 関係する 4 つのテストファイルが 76 件通過（`dncl-trace-prediction.test.jsx`・`dncl-run-counts.test.js`・`use-runtime-asking.test.js`・`dncl-trace-prediction.test.js`）。
- `docs/dncl/README.md`・`docs/dncl/design.md` を更新。
- RED の確認: 実装の前に 11 件が落ち、`use-runtime-asking.test.js` はモジュールが無くて落ちた。落ちたもの:
  - `DnclRunCounts › a program changed while it runs is told to go on, and to have ended`（終わりが伝わらない）
  - `DnclRunCounts › … a run that ends outside is told to have ended …`（running が true のまま）
  - `phaseAfterRun › while the run goes on …`（compare へ進む）
  - `DnclTracePrediction › the text of the step to run follows …` の 7 件（いつも「Press ▶ Run」）と `… in the three languages`（文が 2 つだけ）

## 残タスク
- `test/unit/containers/ruby-tab/dncl-run-note-with-vm.test.jsx`（本物の VM をつないだテスト）は、まだ通ったことを確かめていない。
  1 回めは 200 秒の上限で切れた（ほかの worker の webpack・jest と重なり load 23）。そのあと sourceMap の偽物のメソッド名を直し、流し直していない。
- 実際の画面では確かめていない（dev server は 3 つめの webpack になりビルドが進まず、止めた）。
- `bin/lint-changed` は、VM をつないだテストを足したあとに流し直していない。足す前の結果は、prettier は通過、eslint は 1 件のエラー。
  `dncl-run-counts.js:9` の `import-x/no-unresolved` で、もとからある import。共有の `/app`（develop）に `execution-trace` が無いためで、この変更が原因ではない。
- push と Draft PR の作成（base は `topic/info1-3678`、`Closes #4805`）。

## 次の一手
1. `uptime` と `free -m` を見てから、VM をつないだテストだけを流す。通らず直しも重いなら消し、PR 本文にそう書く。
2. eslint・prettier を変えたファイルに流す。
3. `[skip preview]` の行を付けた commit を最後に `bin/autopilot-push --base topic/info1-3678`、Draft PR を作る。本文に「RED の確認」と、
   「期待値を変えたテスト」（`the step to run tells to press ▶ Run, or the buttons to step …` を、状態ごとのテストに置きかえた）を入れる。
4. 結果の `decisions`（ai-decision）に入れるもの: 入力待ちの文を足した / 予想があるとき ③ へ進むのを実行の終わりにした
   （ほかのスプライトが動き続けると自動では進まず、「予想と照らし合わせる」を押す）/ 値の変化も表示も無い実行の文を足した。

## 継続して安全か
はい: 変更はこの worktree にコミット済みで、push も PR もまだ無い。自分の dev server は止めた。
