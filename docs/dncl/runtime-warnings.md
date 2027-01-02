# 日本語モード — 実行時の警告

> 全体は [`README.md`](README.md)。

動かしているあいだの警告（GUI 側の見せ方と、VM 側の境界チェック）。

## 実行時の警告（GUI 側）

VM 側の境界チェック（下の「実行時の境界チェック（VM 側）」）が知らせた違反を、コンソールの警告の行とエディタの波線で見せる。

| ファイル | 役割 |
|---|---|
| `packages/scratch-gui/src/lib/dncl/dncl-runtime-warnings.js` | 純粋関数。違反を文にする（`describeViolation` / `runtimeWarningText`。チェックごとの文の組み立ては `DESCRIBERS`）・ブロック → 日本語の行（`blockLineResolver`）・書きなおされた行を追う（`relocateLine`）・同じ警告をまとめる鍵（`runtimeWarningKey`） |
| `packages/scratch-gui/src/containers/ruby-tab/dncl-runtime-warnings.js` | `DnclRuntimeWarnings`。日本語タブで実行するときに VM のチェックを入れ（`startRun`）、ルビーモードの実行と日本語モードを抜けるときに切る（`stopChecks`）。違反を聞いてコンソールへ知らせ、波線を付ける |
| `packages/scratch-gui/src/components/smalruby-console/smalruby-console.jsx` / `src/reducers/smalruby-console.js` | 警告の行（[`docs/extension-smalruby-console/README.md`](../extension-smalruby-console/README.md)） |

- **流れ**: 実行ボタン（と日本語タブの緑の旗）でブロックを作ったあと、スクリプトを始める前に `startRun` でチェックを入れる。
  日本語タブ以外の緑の旗（ブロックを作り直さない）は、同じスプライトで最後に日本語からブロックを作ったとき
  （日本語タブでの実行か、日本語タブを離れるときの変換。どちらもブロックの id が新しくなる）の対応で行を求め、
  その対応が無いか、そのあとで足したブロックで行が見つからなければ、行番号なしで出す。
  違反 → ブロック → Ruby の行（変換器の `getLineForBlockId`。`nodeToBlockMap` から。値のブロックに行が無ければ親をたどる）→
  日本語の行（実行したときの `DnclSourceMap`）→ いまのエディタの行（実行でプログラムが書きなおされて行が動いても、
  同じコードの行を探す）。答えを書く問題のレッスンでは、エディタの本文（空欄のまま・コースの約束の行なし）と実行した本文がちがうので、
  `startRun` に見せている本文（`shown`）も渡す。エディタがその本文のままなら、行を探さずに、上に足した約束の行の数だけ引く。
  コンソールの番号は、エディタの余白の番号と同じにする（レッスンでは、生徒が冒頭に貼った約束の行を数えない。`getUnnumberedLineCount`）。ソースマップが実行した Ruby のものでない（関数の定義を書いた順に並べ直した）ときは、行番号なしで出す。
- **まとめ（D3）**: 鍵は「チェック + 行」（行が無ければ「チェック + ブロック」）。日本語タブは 50 ms ごとに
  回数をまとめてコンソールへ知らせ（`SMALRUBY_CONSOLE_WARNING`）、コンソールが鍵ごとに 1 行にして回数を足す。
  コンソールの行は実行の始めに消える。
- **止めるとき**: 答えを書く問題のレッスンのプログラムだけは、`startRun` に `stopOn`（チェックの id）を渡し、その違反で止める
  （[`docs/lessons/answer-problems.md`](../lessons/answer-problems.md) の表）。文の終わりは「…続けます。」の代わりに「ここで止まりました。」になる
  （C1 と C3 だけ。ほかのチェックを止めるようにするときは、その文も足す）。レッスンをおえたら `goOn` で
  止める指定を消す（コードタブで押したブロックは、`startRun` を通らずに動くため）。
- **波線（D5）**: Monaco の marker（owner `smalruby-dncl-runtime-warning`、Warning）を、その行のコードの範囲に付ける。
  エディタを書きかえる（`handleEditorChange`）か、もう一度実行すると消える。レッスンでは、空欄を選び直す・ほかの問題へ移る・おえるときにも消える。コンソールの行番号を押すと
  `SMALRUBY_CONSOLE_GO_TO_LINE` で、エディタのその行へ移る。
