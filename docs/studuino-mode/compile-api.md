# Studuino モード — Lambda の API とライブラリ

> 全体は [`README.md`](README.md)。

hex を作る Lambda の要求・応答・上限と、使うライブラリのライセンス。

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
