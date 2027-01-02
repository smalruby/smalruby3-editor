# レッスン — できた の判定

> 全体は [`README.md`](README.md)。

`goal` の書き方と、VM の見張り方。

## できた の判定（`goal`）

レッスンモードのあいだ、エディタは VM の実行を見張り、チャレンジの `goal` を満たしたら記録に「できた」と
書いて「できた！」を出す。**プログラムの形は見ない**（ブロックの
並び・個数は条件にしない。いろいろな作り方を認めるため）。ヒントの最後の手段「プログラムを入れる」で入れた
プログラムでも、動けば「できた」になる。

判定は `packages/scratch-gui/src/lib/lessons/goal.js`（純粋関数）、VM との接続は `goal-monitor.js`。

### `goal` の形

`goal` は **条件の配列**。全部を満たしたら「できた」。条件は `type` で分かれる。

| `type` | 見るもの | 項目 |
|--------|---------|------|
| `uses` | 決めたきっかけ（`trigger`）から始まったスクリプトで、決めたブロックが動いた | `trigger`（省略可）, `blocks`（必須）, `order`, `sequence`, `firstAnswer`, `without`, `ended` |
| `said` | 言った（考えた）文字 | `text`, `equalsAnswer`, `includesAnswer`, `equalsVariable`, `equalsAnyVariable`, `answer`, `variable`, `target`, `trigger`, `after`, `sequence` |
| `splitSaid` | 同じスプライトの、同時に始まった 2 本のスクリプトが、調べた結果が「はい」のときと「いいえ」のときで、ちがう言葉を言い分けた。どちらも両方の結果を見ていて、自分の番でないときは言っていないこと（いつも言うスクリプトは合わない） | `check`（必須。調べるブロックの opcode。結果を記録するのは `goal-monitor.js` の `CHECK_OPCODES`）, `trigger` |
| `answered` | 「聞いて待つ」に、`value` に合う文字を入力した（チャット 1-4 の「おわり」） | `value`（必須。matcher） |
| `variable` | 変数の値（ステージの変数を先に探す） | `name`, `value`, `target`（`'stage'` ならステージの変数 = すべてのスプライト用だけ、`'sprite'` ならスプライトの変数だけ）, `fromAnswer: true`（`name` を書かなければ、どの名前の変数でもよい。値が「聞いて待つ」に入力した答えのどれか。空は合わない。作っただけの変数（0）や決まった文字を入れた変数を通さない）, `includesVariable`（値が、その変数（名前か名前の配列）の空でない値を含む。例: 「なまえ：メッセージ」に「なまえ」を入れた。`true` なら、入力した答えの入っている、ほかのどの変数でもよい）, `except`（数えない変数の名前） |
| `list` | リストの中身 | `name`, `length`, `itemsFromAnswers`, `wrongAnswers` |
| `sprites` | スプライトの数（クローンを除く） | `min` |
| `costumes` | コスチューム（`target: 'stage'` なら背景）の数が、チャレンジを開いたときより増えた。後から足したスプライトは数えない | `added`（既定 1）, `target` |
| `extension` | 拡張機能を読み込んだ | `id`（例: `text2speech`） |
| `moved` | スプライトの位置が、チャレンジを開いたとき（見張りを始めたとき）から `min`（既定 1）以上動いた。後から足したスプライトは見ない | `min` |
| `currentCostume` | いまのコスチューム（`target: 'stage'` なら背景）。`number` = 何番め（1 から）、`changed: true` = 開いたときと別のコスチュームになった。始めにいたものだけ見る | `number`, `changed`, `target`（どちらか 1 つは要る） |
| `tab` | いま開いているタブ（エディタの画面の状態。`code` / `costumes` / `sounds` / `ruby`） | `tab` |
| `partQuiz` | 「どこでしょう？」のクイズに `count` 問正しく答えた（エディタの画面の状態） | `count` |
| `readinessCheck` | じゅんびチェックの問いに `count` 問答えて進んだ（正しかったかは見ない。エディタの画面の状態） | `count` |
| `boardCommand` | アーテックロボの拡張機能が基板に出した命令（実機でも練習用の基板でも同じ記録） | `kind`（必須。`led` / `motor` / `servo` / `servoCalibration`。配列も可）, `port`, `value`, `speed`, `whenSensor` |
| `sensorRead` | アーテックロボの拡張機能がセンサーの値を読んだ | `port`, `sensor`, `value` |
| `rubyEdited` | ルビータブで書きかえた Ruby をブロックに変えたあとで、スクリプトが動いた（Ruby のコース。下の「Ruby のコースの判定」） | なし |
| `koshien` | 甲子園の練習ゲームの状態（自分のプレイヤー）。ゴールしたか・何ターンでゴールしたか・スコア・取ったアイテム・減点アイテムを取っていないか | `goal`, `goalTurn`, `score`, `items`, `itemCount`, `noPenaltyItems`, `finished`（`goal: true` か、`goalTurn` / `score` / `items` / `itemCount` / `finished` のどれかが要る。`noPenaltyItems` や `goal: false` だけでは、ゲームを始めたとたんに満たすため） |
| `notEchoed` | `message`（名前か、名前の配列）の合図を、この作品の中だけで回していない: いまのプログラムにその名前を受け取るスクリプトが無いか、相手（ほかのノード・練習相手）からの合図（`from` の名前。無ければ `message`）がもう届いた。送る ▼ を相手の名前にまちがえたことを見分ける（チャットの 5-1・5-5）。`uses` と組にして `anyOf` の中で使う。`sending: true` なら、いまのプログラムがその名前を受け取り、送りもするときだけ「まだ」にする |
| `anyOf` | `options` のどれか 1 つを満たした。`options` は goal（条件の配列）の配列で、1 つの案の中は全部を満たす。作り方が何通りもあり、案ごとに条件の組がちがうときに使う（例: かたむけてネコを動かす） | `options`（必須） |

