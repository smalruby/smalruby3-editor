# スマホの入口: iPhone の番の画面（`phone-turns`）

覚えさせた iPhone で、人間の番を見て 1 件ずつ終わらせる画面。Mac の中継が `https://<Mac の名前>.local:8791/` に出す。

- **部品**: `phone-gate/turns.js`（一覧・行き先・答えの純粋関数）・`phone-gate/web/desk.js`（画面）・`phone-gate/web/view-frame.html`（確認の画面の枠）・
  `phone-gate/web/phone.html`・`gate.css`（`tools/autopilot/`）。確認の窓の動きは `src/monitor-release-view.js` の `RELEASE_VIEW_CORE`
- **見た目の決まり**: [`design-system.md`](../design-system.md) の「スマホの入口の画面」
- **入口を開ける・守り・通す口**: [`../phone-gate.md`](../phone-gate.md)

![一覧](../screenshots/phone-turns-list.png)
![質問](../screenshots/phone-turns-ask.png)
![画面を確かめる](../screenshots/phone-turns-look.png)
![絵を大きくする](../screenshots/phone-turns-look-big.png)

## 出るもの

| 出るもの | 押すと・出る条件 | 目印 |
|---|---|---|
| 人間の番 N 件 | 作業机と同じ並びと数。10 秒ごとに読み直す | `#title` |
| 行 | 番号・用・理由・題名 | `phone-turn`（`data-issue`） |
| 答える | 質問の画面を開く | — |
| 見る | 確認の画面を開く。マージを待っている EPIC にも出る（［まだ出さない］を書けるように） | — |
| GitHub | PR か Issue を新しいタブで開く。Approve・マージ・始めてよいかの返事 | — |
| Mac でします | 押せない札。ホストの作業・学び・止まっている worker など | — |
| 質問・手伝いの頼み | 選ぶもの・ひとこと（2000 字まで）。頼みには、してほしいことと確かめ方も出る | `phone-ask` |
| 答えて、先へ進める | 全部の質問で選ぶまで押せない。届くと、作業が続く | — |
| あとで | 一覧に戻る。選んだものと言葉は、ページを開いているあいだ残る。はじめて開いたときは、Mac で［メモだけ保存］したものが入っている | — |
| 次の番へ（あと N 件） | 一覧に戻る | — |
| ← 番の一覧に戻る・claude.ai で開く | 確認の画面の上の帯。中身は [`release-page.md`](./release-page.md) と同じ | `#relviewback`・`#relviewpage` |
| Mac のモニターにつながりません | ［もう一度つなぐ］と［GitHub で答える］ | — |

## 決まり

- モニターの確認の画面との違いは 2 つ。「認める」は、その場で CI を確かめられないので、ボタンでなく PR へのリンクになり、CI は GitHub で見るよう言葉で伝える。
  確かめた版と PR の版がちがうときは「Mac でします」になる。
- 「マージを待っています」と出すのは、Approve を待つ PR だけ。動作の確認・プレビュー・答えたあとの 🙋 の番は「確かめることがあります」にする。
- 🙋 を外す相手が EPIC の子なら、子の Issue を開く。
- 設計の相談は、答えたあとに Mac のモニターで［答えた］を押す（画面にもそう書く）。
- 割りこみ・停止・記録・autopilot を止めるボタンは無い。
- 忘れさせた・入口が閉じたときは、番を画面から消して、そう出す。

## License

このドキュメントは MIT License（`tools/autopilot/LICENSE`）。
