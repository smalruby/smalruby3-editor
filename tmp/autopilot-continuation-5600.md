<!-- autopilot-continuation issue=5600 phase=implement iteration=1 -->
## 完了済み
- 実装: `hintWideWidth` の `normalHeight`・`hintCoversMore`（`hint-targets.js`）、絵の枠の高さの上限（`lesson-hint.jsx` の `fit.frameStyle`）、`heightsAt`（`lesson-hint-blocks.jsx`）。docs（`docs/lessons/README.md`・`design.md`）も直した。
- Draft PR #5604（base は `topic/lessons-hint-review`）。関係する単体テスト 2 ファイルは、最後の src の変更のあとに `lesson-hint.test.jsx` 80 件が通った。`hint-targets.test.js` 141 件は、その前の版で通った（`hint-targets.js` はそのあと変えていない）。lint も通っている。
- RED の確認（PR 本文の「## RED の確認」に書く）。実装の前に落ちたもの:
  - `does not cover more of a panel than the lower balloon with the shrunk blocks did`（352 のはずが 500）
  - `keeps the height it had with the shrunk blocks, and scrolls the frame down`（108px のはずが空）
  - `is as tall as the blocks again when the panel is folded`（同じ）
  - `does not get 1px taller by rounding, without a scroll bar for it`（198px のはずが空）
  - `counts the scroll bar of the balloon that the blocks had when they were drawn at 0.8 times`（103px のはずが 108px）
  - `is as tall as the blocks when even that does not reach the panel` は低くしすぎないことの見張りで、直す前から通る
- プレビュー（826b594e73。今の src と同じ）で、小さいステージの練習相手・基板の 32 チャレンジ 215 ページを 6 条件（1300×600・1024×768 × ja・ja-Hira・en）で develop と比べた。どのページも 0.55 倍以上で、右の端と下の端まで見られた。ja と en の 4 条件は、重なりの増えたページも、新しく隠れた部品も 0。
- 幅 15px のスクロールバーを出したブラウザでも、4 ページ（ja・1300×600）で develop と同じ大きさ。
- 高さ・幅・ステージの大きさ・基板の開閉・ページを変えて戻すと、元の大きさに戻った（`ctrl-l5-slow-car` 3。ステージの切りかえ以外は 88de7dacf0 の版で確かめた）。

## 残タスク
- **ひらがなの 2 ページが DoD を満たしていない**（小さいステージ）:
  - 1300×600 `ctrl-l1-threshold` 4: 重なる広さは減った（17595 → 17215px²）が、幅が 352 → 360px になり、音センサー (A7) のスライダーを新しく 770px² 隠す。
  - 1024×768 `ctrl-l2-auto-light` 2: 幅 396px に広がり、重なりが 3213 → 3285px²（72px²）増える。原因は未確認。計算した高さと実際の高さの差かもしれない。
- **CI の integration-test-gui (3) が落ちたまま**: AI が足した `ctrl-l5-slow-car` 3 の確かめ（`smalruby-lessons-hint.test.js`:475）で、基板との重なりが 0（0 より大きいはず）。ステージの切りかえを待つように直しても同じ。原因は分かっていない。Playwright の 1300×650（内側の大きさ）では重なる。
- 中くらいのステージで、いまの topic と違うページが 4 つある（1300 ja `chat-l5-ng-word` 6、1024 ja `chat-l4-dm` 3・`chat-l5-ng-word` 6 が 1px 低い。1300 ja-Hira `chat-l4-dm` 4 が 424 → 352px 幅で 4px 低い）。どれも前から練習相手に重なっていたページで、重なりは減る。DoD の「中くらいは topic と同じ」とは合わないので、小さいステージだけに絞るか、`decisions` に書いて残すかを決める。
- 甲子園の 28 チャレンジは、直した版では測っていない（develop では小さいステージの重なりが 0。1300 ja・1024 ja・1300 ja-Hira で確認）。中くらいの 1024 の ja-Hira と en も、直した版では測っていない。
- PR 本文が仮のまま。RED の確認・画面で確かめたこと・同じ原因の所を書く。

## 次の一手
1. ひらがなの 2 ページ: 広さの比べだけでなく、「前に隠していなかった所を新しく隠さない」（パネルとの重なりの矩形が、前の重なりの矩形の中に入る）を条件にする案を、落ちる単体テストから試す。入らなければ、ふつうの幅と枠の高さの上限になる。
2. 結合テスト: 失敗のときに、窓の内側の大きさ・ステージ・基板・吹き出しの矩形がメッセージに出るようにして CI で見る。
3. push してプレビューで `tmp/sw-5600/` の道具を流し直す（`fin.sh` の `U` を確かめる。`D-*` は develop、`TM-*` は中くらいのいまの topic の値なので使い回せる。`node cmp.js M-<条件>.json D-<条件>.json`・`node same.js`）。`M-*` と `MM-*` は古い版の値なので、測り直す前に消す。
4. PR 本文を書き、このファイルを PR から消してから done を返す。

## 継続して安全か
はい: 変更はブランチ `topic/autopilot-5600` に commit・push 済みで、残りは同じ PR の中の直しと確かめだけ。infra や保存されるデータには触れていない。
