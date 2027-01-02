# モニター: 新しいアイデアを話す

ふつうの言葉と画像で書いて渡すと、AI が行き先を見分け、足りないことだけを聞く窓。置き場・受け口・見分ける worker は [`../talk.md`](../talk.md)。

![書く前](../screenshots/monitor-talk-start-light.png)

![行き先と欄](../screenshots/monitor-talk-idea-light.png)

## 開く・閉じる

- 上の帯の「新しいアイデアを話す」か、キー `n`（文字を書いている欄の中では効かない）。
- 右から開く欄・ほかの窓が開いているあいだは、左下に同じボタンが出る（幅 900px 以上）。確認の画面では、上の行にある。
- 作業机の行の［中を見て答える］・［開く］からは、その話が開く。
- `Esc`・［閉じる］・窓の外を押すと、この窓だけが閉じ、フォーカスは開いた所へ戻る。開いているあいだ、下の画面のキーは効かない。

## 書く・渡す

- 言葉か画像のどちらかがあれば渡せる。画像は選ぶか貼り付ける（6 枚・1 枚 5 MB まで）。⌘ / Ctrl + Enter でも渡せる。
- 渡す前の言葉は localStorage（`autopilot:talkBox`）、画像は IndexedDB（`autopilot-talk`）に残り、閉じても開き直しても消えない。
- 書く前は 6 つの行き先が見える。「質問」と「作業への返事」は、まだできない札が付く。

## 渡したあと

| 様子 | 出るもの |
|---|---|
| 読んでいる | 「読みました」と、めやすの時刻。待たずに種類を自分で選べる |
| めやすを過ぎた | ［もう一度頼む］。作業机の人間の番にも出る |
| 読み終わった | 人間の言葉・種類と［種類を替える］・見立て・似ているもの・欄・そろったか。作業机の人間の番にも出る |
| 終えた | 中は見られるが、作れない。［言葉を写して、書き直す］で書く欄に戻せる |

- **種類を替える**: 迷っているときは、はじめから開き、2 番めの見立てを先頭に置く。「答える」「いまの作業に送る」は並べない。
  autopilot だけではできない見こみのものは、EPIC にだけ替えられ、ほかは押せない形と理由を出す。
- **欄**: 空いている欄に「教えてください」。EPIC では「まだ分からない（設計で決める）」を選べる。書いた文は 0.5 秒で daemon に置き、
  届くまでは localStorage（`autopilot:talkFields`）に残す。つながらない・保存できないあいだは、その場で知らせる。
- **そろったか**は文で示す。GitHub に作るボタン・ホストに貼る文は、まだ無い。
- **2 つの画面**: 先に押したほうが通り、あとの画面は「様子が変わりました」と知らせて、いまの中身に替わる。
- **言い直す**: 言葉と画像を書く欄に戻す。書きかけがあれば、消さずに後ろに残す。

## 前に話したこと

窓の下の折りたたみ。言葉と `#番号` で探し、［開く］［消す］ができる。消す前に、行の中で確かめる。壊れて読めないものも消せる。

## 主な data-testid

`talk-open`・`talk-float`・`release-view-talk`・`talk-window`・`talk-box`・`talk-send`・`talk-attach`・`talk-intro`・`talk-one`（`data-phase`）・`talk-place`・
`talk-choices`・`talk-form`・`talk-ready`・`talk-find`・`talk-row`・作業机の行は `inbox-talk`

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
