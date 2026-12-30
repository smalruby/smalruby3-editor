# 拡張機能: アーテックロボ／旧 スモウルボットS1

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された拡張機能

- **Smalruby ランタイム対応**: ❌（smalruby3 gem は未対応。WebSerial API 経由でハードウェアと通信するためブラウザ専用）
- **デフォルト表示**: ✅（拡張機能ライブラリにデフォルトで表示される）

> **いまの状態とこれから**: この拡張機能は、**同じ拡張機能のまま「アーテックロボ」の名前に変えた**（前の名前は「スモウルボットS1」。2027-11-30 までは前の名前のカードも残す。下の「移行期間（前の名前のカード）」）。
> ブロックの表示は一般的な名前にし、実機が無くても動かせる **練習用の基板**（VM の中のしくみと、ステージの横のパネル）を入れた。
> このページは、いまの挙動と、リニューアルで決まった方針の両方を書く。
> 見分けがつくように、まだ実装していないことには **🚧 これから** と付ける（印の無いことは、いまの挙動）。

## 概要

株式会社アーテックのロボットキット **アーテックロボ（ArtecRobo）** の制御基板 **Studuino®（スタディーノ）** を Smalruby から制御する拡張機能（前の名前は、この基板を使ったロボット「スモウルボットS1」から取った「スモウルボットS1」）。Web Serial API を使ってブラウザから USB 経由で基板と通信し、DC モーター・サーボモーター・LED・センサーを操作する。

ファームウェアの書きこみも内蔵（**WebSerial STK500v1 実装**、`smalrubot-firmware-flasher.js`）しており、初回利用時にブラウザから基板へファームウェアを転送できる（macOS は PL2303 Serial Driver が別途必要）。

### リニューアルのねらい

- 中学校技術・家庭科の「計測・制御」の授業で、**アーテックロボで授業ができる** と先生に伝わるようにする（スモウルボットは名前が知られていない）。
- 教科書は「光センサー」「仕事を行う部分」のような一般的な言葉で書かれているので、ブロックの表示も一般的な名前にする（いまは「左のセンサー」のようなロボットの部品の名前）。
- 実機がつながっていないと、センサーの値は 0 のままで、LED・モーター・サーボの命令は何もしない。そのため、2 人で 1 台・自宅・欠席の補習では進められず、レッスンの「できた」の判定もできない。これを **練習用の基板** で解決する。

## ユーザーストーリー

- **アーテックロボ（スモウルボットS1）を持っている小学生・中学生**として、Smalruby のブロックでロボットを動かしたい
- **「計測・制御」を教える先生**として、教科書と同じ言葉（光センサー、DC モーターなど）で Studuino を扱わせたい
- **基板が足りない教室・自宅で学ぶ生徒**として、実機が無くても練習用の基板でプログラムを動かして確かめたい（センサーの値はパネルのスライダーとボタンで変える）
- **教師**として、複数台のロボットを生徒それぞれに渡して、教室全体でロボットプログラミングをさせたい
- **保護者**として、子どもが自分のノート PC から直接ロボットを動かせる（追加アプリのインストール不要）状態にしたい
- **初めて使う子**として、自分のロボットにファームウェアを書きこむ手順を Smalruby の中で完結させたい

## 名前の変更と互換の方針

**同じ拡張機能のまま、表示の名前だけを「アーテックロボ」にした**。前の作品（sb3・Ruby）はそのまま開けて、そのまま動く。

### キットと基板の呼び分け

中学校の教員用テキスト「計測と制御キットB」に合わせて、**キット全体を「アーテックロボ（ArtecRobo）」、制御基板を「Studuino（スタディーノ）」** と呼び分ける。

| 呼び名 | 使うところ |
|---|---|
| **アーテックロボ**（英語は ArtecRobo。ラベルはすべてこの名前にし、Studuino の名前はカードの説明に書く） | 拡張機能の名前（ライブラリのカード・ブロックのカテゴリ・メニューバー・接続モーダルの見出し）、紹介ページ。名前の後ろに基板の名前を添えて、「Studuino で授業ができる」と先生に伝わるようにする |
| **アーテックロボ** | Ruby タブのふりがな（`studuino` の上に出る名前。短いままにする） |
| **Studuino**（スタディーノ） | 基板のこと: 接続の手順の文・ファームウェアのモーダル・練習用の基板のパネル・カードの説明文（「アーテックロボの Studuino 基板」） |

Ruby の書き方は `studuino.` のまま（下の「Ruby の書き方」）。スモウルビーのふりがなは読みではなく意味を書くので、`studuino` の上には「アーテックロボ」と出る。

### 変えたもの

| 対象 | 前 | いま |
|---|---|---|
| 拡張機能の名前（ライブラリ・カテゴリ・メニューバー・接続モーダルの見出し） | スモウルボットS1 | **アーテックロボ**（カテゴリ・メニューバーも同じ。ひらがなの表示は「アーテックロボ」、英語は「ArtecRobo」） |
| 基板を指す文（接続モーダルの文・ファームウェアのモーダル・練習用の基板のパネル） | スモウルボットS1 | **Studuino**（ひらがなの表示では「スタディーノ」。練習用の基板の見出しも「じっき（スタディーノ）」） |
| ライブラリの絵（カード・接続モーダル・カテゴリの絵） | スモウルボットS1 のロボットの写真 | **自分たちで用意した基板の絵**（アーテック社の写真・ロゴは使わない。下の「ライブラリの絵と商標の表記」） |
| ライブラリのカードの説明 | スモウルボットS1を制御する。 | アーテック社の表記に合わせた紹介と、登録商標の一文（下の「ライブラリの絵と商標の表記」） |
| Ruby タブのふりがな（`studuino` / `smalrubot_s1` の上に出る名前） | スモウルボットS1 | アーテックロボ |
| Ruby の書き出し | `smalrubot_s1.` | **`studuino.`**（読みこみは `smalrubot_s1.` も受けつける。下の「Ruby の書き方」） |
| ブロック・選択肢の表示 | ロボットの部品の名前（「左のセンサー」など） | 一般的な名前（下の「ブロックと選択肢」）。センサーの選択肢を足した。ブロックの並びと動きの選択肢の文言は前のまま。DC モーターを 1 つずつ動かすブロックを足した |

