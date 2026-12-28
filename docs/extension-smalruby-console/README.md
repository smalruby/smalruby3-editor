# 拡張機能: コンソール

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された拡張機能

- **Smalruby ランタイム対応**: ✅（`puts` / `gets` がターミナルの表示と入力になる）
- **デフォルト表示**: ✅（拡張機能ライブラリにデフォルトで表示される）

## 概要

日本語モード（共通テスト用プログラム表記）の **`表示する`**（コンソールに 1 行出す）と
**`入力する`**（コンソールで答えを受け取る）を表すブロック（整数で受け取る `整数を入力する` もある）。日本語モードのために足す拡張機能はこれ 1 つだけ
（[`docs/dncl/design.md`](../dncl/design.md) の 5 章）。

Scratch には「言う」「聞いて待つ」しかないが、日本語のプログラムの `表示する` は、キャラクターの吹き出しではなく
コンソールへの出力を意味する。そこで、ステージをコンソールに切りかえて、行の出力と入力を見せる。

## ユーザーストーリー

- **情報I を学ぶ高校生**として、問題文のプログラムを日本語のまま動かし、`表示する` の結果を
  ターミナルのように上から順に読みたい
- **先生**として、日本語のプログラムがブロックではどう表されるかを見せたい（`表示する` はコンソールのブロック、
  ほかはいつものブロック）

## 画面

- ステージの上（緑の旗・停止・メッシュのボタンの後ろ）に **コンソールのボタン**（`>_`）を置く。
  コンソールの拡張機能を読み込んでいるとき（または、コンソールを表示しているとき）と、**日本語タブのあいだはいつも**出す。
  日本語モードのあいだは拡張機能を読み込むので、どのタブでも出る。
  ツールチップは「コンソールを出す / コンソールを隠す」。
- ボタンを押すと、ステージがコンソールに切りかわる（もう一度押すか、コンソールの［ステージにもどる］で戻る）。
  コンソールを隠しているあいだに表示した行の数を、ボタンに数字で出す。
- 全画面で［ステージにもどる］をキーボードで押すと、フォーカスは `>_` へ、`>_` も消える画面（コンソールの拡張機能が無い、日本語タブのほか）では
  全画面をやめるボタンへ移る。`>_` を押して `>_` が消えるときも、全画面をやめるボタンへ移る。
  「聞いて待つ」の答えを待っているあいだは、もどったステージの答えの欄へ移る。マウス・指で押したときは移さない
  （[ADR 0012](../adr/0012-let-space-switch-checkboxes.ja.md)）。
- 全画面でコンソールを出しているあいだ、その下のステージのモニター（スライダー・リスト）と全画面の裏の部品へは `Tab` で行かない
  （[ADR 0013](../adr/0013-keep-tab-inside-the-full-screen.ja.md)）。
- **エディタでは、どのタブでも**、コンソールはステージに重ねず、右の列の高さいっぱいに出す（ステージを隠し、スプライトと背景の一覧は
  札の後ろに隠す。コンソールを使うならコンソールだけ、スプライトや背景を使うならコンソールは出さない。
  [`docs/design-system/code-tab.md`](../design-system/code-tab.md) の「コンソールを出しているときの右の列」）。［ステージにもどる］は出さない
  （`>_` と札があるため）。ステージに重ねるのは、全画面とプレーヤーだけ。
- 日本語タブでは右の列をいつもコンソールにし、隠していても、プログラムが入力を待つとコンソールを出す。ほかのタブでは、隠していれば
  ステージの質問の欄で答える。
- コンソールは、表示した行を上から順に出す。プログラムが答えを待っているあいだ（`入力する` か「聞いて待つ」）は、
  いちばん下に入力の欄を出す。Enter キーで答えると、答えも `> 答え` の行として残る。
  「聞いて待つ」の質問の文字があれば、入力の欄の前に出す。
