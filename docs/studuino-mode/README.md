# Studuino モード（設計）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

- **Smalruby ランタイム対応**: ❌（smalruby3 gem では動かない。プログラムを hex にして Studuino に書きこむ、ブラウザ専用の機能）
- **デフォルト表示**: —（拡張機能ではなく「動かし方」。アーテックロボ（Studuino）の拡張機能の中で選ぶ）

> **🚧 このページは設計で、実装の途中**。「実装」と書いたところは実装済み。このあとの sub-issue
> （🧱 infra の Lambda と GUI）は、このページを正として実装する。実装して形が変わったら、
> このページを実装に合わせて直す。「案」と書いたところは、担当の sub-issue で決めてよい。

> ロボット製作に特化した Arduino 互換基板 **Studuino®**（スタディーノ）は、株式会社アーテックの製品です。
> **Studuino® は株式会社アーテックの登録商標です。** スモウルビーは株式会社アーテックの製品ではなく、
> Studuino は対応する機種の名前として使っています。

## 概要

スモウルビーで作ったプログラムを、Studuino が理解できる Arduino のバイナリ（hex）にして基板へ書きこむ。
書きこんだあとは、**パソコンにつながなくても Studuino 単体で動く**（電池をつなぐと動く）。

```
ブロック ──(ブラウザ)──> 構文木（Studuino IR, JSON）──> Lambda ──> C++ ──(arduino-cli)──> hex
                                                                                     │
Studuino <──(ブラウザ: Web Serial・STK500v1。いまのファームウェアの書きこみと同じ仕組み)──┘
```

- ブラウザは、ブロックを **C++ に変えやすい構文木（Studuino IR）** にしてから Lambda に送る。
  ブロックの生の JSON は送らない。前処理は単体テストの厚いフロントで行い、Lambda の実装は少なくする。
- Lambda は構文木を検査し、C++ に書き出し、Studuino ライブラリと一緒にコンパイルして **hex をブラウザに返す**。
  Lambda が基板に直接送るのではない。
- ブラウザは、いまの拡張機能のファームウェアの書きこみ（`smalrubot-firmware-flasher.js`）と同じ仕組みで hex を書きこむ。
- Studuino モードでは **使えるブロックだけ** をパレットに出し、使えないブロックには印をつけて書きこみを止める
  （日本語モードで、使える書き方を限り警告を出した考え方と同じ。[`docs/dncl/policy.md`](../dncl/policy.md)）。

Studuino の拡張機能そのもの（通常モード。パソコンにつないで動かす）は
[`docs/extension-smalrubot-s1/`](../extension-smalrubot-s1/) を参照。このページは Studuino モードだけを書く。

### 拡張機能は 1 つ（M1〜M4）

- 拡張機能は **アーテックロボ（Studuino）1 つ**（`smalrubotS1`）。Studuino モードを別の拡張機能にしない。
  違いは **動かし方** だけで、「つないで動かす（通常モード）」と「Studuino に書きこむ（Studuino モード）」を
  拡張機能の中で選ぶ。
- **ブロックは 1 組**。ポートを選べる部品のブロックは、どちらの動かし方でも使う（通常モードで動かすときに
  ファームウェアのコマンドで足りるかは、部品のブロックの sub-issue で確かめる）。書きこまないと動かないものだけ、
  Studuino モードのときにパレットに出す。
  - **実装**: 部品のブロック（`studuino-blocks.js`）は通常モードのパレットにも出し、つないだ実機を動かす
    （「部品のブロックをつないで動かすとき」）。速さの単位は、部品のブロックも通常のブロックも %。
- **ポートの設定は作品に 1 つ**。既定は教科書のロボットカーの配線。
  - **通常モードは、いつも決まったポート（ロボットカーの配線）で動く**。通常モードのファームウェアのポートは
    決まっているので、入出力の設定を変えると実機では動かなくなるため。通常のブロック・部品のブロック・通常の
    練習用の基板・つないだ実機・命令の記録・センサーのメニューの文言は、どれも決まったポートを使う。
  - 入出力の設定で決めたポートは **Studuino モードのときだけ使う**。通常モードのあいだも作品に残し、
    Studuino モードに戻すと、またそのポートになる。
  - **実装**: VM の `getActiveStuduinoSettings`（`studuino-settings.js`）が、通常モードでは `ports` を `DEFAULT_PORTS` に
    した設定を返す。通常モードで使う所（`normal-layout.js`・パレット・ポートのメニュー・実機の初期化・
    入出力を確かめる画面）はこれを読む。
- Ruby は `studuino.`（ふりがなは「アーテックロボ」）。

### ねらい

- 計測・制御のシステムは、パソコンから離れて動くのがふつう。単体で動かせると、問題解決の作品
  （自動点灯ライトなど）を実際に置いて使える。
- Studuino で中学校の「計測・制御」の授業ができると伝える。

## ユーザーストーリー

- **計測・制御を学ぶ中学生** として、作ったプログラムを Studuino に書きこみ、パソコンから外して動かしたい
- **先生** として、教科書の言葉（光センサー・サーボモーターなど）で部品を選び、ポートに割り当てさせたい
- **生徒** として、使えないブロックがどこにあるかすぐ分かり、直してから書きこみたい
- **生徒** として、書きこんだあとでも、パソコンから操作する通常の使い方にボタン 1 つで戻したい

## モードの入り方と切り替え

### 入り方（M5・S4）

- Studuino の拡張機能のメニュー（メニューバーの Studuino のメニュー）から「Studuino モード」に入る。
- 入ると、パレットが **使えるブロックだけ** になる。出ると元にもどる。
- **実装**: メニューバーの「アーテックロボ」のメニュー（拡張機能を読みこむと出る）で、**使い方を 2 つから選ぶ**。
  生徒には「Studuino モード」「通常モード」という作る側の言葉ではなく、何が変わるかで見せる:
  - **つないで動かす**（通常モード）— 「パソコンと USB でつないだまま、ブロックで動かす」
  - **書きこんで動かす**（Studuino モード）— 「Studuino に書きこみ、USB を抜いても動く」

  いまの使い方の左にチェック（設定のメニューと同じ印・`aria-checked`）を付け、名前を太字・説明を小さく出す
  （項目は 44px 以上の高さ）。いまと同じ使い方を選んでもメニューを閉じるだけ。その下に「入出力の設定」。
  メニューバーの「アーテックロボ」の横に、いまの使い方の**札**（白い地に紫の文字の小さな丸い札）を出し、
  メニューを開かなくても分かるようにする。このメニューは **Web Serial の無いブラウザでも出す**（モードから出られなくならないように）。
  読み上げでは、2 つの使い方を「使い方」という名前の `role="menu"` にまとめる（`menuitemradio` の親を menu にし、
  間の `<li>` は `role="none"`。上流のメニューの `<ul>` は role を持たないので group だけでは親が足りない。
  上流の `menu.jsx` は変えず、Studuino のメニューの部品の中で描く）。
  - **Web Serial の無いブラウザ**（iPad・Safari・Firefox）では、通常モードのメニューに「書きこんで動かす」を**出さない**
    （`isWebSerialSupported()` が false のとき）。書きこみには Web Serial が要るので、入っても何もできず、その状態が作品に
    保存されてしまうため。すでに Studuino モードの作品を開いたときは 2 つとも出し、「つないで動かす」で通常モードに戻れる。
    「入出力を確かめる」「入出力の設定」はどちらでも出す。

  ![書きこんで動かすときのメニューと、旗の右の書きこみのボタン](screenshots/0501-menu-write-and-run-1300x600.png)

  ![つないで動かすときのメニュー](screenshots/0502-menu-run-while-connected-1300x600.png)

- **ファームウェアの書きこみはメニューに置かない**。先生の作業で、生徒が押すと書きこんだプログラムが消えるため。
  接続の画面と、接続に失敗した画面の「ファームウェアを書きこむ（先生用）」のリンク
  （下の「ファームウェアに戻す」）からだけ行う。
- モードは VM の設定（`extensionStorage` の `mode`）にあり、作品に保存される。作品を読みこんで `mode` が
  `studuino` なら、そのモードで開く。そのとき拡張機能を読みこんでいなければ GUI が読みこむ（メニューを出すため）。
- GUI で「いま Studuino モードか」は redux の selector `isStuduinoMode(state)`（`reducers/studuino-mode.js`）で
  判定する。旗・停止の右の「Studuino に書きこむ」のボタン（書きこみの体験）もこれを見る。
- 第 1 弾では、モードを切り替えるときに使えないブロックの検査・確認のダイアログはまだ無い（使えないブロックの印と
  モード切替の確認で足す）。パレットの切り替えだけを行う。
- モードに入った直後に、**入出力の設定**（ポートの設定のモーダル）を自動で 1 回開く。
- Studuino モードの間は、ブロックのパレットの左下の **［拡張機能を追加］を隠す**（D13）。Studuino モードでは
  ほかの拡張機能のブロックを使えないので、足させない。通常モードにもどすとまた出る。
  実装は `components/extension-button/extension-button.jsx` の `studuinoMode`（`containers/gui.jsx` が
  `isStuduinoMode(state)` を渡す）。
- 入出力の設定は、次の 2 か所からも開ける:
  - Studuino モードのパレットの先頭の「入出力の設定」ボタン（「変数を作る」ボタンと同じ形）
  - メニューバーの「アーテックロボ」のメニュー

### 使えないブロック（M6・S5）

- 使えないブロックには **印**（濃い朱色の点線）をつける。
- 画面の上に「使えないブロックが n 個あります」と出す。押すと、そのブロックへ移る。
- 見た目はデザインシステムの知らせの「注意」の色の組にそろえる（下の「警告の見た目」）。赤は使わない。
- 使えないブロックが 1 つでもあれば、**書きこみを止める**。
- 使えないブロックになるもの:
  - Studuino モードのブロックの一覧（下）に無いブロック（見た目・音・ペン・メッシュ・文字列の演算など）
  - 入出力の設定で **割り当てていないポート** を使っている部品のブロック（使っているポートを外したり、
    別の部品に変えたりしたとき。S5 で「外せる」に決めた）
  - 「旗が押されたとき」が 2 つ以上あるときの 2 つ目以降（M4。電源を入れたときに動くのは 1 つだけ）

### モード切替の条件と確認のダイアログ（M6・S11）

- **使えないブロックがあると、Studuino モードに変えられない**（通常 → Studuino）。
  - 通常のブロック（見た目など）が残っていると切り替えられない。
  - Studuino → 通常は、ブロックが 1 組なので、通常モードの決まったポートで動かない部品のブロックを使っていなければそのまま切り替わる。
- 切り替えを選んだとき、使えないブロックがあれば次のダイアログを出す:
  - 本文:「使えないブロックが n 個あるので切り替えられません」。止める理由なので、注意の色の組の囲み（⚠ のアイコンつき・太字）にする
  - 主ボタンは ［使えないブロックを見る］ の 1 つ。となりに ［やめる］。
  - 左に目立たないリンク「すべて消して切り替える…」。押すと、ボタンの段が紫の地の確認
    （「すべてのブロックを消して、新しい作品にします。保存していない変更も消えます。元に戻せません。」
    ［やめる］［消して切り替える］）に置きかわる。フォーカスは［やめる］へ移る。
- ［消して切り替える］は **新規と同じふるまい** ですべてのブロックを消して切り替える。
  保存していない変更が消えることは上の確認で知らせるので、新規の確認（ブラウザの確認）は重ねて出さない。
- 幅は 480px（機器との接続の画面と同じ。授業 PC の 1300×600 で文とボタンが離れない）。

  ![切り替えられないときのダイアログ（1300×600）](screenshots/0601-switch-dialog-1300x600.png)

  ![「すべて消して切り替える…」を押したときの確認（1300×600）](screenshots/0602-switch-dialog-confirm-1300x600.png)
- 使えないブロックが無ければ、そのまま切り替わる。
- **通常モードで［使えないブロックを見る］を押したとき**（通常 → Studuino で止まったとき）は、通常モードのままでも、
  Studuino モードで使えないブロックに同じ印を付け、画面の上に「使えないブロックが n 個あります」のバナーを
  閉じるボタン（✕）つきで出す（バナーを押すと次の使えないブロックへ移るのは Studuino モードと同じ）。
  ✕ は、上流の閉じるボタンと同じ見た目（`.large.orange`）の `<button>`（名前は「閉じる」）で、Enter・Space でも押せる
  （上流の `CloseButton` は `div role="button"` でキーで押せないので、上流は変えずに Studuino の知らせの中で描く）。
  印とバナーは、次のときに消す:
  - 使えないブロックが 0 個になった（数え直して）
  - 動かし方を Studuino モードに切り替えた（Studuino モードの印とバナーに替わる）
  - 切り替えのダイアログをもう一度開いた
  - 作品を読みこんだ・新しく作った
  - バナーの ✕ を押した

  ![通常モードのまま、使えないブロックに印を付けてバナーを出したところ（1300×600）](screenshots/0603-unusable-blocks-in-normal-mode-1300x600.png)

- Studuino → 通常で止まったとき（決まったポートで動かない部品のブロックが残っている）は、移るだけで、通常モードの印は付けない。

### 警告の見た目（#3085）

Studuino モードの警告は、デザインシステムの知らせ（`docs/design-system/components/alerts.md`）の
**注意の色の組**を使う。赤（`#e60000` などの直書き）は使わない。

| 画面 | 見た目 |
|---|---|
| 「使えないブロックが n 個あります」のバナー | 枠 `$color-warning`・地 `$color-warning-background`・淡いオレンジの輪（alerts.md の `.warn` と同じ）。⚠ のアイコン、文は本文の色（`$color-text`）の太字 |
| 使えないブロックの印 | `$color-emphasis`（濃い朱色）の 3px の点線。オレンジ（`$color-warning`）はイベント・制御・変数のブロックの地と近くて見えにくいので使わない。書きこみの一覧から移ったときのオレンジの光と重ねても点線が残る |
| 切り替えのダイアログの止める理由 | バナーと同じ色の組の囲み。⚠ のアイコンつき・太字 |
| 切り替えのダイアログの「すべて消して切り替える…」の確認 | 紫の地（`components/confirm.md`）のまま |

⚠ のアイコンは `components/studuino-warning-icon/`（`$color-warning` の三角）。書きこみのモーダルの一覧はもう
`$color-warning` の帯で、練習用の基板には赤の警告が無いので、どちらも変えていない。

### 実装（#2214）

- 使えないブロックの判断は `lib/studuino-mode-check.js`（純粋関数）。**構文木の生成（`lib/studuino-ir`）がエラーにするブロック**を
  そのまま使う（印・件数・書きこみの検査が同じ判断になる）。旗が無いこと・全体が大きすぎることは、ブロックに結びつかないので印にしない。
  **旗の下に無いスクリプトはコメントと同じ扱い**で、印も件数も付けない（生成が検査しないため・S8）。
- Studuino → 通常で止めるのは、通常モードの**決まったポート（`DEFAULT_PORTS`）で動かない部品のブロック**（`smalrubotS1_studuino*`）だけ。
  ポートが決まったポートの部品と合わないもの（A3 の LED・D9 のサーボモーターなど）と、決まったポートに無い部品（ブザー・温度センサー・ボタン）のブロックを止める。
  決まったポートで動く部品のブロック（M1 の DC モーター・A0 の LED・D10 のサーボモーター・センサーなど）は、通常モードでも
  練習用の基板・つないだ実機で動くので止めない。ポートを持たない「予約したサーボモーターを動かす」は、決まったポートにサーボモーター（D10）があるので止めない。
- 印は、ブロックの枠を濃い朱色（`$color-emphasis`）の点線にする（CSS のクラス `studuinoUnusableBlock`）。いま開いている target のブロックにつける。
- 通常モードの印とバナーを出しているかは redux の `normalModeMarks`（`showStuduinoNormalModeMarks` / `hideStuduinoNormalModeMarks`）。
  ダイアログを開いたとき・Studuino モードの設定が入ったときは reducer が外し、0 個になった・`PROJECT_LOADED`・✕ は
  `containers/studuino-unusable-blocks.jsx` が外す。
