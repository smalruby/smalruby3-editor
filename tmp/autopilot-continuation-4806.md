<!-- autopilot-continuation issue=4806 phase=implement iteration=1 -->
## 完了済み
- 実装: `src/containers/ruby-tab/dncl-editor-beside-trace.js`（新しい純粋関数）と `src/containers/ruby-tab.jsx`。スマホでトレースを横に並べているあいだだけ、文字を 12px・`showFoldingControls: 'never'`（左の幅 104px → 76px）にする。
- 単体テスト `test/unit/containers/ruby-tab/dncl-editor-beside-trace.test.js`: 11 件が通る。
- 単体の RED: 部品を作る前に流し、`Cannot find module '.../dncl-editor-beside-trace'` でファイルごと落ちた（個々のテストの期待値の差では落ちていない）。
- 直す前の測定（プレビュー topic-info1-3678-2f0e7677・headless・見本 A）: 844×390 で 16px・(03) の右端 491px・見える欄の右端 379px（112px 切れる）。`updateOptions` で試した値は、12px で右端 366px（収まる）、13px で 394px（はみ出す）。667×375 は 12px でも右端 366px・欄 291px で切れる。1280×800 と 768×1024 は 16px・左の幅 104px。
- docs の文: `docs/design-system/code-tab.md`・`docs/dncl/README.md`・`docs/dncl/design.md`。

## 残タスク
- `bin/lint-changed` を通す（150 秒で時間切れ。結果は出ていない）。
- integration テスト `test/integration/dncl-trace-beside-editor.test.js` を流す。**まだ 1 回も最後まで流れていない**（RED も GREEN も未確認）。
- 直したあとの画面を 844×390・667×375・1280×800・768×1024 で測り、DoD を確かめる。スイッチを切ると 16px に戻ること、ズームのボタンが行にかぶさって読めなくしていないかも見る。
- `docs/dncl/screenshots/0117-trace-mobile-844x390.png` を撮る（README はもう参照しているが、**画像はまだ無い**）。DoD の「スマホの画面を撮り直す」。
- push（最後の commit に `[skip preview]`）と、topic/info1-3678 宛ての Draft PR（`Closes #4806`・「## RED の確認」）。このファイルは PR に残さないよう、push の前に `git rm` する。
- 結果の `decisions` に書くこと（ai-decision）: 13px ではなく 12px にした理由（13px は収まらない）。並べているあいだにボタンで 16px にした区別は、ブラウザに覚えさせない（開き直すと 12px）。

## 次の一手
- まず負荷（`uptime`・`free -m`）を見てから、ビルドを背景で始め、そのあいだに lint を流す。前回は負荷平均が 15〜20 で、2 回めのビルドは 30 分で 45% までしか進まなかった。
- 素の `webpack` のビルドは画面が開かない。worktree の node_modules が `/app` の scratch-vm を指し、topic で足した `src/smalruby/execution-trace` が無いため。下の設定を `tmp/webpack.wt.cjs` に置き、`packages/scratch-gui` で `NODE_ENV=development npx webpack --config ../../tmp/webpack.wt.cjs` とする（この設定でのビルドは、まだ最後まで済んでいない）。
- ビルドが進まないときは、`[skip preview]` を付けずに push し、ブランチのプレビューで測って撮る（`preview-status` が `ready` になってから）。integration テストは CI で流れる。`loadUri` は `file://` 専用なので、プレビューには向けられない。
- 測るスクリプトは `tmp/measure2.cjs`（git の外。`BASE=<URL> SIZES='[[844,390]]' node tmp/measure2.cjs no after`）。無ければ `editor.getScrolledVisiblePosition` の `left` と `getLayoutInfo()` の `width - verticalScrollbarWidth` を比べる。

```js
// この worktree の workspace パッケージを使わせる一時の設定（コミットしない）
const path=require('path');const wt=path.resolve(__dirname,'..');
const base=require(path.join(wt,'packages/scratch-gui/webpack.config.js'));
const fix=c=>({...c,devtool:false,resolve:{...c.resolve,alias:{...(c.resolve||{}).alias,
 '@smalruby/scratch-vm$':path.join(wt,'packages/scratch-vm/src/index.js'),
 '@smalruby/scratch-vm':path.join(wt,'packages/scratch-vm'),
 '@smalruby/ja-notation$':path.join(wt,'packages/ja-notation',require(path.join(wt,'packages/ja-notation/package.json')).main||'src/index.js')}}});
module.exports=Array.isArray(base)?base.map(fix):fix(base);
```

## 継続して安全か
はい: 変更はこの worktree のコミットの中だけで、push も PR の作成もしていない。起動した webpack とブラウザは止めた。
