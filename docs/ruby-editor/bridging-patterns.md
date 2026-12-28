# Ruby → Scratch 橋渡しパターン集

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能
> Scratch のブロックに無い Ruby の考え方（ローカル変数・戻り値・ハッシュ・class など）を、ブロックと注釈 `@ruby:*` でどう表し、どう Ruby に戻すかをまとめる。

変換器（Ruby → ブロック）と生成器（ブロック → Ruby）を直す人のための文書。ブロック ⇔ Ruby の変換器の設計の見直し（EPIC #1826）で、コードの中にしか無かった工夫を言葉にするために作った。

## この文書の役割（言語仕様との分担）

| 文書 | 書くこと | 読む人 |
|---|---|---|
| [`docs/smalruby-language-spec.ja.md`](../smalruby-language-spec.ja.md) | **何が書けるか**（使える構文・メソッド・書けないものの一覧） | 利用者・教材を作る人・AI の質問文 |
| この文書 | **どう橋渡しするか**（Ruby の考え方をどのブロック・名前・注釈で表し、どう戻すか、なぜそうしたか） | 変換器・生成器を直す人 |
| [`docs/ruby-editor/README.md`](README.md) | Ruby タブの機能・主要ファイル・設定 | 機能の全体を知りたい人 |

- 書ける・書けないが変わったら言語仕様を、表し方が変わったらこの文書を直す。両方変わることが多い。
- 日本語モード（DNCL）の表し方は [`docs/dncl/`](../dncl/) の担当。日本語 ⇔ Ruby の橋渡しは、あとで「[日本語モード側の橋渡し](#日本語モード側の橋渡し)」に足す。

## 設計の方針（Ruby の書き方を、Scratch のブロックで見せる）

スモウルビーの Ruby は、**極力 Scratch と互換にする**。学習者が「Ruby のこの書き方は、Scratch のブロックではこうなる」と
見くらべて、Ruby という言語の理解を深めるため。書き方を足す・直す・エラーにするかを決めるときは、次の順で考える。

1. **ブロックで見せられるか**: その Ruby の書き方の意味を、いまある Scratch のブロックで表せるなら、エラーにせずに変換する。
   同じ意味の書き方は、同じブロックにする（`"abc"[1]` と `@s[1]` は、どちらも「( ) の (2) 番目の文字」）。
2. **ブロックを読んで意味が分かるか**: 変換したブロックを見て、元の Ruby が何をするかを説明できる形にする。
   説明できないブロックの組み合わせになるなら、変換せずに、書ける形を伝えるエラーにする。
3. **元の Ruby に戻るか**: ブロックから Ruby に戻したとき、書いたとおりの Ruby になる（`_return_foo_` のような、
   学習者が書いていない名前を、戻した Ruby にもエラーの文にも出さない）。
4. **値の違いは許す。ただし黙らない**: 計算はブロック（scratch-vm）がするので、Ruby のインタプリタと値が少し違ってよい
   （範囲の外の添字が `nil` でなく空の値になる など）。違いは言語仕様の
   「[Ruby との違い（注意）](../smalruby-language-spec.ja.md#ruby-との違い注意)」の表に、ブロックの側の理由と一緒に書く。

- 値をインタプリタに合わせるためだけに、Scratch に無いブロックを足したり、ブロックの見た目を分かりにくくしたりしない。
- 案を人間に出すときは、案ごとに「どのブロックになるか」と「Ruby に戻したときの形」を添える。

## 全体の流れ

```
Ruby のコード
  │ prism（wasm）で構文木にする
  ▼
変換器 ruby-to-blocks-converter/   ← 構文木をたどり、ブロック・変数・コメント（注釈）を作る
  │ target-applier.js がスプライト（ステージ）へ書きこむ
  ▼
Scratch のブロック ＋ 変数・リスト ＋ コメント
  │
  ▼
生成器 ruby-generator/             ← ブロックと注釈を読んで Ruby に戻す
  │
  ▼
Ruby のコード
```

Scratch のブロックだけでは元の Ruby の形がわからないことがある（`a >= b` は `(a > b) または (a = b)` になる、など）。そのときは、作ったブロックに **注釈**（`@ruby:` で始まるコメント）を残し、生成器がそれを読んで元の形に戻す。

## 注釈 `@ruby:*` の共通の決まり

### 置き場所

| 置き場所 | 使う注釈 | 作り方 |
|---|---|---|
| ブロックのコメント（たたんだ状態） | ほとんどすべて | `_createComment(text, block.id)` |
| スプライト（ステージ）のコメント（どのブロックにも付かない） | `@ruby:class` / `@ruby:initialize` / `@ruby:module:<名前>` | `_createComment(text, null)` |

### 書き方

- 形は `@ruby:<種類>[:<値>...]`。値の区切りは `:`。
- 1 つのブロックに注釈が 2 つ以上あるときは `,` でつなぐ（例: `@ruby:lvar:a:1,@ruby:syntax:+=`）。
  - 例外: 明示の `return` だけは空白でつなぐ（`@ruby:syntax:return @ruby:return:foo`）。
  - `@ruby:list_ref` / `@ruby:block_param` は 1 行に 1 つ（`\n` でつなぐ）。
- 利用者のコメント（`# ...`）があるブロックでは、**利用者の文を先の行に、注釈をそのあとの行に**置く（`comment-handler.js` の `_mergeUserComment`）。たたんだコメントは 1 行目しか見えないので、利用者の文が見えるようにするため。
- 注釈だけのコメントはブロックのコメントのアイコンを出さない（`src/lib/scratch-blocks-comment-icon-patch.js`。空でない行がすべて `@ruby:` で始まるとき）。
- 生成器は `#` のコメントを書くとき `@ruby:` で始まる行を捨てる（`ruby-generator/scrub.js`）。

### 読み方（生成器）

ブロックの注釈を読むのは `src/lib/ruby-markers.js` の `rubyMarkersOf` だけ（生成器のほか、`module-sync.js` と、Ruby v1 に戻せるかを見る `settings-menu.jsx` / `mobile-drawer.jsx` も使う）。`@ruby:` で始まる行を注釈の行とし、行の中は `,` か空白のすぐあとに `@ruby:` が続くところで分ける。利用者のコメントがどこにあっても（前の行・行末・複数行）、注釈が先でも後でも同じ注釈の並びになる。

- 値の中の `,`（`@ruby:class:<=X,name=Cat`）は、すぐあとが `@ruby:` でなければ分けない。
- 値がプログラムの文字（`@ruby:syntax:case` の式、`@ruby:symbol` の名前、`@ruby:module_source` の module 名）の注釈は、行の終わりまでを値にする。`case "a @ruby:b"` の式の中の `@ruby:` で切らないため。ただし、変換器がそのあとに足す注釈（`,@ruby:method:puts`、`,@ruby:begin_loop_body`、ループの注釈）は分ける。
- 同じ種類の注釈が 2 つあるときは、あとのものを使う。変換器は利用者の文のあとに注釈を置くので、利用者が `@ruby:` で始まる行を書いても変換器の注釈が勝つ。

生成器のブロックごとの読み取りは、`scrub.js` が `Generator` に足す次のメソッドを使う。どれも `@ruby:comment_position:*`（利用者のコメントの位置）と `@ruby:number:*`（入力の文字が数だった印・P9）を除いた注釈を見るので、利用者がコメントを足しても「このブロックの注釈はこれだけ」が変わらない。

| メソッド | 返すもの |
|---|---|
| `getRubyMarkers(block)` | 注釈の配列 |
| `hasRubyMarker(block, '@ruby:method:clone')` | その注釈があるか |
| `findRubyMarker(block, '@ruby:syntax:case:')` / `rubyMarkerValue(block, '@ruby:symbol:')` | その形で始まる最初の注釈 / そのあとの値 |
| `getRubyMarkerText(block)` | 注釈を `,` でつないだ文字列（注釈の組み合わせ全体を正規表現で見る古い読み方のため） |

`getCommentText(block)` の文字列を `startsWith` / `===` / `split` で直接読まない。利用者の文が先に来ると注釈を見落とす。

### 注釈は「形が同じなら戻す」ための手がかり

注釈はブロックの意味を変えない。ブロックの上での動きは、ブロックそのものが決める。生成器は、ブロックが注釈を付けたときの形のままのときだけ注釈を使い、利用者がブロックを書きかえたら、ふつうのブロックとして Ruby にする。

- 例: `nil` を返すメソッドは、返す値を文字列 `""` のブロックにして `@ruby:nil` を付ける。生成器は値がまだ `""` のときだけ `nil` と書く（`data.js` の `data_setvariableto`）。
- 例: `a >= b` の 3 つのブロックには同じ `@ruby:operator:>=:<番号>` を付け、生成器は内側の 2 つが同じ番号の目印を返したときだけ `a >= b` と書く（`operators.js`）。

## 変換器が使う名前（予約された名前）

Scratch の変数・リストの名前で、Ruby の情報を持たせているもの。利用者がこの形の名前を自分で作ると、変換器がその意味に読むことがある。

| 名前（Scratch 上） | Ruby | 置き場所 | 決めているところ |
|---|---|---|---|
| `_<名前>_<番号>_`（例: `_a_1_`） | ローカル変数 `a` | スプライト（ステージ）の変数・リスト | `constants.js` の `LOCAL_VARIABLE_PATTERN`、`variable-utils.js` の `_lookupOrCreateVariableOrList` |
| `_return_<メソッド>_` | メソッドの戻り値 | スプライトの変数 | `my-blocks.js`、`expressions.js` の `visitReturnNode` |
| `_return_<メソッド>_<番号>_` | 同じ行の 2 回目より前の呼び出しの戻り値の控え（`<メソッド>_<番号>` というメソッドがある番号は使わない） | スプライトの変数 | `my-blocks.js` |
| `_ret<番号>`（Ruby では `@_ret1`） | メソッドブロック（`"ab".reverse` など）の戻り値の控え | スプライト（ステージ）の変数 | `return-value-temps.js` |
| `_hash_<名前>_keys_` / `_hash_<名前>_values_` | ハッシュ `@<名前>` のキーと値 | リスト 2 つ | `variable-utils.js` の `_hashKeysListName` / `_hashValuesListName` |
| `_<名前>_list_`（`_<名前>_list2_` ...）（Ruby では `@_a_list_`） | 同じ名前の変数のとなりにあるリスト `a` | リスト | 生成器 `variables.js` の `rubyBaseNameOfVariable`、変換器 `variable-utils.js` の `_listNameOfAlias` |
| `_symbols_`（ステージ） | 使われたシンボル | ステージのリスト | `variable-utils.js` の `_symbolToBlock` |
| `__lit_<番号>__1_` | 何もしないリテラルだけの行（`"Jimmy"`） | スプライトの変数・リスト | `finish.js` の `_convertBareLiteralToAssignment` |
| `_<引数>_<番号>_`（リスト） | 配列を受け取るメソッドの引数（`def goukei(data)` の `data`） | スプライトのリスト | `variable-utils.js` の `_listOfParameter`（P22） |
| `_super_<メソッド>_<番号>_` | `super` で呼ばれる、module 側の同じ名前のメソッド | 定義ブロック（手続き名） | `class-visitor.js` |
| `_<名前>`（`_1_文字えらぶ`・`_end`。1 けたの数字は `__1`） | 数字で始まる名前・予約語の名前の定義ブロック（「1 文字えらぶ」「end」） | 定義ブロック（Ruby のメソッド名だけ。ブロックの名前には `_` を付けない） | `src/lib/ruby-method-name.js`（P20） |
| `studuino`（ブロック付きの呼び出し） | Studuino モードのポートの設定（`studuino do ... end`） | 作品の `extensionStorage.smalrubotS1`（ブロックにしない） | `studuino-ruby/studuino-ruby.js`・`ruby-to-blocks-converter/studuino-mode.js`（P21） |

生成器だけが使う、出力の途中の目印もある（Ruby には残らない）。

| 目印 | 意味 | 決めているところ |
|---|---|---|
| `_bp_<番号>_` | ブロック引数の値ブロック。最後に `@ruby:block_param` の名前に置きかえる | `ruby-generator/smalruby-ruby.js` |
| `_rv_` / `_rv_truthy_` | 戻り値ブロック（`smalrubyRuby_returnValue`）。直前の行のメソッド呼び出しを埋めこむ | `ruby-generator/smalruby-ruby.js` |
| `@ruby:operator:>=:<番号>` などの文字列 | 2 つ以上のブロックで 1 つの演算子を表すとき、内側のブロックが外側へ返す目印 | `ruby-generator/operators.js` |

## パターン

各パターンは「Ruby で書きたいこと／Scratch での表し方／名前と注釈／往復の例／できないこと／テスト」の順に書く。往復の例は、いまのコードで Ruby → ブロック → Ruby を通したもの。

### P1. ローカル変数

**Ruby で書きたいこと**: `a = 1` のような、メソッドやブロックの中だけの変数。

**Scratch での表し方**: Scratch にローカル変数は無い。スプライトの変数を `_<名前>_<番号>_` の名前で作り、それを読み書きするブロックに `@ruby:lvar:<名前>:<番号>` を付ける。生成器は注釈から元の名前 `a` を戻す。

- **番号（スコープ番号）**: スクリプトの一番上と、その中のイベントのブロックは 1 を共有する。`def` はそれぞれ新しい番号になる。スクリプトの外側で使わない名前を、イベントごとに別のもの（文字列とリストなど）として使うときは、その名前を使うイベントごとに番号を分ける。番号は変換の前に分析の段（`analysis.js` の `locals.scopeIndexOfDef` / `scopeIndexOfUnit`）がコードの順に決め、変換はそれを読むだけ（`_scopeIndexOfDef`・`_localScopeIndex`）。順番は変換がブロックを作る順と同じにする: module のメソッドは module を書いた所ではなく、class が `include` した所（class の本体より前）で番号を取り、`def initialize` と `self` 以外を受け手にする `def` は番号を取らない。ほかのスプライトから読みこんだ module のメソッドは、この作品のコードの番号の後ろの番号になる。
- **メソッドの引数**: 番号を付けない。値は引数のブロック（`argument_reporter_string_number`）で読む。
- **変換のたびに作り直す**: スプライトにある `_x_1_` の形の変数は、変換の前に消してから作り直す（`target-applier.js`）。
- **生成器が名前だけで判断しない理由**: `_x_1_` は利用者が作った `@_x_1_` かもしれない。フィールドに名前しか残らないブロック（`reverse!` の受け手など）では、ほかのブロックに同じ `@ruby:lvar:x:1` があるときだけローカル変数とみなす（`variables.js` の `hasLocalVariableComment`）。
- **保存すると値の場所の注釈は外れる**: sb3 は入力の中の変数ブロック（`data_variable`）を値（primitive）として保存し、読み込むときに別の ID のブロックを作り直すので、`move(a)` の `a` に付けた `@ruby:lvar:a:1` は読み込み直すと無くなる（代入 `a = 1` は文のブロックなので注釈が残る）。生成器は、注釈の無い変数ブロックでも、名前が `_a_1_` で、ほかのブロックに `@ruby:lvar:a:1` があれば `a` を書く（`variables.js` の `localVariableNameOf`。フィールドに名前しか残らないブロックと同じ見方）。リストのブロック（`data_listcontents`。`say(a)` / `a.sort` / `a.each` の受け手）も値として保存されるので同じ見方をし、ローカルのハッシュ `h` のリスト `__hash_h_keys__1_` / `__hash_h_values__1_` は、`@ruby:lvar:h:1` があれば `h` を書く（`data-list.js` の `hashVariableOfListBlock`）。

**名前と注釈**: `LOCAL_VARIABLE_PATTERN = /^_(?![A-Z])[\p{L}_][\p{L}\p{N}_]*_\d+_$/u`（変換器 `constants.js` と生成器 `variables.js` の 2 か所）、`@ruby:lvar:<名前>:<番号>`、`+=` などは `@ruby:lvar:a:1,@ruby:syntax:+=`。

**往復の例**:

```ruby
def foo(n)
  a = n * 2
  a
end

when_flag_clicked do
  a = "x"
  say(foo(3))
end
```

- メソッドの中の `a` は `_a_2_`（`@ruby:lvar:a:2`）、イベントの中の `a` は `_a_1_`（`@ruby:lvar:a:1`）になり、別の変数として扱われる。Ruby に戻すと同じコードになる。

**注意**: ローカル変数の正体はスプライトの変数なので、別のスクリプトと値を分けているのは番号だけ。スクリプトの一番上で作ったローカル変数をイベントの中で読む形（`a = 1` のあとに `when_flag_clicked do say(a) end`）は、同じ `_a_1_` を読み、そのまま往復する。番号を同じにするか分けるかを変えるときは、この往復を壊さないこと。

**テスト**: `ruby-to-blocks-converter/local-variable-reuse.test.js`、`ruby-to-blocks-converter/variables/variables-scope.test.js`、`ruby-to-blocks-converter/variables/variables-array-local.test.js`、`ruby-roundtrip/literal-return-and-local-fields.test.js`、`ruby-generator/variables.test.js`。

### P2. メソッドの戻り値

**Ruby で書きたいこと**: 値を返すメソッドと、その値を使う呼び出し（`say(foo(3))`、`return n + 1`）。

**Scratch での表し方**: Scratch の「ブロックを作る」は値を返さない。戻り値はスプライトの変数 `_return_<メソッド>_` に入れて渡す。

- **定義側**: 最後の式は `_return_foo_ = <値>` のブロックになる（`@ruby:return:foo`）。明示の `return x` は `_return_foo_ = x`（`@ruby:syntax:return @ruby:return:foo`）と「このスクリプトを止める」（`@ruby:syntax:return`）の 2 つになり、定義の先頭に `_return_foo_ = ""`（`@ruby:return:foo:initialize`）が入る（前の呼び出しの値が残らないように）。
- **呼び出し側**: 値として使う呼び出しは、呼び出しのブロック（`procedures_call`）を文の前に置き、値の場所では変数 `_return_foo_` を読む。両方に `@ruby:return:foo` を付ける。
- **同じ行で 2 回以上呼ぶとき**（`foo(1) + foo(2)`）: 先の呼び出しの値はあとの呼び出しで上書きされるので、`_return_foo_1_ = _return_foo_` のブロックで控えておき、控えを読む。最後の 1 回より前の呼び出しは `@ruby:return:foo:<番号>` になる（呼び出しの数は、ほかのスプライトから include した module の中の分も足して数える。`_valueCallCount`）。番号は 1 から順に付けるが、`foo_1` というメソッドがあるときは、その戻り値の変数も `_return_foo_1_` で同じ変数になり値が上書きされるので、`foo_<番号>` というメソッド（include した module のものも）がある番号は飛ばす（`analyze-stage.js` の `_keptReturnValueNumber`）。注釈と変数の番号はいつも同じにする（保存して開き直したあと、生成器が変数の名前の番号から呼び出しを探すため）。
- **呼び出しのキャッシュ（生成器）**: 生成器は `@ruby:return:foo` の `procedures_call` を書くとき、出力せずに `Generator.returnCallCache_['foo']` へ `foo(3)` を入れる。あとで同じ注釈の変数ブロック（`data_variable`）を書くときにキャッシュから取り出し、変数の代わりに `foo(3)` を書く（`procedure.js` / `data.js`）。控えのブロック（`@ruby:return:foo:1`）と初期化のブロック（`:initialize`）は何も書かない。
- **保存すると変数ブロックの注釈は外れる**: sb3 は入力の中の変数ブロック（`data_variable`）をブロックにせず値（primitive）として保存し、読み込むときに別の ID のブロックを作り直す。そのため、値の場所の `_return_foo_` に付けた `@ruby:return:foo` は読み込み直すと無くなる（呼び出しのブロックの注釈は残る）。生成器は、注釈の無い変数ブロックでも、名前が `_return_foo_` ならキャッシュの `foo` を、`_return_foo_1_` なら `foo:1` を取り出して呼び出しを書く（`data.js` の `returnCallKeyOfVariable`）。名前は Ruby の名前ではなく変数そのものの名前で見る（Ruby の名前は、ステージでは `$_return_foo_`、`even?` のような `?` / `!` は `_` に置きかわって `@_return_even__` になり、キャッシュの名前と合わない）。値の場所の変数ブロックの注釈だけに頼る橋渡しは、保存と読み込みで壊れる。
- **実行時の警告の「そのときの値」**: `_return_foo_` と控えの `_return_foo_1_` は、値を入れるブロックの `@ruby:return:foo` を見て `foo` と出す（`ruby-runtime-warnings.js` の `methodOfReturnVariable`。`super` の戻り値は `super`）。注釈の形を変えたら、ここも直す。
- **戻り値に付けたメソッド**: メソッドは配列・ハッシュを返せないので、`foo[1]`・`foo.length`・`foo.include?("b")`・`foo.empty?` は文字列のブロックにする（`variable-hash-ops.js` の `isKnownStringReceiver`）。配列・ハッシュだけのメソッド・`!` の付くメソッド・`foo[:a]`・`foo[1] = "x"` は、変換の前にエラー `returnValue` にする（`form-without-block-errors.js` の `rejectCallOnReturnValue`）。リストのブロックにすると、`_return_foo_` という名前のリストができ、生徒の書いていない `@_return_foo_` がエラーや Ruby に出る。戻り値かどうかは変数の名前ではなく注釈 `@ruby:return:` で見分ける（`isReturnValueRead`。生徒が `@_return_foo_` と書いた変数は別のもの）。配列・ハッシュのメソッドのハンドラーを足すときは、`LIST_OR_HASH_METHODS` にも足す。
- **`return` があるか**: 定義の中に `return` が 1 つでもあるか（値の無い `return`、`do ... end` や `if` の中の `return` も数える）は、変換の前に分析の段（`procedures.definitions` の `hasReturn`）で `def` ごとに決める。変換の途中に、それまでに作ったブロックの注釈を文字列で探して決めてはいけない（`@ruby:return:foo` を部分一致で探すと、`return` のある `foo_bar` の後に書いた `foo` まで値を返すメソッドになり、初期化のブロックと変数 `_return_foo_` が増えていた）。
- **`nil` / シンボル / 引数なしの `return` / かっこ**: ブロックに無い値は文字列（入力の文字そのもの。文字列のブロックを別に作らない）にして、`,@ruby:nil` / `,@ruby:symbol:a` / `,@ruby:return-bare` / `,@ruby:return-paren` を `@ruby:return` に足す。

**往復の例**:

```ruby
def foo(n)
  return n + 1
end

when_flag_clicked do
  say(foo(1) + foo(2))
end
```

- ブロック: 定義に `_return_foo_ = ""`（`:initialize`）・`_return_foo_ = n + 1`・止める。呼び出し側は `foo(1)`（`@ruby:return:foo:1`）→ `_return_foo_1_ = _return_foo_`（控え）→ `foo(2)`（`@ruby:return:foo`）→ `say(_return_foo_1_ + _return_foo_)`。Ruby に戻すと同じコードになる。
- **`def` より前の呼び出し**（`@a = foo(3)` のあとに `def foo(n)`）: 分析の段が `def` を先に集める（`procedures.definitions`）。ほかのブロックにならない呼び出しで、同じ名前の `def` が 1 つだけ・引数が必須だけで数が合い・`super` を使わず・module の中でないとき、変換器はその表から手続きを先に用意して、呼び出しを My Block の呼び出しにする（`_declareProcedureDefinedLater`）。値として使ったときは値を返すものとして変換し、`def` まで来て値を返さないとわかったら、`def` が先のときと同じ「命令がまちがっています」にする。引数が真偽値かどうかも `def` で決まり、それより前の呼び出しを直す（自分を呼ぶ呼び出しと同じ）。Ruby に戻すと、生成器は `def` を先に書く。`move(10)` のように、ほかのブロックになる呼び出しは今までどおり（`def` のあとに書いた `move(10)` だけが My Block の呼び出し）。

**できないこと**（エラーになる形）:

- 2 つ以上の値を返す `return 1, 2`、配列・ハッシュ・`self` など、ブロックで値にできないものを返す `return [1]`。
- 同じ行で値を控えたあとに、メソッドがそのメソッド自身を呼ぶ形（`return fib(n - 1) + fib(n - 2)`）。中の呼び出しが控えを上書きするので、Ruby と同じ値にならない。
- 1 行の中で値として使う `super` が 2 つ以上ある形。
- `do ... end` などの中の、呼び出しの値から作った値だけの行（`bar + 1`・`bar[1]`・`"a".reverse.length`）。呼び出しのブロックと値のブロックの 2 つになり、値のほうを置く場所が無い。値だけの行（`@s[1]`）と同じ `valueAsStatement` のエラーにする（`ast-handlers/core.js` の `_isValueMadeFromCall`）。`bar`・`"a".reverse` だけの行は命令としてそのまま残る。

**テスト**: `ruby-to-blocks-converter/method-return/method-return1.test.js`〜`method-return5.test.js`、`ruby-generator/method-return.test.js`、`ruby-roundtrip/my_blocks.test.js`、`ruby-roundtrip/method-return-value-shapes.test.js`、`ruby-roundtrip/return-literal-no-orphan.test.js`、`ruby-roundtrip/return-value-used-twice.test.js`、`ruby-roundtrip/return-call-paren-list-and-self-line.test.js`、`ruby-roundtrip/call-before-def.test.js`、`ruby-roundtrip/method-return-from-analysis.test.js`、`ruby-roundtrip/return-value-kept-names.test.js`。

### P3. メソッドブロックの戻り値（文字列・配列・ハッシュのメソッド）

**Ruby で書きたいこと**: `"abc".reverse.upcase`、`@a.sort` のような、Scratch に無い文字列・配列・ハッシュのメソッド。

**Scratch での表し方**: Smalruby Ruby 拡張のメソッドブロック（`smalrubyRuby_stringMethod` / `smalrubyRuby_arrayMethod` / `smalrubyRuby_hashMethod`）を文として前に置き、値の場所には「戻り値」ブロック（`smalrubyRuby_returnValue`）を置く。戻り値ブロックは、最後に動いたメソッドブロックの値を返す。

- 生成器は戻り値ブロックを `_rv_` と書き、最後に直前の行のメソッド呼び出しを `_rv_` の場所へ埋めこむ（`ruby-generator/smalruby-ruby.js` の後処理）。
- 1 つの文の中で 2 つ以上の値を使うとき（`("ab" * 3).length + "cd".reverse.length`）は「最後に動いた」が正しくないので、それぞれの値をスプライトの変数 `@_ret1` / `@_ret2` に控える（`return-value-temps.js`）。コードで使っている `@_retN` の番号は飛ばす。

**往復の例**:

```ruby
say("abc".reverse.upcase)
```

- 同じコードに戻る。

```ruby
say(("ab" * 3).length + "cd".reverse.length)
```

- Ruby に戻すと次の形になる（往復で形が変わる）。

```ruby
@_ret1 = "ab" * 3
@_ret2 = "cd".reverse
say(@_ret1.length + @_ret2.length)
```

**split**: `"8:9".split(":")` は文字列のメソッド `split`（区切りは 1 つ。`split` だけはエラー）。値は項目を空白でつないだ文字列（配列のメソッドが読む形）で、VM は分けた項目をスレッドにも控える。分けたものの `[n]`（`"10:3".split(":")[0]`）は、文字の添字（`operator_letter_of`）ではなく配列のメソッド `[]` にする（受け手が `split` の戻り値ブロックのときだけ。`returnValueSources` で見分ける）。VM の `[]` は控えた項目の n 番目を返すので、項目に空白があっても 1 つの項目のまま。生成器は `受け手[n]` と書き、後処理はメソッドのあとの `[n]` も 1 つの呼び出しとして埋めこむので、`koshien.goal.split(":")[0].to_i` は書いたとおりに戻る。

**できないこと**: 配列 `[...]` やハッシュ `{...}` に直接メソッドを使う形（`[1, 2].first`、`{a: 1}.keys`）はエラー。先に変数に入れる。`@b = "8:9".split(":")` は項目を空白でつないだ文字列の変数になり、リストにはならない。

**配列を返すメソッドの結果に、さらにメソッドを使う形**（`@a.sort.length`）: 配列の戻り値（`sort`・`reverse`・`keys`・`values`・`lines`）は、ブロックでは項目を空白でつないだ 1 つの文字列（`"3 8"`）になる。文字列のブロックをつなぐと、個数が文字数になるなど、何も知らせずに Ruby とちがう値になる。変換器は `_isArrayReturnValue` で見分け、次のようにする（`rejectCallOnArrayResult`）。

- 使える: `first`・`last`・`max`・`min`・`sort`・`reverse`・`join`・`each do |x|`・`empty?`。`reverse` は配列の `reverse` のブロックにする（文字列の `reverse` にすると `30` が `03` になる）。
- エラーにして代わりの書き方を伝える: `length`・`[ ]`・`include?`、文字列・数のメソッド、`keys`・`values`（P17 の表）。前に作った作品のブロックはそのまま動く（値も前のまま）が、Ruby タブで変換し直すとこのエラーになる。
- 比べる・計算する（`==`・`!=`・`<`・`>`・`<=`・`>=`・`+`・`-`・`*`・`/`・`%`、`@b += @a.sort`、`case` / `when` の値）のもエラーにする（`rejectArrayResultInOperator`・`rejectArrayResultInOpAssign`・`rejectArrayResultInCase`）。`@a.sort` は `"1 2 3"`、`@a` をまるごと読む値は `"123"` なので、並んでいても `@a.sort == @a` が偽になり、`+`・`*` は `0` になるため。`[10, 20]` のように空白でつながって正しく比べられる値のときも、変換するときには値が分からないので、同じエラーにする。`"a" + @a.sort`（Ruby でもエラー）には `@a.sort.join(",")` を伝える。
- `keys`・`values` の文字列は、項目が全部 1 文字だと空白なしの `"ba"` になり、項目に分けられない（リストの中身を読むブロックと同じ）。VM は戻り値の横に項目も覚え（`_smalrubyReturnItems`）、すぐ次の配列のメソッドと `each` がそれを使う。`say(@h.keys)` は `ba` のまま。
- 例に `@b.length`・`@b.include?(1)` を出すのは、`@b` が配列のときだけ（`isListInBlocks`）。`@b = @a.sort` の `@b` には文字列が入り、`@b.length` がまた文字数になるので、`@b.sort.length` には `each` を勧める。
- 残っているずれ: `split` の戻り値は、ここでは見分けない（`_isArrayReturnValue` に入れていない）。`[n]` は上の決まりで項目になるが、`"8:9".split(":").length` は文字数になる。空白の入った項目（`"p q"`）は、`sort`・`reverse`・`lines` の戻り値の文字列を分けるときに 2 つになる（`@a.sort.first` が `"p"`）。メソッドが `return "8:9".split(":")` や `return @a.sort` で返した値も文字列なので、戻り値に付けた `bar[1]` は項目ではなく文字、`bar.length` は文字数になる（P2 の「戻り値に付けたメソッド」）。`@b = @a.sort` は変数に文字列が入るので、`@b.length` は文字数になり、`@b == @a` は 1 文字の項目だけだと偽になる。変数だけを読んで配列か文字列か決められない `a.reverse.length`（`a` が引数など）は、文字列として扱う。

**テスト**: `ruby-to-blocks-converter/interpolation-and-split.test.js`、`ruby-to-blocks-converter/call-on-array-result.test.js`、`ruby-to-blocks-converter/smalruby-ruby.test.js`、`ruby-generator/smalruby-ruby.test.js`、`ruby-roundtrip/smalruby-ruby.test.js`、`ruby-roundtrip/return-value-used-twice.test.js`。

### P4. 配列とリスト

**Ruby で書きたいこと**: `@a = [1, 2, 3]`、`@a.push(4)`、`@a[0]`、`@a.length`。

**Scratch での表し方**: 配列はリスト。名前は `@` / `$` を取ったもの（`@a` → リスト `a`、ローカル変数は `_a_1_`）。

- **配列リテラルの代入**: 「すべて削除」（`@ruby:array:literal:<個数>`）と「追加する」を要素の数だけ（`@ruby:array:literal:element`）。生成器は `@ruby:array:literal:<個数>` から先の個数の「追加する」をまとめて `@a = [1, 2, 3]` に戻す。
- **添字**: Ruby は 0 から、Scratch は 1 から数える。`@a[i]` は「`i + 1` 番目」にし、足し算に `@ruby:array:index` を付ける。生成器は `+ 1` を消して `@a[i]` に戻す。文字の位置（`"abc"[i]`）も同じ。
- **添字が `x - 1` のとき**: ブロックで作った「(k) 番目」は、生成器が `@a[@k - 1]` と書く。変換器はこの形（引く数が整数の `1`、引かれる側が数でないブロック、`@ruby:` の注釈の無い引き算）を「`k` 番目」に戻し、`+ 1` も注釈も付けない（`variable-hash-ops.js` の `indexCountedFromOne`。`adjustIndex` が呼ぶので、`[]`・`[]=`・`insert`・`delete_at`・文字の位置 `"abc"[k - 1]` のどれにも効く）。これが無いと「((k - 1) + 1) 番目」になり、ブロックが読みにくくなっていた。ローカル変数・メソッドの引数・`rand(1..@n) - 1`・入れ子（`@a[@b[@k - 1] - 1]`）も同じ。`3 - 1` は戻さない（「3 番目」にすると生成器が `@a[2]` と書き、Ruby の文字が変わる）。`@k - 1.0`・`@k - 2` も今までどおり「`+ 1` 番目」。`@a.delete_at(@a.length - 1)` も戻さない（「（a の長さ）番目を削除する」は生成器が `delete_at(-1)` と書くので、Ruby の文字が変わる。`@a[@a.length - 1]` は「（a の長さ）番目」に戻す）。`@a.index(x)` は `@ruby:array:index` の付いた引き算なので戻さず、`@a[@a.index(x) - 1]` は外側の `- 1` だけを戻す。
- **「(リスト) の中の (x) の場所」**: ブロックは 1 から数え、見つからないと 0 を返す。Ruby の `index` は 0 から数え、見つからないと `nil` を返す。Ruby で書いた `@a.index(x)` は「(（a の中の x の場所）- 1)」にし、引き算に `@ruby:array:index` を付ける（生成器は `@a.index(x)` に戻す）。ブロックで作った「(x) の場所」だけのものは、生成器が `(@a.index(x) || -1) + 1` と書く（ブロックと同じ値）。変換器は `@a.index(x) || -1` を「（x の場所）- 1」（`@ruby:array:index:or`。見つからないときはどちらも -1）にし、それに `+ 1`（整数の `1`）を足した形を「(x) の場所」に戻す（`operators-math.js` の `isListIndexBlock`、`control-flow.js` の `_visitListIndexOr`）。ほかのリストの添字に使うと `@b[(@a.index(x) || -1) + 1 - 1]` になる（`+ 1 - 1` を消して `@b[@a.index(x) || -1]` と書くと、ブロックに戻したときに「(x) の場所」のままにならないので消さない）。見つからないときは、Scratch の「0 番目」は空だが、Ruby は `@b[-1]` で最後の項目になり、値が合わない（添字の式が 0 になるとき（`@b[@k - 1]` で `@k` が 0）と同じ）。Ruby v1（`list("$a").index(x)`）は今までどおり。
- **`delete_at(-1)`**: 「（リストの長さ）番目を削除する」にし、`@ruby:array:delete_at:last` を付ける。添字が「リストの長さ」なので、ブロックとして動かしても最後の項目が消える。生成器は、添字が同じリストの長さのブロックなら注釈が無くても `delete_at(-1)` と書く。注釈があって添字が `1` のもの（前の変換器が作った形）も `delete_at(-1)` と書く。利用者が添字をほかの数に書きかえたら、ふつうの `delete_at` として書く。Ruby v1（`list("$a").delete_at(-1)`）も同じで、v1 の `list("$a").delete_at(list("$a").length)` も `delete_at(-1)` に戻る（意味は同じ）。
- **変数とリストが同じ名前のとき**: Scratch では変数 `a` とリスト `a` を同時に持てるが、Ruby の `@a` は 1 つ。生成器はリストの方を `@_a_list_`（それも使われていれば `@_a_list2_` ...）と書き、変換器は `@_a_list_` をリスト `a` に読む（`_listNameOfAlias`）。
- **ブロック付きのメソッド**（`@a.each do |x|`）: `smalrubyRuby_arrayMethodWithBlock`。リストの ID と名前を隠しフィールド `LIST_ID` / `LIST_NAME` に持たせる（→ P13）。

**往復の例**:

```ruby
@a = [1, 2, 3]
@a.push(4)
say(@a[0])
say(@a.length)
```

- 同じコードに戻る。

```ruby
@a = 1
@_a_list_ = [1]
say(@a)
say(@_a_list_[0])
```

- スプライトには変数 `a` とリスト `a` ができ、同じコードに戻る。

```ruby
@a = [1, 2, 3]
@a.delete_at(-1)
```

- 「a の（a の長さ）番目を削除する」になり、動かすと `a` は `1, 2` になる。同じコードに戻る。

**できないこと**: 1 つの名前を変数とリストの両方に使う形（`@a = 0` と `@a.push(1)`）はエラー（`variableAndListSameName`）。配列リテラルに直接メソッドを使う形もエラー（`arrayLiteralReceiver`）。要素は数・文字列・値のブロック（`@x`、`1 + 2`、`true` など）だけで、ほかの要素（代入などの命令 `[(@a = 1)]`、シンボル・`nil`・配列・ハッシュ・`self`、値を返すメソッドの呼び出し `[foo(1)]`）はその行の「命令がまちがっています」のエラー（`wrongInstruction`）。リストに入れられないので、黙って `0` にしない。保存済みのプロジェクトの前の形（添字 `1` に `@ruby:array:delete_at:last`）は、読みこんでもブロックは直らず、動かすと 1 番目の項目が消える（Ruby に戻すと `delete_at(-1)` なので、Ruby とブロックの動きが合わない）。Ruby タブで変換し直すと「（リストの長さ）番目」になる。`-1` 以外の負の添字（`@a[-1]`、`@a.delete_at(-2)`）は「`-1 + 1` 番目」のように数えるので、往復はするが、ブロックとして動かすと Ruby と同じ項目にならない。配列にブロックの無いメソッド（値を指定して消す `@a.delete(1)`、文字列の `upcase`・`downcase`・`lines`・`gsub` と `!` の付く形、数の `to_i`・`round`・`abs`・`floor`・`ceil`、ハッシュの `keys`・`values`）もエラー（`variable-hash-ops.js` の `rejectArrayReceiver`）。文は「スモウルビーでは使えません」と代わりの書き方（`arrayDelete`・`arrayValue`・`arrayKeys`。P17 の「Ruby では正しいがブロックの無い書き方」）。文字列・数・ハッシュのブロックになって、何も知らせずに、配列が変わらない・ちがう値になるため。止めるのは、配列とはっきり分かるとき（配列リテラルを入れている・配列を渡される引数・作品のリストに項目か、項目を入れるブロックがある）だけ。変換器は、だれも入れていない `$s` の `$s.length` でもリストを作るので、リストがあるだけでは配列としない。ブロックで作った「String (リスト) . upcase」も Ruby では `@a.upcase` になるので、ブロックに戻すとエラーになる。

**テスト**: `ruby-to-blocks-converter/literal-element-not-a-value.test.js`、`ruby-to-blocks-converter/variables/variables-array-global.test.js`、`variables-array-local.test.js`、`ruby-roundtrip/variables-v2-array.test.js`、`ruby-roundtrip/variables-v2-methods-without-block.test.js`、`ruby-roundtrip/list-index-parens.test.js`、`ruby-roundtrip/list-as-argument.test.js`、`ruby-roundtrip/variable-and-list-same-name.test.js`、`ruby-roundtrip/variable-or-list-kind.test.js`、`ruby-roundtrip/string-letter-index.test.js`、`ruby-roundtrip/list-index-minus-one-table.test.js`、`ruby-roundtrip/list-item-number-table.test.js`、`ruby-roundtrip/list-delete-at-last-vm.test.js`、`ruby-generator/data.test.js`。

### P5. ハッシュ

**Ruby で書きたいこと**: `@h = {a: 1, "b" => 2}`、`@h[:c] = 3`、`@h[:a]`、`@h.length`、`@h.key?(:a)`、`@h.each do |k, v|`。

**Scratch での表し方**: Scratch にハッシュは無い。キーのリスト `_hash_h_keys_` と値のリスト `_hash_h_values_` の 2 つで表す。同じ位置のキーと値が 1 組。シンボルのキーは文字列 `:a`、文字列のキーはそのまま入れる。

| Ruby | ブロック | 注釈 |
|---|---|---|
| `@h = {a: 1}` | キーと値のリストをすべて削除し、組ごとに追加 | `@ruby:hash:literal:<組の数>`（キーの削除）、`@ruby:hash:literal:values`、`@ruby:hash:literal:key:sym` / `key:str`、`@ruby:hash:literal:value` |
| `@h[:a]` | 値のリストの「（キーのリストの中の `:a` の位置）番目」 | `@ruby:hash:get:sym` / `get:str` |
| `@h[:c] = 3` | 値を追加し、値とキーの古い組を削除し、キーを追加（この順） | `@ruby:hash:set:sym` / `set:str`（値の追加）、`@ruby:hash:set:delete:value`、`@ruby:hash:set:delete:key`、`@ruby:hash:set:push:key` |
| `@h.length` | キーのリストの長さ | `@ruby:hash:length` |
| `@h.key?(:a)` | キーのリストに `:a` があるか | `@ruby:hash:key?:sym` / `key?:str` / `key?` |
| `@h.each do |k, v|` | `smalrubyRuby_hashMethodWithBlock` | `@ruby:list_ref:KEYS:...` / `VALUES:...`、`@ruby:block_param` |

代入（`@h[:a] = 値`）は、**値を先に追加してから**古い組を削除する。右の式が同じハッシュを読む形（`@h[:a] = @h[:a] + 1`、`@h[:a] = @h.length`）で、右を計算するときに古い組がまだ残っているようにするため。新しい値は値のリストの最後に入るので、古い組の位置は変わらない。キーが無いときは削除が 0 番目になり、何も消えない。どのキーでも、右の式がハッシュを読まなくても、同じ形にする。

前の変換器は、古い組を削除してから追加していた（1 つ目が値の削除で `@ruby:hash:set:sym` / `set:str`、4 つ目が値の追加で `@ruby:hash:set:push:value`）。保存済みの作品にはこの形が残っているので、生成器（`data_deleteoflist`）と実行時の警告（`isSymbolKeyOfSet`）は両方の形を読む。前の形は動かすと右の式で古い値を読めないままで、Ruby タブで変換し直すといまの形になる。

キーの書き出しは、Ruby が引用符なしで書けない記号だけを引用符で囲む（`@h[:"a b"]`、`{"a-b": 1}`）。`:ok?`・`:名前`・`:+`・`:a=` は囲まないが、リテラルの `{"a=": 1}`・`{"+": 1}` は囲む（`{a=: 1}` は Ruby ではない）。生成器の `symbolToCode`（`:x`）と `symbolKeyToCode`（`x:`）が決め、実行時の警告の文も同じものを使う。文字列のキーは `quote_` で書く（`"` と `\` をエスケープする）。

ローカル変数のハッシュは注釈の前に `@ruby:lvar:<名前>:<番号>,` が付く。使われないハッシュの変数（`h`）は最後に消す（`_dropUnusedHashVariables`）。

**往復の例**:

```ruby
@h = {a: 1, "b" => 2}
@h[:c] = 3
say(@h[:a])
say(@h.length)
```

- 同じコードに戻る。

**できないこと**（エラーになる形）: キーがシンボルでも文字列でもない（`hashKeyNotSupported`）、値がハッシュ・配列・`nil`（`@h = {a: {b: 1}}`、`hashValueNotSupported`）、ハッシュのリテラルに直接メソッドを使う（`{a: 1}.keys`、`hashLiteralReceiver`）。値が代入などの命令（`{a: (@a = 1)}`）や値を返すメソッドの呼び出し（`{a: foo(1)}`）のときは、配列の要素と同じく「命令がまちがっています」のエラー（`wrongInstruction`）。`@h[:a] = (@a = 1)` のように、代入する値が命令やブロックにできない呼び出し（`@h[:a] = @x.bar`）のときも、キーのシンボルではなく、その行の「命令がまちがっています」のエラー。ハッシュにブロックの無いメソッドは、その行のエラーで止める。文は「スモウルビーでは使えません」と代わりの書き方（P17 の「Ruby では正しいがブロックの無い書き方」）。文字列や、ハッシュと同じ名前の空のリストのブロックになって、何も知らせずに何も起きないため。当てはまるのは `delete`・`clear`・`push`・`<<`・`insert`・`delete_at`・`index`・`include?`・`first`・`last`・`max`・`min`・`sort`・`join`・`reverse`・`upcase`・`downcase`・`lines`・`gsub` と `!` の付く形、数の `to_i`・`round`・`abs`・`floor`・`ceil`（`variable-hash-ops.js` の `rejectHashReceiver`）。計算や大小を比べる式（`@h + 1`・`@a > 1`）は、いまもエラーにならない。Ruby のハッシュにあるメソッド（`clear`・`first`・`sort` など）も、ブロックが無いので同じ。引数がシンボルでも、`.to_s` を勧める `symbolNeedsToS` にはしない（`@h.delete(:a.to_s)` も同じエラーになる）。変換器の知らないメソッドにシンボルを渡す形（`@h.fetch(:a)`）と、ハッシュだけにあるメソッドに文字列のキーを渡す形（`@h.fetch("a")`・`store`・`has_key?`・`member?`）も同じで、ハッシュの文にする（`rejectKeyGivenToHash`）。止めるのは、ハッシュとはっきり分かるときだけ。ハッシュをやめて文字列や配列を入れた名前にも、ハッシュのリストは作品に残るので、コードがほかの値も入れている名前、ブロック引数と同じ名前、作品に同じ名前の変数かリストがあってこのコードが何も入れていない名前は、エラーにしない。ただし、そのような名前にシンボルを渡す形（`$h.delete(:a)`。前に `$h` を変数として使い、いまはステージがハッシュを入れている）は、どちらにしてもエラーで、Ruby の文字列のメソッドはシンボルを受けないので、ハッシュの文で知らせる。`@h[@k]`・`@h[0]`・`@h[@k] = 2` のように、キーがシンボルでも文字列のリテラルでもない添字も、同じ条件でエラーにする（`hashKeyRead`・`hashKeyWrite`）（ハッシュと同じ名前の空のリストの添字になり、ハッシュの中身を見ないため）。`@h.key?(@k)` は変数のキーでも使える。`@h = {}` のようにハッシュのリテラルだけを入れる名前は、リストのメソッドや添字への代入（`@h.push(1)`・`@h[0] = 1`）があってもハッシュとして読む（`_kindOfRubyName`）。リストに数えると、前の行の正しい `@h[:a]` に `symbolNeedsToS` が出て、まちがいの行を指さないため。文字列の変数の `@s.delete(:a)` は `symbolNeedsToS`。

**テスト**: `ruby-to-blocks-converter/variables/variables-hash-global.test.js`、`ruby-roundtrip/variables-v2-hash.test.js`、`variables-v2-hash-methods.test.js`、`variables-v2-methods-without-block.test.js`、`variables-v2-hash-methods-vm.test.js`、`variables-v2-hash-unused-variable.test.js`、`containers/ruby-tab/runtime-stop-hash-key-vm.test.js`（実行をくり返してもコードが変わらない）。

### P6. class / module / initialize / super

**Ruby で書きたいこと**: スプライトを `class` で書く、`attr_accessor`、`def initialize` で変数の初期値を決める、`module` と `include` でメソッドを共有する、`super`。

**Scratch での表し方**:

- **class**: class そのものはブロックにならない。`class Cat < ::Smalruby3::Sprite` の情報は、スプライトのコメント `@ruby:class:<部分>,<部分>...` に残す。部分は次のとおり。
  - `<=<親クラス>`（`::` は `/` に、先頭の `::` は `//` にする。例: `<=//Smalruby3/Sprite`）
  - `name=<クラス名>`（`Sprite1` などのスプライト名の形でないとき。スプライトの名前もクラス名に変える）
  - `set_x 10` などで書いた属性の名前（`x` / `y` / `direction` / `visible` / `size` / `current_costume` / `rotation_style` / `costumes` / `sounds`、ステージは `current_backdrop` / `backdrops` / `sounds`）。値はスプライトそのものに入れ、注釈には「書いてあった」ことだけを残す。
  - `attr_accessor=hp+mp` / `attr_reader=...` / `attr_writer=...`
  - `include=<module 名>`（順に）
  - 何も無いときは `@ruby:class` だけ。
- **attr_accessor**: 生成器は注釈の名前を `_attrAccessorNames` に入れ、`@hp` を `hp`、`@hp = 1` を `self.hp = 1` と書く。
- **initialize**: 中の `@x = 10`（ステージは `$x`）は、ブロックではなく変数の初期値になる（`initialize-handler.js`）。引数と `super` はスプライトのコメント `@ruby:initialize:args=(a, b),super` / `super=(1, 2)` に残す。
  - attr_accessor（`attr_reader` / `attr_writer`）の変数は、initialize に書かなくても変数ができるので、生成器はふだん initialize に書かない。initialize で値を入れた attr_accessor の変数だけ、名前を `@ruby:initialize:attr=hp+mp` に残し、生成器はその変数を initialize に書く。
  - 注釈の部分は、かっこの外の `,` で区切って読む（`super=(foo(1)),attr=hp` の `super(foo(1))` もそのまま戻る）。
- **class の中の順**: 生成器は class の中を `set_xxx`・`def initialize`・`include`・`attr_accessor`・スクリプトの順に書く。変換器は書いた順を持たないので、ほかの順に書いたコード（`attr_accessor` を `def initialize` より先に書くなど）は、往復するとこの順になる。この順に書いたコードは同じコードに戻る。
- **module**: module のメソッドは、include したスプライトの定義ブロックとして作り、`@ruby:module_source:<module 名>` を付ける。生成器はこの注釈の定義ブロックを `module ... end` にまとめて書く。ほかのスプライトの同じ module は `module-sync.js` が同じ内容にそろえる（v2）。そろえるのは、編集した Ruby をブロックへ変える HOC（`ruby-to-blocks-converter-hoc.jsx`）が apply したあと。Ruby タブを離れるときだけでなく、保存・緑の旗など HOC を通る変換のどれでもそろう。module の前の `#` コメントは、スプライトのコメントに `\n@ruby:module:<module 名>` を付けて残す。
- **super**: スプライトのメソッドが module の同じ名前のメソッドを `super` で呼ぶとき、module 側の定義を `_super_<メソッド>_<番号>_` に名前を変えて作り、`@ruby:module_source:<module 名>:super_of:<元の名前>` を付ける。`super` はその定義の呼び出しブロックになり、`@ruby:super`（引数あり）か `@ruby:super:forwarding`（引数なし）を付ける。値として使う `super` は `,@ruby:return:<名前>` も付く（→ P2）。
- **Ruby v1 に戻せない**: `@ruby:class` / `@ruby:module_source` があるプロジェクトは、設定で Ruby v1 に切りかえられない（`settings-menu.jsx` / `mobile-drawer.jsx`）。

**往復の例**:

```ruby
module Walk
  def walk
    move(10)
  end
end

class Sprite1
  include Walk

  def walk
    super
    move(5)
  end
end
```

- スプライトのコメント `@ruby:class:include=Walk`、module 側の定義に `@ruby:module_source:Walk:super_of:walk`、`super` の呼び出しに `@ruby:super:forwarding`。Ruby に戻すと同じ形になる（class の最後に空行が 1 つ入る）。

```ruby
class Sprite1
  def initialize
    @hp = 3
  end

  when_flag_clicked do
    say(@hp)
  end
end
```

- 変数 `hp` の初期値が 3 になり、同じコードに戻る。

```ruby
class Sprite1
  def initialize
    @hp = 3
  end

  attr_accessor :hp

  when_flag_clicked do
    say(hp)
  end
end
```

- スプライトのコメントは `@ruby:class:attr_accessor=hp` と `@ruby:initialize:attr=hp`。変数 `hp` の初期値が 3 になり、同じコードに戻る。`attr_accessor :hp` を `def initialize` より先に書いても `@hp = 3` は残るが、戻すと上の順になる。

**できないこと**（エラーになる形）: class の中に直接書いた命令（`wrongInstructionInClass`）、ステージの class に別の親クラス（`invalidStageSuperclass`）、`initialize` の中の代入以外の文（`invalidInitializeBody`）、スプライトの `initialize` での `$x =`（`wrongVariableScopeInInitialize`）、入れ子の module、module の中の `def` 以外、`module_function`、`extend`、ステージでの module / include、Ruby v1 での class / module。

**テスト**: `ruby-to-blocks-converter/class.test.js`、`class-error-message.test.js`、`initialize-round-trip.test.js`、`module.test.js`、`super.test.js`、`ruby-generator/class.test.js`、`class-wrapper.test.js`、`code-finisher.test.js`、`module.test.js`、`file-output-patterns.test.js`。

### P7. シンボル

**Ruby で書きたいこと**: `say(:hello)`、`@s = :abc`、ハッシュのキー `:a`、メソッドの戻り値 `:a`。

**Scratch での表し方**: Scratch にシンボルは無い。

- `say(:hello)` のような引数は、文字列 `hello` にしてブロックに `@ruby:symbol:hello` を付ける。
- 値としてのシンボル（`@s = :abc`）は、ステージのリスト `_symbols_` の「`abc` の位置」ブロック（`data_itemnumoflist`）にし、`@ruby:symbol:abc` を付ける。変数がシンボルを持つときの読み出しは `_symbols_` の項目ブロックにして `@ruby:symbol:var` を付ける。
- `_symbols_` には、ブロックをプロジェクトに入れるとき（`target-applier.js` の `_applySymbolNames`）に、コードで使ったシンボルの名前（コロンなし）を足す。シンボルの値は名前の位置なので、もう有る名前は動かさず、後ろに足すだけにする（ほかのスプライトのブロックと、シンボルの入った変数が同じ位置を使う）。名前が無いと、どのシンボルも `0` になり、`@s = :a` のあとの `@s == :b` が真になる。
- 比べる式（`==`・`!=`）は、シンボルが左でも右でも「位置」ブロックを入力に入れる（`@s == :a`、`:a != @s`、`1 == :a`）。`case` の式と `when` の値（`case @s` の `when :a`）も同じ（`_comparisonOperand`・P12）。シンボルどうしは位置の数で比べる。相手が配列・`self` など入力に入れられない値なら、P17 の「スモウルビーでは使えません」（`self == :a` も、シンボルに `.to_s` を付ける案内にはしない）。
- 変数の `.to_s`（`@s.to_s`）は、コードがその変数にシンボルだけを入れるとき（`_readsSymbolOnlyVariable`）、`say(@s)` と同じ `@ruby:symbol:var` の項目ブロックを通して名前にする。シンボルを入れる行が `.to_s` より後ろにあってもよい。数や文字列も入る変数（`if` の片方で `@s = :a`、もう片方で `@s = 5`）は、変数の値をそのまま文字列にする。動くときのシンボルは数なので `5` と見分けられず、名前にすると `5` が空の文字になるため。変数に入れる値は、include したほかのスプライトの module のメソッドと、`attr_accessor :s` があるときの `self.s = 5` も数える（`_settingUsesOf`）。`attr_accessor` が無い `self.direction = 90` は動きのブロックなので、`@direction` には数えない。
- `class` の `def initialize` の 0 以上の整数（`@s = 0`・`@s = 2`）は、シンボルの数以下なら位置とみなし、「数も入る変数」に数えない。生成器は変数のいまの値（シンボルなら位置の数）を `def initialize` に書くので、数えると、Ruby タブを開き直して変換しただけで `@s.to_s` が名前から数に戻る。シンボルの数は、いまの `_symbols_` の名前と、コードが値として使うシンボルを合わせた数（`_numberOfSymbols`。ハッシュのキー・イベントの名前・`attr_accessor` の名前は数えない）。それより大きい数（`@s = 5`）・小数・負の数・文字列・`nil` は、これまでどおりシンボルではない値として数える。
- 実行時の警告の「そのときの値」（`ruby-runtime-warning-symbols.js`）は、`@ruby:symbol:<名前>` の「位置」ブロックをたどって、位置の数を `:abc` に戻す。シンボルの入れ方や注釈の形を変えたら、ここも直す。
- 生成器は、文字列がまだ注釈の名前のときだけ `:hello` に戻す。引用符が要る名前は `:"a b"` と書く（`symbolToCode`・P5）。

**往復の例**:

```ruby
say(:hello)
@s = :abc
say(@s)
```

- 同じコードに戻る。ステージにリスト `_symbols_` ができる。

**できないこと**（エラーになる形）: シンボルの計算（`:a + 1`、`symbolCannotArithmetic`）・大小を比べる（`:a > 1`・`@s >= :a`・`:a >= :b`・`:a > :b`、`symbolCannotCompare`。シンボルどうしでも、ブロックが比べるのは名前ではなくリストの位置で、Ruby の答えにならないため。シンボルは `==` と `!=` でだけ比べられる。`:a.to_s` は文字列なので、`:a.to_s > "b"` は比べられ、`:a.to_s + "b"`・`:a.to_s.length` なども文字列と同じに使える。`_isSymbolText`）・`=~` / `!~` の引数（`@s =~ :a`、`symbolNeedsToS`）・文字列として使う（`symbolNeedsToS`。`:a.to_s` と書く）、シンボルだけの行（命令ではない）。同じ呼び出しのほかの相手や引数が値でない（`(@a = 1)`）、またはブロックにできない（`@x.bar`）ときは、シンボルの案内ではなく、その行の「命令がまちがっています」のエラー（P17）。案内が変わる境目は次のとおり。`say(:a, (@a = 1))`・`@h[:a] = @x.bar`・`say(foo.bar(:a))`・`say((1..3).include?(:a))`・`say(:a + foo(1))`・`say(:a > @x.bar)` は「命令がまちがっています」。ブロック引数がある呼び出し（`mesh.when_receive(:a) do |x|`・`self.when(:key_pressed, "a") do |x|`）も、引数とブロック引数を両方受ける変換器が無く `.to_s` にしても変換できないので、P17 の「命令がまちがっています」（「ブロック引数の数」）。拡張機能やほかのスプライトの受け手（`text2speech.speak(:hello)`・`koshien.move_to(:a)`・`say(mesh.sensor_value(:a))`・`microbit_more.display_text(:a)`・`say(sprite("Cat").foo(:a))`・`say(stage.foo(:a))`）は、変換器が受け手として作る `ruby_expression` なので「変換できなかった値」とみなさず、シンボルの案内（`symbolNeedsToS`）のまま（`_isUnconvertedValue`）。

**Ruby と動きが違うところ**: シンボルは動くときには数（位置）なので、同じ数と比べると真になる（1 番目のシンボルの `1 == :a`）。英字の大文字と小文字は区別しない（`:a == :A` は真。リストの「位置」ブロックが区別しないため）。メソッドの戻り値のシンボルは文字列で返る（P2）ので、`def bar` が `:a` を返しても `bar == :a` は偽になり、`case bar` の `when :a` も選ばれない。次のものの `.to_s` は、名前ではなく位置の数になる: 数や文字列も入る変数、別の変数から写した変数（`@t = @s`）、同じ名前のブロック引数（`3.times do |s|`）があるローカル変数 `s`、ハッシュの値（`@h[:k]`）、このスプライトのコードと include した module でシンボルを入れていない変数、include したほかのスプライトの module のメソッドのローカル変数。人が `def initialize` に `@s = 1` のような小さい数を書き、あとでシンボルも入れる変数は、シンボルを入れる前の `.to_s` が `1` ではなくシンボルの名前（`0` は空の文字）になる。グローバル変数にシンボルが入るかは、変換するスプライトのコードだけで決める。ほかのスプライトが同じ変数に数を入れると、その数の `.to_s` は空の文字になる（`say($s)` も同じ）。

**テスト**: `ruby-to-blocks-converter/looks/symbol-implicit.test.js`、`operators/symbol-arithmetic.test.js`、`operators/symbol-error.test.js`、`operators/symbol-to-s.test.js`、`symbol-with-command-argument.test.js`、`variables/variables-symbol-list.test.js`、`variables-symbol-ref.test.js`、`variables-symbol-var-say.test.js`、`ruby-generator/symbol-generator.test.js`、`ruby-roundtrip/symbol-comparison-vm.test.js`（VM で動かす）。

### P8. 正規表現

**Ruby で書きたいこと**: `@r = /ab+c/`、`"abbc" =~ /ab+c/`、`!~`。

**Scratch での表し方**: 正規表現は文字列 `/ab+c/` として持つ。

- 代入は `@ruby:regexp:literal` を付け、生成器は文字列の引用符を外して `/ab+c/` と書く。
- `=~` は「（文字列）に（`/ab+c/`）が含まれる」（`operator_contains`）に `@ruby:operator:=~:<番号>` を付ける。正規表現が左にあるときは `:receiver` を足す。`!~` は「〜ではない」でかこみ、両方に `@ruby:operator:!~:<番号>` を付ける。
- ブロックで動かすとき、文字列の正規表現として調べるのは Smalruby の VM 側の担当。

**往復の例**:

```ruby
@r = /ab+c/
if "abbc" =~ /ab+c/
  say("ok")
end
```

- 同じコードに戻る。

**テスト**: `ruby-to-blocks-converter/operators/regexp.test.js`、`ruby-generator/operators/regexp.test.js`、`ruby-roundtrip/regexp.test.js`。

### P9. true / false・nil・リテラル

**Ruby で書きたいこと**: `@f = true`、`if false`、`nil`。

**Scratch での表し方**: Scratch に真偽値のリテラルは無い。

- `true` は「`1 = 1`」（`@ruby:literal:true:<番号>`）、`false` は「`0 < 0`」（`@ruby:literal:false:<番号>`）。生成器は注釈を見て `true` / `false` に戻す。番号は同じ形が並んでも区別するため。
- 条件に変数だけを書く（`if @f`）と「`(@f = "false")` ではない」（`@ruby:variable_condition`）にする。Ruby では `nil` と `false` だけが偽で、変数をそのまま条件にすると 0 や `""` も偽になるため。注釈は `if` やループではなく、条件の中の「ではない」ブロックに付ける（`while a < 3 && x` のように条件の一部だけが変数のとき、その部分だけを `x` に戻すため）。
- `nil` は形にできるブロックが無い。戻り値では文字列 `""` と `@ruby:nil`（→ P2）。
- 大きすぎて Float に入りきらない数（`1e400`）と `Float::INFINITY` は、入力の中の文字 `Infinity`（負なら `-Infinity`）になる。`Infinity` は Ruby ではないので、生成器は `Float::INFINITY` / `-Float::INFINITY` と書く（`encoding.js` の `infinityToCode`）。
  - 数の入力（`move(1e400)`）は、いつも数なので注釈は要らない。
  - 文字の入力（`@q = 1e400`・`@a.push(1e400)`・`@a == 1e400`・メソッドの引数・`return`）は、文字列の `"Infinity"` と同じ文字になる。数だったときだけ、**入力を持つブロック**に `@ruby:number:<入力の名前>` を付ける。生成器は、その入力の文字がまだ `Infinity` / `-Infinity` のときだけ `Float::INFINITY` と書き（`text.js`）、注釈が無ければ引用符つきの `"Infinity"` と書く。
  - 注釈を文字のブロック（影）に付けないのは、sb3 が影を値だけで保存し、影の注釈が消えるため。変換器は、数を文字にするとき（`_numberToText`）に文字のブロックを控え、最後の段（`finish.js` の `_markInfinityTexts`）で、ほかの注釈のあとに 1 行足す。
  - この注釈はブロックそのものの書き方の手がかりではないので、`getRubyMarkers` は除いて返す（読むのは `isInfinityNumber` と、`@a["x"]` の警告で変数に文字列を入れたかを見る `ruby-runtime-warnings.js` の `putsString`）。
  - `say(1e400)` は、`say(1)` が `say("1")` になるのと同じく `say("Infinity")` になる。
- `nil` と比べる式（`@a == nil`・`@a != nil`・`nil == @a`）は、「(a) = ()」の右を空の文字列にし、「=」のブロックに `@ruby:nil` を付ける（`!=` は `@ruby:operator:!=:<番号>,@ruby:nil`）。左の `nil` は右へ移す（`nil == @a` は `@a == nil` に戻る）。生成器は、右がまだ空のときだけ `nil` と書く（利用者が右を書きかえたら、ふつうの「=」として書く）。注釈が無い「(a) = ()」は `@a == ""` のまま。日本語モードでは `nil` を `不定` と書く（`相手 == 不定`）。
  - 甲子園の練習ゲームは、注釈の付いた「=」を `a == nil` として動かす（左が `null`（まだ見ていない座標）か、リストの終わりより後ろの項目なら真）。Scratch の「=」は `null` と `""` を等しいとしないため（`packages/scratch-vm/src/extensions/koshien/index.js` の `_installNilComparison`）。
  - 以前は `@a == nil` の `nil` が消え、黙って `@a == 0` に変わっていた。
  - **受け入れている違い**: 甲子園の練習ゲームの外では、注釈の付いた「=」も空の文字列との比較として動く。一度も代入していない変数は Scratch では `0` なので `@s == nil` は偽（Ruby では真）、`""` を入れた変数では真（Ruby では偽）になる。言語仕様の「Ruby との違い（注意）」にも書く。
  - 配列・ハッシュ・`self` などと `nil` を比べる式（`[1] == nil`）、`nil == nil`、`nil` の大小（`@s > nil`）、`@s.nil?`、`when nil` はエラー（P17）。

**往復の例**:

```ruby
@f = true
if @f
  say(1)
end
```

- 戻すと `say("1")` になる（`say` の引数は文字列の入力なので）。ほかは同じ。
- `@q = 1e400` は `@q = Float::INFINITY` に戻り、そのあとは変わらない。`@q = "Infinity"` は同じコードに戻る。

**テスト**: `ruby-roundtrip/nil-comparison-table.test.js`、`ruby-roundtrip/infinity-table.test.js`、`ruby-roundtrip/infinity-vm.test.js`（VM で動かし、保存して開く）、`ruby-to-blocks-converter/operators/literals.test.js`、`false-condition.test.js`、`ruby-roundtrip/variable-condition.test.js`、`ruby-generator/operators/operators2.test.js`。

### P10. Scratch に無い演算子

**Ruby で書きたいこと**: `>=` / `<=` / `!=` / `=~` / `!~`、単項の `-`、`empty?`、`to_s` / `to_i`、`self.direction += 15`。

**Scratch での表し方**: いくつかのブロックを組み合わせ、組み合わせたブロックすべてに同じ注釈を付ける。番号（`<番号>`）は同じ演算子が 1 つのスプライトに何度出ても区別するためのもの。

| Ruby | ブロック | 注釈 |
|---|---|---|
| `a >= b` | `(a > b) または (a = b)` | 3 つに `@ruby:operator:>=:<番号>` |
| `a <= b` | `(a < b) または (a = b)` | 3 つに `@ruby:operator:<=:<番号>` |
| `a != b` | `(a = b) ではない` | 2 つに `@ruby:operator:!=:<番号>` |
| `-a` | `0 - a` | `@ruby:unary_minus` |
| `rand(10)`（1 以上の整数） | `0 から 9 までの乱数` | `@ruby:rand:n` |
| `rand(@n)`（変数や式。整数の数字でないもの） | `0 から ((n) - (1)) までの乱数` | `@ruby:rand:n` |
| `rand` / `rand()` | `0 から 1.0 までの乱数` | `@ruby:rand:float` |
| `x.empty?` | `(x の長さ) = 0`（リストならリストの長さ） | 2 つに `@ruby:method:empty?:<番号>` |
| `x.to_s` | `x と ""` をつなぐ | `@ruby:method:to_s` |
| `"#{x}:#{y}"`（式展開） | `x と (":" と y)` をつなぐ（右へ入れ子。値 1 つだけなら `x と ""`） | つなぐブロックすべてに `@ruby:interpolation` |
| `"3".to_i` | `"3"` の切り下げ | `@ruby:method:to_i` |
| `self.direction += 15` / `-= 15` | 右に回す / 左に回す | `@ruby:operator:+=` / `@ruby:operator:-=` |

**乱数の注釈の決まり**: 生成器は、注釈があり「から」が `0` のままのときだけ元の形に戻す。`@ruby:rand:n` は「まで」が整数なら `rand(まで + 1)`、「まで」が注釈の無い「(n) - (1)」なら `rand(n)`。`@ruby:rand:float` は「まで」が `1.0` のままなら `rand`（`rand()` も `rand` と書く）。それ以外に変えたら `rand(から..まで)` と書く。「0 から 1.0 までの乱数」は、VM が「1.0」の小数点を見て小数を選び、`Math.random()`（1 未満）を掛けるので、Ruby の `rand` と同じく 0 以上 1 未満になる。`rand(@n)` は、n が 0・小数・負の数のとき Kernel#rand（`rand(0)` は 0 以上 1 未満の小数、`rand(2.5)` は 0 か 1、`rand(-5)` は 0〜4）とブロック（「0 から -1」「0 から 1.5」「0 から -6」）の選ぶ数が違う。n は動かすまで分からないので、ブロックにはそのまま置き、Ruby の文字は変えない（Ruby の引数が 1 以上の整数になるプログラムを前提にする）。1 以上の整数でない数の直書き（`rand(0)`・`rand(-5)`・`rand(0.5)`・`rand(1.5)`・`rand(2.5)`）は、ブロックの選ぶ数が Ruby と違うのでブロックにせず、一般の「命令がまちがっています」ではなく、n は 1 以上の整数にすることと Ruby の `rand(n)` が返すものを書いた専用の誤り（`randomLiteralDecimal` / `randomLiteralZero` / `randomLiteralPair` / `randomLiteralInteger`）にする。

生成器は、内側のブロックを書くときに注釈の文字列（例: `@ruby:operator:>=:1`）を値として返し、外側のブロックが両方の値がその文字列のときだけ `a >= b` と書く。利用者が片方を書きかえたら、ふつうの `or` などとして書く。

**往復の例**:

```ruby
say(@x >= 3)
say(@x != 3)
say(-@a)
say(@a.to_s)
say("3".to_i)
say(@a.empty?)
say("#{@x}:#{@y}")
```

- 同じコードに戻る。

**式展開の決まり**: 変換器（`ast-handlers/expressions-literals.js` の `visitInterpolatedStringNode`）は、文字の部分と `#{ }` の値を右へ入れ子のつなぐブロックにし、すべてに `@ruby:interpolation` を付ける。生成器（`ruby-generator/operators.js`）は、注釈のあるつなぐブロックの `STRING2` を、注釈のあるつなぐブロックが続くあいだたどり、`text` の部分はそのまま、ほかの値は `#{...}` で書く。文字列を書き出す `quote_`（`ruby-generator/encoding.js`）は、式展開になる `#{`・`#@x`・`#$x` の `#` をいつも `\#` にする（式展開でない文字のブロックの `#{a}` も `"\#{a}"` になり、読みこむと文字のまま）。注釈が無いと `x + (":" + y)` になり、x が数のとき Ruby では動かないため。`#{ }` の中は値 1 つだけで、数だけの所は文字にまとめる（`"#{1}"` は `"1"`、`"#{1.0}"` は Ruby と同じ `"1.0"` に戻る）。2 つの文（`#{a; b}`）・命令は、その文の「命令がまちがっています」（P17）。シンボル・正規表現・コマンドの式展開は、これまでどおり P17。

**テスト**: `ruby-to-blocks-converter/operators/comparison-compound.test.js`、`comparison-not-equals.test.js`、`type-conversion.test.js`、`string.test.js`、`ruby-generator/operators/operators1.test.js`、`operators2.test.js`、`ruby-roundtrip/operators.test.js`、`operator-order.test.js`、`unary-minus.test.js`、`rand-integer.test.js`、`rand-value-and-float.test.js`。

### P11. Scratch に無いメソッド（`@ruby:method`・`@ruby:argument`）

**Ruby で書きたいこと**: `puts(1)` / `print` / `p`、`gets`、`clone`、ループの中の `wait`、`with_screen_refresh`。

**Scratch での表し方**: 近いブロックにして、元のメソッド名を `@ruby:method:<名前>` で残す。

| Ruby | ブロック | 注釈 |
|---|---|---|
| `puts(1)` / `print(x)` / `p(x)` | 「〜と 1 秒言う」 | `@ruby:method:puts`。数の引数は `,@ruby:argument:1:type:Integer`（`Float`）を足し、生成器は引用符を付けずに書く |
| `@a = gets` | 「（空）と聞いて待つ」＋「答え」 | 両方に `@ruby:method:gets` |
| `clone` | 「自分のクローンを作る」 | `@ruby:method:clone` |
| ループの最後の `wait` | （ブロックにしない）ループに | `@ruby:method:wait` |
| `loop.with_screen_refresh do` など | ループに | `@ruby:method:with_screen_refresh` |

**往復の例**:

```ruby
puts(1)
puts("a")
```

- 同じコードに戻る。
- コンソールの拡張機能が入った作品では、`puts` / `gets` はコンソールのブロック（`smalrubyConsole_print` / `smalrubyConsole_input`）になる。
  そこでは `@ruby:method:puts` / `gets` の付いた「言う」「聞いて待つ」を `say(…, 1)` / `ask("")` と `answer` で書き出す
  （同じ書き方が 2 つのブロックを指すと、往復でブロックが変わるため）。`docs/extension-smalruby-console/README.md`。

**できないこと**: 当たるブロックが無いメソッドの呼び出し（`foo.bar(1)`）はエラー（→ P17）。

**テスト**: `ruby-to-blocks-converter/looks/looks6.test.js`、`gets.test.js`、`ruby-generator/looks.test.js`、`sensing.test.js`、`control-repeat-screen-refresh.test.js`、`ruby-roundtrip/with-screen-refresh.test.js`、`until-while-empty-and-wait.test.js`。

### P12. 構文の形（`@ruby:syntax` など）

**Ruby で書きたいこと**: `elsif`、`unless`、修飾子の `if` / `unless`、`case` / `when`、`while`、`begin ... end while`、`wait until`、`+=` などの代入演算子、`return`。

**Scratch での表し方**: 意味が同じブロックにして、書き方を `@ruby:syntax:<形>` で残す。

| Ruby | ブロック | 注釈 |
|---|---|---|
| `if ... elsif ... else` | 「もし〜なら・でなければ」の入れ子 | 入れ子の各ブロックに `@ruby:syntax:elsif:<番号>` |
| `x if cond` | 「もし〜なら」 | `@ruby:syntax:if_modifier` |
| `unless cond` / `unless ... else` / `x unless cond` | 「もし（〜ではない）なら」 | `@ruby:syntax:unless` / `unless_else` / `unless_modifier` |
| `case @a when 1 ...` | 「もし（`@a = 1`）なら」の入れ子 | 各ブロックと比べるブロックに `@ruby:syntax:case:<比べる式>:<番号>` |
| `while cond` | 「（〜ではない）まで繰り返す」 | `@ruby:syntax:while` |
| `begin ... end while cond` | 中身を 1 回前に置き、「まで繰り返す」 | ループに `@ruby:syntax:begin_end`、前に置いた中身に `@ruby:begin_loop_body` |
| `wait until cond` を値の呼び出し付きで | 「まで繰り返す」 | `@ruby:syntax:wait_until` |
| `a += 1`（`-=` / `*=` / `/=` / `%=`） | 「`a` を `a + 1` にする」 | `@ruby:syntax:+=`（ローカル変数は `@ruby:lvar:a:1,@ruby:syntax:+=`） |
| `return x` | 戻り値の代入＋止める | `@ruby:syntax:return`（→ P2） |

- **ループの条件の中のメソッド呼び出し**（`while bar(@a) < 3`）: 条件の値を作るために、呼び出しを最初の 1 回はループの前、2 回目からはループの中身の最後に置く。中身の最後の分には `@ruby:loop_condition_call` を付け、生成器は書かない（`scrub.js`）。
- **`begin ... end while`**: 前に置いた中身がループの中身と同じときだけ、生成器はそれを書かない。違っていれば（利用者が片方を書きかえた）両方を書く。
- **`case` の式と `when` の値は値だけ**: 比べるブロック（`=`）の入力に入れるので、引数と同じく値として変換する（`_visitAsValue`）。値を返すメソッドの呼び出し（`case foo(1)` / `when foo(1)`）は、呼び出しと戻り値の変数になる（P2）。代入（`when (@a = "abc")`）や命令（`case move(1)`、値を返さないメソッド）は、`case` / `when` から値の終わりまでを 1 行にして示す「命令がまちがっています」のエラーにする（`control-flow.js` の `_rejectNonValueInCase`）。入力に命令のブロックを入れると、生成器が `when @` のような壊れた Ruby を書いていた。
- **`when` の値は 1 つだけ**: `when 1, 2`・`when :a, :b` はエラーにし、`if` / `elsif` で書くことを伝える（`whenValue`。P17 の表）。2 つ目より後の `when` で起きたときも、その `when` から先を黙って捨てない。
- **できないこと**（エラーになる形）: 比べるブロックの入力に入れられるのは数・文字列・シンボル（`when :a`。`@s == :a` と同じ「位置」ブロックにする・P7）・値のブロック（`@x`、`1 + 2`、`true`、式展開の文字列など）だけ。`nil`・配列・ハッシュ・`self`・正規表現・定数を `when` の値や `case` の式に書く形（`when nil`、`when [1, 2]`、`when /a/`、`when Integer`、`case nil`）は、`case` / `when` の行のエラー。`when` の値のうち Ruby では正しいもの（`nil`・配列・ハッシュ・`self`・範囲など）は、代わりの書き方を伝える（P17 の表の `whenError`）。`case` の式は「命令がまちがっています」。主語の無い `case`（`case` / `when @a > 1`）も、`case` の行の同じエラー（比べる値が無い。`if` / `elsif` で書く）。

**往復の例**:

```ruby
case @a
when 1
  say(1)
when 2
  say(2)
end
```

- 同じ形に戻る（`say` の数は文字列になる）。

```ruby
begin
  @a += 1
end while @a < 3
```

- 同じコードに戻る。

**テスト**: `ruby-to-blocks-converter/control/`、`case-when-children.test.js`、`case-when-command.test.js`、`case-when-values.test.js`、`ruby-generator/control/`、`ruby-roundtrip/control_if.test.js`、`elsif-condition-call.test.js`、`while-and-conditions.test.js`、`loop-condition-call.test.js`、`begin-end-while.test.js`、`until-while-empty-and-wait.test.js`、`empty-loop-body.test.js`。

### P13. ブロック引数

**Ruby で書きたいこと**: `3.times do |i|`、`@a.each do |x|`、`@h.each do |k, v|`。

**Scratch での表し方**: Smalruby Ruby 拡張のブロック付きメソッドのブロック（`smalrubyRuby_numberMethodWithBlock` / `arrayMethodWithBlock` / `hashMethodWithBlock`）。中で使う引数は「ブロック引数」ブロック（`smalrubyRuby_blockParam`、フィールド `PARAM` = `_1` など）にする。

- 引数の名前は `@ruby:block_param:<番号>:<名前>` で残す（1 行に 1 つ）。
- 生成器はブロック引数を `_bp_<番号>_` と書き、最後に注釈の名前へ置きかえて `do |i|` を付ける。
- ふつうの引数（`|i|`・`|k, v|`）だけ。既定値（`|i = 1|`）・`|*i|`・`|i; j|` などはエラー（P17 の「引数の形」）。
- ハッシュの `each` のブロック引数は 0 個か 2 個（`|k, v|`）。0 個（`@h.each do`）も同じブロックにし、ハッシュの組の数だけくり返す（キーと値のリストの注釈も付ける）。コメントの無いブロック（パレットから置いた・コメントを消した）は生成器が `@h.each do` と書くので、変換し直すと注釈付きのブロックに戻る。1 個（`@h.each do |k|`）はその行のエラーで、`@h.each do |k, v|` と書くことを伝える（P17 の表の `hashEach`）。
- ハッシュの `each` は、キーと値のリストの ID と名前を `@ruby:list_ref:KEYS:<ID>:<名前>` / `@ruby:list_ref:VALUES:<ID>:<名前>` に残す。隠しフィールド（`KEYS_LIST_ID` など）はワークスペースの XML を通ると消えるので、VM（`scratch-vm/src/extensions/smalruby_ruby/block-method-executors.js`）はコメントからリストを探す。

**往復の例**:

```ruby
@h = {a: 1}
@h.each do |k, v|
  say(k)
end
```

- 同じコードに戻る。

**テスト**: `ruby-to-blocks-converter/smalruby-ruby.test.js`、`ruby-generator/smalruby-ruby.test.js`、`ruby-roundtrip/smalruby-ruby.test.js`、`ruby-roundtrip/variables-v2-hash-methods.test.js`。

### P14. コメント

**Ruby で書きたいこと**: `# 前のコメント` と `move(10) # うしろのコメント`。

**Scratch での表し方**: ブロックのコメント。

- 前の行のコメントは次の行のブロックに付ける。続けて書いた行は 1 つにまとめる。
- うしろのコメントは同じ行のブロックに付け、`@ruby:comment_position:inline` を足す。生成器はこの注釈があると行の最後に `# ...` と書く。
- 1 つのブロックに前のコメントとうしろのコメントの両方があるときは、前のコメントの行のあとにうしろのコメントを 1 行で置き、`@ruby:comment_position:inline:last` を足す（`前\nうしろ\n@ruby:comment_position:inline:last`）。生成器は利用者の文の最後の行だけを行の最後に書き、それより前の行は前の行に `# ...` と書く。`inline` だけのときは利用者の文がすべてうしろのコメント。
- class / module の前のコメントはスプライトのコメントにする。module のときは `@ruby:module:<module 名>` を足し、生成器はそのコメントを module の前に書く（`code-finisher.js`）。
- コメントを付けるのは、その行を Ruby に書くブロック。その行で始まるいちばん狭いノードのブロックから、次のように移す（`comment-handler.js` の `_commentAnchorOf`）。
  - 値のブロックは、それを入力に持つブロックへ上がる（`a += 1` は代入のブロック）。
  - 前のブロックが書くブロックは、前のブロックへ戻る。配列・ハッシュのリテラルの要素を足すブロック（`@ruby:array:literal:element` / `@ruby:hash:literal:*` / `@ruby:hash:set:delete:*` / `@ruby:hash:set:push:*`）、`return` の止めるブロック（`@ruby:syntax:return`）、メソッドの最初で戻り値を初めにするブロック（`@ruby:return:<メソッド>:initialize`）。
  - `def` の行は procedures_definition。値だけの行（P18）は、その代入のブロック。ブロックの無いノードで始まる行（メソッドの最後の `1`、何行にもわたる配列の要素）は、それを囲むいちばん狭いノードのブロック。
  - `case` の行は、`case` のいちばん外の if のブロック（`when` ごとに比べる値のブロックを作り直すので、比べる値のノードは最後の `when` のブロックを指す）。
  - `when` の行は、その `when` の `==` のブロック。生成器はこのコメントを `when` の行に書き、`case` の前には書かない（`control.js`）。`elsif` の行は `elsif` の if のブロックで、生成器はそのコメントと条件の中のコメントを `elsif` の行に書く。
- うしろのコメントは、生成器がブロックのコードの最後の行に書く（`end # c`）。保存済みのプロジェクトの、中に命令を入れるブロックの `inline` のコメントは `end # c` から作られたものなので、この既定は変えない。
  - 中に命令を入れるブロック（`loop do` / `if` / `while` / `case` など）の最初の行のうしろのコメントは、変換器が `@ruby:comment_position:start` を足す。生成器はこの注釈があると最初の行に書く（`loop do # c`）。
  - `def` は注釈が無くても最初の行に書く（`def foo # c`）。
  - 値だけの行（`@a # c`）も行の最後に書く（`scrub.js`）。
- 何行にもわたるノードの最後の行のうしろのコメント（`end # c`、`end while @a < 1 # c`）は、その行で終わるいちばん狭いノードのブロックに付ける。`else` と `elsif` のノードは使わない（`end` は外の if の行）。
- 1 つのブロックの最初の行と最後の行の両方にうしろのコメントがあると（`if @a > 1 # a` … `end # b`）、最初の行のコメントはブロックの前の行に移す。ブロックが持てるうしろのコメントは 1 つだけ。
- `case` の注釈を持つ if の条件が `==` でないとき（ブロックの画面で替えたとき）は、生成器はふつうの if として書き、条件のコメントは if の前に書く（`scrub.js` の `caseInfoOf` が `case` で書けるかを決めるただ 1 つの関数）。

**往復の例**:

```ruby
# 前のコメント
move(10)
move(20) # うしろのコメント
# 前
move(30) # うしろ
```

- 同じコードに戻る。`move(30)` のコメントは `前\nうしろ\n@ruby:comment_position:inline:last`。

**できないこと**:

- 何行にもわたる式の中の行のコメントは、その式の 1 行のうしろ・前に出る（生成器は式を 1 行に書く）。`@a = [\n  1, # c\n  2\n]` は `@a = [1, 2] # c`。
- `else` の行のうしろのコメントは、`else` の中の最初の命令のうしろに移る（その行を書くブロックが無い）。
- `def` の `end` のうしろのコメントは `def` の行に、`when_flag_clicked do` などのスクリプトの `end` のうしろのコメントは `do` の行に移る（生成器は `def` とスクリプトのうしろのコメントを最初の行に書く）。
- 1 行に書いた C ブロック（中に命令を入れるブロック）は 1 行の形には戻らず、うしろのコメントの行き先も変わる。`if @a > 1 then move(1) end # c` は `if @a > 1 # c` の行に、`3.times { move(1) } # c` / `loop { move(1) } # c` は中の `move(1) # c` に移る。
- 空行で離れた前のコメントは消える。`# a\n\n# b\nmove(10)` の `# a` は残らない。

**テスト**: `ruby-to-blocks-converter/comments.test.js`、`comment-round-trip.test.js`、`ruby-generator/scrub.test.js`、`ruby-generator/ruby-markers.test.js`、`module-sync.test.js`、`ruby-roundtrip/comment-markers-table.test.js`（注釈のあるブロックに利用者のコメントがあるとき）、`ruby-roundtrip/comment-placement.test.js`（コメントを付けるブロックと、元の行に戻ること）。

### P15. 変数の種類と置き場所

**Ruby で書きたいこと**: インスタンス変数 `@a`、グローバル変数 `$a`、ローカル変数 `a`、定数 `FOO`。

**Scratch での表し方**:

| Ruby | Scratch | 生成器が書く形 |
|---|---|---|
| `@a`（スプライト） | そのスプライトだけの変数 `a` | `@a` |
| `$a` | ステージの変数 `a`（すべてのスプライト用） | `$a` |
| `@a`（ステージのコード） | ステージの変数 `a` | `$a`（ステージの変数はいつも `$`。往復で `@a` が `$a` になる） |
| `a` | `_a_<番号>_`（→ P1） | `a` |
| `attr_accessor :a` の `@a` | スプライトの変数 `a` | `a` / `self.a = ...`（→ P6） |
| 定数 `FOO` | 無い | — |

- 変数の注釈は `@ruby:lvar` だけ（`@ruby:variable` という注釈は無い）。変数の名前と置き場所（スプライトかステージか）で種類がわかるので、インスタンス変数とグローバル変数には注釈を付けない。
- 変換器は、コードがその名前をどう使っているか（`@a = []` や `push` ならリスト、`@a = 0` や `+= 1` なら変数）を変換の前に調べておく（分析の段 `analysis.js` の `variables.uses`）。
- 1 つのスプライトのコードで同じ名前を `@a` と `$a` の両方に使うことはできない。
- 右が文字列のリテラルの `+`（`@a + "さん"`）は、コードがその名前に、いつも文字列になる値（文字列のリテラル・`gets`・`answer`・`console.gets`（日本語モードの `【外部からの入力】`）・`to_s`）のほかを入れていなければ「（ ）と（ ）」（`operator_join`）にする（`analysis.js` の `isStringValueNode`）。Ruby では左が文字列のときだけ動く（数なら TypeError）ので、ほかのブロックにはならない。一度も代入しない名前（日本語モードの `表示する(namae + "…")`）もこれで変換できる（`variable-utils.js` の `_isJoinedWithStringLiteral`）。右が数や変数の `@a + 1`・`@a + @b` は今までどおりで、`gets`・`console.gets` で入れた名前どうしは足し算のまま（`_isStringOperand`）。

**往復の例**:

```ruby
@a = 1
@a += 1
```

- ステージのコードとして変換すると、次の形に戻る。

```ruby
$a = 1
$a += 1
```

**できないこと**（エラーになる形）: 同じ名前の変数の種類を変える（`@a = 1` と `$a = 2`、`cannotChangeVariableScope`）、定数への代入（`FOO = 1`）。

**テスト**: `ruby-to-blocks-converter/variables/variables-instance1.test.js`、`variables-instance2.test.js`、`variables-global1.test.js`、`variables-global2.test.js`、`variables-scope.test.js`、`variables-data-type.test.js`、`ruby-roundtrip/variables.test.js`、`ruby-roundtrip/variable-or-list-kind.test.js`、`ruby-roundtrip/string-plus-evidence.test.js`、`ruby-generator/variables.test.js`。

### P16. 多重代入

**Ruby で書きたいこと**: `@a, @b = 1, "x"`。

**Scratch での表し方**: ブロックに多重代入は無い。右がすべてリテラル（数・文字列・`true` / `false`）で、左と同じ数のときだけ、`@a = 1` と `@b = "x"` の 2 つの代入にする。左から順に入れても意味が同じだから。

**往復の例**:

```ruby
@a, @b = 1, "x"
```

- 次の形に戻る（往復で形が変わる）。

```ruby
@a = 1
@b = "x"
```

**できないこと**: それ以外の形は、その行の「命令がまちがっています」のエラー。入れかえ `a, b = b, a`（順に入れると意味が変わる）、右が変数・式・呼び出し、数が合わない、配列、スプラット、リストの要素、入れ子。

**テスト**: `ruby-roundtrip/multiple-assignment.test.js`。

### P17. ブロックにできない文とエラー

**Ruby で書きたいこと**: 当たるブロックが無いメソッドや構文。

**Scratch での表し方**: 変換器は、当たる変換が無い呼び出しを、いったん Ruby のコードをそのまま持つブロック（`ruby_statement` / `ruby_statement_with_block` / `ruby_expression`）にする。範囲 `1..6` も `ruby_range` / `ruby_exclude_range` にする。変換の最後に、これらのブロックが残っていたらエラーにする（仕上げの段。`finish.js`）。

- **`ruby_*` のブロックはエラーの目印**: 残してよいのは `@ruby:return` の付いたものだけ。`ruby_range` は `rand(1..6)` の引数のときだけ「乱数」ブロックに変わって残らない。
- **エラーの文**: 「`「{ SOURCE }」は命令がまちがっています。`」（`wrongInstruction`）。`SOURCE` は、式がほかの式の中にあっても、その式を含む 1 行の文（`_sourceNodeForError`）。
- **値だけの行**: 数・文字列・配列だけの行は代入に変える（→ P18）。シンボルだけの行は「命令ではない」エラー。それ以外の値だけの行は `couldNotConvertPrimitive`。
- **特別な文で知らせるもの**: シンボルの計算・比べる（P7）、配列・ハッシュのリテラルへのメソッド（P4・P5）、戻り値（P2）、変数とリストの名前（P4）、変数の種類（P15）、class / module（P6）、`with_screen_refresh` の場所、v1 で使えない構文など。メッセージは `converter-errors.js` と各変換器ファイルの `defineMessages`、日本語は `src/locales/ja.js`。
- **Ruby では正しいがブロックの無い書き方**: `@h[@k]`・`@h.delete(:a)`・`@a.delete(1)`・`@s.nil?` などは、つづりを見直しても直らないので、「命令がまちがっています」にしない。「「@h.delete(:a)」はスモウルビーでは使えません。」のあとに、代わりの書き方（無ければ無いこと）を書く。文と選び方は `form-without-block-errors.js`。どの書き方をエラーにするかは決めない（呼ぶ側が決める）。例は書いた名前と引数で作り、そのとおりに書けば動くものだけを出す。

  | 書き方 | メッセージ | 代わりに勧めること |
  |---|---|---|
  | `@h[@k]`・`@h[0]` / `@h[@k] = 2` | `hashKeyRead` / `hashKeyWrite` | キーを直接書く（`@h[:a]`）。読むときは `@h.each do \|k, v\|` も |
  | `@h.delete(:a)`・`delete_at` | `hashDelete` | 1 つだけ消す書き方は無い。全部を消すのは `@h = {}` |
  | `@h.clear` | `hashClear` | `@h = {}` |
  | `@h.push(1)`・`<<`・`insert`・`store(:b, 2)` | `hashAdd` | `@h[:b] = 2` |
  | `@h.include?("a")`・`index`・`has_key?(:a)`・`member?(:a)` | `hashFind` | `@h.key?(:a)` |
  | `@h.first`・`sort`・`max`・`join(",")` など配列のメソッド | `hashItems` | `@h.keys.first`・`@h.values.first` |
  | `@h.upcase`・`gsub`・`to_i` など文字列・数のメソッド | `hashValue` | `@h[:a].upcase` |
  | `@h.fetch(:a)`・`@h.fetch("a")` など、キーを渡すほかのメソッド | `hashOther` | ハッシュで使えるものの一覧 |
  | `@a.delete(1)` | `arrayDelete` | 値で消す書き方は無い。番号で消すのは `@a.delete_at(0)` |
  | `@a.upcase`・`to_i` など文字列・数のメソッド | `arrayValue` | `@a[0].upcase` |
  | `@a.keys`・`values` | `arrayKeys` | `@a.each do \|x\|` |
  | `@a.sort.length`・`@h.keys.length` | `instead` | `@a.length`・`@h.length` |
  | `@a.sort[0]`・`@h.keys[-1]` | `instead` | `@a.sort.first`・`@h.keys.last` |
  | `@a.sort[1]`・`@h.keys[@i]` | `arrayResultItem` | `@a.sort.first`・`@a.sort.last`・`@a.sort.each do \|x\|` |
  | `@a.sort.include?(1)`・`@h.keys.include?("a")` | `instead` | `@a.include?(1)`・`@h.key?("a")` |
  | `@h.values.include?(1)`・`@s.lines.length`・`@h.keys.delete("a")`・`@b = @a.sort` のあとの `@b.sort.length` | `arrayResultEach` | `@h.values.each do \|x\|` |
  | `@a.sort.upcase`・`to_i` など文字列・数のメソッド | `arrayResultValue` | `@a.sort.first.upcase` |
  | `@a.sort + @a.reverse`・`@h.keys * 2`・`1 + @a.sort`・`@b += @a.sort`・`@a[0] += @a.sort`（`-`・`/`・`%` も） | `arrayResultCalculate`（`@h.keys + [1]`・`-` は `hashList`） | 文字列にするのは `@a.sort.join(",")`。配列にまとめるのは、先に `@x = []` と書き、`@a.sort.each do \|x\|` の中に `@x.push(x)` |
  | `@s == [1]`・`{a: 1} == @s`（v2）、`@a.sort == @a`（大小も）、`case @a.sort`・`when @a.sort` | `compareWhole` | 中身を 1 つずつ比べる・`empty?` |
  | ほかの値（`self`・定数・正規表現）、`nil` との大小、`nil == nil`、v1 の配列・ハッシュ | `compareOther` | 比べられる値 |
  | `@a[0] += 1`（`-=`・`*=`・`/=`・`%=` も） | `instead` | `@a[0] = @a[0] + 1` |
  | `@h[:a] += 1`・`@h["a"] += 1` | `instead` | `@h[:a] = @h[:a] + 1` |
  | `@h[:a] \|\|= 1` | `instead` | `@h[:a] = 1 unless @h.key?(:a)` |
  | `@a.size`・`@a.count`・`@h.size`・`@h.keys.size`・`@s.size` | `instead` | `@a.length`・`@h.length`・`@s.length` |
  | `@s.nil?`・`when nil` | `compareNil`（`@h[:a].nil?` は `hashFind`） | `@s == nil`（配列・ハッシュ・ローカル変数・引数のときは `@x` を例にする） |
  | `@a.pop`・`shift` | `arrayTakeOut` | 消すのは `@a.delete_at(-1)`・`@a.delete_at(0)`。値を使うときは、先に `@a.last`・`@a.first` を変数に入れる |
  | `@a.unshift(1)`・`prepend`・`append` | `instead` | `@a.insert(0, 1)`・`@a.push(1)` |
  | `@a.push(1, 2)`・`concat([1, 2])`・`insert(0, 1, 2)` | `arrayAddOneByOne` | `@a.push(1)` のように 1 つずつ |
  | `@a.at(0)`・`fetch(0)`・`find_index(1)`・`member?(1)`・`any?`・`none?`・`sample`・`reverse_each do \|x\|` | `instead` | `@a[0]`・`@a.index(1)`・`@a.include?(1)`・`!@a.empty?`・`@a.empty?`・`@a[rand(@a.length)]`・`@a.reverse.each do \|x\|` |
  | `@a.each_with_index do`・`each_index do` | `arrayEachIndex` | `@a.length.times do \|i\|` と `@a[i]` |
  | `@a.map do`・`select`・`sum`・`uniq`・`@a[0..1]` など、ほかの配列のメソッド | `arrayOther` | 配列で使えるものの一覧 |
  | `@h.each do \|k\|`・`each_pair`・`each_with_index` | `hashEach` | `@h.each do \|k, v\|` |
  | `@h.each_key do \|k\|`・`each_value do \|v\|` | `instead` | `@h.keys.each do \|k\|`・`@h.values.each do \|v\|` |
  | `@h.map do`・`merge`・`to_a` など、ほかのハッシュのメソッド | `hashOther` | ハッシュで使えるものの一覧 |
  | `@h.keys.sum`・`@h.values.pop`・`@h.keys.each_with_index do` など、`keys` / `values` への配列のメソッド（`length`・`include?`・`delete` は上の行） | `hashList` | 順に見るのは `@h.each do \|k, v\|`。配列にするのは、先に `@x = []` と書き、`@h.each do \|k, v\|` の中に `@x.push(k)`（値は `v`） |
  | `@a = @h.keys` のあとの `@a.pop`・`@a.map do` など | `hashListInVariable` | `@a = @h.keys` は配列にならない。代わりに `@a = []` と `@a.push(k)` で配列に入れる |
  | `@h.keys.any?`・`none?`、`@a = @h.keys` のあとの `@a.size` | `instead` | `!@h.empty?`・`@h.empty?`・`@h.length` |
  | メソッドの戻り値への `bar.push(1)`・`bar.first`・`bar.each do`・`bar.sort!`・`bar[:a]`・`bar[0..1]`・`bar[1] = "x"`・`bar[1] += 1` など | `returnValue`（→ P2） | `bar[0]`・`bar.length`・`bar.include?("a")`・`bar.empty?` |
  | `when 1, 2`・`when :a, :b`・`when 1..5` | `whenValue` | 値は 1 つだけ。`if` と `elsif` を使う（配列・ハッシュは `compareWhole`、`self` などは `compareOther`） |

  ブロック（`do ... end`・`{ }`）を受けるメソッドは、**ブロックの引数と中を変換する前に**伝える（`visitCallNode`）。`@a.map { |x| x * 2 }` や `@h.map { |(k, v)| v }` は、先に中を変換すると「「x * 2」は値なので…」「命令がまちがっています」になり、`map` が使えないことが伝わらないため。`each`・`N.times` はブロックのあるくり返しなので、中に値だけを書いた誤り（`valueAsStatement`）をそのまま伝える。

  例を選ぶときの落とし穴（どれも変換はできるが、動かすと Ruby と違う）:
  - `@a = @h.keys` の `@a` には、キーをつないだ文字列が入る（P3）。1 文字のキーは空白なしでつながって分けられないので、`@a` に使える別のメソッドを勧めず、`@h.each do |k, v|` の中で配列に入れる書き方を勧める。
  - 例のブロック引数は、書いた引数が `|x|` の形のときだけ使う。`|(a, b)|`・`_1`・`it` は `each` に書けないので、`|x|`・`|k|`・`|v|` にする。
  - ローカル変数 `x` への代入は、スプライトの x 座標を変える。例の変数は `@x` にする（コードで使っていれば `@y` など）。
  - `@a[-1]` は最後の要素にならない（読むと空で、代入・`insert(-1, …)` は何も起きない）。読むときは `@a.last`、`@a[-1] += 1` は `@a[@a.length - 1] = @a[@a.length - 1] + 1` を勧める。`delete_at(-1)` は動く。
  - 要素がシンボルのときは、`.to_s` を付けて例にする（`@a.append(:b)` → `@a.push(:b.to_s)`）。ブロックに入れられない要素（`[1]`・`nil`）は、`1` に替えて「例:」の文（`arrayAddOneByOne`）で伝える。

  つづりの間違い（`@h.lenght`）と、Ruby でも正しくない `@h.first += 1` は「命令がまちがっています」のまま。`!` の付くメソッドは値や要素に使えないので、例では `!` を外す。変数がふつうの値（数・文字列）と分かっているときは、「命令がまちがっています」のまま（長さと `nil?` を除く）。種類が分からないときは、`pop`・`shift`・`push`・`append`・`unshift`・`each_with_index`・`each_index` のように、配列のメソッドと分かる名前だけを伝える。`Array.new`・`||=`（ハッシュの `@h[:a] ||= 1` を除く）・`**=`・`@a.each(&:x)`・`[1, 2].size` も、まだこの文のまま。日本語タブでは、配列をまるごと使う誤り（`arrayValue`・`arrayOther`・`arrayResultCalculate`・`compareWhole`）と `A[i] += 5` の Ruby の例を出さず、日本語の文にする（`detail` の `wholeArray`・`elementCalculate`。`docs/dncl/README.md`）。
- **引数の形**: My Block（`def foo(a)`）とブロック引数（`3.times do |i|`）は、ふつうの引数だけ。既定値（`a = 1`）・`*a` / `*`・キーワード（`a:` / `a: 1`）・`**h`・`&blk`・`...`・分けて受ける形（`(a, b)`）・ブロックの中だけの変数（`|i; j|`）・`|i,|` は、書いた値や引数がブロックに残らないので、その引数の行の「命令がまちがっています」にする（`_rejectParameterShape`。`def foo(a = 1)` なら「「def foo(a = 1)」は命令がまちがっています。」）。`initialize` の引数は書いたままスプライトのコメントに残すので対象外（P6）。
- **ブロック引数の数**: ブロックを受ける呼び出しは、受けるブロック引数の数が決まっている。ハット（`when_flag_clicked do`・`when_key_pressed("a") do`・拡張機能のハット）と `loop` / `repeat` / `with_screen_refresh` は 0、`N.times do |i|`・`@a.each do |x|` は 0 か 1、ハッシュの `each`（`@h.each do |k, v|`）は 0 か 2（0 個は組の数だけくり返す）。ほかの数（`when_key_pressed("a") do |k|`・`3.times do |i, j|`）は、引数を入れる場所がブロックに無いので、呼び出しの行の「命令がまちがっています」にする（シンボルの `.to_s` の案内にはしない。`self.when(:key_pressed, "a") do |x|` も同じ）。ハッシュと分かっている変数（このコードでハッシュを入れた `@h` / `$h` / `h`、またはプロジェクトにハッシュのリストがある変数。どちらも、ハッシュ以外の値（`@h = 0` など）も入れる変数は除く。`hashListsOfReceiver`）の `@h.each do |k|`・`@h.each { |k| ... }`・`@h.each(&:x)`・`@h.each(&blk)` も、その行のエラーにする（`do |k|` は `@h.each do |k, v|` と書くことを伝える `hashEach`。`&` で渡す形は「命令がまちがっています」）。配列の `each` として変換すると、ハッシュの名前の空のリストをくり返して何も起きず、Ruby では `|k|` に `[キー, 値]` の組が入るので動きが合わないため。`each_pair`・`each_key`・`each_with_index`・`map` などほかのくり返しは、ハッシュにも配列にも当たるブロックが無いので同じエラー。My Block の引数（`def foo(h)` の `h`）は、ハッシュかリストか値かをコードから決められないので、`h.each do |x|` は配列（リスト）の `each` として変換する（`h.each do |k, v|` は、ブロック引数が 2 個の配列の `each` になる変換器が無いのでエラー）。ブロックの代わりに渡す値（`@a.each(&:x)`・`@a.each(&blk)`・`3.times(&blk)`・`loop(&blk)`・`when_flag_clicked(&blk)`）は、ブロックに入れる場所が無いので、どの呼び出しでもその行の「命令がまちがっています」にする（中身の無いブロックにして `&:x` を黙って捨てない。`visitCallNode`）。My Block の呼び出しはブロックを受けない（`foo(1) do ... end`・`foo(1, &blk)`・`foo(1, &:x)` もエラー）。ラムダ（`->(a = 1) {}`）と `define_method` はブロックにならないので、引数の形にかかわらずその行のエラー。
- **ブロックにできない構文の例**: `for`、`break` / `next` / `redo` / `retry`、`rescue` / `ensure`、`alias` / `undef` / `BEGIN` / `END`、`||=` / `&&=`、シンボルや正規表現の式展開 `:"#{@a}"`、`private` など。一覧は言語仕様の「サポートされていないRuby構文」。
- **入力に入れられない値を比べる**: 配列・ハッシュ・`self`・正規表現・定数を `==`・`!=`・`>`・`<`・`>=`・`<=` の左か右に書く式（`[1] == @s`、`@s > self`）と、`nil` の大小（`@s > nil`）は、その文のエラーにする（`operators.js` の `isComparison`・`_isComparable`。文は上の表の `compareWhole`・`compareOther`）。そのまま入力に置くと値が消え、`@s == self` が黙って `@s == 0` に変わるため。`==`・`!=` の `nil` だけは、`""` と注釈 `@ruby:nil` で表してブロックにする（P9）。条件の中（`if @s == self`・`wait until @s == self`・`@s == self && @x`）でも同じエラーにする。`visitCallNode` がその場で投げ、「条件が真偽値ではない」（`==` を使うよう勧める文）にはしない。シンボルとの大小（`nil > :a`）は、P7 の `symbolCannotCompare` のまま。
- **ブロックにならない値を演算に使う**: 式展開のあるシンボル・正規表現・コマンド（`:"a#{@x}"`、`/a#{@x}/`、`` `a#{@x}` ``）は値にならない（式展開の文字列 `"a#{@x}"` はつなぐブロックになる・P10）。比べる式（`@b == :"a#{@x}"`）やほかの演算・メソッド・My Block の呼び出し・`super(...)` の相手や引数に使うと、入力に置く前にその文の「命令がまちがっています」にする（`visitCallNode`・`_handleSuper`）。終わりの無い範囲（`1..`・`..2`）も同じ（`visitRangeNode`）。範囲の端は「乱数」の数の入力に入るので、数か値のブロック（`@a`・`@a + 1`）だけ。かっこで囲んだ端（`1..(@a + 1)`・`1..((2))`）は、中の 1 つの値を入力に入れる（生成器はかっこを付けずに `1..@a + 1` と書く）。前に置くブロックが要る値（`gets.to_i`・値を返す My Block `foo(3)`）も端にできず、その文のエラーになる。先に変数に入れる（`@n = gets.to_i` のあと `rand(1..@n)`）。端がそれ以外（`rand(self..2)`・`rand(1..:a)`・`rand(nil..2)`・`rand(true..2)`・`rand("a".."z")`・`rand([1]..2)`・`rand((@a = 1)..2)`）の範囲は「乱数」にせず、その文の「命令がまちがっています」にする（`_rangeEndValue`・`_isRangeEnd`）。範囲は `when` の値にもできず、`when` の行の「命令がまちがっています」になる（行の終わりの `when 1..` は、次の行までが範囲になる）。

**往復の例**: なし（エラーになり、ブロックは作られない）。

```ruby
foo.bar(1)
```

- エラー: 「「foo.bar(1)」は命令がまちがっています。」

**テスト**: `ruby-to-blocks-converter/error-message-hints.test.js`、`form-without-block-message.test.js`、`call-on-array-result.test.js`、`ruby-roundtrip/return-value-as-string.test.js`、`interpolated-string-operand.test.js`、`operators/comparison-non-value.test.js`、`parameter-shape.test.js`、`block-parameter-count.test.js`、`range-end.test.js`、`nested-error-statement.test.js`、`orphan-blocks.test.js`、`visibility-modifiers.test.js`、`ruby.test.js`、`ruby-roundtrip/break-next-redo-retry.test.js`、`begin-rescue.test.js`、`multiple-assignment.test.js`。

### P18. 値だけの行（素のリテラル）を代入に変える

**Ruby で書きたいこと**: 文字列や数だけの行（`"Jimmy"`、`42`、`[1, 2]`）。Ruby では何もしないが、書いてあれば消えないようにしたい。

**Scratch での表し方**: 「何もしない値」のブロックは無いので、変数 `__lit_<番号>__1_` への代入にする（内部の名前 `_lit_<番号>_` がローカル変数の名前の形に変わるため、両側に `_` が 2 つ付く）。注釈は `@ruby:literal:string` / `integer` / `float`。配列はリスト `__lit_<番号>__1_` の「すべて削除」（`@ruby:literal:array`）と「追加する」。生成器は値だけを書く。

**往復の例**:

```ruby
"Jimmy"
42
[1, 2]
```

- 同じコードに戻る。

**できないこと**: シンボルだけの行はエラー（P17）。配列だけの行の要素は数・文字列・値のブロック（`[@x, 1 + 2]`）だけで、ほかの要素（`[(@a = 1)]`、`[:a]`、`[nil]`）はその行の「命令がまちがっています」のエラー。

**テスト**: `ruby-to-blocks-converter/index.test.js`、`ruby-to-blocks-converter/orphan-blocks.test.js`、`ruby-to-blocks-converter/literal-element-not-a-value.test.js`。

### P19. 拡張機能のメソッドと、標準のブロックの部品を使う引数（メッシュの値つきメッセージ）

**Ruby で書きたいこと**: 拡張機能のブロック。例: `mesh.broadcast("chat", "hello")`（値といっしょにメッセージを送る）と `mesh.message_value`（メッセージの値）。

**Scratch での表し方**: 拡張機能は事前定義レシーバー（`mesh` など。`.claude/rules/scratch-gui/extension-ruby-policy.md`）のメソッドにする。レシーバーは変数ではなく、レシーバーなしの呼び出し `mesh` として構文木に現れ、いったん `ruby_expression` のブロックになる。メソッドの変換器がそれを拡張機能のブロックに変える（`changeRubyExpressionBlock`）。

- **メッセージの引数**: 「(メッセージ1 ▼) といっしょに ( ) を送る」のメッセージは、標準の「送る」と同じ `event_broadcast_menu` の影（フィールド `BROADCAST_OPTION`）にする。VM の拡張機能の引数の型 `broadcast`（Smalruby が `runtime.js` に足したもの）で、引数名を `BROADCAST_INPUT` にする。変換器は `event.js` の `broadcast` と同じように、文字列ならメッセージを探す（無ければ作る）、ブロックならそのブロックを差しこむ。生成器は `event_broadcast_menu` の生成器をそのまま使う。
- **値の引数**: 値は文字列にして送るので、テキストの入力にする。数（`mesh.broadcast("a", 42)`）は数字の文字列 `"42"` のテキストにする。受け取った側は Scratch の値の扱いで数として読めるので、計算はそのまま動く。
- **注釈は使わない**: ブロックとメソッドが 1 対 1 なので、注釈なしで戻る。

**往復の例**:

```ruby
mesh.broadcast("chat", "hello")
mesh.broadcast("chat", mesh.sensor_value("score"))
say(mesh.message_value)
```

- 同じコードに戻る。

**できないこと**: `mesh.broadcast("chat", 42)` は `mesh.broadcast("chat", "42")` に戻る（値は文字列で送るため）。引数の数がちがう（`mesh.broadcast("chat")`）、メッセージが数（`mesh.broadcast(1, "x")`）はエラー（P17）。

**テスト**: `ruby-to-blocks-converter/mesh_v2.test.js`、`ruby-roundtrip/extension_mesh.test.js`、`furigana-annotator.test.js`。

**気をつけること**: テキストの入力に数を入れるときは、数字の文字列にしてから入れる。`_addTextInput` に数をそのまま渡すと、入力が空のままになり、数が黙って消える。表の `textArg(..., { number: true })` は数を数字の文字列にして入れる（`translate.call(1, "ja")` の言葉は `"1"` になり、`translate.call("1", "ja")` に戻る。`ruby-roundtrip/translate-table.test.js`）。

**気をつけること**: 値のブロック（reporter）の生成器は `[コード, Generator.ORDER_xxx]` を返す（文の生成器のように `` `...\n` `` の文字列を返さない）。文字列を返すと、`say(...)` などの値の場所に入れたときに Ruby が壊れる（`say(b)`）。LEGO BOOST の `boost_getMotorPosition` / `boost_seeingColor` / `boost_getTiltAngle`、WeDo 2.0 の `wedo2_isTilted`、micro:bit の `microbit_isButtonPressed`、micro:bit More の `microbitMore_getPinEventValue`（`microbit.value_of(...)`）がこの形だったのを直した（`ruby-roundtrip/boost-table.test.js`・`wedo2-table.test.js`・`microbit-table.test.js`・`microbit-more-table.test.js` で往復を確かめる）。

**気をつけること**: ハットのメニューの引数に値のブロックを受け付けるなら、そのブロックをメニューの入力に入れる。入れないと、どこにもつながらないブロックが残る。EV3 の `ev3.when_button_pressed(...)`（と v1 の `self.when(:ev3_button_pressed, ...)`）がこの形だったので、文字列だけを受け付ける形にした（生成器はいつも文字列を書く）。ブロックや数を書くとエラーになる（`ruby-to-blocks-converter/ev3.test.js`）。メニューに無いポートは `"-1"` になる（ほかの EV3 のポートと同じ）。

**気をつけること**: 数の入力の引数は確かめる（`numberArg` は数・値のブロックだけを受け付ける）。確かめないと、文字列（`akadako.set_pwm_duty("10", "25")`）がその入力の無いブロックになる。AkaDako（g2s）の数の引数（`set_pwm_duty` の値・`servo_turn` の角度と速さ・NeoPixel の長さ・位置・明るさ・ずらす数・`i2c_read` の長さ・`number_at` / `splice_numbers` の位置と数）がこの形だったので、文字列はエラーにした（`ruby-to-blocks-converter/g2s.test.js`）。`unchecked(...)` は NeoPixel の色だけに残っている。

### P20. 定義ブロックの名前と「画面を再描画せずに実行する」

**Ruby で書きたいこと**: 定義ブロック（ブロックを作る）の名前と設定を、Ruby の `def` で書く。名前が数字で始まる・予約語のものもある。

**Scratch での表し方**: 定義ブロック（`procedures_definition` と `procedures_prototype`）。名前は `proccode` の言葉、「画面を再描画せずに実行する」は `procedures_prototype` の `mutation.warp`（`"true"` / `"false"`。読みこんだ作品では真偽値のこともある）。

- **名前**: 生成器は `proccode` の言葉（`%s` / `%b` を除く）を `_` でつないでメソッド名にする（`'1 文字えらぶ %s'` → `1_文字えらぶ`）。名前が数字で始まるか予約語のときは前に `_` を付け、1 けたの数字（`_1`〜`_9` は番号指定パラメータ）には `__` を付ける。もとから `_` で始まる同じ形の名前には、もう 1 つ付ける（`_1x` → `__1x`）。変換器は逆に付けた分を取る。この対応は `src/lib/ruby-method-name.js` の 1 か所（`rubyMethodNameOfProccode` / `blockNameOfRubyMethodName`）にあり、生成器 `procedure.js` と、変換器が `proccode` からメソッド名を求める所（`variable-utils.js` の `_isProcedureCallWithReturnValue`・`my-blocks.js`・`return-value-temps.js` の `_procedureNameOfCall`）が使う。変換器の手続きの表（`_context.procedures`）と `_return_<メソッド>_`・`@ruby:return:<メソッド>` は Ruby のメソッド名（`_1_文字えらぶ`）のまま。
- **注釈の名前**: `@ruby:return:<メソッド>` のメソッド名は日本語のこともあるので、生成器は `\w+` ではなく `[^:,\s]+` で読む（`\w` は日本語に当たらず、`return` のある日本語の名前のメソッドで、初期化と控えのブロックが Ruby に出ていた）。
- **画面を再描画せずに実行する**: 生成器は `without_screen_refresh def foo ... end` と書く（Ruby の `private def foo` と同じ形。`def` はメソッド名のシンボルを返すので、Ruby として正しい）。変換器は解析の段（`parse-stage.js`）で、この呼び出しを中の `def` に置きかえ（`screen-refresh-defs.js` の `unwrapWithoutScreenRefreshDefs`）、`def` を `_context.warpDefNodes` に覚える。分析・class / module・コメント・ブロックの中の `def` の検査は、ふつうの `def` として見る。`my-blocks.js` が `warp` を `"true"` にする（呼び出しのブロックの `mutation.warp` も同じにする）。module のメソッド（ほかのスプライトの module を読むときも）も同じ。注釈は使わない（Ruby だけで書く人も書けるように、Ruby の形で表す）。smalruby3 gem では `without_screen_refresh` は名前を返すだけのクラスメソッドで、メソッドはふつうに動く。

**往復の例**:

```ruby
without_screen_refresh def _1_文字えらぶ(n)
  say(n)
end

_1_文字えらぶ(1)
```

- 定義ブロック「1_文字えらぶ (n)」（画面を再描画せずに実行する）と、その呼び出しになり、同じコードに戻る。

**できないこと**: 名前の中の空白は `_` になり、ブロックに戻しても `_` のまま（「1 文字えらぶ」は「1_文字えらぶ」になる）。`-` などメソッド名に使えない記号の入った名前は、そのまま書くので Ruby の文法エラーになる。自分で `def without_screen_refresh` を定義したコードでは、`without_screen_refresh def foo` をその呼び出しとして読む（置きかえない）。日本語モードは `without_screen_refresh def` を読めない。

**テスト**: `ruby-roundtrip/my-block-warp-and-name.test.js`、`ruby-roundtrip/my_blocks.test.js`。

### P21. Studuino モードのポートの設定（`studuino do`）と部品の呼び出し

**Ruby で書きたいこと**: Studuino モードの作品の、ポートにつないだ部品（入出力の設定）と、その部品を動かす・読むこと。例: `studuino do` の中の `light_sensor :A6` と、`studuino.light_sensor`・`studuino.dc_motor(:M1).speed = 80`。

**Scratch での表し方**: ポートの設定はブロックではなく、作品の `extensionStorage.smalrubotS1`（`docs/studuino-mode/README.md` の「保存の形」）。部品はポートのメニューを持つ部品のブロック（`smalrubotS1_studuino*`）。

- **宣言**: 生成器は、Studuino モードのときだけ、ステージのコードの先頭に `studuino do ... end` を設定から書く（`ruby-generator/smalrubot_s1.js` の `studuinoDeclaration_` を `code-finisher.js` が呼ぶ）。変換器は、変換の前（分析の段）にステージの一番外の `studuino do` を読み（`studuino-mode.js` の `_analyzeStuduino`）、ブロックは作らず、ブロックを書きこむときに設定を置きかえて Studuino モードにする（`target-applier.js` から `_applyStuduinoSettings`）。`visitCallNode` の先頭で `studuino do` を飛ばす（`_visitStuduinoDeclaration`）。注釈は使わない（設定は `extensionStorage` にあるので）。
- **部品の呼び出し**: `studuino.<部品の内部の名前>`、同じ種類の部品が 2 つ以上なら `studuino.<部品の内部の名前>(:<ポート>)`。メソッドの名前にポートを入れない（gem で部品の種類ごとに 1 つのメソッドにするため）。生成器は、その種類の部品がちょうど 1 つつながっていて、それがブロックのポートのときだけポートを省く（`studuino-ruby.js` の `partCallCode`）。部品・メソッド・opcode・引数の表は `src/lib/studuino-ruby/studuino-ruby.js` の 1 か所にあり、生成器・変換器・ふりがなが使う。`studuino.led(:A0)` はいったん `ruby_expression`（文字は `studuino.led(:A0)`）になり、続く `.on` の変換器が部品のブロックに変える。通常モードの命令（`studuino.turn_led_on(:left)` など）とは名前が違うのでぶつからない。古い `studuino.led("left", true)`（引数 2 つ）も、引数の数で部品の呼び出しと分かれる。
- **宣言が無いとき**: 宣言が無いコード（スプライト・宣言を消したステージ）は、いまの作品の設定を宣言とみなす。通常モードは決まったポート（`DEFAULT_PORTS`）を使う。

**往復の例**:

```ruby
studuino do
  dc_motor :M1, calibration: 90
  dc_motor :M2
  light_sensor :A6
end

when_flag_clicked do
  if studuino.light_sensor < 300
    studuino.dc_motor(:M1).forward
  end
end
```

- 同じコードに戻り、ポートの設定は M1・M2 = DC モーター（M1 は補正 90）・A6 = 光センサーになる。

**できないこと**: `studuino do` の中に部品の宣言以外は書けない。つないでいないポートの部品・ポートに合わない部品・ポートを省いたのにその部品が 2 つ以上か 1 つもない・シンボルでないポート・知らない部品・同じポートの 2 回の宣言・範囲の外の補正値・ステージ以外や一番外でない `studuino do`・Studuino モードでの通常モードの呼び出し（`studuino.action(...)`）はエラー（P17）。`x = studuino.led(:A0)` のように部品だけを値にすると `ruby_expression` のまま残る（`studuino` だけを書いたときと同じ）。

**テスト**: `ruby-roundtrip/studuino-mode.test.js`、`furigana-annotator.test.js`。

### P22. 配列を受け取るメソッドの引数

**Ruby で書きたいこと**: 配列を引数に渡し、メソッドの中で配列として使う（`goukei(@a)` と `def goukei(data)` の中の `data[i]`・`data.length`）。日本語モードの `関数 goukei(data):` と `goukei(Data)` も同じ。

**Scratch での表し方**: 「ブロックを作る」の引数は数・文字列だけで、リストを渡せない。リストを値として渡すと中身をつないだ文字列（`"10 20 30"`）になり、メソッドの中の `data[i]` が「何文字目」になっていた。そこで、配列を受け取る引数は、**メソッドのローカルのリスト**（P1 の `_data_<番号>_`）にする。

- **どの引数か**: 呼び出しのどれかが、その位置にリスト（リストとして使う `@a` / `$a`、ローカル変数の配列 `a`、または配列を受け取る引数）を渡していれば、その引数は配列を受け取る。分析の段が呼び出しの引数を集め（`procedures.callArguments`）、変換器が決める（`analyze-stage.js` の `_listParameterIndexes`。引数から引数へ渡す `goukei(data)` も、くり返し広げて決める）。ローカル変数は、呼び出しのあるメソッド・イベントの中での使い方で見る（`_localUsesOf`）。まわりのブロックの引数（`@b.each do |a|` の `a`）は、同じ名前の配列があっても配列と見なさない。`def self.goukei(data)` の定義も同じように扱う。
- **定義側**: 引数の名前は定義のブロックにそのまま残る。メソッドの中で引数を読むところは、リスト `_data_<番号>_` を読むブロック（`@ruby:lvar:data:<番号>`）にする（`variable-utils.js` の `_listOfParameter` / `_listOfParameterRead`）。添字・長さ・追加などはローカルのリストと同じ。
- **呼び出し側**: 呼び出しの前に、渡す配列をリストへ写す 2 つのブロックを置く。「(リスト) のすべてを削除する」と「(配列の長さ) 回繰り返す: (配列) の ((リストの長さ) + 1) 番目を (リスト) に追加する」。数える変数が要らない形。2 つとも `@ruby:list_arg:<メソッド>:<引数>` を付け、生成器は何も書かない（`data-list.js` / `control.js`）。呼び出しの引数の場所には、いままでどおり配列（リストの中身）を置くので、生成器は `goukei(@a)` と書く。ローカル変数の配列を読むブロックは変換の途中では変数 `_a_1_` を読む形なので、呼び出しを作るときにリストを読むブロックへ直す（`my-blocks.js`。`say(a)` のようなほかの読み取りは `target-applier.js` が直す）。
- メソッドの中から同じ引数をそのまま渡す（自分を呼ぶ `goukei(data)`）ときは写さない（同じリストなので）。
- `elsif` の条件で呼ぶときは、写すブロックが `else` の中の `if` の前に入る。生成器は、条件の中のほかのメソッドの呼び出しと同じく、これらを飛ばして `elsif` に戻す（`control.js` の `isElsifConditionCall`）。

**名前と注釈**: リストは P1 のローカルの名前 `_<引数>_<番号>_`。注釈は `@ruby:lvar:<引数>:<番号>`（読むところ）と `@ruby:list_arg:<メソッド>:<引数>`（写すブロック）。

**往復の例**:

```ruby
def goukei(data)
  @s = 0
  @i = 0
  while @i <= data.length - 1
    @s = @s + data[@i]
    @i += 1
  end
  return @s
end

@a = [10, 20, 30]
@r = goukei(@a)
```

- 同じコードに戻る。ブロックで動かすと `@r` は 60 になる。

**できないこと**: 配列を受け取る引数に、ほかの呼び出しで数や文字列・配列のリテラルを渡す形（`f(@b)` と `f(3)`・`f([1, 2])`）は、その行のエラー（`listArgumentNotArray`。「配列を入れた変数を渡してください」）。ローカル変数の配列（`f(b)` と `f(3)`）と `def self.f` も同じで、メソッドの中で引数を `say(x)` のように読むだけのときもエラーになる。写して渡すので、メソッドの中で配列を変えても（`data.push(1)`）呼び出し元の配列は変わらない（Ruby は同じ配列を変える）。引数のリストはメソッドに 1 つだけなので、メソッドの中から自分を別の配列で呼ぶ（再帰）と、呼び出し元の引数のリストも写しかえられる（ローカル変数と同じ）。

**テスト**: `ruby-roundtrip/list-argument.test.js`（往復・ブロックの形・エラー・VM で動かした値・ローカル変数の配列・`def self.f`・日本語タブのプログラム）。

## 注釈 `@ruby:*` の一覧（仕様）

「書く」はその注釈を作るところ、「読む」は使うところ。変換器・生成器は `packages/scratch-gui/src/lib/` の `ruby-to-blocks-converter/` と `ruby-generator/` のこと。

| 種類 | 形 | 書く | 読む | 例 | パターン |
|---|---|---|---|---|---|
| `@ruby:lvar` | `@ruby:lvar:<名前>:<番号>` | 変換器 `variables.js` / `variable-hash-ops.js` / `smalruby-ruby.js` | 生成器 `data.js` / `data-list.js` / `variables.js` | `@ruby:lvar:a:1` | P1 |
| `@ruby:return` | `@ruby:return:<メソッド>`、`:<番号>`（控え）、`:initialize`（初期化） | 変換器 `my-blocks.js` / `ast-handlers/expressions.js` | 生成器 `data.js` / `procedure.js` / `control.js`、変換器 `finish.js`（`ruby_*` を残してよいか） | `@ruby:return:foo:1` | P2 |
| `@ruby:return-bare` | `,@ruby:return-bare`（`@ruby:return` に足す） | 変換器 `expressions.js` | 生成器 `data.js` | `return` | P2 |
| `@ruby:return-paren` | `,@ruby:return-paren` | 変換器 `expressions.js` | 生成器 `data.js` | `return (x + 1)` | P2 |
| `@ruby:nil` | `@ruby:nil`（`@ruby:return` に足す。`nil` と比べる「=」には単独か `@ruby:operator:!=` に足す） | 変換器 `my-blocks.js` / `expressions.js` / `operators.js` | 生成器 `data.js` / `operators.js`、VM `koshien/index.js`（練習ゲーム） | `return nil`・`@a == nil` | P2・P9 |
| `@ruby:list_arg` | `@ruby:list_arg:<メソッド>:<引数>` | 変換器 `my-blocks.js` | 生成器 `data-list.js` / `control.js`（何も書かない） | `@ruby:list_arg:goukei:data` | P22 |
| `@ruby:array` | `literal:<個数>` / `literal:element` / `index` / `index:or` / `delete_at:last`（読むだけ: `delete_at:random` / `insert:last` / `insert:random`） | 変換器 `variables.js` / `variable-list-ops.js` / `variable-hash-ops.js` / `operators.js` / `operators-math.js` | 生成器 `data-list.js` / `operators.js` / `operators-math-gen.js` | `@ruby:array:literal:3` | P4 |
| `@ruby:list_ref` | `@ruby:list_ref:KEYS\|VALUES:<リストの ID>:<名前>` | 変換器 `smalruby-ruby.js` | VM `scratch-vm/src/extensions/smalruby_ruby/block-method-executors.js` | `@ruby:list_ref:KEYS:abc:_hash_h_keys_` | P13 |
| `@ruby:hash` | `literal:<組の数>` / `literal:values` / `literal:key:sym\|str` / `literal:value` / `get:sym\|str` / `set:sym\|str` / `set:delete:value` / `set:delete:key` / `set:push:key` / `set:push:value`（前の形だけ） / `length` / `key?[:sym\|:str]` | 変換器 `variables.js` / `variable-hash-ops.js` / `variable-list-ops.js` | 生成器 `data-list.js` | `@ruby:hash:get:sym` | P5 |
| `@ruby:class` | `@ruby:class` / `@ruby:class:<部分>,...`（`<=親`・`name=`・属性名・`attr_accessor=a+b`・`include=M`） | 変換器 `class-visitor.js`（スプライトのコメント） | 生成器 `index.js` / `class-wrapper.js` / `code-finisher.js`、GUI `settings-menu.jsx` / `mobile-drawer.jsx` | `@ruby:class:<=//Smalruby3/Sprite,name=Cat` | P6 |
| `@ruby:initialize` | `@ruby:initialize:args=(<引数>),super` / `super=(<引数>)` / `attr=<名前>+<名前>`（initialize で値を入れた attr_accessor の変数） | 変換器 `initialize-handler.js`（スプライトのコメント） | 生成器 `class-wrapper.js` / `code-finisher.js` | `@ruby:initialize:args=(a),super` | P6 |
| `@ruby:module_source` | `@ruby:module_source:<module>`、`:super_of:<元の名前>` | 変換器 `class-visitor.js` | 生成器 `procedure.js`、`src/lib/module-sync.js`、変換器 `module-visitor.js`、GUI `settings-menu.jsx` / `mobile-drawer.jsx` | `@ruby:module_source:Walk` | P6 |
| `@ruby:module` | `<利用者の文>\n@ruby:module:<module>` | 変換器 `comment-handler.js`（スプライトのコメント） | 生成器 `code-finisher.js` | `@ruby:module:Walk` | P6・P14 |
| `@ruby:super` | `@ruby:super` / `@ruby:super:forwarding`（値なら `,@ruby:return:<名前>`） | 変換器 `ast-handlers/expressions.js` | 生成器 `procedure.js` / `control.js` | `@ruby:super:forwarding` | P6 |
| `@ruby:symbol` | `@ruby:symbol:<名前>` / `@ruby:symbol:var` | 変換器 `variable-utils.js` / `looks.js` / `operators.js` / `my-blocks.js` / `expressions.js` | 生成器 `looks.js` / `operators.js` / `data.js` / `data-list.js`、変換器 `node-type-checks.js` | `@ruby:symbol:hello` | P7 |
| `@ruby:regexp` | `@ruby:regexp:literal` | 変換器 `variables.js` | 生成器 `data.js` | `@ruby:regexp:literal` | P8 |
| `@ruby:literal` | `true:<番号>` / `false:<番号>` / `string` / `integer` / `float` / `array` | 変換器 `ast-handlers/expressions-literals.js` / `finish.js` | 生成器 `operators.js` / `data.js` / `data-list.js`、変換器 `node-type-checks.js` / `block-utils.js` | `@ruby:literal:true:1` | P9・P18 |
| `@ruby:number` | `@ruby:number:<入力の名前>`（1 行に 1 つ。ほかの注釈のあと） | 変換器 `finish.js` | 生成器 `text.js`（`ruby-markers.js` の `isInfinityNumber`）、警告 `ruby-runtime-warnings.js`（`putsString`） | `@q = Float::INFINITY` | P9 |
| `@ruby:variable_condition` | `@ruby:variable_condition` | 変換器 `node-utils.js` | 生成器 `operators.js` | `if @f` | P9 |
| `@ruby:operator` | `>=:<番号>` / `<=:<番号>` / `!=:<番号>` / `=~:<番号>[:receiver]` / `!~:<番号>[:receiver]` / `+=` / `-=` | 変換器 `operators.js` / `motion.js` | 生成器 `operators.js` / `motion.js` | `@ruby:operator:>=:1` | P8・P10 |
| `@ruby:interpolation` | `@ruby:interpolation` | 変換器 `ast-handlers/expressions-literals.js` | 生成器 `operators.js` | `"#{@x}:#{@y}"` | P10 |
| `@ruby:unary_minus` | `@ruby:unary_minus` | 変換器 `operators-math.js` | 生成器 `operators-math-gen.js` | `-@a` | P10 |
| `@ruby:rand` | `@ruby:rand:n` / `@ruby:rand:float` | 変換器 `operators-math.js` | 生成器 `operators-math-gen.js` | `rand(10)` / `rand(@n)` / `rand` | P10 |
| `@ruby:method` | `@ruby:method:<名前>`（`puts` / `print` / `p` / `gets` / `clone` / `wait` / `with_screen_refresh` / `to_s` / `to_i`）、`@ruby:method:empty?:<番号>` | 変換器 `looks.js` / `sensing.js` / `control.js` / `operators.js` / `variable-list-ops.js` | 生成器 `looks.js` / `sensing.js` / `control.js` / `operators.js` / `operators-math-gen.js` / `data-list.js`、変換器 `node-utils.js`（型の推定） | `@ruby:method:puts` | P10・P11 |
| `@ruby:argument` | `@ruby:argument:1:type:Integer\|Float` | 変換器 `looks.js` | 生成器 `looks.js` | `puts(1)` | P11 |
| `@ruby:syntax` | `+=` / `-=` / `*=` / `/=` / `%=` / `elsif:<番号>` / `if_modifier` / `unless` / `unless_else` / `unless_modifier` / `case:<式>:<番号>` / `while` / `wait_until` / `begin_end` / `return` | 変換器 `variables.js` / `ast-handlers/control-flow.js` / `expressions.js` | 生成器 `data.js` / `control.js` / `scrub.js`、変換器 `my-blocks.js` | `@ruby:syntax:elsif:1` | P2・P12 |
| `@ruby:loop_condition_call` | `@ruby:loop_condition_call` | 変換器 `ast-handlers/control-flow.js` | 生成器 `scrub.js` | `while bar(@a) < 3` | P12 |
| `@ruby:begin_loop_body` | `,@ruby:begin_loop_body`（ほかの注釈に足す） | 変換器 `ast-handlers/control-flow.js` | 生成器 `scrub.js` | `begin ... end while` | P12 |
| `@ruby:block_param` | `@ruby:block_param:<番号>:<名前>`（1 行に 1 つ） | 変換器 `smalruby-ruby.js` / `control.js` | 生成器 `smalruby-ruby.js` | `@ruby:block_param:1:i` | P13 |
| `@ruby:comment_position` | `<利用者の文>\n@ruby:comment_position:inline`、`<前の文>\n<うしろの文>\n@ruby:comment_position:inline:last`、中に命令を入れるブロックの最初の行なら `@ruby:comment_position:start` を足す | 変換器 `comment-handler.js` | 生成器 `scrub.js` / `control.js`（`when` / `elsif`）、`src/lib/scratch-blocks-comment-icon-patch.js` | `move(10) # ...` | P14 |

- すべての注釈を読むところ: `src/lib/ruby-markers.js`（ブロックの注釈を読むただ 1 つの関数。生成器・`module-sync.js`・`settings-menu.jsx`・`mobile-drawer.jsx` の「読む」はみなこれを通す。スプライトのコメントの `@ruby:class` / `@ruby:initialize` / `@ruby:module` は生成器がコメント全体の形で読む）、`src/lib/scratch-blocks-comment-icon-patch.js`（注釈だけのコメントのアイコンを隠す）、生成器 `scrub.js`（`#` のコメントから `@ruby:` の行を捨てる）、`scratch-vm/src/engine/comment.js`（注釈のコメントの位置）。
- 一覧がそろっているかは `grep -rhoE "@ruby:[a-z_?-]+" packages/scratch-gui/src packages/scratch-vm/src | sort -u` で確かめる。

## 表のテスト（ブロックの短い記法）

パターンの往復は、ブロックと Ruby を 1 行ずつ並べた表で確かめる。1 行から「ブロック → Ruby」（生成）・「Ruby → ブロック」（変換）・往復の 3 つのテストができるので、新しい形は **先に表に 1 行足して落ちるのを見てから** 変換器・生成器を書く（手順は `.claude/rules/scratch-gui/testing.md` の「新しい opcode はブロック ⇔ Ruby の表から」）。

```js
// packages/scratch-gui/test/unit/lib/ruby-roundtrip/motion-table.test.js
defineBlockRubyTable('Motion blocks ⇔ Ruby', [
    { blocks: 'motion_movesteps(STEPS: 10)', ruby: 'move(10)' },
    { blocks: 'motion_turnright(DEGREES: 10) #"@ruby:operator:+="', ruby: 'self.direction += 10' },
    { blocks: 'data_setvariableto(VARIABLE = @_a_1_, VALUE: "1") #"@ruby:lvar:a:1"', ruby: 'a = 1' },
]);
```

記法の要点（全部は `packages/scratch-gui/test/unit/helpers/block-notation.js` の冒頭）:

| 書き方 | 意味 |
|---|---|
| `opcode(NAME: 値)` | 入力。値はブロック、数（`10`）、文字列（`"hi"`）、変数（`$x` / `@x`） |
| `opcode(NAME = 値)` | フィールド（メニューの値・変数・リスト・メッセージ） |
| `opcode(...) { ... } { ... }` | C 型のブロックの中身（`SUBSTACK`、`SUBSTACK2` の順。`{}` は空） |
| `#"@ruby:..."` | 直前のブロックのコメント（注釈）。行の頭だけに書くとスプライトのコメント |
| `$x` / `@x` | ステージの変数 / スプライトの変数（ローカル変数 `a` は `@_a_1_` と `@ruby:lvar`） |
| 改行・`;` / 空行 | 同じスクリプトの次の文 / 次のスクリプト |
| `math_angle(90)` / `text("hi")` | opcode まで比べる数・文字列（素の `10` はどの `math_*` とも一致） |
| `noshadow <ブロック>` / `shadow <ブロック>` | 影かどうかがふつうと違うブロック（メニュー・数・文字列はふつう影） |

**日本語の列**: 行に `ja`（日本語モードのコード）を書くと、その行は「日本語 → Ruby（`dnclToRuby`）→ ブロック」（`jaToBlocks`）と「ブロック → Ruby → 日本語（`rubyToDncl`）」（`toJa`）も流す。日本語から作った Ruby は `ruby` と空白やかっこが違ってもよく、ブロックが同じであればよい。日本語モードが読むが書かない形（`x ← 1`、行番号、`⎿`）は `jaOnly: 'jaToBlocks'` にする。日本語の表は `test/unit/lib/ruby-roundtrip/japanese-table.test.js`。

```js
{ ja: '表示する(x)', ruby: 'puts(@x)', blocks: 'looks_sayforsecs(MESSAGE: @x, SECS: 1) #"@ruby:method:puts"' },
```

比べないもの: ID、位置、ブロックの後ろに隠れた影、素の数の影の opcode の違い（`math_number` と `math_whole_number` など）。どのスクリプトからもつながらないブロックや、無い変数を指すフィールドがあると、変換の側のテストはその理由で落ちる。カスタムブロック（mutation を持つブロック）とエラーになる形は、いまは `test/helpers/expect-to-equal-blocks.js` で書く。

## 新しい橋渡しパターンを足すときのチェックリスト

- [ ] **先にこの文書を読む**。似たパターンがあれば同じ形（名前・注釈・番号の付け方）にそろえる。
- [ ] **変換器と生成器を対にする**。注釈を書くなら、それを読む生成器を同じ変更で足す。片方だけだと往復が壊れる（`.claude/rules/scratch-gui/ruby-mode.md` の「converter ⇔ generator の対称性」）。
- [ ] **注釈の名前**: `@ruby:<種類>:<値>`。既存の種類に入るなら新しい種類を作らない（例: 演算子は `@ruby:operator`、メソッドは `@ruby:method`、構文は `@ruby:syntax`）。同じ形が 1 つのスプライトに何度も出て区別が要るなら `:<番号>` を付ける。
- [ ] **読む側は `ruby-markers.js` を通す**。コメントの先頭に利用者の文が来ることがあり、ほかの注釈が `,` や空白で続くこともある。生成器は `getCommentText` の文字列を `===` / `startsWith` / `split` で直接読まず、`hasRubyMarker` / `rubyMarkerValue` などで読む（→「[読み方（生成器）](#読み方生成器)」）。表のテストに利用者のコメント付きの行も足す。
- [ ] **形が変わったら注釈を使わない**。利用者がブロックを書きかえたときは、ふつうのブロックとして書く（P2 の `nil`、P10 の `>=` のように、注釈を付けたときの値と比べる）。
- [ ] **名前を予約するなら**: 利用者の名前とぶつからない形にし、この文書の「変換器が使う名前」に足す。変換器と生成器で同じ正規表現を 2 か所に持つときは両方を直す。
- [ ] **できない形はその行のエラーにする**。`ruby_*` のブロックを残さない（P17）。黙って消さない。メッセージは英語と `src/locales/ja.js` の日本語の両方。
- [ ] **テスト**: 先に表（`test/unit/lib/ruby-roundtrip/*-table.test.js`、→「[表のテスト](#表のテストブロックの短い記法)」）に 1 行足し、落ちるのを見てから実装する。表で書けないもの（mutation を持つブロック）は往復（`test/unit/lib/ruby-roundtrip/`）と、変換器・生成器それぞれ（`test/unit/lib/ruby-to-blocks-converter/`・`ruby-generator/`）。エラーになる形もテストにする。
- [ ] **この文書を直す**: パターンを足す・変える・注釈を増やしたら、該当するパターンと「注釈の一覧」を直す。書けることが変わったら言語仕様（`docs/smalruby-language-spec.ja.md`）も直す。不具合を直したときも、考慮漏れだった点をパターンの「できないこと」や説明に足す。

## 日本語モード側の橋渡し

日本語モード（DNCL）⇔ Ruby の変換の工夫は、日本語モードの見直しのときにここへ足す（方針は [`docs/dncl/policy.md`](../dncl/policy.md)）。いまわかっている名前の決まりは次のとおり。

| 日本語モード | Ruby | 決めているところ |
|---|---|---|
| 小文字で始まる名前 `x` | `@x` | `src/lib/dncl/ja-notation-table.js` の `variable` |
| 大文字で始まり、配列として使う名前 `Data` | `@_array_Data_` | 同上 |
| 大文字で始まる、それ以外の名前 `Kosu` | `@_var_Kosu_` | 同上 |
| 大文字で始まる関数の引数 `Data`（`関数 goukei(Data):`） | `_Data`（`def goukei(_Data)`。ブロックの引数も `_Data`） | `packages/ja-notation/src/parameter-name.js`。変換器（`_toSnakeCaseLowercase`）と生成器（`procedure.js` の `toSnakeCaseLowercase`）は、`_` と大文字で始まる引数の名前を小文字にしない（変換器はローカル変数の名前にも同じ関数を使うので、ルビータブの `_Foo = 1` も `_Foo` のまま戻る） |

Ruby から日本語モードに戻すときは `src/lib/dncl/ja-notation-table.js` の逆向きの表（`SMALRUBY_RUBY_TO_JA` の `variable`）が元の名前に戻す。

日本語モードの変換を作り直す（`ja-notation`。[`converter-roadmap.md`](converter-roadmap.md) の 2 章・4 章）ための安全網は 2 つある。

- **表のテスト**の日本語の列（`japanese-table.test.js`。→「[表のテスト](#表のテストブロックの短い記法)」）。日本語が出す Ruby が、変換器の受け付ける Ruby の部分集合であることを確かめる。
- **コーパスとゴールデン**（`packages/scratch-gui/test/fixtures/ja-notation/`。集め方と作り直し方はそこの README）。日本語モードのテスト・`test/fixtures/dncl/`・言語仕様の例から集めた日本語と Ruby のプログラムについて、いまの `dnclToRuby` / `rubyToDncl` の出力（Ruby・日本語・ブロック・誤りの文と行）を記録し、`test/unit/lib/ja-notation/golden.test.js` が差が無いことを確かめる。不具合を直して出力が変わるときは、ゴールデンを作り直して差分を読む。

## License

The documentation is under the same license as the repository.
