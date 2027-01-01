# Issues（`issues`）

全体の状況を見る表。右の欄の［表］を押すか、探す欄に文字を入れると出る（はじめは [EPIC の流れ](epic-flow.md)）。1 行が 1 つの EPIC で、開くと sub-issue の行が出る。

- **部品**: `monitor.js`・`monitor-board.js`（だれの番か）・`monitor-inbox.js`・`epic-summary.js`（`tools/autopilot/src/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md)（表の骨格は 1 節、色は 3 節、狭い幅の画像は 5 節）

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| EPIC の行 | ▶ で子の行を開く | 行 `board-epic`（`data-key`）・済み / 全部 `board-epic-count`・進みの線 `board-epic-bar` |
| sub-issue の行 | — | 行 `board-item`（`data-issue`）・入れ子の済み / 全部 `board-sub-count` |
| 優先度の帯・凡例 | — | `board-band`（`data-priority`）・`board-legend` |
| PR の印 | PR を開く | `board-pr`。base とコンフリクトしていれば `board-pr-conflict` |
| いま | — | `board-now`（`data-kind`）・人間待ちのリンク `board-now-wait`・見出しの切りかえ `board-now-mode` |
| 行の ⋯ | メニュー | メニュー `row-menu`・優先度 `row-menu-priority` |

## だれの番か

（`monitor-board.js` の `boardTurns`）

表では決め直さず、**作業机の行と、EPIC の流れのカードから写す**。同じ Issue が、左の作業机・流れ・表で違う番にならない。
探す欄に文字があるあいだも、絞る前の作業机を見る。

| Issue | 番と「いま」の言葉 |
|---|---|
| EPIC | 流れのカードと同じ。設計の順番待ち（「設計の順番 2 番め」）・AI が確かめ中・直し中・答えを読んでいます・止まった（「止まった。理由はコメントにある」）・始めてよいかの返事待ち など |
| 作業机に行がある・返事待ちで worker が止まっている | 人間の番。「いまはやらない」に外したものも、人間の番のまま |
| 定期のタスク（Kind=Task）で、始めてよいかを聞いている | 人間の番。作業机の一文と同じ「始めてよいかの返事待ち」 |
| 定期のタスクで、案・質問がある（Status が Blocked のもの・ほかの Issue を待つものも） | 人間の番。作業机の一文と同じ「AI の案・質問への答え待ち」 |
| 定期のタスクで、始められない（予定を読めないなど） | 人間の番。「始められない」（作業机の「タスクを始められない。理由はコメントにある」を短くしたもの） |
| 定期のタスクで、続きをホストに頼んでいる | 人間の番。流れのカードと同じ「ホストの作業待ち」「ホストで止まっているかもしれません」「Approve 待ち」「確かめ待ち」 |
| 任せる前の EPIC の行にまとめた子 | 人間の番（作業机では EPIC の 1 行） |
| 日が来ていない・日を決めていない・ほかの Issue やリリースを待つ人間の作業 | 待ち。「まだ出さない作業」と同じ言葉（「1/4 になったら出る」） |
| worker が動いている・ホストで進めている・答えを読んでいる | AI の番 |
| ほか | 待ち（依存待ち・設計待ち・ずっと先 など） |

Status が Blocked で人間の番のものは「止まった」の色で出す。EPIC の行も、人間の番で、中に止まったものがあれば「止まった」の色にする。
EPIC が板に無いまとまり（「EPIC に属さない」など）と、EPIC でない親の行の札は、中の Issue の番を集めて決める。親が人間の番なら、
子の worker が動いていても人間の番にする。決定待ちがたまっているだけなら、人間の番にしない。

## チップの絞り込み

（`monitor-inbox.js` の `boardRows`）

「人間の番」「AI が作業中」「止まった」は、画面に出ている
状態の札で絞る。子の行は、その行の札が当たるものだけを出す。まとまり（EPIC の行）は、EPIC の行の札が当たるか、
当たる子が 1 つ以上あるときだけ出し、当たる子の見出しにする（EPIC の行の札と見出しの件数は、まとまり全体のまま）。
EPIC の行だけが当たるときは、子の行も「表示する sub-issue はありません」も出さない。「EPIC に属さない」のまとまりは、
当たる子が無ければ出さない。探す欄の文字と組み合わせると、両方に当たる子だけを出す。

## Issues の列

（#2934）

左から **優先度の帯・開閉・Issue・題名・いま・⋯** の 6 つ。表の幅は決め打ちせず、
題名の列が残りの幅を使って「…」で切れる（全文はツールチップ）。「いま」の列は、欄が 600px 以上なら広げ（150px → 212px）、「AI の案・質問への答え待ち」くらいの長さまで切らずに出す（それより長い「子の #N が …」などは「…」で切れ、全文はツールチップ）。欄の幅 460〜520px でも横に動かさずに全部の列が見える。
- **優先度の帯**: 行の左端の 4px。灰色の濃さで P0（いちばん濃い）〜P3（薄い）。表の下に凡例。
- **Issue**: いつも `#番号`（別のタブで GitHub を開く）。open の PR があれば番号の右に小さな「PR」の印
  （乗せると `PR #番号`、押すと PR を開く。コンフリクトは止まったの色）。merged / closed があれば ▼ で全部。
  番号の無い「EPIC に属さない」の行は空。