- **添字の番号（D8）**: VM の添字（1 から）を、プログラムの数え方に直して出す（`VM の添字 - 1 + 添字の始まり`）。
  添字の始まりは日本語の冒頭の説明文（`settingsOfSource`）で決まり、配列も文字列も同じ。
- **ルビーモードでは出さない**: チェックはルビータブの実行では切り、違反を聞いても日本語モードでなければ何もしない。

**新しいチェックの足し方**（表の 1 行・文・テスト）:

1. VM: `checks.js` の `CHECKS` に 1 行（`id`・`message`・opcode ごとの `facts`・`judge`）を足し、
   `test/unit/smalruby_runtime_checks.js` に判定のテストを足す。
2. GUI: `dncl-runtime-warnings.js` の `messages` に文を、`DESCRIBERS[<message>]` に値の組み立て（添字なら `shownIndex` で直す）を足す。
3. 文を `en.js` / `ja.js` / `ja-Hira.js` の 3 つに入れる（id は `gui.dnclRuntimeWarning.<message>`）。
4. `test/unit/lib/dncl/dncl-runtime-warnings.test.js` に文のテストを足し、下の表と
   [`docs/smalruby-dncl-spec.ja.md`](../smalruby-dncl-spec.ja.md) の「実行時の警告」、
   [`docs/smalruby-language-spec.ja.md`](../smalruby-language-spec.ja.md)（と英語版）の「Ruby との違い（注意）」に足す。

## 実行時の境界チェック（VM 側）

日本語モードで実行しているあいだだけ、黙って結果がずれるブロックを見張る。upstream の VM のファイルは変えず、
`runtime._primitives` の関数を包む（コンソール拡張が「聞いて待つ」を使うのと同じやり方）。

| ファイル | 役割 |
|---|---|
| `packages/scratch-vm/src/smalruby/runtime-checks/checks.js` | **チェックの表**。1 行 = 1 つのチェック（`id`・文の型の id `message`・見張るブロックの opcode ごとの `facts`・違反の判定の純粋関数 `judge`） |
| `packages/scratch-vm/src/smalruby/runtime-checks/index.js` | 包む部品 `RuntimeChecks`。`RuntimeChecks.of(runtime)` で 1 つを取り、`setEnabled(true / false)` で入り切りする。`setMute` で、拡張機能が注意を出さない場面を決める。違反はイベントで知らせる |
| `packages/scratch-vm/src/smalruby/runtime-checks/block-id.js` | 動いているブロックの id を探す `findBlockId` と、そのブロックのコメントに変換の目印（`@ruby:rand:n` など）があるかを見る `blockHasMarker` |

- **入り切り**: 切れているときは元の関数のまま（Ruby モード・ブロックだけの作品の動きと速さは変わらない）。
  入り切りのたびに、ブロックが覚えている関数を捨てる（`blocks.resetCache()`）。
- **流れ**: ブロックが動く前に `facts`（例: 削除する前の要素数）を読み、元の処理を動かしてから `judge(facts, 結果)` で判定する。
  動いたあとでないと分からないもの（`【整数を入力】` に入れた答え）は、opcode の値を `{before, after}` にし、
  `after(結果, runtime)` で読んで `facts` に足す。ブロックが Promise を返すとき（入力を待つ）は、待つ前のブロックの id と
  スプライトを覚えておき、そこに知らせる（ブロックの部品 `util` は待つあいだにほかのブロックのものになるため）。
  ブロックの動きは変えない（範囲の外は、いままでどおり空の値・何もしない）。
- **イベント** `SMALRUBY_RUNTIME_CHECK_VIOLATION`（`RuntimeChecks.RUNTIME_CHECK_VIOLATION`）:
  `{checkId, message, opcode, blockId, targetId, values, stopped}`。`stopped` は、ここで止めるか（下の `setStopOn`）。`blockId` は、値のブロック（「〜番目」など）でもそのブロックの id
  （見つからないときは、それを含む文のブロックの id）。
  `values.index` はブロックが受け取った **VM の添字（1 から始まる）** のまま。添字の始まりが 0 の設定では、
  `L[i]` は `i + 1` のブロックになるので、人に見せるときは GUI が添字の始まりに合わせて直す。
  イベントの受け手が例外を投げても、ブロックの実行は止めない（警告をログに出すだけ）。
