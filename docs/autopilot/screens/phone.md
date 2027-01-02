# スマホの入口: iPhone の番の画面（`phone-turns`）

覚えさせた iPhone で、人間の番を見て 1 件ずつ終わらせる画面。Mac の中継が `https://<Mac の名前>.local:8791/` に出す。

- **部品**: `phone-gate/turns.js`（一覧・行き先・答えの純粋関数）・`phone-gate/web/desk.js`（画面）・`phone-gate/web/view-frame.html`（確認の画面の枠）・
  `phone-gate/web/phone.html`・`gate.css`（`tools/autopilot/`）。確認の窓の動きは `src/monitor-release-view.js` の `RELEASE_VIEW_CORE`
- **見た目の決まり**: [`design-system.md`](../design-system.md) の「スマホの入口の画面」
- **入口を開ける・守り・通す口**: [`../phone-gate.md`](../phone-gate.md)

![一覧](../screenshots/phone-turns-list.png)
![質問](../screenshots/phone-turns-ask.png)
![切れているとき](../screenshots/phone-keep-off.png)
![まだ送れていない](../screenshots/phone-keep-wait.png)
![質問が替わったとき](../screenshots/phone-keep-stale.png)
![送ってよいか聞く](../screenshots/phone-keep-confirm.png)
![ほかで答えずみ](../screenshots/phone-keep-elsewhere.png)
![切れている一覧](../screenshots/phone-keep-offlist.png)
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
| あとで | 一覧に戻る。選んだものと言葉は、届くまでこのスマホに残る。Mac のモニターにも同じ書きかけが出る | — |
| 次の番へ（あと N 件） | 一覧に戻る | — |
| ← 番の一覧に戻る・claude.ai で開く | 確認の画面の上の帯。中身は [`release-page.md`](./release-page.md) と同じ | `#relviewback`・`#relviewpage` |
| Mac につながりません | いつの様子かと、［GitHub で答える］・［もう一度つなぐ］ | — |
| 送っていない答え N 件 | 一覧の上。［見る］で中身を開く | `phone-kept` |
| まだ送れていません | 送ったのに届いたか分からないとき。［つなぎ直して送る］・［GitHub で答える］・［書き直す］ | `phone-kept-one` |
| 送ってよいですか | 10 分より前に書いた答えを、自動で送り直す前。［送る］・［いいえ］（書きかけに戻し、もう聞かない） | `phone-kept-one` |
| ほかで答えずみです・もう答えを待っていません | 送っていない言葉が残っているとき。［言葉を写す］・［消す］ | `phone-kept-one` |
| 質問が新しくなりました | 前の答えは当てず、書いた言葉だけを残す | `#ask-new` |

## 決まり

- モニターの確認の画面との違いは 2 つ。「認める」は、その場で CI を確かめられないので、ボタンでなく PR へのリンクになり、CI は GitHub で見るよう言葉で伝える。
  確かめた版と PR の版がちがうときは「Mac でします」になる。
- 「マージを待っています」と出すのは、Approve を待つ PR だけ。動作の確認・プレビュー・答えたあとの 🙋 の番は「確かめることがあります」にする。
- 🙋 を外す相手が EPIC の子なら、子の Issue を開く。
- 設計の相談は、答えたあとに Mac のモニターで［答えた］を押す（画面にもそう書く）。
- 割りこみ・停止・記録・autopilot を止めるボタンは無い。
- つながらなくなっても、見えている画面は消さず、いつの様子かを出す。切れたまま開いたときは、画面は出ない。忘れさせた iPhone は、次につながったときに、番も書きかけも消す。

## 答えが届くまで

判断は `src/answer-draft.js` の `draftStep`（Mac のモニターも同じ関数を使う）。上から順に見る。

| 様子 | すること |
|---|---|
| 届いた答えの番号に、自分の番号がある | 消す（返事だけが戻らなかったときも、ここで片づく） |
| ほかで答えずみ・もう待っていない | 言葉が残っていれば、写せるように見せる。無ければ消す |
| 質問の回が替わった（同じ文でも） | 送らない。言葉だけを新しい質問に残し、選び直してもらう |
| 人間が押した | 書いてからの時間によらず、送る |
| 自動の送り直しで、書いてから 10 分まで（ちょうど 10 分も） | 送る |
| 自動の送り直しで、10 分より前 | 送ってよいかを聞く |

- 2 つの画面で書いたものが違えば、欄ごとに新しいほうを両方に出す。端末の時計は信じず、「書いてから何ミリ秒か」で比べる。送る直前に違っていれば、送らずに見せる。
- 受け口に断られた答えは、自動で送り直さない。訳を出し、人間が押し直す。
- 確認の画面の答えも、同じ決まりで残り、1 回だけ届く。

## License

このドキュメントは MIT License（`tools/autopilot/LICENSE`）。
