<!-- autopilot-continuation issue=4802 phase=implement iteration=1 -->
## 完了済み
- 原因（コードを読んで分かった）: 2 回めに日本語タブを開いた訪問は、書きかえも実行も無いので「何もせずに戻ったら日本語モードを抜ける」に当たる。`leaveJapaneseModeUntouched` が日本語モードを切り、`suspend` が呼ばれず、`[dnclMode]` の effect の `stopRecording` で札と表が消える。
- 直し: `startJapaneseVisit` に `keptRun` を足し、札と表が残っている（`suspended`）訪問は初めから「触った」扱いにした。`ruby-tab.jsx` の `enterJapaneseTab` は、日本語タブにいるときだけ `resume` する（確かめの途中で離れても残すため）。
- 単体テスト `dncl-japanese-visit.test.js` に 2 件足した。直す前に 2 件とも落ちた（`Expected: false / Received: true`。`keptRun` を知らない）。直したあと 17 件すべて通った。
- 結合テスト `test/integration/dncl-run-counts-tabs.test.js` を書いた（4 件）。`.prettierignore` にも足した。
- docs（`docs/dncl/README.md`・`docs/design-system/textbook-layout.md`）を直した。

## 残タスク
- 結合テストは、まだ一度も正しいビルドで流していない。RED も GREEN も未確認。1 回流して 4 件落ちたが、ビルドの失敗で画面が出なかったためで、RED の証拠ではない。
- lint は未確認（`bin/lint-changed` が 150 秒で終わらず打ち切り）。
- 20 秒を超えるなら `test/jest-sequencer.js` の `SLOW_TESTS` に秒数を足す。
- このファイルを git から消し、push（最後の commit に `[skip preview]`）、Draft PR（base は `topic/info1-3678`・`Closes #4802`・「RED の確認」）。

## 次の一手
- 普通の `npm run build:dev` は失敗する。worktree の node_modules が main の scratch-vm を指し、topic だけにある `./src/smalruby/execution-trace` が exports に無いため。
- `tmp/webpack.worktree.js`（git の外。worktree のパッケージへの alias つき）を使い、`packages/scratch-gui` で `BUILD_TYPE=dev npx webpack --watch --config <worktree>/tmp/webpack.worktree.js` を流す。この設定でビルドが最後まで通るかは未確認（52% で止めた）。前の全体のビルドは約 5 分半かかった。先に始める。
- RED は、`src` の 2 ファイルを直す前（`git show HEAD~1:<path>`）に一時的に戻して、差分のビルドで結合テストを流して取る。そのあと戻して GREEN を取る。
- 迷った判断（結果の decisions に書く）: 札と表が残っている訪問は、何もせずに離れても日本語モードを続ける。ほかの案は、日本語モードは抜けて札と表だけを残す。

## 継続して安全か
はい: 変更はこの worktree の中だけで、push も PR の作成もしていない。