- 「使えないブロックが n 個あります」はメニューバーの下のまん中に出す。押すと 1 つ目のブロックへ移り（target を開いて、
  ブロックをまん中に出して選ぶ）、もう一度押すと次のブロックへ移る。ブロックを動かしてから 0.3 秒で数え直す。
- ［消して切り替える］: ダイアログの中の確認のあと、新規の作品を読みこみ、
  **ポートの設定と補正値を残して**動かし方だけ変える。Studuino モードに入ったときは入出力の設定を 1 回開く。
- data-testid: `studuino-unusable-blocks-banner`、`studuino-unusable-blocks-banner-close`（通常モードの ✕）、
  `studuino-mode-switch-dialog`（本文）、`studuino-mode-switch-dialog-warning`（止める理由の囲み）、
  `studuino-mode-switch-dialog-show-blocks` / `-clear`（リンク）/ `-cancel`、
  確認の `studuino-mode-switch-dialog-confirm` / `-confirm-clear` / `-confirm-back`。

### 日本語モードとは同時に使わない（第 1 弾）

最初のリリースでは、**Studuino モード（書きこんで動かす）の間は日本語モードを使わない**。基板には画面が無く、
日本語モードの `表示する`・`入力する`（コンソール）が使えないため。

- 通常モード（つないで動かす）では、拡張機能「アーテックロボ」を足せる。ただし、アーテックロボのブロックは
  日本語モードのパレットに無い（日本語モードで書けない命令にあたる）ので、**足すと、しばらく日本語のタブを押せなくなる**
  （決まりの正は [`docs/design-system/textbook-layout.md`](../design-system/textbook-layout.md) の「日本語のタブを押せなくする」）。
  押すとお知らせ（青）の「今は日本語タブは使えません」が出て、
  ボタン「それでも使う」で移れる。拡張機能を外すしくみは作らない。
- Studuino モードの間は、**日本語タブを押せない**（PC のタブ・スマホの左の列とも。日本語を使わないレッスンと同じ形）。
  タブの説明（ツールチップ）に「「書きこんで動かす」の間は日本語タブを使えません」と出す。
- 重なったときは、**お知らせのアラート**（青・10 秒・閉じるボタンつき）で
  「「書きこんで動かす」では日本語モードを使えません。日本語モードをやめたので、コードタブで続けてください。」と伝え、
  日本語モードをやめる。日本語タブにいれば**コードタブへ移る**（日本語のプログラムは、コードタブを選んだときと同じくブロックになる）。
  重なるのは次のとき:

  | 場面 | ふるまい |
  |---|---|
  | 日本語タブで、メニューの「書きこんで動かす」を選んだ | 伝えてコードタブへ移り、Studuino モードに入る（入出力の設定も開く） |
  | 日本語タブで、Studuino モードの作品を開いた | 伝えてコードタブへ移る |
  | URL の `?tab=japanese`（`?rubyMode=dncl` など）で、Studuino モードの作品を開いた | 同じ（作品を読みこんだときに重なる） |
  | コードタブで日本語モードのまま（帯「日本語タブで書いています」）、「書きこんで動かす」を選んだ・Studuino モードの作品を開いた | 伝えて日本語モードをやめる（コードタブのまま） |

- 日本語のプログラムに読めない行（打ちまちがい）があるときや、ブロックにできないときは、コードタブを選んだときと同じく
  日本語タブに残って誤りの行を示す（黙ってプログラムを捨てない）。直してからコードタブを選べばよい。この間はアラートを繰り返さない。
- パレット: Studuino モードでは、コンソールを含む**すべての拡張機能のカテゴリを出さない**（日本語モードで読みこんだ
  コンソールの拡張機能が残っていても出さない）。
- 実装: 重なりの判定は `lib/studuino-mode.js` の `conflictsWithJapanese`、知らせて日本語モードをやめるのは
  `containers/studuino-japanese-guard.jsx`（重なった瞬間に 1 回だけ）。日本語タブからコードタブへ移すのは
  `containers/ruby-tab.jsx`（日本語モードの錠 `dnclModeLocked` に Studuino モードを入れ、日本語を使わないレッスンと同じ道で出る。
  移り先だけがコードタブ）。アラートの id は `studuinoJapaneseUnavailable`（data-testid `studuino-japanese-alert`）。

### 計測と制御のコースとは重ねない

レッスンの「計測と制御」のコース（「自動でセンサーとモーターでうごかそう」・コース id `jidou-sensor-motor`）は、**通常モード
（つないで動かす）専用**。コースの文とヒントが通常モードのブロック（「左 のLED をオンにする」など）を前提にしていて、Studuino モードの
ブロック（「LED (A0) を オン にする」）ではヒントどおりに組めないため。Studuino モードに専用のコースは無い。
次の 3 つの入口で、確かめのダイアログ（切り替えられないときのダイアログと同じ、ふつうのモーダル + 主ボタン・副ボタン。赤は使わない）を出す。

| 場面 | 文（ja） | ボタン |
|---|---|---|
| コースの途中（始めようとしているあいだも）で、メニューの「書きこんで動かす」を選んだ | 「「{コースの名前}」のコースは、「つないで動かす」で進めます。「書きこんで動かす」にするには、先にレッスンをおえてください。」 | ［やめる］（切り替えず、レッスンも続く）・主ボタン［レッスンをおえて切り替える］（レッスンをおえて、メニューと同じ切り替え。使えないブロックがあれば、切り替えられないときのダイアログ） |
| Studuino モードのまま、レッスン表などからこのコースのチャレンジを始めようとした | 「「{コースの名前}」のコースは、「つないで動かす」で進めます。「つないで動かす」にもどしてから始めます。」 | ［やめる］（始めない）・主ボタン［「つないで動かす」にもどして始める］ |
| コースの途中（始めようとしているあいだも）で、Studuino モードの作品を読みこもうとした（ファイル（コンピューターから・Google ドライブから）・URL から・クラスの課題（スターター・提出物）から） | 「この作品は「書きこんで動かす」の作品です。「{コースの名前}」のコースは、「つないで動かす」で進めます。開くには、先にレッスンをおえてください。」（題は「作品を開く」） | ［やめる］（読みこまない。いまの作品とレッスンはそのまま）・主ボタン［レッスンをおえて開く］（レッスンをおえて、ふだんどおり読みこむ。動かし方は作品の設定のとおり） |

![コースの途中で「書きこんで動かす」を選んだとき（1300×600）](screenshots/0701-lesson-guard-enter-1300x600.png)

![Studuino モードのままコースのチャレンジを始めようとしたとき（1300×600）](screenshots/0702-lesson-guard-start-1300x600.png)

- ［もどして始める］は、メニューの切り替えと同じ確かめ（`checkModeSwitch`）を通す。決まったポートで動かない部品のブロックがあって通常モードにもどせなければ、
  始めずに、切り替えられないときのダイアログを開く。もどせたら、ふだんどおり新しい作品にして始める（生徒が変えたものがあれば、
  ふだんどおり「作品を置きかえますか」と聞く。動かし方を変えただけでは聞かない）。
- 作品の読みこみは、**VM に読みこむ前に**作品の `project.json` の `extensionStorage`（`smalrubotS1` の `mode`）を読んで決める
  （VM と同じ `normalizeSettings` を通すので、知らない版の設定は通常モード扱い）。読みこむ前に止めるので、［やめる］では
  いまの作品に手を付けない。コンピューターからは「作品を置きかえますか」の確認のあとに聞く（置きかえを［キャンセル］すれば
  この確かめは出ない。順を逆にすると、レッスンをおえたあとに置きかえを［キャンセル］して、レッスンも作品も無い形になるため）。
  どちらでやめても、Google ドライブとの結び付きは消さない。Google ドライブからは、聞くあいだ読みこみ中の画面を閉じ、やめたら題名をもとにもどす。
  URL からは、作品を取ってきたあと・VM に読みこむ前に聞く（聞くあいだ読みこみ中の画面を閉じる）。やめたら、知らせは出さずに
  URL の画面を閉じ、作品の id をもとにもどす。クラスの課題からは、作品を取ってきたあとに聞き、やめたら読みこまず、
  課題の画面もそのまま（始めない）。レッスンの課題（課題に結び付いたレッスン）でも同じに聞く（スターターが Studuino モードなら、
  コースと重なるため）。
  コースの外では作品を読まずに、これまでどおり読みこむ。読めない作品（sb2・こわれたファイル）は聞かずに、ふだんどおり読みこむ。
- **答えを書く問題のコース**（日本語タブで解く。[`docs/lessons/README.md`](../lessons/README.md)）は、途中でメニューの「書きこんで動かす」を
  選んだときだけ、同じダイアログで止める（Studuino モードでは日本語タブを使えないため）。始めるときは作品が新しくなって通常モードにもどり、
  Studuino モードの作品を開くとレッスンがおわるので、聞かない。
- ほかのコースは対象外（Studuino モードのまま始めてよいかは、いまのまま）。
- 実装: 判断は `lib/studuino-lesson-guard.js`（`enterStuduinoGuard`・`startChallengeGuard`。通常モード専用のコースの一覧は
  `NORMAL_MODE_ONLY_COURSE_IDS`）。メニューは `components/menu-bar/menu-bar.jsx` の `handleChooseStuduinoMode`、始める流れは
  `containers/lesson-mode.jsx`（新しい作品にする前）でダイアログを開く。ダイアログの状態は redux の `studuinoMode.lessonGuard`、
  つなぎこみは `containers/studuino-lesson-guard.jsx`、見た目は `components/studuino-lesson-guard-dialog/`。
  切り替えは `lib/studuino-mode-check.js` の `switchModeIfAllowed`（メニューと同じ道）。
  読みこみは `lib/studuino-load-guard.js`（作品の動かし方を読む `isStuduinoModeProject`・聞いて答えを待つ `askStuduinoLoad` /
  `answerStuduinoLoad`・まとめた `confirmStuduinoProjectLoad`。判断そのものは `lib/studuino-lesson-guard.js` の `loadProjectGuard`）を、
  `lib/sb-file-uploader-hoc.jsx`（コンピューター）・`containers/google-drive-loader-hoc.jsx`（Google ドライブ）・
  `lib/url-loader-hoc.jsx`（URL）・`containers/use-student-assignment.js`（クラスの課題）が呼ぶ。
  先生が提出物を見る（`containers/use-teacher-submissions.js`）と、起動・新しい作品・レッスンそのものの読みこみ（`lib/vm-manager-hoc.jsx`）は対象外。
- data-testid: `studuino-lesson-guard-dialog`（`data-kind` は `enter` / `start` / `load`）・`studuino-lesson-guard-cancel`・`studuino-lesson-guard-confirm`。

## 第 1 弾のブロック（S1）

第 1 弾は **部品のブロック＋制御・演算・変数（数値）**。部品のブロックは、入出力の設定で割り当てた部品の
ぶんだけパレットに出る（M3）。できること（機能・ポートと部品の対応）は本家（アーテック社の Web アプリ）に
合わせ、文言は一般名詞をスモウルビーの言い回しで書く（S14）。下の「表示」は日本語の文言の要約（実際の文言は `ja.js` / `ja-Hira.js` の `smalrubotS1.studuino.*`）。

### 部品のブロック（Studuino モード専用・新しく作る）

opcode は拡張機能 `smalrubotS1` のブロック（実行時は `smalrubotS1_<opcode>`）。引数の名前とメニューの値は、
構文木の生成（#2217）と Ruby（#2218）が使う約束。ポートの引数 `PORT` の値はポート名（`A6` など）。

| 種類 | 表示（案） | opcode（引数） | 対応する部品 | 構文木の op |
|---|---|---|---|---|
| 文 | DC モーター [ポート] の速さを (n) にする | `studuinoDcMotorSpeed`（`PORT`, `SPEED`） | DC モーター | `dc_motor_speed` |
| 文 | DC モーター [ポート] を [正転 / 逆転] で回す | `studuinoDcMotorDirection`（`PORT`, `DIRECTION`: `normal` / `reverse`） | DC モーター | `dc_motor_dir` |
| 文 | DC モーター [ポート] を [ブレーキ / 惰性] で止める | `studuinoDcMotorStop`（`PORT`, `MODE`: `brake` / `coast`） | DC モーター | `dc_motor_stop` |
| 文 | サーボモーター [ポート] を (n) 度にする | `studuinoServo`（`PORT`, `ANGLE`） | サーボモーター | `servo` |
| 文 | サーボモーター [ポート] を (n) 度に予約する | `studuinoServoReserve`（`PORT`, `ANGLE`） | サーボモーター | （下の「サーボモーターの予約」） |
| 文 | 予約したサーボモーターを動かす | `studuinoServoMoveReserved`（なし） | サーボモーター | （下の「サーボモーターの予約」） |
| 文 | (n) 秒で予約したサーボモーターを動かす | `studuinoServoMoveReservedIn`（`SECS`） | サーボモーター | （下の「サーボモーターの予約」） |
| 文 | LED [ポート] を [オン / オフ] にする | `studuinoLed`（`PORT`, `STATE`: `on` / `off`） | LED | `led` |
| 文 | ブザー [ポート] を (音の高さ) で鳴らす | `studuinoBuzzerOn`（`PORT`, `PITCH`。Hz） | ブザー | `buzzer_on` |
| 文 | ブザー [ポート] を止める | `studuinoBuzzerOff`（`PORT`） | ブザー | `buzzer_off` |
| 値 | 光センサー [ポート] | `studuinoLightSensor`（`PORT`） | 光センサー | `sensor`（`kind: light_sensor`） |
| 値 | 音センサー [ポート] | `studuinoSoundSensor`（`PORT`） | 音センサー | `sensor`（`kind: sound_sensor`） |
| 値 | 赤外線センサー（フォトリフレクタ） [ポート] | `studuinoIrPhotoreflector`（`PORT`） | 赤外線センサー（フォトリフレクタ） | `sensor`（`kind: ir_photoreflector`） |
| 値 | 温度センサー [ポート] | `studuinoTemperatureSensor`（`PORT`） | 温度センサー | `sensor`（`kind: temperature_sensor`） |
| 真偽 | タッチセンサー [ポート] が押された | `studuinoTouchSensorPressed`（`PORT`） | タッチセンサー | `button`（`kind: touch_sensor`） |
| 真偽 | ボタン [ポート] が押された | `studuinoButtonPressed`（`PORT`） | ボタン（基板の十字ボタン） | `button`（`kind: push_switch`） |

- **サーボモーターをまとめて動かす**（S6）: Scratch のブロックは引数の数を変えられないので、角度を**予約**するブロックと、
  予約した角度に**まとめて動かす**ブロック（すぐ / M 秒で）に分けた。
  - 予約は積み重なり、「動かす」で予約のあるサーボを全部いっしょに動かして、予約を空にする。予約が無いときの「動かす」は
    何もしない（M 秒のほうも待たない）。同じポートを 2 回予約したら、あとの角度になる。
  - 「M 秒で」は、いまの角度から予約の角度へ、全部のサーボを同じ M 秒で、時間に比例してなめらかに動かす（通常モードの
    「M 秒でアームを曲げる」と同じ動き方）。電源を入れてから一度も動かしていないサーボの「いまの角度」は 90 度。
  - 「動かす」の 2 つは [ポート] を持たない。

  ![予約のブロックとまとめて動かすブロック](screenshots/0301-servo-reserve-blocks.png)
- [ポート] のドロップダウンには、**その部品を割り当てたポートだけ** を「光センサー (A6)」のように
  部品とポートが分かる形で出す（S2）。
  割り当てが無いときは、空の値の項目（部品の名前だけ）を 1 つ出す（そのブロックは構文木の生成で使えないブロックになる）。
  作品の中に、割り当てていないポートを指すその部品のブロック（通常モードの決まったポートに無いもの・設定を変えたあとに
  残ったもの）があれば、そのポートも割り当てたポートのあとに「ブザー (A3)」の形で足す。足さないと、ブロックに
  ポート名（`A3`）だけが出て部品の名前が消える。動きは変えない（割り当てていないポートの部品のブロックは何もしない）。