- コンソールの表示中は、ステージの質問の欄を出さない（答えはコンソールで入れる）。
- 緑の旗で作品を始めると、行を消す。日本語タブのツールバーの実行ボタン（プログラム全体を始めから動かす）も同じく消す（ルビータブの実行ボタンは 1 つのスクリプトだけを動かすので消さない）。日本語で書いているときは、誤りや空のプログラムで実行が始まらなかったときも消す（前の実行の警告が残らないように）。［消す］でも消せる。行は 1,000 行まで（古いものから消す）。
- 日本語モードのブロックパレットでは、拡張機能のうちコンソールだけを出す（`make-toolbox-xml.js`。ブロックの絞り込みは `dncl-block-filter.js`）。
- 日本語タブはコンソールを既定にする（タブからは `src/lib/smalruby-console.js` の
  `showSmalrubyConsole(dispatch)` / `hideSmalrubyConsole(dispatch)` を呼ぶ）。人が隠したこと（ボタン・
  ［ステージにもどる］）は Redux の `hiddenByUser` に残り、`showSmalrubyConsole` はそれを上書きしない
  （コードタブから戻っても隠したまま）。`hideSmalrubyConsole`（ルビータブ）はこれを忘れる。ただし甲子園の練習ゲームを右の列に出すときは、
  ルビータブも練習ゲームのタブの 1 つなので、日本語タブが出したコンソールだけを隠す（`hideSmalrubyConsole(dispatch, { koshienGame: true })`）。
  人が `>_` で出したコンソールはルビータブでも出したまま、人が閉じたコンソールはルビータブを通っても日本語タブで出さない（`hiddenByUser` を残す）。
  日本語タブで人が閉じたあと、プログラムの入力待ちで出たコンソールは、人が出したものと同じ扱いにする（`shownByDefault` が立たないので、ルビータブでも残る）。
- 日本語モードのあいだ（最後に開いた文字のタブが日本語タブ）は、ルビータブ以外のどのタブでもコンソールを既定にする
  （`shouldShowSmalrubyConsoleByDefault`）。そのため、コードタブのままブラウザを読み込み直しても、コンソールが出る。
  `hiddenByUser` は作品に保存しないので、読み込み直すと、人が隠していたコンソールもまた出る。
  日本語モードを許さないレッスンでは出さない（日本語モードのコードタブでそのレッスンを始めたときも、ステージに戻す）。
  甲子園の練習ゲームを右の列に出すとき（甲子園の拡張機能を入れ、Studuino モードでない）は、日本語タブだけでコンソールを既定にする。
  日本語タブが出したコンソールは Redux の `shownByDefault` で分かり、日本語タブを離れると
  `hideDefaultSmalrubyConsoleForKoshien(dispatch)` で隠す（人が `>_` で出したコンソールは残す。`docs/extension-koshien/README.md` の「タブ」）。
  甲子園の練習ゲームがあっても、人が隠したコンソールは日本語タブでも隠す（B08 と同じ）。`>_` で閉じたとき、コンソールの下の札でスプライトと背景を見せたとき、
  練習ゲームのボタン・メニューで練習ゲームに切りかえたときは `hiddenByUser` を立て、人が `>_` で出すまでコンソールを出さない
  （右の列は人がした操作のとおりに出す。`docs/extension-koshien/README.md` の「タブ」）。
- 日本語モードのあいだは、拡張機能を**いつも読み込む**（`shouldLoadSmalrubyConsoleExtension` /
  `loadSmalrubyConsoleExtension`）。新しい作品でも、コードタブのパレットに「コンソール」が出て、
  `表示する` / `【外部からの入力】` にあたるブロックを選べる。読み込むだけでブロックは足さない。
  作品には使っているブロックの拡張機能だけが保存されるので、表示も入力もしないプログラムの作品には、
  拡張機能が入らない（`表示する` / `【外部からの入力】` を書くと、そのブロックと一緒に入る）。
  日本語モードを許さないレッスンでは読み込まない。日本語モードを抜けても、ページを読み込み直すまでは
  読み込んだままになる（拡張機能を外す仕組みが無いため）。
