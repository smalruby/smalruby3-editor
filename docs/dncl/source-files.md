# 日本語モード — 主要ファイル（scratch-gui）

> 全体は [`README.md`](README.md)。

変換・Monaco Editor の言語定義・画面と状態のファイル。

## DNCL ↔ Ruby トランスパイラ

`packages/scratch-gui/src/lib/dncl/`:

| ファイル | 役割 |
|---|---|
| `dncl-to-ruby.js` | 日本語 → Ruby 変換のエントリポイント（`dnclToRuby`）。ja-notation（[`convert.md`](convert.md) の「日本語 → Ruby の変換（ja-notation）」）で読んで Ruby と行の対応を作り、誤りを `ja-notation-errors.js` で日本語モードの文言にする |
| `ja-notation-table.js` | ja-notation に渡すスモウルビーの表（`表示する` → `console.puts`、大文字の名前 → `@_var_X_` / `@_array_X_`、入力 → `console.gets` など。`console` はコンソールの拡張機能のブロック）と、その逆向きの表（`SMALRUBY_RUBY_TO_JA`: `console.puts` → `表示する`、`.to_i` → `整数` など、`@_array_X_` → `X`、`console.gets` の代入 → 入力。「言う」の `say` / `puts` / `p` / `print` と「聞いて待つ」の `ask` / `answer` は持たない）。組み込み関数の一覧 `DNCL_BUILTIN_NAMES`（生成AI に相談の質問文の命令の例にも使う） |
| `ja-notation-errors.js` | **ja-notation の誤りを、日本語モードで見せる文言にする対応表**（日本語 → Ruby の `jaNotationErrors`、Ruby → 日本語の `rubyErrorWords`）。[`errors.md`](errors.md) の「誤りの文言」 |
| `dncl-indent.js` | **字下げの幅の数え方**（`indentWidth`: タブは 4 桁・全角空白は 2 桁、`indentOffset`: ある幅の位置の字下げの文字）。読むモードが使う（ja-notation の読み方も同じ数え方） |
| `dncl-problem-form.js` | **読むモードの配置**（`layoutProblemForm`: 行ごとの行番号 `(01)` と罫線の位置・種類、`problemFormText`: 行番号と罫線を文字で付けた形）。エディタの描画（`dncl-problem-form-view.js`）と「行番号と罫線つきでコピー」が使う |
| `dncl-line-number.js` | **行番号と本文の間の区切り**（`lineNumberSeparator`）。行番号の後ろの空白のうち、どこまでが区切りでどこからが字下げかを決める。`dncl-paste-tidy.js` が使う |
| `dncl-paste-tidy.js` | **貼り付け時の整形**（日本語モードのエディタに貼り付けた行番号付きのテキストの行番号を消し、行頭の罫線を字下げに、`//` コメントを `#` に直す。[`paste.md`](paste.md) の「貼り付け時の整形」）と、`//` のある行の変換エラーに「`//` はコメントではない」と添える `withDoubleSlashHint` |
| `dncl-nil-placement.js` | **`不定` を書ける場所の確かめ**（`misplacedNils`）。ブロックにできるのは `==` / `!=` の片側と `不定 を返す` だけなので、ほかの場所の `不定`（`x = 不定`、`表示する(不定)`）に、その位置で書ける場所を言う誤り（id `nilPlacement`）を出す。`dnclToRuby` が使う。Ruby → 日本語（`rubyToDncl`）も同じ規則で、ほかの場所の Ruby の `nil`（`@a = nil`）に Ruby の行で誤りを出す（`misplacedRubyNils`）。[甲子園の「まだ見ていない座標（不定）」](koshien.md) |
| `dncl-block-check.js` | **ブロックにできない日本語の確かめ**（`japaneseBlockErrors`）。日本語 → Ruby → ブロックを試しに変換し（ブロックは作品に入れない）、変換器のエラーを日本語の行に移す。文字列と数のリテラルの `+`（`joinsStringAndNumber`）には id `stringPlusNumber` を付ける（`withStringPlusNumberIds`。コードタブへ行くときの変換のエラーにも使う）。[`errors.md`](errors.md) の「ブロックにできない日本語」 |
| `dncl-string-arithmetic-hint.js` | **文字列と `-` `*` `/` の警告**（`stringArithmeticRows`）。文字列を `+` でつないだ後の `-` や、文字列に `-` `*` `/` を使う行を見つける。`ruby-tab.jsx` が警告マーカー（`gui.rubyTab.dnclStringArithmeticHint`）にして、数の計算をかっこで囲むよう表示する。[`notation.md`](notation.md) の「文字列と数の計算」 |
| `dncl-array-index-hint.js` | **範囲外の添字の警告**（`findArrayIndexHints`）。1 から始まる添字で書いたときのように配列の範囲外を読む `X[i]` / `X[3]` を見つける。ja-notation の `parse` で読んだ構文木を見る（読めないプログラムには出さない）。`ruby-tab.jsx` が警告マーカー（`gui.rubyTab.dnclArrayIndexHint`）にして、添字が 0 から始まることと直し方を表示する。[`notation.md`](notation.md) の「配列の添字は 0 から」 |
| `dncl-paste-report.js` | **読めなかった貼り付けの報告**の判定と説明文（貼り付けた行の誤り `errorsInPaste`・授業中か `isInClass`・帯かリンクか `pasteReportMode`・ブラウザの短い名前 `browserLabel`・説明文 `pasteReportDescription`）。[`paste.md`](paste.md) の「読めなかった貼り付けの報告」。帯は `src/containers/dncl-paste-report.jsx` と `src/components/dncl-paste-report/` |
| `dncl-index-note.js` | **貼り付けたテキストの「添字は 1 から始まる」の注釈を見つける**（`hasOneBasedIndexNote`）。コメントだけを見る。[`paste.md`](paste.md) の「貼り付け時の添字の設定」 |
| `dncl-draft.js` | **誤りのある日本語の置き場**（`keepJapaneseDraft` / `japaneseDraftFor` / `dropJapaneseDraft`）。PC とスマホの画面が切りかわって日本語タブが作り直されても、ブロックに無い誤りのある日本語を出し直すために、タブの外に残す |
| `dncl-ruby-block-errors.js` | Ruby がブロックにできず日本語タブを開けないときに出す誤り（`rubyTabBlockErrors`。コードタブの段の文は `firstErrorText`）。変換器の理由の文を使い、無いときだけ決まった文にする |
| `dncl-script-order.js` | ブロックから日本語にするときの**スクリプトの並び**（`rubyInScriptOrder`）。ルビータブの Ruby は関数の定義を先に出すが、日本語タブには書いた順（スクリプトの並び）のまま、スクリプトの間に空の行を入れない Ruby（`RubyGenerator.targetToCode` の `keepScriptOrder`）を作って日本語にする。[`blocks.md`](blocks.md) の「ブロックを通ったときの並び」 |
| `dncl-settings.js` | **設定のパターン**（`dnclSettingsPatternId` / `dnclSettingsSentences` / `dnclWithSettingsPattern` / `dnclWithIndexFromOne`）。冒頭の説明文からいまのパターンを読み、パターンが先頭に書く文を出し（「問題の約束」のポップアップで見せる）、パターンの説明文を書いてプログラムをその設定で表し直す（Ruby を通るので意味は変わらない）。[`settings.md`](settings.md) の「設定（冒頭の説明文）」 |
| `dncl-keywords.js` | DNCL キーワード定義（`もし`, `ならば`, `を繰り返す` など）|
| `dncl-validator.js` | 日本語モードに無いことばの判定（`findUnsupportedCommands` / `isPostTestLoopLine`）と、その文言・id。ja-notation が読めない行の言いかえ（`ja-notation-errors.js`）が使う。文言と id は Ruby → 日本語の誤りにも使う |
| `dncl-source-map.js` | DNCL 行 ↔ Ruby 行のマッピング（エラー位置表示用。詳細は[`errors.md`](errors.md) の「エラー行の対応（ソースマップ）」）|
| `dncl-block-filter.js` | DNCL モードで使えるブロックのフィルタ |
| `dncl-variables-category.js` | 日本語モードの「変数」のカテゴリ（`getDnclVariablesCategory`）。ステージの変数・リストを出さず、スプライトの変数・リストだけにする（[`blocks.md`](blocks.md) の「関連ブロック」） |
| `dncl-mathop-menu.js` | 日本語モードのあいだ、「数学の関数」のメニューを日本語にある選択（絶対値・切り下げ・切り上げ・平方根）に絞る |
| `dncl-variable-menu.js` | 日本語モードでスプライトを編集しているあいだ、ブロックの変数・リストの選択（▼・甲子園のブロックの▼・値のブロックの右クリック）からステージの変数・リストを外す（[`blocks.md`](blocks.md) の「関連ブロック」） |
| `paren-utils.js` | 括弧と名前の文字の判定（`findMatchingClose` / `skipString` / `isNameChar` / `isWholeWordAt`、名前の正規表現の `NAME_PATTERN` / `NAME_CHAR_PATTERN`）。名前の文字は ja-notation の判定をそのまま使う（[`convert.md`](convert.md) の「名前に使える文字」）。`dncl-validator.js`・`dncl-paste-tidy.js`・`dncl-index-note.js` と文字列の計算の警告が使う |
| `dncl-trailing-comment.js` | **行末の `# コメント` の切り分け**（`splitTrailingComment` / `codeOfLine`）。日本語の行の判定（貼り付けの整形、文字列の計算の警告、読めない行の言いかえ）が、行末のコメントを外してから行を見る。文字列（`"..."` / `'...'` / `「...」`）の中の `#` はコメントにしない |
| `ruby-to-dncl.js` | Ruby → 日本語変換のエントリポイント（`rubyToDncl`）。prism で解析し、ja-notation（[`convert.md`](convert.md) の「Ruby → 日本語の変換」）で読んで標準の形で書き、誤りを `ja-notation-errors.js` で日本語モードの文言にする。prism を先に読みこんでおく（`loadPrism()`） |

