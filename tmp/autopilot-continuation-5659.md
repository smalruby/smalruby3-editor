<!-- autopilot-continuation issue=5659 phase=implement iteration=1 -->
## 完了済み
- 9 個のチャレンジのヒントの文（ja / ja-Hira / en）・絵・指す場所を直した。「聞いて答えよう」は秒数 → 名前の順（`code` も）。`goal`・id・並び・課題の文は変えていない。
- 3-2・3-5 のパレットの初期値が英語でも日本語（「やあ！」「メッセージは？」）だったので、言語ごとにした（アプリ側の直し）。
- テストを先に直して RED を確認（19 件）→ GREEN。例外の一覧から直した文を外した。前の順番の作品も「できた！」になるテストと、秒数のテストを足した。
- 期待値を変えたテスト: courses / hint-targets（alsoTarget 18→17・if.step6→step8）/ hint-pictures（step 4→3）/ integration の hintCount と言う順 / lesson-hint.test.jsx（alsoTarget をテストの中で付ける）/ smalruby-lesson1-clear（進める上限 10→20）。どれもページの分け方が変わったため。
- Draft PR #5678（本文は仮）。docs/lessons/README.md の文と、画像 3 枚の名前（0516 hint6・0517 hint7・0522 hint3）を直した。
- H2: 文だけを読む別の AI が 9 個とも課題どおりに作れた。迷った「つかまえよう」の 2 つの文（ネズミがえらばれているか・何でにがすか）は、そのあとに直した。残した迷い: 「メッセージをためよう」のヒント 8（3 回続けて押すとも読める）は、人間と同意した見本の文なので変えていない。
- H3（プレビュー・ja・1300×600・本物のマウス操作）: 9 個とも「できた！」。直したあとの版で chase・quiz・catch・message-list、直す前の版で if・ask-answer・count・broadcast・speak（この 5 個の文はそのあと変えていない）。
- H7: 答えるまで 3.16 秒に対し「3.158 秒でした」。
- H4: if・ask-answer・count・broadcast の全ページを画像で見て問題なし。

## 残タスク
- H4: chase・quiz・catch・speak・message-list の画像を見る。
- H8: en と ja-Hira を代表のチャレンジ（ask-answer・broadcast・message-list）で見る。
- docs の画像を撮り直す: 0505〜0512・0516・0517・0520〜0522・1112（ja・1300×600。`tmp/walk-ja/<id>-<ページ>.png` がそのまま使える）。README の各行の説明も合わせる。
- PR 本文を書く: チャレンジごとの「前と後」（閉じた折りたたみ。前の文は `git show origin/topic/lessons-5560:packages/scratch-gui/src/lib/lessons/lessons.locale.js`）・H2 と H3 の結果を 1 行ずつ・RED の確認・期待値を変えたテスト・同じ原因の所・`Closes #5659`。見本から変えた文は無い。
- PR に書く気づき: ブロックを上から下へドラッグすると、通りすぎた 1 つ上の穴が光ったまま入りやすい（前からの動き。直していない）。GA4 の「出した日」（docs の「GA の計測」）は、リリースの日が決まってから書く。
- 最後の push の CI を見る（落ちていた 2 件は直して push 済み）。このファイルは PR を渡す前に消す（コミットからも）。

## 次の一手
`tools/autopilot/bin/preview-status --pr 5678 --wait 9` で待ち、`bash tmp/walk.sh en <プレビューの URL> "<id ...>" "<id ...>"`（操作のスクリプトは `tmp/walk.mjs`、画像を 1 枚に並べるのは `node --require "$AUTOPILOT_TOOLS/src/shared-browser-hook.js" tmp/sheet.mjs tmp/walk-ja <id ...>`）。tmp/ のスクリプトは git に入っていないので、無ければ `on-preview.mjs` で作り直す。

## 継続して安全か
はい: コードは push 済みで、残りは確かめ・画像・PR 本文だけ。未決の判断は無い。
