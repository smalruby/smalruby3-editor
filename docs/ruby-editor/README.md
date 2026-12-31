# Ruby エディタ

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能
> upstream の Scratch はビジュアルブロックのみ。Smalruby は Monaco Editor を使った Ruby コード編集タブを独自に追加し、ブロックと Ruby コードを相互変換する機能を実装している。

## 概要

Ruby エディタは、Scratch ブロックと **Ruby コードを相互変換** しながら編集できるタブ機能。Monaco Editor で Ruby コードを書き、その結果がリアルタイムにブロックに変換され、逆にブロックを編集した結果も Ruby コードに反映される。

これによりユーザーは「ビジュアルプログラミング → テキストプログラミング」の段階的な学習を、同じ作品の中でシームレスに進められる。

## ユーザーストーリー

- **ブロックに慣れた小学生**として、テキストでプログラムを書く第一歩として、自分が作ったブロックがどんな Ruby コードになるか見たい
- **中学生・高校生**として、ビジュアルブロックでアイデアを試しつつ、本格的な Ruby コードを書く練習をしたい
- **教師**として、ブロックとテキストを行き来できる教材として使いたい
- **保護者**として、子どもがブロックから卒業して「本物のプログラミング言語」に進めるようにしたい

## UI / 操作フロー

### タブ切替

エディタ上部のタブで「ブロック」「コスチューム」「サウンド」「**Ruby**」を切替。Ruby タブが Smalruby 独自。

ルビータブで書きかえた Ruby は、次のときにブロックへ変換される: 緑の旗・タブの切りかえ・保存・ルビータブの実行ボタン・
**キーを押したとき・ステージ（スプライト）を押したとき**。キーとステージは、書きかえたあと Ruby がまだブロックでなければ、
押した入力をいったん止めて Ruby をブロックに変えてから VM に渡す（`lib/ruby-input-gate.js`）。そうしないと、書きかえる前の
古いブロックの「キーが押されたとき」「このスプライトが押されたとき」が動いてしまう。変換できないときは旗と同じくエラーを見せ、
押した入力は捨てる（離した入力は渡すので、キーが押されたままにならない）。日本語モードで日本語が Ruby にできないとき
（`japaneseEditError`）も、旗と同じく動かさずにエラーを見せる。

これらの道（旗・タブの切りかえ・保存・提出・キー・ステージ）は、どれも `lib/ruby-to-blocks-converter-hoc.jsx` の
`targetCodeToBlocks` を通る。HOC は、走っている変換を apply が終わるまで VM ごとに覚え、そのあいだに来た呼び出しを待たせる
（HOC は呼び出す部品ごとに別にあるが、ルビータブ・旗・保存・提出の HOC は同じ VM の状態を共有する）。
待ったあとで Ruby が直前に apply したものと同じなら、もう一度変換しない（同じ Ruby を 2 回 apply すると、2 回目が
ブロックを作り直し、1 回目のあとで動き出したスクリプトが止まるため）。

### Ruby タブの 2 モードと日本語タブ

ruby-toolbar 上部のセグメントで切替：

| モード | testid | 表示 |
|---|---|---|
| **ふりがな** | `ruby-toolbar-mode-furigana` | Ruby + ふりがな（日本語ロケール時のみ）|
| **Ruby** | `ruby-toolbar-mode-ruby` | プレーン Ruby |

日本語（DNCL）はルビータブのモードではなく、ルビータブの右の **日本語タブ**（`gui-tab-japanese`）で書く。2 つのタブは同じエディタを使い、日本語タブを開くと Ruby を日本語にして見せ、ルビータブを開くと Ruby に戻す。ルビータブと日本語タブのあいだを移ると GA の `mode_switch`（`label` は `dncl` / `furigana` / `ruby`）を送る（`containers/ruby-tab.jsx`）。ルビータブのふりがな・Ruby のボタンも `mode_switch` を送る（`ruby-toolbar.jsx`）。

ふりがな・DNCL は独立した機能として個別ドキュメントあり（[`docs/furigana/`](../furigana/), [`docs/dncl/`](../dncl/)）。

同じコードをルビータブの 2 モードと日本語タブで表示した比較：

**Ruby モード**（プレーンな Ruby）

![Ruby モード](screenshots/0101-ruby-mode-1280x800.png)

