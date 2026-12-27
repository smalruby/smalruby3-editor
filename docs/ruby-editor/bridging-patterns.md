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

生成器のブロックごとの読み取りは、`scrub.js` が `Generator` に足す次のメソッドを使う。どれも `@ruby:comment_position:*`（利用者のコメントの位置）を除いた注釈を見るので、利用者がコメントを足しても「このブロックの注釈はこれだけ」が変わらない。

| メソッド | 返すもの |
|---|---|
| `getRubyMarkers(block)` | 注釈の配列 |
| `hasRubyMarker(block, '@ruby:method:clone')` | その注釈があるか |
| `findRubyMarker(block, '@ruby:syntax:case:')` / `rubyMarkerValue(block, '@ruby:symbol:')` | その形で始まる最初の注釈 / そのあとの値 |
| `getRubyMarkerText(block)` | 注釈を `,` でつないだ文字列（注釈の組み合わせ全体を正規表現で見る古い読み方のため） |

この 4 つは、**いまの変数と合わない注釈も除く**（`ruby-generator/current-markers.js` の `currentMarkersOf`）。コードタブのメニューで変数・リストを変えると、ブロックのフィールドだけが変わり、変換器が付けた注釈は残る。注釈の名前だけを読むと、変える前の変数が Ruby に出て、もう 1 度変換したときに変えた分が消える。変数・リストの名前を値に持つ注釈を足すときは、`isAboutVariable` に「どの名前のときに正しいか」を足す。

| 注釈 | 使うのは、ブロックの変数・リストがいま次の名前のとき | 合わないとき |
|---|---|---|
| `@ruby:lvar:t:1` | `_t_1_`（ハッシュは `__hash_t_keys__<番号>_` / `__hash_t_values__<番号>_`） | ふつうの変数・リスト（`@b`）。ほかのローカル変数を選んだら、その `@ruby:lvar` として読む |
| `@ruby:return:foo`・`:initialize` / `@ruby:return:foo:1` | `_return_foo_` / `_return_foo_1_` | ふつうの変数。`return x` の代入なら `@b = x` と `stop("this script")` |
| `@ruby:syntax:+=` など | 代入する変数と、足す式の左の変数が同じ | `@b = t + 1` |
| `@ruby:array:literal` / `@ruby:hash:literal` / `@ruby:hash:set` / `@ruby:hash:get` | 1 行にまとめるブロックのリストが全部そろっている（`blocksOfListLiteral`・`isHashValueRead`） | ブロックを 1 つずつ書く（`t.clear`・`t.push(3)`・`@b.push(4)`） |
| `@ruby:literal` / `@ruby:symbol`（リストのブロック） / `@ruby:case_subject_call`（代入のブロック） | `__lit_<番号>__1_` / `_symbols_` / `_ret<番号>` か `_return_..._` | ふつうの変数・リスト |

- メニューで変えたあと、ローカル変数が Ruby のローカル変数でなくなることがある（`isUnsetLocal`）。代入の前に読むことになった（代入を全部、または最初の代入だけ変えた・`do … end` の中の代入だけが残った）ときと、別のメソッド・別のスクリプトのローカル変数を選んだとき（読むブロックでも、代入するブロックでも。メニューには `_t_1_` と、メソッドの `_t_2_` が並ぶ）。`t` と書くと、変えた分が消えるか、変換できない Ruby になる。
    - 代入するスクリプトが 2 つ以上あり、その中にメソッド（`def`）があるときも、Ruby では別々の変数になる（`isSharedLocal`）。イベントどうしは同じ番号のローカル変数を共有するので、`t` のまま書く。同じ名前を違う種類の値に使い、イベントごとに番号が分かれているときは共有しない。
    - そのローカル変数は、**どのブロックでも `@_t_1_` と書く**（代入もメソッドの中も）。変換器は `t` と `@_t_1_` を別の変数にするので、混ぜて書くと 1 つの変数が 2 つに割れる。
    - 調べるのは、メニューで変えたと分かるローカル変数だけ（`changedLocals`: 注釈といまの名前が合わないブロック・ローカル変数を代入するのに注釈の無いブロック（`[1]`・`split` を入れるリストも）・別のメソッドか別のイベントだけが代入するローカル変数を読む、注釈の無いブロック）。変えていない作品の Ruby は変わらない。
    - 調べるのは、Ruby を作りはじめるとき（`init` の `findUnsetLocals`）。メソッドの Ruby を作っているあいだは、定義ブロックの `next` が外れていて、中が見えない。
    - `@_t_1_` と `t` が同じコードにあるとき、変換器は `t` に 1 を付けず、次の番号にする（→ 下の「番号」）。同じ番号だと、2 つが 1 つの変数になる。
    - そのハッシュは `h` という名前を持たないので、`{a: 1}`・`h[:a]` の形にせず、2 つのリストのブロックを 1 つずつ書く（`hasHashName`）。
- `@b = 5`・`@b += 1` の変数をローカル変数に変えたら、`t = 5`・`t += 1` と書く（`currentMarkersOf` が、そのローカル変数の注釈を足して読む）。
- テスト: `test/unit/lib/ruby-roundtrip/variable-changed-in-menu.test.js`、ブロックを動かした値まで比べる `variable-changed-to-method-local-vm.test.js`。

`getCommentText(block)` の文字列を `startsWith` / `===` / `split` で直接読まない。利用者の文が先に来ると注釈を見落とす。

### 注釈は「形が同じなら戻す」ための手がかり

注釈はブロックの意味を変えない。ブロックの上での動きは、ブロックそのものが決める。生成器は、ブロックが注釈を付けたときの形のままのときだけ注釈を使い、利用者がブロックを書きかえたら、ふつうのブロックとして Ruby にする。

- 例: `nil` を返すメソッドは、返す値を文字列 `""` のブロックにして `@ruby:nil` を付ける。生成器は値がまだ `""` のときだけ `nil` と書く（`data.js` の `data_setvariableto`）。
- 例: `a >= b` の 3 つのブロックには同じ `@ruby:operator:>=:<番号>` を付け、生成器は内側の 2 つが同じ番号の目印を返したときだけ `a >= b` と書く（`operators.js`）。
- 例: `t = 5` の変数をメニューで `b` に変えたら、`@ruby:lvar:t:1` が残っていても `@b = 5` と書く（`current-markers.js`。上の「読み方」）。

## 変換器が使う名前（予約された名前）

Scratch の変数・リストの名前で、Ruby の情報を持たせているもの。利用者がこの形の名前を自分で作ると、変換器がその意味に読むことがある。

| 名前（Scratch 上） | Ruby | 置き場所 | 決めているところ |
|---|---|---|---|
| `_<名前>_<番号>_`（例: `_a_1_`） | ローカル変数 `a` | スプライト（ステージ）の変数・リスト | `constants.js` の `LOCAL_VARIABLE_PATTERN`、`variable-utils.js` の `_lookupOrCreateVariableOrList` |
| `_return_<メソッド>_` | メソッドの戻り値 | スプライトの変数 | `my-blocks.js`、`expressions.js` の `visitReturnNode` |
| `_return_<メソッド>_<番号>_` | 同じ行の 2 回目より前の呼び出しの戻り値の控えと、読む前に同じメソッドがもう一度動くときの控え | スプライトの変数 | `my-blocks.js`、`return-value-temps.js` |
| `last_value`（`last_value2` ...）（Ruby では `@last_value`、ステージでは `$last_value`） | くり返しの引数の最後の値。くり返しの外で「ブロックパラメーター」を読むときだけ、生成器が書く（P13）。変換のあとはふつうの変数 | スプライト（ステージ）の変数 | 生成器 `block-params.js` |
| `_ret<番号>`（Ruby では `@_ret1`） | メソッドブロック（`"ab".reverse` など）の戻り値の控え。`if` になった `case` の式のメソッドの値（P12）と、離れた所で読むまでに変わりうる戻り値（P3）、あとに別の行が書かれる自分で作ったメソッドの値（P3）にも使う | スプライト（ステージ）の変数（配列の戻り値はリスト） | `return-value-temps.js`、`ruby-generator/control.js`、`ruby-generator/kept-return-values.js`、`ruby-generator/kept-call-values.js` |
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
| `_rv_<番号>_` / `_rv_truthy_<番号>_` | 戻り値ブロック（`smalrubyRuby_returnValue` / `smalrubyRuby_returnValueTruthy`）。番号は、値を返すメソッドブロックのもの。生徒が書いた文字列 `"_rv_1_"` と見分けるため、番号の後ろに私用領域の文字（`U+E000`）が付く。直前の行のメソッド呼び出しを埋めこむ（→ P3） | `ruby-generator/smalruby-ruby.js` |
| `U+E002`（コメントの前） | メソッドブロックの行末のコメント。呼び出しを埋めこむ先の行末へ移す（→ P3） | `ruby-generator/scrub.js`（`CALL_COMMENT_MARK`）、`ruby-generator/smalruby-ruby.js` |
| `@ruby:operator:>=:<番号>` などの文字列 | 2 つ以上のブロックで 1 つの演算子を表すとき、内側のブロックが外側へ返す目印 | `ruby-generator/operators.js` |

## パターン

各パターンは「Ruby で書きたいこと／Scratch での表し方／名前と注釈／往復の例／できないこと／テスト」の順に書く。往復の例は、いまのコードで Ruby → ブロック → Ruby を通したもの。

### P1. ローカル変数

**Ruby で書きたいこと**: `a = 1` のような、メソッドやブロックの中だけの変数。

**Scratch での表し方**: Scratch にローカル変数は無い。スプライトの変数を `_<名前>_<番号>_` の名前で作り、それを読み書きするブロックに `@ruby:lvar:<名前>:<番号>` を付ける。生成器は注釈から元の名前 `a` を戻す。

- **番号（スコープ番号）**: スクリプトの一番上と、その中のイベントのブロックは 1 を共有する。`def` はそれぞれ新しい番号になる。スクリプトの外側で使わない名前を、イベントごとに別のもの（文字列とリストなど）として使うときは、その名前を使うイベントごとに番号を分ける。コードにローカル変数 `t` と `@_t_1_`（番号の付いた、同じ名前のインスタンス変数・グローバル変数。リストやハッシュの `@__hash_h_keys__1_` も）の両方があるときは、その番号をどこにも使わず次へ進める（スクリプトの番号も 1 でなくなる。`scopeIndexOfScript`）。番号は変換の前に分析の段（`analysis.js` の `locals.scopeIndexOfDef` / `scopeIndexOfUnit`）がコードの順に決め、変換はそれを読むだけ（`_scopeIndexOfDef`・`_localScopeIndex`）。順番は変換がブロックを作る順と同じにする: module のメソッドは module を書いた所ではなく、class が `include` した所（class の本体より前）で番号を取り、`def initialize` と `self` 以外を受け手にする `def` は番号を取らない。ほかのスプライトから読みこんだ module のメソッドは、この作品のコードの番号の後ろの番号になる。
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
- **メソッドの中身が呼び出し 1 行だけ**（`def bar(n)` の中が `foo(n)` だけ）: `foo` が値を返すメソッドなら、その値が `bar` の戻り値になる。ブロックは `foo` の呼び出し → `_return_bar_ = _return_foo_`（`@ruby:return:bar`）。この呼び出しと、値の場所の変数ブロックには `@ruby:return:foo` を付けない（`super` だけの行は `@ruby:super`。→ P6）。
  - 生成器は、注釈の無い呼び出し（と `super`）の次が戻り値の代入で、その代入が呼び出しの値を読むとき（`kept-call-values.js` の `readsCall`）だけ、呼び出しをキャッシュに入れて値の場所に書く。読まないとき（`foo(n)`・`super(n)` の次の行が `1`）は、呼び出しを 1 行で書く。次が代入かどうかだけで決めると、呼び出しか値の行が Ruby から消える。
  - 注釈を付けると、コードタブで代入を消した・呼び出しを離したときに、値を読むブロックを待ったまま Ruby から消える。注釈が無ければ 1 行で書かれるので、この形には付けない。
  - 行末のコメント（`foo(n) # メモ`）は呼び出しのブロックに付く。呼び出しの行は書かれないので、生成器が次の代入の行末に書く（`callReturnedBy`）。
