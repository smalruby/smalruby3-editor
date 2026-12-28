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

スマホの横向きでは、上に「いまはスマホ用の画面です」の案内が出ているあいだ、ツールバーとエディタを案内の下へ下げて、ボタンが覆われないようにする（[`../mobile-ui/ui-ux.md`](../mobile-ui/ui-ux.md) の「スマホモードの気付き」）。

| ボタン | 機能 |
|---|---|
| 実行/停止 (`ruby-toolbar-execute`) | 緑旗を発火・停止 |
| 1 行ずつ (`ruby-toolbar-step`) | 実行の右。作品を 1 行（1 ブロック）だけ進めて止める（ルビータブだけ）。下の「1 行ずつ動かす」 |
| つづける (`ruby-toolbar-continue`) | 「1 行ずつ」で止まっているあいだだけ、その右に出る。止めたところからふつうに動かす |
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

### 実行時の警告

ルビータブで実行すると、黙って結果がずれる操作（`7 / 0`・`@list[5]`・`"2面".to_i`・`rand(0)` など）を、
エディタの下の欄（`ruby-runtime-warnings`）とエディタの波線で知らせ、最初の違反で作品を止める（下の「違反で止める」）。
設定は要らず、ルビータブで実行ボタンか緑の旗を押すだけでよい。仕組みの土台は日本語モードの
実行時の警告（[`../dncl/README.md`](../dncl/README.md) の「実行時の警告」「実行時の境界チェック（VM 側）」）と同じで、
文は Ruby の書き方（添字は 0 から・「Ruby では〜」の一言つき）にする。
Ruby v1 で書いているときは、生成器と同じく配列を `list("$list")` の形で書き、配列の添字を 1 から数える
（文字列の添字は v1 でも 0 から）。見た目の決まりは
[`../design-system/components/runtime-warnings.md`](../design-system/components/runtime-warnings.md)。

![実行時の警告の欄（緑の旗でスプライト1 が止まり、そのあとスペースキーでスプライト2 も止まった。2 つのスプライトの警告と波線）](screenshots/0105-runtime-warnings-1280x800.png)

- **文の例の読み方**: この節の例は、続け方を書いた元の文（「〜として続けます。」）で示す。ルビータブの実行は違反で止まるので、
  止まった行の画面の文は、続け方のところが「ここで止めました。」になる（下の「違反で止める」の「止めたときの文」）。
- **知らせるもの**: 日本語モードと同じ C1〜C8 に加えて、黙って何もしない操作（C9・C10）も知らせる。
  - C9: クローンの上限（300 個）を超えて作ろうとした（`create_clone("_myself_")`・`clone`）。
  - C10: 無い名前を指した。コスチューム・背景・音・スプライトが無い（`switch_costume("ない名前")`・`play("x")`・
    `go_to("x")`・`touching?("x")` など）か、メッセージを受け取るスクリプトが無い（`broadcast("x")`。メッシュを読み込んだ作品では、ほかのコンピューターが受け取ることがあるので知らせない）。
  - 文の例: `switch_costume("ない名前"): コスチューム "ない名前" はありません。何もせずに続けます。`・
    `create_clone("_myself_"): クローンは 300 個までです。もう 300 個あるので、クローンを作らずに続けます。`
- **ハッシュの中の違反**: ハッシュはキーのリストと値のリストの 2 つで表す（[`bridging-patterns.md`](bridging-patterns.md) の P5）ので、
  無いキーはリストの 0 番目として VM に届く。ハッシュの印（`@ruby:hash:*`）の付いたブロックの違反は、配列の文ではなくハッシュの文にする
  （`describeHashViolation`）。

  | 書いたもの | スモウルビー | 文の例 | Ruby |
  |---|---|---|---|
  | 無いキーを読む（`@h[:x]`・`h["x"]`） | 空の値で続ける（C1） | `@h[:x]: @h に :x のキーはありません。空の値として続けます。Ruby では nil になります。` | nil（止まらない） |
  | ハッシュを一度も入れていない変数のキーを読む（`@h = {}` を書き忘れた `@h[:x]`、`@a = 5` のあとの `@a[:x]`） | 空の値で続ける（C1） | `@a[:x]: @a にはハッシュが入っていません（@a = {} のように入れます）。空の値として続けます。Ruby では、ハッシュでない値（配列・数・nil など）にキーを使うと、TypeError か NoMethodError で止まります。` | 止まる（何も入れていなければ nil なので `NoMethodError`、数・文字列を入れていれば `TypeError`） |
  | 文字列を入れた変数に、文字列のキーを使う（`@a = "abc"` のあとの `@a["x"]`） | 空の値で続ける（C1） | `@a["x"]: @a にはハッシュが入っていません（@a = {} のように入れます）。空の値として続けます。Ruby では、文字列に文字列のキーを使うと、その文字が入っていればその文字に、無ければ nil になります。` | 止まらない（`"abc"["x"]` は nil、`"abc"["b"]` は `"b"`）。`@a[:x]` は `TypeError` のまま。いろいろな値を入れる変数は、いま入っている値で見分ける |
  | 無いキーに入れる（`@h[:x] = 1`） | キーを足す | 知らせない（古い組を消すブロックが 0 番目を指すが、Ruby も同じくキーを足す） | キーを足す |
  | キーが上限（200000 個）まであるハッシュに新しいキーを入れる | 足さずに続ける（C8） | `@h[:y] = …: ハッシュのキーは 200000 個までです。@h はもう 200000 個なので、:y を足さずに続けます。Ruby のハッシュには、この上限はありません。`（キーの追加で 1 回だけ。値の追加では知らせない） | 足す |

  - 「ハッシュを一度も入れていない」は、そのスプライトのブロックに、そのハッシュのキーのリストへ入れるブロック（ハッシュのリテラル・`[]=`）が
    1 つも無いこと。ステージのハッシュ（`$h`）は、ほかのスプライトが入れることがあるので、いつも「無いキー」の文にする。ローカル変数のハッシュも同じ。
  - キーがコードに直書きでない（ブロックの形が変わった）ときは知らせない。
  - キーは Ruby の書き方で出す（記号は `:x`、空白などを含む記号は `:"a b"`、文字列は `"x"`）。`@h[...] = 1` のキーが記号か文字列かは、
    その組の最初のブロックの印（`@ruby:hash:set:sym` / `str`）で決める。
  - `@a = [1, 2]` のように配列を入れた変数に記号・文字列のキーを使うと、ブロックにする前にエラーになるので、ここには来ない。
