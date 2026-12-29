# 拡張機能: Smalruby Ruby

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された拡張機能

- **Smalruby ランタイム対応**: ❌（smalruby3 gem 側はそもそも Ruby 環境のため、本拡張に相当する API は Ruby 言語自体が提供）
- **デフォルト表示**: ✅（拡張機能ライブラリにデフォルトで表示される）

## 概要

**Ruby 言語の組み込みメソッド**（`String`, `Array`, `Hash` のメソッド）を Scratch ブロックとして提供する拡張機能。「`.upcase`」「`.length`」「`.each` { ... }」のような Ruby 標準メソッドを、ブロックでも書けるようにすることで、**ブロックと Ruby コードの間の表現力ギャップ**を埋める。

Ruby 経験者にとっては馴染みの深いメソッドが、ブロックプログラミングのみのユーザーにとっては「リスト操作」「文字列操作」の道具として提供される。

加えて以下の補助機能も提供：

- **戻り値ブロック**: メソッドからの戻り値を扱う仕組み（`returnValue`, `returnValueTruthy`, `setListToReturnValue`）
- **ブロックパラメータ**: ブロック内で受け取る引数 (`_1`, `_2` ...) を取得する仕組み (`blockParam`)

## ユーザーストーリー

- **Ruby を学んでいる中高生**として、Ruby 標準ライブラリのメソッドをブロックでも使いたい
- **ブロックプログラマー**として、文字列を大文字化する／配列の各要素に処理を適用するなど、より高度な操作をブロックでもしたい
- **Smalruby ユーザー**として、Ruby コードでよく使う `.map`, `.each`, `.select`, `.upcase` のようなメソッドが Scratch ブロックでも使えると嬉しい
- **メソッド作成の練習中**として、メソッドが「戻り値」を持つ概念をブロックで実体験したい

## UI / 操作フロー

1. ブロックパレットの「拡張機能を追加」から **Ruby** を選ぶ
2. ブロックパレットに Ruby 拡張ブロックが表示される
3. データ（文字列・配列・ハッシュ）に対して **stringMethod / arrayMethod / hashMethod** ブロックを使ってメソッドを呼び出す
4. メソッドの戻り値は `returnValue` ブロックで取得
5. ブロック付きメソッド（`.each` 等）は **arrayMethodWithBlock / hashMethodWithBlock** を使い、ブロック内で `blockParam` で引数を参照

## 主要ファイル

### scratch-gui

- `packages/scratch-gui/src/lib/libraries/extensions/smalruby-ruby/` — 拡張機能登録（アイコン）
- `packages/scratch-gui/src/lib/ruby-generator/block-params.js` — ブロック内の引数の名前を決める
- `packages/scratch-gui/src/lib/ruby-generator/kept-return-values.js` — 離れた所で読むまでに変わりうる戻り値を、変数 `@_ret1` に控えると決める
- `packages/scratch-gui/src/lib/ruby-generator/` — 各メソッドカテゴリの Ruby 生成（要追加調査）
- `packages/scratch-gui/src/lib/define-dynamic-block.js` — メニューで選んだメソッドに合わせて、ブロックの欄を作り直す（下の「メソッドを選んだときの欄」）

### scratch-vm

- `packages/scratch-vm/src/extensions/smalruby_ruby/index.js` — 拡張機能本体
  - `_setReturnValue` / `_getReturnValue` — スレッドローカルな戻り値管理
  - `stringMethod`, `arrayMethod`, `hashMethod` — メソッド実行ディスパッチ
  - `arrayMethodWithBlock`, `hashMethodWithBlock` — ブロック付きメソッド
  - `blockParam` — ブロック内の引数取得 (`_1`, `_2` ...)
- `packages/scratch-vm/src/extensions/smalruby_ruby/block-params.js` — ブロック内の引数の値を、くり返しごとに持つ・読む
- `packages/scratch-vm/src/extensions/smalruby_ruby/translations.json` — i18n
- メソッド実装は別ファイルに分割（要追加調査: string-methods.js, array-methods.js, hash-methods.js 等）

