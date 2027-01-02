# 作業机（`desk`）

人間がすることを 1 列に集めた左の欄。いちばん上に「次の 1 件」を 1 つだけ大きく出し、残りを「そのあと」に並べる。

- **部品**: `monitor-desk.js`（並べ方・数・言葉の判断）・`monitor-desk-view.js`（見た目）・`monitor-design-view.js`（設計中の枠）・`monitor-finished.js`（小さなタスクのいま）・`aside.js`・`aside-io.js`（いまはやらない）・`monitor-design-queue.js`・`monitor-design-queue-view.js`・`design-order-io.js`（次に設計する EPIC）・`human-action.js`（何をするか）・`monitor-inbox.js`・`monitor.js`・`blocked-panel.js`（`tools/autopilot/src/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md)の「『作業机』は次の 1 件とそのあとの 1 列にする」
- **つづきの画面**: [質問に答える](desk-questions.md)・[頼まれたことをする](desk-assist.md)・[ホストですること](host-guide.md)・[AI に任せる・AI に直してもらう](desk-delegate.md)・[リリース確認の確認ページとダイアログ](release-page.md)・[止まっている worker](blocked.md)

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 見出しの「いま動けるもの N」 | 次の 1 件 + そのあと + 止まっている worker。探す欄で絞ると「当たったもの N」 | `desk-count` |
| いつの時点か | 板を読めないとき（下の「[読めないとき](#読めないとき)」） | `desk-note` |
| 止まっている worker | worker が入力を待っているとき。「次の 1 件」より上 | `blocked-panel` |
| マージの知らせ | 人間が PR をマージしたとき（下の「[マージ・Approve・閉じた PR](#マージapprove閉じた-pr)」）。「次の 1 件」より上に 1 行。探す欄で絞っているあいだと、一度も読めていないあいだは出さない | `desk-merged`（本番へのデプロイが止まったもの `desk-merged-stopped`・閉じられないもの `desk-merged-stuck`） |
| 次の 1 件 | いま動けるものがあるとき。探す欄で絞っているあいだは出さない | `desk-next`（先にする理由 `desk-reason`） |
| そのあと | 2 件目から | 見出し `desk-after-head`・列 `desk-after` |
| 行 | ホストですること・質問・頼み・学び・そのほかと、話したこと（`inbox-talk`）・タスクの最後にすること（`inbox-last`）。次の 1 件も同じ testid を持つ | `inbox-host`・`inbox-question`・`inbox-assist`・`inbox-learning`・`inbox-wait`（`data-issue`・`data-kind`。EPIC は `data-epic-phase`、答えたのに 🙋 が付いたままは `data-reminder="1"`）・題名 `inbox-wait-title`・2 行目 `inbox-wait-meta`・札 `desk-tag`・大きさの印 `desk-size` |
| 画面の確認の分け | 小さなタスクの「PR を見る」と「認める」の行。分けた先（人間が先に見る / AI が確かめる / 画面の確認なし）・理由・いつ本番に出るか。AI のレビューのあとに付く。EPIC の子と、分けを始める前からある PR には出ない（[決まり](../small-pr-check.md)） | `desk-sort`（`data-sort` は `human`・`ai`・`none`） |
| 画面を見る | 「人間が先に見る」小さなタスクの画面を、AI が撮り終えたとき。「画面が変わる。前と後を見て答える」と出て、押すと版を確かめてから[確認の画面](release-page.md)を開く。⋯ の PR には、見るまで「まだ画面を見ていません」と添える。直ったあとは「R1 を、もう一度見て答える」、全部［よい］のあとは「PR を見る」になる | `inbox-action` |
| 前と後を見る | 「AI が確かめる」小さなタスクの画面を、AI が撮り終えたとき。行に「AI が画面を確かめた（前と後あり）」（前が撮れなければ「後だけ」）と付く。押すと[確認の画面](release-page.md)が、答える所なしで開く | `desk-sort-view` |
| 画面の確認に替える | 「PR を見る」の行のうち、エディタか公開のページを変えたもの。押すと行の中で確かめ、［替える］で［画面を見る］の行になる（画面がまだ無ければ、AI が撮り終えてから戻る）。⋯ にも同じ項目があり、見る画面が無い PR では押せない形で出る。取り消しは無い（[決まり](../small-pr-check.md#人間が画面の確認に替える)） | `desk-sort-switch` → `desk-sort-confirm`（`desk-sort-switch-do` / `desk-sort-switch-cancel`） |
| 認める（小さなタスク） | 画面に全部［よい］と答えたあと。EPIC と同じ「GitHub で Approve してマージする」と「確認の画面を開く」。コンフリクト・CI の失敗のあいだも残り、理由を添える（[決まり](../small-pr-check.md#認める)）。見本は `../screenshots/monitor-desk-approve-*.png` | `inbox-action`・`inbox-secondary` |
| CI とぶつかりの理由 | 小さなタスクの行（PR を見る・画面を見る・認める・動作の確認）で、CI が落ちた・流れている・読めない、develop とぶつかったとき。ボタンは替えず、文の下に 1 行だけ出す。AI が直しているあいだも行は残る（[決まり](../small-pr-check.md#ci-の失敗とぶつかりを行を残したまま-ai-が直す)）。見本は `../screenshots/monitor-desk-care-*.png` | `desk-pr-why` |
| AI が画面を撮っています | 「小さなタスクのいま」。撮る順番を待つあいだも出る。2 時間動かなければ、［Issue を見る］の行になる | — |
| 行のボタン | ページを開くだけのものはすぐ開く。🙋 や Status を動かすものは、行の中で「これを行います」と確かめる | `inbox-action` → `inbox-confirm`（`inbox-confirm-do` / `inbox-confirm-cancel`） |
| 行の 2 つ目のボタン | 設計の相談の「答えた」・止まっているかもしれない答えの「渡すのを取り消す」は、押すとすぐ送る。マージ待ちの「確認の画面を開く」は画面を開き、代わりの案が返ったときの「GitHub で Approve してマージする」は、確かめが通れば PR を開く | `inbox-secondary` |
| ［いまはやらない］ | 次の 1 件は文字のボタン、そのあとは「↓」。作業机から外す（下の「[いまはやらない](#いまはやらない)」） | `desk-aside-btn` |
| 人間の作業のすること | 本文の予定のうち、きょうまでに来ていて、まだ済んでいない、いちばん古いもの 1 つ。なぜいま出たかを添える（下の「[人間の作業の予定](#人間の作業の予定)」） | `dk-plan`・`desk-plan-why` |
| ［今回の分は済んだ］ | 押すとすぐ済みになり、次の予定の日まで行が消える。Issue は閉じない | `desk-plan-done` |
| ［AI に書いてもらう］・［これでよい］・［違う］ | することが書いていない人間の作業。AI の案は「AI の案」と出て、［これでよい］を押すまで予定ではない | `desk-plan-draft`（頼むボタンと案の枠）・`desk-plan-accept`・`desk-plan-reject` |
| 人間の作業を AI に渡す確かめ | ⋯ の「AI に始めてもらう」を押したとき | `inbox-handover-confirm`（`inbox-handover-do` / `inbox-handover-cancel`） |
| マージの確かめの結果 | 「GitHub で Approve してマージする」（主ボタン・2 つ目のボタンのどちらでも）の確かめのあと | 通らない理由 `inbox-merge-refused`・PR を開いた知らせ `inbox-merge-opened` |
| 日を決めてください | 日を決めていない人間の作業があるとき。その月に初めて画面を見た日のあいだだけ（`localStorage` の `autopilot:undatedNotice`） | `desk-undated` |
| することが無いとき | 「いま、人間がすることはありません」と、AI が進めている数。全部を外したときは「いま出しているものはありません」と、外した件数 | `desk-empty` |
| 「ホストで進めています」 | ホストの AI が引き取ったもの。数に入れない。［手順を見る］で案内を開ける | `desk-hosting`・`host-open` |
| 「設計中」の枠 | モニターから設計を頼んだ EPIC があるとき。「次に設計する EPIC」のすぐ上。数には、人間の番のものだけが「次の 1 件」として入る（下の「[設計中の EPIC](#設計中の-epic)」） | `design-card` |
| 「次に設計する EPIC」 | 板を読めたあと、いつも出す（たたまない）。数に入れない（下の「[次に設計する EPIC](#次に設計する-epic)」） | `design-queue` |
| 「いまはやらない」 | 外したもの。たたんである。数に入れない。［戻す］で作業机に戻る | `desk-aside`・`desk-aside-back` |
| 「小さなタスクのいま」 | AI の番・待ち・済みの小さなタスクがあるとき。はじめから開いてある（下の「[小さなタスクのいま](#小さなタスクのいま)」） | `desk-small`・行 `desk-small-row` |
| 「まだ出さない作業」 | たたんである。いつ出るかを書く | `desk-not-yet` |
| 「設計ずみで、まだ始めていない EPIC」 | たたんである。設計がまだの EPIC は「次に設計する EPIC」に出す | `desk-design` |
| 「人間の番ではない」 | たたんである | `inbox-idle` |
| 「AI に始めてもらえる（Backlog）」 | たたんである | `inbox-backlog-start` |
| 開け閉め・閉じた帯・仕切り | 下の「[「作業机」の開け閉めと仕切り](#作業机の開け閉めと仕切り)」 | `inbox-toggle`・`inbox-rail`・`desk-split` |

![作業机（ライト）](../screenshots/monitor-for-you-light.png)
![作業机（ダーク）](../screenshots/monitor-for-you-dark.png)
![作業机（スマホの幅）](../screenshots/monitor-for-you-phone.png)
![画面の確認の分け（ライト）](../screenshots/monitor-desk-sort-light.png)
![画面の確認の分け（ダーク）](../screenshots/monitor-desk-sort-dark.png)
![画面の確認の分け（スマホの幅）](../screenshots/monitor-desk-sort-phone.png)

![画面を見る の行（ライト）](../screenshots/monitor-desk-screen-light.png)
![画面を見る の行（ダーク）](../screenshots/monitor-desk-screen-dark.png)
![画面を見る の行（スマホの幅）](../screenshots/monitor-desk-screen-phone.png)

「AI が確かめる」の行と、画面の確認に替える前の確かめ（見本のデータ）:

![AI が確かめた行（ライト）](../screenshots/monitor-desk-checked-light.png)
![AI が確かめた行（ダーク）](../screenshots/monitor-desk-checked-dark.png)
![AI が確かめた行（スマホの幅）](../screenshots/monitor-desk-checked-phone.png)
![画面の確認に替える前の確かめ](../screenshots/monitor-desk-switch-confirm.png)
![することが無いとき](../screenshots/monitor-desk-empty.png)
![外したものを開いたところ（ライト）](../screenshots/monitor-aside-light.png)
![外したものを開いたところ（ダーク）](../screenshots/monitor-aside-dark.png)
![外したものを開いたところ（スマホの幅）](../screenshots/monitor-aside-phone.png)
![全部を外したとき](../screenshots/monitor-aside-empty.png)
![止まっている worker があるとき](../screenshots/monitor-desk-blocked.png)

## 話したこと

「新しいアイデアを話す」で渡したもののうち、読み終わって人間が決めるのを待つものと、めやすを過ぎたものが行になる（`inbox-talk`。[talk.md](talk.md)）。
Issue の番号がまだ無いので、「いまはやらない」の鍵は話の id を使う。外した話も、作る前の案が届くか、案のめやすを過ぎると、作業机に戻ってくる。同じ優先度・後ろで待つ数なら、番号のある行のあとに、話した順で並べる。

## タスクの最後にすること

用意までを autopilot がするタスク（`autopilot-task-last:`）は、用意ができるたびに人間の番になる（`inbox-last`）。1 つの Issue に 1 行で、済ませる前に次の用意ができても増えない。
［用意できたものを見る］（`desk-last-open`）で窓（`task-last`）が開き、する人・すること・用意できたものを新しい順に見せる。

![用意できたもの（人間がすること）](../screenshots/monitor-task-last-light.png)

- ホストがすることなら、貼る文（`task-last-paste`）と［文をコピーする］・［渡した］。人間がすることなら［済ませた］（どちらも `task-last-done`）。
- 押すと、見えていた回までが済みになり、Issue に記録が残る。開いているあいだにできた次の用意は残る。ゴーサイン（🙋）は変えない。
- 「いまはやらない」で外せる。次の用意ができたら戻ってくる。

## 並べ方と、数えるもの

（`monitor-desk.js` の `deskModel`）

順は、優先度 → 後ろで待っている件数 → 番号。

- **優先度**は、自分の値 → 親の EPIC から継いだ値 → P2。理由の文にも、この値を出す。
- **後ろで待っている件数**は、`autopilot-after` でその Issue を待っているものと、その先で待っているものの全部。閉じたものと自分は数えない。
- 止まっている worker は、この列に入れずにいちばん上に出す。数には入れ、同じ Issue の行は重ねない。

「いま動けるもの」に**入れないもの**は、次の欄にたたむ。

| 入れないもの | 出る欄 | 書くこと |
|---|---|---|
| 人間の作業で、次の予定の日（人間が「次に見る日」を替えたら、その日）が先 | まだ出さない作業 | 「1/4 になったら出る」 |
| 人間の作業で、予定も「次に見る日」も無い | まだ出さない作業 | 「日を決めていない」。［AI に書いてもらう］を出し、頼むと作業机に出る |
| 人間の作業で、ほかの Issue を待っている | まだ出さない作業 | 「#N のあと」（リリースのあとにするものは「リリースのあと」） |
| 定期のタスク（Kind=Task）で、次の回を待っている | まだ出さない作業 | 「1/4 に AI の用意ができたら出る」。見張りのタスク（組みこみ）は出さない |
| 合意ずみで、まだ始めていない EPIC | 設計ずみで、まだ始めていない EPIC | — |
| 設計がまだの EPIC（本文に `合意:` の行が無く、Status が Backlog。作り終わっていても同じ） | 「[次に設計する EPIC](#次に設計する-epic)」と、右の EPIC の流れの「設計」 | 「上から N 番め」・「設計の順番 N 番め」 |
| AI が確かめ中・直し中・設計中・答えを読んでいる EPIC（[印](epic-flow.md#印)） | 右の EPIC の流れ | 「AI が直し中（PR #N）」など |
| 小さなタスクで、AI の番・ほかの Issue を待っている・マージした | 小さなタスクのいま | 「AI が作業中」「#N のあと」「本番へ出るのを待っています」など |
| EPIC の子で、始めてよいかの返事が、ほかの Issue を待っている | 人間の番ではない | 何を待っているか |

設計の相談の答え待ちは「答える」の行で出す。［相談のページを開く］で答えを送ったあと、［答えた］を押すと「AI の番」になる（相談のページの答えは、
daemon からは読めない）。AI の確かめ・直し・設計・答えの読み取りが長く止まっているときは「確かめる」の行で出し、Issue を開けるようにする。

質問・PR・確認・相談・止まったものは、ほかの Issue を待っていても出す。定期のタスクは、AI の案や質問ができていれば、待っていても出す。

行の**札**は、答える（質問・相談・定期の案）/ 確かめる（確認ページ・PR・コンフリクト・止まったもの・学び）/ 認める（全部 OK のあとのマージ）/
返事（始めてよいか）/ 人間の作業 / 頼みの札。**大きさの印**は、EPIC / EPIC #N の子 / 小さなタスク（EPIC を作らない Issue）。
親が閉じて板から消えていても、親が EPIC でなければ小さなタスク（閉じた EPIC の子は、EPIC #N の子のまま）。親の親は見ない。親を読めないときは、前に分かった答えを使う。

することが無いときの「AI が EPIC N つと小さなタスク M 件を進めています」には、EPIC の子・タスク・待っているもの・
`🖥 ホストで続ける` のものを入れない（`deskAiCount`）。

## いまはやらない

（`aside.js`・`aside-io.js`）

いまはできないものを、作業机の行と「次の 1 件」から外す。優先度・ラベル・Status は変えず、GitHub にも書かない。

- **どのモニターでも同じ**: 記録は daemon の `tmp/autopilot-state/aside.json` に置く。開き直しても、別のブラウザでも、daemon を起動し直しても同じに見える。
  GitHub を読めないあいだも、外す・戻すができる。
- **外すのは、そのとき出ていた用だけ**。次の質問・次の回の確認・次の回の定期の案・次の段（Review → DoD など）が来たら、出し直す。
  あとから PR がコンフリクトしたときも、別の理由なので出し直す（小さなタスクの行は AI が自分で直すので、直せなかったときと、Approve ずみで直し始めないときだけ）。優先度・日・待ちが変わっただけでは出し直さない。用は `種類#id` の鍵で見分ける（`review#123`・`question#2:…`。全部の一覧は `aside.js`）。