### ライブラリの絵と商標の表記

- **絵**: 人間が Gemini で描いた、ケースに入った青い基板を斜めから見たオレンジ背景のイラストを **もとにして** 作った。アーテック社の製品の写真やロゴは使っていない。左下の小さいアイコンと外側の白い枠は取り除いた（左下は上の背景で塗りつぶした）。
  - カード（600×372）は背景ごと切り出して縮小した。接続モーダルの絵（95×95）とカテゴリ・カードの小さい絵（40×40）は、基板とケースを正方形に切り出し、同じオレンジの背景で余白を埋めた。カテゴリの絵（VM の `blockIconURI`）は 40×40 と同じ絵。
- **商標の表記**: カードの説明は「アーテックロボの Studuino®（スタディーノ）基板を動かす。**アーテックロボは株式会社アーテックの製品で、Studuino® は同社の登録商標です。**」。Studuino® は登録商標なので ® を付ける。アーテックロボは商標の扱いを確かめていないので、「登録商標」と言い切らず「株式会社アーテックの製品」と書く。カードには「協力: Artec Co., Ltd.」も出る（実際に協力いただき、基板も提供いただいている）。紹介ページ（`pages/about.html`）の紹介にも同じ一文を入れ、絵はカードと同じ絵（ケースに入った基板）にした。

  ![紹介ページの計測と制御のカード](screenshots/0701-about-page-1280x800.png)

### 移行期間（前の名前のカード）

前の名前の資料（授業の手引き・プリント）が「スモウルボットS1 を選ぶ」と書いているので、**1 年の移行期間**を置く。

- 拡張機能ライブラリには、**アーテックロボ** のカードのすぐ後ろに、前の名前・前の絵（スモウルボットS1 のロボットの写真。`smalrubot-s1/legacy-smalrubot-s1*.png`）の **スモウルボットS1** のカードも出す。説明は「アーテックロボの前の名前です。選ぶと、アーテックロボが使えます。」。
- どちらのカードを選んでも、読みこむのは同じ拡張機能 `smalrubotS1`（ブロック・作品・Ruby は同じ）。拡張機能の ID は 1 つのまま。前のカードはライブラリの中だけの別の項目（キーと DOM の id は `smalrubotS1Legacy`）で、選ぶと今のカードに置きかえてから読みこむので、接続の流れも同じになる。
- 前のカードを選ぶと、画面の上に **名前が変わったことの知らせ**（アラート・閉じるボタンつき。`data-testid="smalrubot-s1-renamed-alert"`）が出る: 「スモウルボットS1 は「アーテックロボ」に名前が変わりました。中身は同じです。これからは「アーテックロボ」を選んでください。」。アラートは接続モーダルより上に出るので、接続の手順の途中でも読める。
- 前のカードには `smalrubot` / `スモウルボット` などのタグを付けてある（拡張機能ライブラリはいまは検索欄を出していないが、検索を出したときに前の名前で見つかる）。
- **期限**: 前のカードを出すのは **2027-11-30 まで**（その日の終わりまで。端末の日付で判断）。日付は `legacy-card.jsx` の `SMALRUBOT_S1_LEGACY_CARD_LAST_DAY` の 1 か所で、過ぎると自動で出なくなる。期限が来たら、前のカードのコード（`legacy-card.jsx`・前の絵・知らせ・翻訳・テスト・このセクション）を消す。

![拡張機能ライブラリの 2 枚のカード](screenshots/0402-library-legacy-card-1280x800.png)

![前のカードを選んだときの知らせ](screenshots/0403-renamed-alert-1280x800.png)

### 変えないもの

前の作品を開けるように、次のものは **変えない**:

- 拡張機能の ID: `smalrubotS1`
- ブロックの opcode（`smalrubotS1_action` など。下の表）
- メニューの名前（`actions` / `sensorPositions` / `positions`）と、メニューの **値**（`forward` / `left` / `touch` など）。選択肢を増やすときは値を **足すだけ** にして、既存の値の意味を変えない
- Ruby のメソッド名（`action` / `bend_arm` / `sensor_value` など）と、`smalrubot_s1.` の **読みこみ**
- ファームウェア（`smalrubot-firmware.hex.js`）と基板との通信のしかた
- 翻訳メッセージのキー（`smalrubotS1.*` / `gui.smalruby3.extension.smalrubotS1.*` など）。変えるのは値（表示の文字）だけ
- ソースのファイル名・ディレクトリ名（`scratch3_smalrubot_s1/`、`smalrubot-s1-*-step.jsx` など）と、計測イベント名（`smalrubot_s1`。[`docs/analytics/`](../analytics/)）
- このドキュメントの置き場所（`docs/extension-smalrubot-s1/`）。ID を変えない方針に合わせる

## ポートの配置

ポートの配置は、いまのスモウルボットS1 の配置のまま変えない。既存のブロックは、部品ごとに挿すポートが決まっているので、それに従う。

| ポート | 部品 | 使うブロック |
|---|---|---|
| A0 / A1 | LED（左 / 右） | `turnLedOn` / `turnLedOff` |
| A2 | タッチセンサー | `getSensorValue`（`touch`） |
| A4 / A5 | 赤外線センサー（フォトリフレクタ）（左 / 右） | `getSensorValue`（`left` / `right`） |
| A6 | 光センサー | `getSensorValue`（`light`） |
| A7 | 音センサー | `getSensorValue`（`sound`） |
| M1 / M2 | DC モーター（左 / 右） | `action` / `actionAndStopAfter` / `getMotorSpeed` / `setMotorSpeed` |
| D10 | サーボモーター（アーム） | `bendArm` / `setArmCalibration` |