- **Ruby では正しいがブロックにできない直書きの `rand(n)`**: n を 1 以上の整数でない数で直書きした `rand(0)`・`rand(-5)`・`rand(0.5)`・`rand(1.5)`・`rand(2.5)` は、
  実行の前のブロックにするときに、一般の「命令がまちがっています」ではなく専用の文で知らせる
  （「rand(0) はスモウルビーでは使えません。rand(n) の n は 1 以上の整数にします（Ruby の rand(0) は 0 以上 1 未満の小数）。小数がほしいときは rand と書きます。」。
  `rand(-5)` は「Ruby の rand(-5) は 0 から 4 までの整数」、`rand(1.5)`・`rand(-1.5)` は「Ruby の rand(1.5) はいつも 0」、`rand(2.5)`・`rand(-2)` は実行したときの C7 の文と同じく「Ruby の rand(2.5) は 0 か 1 の整数」。翻訳キーは `gui.smalruby3.rubyToBlocksConverter.randomLiteralDecimal` / `randomLiteralZero` / `randomLiteralPair` / `randomLiteralInteger`）。
  変数で渡した `rand(@n)` はブロックにして、実行したときに C7 で知らせる（n が 1.5 のような 1 以上の小数のときも。ブロックは 0 から 0.5 までの小数を選ぶが、Ruby の `rand(1.5)` は 0）。
- **入れる時**: ルビータブの実行ボタン、またはルビータブを開いているときの緑の旗。ハット（`when_flag_clicked` など）・
  メッセージ・クローンで動くスクリプトも、そのあいだは全部見張る（コードのタブで押したブロックのスクリプトは欄に出さない。下の「違反で止める」）。
- **切る時**: ルビータブからコード・コスチューム・音のタブへ移って、何も動いていないとき（動いているあいだに移ったら、
  動き終わったとき）と、そのタブの緑の旗で次の実行を始めたとき。日本語モードに入ったときは、動いていても切る。
  ほかの作品を読み込んだときも切り、欄も消す（次の実行でまた出る）。
  ルビーで書いているときにコードのタブなどで始めた実行と、ブロックだけの作品は、いまの Scratch と同じ動き（チェックせず、警告も出さない）。
- **ほかのタブへ移ったとき**: 実行ボタン（と「1 行ずつ」）で始めた作品は、ほかのタブへ移っても止めずに動き続ける
  （コードタブの緑の旗で始めた作品がルビータブへ移っても動き続けるのと同じ）。動いている行の光は消える。
  チェックは、コード・コスチューム・音のタブへ移ったなら作品が動き終わるまで続き、違反すれば止まる（始めたときの決まり）。
  日本語タブへ移ったときはチェックも切るので、違反しても止まらない。
  実行ボタンは、エディタの Ruby をブロックにしてから動かす。そのあとエディタがそのブロックの Ruby（日本語タブはその日本語か、
  実行したときに書いてあった日本語のまま）を出していれば、「書きかえた」の印を下ろす（`ruby-tab/run-applied.js` の `isRunProgramShown`）。
  日本語タブは、同じ意味になる書き方の揺れ（`=` と `←`、全角の数字など）をエディタに残すので、書いたままの日本語とも比べる。印が残っていると、
  タブを離れるときに同じ Ruby からブロックを全部作り直し、動いていたスクリプトが黙って止まっていた。
  実行のあとにまた書きかえたときは、これまでどおりタブを離れるときにブロックにする。
- **実行ボタンでエディタが書き直されること**: 実行ボタンは、ブロックから作り直した Ruby をエディタに出す
  （自動で足すモジュールをすぐ見せるため。警告のチェックより前からのルビータブの決まり）。そのため、スクリプトの
  後ろのコメントが先頭へ移る・空行が消える・ハットを先に書いた作品が `def` を先にした並びになる（日本語タブを通ると、
  ローカル変数が `@` 付きになる）。警告の行・波線・「N 行」・行の光は、書き直したあとの行で求めるので、エディタの行と合う。
  コメント・空行・並びを書き直さないようにする見直しは、この機能のフォローアップで扱う（まだ直していない）。
- **欄を消す時**: 次の実行をほかのタブ・日本語モードで始めたとき（緑の旗・実行ボタン）と、ルビータブの実行が
  変換の誤りで始まらなかったとき（実行ボタン・緑の旗。スマホの ▶ と甲子園の練習パネルの緑の旗も同じ）と、カーソルの行に動かせるスクリプトが無くて始まらなかったとき
  （コメントだけの行など。「この行は実行できません。」を出す）は、欄と波線を消す。残すと、前の実行の警告を
  いまの実行のものと取りちがえる（`RubyRuntimeWarnings.forgetRun`）。日本語モードに入ったときも消す（日本語モードには自分の欄がある）。
  ほかのタブを開いただけなら欄は残る。
- **見る場所**: エディタの下の欄。1 回目の実行から出て、実行のたびに空にする（警告が無いときは「警告はありません」）。
  同じスプライト・同じ行・同じ警告は 1 行にまとめ、回数（`×N`）を数える。行の頭はスプライトの札と「N 行」。
- **ほかのスプライト・ステージ・クローン**: 警告の行にスプライトの名前（ステージは「ステージ」）の札を付ける。
  いま選んでいないスプライトの札は青。札か「N 行」を押すと、そのスプライトに切りかえ、その行へ移って 1.2 秒だけ光らせる（行の分からない警告は「N 行」が無く、札はスプライトに切りかえるだけ）。
  クローンの違反は元のスプライトの行に寄せる。文と「そのときの値」も、元のスプライトと同じ書き方で出す
  （ブロックの注釈はクローンには無いので、元のスプライトのものを読む）。
- **行の求め方**: 実行ボタンで変換したスプライトは、その変換の `getLineForBlockId`（実行でブロックから Ruby を
  書き直したときは、下のほかのスプライトと同じ求め方）。ほかのスプライト（と緑の旗）は、
  そのスプライトのブロックから Ruby を作り直して変換し（反映はしない）、ブロックの形で組にして行を求める
  （`ruby-runtime-warning-lines.js` の `pairBlocks`）。メソッド（`def`）の定義と呼び出しの入力は、変換のたびに作り直す
  引数の id で名前が付くので、形では引数の位置（何番目の引数か）で比べる。`def` を先に書いた作品も、ハットを先に書いた作品も、
  緑の旗で動かしても、同じ行が出る。書きかえたあとの行は、同じコードの一番近い行へ追う（`relocateRubyLine`）。
