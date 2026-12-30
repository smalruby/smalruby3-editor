# Studuino モード（設計）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

- **Smalruby ランタイム対応**: ❌（smalruby3 gem では動かない。プログラムを hex にして Studuino に書きこむ、ブラウザ専用の機能）
- **デフォルト表示**: —（拡張機能ではなく「動かし方」。アーテックロボ（Studuino）の拡張機能の中で選ぶ）

> **🚧 このフォルダの docs は設計で、実装の途中**。「実装」と書いたところは実装済み。このあとの sub-issue
> （🧱 infra の Lambda と GUI）は、この docs を正として実装する。実装して形が変わったら、
> docs を実装に合わせて直す。「案」と書いたところは、担当の sub-issue で決めてよい。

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
[`docs/extension-smalrubot-s1/`](../extension-smalrubot-s1/) を参照。このフォルダは Studuino モードだけを書く。

### 拡張機能は 1 つ（M1〜M4）

- 拡張機能は **アーテックロボ（Studuino）1 つ**（`smalrubotS1`）。Studuino モードを別の拡張機能にしない。
  違いは **動かし方** だけで、「つないで動かす（通常モード）」と「Studuino に書きこむ（Studuino モード）」を
  拡張機能の中で選ぶ。
- **ブロックは 1 組**。ポートを選べる部品のブロックは、どちらの動かし方でも使う（通常モードで動かすときに
  ファームウェアのコマンドで足りるかは、部品のブロックの sub-issue で確かめる）。書きこまないと動かないものだけ、
  Studuino モードのときにパレットに出す。
  - **実装**: 部品のブロック（`studuino-blocks.js`）は通常モードのパレットにも出し、つないだ実機を動かす
    （[`blocks.md`](blocks.md) の「部品のブロックをつないで動かすとき」）。速さの単位は、部品のブロックも通常のブロックも %。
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

## 話題ごとのファイル

コードのコメントやほかの docs が、この README の節として名前を挙げているものは、次のファイルにある。

| ファイル | 中の見出し |
|---|---|
| [`mode.md`](mode.md) | モードの入り方と切り替え ／ 入り方 ／ 使えないブロック ／ モード切替の条件と確認のダイアログ ／ 警告の見た目 ／ 実装 ／ 日本語モードとは同時に使わない（第 1 弾） ／ 計測と制御のコースとは重ねない |
| [`blocks.md`](blocks.md) | 第 1 弾のブロック ／ 部品のブロック ／ 部品のブロックをつないで動かすとき ／ 標準のブロック ／ 第 2 弾 ／ ブロック定義を使う |
| [`ports.md`](ports.md) | ポートの設定（入出力の設定・S2） ／ ポートごとに選べる部品 ／ 入出力の設定のモーダル（実装） ／ ブロックのドロップダウン ／ 割り当てを外したとき ／ 補正値 ／ 保存の形 |
| [`ruby.md`](ruby.md) | Ruby ／ 書き方の決め方 ／ 宣言 ／ 部品の呼び出しとポート ／ 例 ／ 部品のメソッド ／ ブロック定義（`def`・#3162） ／ 決まりごと |
| [`ir.md`](ir.md) | 構文木 ／ 全体 ／ 文の op と C++ の書き出し ／ ブロック定義（`functions` と `call`・#3162） ／ 式の op と C++ の書き出し ／ ブラウザでの作り方（構文木の生成） ／ サーボモーターの予約 ／ ポートの定数の表 ／ C++ の全体の形 |
| [`compile-api.md`](compile-api.md) | Lambda の API ／ リクエスト ／ レスポンス ／ 上限 ／ ライブラリとライセンス ／ 使うライブラリ ／ hex を返すときのソースの入手方法 ／ アーテック社への確認 |
| [`write.md`](write.md) | 書きこみの流れ ／ 書きこむ ／ 実装 ／ 警告と止めた理由の一覧 ／ 練習用の基板で試す ／ 緑の旗と停止 ／ ファームウェアに戻す |

見出しではない名前は、次の所にある。

| 名前 | 読む所 |
|---|---|
| 部品の内部の名前 | [`ports.md`](ports.md) の「ポートごとに選べる部品」 |
| DC モーターの既定の速さ | [`blocks.md`](blocks.md) の「部品のブロックをつないで動かすとき」 |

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

| 範囲 | 節（ファイルは上の「話題ごとのファイル」） |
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