`tab` と `partQuiz` は VM ではなく**エディタの画面の状態**を見る。見張り（`attachGoalMonitor`）に `getUi`（`{activeTab, partQuizSolved}` を
返す関数。じゅんびチェックの `readinessAnswered` も入る）を渡し、`containers/lesson-goal-watcher.jsx` がタブ・クイズの答えが変わったら `refresh()` で判定を予約する。
`tab` は「タブを開いた」ことを数えるのではなく、ほかの条件（コスチュームを変えた）を満たしたあとに**いまそのタブにいる**ことを見る。

**Ruby のコースの判定**（`rubyEdited`）

- Ruby のコースの `goal` は、ブロックのコースの条件（`uses`・`said` など）をそのまま使い、`{type: 'rubyEdited'}` を足す。
  旗のボタンは Ruby をブロックに変えてから動かすので、何が動いたか・何を言ったかはブロックのコースと同じ形で見られる。
  キーを押したときとステージ（スプライト）を押したときも同じで、Ruby に変えていない書きかえがあれば、ブロックに変えてから
  その入力を VM に渡す（`lib/ruby-input-gate.js`。下の「書きかえた Ruby をブロックに変えたところ」）。
  ルビータブにいることも見るなら `{type: 'tab', tab: 'ruby'}` を足す。
- `rubyEdited` は「ルビータブで書きかえた Ruby がブロックになり、そのあとでスクリプトが動いた」。書きかえる前に動かしたものは数えない。
  Ruby の文の形（構文木）は見ない（いろいろな書き方を認める）。日本語タブ（日本語モード）で書いたプログラムは数えない。
  ヒントの［プログラムを入れる］で入れた Ruby も、ルビータブの Ruby が変わったので書きかえとして数える
  （ブロックのコースと同じく、答えのプログラムを入れて動かしても「できた」と区別しない・`design.md`）。
- 書きかえた Ruby をブロックに変えたところ（旗・タブの切りかえ・保存・キーやステージを押したときが通る
  `lib/ruby-to-blocks-converter-hoc.jsx` と、
  ルビータブの実行ボタンの `containers/ruby-tab.jsx` の `handleExecuteLine`）が、`emitRubyEditApplied(vm)`（`goal-monitor.js`）で
  runtime にイベント `SMALRUBY_RUBY_EDIT_APPLIED` を出す。見張りはこれを記録し（`recordRubyEdit`）、そのあとで始まった run があれば満たす。
  run は上限で古いものから消えるので、「書きかえたあとで動いた」は facts の `ranAfterRubyEdit` に別に覚える。
- 「読む」段（Ruby を読んで答える）は動きでは判定できないので、問い（`readinessCheck` と同じ 3 択の問い）で「できた」にする。

**`uses` の項目**

