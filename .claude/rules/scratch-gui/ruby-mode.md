---
paths:
  - "packages/scratch-gui/src/lib/ruby-to-blocks-converter/**"
  - "packages/scratch-gui/src/lib/ruby-generator/**"
  - "packages/scratch-gui/src/lib/prism-parser*"
  - "packages/scratch-gui/src/lib/ruby-parser*"
  - "packages/scratch-gui/src/containers/ruby-tab/**"
  - "packages/scratch-gui/src/containers/ruby-tab*"
description: "Ruby ↔ Blocks 変換、prism パーサー、Monaco Editor 統合のアーキテクチャ。Ruby コード変換の仕組みを理解する際に使用。"
---

# Ruby Mode Integration

## 橋渡しパターン集を先に読む（必須）

- 変換器（`ruby-to-blocks-converter/`）・生成器（`ruby-generator/`）を直す前に、
  **`docs/ruby-editor/bridging-patterns.md`** を読む。似たパターンがあれば同じ名前・注釈 `@ruby:*` の形にそろえる。
- **書けるようにするか・エラーにするかを決めるとき**は、パターン集の「設計の方針」に照らす。スモウルビーの Ruby は極力 Scratch と
  互換にし、「Ruby のこの書き方は、ブロックではこうなる」と見せて Ruby の理解を深める。値が Ruby のインタプリタと少し違うのは許す
  （人間の判断・2026-12-26）。人間に案を出すときは、案ごとに「どのブロックになるか」と「Ruby に戻した形」を添える。
- 橋渡しの工夫（予約された名前・注釈の種類や形・ブロックの組み合わせ）を足す・変えたとき、
  不具合を直して考慮漏れがわかったときは、同じ PR でパターン集の該当パターンと「注釈 `@ruby:*` の一覧」を直す。
  手順はパターン集の「新しい橋渡しパターンを足すときのチェックリスト」。

## Parser: @ruby/prism