- タッチセンサーとボタンは**真偽のブロック**（`もし <タッチセンサー (A2) が押された> なら` と書ける）。本家は丸い値のブロック（0 / 1）。
- **通常モードのパレットにも出す**（M4）。VM のブロックの定義は、割り当てた部品のブロックだけを出し（ほかは `hideFromPalette: true`）、
  [ポート] の既定はその部品の最初のポート。通常のブロックのあとに区切りを入れて並べる。通常モードは決まったポート
  （ロボットカーの配線）の部品のブロックだけを出す（ブザー・温度センサー・ボタンは出ない）。
  Studuino モードのパレットは拡張機能のカテゴリを出さず、アーテックロボのカテゴリ（先頭の［入出力の設定］ボタンの下）に、
  **割り当てた部品のブロックだけ**を、その部品の最初のポートを選んだ形で並べる（予約したサーボモーターを動かすブロックはポートを持たないので、そのまま並べる）。
- パレットに並べるときの値: DC モーターの速さ 50（%。下の「DC モーターの既定の速さ」）、サーボモーター 90 度、ブザー 440 Hz、
  向き = 正転、止め方 = ブレーキ、LED = オン、秒 = 1。
- **ブラウザで動かすと、Studuino モードの練習用の基板が動く**（S16。下の「練習用の基板で試す」）。緑の旗はブラウザで試すだけで、書きこみは旗の右のボタン（下の「緑の旗と停止」）。
  通常モードでは、実機をつないでいるときはつないだ実機が、つないでいないときは通常の練習用の基板が動く（下）。
- 加速度センサー（I2C・A4/A5）・カラーセンサー・赤外線リモコンは第 1 弾では扱わない。

### 部品のブロックをつないで動かすとき（M4）

通常モードで Studuino（ファームウェア）をつないでいるときは、部品のブロックはつないだ実機を動かす
（`studuino-parts-device.js`）。通常モードでつないでいないときは、**通常の練習用の基板に写す**
（`normal-practice-parts.js`。画面に見えている基板が動く）。Studuino モードのときは、Studuino モードの練習用の基板を動かす。
通常モードは決まったポート（ロボットカーの配線）だけを動かし、ほかのポートへの命令は何もしない。

どの基板を動かすときも、部品のブロックの命令は**命令の記録**（レッスンの「できた」の判定に使う）に、通常のブロックと同じ形で残す
（`studuino-parts-log.js`。形と決まりは `docs/extension-smalrubot-s1/README.md` の「命令とセンサーの値の記録」）。

通常の練習用の基板に写すときの決まり:

- LED（A0・A1）、DC モーター（M1・M2）、アームのサーボ（D10）、センサー（A2・A4〜A7）を動かす・読む。
  ブザー・温度センサー・ボタンは通常の基板に無いので何もしない（値は 0 / 偽）。
- DC モーターの速さは、回っていればすぐ変わる（ライブラリの DCMotorPower と同じ）。通常のブロックの速さと同じ値を使う
  （はじめは 50%）。ブレーキと惰性は、どちらも「止める」。
- アームのサーボは、通常のブロックのアームと同じ角度。タッチセンサーは、通常の基板の値が 0 のとき「押した」（実機と同じ）。

| ブロック | ファームウェアのコマンド |
|---|---|
| DC モーターの速さ | `dc_motor_power`（!42。% を 0〜255 に変えて送る。255 × % ÷ 100 を四捨五入） |
| DC モーターの正転・逆転、ブレーキ・惰性 | `dc_motor_control`（!43。0 = 正転・1 = 逆転・2 = ブレーキ・3 = 惰性） |
| サーボモーター・予約したサーボモーターを動かす | `servo_motor`（!44）。M 秒で動かすときは練習用の基板と同じく少しずつ送る（同じ角度は送り直さない） |
| LED | `led`（!51） |
| 光センサー・音センサー・赤外線センサー | `get_light_sensor_value`（!62）・`get_sound_sensor_value`（!63）・`get_ir_photoreflector_value`（!64） |
| タッチセンサー・ボタン | `get_touch_sensor_value`（!61。0 = 押した）。ボタンもライブラリの読み方が同じなので、このコマンドで読む |
| ブザー・温度センサー | **ファームウェアにコマンドが無い**ので、つないだ実機では何もしない（温度センサーは 0）。書きこめば動く |

- **DC モーターの既定の速さは 50%**: 速さを決めずに向きだけを決めたときの速さは、スモウルビーが 50% に決める
  （速すぎると困るため。通常モードのはじめの速さと同じ）。値は 1 か所の定数
  （`dc-motor-speed.js` の `DEFAULT_DC_MOTOR_SPEED`）にし、次の全部が同じものを使う。
  - 通常のブロックの速さのはじめの値（実機・通常の練習用の基板）と、「DC モーターの速度を (%) にする」の既定の値。
  - 部品のブロックの「速さを (%) にする」の既定の値と、Ruby の `speed=` の既定。
  - Studuino モードの練習用の基板の DC モーターのはじめの速さ。
  - つないだ実機の部品のブロック: 速さは通常のブロック（左 = M1・右 = M2）と共有し、向きを送る前にいまの速さを送る
    （通常のブロックと同じ）。速さを決めずに向きだけを送れば 50%（128）で回り、通常の練習用の基板と同じ速さになる。
  - **書きこむプログラム**: 構文木の `main` の初めに、割り当てた DC モーターのポートごとに
    `dc_motor_speed`（128 = 50%）を足す（`dcMotorSpeedPrelude`）。Studuino のライブラリの初めの値に任せず、
    向きだけを決めても練習用の基板と同じく回るようにして、誤解がないようにする。足すのは GUI で、Lambda は変えない。
- **速さの単位は %**: 部品のブロックの速さ（ブロック・Ruby・練習用の基板）は、通常のブロック（「左のDCモーターの速度を
  (n) (%) にする」）と同じ 0〜100 %。アーテックロボの拡張機能と同じ単位にそろえ、同じ作品の中で 2 つの単位が混ざらないようにする。
  ライブラリの DCMotorPower（0〜255）に変えるのは、実機へ送るとき（`speedToPower`）と構文木を作るとき（`percentToPower`）だけで、
  計算は通常のブロックと同じ（255 × % ÷ 100 を四捨五入）。構文木の `dc_motor_speed` は 0〜255 のままなので、Lambda は変えない
  （式のときは × 2.55 の式にし、範囲は C++ の `sr_clamp` が収める）。
- サーボモーターがアームと同じポートなら、通常のブロックのアームの角度もそろえる。
- ブザーと温度センサーをつないで動かすには、ファームウェアにコマンドを足す必要がある（後の作業）。

### 標準のブロック（Scratch のブロックをそのまま使う）

| カテゴリ | ブロック（opcode） |
|---|---|
| イベント | 旗が押されたとき（`event_whenflagclicked`）。**1 つだけ**（M4） |
| 制御 | `control_wait` / `control_repeat` / `control_forever` / `control_if` / `control_if_else` / `control_wait_until` / `control_repeat_until` |
| 演算 | `operator_add` / `operator_subtract` / `operator_multiply` / `operator_divide` / `operator_random` / `operator_gt` / `operator_lt` / `operator_equals` / `operator_and` / `operator_or` / `operator_not` / `operator_mod` / `operator_round` |
| 調べる | `sensing_timer` / `sensing_resettimer` |
| 変数 | `data_setvariableto` / `data_changevariableby` / `data_variable`（**数値だけ**） |
| ブロック定義 | `procedures_definition` / `procedures_prototype` / `procedures_call` / `argument_reporter_string_number` / `argument_reporter_boolean`（引数は数と真偽だけ・再帰は使えない。下の「ブロック定義を使う」） |

- この一覧の正は `packages/scratch-gui/src/lib/studuino-mode.js` の `STUDUINO_ALLOWED_BLOCKS`
  （パレットの絞り込みも、使えないブロックの印も、この一覧を使う。部品のブロックはここに足す）。
- パレット: 上のカテゴリだけを出す。「変数」は「変数を作る」と数値の変数のブロック（表示・非表示は出さない）だけ、
  「ブロック定義」は「ブロックを作る」と呼び出しのブロックを出す（「ブロックを作る」の画面は Scratch のものをそのまま使う）。
  リスト・拡張機能のカテゴリ（アーテックロボを含む）は出さない。いまのアーテックロボのブロック
  （ポートが決まっている通常モードのもの）は書きこみでは使わないので出さない。部品のブロックができたら、
  アーテックロボのカテゴリに部品のブロックだけを出す。
- パレットの絞り込みは日本語モード・レッスンのチャレンジより優先する（作品で使えるのがこのブロックだけのため）。
- 使えないもの: クローン・すべてを止める・文字列の演算（つなぐ・文字・長さ・含む）・数学の関数
  （絶対値・平方根など）・変数の表示/非表示（モニターは基板に無い）・見た目・音・ペン・メッシュなど。
- 変数は数値として扱う。文字列を入れている（例: 「にする」に文字を入れた）ブロックは使えないブロック扱い（S6）。

### 第 2 弾

- **リスト**（数値のリスト。大きさの上限つき）と **「ブロックを作る」**（定義と呼び出し）。
- 第 1 弾に入れない理由: C++ にしたときの配列の大きさ・引数の型・再帰の扱いが重く、構文木と Lambda の検査も増える。
- 構文木のスキーマは、第 2 弾で `lists` / `functions` を足せる形にしておく（下の「構文木」）。
- 「ブロックを作る」は使えるようにした（Lambda は `functions` と `call` を受け付け、ブラウザは定義と呼び出しを構文木に入れる。
  下の「ブロック定義を使う」と「ブロック定義」）。リストは、まだ使えない。

### ブロック定義を使う（#3162）

「前に進む」「後ろに進む」「スピンする（秒）」のように、いくつかのブロックを 1 つにまとめられる。

![「前に進む」「後ろに進む」「スピンする（秒）」をブロック定義で作り、旗の下から呼んでいるところ（1300×600）](screenshots/0801-procedures-blocks-1300x600.png)

- パレットの「ブロック定義」の［ブロックを作る］で作る。ラベル（文字）は自由に入れてよい。
- **引数は「数か文字」と「真偽」**。「数か文字」の引数に入れられるのは数だけで、文字を入れると使えないブロックの印が付く
  （`string_value`。「数を入れるところに文字が入っています」）。
- **自分を呼ぶ定義（再帰）は使えない**。自分を呼ぶ・ほかの定義を通して自分に戻る呼び出しに印が付く（`recursive_call`）。
  書きこむときは、書きこみのモーダルの一覧に「直す」として出る。押すと、自分を呼んでいるブロックへ移る。

  ![「前に進む」の中で「前に進む」を呼んだときの一覧（1366×900）](screenshots/0803-write-notice-recursive-call-1366x900.png)

  ![一覧の項目を押して、自分を呼んでいるブロックへ移ったところ（1366×900）](screenshots/0804-write-notice-recursive-call-jump-1366x900.png)
- 旗の下から（定義を通して）呼ばれる定義だけを書きこむ。呼ばれない定義は、ほかのスクリプトと同じくコメントの扱い
  （検査しない・印を付けない）。定義の無い呼び出しは、Scratch と同じく何もしない。定義の外に置いた引数のブロックは 0 と偽。
- 上限: 定義の数 32・1 つの定義の引数 8・呼び出しの深さ 8（定義から定義を呼ぶ段の数）。こえたら `too_large` の印
  （`too_many_functions` は 33 個目を呼ぶブロック、`too_many_arguments` と `too_deep_calls` は定義のブロック）。
- 「画面を再描画せずに実行する」は見ない（基板には画面が無い）。
- Ruby では `def` と呼び出しで書く（下の「Ruby」の「ブロック定義」。「前に進む」「後ろに進む」「スピンする」の例もそこ）。
  再帰と文字の引数は、Ruby → ブロックの変換のエラーになる。

## ポートの設定（入出力の設定・S2）

ポートは基板で決まっているので、**ポートごとに、つなぐ部品の名前をドロップダウンから選ぶ**。
自由な名前は入力させない。

### ポートごとに選べる部品

| ポート | 選べる部品 |
|---|---|
| D2 / D4 / D7 / D8 / D9 / D10 / D11 / D12 | サーボモーター |
| M1 / M2 | DC モーター |
| A0 / A1 / A2 / A3 | 光センサー・音センサー・赤外線センサー（フォトリフレクタ）・温度センサー・タッチセンサー・LED・ブザー・ボタン |
| A4 / A5 | 光センサー・音センサー・赤外線センサー（フォトリフレクタ）・温度センサー・タッチセンサー・LED・ブザー（ボタンは選べない） |
| A6 / A7 | 光センサー・音センサー・赤外線センサー（フォトリフレクタ）・温度センサー（アナログ入力専用のピン） |

- どのポートも「つながない」（未選択）を選べる。はじめはロボットカーの配線（下の「保存の形」）。
- A0〜A3 は基板の十字ボタンとつながっているので「ボタン」が選べる。
- **A0〜A3 に入力の部品（タッチセンサーなど）を差すと、同じポートの十字ボタンと入力を分け合う**。
  たとえば A2 にタッチセンサーを差すと、タッチセンサーを押しても十字ボタンの A2 を押しても、同じように「押された」になる。
  これは Studuino の仕様で、直すものではない。ライブラリの関数リファレンスでは、ボタンを読む `GetPushSwitchValue` が使えるのは
  A0〜A3 だけで、タッチセンサーの `GetTouchSensorValue` も同じデジタルの入力を読み、どちらも 0 が「押した」になる。
  十字ボタンと別々に使いたい入力の部品は、A4・A5（アナログのセンサーは A6・A7 も）に差す。
- 部品の内部の名前（構文木・保存・Ruby で使う）:

| 部品 | 内部の名前 | ライブラリの部品 ID |
|---|---|---|
| サーボモーター | `servo_motor` | （`InitServomotorPort`） |
| DC モーター | `dc_motor` | （`InitDCMotorPort`） |
| LED | `led` | `PIDLED` |
| ブザー | `buzzer` | `PIDBUZZER` |
| 光センサー | `light_sensor` | `PIDLIGHTSENSOR` |
| 音センサー | `sound_sensor` | `PIDSOUNDSENSOR` |
| 赤外線センサー（フォトリフレクタ） | `ir_photoreflector` | `PIDIRPHOTOREFLECTOR` |
| 温度センサー | `temperature_sensor` | `PIDTEMPERATURESENSOR` |
| タッチセンサー | `touch_sensor` | `PIDTOUCHSENSOR` |
| ボタン | `push_switch` | `PIDPUSHSWITCH` |

### 入出力の設定のモーダル（実装）

- 開き方は 3 つ: Studuino モードのパレットの先頭の「アーテックロボ」のカテゴリの［入出力の設定］ボタン
  （「変数を作る」と同じ形のボタン）、モードに入った直後に自動で 1 回、メニューバーの「アーテックロボ」の
  メニュー（Studuino モードでは「入出力の設定」、通常モードでは「入出力を確かめる」）。
- **通常モードは確かめるだけ**。通常モードはいつも決まったポート（ロボットカーの配線）で動くので、題を「入出力を確かめる」にし、
  **決まったポートを見せる**（作品に残っている Studuino モードの割り当ては見せない。Studuino モードにすると、またそれが見える）。ポートは押せず、
  ボタンは［閉じる］1 つ。上に「つないで動かすときは、アーテックロボの決まった割り当てで動きます。ここでは変えられません。
  変えたいときは、Studuino モードに切り替えてください」と出す（この割り当てで動くとは書かない）。
- **Studuino モードは部品の絵のタイルで選ぶ**。左に D2〜D12・M1・M2、右に A0〜A7 を、それぞれ 2 列に並べる
  （ポートの枠は 44px 以上の高さ。ポート名・部品の小さな絵・部品の名前）。ポートを押すと、下に
  「<ポート> につないだ部品を選ぶ」のタイルが開き、そのポートにつなげる部品と「つながない」が並ぶ。
  タイルを押すと選んで閉じる。ただし補正値のある部品（D のサーボモーター・M の DC モーター）を選んだときは、
  下の補正値が見えるように開いたままにする。同じポートをもう一度押すと閉じる。