**ふりがなモード**（Ruby + 日本語ふりがな）

![ふりがなモード](screenshots/0102-furigana-mode-1280x800.png)

**日本語タブ**（日本語のことばに直して見せる。画像は行番号と罫線を出した読むモード。見た目と操作は [`docs/dncl/`](../dncl/) が正）

![日本語タブ](screenshots/0103-dncl-mode-1280x800.png)

### ruby-toolbar の操作

| ボタン | 機能 |
|---|---|
| 実行/停止 (`ruby-toolbar-execute`) | 緑旗を発火・停止 |
| 元に戻す/やり直す | Monaco の undo/redo |
| 検索 | Monaco の find |
| キーボード (`ruby-toolbar-keyboard`) | ソフトウェアキーボードの表示/非表示（タッチデバイスのみ表示）。Monaco 組み込みの iPad キーボードウィジェットは zoom ボタンと重なるため CSS で非表示にしており、その代替 |
| 自動置換 (`ruby-toolbar-auto-correct`) | 自動置換のオン/オフを切りかえるスイッチ（`role="switch"`・`aria-checked`。つまみとラベル「自動置換」。形はデザインシステムの「スイッチ」）。全角の数字・英字・記号・空白を半角にする。文字列（`"…"` `'…'`。日本語タブでは `「…」` も）とコメント（`#` の後ろ。日本語タブでは設定で `//` をコメントにしたときの `//` の後ろも）の中は変えない（`puts("こんにちは！")` の `！` は全角のまま。囲みの `＂` `“` と `＃` は半角になる）。ただし `"…"` の中の `#{…}` は式なので半角にする（`"#{ｘ ＋ １}"` は `"#{x + 1}"`）。日本語の「、」「。」も、ルビータブでは記号として `,` `.` にする（`go_to([10、 20])` は `go_to([10, 20])`。日本語タブでは区切りの記号なので変えない）。文字列はその行の終わりまでと読む（打っている途中の閉じていない引用符で、下の行の文字列が変わらないように）。ヒアドキュメント（`<<~EOS` … `EOS`）の本文と `%w[…]` `%q(…)` などの `%` の書き方の中も文字列として変えない。これらは終わりの印があるので、複数の行にわたってよい（終わりの `EOS` をまだ書いていない `<<~` は、下の行をすべて本文と読む。閉じていない `%w[` はその行の終わりまで。下の行で閉じる前に引用符か `#` があるときも、閉じていないと読む）。置きかえるのは変わった文字だけなので、エディタが自動で閉じた `)` などはそのまま残り、続けて `)` を打つと半角で打ったときと同じく上書きになる（`say("a"、2)` は `say("a",2)`。全角の `）` `］` `＂` を自動で閉じた同じ記号の前で打ったときも、半角で打ち直して上書きにする）。設定で変えられるのは、半角にする文字の種類だけ |
| その他メニュー (`ruby-toolbar-more-menu`) | Ruby スクリプト保存、クラス挿入、プレビュー、自動置換設定（ツールバーが入りきらないときは「自動置換」のスイッチも・下） |
| スプライト切替 | エディタ対象スプライトの prev/next と、名前で探す欄 |

**ツールバーが欄に入りきらないとき**（768×1024 の iPad の縦持ちで、日本語の表示のときなど）は、真ん中のスプライト切替をツールバーから外す。スプライトは、舞台の横のスプライトの欄で選べる。入りきるかは、ツールバーの中身の幅（スプライト切替を入れた幅）と欄の幅を比べて決め（`components/ruby-toolbar/toolbar-fit.js`。日本語タブの「問題の約束」と同じしくみ）、欄がその幅に戻るとツールバーに戻す。ツールバーは中身の幅でエディタの欄を押し広げない（`contain: inline-size`）。押し広げると、右の列（舞台・スプライトの欄）が画面の右へはみ出すため。

