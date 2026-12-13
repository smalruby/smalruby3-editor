# Replace the query-string package with URLSearchParams

- User Story: smalruby/smalruby3-editor#3377
- Status: accepted
- Date: 2026-12-12
- Upstream: packages/scratch-gui/package.json, packages/scratch-gui/src/lib/query-parser-hoc.jsx, packages/scratch-gui/src/lib/save-project-to-server.js, packages/scratch-gui/src/lib/detect-locale.js, packages/scratch-gui/src/containers/blocks.jsx, packages/scratch-gui/test/unit/util/tutorial-from-url.test.js

Sorry, this is written in Japanese.

# query-string をやめ、URLSearchParams で URL のクエリを読む

upstream の scratch-gui は `query-string` を `5.1.1` に固定している。`query-string` 5.1.1 は `decode-uri-component` `^0.2.0` に依存し、
どちらにも、壊れた `%xx` を含む文字列をデコードするときの DoS の脆弱性（high）がある（GHSA-vcc3-ghjq-m6fr・GHSA-qr28-fpjm-wq7f）。
ルートの `npm audit --omit=dev` に high が残る。直った版（`query-string` 9.5 以上・10.x、`decode-uri-component` 0.5.1）は、
どちらも ESM だけのメジャー版。upstream（scratch-editor の develop）は、まだ 5.1.1 のまま。

## 判断基準や制限

* `npm audit --omit=dev` の critical・high を 0 にする。
* upstream のファイルの変更を少なくする（取りこみのときにぶつかりにくくする）。
* 呼び出し側が頼っている結果の形（同じキーが続くと配列、`=` の無いキーは `null`）を変えない。

## 選択肢

* `query-string` を 10.x に上げる
* `query-string` を使うのをやめ、ブラウザの `URLSearchParams` で読む小さな関数に置きかえる

## 決定

**採用:** `URLSearchParams` で読む小さな関数に置きかえる

* `src/lib/url-query.js`（Smalruby 固有）に `parseQueryString` と `stringifyQueryString` を置き、`query-string` と同じ形の default export
  （`parse` / `stringify`）も出す。upstream の 4 か所（テスト 1 つを含む）は import の 1 行だけをマーカーで囲んで差しかえ、
  呼び出し（`queryString.parse` / `queryString.stringify`）は upstream のまま残す（`blocks.jsx` の import は、もとから Smalruby のマーカーの中）。
  `package.json` から `query-string` を外す。
* `parseQueryString` は `query-string` 5 の `parse` と同じ形を返す（プロトタイプの無いオブジェクト・同じキーは配列・`=` の無いキーは `null`）。
  デコードは `URLSearchParams` に任せる。`URLSearchParams` は壊れた `%xx` を例外にしない（`%` だけならそのまま残し、UTF-8 として正しくない並びは U+FFFD にする）。
  `query-string` 5 は壊れた `%xx` をそのまま残していたが、呼び出し側はどれも決まった値（言語・チュートリアル・ブロックの名前）だけを使うので影響しない。
* `stringifyQueryString` は `query-string` 5 の `stringify` と同じ出力にする（キーを並べかえ、`encodeURIComponent` に加えて `!'()*` もエスケープ）。
  `URLSearchParams#toString` は空白を `+` にするなど出力が変わるので使わない。
* URL のパラメータを新しく足すときは、これまでどおり `src/lib/url-params.js` に足す。`url-query.js` は upstream が `query-string` で読んでいた所の置きかえ。
* upstream が `query-string` を直した版に上げたら、この差を戻すかを見直す。

## 各選択肢の良い点と悪い点

### `query-string` を 10.x に上げる

* `+` upstream のソースは変えなくてよい
* `-` ESM だけなので、jest の `transformIgnorePatterns` などの設定を変える必要がある
* `-` `parse` の結果の形がメジャー版で変わっていないかを、使う所ごとに確かめる必要がある
* `-` 依存（とその先の依存）が残る

### `URLSearchParams` で読む小さな関数に置きかえる

* `+` 依存が 3 つ減る（`query-string`・`decode-uri-component`・`strict-uri-encode`）
* `+` jest やビルドの設定を変えなくてよい
* `-` upstream のファイル 4 つに、マーカーで囲んだ import の差しかえが入る
