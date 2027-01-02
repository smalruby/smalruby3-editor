<!-- autopilot-continuation issue=6276 phase=implement iteration=1 -->

# #6276 の続き

## 完了済み

コミット 4 つ（`f05a0dd4ad`〜`90ba845b28`）。push・PR はまだ。関係するテスト 1221 件と `bin/lint-changed` は通っている。

- **止めた記録**: `src/epic-return.js`（純粋関数）・`src/epic-return-io.js`（`<状態の置き場>/returns/<EPIC>.json`。壊れた記録は止めたまま）。
  worker は `stopRequests` / `conflictStops` と `returnStops` で止め、Blocked にしない。子の Status・AI Status は変えない。
- **daemon の門**: `dispatch`・stalled の復帰・着手の候補・`applyTalkFixes`・人間の解除・自動マージ・`detectStuck`・DoD の引き継ぎ。`refreshBoard` で合意しなおしを見て止めを外す。
- **GitHub に書く順番**: `src/epic-return-write.js`（本文の `合意:` を `前の合意:` に → 段階・Status=Backlog・🙋 → 並びのいちばん下）。`applyReturns` が巡回で続きから書く。
  目印は `<!-- autopilot-epic-return id=… state=returned|undone -->`。`project.moveItemAfter` を足した。`talk-add.js` の `writeBlock` に `compose` を足した。
- **受け口**: `src/talk-way.js`（`/talks/return`・`/talks/summary`・`/talks/go-on`・`/talks/later`）。話に足した欄は `way`・`later`・`summed`、様子に `returned`、`result.kind` に `returned`・`undone`・`later`。
- **窓**: `monitor-work-view.js` の `wkWaysHtml`・`wkReturnedHtml`、止め方の文（I3）。

RED の確認（実装の前に落ちた）: `epic-return.test.js`・`epic-return-io.test.js`・`epic-return-write.test.js`・`talk-way.test.js` は、どれも最初に流したとき、モジュールが無くて（Cannot find module）ファイルごと落ちた。
実装のあとに足したものは次のとおり。`applyReturns`・`settleReagreed` の 3 件は、関数が無くて落ちた。並びの 2 件は `designOrder.numbers` の取りちがえで落ちた。
`monitor-work-view.test.js` の新しい 4 件と `talk-way.test.js` の「画面は、選べる道と…」も、画面を直す前に足した（後ろの 1 件は落ちたのを見た。窓の 4 件は件数の出力が混ざり、1 件ずつの名前は控えていない）。
`epic-return-io.test.js` の「どの入口からも起こさない」は、daemon の門のあとに足したので、落ちるところは見ていない。

期待値を変えたテスト: 窓の枠の止め方の文（「設計に戻す」が入った・I3）、合意を変える頼みの文（ボタンができた）、`talk-send.test.js` の D34（画面用に足す欄の一覧に `ways`）。

## 残タスク

直す（見つけてあるが、まだ直していない）:

1. **同時に書く守りが無い**: 巡回の `applyReturns` と、押した直後の `writeReturn`・`undoReturn`（`goOn`）が重なると、本文や列を 2 つが書く。EPIC ごとの鍵を `epic-return-write.js` に置く。テストも。
2. **段階・なに待ちを元に戻していない**: `undoReturn` は Status と 🙋 だけを戻す。`was` に段階（`段階`）・`EPIC なに待ち` を残して戻す。`was.hitl` は板の値なので、一覧の `hitlLabel` と食い違わないかも見る（`patchBoard` は `hitl` だけを書く）。
3. **閉じた・済んだ EPIC の記録が残る**: 止めたまま閉じたときの片づけと、そのときの子の扱い。起動のときの `applyEpicTopicSync` は門を通らない。
4. 人間が止めているあいだに topic → develop の PR をマージできてしまわないか（`mergeCheckHeld`・確認の途中の答えと版）。

まだ作っていない:

5. **AI のまとめ（D54）**: `reply.changes` が無い頼みで戻したとき、答える worker に「戻すと決めた。合意の何が変わるかを書く」と頼み、届いたら `summaryText` に出す。いまは、まとめの無いまま止まる。めやす・`late`・もう一度頼むを使う。
6. **戻したあとで届いた返事（D94）**: 同じ所に付くだけで作業が動かないことをテストで確かめる。合意を変えるまとめなら「まとめを本文に足す」が出る。
7. **合意しなおしたあと、足りない子をどう作るか**: 分解の手順書は、子がある EPIC では「同じ題の子を作り直さない」までしか決めていない。トラッカーの EPIC が分解し直される道があるかを確かめる。
8. **ほかの画面**: 作業机の行（`workDeskRow` の `returned`）・EPIC の流れ・設計の並びで、止まっていると分かるか。そこに「続きから動かす」の場所が分かる言葉を出す。
9. 先に調べて PR に書く「影響の範囲の表」と、失敗・2 画面の組み合わせの表。
10. 文書: `docs/autopilot/talk.md`（欄の表・口）・`state-machine.md`・`design-system.md`・`screens/`・`.claude/rules/autopilot/development.md` のモジュールの表・`state-and-labels.md` の目印の表。
11. push・Draft PR（base は `topic/autopilot-epic-6098`・`Closes #6276`）・画面の確かめ（1470×830・スマホの幅・ライト / ダーク）。まだ一度も、画面をブラウザで見ていない。本物の EPIC を止めて試さない。

## 次の一手

残タスクの 1 を、重なりを起こすテストから始める。次に 2・3・4、そのあと 5。

## 継続して安全か

はい。途中の状態で壊れるものは無い。マージ前なので、動いている daemon には入っていない。
ただし、1〜5 が済むまで PR をレビューに出さない。