ポートの割り当てを変えられる形は、この拡張機能の通常の使い方には入れない（下の「Studuino モードとの境目」）。

## ブロックと選択肢

### 方針

- **通常の拡張機能には、できる限りブロックを足さない**。そのかわり **ドロップダウンの選択肢を増やして**、一般的な名前でも選べるようにした。例: センサーのブロックで「左のセンサー (A4)」も「赤外線センサー（フォトリフレクタ）(A4)」も選べる。
- センサーの名前は、**教科書の一般的な名前を先に、部品名をかっこで** 書く:「光センサー (A6)」「赤外線センサー（フォトリフレクタ）(A4)」「タッチセンサー (A2)」「音センサー (A7)」。
- ひらがなの表示（ja-Hira）は、部品名や読みのかっこを付けず短くする（練習用の基板で文字が切れる・重なるため）。アルファベットはそのまま書く:「せきがいせんセンサー (A4)」「LED (A0)」「DCモーター (M1)」。練習用の基板・ブロック・メニュー・レッスンの文で同じ名前にそろえる。Studuino モードの部品名（入出力の設定・部品のブロック）も「せきがいせんセンサー」「DCモーター」「LED」にそろえる（漢字では教科書の名前の「赤外線センサー（フォトリフレクタ）」）。
- 教科書の例にある部品のうち Studuino に無いもの（超音波センサーなど）は扱わない。
- LED と DC モーターは同じメニュー（`positions`）を使うので、片方だけの選択肢は足せない。ブロックの文言にポートを書く（「[左▼] のLED (左:A0, 右:A1) をオンにする」）。

### ブロックの一覧

パレットの上から順に並べた。並びは前（スモウルボットS1）のままで、DC モーターを 1 つずつ動かすブロックを速さのブロックのあとに足した。見出しは付けない。

| opcode | 表示（日本語） | ポート |
|---|---|---|
| `action` | `[進める▼] (M1, M2)` | M1 / M2 |
| `actionAndStopAfter` | `(0.5) 秒 [進める▼] (M1, M2)` | M1 / M2 |
| `bendArm` | `(1) 秒でアーム（サーボモーター D10）を (90) 度に曲げる` | D10 |
| `getSensorValue` | `[光センサー (A6)▼] の値` | A2 / A4 / A5 / A6 / A7 |
| `turnLedOn` / `turnLedOff` | `[左▼] のLED (左:A0, 右:A1) をオン（オフ）にする` | A0 / A1 |
| `getMotorSpeed` | `[左▼] のDCモーター (左:M1, 右:M2) の速度 (%)` | M1 / M2 |
| `setMotorSpeed` | `[左▼] のDCモーター (左:M1, 右:M2) の速度を (50) (%) にする` | M1 / M2 |
| `controlMotor`（新しいブロック） | `DCモーター [M1▼] を [正転させる▼]` | M1 または M2 |
| `controlMotorAndStopAfter`（新しいブロック） | `(0.5) 秒 DCモーター [M1▼] を [正転させる▼]` | M1 または M2 |
| `setArmCalibration` | `アーム（サーボモーター D10）を (0) 度調整する` | D10 |

調整（-15〜15 度）をしたら、いまの角度をもう一度基板に送るので、アームはすぐに調整した位置へ動く。

### センサーの選択肢（`sensorPositions` メニュー）

上から並べた順。新しいブロックを出したときは、いちばん上の「光センサー (A6)」が選ばれている（前は「左」）。保存してある作品の値は変わらない。

| 値 | 表示 | 読むポート |
|---|---|---|
| `light` | 光センサー (A6) | A6 |
| `ir_a4`（新しい値） | 赤外線センサー（フォトリフレクタ）(A4) | A4（`left` と同じ） |
| `ir_a5`（新しい値） | 赤外線センサー（フォトリフレクタ）(A5) | A5（`right` と同じ） |
| `touch` | タッチセンサー (A2) | A2 |
| `sound` | 音センサー (A7) | A7 |
| `left` | 左のセンサー (A4) | A4 |
| `right` | 右のセンサー (A5) | A5 |

既存の値（`left` / `right` など）は残してあるので、前の作品はそのまま動く。

### 動きの選択肢（`actions` メニュー）

2 つのモーター（M1・M2）をいっしょに使って車を動かす。文言は前（スモウルボットS1）のまま。

| 値 | 表示 |
|---|---|
| `forward` | 進める |
| `backward` | バックさせる |
| `left` | 左に曲げる |
| `right` | 右に曲げる |
| `stop` | 止める |

### DC モーターを 1 つずつ動かすブロック

`action` は 2 つのモーターを同時に動かす。1 つのモーターだけを動かすときは `controlMotor`（DC モーター [M1▼] を [正転させる▼]）を使う。

- **`motors` メニュー**: 値と表示はポートの名前 `M1` / `M2`。
- **`motorDirections` メニュー**: `normal`（正転させる）/ `reverse`（逆転させる）/ `stop`（止める）。値は練習用の基板の `direction` と命令の記録の `value` と同じ。
- 速さは `setMotorSpeed` の値を使う（M1 = 左、M2 = 右）。`action` と同じく、止めるときは速さを送らない。
- **秒数つきのブロック**（`controlMotorAndStopAfter`）は、動かして、秒数が経ったらそのモーターだけを止める。「M1 を正転させる → 0.5 秒待つ → M1 を止める」と 3 つのブロックで書くと、ブロックの間の通信の時間が入って 0.5 秒より長く動くことが多い。1 つのブロックの中で止めるので、ミリ秒の単位で決めた時間だけ動かせる（`actionAndStopAfter` と同じ作り）。もう一方のモーターは止めない。

## Ruby の書き方