- **波線**: エディタに出ているスプライトの警告の行に Monaco の marker（Warning）。書きかえるか、次の実行で消える。
- **そのときの値**: 警告の行の「▸ そのときの値」（`ruby-runtime-warning-values`）を押すと、その行の下に開く
  （`ruby-runtime-warning-details`。もう一度押すと「▾ 値を隠す」で閉じる）。中身は次の 2 つ。
  - **そのときの値**: 違反したブロック（とその中の式）が読んだ変数・リスト・メソッドの引数の名前と値。
    名前は Ruby の書き方（`@a`・`$a`・引数は `hit_count`）、値も Ruby の書き方（文字列は `"…"`、リストは `[1, "a"]`）。
    ハッシュは、ブロックでは 2 つのリスト（キーと値）で表すが、1 行にまとめて `@h {a: 1, "b" => "two"}（2 個）` のように出す
    （内部のリストの名前は出さない）。ブロックがキーだけを読んだとき（`@h.length` など）は `@h.keys [:a, "b"]（2 個）`、
    値だけのときは `@h.values`。ハッシュを一度も入れていない変数（`@a = 5` のあとの `@a[:x]`）は、`{}` と見まちがえないように行を出さない。
    メソッドの戻り値は、ブロックでは変数（`_return_bar_`・同じ行の前の呼び出しの控え `_return_bar_1_`）で渡すが、生徒の書いたメソッドの名前で
    `bar 0` のように出す（内部の変数の名前は出さない）。`bar(5) / bar(0)` は `bar 5`・`bar 0` の 2 行、`super` の戻り値は `super 0`。
    どのメソッドかは、値を入れるブロックの注釈（`@ruby:return:bar`）で決める。注釈の無い変数（生徒が `@_return_bar_` と書いたもの）は変数のまま出す。
    シンボルは、動くときにはステージのリスト `$_symbols_` の位置の数だが、生徒の書いた `:ok` で出す（`@s :ok`・`@h {a: :ok}（1 個）`。
    リストの項目・メソッドの引数・ほかの変数から写した値も同じ）。値を入れるブロックをたどり、シンボルを入れるブロックがあって、
    同じ値になる数や、値の分からない式（計算など）を入れるブロックが無いときだけシンボルと言う。見分けられないとき（`@s = :ok` と `@s = 1` の両方がある、
    入れるブロックの無い変数の最初の値など）は、数のまま出す。`$_symbols_` の行は出さない。
    変数の最初の値はブロックに残らないので、`def initialize` に `@s = 1` と書き、別の所でシンボルも入れる変数は、最初の値の 1 も `:ok` と出る
    （`@s.to_s` が位置とみなすのと同じ）。
    シンボルを入れる前の `@s.to_s`・`say(@s)` は、Ruby の `nil.to_s` と同じく空の文字になるだけなので、警告にしない。
    呼ばれずに動いた引数（実行ボタンを `def` の行で押し、メソッドの中身だけが動いたとき）は、ブロックが読んだ `0` を出す。
  - **呼び出し元（上が内側）**: いちばん内側のメソッドの `def` の行、それを呼んだ行、…、スクリプトのハットの行。
    行のコードと行の番号を並べる。実行ボタンはカーソルの行のスクリプトを動かすので、`def` の行で押すと、
    メソッドの中身だけが動き、呼び出し元は `def` の行だけになる（呼んだ行もハットも無いため）。
  - 値は、まとめた行のうち**最初の 1 回**のもの。VM（`runtime-checks/snapshot.js`）は、違反のイベントの
    `event.snapshot()` が呼ばれたときだけ値を集めるので、違反の無い実行も、同じブロックの 2 回目からの違反も重くならない。
  - 写しの大きさの上限: 値は 8 個まで、リストとハッシュは先頭の 10 個まで（`[1, 2, …]（15 個）`・`{a: 1, …}（15 個）`）、文字列は 40 文字まで（後ろに `…`）。
    呼び出しは内側の 10 個まで（自分を呼ぶメソッドが深く入っても一覧が伸びない）。外側を省いたときは、
    ハットの行の上に「… ほかに N 回の呼び出し」を挟む。
  - 読んだ変数も、呼び出し元の行も分からないときは、ボタンを出さない。
  - 開くとエディタが縮むので、スマホでは、見えていた止まった行と例外の帯が隠れるときに、見えるところまでスクロールする
    （`keepStopInView`。PC・iPad では動かさない）。スマホの横向きの欄の高さは [`../mobile-ui/ui-ux.md`](../mobile-ui/ui-ux.md) の「ルビータブ」。

![実行時の警告の「そのときの値」（0 で割って止まった警告の行の下に、引数の値と呼び出し元の行を開く）](screenshots/0107-runtime-warning-values-1280x800.png)

### ステージの上の印

警告の欄を見ていなくても、どのスプライトで起きたかに気づけるように、警告が出たスプライトの右上に
「⚠ 回数」の小さな札（`stage-runtime-warning-badge`）を出す。スプライトの一覧の項目（左上）にも同じ札を付け、
ステージの警告はステージの項目にだけ付ける。

- **回数**: 警告の欄の行の回数を、スプライトごとに足したもの。99 を超えたら「99+」。
- **出る時・消える時**: 警告の欄と同じ。欄に行が出たら出て、次の実行（欄が空になる）・日本語モードに入る・ほかの作品を読み込むと消える。
- **描き方**: ステージの描画（scratch-render）には混ぜず、ステージの上の重ね（GUI の層）に置く。札があるあいだだけ、
  毎フレーム `renderer.getBounds` でスプライトの右上を求めて追いかける。ステージの端では、札がステージの外へ出ないように寄せる。
- **クローン**: クローンの回数は元のスプライトの札に足し、札は 1 つだけ。違反で止まるとクローンは消えるので、元のスプライトが
  隠れていると、ステージの上には札が出ない（一覧の札は出る）。止まったあとにキーなどで動いたスクリプトがまたクローンを作り、
  それが見えていれば、見えている最初のクローンの上に出す。