- `trigger`: `{hat, key, message, target, sentBy, addedSprite}`。`hat` はハットの opcode（`event_whenkeypressed` /
  `event_whenflagclicked` / `event_whenthisspriteclicked` / `event_whenbroadcastreceived` など）。
  `key` はキー（`space` / `up arrow` / `1` ...。「どれかのキー」のスクリプトも合格）、`message` はメッセージ名
  （名前の配列も書ける。どれか 1 つに合えばよい。ペアで役を入れかえると合図の名前も入れかわるので、両方の役と
  3 つの locale の名前を並べる。例 `['シマネコのメッセージ', 'シマラビのメッセージ', 'しまねこのめっせーじ', …]`）、
  `target` は `'stage'` / `'sprite'`、`sentBy: 'other'` は「メッセージを別のスプライト（ステージ）が送った」、`sentBy: 'remote'` は
  「この作品のスクリプトが送っていない合図（メッシュでほかのノード・練習相手から届いた）」（自分で一度でも送った名前は、あとで届いても
  合わない。メッシュの合図に `'other'` は使えない。`'remote'` はレッスン 5 で使う）。
  `addedSprite: true` は、チャレンジを開いたあとに足したスプライト（とそのクローン）のスクリプトだけを、`false` は始めからいたスプライトのスクリプトだけを見る。
  省くとどのハットから始まったスクリプトでもよい。コードエリアでスクリプトをクリックして動かしたものは
  数えない（きっかけが違う）。
  `fields` はハットのフィールドの条件（フィールド名 → 値の条件。例: `{DIRECTION: 'LEFT'}` = 「[左] に傾いたとき」）。そのフィールドの
  無いハットは合わない。`trigger` は、どれでもよい trigger の配列にも書ける（例: `[{hat: 'microbitMore_whenTilted', fields: {DIRECTION: 'LEFT'}},
  {hat: 'microbitMore_whenGesture', fields: {GESTURE: 'TILT_LEFT'}}]` = 「[左] に傾いたとき」と「[左に傾いた] とき」のどちらで始まってもよい）。
  `click` は、ブロックを**押して**動かしたものを数える: `'palette'` = パレットで（置かずに）押した、`'codeArea'` = コードエリアで
  押した、`'any'` = どちらでもよく、ハットから始まった実行も数える。パレットで押したかは、スレッドの先頭のブロックがスプライトの
  ブロックに無く `runtime.flyoutBlocks` にあることで分ける（`goal-monitor.js` の `describeThread`）。
- `blocks`: 動いたブロックの一覧。要素は opcode の文字列か `{opcode, count, args, distinct, after}`。`opcode` は、どれでもよい opcode の
  配列でもよい（例: `['event_broadcast', 'event_broadcastandwait', 'meshV2_broadcastWithValue']` = どの「送る」で送ってもよい。数は合計する）。
  - `count`: **1 回のスクリプトの実行（スレッド 1 本）の中で** その回数以上動いた（例: 背景を 6 回かえた）。
    「待つ」「繰り返す」のように待ちながら何度も呼ばれるブロックは、呼ばれた回数になる
  - `args`: 引数の条件（引数名 → 値の条件。例: `{DY: {gt: 0}}`）。条件に合う実行を数える
  - `distinct`: その引数の **ちがう値** が `count` 種類以上あった（例: `{opcode: 'looks_say', distinct: 'MESSAGE', count: 2}` =
    2 種類のセリフを言った）
  - `after`: `args` と一緒に書く。その引数で**初めて**動いたのが、決めた opcode が動いたあと（例: ふれる前から言っていた言葉は数えない）
  - `lastAfter`: 決めた opcode（配列なら、どれか）が動いた**あとで、もう一度**動いた（例: チャット 5-2 で、注意したあとにまた聞いた。注意を言っている途中では数えない）
  - 要素ごとに「きっかけに合うどれかのスクリプトの実行で満たした」を見るので、同じキーのスクリプトが 2 本に
    分かれていてもよい
- `blocks: []`: **きっかけだけ**を見る。ハットだけで、下のブロックが 1 つも動かなかった実行も合う（例: 「押したら」はできているが、
  「言う」がまだ）。`trigger` の `hat` が要り、`not`・`together`・`order`・`sequence`・`firstAnswer`・`without`・`ended` とは組めない。「音量 > 10 のとき」のように、動くかを自分で決める
  ハットは、ハットだけでは動いたかどうかが分からないので、下のブロックが 1 つでも動いたときに合う
- `not: true`: 「`trigger` に合う**いちばん新しい**スクリプトの実行で、`blocks` のとおりに動いていない」（例: 最後に旗を押した実行で、
  NG ワードを自分のメッセージの変数に入れていない）。前の実行は見ないので、直して旗を押し直せば満たす（チャレンジを開き直さなくてよい）。
  きっかけに合う実行がまだ無ければ満たす。ほかの条件と組み合わせて使う。`uses` 以外の条件には書けない（`validateGoal` が弾く）
- `together: true`: `blocks` が全部、**1 回のスクリプトの実行（スレッド 1 本）の中で**動いた（= くっついている。別々に押して
  動かしたものは合わない）。書いていなければ、要素ごとに別の実行で満たしてよい
- `sameTarget: true`: `blocks` が全部、**同じスプライト**のスクリプトで動いた（スクリプトは分かれていてもよい）。例: 3-3 の、ネコが
  ネズミを追いかける（ネコは向くだけで、「10 歩動かす」がネズミにだけあるものは合わない）
- `order`: opcode の並び。1 回のスクリプトの実行の中で、それぞれの **最初の実行** がこの順だった
  （例: `['sensing_resettimer', 'sensing_askandwait']`）。要素は、どれでもよい opcode の配列でもよい（その中でいちばん先に動いたものを見る。
  例: `['control_wait_until', ['looks_say', 'looks_sayforsecs']]`）。始めに変数を 0 にしておく・先に「こんにちは」と言うだけで合わなくなるので、
  **先に動いていると正しくない**ものだけに使う（例: タイマーをリセットしてから待つ）