**それでも入りきらないとき**（768×1024 のレッスン中。「命令一覧」のスイッチが加わるため）は、「自動置換」のスイッチも `⋯` メニューの先頭へ移す（`ruby-toolbar-menu-auto-correct`。`role="switch"`・`aria-checked`。つまみはツールバーのスイッチと同じ形）。押すとメニューを閉じる。キーボードでも、`⋯` を開いたあと Tab で届き、Enter / Space で切りかえられる（フォーカスは `⋯` に戻る）。「命令一覧」のスイッチは、レッスンのヒントが指すのでツールバーに残す。欄が広がると「自動置換」→ スプライト切替の順に戻り、レッスンが終わって「命令一覧」が無くなると「自動置換」が戻る。文字の長いひらがなの表示では、これでもまだ入りきらないことがある（744×1133・768×1024 のタッチの iPad）。そのときだけ、部品のあいだの余白を半分にする（文字とボタンの大きさは変えない）。

![iPad の縦持ちのレッスン中の ⋯ メニュー（「自動置換」のスイッチの項目）](screenshots/0105-more-menu-auto-correct-768x1024.png)

**タッチデバイス（iPad）での表示**（検索ボタンの右にキーボードトグルボタン）：

![iPad のキーボードトグルボタン](screenshots/0104-keyboard-toggle-ipad-1180x820.png)

## 主要ファイル

### scratch-gui

#### Ruby ↔ Blocks 相互変換

