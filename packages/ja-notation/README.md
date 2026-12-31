# ja-notation

日本語のプログラムの書き方（大学入学共通テスト「情報」の **共通テスト用プログラム表記** と、**DNCL 風の形**）と
Ruby を、構文木を通して両方向に変換するライブラリです。スモウルビーの日本語モードがこれを使います。

- ライセンス: **MIT**（[`LICENSE`](LICENSE)。リポジトリのほかの部分は AGPL-3.0）
- 依存: なし（Node の標準と、呼ぶ側が渡す関数だけ）。ESM の JavaScript で、ビルドは要りません（`src/` がそのままパッケージ）
- パッケージ名: `@smalruby/ja-notation`（仮。いまは `private`。公開と名前の見直し、Ruby での実装は別の作業）

設計は [`docs/ruby-editor/converter-roadmap.md`](../../docs/ruby-editor/converter-roadmap.md) の 2 章
「ライブラリにするときの約束」、記法は [`docs/dncl/policy.md`](../../docs/dncl/policy.md) が正です。

## 使い方

```js
// ruby: 'x = 1\nputs(x)'、jaLines: [1, 2]（Ruby の行ごとの日本語の行）、errors: []
// Ruby → 日本語。prism の解析の関数を呼ぶ側が渡します（ライブラリは wasm を持ちません）。
import { loadPrism } from '@ruby/prism';
import { jaToRuby, rubyToJa } from '@smalruby/ja-notation';

// 日本語 → Ruby。表を渡さないと、名前はローカル変数で、関数はありません。
const table = {
    functions: { 表示する: { build: (args, ruby) => ruby.send(null, 'puts', args) } },
};
const { ruby, jaLines, errors } = jaToRuby('x = 1\n表示する(x)', table);

// @ruby/prism 2.x の解析の関数は、ソースの UTF-8 のバイト列を受け取ります。
const parseBytes = await loadPrism();
const parse = (source) => parseBytes(new TextEncoder().encode(source));
const { ja } = rubyToJa('x = 1\nwhile x < 10\n  x += 2\nend', { parse });
// ja: 'x = 1\nx < 10 の間繰り返す:\n    x += 2'
```

| 関数                                                          | すること                                                                                                         |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `jaToRuby(source, table)`                                     | 日本語 → Ruby。`{ruby, jaLines, errors, program}`（誤りがあれば `ruby` は null。誤りは日本語の行・列）           |
| `rubyToJa(source, {parse, ...table})`                         | Ruby → 日本語（標準の形）。`{ja, errors, program}`（誤りがあっても書けるところは書く。誤りは Ruby の行・列）     |
| `parse(source)`                                               | 日本語 → JaAST（標準の形と DNCL 風の形を同じ JaAST に読む）                                                      |
| `buildRuby(program, table)` / `writeRuby(...)`                | JaAST → RubyAST → Ruby のテキスト                                                                                |
| `readRuby(result, source, table)` / `writeJa()`               | prism の構文木 → JaAST → 日本語のテキスト                                                                        |
| `readSettings(comments)` / `settingsSentences`                | 冒頭の説明文 ⇔ 設定（`indexBase`・`commentMarker`・`logicNote`）                                                 |
| `settingsOfSource(source)` / `withSettings(source, settings)` | テキストの冒頭から設定を読む ／ 冒頭の説明文を書きかえる（ほかのコメントとコードはそのまま。添字は書きかえない） |
| `SETTINGS_PATTERNS`                                           | よくある設定のパターン（`example` = 例示の形、`indexFromOne` = 添字が 1 から始まる問題）                         |

表（`table`）の欄は `src/build-ruby.js`（日本語 → Ruby）と `src/read-ruby.js`（Ruby → 日本語）の JSDoc にあります。
スモウルビーの表は `packages/scratch-gui/src/lib/dncl/ja-notation-table.js` です（このパッケージには入れません）。

キーワード引数（`koshien.calc_route(result: x)` のような Ruby）は、日本語には書き方を出しません。日本語では位置の引数だけを書き、
表がキーワードに対応づけます。日本語 → Ruby は表の `build` の中で `ruby.keywords({result: x})` を引数の最後に置き、
Ruby → 日本語はキーワード引数で終わる呼び出しを表の `keywordCalls` だけが読みます（`calls` には渡しません。
キーワードを落として読むことが無いように）。`**h`・`:k => v`・値を省いた `k:` は読まず、日本語では書けない命令として伝えます。

