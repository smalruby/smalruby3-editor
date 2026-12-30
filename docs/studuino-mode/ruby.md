# Studuino モード — Ruby

> 全体は [`README.md`](README.md)。

ブロックと Ruby の行き来の決まり。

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