- `sequence`: 1 回のスクリプトの実行の中の**どこかで 1 度**、この順に動いた。その前に動いた分は、数えない（「まだ」にもしない）。要素は opcode・
  どれでもよい opcode の配列・`{opcode, args}`（例: `['sensing_answer', 'data_setvariableto']` = 答えを読んだあとに、変数に入れた）。
  `said` に書くと、並びがそろった**あとに**言ったことを見る
- `sequenceFrom`: opcode。`sequence` を、この opcode が動くたびに区切って見る。書かないと、くり返しの 1 回めと 2 回めにまたがった並びも合う
  （例: 「聞く → 送る → 変数に入れる」のくり返しは、2 回めの「送る」が 1 回めの「入れる」のあとになる）。始めの「聞いて待つ」を忘れた形は
  これでは分からないので、`order` と一緒に書く（courses.js の `afterAnswer`。答えを読むのは、聞いたあと）
- `firstAnswer`（値の条件）・`without`（`blocks` と同じ形）・`ended: true`: 1 回の実行の全体を見る。初めに入力した答え・動いて**いない**ブロック・
  終わりまで動いた（旗の押し直しや止めるボタンで止められていない。自分の「すべてを止める」で止まったものは、終わりまで動いたとみなす）。例: 5-4 を「もし」1 つで作ったとき
- `whenTrue('sensing_touchingobject')`（goal.js）を `blocks`・`order` の opcode に書くと、「（ ）に触れた」が**「はい」になった**ことを見る
  （例: ふれたあとに言った）。「はい」を記録するブロックは `goal-monitor.js` の `CHECK_OPCODES`

**値の条件（matcher）**: 値そのもの（等しい）・RegExp（`test`）・`{eq, ne, gt, gte, lt, lte, includes, matches}`。
比べ方は Scratch と同じで、両方が数なら数として、そうでなければ文字（大文字小文字を区別しない）として比べる
（全角の「７」と 7 は等しくない）。

**`said` の項目**: `text`（matcher）、`equalsAnswer: true`（最後に「聞いて待つ」で入力した答えと同じ文字を言った）、
`includesAnswer: true`（言った文字に、最後の答え（空でない）が入っている）、`equalsAnyVariable: true`（言った時点の、どれかの変数の値と同じ）、
`equalsVariable: '<変数名>'`（言った時点のその変数の値と同じ。名前の配列ならどれか 1 つ）、`answer`（言った時点の最後の答えの条件。
例: `{eq: 7}` / `{ne: 7}`。まだ答えていなければ合わない）、`variable: {name, value, equalsAnswer}`（言った時点の変数の値の条件。
`value` は matcher、`equalsAnswer: true` は変数が最後の答えと同じ・`false` はちがう（まだ答えていなければ合わない）。`value` か
`equalsAnswer` のどちらかは要る。`name` を書かなければ、言ったスクリプトが「〜にする」で値を入れた変数のどれか。
例: `{name: ['くじ', 'fortune'], value: 1}` =「くじが 1 のときに言った」。分岐で言い分けたことを見るのに使う）、`target`（`'stage'` / `'sprite'`）、
`trigger`（言ったスクリプトのきっかけ。形は `uses` の `trigger` と同じ。例: `{hat: 'event_whenbroadcastreceived', sentBy: 'other'}` =
「ほかのスプライトから受け取ったスクリプトで言った」。言ったスクリプトは、吹き出しを出す直前にブロックを動かしたスクリプト
（同じスプライトのもの）。分からないときは合わない）。`remoteValue: true`（言った文字が、言ったときにメッシュで**自分以外のノード**（練習相手を含む）から届いていた
変数の値のどれかと同じ。自分の変数の「センサーの値」を読んだだけでは合わない）。`after`（言ったスクリプトの中で、決めた opcode（配列なら、
どれか）が動いたあとに言った。例: チャット 1-4 で、くり返しに入ってから言った）。
吹き出しを消す（空の文字）は記録しない。

**変数・リストの名前**（`variable` / `list` の `name`、`said` の `equalsVariable` と `variable.name`）は、文字列か名前の配列
（見つかった変数のどれか 1 つが合えばよい）。ja-Hira のヒントは変数名をひらがなで書き（「かいすう」）、en は英語で
書く（`count`）ので、`['回数', 'かいすう', 'count']` のように全部を書く。言う文字も同じで、ja-Hira の課題がひらがなで書く文字は
RegExp で両方を許す（例: `/^(正解です|せいかいです|correct)$/i`。en の `code` が言う文字も許す）。

