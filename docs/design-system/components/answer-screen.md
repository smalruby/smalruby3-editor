# 答えを書く欄（独自）

答えを書く問題（表・回数・空欄・書きかえ）のあいだ、右の列に出す欄（`packages/scratch-gui/src/components/lesson-answer/`）。動きの正は
[`docs/lessons/answer-problems.md`](../../lessons/answer-problems.md) の「答えを書く問題」。ここには見た目の決まりだけを書く。
見本: [`1201`](../../lessons/screenshots/1201-answer-table-1366x650.png)・[`1202`](../../lessons/screenshots/1202-answer-table-wrong-1366x650.png)・
[`1207`](../../lessons/screenshots/1207-answer-blank-wrong-1366x650.png)・[`1208`](../../lessons/screenshots/1208-answer-edit-wrong-1366x650.png)。

| 部品 | 値 | トークン |
|---|---|---|
| 右の列 | レッスンのあいだ 480px（ステージの「大」と同じ）。左の列を縮めて入れる。白い地・枠 1px | `$color-surface`・`$color-border` |
| 問題文で指す行 | 淡い緑の地 | `$color-success-background` |
| 次に動く行・変わった変数 | 黄色の地。変数は太字も付ける（色だけにしない） | `$color-highlight-background` |
| 「1 行ずつ見る」 | エディタの下の端。エディタをその分だけ縮め、プログラムの行に重ねない | `$color-surface` |
| 表の見出し | 淡い緑の地・0.75rem の太字 | `$color-success-background`・`$font-size-small` |
| 時間の帯の図 | 表のすぐ下。1 行 18px・帯 13px の紫に、白い太字の時刻。待ちは 2px の点線（濃い朱色）。名前の列は 4.6em。目盛りは 0.625rem。見本: [`1213`](../../lessons/screenshots/1213-answer-bands-1366x650.png) | `$color-primary`・`$color-emphasis`・`$color-border`・`$font-size-small`・`$font-size-xsmall` |
| 欄の右の単位 | 回数は「回」。途中の値は、データの単位（無ければ何も出さない） | — |
| 答えの入力欄 | 幅 4.6em（6 列以上の表は 3.2em）・枠 1px・紙の色の地。フォーカスは枠を紫に | `$color-text-muted`・`$color-primary` |
| 欄の記号（ア・イ…） | 表では入力欄の左に太字。問いでは文の頭。空欄はドロップダウンの「ア を選ぶ」。点の付く問題では、選んだあとも前に付ける（「ア i + 1」） | `$font-weight-bold` |
| 選んで答える問い | 問いの文の下のドロップダウン。幅は右の列まで。枠と地は答えの入力欄と同じ | `$color-text-muted`・`$color-primary` |
| 題材の文 | 「問題のはじめの文」をたたんで置く（`details`）。初めは閉じておく | — |
| 空欄（ドロップダウン） | プログラムの行の中に置き、枠ごと 1 行の高さ。幅はいちばん長い選択肢に合わせる。白い地・枠 1px。矢印は自分で描く（ブラウザの矢印では行の高さを決められず、字の下が欠ける） | `$color-surface`・`$color-text-muted` |
| 表示の比べ | 見出しは表と同じ。ちがう行は淡いオレンジの地と「ちがう」、同じ行は ✓ | `$color-warning-background` |
| 答えの手本 | 紙の色の地。変わる行は黄色の地・太字・緑の ● | `$color-japanese-paper`・`$color-highlight-background`・`$color-language-japanese` |
| まちがいの印 | 枠 2px のオレンジと淡いオレンジの地（赤は使わない）。`aria-invalid` | `$color-warning`・`$color-warning-background` |
| 結果の文 | 注意・成功の色の組。見出しは太字。`role="status"` | `$color-warning*`・`$color-success*` |
| 表示の出力 | いつものコンソール（`smalruby-console/`）をそのまま、欄の中に置く。高さは 9rem まで。多いときはコンソールの中を送る | — |
| お知らせ | 画面の上のお知らせ（青・閉じるボタン・10 秒で消える）。使えないタブ・空欄に入れた答え・スマホ・途中で小さくなった画面。見本: [`1210`](../../lessons/screenshots/1210-answer-end-blank-1366x650.png)・[`1211`](../../lessons/screenshots/1211-answer-phone-667x320.png) | `AlertLevels.INFO_BLUE` |
| 通し練習: 問の切りかえ | 右の列のいちばん上の 1 行。小さいボタンを並べ、いまの問は紫の枠・薄い紫の地・太字（`aria-current`）。送っても上に残る | `$color-primary`・`$color-primary-transparent` |
| 通し練習: 右の列のフォーカス | 形や問が替わると、フォーカスは右の列に来る。キーボードのときだけ、列の内側に 2px の紫の枠（`:focus-visible`） | `$color-primary` |
| 通し練習: 時計 | 切りかえと同じ行の右の端に太字。めやすをこえたら、下に小さく「めやすをこえました」を足すだけ。**色を変えない**（急がせない） | `$font-size-small` |
| 通し練習: 結果 | 点の数だけ大きく（`calc($font-size-heading * 1.5)` = 2.25rem）。まちがえた所の表の見出しは、表と同じ淡い緑。見本: [`1220`](../../lessons/screenshots/1220-practice-result-1366x650.png) | `$font-size-heading`・`$color-success-background` |
| 通し練習: 前の回との比べ | 1 回 1 行で、名前・棒（高さ 0.75rem）・点・小さい日付。棒は日本語の緑、地は枠線の色。**下がった・同じときは何も書かない**（棒の色も変えない） | `$color-language-japanese`・`$color-border`・`$font-size-small` |
| 通し練習: ［問 n を見直す］ | まちがえた所の表と似た形の文の下に、副ボタン。まちがいの無い問には出さない | 副ボタン |
| ボタン | 主: ［答え合わせ］と、解けたあとの［次のチャレンジ］。副: ［答えを見て、まねる］［もう一度、自分で解く］ | [`README.md`](README.md) の「主ボタン・副ボタン」。余白だけ小さい |

- **動かすプログラムの無い問では ▶ を出さない**。旗は場所がずれないように、押せない形で残す。
- **表の印は 1 か所だけ**にする。全部の欄に ○ と × を付けると、考えずに × の欄だけを書きかえて当てられる。
- **帯の図は色だけで伝えない**。帯に時刻の数を書き、下に「色の帯 = 使っている時間　点線 = 待っている時間」と書く。時刻が入らない
  細い帯は、切れた数をまちがって読まないように、帯の横に書く。
- **帯の図の 1 行は 18px**。1024×600 でも、答え合わせの前に、表・図・ボタンが送らずに全部見えるように。
- **責める言葉・点数・減点を出さない**。答えを見たときも、正解と同じ成功の色で出す。答え合わせの文では、いつもこう書く。
  **点を出すのは、通し練習で時間を計って解いた結果だけ**（自分で計ると選んだときだけ出る）。結果でも、何点引かれたかは書かず、取れた点と、次に見る所を書く。
- **通し練習の 2 つの解き方は、同じ形で並べる**（見出し・説明・ボタン）。どちらを選んでもよいと読める文にし、「おすすめ」の印を付けない。
- **押せない ▶ と旗は `disabled` にせず `aria-disabled`** にする。キーボードでも止まれて、ツールチップの理由が届く。
  「1 行ずつ見る」の端のボタンも同じ（中の字だけ薄くし、枠とフォーカスの輪は薄くしない）。
- 高さが 640px 以下の画面では、行間と余白を詰める（1024×600 で、答え合わせの前に送らずに全部見えるように）。