- **注意を出さない場面**（`setMute(持ち主, (checkId, items) => 真偽)`）: まちがいではないと拡張機能が分かっている違反は、イベントを出さない。
  いまは甲子園だけが使う。練習ゲームで自分の AI がゴールしたあと・時間切れのあとは、甲子園の命令が書きこんだリスト
  （最短経路・範囲内の地形・アイテム）の C1 を出さない。「ずっと」の AI は終わったあとも `最短経路[1]` を読み続けるが、
  ゴールに着くと最短経路は今いるマスの 1 個だけになるので、うまくいったのにまちがえたように見えるため。
  対戦中の C1、生徒が自分で作ったリスト（命令が書きこんだリストを空にして作り直したものも）・文字列の C1、ほかのチェックは、
  終わったあとも出す。次のゲームが始まれば、また出る。
- **止める**（`setStopOn(チェックの id の配列)`）: 渡したチェックの違反では、知らせたあと `runtime.stopAll()` で全部止める。
  値のブロックで見つけたときも、それを使う文は動かない（終わらない Promise を返して、続きのブロックへ値を渡さない）。同じブロックの
  ほかの違反は知らせない。`setMute` で出さない違反では止めない。切る（`disable`）と忘れる。既定では何も止めない。
- **新しいチェックの足し方**: 表に 1 行（`facts` と `judge`）を足し、`test/unit/smalruby_runtime_checks.js` に判定のテストを足す。

| id | チェック | 見張るブロック | `values` |
|---|---|---|---|
| C1 | 添字の範囲の外（読む・置きかえる・削除する・挿入する） | `operator_letter_of`・`data_itemoflist`・`data_replaceitemoflist`・`data_deleteoflist`・`data_insertatlist` | `kind`（`string` / `list`）・`operation`（`read` / `replace` / `delete` / `insert`）・`index`・`length`・`name`（配列のとき） |
| C2 | 添字が整数でない（`A[1.5]`・`A["x"]`）。ブロックは小さいほうの整数に切り捨て、数として読めない文字は 0 として読む。切り捨てた添字が範囲の外かどうかは C1 | C1 と同じ 5 つ | C1 と同じ `kind`・`operation`・`index`・`name` と、ブロックが使った添字 `used`（VM の添字） |
| C8 | 配列の要素数の上限（Scratch のリストは 200,000 個まで）。「追加する」は何もしない。「挿入する」は最後の要素を消して入れる（上限の次の添字なら入れない） | `data_addtolist`・`data_insertatlist` | `operation`（`add` / `insert`）・`length`・`limit`・`name`・`index` と `dropped`（`last` / `item`。挿入のとき） |
| C3 | 0 で割る（`/`・`÷`・`％`）。ブロックは Infinity・NaN で続ける。割る数が数として読めない文字（0 として読む）のときは C4 も知らせる | `operator_divide`・`operator_mod`（`÷` は「切り下げ」の中の `operator_divide`） | `operation`（`divide` / `mod`）・`left`・`right`・`result`（文字にした結果） |
| C4 | 数として読めない文字で計算する（`"abc" - 1`、入力した文字）。ブロックは 0 として計算する。数の文字（`"12"`・`" 1.5 "`）・数・true / false は知らせない。空の文字・全角の数字は知らせる | `operator_add`・`operator_subtract`・`operator_multiply`・`operator_divide`・`operator_mod` | `operation`・`left`・`right`・`notNumber`（`left` / `right` の配列）・`result` |
| C5 | 数として読めない文字を整数にする。`整数(x)`（`.to_i`）と `切り捨て(x)` は「切り下げ」のブロックで、文字全体が数でないと 0（Ruby の `"12abc".to_i` は 12）。`【整数を入力】` は先頭の数字を読む（全角も）ので、先頭に数字が無いときだけ | `operator_mathop`（`floor`）・`smalrubyConsole_inputInteger` | `source`（`to_i` / `floor` / `input`。`to_i` はコメントの `@ruby:method:to_i` で見分ける）・`value`・`result` |
| C6 | 負の数の平方根。ブロックは NaN で続ける | `operator_mathop`（`sqrt`） | `value`・`result` |
| C7 | `乱数(n)` の n が 1 より小さい。ブロック「0 から (n - 1) までの乱数」は 0 以下の数を出す（Ruby の `rand(0)` は小数、`rand(-5)` は 0〜4）。`乱数(n)` から来たブロック（コメントの `@ruby:rand:n`）だけ。目印は「0 から負の数まで」のときだけ探す | `operator_random` | `n`・`to`（ブロックが使った終わり） |