- **代入の右**（`@r = foo(1)`・`@r += foo(1)`・`self.size += foo(1)`）: 呼び出しだけを書いても値として使う呼び出し（`assignments.js` が `_visitAsValue` で変換する）。呼び出しのブロックを、代入のブロック（`+=` なら「変数を変える」など）の前に置く。そのため、呼び出しの中で左の変数を書きかえると、書きかえたあとの値に足す（`@r = @r + foo(1)` と同じ。Ruby は呼ぶ前の値に足す。言語仕様の「Ruby との違い（注意）」と「戻り値」に書いてある）。
- **値に続けて文字列のメソッドを書く形**（`foo("qa").length`・`foo("qa")[0]`・`.include?("q")`・`.empty?`）: 文字列にも配列にもあるメソッドだが、ブロックではメソッドの値は数か文字列なので、文字列のブロック（「（ ）の長さ」`operator_length`・「（ ）番目（ ）の文字」`operator_letter_of`・`operator_contains`）にする（`variable-hash-ops.js` の `isKnownStringReceiver`）。リストとみなすと、内部の名前 `_return_foo_` のリストを作ってしまう。`foo("qa")[0]` の値は文字列とみなすので、`foo("qa")[0] + foo("b")[0]` はつなぐ（`analysis.js` の `stringKindOf`）。
- **同じ行で 2 回以上呼ぶとき**（`foo(1) + foo(2)`）: 先の呼び出しの値はあとの呼び出しで上書きされるので、`_return_foo_1_ = _return_foo_` のブロックで控えておき、控えを読む。最後の 1 回より前の呼び出しは `@ruby:return:foo:<番号>` になる。番号は文ごとに 1 から数え、メソッド `foo_2` があれば 2 を飛ばす（`_return_foo_2_` は `foo_2` の戻り値の変数なので。`return-value-temps.js` の `_returnValueNumber`）。式の中のかっこに `if` やループがあるとき（`foo(1) + (if … end; foo(3))`）は、その中の文は 1 から数え、かっこのあとは外の文の続きから数える（`core.js` の `_keepMethodCallIndices`）。
- **値を読む前に、同じメソッドがほかの所でもう一度動くとき**（`g(1) + h(2)` で、`h` が中で `g` を呼ぶ）: `_return_g_` も控えの `_return_g_1_` も、`h` の中の文が上書きする。そのときだけ、`g(1)` の値を、ほかの文が使わない番号の控え（`_return_g_<番号>_`・`@ruby:return:g:<番号>`）に入れる（`return-value-temps.js` の `_keepReturnValuesNotOverwritten`）。番号はコードの中で `g` を値として呼ぶ数から始め（文ごとの番号はそれより前）、同じようにメソッドの名前と重なる番号を飛ばす。ループの条件のように同じ呼び出しを 2 回変換しても、同じ番号になる。あいだに `g` が動くかどうかは、分析の段の `procedures.definitions` の `calls`（本体が呼ぶ名前）をたどって決める（`analyze-stage.js` の `_methodsRunInBodiesOf`）。式の中のかっこの `if` の中身（`g(1) + (if … @z = g(2) … end; 1)`）が同じ控えに入れるときも同じ。生成器は番号の控えを書かないので、Ruby には書いたとおりに戻る（呼び出しのあとに別の行が書かれるときだけ、`@_ret<番号>` に控えて書く。→ P3）。
- **呼び出しのキャッシュ（生成器）**: 生成器は `@ruby:return:foo` の `procedures_call` を書くとき、出力せずに `Generator.returnCallCache_['foo']` へ `foo(3)` を入れる。あとで同じ注釈の変数ブロック（`data_variable`）を書くときにキャッシュから取り出し、変数の代わりに `foo(3)` を書く（`procedure.js` / `data.js`）。控えのブロック（`@ruby:return:foo:1`）と初期化のブロック（`:initialize`）は何も書かない。
- **保存すると変数ブロックの注釈は外れる**: sb3 は入力の中の変数ブロック（`data_variable`）をブロックにせず値（primitive）として保存し、読み込むときに別の ID のブロックを作り直す。そのため、値の場所の `_return_foo_` に付けた `@ruby:return:foo` は読み込み直すと無くなる（呼び出しのブロックの注釈は残る）。生成器は、注釈の無い変数ブロックでも、名前が `_return_foo_` ならキャッシュの `foo` を、`_return_foo_1_` なら `foo:1` を取り出して呼び出しを書く（`data.js` の `returnCallKeyOfVariable`）。名前は Ruby の名前ではなく変数そのものの名前で見る（Ruby の名前は、ステージでは `$_return_foo_`、`even?` のような `?` / `!` は `_` に置きかわって `@_return_even__` になり、キャッシュの名前と合わない）。値の場所の変数ブロックの注釈だけに頼る橋渡しは、保存と読み込みで壊れる。
- **`return` があるか**: 定義の中に `return` が 1 つでもあるか（値の無い `return`、`do ... end` や `if` の中の `return` も数える）は、変換の前に分析の段（`procedures.definitions` の `hasReturn`）で `def` ごとに決める。変換の途中に、それまでに作ったブロックの注釈を文字列で探して決めてはいけない（`@ruby:return:foo` を部分一致で探すと、`return` のある `foo_bar` の後に書いた `foo` まで値を返すメソッドになり、初期化のブロックと変数 `_return_foo_` が増えていた）。
- **自分を呼ぶメソッド**（`x = f(n - 1)` のあとに `return 2`）: 値を返すメソッドかどうかは、`def` の本体を変換する前に決めておく。値付きの `return` は分析の `returnsValue`、最後の行の値（`x + 1` など）は `endsWithValue` で分かる。`endsWithValue` は構文木だけで分かる形（変数・リテラル・計算・比べる・`to_s` など）にかぎり、`def` の終わりで本当に値を返したかを確かめ、返していなければ `methodWithoutValue` のエラーにする。どちらでもないメソッド（値の無い `return` だけのものなど）の値を、メソッドの中で使うとエラーになる。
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
- 控えの番号は文ごとに 1 から数える。式の中のかっこ（`foo(1) + (foo(2) + foo(3))`）と `begin ... end` は外の文の一部なので、番号を 1 に戻さない（戻すと、外の `foo(1)` の控えが上書きされる）。
- **`def` より前の呼び出し**（`@a = foo(3)` のあとに `def foo(n)`）: 分析の段が `def` を先に集める（`procedures.definitions`）。ほかのブロックにならない呼び出しで、同じ名前の `def` が 1 つだけ・引数が必須だけで数が合い・`super` を使わず・module の中でないとき、変換器はその表から手続きを先に用意して、呼び出しを My Block の呼び出しにする（`_declareProcedureDefinedLater`）。値として使ったときは値を返すものとして変換し、`def` まで来て値を返さないとわかったら、`def` が先のときと同じ `methodWithoutValue` のエラーにする。引数が真偽値かどうかも `def` で決まり、それより前の呼び出しを直す（自分を呼ぶ呼び出しと同じ）。呼び出し元の引数をそのまま渡していたら（`def bar(x)` の中の `foo(x)`）、`def` が先のときと同じく `x` も真偽値の引数に変え、`bar` の定義と、それより前の `bar` の呼び出しも直す（`updateBooleanArguments`）。真偽値の引数に、それより前で真偽値でない値を渡していたら（`foo(5)`）、`def` が先のときと同じ `invalidMyBlockBooleanArgument` のエラー（「はい」か「いいえ」で答えられる式だけをすすめる文。ほかの引数は `invalidMyBlockArgumentType`）を、その呼び出しの行に出す。Ruby に戻すと、生成器は `def` を先に書く。`move(10)` のように、ほかのブロックになる呼び出しは今までどおり（`def` のあとに書いた `move(10)` だけが My Block の呼び出し）。

**できないこと**（エラーになる形）:

- 値を返さないメソッド（`def foo` の中が `move(1)` だけ）の値を使う形（`@r = foo`・`say(foo + 1)`・`if foo == 1`）。使った行に「「foo」は値を返さないメソッドです。…「foo」の中に、値を返す return を書いてください」（`methodWithoutValue`）を出す。変換器は、値の場所で命令になった呼び出しを控えておき（`my-blocks.js` の `_noteCallWithoutValue`）、変換が「命令がまちがっています」・「条件に使えません」（`conditionIsNotBoolean`）・「メソッドから返せません」（`cannotReturnValue`。別のメソッドの中の `return foo`）のどれか（`isGeneric` の付いたエラー）で止まったとき、エラーの場所の中に控えた呼び出しがあれば、その文に差しかえる（`method-without-value.js`）。エラーになる・ならないは変えない。`return` を足しても直らない形（`if foo` だけの条件・`"a#{foo}"`・`rand(1..foo)`・`return [foo]`）は、元の文のまま。同じ行にほかのまちがいもあるとき（`foo + fooo`・`foo.bar`）は、`def` が先なら `foo` の文が先に出て、`return` を足すともう 1 つのエラーが出る。
- 2 つ以上の値を返す `return 1, 2`、配列・ハッシュ・`self` など、ブロックで値にできないものを返す `return [1]`。
- メソッドの値を、リストやハッシュとして使う形（`foo("qa").push("b")`・`.first`・`.sort`・`.each`・`foo("qa")[0] = "b"`・`foo("qa")["a"]`・`.key?`・`.keys`）。書いた式を示して「メソッドの値をリストかハッシュとして使っています」（`methodValueAsList`。`variable-utils.js` の `_rejectMethodCallAsList`）を出し、内部の名前 `@_return_foo_` は出さない。変数に入れてもメソッドの値はリストにならないので、「変数に入れてから」とは案内せず、リストそのものを変数に入れるよう案内する。`foo("qa").reverse!` は「変数かリストにだけ使えます」（`bangMethodReceiver`）、`foo("qa").index("a")` は文字列の `index` と同じエラー（`stringMethodHasNoBlock`）。
- 配列を返すメソッドの値（`return n.split(" ")`、最後の行の `n.split(" ")`、`@a` がリストのときの `return @a.reverse`、そのようなメソッドを呼ぶ `super(n)`）の `length`・`[0]`・`include?`・`index`。値は項目を空白でつないだ文字列なので、文字を数えると Ruby と違う値になる。`methodValueAsList` のエラーにする（分析の段の `procedures.definitions` の `returnsArray`）。`say(foo("a b"))` のように文字列として読む形は今までどおり。別のメソッドや変数をとおした値（`return foo(n)`・`@w = foo("a b")` のあとの `@w[0]`）は見分けず、文字列として扱う。配列を返すメソッドの値の `.reverse` もエラーにせず、つないだ文字列を逆にする（`foo("ab cd").reverse` は `dc ba`。Ruby は `["cd", "ab"]`）。
- メソッドの値を使った値だけの行（`foo("qa").length`・`foo(1) + 1`）。呼び出しのブロックだけが残って、書いた行が Ruby から消えるので、`@s.length` だけの行と同じ「…は値なので、それだけを命令として書くことはできません」のエラーにする（`valueAsStatement`。`core.js` の `_isValueLeftByLine`）。`foo("qa")`・`foo("qa").upcase` だけの行は、書いたとおりに戻るのでエラーにしない。
- 値を返す呼び出しと、その値を読むブロックのあいだで、メソッドがそのメソッド自身を呼ぶ形（`return fib(n - 1) + fib(n - 2)`、`f` の中の `return g(n) + f(n - 1)`）。中の呼び出しが同じ文をもう一度動かし、`_return_g_`（控えの `_return_g_1_` も）を上書きするので、Ruby と同じ値にならない。ほかのメソッドを通して自分に戻る形（`f` の中の `return g(n) + h(n - 1)` で、`h` が `f` を呼ぶ）も、ほかの文と重ならない控えまで上書きするので、同じエラーにする（`_selfCallBetween`）。文ごとに、値を読む変数ブロックと、同じ印（`@ruby:return:g`）の呼び出しのあいだを調べる（`return-value-temps.js` の `_keepReturnValuesNotOverwritten`）。値をメソッド自身の引数の中だけで読む形（`f(g(n))`・`f(f(n - 1))`）は、呼ぶ前に読むのでエラーにしない。
- 1 行の中で値として使う `super` が 2 つ以上ある形。

**テスト**: `ruby-to-blocks-converter/method-return/method-return1.test.js`〜`method-return5.test.js`、`ruby-generator/method-return.test.js`、`ruby-roundtrip/my_blocks.test.js`、`ruby-roundtrip/method-return-value-shapes.test.js`、`ruby-roundtrip/return-literal-no-orphan.test.js`、`ruby-roundtrip/return-value-used-twice.test.js`、`ruby-roundtrip/return-call-paren-list-and-self-line.test.js`、`ruby-roundtrip/call-before-def.test.js`、`ruby-roundtrip/method-return-from-analysis.test.js`、`ruby-roundtrip/self-call-before-return.test.js`、`ruby-roundtrip/self-call-after-another-call.test.js`、`ruby-roundtrip/return-value-overwritten-in-method.test.js`、`ruby-roundtrip/compound-assignment-call.test.js`、`ruby-roundtrip/last-line-call-of-method.test.js`、`ruby-to-blocks-converter/method-without-return-value.test.js`、`ruby-roundtrip/string-method-of-method-value.test.js`。

### P3. メソッドブロックの戻り値（文字列・配列・ハッシュのメソッド）

**Ruby で書きたいこと**: `"abc".reverse.upcase`、`@a.sort` のような、Scratch に無い文字列・配列・ハッシュのメソッド。

**Scratch での表し方**: Smalruby Ruby 拡張のメソッドブロック（`smalrubyRuby_stringMethod` / `smalrubyRuby_arrayMethod` / `smalrubyRuby_hashMethod`）を文として前に置き、値の場所には「戻り値」ブロック（`smalrubyRuby_returnValue`）を置く。戻り値ブロックは、最後に動いたメソッドブロックの値を返す。

- 生成器は戻り値ブロックを `_rv_<番号>_` と書き（番号は、前にあるいちばん近いメソッドブロックのもの）、最後に直前の行のメソッド呼び出しをその場所へ埋めこむ（`ruby-generator/smalruby-ruby.js` の後処理 `inlineReturnValues`）。あいだに `#` のコメントの行があっても埋めこみ、コメントは上に残す。
  - **行末のコメント**（`@r = @x.reverse # メモ`）は、変換器がメソッドブロックではなく、値を読む文のブロック（`@r` の代入・`if`・`until` など）に付ける（P14 の `_blockOfLine`）。値を `@_ret<番号>` に控える行では、控えを読む行（`@y = ...`）の行末に 1 回だけ書く。生徒が控えの行に書いたコメント（`@_ret1 = @x.reverse # メモ`）は、その代入のブロックに付くので、書いた行に残る。
  - メソッドブロックに `@ruby:comment_position:inline` のコメントが付いている形（前に保存した作品）は、生成器がコメントの前に目印 `U+E002`（`scrub.js` の `CALL_COMMENT_MARK`）を書き、`inlineReturnValues` が呼び出しといっしょに、埋めこんだ先の行末へ移す。値を読む行が無いとき（`@x.reverse # メモ` だけの行）は、その行の行末のまま。コードタブで付けたコメント（注釈が無い）は、これまでどおり行の上に書く。
  - 埋めこむのはメソッドブロックの行だけ。`say("ab" * 3)`・`list("@a").push("ab" * 3)` のように `*` がかっこの中にある行は、値をもう読んだ行なので埋めこまない（次の行の戻り値は、メソッドの呼び出しをもう一度書く）。