- 部品の絵は `src/components/studuino-port-settings-modal/part-picture.jsx`。10 種類とも線の絵で、写真は使わない
  （写真は質がそろわず、小さいと見分けにくかった）。DC モーターは「箱と軸のまわりを回り続ける矢印」、サーボモーターは
  「箱と角度の弧と腕（ここまで回って止まる）」で、動き方の違いで見分けられるようにした。練習用の基板のパネルも同じ絵を使う
  （`PartIcon`）。
- まん中には、本体の線の絵（`board-picture.jsx`）を置く。写真のように細かくはせず、ポートの差しこむ場所
  （左の D9〜D12・D2〜D8、右の M1・M2、下の A4〜A7・A0〜A3）が分かることだけを目指した。
- ポートを押したとき（開いたポート）と、マウスを乗せたとき・キーボードでフォーカスしたとき（`:focus-visible`）は、
  本体の絵のそのポートの差しこむ場所を紫の枠と淡い塗りで光らせる（点滅しない）。乗せているポートが先に出る。
  マウスやタッチで押して移ったフォーカスと、指（タッチ）の「乗せる」では光らせない（iPad でポートをもう一度押して
  閉じたら、光も消える）。確かめるだけの画面（通常モード）には開く操作が無いので、指で押したポートを光らせる。
  A0〜A3 にボタンを割り当てているときは、
  本体の十字のボタンも光らせる。通常モード（確かめるだけ）でも、乗せたポートの場所を示す。場所は絵の中の目安
  （`board-picture.jsx` の `PORT_SPOTS`）。色と大きさの決まりは
  [`../design-system/extension-modals.md`](../design-system/extension-modals.md) の「入出力の設定」。
- モーダルの幅は 1000px（授業 PC の 1300×600 に収まる。ポートを 2 列にして縦を抑えた）。本文は画面の高さに
  合わせてスクロールし、ボタンの段は下に貼りつく。開いたタイルは見える所へ寄せる。

![入出力の設定のモーダル](screenshots/0101-port-settings.png)
- ボタンは ［決定］（主）・［やめる］ と、左下の目立たないリンク「すべて「つながない」にする」（補正値も消える）。
  ［決定］で保存して閉じる。
- 変えたあとに × や［やめる］で閉じようとすると、ボタンの段が紫の確認（「変えた内容を捨てますか？」
  ［もどる］［捨てて閉じる］）に変わる（黙って捨てない）。確認を出したら、フォーカスを消さない方の［もどる］へ移す
  （モード切替のダイアログと同じ）。［もどる］で確認を閉じたら、フォーカスを［やめる］へ戻す（モード切替のダイアログも、
  確認の［やめる］で閉じたら「すべて消して切り替える…」のリンクへ戻す）。何も変えていなければそのまま閉じる。
- 下に商標の表記（「Studuino®（スタディーノ）は株式会社アーテックの登録商標です。」）。

| data-testid | 要素 |
|---|---|
| `menu-smalrubot-s1-mode-normal` | メニューの「つないで動かす」（中の `role="menuitemradio"` に `aria-checked`） |
| `menu-smalrubot-s1-mode-studuino` | メニューの「書きこんで動かす」（同上） |
| `menu-smalrubot-s1-mode-chip` | メニューバーの「アーテックロボ」の横の、いまの使い方の札 |
| `studuino-write-button` | 書きこんで動かすときだけ出る、旗・停止の右の「Studuino に書きこむ」のボタン（押すと書きこみのモーダルを開く） |
| `menu-smalrubot-s1-port-settings` | メニューの「入出力の設定」（通常モードでは「入出力を確かめる」） |
| `studuino-port-settings-modal` | モーダルの本文 |
| `studuino-port-settings-port-<ポート>` | ポートの枠（ポートは小文字。例 `-d9`・`-a6`）。`data-part` に部品のキー（つながないは空）。Studuino モードではボタン（`aria-expanded`） |
| `studuino-port-settings-picker` | 開いたポートのタイルの段 |
| `studuino-port-settings-board` | 本体の絵（`svg`） |
| `studuino-port-settings-board-spot` | 本体の絵の上のポートの差しこむ場所の光（示すポートがあるときだけ。`data-port` にポート名） |
| `studuino-port-settings-board-button-spot` | 本体の十字のボタンの光（示すポートが A0〜A3 でボタンを割り当てているときだけ） |
| `studuino-port-settings-part-<部品のキー>` | 部品のタイル（「つながない」は `-none`。`aria-pressed`） |
| `studuino-port-settings-calibration-<ポート>` | 補正値の入力（タイルの段の下。`-m1`・`-d9` など） |
| `studuino-port-settings-clear-all` | リンク「すべて「つながない」にする」 |
| `studuino-port-settings-cancel` | ［やめる］ |
| `studuino-port-settings-assign` | ［決定］ |
| `studuino-port-settings-discard-confirm` | 変えたまま閉じるときの確認 |
| `studuino-port-settings-keep` / `studuino-port-settings-discard` | 確認の［もどる］／［捨てて閉じる］ |
| `studuino-port-settings-readonly-note` | 通常モードの「ここでは変えられません」 |
| `studuino-port-settings-close` | 通常モードの［閉じる］ |

### ブロックのドロップダウン

- 部品のブロックのドロップダウンには、その種類の部品を割り当てたポートだけを出す。表示は「光センサー (A6)」の形。
  メニューの値はポート名（`A6`）。作品の中で割り当てていないポートを指しているブロックがあれば、そのポートも足す。
- その種類の部品を 1 つも割り当てていなければ、そのブロックはパレットに出さない。

### 割り当てを外したとき（S5）

- ブロックで使っているポートでも、外したり別の部品に変えたりできる。
- そのポートを使うブロックは **使えないブロックと同じ印** になり、書きこみを止める（M6 と同じ流れ）。
  割り当てをもどせば印は消える。

### 補正値

- **DC モーター**: M1・M2 の最大の速さの割合（0〜100%、はじめは 100）。左右のタイヤの速さをそろえるため。
- **サーボモーター**: D2〜D12 それぞれの角度のずれ（−15〜15 度、はじめは 0）。
- 入出力の設定のモーダルで変えられる。**置き場所は、ポートを押して開いたタイルの段の下**（そのポートに
  DC モーター・サーボモーターを選んであるときだけ数の入力が出る）。部品を変えたり外したりすると、そのポートの補正値は
  はじめの値にもどる（前の部品の補正値を引き継がない）。範囲の外の値は範囲に収め、整数に丸める。
- 書きこみのとき、構文木の `calibration` に入れ、C++ の `SetDCMotorCalibration` / `SetServomotorCalibration` になる。

## 保存の形（S10）

プロジェクトの JSON（`project.json`）に **`extensionStorage`**（TurboWarp と同じ形）を足し、
ポートの設定・補正値・Studuino モードかどうかを入れる。

```json
{
  "targets": [ ... ],
  "meta": { ... },
  "extensionStorage": {
    "smalrubotS1": {
      "version": 1,
      "mode": "studuino",
      "ports": { "D9": "servo_motor", "M1": "dc_motor", "A0": "led", "A6": "light_sensor" },
      "calibration": {
        "dcMotor": { "M2": 90 },
        "servoMotor": { "D9": -5 }
      }
    }
  }
}
```

- 置き場所はトップレベル（ステージの target ではない）。Studuino の設定は作品に 1 つだけなので。
- キーは拡張機能の ID（`smalrubotS1`）。TurboWarp の `extensionStorage` も拡張機能の ID をキーにする。
- **いまのキー `smalrubotS1` はそのまま使う。これから新しく足すキーは `studuino` にする**（S5）。
  `smalrubotS1` は将来なくして `studuino` へ移す（移し方は別の Issue で決める）。
- **既定の設定（通常モード・ロボットカーの配線・補正なし）と同じなら書かない**。通常の作品の project.json は変わらない。
  ロボットカーの配線: M1・M2 = DC モーター、D10 = サーボモーター、A0・A1 = LED、A2 = タッチセンサー、
  A4・A5 = 赤外線センサー（フォトリフレクタ）、A6 = 光センサー、A7 = 音センサー。
- `mode`: `"studuino"` なら Studuino モードの作品。読みこんだらそのモードで開く。キーが無い・`mode` が
  ほかの値なら通常モード。
- `ports`: 割り当てたポートだけを、ポートの表の順（D2〜D12・M1・M2・A0〜A7）に書く。値は上の「部品の内部の名前」。
  `ports` が無いときはロボットカーの配線、`{}` なら「どこにもつながない」。知らないポート・ポートに合わない部品は読むときに捨てる。
- `calibration`: はじめの値（DC モーター 100・サーボ 0）のものは書かない。範囲の外の値は読むときに範囲に収める（整数に丸める）。
- `version`: 形を変えるときに上げる。知らない `version` は読めるところだけ読み、通常モードで開く（GUI が知らせる）。
- 書く場所は upstream のファイル（scratch-vm の `serialization/sb3.js`）。**マーカーつきで小さく足す**
  （`docs/maintenance/smalruby-markers-vm.md` に載せる）。
- 本家の Scratch は知らないキーを無視して読む（保存し直すと消える）。

## Ruby（S3）

Studuino モードでも Ruby で書ける。ポートの設定は、ステージの先頭の `studuino do ... end` の中で部品を宣言する。
プログラムは `studuino.<部品>` で部品を呼ぶ。同じ種類の部品が 2 つ以上あるときだけ、`studuino.<部品>(:<ポート>)` とポートを書く。

### 書き方の決め方

決める前に、従来の書き方（`class Studuino` と `studuino.light_sensor_a6`）と新しい書き方を並べて比べた（EPIC #3033 の API の提案のページ）。
決めるときに大事にしたことは次のとおり。

- **gem として作れること**: 呼び出しの名前にポートを入れない。`light_sensor_a6` のような名前は、ポートの数だけメソッドが要る。
  部品の種類ごとに 1 つのメソッドにして、ポートは引数で渡す。
- **Ruby らしい書き方**: 宣言は Rails の `has_many` のように、ブロックの中に 1 行ずつ書く（`studuino do ... end`）。
  gem では `class Stage < Smalruby3::Stage` の中の `studuino do ... end` になる。
- **長すぎず、略さない**: ポートが 1 つしかない部品はポートを書かない（`studuino.light_sensor`）。
  `p` のような略語は使わない。
- **初期化を 1 か所にする**: 宣言はステージだけに書く（スプライトに書くとエラー）。
- **ブロックとの変換がやさしい**: キーワード引数を使わない（補正値の `calibration:` だけは宣言の行に残す）。

### 宣言

- ステージのスクリプトの先頭に `studuino do ... end` を 1 つだけ書き、中に部品ごとに `<部品の内部の名前> :<ポート>` を 1 行ずつ書く。
- **補正値**: 宣言の後ろのキーワード引数で書く。はじめの値のときは書かない。
  `dc_motor :M1, calibration: 90` / `servo_motor :D9, calibration: -5`

### 部品の呼び出しとポート

- その種類の部品が **1 つだけ** つながっているときは、ポートを書かない: `studuino.light_sensor`、`studuino.dc_motor.speed = 80`。
- **2 つ以上** つながっているときは、シンボルでポートを書く: `studuino.led(:A0).on`、`studuino.dc_motor(:M1).speed = 80`。
- ブロック → Ruby は、その種類の部品がちょうど 1 つつながっていて、それがブロックのポートのときだけポートを省く。
  ほかのとき（2 つ以上・ブロックのポートに部品がない）は、いつもポートを書く。
- Ruby → ブロックは、どちらの形も読む。ポートを省いたのに、その種類の部品が 2 つ以上・1 つもないときはエラー。
  ポートがシンボルでない（`studuino.led("A0")`）ときもエラー。

### 例

ポートの設定は、**ステージ**の Ruby に書く（ブロックの「入出力の設定」で決めてもよい）。

```ruby
# ステージ
studuino do
  servo_motor :D9
  dc_motor :M1
  dc_motor :M2, calibration: 90
  led :A0
  touch_sensor :A2
  light_sensor :A6
end
```

部品を動かすプログラムは、スプライトの Ruby に書く。

```ruby
# スプライト
when_flag_clicked do
  loop do
    if studuino.light_sensor < 300
      studuino.led.on
    else
      studuino.led.off
    end
    if studuino.touch_sensor.pressed?
      studuino.servo_motor.angle = 90
      studuino.dc_motor(:M1).speed = 80
      studuino.dc_motor(:M1).forward
      sleep(1)
      studuino.dc_motor(:M1).brake
    end
  end
end
```

### 部品のメソッド

部品（`studuino.<部品>` か `studuino.<部品>(:<ポート>)`）に続けて書くメソッドがブロックになる。下の表は、その種類の部品が 1 つだけのときの形。

| 部品のブロック（opcode） | Ruby |
|---|---|
| `studuinoDcMotorSpeed`（`PORT`, `SPEED`） | `studuino.dc_motor.speed = 80` |
| `studuinoDcMotorDirection`（`DIRECTION`: `normal` / `reverse`） | `studuino.dc_motor.forward` / `studuino.dc_motor.backward` |
| `studuinoDcMotorStop`（`MODE`: `brake` / `coast`） | `studuino.dc_motor.brake` / `studuino.dc_motor.coast` |
| `studuinoServo`（`PORT`, `ANGLE`） | `studuino.servo_motor.angle = 90` |
| `studuinoServoReserve`（`PORT`, `ANGLE`） | `studuino.servo_motor.reserve(90)` |
| `studuinoServoMoveReserved` | `studuino.move_reserved_servo_motors`（部品でなく `studuino.` のメソッド） |
| `studuinoServoMoveReservedIn`（`SECS`） | `studuino.move_reserved_servo_motors(1)`（秒はうしろの数。通常モードの `studuino.bend_arm(90, 1)` と同じ） |
| `studuinoLed`（`STATE`: `on` / `off`） | `studuino.led.on` / `studuino.led.off` |
| `studuinoBuzzerOn`（`PORT`, `PITCH`） | `studuino.buzzer.on(440)` |
| `studuinoBuzzerOff`（`PORT`） | `studuino.buzzer.off` |
| `studuinoLightSensor` / `studuinoSoundSensor` / `studuinoIrPhotoreflector` / `studuinoTemperatureSensor`（`PORT`） | `studuino.light_sensor` / `studuino.sound_sensor` / `studuino.ir_photoreflector` / `studuino.temperature_sensor`（値） |
| `studuinoTouchSensorPressed` / `studuinoButtonPressed`（`PORT`） | `studuino.touch_sensor.pressed?` / `studuino.push_switch.pressed?`（真偽） |

- メニューの引数（`PORT` など）は、いまはブロックのフィールドとして読み書きする（いまの拡張機能のブロックと同じ）。
  部品のブロックでメニューが影のブロックになったら、`src/lib/studuino-ruby/studuino-ruby.js` の `MENU_FORM` だけを変える。
- ポートが空の部品のブロックは、その種類の既定のポート（ロボットカーの配線など）で書き出す（`FALLBACK_PORTS`）。
- ふりがなは書いたとおり: `studuino.light_sensor` の上に「光センサー」、`studuino.led(:A0)` の上に「LED(A0)」。
  `studuino.move_reserved_servo_motors` には「予約したサーボモーターを動かす」。補完（スニペット）は第 1 弾では足さない。

### ブロック定義（`def`・#3162）

ブロック定義は、いまの Ruby（v2）の `def` と呼び出しの形をそのまま使う（Studuino モードのための新しい書き方は作らない）。
ブロック → Ruby → ブロックの行き来で、定義・引数（数か文字・真偽）・呼び出しは変わらない。

ポートの設定は、上の「例」と同じく**ステージ**に書く（入出力の設定で M1 と M2 に DC モーターを選んでもよい）。