**書き出しは全部 `studuino.`**。メソッドの名前はブロックの名前にそろえ、メニューの選択肢はシンボル（`:forward`）で書く。**前の書き方も読みこめる**ので、前に書いた Ruby のプログラムや教材もそのままブロックにできる（ブロックにしてから書き出すと新しい書き方になる）。読みこめる前の書き方は、`smalrubot_s1.` の呼び出し・文字列で書いた選択肢（`"forward"`）・前の名前（`led(位置, true/false)`・`get_motor_speed(位置)`・`dc_motor(モーター, 向き[, 秒数])`）。

| ブロック | Ruby |
|---|---|
| `action` | `studuino.action(:forward)` |
| `actionAndStopAfter` | `studuino.action(:forward, 0.5)` |
| `bendArm` | `studuino.bend_arm(90, 1)` |
| `getSensorValue` | `studuino.sensor_value(:light)` |
| `turnLedOn` / `turnLedOff` | `studuino.turn_led_on(:left)` / `studuino.turn_led_off(:left)` |
| `getMotorSpeed` | `studuino.motor_speed(:left)` |
| `setMotorSpeed` | `studuino.set_motor_speed(:left, 50)` |
| `controlMotor` | `studuino.control_motor(:M1, :normal)` |
| `controlMotorAndStopAfter` | `studuino.control_motor(:M1, :normal, 0.5)` |
| `setArmCalibration` | `studuino.arm_calibration = 0` |

シンボルはメニューの値（`forward` / `backward` / `left` / `right` / `stop`、`light` / `ir_a4` / `ir_a5` / `touch` / `sound` / `left` / `right`、`M1` / `M2`、`normal` / `reverse` / `stop`）。メニューに無い値（`studuino.action(:jump)` など）は、変換のエラーになる。

シンボルにした理由: 選択肢は決まった値の中から選ぶもので、自由な文字列ではないため。Ruby の gem として実装するときも、決まった値をシンボルで受けとるのが Ruby のふつうの形になる。メソッドの名前をブロックの名前（`turnLedOn` → `turn_led_on`、`controlMotor` → `control_motor`）にそろえたのは、ブロックと Ruby を行き来するときに、名前から同じ命令だと分かるようにするため。

```ruby
# 前の書き方（読みこめる）
smalrubot_s1.sensor_value("ir_a4")
# ブロックにしてから書き出すと
studuino.sensor_value(:ir_a4)
```

- 変換器は、同じ表（メソッドと引数のチェック）を `studuino` と `smalrubot_s1` の 2 つのレシーバーで登録している。Ruby タブのふりがな（「アーテックロボ」）と補完も両方のレシーバーで同じ。補完は `studuino.` を入れ、`smalrubot` と打っても見つかる。
- `studuino` は、ほかの拡張機能のレシーバー（`mesh` / `koshien` など）やスプライトのメソッドと名前がぶつからない。同じ名前のローカル変数を作ると、Ruby のふつうの決まりどおりそちらが先になる（`smalrubot_s1` のときと同じ）。
- Studuino モード（`docs/studuino-mode/`）も、同じ `studuino.` の書き方を使う前提（ポートの設定の書き方はそちらで決める）。

## 練習用の基板

実機の基板が無くてもプログラムを動かして確かめられるように、ブラウザの中に **練習用の基板**（ソフトウェアの基板）を入れた。考え方は、チャットのレッスンの「練習相手」（ブラウザの中で折り返すメッシュの相手）と同じ。実装は `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/practice-board.js`。

### 自動切りかえ

- **実機がつながっていなければ（接続の状態が `connected` でなければ）、自動で練習用の基板** を使う。LED・モーター・サーボの命令は練習用の基板に届き、センサーのブロックは練習用の基板の値を返す。シリアルには何も書かない。Web Serial の無いブラウザ（iPad など）でも、接続のエラーを出さずに練習用の基板で動く。
- **実機がつながったら（`connected` になったら）、実機** を使う。切れたら（`disconnecting` / `disconnected`）練習用の基板にもどる。つないでいる途中（`scanned` / `connecting`）は、まだ練習用の基板。
- 実機につながっているときにシリアルへ出すコマンドは、練習用の基板を入れる前と同じ。
- 作品を止める（止めるボタン）と、実機（つながっていれば）と練習用の基板の両方で、LED を消してモーターを止める。
- 作品を読みこむ（「ファイル → 新規」も。`PROJECT_LOADED`）と、練習用の基板のサーボの角度とキャリブレーションをはじめ（90°・0）にもどす。左右のモーターの速さもはじめ（50%）にもどす（つないだ実機の速さも同じ）。緑の旗（`PROJECT_START`）と止めるボタンでは、サーボの角度とモーターの速さは残す。
- モーターの速さ（`setMotorSpeed`）は設定なので、両方の基板に入れる。つなぐ前に決めた速さも、つないだあとに使われる。
- いまどちらを使っているかは、状態の `mode` でわかる（パネルの「練習用の基板」/「実機（Studuino）」の見出しに使う）。

### 状態の形

練習用の基板は、次の形の状態を持つ。変わるたびに、ランタイムのイベント **`STUDUINO_PRACTICE_BOARD_STATE`**（`Scratch3SmalrubotS1Blocks.PRACTICE_BOARD_STATE_EVENT`）で状態のコピーを送り、最新の状態を **`runtime.studuinoPracticeBoardState`** にも置く（拡張機能を読みこんだときにも 1 回送る）。

```js
{
    mode: 'practice',            // 'practice'（練習用の基板を使っている）/ 'device'（実機につながっている）
    leds: { A0: false, A1: false },                 // 左・右の LED。true = オン
    motors: {
        M1: { direction: 'stop', speed: 50 },       // 左のモーター
        M2: { direction: 'stop', speed: 50 },       // 右のモーター
    },
    servo: { D10: { degree: 90, calibration: 0 } }, // アームのいまの角度（0〜180）と調整（-15〜15）
    sensors: { A2: 0, A4: 0, A5: 0, A6: 0, A7: 0 }, // タッチ・赤外線（左）・赤外線（右）・光・音
    layout: {                                       // 役割ごとのポート（入出力の設定から決める。割り当てが無い役割は null）
        leds: { left: 'A0', right: 'A1' },
        motors: { left: 'M1', right: 'M2' },
        servo: 'D10',
        sensors: { touch: 'A2', irLeft: 'A4', irRight: 'A5', light: 'A6', sound: 'A7' },
    },
}
```