- **コードタブで、メソッドブロックのすぐ後ろでない所に戻り値ブロックを置いた形**も、目印の `_rv_` を Ruby に出さない。
  - メソッドブロックが前にあるが離れている・2 回読む: そのメソッドの呼び出しをもう一度書く（`"ab".reverse` → `move(10)` → `say("ab".reverse)`）。`reverse!` などは、もう一度呼ぶと変数がまた変わるので、変数を書く（`say(@x)`）。`say(@x.reverse!)` は変換できないので、すぐ後ろで読むときも同じ（`@x.reverse!` の行を残して `say(@x)`）。リストの `sort!`・`reverse!` の値は `@b.join(" ")`。「戻り値が真?」は `@x != ""` と書く（ブロックでは空の文字列が「偽」だが、`if @x` のブロックでは「真」になるため）。
  - あいだで、その呼び出しの読むものが変わりうるとき: もう一度書くと値が変わるので、メソッドブロックの行で `@_ret<番号>` に控え、読む所では控えを書く（`ruby-generator/kept-return-values.js`。コードを作る前に決める）。

    ```ruby
    @_ret1 = @x.upcase
    @x = "zz"
    @a = [@_ret1]
    ```

    - `reverse!` などは、変えたあとの変数を次の行で控える（`@x.reverse!` と `@_ret1 = @x`）。
    - 配列を返すメソッドは、項目に空白があっても分かれないように、リストに控える（`@_ret1 = @b.sort`、v1 は `list("@_ret1").replace(list("@b").sort)`）。文字として読む所は `@_ret1.join(" ")`、「リスト [a] を戻り値にする」は `@a = @_ret1.reverse.reverse`（`@a = @_ret1` は文字の変数への代入になるため。2 回逆にすると同じ配列に戻る）。
    - 「戻り値が真?」は `@_ret1 != ""`、`empty?` の値なら `@_ret1 == true`。
    - 「変わりうる」と数えるもの（迷うものは控える側にする）:

      | 呼び出しが読むもの | 控えるとき |
      |---|---|
      | 変数・リスト | あいだに、それを変えるブロックがある（代入・`+=`・リストを変えるブロック・`reverse!` など・「リスト [a] を戻り値にする」・拡張機能の、名前で結果を入れるブロック）。C 型のブロックの中と、呼び出す自分で作ったメソッドの中（その先の呼び出しも）も見る |
      | 変数・リスト（ほかのスクリプトが変えるもの） | あいだに、ほかのスクリプトが動けるもの（「待つ」「質問する」・くり返し・拡張機能のブロックなど）があり、それを変えるスクリプトが作品にある。同じスクリプトは、メソッドの中か、クローンがあって全部のスプライト用の変数のときだけ数える |
      | 座標・大きさ・音量など | あいだに、同じ分類のブロックか、ほかのスクリプトが動けるものがある |
      | 「答え」 | あいだに「質問する」か、ほかのスクリプトが動けるものがある |
      | 乱数・タイマー・マウス・拡張機能の値・自分で作ったメソッドの値 | 次の行で 1 回だけ読むとき以外、いつも（同じ行で 2 回読むときも。2 回呼ぶと、別の値になるため） |

    - 戻り値を読むブロックがくり返しの中にあり、メソッドブロックが外にあるときは、くり返しの中のブロックを全部「あいだ」に数える（1 つ前の回に動くため）。「～まで繰り返す」の条件で読むときも同じ。
    - 1 行の Ruby になるブロックの列（`@b = [@b.first, 3]`・`@h[:a] = ...`）の中は「あいだ」に数えない。Ruby タブで書いたコードは、書いたとおりに戻る。
    - `case` の式のメソッドの値を、`case` のあとや `when` の中で「戻り値」で読む所も同じ（P12）。変わりうるときは、`case` の行に書かずに、前の行で控える。

      ```ruby
      @_ret1 = @x.reverse
      case @_ret1
      when "ba"
        @x = "zz"
      end
      say(@_ret1)
      ```

      `case` の式の中で読む分（`when` ごとにある、比べるブロックの左）は、`case` の行の 1 回と数える（`isInSubjectOfCase`）。ほかに読む所が無ければ、`case @x.reverse` のまま。
    - `begin ... end while` の中のメソッドの値を、くり返しのあとや条件で読む所も同じ。中身のブロックは、くり返しの前と中に 2 つあり（P12）、Ruby に書くのは中の分だけなので、2 つの同じメソッドブロックに同じ名前の控えを付ける（`sameMethodBlocksOf`）。前の分だけに付けると、代入の行の無い `@_ret1` を読んでしまう。
    - くり返しの条件のためにもう一度呼ぶ形（`until @x.reverse == "ab"` と、中でも `@_ret<番号>` に入れ直す形）のメソッドは、生成器では控えない。くり返しの前で控えると、条件の値が変わらなくなり、くり返しが終わらない。この値を**くり返しのあとで**「戻り値」で読む所は、メソッドの呼び出しをもう一度書く。そこまでに変数が変わっていると、VM の値と違う。
    - 控えても VM の値と違うことがある形: `split` の値の控えに配列の `[]` を使うと、空白のある項目が分かれる。`lines` の控えを文字として読むと末尾の改行 1 つが、数の文字（`"03"`）を並べた `sort` の控えを文字として読むと頭の 0 が違う。
    - どれも当てはまらなければ、これまでどおり呼び出しをもう一度書く。
  - メソッドブロックが前に無い: 値はまだ無いので、VM が返す値を書く。戻り値は `""`（数と音符の欄では `0`、色の欄では `"#000000"`。`move("")` はエラーになる）、「戻り値が真?」は `false`、「リスト [a] を戻り値にする」は空の配列（`@a = []`、v1 は `list("@a").clear`）。「リスト [ ] を戻り値にする」のリストが空白のときと、「戻り値」「戻り値が真?」だけを単独で置いたとき（何の欄にも入れていないとき）は、何もしないので何も書かない（`false` の行を書くと、変換し直したときに「0 < 0」のブロックになる）。
  - 「前」は、同じ列の上のブロックと、それを囲む C 型のブロックの上のブロックだけを見る。前の C 型のブロックの中・くり返しの 1 つ前の回・ほかの定義の中で動いたメソッドの値は見ない。
- **`!` の付くメソッド（`reverse!`・`delete!`・`gsub!`・`sort!`）の受け手**は、変える変数・リストの**名前**。変換器が作るブロックは名前をフィールド `RECEIVER` に持つが、**パレットから置いてメニューで `reverse!` を選んだブロックは、`RECEIVER` が文字の欄（入力）のまま**。VM はどちらの形も、名前で変数（`String`）・リスト（`Array`）を探す（スプライトのものが先、次にステージ）。生成器（`changedReceiverOf`）も同じ探し方で書く。
  - その名前のものがある: `@r.reverse!`・`@a.sort!`。変換し直すと、フィールドの形になる。同じ名前の変数があるリストは `@_a_list_.sort!`（v1 でも、フィールドの名前は `a` に戻す）。
  - 無い（`hello` のまま置いた）: ブロックは何もしないので、何も書かない。戻り値を読むブロックには、VM と同じ空の値を書く（上の「メソッドブロックが前に無い」と同じ `""`・`0`・`false`。「リスト [a] を戻り値にする」は `@a = [""]`）。
  - 欄にブロックを入れた（変数のブロックなど）: VM はブロックの**値**を名前として探すので、Ruby では書けない。`@r.reverse!` と書くと `@r` が変わってしまうため、`@r.to_s.reverse!` と書き、変換器が直し方の分かるエラーにする（`bangMethodReceiver`）。
- 1 つの文の中で 2 つ以上の値を使うとき（`("ab" * 3).length + "cd".reverse.length`）は「最後に動いた」が正しくないので、それぞれの値をスプライトの変数 `@_ret1` / `@_ret2` に控える（`return-value-temps.js`）。コードで使っている `@_retN` の番号は飛ばす。
  - **`>=` / `<=` では、値を読む「戻り値」が 2 つになる**: 式を写して「>」と「=」の両方に入れるため（P10）。写したほうにも、どのメソッドブロックの値かを覚えておき（`_copyReturnValueSource`。`_cloneBlock` が呼ぶ）、控えるときは両方を同じ控えに替える。写したほうを替え忘れると、「=」だけが最後に動いたメソッドの値を読み、Ruby に戻して変換し直すと値が変わる。
    - メソッドが 1 つだけで、そのメソッドブロックが文のすぐ前にあるとき（`"ab".reverse.length >= 2`）は、「=」の側は「戻り値」のままで正しい。Ruby は `@_ret1 = "ab".reverse` と `@_ret1.length >= 2` になる。
  - **くり返しの条件で控えるとき**（`until @x.reverse.length + @x.upcase.length > 4`）は、控える行をくり返しの前と、くり返しの中の最後の両方に書く。条件は控えを読むだけなので、中で入れ直さないと値が変わらず、くり返しが終わらない（P12 の「ループの条件の中のメソッド呼び出し」）。

    ```ruby
    @_ret1 = @x.reverse
    @_ret2 = @x.upcase
    until @_ret1.length + @_ret2.length > 4
      @x = "abc"
      @_ret1 = @x.reverse
      @_ret2 = @x.upcase
    end
    ```

    - `begin ... end while` では、控える行は `begin` の中の最後にだけ書く（`begin` の中身は条件の前に必ず動くため）。
    - `wait until` で控えるときは、中に行が入るので `until ... end` になる。
  - **控える行より前に、自分で作ったメソッドを呼ぶとき**（`@x.reverse.length + foo(0) + @x.upcase.length`）: 呼び出しは値を読む行に書くので、そのままでは `@_ret2 = @x.upcase` の行が `foo(0)` より先に並び、`foo` が `@x` を変えると、変換し直したときに値が変わる。そこで、呼び出しの値も呼び出しのブロックの所で `@_ret<番号>` に控えて書き、動く順番と行の順番をそろえる（`ruby-generator/kept-call-values.js`。コードを作る前に決める）。**ブロックは変えない**（生成器だけの控えなので、前に保存した作品も正しい Ruby になる）。

    ```ruby
    @_ret1 = @x.reverse
    @_ret3 = foo(0)
    @_ret2 = @x.upcase
    @y = @_ret1.length + @_ret3 + @_ret2.length
    ```

    - 控えるのは、呼び出しのブロックと値を読む文のあいだに、行になるブロックがあるときだけ。式の中のかっこの行（`foo(10) + (@z = @x; 5)`）も同じ。あいだに行が無い形（`foo(0) + 1`・`foo(1) + foo(2)`・`foo(0) + @x.upcase.length`）は、書いたとおりに戻る。
    - 控えた呼び出しの引数の中の呼び出し（`bar(foo(0)) + ...`）は、控えの行に書く（`@_ret3 = bar(foo(0))`）。
    - `case foo(4)` で、`when` の値の行があとに書かれるときも控え、`case @_ret3` になる。
    - `case` の式のメソッドブロック（`case @x.reverse`）は `case` の行に書くので、`when` の値の `foo("q")` を控えた行や、かっこの行（`when (@x = "b"; 1)`）が先に並ぶと、式の値が変わる。そのあいだに値を変えうる行があるときだけ、式の値も `@_ret1 = @x.reverse` の行に書き、`case @_ret1` にする（`kept-call-values.js` の `subjectCallsInLines`）。`when` の値のメソッドを控えただけの行（`@_ret2 = @x.upcase`）は値を変えないので、式は `case` の行のまま。
    - 控えた変数に文字列をつなぐ形（`foo("q") + "-" + ...` が `@_ret3 + "-" + ...` になる）も変換しなおせるように、変換器は、自分で作ったメソッドの値を入れた `@_ret<番号>` を「文字列かもしれない」とみなす（`variable-utils.js` の `_rememberSavedValue`）。ふつうの変数（`@w = foo("q")` のあとの `@w + "-"`）も同じ（P15）。
    - くり返しの条件では、くり返しの前と中の最後の両方に、同じ名前で書く。中の呼び出しのブロックにはメソッドの注釈が無い（`@ruby:loop_condition_call` だけ）ので、くり返しの前の呼び出しと、並びの順とブロックの定義で対にする。画面で変えて対にならないときは控えず、条件の行に書く。
- 式の中のかっこ（`"ab".reverse + ("cd".reverse + "ef".reverse)`）と `begin ... end` の値は、かっこの中では控えず、外の文がまとめて控える（`core.js` の `_visitStatementsInExpression`）。中と外を別々に控えると、同じ番号が重なって値が上書きされる。番号は文ごとに `@_ret1` から使う。
- 配列・ハッシュのリテラルの要素の呼び出し（`@a = [foo(1), "ab".reverse]`）は、リテラルを作るブロックの列の前に置く（`expressions-literals.js` の `_visitElement`）。リテラルと `@h[:a] = ...` は 1 つの文が続きのブロックの列になるので、値を 2 つ以上使うかは列の全部のブロックを見て決める（`_valueBlocksIn`）。`@a = ["ab".reverse, "cd".reverse]` は `@a = [@_ret1, @_ret2]` になる。
- 自分で作ったメソッドの引数の中の値（`foo("ab".reverse.length)`）は、呼び出しのブロックのすぐ前にメソッドブロックがあるので「戻り値」のままでよい。ただし、生成器は `foo(...)` をその値を読む行に書くので、呼び出しからその行までのあいだに別の行を書くとき（`foo("ab".reverse.length) + "abc".reverse.length`）は `"ab".reverse` を埋めこめない。そのときだけ `@_ret<番号>` に控える（`_isCallWrittenAfterAnotherLine`）。あとに行が書かれるときは、生成器が呼び出しも控える（上の「控える行より前に、自分で作ったメソッドを呼ぶとき」）。行を書かないブロック（値を返す呼び出しとその控え・`case` の式の呼び出し・配列の引数の写し）は数えない。`case` の式の中の値は `case` の行に書くので、`when` の値を控える行があっても控えない。引数は呼び出しが動く前に読むので、`f` の中の `f("ab".reverse.length) + "abc".reverse.length` と `f("ab".reverse.length + "abc".reverse.length)` は「自分を呼ぶ」エラーにしない。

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

