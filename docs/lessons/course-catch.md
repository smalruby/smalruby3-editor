# レッスン — コース「キャッチゲームをつくろう」

> 全体は [`README.md`](README.md)。

チャレンジの一覧と決まり（ブロック・Ruby）。

## コース「キャッチゲームをつくろう」のチャレンジ

学級活動・総合（小学 5 年生〜）のためのゲームのコース（書籍『小学生から楽しむ きらきら Ruby プログラミング』の第 4 章
「シューティングゲームをつくろう！」への入り口・カテゴリはアプリ・ゲーム）。コース id は `catch-game-wo-tsukurou`、文言は
`catch.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。レッスンは 1 つ（`catch-l1`「リンゴをキャッチ」）で、
チャレンジ id は `catch-l1-...`。

- **題材は書籍と変える**（撃つのではなく、上から落ちるリンゴをボウルで受ける）。学ぶ考え方（キーで動かす・座標・
  〜まで繰り返す・当たり判定・得点の変数・乱数・クローン）は章とそろえる。
- どのチャレンジも新しい作品で、ネコをライブラリの **Bowl と Apple** に置きかえて始める（`setup.sprites`）。1 はボウル、
  2 からはリンゴを編集する（`sprites` の 1 つめが編集中になる）。ボウルを下（y = -130）に置く旗のプログラムは 1 の始めから
  入れておき、2 からはボウルに 1 の答えを入れておく（`setup.spriteCodes`）。3 からは前のチャレンジの答えから始める（`setup.code`）。
- 4 からは、キャッチしたら「キャッチ！と 1 秒言う」の代わりに得点をふやす（言っているあいだはリンゴが止まるため）。
- 変数は ja「得点」・ja-Hira「とくてん」・en `score`。言うことは「キャッチ！」（en "Caught!"）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1 | `catch-l1-bowl` | ボウルを左右に動かそう: 右と左の矢印キーで、下のボウルを左右に動かす | 右向き矢印キーのスクリプトで x を増やす `motion_changexby`、左向き矢印キーのスクリプトで x を減らす `motion_changexby` |
| 2 | `catch-l1-fall` | リンゴを落とそう: 旗でリンゴが上（y = 140）から落ち、端に触れるまで y を減らし、下まで来たら隠れる（クイズ: いつくり返しをやめる？） | 旗の 1 回の実行で `control_repeat_until`・y を減らす `motion_changeyby`・`looks_hide` |
| 3 | `catch-l1-catch` | キャッチしよう: 落ちるあいだに、ボウルに触れたら「キャッチ！」と言って隠れる（クイズ: 「もし」をどこに入れる？） | 旗の 1 回の実行で `control_repeat_until` と、`Bowl` に触れたかの `sensing_touchingobject` ＋「キャッチ」（en "Caught"）で始まることを言った |
| 4（発展） | `catch-l1-score` | 点数をつけよう: キャッチしたら得点を 1 ふやし、ずっと、乱数の x の上からまた落とす | 得点の変数が 3 以上 ＋ 旗の 1 回の実行で `control_forever`・`operator_random`・`data_changevariableby` |
| 5（発展） | `catch-l1-clone` | たくさん落とそう: もとのリンゴは隠れて 1 秒ごとに自分のクローンを作り、クローンが落ちて端で消える | 旗のスクリプトで `control_create_clone_of` が 3 回 ＋ クローンされたときのスクリプトの 1 回の実行で y を減らす `motion_changeyby` と `control_delete_this_clone` |

本物の VM のテスト（`challenge-goals-per-locale-catch.test.js`）は、レンダラーが無いので触れ方を y 座標で決める
（下の端は y < -150、ボウルは見えていて y < -80。`test/helpers/lesson-goal-operations.js`）。

このあと書籍の第 4 章で、タマを撃って、次々に現れる敵をやっつけるシューティングゲームを作れる（関連する教材 `kirakira-ruby-ch4`
の一言。文言は `catch.locale.js`）。
指導案は `assignments/src/es-lesson-plan/class5-catch-game.html`（[`data.md`](data.md) の「小学生向けのコースの標準課題（指導案）」）。

## コース「キャッチゲームをつくろう（Ruby）」のチャレンジ

Ruby のコース R5（言語は Ruby・EPIC #2806）。ブロックのコース「キャッチゲームをつくろう」の Ruby 版で、イベント
（旗・矢印キー・`until`・`if touching?`）とクローン（`create_clone`・`when_start_as_a_clone`・`delete_this_clone`）を学ぶ。
コース id は `catch-game-wo-tsukurou-ruby`、文言は `ruby5.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。
チャレンジ id は `ruby5-...`。