**`list` の項目**: `name`（`itemsFromAnswers` があれば省ける。どの名前のリストでもよい）、`length`（matcher。例: `{gte: 3}`）、`itemsFromAnswers: true`（「聞いて待つ」に
入力した答えの項目だけを数えて、`length` と比べる。1 つも無ければ合わない。読みこんだ作品や、直す前のプログラムがためたものが残っていてもよい）、`wrongAnswers: {questions, answers}`（中身が全部、まちがえた問題のもの。`questions` は問いのリスト、
`answers` は正しい答えのリストの名前（配列でもよい）。項目を問いのリストで探し、答えのリストの同じ番目を正しい答えにして、
その項目の名前を含む問い（文に問いのリストの名前がいくつも含まれるときは、いちばん長い名前の問い。「京都」と「東京都」など）への**いちばん新しい**答えが正しい答えとちがえば合う。比べ方は Scratch の「=」と同じ。
「聞いて待つ」の問いの文に項目の名前を入れるプログラムを前提にする。例: 「にがて」にまちがえた県だけを入れた）。

**`boardCommand` / `sensorRead` の項目**（Studuino の命令とセンサーの値の記録。形は `docs/extension-smalrubot-s1/README.md` の「命令とセンサーの値の記録」）

- 実機（`board: 'device'`）か練習用の基板（`'practice'`）かは見ない。どちらでも同じ事実で「できた」にする。
- `port`（`A0` / `M1` / `D10` / `A6` ...）と `sensor`（`touch` / `irPhotoreflector` / `light` / `sound`。部品のブロックでは `temperature` / `button` も）は、文字列か配列（どれか 1 つに合えばよい）。
  `value` と `speed` は matcher。LED の `value` は `on` / `off`、モーターは `normal` / `reverse` / `stop`、サーボは角度。
- `whenSensor: {port, sensor, value}`: 命令を出したときに、**最後に読んでいたセンサーの値**（ポートごと）のどれかが合った。
  `port` も `sensor` も書かなければ、どのセンサーでもよい（手元に無いセンサーの代わりに、ほかのセンサーで試してもよいため）。
  配列にすると、どれか 1 つに合えばよい（向きの違うセンサーを両方通す。例: 暗い＝赤外線センサーは大きい・光センサーは小さい）。
  緑の旗・作品の読みこみで記録が消えたら、その前に読んだ値は使わない（前の実行の値で合わない）。
- 命令・読みの事実はチャレンジのあいだ残る（上限はそれぞれ 1000 件）。一度でも満たせばよい。

```js
// 暗いとき（光センサー < 50）に LED をオンにし、明るいとき（>= 50）にオフにした
[
    { type: 'boardCommand', kind: 'led', value: 'on', whenSensor: { sensor: 'light', value: { lt: 50 } } },
    { type: 'boardCommand', kind: 'led', value: 'off', whenSensor: { sensor: 'light', value: { gte: 50 } } },
]

// 暗いとき（赤外線センサー (A4) > 250、または光センサー (A6) < 250）に LED をオンにした
[
    {
        type: 'boardCommand',
        kind: 'led',
        value: 'on',
        whenSensor: [
            { port: 'A4', value: { gt: 250 } },
            { port: 'A6', value: { lt: 250 } },
        ],
    },
]

// どれかのセンサーの値で車を前に動かした（センサーの種類はしばらない）
[{ type: 'boardCommand', kind: 'motor', port: 'M1', value: 'normal', whenSensor: { value: { gte: 1 } } }]

// 光センサーの値を読んだ
[{ type: 'sensorRead', sensor: 'light' }]
```

**`koshien` の項目**（甲子園の練習ゲーム。ルールとアイテムの記号は `docs/extension-koshien/README.md` の「練習ゲームのルール」）

- 判定の正は**練習ゲームの状態**（拡張機能が出す `KOSHIEN_MOCK_STATE` の、自分のプレイヤーの分）。ブロックの並びは見ない
  （答えの形を決めつけない）。手で 1 つずつ押して動かしても、プログラムで動かしても同じに判定する。
- **見張りを始めたあとに始まったゲームだけ**を見る。チャレンジを開く前のゲームでゴールしていても「できた」にしない
  （前のチャレンジのプログラムが動いたままだと、ゴールしたあとも、命令を出すとゴールした状態が届くため）。
  新しいゲームは、拡張機能がゲームの無い状態（`game: null`）を出してから始まるので、それを見てから届いた状態だけを使う。
  開いたときにゲームが無ければ、次のゲームから見る。見るのはいちばん新しい状態なので、ゲームを始め直したら新しいゲームで判定する。
- `goal: true`: ゴールした（`false` ならゴールしていない）。`finished: true`: 自分のゲームが終わった（ゴールか、50 ターンで時間切れ）。
- `goalTurn`（matcher）: ゴールしたターン（例: `{lte: 30}` = 30 ターン以内にゴール）。ゴールしていなければ合わない。
- `score`（matcher）: いまのスコア。ゲームのとちゅうでも、その値になったときに満たす（最後のスコアを見るなら `finished: true` と組む）。
- `items`: アイテムの記号 → 取った数の matcher（例: `{e: {gte: 1}}` = 草薙剣を取った）。記号は `a`〜`e`（加点）と `A`〜`D`（減点）。
  取っていない記号は 0。両方のプレイヤーが同じターンに同じマスで取ったものも数える。