```ruby
# ステージ
studuino do
  dc_motor :M1
  dc_motor :M2
end
```

```ruby
# スプライト
def 前に進む
  studuino.dc_motor(:M1).forward
  studuino.dc_motor(:M2).forward
end

def 後ろに進む
  studuino.dc_motor(:M1).backward
  studuino.dc_motor(:M2).backward
end

def スピンする(秒)
  studuino.dc_motor(:M1).forward
  studuino.dc_motor(:M2).backward
  sleep(秒)
  studuino.dc_motor(:M1).brake
  studuino.dc_motor(:M2).brake
end

when_flag_clicked do
  前に進む
  sleep(1)
  後ろに進む
  sleep(1)
  スピンする(2)
end
```

![スプライトの Ruby（Ruby の表示・1300×900）](screenshots/0802-procedures-ruby-1300x900.png)

- 真偽の引数は、ほかの Ruby と同じく `if 光る` のように条件に使うと真偽の引数になる（`光って進む(0.5, true)`）。
- 「画面を再描画せずに実行する」（`without_screen_refresh def ...`）も書けるが、基板では意味が無い（同じ C++ になる）。
- **基板に書きこめない形は、Studuino モードの Ruby → ブロックの変換のエラーにする**:
  - 自分を呼ぶ定義（再帰）。ほかの定義を通して自分に戻るときも同じ。エラーの場所は、輪を閉じる呼び出しの行。
  - 引数に文字を入れた呼び出し（`スピンする("すこし")`）。数の文字（`"2"`）はブロックと同じく数として通す。
- どちらも、ブロックの「使えないブロックの印」（`recursive_call` / `string_value`）と同じ判断にする。変換したブロックから
  構文木を作り（`buildStuduinoIr`）、ブロック定義の呼び出しに付いた印だけをエラーにする
  （`src/lib/ruby-to-blocks-converter/studuino-mode.js` の `_rejectStuduinoProcedureCalls`）。そのため、旗の下から呼ばれない定義は、
  ブロックと同じく検査しない。ほかの使えないブロック（`say` など）は、これまでどおりエラーにせず、ブロックの印で知らせる。
- 通常モードのコードは検査しない（つないで動かすときは、ほかの作品と同じく再帰も文字の引数も使える）。

### 決まりごと

- `studuino do ... end` は **ステージのスクリプトの先頭に 1 つだけ**。Ruby → ブロックの変換では、これを読んで
  ポートの設定（`extensionStorage`）を置きかえ、ブロックには出さない。ブロック → Ruby では保存されたポートの
  設定から書き出す（ポートの表の順。はじめの値の補正値は書かない。部品が 1 つも無ければ中が空）。
- **`studuino do` がある Ruby は Studuino モードの作品** として扱う（変換すると Studuino モードになる）。
- 宣言が無いコード（スプライト、通常モード、宣言を消したステージ）は、**いまの作品のポートの設定を宣言とみなす**。
  ステージから宣言を消しても設定とモードは変わらない（通常モードに戻すのはモードの切り替えで行う）。
  Studuino モードでは、ステージの Ruby にまた宣言が書き出される。
- **通常モード** では、部品はいつも決まったポート（ロボットカーの配線: LED は A0・A1、DC モーターは M1・M2 など）にあるとみなす。
  `studuino.light_sensor` は書けるが、LED や DC モーターはポートを書く（`studuino.led(:A0).on`）。
  通常モードでは入出力の設定を使わないので、決まったポートに無い部品のエラーは「studuino do ... end に書く・入出力の設定で選ぶ」
  ではなく、決まったポートを案内する（`studuino.led(:A3)` →「LED は A0・A1 だけにつないでいます。`studuino.led(:A0)` のように」）。
  決まったポートに 1 つも無い部品（`studuino.buzzer` など）は「通常モードでは使えない。使うときは『書きこんで動かす』にする」と出す。
- 通常モードの書き出しも `studuino.` になる（[`docs/extension-smalrubot-s1/`](../extension-smalrubot-s1/) の
  「Ruby の書き方」）。名前はぶつからない。通常モードの命令はブロックの名前（`studuino.turn_led_on(:left)`・
  `studuino.control_motor(:M1, :normal)` など）で、部品の名前（`led`・`dc_motor`）を使わない。
  まだ読む古い `studuino.led("left", true)`（引数 2 つ）も、部品の `studuino.led(:A0)`（引数 0 か 1 つ）と引数の数で分かれる。
- **Studuino モードのコードで通常モードの呼び出し**（`studuino.action(...)`・`smalrubot_s1.led(...)` など）は変換のエラー
  （つないで動かすときのブロックで、Studuino モードでは使えないため）。部品の呼び出しは通常モードでも変換する
  （ブロックは 1 組・M2。使えるかの印は部品のブロックの側で決める）。
- 変換のエラー: つないでいないポートの部品を呼んだ（`studuino.led(:A1)` で A1 に LED がない）・ポートに合わない部品
  （`led :A6`・`studuino.led(:A6)`）・ポートを省いたのにその部品が 2 つ以上か 1 つもない・ポートがシンボルでない・
  知らない部品（`lamp :A0`）・知らないポート・同じポートを 2 回宣言・部品の宣言でない行・範囲の外か整数でない補正値・
  補正値の無い部品の `calibration:`・ステージ以外や一番外でない `studuino do`・2 つ以上の `studuino do`・
  旗の下から呼ばれる定義の再帰と、その呼び出しの文字の引数（上の「ブロック定義」）。
- エラーの文の中の部品の名前は、画面の部品の名前（入出力の設定と同じ「LED」「ブザー」「光センサー」。言語ごとの訳）にする
  （`studuino.buzzer` →「ブザーを使えません」）。Ruby のコードの例（「studuino do ... end に `led :A3` と書く」
  「`studuino.led(:A0)` のように」「`calibration:` を書けるのは `dc_motor` と `servo_motor`」）は Ruby の名前のまま。
  訳は `src/lib/studuino-ruby/studuino-part-messages.js` を入出力の設定の画面と変換器で共有する。
- 従来の書き方（`class Studuino`・`studuino.light_sensor_a6`）は読まない（Studuino モードはまだ公開していないため）。
- 「旗が押されたとき」は既存の `when_flag_clicked do` のまま。2 つ以上なら警告（M4）。
- 宣言はコメント（`@ruby:*`）には持たない。保存の形が `extensionStorage` なので（`docs/ruby-editor/bridging-patterns.md` の P21）。

## 構文木（Studuino IR・S6）

ブラウザがブロックから作り、Lambda に送る JSON。**数値と真偽だけ** を扱う（変数は数値。文字列は使えないブロック扱い）。

### 全体

```json
{
  "version": 1,
  "board": "studuino",
  "ports": { "M1": "dc_motor", "D9": "servo_motor", "A0": "led", "A6": "light_sensor", "A2": "touch_sensor" },
  "calibration": { "dcMotor": { "M1": 100, "M2": 100 }, "servoMotor": { "D9": 0 } },
  "variables": [{ "id": "v0", "init": 0 }],
  "main": [
    { "op": "forever", "body": [
      { "op": "if",
        "cond": { "op": "<", "a": { "op": "sensor", "kind": "light_sensor", "port": "A6" }, "b": { "num": 300 } },
        "then": [{ "op": "led", "port": "A0", "on": true }],
        "else": [{ "op": "led", "port": "A0", "on": false }] },
      { "op": "change", "var": "v0", "by": { "num": 1 } },
      { "op": "wait", "secs": { "num": 0.5 } }
    ] }
  ]
}
```

- `main`: 「旗が押されたとき」の下の文の配列。
- 文は `op` を持つオブジェクト。式は `{ "num": <数値> }` / `{ "bool": <真偽> }` / `{ "var": "<変数の ID>" }` /
  `{ "op": ..., ... }` のどれか。
- **変数の ID は `v0`, `v1`, … にブラウザが置きかえる**。変数の名前（利用者の文字列）は送らない。
  ブロックの ID・座標・コメントも送らない（大きさを小さくし、作品の情報を出さない）。
- ポートの名前は `D2`〜`D12` / `M1` / `M2` / `A0`〜`A7` だけ。部品の種類は上の「部品の内部の名前」だけ。
- 第 2 弾で `lists`（数値のリスト）と `functions`（定義）を足す。`functions` は Lambda が受け付け、ブラウザも
  旗の下から呼ばれた定義を入れる（下の「ブロック定義」）。`lists` は、まだ知らないキーとして拒否する。
- `version` が知らない値なら Lambda は拒否する。

### 文の op と C++ の書き出し

`board` は `Studuino board;`（グローバルに 1 つ）。`E(x)` は式 `x` の書き出し。`P(port)` は下の「ポートの定数の表」。

| op | フィールド | C++ |
|---|---|---|
| `wait` | `secs` | `board.Timer((float)sr_clamp(E(secs), 0.0, 1000000.0));`（0 未満は 0） |
| `repeat` | `times`, `body` | `for (long sr_i0 = 0, sr_n0 = (long)sr_round(E(times)); sr_i0 < sr_n0; sr_i0++) { body }`（入れ子ごとに番号を進める） |
| `forever` | `body` | `for (;;) { body }` |
| `if` | `cond`, `then`, `else`（省略可） | `if (E(cond)) { then } else { else }` |
| `wait_until` | `cond` | `while (!E(cond)) { }` |
| `repeat_until` | `cond`, `body` | `while (!E(cond)) { body }` |
| `set` | `var`, `value` | `sr_v0 = E(value);` |
| `change` | `var`, `by` | `sr_v0 += E(by);` |
| `timer_reset` | — | `sr_timer_start = millis();` |
| `dc_motor_speed` | `port`, `speed` | `board.DCMotorPower(P(port), (byte)sr_round(sr_clamp(E(speed), 0.0, 255.0)));` |
| `dc_motor_dir` | `port`, `dir`（`normal` / `reverse`） | `board.DCMotorControl(P(port), NORMAL);` / `REVERSE` |
| `dc_motor_stop` | `port`, `mode`（`brake` / `coast`） | `board.DCMotorControl(P(port), BRAKE);` / `COAST` |
| `servo` | `port`, `angle` | `board.Servomotor(P(port), (byte)sr_round(sr_clamp(E(angle), 0.0, 180.0)));` |
| `servo_multi` | `items: [{port, angle}]`（1〜8 個・ポートは重ならない）, `msPerDegree`（省略可） | `board.AsyncServomotors(ports, degrees, n);`（`msPerDegree` があれば `SyncServomotors`。3〜255 の整数） |
| `led` | `port`, `on` | `board.LED(P(port), ON);` / `OFF` |
| `buzzer_on` | `port`, `pitch` | `board.BuzzerControl(P(port), ON, (word)sr_round(sr_clamp(E(pitch), 130.0, 4186.0)));` |
| `buzzer_off` | `port` | `board.BuzzerControl(P(port), OFF, 0);` |

### ブロック定義（`functions` と `call`・#3162）

「ブロックを作る」の定義と呼び出しは、C++ の関数にする（中身をブラウザで展開すると、呼ぶ回数だけコードが増えて
flash の 16KB にすぐ当たるため）。`functions` は省略でき、無い構文木はいままでと同じ C++ になる。

```json
{
  "functions": [
    { "id": "f0",
      "params": [{ "id": "a0", "type": "number" }, { "id": "a1", "type": "bool" }],
      "body": [
        { "op": "if", "cond": { "arg": "a1" }, "then": [{ "op": "led", "port": "A0", "on": true }] },
        { "op": "wait", "secs": { "arg": "a0" } } ] }
  ],
  "main": [{ "op": "call", "fn": "f0", "args": [{ "num": 0.5 }, { "bool": true }] }]
}
```

- **定義の ID は `f0`, `f1`, …、引数の ID は `a0`, `a1`, …**（引数の ID は定義ごと。`f0` の `a0` と `f1` の `a0` は別）。
  ブロックの名前・引数の名前（利用者の文字列）は送らない。
- 引数の型は `number`（「数か文字」の入力。C++ の `double`）と `bool`（真偽。C++ の `bool`）だけ。文字の値は使えない（`string_value`）。
- 文 `call`: `fn`（呼ぶ定義の ID）と `args`（引数の式。数も型も定義の `params` の順にそろえる）。C++ は `sr_f0(E(a0), E(a1));`。
- 式 `{ "arg": "a0" }`: その定義の引数の参照。型は引数の型。定義の外（`main`）やほかの定義の引数は参照できない。C++ は `sr_a0`。
- **再帰（呼び出しの輪）は使えない**。自分を呼ぶ・`f0` → `f1` → `f0` のような輪は、Lambda が `recursive_call` で拒否する
  （RAM が 1KB で、スタックがあふれると基板が止まるため）。
- 「画面を再描画せずに実行する」は基板では意味が無いので、構文木に入れない（どちらでも同じ C++）。
- C++ では、`sr_main()` の前に、すべての定義を宣言（`static void sr_f0(double sr_a0, bool sr_a1);`）してから定義する。
  後ろの定義を先に呼んでもよい。
- 上限（下の「上限」）: 定義の数 32・1 つの定義の引数 8・呼び出しの深さ 8（main から定義を呼ぶ段の数）。

### 式の op と C++ の書き出し

| op | フィールド | 型 | C++ |
|---|---|---|---|
| `+` `-` `*` `/` | `a`, `b` | 数値 | `(E(a) + E(b))` など |
| `%` | `a`, `b` | 数値 | `sr_mod(E(a), E(b))`（Scratch と同じく、割る数の符号にそろえる） |
| `round` | `a` | 数値 | `sr_round(E(a))`（Scratch と同じく 0.5 は切り上げ） |
| `random` | `a`, `b` | 数値 | `sr_random(E(a), E(b))`（両方が整数なら整数、そうでなければ小数。Scratch と同じ） |
| `<` `>` `=` | `a`, `b` | 真偽 | `(E(a) < E(b))` など |
| `and` `or` | `a`, `b` | 真偽 | `(E(a) && E(b))` / `(E(a) \|\| E(b))` |
| `not` | `a` | 真偽 | `(!E(a))` |
| `to_num` | `a`（真偽） | 数値 | `(E(a) ? 1.0 : 0.0)`（真偽のブロックを数の所に入れたとき） |
| `sensor` | `kind`, `port` | 数値 | `light_sensor` → `((double)board.GetLightSensorValue(P(port)))`、`sound_sensor` → `GetSoundSensorValue`、`ir_photoreflector` → `GetIRPhotoreflectorValue`、`temperature_sensor` → `GetTemperatureSensorValue`（どれも 0〜1023） |
| `button` | `kind`, `port` | 真偽 | `touch_sensor` → `(board.GetTouchSensorValue(P(port)) == 0)`、`push_switch` → `(board.GetPushSwitchValue(P(port)) == 0)`（**0 が「押した」なので反転する**） |
| `timer` | — | 数値 | `sr_timer()` = `(millis() - sr_timer_start) / 1000.0`（ライブラリにタイマーが無いので `millis()` で作る） |

- `sr_*` は、Lambda が C++ の先頭に入れる小さな補助関数（Scratch の計算の決まりに合わせるため）。
- 型の検査（数値の所に真偽を入れていないか）は Lambda でも行う。Scratch の真偽を数値の所に入れたブロック
  （`<>` を `( )` に入れる）のために、Lambda は `to_num` を受け付ける。ブラウザは、真偽のブロックを数の所に入れたら `to_num` にする
  （使えないブロックにはしない。Scratch と同じく真 = 1・偽 = 0）。
- 変数は C++ では `sr_v0` のように `sr_` を付ける。数値のリテラルは `300.0`・`(-3.0)` の形で書く。
- 温度は生の値（0〜1023）を返す。摂氏にするブロックを足すかは第 1 弾では決めない
  （摂氏 = ((値 ÷ 1024 × 3.3) − 0.5) ÷ 0.01）。

### ブラウザでの作り方（構文木の生成）

`packages/scratch-gui/src/lib/studuino-ir/` の純粋関数が、ステージと全スプライトのブロック
（VM の `target.blocks._blocks` の形）とポートの設定（`getStuduinoSettings(runtime)`）から構文木を作る。
Lambda の検査（`validateIr`）を必ず通る形にし、通らないものはブラウザで先に止める。