- 通常モードは、いつも教科書のロボットカーの配線。`leds` / `motors` / `servo` / `sensors` のキーは、
  **決まったポート**（下の「入出力の設定とポート」）。
- `direction` は `'normal'`（正転）・`'reverse'`（逆転）・`'stop'`（停止）。`controlMotor` はそのモーターだけを変える。前進 = M1/M2 とも正転、後退 = とも逆転、左に回る = M1 逆転・M2 正転、右に回る = M1 正転・M2 逆転。
- `speed` は、最後に動かしたときの速さ（%）。実機と同じく、速さのブロックは次に動かしたときから使われる。止めても `speed` は残る。
- `bendArm` は実機と同じく、秒数のあいだ角度を少しずつ変える（`degree` がフレームごとに変わる）。

### 入出力の設定とポート

通常モード（つないで動かす）は、**いつも決まったポート（教科書のロボットカーの配線）** で動く。通常モードのファームウェアの
ポートは決まっているので、入出力の設定（`extensionStorage.smalrubotS1` の `ports`）を変えると実機では動かなくなるため。
入出力の設定は Studuino モードのときだけ使い（[`docs/studuino-mode/ports.md`](../studuino-mode/ports.md) の「保存の形」）、
通常モードのあいだも作品に残す。実装は VM の `getActiveStuduinoSettings`（通常モードでは `ports` を `DEFAULT_PORTS` にする）と `normal-layout.js`。

| ブロックの役割 | ポート |
|---|---|
| LED の左・右 | A0・A1 |
| 赤外線センサーの左（`left` / `ir_a4`）・右（`right` / `ir_a5`） | A4・A5 |
| タッチ・光・音のセンサー | A2・A6・A7 |
| アーム（サーボモーター） | D10 |
| DC モーターの左・右 | M1・M2 |

- センサーのメニューの文言のポート（「光センサー (A6)」の A6）も決まったポートのまま。
- 実機は、つないだときに決まったポートを初期化する。練習用の基板とパネルも決まったポートで描く。
- 通常モードのパレットの部品のブロック（`studuino.`）も、決まったポートの部品だけを出す。つないでいないときは、この練習用の基板に写す
  （[`docs/studuino-mode/blocks.md`](../studuino-mode/blocks.md) の「部品のブロックをつないで動かすとき」）。

### 初期値

| もの | 初期値 | 理由 |
|---|---|---|
| センサー（既定は A2 / A4 / A5 / A6 / A7） | すべて `0` | 実機なしで動かしていた作品は、これまでセンサーが 0 だった。同じ値から始める |
| LED（既定は A0 / A1） | オフ | 実機の初期化のあとと同じ |
| モーター（既定は M1 / M2） | 停止・速さ 50 | 速さは実機の既定値（50%）と同じ |
| サーボ（既定は D10） | 90 度・調整 0 | 実機をつないだときの角度と同じ |

センサーの値は数で受け取り、範囲は制限しない（パネルのスライダーの範囲はパネルで決める）。

### GUI から使う入口

拡張機能のインスタンス（`vm.runtime.peripheralExtensions.smalrubotS1`）のメソッド:

| メソッド | 説明 |
|---|---|
| `getPracticeBoardState()` | 状態のコピーを返す |
| `setPracticeSensorValue(portOrPosition, value)` | センサーの値を変える。ポート（`'A6'`）か、センサーの選択肢の値（`'light'` / `'ir_a4'` / `'left'` など）で指定する。知らないポート・数でない値は `false` を返して変えない |

GUI は、イベントを聞いて表示し、センサーの値はこのメソッドで変える（ほかの値は書きかえない）。

### パネル

アーテックロボの拡張機能を読みこむと、**コードエリアの右上（ステージの列のすぐ左）** に練習用の基板のパネルが出る。たためる。
実装は `packages/scratch-gui/src/containers/studuino-practice-board.jsx`（状態を読む・センサーの値を変える）と
`packages/scratch-gui/src/components/studuino-practice-board/`（表示）。

![練習用の基板のパネル（1300×600）](screenshots/0501-practice-board-1300x600.png)

![ひらがなの表示（ja-Hira）の練習用の基板のパネル（1300×600）](screenshots/0505-practice-board-ja-hira-1300x600.png)

- **見出し**: 「練習用の基板」（ひらがなの表示は「れんしゅうようのきばん」。Studuino モードのパネルと同じ題。見出しにマウスを乗せると「実機がつながっていないので、ブロックはこの練習用の基板で動きます。」）。実機につながっているあいだ（`mode` が `'device'`）は
  「実機（Studuino）」（ひらがなの表示は「じっき（スタディーノ）」）に変わり、センサーの操作と部品の表示を消す（命令は実機に届き、練習用の基板は使わないため）。
  実機と練習用は、見出しの色の違いでも見分けられる（`studuino-practice-board.css`）。
- **センサー**（拡張機能の選択肢と同じ名前。ポートは入出力の設定で割り当てたもの。下は既定の設定のとき。割り当てていない部品は出さない）:
  - 光センサー (A6)・赤外線センサー（フォトリフレクタ）(A4) / (A5)・音センサー (A7) は **スライダー（0〜1023）と数字**。
    範囲は Studuino のアナログの値（`analogRead`）と同じ。
  - タッチセンサー (A2) は **押しているあいだだけ押した値になるボタン**（マウス・タッチ・スペース / Enter キー）。
    Studuino のタッチセンサーと同じく **押すと 0、はなすと 1**。拡張機能を読みこんだ直後の練習用の基板は 0（押した）なので、
    パネルは最初に 1 回だけ 1（はなした）にそろえる。入出力の設定でタッチセンサーを別のポートに移したときも、
    新しいポートは 0 から始まるので、そのポートで 1 回だけそろえる。
  - センサーの名前の前に、入出力の設定と同じ部品の線の絵（光センサー・赤外線センサー・音センサー・タッチセンサー）を出す。
