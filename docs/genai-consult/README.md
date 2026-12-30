# 生成AI への相談

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能
> ブロックで作品を作っている生徒が、学校で使っている生成AI（Gemini / ChatGPT など）に相談するのを手伝う。

## 概要

スクリプトエリアの左下（ブロックパレットの右）に **丸い顔と「AI に相談」の吹き出し** が出る。生徒は顔か
吹き出しを押して（または手が止まったときの声かけから）次の順に進む。

1. **困りごと** — 「どんなことで困っている？」の 1 行と 5 種類のボタン。種類を選ぶと、書き出しの例が
   入った入力欄が開く。自分のことばで書く（必須。書き出しの例のままでは進めない）
2. **コピーして相談** — 作品全体のブロックを Ruby にした相談文ができる。やることは
   「コピーして Gemini を開く → Gemini の入力らんに貼りつけて送る → 答えが来たら次へ」のチェックリストで
   見せる（スモウルビーには生成AI のタブが見えないので、チェックが付くのはコピーだけ）。
   相談文の本文はふだんは畳んで文字数だけを出し、［中身を見る・直す］で開いて書き足せる
   （コピーできなかったときは、手でコピーできるように開く）。
   ［コピーして Gemini を開く］（ボタンの名前に相談先が入る）でクリップボードにコピーし、クラスで決めた
   生成AI を別タブで開く。生成AI を開くのは最初の 1 回だけで、2 回目からはコピーだけして
   「生成AI のタブにもどって貼りつけてね」と出す（タブを閉じてしまったときのために
   ［Gemini をもう一度開く］も出す）。Gemini や ChatGPT は Cross-Origin-Opener-Policy でスモウルビーの
   タブから切り離されるので、開いたタブを名前で探したり前に出したりできないため。タブは `noopener` で
   開き、開いた先からスモウルビーのタブを操作させない。長すぎて貼れないときは 2〜4 つに分けてコピーできる。
3. **答えを貼る** — 「Gemini の答えを、まるごと貼りつけよう」（「▼▼」〜「▲▲」はスモウルビーが探すので
   全部貼ってよい）。［ブロックにできるか調べる］を押すと貼りつけ欄を畳み（［答えを見る］で開ける。
   プログラムが見つからなかったときは貼りなおせるように開いたまま。生成AI が 1 行だけで答えを断ることが
   あるので、「答えにプログラムが無いときは、もう一度送ってみよう。［もどる］で相談文をコピーしなおせます」と出す）、
   ✔／✗ の結果と次のボタンをその場所に出す（調べている間はスピナー）。
4. **ブロックにする** — [`answer.md`](answer.md) の「ブロックにできるか」の決まりで調べる。✔ なら、**増える・変わるブロック**
   （[`answer.md`](answer.md) の「増える・変わるブロック」）をブロックの言葉で見せ、どこが変わるのかを
   自分のことばで 1 行書いてから（必須・5 文字以上。足りない間は、いつも見えるボタンの下に「あと N 文字書くと、［このブロックを入れる］を押せます」と出す）［このブロックを入れる］（または［自分で組む］で閉じる）。
   ✗ なら、ブロックにできなかったところ（最大 5 つ）と［書き直しのお願いをコピー］を出す。
   その下に、生成AI の書き直した答えを貼る **空の欄** を出す（「［書き直しのお願いをコピー］して Gemini に
   送ろう。Gemini が答えなおしたら、新しい答えをここに貼りつけよう」）。貼ると［ブロックにできるか調べる］が
   出て、新しい答えが前の答えに置きかわって調べられる（畳んだ前の答えを探して貼りなおさなくてよい）。
   ✗ が 2 回になったら、ルビティーが有効なクラス（`selectRubyteeAvailable`）では
   ［ルビティーにまかせる］も出す（[`takeover.md`](takeover.md)。Ruby タブは [`ruby-tab.md`](ruby-tab.md)）。
5. **切りかえて比べる** — 入れたあとは［元のプログラム］⇔［生成AI の案］を何度でも切りかえられる。
   答えに入っていたスプライト（複数あれば全部）がいっしょに切りかわる。それぞれの側で生徒が変えた
   ところは、切りかえても残る（切りかえる直前のブロックをその側の内容として覚える）。途中で消した
   スプライトは切りかえの対象から外れる。［生成AI の案］が入っている間は、増えた・変わったブロックに
   エディタで **印** を付け、パネルにも一覧を出す（［元のプログラム］の間は印も一覧も出さない）。
6. **おわる** — ［これで閉じる］で、いま入っている方に決めてパネルを閉じる（次に開くと最初から）。
   ［もう一度相談する］は最初の段階にもどる。