- **実行時の警告の行**（日本語モード）: 日本語タブで動かしたプログラムが、黙って結果がずれる操作（添字の範囲の外など）を
  したら、コンソールに警告の行を出し、最初の 1 つでプログラムを止める（ほかのタブの緑の旗で動かしたときは、出すだけで続ける。仕組みは [`docs/dncl/README.md`](../dncl/README.md) の「実行時の警告」）。
  行は、左の注意の色（`$color-warning` のオレンジ）の帯と ⚠・行番号・文で、表示した行と見分けられる形にする。
  行番号はエディタと同じ形（`(04)`）で、押すとエディタのその行へ移る（コンソールがランタイムのイベント
  `SMALRUBY_CONSOLE_GO_TO_LINE` を出し、日本語タブが移す）。行を求められないときは行番号を出さない。
  1 回の実行で同じ行の同じ警告は 1 行だけにし、2 回目からは文の後ろに「（3 回）」のように回数を出す。
  違反で止めた警告（「ここで止めました。」）と、そのあとコードのタブで動かして止めずに続けた警告は、別の行にする。
  警告の行は、表示した行と同じく、実行を始めると消える（誤りなどで始まらなかったときも消える）。日本語タブは警告をランタイムのイベント
  `SMALRUBY_CONSOLE_WARNING`（`{key, text, line, label, count}`）で知らせ、コンソールが `key` ごとにまとめる。
- スマホ（MobileGui）は編集中のステージを隠すので、日本語タブのプログラムが行を表示したり答えを待ったりしたら、
  再生の画面（全画面のステージ）に移してコンソールを見せる（`src/components/mobile-gui/use-console-play-view.js`。
  [`docs/mobile-ui/ui-ux.md`](../mobile-ui/ui-ux.md) の 2.8）。

| data-testid                          | 要素                                             |
| ------------------------------------ | ------------------------------------------------ |
| `smalruby-console-button`            | ステージの上のコンソールのボタン                 |
| `smalruby-console-button-unread`     | ボタンの数字（隠しているあいだに表示した行の数） |
| `smalruby-console`                   | コンソール                                       |
| `smalruby-console-lines`             | 行の並び                                         |
| `smalruby-console-line`              | 1 行（`data-kind` は `output` か `input`）       |
| `smalruby-console-warning`           | 実行時の警告の行（`data-kind` は `warning`）     |
| `smalruby-console-warning-line`      | 警告の行の行番号（押すとエディタのその行へ移る） |
| `smalruby-console-warning-count`     | 警告の回数（2 回目から）                         |
| `smalruby-console-input`             | 答えの入力の欄                                   |
| `smalruby-console-clear`             | ［消す］                                         |
| `smalruby-console-close`             | ［ステージにもどる］（日本語タブでは出さない）   |
| `smalruby-console-slot`              | 右の列のコンソールの置き場                       |
| `japanese-right-column-strip`        | 右の列の下の札                                   |
| `japanese-right-column-show-targets` | 札の「スプライトと背景を見る / 隠す」            |
| `japanese-right-column-targets`      | スプライトと背景の一覧の包み（隠すと `hidden`）  |

## 関連ブロック

| opcode                         | ブロック（ja）      | 種類     | 説明                                         |
| ------------------------------ | ------------------- | -------- | -------------------------------------------- |
| `smalrubyConsole_print`        | `[TEXT] を表示する` | コマンド | コンソールに 1 行出す                        |
| `smalrubyConsole_input`        | `入力する`          | 値       | コンソールで答えを待ち、答えを返す           |
| `smalrubyConsole_inputInteger` | `整数を入力する`    | 値       | コンソールで答えを待ち、答えを整数にして返す |

- `入力する` は「聞いて待つ」の質問（文字なし）として尋ねる。「聞いて待つ」と同じ順番待ちに並び、
  答えは「答え」ブロックにも入る。`整数を入力する` も同じ（「答え」には打ったままの文字が入る）。
