<!-- autopilot-continuation issue=6046 phase=implement iteration=1 -->
## 完了済み
- Draft PR #6051（base: topic/classroom-5786）。実装・単体テスト・docs の文・確かめのスクリプトは push 済み（2a40a3f435）。topic の取りこみも済み
- 関係する jest 248 件と `bin/lint-changed` は 2a40a3f435 で通った
- d531f823ed のプレビューで、行の数・数の札・保存期限・授業の一覧・保存期限の知らせの確かめを流した。落ちたのは ja / ja-Hira の near-lesson だけ（今日の課題の行の授業日が、1 つだけ 2 段めの左端に出る）。2a40a3f435 がその直しで、手元の小さなページでは直っていた

## 残タスク
- 2a40a3f435 のプレビューで、確かめを流し直す（まだ流していない）
- docs の画像を撮り直して commit する: 0211・0213・0279・0280（左の一覧の行が写るもの）。いまの docs の画像は直す前のまま
- PR 本文の「測った結果」を最後の版の値にし、「まだプレビューで確かめていない」の文を消す
- このファイルを `git rm` してから push する（この commit は push していない）
- `cleanup-leftovers` を流し、結果ファイルを `done`（Self-Reviewing）で書く

## 次の一手
- `preview-status` は、push の直後に前の版のまま ready と答えることがある。head の commit の check-run `preview-deploy` が success になってから測る。check-run が 1 つも無いときは、PR がぶつかっていないか（mergeable）を見る
- 2 本ずつ並べて流す（`node tools/playwright-verify/on-preview.mjs --pr 6051 <script>`）:
  - `ONLY=unit LOCALES=ja,en,ja-Hira` の verify-classroom-board-list-detail.mjs と、verify-classroom-board-row-tags.mjs
  - `ONLY=rest` の verify-classroom-board-list-detail.mjs と、verify-classroom-board-expiry.mjs（ja は `DOCS_SHOTS=1`、ほかに `LOCALE=en`）・`DOCS_SHOTS=1` の verify-classroom-board-classwork.mjs・verify-classroom-retention-notice.mjs
- 結果の `decisions` に書くこと（ai-decision）: 「保存期限切れ」の札は縮めない。そのため、切れた課題だけの一覧は、英語とレッスン付きの日本語で 5 行のまま（ほかの案: 砂時計だけに縮める）

## 継続して安全か
はい: 直しは push 済みで、残りは確かめと画像だけ。人間の判断を待つことは無い。