- **仕事を行う部分**: LED (A0) / (A1) のオン・オフ（入出力の設定と同じ LED の線の絵。点いているあいだは橙）、DC モーター (M1) / (M2) の向きと速さ (%)（向きは大きめの印と色で見分ける: 正転 = 緑の右回りの矢印、逆転 = 青の左回りの矢印、停止 = 灰色の四角。状態の文字も同じ色）、
  サーボモーター (D10) のいまの角度（数字と簡単な針）。
  状態の文が長く部品名と 1 行に入りきらないときは、状態を部品名の下の行に右寄せで回す（Studuino モードのパネルと同じ CSS。1 行に入るときは 1 行のまま）。
- **たたむ / ひらく**: 見出しの「−」でたたむと、同じ場所に小さな「練習用の基板」のボタンが残る。たたんだかどうかは端末に覚える。

![たたんだとき](screenshots/0502-practice-board-folded-1300x600.png)

![実機につながっているとき](screenshots/0503-practice-board-device-1300x600.png)

#### 置き場所と出す条件

- **コードエリアの右上**に重ねる（コードのタブと Ruby のタブ）。ステージの列は動かさない。ステージの列の下（スプライトの情報）は
  レッスンのヒントが指す場所なので使わない。
- レッスンのチャットの「練習相手のパネル」も同じ場所（ステージの列のすぐ左）に出る。**練習相手のパネルが出ているときは、その左に並べる**
  （レッスン 4 の IoT で両方が同時に出ても重ならない）。練習相手のパネルをたたむと、そのボタンの左に並ぶ。
  チャレンジを始めたときに自動で開くヒントの吹き出しは、どちらのパネルよりも手前に出る（ヒントを小さくすると見える。練習相手のパネルと同じ）。

  ![練習相手のパネルと同時に出るとき（ヒントは小さくしたところ）](screenshots/0504-practice-board-with-partner-1300x600.png)
- 1300×600（ステージが中サイズ）では、パネルの高さは画面に収まる（ひらいたときの下端がコードエリアの右下のズームのボタンにかからない）。
- コスチューム・音のタブ、ステージを全画面にしたとき、プレイヤーだけの表示では出さない。スマホの小さい画面（MobileGui）にも出さない。
- 拡張機能を一度読みこむと、ほかの作品を開いても出たまま（拡張機能のカテゴリが残るのと同じ）。

#### data-testid

| data-testid | 要素 | 説明 |
|---|---|---|
| `studuino-practice-board` | section | パネル（`data-mode` = `practice` / `device`） |
| `studuino-practice-board-mode` | span | 見出し（「練習用の基板」/「実機（Studuino）」） |
| `studuino-practice-board-close` | button | たたむ |
| `studuino-practice-board-open` | button | たたんだときの「練習用の基板」のボタン（ひらく） |
| `studuino-practice-board-device-note` | p | 実機につながっているときの説明 |
| `studuino-practice-board-sensor-<port>` | input (range) | センサーのスライダー（既定は A6 / A4 / A5 / A7） |
| `studuino-practice-board-sensor-value-<port>` | span | センサーの値の数字（タッチセンサーも） |
| `studuino-practice-board-touch-<port>` | button | タッチセンサーのボタン（`aria-pressed`。既定は A2） |
| `studuino-practice-board-led-<port>` | span | LED（`data-on` = `true` / `false`。既定は A0 / A1） |
| `studuino-practice-board-motor-<port>` | div | DC モーター（`data-direction` = `normal` / `reverse` / `stop`。M1 / M2） |
| `studuino-practice-board-servo-<port>` | div | サーボモーター（既定は D10） |

`<port>` は決まったポート（「入出力の設定とポート」）。
| `studuino-practice-board-servo-degree` | span | サーボの角度の数字 |

## 命令とセンサーの値の記録

レッスンで「できた」を判定するために、拡張機能が **出した命令**（LED のオン／オフ、モーターの向きと速度、サーボの角度）と **読んだセンサーの値** を記録する（`scratch3_smalrubot_s1/command-log.js`）。

- **実機でも練習用の基板でも、同じ記録で判定する**（どちらを使ったかで判定を変えない）。記録はブロックの処理（`Scratch3SmalrubotS1Blocks` の各ブロックのメソッド）の 1 か所で書くので、どちらの基板でも同じ形になる。
- 手元に無いセンサーがあるときは、**代わりのセンサーを使っても「できた」** にする（判定はセンサーの種類にしばりすぎない。`docs/lessons/README.md` の `boardCommand` の `whenSensor`）。
- 作品のデータ（sb3）には保存しない。

### 記録の形

1 件は次のオブジェクト。古い順に並ぶ。

| 項目 | 値 |
|---|---|
| `seq` | 1 件ごとに 1 ずつ増える番号（消しても戻らない） |
| `t` | 記録を消してから（緑の旗から）の時間（ミリ秒） |
| `board` | `device`（実機）/ `practice`（練習用の基板）。判定では見ない |
| `kind` | `led` / `motor` / `servo` / `servoCalibration` / `sensorRead` |
| `port` | 通常のブロックは `A0` `A1`（LED）、`M1` `M2`（モーター）、`D10`（サーボ）、`A2` `A4` `A5` `A6` `A7`（センサー）。部品のブロックは、割り当てたポートをそのまま（`D9`・`A3` など） |
| `value` | `on` / `off`（LED）、`normal` / `reverse` / `stop`（モーター）、角度（サーボ 0〜180・調整 -15〜15）、読んだ値（センサー） |
| `speed` | モーターの速さ（%。止めたときは 0） |
| `sensor` | `touch` / `irPhotoreflector` / `light` / `sound`（センサー）。部品のブロックだけのものは `temperature`（温度センサー）/ `button`（ボタン） |