- `整数を入力する` は、Ruby の `to_i` と同じく、はじめの空白と符号のあとの数字だけを読む
  （`41.9` は 41、`41abc` は 41、`abc` は 0）。**全角の数字・符号・小数点・空白も半角として読む**
  （IME をつけたまま打った `４１` は 41。`ー` と `−` も `-` として読む）。生徒は IME をつけたまま
  数を打つことが多く、日本語モードは読むときに全角と半角の両方を受け付けるため
  （[`docs/dncl/policy.md`](../dncl/policy.md)）。`入力する` の答え（`【外部からの入力】`）は打ったままの文字で、変えない。

## 日本語・Ruby との対応

| 日本語                   | ブロック                       | Ruby                     |
| ------------------------ | ------------------------------ | ------------------------ |
| `表示する(x)`            | `(x) を表示する`               | `puts(@x)`       |
| `x = 【外部からの入力】` | `x を (入力する) にする`       | `@x = gets`      |
| `x = 【整数を入力】`     | `x を (整数を入力する) にする` | `@x = gets.to_i` |

- 前の作品の `((入力する) の切り捨て)` も `gets.to_i`（`【整数を入力】`）として書き出す。
  Ruby・日本語から変換し直すと `整数を入力する` になる。

- **コンソールの拡張機能が入った作品では、Ruby の `puts` / `gets` がコンソールのブロックになる**。入っていない作品では、
  `puts` は「1 秒言う」、`gets` は「聞いて待つ」と「答え」のまま。日本語タブで書いた作品には必ず拡張機能が入るので、
  新しい書き方を覚えなくてよい。`class X < Sprite` の書き出しは変わらない。
    - 「入っている」は、いまの画面に拡張機能が読み込まれていること（パレットに「コンソール」がある）。日本語タブを開くと読み込まれ、
      ページを開きなおすまで残る。ブロックを使わずに保存した作品には入らない。
    - `print` / `p` は、どちらの作品でも「1 秒言う」。
    - `puts(a, b)` は、値ごとに 1 行ずつ、`(…) を表示する` を並べる。
    - 入っている作品では、もとが `puts` / `gets` の「1 秒言う」「聞いて待つ」は `say(…, 1)` / `ask("")` と `answer` で書き出す
      （`puts` のままだと、次の変換でコンソールのブロックに変わってしまうため）。ルビータブを開いているときに拡張機能を足すと、
      書きかえていない Ruby はその場で書き出しなおす。書きかえた途中の Ruby はそのまま残り、その `puts` / `gets` はコンソールになる。
- **`console.puts` / `console.gets` は、どの作品でもコンソールのブロックになる**。日本語タブの中の変換はこの形を使う
  （拡張機能を読み込み終わる前でも「言う」にならないため）。日本語タブからルビータブへ移るときに `puts` / `gets` で書く。
  拡張機能がまだ入っていないときの書き出しも、この形にする。
- 判定は `src/lib/smalruby-console-loaded.js` の 1 か所。生成器・変換器・日本語の変換が同じ答えを使う。
- 補完には、拡張機能が入っているときだけ、`puts`（コンソールに表示する）と `gets`（コンソールで入力する）を出す
  （`puts`（言う）は出さない）。
- smalruby3 gem では、`puts` / `gets`（`console.puts` / `console.gets` も）はいつもターミナルの表示と入力になる
  （Ruby のファイルだけでは、拡張機能が入っているかが分からないため。[`docs/smalruby3-gem/extensions.md`](../smalruby3-gem/extensions.md) の「コンソール拡張」）。

## 主要ファイル

### scratch-vm

- `packages/scratch-vm/src/extensions/smalruby_console/index.js` — 拡張機能本体（`print` は
  ランタイムのイベント `SMALRUBY_CONSOLE_PRINT` を出す。`input` は `sensing_askandwait` で尋ねる）
- `packages/scratch-vm/src/extensions/smalruby_console/translations.json` — i18n
- `packages/scratch-vm/src/extensions/smalruby_console/console-icon.svg` / `console-icon-uri.js` — ブロックのアイコン
- `packages/scratch-vm/src/extension-support/smalruby-extensions.js` — 登録（`smalrubyConsole`）

### scratch-gui