Ruby code is parsed using [@ruby/prism](https://github.com/ruby/prism), a WebAssembly-based Ruby parser. The WASM module runs both in the browser and in Node.js (for tests).

- **Entry point**: `src/lib/prism-parser.js` — loads the WASM module and caches the prism instance
- **High-level API**: `src/lib/ruby-parser.js` — wraps prism-parser for use by converters
- **Locations (`@ruby/prism` 2.x)**: `node.location` is a `Location` object with the byte offsets `startOffset` / `length`. `startLine()` / `startColumn()` / `endLine()` are **methods** (columns in bytes), so do not test `typeof location.startLine`; compute lines and columns from `startOffset` and the source as the converter does (`node-utils.js`).
- **Field names (2.x)**: `while` / `until` / `when` / `unless` have `whileKeywordLoc` / `untilKeywordLoc` / `whenKeywordLoc` / `unlessKeywordLoc` and `endKeywordLoc` (not `keywordLoc` / `closingLoc`); the content of a symbol is `contentLoc` (not `valueLoc`); `in` of `case ... in` has `inKeywordLoc` / `thenKeywordLoc` (not `inLoc` / `thenLoc`), and `expr in pattern` (`MatchPredicateNode`) has `keywordLoc` (not `operatorLoc`).

## Ruby ↔ Blocks Conversion

| Direction | Directory | Description |
|-----------|-----------|-------------|
| Ruby → Blocks | `src/lib/ruby-to-blocks-converter/` | Walks prism AST, creates Scratch block data |
| Blocks → Ruby | `src/lib/ruby-generator/` | Generates Ruby source from block tree |

**Key files in `ruby-to-blocks-converter/`:**
- `index.js` — entry point, orchestrates conversion
- `ast-handlers/` — handlers for each prism AST node type
- `converter-registry.js` — registry mapping block opcodes to converters
- `register-converters.js` — registers all converter modules
- `target-applier.js` — applies converted blocks to a Scratch target (VM)
- `scope-manager.js` — variable/scope tracking during conversion

## converter の実装規約（現行実装から）

- **正典形**: 各 converter ファイルは `const XxxConverter = { register: function (converter) {...} }`
  を default export する（全 converter がこの形）。
- **登録は `register-converters.js` の 2 箇所**: ① import を追加、② 実行配列
  （`[...].forEach(x => x.register(converter))`）に追加。
- **登録 API**（`converter-registry.js` の mixin が提供）: `registerOnSend(receiver, name,
  numArgs, fn)` / `registerOnSendWithBlock`（`do...end` ブロック付き呼び出し）/
  `registerOnSendMyBlock` / `registerOnIf` / `registerOnUntil` / `registerOnOpAsgn` /
  `registerOnAnd` / `registerOnOr` / `registerOnVar` / `registerOnVasgn` / `registerOnDefs`。
  - receiver の特殊値: `'self'` → sprite + stage に展開、`'any'` → 全 receiver、配列指定も可。
  - handler は `{receiver, receiverName, name, args, rubyBlockArgs, rubyBlock, node}` の
    params オブジェクトで受ける。文字列/数値は `new Primitive('str', value, node)` でラップ。
- **新しい変換は表か registerOnXxx で書く**: 1 対 1 でブロックになる呼び出しは、各 converter の
  `XXX_SENDS` の表（`send-table.js` の `registerSendTable`。`numberArg` / `textArg` / `menuArg` /
  `menuInputArg` / `colorArg` / `fieldArg` と、列 `type` / `fields` / `receiverArg` / `hat` /
  `selfReceiver`（`onSelf`））に行を足す。表で書けない形（配列・キーワード引数・引数で opcode を
  選ぶもの・Ruby の式のレシーバーを変えるもの）は `registerOnSend` などの handler で書く。
  converter オブジェクトに `onXxx` を直接持たせる古い形式は廃止した（`_callConvertersHandler` は
  registerOnXxx の配列だけを見る）。表の opcode に生成器があることは `send-table.test.js` が確かめる。
- **opcode prefix の不変条件**: 拡張ブロックの opcode は `<extensionId>_<camelCase>` 形式で、
  **最初の `_` より前が拡張機能 ID と一致**しなければならない。`converter-errors.js` の
  `getExtensionIdForOpcode` が prefix から「ロードが必要な拡張」を導いてエラー帰属するため、
  不一致だとエラーメッセージが壊れる（`CORE_EXTENSIONS` = argument/colour/control/data/event/
  looks/math/motion/operator/procedures/**ruby**/sensing/sound は拡張扱いしない）。

## generator の実装規約（現行実装から）

- **正典形**: 各 generator ファイルは `export default function (Generator) {
  Generator.<opcode> = function (block) {...}; return Generator; }`。
- **登録は `ruby-generator/index.js` の 2 箇所**: ① import、② `XxxBlocks(RubyGenerator);` の
  適用呼び出し。`RubyGenerator` は単一インスタンス。
- **戻り値規約**: statement ブロックは `` `code\n` `` 文字列（HAT/wrapper は
  `block.isStatement = true`）、値ブロックは `[code, Generator.ORDER_xxx]` タプル
  （ORDER 定数は `index.js` に定義）。
- **converter ⇔ generator の対称性**: 同一 opcode（メニュー opcode 含む）を必ず両側で扱う。
  片側だけの追加はラウンドトリップ（Ruby → Blocks → Ruby）を壊すので逸脱。
  テストは `test/helpers/expect-to-equal-blocks.js` のヘルパー
  （`convertAndExpectToEqualBlocks` / `rubyToExpected` 等）を使う（`testing.md` 参照）。

converter/generator 追加の全体手順（VM 拡張との対応関係）は
`.claude/rules/scratch-gui/extension-ruby-policy.md` と
`.claude/rules/scratch-vm/development.md` の「Ruby ラウンドトリップとの整合」も参照。

## Monaco Editor

Ruby code editing uses Monaco Editor (`@monaco-editor/react`). The Ruby editor is integrated in `src/containers/ruby-tab/`.
