# 日本語モード（共通テスト用プログラム表記）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

> **方針**: 日本語モードが対応するのは、共通テスト「情報I」の**共通テスト用プログラム表記**（情報関係基礎の DNCL とは別物）。文法の決め方と目指す形は [方針](./policy.md) を先に読む。

## 概要

**日本語タブ**で **日本語のプログラミング言語**（コードでは「DNCL モード」と呼んでいる）を使えるようにする機能。`if`, `while` ではなく `もし x > 0 ならば:`, `x > 0 の間繰り返す:` のように、共通テストの問題と同じ日本語の書き方でプログラムを書いて動かせる。

日本語モードが対応するのは、共通テスト「情報I」の共通テスト用プログラム表記で、その例題に合わせた書き方を**標準の形**、`を実行する` で閉じる・`かつ` を使う以前の書き方を **DNCL 風の形**と呼ぶ（[方針](./policy.md)）。Smalruby はこれを内部的に Ruby コードにトランスパイルしてから Scratch ブロックに変換して実行する。

```
日本語のコード → (ja-notation: 日本語の構文木 → Ruby の構文木) → Ruby コード → Scratch ブロック → 実行
```

**標準の形の貼り付け**: 共通テスト用プログラム表記の形のプログラム（非公式の例題集 [nodai2hitc.github.io/ictl_example](https://nodai2hitc.github.io/ictl_example/) などの形も）を **そのままコピペして実行** できる。`(N) ` 行番号、`｜` / `⎿` インデントマーカー、`もし ... ならば:` 末尾コロン、`の間繰り返す:` / `増やしながら繰り返す:` 形式、`hidari = 0 , migi = kazu - 1` のような同一行複数代入、`and` / `or` / `not`、`NAME(ARGS) を定義する` 形式の関数定義などをサポート。詳細は「標準の形の読み込み」セクション参照。

ブロック → Ruby → DNCL の逆方向変換にも対応しているため、ビジュアルブロックで作った作品を日本語コードで読むことも可能。書き出しは**標準の形**（字下げと行末の `:`、`and` / `or` / `not`。[`notation.md`](notation.md) の「書き出しの形」）で、DNCL 風の形（`を実行する` で閉じる・`かつ`）は読み込みだけ受け付ける。

## ユーザーストーリー

- **小学校高学年**として、英語を覚えなくても本格的なプログラミングをしたい
- **共通テスト対策中の高校生**として、問題文の共通テスト用プログラム表記のプログラムを、そのまま動かして読み解く練習をしたい
- **教師**として、英語キーワードに躓く生徒に「日本語でプログラミングできる」段階的な学習体験を提供したい
- **プログラミング初心者**として、`if (x > 0) { ... }` のような記号より「もし x > 0 ならば」のように母国語で読みたい

## 話題ごとのファイル

コードのコメントやほかの docs が、この README の節として名前を挙げているものは、次のファイルにある。

| ファイル | 中の見出し |
|---|---|
| [`tab.md`](tab.md) | UI / 操作フロー ／ 読むモードと書くモード（行番号と罫線） ／ 日本語タブのツールバーとメニュー ／ 生成AI に相談 |
| [`command-list.md`](command-list.md) | 命令一覧 |
| [`block-limits.md`](block-limits.md) | ブロック制限の通知と、すべてのブロックに戻す導線 ／ コードタブから日本語タブへ（日本語にできないブロックがあるとき） ／ 日本語のタブを押せなくする（日本語で書けない命令を使ったあと） |
| [`notation.md`](notation.md) | 書き出しの形（Ruby → 日本語） ／ 標準の形の読み込み ／ 読む書き方 ／ 文字列と数の計算 ／ 配列の添字は 0 から ／ 対応しない書き方 ／ Smalruby 独自の差分 ／ 動作確認用例題 |
| [`paste.md`](paste.md) | 貼り付け時の整形 ／ 貼り付け時の添字の設定 ／ 読めなかった貼り付けの報告 |
| [`blocks.md`](blocks.md) | 関連ブロック ／ 「ずっと」の書き方 ／ Block ↔ Ruby ↔ DNCL の変換マトリクス ／ `表示する` (display) と入力の変換マトリクス ／ 「言う」「聞いて待つ」を日本語にしない理由 ／ ブロックを通ったときの並び ／ 変換マトリクスを lock-in するテスト |
| [`settings.md`](settings.md) | 設定・データ永続化 ／ 設定（冒頭の説明文） ／ localStorage ／ 作品の印（日本語モードで作った作品） ／ URL パラメータ |
| [`convert.md`](convert.md) | 日本語 → Ruby の変換（ja-notation） ／ Ruby → 日本語の変換（ja-notation） |
| [`errors.md`](errors.md) | 誤りの文言 ／ エラー行の対応（ソースマップ） ／ ブロックにできない日本語 ／ 閉じ忘れのエラー |
| [`runtime-warnings.md`](runtime-warnings.md) | 実行時の警告（GUI 側） ／ 実行時の境界チェック（VM 側） |
| [`source-files.md`](source-files.md) | DNCL ↔ Ruby トランスパイラ ／ Monaco Editor 言語定義 ／ UI / 状態管理 |
| [`testing.md`](testing.md) | テスト |

見出しではない名前は、次の所にある。

| 名前 | 読む所 |
|---|---|
| 名前に使える文字 | [`convert.md`](convert.md) の「日本語 → Ruby の変換」 |
| 日本語モードに無い命令 | [`notation.md`](notation.md) の「対応しない書き方」 |
| 主要ファイル | [`source-files.md`](source-files.md)（scratch-gui）・[`convert.md`](convert.md)（ja-notation）・[`runtime-warnings.md`](runtime-warnings.md)（scratch-vm）。infra は無い |

## 言語仕様

完全な構文・機能リストは **[`docs/smalruby-dncl-spec.ja.md`](../smalruby-dncl-spec.ja.md)** を参照。以下の要素を網羅：

- プログラム構造（文、コメント）
- 変数と代入
- リテラル（数値、文字列、真偽値、配列、ハッシュ）
- 演算子
- 制御構造（条件分岐、繰り返し）
- 関数定義
- 共通テスト用プログラム表記との違い

## 関連ドキュメント

- [`koshien.md`](koshien.md) — 日本語で書く甲子園の AI（書き方の決まり・命令の一覧・例の AI）
- [`docs/smalruby-dncl-spec.ja.md`](../smalruby-dncl-spec.ja.md) — DNCL 言語仕様完全版
- [`docs/ruby-editor/`](../ruby-editor/) — Ruby エディタ全般（DNCL の親機能）
- [`docs/furigana/`](../furigana/) — ふりがなモード（DNCL とは排他）

## 関連 Issue / PR

主要 PR は履歴を参照（`feat:.*dncl` で grep）。
