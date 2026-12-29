# 答えを書く画面（独自）

プログラムを読み、動かす前に答えを書く画面（`packages/scratch-gui/src/components/lesson-answer/`）。動きの正は
[`docs/lessons/README.md`](../../lessons/README.md) の「答えを書く問題」。ここには見た目の決まりだけを書く。
見本: [`1201`](../../lessons/screenshots/1201-answer-table-1366x650.png)・[`1202`](../../lessons/screenshots/1202-answer-table-wrong-1366x650.png)。

| 部品 | 値 | トークン |
|---|---|---|
| 並べ方 | 左 1.12 : 右 1。あいだ 0.5rem。スマホの幅でも左右のまま、それぞれの中を送る | `$space-medium` |
| プログラムの地・言葉の帯・選ばれたタブ | 日本語タブと同じ紙の色と緑 | `$color-japanese-paper`・`$color-language-japanese` |
| 問題文で指す行 | 淡い緑の地 | `$color-success-background` |
| 次に動く行・変わった変数 | 黄色の地。変数は太字も付ける（色だけにしない） | `$color-highlight-background` |
| 表の見出し | 淡い緑の地・0.75rem の太字 | `$color-success-background`・`$font-size-small` |
| 答えの入力欄 | 幅 4.6em（6 列以上の表は 3.2em）・枠 1px・紙の色の地。フォーカスは枠を紫に | `$color-text-muted`・`$color-primary` |
| まちがいの印 | 枠 2px のオレンジと淡いオレンジの地（赤は使わない）。`aria-invalid` | `$color-warning`・`$color-warning-background` |
| 結果の文 | 注意・成功の色の組。見出しは太字。`role="status"` | `$color-warning*`・`$color-success*` |
| コンソール | エディタのコンソール（`smalruby-console/`）と同じ地と文字の色 | 直書き（同じ値） |
| 空欄 | 行の高さに収まる `<select>`（高さ 1.375rem・枠 1px・白い地） | `$color-text-muted`・`$color-surface` |
| 表示の比べ | 2 列の表。ちがう行の「いまの表示」に淡いオレンジの地と「ちがう」、同じ行に ✓ | `$color-warning-background` |
| 答えのプログラム | 紙の色の地。変わる行に黄色の地・太字・● | `$color-japanese-paper`・`$color-highlight-background` |
| ボタン | 主: ［答え合わせ］［動かして確かめる］［動かす］と、解けたあとの［次のチャレンジ］。副: ［答えを見て、まねる］［もう一度、自分で解く］ | [`README.md`](README.md) の「主ボタン・副ボタン」。余白だけ小さい |

- **表の印は 1 か所だけ**にする。全部の欄に ○ と × を付けると、考えずに × の欄だけを書きかえて当てられる。
- **「ちがう」・✓・● を、色だけにしない**。表示の比べと答えのプログラムは、いつも文字か印でも伝える。
- **責める言葉・点数・減点を出さない**。答えを見たときも、正解と同じ成功の色で出す。
- **押せない ▶ は `disabled` にせず `aria-disabled`** にする。キーボードでも止まれて、ツールチップ（`title`）の理由が届く。
- **「1 行ずつ見る」の端のボタンも `aria-disabled`** にし、▶ と同じ薄さ（中の字だけ不透明度 0.3・`cursor: not-allowed`）にする。
  枠とフォーカスの輪は薄くしない（［進む］を押し続けて終わりに着いても、いまいる所が分かるように）。
- 高さが 640px 以下の画面では、行間と余白を詰める（1024×600 で、答え合わせの前に送らずに全部見えるように）。