- **記録が消えるとき**: ［戻す］を押した・その用が済んだ・worker を起こした（コンフリクトの解消は除く）・Issue が閉じた・Icebox に移った。
  板を読めなかったときは、済んだとは言えないので消さない。
- EPIC と子は別々に外す。外しても、右の流れのカードは「人間の番」のまま。
- 止まっている worker は外せない（枠を 1 つふさいでいるため）。
- 押す直前に新しい用が来ていたら、隠さずに断る（画面で見ていた用を `needs` で送り、daemon がいまの用と比べる）。
- 設計を待つ並びの EPIC も、［あとで］でここに外せる（設計中なら、止めてから外す）。もともと人間の番ではないので、外しても右の流れは「待ち」のまま。Icebox の EPIC も外せる。設計を頼むと、外した記録は消える。
- `💤 later`（[あとでやる](issues.md)）とは別のもの。later は、順番を決めずに置く Issue を Issues の表から隠すラベルで、作業机には効かない。

## 人間の作業の予定

人間の作業（🙋 の付いた Backlog の Issue）では、本文に次の形の行を書くと、その日に、その 1 つだけが行に出る。

```
人間がすること: 2027-02-01 ホスト 1 月分の検索の数字を測り、この Issue に書く
人間がすること: 2027-02-08 人間 数字を読んで、続けるかを決める
```