スモウルビーは生成AI と直接は通信しない。生徒が自分でコピー・貼りつけをする（学校が契約・許可して
いる生成AI を、学校のアカウントのまま使うため）。

## 話題ごとのファイル

コードのコメントやほかの docs が、この README の節として名前を挙げているものは、次のファイルにある。

| ファイル | 中の見出し |
|---|---|
| [`answer.md`](answer.md) | ブロックにできるか（✔ にしてよい範囲） ／ 増える・変わるブロック |
| [`takeover.md`](takeover.md) | ルビティーにまかせる |
| [`panel.md`](panel.md) | パネルを閉じた・タブを移ったとき ／ パネルの形（どの段階も共通） ／ 声かけ ／ 画面の大きさ |
| [`prompt.md`](prompt.md) | 質問文 ／ 自動で直す書き方 ／ 質問文の検証（プロンプト・ラボ） |
| [`ruby-tab.md`](ruby-tab.md) | Ruby タブ |
| [`japanese-mode.md`](japanese-mode.md) | 日本語 (DNCL) モード |

## 表示条件

| 条件 | 顔 |
|------|----|
| 生徒としてクラス（課題）に参加していて、そのクラスで先生が生成AI を「使う」にしている | 出る |
| 参加しているクラスで生成AI を使わない / クラスに参加していない / 先生 | 出ない |
| `?features=genai`（開発用） | dev server（`npm start`）とブランチプレビュー（`preview.smalruby.app`）では、クラスの外でも出る。本番（smalruby.app）では効かない |

クラスの設定（`genai.enabled` / `service` / `url`）は、参加（`/classrooms/join`）とセッション確認
（`/classrooms/verify-session`）の応答で受け取り、Redux（`state.scratchGui.classroom.studentGenai`）に
入れる。セッション確認は **ページを開いたとき・日をまたいでページに戻ったとき**（`src/containers/use-student-class-settings-refresh.js`。
ルビティーの設定もあわせて読み直す）と、クラスのモーダルを開いたときに行う。そのため先生が授業中に
「使わない」に変えると、生徒がページを再読み込みするかクラスの画面を開いたときに顔が消える（定期的な
問い合わせはしない）。セッションが無効（401 / 410）なら顔を消す。通信できないときは localStorage に
残した前の設定のまま出す。別のクラスに移る・退室すると消える。https 以外の URL は「使わない」と
同じ扱いにする。先生側の設定画面は `docs/classroom/screens/teacher-class-settings.md` の「このクラスで使う AI」。

### 生成AI の種類と URL

**クラスの設定が決める**。生徒は変えられない（「相談先: Gemini」のように名前だけ出す。ほかの
生成AI は URL のホスト名を出す）。

プロトタイプにあった「1 回だけ聞いてブラウザに覚える」画面は、**`?features=genai` でクラスの外に
いるときだけ**残している（開発・試用用。dev server とプレビューだけ）。クラスに参加していれば出ない（クラスで生成AI を使わない
なら顔そのものが出ないため、保険として残す必要がない）。

### レッスンで使う

高校の情報Ⅰのコース「AI に頼んで作り、確かめて直そう」（日本語タブ）の 1 つめのチャレンジは、この相談の流れ（条件を書く → 相談 →
貼る → 読んで予想を書いて入れる → 確かめる）でプログラムを作る。レッスンのヒントは顔と「AI に相談」の吹き出しの行、開いていればパネルを
指す（ヒントの指す場所 `genai`）。顔が出ない（生成AI を使わない・クラスの外）ときは、ヒントのプログラムを見て自分で書けば進められる。
詳しくは `docs/lessons/README.md` の「コース「AI に頼んで作り、確かめて直そう」のチャレンジ」。

## 設定・データ永続化

| キー | 場所 | 内容 |
|------|------|------|
| `smalruby:classroom` の `studentGenai` | localStorage | クラスの生成AI 設定（`{enabled, service, url}`） |
| `smalruby:genaiNudgeOff` | localStorage | ［今日は出さない］を押した日付（`YYYY-MM-DD`）。プロトタイプの `'true'` は無効扱い |
| `smalruby:genaiService` | localStorage | 開発用（`?features=genai` でクラス外）に選んだ生成AI |
| `?features=genai` | URL | クラスの外でも顔を出す（開発用。dev server とプレビューだけで効き、本番では無視する。判定は `isGenaiDevFlag`。Ruby タブは `ruby_version=2` のときだけ） |
| `?genai_idle=<秒>` | URL | 声かけまでの秒数を短くする（テスト用。あける時間も秒数の 4 倍までに縮む） |

## 主要ファイル