**配列を変数に入れる**: `$a = "10:3".split(":")` は、メソッドブロックと「リスト [a] を戻り値にする」（`smalrubyRuby_setListToReturnValue`）になり、`$a` はリストになる。`sort`・`reverse`（配列のとき）・`lines`・`keys`・`values` も同じ。

- 変数かリストかは、変換の前に分析が決める（`analysis.js` の `decideArrayResults`）。その名前への代入が全部、配列を返すメソッド（か配列リテラル）のときだけリストにする。文字列や数も入れる（`@a = ""`）・`+=` を使う・`show_variable("@a")` がある・`self.a =` がある名前は、項目を空白でつないだ文字列の変数にする。`reverse` は受け手がリストかどうかで決まる。
- 右辺は配列リテラルのようにブロックを項目の数だけ並べられない（項目の数は動かすまで分からない）ので、専用のブロックが要る。ローカル変数には、ほかの代入と同じく `@ruby:lvar:<名前>:<番号>` を付ける。
- 前からあった同じ名前の変数は、どのブロックも使っていなければ反映のときに消す（`target-applier.js` の `_deleteVariablesReplacedByLists`）。残すと、Ruby に戻したときに `$_a_list_`（→ P4）になってしまうため。コードが `$_a_list_ = ...` と、並んだリストのほうを名指ししているときは消さない。
- v1 は配列が無いので文字列の変数のまま。このブロックは `list("$a").replace("10:3".split(":"))` と書き、読み戻せる。
- **コードタブで、配列を返さないメソッド（`upcase`・`first`・`empty?` など）のあとに「リスト [a] を戻り値にする」を置いた形**は、値を 1 つの項目にして書く: `@a = ["ab".upcase]`、v1 は `list("@a").clear` と `list("@a").push("ab".upcase)`。`@a = "ab".upcase` と書くと変数への代入になり、`a` をリストとして使うほかの行とぶつかってエラーになる。
  - 配列を返すかは、変換器と同じ表 `METHODS_RETURNING_ARRAY`（`smalruby-ruby-definitions.js`）で決める。文字列の `reverse` は、受け手がリストか配列のときだけ配列とみなす。
  - VM（`returnValueItems`）も、配列でない値は空の文字でも 1 項目にする（Ruby の `["".upcase]` と同じ）。空のリストになるのは、前にメソッドが動いていないときだけ。
  - 項目を入れる前にリストを空にするので、同じリストから作った値は先に `@_ret<番号>` に控える（`@_ret1 = @a.empty?` と `@a = [@_ret1]`）。v2 で控えるのは、値の欄に入るブロックになる `empty?` と `[]` だけ。ほかのメソッドは、リストを空にする前に動く。
  - `reverse!` などの変えるメソッドは、その行を残し、変えたあとの変数を項目にする（`@x.reverse!` と `@a = [@x]`）。リストの `sort!`・`reverse!` の値は項目を空白でつないだ文字列なので、`@b.join(" ")` を項目にする。
- **コードタブで、配列の `reverse` と `[]` の受け手に文字列を入れた形**: VM は文字列を空白で分けた項目として読む。`"ab cd".reverse`・`"ab cd"[0]` と書くと文字列のメソッドになるので、`"ab cd".split(" ").reverse`・`"ab cd".split(" ")[0]` と書く（`split` でない配列のあとの `[]` は `.join(" ").split(" ")[0]`）。

**できないこと**: 配列 `[...]` やハッシュ `{...}` に直接メソッドを使う形（`[1, 2].first`、`{a: 1}.keys`）はエラー。先に変数に入れる。値に `!` の付くメソッドを使う形（`"ab".reverse!`、`@x.to_s.reverse!`）もエラー（`bangMethodReceiver`）。メソッドの引数に入った配列の `reverse` を変数に入れる形（`a = data.reverse`）と、値を返すメソッドが返した配列（`@a = foo`）は、リストにならず文字列の変数のまま。

**テスト**: `ruby-to-blocks-converter/interpolation-and-split.test.js`、`ruby-to-blocks-converter/smalruby-ruby.test.js`、`ruby-generator/smalruby-ruby.test.js`、`ruby-roundtrip/smalruby-ruby.test.js`、`ruby-roundtrip/return-value-used-twice.test.js`、`comparison-with-two-methods.test.js`、`ruby-roundtrip/loop-condition-lines.test.js`、`ruby-roundtrip/array-result-to-list.test.js`（VM で動かすテストも）、`ruby-roundtrip/return-value-without-method.test.js`、`ruby-roundtrip/bang-method-from-palette.test.js`（VM で動かす）、`ruby-roundtrip/return-value-variable-changed.test.js`（VM で動かす）、`ruby-roundtrip/case-return-value-changed.test.js`（VM で動かす）、`ruby-roundtrip/trailing-comment-of-method-line.test.js`（行末のコメント）。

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

**できないこと**: 1 つの名前を変数とリストの両方に使う形（`@a = 0` と `@a.push(1)`）はエラー（`variableAndListSameName`）。配列リテラルに直接メソッドを使う形もエラー（`arrayLiteralReceiver`）。要素は数・文字列・値のブロック（`@x`、`1 + 2`、`true` など）・値を返すメソッドの呼び出し（`[foo(1)]`、`["ab".reverse]`）だけで、ほかの要素（代入などの命令 `[(@a = 1)]`、シンボル・`nil`・配列（配列を返すメソッド `["1:2".split(":")]` も）・ハッシュ・`self`）はその行の「命令がまちがっています」のエラー（`wrongInstruction`）。リストに入れられないので、黙って `0` にしない。保存済みのプロジェクトの前の形（添字 `1` に `@ruby:array:delete_at:last`）は、読みこんでもブロックは直らず、動かすと 1 番目の項目が消える（Ruby に戻すと `delete_at(-1)` なので、Ruby とブロックの動きが合わない）。Ruby タブで変換し直すと「（リストの長さ）番目」になる。`-1` 以外の負の添字（`@a[-1]`、`@a.delete_at(-2)`）は「`-1 + 1` 番目」のように数えるので、往復はするが、ブロックとして動かすと Ruby と同じ項目にならない。

**テスト**: `ruby-to-blocks-converter/literal-element-not-a-value.test.js`、`ruby-roundtrip/call-in-literal.test.js`、`ruby-to-blocks-converter/variables/variables-array-global.test.js`、`variables-array-local.test.js`、`ruby-roundtrip/variables-v2-array.test.js`、`ruby-roundtrip/list-index-parens.test.js`、`ruby-roundtrip/list-as-argument.test.js`、`ruby-roundtrip/variable-and-list-same-name.test.js`、`ruby-roundtrip/variable-or-list-kind.test.js`、`ruby-roundtrip/string-letter-index.test.js`、`ruby-roundtrip/list-index-minus-one-table.test.js`、`ruby-roundtrip/list-item-number-table.test.js`、`ruby-roundtrip/list-delete-at-last-vm.test.js`、`ruby-generator/data.test.js`。

### P5. ハッシュ

**Ruby で書きたいこと**: `@h = {a: 1, "b" => 2}`、`@h[:c] = 3`、`@h[:a]`、`@h.length`、`@h.key?(:a)`、`@h.each do |k, v|`。

**Scratch での表し方**: Scratch にハッシュは無い。キーのリスト `_hash_h_keys_` と値のリスト `_hash_h_values_` の 2 つで表す。同じ位置のキーと値が 1 組。シンボルのキーは文字列 `:a`、文字列のキーはそのまま入れる。

| Ruby | ブロック | 注釈 |
|---|---|---|
| `@h = {a: 1}` | キーと値のリストをすべて削除し、組ごとに追加 | `@ruby:hash:literal:<組の数>`（キーの削除）、`@ruby:hash:literal:values`、`@ruby:hash:literal:key:sym` / `key:str`、`@ruby:hash:literal:value` |
| `@h[:a]` | 値のリストの「（キーのリストの中の `:a` の位置）番目」 | `@ruby:hash:get:sym` / `get:str` |
| `@h[:c] = 3` | 値とキーの古い組を削除し、キーと値を追加 | `@ruby:hash:set:sym` / `set:str`、`@ruby:hash:set:delete:key`、`@ruby:hash:set:push:key`、`@ruby:hash:set:push:value` |
| `@h.length` | キーのリストの長さ | `@ruby:hash:length` |
| `@h.key?(:a)` | キーのリストに `:a` があるか | `@ruby:hash:key?:sym` / `key?:str` / `key?` |
| `@h.each do |k, v|` | `smalrubyRuby_hashMethodWithBlock` | `@ruby:list_ref:KEYS:...` / `VALUES:...`、`@ruby:block_param` |

ローカル変数のハッシュは注釈の前に `@ruby:lvar:<名前>:<番号>,` が付く。使われないハッシュの変数（`h`）は最後に消す（`_dropUnusedHashVariables`）。

**往復の例**:

```ruby
@h = {a: 1, "b" => 2}
@h[:c] = 3
say(@h[:a])
say(@h.length)
```

- 同じコードに戻る。

**できないこと**（エラーになる形）: キーがシンボルでも文字列でもない（`hashKeyNotSupported`）、値がハッシュ・配列・`nil`（`@h = {a: {b: 1}}`、`hashValueNotSupported`）、ハッシュのリテラルに直接メソッドを使う（`{a: 1}.keys`、`hashLiteralReceiver`）。ほかのハッシュの展開（`{**@b}`）は、黙って捨てずに「命令がまちがっています」のエラー（`wrongInstruction`）。値が代入などの命令（`{a: (@a = 1)}`）や配列を返すメソッド（`{a: "1:2".split(":")}`）のときは、配列の要素と同じく「命令がまちがっています」のエラー（`wrongInstruction`）。`@h[:a] = (@a = 1)` のように、代入する値が命令やブロックにできない呼び出し（`@h[:a] = @x.bar`）のときも、キーのシンボルではなく、その行の「命令がまちがっています」のエラー。

**テスト**: `ruby-to-blocks-converter/variables/variables-hash-global.test.js`、`ruby-roundtrip/variables-v2-hash.test.js`、`variables-v2-hash-methods.test.js`、`variables-v2-hash-methods-vm.test.js`、`variables-v2-hash-unused-variable.test.js`。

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
- **attr_accessor**: 変換器は `hp`・`self.hp` を `@hp`、`self.hp = 1` を `@hp = 1`、`self.hp += 1`（`-=`・`*=`・`/=`・`%=` も）を `@hp += 1` と同じブロックにする。生成器は注釈の名前を見て、`@hp` を `hp`、`@hp = 1` を `self.hp = 1`、`@hp += 1` を `self.hp += 1` と書く。
  - `attr_reader` は読むだけ、`attr_writer` は入れるだけ。`self.hp += 1` は読んで入れるので、`attr_accessor` でなければ「命令がまちがっています」のエラー。生成器も、できない側は `@hp` のまま書く（`attr_reader :hp` なら `@hp = 1`・`@hp += 1` と `hp`。`_attrReaderNames`・`_attrWriterNames`）。同じ名前を `attr_reader` と `attr_writer` の両方に書くと `attr_accessor` になる。
  - `attr_accessor :x` のように、もとからある命令と同じ名前のときは、`self.x = 1` も `self.x += 1` も変数 `@x` を変える。属性に無い名前の `self.x += 10` は、もとからある命令のまま。
- **initialize**: 中の `@x = 10`（ステージは `$x`）は、ブロックではなく変数の初期値になる（`initialize-handler.js`）。引数と `super` はスプライトのコメント `@ruby:initialize:args=(a, b),super` / `super=(1, 2)` に残す。
  - attr_accessor（`attr_reader` / `attr_writer`）の変数は、initialize に書かなくても変数ができるので、生成器はふだん initialize に書かない。initialize で値を入れた attr_accessor の変数だけ、名前を `@ruby:initialize:attr=hp+mp` に残し、生成器はその変数を initialize に書く。
  - 注釈の部分は、かっこの外の `,` で区切って読む（`super=(foo(1)),attr=hp` の `super(foo(1))` もそのまま戻る）。
- **class の中の順**: 生成器は class の中を `set_xxx`・`def initialize`・`include`・`attr_accessor`・スクリプトの順に書く。変換器は書いた順を持たないので、ほかの順に書いたコード（`attr_accessor` を `def initialize` より先に書くなど）は、往復するとこの順になる。この順に書いたコードは同じコードに戻る。
- **module**: module のメソッドは、include したスプライトの定義ブロックとして作り、`@ruby:module_source:<module 名>` を付ける。生成器はこの注釈の定義ブロックを `module ... end` にまとめて書く。ほかのスプライトの同じ module は `module-sync.js` が同じ内容にそろえる（v2）。そろえるのは、編集した Ruby をブロックへ変える HOC（`ruby-to-blocks-converter-hoc.jsx`）が apply したあと。Ruby タブを離れるときだけでなく、保存・緑の旗など HOC を通る変換のどれでもそろう。この code に無い module を `include` すると、ほかのスプライトのブロックから module の Ruby を作って読みこみ、同じスプライトに書いたときと同じブロックにする（`_importModuleFromOtherSprites`）。名前（メソッドの呼び出し・`@a`・`$a`）の使われ方は、いまのコードと読みこんだ module の両方の分析から見る（`_analyses`）。読みこんだ module のノードの位置は、その module のコードの位置（`_importedModuleOf`）。エラーの文には module のコードを出し、エラーの行は `include` の行にする。module の中の `#` コメントも、同じスプライトに書いたときと同じブロックに付ける（→ P14）。module の前の `#` コメントは、スプライトのコメントに `\n@ruby:module:<module 名>` を付けて残す。
- **super**: スプライトのメソッドが module の同じ名前のメソッドを `super` で呼ぶとき、module 側の定義を `_super_<メソッド>_<番号>_` に名前を変えて作り、`@ruby:module_source:<module 名>:super_of:<元の名前>` を付ける。`super` はその定義の呼び出しブロックになり、`@ruby:super`（引数あり）か `@ruby:super:forwarding`（引数なし）を付ける。値として使う `super` は `,@ruby:return:<名前>` も付く（→ P2）。引数の中の呼び出し（`super(foo(1))`・`super("ab".reverse.length)`）のブロックは、ふつうの呼び出しと同じく `super` の呼び出しの前に置く。値でない引数（`super(@x = 1)`・`super(move(1))`）、module のメソッドより多い引数（`super(1, 2)`）、ブロック（`super(1) { ... }`・`super(&a)`）は「命令がまちがっています」にする。入力に入らない値（`super([1, 2])`・`super(:a)`・`super(nil)`）は、ふつうの呼び出しと同じ `invalidMyBlockArgumentType` のエラーにする。足りない引数は既定の値で埋める（`super()` → `super("")`）。module のメソッドの引数が真偽値（`if n` のように使う）のときは、ふつうの呼び出しと同じく、真偽値のブロックを影なしで入れる。`super`・`super(n)` は呼び出し元の引数も真偽値にし、`super(false)` と足りない引数は空の穴にし（`super()` → `super(false)`）、真偽値でない値（`super(5)`・`super("a")`・`super(nil)`・`super([1, 2])`）は `invalidMyBlockBooleanArgument` のエラーにする（真偽値の入力に文字のブロックが入ると、コードタブがブロックを表示できない）。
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