- **行の形**: `人間がすること: <日 YYYY-MM-DD> <人間|ホスト> <何を>`。箇条書き・チェックの行でもよい。コードの囲みと HTML コメントの中は読まない。
- **出る順**: きょうまでに来ていて、済んでいないもののうち、いちばん古いもの。同じ日なら書いた順。
- **ホスト**の予定は、札「🖥 ホストですること」と［手順を見て進める］になる。きょうまでに来ているホストの作業は、ほかの Issue の分も 1 回で頼める
  （[ホストですること](host-guide.md)）。済みは Issue ごとに付ける。
- **済み**は、予定の日と文で見分ける。並べかえても済みのまま。日か文を直した予定は、済んでいないものとして出る。
  全部済んだら「予定は全部済みました。Issue を閉じてください」と出る。あとから予定を足せば、また出る。
- **「次に見る日」**は、autopilot が次の予定の日に合わせる。人間が替えたら、その日を守る（その日まで出さず、その日が来たら古い予定から出す）。
  予定を書く前から先の日が入っていたときも、人間の決めとして守る。
- **控え**（済み・autopilot が写した日・AI の案）は、Issue の Bot のコメント 1 つ（`<!-- autopilot-human-plan … -->`）に持つ。daemon を入れ直しても残る。
- **使う文**: 本文を書いた人・書きかえた人の全員に、書きこみの権限があるとき（Bot を含む）だけ、予定を使う。1 人でも無ければ、本文の予定を全部使わない。
  外の人の文が、ホストに貼る文まで届かないようにするため。編集が多くて全員を確かめられないとき（100 回超）も使わない。
  外の人が書きかえた本文は AI にも渡せないので、［AI に書いてもらう］は理由を添えて断る。
- **AI の案**: 1 つの job（`autopilot-human-plan`）が書く。30 分で来なければ、worker を止めて頼む前に戻る。書けなかったときは、AI が書いた理由（足りないことなど）を行に出す（`desk-plan-failed`）。停止中は頼めない。案のあいだに人間が予定を書いたら、人間のものを使う。
- ［今回の分は済んだ］［これでよい］［違う］は、人間が止めているあいだも効く。GitHub に書けないとき（認証が切れているときを含む）は断り、行は残る。
- **部品**: `human-plan.js`（判断）・`human-plan-io.js`（読み書きと口）（`tools/autopilot/src/`）

![人間の作業の予定（ライト）](../screenshots/monitor-human-plan-light.png)
![人間の作業の予定（ダーク）](../screenshots/monitor-human-plan-dark.png)
![人間の作業の予定（スマホの幅）](../screenshots/monitor-human-plan-phone.png)

## 次に設計する EPIC

（`monitor-design-queue.js` の `designQueue`・`designOrderNotes`。読み直しは `design-order-io.js`）