- `buildStuduinoIr({ targets, settings })` → `{ ok: true, ir, warnings }` か `{ ok: false, errors, warnings, usedFlag? }`。
  `warnings` は書きこみを止めない知らせ（`{ blockId, targetId, reason: 'string_initial_value', variable }`。
  `blockId` はその変数をはじめて使ったブロック、`variable` は変数の名前で、構文木には入れない）。
  `usedFlag` は旗が 2 つ以上のときに、電源を入れて動く 1 つ目の旗（`{ blockId, targetId }`）。
  `errors` の 1 つは `{ blockId, targetId, reason }`（GUI が「そのブロックへ移る」ために使う。上限のときは
  `detail` と `limit` も付く）。`buildStuduinoIrFromVm(vm, settings)` は VM の元の target（クローンを除く）から作る。
- `reason` は機械の名前。子ども向けの文言は、使えないブロックの印と書きこみのモーダルで付ける。

| `reason` | いつ |
|---|---|
| `no_flag` | 「旗が押されたとき」が 1 つも無い（`blockId` は null） |
| `too_many_flags` | 旗が 2 つ以上（2 つ目以降のそれぞれ） |
| `unsupported_block` | Studuino モードのブロックでない（ほかのハット・見た目・リスト・通常モードの部品のブロックなど） |
| `recursive_call` | ブロック定義が自分を呼ぶ（呼び出しの輪を閉じる呼び出しのブロック）。RAM が 1KB で、スタックがあふれると基板が止まるため |
| `string_value` | 数の所に数にできない文字がある（S6） |
| `not_boolean` | 真偽の所に数のブロックがある（Scratch では起きない） |
| `unknown_variable` | 変数が見つからない・リストの変数 |
| `port_not_assigned` | 入出力の設定で割り当てていないポート・ポートが空（S5） |
| `wrong_part` | そのポートに別の部品を割り当てている（S5） |
| `unknown_port` | ポートの名前を知らない |
| `unknown_value` | メニューの値を知らない（正転/逆転・ブレーキ/惰性・オン/オフ） |
| `too_large` | 上限をこえた。`detail` は `too_many_nodes` / `too_deep` / `too_many_variables` / `too_many_functions` / `too_many_arguments` / `too_deep_calls` / `too_many_bytes` |

決まりごと:

- **根は旗 1 つ**（M4）。旗の下だけを書きこむ。
- **旗の下にないスクリプト**（ほかのハットの下・ばらばらのブロック）は**コメントと同じ扱い**にする（S8）。
  検査しない・使えないブロックの印も件数も付けない・書きこまない・変数も数えない。旗の下（2 つ目以降の旗の下も）だけを検査する
  （Scratch でも旗では動かないので。通常の作品にほかのハットのスクリプトがあっても、Studuino モードに入れる）。
- **数の入力**: 影のリテラル（`math_number`・`text` など）は数にする。**空欄（空白だけを含む）は Scratch と同じく 0**。
  数にできない文字は `string_value`。入力そのものが無いときも 0。
- **真偽の入力**: 空（`<>` が空）は偽（`{ "bool": false }`）。
- **メニューの値**: フィールドに直接あっても、影のメニューのブロックにあっても読む（部品のブロックの形にあわせる）。
  数のメニュー（音の高さなど）の値は数として読む。
- **変数**: 旗の下で使った変数だけを、はじめて使った順に `v0`, `v1` … にする。ステージの変数と各スプライトの
  変数は別の ID。**はじめの値はいまの値が数にできればそれ、できなければ 0**（書きこむときの値。文字の値のまま
  エラーにすると、変数のモニターを直す手段が無いため）。0 にした変数は **警告**（`warnings`）として返し、
  書きこみのモーダルで知らせる（S7。下の「警告と止めた理由の一覧」）。
- `ports` と `calibration` は設定をそのまま入れる（はじめの値の補正は入れない。Lambda がはじめの値を使う）。
- **上限**はブラウザでも Lambda と同じ数字で先に止める（`src/lib/studuino-ir/limits.js`。Lambda の値を変えたら
  ここも変える）。ノードの数と深さは Lambda と同じ数え方。本文の大きさは `{"ir": ...}` の JSON の長さで見る。
  **変数の数だけは、ブラウザの上限（32 個）を Lambda（64 個）より小さくしてブラウザで止める**（S1。Lambda の 64 は
  その上の守り）。33 個目の変数を使ったブロックに印を付け、書きこみのモーダルに「変数が多すぎます。Studuino で使える
  変数は 32 個までです。変数を減らしてください。」と出す（`gui.studuinoWrite.error.tooManyVariables`）。

### サーボモーターの予約（#2352・S6）

予約の 3 つのブロックは、構文木に新しい op を足さず、**いまの op（`set` / `if` / `repeat_until` / `timer` / `servo`）の
組み合わせ**で書く（Lambda を変えずに済み、いまの Lambda がそのまま検査と C++ の書き出しをするため）。

- 旗の下で予約するポートごとに、利用者に見えない変数を 1 つ用意する: **予約した角度**（はじめは -1 = 予約なし）。
  「M 秒で動かす」が旗の下にあれば、ポートごとに**いまの角度**（はじめは 90）と、**はじめた時刻**・**M 秒** の変数も用意する。
  これらの変数はポートの表の順に `v0` から付け、利用者の変数はそのあと。**利用者の変数の上限（32）には数えない**
  （多くても 8 ポート × 2 + 2 = 18 個なので、Lambda の 64 に収まる）。
- 予約する: `set 予約 = 角度` のあと、`if` で 0〜180 にそろえる（負の数が「予約なし」とまざらないように）。
- 動かす: ポートごとに `if (予約 > -1) { servo ポート 予約; set 予約 = -1 }`（続けて書くので、いっしょに動きはじめる）。
  予約するブロックが旗の下に無ければ、文を作らない。
- M 秒で動かす: `if (どれかの予約 > -1) { M 秒と時刻を覚える; repeat_until (たった時間 ≥ M 秒) { 予約のあるポートを
  いまの角度 + (予約 − いまの角度) × たった時間 ÷ M 秒 にする }; 予約の角度にして、いまの角度を更新し、予約を消す }`。
  M が 0 以下なら、くり返しは 0 回ですぐに予約の角度になる。タイマーは読むだけで、利用者のタイマーはリセットしない。
- 「M 秒で動かす」があるときは、予約するポートの「サーボモーター [ポート] を (n) 度にする」も、いまの角度の変数に入れてから
  動かす（`set いまの角度 = n`・0〜180 にそろえる・`servo ポート いまの角度`）。
- 構文木の `servo_multi`（`AsyncServomotors` / `SyncServomotors`）は、ポートと角度が書くときに決まっていないと使えず、
  `SyncServomotors` は 1 度あたりの時間で決まるので「M 秒で」にならない。そのため使わない（Lambda は受け付けたまま）。

### ポートの定数の表

ライブラリのポートの定数は種類ごとに番号が重なる（`PORT_D9` = 0 = `PORT_M1` = `PORT_A0`）。
**構文木のポート名から定数の名前への表** で書き出し、数値で書かない。

| ポート名 | 定数 | 使う部品 |
|---|---|---|
| `D2` `D4` `D7` `D8` `D9` `D10` `D11` `D12` | `PORT_D2` 〜 `PORT_D12` | サーボモーター |
| `M1` `M2` | `PORT_M1` `PORT_M2` | DC モーター |
| `A0` 〜 `A7` | `PORT_A0` 〜 `PORT_A7` | センサー・LED・ブザー・ボタン |

### C++ の全体の形

- include: `Arduino.h`・`Servo.h`・`Wire.h`・`MMA8653.h`・`MPU6050.h`・`IRremoteForStuduino.h`・`ColorSensor.h`・`Studuino.h`
  （本体が include するので、使わない部品のものも要る）。
- `setup()` で、`ports` からポートを初期化（`InitDCMotorPort` / `InitServomotorPort` / `InitSensorPort(port, PID…)`）し、
  補正値を設定し、`sr_timer_start = millis();` のあと `main` を **1 回** 実行する。`loop()` は空。
  `main` が終われば、そこで止まる（Scratch のスクリプトが終わったのと同じ）。
- 変数は `double` のグローバル（AVR では `double` は 4 バイトの `float` と同じ）。RAM が小さいので
  （ATmega168PA は 1KB）、変数の数・入れ子の深さに上限をつける（下の「上限」）。

## Lambda の API（S8・S12）

Lambda は arduino-cli と Studuino のボード定義・ライブラリを入れた **コンテナの Lambda**（API Gateway 経由・ログインなし）。
構文木 → C++ の書き出しは **Lambda で行う**（S8）。知らない op は拒否し、利用者の文字列は C++ に入らない。

> 詳細（スタック名・エンドポイントの名前・ボード定義の FQBN）は 🧱 infra の sub-issue（#2209・#2210）で決め、
> `infra/` 側の docs に書く。このページは GUI と Lambda の約束だけを書く。

### リクエスト

```
POST <エンドポイント>/compile
Content-Type: application/json

{ "ir": { ...構文木... } }
```

- 呼べるのは smalruby.app・開発環境・ブランチプレビューの Origin だけ（ほかの Lambda と同じ）。
- エンドポイントは webpack で埋めこむ環境変数にする（名前は案 `STUDUINO_COMPILE_ENDPOINT`）。足したら
  `.github/workflows/ci-cd.yml` の 2 つのビルドにも足す（`.claude/rules/env-file.md`）。

### レスポンス

成功（200）:

```json
{
  "hex": ":100000000C94...\n:00000001FF\n",
  "size": 9876,
  "maxSize": 14336,
  "source": "#include <Arduino.h>\n...",
  "toolchain": { "arduinoCli": "x.y.z", "studuinoLib": "<ライブラリのハッシュ>" }
}
```

- `hex`: Intel HEX の文字列。ブラウザはそのまま書きこむ。
- `source`: 生成した C++。**画面には出さない**（S9）が、ソースの入手のために保存できるようにする（下の「ライセンス」）。
- `toolchain`: どの版で作ったか（問い合わせ・再現のため）。

失敗:

| HTTP | `error` | いつ |
|---|---|---|
| 400 | `invalid_ir` | スキーマに合わない・知らない op / ポート / 部品・型が合わない。`path`（どこがおかしいか）をつける |
| 403 | `forbidden_origin` | 許していない Origin |
| 413 | `too_large` | 構文木の大きさ・ノードの数・深さの上限をこえた |
| 422 | `compile_failed` | コンパイルに失敗した（プログラムが大きすぎてフラッシュに入らないときも。`reason: "flash_overflow"`） |
| 429 | `rate_limited` | IP ごとの回数の上限をこえた。`retryAfter`（秒）をつける |
| 504 | `timeout` | コンパイルが時間の上限をこえた |
| 500 | `internal` | それ以外 |

- 失敗の本文は `{ "error": "<上の名前>", "message": "<人が読む説明>", ... }`。コンパイラの生の出力は返さない
  （Lambda のログにだけ残す）。

### 上限（S12）

まず大きめにとり、**計測できるようにする**（ほとんど使われない機能なので、実際の値を見て決め直す）。

| 項目 | はじめの値 |
|---|---|
| 構文木の大きさ | 128KB |
| ノードの数 | 10,000 個 |
| 入れ子の深さ | 100 |
| 変数の数 | ブラウザで 32 個（S1。容量がとても少ないため）。Lambda は 64 個（その上の守り・ATmega168PA の RAM は 1KB） |
| ブロック定義の数 | 32 個 |
| 1 つの定義の引数の数 | 8 個 |
| 呼び出しの深さ | 8 段（呼ぶたびにスタックを使うため） |
| コンパイルの時間 | 25 秒で打ち切り（S12 の目安は 60 秒だが、API Gateway が 30 秒で切るため。まず測ってから決め直す） |
| IP ごとの回数 | 1 分 12 回・1 日 600 回 |

- 学校は NAT で IP が同じになるので、IP ごとの上限は厳しくしすぎない。
- 計測すること: 回数・構文木の大きさ・ノードの数・コンパイルの時間・hex の大きさ・失敗の種類。

## 書きこみの流れ（S13・M4・M7）

### 書きこむ

旗の右の「Studuino に書きこむ」の 1 つのボタン → 1 つのモーダルで、**検査 → hex を作る → 書きこむ** の進み具合を出す。

1. **検査**（ブラウザ）: 「旗が押されたとき」が 1 つだけか（M4）、使えないブロックが無いか（M6）。
   だめならモーダルに理由と［ブロックを見る］を出して止める。
2. **hex を作る**: 構文木を作って Lambda に送る。失敗なら、上の `error` ごとの言葉で知らせる。
3. **書きこむ**: 基板が選ばれていなければ、シリアルポートを選んでもらい、いまのファームウェアの書きこみと
   同じ仕組み（Web Serial・STK500v1）で hex を書きこむ。
4. 終わったら「USB を抜いて電池をつなぐと動きます」と出す。

- モーダルには「使っているライブラリとライセンス（ソースの入手方法）」のリンクを置く（下の「ライセンス」）。
- hex のダウンロード（他の書きこみツール用）は第 1 弾では作らない。

#### 実装（#2219）

- 旗の右の「Studuino に書きこむ」（`components/studuino-write-button/`）で、Ruby の変更をブロックにしてから（緑の旗と同じ下ごしらえ）
  ブラウザで動いているスクリプトを止め、モーダル（`containers/studuino-write-modal.jsx` / `components/studuino-write-modal/`）を開き、
  **検査**（`buildStuduinoIrFromVm`）→ **hex を作る**（`lib/studuino-compile.js` の `compileStuduinoIr`）まで自動で進む。
  hex ができたら［書きこむ］を押す（Web Serial のポートを選ぶ `navigator.serial.requestPort` は、利用者が押したその場でしか呼べないため、
  書きこみのボタンから hex を作るまでの待ちのあとにもう 1 回押してもらう）。書きこみは `FirmwareFlasher.flashHexText`（ファームウェアと同じ STK500v1）。
- 進み具合は 3 つの段階（調べる・作る・書きこむ）の印と、書きこみの %（`lib/studuino-write-steps.js`）。
  - 段階の印は、接続の画面の**番号の丸**（`.help-step-number` と同じ 2rem の丸。濃い緑に白い番号。まだの段階は薄い紫の地に本文の色の番号）。
    終わったら緑の丸に ✓、失敗したら**オレンジ**（`$error-primary`）の丸に !、いまの段階は紫の輪が回る。
  - いまの段階の知らせ（失敗の理由・「USB でつないで［書きこむ］を押してください」・終わり）は、その段階の下に出す。
  - 2 回目の［書きこむ］は **3 段目の中**（知らせのすぐ下）に置く。上から順に読めば押す場所が分かる。
  - 接続の画面の**進み具合の点**（`.dots-holder`）は置かない。段階の一覧が進み具合を示すので、同じことを 2 度見せない。
  - 下のボタンの段は ［閉じる］ と、止まったときの主ボタン（［ブロックを見る］か［もう一度］）。
    hex を作っている途中と書きこみの途中は、［閉じる］の場所に **［中断する］**（`studuino-write-abort`）を出す
    （書きこみの中断はこのボタンだけ。ステージの停止は練習用の基板を止めるだけ）。押すと止め、「止めました」と知らせて［閉じる］にもどす
    （書きこみの途中で止めたときは、もう一度書きこむかファームウェアを書きもどすように知らせる）。
  - 幅は 480px（機器との接続の画面と同じ）。押せるものは 44px 以上。本文は画面の高さに合わせてスクロールする（授業 PC の 1300×600 で一覧が出ても下のボタンまで届く）。

  ![3 段目の中の［書きこむ］（1300×600）](screenshots/0204-write-ready-1300x600.png)

  ![旗が無いので 1 段目で止まったところ（1300×600）](screenshots/0203-write-check-failed-1300x600.png)