結果を引数の変数に書き込む Ruby（`koshien.calc_route(result: x)` のような）は、日本語では値を返す関数として書きます（`x = 最短経路()`）。
Ruby → 日本語では、`keywordCalls` が `helpers.assign(左の変数, 値)` を返すと、その呼び出しを代入の文として読みます
（呼び出しが文そのもののときだけ。式の中では読まず、日本語では書けない命令として伝えます）。
命令は日本語にあるのに引数が理由で書けないとき（結果を入れるのがステージの変数 `$x` のとき）は、`helpers.keep(call.node)` を返すと、
Ruby のまま残し、引数の誤りだけを伝えます。`keep` は引数を読まないので、先に `helpers.expression` で引数を読んでおきます（読まないと誤りが出ません）。
引数の誤りを表のことばで伝えたいとき（結果を入れる変数が選ばれていない `nil` など）は、その引数を読む代わりに
`helpers.fail(message, 引数のノード)` を呼びます（`bad-arguments` の誤りの文になる。日本語 → Ruby の `ruby.fail(message)` と同じ）。
`null` を返すと、命令そのものも書けない命令として伝えます。`keep` も、呼び出しが文そのもののときだけ使われ、式の中では命令そのものも伝えます。

ブロック付きの呼び出し（`koshien.when_connect_game(name: x) do ... end` のような）は、表の `blockCalls` が読むと、
日本語では呼び出しだけの 1 行と、その下に同じ字下げで並ぶブロックの中の文になります（`end` の行は日本語にありません。
`end` の行末のコメント（`end # c`）は、呼び出しの行の行末に付けます。呼び出しの行にもコメントがあれば、その後ろにつなげます）。
読むのはプログラムの文（ほかの文の中ではないもの）で、ブロックに引数（`|x|`）が無いものだけです。呼び出しの文は、
`end` の行を `closeLine` に持ちます（ブロックの中の文と、そのあとの文を見分けるため）。
表の関数に `assignsArray: true` を付けると、その関数は `変数 = 関数(…)` の形でだけ書け（ほかの所に書くと `needs-assign` の誤り）、
左の変数は配列になり、`build(args, ruby, target)` の `target` にその変数の Ruby が渡ります。
`arrayArgument` は `true`（1 つ目の引数）のほかに、配列の引数の位置（0 から）を数で書けます。
`build` は、引数がちがう理由を `ruby.fail(message)` で返せます（`bad-arguments` の誤りの文になる）。
プログラムが `関数 名前(…):` で定義した関数は、表の同じ名前の関数より先に使います（人が作った関数を、黙って表の関数に置きかえない）。
関数の引数は Ruby のローカル変数なので、表の `variable` を通しません。大文字で始まる引数（`関数 goukei(Data):`）は、Ruby では前に `_` を付けた名前（`def goukei(_Data)`）にし、
Ruby → 日本語では、関数の引数のうち `_` と大文字で始まるものを `_` を外した名前に戻します（[`src/parameter-name.js`](src/parameter-name.js)。関数の外のローカル変数 `_A` はそのままです）。

終わらない繰り返し `1 == 1 の間繰り返す` は Ruby の `loop do ... end` です（両方向）。同じ中身の中で後ろに文が続くとき（コメントと関数の定義は除く）は
`while 1 == 1` にします（`loop` の後ろに文を置けない処理系のため）。いちばん外の段で後ろの文を別のかたまりとして残せる処理系は、表の
`scriptEndsAtEndlessLoop: (program) => true` で、そこも `loop do` にできます。

## JaAST の形

JaAST はただの JSON（クラスなし）なので、ほかの言語の実装とテストのデータを分け合えます。正は [`src/ja-ast.js`](src/ja-ast.js) です。

- どのノードも `type`・`line`（日本語の行。1 から）・`column`（0 から）を持ちます。
- `Program { settings, body, lineCount?, blankLines? }`。`settings` は冒頭の説明文から読んだ設定。
  `lineCount` / `blankLines` は `readRuby` が付け、`writeJa` が空行を保つのに使います。