**テスト**: `ruby-to-blocks-converter/class.test.js`、`class-error-message.test.js`、`initialize-round-trip.test.js`、`module.test.js`、`super.test.js`、`ruby-roundtrip/super-argument-call.test.js`（`super` の引数の中の呼び出し）、`ruby-roundtrip/super-boolean-argument.test.js`（`super` の真偽値の引数）、`ruby-roundtrip-class-attr-accessor.test.js`、`ruby-roundtrip/attr-operator-write.test.js`（`self.w += 1`）、`ruby-generator/class.test.js`、`class-wrapper.test.js`、`code-finisher.test.js`、`module.test.js`、`file-output-patterns.test.js`、`ruby-roundtrip/module-of-another-sprite.test.js`（ほかのスプライトの module の `include` と、変えた module をほかのスプライトにそろえること）。

### P7. シンボル

**Ruby で書きたいこと**: `say(:hello)`、`@s = :abc`、ハッシュのキー `:a`、メソッドの戻り値 `:a`。

**Scratch での表し方**: Scratch にシンボルは無い。

- `say(:hello)` のような引数は、文字列 `hello` にしてブロックに `@ruby:symbol:hello` を付ける。
- 値としてのシンボル（`@s = :abc`）は、ステージのリスト `_symbols_` の「`abc` の位置」ブロック（`data_itemnumoflist`）にし、`@ruby:symbol:abc` を付ける。変数がシンボルを持つときの読み出しは `_symbols_` の項目ブロックにして `@ruby:symbol:var` を付ける。
- 生成器は、文字列がまだ注釈の名前のときだけ `:hello` に戻す。

**往復の例**:

```ruby
say(:hello)
@s = :abc
say(@s)
```

- 同じコードに戻る。ステージにリスト `_symbols_` ができる。

**できないこと**（エラーになる形）: シンボルの計算（`:a + 1`、`symbolCannotArithmetic`）・比べる（`symbolCannotCompare`）・文字列として使う（`symbolNeedsToS`。`:a.to_s` と書く）、シンボルだけの行（命令ではない）。同じ呼び出しのほかの相手や引数が値でない（`(@a = 1)`）、またはブロックにできない（`@x.bar`）ときは、シンボルの案内ではなく、その行の「命令がまちがっています」のエラー（P17）。案内が変わる境目は次のとおり。`say(:a, (@a = 1))`・`@h[:a] = @x.bar`・`say(foo.bar(:a))`・`say((1..3).include?(:a))`・`say(:a + foo(1))` は「命令がまちがっています」。ブロック引数がある呼び出し（`mesh.when_receive(:a) do |x|`・`self.when(:key_pressed, "a") do |x|`）も、引数とブロック引数を両方受ける変換器が無く `.to_s` にしても変換できないので、P17 の「命令がまちがっています」（「ブロック引数の数」）。拡張機能やほかのスプライトの受け手（`text2speech.speak(:hello)`・`koshien.move_to(:a)`・`say(mesh.sensor_value(:a))`・`microbit_more.display_text(:a)`・`say(sprite("Cat").foo(:a))`・`say(stage.foo(:a))`）は、変換器が受け手として作る `ruby_expression` なので「変換できなかった値」とみなさず、シンボルの案内（`symbolNeedsToS`）のまま（`_isUnconvertedValue`）。

**テスト**: `ruby-to-blocks-converter/looks/symbol-implicit.test.js`、`operators/symbol-arithmetic.test.js`、`operators/symbol-error.test.js`、`operators/symbol-to-s.test.js`、`symbol-with-command-argument.test.js`、`variables/variables-symbol-list.test.js`、`variables-symbol-ref.test.js`、`variables-symbol-var-say.test.js`、`ruby-generator/symbol-generator.test.js`。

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
- `nil` と比べる式（`@a == nil`・`@a != nil`・`nil == @a`）は、「(a) = ()」の右を空の文字列にし、「=」のブロックに `@ruby:nil` を付ける（`!=` は `@ruby:operator:!=:<番号>,@ruby:nil`）。左の `nil` は右へ移す（`nil == @a` は `@a == nil` に戻る）。生成器は、右がまだ空のときだけ `nil` と書く（利用者が右を書きかえたら、ふつうの「=」として書く）。注釈が無い「(a) = ()」は `@a == ""` のまま。日本語モードでは `nil` を `不定` と書く（`相手 == 不定`）。
  - 甲子園の練習ゲームは、注釈の付いた「=」を `a == nil` として動かす（左が `null`（まだ見ていない座標）か、リストの終わりより後ろの項目なら真）。Scratch の「=」は `null` と `""` を等しいとしないため（`packages/scratch-vm/src/extensions/koshien/index.js` の `_installNilComparison`）。
  - 以前は `@a == nil` の `nil` が消え、黙って `@a == 0` に変わっていた。
- 数と読める文字列を変数に入れる代入（`@a = "12"`・`a = "-1.5"`・`self.hp = "007"`）は、「(a) を (12) にする」に `@ruby:argument:1:type:String` を付ける（ローカル変数は `@ruby:lvar:a:1,@ruby:argument:1:type:String`）。ブロックの入力は文字列の 12 と数の 12 を見分けず、注釈が無いと `@a = 12` に戻って、あとの `+`（`@a[0] + @a[1]`・`@a + "c"`）の意味が変わるため。
  - 注釈の無いブロック（ブロックで作った「a を 12 にする」）は `@a = 12`。数と読めない文字列（`"abc"`・`""`）には付けない。「数と読めるか」は、変換器も生成器も `ruby-generator/encoding.js` の `isNumberText` で決める。
  - 注釈は値ではなく型を覚える。利用者がブロックの 12 を 34 に変えたら `@a = "34"` と書く（`+` は「つなぐ」のブロックのままなので、数に変えると意味がずれる）。値のブロックを入れたら、そのブロックをそのまま書く。
  - `+=` の右も同じ（`@a += "12"`）。「(a) を（(a) と (12)）にする」に `@ruby:syntax:+=,@ruby:argument:1:type:String` を付ける（ローカル変数は `@ruby:lvar:a:1,@ruby:syntax:+=,@ruby:argument:1:type:String`）。注釈が無いと `@a += 12` に戻り、変数の中身がコードから決められないとき（`a = answer` など）に、もう 1 度変換すると足し算に変わるため。利用者が「つなぐ」を足し算のブロックに変えたら、`@a += 12` と書く。
  - 覚えるのは変数への代入（`=` と `+=`）だけ。リスト・ハッシュの要素（`["1", "2"]`）、メソッドの戻り値、比べる式や `when` の右（`@a == "12"`）の数字だけの文字列は、数に戻る。

**往復の例**:

```ruby
@f = true
if @f
  say(1)
end
```

- 戻すと `say("1")` になる（`say` の引数は文字列の入力なので）。ほかは同じ。

**テスト**: `ruby-to-blocks-converter/operators/literals.test.js`、`false-condition.test.js`、`ruby-roundtrip/number-text-assignment-table.test.js`、`ruby-roundtrip/variable-condition.test.js`、`ruby-generator/operators/operators2.test.js`。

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

**乱数の注釈の決まり**: 生成器は、注釈があり「から」が `0` のままのときだけ元の形に戻す。`@ruby:rand:n` は「まで」が整数なら `rand(まで + 1)`、「まで」が注釈の無い「(n) - (1)」なら `rand(n)`。`@ruby:rand:float` は「まで」が `1.0` のままなら `rand`（`rand()` も `rand` と書く）。それ以外に変えたら `rand(から..まで)` と書く。「0 から 1.0 までの乱数」は、VM が「1.0」の小数点を見て小数を選び、`Math.random()`（1 未満）を掛けるので、Ruby の `rand` と同じく 0 以上 1 未満になる。`rand(@n)` は、n が 0・小数・負の数のとき Kernel#rand（`rand(0)` は 0 以上 1 未満の小数、`rand(2.5)` は 0〜1、`rand(-5)` は 0〜4）とブロック（「0 から -1」「0 から 1.5」「0 から -6」）の選ぶ数が違う。n は動かすまで分からないので、ブロックにはそのまま置き、Ruby の文字は変えない（Ruby の引数が 1 以上の整数になるプログラムを前提にする）。

生成器は、内側のブロックを書くときに注釈の文字列（例: `@ruby:operator:>=:1`）を値として返し、外側のブロックが両方の値がその文字列のときだけ `a >= b` と書く。利用者が片方を書きかえたら、ふつうの `or` などとして書く。

`>=` と `<=` は、左右の式のブロックを写して「=」の側にも入れる（`block-creation.js` の `_cloneBlock`）。ブロックの ID を鍵にして覚えていること（「戻り値」がどのメソッドブロックの値か → P3）は、写したブロックにも引きつぐ。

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

**テスト**: `ruby-to-blocks-converter/operators/comparison-compound.test.js`、`comparison-not-equals.test.js`、`type-conversion.test.js`、`string.test.js`、`ruby-generator/operators/operators1.test.js`、`operators2.test.js`、`ruby-roundtrip/operators.test.js`、`operator-order.test.js`、`comparison-with-two-methods.test.js`、`unary-minus.test.js`、`rand-integer.test.js`、`rand-value-and-float.test.js`。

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
| `a += 1`（`-=` / `*=` / `/=` / `%=`） | 「`a` を `a + 1` にする」 | `@ruby:syntax:+=`（ローカル変数は `@ruby:lvar:a:1,@ruby:syntax:+=`）。`a += "12"` は P9 |
| `return x` | 戻り値の代入＋止める | `@ruby:syntax:return`（→ P2） |

- **うしろに書く `if` / `unless`** は、中の命令が 1 つのときだけ `命令 if 条件` に戻す（`control.js` の `codeWithModifier`）。コードタブで命令を足した・`begin ... end if 条件` と書いたなどで 2 つ以上あるとき（と、命令を全部外したとき）は、`if 条件` … `end` に開く。1 行の形のままだと、先の命令が条件の外に出て、いつも動く。
  - 命令の数は、中のメソッドの呼び出しを先に埋めこんでから（`inlineReturnValues`）数える。`@r = @x.reverse if @x.upcase == "AB"` は 1 つで、条件の `@x.upcase` も条件に埋めこまれ、余分な行が残らない。
  - 命令がループなど 2 行以上で、条件がメソッドの値を読むとき（`3.times do ... end if @x.reverse == "ba"`）も開く。条件のメソッドの行は、すぐ次の行にだけ埋めこめるため。

- **条件の中のかっこは値**（`elsif @a < (2 + 1)`）: `elsif` は「でなければ」の中の「もし」になるが、条件は `if` の条件と同じく値として変換し、中身の行としては検査しない（`ast-handlers/core.js` の `_processStatement`）。要らないかっこは戻らない（`elsif @a < 2 + 1`）。かっこの中で条件の前に命令を書いた形（`elsif (@c = 5; @a < 3)`）は、`else` の中の `@c = 5` と `if @a < 3` に戻る。
- **ループの条件の中のメソッド呼び出し**（`while bar(@a) < 3`）: 条件の値を作るために、呼び出しを最初の 1 回はループの前、2 回目からはループの中身の最後に置く。中身の最後の分のうち、条件の行の中に書ける呼び出しには `@ruby:loop_condition_call` を付け、生成器は書かない（`scrub.js`。ただし、あとに控えの行が書かれる呼び出しは `@_ret3 = foo(0)` の行として書く。→ P3）。
  - ループの前に**行として**書かれるもの（値を控える `@_ret1 = @x.reverse`、条件のかっこの中の先の行 `while (@c += 1; @c) < 4` の `@c += 1`）には付けず、中身の最後にもふつうの行として書く。どちらかは `return-value-temps.js` の `_blocksWrittenInCondition` が決める。付けると、Ruby に戻したときに中の行が消え、変換し直したくり返しが終わらなくなる。
  - 前の版で保存した作品では、`@_ret<番号>` に控えるブロックにも注釈が付いている。生成器はそのブロックを書く（`scrub.js` の `isUnwrittenConditionCall`）。前の版の `begin ... end while` で控える形は、前に置いた分とループの中身がそろわないので、中身を 1 回書いてから `while` を書く（値は同じ）。
- **`begin ... end while`**: 前に置いた中身がループの中身と同じときだけ、生成器はそれを書かない。違っていれば（利用者が片方を書きかえた）両方を書く。条件のために行として書くもの（上の `@_ret1 = ...`）は、中身の最後の行として扱う（前に置いた分にも `@ruby:begin_loop_body` を付ける）。条件の行の中に書くメソッドブロックは、`begin` の前に行を書かない。
  - 前に置いた中身は、ループの中身と同じ番号の `@_ret<番号>` に控える（`_beginLoopBodyCopy`）。番号が違うと、条件が読む変数をループの中で入れ直さず、終わらない。
  - 書かないブロックに付いたコメント（`end while` のすぐ上の行のコメント）は、`begin` の前に書く。