- **題名**: EPIC の行は題名の右に「19/25」、題名の下に 2px の進みの線。sub-issue の行には Size（S/M/L）・🧭・⏳・💤 と、
  自分がオーナーでない共同担当の行に 👁 + オーナー。題名は狭い欄で切れるので、ホバー・押す・Tab で全文と担当・優先度を
  ツールチップで出す（[タイトルのツールチップ](common.md#タイトルのツールチップ)）。
- **いま**: 状態の点（色 + 形。[だれの番か](#だれの番か)）と、行ごとにいちばん大事な一言。
  既定の「自動」は 人間待ち（EPIC は流れのカードの言葉、ほかは「人間: 分解案の確認」のような作業机の札の言葉。定期のタスクは札ではなく作業机の一文。「着手待ち」のように人間の番と食い違う札なら、「始めてよいかの返事待ち」のような作業机の言葉）→ 動いている（「review · 6 分」）→
  人間の番でないときの流れ・作業机の言葉（EPIC の作る段では、次の確認の見込みも付ける）→ 依存待ち（「#2867 のあと」）→
  次の動き → Status の順で選ぶ（`monitor-inbox.js` の `boardNow`）。見出しの切りかえで
  「次の動き」「時刻」「人間待ち」も選べる（ブラウザに覚える）。文の `#番号` は別のタブで開くリンク。
- **動いている行**（#3263）: worker が動いている sub-issue の行（と EPIC に属さない Issue の行）は、淡い AI の地を塗り、
  左端の帯を青緑の線にし、その上を細い光が左から右へゆっくり流れる（`monitor-inbox.js` の `boardRowRunning`）。
  EPIC の行は「いま」の点の脈だけ。ただし、処理中の sub-issue が画面に出ていない（EPIC を閉じている・絞り込みで隠れている）ときは、
  （止まったものを除いて）EPIC の行にも同じ地・線・光を掛ける（`boardEpicRunning`・#3531）。開くと EPIC の行は点だけに戻り、子の行が光る。
  「EPIC に属さない」のまとまりの行も同じ。
  worker が終わると元の見た目に戻る。動きを減らす設定では光を流さず、地と線だけ
  （決まりは `design-system.md` の 3 節と 8 節）。
  人間待ちの一言は、人間が答えるところ（`waitUrl`。Spike の質問・分解案のコメントなど）を別のタブで開くリンク。
  依存の番号は `GET /board` の item の `waitingOn`（tick が `autopilot-after` から知ったまだ済んでいない Issue。⏳ の行だけ。
  追加の API は使わない）。

  ![閉じた EPIC の行（処理中の子が見えないので行全体が光る）](../screenshots/monitor-board-epic-closed-light.png)
  ![EPIC を開いたところ（EPIC の行は点だけ。処理中の子の行が光る）](../screenshots/monitor-board-epic-open-dark.png)

- **⋯**: いつも右端に固定し、左に地の色のぼかしを付ける。
- 欄が約 440px より狭いときは、「いま」を題名の下の 2 行目に回す（行の高さ 30px → 44px）。

## 行の ⋯

GitHub で開く・📋 Issue と PR をコピー（`issueCopyText`。コピーした行は一瞬光る）・PR の一覧・
worker の log・🔀 コンフリクトを解消（`POST /resolve-conflict`）・💤 あとで / ↩ 今やる（`POST /later`）・
優先度の P0〜P3（`POST /priority`）・`check autopilot #N` のコピー。一時停止・やめる は今後の操作（押せない）。
- **「開く」ボタンは置かない**。`#番号` が GitHub へのリンク。

## EPIC ごとの進み具合

Issues の行は **EPIC ごと**（`GET /board` の `epicGroups`）。ボードの item を親の EPIC で束ね、
EPIC の無い Issue は、実際に効く優先度ごとに「EPIC に属さない · P0」〜「EPIC に属さない · P3」のまとまりにする
（`src/epic-summary.js` の `groupItemsByEpic`。key は `solo-P0`〜`solo-P3`）。優先度の決め方は作業を始める順番
（`scheduler.effectivePriority`）と同じで、Priority の無い Issue は既定の P2 に入る。中身が 0 件の優先度のまとまりは作らない。

| 出すもの | 決め方 |
|---|---|
| 段 | `design`（sub-issue がまだ無い）→ `implement`（済みが全部に届かない）→ `topic-review`（全部済んだ。人間が topic をまとめて確かめる番）→ `develop`（EPIC が終端か、EPIC の PR が merge 済み） |
| 済み / 全部 | EPIC の `subIssuesSummary`（終端の sub-issue はボードに出ないので GitHub の数を正とする）。親がボードに無いときは見えている子の数 |
| 動いている worker | EPIC と子のうち実行中のもの |
| 決定待ち | `state.epicDecisions[<EPIC>]`（数・`{count}`・`{items}`）。EPIC の決定待ちのまとめコメント（`<!-- autopilot-epic-decisions count=N -->`）を書く daemon が載せる。コメントの本文から数えるときは `countEpicDecisions` |
| 次の確認の見込み | `implement` のとき「残りの sub-issue × これまでの 1 件の時間 ÷ 並列の数」（並列は残りを超えない。1 件の時間は実行履歴を Issue ごとに足した平均。測れないときは 60 分）。`topic-review` は「いま確認できます」 |
| 優先度 | 実際に効く優先度（item の `effectivePriority`。作業を始める順と同じで、自分の `Priority`（P0〜P3）か親から継いだ値）。EPIC の行にあればそれ、無ければ子の中でいちばん高いもの。行の左端の帯も同じ値 |

並びは 優先度 → 段 → 番号。優先度の無い EPIC は作業を始める順番と同じく既定の P2 の位置に置く。同じ優先度では EPIC のまとまりが上、「EPIC に属さない · Pn」がその下
（例: P1 の EPIC → P2 の EPIC → EPIC に属さない · P2 → P3 の EPIC）。Issues の並びが AI の作業の順番とずれないようにするため。
親がボードに無い（閉じた）子だけのまとまりも、子が継いだ優先度の位置に並ぶ。まとまりの中の子も、実際に効く優先度 → 番号の順に並ぶ。
⋯ で優先度を変えた Issue は、次の再描画でその優先度のまとまりへ移る。親の EPIC は enrichment の GraphQL に `parent{number title}` を足して取る
（追加の問い合わせは無い）。

## 💤 あとでやる

（#1190）

Issues はふだん `💤 later` の Issue を隠し、チップ「💤 あとで N」で見る。
切りかえは行の ⋯ で、**楽観的更新**（先に画面で動かし、失敗したら元に戻してトースト）。daemon も Issue ごとに
直列化して最後の目標に畳み込む。あとでやる の中の人間待ちも「作業机」に出る（💤 の印つき）。
作業机から外すのは、別の操作の［[いまはやらない](desk.md#いまはやらない)］。

## コンフリクト

（#1348）

GitHub が判定した `mergeable` で、コンフリクトしている OPEN の PR の「PR」のリンクに枠（title に理由）。
「作業机」では、レビューより先に「コンフリクトを解消してもらう」を主ボタンにする（行の ⋯ の 🔀 も残す）。

## 除外

Close / Done / Icebox はボードに出さない。`--assignee` 起動時は自分が Assignees のいずれかの item に限る
（共同担当も観察のため出る。観察中の item は `refreshBoard` の周期か「更新」でだけ最新になる）。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
