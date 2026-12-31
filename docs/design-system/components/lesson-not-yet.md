# 「まだ」の印と［どこがまだ？］

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

レッスンの課題バーで、動かしたのに「できた！」が出ないときに、課題の文のどこがまだかを見せる形。部品は
`packages/scratch-gui/src/components/lesson-task-bar/`。いつ出すか・閉じ方は [`docs/lessons/README.md`](../../lessons/README.md) の「レッスンモード」。

## 決まり

1. **「まだ」と言い、「まちがい」と言わない。赤を使わない。**
   - なぜ: 作ってあって、試していないだけのこともある。
2. **「まだ」の印は、文の上から見て初めての 1 か所だけ。** できた言葉には ✓ を付ける。
   - なぜ: 全部に付けると、どこから直すか迷う。答えを書く問題の「初めてずれた 1 か所」（[`answer-screen.md`](answer-screen.md)）と同じ決め方。
3. **色だけに頼らない。** 地の色・下線・「まだ」の字の 3 つを付ける。
4. **ボタンは、要るときだけ出し、出たら「できた！」まで残す。** 課題バーの高さ（40px）は変えない。狭くなるのは課題の 1 行だけ。
   - なぜ: 出たり消えたりすると、押そうとしたときに見つからない。

## 値

| 部分 | 値 | トークン |
|---|---|---|
| ［どこがまだ？］ | 高さ 33px ほど・枠 2px の白・角丸 1rem・13px のふつうの太さ | `$color-not-yet-button`・`$color-not-yet-button-text` |
| まだの言葉 | 下線 4px | `$color-not-yet`・`$color-not-yet-text`・`$color-not-yet-line` |
| 「まだ」の札 | 文の 0.6 倍・白い文字・丸い地 | `$color-not-yet-tag` |
| ✓ | 文の 0.65 倍 | `$color-done-mark` |
| 文の行の高さ | 1.9（縦 400px 以下の画面では 1.65） | — |
| パネルの最大の高さ | 60vh（縦 400px 以下の画面では、画面の下の 8px 上まで。長い課題でも［ヒントを見る］が見えるように） | — |
| ［ヒントを見る］ | 青の地・白い文字・14px の太字 | `$motion-primary` |

見本: [`0213`](../../lessons/screenshots/0213-lesson-not-yet-panel-1300x600.png)・[`0214`](../../lessons/screenshots/0214-lesson-not-yet-panel-667x320.png)（スマホ）。