- カテゴリはアプリ・ゲーム、対象は学級活動・小学 5〜6 年生（ブロックのコース「キャッチゲームをつくろう」と R1 を終えた子）。
  コースの `setup` で**ふりがなモード**を既定にする。
- レッスン 0 は無い。レッスン 1〜2 は R1 と同じ **読む → 書きかえる ×2 → 書く（発展）** の 4 チャレンジ（8 チャレンジ。うち発展が 2）。
- どのチャレンジもネコを Apple と Bowl に置きかえて始め（`setup.sprites`）、ボウルに矢印キーで動くプログラムを入れておく
  （`setup.spriteCodes`）。ルビータブに出るのはリンゴのプログラム。1-4 だけはボウルが白紙で、リンゴに 1-1 のプログラムを入れておく。
- 答えのプログラムはブロックのコースと同じもの（レッスン 1 はブロックのコースの 3「キャッチしよう」、レッスン 2 は 5「たくさん落とそう」）。
  得点の変数は英字の `$score`（R1・R3 と同じ）。「〜ずつ変える」の負の数はルビータブに出る形と同じ `self.y -= 5` と書く。
- 判定はブロックのコースと同じく**動いた結果**（落ちる速さ・言った言葉・クローンを作る間・得点のふやし方）で見て、`rubyEdited` を足す。
  Ruby の文の形は見ない。
- 関連する教材は、ブロックのコースと同じ書籍の第 4 章（`kirakira-ruby-ch4`）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `ruby5-l1-read` | Rubyを読もう（落とすとキャッチ）: リンゴが落ちてボウルに触れたら「キャッチ！」と言うプログラムを読み、「端に触れたまで繰り返す」「y座標を -5 ずつ変える」「もし Bowl に触れたなら」が何行目かを答える | `partQuiz`（`count: 3`） |
| 1-2 | `ruby5-l1-edit-speed` | 落ちる速さを変えよう: `self.y -= 5` を `self.y -= 10` に | 旗で、`control_repeat_until` と、-5 でない下向きの `motion_changeyby` を 1 回の実行の中で ＋ `rubyEdited` |
| 1-3 | `ruby5-l1-edit-say` | キャッチしたときの言葉を変えよう: 「キャッチ！」を「やったね！」などに | 旗で、Bowl に触れて「キャッチ！」でない言葉を言った ＋ `rubyEdited` |
| 1-4 ☆ | `ruby5-l1-write` | ボウルを動かそう: 白紙のボウルに、右と左の矢印キーで 10 ずつ動くプログラムを書く | 右向き矢印キーで x が増え、左向き矢印キーで x が減った ＋ `rubyEdited` |
| 2-1 | `ruby5-l2-read` | Rubyを読もう（クローン）: 1 秒ごとにクローンを作り、クローンが落ちるプログラムを読み、「自分自身のクローンを作る」「クローンされたとき」「このクローンを削除する」が何行目かを答える | `partQuiz`（`count: 3`） |
| 2-2 | `ruby5-l2-edit-wait` | クローンを作る間を変えよう: `sleep(1)` を `sleep(0.5)` に | 旗で、クローンを作り、1 秒でない間を待った ＋ `rubyEdited` |
| 2-3 | `ruby5-l2-edit-score` | 得点のふやし方を変えよう: `$score += 1` を `$score += 10` に | クローンされたときのスクリプトで、1 でない数だけ変数を変えた ＋ `rubyEdited` |
| 2-4 ☆ | `ruby5-l2-write` | クローンを書こう: 白紙のリンゴに、隠れて 3 つのクローンを作り、クローンが落ちて端で消えるプログラムを書く | 旗でクローンを 3 つ作り、クローンが下へ動いて消えた ＋ `rubyEdited` |

☆ は発展。書く段のヒントは R1 と同じ 3 段（ブロックの絵 → 穴あきの Ruby → ▶ で動かす）で、命令一覧は書く段で使う命令だけ。
読む段の問いの行は、`ruby-catch-course.test.js` がルビータブの Ruby（ブロックから作る・version 2・ja / ja-Hira / en）と
同じ行であることを確かめる。仕様のテストは `test/unit/lib/lessons/ruby-catch-course.test.js`。