- 失敗の言葉は Lambda の `error`（と `reason: flash_overflow`）ごと（`studuinoCompileErrorMessageId`・`gui.studuinoWrite.error.*`）。
  フラッシュに入らない（`flash_overflow`）ときは、上限が分かるように「Studuino は 16KB で、プログラムに使えるのは 15.5KB まで」と出す
  （16KB のうち 0.5KB をブートローダが使う。Lambda は 15872 バイトとくらべる）。
- 中断（［中断する］）は、hex を作っている途中なら `fetch` を止め、書きこみの途中ならページの書きこみの間で止める。
- **通常モードでつないだまま切りかえたとき**: 書きこみは、通常モード（つないで動かす）がつないだときに開く Web Serial のポートと
  同じポートを開く。開いたままだと `open()` が失敗するので、次の 2 か所で通常モードのつなぎを切る
  （拡張機能の `isPortOpen()` / `closePort()`。GUI は `lib/studuino-mode.js` の `closeNormalModePort(vm)` から呼ぶ）。
  - **Studuino モードになったとき**（`containers/studuino-mode-sync.jsx`。設定が変わったとき・作品を読みこんだとき）。
    メニューの切りかえ・レッスンとのガード・「すべて消して切り替える」・Studuino モードの作品を開く、のどの道もここを通る。
  - **書きこむとき**（念のため）。ポートを選んだあと・開く前に切る（`flashHexText` の `beforeOpen`）。選ぶ前に切断を待つと、
    押した操作が切れて `requestPort()` が断られることがあるため。通常モードのファームウェアの書きこみも同じ。
  - 切ると、通常モードで動いていたプログラムは止まり、つなぎの表示は「切れている」になる（モードを替える操作なので、別の知らせは出さない）。
  - それでも開けなかったとき（`InvalidStateError`）は、ほかの失敗と分けて「ほかで使っています。USB ケーブルを抜いて差しなおしてから、
    もう一度書きこんでください」と出す（`gui.studuinoWrite.portBusy`）。
  - 逆の向き（Studuino モード → 通常モード）は、書きこみが終わるとポートを閉じるので起きない。
- モーダルの下に、ライブラリ（GPL）のソースの入手先（アーテック社の配布元）・スモウルビーのソース・
  ［このプログラムの C++ を保存する］（Lambda が返した `source` を `studuino_program.ino` で保存）・商標の表記を出す。
  リンクはどれも同じ青い文字リンク（[`design-system/components/links.md`](../design-system/components/links.md)）。
- API の場所は webpack で埋めこむ `STUDUINO_COMPILE_ENDPOINT`（`.env`・GitHub Actions）。無いときは「ここでは書きこめません」。
- data-testid: `studuino-write-modal`（本文）、`studuino-write-step-check` / `-compile` / `-write`（`data-status` に todo・doing・done・failed）、
  `studuino-write-step-number`（番号の丸）、
  `studuino-write-message`、`studuino-write-write` / `-retry` / `-show-blocks` / `-close` / `-abort` / `-save-source`、`studuino-write-license`。
- MobileGui（狭い画面・`useIsNarrowScreen`）には書きこみのボタンを出さない（Web Serial が無いため）。MobileGui の旗（`mobile-top-bar` / `mobile-side-rail`）は、ほかの画面と同じく練習用の基板で試すだけ。

#### 警告と止めた理由の一覧（#2353・S7・S17）

検査のときに、**ブロックを指す知らせ**を集め、書きこみのモーダルの進み具合の下に一覧で出す。
一覧は hex を作る・書きこむの段階に進んでも出し続ける。

![旗が 2 つあるときの一覧](screenshots/0201-write-notices-two-flags.png)

| 種類（`data-kind`） | ラベル | いつ | 書きこみ |
|---|---|---|---|
| `info` | 動く | 旗が 2 つ以上のとき、Studuino で動く 1 つ目の旗（`used_flag`） | — |
| `stop` | 直す | 旗が 2 つ以上のときの 2 つ目以降（`unused_flag`。「このスクリプトは使われません」）・使えないブロック（理由ごとの文言。変数の数の上限は `too_many_variables` で「この変数で、32 個をこえました」。ブロック定義の再帰は `recursive_call`、上限は `too_many_functions` / `too_many_arguments` / `too_deep_calls` で、何が多すぎるかを分ける） | 止める |
| `warning` | 注意 | 変数のいまの値が数ではない（`string_initial_value`。「Studuino では 0 からはじめます」） | 止めない |

- 並びは、使われる旗 → 使われない旗 → ほかの使えないブロック → 警告。同じブロックは 1 回だけ。
  旗が無い・全体が大きすぎる（ブロックに結びつかない）ものは一覧に出さず、これまでどおり本文の文で知らせる。
- 項目を押すと、モーダルを閉じて、そのブロックのある target（スプライト・ステージ）に切りかえ、ブロックを
  まん中に出して選び、**オレンジの光で囲む**（CSS のクラス `studuinoNoticeBlock`。使えないブロックの点線と重ねられる）。
  色は次の項目を押すか、ワークスペースが作り直される（target を変える）まで残る。［ブロックを見る］も同じく色をつける。

  ![使われない旗のスクリプトへ移ったところ](screenshots/0202-write-notice-jump-to-block-1366x900.png)
- 一覧を集める判断は `lib/studuino-write-steps.js` の `writeNotices`（純粋関数）。移る・色をつけるのは
  `lib/studuino-block-marks.js` の `jumpToBlock(vm, where, { highlight: true })`（「使えないブロックが n 個あります」と同じ仕組み）。
- 警告の一覧は独立のポップアップにせず、書きこみのモーダルの中に出す（書きこむときに必ず開くので、警告を見のがさない。
  作りも 1 つで済む）。
- data-testid: `studuino-write-notices`（一覧）、`studuino-write-notice-<番号>`（項目のボタン。`data-kind` と `data-reason` を持つ）。

### 練習用の基板で試す（S16）

書きこむ前に、ふるまいをブラウザで確かめられる。Studuino モードでは、**入出力の設定で割り当てた部品だけ** の
練習用の基板を、**右の列の高さいっぱいに、ステージとスプライト・背景の一覧の代わりに**出す（コンソールと同じ置き方。
決まりは [`../design-system/code-tab.md`](../design-system/code-tab.md) の「Studuino モードの右の列」）。
プログラムは Studuino で動くので、ステージ・スプライトはほとんど使わない。右の列に置くと、ステージの幅が取れ、
コードエリアもふさがない。通常モードの練習用の基板（つないで動かすときの、決まった配線のパネル）は、これまでどおり
コードエリアの右上に重ねる。

同意したモックアップ: https://claude.ai/artifact/D5bAWoz3BLtctsNbRkBtps

![Studuino モードの練習用の基板](screenshots/0401-practice-board.png)

- **動かし方**: ステージの**緑の旗**と、ブロックやスクリプトをクリックしたとき（通常の Scratch と同じ）。
  緑の旗は、Ruby の変更をブロックにしてから旗のスクリプトをブラウザで動かす（書きこみはしない）。止めるのはステージの停止。
  パネルには試すためのボタンを置かない（緑の旗と同じ働きになるため）。
- **センサー**: 光・音・赤外線センサー（フォトリフレクタ）・温度はスライダー（0〜1023）、タッチセンサー・ボタンは
  ［押す］を押しているあいだ「押した」（値のブロックは真）。はじめは 0・押していない。
  押しているかは［押す］の見た目（押しているあいだは濃い色で押しこまれた形）と `aria-pressed` で伝え、
  「押した / 押していない」の文は出さない（文の幅が変わって、パネルの行が押すたびに動くため）。
- **仕事を行う部分**: LED のオン/オフ、DC モーターの向き（正転・逆転・ブレーキ・惰性）と速さ（%）、
  サーボモーターの角度（はじめは 90 度。予約があれば「予約 n°」も出す）、ブザーの音の高さ。
- **値は Studuino IR の決まりに合わせる**（範囲に収めてから四捨五入）: DC モーターの速さ 0〜100 %、サーボ 0〜180 度、
  ブザー 130〜4186 Hz。予約は積み重なり（同じポートはあとの角度）、「動かす」で全部いっしょに動かして空にする。
  「M 秒で動かす」は、いまの角度から時間に比例して動かす。旗のスクリプトを始めると予約は空になる（電源を入れたときと同じ）。
- **印**: DC モーターは通常モードの練習用の基板と同じ絵（正転 = 右回りの矢印・逆転 = 左回りの矢印・ブレーキ / 惰性 /
  停止 = 四角）で、状態の文字も同じ色にする。止まったときの文は、ブレーキでも惰性でも「止まっている」だけにする
  （止め方まで書くと、板の幅で部品名「DCモーター (M1)」と重なって読めないため）。
  状態の文が長く部品名と 1 行に入りきらないとき（ひらがなの「ぎゃくてん・はやさ 100%」・サーボの予約など）は、
  状態を部品名の下の行に右寄せで回す（1 行に入るときは 1 行のまま）。LED とブザーは入出力の設定と同じ線の絵
  （点いている LED は橙、鳴っているブザーは正転と同じ色）。センサーの名前の前にも同じ部品の絵を出す。
- **置き方**: 右の列の幅いっぱい（少なくともステージの幅。小 240・中 360・大 480）で、旗・止める・書きこみのボタンの下から列の下まで。上の端は左のスクリプトエリアの上の端と同じ高さ。下の札は、左の「バックパック」の見出しと同じ形で窓の下の端に付ける（コンソールを出したときも同じ）。
  並べ方は 1 列（センサー（入力）の段の下に、仕事を行う部分（出力）の段）。部品が多いときは本文だけがスクロールする。
  どのタブ（コード・コスチューム・音・ルビー）でも出す。全画面・プレーヤーでは、いつものステージにもどる。
- **見出し**: 「練習用の基板」（通常モードの基板と同じ題名）と、その下に「旗を押すと、この基板で試せます」。下に「Studuino に書きこむと、
  本物の基板で動きます。」。たたむボタンは無い（ステージにもどる道は下の札）。
- **下の札**: 「〈スプライト名〉・ステージは隠れています。［スプライトと背景を見る］」。押すと、基板の代わりにステージと
  一覧を見せ、札が「ステージとスプライトを出しています。［練習用の基板にもどす］」に変わる（コスチューム・音を見たい人の
  逃げ道）。どちらを見せているかはタブを移ってもそのまま。通常モードにもどして、また Studuino モードにすると基板から出す。
  文は省略せず、列が狭いとき（ステージの小・中）は折り返す（とても長い名前だけは名前を「…」で省略し、マウスを置くと名前の全体が出る）。
  ステージと一覧を見せているあいだ、スプライトの情報の欄と一覧は札の手前で止まり、札にかぶさらない。入りきらない分はスクロールで見る
  （ふつうは一覧だけ。1300×600 のステージの大のように、情報の欄も入りきらない低い列では、情報の欄と一覧をまとめて）。
  キーボードで押すと、フォーカスはもう片方の札のリンクへ移る。マウスで押したあとはどこにも移さず、続けて押した `Space` はゲームに届く
  （右の列のほかのボタンと同じ。[`ADR 0012`](../adr/0012-let-space-switch-checkboxes.ja.md)）。
- ステージは隠しているあいだも大きさを保ったまま動く（`visibility: hidden`。サムネイルとモニターのため。コンソールと同じ）。
- レッスンの「できた！」とヒントの吹き出しは、このパネルを避ける・指す
  （`lib/lessons/toast-placement.js` の `AVOID_SELECTOR`・`lib/lessons/hint-targets.js`）。
- **停止**で LED・ブザーを消し、DC モーターを止める（サーボの角度は残す）。
- **作品を読みこむ**（「ファイル → 新規」も。`PROJECT_LOADED`）と、サーボの角度をはじめ（90°）に、DC モーターの速さをはじめ（50%）にもどす。緑の旗ではもどさない。
- **割り当てていないポート・別の部品のポート** への命令は何もしない（書きこみでは使えないブロックになるもの）。
- **実機（つないで動かすファームウェア）には送らない**。部品のブロックは書きこんで動かすためのもので、
  ファームウェアのコマンドとは対応しないため。
- Studuino で使えないブロック（見た目・音など）や変数の上限は、試すときも「使えないブロックが n 個あります」
  （メニューバーの下）と同じ印で知らせる。試すときはブラウザで動くが、書きこみはできない。
- 実機とちがいうるところ: 時間（ブラウザの 1 フレームごとに動く）、センサーの値（スライダーで決める）、
  補正値（練習用の基板では使わない）、モーターの実際の回り方。
- 状態は VM の `StuduinoModePracticeBoard`（`studuino-mode-practice.js`）が持ち、変わるたびに runtime のイベント
  `STUDUINO_MODE_PRACTICE_STATE` で送る（`runtime.studuinoModePracticeState` にも置く）。形は
  `{ ports: [{ port, part, ... }], reservations: { D9: 120 } }`（部品ごとに `on` / `direction`・`speed` / `degree` /
  `pitch` / `value` / `pressed`）。GUI は拡張機能の `getStuduinoPracticeState()` と `setStuduinoPracticeInput(port, value)` を使う。

| data-testid | 要素 |
|---|---|
| `studuino-mode-practice-board` | 練習用の基板 |
| `studuino-mode-practice-board-footer` | 下の「Studuino に書きこむと、本物の基板で動きます。」 |
| `studuino-right-column-board` | 右の列の基板の置き場（幅は列いっぱい。少なくともステージの幅） |
| `studuino-right-column-strip` | 下の札 |
| `studuino-right-column-show-targets` / `-show-board` | 札の「スプライトと背景を見る」/「練習用の基板にもどす」 |
| `studuino-right-column-targets` | スプライトと背景の一覧（基板を出しているあいだは隠れる） |
| `studuino-mode-practice-board-sensor-<ポート>` | センサーのスライダー（ポートは大文字。例 `-A6`） |
| `studuino-mode-practice-board-motor-<ポート>-icon` | DC モーターの絵（`data-icon` は `normal` / `reverse` / `stop`） |
| `studuino-mode-practice-board-led-<ポート>-icon` | LED の絵（`data-lit` は `true` / `false`） |
| `studuino-mode-practice-board-buzzer-<ポート>-icon` | ブザーの絵（`data-lit` は `true` / `false`） |
| `studuino-mode-practice-board-press-<ポート>` | タッチセンサー・ボタンの［押す］（`aria-pressed` が押しているか） |
| `studuino-mode-practice-board-value-<ポート>` | スライダーのセンサーの値（タッチセンサー・ボタンには無い） |
| `studuino-mode-practice-board-part-<ポート>` | 仕事を行う部分の行（`data-state`） |
| `studuino-mode-practice-board-empty` | 部品が無いときの案内 |

### 緑の旗と停止

Studuino モードでも、ステージの緑の旗・停止は**通常モード（Scratch）と同じ**で、練習用の基板で試すために使う。
Studuino への書きこみは、旗・停止の右の **「Studuino に書きこむ」のボタン** で始める（#3097）。

- **緑の旗 = 練習用の基板で試す**（旗のスクリプトをブラウザで動かす）。書きこみのモーダルは開かない。
- **停止 = 練習用の基板を止める**（通常の停止）。書きこみの中断は、モーダルの **［中断する］** で行う（上の「書きこみ」）。
- **「Studuino に書きこむ」**（`components/studuino-write-button/`。`stage-header.jsx` にマーカーつきで置く）は、
  Studuino モードのあいだだけ、旗・止めるの右に出す。押すと、Ruby の変更をブロックにしてから（緑の旗と同じ下ごしらえ）、
  ブラウザで動いているスクリプトを止めて、書きこみのモーダルを開く。書きこみのあいだ、ブラウザではスクリプトを動かさない
  （ブロックを光らせない）。見た目は前の札の形をそのまま押せるボタンにしたもの（白い地・緑（`$extensions-tertiary`）の 2px の枠・
  本文の色の太字・丸い形。ホバーとフォーカスで薄い緑の地）。触れると「緑の旗は練習用の基板で試す」ことを吹き出しで伝える。
  ステージが小さいときはボタンが縮み、文の終わりを「…」にする。狭い画面（MobileGui）には出さない（Web Serial が無いため）。
  見た目は上のメニューのスクリーンショット（`0501`）の右に写っている。