| ファイル | 役割 |
|---------|------|
| `packages/scratch-gui/src/containers/genai-concierge.jsx` | 顔・パネル・声かけ・コピーと生成AI のタブ（表示条件は Redux から）。タブごとに違うところはアダプタ（`createAdapter`、既定はコードタブ用）に任せる |
| `packages/scratch-gui/src/containers/use-student-class-settings-refresh.js` | ページを開いたとき・日をまたいで戻ったときにクラスの AI 設定（生成AI・ルビティー）を verify-session で読み直す |
| `packages/scratch-gui/src/components/genai-concierge/genai-face.jsx` | 顔と「AI に相談」の吹き出し（両方のタブで同じ） |
| `packages/scratch-gui/src/components/genai-concierge/genai-nudge.jsx` | 声かけの吹き出し |
| `packages/scratch-gui/src/components/genai-concierge/genai-stepper.jsx` | 進み具合の表示 |
| `packages/scratch-gui/src/components/genai-concierge/genai-trouble-step.jsx` | 段階 1: 困りごと |
| `packages/scratch-gui/src/components/genai-concierge/genai-copy-step.jsx` | 段階 2: 質問文のコピー・分割（開発用の生成AI 選択を含む） |
| `packages/scratch-gui/src/components/genai-concierge/genai-answer-steps.jsx` | 段階 3〜6: 答えを貼る・ブロックにする・切りかえ（確かめる・入れる・印はアダプタを呼ぶ） |
| `packages/scratch-gui/src/components/genai-concierge/messages.js` | 文言（`gui.genaiConcierge.*`） |
| `packages/scratch-gui/src/lib/genai-concierge-state.js` | 表示条件・相談先・声かけ・進み具合・パネルの位置・見せる印の選び方の判定（純粋関数。どのタブでも同じ） |
| `packages/scratch-gui/src/lib/genai-prompt.js` | 質問文の組み立て・分割・答えからの Ruby 取り出し（純粋関数） |
| `packages/scratch-gui/src/lib/genai-repair.js` | 生成AI の Ruby の自動修正・スプライトごとの分割（純粋関数） |
| `packages/scratch-gui/test/genai-lab/` | 質問文の検証（プロンプト・ラボ。CI では動かさない） |
| `packages/scratch-gui/src/lib/genai-block-diff.js` | 今のプログラムと生成AI の案をブロックで比べる・ブロックの言葉にする（純粋関数。ブロックの定義は引数で受ける） |
| `packages/scratch-gui/src/lib/genai-takeover.js` | ルビティーにまかせる: ルビティーに送る文の組み立て・作り直しのくり返し・relay の呼び出し（ジョブの問い合わせ） |
| `packages/scratch-gui/src/lib/genai-code-adapter.js` | コードタブ用のアダプタ。パネルがタブごとに差し替える点（質問文を作る・答えを確かめる・入れる／切りかえる／印を付ける・増える／変わるものの見せ方・顔の置き場所の測り方）をまとめる。差し替え点の説明はファイル冒頭 |
| `packages/scratch-gui/src/lib/genai-ruby-adapter.js` | Ruby タブ（Ruby・ふりがな・日本語 (DNCL) モード）用のアダプタ。エディタのコードで質問文とルビティーに送る文（Ruby・ふりがなモード）を作る・今のスプライトだけを確かめる・エディタに入れる・エディタのエラーから困りごとを始める・行の差分の表示（Monaco）・入れたあとの行の印（decoration） |
| `packages/scratch-gui/src/lib/genai-dncl-prompt.js` | 日本語 (DNCL) モードの質問文・困りごとの種類・命令の例・書き直しのお願い・答えからの DNCL 取り出し（純粋関数） |
| `packages/scratch-gui/src/lib/genai-dncl-answer.js` | 日本語 (DNCL) モードの答えを調べる（DNCL → Ruby → 変換。エラーを DNCL の行に戻す。変換器は引数で受ける） |
| `packages/scratch-gui/src/lib/genai-line-diff.js` | Ruby タブの行の差分（増える・変わる・なくなる行）と、その数・印を付ける行（純粋関数） |
| `packages/scratch-gui/src/lib/genai-answer.js` | 貼った答えを調べる（✔ / ✗ の判定）・書き直しのお願いの文・切りかえ（純粋関数。変換器は引数で受ける） |
| `packages/scratch-gui/src/reducers/classroom.js` | `studentGenai` と `setStudentGenai` |

## data-testid