GUI の文（`gui.dnclRuntimeWarning.*`）:

| id | 文の id | 例（`ja`） |
|---|---|---|
| C1 | `indexOutOfRange` | `言う内容[-1]: 添字 -1 は範囲の外です。言う内容 は 3 文字なので、添字は 0 から 2 までです。空の文字として続けます。`（置きかえる・削除する・挿入するは「何もせずに続けます。」、配列は「A は要素が 3 個なので」） |
| C2 | `indexNotInteger` | `A[1.5]: 添字 1.5 は整数ではありません。小数点より下を切り捨てて、添字 1 として続けます。`（数として読めない文字は「`A["x"]: 添字 "x" は数ではありません。0 として読み、…`」。文字の添字は引用符を付けて出す） |
| C8 | `listLimit` | `A: 配列の要素は 200000 個までです。A はもう 200000 個なので、追加せずに続けます。`（挿入は「挿入して、最後の要素を消して続けます。」か「挿入せずに続けます。」） |
| C3 | `divisionByZero` | `7 / 0: 0 で割ることはできません。結果を Infinity として続けます。`（`％` は「0 で割った余りは求められません。」） |
| C4 | `textInCalculation` | `"残り5" - 1: "残り5" は数ではありません。0 として計算して続けます。`（両方なら「`"x" と "" は`」） |
| C5 | `textToInteger` | `整数("12abc"): "12abc" は数ではありません。0 として続けます。`（入力は「`【整数を入力】: 入力された "abc" は整数として読めません。0 として続けます。`」） |
| C6 | `sqrtOfNegative` | `平方根(-4): 負の数 -4 の平方根は求められません。NaN として続けます。` |
| C7 | `randomBelowOne` | `乱数(0): 乱数(n) の n は 1 以上にします。n が 0 なので、0 から -1 までの乱数として続けます。` |

計算の警告（C3〜C7）は名前ではなく、式を値で書いて出す（`described.expression`。数として読めない文字は引用符を付ける。ブロックに書いた数・変数の数は文字 `"7"` として届くが、数として読めるので `7` と出す）。行番号でどの行かが分かり、値で何が入ったかが分かる。
`÷` は「切り下げ」の中の割り算のブロックなので、`/` で出す。
C4 の文は、エディタの静かな警告（`dncl-string-arithmetic-hint.js`。文字列のリテラルと `-` などの並び）と食い違わない:
エディタは書き方から「左から順に計算される」ことを、実行時は実際に数として読めなかった値を知らせる。

添字の始まりが 0 のプログラム（既定）では、変換が添字に 1 を足すブロック（`@ruby:array:index`）を挟む。
そのため `A["x"]` の文字は、添字のブロックではなくその「+」のブロックに届き、VM は C4 として知らせる。
GUI は、注釈 `@ruby:array:index` の付いた「+」が添字のブロック（配列の読み出し・置きかえ・削除・挿入、文字の位置）の添字に入っているときは、
C2 の文（`A["x"]: 添字 "x" は数ではありません。0 として読み、添字 0 として続けます。`）にする
（`indexedByAddBlock`。注釈はターゲットのコメントから読む。生徒が自分の「+」に付けたコメントでは読みかえない）。
VM の実行の仕組み（見張るブロックの包み方・入力の値の読み方）には手を入れず、GUI の文の作り方だけで C2 にしている。`A[1.5]` は 2.5 として添字のブロックに届くので、そのまま C2 で知らせる。
添字の始まりが 1 の設定では、文字のまま添字のブロックに届くので C2 で知らせる。
