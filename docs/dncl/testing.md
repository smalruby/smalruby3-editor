# 日本語モード — テスト

> 全体は [`README.md`](README.md)。

日本語モードのテスト。

## テスト

- ライブラリ（`packages/ja-notation/`）: `npm run test:unit --workspace=packages/ja-notation`（`node --test`。CI では `unit-test-ja-notation` のジョブで流れる）。テストのデータは言語に依らない JSON（`packages/ja-notation/test/data/`）で、のちの Ruby の実装も同じデータを流す
- 変換の作り直し（`ja-notation`）のための安全網:
  - `test/unit/lib/ruby-roundtrip/japanese-table.test.js` — 日本語 ⇔ Ruby ⇔ ブロックの表（表のテストの日本語の列。[`bridging-patterns.md`](../ruby-editor/bridging-patterns.md) の「表のテスト」）
  - `test/unit/lib/ja-notation/golden.test.js` — 日本語のプログラムのコーパスについて、`dnclToRuby` / `rubyToDncl` の出力（Ruby・日本語・ブロック・誤りの文と行）がゴールデンと同じこと。データと集め方は `packages/scratch-gui/test/fixtures/ja-notation/README.md`
- 単体テスト: `packages/scratch-gui/test/unit/lib/dncl/`
  - `dncl-v2-example.test.js` — 非公式の例題集の形のプログラムの end-to-end 変換テスト
  - `dncl-v2-ictl-samples.test.js` — 共通テスト例題で使われる記法（`もし(`・`(00-1)`・全角コロン・継続行・`//` が常に整数除算であること・入力形式・インデントだけのブロック）と、例題プログラムが prism で構文エラーにならないことの検証
  - `dncl-v2-indent-only-blocks.test.js` — 字下げだけで書いたブロック（字下げの幅・全角空白・タブ・入れ子・`そうでなければ`・空行・行末コメント・日本語の関数名・行番号付き・桁をそろえた行番号）の Ruby の字下げと終了行、エラーの列が書いた DNCL の位置を指すこと、変換した Ruby がブロックに変換できること
  - `dncl-problem-form.test.js` — 読むモードの行番号と罫線（ブロックの最後の L 字・入れ子・if/else は最後の枝だけ L 字・DNCL 風の閉じの行・中身の無い if・続けて並ぶブロック・2 空白の字下げ・空行・字下げの無いコメント・CRLF・タブ）、行番号の桁、文字で付けた形、それを貼り付けると同じ Ruby になること（DNCL 風の形も）
  - `dncl-indent.test.js` — 字下げの幅の数え方
  - `dncl-line-number.test.js` — 行番号と本文の間の区切りの決め方（1 空白・幅の違う行番号・桁をそろえた行番号・全部の行が字下げされている場合）
  - `dncl-array-index-hint.test.js` — 範囲外の添字の警告（1 から数えたループ・数の添字・0 から数えたループは警告しない・二度代入した配列・要素を追加/削除する配列・関数の引数と同じ名前は推測しない）
  - `dncl-string-arithmetic-hint.test.js` — 文字列と `-` `*` `/` の警告（`+` でつないだ後の `-`・文字列の隣の `*` `/`・かっこの中・`,` や比較の後・符号・添字・文字列やコメントの中は警告しない）
  - `dncl-paste-tidy.test.js` — 貼り付け時の整形（行番号の削除と字下げの保持・`//` コメント → `#`・整数除算と文字列の `//` は不変）
  - `dncl-index-note.test.js` — 貼り付けたテキストの「添字は 1 から始まる」の注釈の検出と表記の揺れ
  - `dncl-settings.test.js` — 設定のパターン（いまのパターンの判定・パターンでの表し直し・Ruby にできないときは冒頭の文だけ・貼り付けの設定）、`dncl-settings-project.test.js` — 設定が作品の保存と開き直しで残ること
  - `dncl-bare-console.test.js` — コンソールの拡張機能が入った作品の `puts` / `gets` ⇔ 日本語と、実行のあとにエディタの文を置き直さないこと
  - `dncl-display-multi-arg.test.js` — `表示する` 多引数 / `puts(... + ...)` round-trip
  - `dncl-to-ruby.test.js` — DNCL → Ruby 変換ユニットテスト
  - `dncl-japanese-quotes-in-string.test.js` — `"..."` / `'...'` の中の `「」` はそのまま残し、`「...」` の文字列だけを `"..."` に直すこと（round-trip を含む）
  - `dncl-validator.test.js` — 閉じ忘れ・閉じすぎを DNCL のことばで言うこと（ブロックの種類ごとの閉じのことば・閉じ忘れた内側の行・`end` が合うときはエラーにしない・標準の形の `⎿` / インデントの形）と、文字列の中の `#` の後の `@` / `$`
  - `ruby-to-dncl.test.js` — Ruby → 日本語（標準の形）の単体テスト
  - `dncl-ruby-block-errors.test.js` — ステージにある変数・リスト（甲子園の結果のリストも）を `@` で書いたとき、スコープの理由の文がその行に出ること、もとの変数を消すと誤りが無くなること、理由の文が無いときだけ決まった文になること
  - `dncl-ruled-line-spaces.test.js` — `｜` の後ろの空白が `もし` と 1 つ違う `そうでなければ:` / `そうでなくもし … ならば:` が、その行の誤りになること（空白をそろえた形・読むモードの形は `while` の中の `if/else` になる）
  - `dncl-block-errors-standard-form.test.js` — 標準の形で書いたブロックの閉じ忘れが字下げのことばで出ること（`ならば:` / `繰り返す:` / `関数 〜(…):`・全角の `：`・行末コメント・行番号・浅く書いた `そうでなければ:`）と、DNCL 風の形では閉じのことばのままであること
  - `dncl-standard-form.test.js` — 書き出しの標準の形（字下げと `:`・`and` / `or` / `not`・`％`・`を返す`・終端の行を残す場合）と、DNCL 風の形も読むこと
  - `dncl-loop-jump.test.js` — 繰り返しの中の `break` / `next`（後置の `if` / `unless` 付き・1 行だけ・`redo` / `retry`）がその行のエラーで止まり、`@break` のような Ruby にならないこと。同じ名前の変数は往復できること
  - `dncl-no-ja-form.test.js` — 日本語に無い書き方（`case` / `when`・ハッシュ・シンボル・後置の `unless` / `if`・三項演算子）が Ruby → 日本語でその場所の誤り（`unsupportedNotation`）になり、日本語モードにある Ruby は誤りにならないこと
  - `dncl-stage-variable.test.js` — ステージの変数・リスト（`$a`）が Ruby → 日本語でその名前の位置の誤り（`stageVariable`）になり、スプライトの変数（`@a`）は日本語になること
  - `dncl-variables-category.test.js` — 日本語モードの「変数」のカテゴリにスプライトの変数・リストだけが出て、ステージを編集しているときは何も出ないこと（「変数を作る」の既定は `test/unit/containers/prompt-default-scope.test.jsx`）
  - `dncl-variable-menu.test.js` — 日本語モードの変数・リストの▼（甲子園のブロックも）と右クリックのメニューにステージの変数・リストが出ないこと、いま選んでいるものとメッセージは残ること、ステージを編集しているときは絞らないこと
  - `dncl-long-program.test.js` — 項が数千ある式・数千重ねたかっこ・深いブロックが日本語 → Ruby で変換でき、1000 項の Ruby が日本語になること（ライブラリの `packages/ja-notation/test/deep.test.js` も）
  - `dncl-unsupported-command.test.js` — 日本語モードに無い命令（引数あり・なし・変数と同じ名前・式や条件の中・`xxx do` と `|x|`）がその行のエラーで止まり、定義した関数の呼び出しや組み込み関数は往復できること（DNCL → Ruby と Ruby → DNCL の両方）
  - `dncl-do-block.test.js` — 日本語にしない `xxx do ... end` が `を実行する` で閉じ、外側の `〜の間` / `もし` / `関数` の閉じのことばがずれないこと（入れ子・`until x do`・後判定の中・文字列やコメントの中の `do`）
  - `dncl-roundtrip.test.js` — DNCL ↔ Ruby round-trip 安定性
  - `dncl-script-order.test.js` — ブロックを通っても書いた順に戻ること（関数をプログラムの後ろに定義した形・先に定義した形）と、ルビータブの Ruby は関数の定義を先に出すこと
  - `dncl-display-sync.test.js` — ターゲットが変わって Ruby が空ならエディタを空にすること、ブロックを全部消したら空にすること、設定・コメントだけの日本語と誤りのある日本語は空の Ruby で消さないこと、打った日本語の Ruby を外からの変更とまちがえないこと