### infra

なし。

## ブロックパレット

![ブロックパレット](screenshots/0101-block-palette-1280x800.png)

## 関連ブロック（主要 opcode）

| opcode | 説明 |
|---|---|
| `stringMethod` | 文字列メソッド呼び出し（`upcase`, `gsub`, `split` など）。`split` の値は項目を空白でつないだ文字列で、分けた項目はスレッドにも控える（`lines`・`sort`・`reverse`・`keys`・`values` も同じ） |
| `arrayMethod` | 配列メソッド呼び出し（`first`, `last`, `reverse`, `[]` など）。`[]` は `split` の値の n 番目の項目（`"10:3".split(":")[0]` は `"10"`。負の数は後ろから） |
| `arrayMethodWithBlock` | ブロック付き配列メソッド（`each`, `map`, `select` など）|
| `hashMethod` | ハッシュメソッド呼び出し |
| `hashMethodWithBlock` | ブロック付きハッシュメソッド。パレットから置いたときは、ハッシュのリスト（`_hash_h_keys_` か `_hash_h_values_`）を受け手に入れると、その組の数だけくり返す |
| `returnValue` | メソッドの戻り値取得 |
| `returnValueTruthy` | 戻り値の真偽（Ruby 流: nil/false/'' のみ偽）|
| `setListToReturnValue` | リスト [LIST_NAME] を戻り値にする。直前のメソッドが配列を返すなら、その項目でリストの中身を全部入れかえる（`$a = "10:3".split(":")`）。配列でない値（`upcase` など）は 1 項目で、空の文字も 1 項目（Ruby では `$a = ["ab".upcase]`）。前にメソッドが動いていなければ空になる。リストが無ければ何もしない |
| `blockParam` | ブロック内引数取得 (`_1`, `_2` ...) |

> 各ブロックの Ruby 表現は [`docs/smalruby-language-spec-extensions.ja.md`](../smalruby-language-spec-extensions.ja.md) を参照。

### メソッドを選んだときの欄

`stringMethod`・`arrayMethod`・`hashMethod` は、メニューで選んだメソッドの引数（`argumentsByMethod`）に合わせて欄が変わる。

- 続けて使う欄は、打った文字とつないだブロックをそのまま残す。新しく出る欄には、メソッドごとの最初の値が入る。
- `*` と `[]` の引数は数の欄（`"ab" * 3`・`[0]`）、ほかは文字の欄。続けて使う欄の種類が違うときは、欄を作り替えて値を残す。
  数の欄に入れられない文字は、最初の値に戻す（文字の `["0"]` は、ルビータブで変換できない）。
- 無くなる欄につないだブロックは、外れてコードの場所に残る。
- レシーバーが文字の欄のブロックで `!` の付くメソッドを選んでも、文字の欄のまま（変数の名前を打つ）。変数のメニューになるのは、
  Ruby から変換したブロック。そのブロックで `!` の付かないメソッドを選ぶと、文字の欄に変わる。
- 選ぶ操作は、元に戻す・やり直すの 1 回分。

### ブロックの名前

3 つのブロックの名前は、パレット・置いたブロック・メニューで選んだあと・Ruby から変換したブロック・前に保存した作品のどれでも同じ。

| 画面の言葉 | `stringMethod` | `arrayMethod` | `hashMethod` |
|---|---|---|---|
| 日本語 | 文字列 | 配列 | ハッシュ |
| にほんご | もじれつ | はいれつ | はっしゅ |
| ほかの言葉 | String | Array | Hash |

- ブロックが持つ文（mutation の `text`）の名前は、英語のことも、置いたときの言葉のこともある。描くときだけ、文の最初の `[` より前を、
  いまの言葉のパレットの文に置きかえる（`define-dynamic-block.js` の `textWithPaletteName`）。保存する中身・動き・Ruby は変わらない。