## Monaco Editor 言語定義

- `packages/scratch-gui/src/containers/ruby-tab/dncl-mode.js` — Monaco の DNCL 言語定義（トークナイザ、シンタックスハイライト）
- `packages/scratch-gui/src/lib/dncl/dncl-snippets.js` — DNCL コード補完スニペットのデータ（`DNCL_SNIPPETS`）。ブロックは標準の形（`もし 条件 ならば:` / `〜の間繰り返す:` / `関数 名前(引数):` と字下げ 4 つ。閉じのことばの行は入れない）で入れる。エディタの補完と命令一覧の両方が使うので `src/lib` に置く
- `packages/scratch-gui/src/containers/ruby-tab/dncl-snippets.js` — Monaco の補完の部品（`DnclSnippetsCompleter`）。データは `src/lib/dncl/dncl-snippets.js` から読む（`src/lib` から `src/containers` へは import しない）
- `packages/scratch-gui/src/lib/command-list/command-list.js` — 命令一覧の言語に依らない部品（純粋関数）。カテゴリと色（ブロックのパレットと同じ）・絞り込み（名前・書く形・ひらがなの読み。カテゴリ名では探さない）・入れ方（値はカーソルの位置、文は前が空白ならその位置（字下げの途中なら行の字下げの位置）・文字があれば行の終わりで改行して正しい字下げ）・次の `□` を探す。言語は `defineCommandLanguage` で命令の表と字下げの決まりを渡す（ルビーの表を足せる口）
- `packages/scratch-gui/src/lib/command-list/command-list-view.js` — 命令一覧の開け閉めの記憶（`smalruby:commandListOpen`）・引き出しにするか（`isCommandListOverlay`）・行に見せる書く形（`commandShownLines`）
- `packages/scratch-gui/src/components/command-list/command-list.jsx` — 命令一覧の画面（言語に依らない。命令の表を渡せばルビータブでも使える）
- `packages/scratch-gui/src/containers/ruby-tab/command-list-monaco.js` — 選んだ命令を Monaco に入れる・Tab で次の `□` へ（空欄の `□` があるあいだだけの文脈キー `smalrubyCommandListBlank`。どの `□` が空欄かは言語が渡す。日本語タブは `findBlanks`）
- `packages/scratch-gui/src/lib/command-list/ja-commands.js` — 日本語タブの命令の表。ブロックと組み込み関数の書く形は `src/lib/dncl/dncl-snippets.js` から作り（二重に持たない）、カテゴリ・値か文か・ひらがなの読みを足す。論理は標準の形の `and` / `or` / `not` で入れる
- `packages/scratch-gui/src/containers/ruby-tab/dncl-auto-outdent.js` — 書くときの字下げの戻し（`そうでなければ` / `そうでなくもし` を対応する `もし` の深さへ、終わりの行を閉じるブロックの深さへ。`outdentIndent` / `createDnclAutoOutdent`）
- `packages/scratch-gui/src/containers/ruby-tab/dncl-green-flag.js` — 日本語タブのあいだ、緑の旗でも日本語のプログラムを動かす判断と、動かすスクリプトの選び方（関数の定義を除く。緑の旗では、ハットのスクリプトと動いているものも除く。`shouldRunJapaneseOnGreenFlag` / `japaneseScriptsToRun` / `japaneseScriptsToStart`）
- `packages/scratch-gui/src/containers/ruby-tab/dncl-run-in-order.js` — 日本語のプログラムのスクリプトを、書いた順に 1 つずつ動かす（前のスレッドが終わってから次を始める。止めると残りを始めない。`runScriptsInOrder` / `isScriptRunning`）。ツールバーの停止（入力の待ちも消す）は `stopFromToolbar`
- `packages/scratch-gui/src/containers/ruby-tab/dncl-problem-form-view.js` — 読むモードを Monaco に描く（罫線のデコレーション、行番号 `(01)` の `lineNumbers`、読むモードと書くモードの切りかえ `createProblemFormView`: フォーカス・クリック・入力・5 秒の待ち・貼り付け・`showReadMode` / `toggle`）
- `packages/scratch-gui/src/containers/ruby-tab/auto-correct-apply.js` — 自動置換した文を、書きかえがモデルのすべての受け手に届いてから入れる（`applyAutoCorrection`。受け手の中から入れると、エディタのワーカーが例外を出すため）。ルビータブも同じ
- `packages/scratch-gui/src/containers/ruby-tab/dncl-index-setting.js` — 貼り付け時の添字の設定の確認（共通の確認のモーダル・`askConfirm`）と、冒頭への説明文の書きこみ（1 回の Undo。違うところだけを書きかえる `replaceEditorText`。「問題の約束」のポップアップも使う）（`offerDnclIndexSetting`）
- `packages/scratch-gui/src/components/ruby-toolbar/ruby-toolbar.jsx` — 日本語タブのツールバー（[`tab.md`](tab.md) の「日本語タブのツールバーとメニュー」）
- `packages/scratch-gui/src/components/problem-settings-modal/` — 「問題の約束」のポップアップ（`problem-settings-modal.jsx`）と、ツールバーのいまの約束と「変える」（`problem-settings-band-item.jsx`。ツールバーが欄に入りきらないときは、緑の帯に文字だけで出す）。[`settings.md`](settings.md) の「設定（冒頭の説明文）」
- `packages/scratch-gui/src/components/ruby-toolbar/toolbar-fit.js` — 日本語タブのツールバーが欄に入りきるかを決める（`nextFitLevel`）。入りきらないときは「問題の約束」を緑の帯と `⋯` メニューへ移し、それでも入りきらないときは「行番号と罫線」のスイッチも `⋯` メニューへ移す。余白を半分にしても入りきらないときは「自動置換」のスイッチも移す（段の数は `maxFitLevel`）（ルビーのタブも、真ん中のスプライト切替を外し、「自動置換」のスイッチを `⋯` メニューへ移すのに同じしくみを使う。`docs/ruby-editor/README.md`）
- `packages/scratch-gui/src/lib/dncl/dncl-download.js` — 「日本語のプログラムを保存（.txt）」のファイル名（`dnclTextFilename`）と中身（`dnclTextBlob`。UTF-8 のテキスト）