- **押す**: ステージの上の札を押すと、ルビータブに移り、そのスプライトの最初の警告の行へ移る（欄の行を押したときと同じ）。
  全画面では札は知らせるだけで、押せない。一覧の札は押すものではない（項目を押すとスプライトに切りかわる）。
  札から行へ移るときは、エディタにフォーカスを移さない（札もマウスで押したあとはフォーカスを手放す）。ゲームの実行中に押しても、
  矢印キーやスペースはステージ（ゲーム）に届き、コードには入らない。キーボードで札を押したときは、札にフォーカスが残る。
- **状態**: 回数は `state.scratchGui.rubyRuntimeWarningBadges.counts`（ターゲットの ID → 回数）。ルビータブが欄の行から作る。
  札を押したときは `focus`（ターゲットの ID と通し番号）を書き、ルビータブがそれを見て行へ移る。

![ステージの上の印（違反して止まったスプライトの右上と、スプライトの一覧の項目の左上に「⚠ 回数」の札）](screenshots/0108-runtime-warning-badges-1280x800.png)

### 今、動いている行

ルビータブで実行しているあいだ（実行ボタンとルビータブの緑の旗。警告のチェックを入れる実行と同じ）、
エディタに出ているスプライトの、いま動いているブロックの行を光らせる。行の地を淡い黄色（`$color-line-running`）にし、
行番号の左に 3px の帯（`$color-line-running-bar`）と太字の行番号を付ける（[`../design-system/components/runtime-warnings.md`](../design-system/components/runtime-warnings.md) の「動いている行と 1 行ずつ」）。

- **どの行か**: スレッドごとに、**前のフレームで動いたブロックの行**と、いま止まっているブロック（`thread.peekStack()`）の行。
  動いたブロックは、VM の sequencer がブロックを動かす前に `runtime._smalrubyRanBlock` へ知らせる（ルビーの行を光らせているあいだだけ付ける）。
  そのため、`sleep` の無い速いループ（`loop do` の中が `move`・`turn_right`）でも、`loop do` の行だけでなく中の行も光る。
  `sleep(0.5)` のあるループでは、`sleep` の行がずっと光り、中の行は動いたときに光る。式の中の値のブロックは、それを入れているブロックの行。
  スクリプトがいくつも動いていれば、その数だけ光る。イベントを待っているだけのハット（`when_clicked` など）は光らせない。
- **ほかのスプライト・クローン**: エディタに出ているスプライトの行だけを光らせる。クローンは元のスプライトの行で光る。
  スプライトを切りかえると、前のスプライトの光は消え、エディタが新しいスプライトのルビーを出してから、その行で光る（行はブロックから求める。警告の行と同じ `lineResolverFromBlocks`）。
- **速さ・ちらつき**: 動いたブロックは知らせのたびに覚えるだけにし、VM の 1 フレームに 1 回（`BEFORE_STEP`）だけ行を求めて、光らせる行が変わったときだけ Monaco の装飾を付けかえる。
  行は、そのスレッドが先へ進んでも 150ms（`HOLD_MS`）は光ったまま残すので、速く回るループでもちらつかない。
  エディタの行は、書きかえたときだけ読み直す。エディタはスクロールさせない（書いている人の見ている所を動かさない）。
- **紫のスクリプト全体の地**: ルビーでは実行ボタンで動かしたスクリプト全体を紫にしていたが、動いている行に置きかえた。
  日本語モードの紫（全部の行）はそのまま。
- **切りかえ**: 付けない（いつも光らせる）。光らせるだけで作品の動きは変わらず、ツールバーにスイッチを増やさない。
- ほかのタブで動かしたとき・日本語モードでは光らせない。ほかのタブへ移る・日本語モードに入る・作品を読みこむと消える。

### 1 行ずつ動かす

ツールバーの実行の右の「⤼ 1 行ずつ」で、作品を 1 行ずつ進める（[`../design-system/components/runtime-warnings.md`](../design-system/components/runtime-warnings.md) の「動いている行と 1 行ずつ」）。
止まっている行は、上の「今、動いている行」と同じ淡い黄色で光る。

- **何も動いていないとき**: 実行ボタンと同じく、カーソルの行のスクリプトを始め、最初の行（ハットの次のブロック）で止める。
- **動いているとき・止まっているとき**: 1 行進めて止める。止まっているあいだだけ、右に「⏵ つづける」が出る。押すとふつうに動く。
  止めるのは、実行ボタン（■）・ステージの停止・緑の旗（作品を始め直す）。スクリプトが全部終わったときも、1 行ずつは解ける。
- **何を「1 行」とするか**: エディタに出ているスプライトのスクリプト 1 本（**追うスクリプト**）が、次のブロックへ進むまで。
  Ruby では、命令のブロック 1 つが 1 行になる（式の中の値のブロックは、それを入れているブロックの行）。
  - `sleep(1)` のように待つブロックは、待ち終わって次の行へ進むまで動かす（1 回押せば次の行）。
  - `loop do` の中の最後の行のあとは、`loop do` の行で止まる。`if` は条件を見て、進む先の行で止まる。
    中身の無いループ（`loop do end` など）は、1 回まわるごとに 1 行とする。
  - 追うスクリプトは、動いているあいだは同じものを追い続ける。終わったら、次に押したときに選び直す。
    メッセージを受け取り直すなどで始め直されたときは、その 1 行はそこで終わり、次は始め直した同じスクリプトを追う。
- **ほかのスクリプト・スプライト・クローン**: 追うスクリプトが次の行へ進むあいだは、ほかのスクリプトもふつうに動き、
  追うスクリプトが次の行に着いたところで、全部いっしょに止まる（ほかのスクリプトは、そのとき動こうとしていたブロックの前で止まる）。
  ほかを止めたままにしないのは、メッセージ・`wait_until` などでほかのスクリプトを待つ行が、いつまでも進まなくなるため。
  - 追うのは、エディタに出ているスプライトのスクリプト（クローンのスクリプトは元のスプライトのものとして数える）。
    そのスプライトのスクリプトが動いていなければ、ほかのスプライトのスクリプトを追う（そのときは、エディタの行は光らない）。
  - 変数の表示（モニター）は、止まっているあいだも新しい値を出す。
- **止まっているあいだの時間**: `sleep` の時間とタイマーは止まらない。止まっているあいだに待つ時間を過ぎた `sleep` は、
  次に動いたときにすぐ終わる。