- `packages/scratch-gui/src/lib/libraries/extensions/smalruby-console/` — 拡張機能ライブラリのエントリ
- `packages/scratch-gui/src/lib/ruby-generator/smalruby-console.js` — ブロック → Ruby
- `packages/scratch-gui/src/lib/ruby-to-blocks-converter/smalruby-console.js` — Ruby → ブロック
- `packages/scratch-gui/src/lib/smalruby-console-loaded.js` — 作品にコンソールの拡張機能が入っているか（`puts` / `gets` の意味を決める）
- `packages/scratch-gui/src/containers/ruby-tab/use-console-ruby-refresh.js` — ルビータブを開いたまま拡張機能を足したときに、Ruby を書き出しなおす
- `packages/scratch-gui/src/containers/ruby-tab/smalruby-console-snippets.json` — `puts` / `gets` の補完
- `packages/scratch-gui/src/components/smalruby-console/smalruby-console.jsx` — コンソール（ステージに重ねる。
  VM の `SMALRUBY_CONSOLE_PRINT` と `PROJECT_START` を聞いて行を足す・消す）
- `packages/scratch-gui/src/components/smalruby-console/smalruby-console-button.jsx` — ステージの上のボタン
- `packages/scratch-gui/src/components/smalruby-console/smalruby-console-slot.jsx` — 右の列のコンソールの
  置き場（コンソールはステージの子のまま、質問と答えをステージから受け、portal でここに描く）
- `packages/scratch-gui/src/components/japanese-right-column/japanese-right-column.jsx` — コンソールを出しているとき（と日本語タブ）の右の列
  （置き場・スプライトと背景の一覧の出し入れ・下の札）
- `packages/scratch-gui/src/lib/use-strip-link-focus.js` — 下の札のリンクをキーボードで押して札が消えたとき、`>_`（甲子園の札は練習ゲームのボタン）へフォーカスを移す。
  全画面のコンソールを閉じたとき（［ステージにもどる］・`>_`）も使う
- `packages/scratch-gui/src/reducers/smalruby-console.js` — 表示するか・行（警告の行は `key` ごとに 1 行にまとめて回数を数える）・隠しているあいだの行の数
- `packages/scratch-gui/src/lib/smalruby-console.js` — ほかの画面（日本語タブ）から表示する口
- `packages/scratch-gui/src/components/mobile-gui/use-console-play-view.js` — スマホで、表示・入力のときに再生の画面へ移す
- upstream のファイル（マーカー付き）: `src/components/stage/stage.jsx`・`src/containers/stage.jsx`・
  `src/components/stage-header/stage-header.jsx`・`src/components/stage/stage.css`・
  `src/components/gui/gui.jsx`（`docs/maintenance/smalruby-markers-gui.md`）

### smalruby3 gem

- `ruby/smalruby3/lib/smalruby3/extension/console.rb` — ターミナルの表示と入力

### infra

なし。

## 設定・データ永続化

なし。表示した行・コンソールを表示しているかは作品に保存しない（Redux だけに持つ）。

## テスト

- VM: `packages/scratch-vm/test/unit/extension_smalruby_console.js`
- ブロック ⇔ Ruby: `packages/scratch-gui/test/unit/lib/ruby-roundtrip/extension-smalruby-console-table.test.js`
- 日本語 ⇔ `puts` / `gets`: `packages/scratch-gui/test/unit/lib/dncl/dncl-bare-console.test.js`
- gem: `ruby/smalruby3/test/console_test.rb`
- 画面: `packages/scratch-gui/test/unit/components/smalruby-console.test.jsx`、
  `packages/scratch-gui/test/unit/components/japanese-right-column.test.jsx`、
  `packages/scratch-gui/test/unit/reducers/smalruby-console-reducer.test.js`、
  `packages/scratch-gui/test/integration/dncl-mode-validation.test.js`（右の列）

## 関連ドキュメント

- [`docs/dncl/design.md`](../dncl/design.md) — 日本語モードの基本設計（5 章: 拡張機能）
- [`docs/dncl/README.md`](../dncl/README.md) — 日本語モード