- `itemCount`（matcher）: 加点アイテム（`a`〜`e`）を取った数の合計。
- `noPenaltyItems: true`: 減点アイテム（`A`〜`D`。相手が置いた爆弾を踏んだものも入る）を 1 つも取っていない。これだけではゲームを
  始めたとたんに満たすので、`goal: true` などと組む（`validateGoal` が弾く。`goal: false` だけも同じ）。

```js
// 減点アイテムを取らずに、30 ターン以内にゴールした
[{ type: 'koshien', goalTurn: { lte: 30 }, noPenaltyItems: true }]

// アイテムを 2 つ以上取って、ゲームを終えた
[{ type: 'koshien', finished: true, itemCount: { gte: 2 } }]
```

`validateGoal(goal)` が形を確かめる（courses.js に入れる前のテスト用）。

### 課題の文の言葉ごとの、できた・まだ（`taskParts`）

「できた！」が出ないとき、課題の文の**どこがまだか**を示すための土台（`lib/lessons/task-parts.js`）。画面では、課題バーの［どこがまだ？］（[`lesson-mode.md`](lesson-mode.md) の「レッスンモード」）が使う。

```js
taskParts: [
    {
        words: { ja: '押したら', 'ja-Hira': 'おしたら', en: 'when it is clicked' },
        goal: [{ type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: [] }],
    },
    // ...
],
```

- **判定は 1 つ**: 組のあるチャレンジの `goal` は、組の条件から作る（`goalFromTaskParts`）。全部の言葉ができたら「できた！」で、
  「できた！」が出ていなければ、必ずどれかの言葉がまだ。組の無いチャレンジは、`goal` で判定する。
- **`words`**: 課題の文の中の言葉。言語ごとに、その文に**ちょうど 1 回**あり、ほかの言葉と重ならないこと。シマネコの役では、文と同じように
  名前を入れかえる（条件は入れかえない。自分の名前と相手の名前を見分ける言葉だけは、シマネコの役の条件を `goalAsShimacat` に書く。
  見張り（`lesson-goal-watcher.jsx`）には、`challengeForRole` で役に合わせた `taskParts` を渡す。
  全部の言葉ができたかは、どちらの役でも同じになるように書く）。
- **初めてまだの 1 か所**: `firstUnfinishedPart(parts, done, text, locale)`。配列の順ではなく、**画面に出ている文の中の位置**で決める
  （語順は言語でちがう。1-3 の「押したら」は、日本語では 2 番め、英語ではいちばん後ろ）。
- **できたことを覚える**: 動かした記録だけから決まる条件（`uses`・`said`・`splitSaid`・`answered`・`boardCommand`・`sensorRead`・`rubyEdited`）は、一度できたら覚える
  （記録は上限で古いものから消えるため）。`not: true` と、いまの作品や画面を見る条件（変数・リスト・数・コスチュームなど）は覚えず、
  こわしたら「まだ」に戻る。`anyOf` は、中の条件ごとに同じ決まり。
- **求めるもの**: 文に書いてあることだけ。きっかけ・動き・くり返し・足すものは求め、「言う」の秒数・使うブロックの選び方・1 台の中で使う変数の
  名前は、ちがっても通す。メッシュで共有する変数とメッセージの名前は、相手に届かなくなるので求める。
- **相手を待つ言葉**: `waitsForPartner: true` を付けた言葉が「まだ」のとき、パネルに「相手（練習相手）から送ってもらおう。」の 1 行を足す。
  メッシュで相手から届かないと進まない所（チャットの 3-3・4-3・4-5・5-1・5-3・5-5）に付ける。自分の作品が正しくても、相手が送らないと
  進まないため。
- 見張りは `attachGoalMonitor(vm, goal, onSatisfied, { parts, onPartsChange })`。`onPartsChange(done)` が、始めの判定のときと、変わったときに、
  `parts` の順の「できた」を知らせる。ブラウザでは `window.smalruby.lessonGoal.taskPartsDone()` で見られる。
- **並べる順は、日本語の課題の文の順**にする。GA の `not_yet_view` の `page` は、この順の番号（どの言語でも同じ言葉が同じ番号になる）。
- いま組があるのは、「きょうからプログラマー」の 0-1・0-2・0-7・0-8 のほかの全部（この 4 つは、プログラムを動かす課題ではないか、
  画面がその場で合否を教える）と、「チャットをつくろう」のじゅんびチェックのほかの全部。組を足すと、
  `test/unit/lib/lessons/task-parts.test.js` が、言葉（3 つの言語・2 つの役）と、印と「できた！」が食い違わないことを自動で見る。

### `goal` の書き方の例

条件の書き方の見本。いまの条件そのものではない（コース「きょうからプログラマー」の条件は `courses.js` の `taskParts` と、
[`course-programmer.md`](course-programmer.md) の「コース「きょうからプログラマー」のチャレンジ」の表）。