- ブロックの名前ではなく **ポートと値** で残す。「進める」などの `action` は `M1`・`M2` の 2 件になる。`controlMotor` は動かした 1 つのモーターの 1 件になる。速さを決めるブロックは記録しない（次の `action` の `speed` に出る）。
- **同じ命令をくり返しても毎回記録する**（練習用の基板の状態のイベント `STUDUINO_PRACTICE_BOARD_STATE` は、値が変わったときだけ出る）。ただし秒数つきの「アームを曲げる」は毎フレーム角度を送るので、途中の角度は変わったときだけ記録する（最後の角度はいつも記録する）。
- **部品のブロック**（`studuino-blocks.js`。「LED (A0) をオンにする」など）も、同じ形で記録する（`studuino-parts-log.js`）。
  通常のブロックで書いても部品のブロックで書いても、レッスンの判定は同じに通る。
  - `board` は、つないだ実機を動かしたときは `device`、練習用の基板（通常モードでつないでいないとき・Studuino モード）のときは `practice`。
    Studuino モードの部品のブロックは、つないでいても練習用の基板を動かすので `practice`。
  - そのポートにその部品を割り当てているときだけ記録する（割り当てていないポートへの命令は何も動かないため）。メニューに無い値も記録しない。
  - DC モーターの向きは、そのときの速さ（%）を `speed` に入れる。ブレーキ・惰性はどちらも `stop`（`speed` は 0）。速さを変えるだけのブロックは記録しない（通常のブロックと同じ）。
  - サーボモーターは、予約したサーボモーターを動かすブロックでも、動かした 1 つごとに 1 件。M 秒で動かすあいだの角度は、変わったときだけ記録する（最後の角度はいつも記録する）。
  - タッチセンサー・ボタンは、通常のブロックと同じく `0` = 押した・`1` = 押していない。
  - ブザーは記録しない（`kind` に無い）。
- 停止ボタン（`stopAll`）で LED を消し、モーターを止めるのは作品の命令ではないので記録しない。
- 上限は 1000 件（古いものから捨てる）。

### 読み方

| API | 内容 |
|---|---|
| `getCommandLog(limit?)` | 記録の写し（`limit` で最後の N 件） |
| `clearCommandLog()` | 記録を消す |
| runtime のイベント `STUDUINO_COMMAND_LOG`（`Scratch3SmalrubotS1Blocks.COMMAND_LOG_EVENT`） | 1 件ごとに、その写しを送る |
| runtime のイベント `STUDUINO_COMMAND_LOG_CLEAR`（`COMMAND_LOG_CLEAR_EVENT`） | 記録を消したとき |

記録は緑の旗（`PROJECT_START`）と作品の読みこみ（`PROJECT_LOADED`）で消える。レッスンの判定（`goal-monitor.js`）は、チャレンジを開いたときから上のイベントを受けて自分の事実（facts）に入れる。

## Studuino モードとの境目

ポートの割り当てを変えられ、プログラムを Studuino 単体で動かす「Studuino モード」は、別の EPIC で設計中（新しいブロックは基本的にそちらで足す）。

## UI / 操作フロー

![拡張機能ライブラリのアーテックロボのカード](screenshots/0401-library-card-1280x800.png)

### 接続

1. ブロックパレットの「拡張機能を追加」から **アーテックロボ** を選ぶ（2027-11-30 までは **スモウルボットS1** のカードを選んでもよい）
2. 接続モーダルが専用フローで開く（`smalrubot-s1-*-step.jsx` 系）。最初の画面には次の 3 つがある
   - **「接続する（生徒用）」**（大きなボタン）: 実機につなぐ
   - **「アーテックロボ（Studuino）が無い人はこちら」**（点線の枠のボタン・`smalrubot-s1-initial-practice`）: 接続の画面を閉じて、
     コードエリアの右上に出る **練習用の基板** で進める（実機が無い生徒が迷わないように）
   - **「ファームウェアを書きこむ（先生用）」**（下の段の小さなリンク・`smalrubot-s1-initial-flash-firmware`）: 先生が新しい
     Studuino を準備するときと、Studuino モードで書きこんだあと（[`docs/studuino-mode/write.md`](../studuino-mode/write.md) の「ファームウェアに戻す」）に
     行う操作なので、生徒用のボタンと同列にしない。説明は「新しい Studuino と、Studuino モードで書きこんだあとに行います。」

   ![Studuino 初期ステップ](screenshots/0101-initial-step-1280x800.png)

3. 「接続する（生徒用）」→ Web Serial のデバイス選択ダイアログ
4. 基板を選んで承認
5. 接続完了

### ファームウェアフラッシュ

1. 接続モーダルの「ファームウェアを書きこむ（先生用）」、または接続に失敗した画面の「ファームウェアを書きこむ（先生用）」から起動（先生の作業なので、メニューバーの「アーテックロボ」のメニューには置かない）
2. ファームウェアフラッシュモーダル (`smalrubot-firmware-modal`) が開く。**macOS では PL2303 Serial Driver アプリのインストール案内** が先に表示される

   ![ファームウェアモーダル (macOS)](screenshots/0201-firmware-modal-macos-1280x800.png)

3. 「セットアップ完了、書きこみに進む」→ 基板を選んで書きこみ開始
4. 進捗表示の後、完了

### ブロックパレット

接続後はブロックパレットの **アーテックロボ** カテゴリに専用ブロックが表示される（ブロックの一覧は上の「ブロックと選択肢」）：

![アーテックロボのブロックパレット](screenshots/0301-block-palette-1280x800.png)

Ruby タブのふりがなでは、`studuino` の上に「アーテックロボ」と出る:

![Ruby タブのふりがな](screenshots/0601-furigana-1280x800.png)

