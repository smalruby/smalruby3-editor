# Continuation: #5723

- iteration: 1
- PR: #5788（draft・base は topic/classroom-5545）
- 継続して安全か: はい（実装は 4 件とも入っている。残りは画面の再確認と画像・PR 本文）

## 完了済み

- #5593: `joinSeat` でも `refreshEnteredStatus`（もとの `refreshMovedStatus`）を呼ぶ。前回のコメントと並ぶときは、前回のほうを 1 行半で止める（`short`・`data-short`）。
- #5586: `captureWorkImages` の `programMissed` と、`gui.classroom.reflection.programMissed`（3 言語）。出したばかり（`imagesAt` が 0）は枠だけ。
- #5624: 4 つの文（3 言語）。
- #5613: `.lesson-detail` の最低の高さと、低い窓の詰め方。`verify-classroom-return.mjs` は 1 回目の push のプレビューで 80/80。
- 関係する単体テスト（1 回目の push の時点で 18 ファイル・405 件）と `bin/lint-changed` が通った。そのあとの変更は、関係するテストと prettier だけ流した（eslint は CI で見る）。

## まだ確かめていないこと

- `verify-classroom-reflection.mjs` は、まだ最後まで通っていない。1 回目は、参加した直後の画面が 1300×600 で 29px はみ出し（直しを入れた）、
  `measure` が null で止まった（道具を直した）。**直したあとの画面では、まだ流していない。**

## 残タスク / 次の一手

1. 最新の push のプレビューで流す（1 本ずつ）:
   `DOCS_SHOTS=1 PART=flow,join,catchup node tools/playwright-verify/on-preview.mjs --pr 5788 tools/playwright-verify/verify-classroom-reflection.mjs`、そのあと `PART=tabs,fits,phone`。
2. 新しい画像を入れる: `0421-teacher-member-lesson-work.png`（`verify-classroom-return.mjs`）・`0422-student-reflection-program-missed.png`・`0423-student-joined-returned.png`。
   文書はもう参照しているが、0422 はまだ無い。0421・0423 は直す前の版なので撮り直す。日時だけが変わったほかの画像（0404〜0418）は `git checkout` で戻す。
3. 文が変わった `0369`・`0386` を撮り直す（`BASE=<プレビュー>/ bin/screen-catalog shots student-switch student-class-assignments`）。
4. できれば `LOCALE=en` と `VIEWPORT=1024x600` でも `verify-classroom-return.mjs` を流す。
5. CI の結果を見る。PR の本文は `tmp/pr-body-5723.md`（git の外）で直し、「画面の確かめ」に結果を書く。
6. このファイルを消してコミットし、`signal: done`（Self-Reviewing）で返す。
