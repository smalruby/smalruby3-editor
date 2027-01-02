# モニター: 新しいアイデアを話す

ふつうの言葉と画像で書いて渡すと、AI が行き先を見分け、足りないことだけを聞く窓。置き場・受け口・見分ける worker は [`../talk.md`](../talk.md)。

![書く前](../screenshots/monitor-talk-start-light.png)

![行き先と欄](../screenshots/monitor-talk-idea-light.png)

![公開しないほうがよい言葉・画像・GitHub に出る文](../screenshots/monitor-talk-public-light.png)

![AI が迷った話（種類の並びが、はじめから開く）](../screenshots/monitor-talk-doubt-light.png)

![似ているものと「#N に足す」](../screenshots/monitor-talk-similar-light.png)

![足す前に出る文](../screenshots/monitor-talk-add-light.png)

![定期タスクの予定と、だれがするか](../screenshots/monitor-talk-task-light.png)

![ホストの Claude に貼る文](../screenshots/monitor-talk-host-light.png)

![案から選ぶ](../screenshots/monitor-talk-vague-light.png)

![作る前に AI が聞く](../screenshots/monitor-talk-ask-light.png)

![その場の答え](../screenshots/monitor-talk-answer-light.png)

![その場の答え（暗い色）](../screenshots/monitor-talk-answer-dark.png)

![ホストの Claude に貼る文（暗い色）](../screenshots/monitor-talk-host-dark.png)

![ホストの Claude に貼る文（スマホの幅）](../screenshots/monitor-talk-host-phone.png)

![いまの作業に送る](../screenshots/monitor-talk-send-light.png)

![いまの作業に送る（スマホの幅・暗い色）](../screenshots/monitor-talk-send-phone-dark.png)

![頼みを分ける](../screenshots/monitor-talk-split-light.png)

![AI の案を見て「よい」](../screenshots/monitor-talk-first-light.png)

## 開く・閉じる

- 上の帯の「新しいアイデアを話す」か、キー `n`（文字を書いている欄の中では効かない）。
- 右から開く欄・ほかの窓が開いているあいだは、左下に同じボタンが出る（幅 900px 以上）。確認の画面では、上の行にある。
- 作業机の行の［中を見て答える］・［開く］からは、その話が開く。
- `Esc`・［閉じる］・窓の外を押すと、この窓だけが閉じ、フォーカスは開いた所へ戻る。開いているあいだ、下の画面のキーは効かない。

## 書く・渡す

- 言葉か画像のどちらかがあれば渡せる。画像は選ぶか貼り付ける（6 枚・1 枚 5 MB まで）。⌘ / Ctrl + Enter でも渡せる。
- 渡す前の言葉は localStorage（`autopilot:talkBox`）、画像は IndexedDB（`autopilot-talk`）に残り、閉じても開き直しても消えない。
- 書く前は 6 つの行き先が見える。

## 渡したあと

| 様子 | 出るもの |
|---|---|
| 読んでいる | 「読みました」と、めやすの時刻。待たずに種類を自分で選べる |
| めやすを過ぎた | ［もう一度頼む］。作業机の人間の番にも出る |
| 読み終わった | 人間の言葉・種類と［種類を替える］・見立て・似ているもの・欄・公開する文・作るボタン。作業机の人間の番にも出る |
| 作っている | 「GitHub に書いています」。ほかのことは押せない。窓を閉じても続く |
| 途中で止まった | できた Issue の番号と［続きをする］。作業机の人間の番にも出る |
| 作った・足した | Issue へのリンクと、このあとどうなるか |
| 終えた | 中は見られるが、作れない。［言葉を写して、書き直す］で書く欄に戻せる |

- **種類を替える**: 迷っているときは、はじめから開き、2 番めの見立てを先頭に置く。並びが開いているあいだ、ボタンは［替えない］になり、押すと並びだけをたたむ（窓は閉じない）。
  autopilot だけではできない見こみのものは、小さなタスクと定期タスクを押せない形にし、理由を出す。
- **先に聞きたいこと**: 聞くことは 1 つだけ。何のことか分からないときのほか、種類は分かるが「ここ」が何か分からないときも、欄の上に同じ答える欄が出る。
  小さなタスクと定期タスクは、答えるまでボタンが押せず、下にわけが出る（案を見せてもらうのも、答えてから）。EPIC は答えなくても作れる。作業机の行にも、聞いていることが出る。
  答えと画像を［答えを渡す］で渡すと、AI がもう一度読む。書きかけは localStorage（`autopilot:talkAnswers`）に残る（画像は、ページを閉じると消える）。渡しているあいだに足した画像は、上の書く欄に残る。話を消す・やめる・言い直すと、書きかけも消える。答えを渡さずに作った・足した・ホストに渡したときは、書きかけを上の書く欄に残して知らせる。
- **答える**: 替えるか、AI がそう見分けると、すぐ調べ始める。待つあいだはめやすの時刻。届くと、答え・「見た所」・「確かめていません」と、［分かった］［ここから、作ってもらう］［もっとくわしく、ホストで調べる］［言い直す］。
  めやすを過ぎると［もう一度頼む］と［ホストに貼る文にする］の両方が出て、作業机の人間の番にも出る。届いた答えは、見るまで「新しい答え」の印が付き、作業机の「新しい答え」の欄からも開ける。
- **いまの作業に送る**: AI が当てた作業のボタンと、ほかの作業を選ぶ欄＋［選んだ作業に送る］。どちらにも様子と、そこで前に話した時刻が出る。
  ボタンの上に、いつも「送っても作業は止まりません。止めたいときは、送ったあとで、その作業の所の［設計に戻す］（小さなタスクでは［EPIC にする］）を選びます。これまでどおり GitHub で止めることもできます（Status と 🙋）。」。送ると［#N の所を開く］が出る。違っていれば［新しいアイデアとして話す］。「差し戻す」は出さない。
- **案を出してもらう**: 2〜3 個の案と種類。押すと、その種類の欄に進む。どれも違えば［言い直す］か［ホストに相談する］。
- **2 つ以上の頼み**: 分けた形（題・種類・順番・その分の言葉）。［分けて、1 つずつ進める］で 1 つめが開き、下の「いっしょに分けたもの」からほかの分へ行ける。［1 つの EPIC にする］も選べる。
  分けたものには「もとの言葉の全部」の折りたたみが付く。
- 上の 3 つは、種類を替えたあとも［…に戻る］で戻れる。
- **作る前に、案を見せてもらう**: 小さなタスクと定期タスクに出る。「意見して」「提案して」とあれば、はじめから入っている。入っているあいだは、作るボタンの代わりに［案を見せてもらう］。
  待つあいだは、めやすと［案を待たない］。過ぎると［もう一度頼む］が出て、作業机の人間の番にも出る。届くと「AI の案」と［よい。この案で、作ってもらう］。
- **似ているもの**: 見出しの下に、様子の札・番号と題・わけ。前に話してまだ出していないものは［見る］で開く。足せないものには、そのわけも出す。
  探せなかった・まだ探していないときは、同じ見出しの下にそう出す（作る直前に探し、見つかれば作らずにここに出す）。
- **合意ずみの似た EPIC**（作っている途中・確かめる番）の［#N に足す］: 似ているものの行に出る。本文には足さず、上の「いまの作業に送る」と同じに、頼みとして届く。
- **［#N に足す］**: 設計待ちの EPIC にだけ、作るボタンの隣に出る。押すとまだ書かず、枠が「#N に足す文（公開されます）」に替わる。
  ［この文を #N に足す］で足し、［足さずに戻る］で元に戻る。欄が空でも足せる。言葉の印が残っていれば押せない。
- **欄**: 空いている欄に「教えてください」。EPIC では「まだ分からない（設計で決める）」を選べる。書いた文は 0.5 秒で daemon に置き、
  届くまでは localStorage（`autopilot:talkFields`）に残す。つながらない・保存できないあいだは、その場で知らせる。
- **公開しないほうがよい言葉**: 橙の枠に、言葉・わけ・代わりの言葉の欄・［言い換える］・［出してよい］。全部決めるまで作れない。決めたあとも選び直せる。
- **画像を公開しますか**: 1 枚ずつ［画像 N を出す］。はじめは全部「公開しない」。
- **GitHub に出る文（公開されます）**: 実際に書く題と本文の全部。欄を書くと、その場で変わる。
- **作るボタン**: EPIC は「EPIC にして、設計を待つ」、小さなタスクは「小さなタスクにして、作ってもらう」（不具合は「直してもらう」）。押せないときは、下にわけが出る。
  押すと、AI がもう一度言葉を見る。見つかったら、作らずに印の枠へ移る。
- **定期タスク**: 欄の下に、読めた予定を日本時間で出す。最後に人間かホストがすることがあれば「だれがするか」の枠。［GitHub で作る画面を開く］で、言葉を見直してから新しいタブに開く。
  開いたあとは「GitHub で作るのを待っています」と、作ったあとにすること・リンク・［もう一度開く］。文を変えたら、開き直すよう出す。長くて入らなかった本文は［本文をコピーする］。
- **ホストの Claude に貼る文**: 文の全部と、［文をコピーする］・［渡した］。コピーしても「渡した」を押すまで残る。決められなかったもの・その場では答えられなかった質問もこの形で、分かった所までが入る。
  渡したあとは、前に話したことから開いて、もう一度コピーできる。
- **2 つの画面**: 先に押したほうが通り、あとの画面は「様子が変わりました」と知らせて、いまの中身に替わる。
- **言い直す**: 言葉と画像を書く欄に戻す。書きかけがあれば、消さずに後ろに残す。

## 前に話したこと

窓の下の折りたたみ。言葉と `#番号` で探し、［開く］［消す］ができる。消す前に、行の中で確かめる。壊れて読めないものも消せる。

## 主な data-testid

`talk-open`・`talk-float`・`release-view-talk`・`talk-window`・`talk-box`・`talk-send`・`talk-attach`・`talk-intro`・`talk-one`（`data-phase`）・`talk-place`・
`talk-choices`・`talk-form`・`talk-ready`・`talk-marks`・`talk-mark`・`talk-publish`・`talk-out`・`talk-make`・`talk-making`・`talk-made`・`talk-done`・`talk-similar`・`talk-near`・`talk-not-searched`・`talk-addto`・`talk-add`・`talk-when`・`talk-last`・`talk-task`・`talk-opened`・`talk-opened-old`・`talk-paste`・`talk-paste-text`・`talk-answer`・`talk-answered`・`talk-options`・`talk-split`・`talk-family`・`talk-after`・`talk-whole`・`talk-first`・`talk-proposing`・`talk-proposal`・`talk-proposal-late`・`talk-find`・`talk-row`・`talk-inquiry-reading`・`talk-inquiry-late`・`talk-inquiry-answer`・`talk-inquiry-found`・`talk-inquiry-saw`・`talk-inquiry-unsure`・`talk-sendto`・`talk-send-other`・`talk-stop-note`・`talk-near-send`・`talk-sent`・作業机の行は `inbox-talk`

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