## 主要ファイル

### scratch-gui

#### コンポーネント / コンテナ

- `packages/scratch-gui/src/components/smalrubot-firmware-modal/` — ファームウェアフラッシュモーダル
- `packages/scratch-gui/src/containers/smalrubot-firmware-modal.jsx`
- `packages/scratch-gui/src/components/studuino-practice-board/` — 練習用の基板のパネル（表示）
- `packages/scratch-gui/src/containers/studuino-practice-board.jsx` — 練習用の基板のパネルのコンテナ（状態を読む・センサーの値を変える・置き場所を測る）
- `packages/scratch-gui/src/components/connection-modal/smalrubot-s1-*-step.jsx` × 5 — 専用接続ステップ（initial / connecting / connected / error / unsupported）
- `packages/scratch-gui/src/lib/libraries/extensions/smalrubot-s1/legacy-card.jsx` — 移行期間の前の名前のカード（期限の定数・期限の判定・カードの差しこみ・選んだカードの置きかえ。純粋関数）

#### ライブラリ

| ファイル | 役割 |
|---|---|
| `packages/scratch-gui/src/lib/smalrubot-firmware-flasher.js` | WebSerial 経由の STK500v1 ファームウェアフラッシュ実装 |
| `packages/scratch-gui/src/lib/smalrubot-firmware.hex.js` | ファームウェアバイナリ (HEX 形式) |

#### Ruby Generator / Converter

| ファイル | 役割 |
|---|---|
| `packages/scratch-gui/src/lib/ruby-generator/smalrubot_s1.js` | ブロック → Ruby（`studuino.` で書き出す） |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/smalrubot_s1.js` | Ruby → ブロック（`studuino.` と `smalrubot_s1.` を読みこむ） |

#### Redux

- `packages/scratch-gui/src/reducers/smalrubot-firmware.js` — フラッシュ進捗 state
- `packages/scratch-gui/src/reducers/modals.js` — ファームウェアモーダル開時に接続モーダルを自動で閉じる

#### 翻訳

- `packages/scratch-gui/src/locales/ja.js` / `ja-Hira.js` / `en.js` — 拡張機能の名前・ブロック・選択肢の表示（`smalrubotS1.*`）

#### Smalruby マーカー (upstream への埋め込み)

- `src/components/menu-bar/menu-bar.jsx` — アーテックロボのメニュー（つないで動かす／書きこんで動かす。[`docs/studuino-mode/`](../studuino-mode/)）
- `src/components/connection-modal/connection-modal.jsx` — 専用フロー振り分け
- `src/containers/connection-modal.jsx` — ファームウェアフラッシュ起動
- `src/components/connection-modal/error-step.jsx` — エラーステップでのファームウェアボタン
- `src/components/gui/gui.jsx` — 練習用の基板のパネルの配置
- `src/containers/extension-library.jsx` — 前の名前のカードの差しこみと、選んだときの置きかえ・知らせ
- `src/lib/alerts/index.jsx` — 名前が変わったことの知らせ（`smalrubotS1Renamed`）

詳細マーカー一覧: `docs/maintenance/smalruby-markers-gui.md`

### scratch-vm

- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/index.js` — 拡張機能本体（Web Serial 通信、コマンド送受信、センサー値ポーリング、ポートの初期化、実機と練習用の基板の切りかえ）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/practice-board.js` — 練習用の基板（状態と、実機と同じ操作）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/normal-layout.js` — 通常のブロックの役割（左の LED・アームなど）を、入出力の設定のポートに対応させる
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/command-log.js` — 出した命令と読んだセンサーの値の記録（レッスンの判定用・上限つき）
- `packages/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-parts-log.js` — 部品のブロックの命令を、通常のブロックと同じ形で記録に残す（部品の基板を包む）

### infra / ruby

なし。

## 設定・データ永続化

| 置き場所 | キー | 内容 |
|---|---|---|
| localStorage | `smalruby:studuinoPracticeBoardOpen` | 練習用の基板のパネルをひらいているか（`'false'` でたたむ。既定はひらく） |

接続情報は揮発的（リロードで切断される）。練習用の基板の値（センサーなど）も保存しない。

## 動作環境

- **対応 OS**: Windows, ChromeOS, macOS（macOS は PL2303 Serial Driver 必要）
- **対応ブラウザ**: Chrome / Edge（Web Serial API サポート必要）
- **iPad / Android**: 実機は非対応（Web Serial 未サポート）。練習用の基板は実機を使わないので、これらでも動く（iPad はパネルも出る。スマホの小さい画面（MobileGui）にはパネルを出さない）

## テスト

- 単体テスト: `packages/scratch-gui/test/unit/lib/smalrubot-firmware-flasher.test.js`, `packages/scratch-gui/test/unit/containers/studuino-practice-board.test.jsx`（パネル）, `packages/scratch-gui/test/unit/lib/smalrubot-s1-legacy-card.test.jsx`（前の名前のカード）
- 結合テスト: `packages/scratch-gui/test/integration/smalrubot-firmware.test.js`, `smalrubot-s1-connection-flow.test.js`, `smalrubot-s1-legacy-card.test.js`（前の名前のカード）
- VM 単体テスト: `packages/scratch-vm/test/unit/extension_smalrubot_s1.js`

## 関連ドキュメント

- [`guide.ja.md`](guide.ja.md) — アーテックロボの使い方（先生と学習者向け）。`https://smalruby.app/guide/artec-robo/` に公開している（`docs/docs-site/README.md`）。拡張機能ライブラリのカードの「?」（`helpLink`）は公開したページを開く
- [`docs/smalruby-language-spec-extensions.ja.md`](../smalruby-language-spec-extensions.ja.md) — 拡張機能の Ruby 表現
- [`docs/device-connection/`](../device-connection/) — connection-modal 共通基盤
- `docs/maintenance/smalruby-markers-gui.md` — upstream マーカー一覧
