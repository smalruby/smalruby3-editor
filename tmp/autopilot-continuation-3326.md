# Continuation: #3326 甲子園のブロックのコース（じゅんびチェックとレッスン 1〜6）

- iteration: 1

## 完了済み

- コース `koshien-ni-chousen`（「スモウルビー甲子園にちょうせん」・blocks・アプリ・ゲーム・`{grades: [5, 12], subject: general}`）を `courses.js` の COURSES の最後に足した。
- レッスン 0（`koshien-l0` warmup）: じゅんびチェック `koshien-l0-readiness`（土台: blocks-l1-repeat / blocks-l1-if / blocks-l1-count / blocks-l1-message-list の 4 問）。
- レッスン 1（`koshien-l1`）: `koshien-l1-connect`（接続の HAT の下で turn_over。goal は uses）・`koshien-l1-walk`（そうげん 3:2 → 8:2 → 8:9 の決まった道 12 歩。goal は koshien goal: true）。どちらも activityDiagram。
- レッスン 2（`koshien-l2`）: `koshien-l2-by-hand`（ブロックを手で押してゴール。最後の手段の code は「調べる → 移動 → ターン終了」を 12 回並べたもの）。
- 準備はどれも `KOSHIEN_INTRO`（meadow・player1・rival stop・turnInterval 1）。
- 文言は `src/lib/lessons/koshien.locale.js`（ja / jaHira / en）。lessons.locale.js に spread 済み。
- テスト `test/unit/lib/lessons/koshien-course.test.js`。courses / hint-blocks / card-color / readiness / classroom-course-picker / hint-targets のテストが通る。lint-changed ok。

## 残タスク

1. レッスン 3「座標は文字列」: 「つなぐ」「何番目の文字」「長さ」「含む」で `"x:y"` を分ける・つなぐ。数と文字列のちがい（数を「つなぐ」に直に入れると本番と同じく止まる・#3322 の直しのあと。数を文字にするには「(x) と ( ) をつなぐ」= Ruby の `x.to_s`）。そのあと `koshien.position` / `position_of_x` / `position_of_y`。goal は koshien goal: true + uses（operator_join など）。
2. レッスン 4「変数で覚えよう」（player / goal を変数に・となりの座標を計算して 1 マスずつ）。
3. レッスン 5「リストで道をたどろう」（calc_route・何番目・長さ・最初と最後・最短経路の 2 番目）。注意: Ruby の `$最短経路[1]` はブロックで「(1 + 1) 番目」と描かれる。ヒントの絵に出すときは文で補う。
4. レッスン 6「しらべてゴールへ」（毎ターン get_map_area → calc_route → move_to 2 番目 → turn_over。行動 2 回・移動 1 回のエラーをログで確かめる）。
5. `docs/lessons/README.md` にこのコースのチャレンジの表と、いまのコースの表（カテゴリ・対象）に行を足す。
6. ヒントの決まり（courses.test.js）: 試す操作の場所（stage / keyboard / green-flag）は最後のヒントだけ。答えの HAT はどれかのヒントの絵に描く。全チャレンジに code が要る。
7. PR を Draft で topic/lessons-2714 宛てに作る（本文に Closes #3326、決めたことを書く）。

## 次の一手

- `courses.js` の `koshienLesson2` の後ろに `koshienLesson3`〜`6` を足し、COURSES の lessons に入れる。文言を koshien.locale.js に 3 言語で足す。koshien-course.test.js の lessons の id の並びを更新。

## 決めたこと（decisions に載せる）

- 「答えを見せない」: 今の仕組みでは code があると最後の手段のページで答えを入れられる（読んで作るは答えのページがある）。図を出すには code が要るので、ふつうのチャレンジ + activityDiagram + 最後の手段は残す形にした（答えを入れる道をふさぐ新しい項目は作っていない）。別案: `hideAnswer` のような項目を足して「プログラムを入れる」を出さない。
- ブロック定義と「ブロックの 3 つの形」の土台になる既存チャレンジが無いので、じゅんびチェックは 4 問（くり返し・もし・変数・リスト）。3 つの形はレッスン 1 のヒントで説明した。
- パレットはしぼらない（allowedBlocks なし）。
- 対象は小学 5 年生〜高校（`[5, 12]`・各教科）。

## 継続して安全か

- 安全。worktree とブランチ topic/autopilot-3326 にコミット済み（未 push）。