- はじめは「緑の旗 = 書きこみ・停止 = 中断」（決定 S13）にしていたが、リリースの確認で改めた。緑の旗を押すと書きこみのモーダルが
  開くのと同時に、ブラウザでもプログラムが動いて見え、書きこむことと試すことが 1 つのボタンに混ざっていたため。
  緑の旗はいつでも「試す」にそろえ、書きこみは名前の付いた別のボタンにした（練習用の基板の［旗のスクリプトを試す］は、
  緑の旗と同じ働きになるので無くした）。

書きこみを途中で止めた基板は、もう一度書きこむか、ファームウェアに戻せば使える。

### ファームウェアに戻す（M7）

Studuino モードで書きこむと、パソコンから操作するためのプログラム（ファームウェア）は上書きされる。

- 通常モードで Studuino につないだとき、ファームウェアでないと分かったら
  「パソコンから操作するためのプログラムを書きもどしますか」と出し、**ボタン 1 つで** 書きもどす。
- 書きもどしは、いまのファームウェアの書きこみ（[`docs/extension-smalrubot-s1/`](../extension-smalrubot-s1/) の
  「ファームウェアフラッシュ」）をそのまま使う。
- 実装: ファームウェアでない基板につなぐと、つなぐときの検査（`reset_v2` の答え）が失敗して、アーテックロボの専用の
  接続の失敗の画面（`components/connection-modal/smalrubot-s1-error-step.jsx`）になる。
  - 失敗してすぐ書きもどすよう促さない。画面の下に「何度も失敗するときは、先生に伝えて、ファームウェアを書きこんでもらってください。」
    を出す（`gui.connection.smalrubotS1Error.teacherHint`・`data-testid="smalrubot-s1-error-teacher"`）。
  - その横に、接続の最初の画面と同じ控えめなリンク「ファームウェアを書きこむ（先生用）」を出す（`smalrubot-s1-error-flash-firmware`）。
    生徒がすぐ押す［もどる］［もう一度試す］と同列のボタンにはしない。押すといまのファームウェアの書きこみのモーダルが開く
    （ボタン 1 つで書きこみまで進む形ではない）。Web Serial が使えない（`isFirmwareFlashSupported()` が偽）ときはリンクを出さない。
- 接続の最初の画面の［ファームウェアを書きこむ（先生用）］の説明も、「新しい Studuino と、Studuino モードで書きこんだあとに
  行います」とし、書きもどしにも使うことが分かるようにする。

## ライブラリとライセンス（S7）

生成した C++ が呼ぶのは、アーテック社が公開している **Studuino ライブラリ**（`studuino_v1_lib`）。
ライブラリのファイルは **リポジトリにも GitHub にも入れない**。Lambda のコンテナを作るときに取得する
（入手元とハッシュを固定する）。

### 使うライブラリ

| フォルダ | 中身 | ライセンスの表記 | 著作権者 |
|---|---|---|---|
| `Studuino` | 本体 | GPL-2.0-or-later（`Studuino.cpp`・`Studuino.h`・`Bluetooth.h`・`libdefine.h`。`LICENSE.txt` を同梱） | Artec Corporation |
| `MMA8653` | 加速度センサー（本体が include） | GPL-2.0-or-later（`LICENSE.txt` を同梱） | Akafugu Corporation |
| `MPU6050` | ジャイロ（本体が include） | MIT | Jeff Rowberg |
| `IRremoteForStuduino` | 赤外線リモコン受信（本体が include） | LGPL-2.1（`LICENSE.txt` を同梱） | Ken Shirriff ほか（アーテック社が改変） |
| `ColorSensor` | カラーセンサー（本体が include） | LGPL-2.1-or-later（`LICENSE.txt` を同梱） | Seeed Studio の Grove_I2C_Color_Sensor をアーテック社が改変 |

ほかの 4 つ（`BusIOForStuduino`・`MSA301ForStuduino`・`Clock`・`Adafruit_CircuitPlayground`）は使わないので、コンテナに入れない。
ボード定義（arduino-cli の FQBN・クロック・ブートローダ）は zip に無いので、人間の手元の Arduino IDE 用の設定から
#2209 で決める（いまのファームウェアは ATmega168PA 向け）。

### hex を返すときのソースの入手方法

Lambda が返す hex は、GPL のライブラリと利用者のプログラムを静的にリンクしたもの。これを利用者に渡すのは
**オブジェクトコードの頒布** にあたるので、**対応するソースを入手できるようにする**。

- **ライブラリのソース**: 書きこみのモーダルの「使っているライブラリとライセンス」から、使ったライブラリの版（ハッシュ）・
  ライセンス・入手先を示す。入手先はアーテック社の公式の配布元を使う。
- **そのプログラムから生成した C++**: Lambda は hex と一緒に C++（`source`）を返す。画面には出さない（S9）が、
  モーダルから保存できるようにする。
- **Lambda のコード**（構文木の検査と C++ の書き出し）: スモウルビーのリポジトリ（AGPL-3.0）で公開する。
- GPL-2.0-or-later は GPLv3 として使え、GPLv3 は AGPL-3.0 と組み合わせられる。ライブラリをリポジトリに入れないのは、
  リポジトリを軽く保ち、ライブラリのライセンスの表示をライブラリ側のまま扱うため。

### アーテック社への確認

アーテック社に確認し、次の回答を得た（使い方・商標の表記も了承済み）。

- `Studuino.h`・`Bluetooth.h`・`libdefine.h` は `Studuino.cpp` と同じく GPL-2.0-or-later。
- `ColorSensor`（`ColorSensor.h` / `.cpp`）は、Seeed Studio の Grove_I2C_Color_Sensor ライブラリ（LGPL-2.1）を
  アーテック社が改変したもので、LGPL-2.1-or-later。
- アーテック社は、上の表示を各ファイルに足し、`Studuino`・`MMA8653`・`IRremoteForStuduino`・`ColorSensor` などにライセンスの全文
  （`LICENSE.txt`）を同梱した（使わない `BusIOForStuduino` には `LICENSE`、`MSA301ForStuduino` には `license.txt` が足された）。
  配布元の zip が差しかわったときは、`infra/smalruby-studuino-hex/container/third-party.json` の sha256 を新しい zip に合わせる
  （合わないと、ライブラリなしでコンテナを作る。`docs/infra/smalruby-studuino-hex.md`）。
- 公式の配布元は <https://www.artec-kk.co.jp/studuino/ja/arduino.php>。スモウルビーでは、非公開の保管場所に置いて使ってもよい。
- サーバー（Lambda）でコンパイルして hex を返すことは、報告として伝えた。
- ボードの設定は、スモウルビーの既存の書きこみの実装（アーテック社の技術者のサポートとコードの提供で作ったもの）を
  一次情報として決め、実機で確かめる。

## 名前・見た目（S14）

- できること（機能・ポートと部品の対応）は本家に合わせる。
- 文言は一般名詞（光センサー・サーボモーターなど）をスモウルビーの言い回しで書く。本家の文言・画面・ロゴ・写真は写さない。
- アイコン・入出力の設定の画面・部品と本体の絵は独自に描く（本家の画面・写真は写さない）。
- 「Studuino」は **対応する機種の名前** として使い、アーテック社の製品だと分かるようにする。名前を出す画面
  （モードの入り口・書きこみのモーダル・ライブラリとライセンスの案内）には、商標の表記
  「Studuino®（スタディーノ）は株式会社アーテックの登録商標です」を入れる。
- Studuino を悪いことに使ったり、自分たちのもののように見せたりしない。
- 言葉の決まり（「書きこみ」・ひらがなの表示の「スタディーノ」など）は
  [`../design-system/extension-modals.md`](../design-system/extension-modals.md) の「Studuino モードの言葉」。

## 作る順番（sub-issue）

実装は Studuino の拡張機能のリニューアル（#2162）のあと。🧱 infra の Lambda だけは並行して先に作ってよい。

| 範囲 | このページの節 |
|---|---|
| 🧱 hex を作る Lambda の土台（コンテナ・API Gateway・Origin 制限・上限・計測） | Lambda の API・上限・ライブラリとライセンス |
| 🧱 構文木の検査と C++ の書き出し | 構文木 |
| 状態とポートの設定の保存 | 保存の形 |
| 入り方とパレット | モードの入り方・第 1 弾のブロック |
| ポートの設定のモーダル | ポートの設定 |
| 使えないブロックの印とモード切替の確認 | 使えないブロック・モード切替の条件 |
| 専用の部品のブロック | 第 1 弾のブロック・ポートの設定 |
| 構文木の生成 | 構文木 |
| Ruby | Ruby |
| 書きこみの体験 | 書きこみの流れ・ライブラリとライセンス |

## 人間・実装で決めること

- 補正値を入出力の設定のどこで変えるか。#2215。
- タッチセンサーを真偽のブロックにするか（本家は丸い値のブロック）。#2216。

## 主要ファイル

- `packages/scratch-gui/src/lib/studuino-mode.js` — Studuino モードで使えるブロックの一覧（`STUDUINO_ALLOWED_BLOCKS`）・モードの切り替え（`setStuduinoMode`）
- `packages/scratch-gui/src/reducers/studuino-mode.js` — VM の設定の写しと selector（`isStuduinoMode` / `getStuduinoModeSettings`）
- `packages/scratch-gui/src/containers/studuino-mode-sync.jsx` — VM の設定を redux へ写す（`STUDUINO_SETTINGS_CHANGED`・`PROJECT_LOADED`）
- `packages/scratch-gui/src/lib/studuino-port-settings.js` — 入出力の設定の下書きを変える純粋な関数（部品・補正値・すべて未選択）
- `packages/scratch-gui/src/components/studuino-port-settings-modal/` / `src/containers/studuino-port-settings-modal.jsx` — 入出力の設定のモーダル
- `packages/scratch-gui/src/containers/blocks.jsx` — Studuino モードのパレットの絞り込みと、先頭の「アーテックロボ」のカテゴリ（［入出力の設定］ボタン）（マーカーつき）
- `packages/scratch-gui/src/components/menu-bar/menu-bar.jsx` — アーテックロボのメニューと、使い方の切り替え（マーカーつき）
- `packages/scratch-gui/src/components/studuino-mode-menu/` — メニューの「つないで動かす／書きこんで動かす」の 2 択・入出力の設定と、メニューバーの札
- `packages/scratch-gui/src/components/studuino-write-button/` — 旗・停止の右の「Studuino に書きこむ」のボタン（`stage-header.jsx` にマーカーつきで置く）
- `packages/scratch-gui/src/lib/studuino-mode-check.js` — 使えないブロックの判断・切り替えてよいか（純粋関数）
- `packages/scratch-gui/src/lib/studuino-block-marks.js` — ブロックの印・そのブロックへ移る（ワークスペースを触る）
- `packages/scratch-gui/src/containers/studuino-unusable-blocks.jsx` — 印と「使えないブロックが n 個あります」（通常モードで［使えないブロックを見る］から移ったときも）
- `packages/scratch-gui/src/components/studuino-warning-icon/` — 注意の ⚠ のアイコン（バナーと切り替えのダイアログ）
- `packages/scratch-gui/src/containers/studuino-mode-switch-dialog.jsx` / `components/studuino-mode-switch-dialog/` — 切り替えられないときのダイアログ
- `packages/scratch-gui/src/containers/studuino-japanese-guard.jsx` — 日本語モードと重なったら知らせて日本語モードをやめる
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-blocks.js` — 部品のブロックの定義（`getInfo` に足す・`hideFromPalette`）、ポートの動的メニュー、パレットに並べるブロックの選び方（`paletteBlocks`）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/dc-motor-speed.js` — DC モーターの速さの決まり（既定の速さ 50%・% の範囲・0〜255 への変換 `speedToPower`）。通常モードと Studuino モード、GUI の構文木と Ruby が共有する
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-mode-practice.js` — Studuino モードの練習用の基板（状態・値の範囲・予約）と、部品のブロックの実行（相手の基板に依らない `PART_HANDLERS` と、練習用の基板を動かす `PRACTICE_HANDLERS`）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-parts-device.js` — 通常モードでつないだ実機を部品のブロックで動かす（ファームウェアのコマンドに変える・M4）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-parts-log.js` — 部品のブロックの命令を命令の記録に残す（レッスンの判定用）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/firmware-ports.js` — ファームウェアのピンの番号と DC モーターの回し方の値（通常のブロックと部品のブロックで共有）
- `packages/scratch-gui/src/components/studuino-practice-board/studuino-mode-practice-board.jsx` — Studuino モードの練習用の基板
- `packages/scratch-gui/src/components/studuino-right-column/studuino-right-column.jsx` — Studuino モードの右の列（基板・下の札。VM の状態を受けて基板を描く）
- `packages/scratch-gui/src/components/right-column-strip/right-column-strip.css` — 下の札の文の折り返し（甲子園の練習ゲームの札と共有）
- `packages/scratch-gui/src/lib/studuino-practice-state.js` — 練習用の基板の状態を VM から読む関数
- `packages/scratch-gui/src/reducers/studuino-mode.js` の `stageShown`・`isStuduinoBoardInColumn` — 右の列に基板を出すか（ステージを隠す条件にも使う）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings.js` — 状態とポートの設定（保存の形・読みこみの直し・`runtime.extensionStorage` の読み書き・イベント `STUDUINO_SETTINGS_CHANGED`）
- `packages/scratch-vm/src/serialization/sb3.js` / `src/engine/runtime.js` — `extensionStorage` の保存・読みこみ（マーカーつき）
- `packages/scratch-gui/src/lib/studuino-ir/build-studuino-ir.js` — ブロックから構文木を作る（純粋関数。エラーの理由の一覧）
- `packages/scratch-gui/src/lib/studuino-ir/limits.js` — 構文木の上限（Lambda と同じ数字）
- `packages/scratch-gui/src/lib/studuino-ruby/studuino-part-messages.js` — 部品の画面の名前の訳（入出力の設定の画面・練習用の基板のパネルと、Ruby の変換のエラーの文で使う）
- `packages/scratch-gui/src/lib/studuino-ruby/studuino-ruby.js` — Ruby の約束（部品の呼び出しの書き方（ポートを省くか）・部品と opcode とメソッドの表・メニューの形・`studuino do` の書き出し）
- `packages/scratch-gui/src/lib/ruby-to-blocks-converter/studuino-mode.js` — Ruby → ブロック（`studuino do` の読みこみと検査・部品の呼び出し・設定の置きかえ・ブロック定義の再帰と文字の引数のエラー）
- `packages/scratch-gui/src/lib/ruby-generator/smalrubot_s1.js` — ブロック → Ruby（部品のブロックと `studuino do`。`code-finisher.js` がステージの先頭に置く）
- `infra/smalruby-studuino-hex/lambda/ir.ts` / `codegen.ts` — 構文木の検査と C++ の書き出し（Lambda）

参考にする、いまあるファイル:

- `packages/scratch-gui/src/lib/smalrubot-firmware-flasher.js` — Web Serial・STK500v1 の書きこみ
- `packages/scratch-gui/src/lib/smalrubot-firmware.hex.js` — ファームウェア（書きもどしに使う）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/` — Studuino の拡張機能
- `packages/scratch-vm/src/serialization/sb3.js` — `extensionStorage` を足す所（upstream のファイル）

## 関連ドキュメント

- [`docs/extension-smalrubot-s1/`](../extension-smalrubot-s1/) — Studuino の拡張機能（通常モード・ファームウェアの書きこみ）
- [`docs/dncl/policy.md`](../dncl/policy.md) — 使える書き方を限り、警告を出す前例（日本語モード）
- [`docs/smalruby-language-spec-extensions.ja.md`](../smalruby-language-spec-extensions.ja.md) — 拡張機能の Ruby 表現
- `docs/maintenance/smalruby-markers-vm.md` — upstream マーカー一覧（`sb3.js` に足したら更新）
