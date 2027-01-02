# EPIC の流れ（`epic-flow`）

どの EPIC がどこにいて、いまだれの番かを見る右の欄。4 つの段の列に、EPIC を 1 枚ずつのカードで並べる。
見出しの右の［流れ｜表］で、[Issues の表](issues.md) に切りかえる。

- **部品**: `monitor-flow.js`（段・番・言葉・順番の判断）・`monitor-flow-view.js`（見た目）・`monitor-finished.js`（マージしたものの言葉）・`epic-design-gate.js`（設計がまだかの判断）（`tools/autopilot/src/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md) の「右は EPIC の流れを先に見せ、表は切りかえて見る」

![EPIC の流れ（ライト）](../screenshots/monitor-flow-light.png)
![EPIC の流れ（ダーク）](../screenshots/monitor-flow-dark.png)
![EPIC の流れ（スマホの幅）](../screenshots/monitor-flow-phone.png)
![表に切りかえたとき](../screenshots/monitor-flow-table.png)

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| ［流れ｜表］ | 右に出すものを替える。`localStorage` の `autopilot:rightView` に覚える（はじめは流れ）。探す欄に文字があるあいだは、いつも表を出す（小さなタスクや子も探せるように）。［流れ］を押すと、探す文字を消して流れに戻る | `right-view` |
| 段の列 | 設計・作る・受け入れ確認・リリース。見出しの右は、その段の EPIC の数 | `flow-stage`（`data-stage` 0〜3） |
| カード | 札（人間の番・AI の番・待ち・済み）・`#番号`（GitHub を開く）・題名（2 行まで。全文はツールチップ）・いまの様子 1 行。**ボタンは置かない**（人間がすることは作業机で押す） | `flow-card`（`data-issue`・`data-who`） |
| カードの［聞く・頼む］（`work-open`）と「新しい答え」の印 | [作業の所で聞く・頼む](work-talk.md)窓を開く。カードに置くボタンはこれだけ |
| 「設計を待っている（ビューの順）」「待っている」 | 待ちの EPIC をたたむ。設計の列と、リリースの列（本番へ出るのを待つもの）は、はじめから開いておく | `flow-wait` |
| 「前に済んだもの」 | リリースの列のいちばん下。前の日までに見た済みの EPIC と小さなタスクを、済んだ日から 7 日分たたむ | `flow-past` |
| 設計の順番を読めていません | GitHub のビューを読めないとき。前に読めた順があれば、それで出す | `flow-order-note` |

## 段の決め方

（`flowStage`）