設計を待つ EPIC を、GitHub のビュー「① 設計の順番」の順に並べる欄。違うと思ったら GitHub で並べかえて、［同期］ですぐ読み直す。

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| ［同期］ | ビューの順番をすぐ読み直す（`POST /design-order/sync`）。続けて押しても、5 秒のあいだは GitHub を読み直さず、いま読んだばかりだと知らせる | `design-queue-sync` |
| ［GitHub で並べかえる］ | 設定 `designView` のビューを新しいタブで開く | `design-queue-link` |
| 「23:40 に読んだ順番」 | いま出している順番を読んだ時刻。きょうでなければ日付も付ける（「1/1 23:40」） | `design-queue-read` |
| 読めていないこと | 「23:52 に、GitHub のビューを読めませんでした。前に読めた順番で出しています」・「ビューの順番は、まだ 1 度も読めていません。番号の順に出しています」・設定 `designView` が無いこと | `design-queue-problem` |
| 空なこと | 「ビューの並びに、設計前の EPIC はありません。番号の順に出しています」・「いま、設計を待っている EPIC はありません」 | `design-queue-empty` |
| 行 | 題名・`#番号`・「ビューのいちばん上」「上から 2 番め」「ビューに無い」 | `design-queue-row`（`data-issue`） |
| ［設計を頼む］ | どの行にも出す。いちばん上だけ目立つ形。押すとコンテナの AI がストーリーの案を作り始め（`POST /design/ask`）、行は並びから外れて「[設計中](#設計中の-epic)」に移る | `design-ask`（`data-issue`） |
| ［ストーリーの案まで頼む］ | ほかの EPIC の相談中（ストーリー・見本と基準の段か、検証から戻ってページが出ているとき）は、どの行もこのボタンになる。検証に入ると［設計を頼む］に戻る。案を 1 つ頼んであるあいだは押せない形にし、理由を並びの上に 1 回だけ出す。見本と基準まで進んでやめた設計は、行の中に「いまの相談（#N）のあとで頼めます」 | `design-ask`・`design-queue-slot`・`design-ask-why` |
| 案だけを頼んだ行 | 並びに残したまま、「ストーリーの案を作っています」・何を待っていて、いつ始まるか・「ストーリーの案ができています」を出す。長い文は、どの幅でも折り返して終わりまで見せる。相談中は人間の番に数えず、［設計を頼む］も押せない。相談が終わると並びから「次の 1 件」「そのあと」の行に移り、［設計を頼む］を押すとすぐページが開く。並びにあるあいだは［設計をやめる］・［あとで］も使える。案作りが止まったら、相談中でも人間の番にして「[設計中](#設計中の-epic)」の枠に出す（［もう一度頼む］・続けて止まったときのホストで続ける道） | `design-ahead`（`data-state` は `making`・`ready`。`stopped` はホストに移ったものだけ） |
| ほかで設計が進んでいる知らせ | 会話の設計の[印](epic-flow.md#印)（設計中・答え待ち・答えを読んでいる）か、Project の「EPIC なに待ち」に文があるとき。だれが進めているかを行の中に出し、［それでも頼む］か［やめる］を選ぶ | `design-ask-confirm` |
| ［あとで］ | 押すと並びから外れ、「[いまはやらない](#いまはやらない)」に移る。［戻す］で並びに戻る。GitHub の順番・優先度は変えない。右の流れには「「いまはやらない」に外してあります」と出る | `desk-aside-btn` |
| 「作りかけあり（見本と基準）」と［続きから頼む］ | やめた・閉じられた設計の続きがあるとき | `design-kept`・`design-ask` |
| 「このあと · N」 | 4 件めからをたたむ | `design-queue-rest` |

- **並びと番号は、右の[設計の順番](epic-flow.md#設計の順番)と同じ**（`flowModel` の `design`）。何番めかは、設計を待つものの中で数える。
- 出すのは、合意の行が無い EPIC の全部。Icebox・ほかの Issue を待つもの・「（#N）のフォローアップ」も入れる。閉じたものは出さない。
  設計中・AI が作業中・答え待ち・止まったものは、並びではなく右の流れ（と作業机の行）に出す。子が人間の番なだけの EPIC は、並びにも残す。
- 順番を読めた時刻は daemon が持つので、どのブラウザでも同じ。daemon を起動し直すと、次に読めるまで「まだ 1 度も読めていません」になる。
- 探す欄で絞ると、当たった行だけを全部出す（何番めかは変わらない）。当たらなければ欄を出さない。この欄にだけ当たったときは「当たるものはありません」を出さない。

![次に設計する EPIC（ライト）](../screenshots/monitor-design-queue-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-queue-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-queue-phone.png)
![ほかで設計が進んでいるとき](../screenshots/monitor-design-queue-owner.png)
![相談中（ライト）](../screenshots/monitor-design-ahead-ask.png)
![始まるのを待っているとき（ライト）](../screenshots/monitor-design-ahead-wait-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-ahead-wait-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-ahead-wait-phone.png)
![案ができたとき（ライト）](../screenshots/monitor-design-ahead-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-ahead-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-ahead-phone.png)
![相談が終わって人間の番に出たとき](../screenshots/monitor-design-ahead-turn.png)
![相談のページが 2 つあるとき](../screenshots/monitor-design-both.png)
![読めなかったとき](../screenshots/monitor-design-queue-error.png)

## 設計中の EPIC

（段と番の判断は `design.js`、検証の判断は `design-verify.js`、渡す判断は `design-handoff.js`、GitHub に書くのは `design-handoff-io.js`、答えの判断は `design-answer.js`、記録と worker は `design-io.js`、見た目は `monitor-design-view.js`、枠の中のページは `design-page.js`）

［設計を頼む］を押した EPIC の、いまの段とだれの番かを、いつも見せる枠。段の移り方は [state-machine.md](../state-machine.md#設計の段と番モニターから頼む設計6126) が正。

| 出るもの | 条件 | data-testid |
|---|---|---|
| 番の札 | 「AI の番」「人間の番」「渡した」 | `design-who`（枠の `data-turn`） |
| 4 つの段 | ストーリー → 見本と基準 → 検証 → autopilot に渡す。済んだ段に「✓」、いまの段は紫の枠と `aria-current="step"`。渡したあとも、最後の段に枠が残る | `data-stage`・`data-state`（`done` / `now` / `todo`） |
| いまの様子 | 「AI が、前の決めを探して、ストーリーの案を作っています。」・検証のいましていること（仕様書・場面・試作・流す・直す）・合格した数・渡す前の確かめ・書けなかった回数と次に書くまでの時間・GitHub から EPIC を読めないことと、いつからか（どの段でも。読めると自動で続く）・ホストの結果を待っている・渡した日と EPIC へのリンク（緑の地）・始まるのを待っている・一時停止中・作れなかった理由。相談のページが出ているあいだは出さない | `design-note` |
| 相談のページ | 人間の番で、案があるとき。別の起源の枠（iframe）の中に出す（下の「[相談のページ](#相談のページ)」） | `design-page` |
| ［見本を広げて見る］ | 見本か、変わる所の絵があるとき。枠を画面いっぱいに広げる（書きかけは消えない）。もう一度押すか Esc で戻る（見本の中を押したあとは Esc が届かないので、ボタンで戻る） | `design-wide` |
| まだ送っていない言葉 | もう片方の画面から先に答えを送ったあとに、書いた言葉が届いたとき。次のページに入る | `design-left` |
| ここまでの答え | 答えを 1 回でも送ったあと。段ごとに、違うとした項目・選んだ答え・言葉 | `design-history` |
| ［ここまで戻す］ | ここまでの答えの行ごと。押すと、取り消す答えの数と次に起きることを確かめてから、そのときのページを出し直す。取り消した答えは「取り消した」の印だけになる。渡したあと・GitHub に書いているあいだ・🖥 ホストで続ける EPIC には出さない | `design-back`・`design-back-confirm` |
| 「答えを取り消して、ページを出し直しました」 | 戻したあと、答えを送るまで | `design-redo` |
| ［設計をやめる］・［あとで］ | 渡すまで。やめると並びに戻り、あとで は並びからも外れる。どちらも作りかけは残る | `design-quit`・`design-later` |
| 止めたいときの案内 | 渡したあとと、GitHub に書いているあいだ（書けずに止まっているときも）。［設計をやめる］［あとで］の代わりに出す。「止めたいときは、GitHub でこの EPIC を閉じてください」 | `design-locked` |
| ［ホストで続ける］ | 3 回続けて止まったとき。［もう一度頼む］と並べて出す。押すと、ここまでの答えの入った指示書を作り、「ホストに頼むこと」で結果を待つ | `design-host`・`design-host-continue` |
| ホストに頼むこと（AI の番のあいだ） | 見て送っていない頼みがあるとき。頼みごとの様子と［手順を見る］。人間の番では相談のページの中に出る | `design-hosts` |
| 閉じられた知らせ | 設計中に EPIC が GitHub で閉じられたとき。［続きから頼む］（開き直してから）と［分かった］ | `design-closed`・`design-seen` |
| 閉じられた設計 · N | ［分かった］を押したあと、閉じてから 30 日まで。たたんだ中の［続きから頼む］で、開き直したあとに続けられる。Status を戻して並びに出たものは、並びの行から頼む | `design-closed-seen` |
| 渡した設計 · N | 渡した次の日から、EPIC が閉じるまで。たたんだ中に、渡した枠をそのまま置く（答えは読むだけ） | `design-handed` |
| ［もう一度頼む］ | 3 回続けて案を作れなかった・GitHub に 3 回書けなかった（押さなくても 15 分ごとに自動で書き直す）・GitHub から EPIC を `turnStaleMinutes`（120 分）読めない（押さなくても、読めるようになると自動で続く）・AI が同じ時間動いていないとき。押すと前の worker を止めて、次の回を始める。🖥 ホストで続ける EPIC には出さない（ホストの行から進める） | `design-ask` |

- 番は daemon が決めて `GET /board` の item の `design` に載せ、「次の 1 件」・右の EPIC の流れ・表・数が同じ値を使う。
- 人間の番になると「次の 1 件」に［案を見て答える］が出て、押すとこの枠へ移る。「いまはやらない」で外せ、次の案が来ると出し直す。
- 見本と基準に合意すると、人間を待たずに検証が始まる。全部合格し、合意した内容が変わらなければ、聞かずに「autopilot に渡す」へ進む。書く文とほかの設計を確かめ、GitHub に書いて「渡した」になる。分解は、そのあと autopilot が始める。
- 人間の相談は 1 つずつ。相談中に次を頼むと、ストーリーの案までを作る（上の「案だけを頼んだ行」）。組み合わせの表は [state-machine.md](../state-machine.md#相談は-1-つずつ次の-epic-は案まで6141)。
- AI は 1 つずつ。待っているあいだは「いまは #N の「検証」を進めています。その区切りが済むと、自動で始まります。」と出す。
- 検証から戻ったものと合わせて相談のページが 2 つになると、枠の上に、2 つあることと、それぞれのページへ移るボタンを出す（`design-both`）。どのページにも、`#番号` と題を頭と［答えを送る］の横に出す。
- 会話の設計で本文に `合意:` の行が書かれると、枠と記録は消え、動いている worker も止まる。渡す前に EPIC が閉じると、worker を止めて知らせ、作りかけは 30 日残す。渡したあとに閉じると消える。
- 何が残り・何が取り消されるかの表は [state-machine.md](../state-machine.md#戻すやめるあとで-で何が残るか)。

![戻す前の確かめ](../screenshots/monitor-design-back-confirm.png)
![戻したあと（ライト）](../screenshots/monitor-design-back-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-back-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-back-phone.png)
![やめて並びに戻したところ](../screenshots/monitor-design-quit.png)
![［あとで］で外したところ](../screenshots/monitor-design-later.png)
![3 回続けて止まったところ](../screenshots/monitor-design-stalled.png)
![設計中に閉じられた知らせ](../screenshots/monitor-design-closed.png)

### 相談のページ

項目ごとに［違う］（押すと言葉の欄が開く）、質問ごとに選択肢と「どれでもない（言葉で書く）」、おわりに「ほかに伝えたいこと」と［答えを送る］。

- **［答えを送る］を 1 回押すと、AI が続きを始める。** 送れないときは押せず、足りないもの（質問の番号・どう違うかの言葉）を文で出す。
- 「違う」か「どれでもない」があれば、同じ段をもう一度見る。何も無ければ合意して次の段へ。「違う」が無く言葉だけのときは、どちらにするかを選ぶ（はじめは「もう一度見る」）。
- 書きかけは、入力が 0.5 秒止まるごとに daemon に残る（`POST /design/draft`）。モニターを閉じても・ほかの画面で開いても続きから書ける。保存できなければそう出し、言葉は画面に残す。
- ほかの画面で書きかえられていたら、送らずにいまの書きかけを出す。先に送られていたら断り、書いた言葉は次のページに入れる（「合意して、次へ」の選びは引き継がない）。
- 枠は `sandbox`（`allow-same-origin` なし）と CSP で閉じ、中の AI の文・見本の HTML は、モニターの操作にも通信にも届かない。枠からモニターが受けるのは、
  開いた合図・高さ・Esc（広げた見本を戻す）・書きかけ・「送る」・見たい頼みの番号だけで、どの EPIC のどの回への答えかは、モニターが枠から決める（`designMessage`）。
- 作業机は描き直しても、開いている枠を作り直さない（`data-keep` と `patchKeep`）。作り直すと、書いている途中の欄と見本の動きが消えるため。

**ホストに頼むこと**は、項目と質問のあと・「ほかに伝えたいこと」の前に、何を・なぜ・どう確かめるかと、いまの様子を頼みごとに並べる。

- ［手順を見る］は [手順の案内](host-guide.md#相談のページからの頼み)を開くだけ。枠からモニターに知らせるのは、頼みの番号だけ。
- 待っているあいだも答えは送れる。頼みだけのページ（「ホストの手が要ります」）は、全部戻る・取り下げる・言葉を書くのどれかで送れる。
- 結果か断りが戻ると、枠を作り直さずにそこだけを描き直し、「ホストの結果が戻りました」と知らせる。書いている途中の言葉は消えない。見て送るまで AI は始めない。
- 「いまはやらない」に外してあっても、結果が戻ると出し直す。やめた設計では、並びの行に「ホストの結果が届いています」と出す。

![ホストに頼むこと（ライト）](../screenshots/monitor-design-host-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-host-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-host-phone.png)
![結果と断りが戻った・頼みだけのページ・取り下げた・ホストで続ける](../screenshots/monitor-design-host-states.png)

![見本と基準の段（ライト）](../screenshots/monitor-design-crit-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-crit-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-crit-phone.png)

渡す段のページは、**公開しないことかもしれない言葉**があったときだけ出る。まだ GitHub には書いていない。言葉ごとに「言い換える」「この言葉は出してよい」「どれでもない」を選ぶ。
ほかの設計と食い違う所があれば、下の「検証で変わる所」と同じ形で出す。

![公開しないことのページ](../screenshots/monitor-design-private-light.png)
![渡したあと（ライト）](../screenshots/monitor-design-done-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-done-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-done-phone.png)
![GitHub に 1・2・3 回書けなかったとき](../screenshots/monitor-design-retry.png)

検証の段のページは、次の 2 つのときだけ出る（行き先は [state-machine.md](../state-machine.md#検証の区切り6131)）。

- **検証で変わる所**: 合意した内容が変わるとき、直す前に、変わる所だけを出す。「合意した文」と「直したあと」（絵は「合意した絵」と「直したあとの絵」）・わけ・前の決めを並べ、それぞれに［違う］。検証の途中の質問も、ここに出る。
- **検証に合格しませんでした**: 3 回続けて合格しないとき。合わなかった場面を並べる。何も書かずに送るともう 3 回まで試し、言葉を送ると見本と基準に戻る。

![検証で変わる所（ライト）](../screenshots/monitor-design-changes-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-changes-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-changes-phone.png)
![直したあとの絵](../screenshots/monitor-design-changes-picture.png)
![合格しなかったところ](../screenshots/monitor-design-failed.png)
![検証しているところ](../screenshots/monitor-design-verify.png)
![検証しているところ。合意した絵との比べ・ダーク・スマホ](../screenshots/monitor-design-verify-compare.png)
![合格したところ](../screenshots/monitor-design-passed.png)

ストーリーの段:

![案ができたところ（ライト）](../screenshots/monitor-design-story-light.png)
![同じ画面（ダーク）](../screenshots/monitor-design-story-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-design-story-phone.png)
![AI が案を作っているところ](../screenshots/monitor-design-story-ai.png)

## 小さなタスクのいま

（`monitor-finished.js` の `smallModel`）

EPIC を作らない Issue（小さなタスク）が、人間の手を離れたあとどうなったかを見る欄。EPIC は右の流れで見えるが、小さなタスクは流れに出ないため。

- 行は、題名・札（AI の番・待ち・済み）・`#番号`・いまの様子。数は「いま動けるもの」に入れない。
- マージすると「本番へ出るのを待っています」、本番へのデプロイが失敗すると「本番へのデプロイが止まっているかもしれません」と run へのリンク、出ると「済み」になる。
  いつ消えるかは、行の下に出す（`desk-small-gone`。「前に済んだもの」があるときは、流れのその見出しだけ）。済みは見た日の終わりまで出す。画面を見ないままマージした小さなタスクには「見ないまま出す」と付く
  （[マージから本番まで](epic-flow.md#マージから本番まで) と同じ決まり）。
- 人間の番のものは上の列に出すので、ここには出さない。定期・見張りのタスク（Kind=Task）と、人間の作業も出さない。
- 探す欄で絞ると、ここの行も絞る。

![小さなタスクのいま（スマホの幅）](../screenshots/monitor-merged-phone.png)

## マージ・Approve・閉じた PR

人間が GitHub で PR をマージ・Approve・クローズしたあとの行は、PR の様子だけで決める（`human-action.js` の `prFate`）。「PR を見る」「画面を見る」
「認める」「動作の確認」「止まった」と、EPIC の「認める」で同じ。開いている PR があれば、いちばん新しいものを見る。無ければ、いちばん新しい PR が
マージか、マージせずに閉じたかで決める。

| PR | 行 | 文とボタン |
|---|---|---|
| マージした | 出さない。数にも入れない | 上に「#N のマージを受け取りました。することはありません」を 1 行（2 件以上は「#1・#2 の…」）。片づくまでと、マージを読んでから 10 分のあいだ出す。🧱 infra の小さなタスクは、本番に出て Issue が閉じるまで。サーバーの本番への作業が失敗したら「#N は、本番へのデプロイが止まっているかもしれません」に替え、見に行く先は「EPIC の流れ」か「小さなタスクのいま」に出す。Issue を 3 回続けて閉じられなければ「#N を閉じられません。GitHub で閉じてください」に替え、閉じられるまで出す |
| Approve だけした | 残す | 「Approve ずみ。マージを待っています」。ボタンは替えない。AI が直しているあいだは「AI が直しています。直すと Approve が外れます」、ぶつかっていれば「Approve ずみですが、develop とぶつかっています」、CI が落ちていれば「Approve ずみですが、CI が落ちています」（どちらも AI は自動では直さず、⋯ から頼める）、流れていれば「Approve ずみ。CI が流れています」 |
| マージせずに閉じた | 残す | 「PR #N は、マージせずに閉じました。やめるなら Issue を閉じる。続けるなら 🙋 を外す」と［Issue を見る］。開き直すか、新しい PR が開けば、もとの行に戻る |
| 読めない | 前の様子のまま | マージしたと言わない（下の「[読めないとき](#読めないとき)」） |

- topic 宛ての PR（EPIC の子）は、🙋 を外すと autopilot がマージするので、Approve しても「🙋 を外して再開する」のまま。
- 子が残ったままマージした EPIC は、［EPIC を閉じる］の行を出す（知らせは出さない）。
- 片づいたあとに開き直した Issue では、前のマージを見ない。新しい Issue と同じに扱う。
- **GitHub の画面から戻ったとき**: 次の 1 件の PR だけを 1 回読み直す（`POST /desk/reread`）。番が変われば次の 1 件も続けて読む（5 件まで）。
  同じ PR は 30 秒に 1 回まで（読めなかった回も数える）。直すのは表示だけで、Issue を閉じるのは次の読み直し。認証の失敗で止まっているときと、
  API の残りが少ないときは読まない。
- 知らせと、開き直しの見分けは `tmp/autopilot-state/merged.json` に残る。daemon を起動し直しても同じに見える。

![マージの知らせと、Approve ずみの行（ライト）](../screenshots/monitor-desk-merged-light.png)
![マージの知らせと、Approve ずみの行（ダーク）](../screenshots/monitor-desk-merged-dark.png)
![マージの知らせと、Approve ずみの行（スマホの幅）](../screenshots/monitor-desk-merged-phone.png)

## 読めないとき

GitHub を読めなかったとき（API の残りが少なくて読まなかったときも）、daemon は前に読めた中身を残し、`GET /board` の `boardError` に
`{at, kind, message}` を載せる（読めたら消える）。モニターは前の行を残し、見出しの下に「10:00 の時点（いま GitHub を読めません）」と出す。
daemon につながらないときも同じ形で「いま autopilot につながりません」と出す。どちらのあいだも「することはありません」とは言わない。
daemon を入れ直したあと、一度も読めていないあいだ（認証の失敗で止まったままのときも）は、作業机の行も知らせも出さず、「まだ GitHub を読めていません」と出す。
頼むボタンが届かなかったときは、トーストで伝えて行を残す。ページを開くだけのボタンは、そのまま開く。

## することごとの欄

（`human-action.js` の `forYouModel` / `humanAction`）

行のボタンと、押すと起きることは、次の表で決める（画面では 1 列に混ぜて並べる）。
人間の番ではないもの（🚀 after-release・⏳ 待ち・AI が作業中・子を進めている EPIC）は
数えず、最後に「人間の番ではない」としてたたむ。決まりの理由は [`design-system.md`](../design-system.md) の
「『作業机』は次の 1 件とそのあとの 1 列にする」。

| 状態 | すること | ボタン | 押すと |
|---|---|---|---|
| 🧭 EPIC の最後の確認（Release Check・子が全部済んだ）で topic → develop の PR が develop とコンフリクト | 確かめる | コンフリクトを解消してもらう | `POST /resolve-conflict`。EPIC の PR は直接 push せず、develop を topic に取り込む PR を作って解く（`resolveEpicTopicConflict` → `runTopicSync`。CI が通れば daemon が topic にマージする）。🙋 と Status はそのまま。済めば行は確認のボタンに戻る。まとめの PR が板に載っていない（本文が `Refs #<EPIC>`）ときも、develop 宛ての open な PR から探す。自律で進んでいる途中の EPIC は AI の番なのでボタンにしない |
| 🧭 EPIC で Release Check（最後の確認） | 確かめる | 確かめる | モニターの中に[確認の画面](release-page.md)を開く。確認ページの artifact ができるまでは、ボタンは「確認ページを開く」で、プレビュー / topic → develop の PR と「確認の結果を書く」のダイアログを開く。いまの一文は「子は全部済み（8/8）」。残りがあれば「子は 7/8 済み」。子に答え待ちの質問があれば一文で示す（子は自分の行に出る） |
| 🧭 EPIC で子が全部済んだ（Release Check の前。In Progress / EPIC Decomposed か、設計がまだの EPIC） | 確かめる | プレビューで確かめる | プレビュー / topic → develop の PR を開く |
| 🧭 EPIC でリリース確認が全部 OK（マージ待ち） | 認める | GitHub で Approve してマージする。2 つ目に「確認の画面を開く」 | 押したその場で topic → develop の PR を確かめ、通れば PR が新しいタブで開く。Approve とマージは人間が GitHub で行う（[リリース確認](../release-check.md)） |
| 🧭 EPIC で、［まだ出さない］の代わりの案が、いまの版に返っている | 認める | 確認の画面を開く。2 つ目に「GitHub で Approve してマージする」 | 一文は「代わりの案が返りました。確認の画面で読んでください」（EPIC の流れ・表も同じ言葉）。案を読む前にマージへ進まないよう、ボタンの順を入れ替える。コンフリクトしているときは、主ボタンは「コンフリクトを解消してもらう」のまま、一文の頭で案が返ったことを伝え、2 つ目に「確認の画面を開く」を出す。版が変わって案が消えると、上の行に戻る。「いまはやらない」に外していても、案が返ると作業机に戻る |
| EPIC の子・止まった行など（小さなタスクの行を除く）で、🙋 付きか Review / DoD の OPEN の PR が base とコンフリクト（`mergeable=CONFLICTING`・worker なし） | 確かめる | コンフリクトを解消してもらう | `POST /resolve-conflict`。AI が base を取り込んで解消し push する。🙋 と Status はそのまま（済めば daemon が `mergeable` を直し、行はもとのボタン（Review / DoD なら「PR を見る」）に戻る）。分解済み EPIC の途中の相談の子がこの状態なら、EPIC の行も同じボタン |
| 答えたのに 🙋 が付いたまま（最後に 🙋 が付いたあとに人間のコメント・レビューがあり、Issue と PR の両方に 🙋 が残る。`hitlAnswered`） | 返事 | 🙋 を外して再開する | 一文は「答えたあと 🙋 が付いたまま — 外すと再開します」。🙋 を外す（`POST /delegate`）。外せない item（`delegate.ok=false`）は「答えを見る」で答えた場所を開く。下の「[答えたのに 🙋 が付いたまま](#答えたのに--が付いたまま)」 |
| Review / DoD（PR あり） | 確かめる | PR を見る | PR を開く。OK なら 🙋 を外すと AI が先へ進む |
| 「人間が先に見る」小さな PR が、いまの版の画面を見る前に Review で止まった（直しきれない指摘・相談） | 確かめる | PR を見る | 一文は「AI が途中で止まった。画面の確認はまだ。PR の指摘か相談に答えて 🙋 を外すと、［画面を見る］へ進む」。「Approve 待ち」とは言わない（[決まり](../small-pr-check.md#人間が先に見る-pr-の進み方)） |
| Blocked（分ける前の EPIC も） | 確かめる | Issue を見る | Issue を開く。直したら 🙋 を外す |
| 🧭 EPIC が Blocked（Release Check・区切り・子が残っている、のどれでも。**🙋 を外したあとも同じ**） | 確かめる | Issue を見る | Issue を開く。いまの一文は「止まった。理由はコメントにある」。🙋 を外したあとは「止まったまま。🙋 を外すだけでは動かない」。確認ページで答えても先へ進まないので、［確認ページを開く］［答えを AI に渡す］は出さない。🙋 を外すだけでも動かないので、ツールチップに動き出す手順を書く（下の「[止まった EPIC](#止まった-epic)」） |
| 🧭 EPIC + 🙋 で、子が済んでもリリース確認へ入れない状態（In Progress / EPIC Decomposed 以外。Backlog・Icebox は除く。Release Check のまま In Progress でないものは、Backlog でもここに入る。答えても AI が動かないので［確かめる］は出さず、🙋 を残したまま Status だけを In Progress に戻してもらう）。🙋 が無くても、子が全部済んでいる（か 0 件の）ものは同じ。ただし、セッションの AI が進めている形（In Progress・AI Status 空）は AI の番 | 確かめる | Issue を見る | 一文は「Sprint Backlog / AI Status 空 のままでは、AI が先へ進めない」など。ツールチップに動き出す手順を書く |
| モニターの質問（worker・`bin/autopilot-ask`。Status・⏳ によらない）・相談中（Discussing / 🔬 spike） | 答える | 答える | 質問の欄を開く / Issue を開く |
| Sprint Backlog + 🙋（Issue） | 返事 | 始めてもらう | 🙋 を外す（`POST /delegate`）。AI が実装して PR を作る |
| Sprint Backlog + 🙋（EPIC・未分解・合意ずみ。子が先に付いていても同じ） | 返事 | 分解を始めてもらう | 🙋 を外す（`POST /delegate`）。AI が sub-issue に分ける。🙋 があるあいだは AI が始めないので、「始めてよいかの返事待ち」と出す |
| 🧭 EPIC で、子に Sprint Backlog + 🙋 がある（任せる前） | 返事（EPIC にまとめる） | この EPIC を AI に任せる | 子 N 件の 🙋 を外す（子ごとに `POST /delegate`）。AI が順に実装して topic にマージし、最後の確認だけ返す。子の行は重ねない |
| 🧭 EPIC で、子が答え・確認を待つ（途中の相談） | 答える / 確かめる | 子のボタン（答える・Issue を見る など） | 子の質問の欄・Issue を開く。作業机には EPIC の行ではなく、子の行を「EPIC #N の子」の印で出す |
| 🧭 EPIC で、子を AI が進めている（自律で進行中） | 人間の番ではない | なし | — 進み具合と「決定待ち n 件（最後にまとめて確認）」を一文に出す |
| Awaiting Continuation | 返事 | 続きを始めてもらう | 🙋 を外す |
| In Progress / Decomposing + 🙋（EPIC・分解案の確認待ち） | 返事 | 分解案で進める | 🙋 を外す（`POST /delegate`）。AI が分解案のとおりに sub-issue を作る。「⋯」に「📄 分解案を開く」（分解案のコメントのある Issue）。🧭 tracker に見えても分解済みとは見ない。Issues の行の札は「分解案の確認」（人間の番） |
| 設計がまだの EPIC と、まだ始めていないその子 | 人間の番ではない | なし | 始めるボタンを出さない（[設計がまだの EPIC は始めない](desk-delegate.md#設計がまだの-epic-は始めない)） |
| Backlog + 🙋（EPIC・未分解・合意ずみ。子が先に付いていても同じ） | 分解を始めるか決める | 分解を始めてもらう | Sprint Backlog へ動かす（`POST /delegate`）。札は「分解待ち」（人間の番ではない。人間が時機を決めるまで寝かせておく） |
| Kind=Task + 🙋（どの Status でも） | 返事（始めてよいか）/ 答える（案・質問）/ 確かめる（始められない） | Issue を開く | Issue を開く。Bot のコメントを読み、質問があればコメントで答え、よければ GitHub で 🙋 を外す（やめるなら閉じる）。行に AI に渡すボタンは出さない |
| Backlog + 🙋（Issue） | 人間の作業（ホストがするものは「🖥 ホストですること」） | Issue を開く / 手順を見て進める / AI に書いてもらう / これでよい | 予定に合わせて変わる（下の「[人間の作業の予定](#人間の作業の予定)」）。予定が全部済んだら GitHub で閉じる。AI に渡すなら ⋯ の「AI に始めてもらう」（行の中で確かめる） |
| Backlog・🙋 なし（Issue。triage が「いまは進めない」と置いた） | 人間の番ではない（たたんだ「AI に始めてもらえる（Backlog）」） | AI に始めてもらう | Sprint Backlog へ動かす（`POST /delegate`）。AI が実装して PR を作る。件数には入れない |

行は 題名・札・大きさの印・`#番号`・優先度・いまの一文・動詞のボタン・「⋯」。「押すと: …」は、ボタンと題名のツールチップに出す。
前の「AI に任せる」「AI に直してもらう」「確認の結果を書く」は「⋯」のメニューに残す。一文の `#N` は別タブで開くリンク。
`GET /board` の `waitReason`（`humanWaitReason`）も同じ分け方（`continue` / `epic` / `go` / `decompose` / `hand`）にそろえた。

## 止まった EPIC

（`human-action.js` の `humanAction`。流れと表は、この行を写す）

分解済みの EPIC は、Blocked のまま 🙋 を外しても AI が動かない（`phaseForItem` が null）。行のツールチップには、そのとおりにすれば動き出す手順を書く。
止まったときに autopilot が Issue に書くコメントも、同じ手順を書く（文はどちらも `restartSteps` が作る）。

分解の途中で止まった EPIC（🧭 なし）は、子があっても、🙋 を外すだけで AI が分解をやり直す（`epicCut`）。もうある子は残し、足りない子だけを作る。
下の表の 1 行目だけが、この形。ほかの行は 🧭 の付いた EPIC。

🧭 の付いた EPIC は、🙋 だけを外しても、番が消えない。人間の番のまま「止まったまま。🙋 を外すだけでは動かない」と出し、ツールチップには残りの手順（Status の戻し方）だけを書く
（AI が動けないかは `epicHalted` が見分ける）。「いまはやらない」に外してあれば、🙋 を外しても外したまま。

| 止まったときの AI Status | 手順（理由を直したあと） | そのあと |
|---|---|---|
| 分解の途中（Decomposing・Awaiting Continuation）で、🧭 が付いていない | 🙋 を外す。設計がまだなら、先に受け入れ基準を合意して「合意:」の行を書く | AI が分解をやり直す |
| Release Check と、子が全部済んだ Awaiting Continuation | Status を In Progress に戻して 🙋 を外す | AI がリリース確認を続ける |
| EPIC Decomposed | 同じ | 残りの子を AI が進め、全部済むとリリース確認を始める |
| そのほか（分解の途中・子が残る Awaiting Continuation など） | Status を In Progress、AI Status を EPIC Decomposed にして 🙋 を外す。分解の途中で止まったものは、先に子がそろっているかを見る（分解済みにすると、残りの子は作られない） | 同じ |
| 🧭 が付いているのに子が 0 件 | Status を Sprint Backlog にして、🧭 と 🙋 を外す。設計がまだなら、先に受け入れ基準を合意して「合意:」の行を書く | AI が分解を始める |

AI が確かめ中・直し中の印があるときと、worker が動いているときは、AI の番のまま。設計中・答えを読んでいる印は、子が残るあいだだけ AI の番にする。
受け入れ確認の段（Release Check・子が全部済んだ）では印を載せず、止まったことを先に出す（番が消えないように）。マージ済みの EPIC は［EPIC を閉じる］を先に出す。

## 答えたのに 🙋 が付いたまま

（#2719）

ゲートは 🙋 を外したときだけ開く（I2）ので、人間がコメントや Request changes で
答えても 🙋 を外し忘れると、AI は動かない。そこで daemon はボードを作るときに、🙋 の付いた item（終端・Icebox・分解済み EPIC・
人間の作業の Backlog を除く）の Issue と open PR の timeline（直近 30 件）を 1 回の GraphQL で読み（`project.getHitlActivity`・
ボードのトークン）、**最後に 🙋 が付いたあとに人間（author が User）のコメントかレビュー（Request changes・コメント・承認）があり、
Issue と PR の両方に 🙋 が残っている**ときだけ、ボードの item に `hitlAnswered`（`{at, kind, face, url, state}`）を載せる
（判定は `phases.js` の `hitlAnsweredAfter`）。片方の面を外していれば解除なので出さない。🙋 を付けた時刻が timeline に
見つからないときも出さない。モニターは行に「答えたあと 🙋 が付いたまま — 外すと再開します」と出し、ボタン「🙋 を外して再開する」
を付ける（行に `data-reminder="1"`）。**自動では外さない**（人間が押したときだけ外す）。

## EPIC を AI に任せる流れ

（`humanAction` の `epicPhase`・#2475）

分解済みの EPIC は、ボードの値（子の Status・AI Status・🙋・
Release Check・決定待ちの件数 = `epicGroups` の `pendingDecisions`）だけで「いま」を 1 つに決め、「作業机」の EPIC の行に出す。

1. **任せる前**（`before-delegate`）: 🙋 の付いた子（Sprint Backlog）が残る。人間は「この EPIC を AI に任せる」を 1 回押す
   （確かめてから、子ごとに `POST /delegate` で 🙋 を外す）。
2. **自律で進行中**（`autonomous`）: AI が子を順に実装し、topic 宛ての PR を自分でマージする。人間の番ではないので数えない。
   途中で AI が決めたことは「決定待ち」にためて、最後にまとめて確かめる。
   子に**入れ子の EPIC**（Kind=EPIC の子）があり、その行が人間の番（リリース確認・質問など）なら、親の行は人間の番の欄に
   出さず（同じ番を 2 回出さない）、一文で「#N（入れ子の EPIC）のリリース確認」のように示す。残りがそれと人間の作業だけなら
   「AI が進めています」と言わない。「topic に自動でマージ」は、topic があると分かるとき（EPIC の topic → develop の PR か、topic 宛ての子の PR）だけ書く。
3. **途中の相談**（`consult`）: 途中で人間に返すのは 2 種類だけ — 方針が 3 案以上に分かれた（`diverge`。子の質問に答える）と、
   環境の問題で止まった（`environment`。Blocked の理由を確かめる）。作業机には子の行を出す（EPIC の行は重ねない）。
4. **最後の確認**（`final-check`）: 子が全部 topic に入ると Release Check になる。「確かめる」で見比べ、確認ページで答える
   （確認ページの artifact ができるまでは「確認の結果を書く」のダイアログ）。develop へのマージは人間。

## 「作業机」の開け閉めと仕切り

（幅 900px 以上）

見出しの左のサイドバーの印か `[` キーで閉じると、細い帯（44px）に
なり、机のアイコンと「いま動けるもの」の件数を残す（帯のどこを押しても開く）。数字キー `1` でも開く。
左右のあいだの**仕切り**（`data-testid="desk-split"`）をドラッグすると作業机の幅が変わり、ダブルクリックで既定の幅
（9 : 16）に戻る。左端から 160px 以内まで引くと閉じ、閉じた帯を押すと閉じる前の幅で開く。仕切りにフォーカスがあるときは
← → で 16px、Enter で開け閉め、Home で既定の幅。左は 300px、右は 420px より狭くならない。開け閉めは
`localStorage` の `autopilot:inboxOpen`、幅（作業机の割合）は `autopilot:deskWidth` に覚える。900px 未満（タブ）では出さない。

![仕切りのドラッグ](../screenshots/monitor-desk-dragging.png)
![左端まで引いて閉じた帯](../screenshots/monitor-desk-closed.png)

## 「AI に任せる」

（虹色の輪のボタン）

人間待ちの行では「⋯」のメニューから `POST /delegate`（[モニターの「AI に任せる」](desk-delegate.md)）。
Review / DoD で押すと差し戻し（address-review）に進むので、そのときの文言は **「AI に直してもらう」**。
こちらは押すとダイアログを開き、bot の指摘を見ながら直してほしいことを書いて送る（[「AI に直してもらう」で
指摘を見て指示を書く](desk-delegate.md#ai-に直してもらうで指摘を見て指示を書くreview--dod)）。
`humanWait[].delegate.ok=false` の行にはボタンを出さない（理由は行の title）。失敗はトーストに出す。
質問では **「AI に任せる（推奨 X で進める）」** で、全部の問いに AI の推奨があるときだけ出し、推奨の選択肢を
`POST /answer`（`proceed:true`）で送る。ほかに「選んだ答えで進める」「メモだけ保存」（`proceed:false`）。
メモを書いている途中は 5 秒ごとの描き直しを止める。

## 理由が重なったとき

1 つの Issue に理由がいくつあっても、行は 1 つ。止まっている worker → ホストですること（外の人の文 → ホストへの頼み → 人間の push）→ 質問 → そのほか の順で、
いちばん上の理由だけを出す。片方が済めば、残りの理由に変わる。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