- ほかのタブ・日本語タブへ移ると、1 行ずつは解け、作品はふつうに動く（違反で止めるかは、下の「違反で止める」の表のとおり）。日本語タブには出さない。
- **仕組み**: VM の部品 `StepRun`（`packages/scratch-vm/src/smalruby/step-run/`）。VM のシーケンサー（upstream の
  `engine/sequencer.js`）がスレッドの各ブロックを動かす前に、`StepRun.beforeBlock` に聞く（Smalruby のマーカー `step run`。
  [`../maintenance/smalruby-markers-vm.md`](../maintenance/smalruby-markers-vm.md)）。止めるときは、ブロックを動かさずにそのフレームを譲る。
  1 行ずつを使っていないあいだは何もしないので、作品の速さは変わらない。GUI 側は `ruby-step-run.js`。

### 違反で止める

**ルビーのタブか日本語のタブで実行した**ときだけ、警告を出して続けるのではなく、Ruby のように違反したところで作品を止める。
それ以外の実行（コードのタブなど）は、Scratch のまま止めずに続ける。ルビーで書いているときは警告も出さず、
日本語で書いているときだけ、コンソールに警告を出して続ける。切りかえのスイッチは無い（いつもこの決まり）。

「実行した」の決まり:

- ルビーのタブか日本語のタブが開いているときに、実行ボタン（「1 行ずつ」を含む）か緑の旗で実行を始めたときが、そのタブで実行したとき。
- 止めるか止めないかは、**実行を始めたときに決める**。実行のあいだにタブを移っても変わらない
  （ルビーのタブで始めてコードのタブへ移っても止まる。コードのタブで始めてルビーのタブへ移っても止まらない）。
  ただし、ルビーのタブと日本語のタブのあいだを移ったときは、書く言葉が変わって前のチェックを切るので、そこからは止まらない。
- ほかのタブで何も動いていなくなったら、そこで止める決まりを外す。ほかのタブで次に始めた実行（ブロックのクリック・キー）は止めない。
  そのあとルビー・日本語のタブへ戻っても外れたままで、次に実行ボタンか緑の旗で動かすまでは、キーなどで動いたスクリプトを止めない（ルビーで書いているときは知らせもしない）。
  VM のフレームのはじめ（`BEFORE_STEP`。そのフレームのスクリプトが動く前）ごとに確かめる。`PROJECT_RUN_START` は新しい実行の
  最初のフレームのあとに出るので、そのフレームの違反には遅く、拡張機能のハット・`when timer >` のような edge のハットがある作品では
  2 回目から出ないため使わない。何も動いていないときにほかのタブへ移ったときも外す（`packages/scratch-gui/src/containers/ruby-tab/run-stop-mode.js`）。
- ルビー・日本語のタブで始めた実行が動いているあいだに、**コードのタブで押したブロックのスクリプト**は、その実行に数えない。
  違反しても止めず、もとの作品も動き続ける。押したスクリプトが送ったメッセージで動いたスクリプトと、作ったクローンの
  「クローンされたとき」も同じ。もとの作品の違反では、いつもどおり全部止まる（押したスクリプトも）。
  もとの作品が終わって、押したスクリプトだけが動いているときは、「何も動いていない」とみなして止める決まりを外す。
  - 見分けは、スレッドの印 `startedByBlockClick`（`packages/scratch-vm/src/smalruby/block-click-threads.js`）。ブロックのクリックで付き、
    そのスクリプトが始めたスレッドへ引きつぐ。キー・ステージのクリックは、どのスクリプトが始めたものでもないので付かない
    （押したスクリプトが作ったクローンのキーのハットも。もとの作品のキーのハットと同じに扱う）。

<!-- この表は packages/scratch-gui/test/unit/lib/runtime-warning-docs.test.js が読む。行の名前を変えたらテストも直す（docs だけの PR の CI では流れない） -->

| 実行の経路 | 違反を知らせるか | 止めるか |
|---|---|---|
| ルビーのタブの実行ボタン・「1 行ずつ」 | 知らせる（エディタの下の欄） | 止める |
| ルビーのタブを開いているときの緑の旗 | 知らせる（エディタの下の欄） | 止める |
| 日本語のタブの実行ボタン・日本語のタブを開いているときの緑の旗 | 知らせる（コンソール） | 止める（日本語の警告は「ここで止めました。」と出す） |
| ルビー・日本語のタブを開いたまま、実行ボタンか緑の旗で動かしたあとに、キー・クリック・メッセージのハットで動いたスクリプト | 知らせる（前の実行のチェックが続く。まだ一度も動かしていなければ知らせない） | 止める（まだ一度も動かしていなければ止めない） |
| コードのタブの緑の旗（ルビーで書いているとき） | 知らせない | 止めない |
| コードのタブの緑の旗（日本語で書いているとき） | 知らせる（コンソール。「〜続けます。」と出す） | 止めない |
| コードのタブでのブロックのクリック・スクリプトエリアへの配置・キーやメッセージのハット | 知らせない（日本語で書いていて、その前に実行ボタンか緑の旗で動かしていれば、コンソールに出す） | 止めない |
| ルビー・日本語のタブで始めた実行の続き（コード・コスチューム・音のタブへ移ったあと） | 知らせる（始めたときの決まり） | 止める（始めたときの決まり。その実行の中のキーやメッセージのハットも） |
| ルビー・日本語のタブで始めた実行が動いているあいだに、コードのタブでブロックを押して足したスクリプト | 知らせない（日本語で書いているときは、コンソールに出す。「〜続けます。」と出す） | 止めない（もとの作品も動き続ける。押したスクリプトのメッセージ・クローンで動いたスクリプトも同じ） |
| ルビーのタブで始めて日本語のタブへ・日本語のタブで始めてルビーのタブへ移ったあと | 知らせない（前のチェックを切る） | 止めない |
| コードのタブで始めた実行の続き（ルビー・日本語のタブへ移ったあと） | 知らせない（日本語で書いていて、日本語のタブへ移ったときは、コンソールに知らせ続ける） | 止めない |

![違反で止める（0 で割った行の下に例外の名前と行を挟む）](screenshots/0106-runtime-stop-1280x800.png)