- **`case` の式と `when` の値は値だけ**: 比べるブロック（`=`）の入力に入れるので、引数と同じく値として変換する（`_visitAsValue`）。値を返すメソッドの呼び出し（`case foo(1)` / `when foo(1)`）は、呼び出しと戻り値の変数になる（P2）。代入（`when (@a = "abc")`）や命令（`case move(1)`、値を返さないメソッド）は、`case` / `when` から値の終わりまでを 1 行にして示す「命令がまちがっています」のエラーにする（`control-flow.js` の `_rejectNonValueInCase`）。入力に命令のブロックを入れると、生成器が `when @` のような壊れた Ruby を書いていた。
- **`case` の式のメソッドは 1 回だけ呼ぶ**（`case "ab".reverse` / `case foo(1)`）: 呼び出しは `case` の前に 1 回だけ置き、どの `when` もその値を読む（`control-flow.js` の `_caseSubjectAgain`）。式のメソッドブロック（P3）と、その値を控えるブロックには `@ruby:case_subject_call:<case の番号>` を付け、生成器は書かない（式は `case` の行に書くので。`scrub.js` の `isCaseSubjectCall`）。同じ番号の `case` が後ろに無ければ（ブロックの画面で変えた）、ふつうに書く。`case` の行までのあいだに値を変えうる行が書かれるときも、行に書く（→ P3 の「控える行より前に、自分で作ったメソッドを呼ぶとき」）。式のメソッドの値を、`case` のあとや `when` の中で「戻り値」で読み、そこまでに値が変わりうるときも、`@_ret1 = @x.reverse` と `case @_ret1` にする（→ P3 の「あいだで、その呼び出しの読むものが変わりうるとき」）。書かないブロックのコードは、そのブロックの所では作らない（引数の中の呼び出し `case @x.delete(foo("q"))` の控えを、`case` の行より先に使ってしまうため。`scrub.js` の `blockToCode`）。自分で書いた行には注釈が無いので残る。
- **`case` の式のブロックを変えたら、変えたあとの式を書く**: 生成器（`control.js` の `controlCase`）は、比べるブロック（`=`）の左から作った式を、注釈の式と比べる。
  - 書き方のちがい（空白・かっこ・引用符・数の書き方・`self.`・`and` と `&&` など）だけなら、変えていないとみなし、注釈の式をそのまま書く。比べるのは `same-expression.js` の `isSameExpression`（保存した作品を開いた直後は prism がまだ読み込まれていないので、prism を使わない）。`attr_accessor` の変数は、`scrub.js` の `namesInCaseSubject` で読みかえる。
  - 数と、数に読める文字列（`1` と `"01"`）は同じとみなす（生成器が `foo("01")` を `foo(1)` と書くため）。文字列どうしは字が全部同じときだけ同じ（`"01".length` を `"1".length` に変えたら、変えたあとの式を書く）。
  - 違っていて、どの `when` も同じ式なら、その式で `case` を書く。
  - `when` ごとに式が違えば、`if` / `elsif` で書く。式のメソッドは、ブロックと同じく 1 回だけ呼ぶ: 前の行に `@_ret1 = foo(1)` と書き、条件では `@_ret1` を読む（`control.js` の `conditionsWithSavedCalls`）。
    - 名前は、このスプライト・ステージ・ほかのスプライトの変数に無い番号にする（ステージでは `$_ret1`）。ブロックが値をもう `@_ret<番号>` に控えていれば、その名前を使う。
    - 式の計算は条件に残る（`foo(1) + foo(2)` は `@_ret1 = foo(1)`・`@_ret2 = foo(2)` と `if @_ret1 + @_ret2 == 1`）。メソッドを続けて書いた形（`"ab".reverse.upcase`）と引数の中のメソッドは、1 行にまとめる。
    - どの条件も値を読まないメソッドは書かない。1 つの `when` の値だけのメソッド（`when foo(4)`）は、その条件に書く。
    - 控えた名前は、前の行が必ず動く所（その `if` の条件と中身）でだけ読む（`scrub.js` の `savedCaseCallName`）。`else` に残った `when` は同じ `@_ret1` を読み、2 つの `when` に入れた同じ `case` の写しは、それぞれが前の行を持つ。
    - 前の行ができると 1 つの命令ではなくなるので、`case ... end if @c` は `if @c` ... `end` にする（`unless` も同じ）。
  - `case` のままのときに、書かないブロック（`@ruby:case_subject_call`）の値を読む所には、呼び出しの式を書く（`scrub.js` の `caseSubjectCallCode`。値が変わりうるときは、上のとおり控えるので、控えを書く）。`_rv_` のような、書いていない名前を Ruby に出さないため。
- **2 つ目より後の `when` の「もし」の下にブロックを足したら**、その「もし」は `when` にせず、`else` の中の `case` として書く（`when` にすると、足したブロックを書く場所が無い）。
- **`when` の値のメソッドも、`case` の前に全部呼ぶ**: `when "x".upcase` の値は `@_ret<番号>` に控え、Ruby に戻すと `@_ret1 = "x".upcase` の行と `when @_ret1` になる（往復で形が変わる）。値を返すメソッド（`when foo(2)`）は書いたとおりに戻る。引数の中のメソッドブロック（`when foo("x".upcase)`）も控えるので、`when foo(@_ret1)` になる。`when "x".upcase + "b"` は `when @_ret1 + "b"` になる（変換しなおせる）。
- **`when` の値は 1 つだけ**: `when 1, 2` は同じエラーにする。2 つ目より後の `when` で起きたときも、その `when` から先を黙って捨てない。
- **できないこと**（エラーになる形）: 比べるブロックの入力に入れられるのは数・文字列・値のブロック（`@x`、`1 + 2`、`true`、式展開の文字列など）だけ。シンボル・`nil`・配列・ハッシュ・`self`・正規表現・定数を `when` の値や `case` の式に書く形（`when :sym`、`when nil`、`when [1, 2]`、`when /a/`、`when Integer`、`case :a`）は、`case` / `when` の行の「命令がまちがっています」のエラー。主語の無い `case`（`case` / `when @a > 1`）も、`case` の行の同じエラー（比べる値が無い。`if` / `elsif` で書く）。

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

**テスト**: `ruby-to-blocks-converter/control/`、`ruby-roundtrip/modifier-with-more-commands.test.js`（うしろに書く `if` の中の命令の数）、`case-when-children.test.js`、`case-when-command.test.js`、`case-when-values.test.js`、`ruby-roundtrip/case-subject-method.test.js`（VM で動かすテストも）、`ruby-roundtrip/case-subject-changed.test.js`、`ruby-roundtrip/case-return-value-changed.test.js`、`ruby-generator/control/`、`ruby-roundtrip/control_if.test.js`、`elsif-condition-call.test.js`、`elsif-condition-parens.test.js`、`while-and-conditions.test.js`、`loop-condition-call.test.js`、`ruby-roundtrip/loop-condition-lines.test.js`、`begin-end-while.test.js`、`until-while-empty-and-wait.test.js`、`empty-loop-body.test.js`。

### P13. ブロック引数

**Ruby で書きたいこと**: `3.times do |i|`、`@a.each do |x|`、`@h.each do |k, v|`。

**Scratch での表し方**: Smalruby Ruby 拡張のブロック付きメソッドのブロック（`smalrubyRuby_numberMethodWithBlock` / `arrayMethodWithBlock` / `hashMethodWithBlock`）。中で使う引数は「ブロック引数」ブロック（`smalrubyRuby_blockParam`、フィールド `PARAM` = `_1` など）にする。

- 引数の名前は `@ruby:block_param:<番号>:<名前>` で残す（1 行に 1 つ）。
- 値ブロックには、変数だったときの `@ruby:lvar:<名前>:<番号>` が残る。二重のくり返しでは、どちらの引数も `_1` になるので、**どのくり返しの引数かは名前で見分ける**。
  - いちばん内側から外へ見て、同じ番号の引数の名前（`@ruby:block_param`）が値ブロックの名前と同じくり返しを選ぶ。
  - 同じ名前のくり返しが無い（ブロックの画面でほかのくり返しへ動かした）・値ブロックに注釈が無いときは、その番号の引数を持つ、いちばん内側のくり返しの引数とみなす。
  - くり返しの回数や対象（`i.times do |j|` の `i`）は、そのくり返しの外にあるとみなす。
  - 生成器（`ruby-generator/block-params.js` の `loopOfRead`）と VM（`scratch-vm/src/extensions/smalruby_ruby/block-params.js`）が同じ決まりで選ぶ。片方を変えたら、もう片方も変える。
  - くり返しの注釈は、同じ行にほかの注釈がコンマでつながることがある（`begin ... end while` の中のくり返しは `@ruby:block_param:1:i,@ruby:begin_loop_body`）。行の完全一致で探さない。
- **パレットから置いたくり返し**には `@ruby:block_param` が無いので、名前も無い。中で引数を読んでいるときは、生成器が名前を決めて、くり返しの行にも書く（`5.times do |i|` と `say(i)`）。名前はコードを作る前に、スクリプトごとにまとめて決める（`block-params.js` の `nameBlockParams`）。
  - `times` は `i`・`j`・`k`（足りなければ `i2` ...）、配列の `each` は `item`（`item2` ...）、ハッシュの `each` は `key` と `value`。
  - 外側・内側のくり返しの引数と、そのスクリプトのローカル変数・メソッドの引数・呼び出すメソッドの名前・`attr_accessor` の名前（`@i` を `i` と書く）とは、重ならないものにする。`x`・`y` は使わない（「x 座標」のブロックも Ruby では `x`）。
  - 引数を読んでいないくり返しは `5.times do` のまま。
  - ハッシュの `each` に名前を付けるのは、ハッシュのリスト（`_hash_h_keys_` など）が受け手に入っているときと、`@ruby:list_ref` があるときだけ。ほかのものを入れたハッシュの `each` は動かないので、中の引数は値が無いものとして書く（`"".each do |key, value|` はエラーになる）。
- **くり返しの外**で引数を読むとき、VM は、先に動いたくり返しの最後の値を返す（まだ無ければ空の文字）。
  - 先に動くくり返しが同じスクリプトに無ければ（`if` の中で、くり返しより前に読むときも）、値が無いものとして書く（`say("")`・`move(0)`。戻り値ブロックと同じ）。
  - あれば、変数に控える。スクリプトの最初で空にし、その番号の引数を持つくり返しすべての最初の行で入れる。下の「往復の例」。
  - 何も無いところに単独で置いたときは、何も書かない。
  - 定義ブロックをまたぐ値は控えない。くり返しの中から呼んだ定義ブロックの中や、定義ブロックの中のくり返しのあとで引数を読むと、VM は値を返すが、Ruby では値が無いものになる（Ruby の引数は、ほかのメソッドからは見えない）。
- VM は、引数の値をくり返しごとに（スタックのフレームに）持つ。内側が終わると、外側の値が読める。
- ふつうの引数（`|i|`・`|k, v|`）だけ。既定値（`|i = 1|`）・`|*i|`・`|i; j|` などはエラー（P17 の「引数の形」）。
- ハッシュの `each` のブロック引数は 0 個か 2 個（`|k, v|`）。0 個（`@h.each do`）も同じブロックにし、ハッシュの組の数だけくり返す（キーと値のリストの注釈も付ける）。コメントの無いブロック（パレットから置いた・コメントを消した）は生成器が `@h.each do` と書くので、変換し直すと注釈付きのブロックに戻る。1 個（`@h.each do |k|`）はその行のエラー（P17 の「ブロック引数の数」）。
- ハッシュの `each` は、キーと値のリストの ID と名前を `@ruby:list_ref:KEYS:<ID>:<名前>` / `@ruby:list_ref:VALUES:<ID>:<名前>` に残す。隠しフィールド（`KEYS_LIST_ID` など）はワークスペースの XML を通ると消えるので、VM（`scratch-vm/src/extensions/smalruby_ruby/block-method-executors.js`）はコメントからリストを探す。ID には `:` が入ることがあるので、最後の `:` で ID と名前に分ける。コメントの無いブロック（パレットから置いた）では、受け手に入れたハッシュのリストの名前から、キーと値のリストを探す。

**往復の例**:

```ruby
@h = {a: 1}
@h.each do |k, v|
  say(k)
end
```

- 同じコードに戻る。

```ruby
3.times do |i|
  3.times do |j|
    move(i * j)
  end
end
```

- 同じコードに戻る。

パレットから置いた「5.times do」のあとに「ブロックパラメーター _1 と言う」を置いたとき（`4` と言う）:

```ruby
@last_value = ""
5.times do |i|
  @last_value = i
end
say(@last_value)
```

- 変換し直しても同じコードになり、同じ値になる。

**テスト**: `ruby-to-blocks-converter/smalruby-ruby.test.js`、`ruby-generator/smalruby-ruby.test.js`、`ruby-roundtrip/smalruby-ruby.test.js`、`ruby-roundtrip/variables-v2-hash-methods.test.js`、`ruby-roundtrip/nested-block-parameters.test.js`・`ruby-roundtrip/block-param-from-palette.test.js`（どちらも VM で動かすテストもある）、scratch-vm の `test/unit/extension_smalruby_ruby_nested_block_params.js`。

### P14. コメント

**Ruby で書きたいこと**: `# 前のコメント` と `move(10) # うしろのコメント`。

**Scratch での表し方**: ブロックのコメント。

