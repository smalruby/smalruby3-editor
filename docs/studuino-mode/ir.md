# Studuino モード — 構文木（Studuino IR）

> 全体は [`README.md`](README.md)。

ブロックから作る構文木の形と、C++ の書き出しの表。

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
- ポートの名前は `D2`〜`D12` / `M1` / `M2` / `A0`〜`A7` だけ。部品の種類は[`ports.md`](ports.md) の「部品の内部の名前」だけ。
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
- 上限（[`compile-api.md`](compile-api.md) の「上限」）: 定義の数 32・1 つの定義の引数 8・呼び出しの深さ 8（main から定義を呼ぶ段の数）。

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
  書きこみのモーダルで知らせる（S7。[`write.md`](write.md) の「警告と止めた理由の一覧」）。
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
  （ATmega168PA は 1KB）、変数の数・入れ子の深さに上限をつける（[`compile-api.md`](compile-api.md) の「上限」）。