- **止めるもの**: 警告の欄に出るもの全部（C1〜C10）。欄に出ない違反（ハッシュの無いキーへの `@h[:x] = 1` など、文の無いもの）では止めない
  （理由を言わずに止まらないように）。違反したブロックはいつもどおりの空の値で動き終わり、その後ろ（そのブロックを
  入れているブロックや次のブロック）は動かない。
  - 整数を 0 で割る式（`puts 7 / 0`・`7 % 0`、0 の入った変数で割る `@n = 0` のあとの `7 / @n`）も、Ruby と同じく
    `ZeroDivisionError` で止まる（行と「Ruby では、整数を 0 で割る（/）と ZeroDivisionError で止まります。」を出す）。
    ブロックは割る数の値を実行のときに見るので、変数・式で割っても同じ。コードのタブで動かすと止まらず、Infinity（`%` は NaN）で続ける。
    小数の 0 割り（`7 / 0.0`・`7.5 / 0`）は警告の欄に出るので止めるが、Ruby でも Infinity になることを文で言い分ける（下の「止めたときの文」）。
    ブロックの値は整数の 0 と小数の 0.0 を区別しないので、計算の結果の 0（`@n = 0.5 * 0` の `7 / @n`。Ruby では 0.0 で Infinity）は整数の 0 として扱う。
- **止め方**: 最初の違反で、緑の旗の停止と同じく、ほかのスクリプトとクローンも全部止める（VM の `runtime.stopAll()`）。
  もう一度、実行ボタンか緑の旗で動かせる。
- **出し方**: 止まった行の下（Monaco の view zone・`ruby-runtime-stop`）に、例外の名前（太字）・Ruby のメッセージ・
  （スプライト・行）・スモウルビーの文を挟む。止まった行がいま選んでいないスプライトなら、そのスプライトに切りかえてから挟む。
  ほかのスプライトを開くと消え、戻すとまた出る。書きかえるか、次の実行で消える。止まったあとに、キーを押すなどで動いた
  スクリプトがまた違反して止まったら、その行の下に挟みなおす（同じ行がまた止まったときは、そのまま）。警告の欄の行の頭にも例外の名前を出す
  （`ruby-runtime-warning-exception`。行の分からない警告もここで分かる）。
- **止めたときの文**: 止まった行の文は、続け方（「結果を Infinity として続けます。」など）のところを「ここで止めました。」に替える
  （例: 「100 / 0: 0 で割ることはできません。ここで止めました。」）。何がまちがいかと、Ruby ではどうなるかの文はそのまま残す。
  小数の 0 割り（`100.5 / 0`。割られる数が前の計算の結果の Infinity・NaN の `@inf / 0` も）は Ruby でも Infinity になるので「できません」と書かない（「100.5 / 0: 0 で割ったので、結果は Infinity です。ここで止めました。止めたのは…Ruby ではここで止まりません。Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。」）。
  **Ruby では止まらないもの**（範囲の外を読む・`.to_i`・`rand(0)` など）は、止まったことと「Ruby では nil になります。」が
  食い違わないよう、「ここで止めました。」のあとに「止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。」を
  入れてから Ruby ではどうなるかを続ける（例: 「@list[5]: 添字 5 は範囲の外です。…ここで止めました。止めたのはルビーのタブで
  実行したからで、Ruby ではここで止まりません。Ruby では nil になります。IndexError は、Ruby の fetch で範囲の外を指したときの例外です。」）。
  配列の範囲の外の `IndexError` は、Ruby の `[]` ではなく `fetch` の例外なので、そのことを一言添える。
  Ruby でも止まるもの（整数を 0 で割る・配列の添字が文字列・計算に文字列（`"abc" - 1`・`1 + "abc"` など。`"abc" * 2`・`"abc" % 2`・`"abc" + "x"` は止まらないので、一言と Ruby の結果を入れる）・`.floor`・負の数の平方根・配列の先頭より前への置きかえと挿入）
  には、この一言を入れない（`describeRubyViolation` の `rubyStops`）。
  数として読めない文字列の 0 割りも Ruby で止まる（`"abc" / 0` は文字列に `/` が無いので `NoMethodError`、`7 / "abc"` は `TypeError`）ので、
  この一言を入れずに「Ruby では文字列に / は無く、NoMethodError で止まります。」などを続ける。`"abc" % 0` は Ruby では文字列の書式（`format`）になって
  止まらないので、一言を入れる。`"50%" % 0` のように `%` の入った文字列は、Ruby で止まるかが中身で変わるので、一言を入れない（C4 の `"50%" % 2` と同じ）。
  真偽値の 0 割りも Ruby で止まる（`(1 < 2) / 0` は Ruby の `true / 0` で、true に `/`・`%` が無いので `NoMethodError`、
  `7 / (1 > 2)` は `7 / false` で `TypeError`）ので、この一言を入れずに「Ruby では true に / は無く、NoMethodError で止まります。」・
  「Ruby では数を false で割れず、TypeError で止まります。」を続ける。ブロックが受け取った数の Infinity・NaN
  （`(7.5 / 0) / 0`）は Ruby の小数なので、小数の 0 割りと同じ文（「0 で割ったので、結果は Infinity です。…Ruby でも、小数が入っていれば…」）にする。
  大きすぎる数（`@q = 1e400`）はブロックに文字 `Infinity` で入るが、これも文字列ではなく小数として扱う（ルビータブは `Float::INFINITY` と書く。文字列の `"Infinity"` とは、書き出すときはブロックの注釈で見分けるが、
  ブロックが受け取った値だけでは見分けられないので、どちらも小数として知らせる）。
  割る数が NaN の割り算（`7.5 / @nan`・`7 % @nan`）は 0 で割る計算ではなく、Ruby も止まらないので、知らせず止めない
  （ブロックは NaN を 0 として読むので、`/` の結果は Infinity になる。Ruby では NaN）。
  行の下に挟む帯・警告の欄の行・行の波線のヒントの 3 か所で同じ文を出す。文の型（`gui.rubyRuntimeWarning.*`）が
  `stopped` の選択を持ち、`rubyRuntimeWarningText(described, intl, { stopped: true })` で作る。