- 文: `Assign`・`OpAssign`・`MultiAssign`・`Input`・`ExpressionStatement`・`If`・`While`・`For`・`FunctionDef`・`Return`・`Append`・`Comment`・`RubyCode`。
  `Append { target, value }` は `A に 値 を追加する`（配列の最後に足す。Ruby は `A.push(値)`、`A << 値` も読む）。
  ブロックの文は `closeLine`・`closeAfter`、自分の行で閉じたもの（DNCL 風の形）は `closeOwnLine`・`closeComment` も持ちます。
- 式: `Number`・`String`・`Boolean`・`Name`・`Index`・`ArrayLiteral`・`Call`・`Unary`（`parens?`）・`Binary`・`RubyCode`。
- `A[i,j]` は入れ子の `Index`（`A[i][j]` と同じ木）で、外側に `comma: true` が付きます。
  `A[i,j]` と書けるのは表だけです。表とは、同じプログラムに `A = [[...]]` がある配列のことです（`src/tables.js`）。
  表でない配列の `A[i,j]` は誤り（`not-a-table`）にし、`writeJa` は表の要素を `A[i,j]`、ほかを `A[i][j]` と書きます。
- `RubyCode { text }` は日本語の形が無い Ruby をそのまま持ちます（`readRuby` だけが作ります）。

## テスト

```bash
npm test --workspace=packages/ja-notation        # lint と node --test
npm run test:unit --workspace=packages/ja-notation
```

テストのデータは [`test/data/`](test/data/) の JSON です。のちの Ruby の実装も同じデータを流せるように、
入力と期待する出力だけを持ちます（JS のテストはそれを読んで比べるだけ）。

| ファイル          | 中身                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `parse.json`      | `programs`（日本語 → JaAST の全体）、`same`（同じ JaAST に読む 2 つの書き方。`positionKeys` の位置を除いて比べる）、`errors`（誤り） |
| `ja-to-ruby.json` | 日本語 → Ruby と行の対応（`jaLines`）、または誤り                                                                                    |
| `ruby-to-ja.json` | Ruby → 日本語と誤り（Ruby は prism で解析する）                                                                                      |
| `write-ja.json`   | JaAST → 日本語（式の括弧・演算子の書き方）                                                                                           |
| `settings.json`   | 設定の読み書き（`read`・`sentences`・`programs`）と、設定のある Ruby ⇔ 日本語の両方向（`jaToRuby`・`rubyToJa`）                      |
| `tables.json`     | 表（`A[i,j]`）の日本語 ⇔ Ruby、受け付ける書き方、誤り                                                                                |

データの中の `table` は、各実装がテストの中で作る表の名前です:

- `none`: 表なし（名前はローカル変数、関数なし）
- `plain`: `表示する` が `puts`、`整数(x)` が `x.to_i`（引数の要る関数）
- `gets`: 入力が `gets` だけの値（`x = gets`、`【整数を入力】` は `gets.to_i`）。Ruby → 日本語では、入力だけを代入する行を入力として読む（表の `input.kindOfAlone`）
- `keywords`: Ruby がキーワード引数をとる関数（`記録する(x)` は `record(result: x)`、`置く(a, b, c)` は `place(a, at: b, size: c)`）
- `scripts`: いちばん外の段の終わらない繰り返しの後ろの文を、別のかたまりとして残す（`scriptEndsAtEndlessLoop`）
- `results`: 配列は `名前_list`。`x = 集める(a)` は結果を `x` に書き込む（`collect(a, into: x_list)`）、`探す(a, B)` の 2 つ目は配列、`選ぶ(a)` は文字列でない引数の理由を言う

誤りは `{code, message, line, column, name?}` をそのまま比べます（`message` もライブラリの出力です）。

### 守ること

- データは **自作のプログラムだけ** にします。**大学入試センターの問題は使いません**（`docs/dncl/policy.md`）。
- AGPL のコードを写しません（MIT で出すため）。ファイルの先頭に `// SPDX-License-Identifier: MIT` を書きます（`test/boundary.test.js` が確かめます）。
- `src/` は `src/` の中だけを import します（拡張子 `.js` 付き）。
- 構文木をたどる処理は再帰で書かず、ジェネレーターにして `src/run.js` の `run` で動かします（子をたどるところで `yield`）。数千項の式や深いブロックでも呼び出しのスタックが尽きないように（`test/deep.test.js`）。
- スモウルビーの表を通した記録（コーパスとゴールデン）は scratch-gui の `test/fixtures/ja-notation/` にあります。