| data-testid | 要素 | 説明 |
|------------|------|------|
| `genai-face` | button | 丸い顔（押すとパネルを開く/閉じる）。コードタブとルビータブの両方にあるので、ルビータブのものはエディタの中（`[class*="editorWrapper"] [data-testid="genai-face"]`）で探す |
| `genai-face-label` | button | 顔の右の「AI に相談」（狭い画面では「AI」）の吹き出し。押すと顔と同じ。パネルを開いている間・声かけの間は無い |
| `genai-face-row` | div | 顔と「AI に相談」の吹き出しの行。レッスンのヒント（指す場所 `genai`）はこれを指す（顔だけを指すと、右に出した吹き出しが「AI に相談」にかぶる） |
| `genai-nudge` | div | 声かけの吹き出し |
| `genai-nudge-open` / `genai-nudge-later` / `genai-nudge-off` | button | 相談する / あとで / 今日は出さない |
| `genai-panel` | div | パネル全体（一度開いたら閉じても消さず、`display: none` と `aria-hidden` で隠す） |
| `genai-drag-handle` | div | パネルのヘッダー（ドラッグで動かせる） |
| `genai-stepper` | ol | 進み具合の表示 |
| `genai-step-<id>` | li | 各段階（`trouble` / `copy` / `paste`）。`data-status` は `done` / `current` / `todo`。終わった段階は中のボタンでもどれる |
| `genai-close` | button | 閉じる（×） |
| `genai-kind-<id>` | button | 困りごとの種類（`not-working` / `error` / `next` / `how` / `more-fun`。Ruby タブは `how` の代わりに `how-command`。日本語 (DNCL) モードは `wrong-answer` / `error` / `how-write` / `how-think` / `exam-practice`） |
| `genai-trouble-text` | textarea | 困りごとを自分のことばで書く欄（種類を選ぶと出る） |
| `genai-make-prompt` | button | 相談文をつくる |
| `genai-service-gemini` / `genai-service-chatgpt` / `genai-service-url` / `genai-service-change` | button / input / a | 開発用（`?features=genai` でクラス外）の生成AI 選択 |
| `genai-checklist` | ol | 段階 2 のやること（各 `li` の `data-status` は `done` / `next` / `wait`） |
| `genai-prompt-toggle` | a | 相談文の中身を見る・直す / 閉じる |
| `genai-prompt` | textarea | 相談文（開いたときだけ。書き足せる） |
| `genai-copy-open` | button | コピーして（相談先）を開く（開いたあとは「コピーする」） |
| `genai-reopen` | a | （相談先）をもう一度開く（開いたあとだけ） |
| `genai-split` | a | 「長すぎると言われた・貼れなかった」（分けてコピーする） |
| `genai-copy-part-<n>` | button | 分けた n 番目をコピー |
| `genai-notice` | p | コピーした / できなかったのお知らせ |
| `genai-to-paste` | button | 答えが来たら次へ |
| `genai-answer-toggle` | a | 調べたあとに畳んだ答えを見る / 閉じる |
| `genai-reflection-hint` | p | 1 行の振り返りが 5 文字に足りない間の「あと N 文字」（ボタンの下） |
| `genai-no-program-retry` | p | 貼った文にプログラムが無いときの「もう一度送ってみよう」 |
| `genai-answer-next` | textarea | ✗ の下の、書き直した答えを貼る欄（プログラムが見つからなかったときは出さない） |
| `genai-answer` / `genai-convert` / `genai-checking` / `genai-convert-ok` / `genai-convert-ng` / `genai-fixes` / `genai-index-hints` / `genai-problems` / `genai-ruby-toggle` / `genai-reflection` / `genai-apply` / `genai-self` / `genai-copy-rewrite` | — | 段階 3〜4（答えを貼る・ブロックにする） |
| `genai-takeover` | button | ルビティーにまかせる（✗ が 2 回・ルビティーが有効なクラスだけ） |
| `genai-takeover-running` / `genai-takeover-cancel` | div / button | ルビティーが書き直している間（N / 3 回目）と［やめる］ |
| `genai-takeover-by` / `genai-takeover-explanation` | div / p | ルビティーが作った案であることと、ルビティーの説明（✔ の中） |
| `genai-takeover-failed` / `genai-takeover-error` | p | 3 回ともブロックにできなかった / relay のエラー |
| `genai-switch-before` / `genai-switch-after` / `genai-switch-state` / `genai-again` / `genai-finish` | — | 入れたあとの切りかえ |
| `genai-changes` | div | 増える・変わるブロックの一覧（入れる前の確認と、［生成AI の案］が入っている間） |
| `genai-lines` / `genai-lines-count` / `genai-line-diff` | div / p / div | Ruby タブ: 入れる前の行の差分（数と Monaco の差分表示） |
| `genai-lines-done` | p | Ruby タブ: 入れたあとの「N 行増えた・M 行変わった」 |
| `genai-change` | li | 一覧の 1 行。`data-kind` は `added` / `changed` / `removed`。入れたあとは中のリンクでそのブロックへ移動 |