- **例外の名前**（`rubyExceptionOf`）: 同じ間違いを Ruby で書いたときの例外。Ruby では止まらないものは、`raise "…"` と同じ
  `RuntimeError` にする。

  | チェック | 例外の名前 | Ruby のメッセージ |
  |---|---|---|
  | C1 添字が範囲の外 | 配列は `IndexError`（`fetch` の例外）。先頭より前への置きかえ・挿入（`a[-4] = x`）は Ruby でも止まる `IndexError`。Ruby が後ろから数えて配列の中に入る負の添字（3 個の `a[-1]`。`fetch(-1)` も止まらない）と文字列は `RuntimeError`（Ruby の `"abc"[5]` は nil） | `index 5 outside of array bounds: -3...3`。先頭より前は `index -4 too small for array; minimum: -3`（空の配列への置きかえは `minimum: -0`） |
  | C1 ハッシュの無いキー（`@h[:x]`） | `KeyError`（Ruby の `fetch` の例外。止めたときの文に「KeyError は、Ruby の fetch で無いキーを指したときの例外です。」を添える）。ハッシュを一度も入れていない変数は、値を入れるブロック（`@a = 5`）があれば `TypeError`、無ければ（nil）`NoMethodError`。文字列に文字列のキーを使ったとき（`@a = "abc"` のあとの `@a["x"]`）は、Ruby では止まらないので `RuntimeError` | `key not found: :x`。nil は `undefined method '[]' for nil` |
  | C2 添字が整数でない | 配列の添字が文字列なら `TypeError`、ほかは `RuntimeError` | `no implicit conversion of String into Integer` |
  | C3 0 で割る | 整数どうしは `ZeroDivisionError`。小数は `RuntimeError`（Ruby の `7.5 / 0` は Infinity）。割られる数が数でない文字列の `/` は `NoMethodError`（`%` は `RuntimeError`。Ruby の `"abc" % 0` は書式で `"abc"`）、割る数が数でない文字列は `TypeError`。割られる数が真偽値は `/`・`%` とも `NoMethodError`、割る数が真偽値（false）は `TypeError`。Infinity・NaN の数は小数と同じ `RuntimeError` | `divided by 0`。文字列の `/` は `undefined method '/' for an instance of String`、割る数が文字列は `String can't be coerced into Integer`（割られる数が小数なら `Float`）。真偽値は `undefined method '/' for true`・`false can't be coerced into Integer` |
  | C4 計算に数でない文字列 | 演算子と文字列の側で違う。左が文字列の `-`・`/` は `NoMethodError`。右だけが文字列（`1 + "abc"`・`2 * "abc"`）、`"abc" + 1`、`"abc" * "x"` は `TypeError`。`"abc" * 2`（くり返し）・`"abc" % 2`（書式）・`"abc" + "x"`（つなぐ）は Ruby では止まらないので `RuntimeError`。`"abc" * -1` は `ArgumentError`、Infinity・NaN 回は `FloatDomainError`。`%` の入った文字列の `"50%" % 2` は止まるかが中身で変わるので、止まるとも止まらないとも書かず `RuntimeError` | `undefined method '-' for an instance of String`、`String can't be coerced into Integer`（左が小数なら `Float`）、`"abc" + 1` は `no implicit conversion of Integer into String`、`"abc" * "x"` は `no implicit conversion of String into Integer`、`"abc" * -1` は `negative argument` |
  | C5 数でない文字列を整数に | `RuntimeError`（Ruby の `.to_i` は止まらない）。`.floor` は `NoMethodError` | `.floor` は `undefined method 'floor' for an instance of String` |
  | C6 負の数の平方根 | `Math::DomainError` | `Numerical argument is out of domain - "sqrt"` |
  | C7 `rand(n)` の n が 1 以上の整数でない | `RuntimeError`（Ruby の `rand(n)` は止まらない） | — |
  | C8〜C10 | `RuntimeError` | — |

### 一度も代入していない変数・リスト

書いている途中に、一度も代入していない `@a` / `$a`（変数・リスト）を読んでいる所に波線（Monaco の marker・Warning）を出す。
名前の打ちまちがい（`@score` のつもりの `@sccore`）は止まらずに動き、変換で新しい変数ができて 0（リストは空）として読まれるため。
最後のキーから 0.5 秒あとに調べる。文は `@sccore: @sccore には一度も代入していません。名前をまちがえていませんか。…`。

- **実行時ではなくエディタで調べる理由**: VM から見ると、打ちまちがいでできた変数もふつうの変数と同じで、
  「ほかのスクリプトが代入する前に読んだ」ものと区別できない。値は前の実行から残るので、実行のたびに結果も変わる。
  コードを見れば「どこでも代入していない」が分かり、実行する前に気づける。
- **代入に数えるもの**: `@a = 1`・`@a ||= 1`・`@a &&= 1`・多重代入・リストやハッシュをその場で変えるメソッド
  （`push`・`<<`・`[]=`・`insert`・`delete_at`・`clear` など）・`attr_accessor :a`・`self.a = 1`・
  拡張機能が結果を入れるリスト（`koshien.calc_route(result: $route)`・`koshien.locate_objects(result: $items, …)`）。
- **`+=` などの自分への代入**（`@a += 1`・`$a -= 1`・`*=` など）: ほかの代入（上のどれか）がある名前では代入に数える。
  ほかの代入がどこにも無い名前では、`+=` の前に読んでいるのと同じなので、その名前に波線を出す
  （文は `@sccore: @sccore には += の前に一度も代入していません。名前をまちがえていませんか。…`）。
  `@score = 0` のあとの `@sccore += 1` は、打ちまちがいでも止まらずに動き、`@score` が増えないため。
  その名前を読んでいる所（`say(@sccore)`）には出さない（まちがいは `+=` の所にある）。
- **配列の `+=` など**（`@lst += [1]`・`@lst -= [1]`）: 波線を出さない。ブロックにできない行なので、実行ボタンで変換の誤りになる。
  同じ行に 2 つの印を重ねず、「0 から計算します」のような数の変数のための文をリストに出さないため。
  `+=` で要素のある配列を足す行は、変換の誤りの文が直し方を言う
  （`「@lst += [1]」では、リストにリストを足せません。リストに要素を足すときは、push で 1 つずつ足してください（例: @lst.push(1)）。`）。
  リストの中にリストは入れられないので、`@lst += [[1]]` の例も中の要素の `@lst.push(1)` にする。ハッシュ・範囲・`nil` もリストに入れられないので飛ばし、
  例にできる要素が無ければ「命令がまちがっています」にする。
  シンボルはそのままでは入れられないので、例に `.to_s` を付ける（`@lst += [:a]` → `@lst.push(:a.to_s)`）。
  Ruby v1（`list("@lst")` で書く）には `@lst.push(1)` が無いので、v1 ではこれまでどおり「命令がまちがっています」。
  日本語タブでは `を追加する` で言う（`docs/dncl/README.md`）。