| 段 | 条件（上から見る） |
|---|---|
| 設計 | EPIC の本文に `合意:` の行が無い。作り終わっていても同じ（合意の行が正）。本文を読めていないときだけ、分解済みなら次へ進める |
| リリース | 確認が全部 OK でマージ待ち・マージ済みで EPIC を閉じるのを待っている・マージして閉じた（下の「[マージから本番まで](#マージから本番まで)」） |
| 受け入れ確認 | AI Status が Release Check・子が全部済んだ |
| 作る | そのほか |

## だれの番か

（`flowModel`。上から見て、最初に当たったもの）

1. 止まっている worker・作業机に出ている EPIC 自身の行 → **人間の番**。止まった（Blocked）EPIC は、どの段でも「止まった。理由はコメントにある」。🙋 だけを外しても人間の番のまま
   （[止まった EPIC](desk.md#止まった-epic)）。マージ待ちは「全部 OK。マージ待ち」、［まだ出さない］の代わりの案が返っていれば
   「代わりの案が返りました。確認の画面で読んでください」。🙋 の付いた Sprint Backlog の EPIC は「始めてよいかの返事待ち」。
2. モニターから頼んだ設計（[設計中の EPIC](desk.md#設計中の-epic)）が AI の番 → **AI の番**。会話の設計の印より先に見る。人間の番なら、作業机の行と同じ言葉で出る。
3. 子が人間の番 → **人間の番**。「子の #N が Approve 待ち（1 / 4）」（画面を見る前に止まった小さな PR は「画面の確認の前で止まっている」）。2 つ以上あれば、作業机でいちばん上の 1 つ。
   子が定期のタスクなら、作業机の一文を写す（「始めてよいかの返事待ち」「AI の案・質問への答え待ち」「始められない」）。
4. 確認の答えを渡してある → **AI の番**。「AI が答えを読んでいます」。［まだ出さない］の理由なら「AI が案を考え中」。worker が動き出しても同じ言葉のまま
   （[確認の画面](release-page.md#だれの番か答える所を開くか)と同じ）。長く読まれていなければ、作業机の行が出るので人間の番。
   Status が In Progress でなければ読まれないので、こう言わない。
5. worker が走っている → **AI の番**。
6. 止まっていない印がある → **AI の番**。「AI が確かめ中」「AI が直し中（PR #N）」「AI が設計中」「AI が答えを読んでいます」（下の「[印](#印)」）。
   「確かめ中」「直し中」の印は、答えを渡してあっても先に見る。
   ホストの AI が引き取ったものも AI の番（「ホストで進めています」）。ホストの手を待つ子は「子の #N が ホストの作業待ち」で人間の番（[host-guide.md](host-guide.md)）。
7. 設計の段 → **待ち**。「設計の順番 N 番め」。相談中に案だけを頼んだもの（[desk.md](desk.md#次に設計する-epic)）は、作っているあいだ **AI の番**、できたら待ちのまま「。ストーリーの案ができています」を足す。
8. ほかの Issue を待っている・Backlog・Icebox・リリースのあと・残りが人間の作業だけ → **待ち**。
9. そのほか → **AI の番**。「AI が作っています（1 / 4）」など。🙋 の有無によらず、AI が動けない EPIC をここに入れない（`monitor-epic-stop.test.js` が見張る）。

作業机で「いまはやらない」に外したものも、人間の番のまま。
人間の番かどうかは作業机の行（`deskModel`）をそのまま使う。左と右で言うことが食い違わない。

合意の行が無く Status が Backlog の EPIC は、作り終わっていても人間の番にしない（設計し直してから確かめるため）。作業机の行にも数にも入れず、
設計の列の並びに置く。子が人間の番なら、その子の行は作業机に残る。Status が In Progress のものは、いままでどおり。
いままで作業机に出ていたボタンは、表の ⋯ から使える。

## 印

AI のセッションが EPIC を確かめ・直し・設計しているか、設計の相談の答えを待っているかは、EPIC の Issue にある Bot のコメント 1 つ
（`<!-- autopilot-turn … -->`）で分かる。判断は `epic-turn.js`、読み書きは `epic-turn-http.js`（`tools/autopilot/src/`）。

| 印 | だれが付けるか | 出方 |
|---|---|---|
| `checking`・`fixing` | セッションの AI（`tools/autopilot/bin/epic-turn`） | AI の番。答えるボタンを出さない。受け入れ確認まで来ていない EPIC では使わない |
| `designing` | セッションの AI | AI の番 |
| `asking` | セッションの AI（相談のページの URL を付ける） | 人間の番。作業机に「相談のページを開く」と「答えた」 |
| `reading` | daemon（人間が「答えた」を押したとき） | AI の番 |
| `done` | セッションの AI | 印が無いときと同じ |

- **autopilot の worker は印を付けない**。動いているかは daemon の実行中の一覧で分かり、落ちれば一覧から消えるので、印が残らない。
- **止まったとき**: 印が `turnStaleMinutes`（既定 120 分。`tools/autopilot/settings.json`）新しくならなければ、「確かめが止まっているかもしれません」と
  人間の番に出す。確認ページの答えを渡したあとも同じ。相談の答え待ち（`asking`）は、いくら待っても止まったと言わない。
- **答えを渡したあと・worker の結果が出たあと**は、それより前の `checking`・`fixing` を使わない（付けっぱなしの印で、人間の番に戻したり隠したりしない）。
- **押したときに読み直す**: 確認の答えを渡す・マージの確かめを押したとき、板に出ていなかった `checking`・`fixing` が付いていれば、頼まずに断り、
  いまの姿に直す。板に出ているのに ⋯ から渡すのは受ける（付けっぱなしから抜ける道）。
- **受け入れ確認が人間の番のあいだ**は、`designing`・`reading` を載せない（確認の行も、止まったことも隠さない。止まった EPIC は 🙋 を外しても同じ）。合意の行が無い Backlog の EPIC には載せる。
- **GitHub を読めないあいだ**は、時計だけで番を変えない（前に読めたときの判断を残す）。
- **全部 OK のあとで直したとき**: `fixing` を付けると受け入れ確認の段に戻り、確かめ直すまでマージへ進めない。
- 板には、EPIC ごとに更新の新しいコメント 10 件から印を載せる（本文と同じ 1 回の問い合わせ）。

![確かめ中・直し中・設計の相談の答え待ち（ライト）](../screenshots/monitor-turn-light.png)
![同じ画面（ダーク）](../screenshots/monitor-turn-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-turn-phone.png)

## マージから本番まで

（`finished.js`・`finished-io.js`・`monitor-finished.js`）

人間が GitHub でマージすると、EPIC も小さなタスクも終わりの Status になり、板から外れる。そのあとの様子は、daemon が
`tmp/autopilot-state/finished.json` に覚えて出す。daemon を起動し直しても、済みの表示と「見た日」は消えない。

| いつ | 札 | 言葉 |
|---|---|---|
| マージして、まだ本番に出ていない | 待ち | 本番へ出るのを待っています |
| 本番に出た | 済み | 本番に出ました（きょう 20:48） |
| 本番へ出ない変更をマージした | 済み | マージしました（きょう 20:48）。本番へは出ない変更です |
| マージせずに閉じた | — | すぐ消す |

- **済みは、人間が画面で見た日の終わりまで出す**。見ていなければ、日が変わっても残す。次の日からは「前に済んだもの」に入り、済んだ日から 7 日で消える
  （見るまでに 7 日を過ぎていたものも、見た日の終わりまでは出す）。
  見た日は、済みが画面に出たときにモニターが `POST /finished/seen` で daemon に知らせる（裏に回ったタブ・板をまだ読めず流れを出せないあいだは知らせない）。どのブラウザで見ても同じになる。
- EPIC はこの列に、小さなタスクは [作業机の「小さなタスクのいま」](desk.md#小さなタスクのいま) に出す。EPIC の子とタスク（Kind=Task）は出さない。
- 開き直した Issue は外す。本番に出ないまま 30 日たったものは、追うのをやめる。
- デプロイが失敗しても「待っています」のまま（失敗は知らせない）。

### 本番に出たかの見分け方

| 変えたもの | 本番に出たとみなす条件 |
|---|---|
| エディタ | develop の `CI/CD`（`ci-cd.yml`）の run で、`build-and-deploy` の段「Upload to the S3 site bucket」が成功した |
| infra の CDK プロジェクト | `Deploy Infra`（`deploy-infra-stg.yml`）の `[<project>] deploy prod` が成功し、`cdk deploy (prod)` か `cdk diff (prod)` の段が成功した（差分が無いと deploy は飛ばされる） |
| 両方 | 両方が出たとき |
| どちらでもない（docs・autopilot など、`ci-cd.yml` の `paths-ignore` だけ） | 本番へ出ない変更。マージした時点で済み |

- **run が成功しただけでは、出たとみなさない**。授業の時間（出る時間の守り）には、run は成功しても、上げる段が飛ばされる。あとの定期実行などで出たときに済みになる。
- run の commit に、マージした commit が入っているかも確かめる（あとの別のマージと一緒に出てもよい）。PR の run は見ない。
- 本番の `version.json` は見ない。コンテナから本番への通信は許可していない。

![マージから本番まで（ライト）](../screenshots/monitor-merged-light.png)
![同じ画面（ダーク）](../screenshots/monitor-merged-dark.png)
![同じ画面（スマホの幅）](../screenshots/monitor-merged-phone.png)
![「前に済んだもの」を開いたとき](../screenshots/monitor-merged-past.png)

## 設計の順番

GitHub Projects のビュー「① 設計の順番」の並び。どのビューかは、設定 `designView`（ビューの番号。`tools/autopilot/settings.json`）で替える。

- 並べ方は `monitor-design-queue.js` の `designQueue` の 1 か所で決め、作業机の「[次に設計する EPIC](desk.md#次に設計する-epic)」と同じ番号になる。
  子が人間の番の EPIC は、上に「人間の番」で出しているときも、番号には数える。
- ビューに無い EPIC は、終わりに番号の順で足し、「設計の順番待ち（ビューに無い）」と出す。
- **手で並べるビューを指す**。GitHub の API は、列でのソートを返さない（手の並びのまま返る）。
- 板を読み直すとき（5 分ごと）と、作業机の［同期］を押したときに読む（`getViewOrder`。REST と ETag。変わっていなければ API の残りは減らない）。
- 読めないときは、ほかの順に置きかえず、読めていないと出す。

## 設計がまだの EPIC を始めさせない

本文に `合意:` の行が無い EPIC と、その子には、始めるボタンをどこにも出さない。daemon の口（`POST /delegate`・`POST /answer`・
`POST /inject`）に頼んでも始めない。くわしくは [AI に任せる](desk-delegate.md#設計がまだの-epic-は始めない)。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