| ディレクトリ | 役割 |
|---|---|
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/` | Ruby AST → Scratch ブロックデータへの変換（`@ruby/prism` AST を walk）|
| `packages/scratch-gui/src/lib/ruby-generator/` | Scratch ブロック → Ruby コード生成（拡張機能ごとに `motion.js`, `looks.js` などのジェネレータ）|
| `packages/scratch-gui/src/lib/ruby-input-gate.js` | 書きかえた Ruby がまだブロックでないとき、キー・マウスを押した入力を止めて、変換してから VM に渡す（`installRubyInputGate`）|

Scratch に無い Ruby の考え方（ローカル変数・戻り値・ハッシュ・class など）を、どのブロック・名前・注釈 `@ruby:*` で表すかは [`bridging-patterns.md`](bridging-patterns.md) にまとめてある。
変換器の段の分け方（解析・分析・変換・仕上げ）と、1 対 1 でブロックになる呼び出しを行で書く表（`ruby-to-blocks-converter/send-table.js`）は [`converter-stages.md`](converter-stages.md)。

#### Ruby パーサー

| ファイル | 役割 |
|---|---|
| `packages/scratch-gui/src/lib/prism-parser.js` | `@ruby/prism` (WebAssembly) ローダ、prism インスタンスのキャッシュ。`@ruby/prism` 2.x の `parsePrism` はソースを UTF-8 のバイト列で受け取るので、文字列を `TextEncoder` でバイト列にして渡す（文字列を渡すと、エラーも無く空の構文木が返る）。prism は 2^32 以上と -2^31 以下の整数を BigInt で返すので、Number にする（BigInt は作品の JSON に入らない。2^53 を超える整数は、いちばん近い数） |
| `packages/scratch-gui/src/lib/ruby-parser.js` | prism-parser を高レベル API でラップ |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/prism-error-translator.js` | prism の文法のエラーを、日本語の手がかりの文に置きかえる（`end`・かっこの不足、`split(":")` の引用符や `"#{x}"` の `}` の書き忘れなど）。`rules` に無い文は英語のまま出る。文に `#{` を書くと ICU の書式とぶつかるので、値（`{ OPEN }`）で渡す |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/missing-end-finder.js` | `end` が足りないとき、どの行の `do` / `if` / `while` / `for` / `def` などに `end` が無いかを字下げから探す。prism はいちばん外の `do`（`when_flag_clicked do`）にエラーを付けるので、そのままだと子どもは中の `if` の `end` が抜けていることに気づけない。見つかったら、その行に「N 行目の `if` に合う `end` がありません。中の命令の後に、`if` の行と同じだけ左をあけて `end` を書きましょう。」を 1 つだけ出す（prism の `end` の不足のエラーは出さない）。見つからなければ prism のエラーをそのまま訳して出す |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/syntax-error-hints.js` | prism の文法のエラーの一覧から、見せるエラーの一覧を作る。書き忘れ（文字列の閉じの引用符・`end`・`do`・`if`・`,`）を忘れた行に 1 つだけ言い、そこから続いて出る prism のエラー（余分な `)` など）を省き、残りを `prism-error-translator.js` で訳す |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/missing-quote-finder.js` | 文字列の閉じの `"`（`'`）を忘れると、prism は次の `"` まで文字列が続くと読み、エラーが後ろの行に並ぶ。そこで、構文のエラーがあるときだけ、行の終わりで閉じていない文字列に引用符を補って読み直し、エラーが先の行へ進む（か無くなる）ときに、その行へ「N 行目の文字列が閉じられていません」と先頭に出す。ほかのエラーは、引用符を補ったコードに残るものだけを出す。行をまたぐ正しい文字列・ヒアドキュメント・コメントは指さず、確かに決められなければ prism のエラーをそのまま訳して出す |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/syntax-errors.js` | prism のエラーの位置（バイト）を、行と列に直す |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/missing-opener-finder.js` | `do` や `if` を忘れると、prism はいちばん外の正しい `end` を余分と言う。そこで、`do` の無いブロックの呼び出しの行（`5.times`・`loop`・`koshien.when_connect_game(...)` など）と、下に字下げした命令と `end` がある条件だけの行（`x > 3`）を探し、その行に「`5.times do` のように、`do` を書いてください」と出す。確かに言える形だけを当て、見つからなければ「余分な `end`」の文が、消す前に書き忘れを確かめるよう伝える |

#### Monaco Editor 統合

| ファイル | 役割 |
|---|---|
| `packages/scratch-gui/src/containers/ruby-tab.jsx` | Ruby タブのメインコンテナ。Monaco 初期化、モード切替、debounce、永続化 |
| `packages/scratch-gui/src/containers/ruby-tab/editor-setup.js` | Monaco Editor の初期設定 |
| `packages/scratch-gui/src/containers/ruby-tab/smalruby-mode.js` | Monaco の Smalruby 言語定義 |
| `packages/scratch-gui/src/containers/ruby-tab/dncl-mode.js` | Monaco の DNCL 言語定義 |
| `packages/scratch-gui/src/containers/ruby-tab/snippets-completer.js` | コード補完エンジン |
| `packages/scratch-gui/src/containers/ruby-tab/*-snippets.json` | 拡張機能ごとのスニペット定義（motion, looks, sound, koshien, microbit-more など）|
| `packages/scratch-gui/src/containers/ruby-tab/quick-fix-provider.js` | エラー時の Quick Fix |
| `packages/scratch-gui/src/containers/ruby-tab/execution-highlighter.js` | 実行中の行ハイライト |
| `packages/scratch-gui/src/containers/ruby-tab/visual-report-bubble.js` | ブロックの実行結果をエディタにバブル表示 |
| `packages/scratch-gui/src/lib/monaco-i18n-helper.js` | Monaco 本体 (`min/vs`) の読み込み先の解決と、日本語 NLS の読み込み |

##### Monaco 本体の配信 (自前ホスト)

Monaco 本体は **CDN からではなく自前で配信する**。学校ネットワークで汎用 CDN が塞がれている
環境でもルビータブが動くようにするため。

- `webpack.config.js` の `CopyWebpackPlugin` が `node_modules/monaco-editor/min/vs` を
  ビルド成果物の **`static/monaco/<版>/vs`**（例: `static/monaco/0.57.0/vs`）へコピーする
  （`MONACO_VS_DEST`。版は `node_modules/monaco-editor/package.json` から読む）。
  同じパスを `DefinePlugin` の `process.env.MONACO_VS_SUBPATH` でクライアントへ渡すので、
  パスの定義は `webpack.config.js` の 1 箇所だけ（jest など webpack を通らないときは
  版なしの `static/monaco/vs` にフォールバックする）
- 配信パスに版を含めるのは、Monaco を更新した直後の不整合を防ぐため。版の無いパスだと、
  runtime cache やブラウザの HTTP キャッシュに残った旧版の `editor.main.js` を新しい
  `gui.js` が読み、旧版のハッシュ付きチャンクを要求して 404 になったり、`gui.js` に
  バンドルした日本語 NLS（添字で引く配列）と本体の版がずれて文言が入れ違ったりする。
  版ごとに URL が変われば旧版のエントリには当たらない
- `monaco-i18n-helper.js` の `resolveMonacoVsPath()` が webpack の `publicPath` を前置して
  AMD ローダーへ渡す。`dist` の `publicPath: 'auto'`（scratch-desktop / scratch-android の
  相対解決）と、smalruby.app / GitHub Pages サブディレクトリ / ブランチプレビューの
  3 通りの base パスすべてに対応するため、絶対パスを直書きしない
- バージョンは `packages/scratch-gui/package.json` の `monaco-editor` に自動的に揃う
  （URL の版はビルド時に決まり、直書きは無い）。日本語 NLS も同じ npm パッケージから読むのでズレない
- コピー先を変えるときは `webpack.config.js` の `MONACO_VS_DEST` だけを変える
  （`monaco-i18n-helper.js` へは `DefinePlugin` 経由で伝わる）。統合テストのログ判定
  （`test/helpers/ignorable-severe-logs.js`）もパスの形を見ているので合わせて直す
- `@monaco-editor/loader` の既定 `paths.vs` は CDN のままなので、`monaco-i18n-helper.js`
  の副作用インポートより先に `<Editor>` がレンダーされると静かに CDN へ戻る。
  `@monaco-editor/react` を使うモジュールを増やすときは、`<Editor>` のレンダー前に
  `monaco-i18n-helper.js` を import すること

###### `file://` で開いたときの editor worker（統合テストの注意点）

Monaco は editor worker を **blob + `importScripts(<worker の URL>)`** で生成する。blob worker は
opaque origin (`blob:null`) なので、`file://` で開いたページでは新しめの Chrome が
`file:` スクリプトの importScripts を拒否し、worker の読み込みだけが失敗する
（CDN 配信時代は worker の URL が https だったため起きなかった）。

- **本番配信（http/https）は同一オリジンなので影響しない**。worker は通常どおり読める
- 影響を受けるのは **ビルド成果物を `file://` で開く統合テスト**のみ。エディタ本体は worker
  無しでも動作するため、統合テストの `getLogs()` はこの SEVERE ログを
  既知として除外している（`test/helpers/ignorable-severe-logs.js` の `isIgnorableSevereLog`）

#### ruby-toolbar

| ファイル | 役割 |
|---|---|
| `packages/scratch-gui/src/components/ruby-toolbar/ruby-toolbar.jsx` | ツールバー本体 |
| `packages/scratch-gui/src/components/ruby-toolbar/target-selector.jsx` | スプライト切替セレクタ |
| `packages/scratch-gui/src/components/ruby-toolbar/messages.js` | i18n |

#### 補助機能

| ファイル | 役割 |
|---|---|
| `packages/scratch-gui/src/lib/auto-correct.js` | 自動置換（typo の自動修正）|
| `packages/scratch-gui/src/lib/insert-class.js` | 「クラス挿入」機能 |
| `packages/scratch-gui/src/lib/ruby-script-preview.js` | Ruby スクリプトのプレビュー生成 |
| `packages/scratch-gui/src/lib/ruby-screenshot.js` | Ruby コードの画像化 |
| `packages/scratch-gui/src/lib/touch-device.js` | タッチデバイス判定（キーボードトグルボタンの表示条件）|
| `packages/scratch-gui/src/containers/ruby-downloader.jsx` | Ruby スクリプトの .rb ダウンロード |

#### 状態管理

- `packages/scratch-gui/src/reducers/ruby-code.js` — Ruby コード state
- `packages/scratch-gui/src/reducers/editor-tab.js` — `RUBY_TAB_INDEX` の管理
- `packages/scratch-gui/src/reducers/settings.js` — `rubyVersion` (1 / 2)

### scratch-vm

Ruby ↔ Blocks 変換は scratch-gui 側で完結する（VM 側の変更なし）。ただし Ruby 実行時は scratch-vm のブロック実行エンジンが使われる。

### infra

なし。Ruby 実行はブラウザ内で完結（`@ruby/prism` WebAssembly）。

### ruby/

Ruby ランタイム実装は `ruby/smalruby3/` (smalruby3 gem, SDL2 ベースのデスクトップランタイム)。エディタからは独立だが、生成された Ruby コードはこの gem でも実行できる。

## エディタの文を入れかえるとき

ルビータブと日本語タブは同じエディタで、文は人が打つほかに、プログラムも入れかえる（ブロックが変わった・実行で書き方がそろった・タブやスプライトや言語が替わった）。
**プログラムが文を入れるときは、いつも `containers/ruby-tab/editor-text.js` の `editorTextOf(editor).show(文)` を使う。** 次のものを守る。

| 守るもの | どうする |
|---|---|
| カーソル | 同じ文の行の同じ字の所に残す（`cursorAfterRewrite`）。ほかのタブ・スプライトから戻ったとき、スマホの画面にして戻したときも、そのプログラムで最後にいた所に戻る（場所は `<言語>:<スプライト>` ごとに覚える）。人がまだカーソルを置いていないプログラム（作品を開いたばかり など）では、末尾に置く。命令一覧から入れた命令が、プログラムの前に入らないように |
| 元に戻す（Ctrl+Z） | 変わった所だけを 1 回の編集として入れる。**別のプログラムになったとき**（スプライト・言語が替わった、エディタが作り直された）は、始めからにする。前のスプライトのプログラムや空の文に戻ると、いまのスプライトのブロックが上書きされる |
| 打っている途中の字 | React から戻ってきた 1 字前の文は入れない（`synced-editor.jsx`・`dncl-display-sync.js` の `createTypedRuby`）。実行の途中に打たれていたら、書き直した文を入れない。変換の途中に打たれた字は「変更あり」のまま残す（`convertedRubyCode(code)`） |
| 空行 | 実行で空行だけが変わるときは、入れかえない（`isSameButBlankLines`） |

- 人が押していない処理（自動保存・書きながらの検査）は、カーソル・タブ・フォーカスを動かさない。知らせるときは、お知らせか波線にする。
- Monaco の `setValue`・`executeEdits`・`setPosition` をほかの所で直接呼ぶと、`test/unit/containers/ruby-tab/editor-text-only-way.test.js` が落ちる。
- どちらかのタブで不具合を見つけたら、もう片方でも確かめる。総当たりは `tools/playwright-verify/verify-text-tab-keeps-writing.mjs`、
  続けて打つ確かめは `verify-japanese-tab-typing.mjs`・`verify-text-tab-run-typing.mjs`（どれも `ruby` と `japanese` の両方で流す）。

## 関連ブロック

Ruby エディタはすべてのブロックと連携する（変換可能）。**カテゴリごとの Ruby コード対応** は以下の generator/converter を参照：

| カテゴリ | Ruby Generator | Ruby → Blocks Converter |
|---|---|---|
| motion | `motion.js` | `motion.js` |
| looks | `looks.js` | `looks.js` |
| sound | `sound.js` | `sound.js` |
| event | `event.js` | `event.js` |
| control | `control.js` | `control.js` |
| sensing | `sensing.js` | `sensing.js` |
| operators | `operators.js` | `operators.js` |
| data (variables/lists) | `data.js`, `data-list.js` | `data.js`, `data-list.js` |
| procedure | `procedure.js` | `procedure.js` |

> 各ブロックの Ruby 表現詳細は [`docs/smalruby-language-spec.ja.md`](../smalruby-language-spec.ja.md) を参照。

## Ruby バージョン (v1 vs v2)

Smalruby Ruby は 2 つのバージョンが共存：

- **v1**: 旧バージョン（後方互換性のために保持）
- **v2**: 現行バージョン（推奨）

切替方法：
- URL パラメータ `?ruby_version=2`
- メニューバー「ファイル」→ 設定
- localStorage `smalruby:rubyVersion`

`module` / `class` を使っている作品では v1 に切り替えられない。設定のメニュー（スマホはドロワー）で v1 を選ぶと、
メニューを閉じて、画面の上に注意のアラート（`cannotSwitchToV1`・10 秒）を出す。

![v1 に切り替えられないときのアラート](screenshots/0105-cannot-switch-to-v1-alert-1300x600.png)

v1 コード自動検出 (`v1-detection.js`) があり、v2 のときに Ruby タブで v1 の書き方のコードを書いて、ほかのタブやスプライトへ移ろうとすると、確認のモーダル（`docs/design-system/components/confirm.md` の「共通の確認のモーダル」）が出る。

![v1 の書き方を見つけたときの確認](screenshots/0106-v1-confirm-1280x800.png)

- **「v1に切りかえる」**: Ruby のバージョンを v1 にし、Ruby タブに残る。
- **「このまま」**（Esc・閉じるも同じ）: v2 のままブロックに変換し、選んだタブ・スプライトへ移る。ページを読み込み直すまで、もう聞かない。
- 答えるまでは変換せず、Ruby タブで待つ（`containers/ruby-tab.jsx` の `askingV1Ref`）。

## 設定・データ永続化

### localStorage

| キー | 用途 |
|---|---|
| `smalruby:furiganaEnabled` | ふりがなオン/オフ |
| `smalruby:dnclMode` | DNCL モードオン/オフ |
| `smalruby:autoCorrectEnabled` | 自動置換オン/オフ |
| `smalruby:autoCorrectSettings` | 自動置換のルール詳細 |
| `smalruby:rubyFontSize` | フォントサイズ |
| `smalruby:rubyVersion` | Ruby バージョン |

### URL パラメータ

| パラメータ | 値 | 効果 |
|---|---|---|
| `tab=ruby` | - | Ruby タブを初期表示 |
| `rubyMode` | `furigana` / `rubi` / `ruby` / `dncl` / `ja` / `japanese` | 初期モード |
| `ruby_version` | `1` / `2` | Ruby バージョン |
| `no_beforeunload` | `1` | beforeunload 無効化（Playwright 用）|

## デバッグ用グローバル

Ruby タブを一度開くと `window.smalruby` が利用可能：

```js
window.smalruby.vm        // Scratch VM インスタンス
window.smalruby.sprite    // 現在編集中の RenderedTarget
window.smalruby.blocks    // 現在のブロック
window.smalruby.runtime   // VM runtime

window.monacoEditor      // Ruby タブの Monaco エディタ（getEditors()[0] は使わない）
```

詳細は `packages/scratch-gui/src/containers/ruby-tab/debug-globals.js` 参照。

## アダプティブ debounce

タイピング中の連続レンダリングを抑えるため、ふりがなレンダラ等で **前回処理時間の 2 倍** を debounce 時間として動的調整する：

```js
debounceMs = Math.max(50, lastRenderMs * 2);
```

## テスト

- 単体テスト: `packages/scratch-gui/test/unit/lib/ruby-to-blocks-converter/`, `test/unit/lib/ruby-generator/`, `test/unit/lib/ruby-roundtrip-*.test.js`
- 結合テスト: `packages/scratch-gui/test/integration/ruby-tab*.test.js`

詳細は `.claude/rules/scratch-gui/testing.md` の "Testing Philosophy for Ruby ↔ Blocks Conversion" を参照。

## 関連ドキュメント

- [`blocks-and-ruby.ja.md`](blocks-and-ruby.ja.md) — ブロックと Ruby の対応（先生と学習者向け）。`https://smalruby.app/guide/blocks-and-ruby/` に公開している（`docs/docs-site/README.md`）
- [`docs/furigana/`](../furigana/) — ふりがな機能（Ruby エディタ上の表示モード）
- [`docs/dncl/`](../dncl/) — 日本語プログラミングモード
- [`docs/rubytee/`](../rubytee/) — ルビティー（「生成AI に相談」の［ルビティーにまかせる］）
- [`docs/smalruby-language-spec.ja.md`](../smalruby-language-spec.ja.md) — Smalruby Ruby 言語仕様
- [`bridging-patterns.md`](bridging-patterns.md) — Ruby → Scratch 橋渡しパターン集（Ruby の考え方をブロックと注釈 `@ruby:*` でどう表すか。変換器・生成器を直す人向け）
- [`converter-stages.md`](converter-stages.md) — Ruby → ブロック変換器を解析・分析・変換・仕上げの 4 段に分ける設計（呼び出しの登録の表、移す順番、実行の効率）
- [`converter-roadmap.md`](converter-roadmap.md) — 4 段の続き: 段の間で渡すもの、日本語モード（日本語の構文木 → Ruby の構文木）のつなぎ方、残りの移し方とリスク
- [`docs/smalruby-language-spec-extensions.ja.md`](../smalruby-language-spec-extensions.ja.md) — 拡張機能の Ruby 表現
- [`docs/smalruby-language-spec-v1-diff.ja.md`](../smalruby-language-spec-v1-diff.ja.md) — Ruby v1 と v2 の差分
- `.claude/rules/scratch-gui/ruby-mode.md` — Ruby モード開発ルール
- `.claude/rules/scratch-gui/extension-ruby-policy.md` — 拡張機能の Ruby 対応方針

## 関連 Issue / PR

主要 PR は履歴を参照（`feat:.*ruby` で grep）。