- **引数への代入**（`def f(a)` の中の `a = 1`）も変換の誤りの文が直し方を言う
  （`「a」は引数なので、値を変えられません。別の変数に写してから、その変数を変えてください（例: z = a）。`）。
  例の写す先は、そのメソッドで使っていない名前にする（`z`・`x2`・`x3`…の順。`src/lib/argument-copy-name.js`）。
  `x`・`y` は使わない。`x = a` は変数ではなく「x 座標を a にする」のブロックになり、スプライトが動くため。
- **知らせないもの**: すでに値を持っている変数（前の実行・ステージのスライダーで入った値。0・空の文字・空のリストは値と見ない）、
  ほかのスプライトのブロックが代入するステージの変数（`$a`。「〜にする」があるとき。「〜ずつ変える」だけなら
  `$a += 1` と同じに代入に数えず、波線を出す。ほかのスプライトが自分だけの `@a` に代入していても、`$a` への代入に数えない）、
  メッシュを読み込んだ作品のステージの変数（ほかのコンピューターが代入する）。
  ステージのハッシュ（`$h = {a: 1}`）も同じで、中身の 2 つのリスト（`_hash_h_keys_`・`_hash_h_values_`）に値があるか、
  ほかのスプライトのブロックがそのリストを変えていれば、`$h[:a]`・`$h.each` などに波線を出さない（空の `$h = {}` だけでもよい）。
  ほかのスプライトの `@h = {…}` も、リストの名前が同じでも `$h` への代入に数えない。
  スプライトのハッシュ（`@h`）はそのスプライトのコードだけが作るので、前の実行の中身がリストに残っていても、
  コードに `@h = {…}` が無ければ波線を出す（実行時の「@h にはハッシュが入っていません」と合わせる）。
  書きかけで読めないコードでは何も出さない。
- 日本語モードでは調べない（日本語タブには `@` / `$` が無い）。
- 実行時の警告の欄（まとめ・行へ移る）には載せない。行へは Monaco の「次の問題へ」（F8）で移れる。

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
| `packages/scratch-gui/src/containers/ruby-tab/execution-highlighter.js` | 日本語モードで実行したときの、全部の行の紫の地 |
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
| `packages/scratch-gui/src/containers/ruby-tab/ruby-runtime-warnings.js` | 実行時の警告（チェックを入れる・切る、行にまとめる、波線、行へ移る） |
| `packages/scratch-gui/src/containers/ruby-tab/ruby-running-lines.js` | ルビータブで実行しているあいだ、いま動いている行を光らせる |
| `packages/scratch-gui/src/containers/ruby-tab/ruby-step-run.js` | 「1 行ずつ」「つづける」（VM の `StepRun` に、どのスクリプトを追うかを渡す） |
| `packages/scratch-gui/src/containers/ruby-tab/run-applied.js` | 実行ボタンでブロックにしたあと、エディタがそのブロックのプログラムを出しているか（出していれば「書きかえた」の印を下ろし、タブを移っても作品が止まらない） |
| `packages/scratch-gui/src/lib/ruby-runtime-warning-details.js` | 実行時の警告の「そのときの値」（VM の写しを Ruby の名前・値・呼び出し元の行にする） |
| `packages/scratch-gui/src/lib/ruby-runtime-warning-symbols.js` | 「そのときの値」のシンボル（`:ok`）を、値を入れたブロックをたどって数と見分ける |
| `packages/scratch-gui/src/lib/ruby-runtime-warning-lines.js` | 実行時の警告の行の求め方（ブロックの組・行の追い方・クローンの元） |
| `packages/scratch-gui/src/lib/ruby-runtime-warnings.js` | 実行時の警告の文（Ruby の書き方）と、違反で止めたときの例外の名前（`rubyExceptionOf`） |
| `packages/scratch-gui/src/components/ruby-runtime-warnings/` | エディタの下の警告の欄 |
| `packages/scratch-gui/src/lib/ruby-runtime-warning-badges.js` | ステージの上の印（回数の数え方・札の位置・クローンのときに札を置くターゲット） |
| `packages/scratch-gui/src/components/runtime-warning-badge/` | 「⚠ 回数」の札 |
| `packages/scratch-gui/src/containers/stage-runtime-warning-badges.jsx` | ステージの上に札を重ね、スプライトを追いかける |
| `packages/scratch-gui/src/lib/ruby-unassigned-variables.js` | 一度も代入していない変数・リストを読んだ所を探す（エディタの波線） |

#### 状態管理

- `packages/scratch-gui/src/reducers/ruby-code.js` — Ruby コード state
- `packages/scratch-gui/src/reducers/ruby-runtime-warning-badges.js` — ステージの上の印の回数と、札を押したときの行へ移る頼み
- `packages/scratch-gui/src/reducers/editor-tab.js` — `RUBY_TAB_INDEX` の管理
- `packages/scratch-gui/src/reducers/settings.js` — `rubyVersion` (1 / 2)

### scratch-vm

Ruby ↔ Blocks 変換は scratch-gui 側で完結する（VM 側の変更なし）。ただし Ruby 実行時は scratch-vm のブロック実行エンジンが使われる。

| ファイル | 役割 |
|---|---|
| `packages/scratch-vm/src/smalruby/step-run/index.js` | 「1 行ずつ」の止める・1 行進める・つづける（`StepRun`）。`engine/sequencer.js` のマーカー `step run` から呼ばれる |
| `packages/scratch-vm/src/smalruby/block-click-threads.js` | コードのタブで押したブロックのスクリプト（と、それが始めたスクリプト）かの見分け（`thread.startedByBlockClick`）。`engine/runtime.js` のマーカー `block click threads` から呼ばれ、「違反で止める」が使う |

### infra

なし。Ruby 実行はブラウザ内で完結（`@ruby/prism` WebAssembly）。

### ruby/

Ruby ランタイム実装は `ruby/smalruby3/` (smalruby3 gem, SDL2 ベースのデスクトップランタイム)。エディタからは独立だが、生成された Ruby コードはこの gem でも実行できる。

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