```js
// 1 キーで音を鳴らそう: スペースキーで、2 つの音が順に鳴った
[{ type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: ['sound_playuntildone', 'sound_play'], order: ['sound_playuntildone', 'sound_play'] }]

// 2 矢印キーで動かそう: 上と下の矢印キーで、ネコが上と下の両方に動いた
[
    { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'up arrow' }, blocks: [{ opcode: 'motion_changeyby', args: { DY: { gt: 0 } } }] },
    { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'down arrow' }, blocks: [{ opcode: 'motion_changeyby', args: { DY: { lt: 0 } } }] },
]

// 3 押したら話そう: コスチュームを 1 つ以上足し、ネコを押して、セリフが出て、コスチュームがかわった（taskParts の条件から作る）
[
    { type: 'costumes', added: 1 },
    { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: [] },
    { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: [{ opcode: ['looks_say', 'looks_sayforsecs'] }] },
    { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: [{ opcode: ['looks_nextcostume', 'looks_switchcostumeto'] }] },
]

// 4 くり返そう: ステージの 1 のキーで、背景が 6 回かわった
[{ type: 'uses', trigger: { hat: 'event_whenkeypressed', key: '1', target: 'stage' }, blocks: ['control_repeat', { opcode: 'looks_switchbackdropto', count: 6 }] }]

// 5 もし〜なら: さわったときのセリフと、さわっていないときのセリフの両方が出た
[{ type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['sensing_touchingobject', { opcode: 'looks_say', distinct: 'MESSAGE', count: 2 }] }]

// 6 聞いて答えよう: リセット → 聞く の順で、入力した答えと、かかった秒数を言った
[
    {
        type: 'uses',
        trigger: { hat: 'event_whenthisspriteclicked' },
        blocks: ['sensing_resettimer', 'sensing_askandwait', 'sensing_answer', 'sensing_timer', { opcode: 'looks_sayforsecs', count: 2 }],
        order: ['sensing_resettimer', 'sensing_askandwait'],
    },
    { type: 'said', equalsAnswer: true },
]

// 7 クイズを作ろう: 7 を入れたら「正解です」、ほかの数で「ちがいます」と言った
[
    { type: 'said', text: /^(正解です|せいかいです|correct)$/i, answer: { eq: 7 } },
    { type: 'said', text: /^(ちがいます|wrong)$/i, answer: { ne: 7 } },
]

// 8 数えよう: 変数「回数」（en は count）が 3 以上になり、その数を言った
[
    { type: 'variable', name: ['回数', 'かいすう', 'count'], value: { gte: 3 } },
    { type: 'said', equalsVariable: ['回数', 'かいすう', 'count'] },
]

// 9 なかまに合図しよう: スプライト 2 つ以上。ネコを押して送ったメッセージで、別のスプライトがセリフを言った
[
    { type: 'sprites', min: 2 },
    { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: ['event_broadcast'] },
    { type: 'uses', trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' }, blocks: ['looks_sayforsecs'] },
]

// 10 しゃべらせよう: 音声合成を足して、しゃべるブロックが動いた
[
    { type: 'extension', id: 'text2speech' },
    { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: ['text2speech_speakAndWait'] },
]

// 11 メッセージをためよう: リスト「トーク」に、入力したメッセージが 3 つ以上たまった
[{ type: 'list', name: ['トーク', 'talk'], length: { gte: 3 }, itemsFromAnswers: true }]
```

これらが形として書けて、意図したプログラムで満たされることは `test/unit/lib/lessons/goal.test.js` で確かめている。

### VM の見張り方（scratch-vm は変えない）

scratch-vm には「ブロックが動いた」を知らせるイベントが無い（`BLOCK_GLOW_ON` はクリックしたスクリプトだけ、
`SCRIPT_GLOW_ON` は編集中のスプライトだけ、Profiler は opcode ごとの回数だけでスレッドが分からない）。
そこで `vm-execution-hook.js` が **runtime インスタンスの `getOpcodeFunction` を包む**。execute.js がブロックの
関数（primitive）を取りに来たときに、呼び出しを記録してから元の関数へ渡すラッパーを返す。ラッパーは
`(args, util)` をそのまま受けるので、`util.thread` から **どのスレッド（＝どのハットから始まったスクリプト）か**
（`thread.topBlock` のブロック・`thread.target`・クリックで動かしたか `thread.stackClick`）と、引数の値が分かる。