- エディタ側の単体テスト: `packages/scratch-gui/test/unit/containers/ruby-tab/dncl-index-setting.test.js`（注釈なし・設定済みでは聞かない・「いいえ」で何も変えない・「はい」で冒頭に 1 回の編集、違うところだけの書きかえ）、`test/unit/components/problem-settings-modal.test.jsx`（「問題の約束」のポップアップ: はじめに選ばれるカード・先頭に入る文・決定で選んだパターン・キャンセルで変えない・「そのほか」では決定できない。ツールバーのいまの約束と「変える」。`ruby-toolbar-japanese-tab.test.jsx` も、日本語タブのツールバーに出ること）、`dncl-problem-form-view.test.js`（罫線のデコレーションの位置・タブの字下げ・空の行の縦線・行番号の桁と欄の幅・読むモードと書くモードの切りかえ: フォーカス・クリック・入力・5 秒の待ち・貼り付け・ボタン・日本語モードの出入り）、`test/unit/components/ruby-toolbar-auto-correct-switch.test.jsx`（自動置換のスイッチ: 両方のタブで `role="switch"`・`aria-checked`・押すと切りかわる）、`test/unit/components/ruby-toolbar-rules-switch.test.jsx`（日本語タブにスプライトを選ぶ部品が無い・スイッチは日本語タブだけ・`role="switch"` と `aria-checked`・フォーカスを動かさない・その他メニューの項目と並び・.txt の保存）、`test/unit/lib/dncl/dncl-download.test.js`（.txt のファイル名と UTF-8）。`marker-navigation.test.js`（誤りの表示を閉じるときにフォーカスを動かさない）。統合テスト `test/integration/dncl-problem-form.test.js`（スイッチ・入力・5 秒の待ち・クリック・貼り付け・緑の旗での切りかえ、読み込み直した直後の 1 回目の実行ボタン、Ruby に戻すと行番号と空白の点が戻ること）
- 補完と色分けの単体テスト: `packages/scratch-gui/test/unit/lib/dncl/dncl-snippets.test.js`（スニペットが標準の形（`:` と字下げ 4 つ・閉じのことばの行なし・`繰り返す:`）で、場所を埋めて入れたものがそのまま Ruby とブロックになり、Ruby から同じ日本語に戻ること）、`packages/scratch-gui/test/unit/containers/ruby-tab/dncl-mode.test.js`（開始の行の後の字下げ・`and` / `or` / `not`・`繰り返す` の付いたことば・`を返す`・全角の `％` の色分け）
- Round-trip テスト (左結合演算子の括弧除去): `packages/scratch-gui/test/unit/lib/ruby-roundtrip-puts-concat.test.js`
- ブロック制限 UX の単体テスト:
  - `packages/scratch-gui/test/unit/reducers/dncl-mode-reducer.test.js` — `exitDnclModeExternallyRequested` シグナル
  - `packages/scratch-gui/test/unit/components/extension-button-dncl.test.jsx` — 日本語で書いているあいだも拡張機能ボタンが確認なしでライブラリを開くこと
  - `packages/scratch-gui/test/unit/components/dncl-mode-notice.test.jsx` — 通知バナー
  - `packages/scratch-gui/test/unit/lib/dncl/dncl-code-tab-problems.test.js` / `dncl-value-block-alone.test.js` — 日本語にできないブロックの見分けと文言、単体の値のブロックの表
  - `packages/scratch-gui/test/unit/components/dncl-code-tab-problem.test.jsx` / `test/unit/containers/dncl-code-tab-problem.test.jsx` — 段の文言・「次へ」・ブロックへ動かして光らせる・消したブロックの段を消す
- 結合テスト: `packages/scratch-gui/test/integration/dncl-mode-validation.test.js`（DNCL バリデーション + 通知バナーと確認の吹き出しのフロー + コードタブから単体の「入力する」で日本語タブを開くとコードタブに留まり段が出ること）、`dncl-code-tab-script-order.test.js`（コードタブを通ったときの並びと、ルビータブに移らないこと）、`dncl-leave-untouched.test.js`（日本語タブを開いて何もせずにコード・ルビーのタブへ戻ると、ふつうのモードとパレットの場所に戻り、コンソールが隠れること。ルビータブで書きかえてから開いたときも同じこと。ルビータブの元に戻すで日本語の文に戻らないこと。書きかえた・実行したあとは日本語のまま）
- 結合テスト: `packages/scratch-gui/test/integration/dncl-empty-target.test.js`（プログラムの無いステージを選ぶとエディタが空になり、そこに書いたものがステージだけに入ること）