- 前の行のコメントは次の行のブロックに付ける。続けて書いた行は 1 つにまとめる。
- うしろのコメントは同じ行のブロックに付け、`@ruby:comment_position:inline` を足す。生成器はこの注釈があると行の最後に `# ...` と書く。
- 1 つのブロックに前のコメントとうしろのコメントの両方があるときは、前のコメントの行のあとにうしろのコメントを 1 行で置き、`@ruby:comment_position:inline:last` を足す（`前\nうしろ\n@ruby:comment_position:inline:last`）。生成器は利用者の文の最後の行だけを行の最後に書き、それより前の行は前の行に `# ...` と書く。`inline` だけのときは利用者の文がすべてうしろのコメント。
- class / module の前のコメントはスプライトのコメントにする。module のときは `@ruby:module:<module 名>` を足し、生成器はそのコメントを module の前に書く（`code-finisher.js`）。
- module のメソッドのコメント（`# c` と `def foo`、`def foo # c`）は、メソッドといっしょに module の中に書く（`scrub.js` が、コメントを足したあとのコードを module に入れる）。
- ほかのスプライトから読みこんだ module の中のコメントは、その module のコードの行で対応づける（`comment-handler.js` の `_associateSourceComments` が、`_withImportedCode` で module のコード・木・行の表に替えて、同じ処理をもう一度行う）。行の表は module ごとに `importedModules` に持つので、いまのコードの同じ番号の行とは混ざらない。module の前のコメントは読みこまない（module を書いたスプライトに残り、同期でも消えない）。
- コメントを付けるのは、その行を Ruby に書くブロック。その行で始まるいちばん狭いノードのブロックから、次のように移す（`comment-handler.js` の `_commentAnchorOf`）。
  - 値のブロックは、それを入力に持つブロックへ上がる（`a += 1` は代入のブロック）。
  - 前のブロックが書くブロックは、前のブロックへ戻る。配列・ハッシュのリテラルの要素を足すブロック（`@ruby:array:literal:element` / `@ruby:hash:literal:*` / `@ruby:hash:set:push:*`）、`return` の止めるブロック（`@ruby:syntax:return`）、メソッドの最初で戻り値を初めにするブロック（`@ruby:return:<メソッド>:initialize`）。
  - `def` の行は procedures_definition。値だけの行（P18）は、その代入のブロック。ブロックの無いノードで始まる行（メソッドの最後の `1`、何行にもわたる配列の要素）は、それを囲むいちばん狭いノードのブロック。
  - `case` の行は、`case` のいちばん外の if のブロック（`when` ごとに比べる値のブロックを作り直すので、比べる値のノードは最後の `when` のブロックを指す）。
  - `when` の行は、その `when` の `==` のブロック。生成器はこのコメントを `when` の行に書き、`case` の前には書かない（`control.js`）。`elsif` の行は `elsif` の if のブロックで、生成器はそのコメントと条件の中のコメントを `elsif` の行に書く。
- うしろのコメントは、上で決めたブロックが、値を読む行に埋めこまれる呼び出し（P3 のメソッドブロック、自分で作ったメソッドの呼び出し）のときは、その行で始まるいちばん広いノードのブロック（`@r = @x.reverse # c`・`@y = foo(@x) # c` の代入、`if @x.reverse == "a" # c` の if）に付ける（`_blockOfLine`）。呼び出しのブロックに付けると、生成器がその行を別に書く（P3）か、コメントが消える。前の行のコメントは、呼び出しのブロックのまま。
- うしろのコメントは、生成器がブロックのコードの最後の行に書く（`end # c`）。保存済みのプロジェクトの、中に命令を入れるブロックの `inline` のコメントは `end # c` から作られたものなので、この既定は変えない。
  - 中に命令を入れるブロック（`loop do` / `if` / `while` / `case` など）の最初の行のうしろのコメントは、変換器が `@ruby:comment_position:start` を足す。生成器はこの注釈があると最初の行に書く（`loop do # c`）。うしろに書く `if` / `unless`（`move(10) if @a # c`）は、注釈があっても最後の行に書く。`if` の前の命令のブロックに付いたコメント（`3.times do ... end if @a # c`）も、条件の後ろに書く（`control.js` の `codeWithModifier`。条件の前に書くと、条件がコメントの中に入って消える）。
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

**テスト**: `ruby-to-blocks-converter/comments.test.js`、`comment-round-trip.test.js`、`ruby-generator/scrub.test.js`、`ruby-generator/ruby-markers.test.js`、`module-sync.test.js`、`ruby-roundtrip/comment-markers-table.test.js`（注釈のあるブロックに利用者のコメントがあるとき）、`ruby-roundtrip/comment-placement.test.js`（コメントを付けるブロックと、元の行に戻ること）、`ruby-roundtrip/module-of-another-sprite.test.js`（module の中のコメント）。

### P15. 変数の種類と置き場所

**Ruby で書きたいこと**: インスタンス変数 `@a`、グローバル変数 `$a`、ローカル変数 `a`、定数 `FOO`。

**Scratch での表し方**:

| Ruby | Scratch | 生成器が書く形 |
|---|---|---|
| `@a`（スプライト） | そのスプライトだけの変数 `a` | `@a` |
| `$a` | ステージの変数 `a`（すべてのスプライト用） | `$a` |
| `@a`（ステージのコード） | ステージの変数 `a` | `$a`（ステージの変数はいつも `$`。往復で `@a` が `$a` になる） |
| `a` | `_a_<番号>_`（→ P1） | `a` |
| `attr_accessor :a` の `@a` | スプライトの変数 `a` | `a` / `self.a = ...` / `self.a += ...`（→ P6） |
| 定数 `FOO` | 無い | — |

- 変数の注釈は `@ruby:lvar` だけ（`@ruby:variable` という注釈は無い）。変数の名前と置き場所（スプライトかステージか）で種類がわかるので、インスタンス変数とグローバル変数には注釈を付けない。
- 変換器は、コードがその名前をどう使っているか（`@a = []` や `push` ならリスト、`@a = 0` や `+= 1` なら変数）を変換の前に調べておく（分析の段 `analysis.js` の `variables.uses`）。
- 1 つのスプライトのコードで同じ名前を `@a` と `$a` の両方に使うことはできない。
- 右が文字列のリテラルの `+`（`@a + "さん"`）は、コードがその名前に、いつも文字列になる値（文字列のリテラル・`gets`・`answer`・`console.gets`（日本語モードの `【外部からの入力】`）・`to_s`・文字列を返すメソッド）のほかを入れていなければ「（ ）と（ ）」（`operator_join`）にする（`analysis.js` の `isStringValueNode`）。文字列を返すメソッドは、`upcase`・`downcase`・`gsub`・`join`、受け手が文字列の `reverse`・`delete`・`*`・`[n]`、`split(":")[n]`。変数の写し（`@b = @a`）と変数の `reverse`（`@b = @a.reverse`）は、`@a` に文字列のほかを入れていなければ文字列とみなす。変数の `delete`（`@b = @a.delete("x")`）は、`@a` がリストでもハッシュでもなければ文字列とみなす（どちらの `delete` も取り出した値を返し、数のことがある）。ほかの変数で決まる値は、変わらなくなるまで調べる（`stringKindOf`・`decideStrings`）。配列を返すメソッド（`split`・`sort` など）と、文字列とは限らないメソッド（`max`・`first` など）の値を入れた名前はエラーのまま。Ruby では左が文字列のときだけ動く（数なら TypeError）ので、ほかのブロックにはならない。一度も代入しない名前（日本語モードの `表示する(namae + "…")`）もこれで変換できる（`variable-utils.js` の `_isJoinedWithStringLiteral`）。右が数の `@a + 1` は足し算のまま。
  - 式展開の文字列（`@a + "#{@x}さん"`）も文字列のリテラルとして同じに扱う。変換すると注釈 `@ruby:interpolation` の付いた `operator_join` になるので、その注釈で見分ける（`node-type-checks.js` の `_isStringLiteral`）。左が数（`@w = 5` のあとの `@w + "#{@x}さん"`・`5 + "#{@x}さん"`）なら、`"さん"` と同じくエラー。右が `@x.to_s` や変数の形は、リテラルではないので足し算のまま。
- 自分で作ったメソッドの値を入れた変数（`@w = foo("q")`・`$w`・ローカル・写しの `@v = @w`・`super(n)` の値）は「分からない」（`unknown`）とみなす。`foo("q") + "-"` と同じく、右が文字列のリテラルのとき（`@w + "-"`・`@w += "-"`・`@w + "#{@x}さん"`）だけ「（ ）と（ ）」にし、ほか（`@w + 1`・`@w + foo(2)`・`@w += 1`・`@w + @s`）は足し算のまま。
  - ほかの所で数も入れる変数（`@w = 0` のあとに `@w = foo("q")`）は、読む所の直前に入れた値で決める（変換器の変数の `hasMethodValue`）。直前がメソッドの値ならつなぎ、数（`@w = 5`）や数の計算（`@w += 1`）ならエラーのまま。
  - `def initialize` の数の代入は、ほかにその変数への代入が無いときだけ「数を入れている」と数える（`analysis.js` の `decideInitialNumbers`）。生成器はスプライトの変数をどれも `@w = 0` と書くので、数えると、Ruby に戻したクラスを変換しなおせない。`attr_accessor :w` の `self.w = 5` のように、属性に数だけを入れるときは「数を入れている」のまま（`self.w = foo("q")` があれば数えない）。
- 左も右も文字列と分かる `+`（`"ab".reverse + "cd".reverse`・それを Ruby に戻した `@_ret1 + @_ret2`・`@a[0] + @a[1]`・`@a += "cd".reverse`）も「（ ）と（ ）」にする（`variable-utils.js` の `_areJoinedStrings`）。Ruby と同じく `"3".reverse + "4".reverse` は `"34"`。ただし、両方とも `gets`・`answer`・`console.gets` から作った値（`gets.split(" ")[0] + gets.split(" ")[1]`、`gets` を入れた変数どうし）は、2 つの数を聞いて足すプログラムの動きを変えないよう、足し算のままにする（`isJoinOfKinds`）。`gets` の値が引数・リスト・ほかのスプライトの変数をとおって来たときは見分けられないので、`def f(s)` の中の `s.split(" ")[0] + s.split(" ")[1]` は Ruby と同じ「つなぐ」になる。片方でも、文字列か分からない値（引数・一度も代入しない変数・`max` など）なら足し算。`@_ret<番号>` は文ごとに使い回すので、コード全体ではなく、直前に入れた値で決める（`_rememberSavedValue`）。
- 属性の読み書きは、どの種類を調べるときも変数と同じに数える（`analysis.js` の `variableReadOf` と `enterWrite`）。`attr_accessor :w` / `attr_reader :w` の `w`・`self.w` は `@w` を読む、`attr_accessor :w` / `attr_writer :w` の `self.w = x` は `@w = x`。生成器は `@w + @v` を `w + v` と書くので、数えないと、変換しなおしたときに「つなぐ」が足し算に変わる。同じ名前の引数とローカル変数（`def f(w)` の中の `w`）は、構文木で変数になるので属性ではない。属性に無い名前の `self.x = 10` はスプライトの命令。
  - ほかのスプライトの module を `include` したときは、その module の中の `w`・`self.w = x` を、`include` したクラスの属性で調べる。
  - `self.w = "1:2".split(":")` はリストにせず、項目を空白でつないだ文字列の変数にする。文字列なので、そのあとの `w + "-"`・`self.w += "-"` は「つなぐ」になる（`analysis.js` では「分からない」と数える）。`w[0]` は、つないだ文字列の 1 文字目にせずエラーにする。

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
- **引数の形**: My Block（`def foo(a)`）とブロック引数（`3.times do |i|`）は、ふつうの引数だけ。既定値（`a = 1`）・`*a` / `*`・キーワード（`a:` / `a: 1`）・`**h`・`&blk`・`...`・分けて受ける形（`(a, b)`）・ブロックの中だけの変数（`|i; j|`）・`|i,|` は、書いた値や引数がブロックに残らないので、その引数の行の「命令がまちがっています」にする（`_rejectParameterShape`。`def foo(a = 1)` なら「「def foo(a = 1)」は命令がまちがっています。」）。`initialize` の引数は書いたままスプライトのコメントに残すので対象外（P6）。
- **ブロック引数の数**: ブロックを受ける呼び出しは、受けるブロック引数の数が決まっている。ハット（`when_flag_clicked do`・`when_key_pressed("a") do`・拡張機能のハット）と `loop` / `repeat` / `with_screen_refresh` は 0、`N.times do |i|`・`@a.each do |x|` は 0 か 1、ハッシュの `each`（`@h.each do |k, v|`）は 0 か 2（0 個は組の数だけくり返す）。ほかの数（`when_key_pressed("a") do |k|`・`3.times do |i, j|`）は、引数を入れる場所がブロックに無いので、呼び出しの行の「命令がまちがっています」にする（シンボルの `.to_s` の案内にはしない。`self.when(:key_pressed, "a") do |x|` も同じ）。ハッシュと分かっている変数（このコードでハッシュを入れた `@h` / `$h` / `h`、またはプロジェクトにハッシュのリストがある変数。どちらも、ハッシュ以外の値（`@h = 0` など）も入れる変数は除く。`hashListsOfReceiver`）の `@h.each do |k|`・`@h.each { |k| ... }`・`@h.each(&:x)`・`@h.each(&blk)` も、その行の「命令がまちがっています」にする。配列の `each` として変換すると、ハッシュの名前の空のリストをくり返して何も起きず、Ruby では `|k|` に `[キー, 値]` の組が入るので動きが合わないため。`each_pair`・`each_key`・`each_with_index`・`map` などほかのくり返しは、ハッシュにも配列にも当たるブロックが無いので同じエラー。My Block の引数（`def foo(h)` の `h`）は、ハッシュかリストか値かをコードから決められないので、`h.each do |x|` は配列（リスト）の `each` として変換する（`h.each do |k, v|` は、ブロック引数が 2 個の配列の `each` になる変換器が無いのでエラー）。ブロックの代わりに渡す値（`@a.each(&:x)`・`@a.each(&blk)`・`3.times(&blk)`・`loop(&blk)`・`when_flag_clicked(&blk)`）は、ブロックに入れる場所が無いので、どの呼び出しでもその行の「命令がまちがっています」にする（中身の無いブロックにして `&:x` を黙って捨てない。`visitCallNode`）。My Block の呼び出しはブロックを受けない（`foo(1) do ... end`・`foo(1, &blk)`・`foo(1, &:x)` もエラー）。ラムダ（`->(a = 1) {}`）と `define_method` はブロックにならないので、引数の形にかかわらずその行のエラー。
- **ブロックにできない構文の例**: `for`、`break` / `next` / `redo` / `retry`、`rescue` / `ensure`、`alias` / `undef` / `BEGIN` / `END`、`||=` / `&&=`、シンボルや正規表現の式展開 `:"#{@a}"`、`private` など。一覧は言語仕様の「サポートされていないRuby構文」。
- **ブロックにならない値を演算に使う**: 式展開のあるシンボル・正規表現・コマンド（`:"a#{@x}"`、`/a#{@x}/`、`` `a#{@x}` ``）は値にならない（式展開の文字列 `"a#{@x}"` はつなぐブロックになる・P10）。比べる式（`@b == :"a#{@x}"`）やほかの演算・メソッド・My Block の呼び出し・`super(...)` の相手や引数に使うと、入力に置く前にその文の「命令がまちがっています」にする（`visitCallNode`・`_handleSuper`）。終わりの無い範囲（`1..`・`..2`）も同じ（`visitRangeNode`）。範囲の端は「乱数」の数の入力に入るので、数か値のブロック（`@a`・`@a + 1`）だけ。かっこで囲んだ端（`1..(@a + 1)`・`1..((2))`）は、中の 1 つの値を入力に入れる（生成器はかっこを付けずに `1..@a + 1` と書く）。前に置くブロックが要る値（`gets.to_i`・値を返す My Block `foo(3)`）も端にできず、その文のエラーになる。先に変数に入れる（`@n = gets.to_i` のあと `rand(1..@n)`）。端がそれ以外（`rand(self..2)`・`rand(1..:a)`・`rand(nil..2)`・`rand(true..2)`・`rand("a".."z")`・`rand([1]..2)`・`rand((@a = 1)..2)`）の範囲は「乱数」にせず、その文の「命令がまちがっています」にする（`_rangeEndValue`・`_isRangeEnd`）。範囲は `when` の値にもできず、`when` の行の「命令がまちがっています」になる（行の終わりの `when 1..` は、次の行までが範囲になる）。