| 事実 | 取り方 |
|------|--------|
| ブロックの実行（opcode・引数・スレッド） | 上のフック。スレッドの最初の実行で run（1 回のスクリプトの実行）を作る。モニター用のスレッド（`thread.updateMonitor`）は除く |
| スクリプトの始まり（ハットだけのものも） | runtime の `_pushThread` / `_restartThread` を同じファイルで包む（`hookThreadStart`）。ハットだけのスクリプトは primitive を呼ばないので、上のフックでは分からない。run とは別の一覧（`facts.starts`）に入れ、`blocks: []` の `uses` だけが見る |
| きっかけ（ハット） | `thread.topBlock` のブロックの opcode とフィールド（`KEY_OPTION` / `BROADCAST_OPTION`） |
| 誰がメッセージを送ったか | `event_broadcast` / `event_broadcastandwait` / `meshV2_broadcastWithValue`（メッシュの「といっしょに送る」）の実行を記録（メッセージ名 → ターゲット id）。受け取ったスクリプトの run に送り主を持つ |
| 言った文字 | runtime の `SAY` イベント（`say` / `think` も。空の文字は吹き出しを消すだけなので記録しない）。言った時点の変数の値も一緒に持つ |
| 答え | runtime の `ANSWER` イベント |
| ルビータブの書きかえ | エディタが、書きかえた Ruby をブロックに変えたときに出す runtime のイベント `SMALRUBY_RUBY_EDIT_APPLIED`（`emitRubyEditApplied`。scratch-vm は出さない） |
| Studuino の命令・センサーの読み | 拡張機能の runtime のイベント `STUDUINO_COMMAND_LOG`（1 件ずつ）。`STUDUINO_COMMAND_LOG_CLEAR`（緑の旗・作品の読みこみ）で「そのときのセンサーの値」を消す。この記録だけは scratch-vm の拡張機能が出す |
| 甲子園の練習ゲームの状態 | 拡張機能の runtime のイベント `KOSHIEN_MOCK_STATE`（状態が変わるたびに全体）。見張りを始めたあとに始まったゲーム（`game: null` の状態のあとに届いたもの）のいちばん新しいものから、自分のプレイヤー（`isUser`）の `status` / `score` / `goalTurn` / `items` を `snapshot.koshien` に載せる（`readKoshienPlayer`）。`items`（取ったアイテムの記号 → 数）と `goalTurn`（ゴールしたターン）は練習ゲーム（`mock-game.js` の `snapshot()`）が出す |
| 変数・リスト・スプライト数・コスチューム数・拡張機能 | 判定のたびに VM を読む（`takeSnapshot`）。コスチューム数と位置は、見張りを始めたときと比べる。作品を読みこむとスプライトの id が変わるので、`RUNTIME_DISPOSED` のあとに、同じ名前のスプライトへ引きつぐ |

注意:

- execute.js は取った関数を **ブロックごとの cache**（`BlockCached`）に持つので、見張りを始めるとき全ターゲットの
  `blocks.resetCache()` を呼んで、包む前に取られた関数を作り直させる。一度包んだら runtime の間は包んだまま
  （listener が無いときは元の関数を呼ぶだけ）。
- primitive の中から別の primitive を呼ぶもの（mesh v2 の broadcast など）は外側だけ記録する。
- メッシュの拡張は、ほかのノードから届いた合図を、つないだときに取った「送る」の関数（＝見張りの包み）を直接呼んで流す
  （`broadcast-receiver.js`）。そのときの `util` は最後に使われたもので、スレッドは「送る」を動かしていない。そこで「送る」の
  ブロック（`event_broadcast` / `event_broadcastandwait` / `meshV2_broadcastWithValue`）は、スレッドがいまその送るブロックに
  いて（`thread.peekStack()` のブロックが送るブロック）、そのブロックのメッセージ（▼ の影ブロックの `BROADCAST_OPTION`）が送る名前と
  同じときだけ記録する（「送って待つ」で別のメッセージに止まっているスレッドにも数えない。レポーターを入れた「送る」は名前を比べない）。届いた合図が、たまたま最後に動いたスクリプトの
  「送った」に数えられない（`sentBy: 'remote'` が本物のメッシュでも合う）。
- 判定は、何か記録があったあとの次の step（runtime の `BEFORE_STEP`）で 1 回だけ行う（1 step に何度も判定しない）。
  スプライト・コスチューム・拡張機能の変化は `PROJECT_CHANGED` / `targetWasCreated` / `EXTENSION_ADDED` で判定を
  予約する。
- 拍の数だけ待つ音楽のブロック（`music_playDrumForBeats` / `music_restForBeats` / `music_playNoteForBeats`）は、待つあいだ
  毎フレーム呼ばれる。スタックのタイマー（`util.stackFrame.timer`）がもうある呼び直しは記録しない（鳴らした回数で数える）。
  「待つ」など本体のブロックの数え方は変えない（呼ばれた回数のまま）。
- 記録は上限つき（run 200 本・スクリプトの始まり 200 件・言った文字 500・答え 500・1 ブロックの引数の組み合わせ 50 種）。ずっと動く
  プログラムでも増え続けない。
- 満たしたら見張りをやめる（1 チャレンジにつき「できた」は 1 回。同じチャレンジを開き直せばまた見張る）。
  同じチャレンジを始めなおしたとき（`hintSession` が変わったとき）と、役を変えたときは、前の記録を捨てて付け直す。