- 名前を変えるときは、`translations.json`（日本語・にほんご）と、`block-definitions.js` の `getBlocks` の `default`（ほかの言葉）だけを直す。
  メソッドごとの文（`argumentsByMethod` の `text`）の名前は、直さなくてよい（描くときに使わない）。

## Ruby のセマンティクスとの関係

- 戻り値は **スレッドローカル** (`util.thread._smalrubyReturnValue`) に保存される
- 配列を返すメソッドの項目は、スレッドに 2 つに分けて控える（どちらも `{value, items}`）。値の文字列からは、空白を含む項目を分けなおせないため
  - `_smalrubyReturnItems`: `split` だけが書く。続けて書いたメソッド（`split(":")[0]`・`split(":").first`）が読む
  - `_smalrubyReturnArray`: `split`・`lines`・`sort`・`reverse`・`keys`・`values` が書き、ほかのメソッドは消す。`setListToReturnValue` のためだけのもので、戻り値の計算には使わない（使うと `"10:03".split(":").sort.first` のような、もうある作品の値が変わる）
- `!` の付くメソッド（`reverse!`・`delete!`・`gsub!`・`sort!`）の受け手は、値ではなく、変える変数・リストの名前。パレットのブロックでは、欄に名前を文字で入れる（`r` と入れると Ruby は `@r.reverse!`）。その名前のものが無ければ何もせず、Ruby にも何も書かない。欄に変数のブロックなどを入れると、そのブロックの値を名前として探す。この形は Ruby に書けないので、ルビータブで直し方の分かるエラーになる（決まりは [`bridging-patterns.md`](../ruby-editor/bridging-patterns.md) の P3）
- `setListToReturnValue` のフィールド `LIST_NAME` は、リストの id ではなく名前を持つ（甲子園の「リストに保存する」と同じ）。コードタブでリストの名前を変えても、ブロックの名前は変わらない
- Ruby の真偽値判定（`nil`, `false`, 空文字を「偽」、それ以外を「真」）を `returnValueTruthy` で再現
- ブロック内引数 (`_1`, `_2`) は Ruby 2.7+ の Numbered Block Parameters を意識
- 二重のくり返しでは、どちらの引数も `_1` になる。引数の値はくり返しごとに持ち、どのくり返しの引数かは注釈の名前で見分ける（決まりは [`bridging-patterns.md`](../ruby-editor/bridging-patterns.md) の P13）
- パレットから置いたくり返しの引数には名前が無いので、Ruby に変えるときに名前を付ける（`5.times do |i|`・`@a.each do |item|`・`@h.each do |key, value|`）。くり返しのあとで読むときは、最後の値を変数 `@last_value` に控える形で書く。単独で置いた `blockParam` は、Ruby に何も書かない

## 設定・データ永続化

なし。

## テスト

- VM 単体テスト: `packages/scratch-vm/test/unit/extension_smalruby_ruby_each.js`・`extension_smalruby_ruby_nested_block_params.js` ほか
- メソッドを選んだときの欄: `packages/scratch-gui/test/integration/ruby-method-block-menu.test.js`（画面）・`packages/scratch-vm/test/unit/engine_blocks_dynamic_arguments.js`（VM）
- ブロックの名前: `packages/scratch-gui/test/unit/lib/method-block-name.test.js`（3 つの言葉とすべてのメソッド）・上の `ruby-method-block-menu.test.js`（言葉の切りかえ・元に戻す）

## 関連ドキュメント

- [`docs/ruby-editor/`](../ruby-editor/) — Ruby ↔ Blocks 変換
- [`docs/smalruby-language-spec.ja.md`](../smalruby-language-spec.ja.md) — Smalruby Ruby 言語仕様
- [`docs/smalruby-language-spec-extensions.ja.md`](../smalruby-language-spec-extensions.ja.md) — 拡張機能の Ruby 表現
- `.claude/rules/scratch-gui/extension-ruby-policy.md` — 拡張機能の Ruby 対応方針

## 関連 Issue / PR

主要 PR は履歴を参照（`feat:.*ruby_extension|smalruby_ruby` で grep）。