## UI / 状態管理

- `packages/scratch-gui/src/components/gui/gui.jsx` / `src/containers/gui.jsx` — 日本語タブ（`gui-tab-japanese`）。ルビータブのパネルを共有し、日本語タブのパネルは空で隠す。出すかは `src/lib/lessons/japanese-tab-offered.js` で決め、日本語を使わないレッスンでは押せない（upstream ファイル、Smalruby マーカー付き）
- `packages/scratch-gui/src/components/gui/language-tabs.css` / `icon--japanese.svg` — タブの言葉の色（ルビーは赤・日本語は緑）と日本語タブのアイコン（アイコンはほかのタブと同じ紫 `#855CD6`。緑は言葉の色だけに使う）
- `packages/scratch-gui/src/reducers/editor-tab.js` — `JAPANESE_TAB_INDEX`（4）と `isTextTabIndex`（ルビータブか日本語タブか）
- `packages/scratch-gui/src/components/ruby-toolbar/ruby-toolbar.jsx` — ルビータブのふりがな・Ruby の切替（日本語タブでは出さない）
- `packages/scratch-gui/src/containers/ruby-tab.jsx` — タブに合わせてエディタの言葉を切りかえる（`switchLanguage` / `enterJapaneseTab` / `leaveJapaneseTab`。日本語にできなければルビータブへ。コードタブから来たときはコードタブへ戻し、日本語にできないブロックを段で示す。ブロックにできない日本語はルビータブへ移さない）、緑の帯（`ruby-tab-language-band`）、外部からの終了要求
- `packages/scratch-gui/src/containers/ruby-tab/editor-themes.js` — 日本語タブの紙の色の Monaco テーマ（色は `constants.js` の `JAPANESE_PAPER_COLOR` = トークン `$color-japanese-paper`）
- `packages/scratch-gui/src/components/mobile-side-rail/mobile-side-rail.jsx` — スマホのサイドレールの「日本語」
- `packages/scratch-gui/src/reducers/dncl-mode.js` — 日本語で書いているかの Redux state（`dnclMode` + `exitDnclModeExternallyRequested` シグナル）と、始めの値（`getInitialDnclMode`）、コードタブで示す日本語にできないブロック（`codeTabProblems`）
- `packages/scratch-gui/src/lib/dncl/dncl-project-mark.js` / `src/containers/dncl-project-mode-sync.jsx` — 日本語モードで作った作品の印（[`settings.md`](settings.md) の「作品の印」）。印を読み書きする純粋関数と、印を日本語で書いているかに合わせて書き、印のある作品を開いたら日本語のタブへ移すコンテナ（`gui.jsx` に Smalruby マーカー付きで置く）
- `packages/scratch-gui/src/lib/locale-utils.js` — `isJapaneseLocale`（日本語タブを出すかは `src/lib/lessons/japanese-tab-offered.js`）
- `packages/scratch-gui/src/lib/dncl/dncl-japanese-visit.js` — 日本語タブを開いてから何かしたか（書きかえ・実行）の記録と、離れるときに日本語モードを抜けるかの判定
- `packages/scratch-gui/src/lib/dncl/dncl-palette-restore.js` — 日本語タブを開く前のパレットの場所（カテゴリと、その中のスクロール）を覚えて戻す計算（`containers/blocks.jsx` が使う）
- `packages/scratch-gui/src/components/dncl-mode-notice/` — コードタブの「日本語タブで書いています：ブロックが制限されています」通知バナーと、「すべてのブロックを使う」の確認の吹き出し（下に日本語にできないブロックの段を続ける）
- `packages/scratch-gui/src/components/dncl-code-tab-problem/` / `src/containers/dncl-code-tab-problem.jsx` — 日本語にできないブロックの段（見出し・文・「次へ」）と、ブロックへ動かして光らせること・ブロックを消したら段を消すこと
- `packages/scratch-gui/src/lib/dncl/dncl-code-tab-problems.js` — Ruby の誤りの行からスクリプトとブロックを探す・文言を選ぶ純粋関数（`scriptLines` / `codeTabProblems` / `findCulprit` / `problemWords`）
- `packages/scratch-gui/src/components/gui/gui.jsx` / `src/containers/gui.jsx` — DnclModeNotice の配置と `onRequestExitDnclMode` の Redux 配線（upstream ファイル、Smalruby マーカー付き）
- `packages/scratch-gui/src/containers/blocks.jsx` — DNCL モードのブロックフィルタ適用と即時再レンダリング（upstream ファイル、Smalruby マーカー付き）