**往復の例**: なし（エラーになり、ブロックは作られない）。

```ruby
foo.bar(1)
```

- エラー: 「「foo.bar(1)」は命令がまちがっています。」

**テスト**: `ruby-to-blocks-converter/error-message-hints.test.js`、`interpolated-string-operand.test.js`、`parameter-shape.test.js`、`block-parameter-count.test.js`、`range-end.test.js`、`nested-error-statement.test.js`、`orphan-blocks.test.js`、`visibility-modifiers.test.js`、`ruby.test.js`、`ruby-roundtrip/break-next-redo-retry.test.js`、`begin-rescue.test.js`、`multiple-assignment.test.js`。

### P18. 値だけの行（素のリテラル）を代入に変える

**Ruby で書きたいこと**: 文字列や数だけの行（`"Jimmy"`、`42`、`[1, 2]`）。Ruby では何もしないが、書いてあれば消えないようにしたい。

**Scratch での表し方**: 「何もしない値」のブロックは無いので、変数 `__lit_<番号>__1_` への代入にする（内部の名前 `_lit_<番号>_` がローカル変数の名前の形に変わるため、両側に `_` が 2 つ付く）。注釈は `@ruby:literal:string` / `integer` / `float`。配列はリスト `__lit_<番号>__1_` の「すべて削除」（`@ruby:literal:array`）と「追加する」。生成器は値だけを書く。いちばん外側に書いたリテラルは、前の文が命令なら、その列の終わりにつなぐ。前が終わりのブロック（`loop`・`stop("all")`）・値だけの行・イベント・`def` のときはつながず、別のスクリプトにする（`finish.js` の `_convertBareLiterals`）。

**往復の例**:

```ruby
"Jimmy"
42
[1, 2]
```

- 同じコードに戻る。

**できないこと**: シンボルだけの行はエラー（P17）。配列だけの行の要素は数・文字列・値のブロック（`[@x, 1 + 2]`）だけで、ほかの要素（`[(@a = 1)]`、`[:a]`、`[nil]`）はその行の「命令がまちがっています」のエラー。

**テスト**: `ruby-to-blocks-converter/index.test.js`、`ruby-to-blocks-converter/orphan-blocks.test.js`、`ruby-to-blocks-converter/literal-element-not-a-value.test.js`、`ruby-roundtrip/call-in-literal.test.js`。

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
| `@ruby:lvar` | `@ruby:lvar:<名前>:<番号>` | 変換器 `variables.js` / `variable-hash-ops.js` / `smalruby-ruby.js` | 生成器 `data.js` / `data-list.js` / `variables.js` / `current-markers.js` | `@ruby:lvar:a:1` | P1 |
| `@ruby:return` | `@ruby:return:<メソッド>`、`:<番号>`（控え）、`:initialize`（初期化） | 変換器 `my-blocks.js` / `ast-handlers/expressions.js` | 生成器 `data.js` / `procedure.js` / `control.js` / `current-markers.js`、変換器 `finish.js`（`ruby_*` を残してよいか） | `@ruby:return:foo:1` | P2 |
| `@ruby:return-bare` | `,@ruby:return-bare`（`@ruby:return` に足す） | 変換器 `expressions.js` | 生成器 `data.js` | `return` | P2 |
| `@ruby:return-paren` | `,@ruby:return-paren` | 変換器 `expressions.js` | 生成器 `data.js` | `return (x + 1)` | P2 |
| `@ruby:nil` | `@ruby:nil`（`@ruby:return` に足す。`nil` と比べる「=」には単独か `@ruby:operator:!=` に足す） | 変換器 `my-blocks.js` / `expressions.js` / `operators.js` | 生成器 `data.js` / `operators.js`、VM `koshien/index.js`（練習ゲーム） | `return nil`・`@a == nil` | P2・P9 |
| `@ruby:list_arg` | `@ruby:list_arg:<メソッド>:<引数>` | 変換器 `my-blocks.js` | 生成器 `data-list.js` / `control.js`（何も書かない） | `@ruby:list_arg:goukei:data` | P22 |
| `@ruby:array` | `literal:<個数>` / `literal:element` / `index` / `index:or` / `delete_at:last`（読むだけ: `delete_at:random` / `insert:last` / `insert:random`） | 変換器 `variables.js` / `variable-list-ops.js` / `variable-hash-ops.js` / `operators.js` / `operators-math.js` | 生成器 `data-list.js` / `operators.js` / `operators-math-gen.js` | `@ruby:array:literal:3` | P4 |
| `@ruby:list_ref` | `@ruby:list_ref:KEYS\|VALUES:<リストの ID>:<名前>` | 変換器 `smalruby-ruby.js` | VM `scratch-vm/src/extensions/smalruby_ruby/block-method-executors.js` | `@ruby:list_ref:KEYS:abc:_hash_h_keys_` | P13 |
| `@ruby:hash` | `literal:<組の数>` / `literal:values` / `literal:key:sym\|str` / `literal:value` / `get:sym\|str` / `set:sym\|str` / `set:delete:key` / `set:push:key` / `set:push:value` / `length` / `key?[:sym\|:str]` | 変換器 `variables.js` / `variable-hash-ops.js` / `variable-list-ops.js` | 生成器 `data-list.js` | `@ruby:hash:get:sym` | P5 |
| `@ruby:class` | `@ruby:class` / `@ruby:class:<部分>,...`（`<=親`・`name=`・属性名・`attr_accessor=a+b`・`include=M`） | 変換器 `class-visitor.js`（スプライトのコメント） | 生成器 `index.js` / `class-wrapper.js` / `code-finisher.js`、GUI `settings-menu.jsx` / `mobile-drawer.jsx` | `@ruby:class:<=//Smalruby3/Sprite,name=Cat` | P6 |
| `@ruby:initialize` | `@ruby:initialize:args=(<引数>),super` / `super=(<引数>)` / `attr=<名前>+<名前>`（initialize で値を入れた attr_accessor の変数） | 変換器 `initialize-handler.js`（スプライトのコメント） | 生成器 `class-wrapper.js` / `code-finisher.js` | `@ruby:initialize:args=(a),super` | P6 |
| `@ruby:module_source` | `@ruby:module_source:<module>`、`:super_of:<元の名前>` | 変換器 `class-visitor.js` | 生成器 `procedure.js`、`src/lib/module-sync.js`、変換器 `module-visitor.js`、GUI `settings-menu.jsx` / `mobile-drawer.jsx` | `@ruby:module_source:Walk` | P6 |
| `@ruby:module` | `<利用者の文>\n@ruby:module:<module>` | 変換器 `comment-handler.js`（スプライトのコメント） | 生成器 `code-finisher.js` | `@ruby:module:Walk` | P6・P14 |
| `@ruby:super` | `@ruby:super` / `@ruby:super:forwarding`（値なら `,@ruby:return:<名前>`） | 変換器 `ast-handlers/expressions.js` | 生成器 `procedure.js` / `control.js` | `@ruby:super:forwarding` | P6 |
| `@ruby:symbol` | `@ruby:symbol:<名前>` / `@ruby:symbol:var` | 変換器 `variable-utils.js` / `looks.js` / `operators.js` / `my-blocks.js` / `expressions.js` | 生成器 `looks.js` / `operators.js` / `data.js` / `data-list.js`、変換器 `node-type-checks.js` | `@ruby:symbol:hello` | P7 |
| `@ruby:regexp` | `@ruby:regexp:literal` | 変換器 `variables.js` | 生成器 `data.js` | `@ruby:regexp:literal` | P8 |
| `@ruby:literal` | `true:<番号>` / `false:<番号>` / `string` / `integer` / `float` / `array` | 変換器 `ast-handlers/expressions-literals.js` / `finish.js` | 生成器 `operators.js` / `data.js` / `data-list.js`、変換器 `node-type-checks.js` / `block-utils.js` | `@ruby:literal:true:1` | P9・P18 |
| `@ruby:variable_condition` | `@ruby:variable_condition` | 変換器 `node-utils.js` | 生成器 `operators.js` | `if @f` | P9 |
| `@ruby:operator` | `>=:<番号>` / `<=:<番号>` / `!=:<番号>` / `=~:<番号>[:receiver]` / `!~:<番号>[:receiver]` / `+=` / `-=` | 変換器 `operators.js` / `motion.js` | 生成器 `operators.js` / `motion.js` | `@ruby:operator:>=:1` | P8・P10 |
| `@ruby:interpolation` | `@ruby:interpolation` | 変換器 `ast-handlers/expressions-literals.js` | 生成器 `operators.js`、変換器 `node-type-checks.js`、scratch-vm の `extensions/koshien/ruby-type-check.js` | `"#{@x}:#{@y}"` | P10・P15 |
| `@ruby:unary_minus` | `@ruby:unary_minus` | 変換器 `operators-math.js` | 生成器 `operators-math-gen.js` | `-@a` | P10 |
| `@ruby:rand` | `@ruby:rand:n` / `@ruby:rand:float` | 変換器 `operators-math.js` | 生成器 `operators-math-gen.js` | `rand(10)` / `rand(@n)` / `rand` | P10 |
| `@ruby:method` | `@ruby:method:<名前>`（`puts` / `print` / `p` / `gets` / `clone` / `wait` / `with_screen_refresh` / `to_s` / `to_i`）、`@ruby:method:empty?:<番号>` | 変換器 `looks.js` / `sensing.js` / `control.js` / `operators.js` / `variable-list-ops.js` | 生成器 `looks.js` / `sensing.js` / `control.js` / `operators.js` / `operators-math-gen.js` / `data-list.js`、変換器 `node-utils.js`（型の推定） | `@ruby:method:puts` | P10・P11 |
| `@ruby:argument` | `@ruby:argument:1:type:Integer\|Float`（`puts` など）、`@ruby:argument:1:type:String`（変数への代入。`@ruby:lvar`・`@ruby:syntax:+=` に足すこともある） | 変換器 `looks.js` / `smalruby-console.js` / `variables.js` | 生成器 `looks.js` / `smalruby-console.js` / `data.js` | `puts(1)`・`@a = "12"`・`@a += "12"` | P9・P11 |
| `@ruby:syntax` | `+=` / `-=` / `*=` / `/=` / `%=` / `elsif:<番号>` / `if_modifier` / `unless` / `unless_else` / `unless_modifier` / `case:<式>:<番号>` / `while` / `wait_until` / `begin_end` / `return` | 変換器 `variables.js` / `ast-handlers/control-flow.js` / `expressions.js` | 生成器 `data.js` / `control.js` / `scrub.js`、変換器 `my-blocks.js` | `@ruby:syntax:elsif:1` | P2・P12 |
| `@ruby:loop_condition_call` | `@ruby:loop_condition_call` | 変換器 `ast-handlers/control-flow.js` | 生成器 `scrub.js`・`kept-return-values.js`・`kept-call-values.js` | `while bar(@a) < 3` | P12 |
| `@ruby:case_subject_call` | `@ruby:case_subject_call:<case の番号>` | 変換器 `ast-handlers/control-flow.js` / `return-value-temps.js` | 生成器 `scrub.js`・`kept-return-values.js`・`kept-call-values.js` | `case "ab".reverse` | P12 |
| `@ruby:begin_loop_body` | `,@ruby:begin_loop_body`（ほかの注釈に足す） | 変換器 `ast-handlers/control-flow.js` | 生成器 `scrub.js` | `begin ... end while` | P12 |
| `@ruby:block_param` | `@ruby:block_param:<番号>:<名前>`（1 行に 1 つ） | 変換器 `smalruby-ruby.js` / `control.js` | 生成器 `block-params.js`、VM `scratch-vm/src/extensions/smalruby_ruby/block-params.js` | `@ruby:block_param:1:i` | P13 |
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
