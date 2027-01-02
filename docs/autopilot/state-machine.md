# autopilot — 状態遷移（ステートマシン）

> **🆕 Smalruby 独自** — autopilot の状態遷移とそのトリガーの正準ドキュメント。
> 「ある状態に入ると出口が無く固着する」事故を防ぐため、**全状態の出口**をここで定義し、
> `tools/autopilot/test/state-machine.test.js` が**固着（出口の無い状態）が無いこと**を機械的に担保する。
> 本ドキュメントとテストは対で維持する（状態・トリガーを増減したら両方を更新する）。

## 状態の構成要素

item の状態は次の 4 要素で決まる（Project が単一の真実）:

- **Status**（人間ボード列）: No Status(New Item) / Backlog / Sprint Backlog / In Progress / Blocked / Review / DoD / Close / Done / Icebox
- **AI Status**（AI の細フェーズ）: Triaging / Discussing / Understanding / Decomposing / EPIC Decomposed / Implementing / Creating PR / Self-Reviewing / Addressing Comments / Resolving Conflicts / Running DoD / **Awaiting Continuation**（協調的チェックポイント・EPIC #906） / （空）
  - **Resolving Conflicts**（#1348）は Status を動かさない割り込みで、解消中だけ付き、終わると daemon が元の
    AI Status に戻す。`phaseForItem` はこの値から何も選ばない（起動はモニタの 🔀 解消か、着手時の base 追従の
    コンフリクトだけ）。daemon が解消中に落ちて残った場合、In Progress なら stuck 検知（→ Blocked）、
    ゲート状態ならそのゲートの出口がそのまま効く。
    例外: worktree が汚れていて base へ追従できない（`skipped-dirty`。未追跡の Python のキャッシュは消してから追従する）
    ときは、頼み直しても直らないので **Blocked + 🙋**（#14）にし、汚れたファイルをコメントする（#3841）
- **🙋 HITL ラベル**: 人間の番か（Issue/PR の両面に投影）
- **🧭 tracking ラベル / Kind=EPIC**: トラッカー（作業 item ではない）
- **Kind=Task**: タスクの Issue。ほかの要素によらず、どのフェーズの対象でもない。予定とゴーサインで動く専用の道がある（#25）

### 状態から導出する表示ラベル（遷移には使わない）

次の 2 つは上の 4 要素から毎 tick 導出して付け外しするだけで、`phaseForItem` の入力にはしない
（付け外しで遷移が変わらないので、出口の議論には現れない）。

| ラベル | 付く条件（`phases.js`） | 外れる |
|---|---|---|
| `⏳ waiting` | `autopilot-after` の先行 Issue が未完了（`waitingLabelAction`）。着手の候補に加え、🙋 の Sprint Backlog・Backlog も対象（`selectHitlAfterWaitItems`）。おたがいを待つ輪の中の相手は待たない（`splitAfterLoop`） | 先行 Issue の完了。または、どちらの対象にも入らない Status（セッションで始めた In Progress・Review など）へ動いたとき（`selectStaleWaitingItems`） |
| `🔬 spike` | AI Status=`Discussing`、または AI Status が `Triaging` / `Understanding` で 🙋 あり（`isSpikeItem`）。Blocked は understand の質問待ちだけ（triage / discuss の Blocked は run 失敗） | implement 以降・Close / Done・Icebox |

人間待ち（🙋）の item の「何待ちか」（`humanWaitReason`）も同じく表示だけに使う:
🔬 Spike（上の `🔬 spike` と同条件）→ 👀 Review → ✅ DoD → 🧱 Blocked → ⏳ 依存待ち → 🙋 そのほか。

小さな PR の画面の確認の分け（`autopilot-screen-sort` のコメント）も**表示だけ**に使う。`phaseForItem` は読まない。
「人間が先に見る」PR では、daemon が人間の番のあいだに DoD + 🙋 → DoD + Running DoD（🙋 なし。画面の撮り直し）へ戻すことがある（見る点に関わる版が来たとき・`watchScreens`）。「AI が確かめる」PR は、どの版でも戻す。「PR を見る」の行を人間が画面の確認に替えたときも、Review + 🙋 か DoD + 🙋 から同じ所へ移す（`switchOnce`。いまの版の画面があれば動かさない）。
確認の画面の［気になる］は 🙋 を外すので、いままでの DoD の解除（address-review）と同じ道を通る。全部［よい］では 🙋 を外さない
（決まりと、読み書きする所の表は [`small-pr-check.md`](small-pr-check.md)）。

## トリガーの種類

| 種類 | 実体 |
|---|---|
| **A: autopilot フェーズ** | daemon が `phaseForItem` で決めて worker を dispatch（triage / discuss / decompose / implement / review / address-review） |
| **D: daemon tick ステップ** | merge-progression / closed-reconcile / **stalled 復帰（worker 不在の in-flight 再開・#995）** / stuck 検知 / DoD 引き継ぎ / EPIC tracking / PR 投影 |
| **H: 人間の操作** | Status 移動 / `🙋 HITL` ラベル解除 / **モニターの「答えて先へ進める」**（daemon が答えを記録して 🙋 を外す） / **モニターの「AI に任せる」**（daemon が 🙋 を外す。まだ分解していない EPIC は Sprint Backlog へ動かしてから） / **コメント・レビュー送信** / PR merge / Issue close |

> **merge-progression は PR 後の非終端 leaf を見る**（`MERGE_CHECK_STATUSES` = In Progress / Blocked /
> Review / DoD・`selectMergeCandidates`）。merge は HITL と独立した前進シグナルなので、🙋 付きの
> 人間ゲート（Review / DoD / Blocked）でも連携 PR が merge 済みなら Close に進める（Project 意図は
> Status=Close + AI Status クリアだけで、🙋 は face sync が外す）。PR 本文に `Closes` が無いと GitHub が
> Issue を閉じず closed-reconcile も効かないため、Blocked をここで拾わないと Blocked のまま残る。
> PR 前の Status（New Item / Backlog / Sprint Backlog。Discussing はこの Status 上の AI Status）・
> 終端（Close / Done）・保留（Icebox）は問い合わせない（API 予算）。EPIC・🧭 tracking は子 PR の merge で
> 閉じないので対象外（#16 / #18 の closed-reconcile が出口）。

> **stuck 検知は 🙋 HITL 付きの item を対象外にする（#915）**。decompose/triage の提案系フェーズ
> （#2/#6b）は Status/AI Status を動かさず HITL で承認待ちにする設計のため、run が無いのは正常
> （人間の番）であり stall ではない。誤って Blocked にしないよう `isStuckCandidate` が
> `item.hitlLabel` 付きを候補から除外する。解除後は #2/#6b の A トリガーが元フェーズへ
> 再ディスパッチする（それでも動かない場合のみ、通常の run-なし判定で #11 の stuck 検知に掛かる）。

> **stalled 復帰は stuck 検知の穴（#972）を埋める（#995）**。**実作業系 AI Status**（Understanding /
> Implementing / Creating PR / Self-Reviewing / Addressing Comments / Running DoD）は dispatch のみが
> 設定する in-flight マーカーで、`phaseForItem` は Self-Reviewing の happy-path を除き出口を持たない。
> worker が異常終了・daemon 再起動・**Blocked マーキングの一時失敗**（#972: address-review の
> tMax 失敗 → Blocked にする `gh` が SSO 失効で失敗 → Status=In Progress / 🙋 HITL のまま残留）で
> 消えると、stuck 検知は 🙋 を除外するため拾えず出口が無くなる。`selectStalledInFlightItems` は
> **worker 不在**（in-memory running ∪ `tmux list-sessions` に不在）を根拠に、HITL の有無を問わず
> 対応フェーズへ**毎 tick**再ディスパッチする（#953 の起動時孤児復帰を定常 tick へ拡張）。
> recovery は tick 冒頭で走り running に同期登録するので、selectActionable / stuck 検知と二重
> ディスパッチせず、Blocked より再開を優先する。毎 tick 走るため Self-Reviewing の happy-path も
> 対象に入るが、**空き容量（`cfg.concurrency - running`）の分だけ再開**し溢れは次 tick へ回すので
> 並行上限を跨がない。人間の判断待ち HITL（Triaging / Decomposing / Discussing / Awaiting
> Continuation / EPIC Decomposed）は実作業系 AI Status 集合に入らないため誤って再開されない。
>
> **ふつうの受け渡しと止まった worker を分ける（#2582）**。implement の done で In Progress +
> Self-Reviewing になった直後の tick も、worker が居ないので上の復帰が拾う。動き（review の起動）は
> 同じだが、daemon は結果を反映したときの実作業系 AI Status を覚えておき（`handOffAiStatusFromIntents`）、
> いまの AI Status と同じなら**受け渡し**、記録が無い（daemon の再起動など）か違えば **stalled** として
> ログを分ける（`classifyInFlightRecovery`）。遷移の判定（`selectStalledInFlightItems`）は変えない。
>
> **stalled 復帰も `autopilot-after` と人間の停止を守る（#3500）**。この経路は tick の候補の選別を通らないので、
> 再ディスパッチの前に `unresolvedAfterFor` で依存を確かめ、解けていなければ起動せずに ⏳ で待つ（出口は
> 依存が閉じたあとの tick の stalled 復帰）。`POST /stop` で人間が止めた Issue は止めた印が付き、runner は
> restart せず、dispatch が **Blocked + 🙋**（#14 と同じ人間ゲート）にする。印のあるあいだ（In Progress +
> 実作業系 AI Status のあいだ・`pruneStopRequests`）は `selectStalledInFlightItems` が除く。

### EPIC の流れ（PR の base が `topic/...`）

EPIC の sub-issue（`autopilot-base: topic/...`）では、人間は EPIC の設計を承認済みなので、途中の 🙋 は
**3 案以上の分岐・3 回直しても残る Must・続けられないエラー**の 3 つだけにする（判断は `src/epic-flow.js`、
実行は `src/epic-merge.js`）:

- review が `mustCount` を返す。0 → Review + 🙋 なし（#23。`phaseForItem` は gate ctx の `autoMerge` で
  address-review を起動しない）/ あり → In Progress + Addressing Comments + 🙋 なし（#24）/
  直しが 3 回（round 4 以降）でも残る → Blocked + 🙋（#14）。
- 自動の直しの address-review が done → In Progress + Self-Reviewing（#9）でもう一度 review。
- 🙋 の解除はここでも Issue と PR の OR（I2）。PR の 🙋 だけを外した Review も自動マージの候補になる
  （`selectAutoMergeCandidates` は `isGateReleased` で選ぶ）。まだ対応していない Request changes や CI の失敗は
  #24 の直しに回る。
- 人間が 🙋 を外したとき（Review で片方の面に 🙋 が残る解除・モニターの解除・Blocked の解除。`isHumanRelease`）は、
  daemon が PR に数え直しの印（`<!-- autopilot-fix-reset round=N -->`・`applyEpicHumanReleases`）を書く。
  直しの回数は印の round を 1 回目として数え直す（直せる回数は最初と同じ 3 回）ので、上限で止めたあとや CI のログ待ちのあとでも、もう一度直しに入る。
- Review の 🙋 を Issue と PR の**両方**から外した解除は、自動マージ待ち（Review + 🙋 なし）と同じ形なので `isHumanRelease` では見分けられない。
  そこで、自動マージの直し（#24）で直しの回数が尽きたときだけ、daemon が Issue と PR の timeline の「🙋 を外した」を読む
  （`getHitlUnlabels`・1 回の GraphQL）。いちばん新しい数え直しの印より後に人間（書きこみの権限がある User）が外していれば、
  外したときの round で印を書いて数え直す（`fixResetRoundFromUnlabels`）。読めなければ従来どおり止める。
- checkpoint（#22）は 🙋 を付けずに続きを再開する（反復上限の Blocked は従来どおり）。
- 結果の `decisions` と、daemon が止めた理由は、EPIC の Issue の「決定待ち」まとめコメントに daemon が書く。

### 人間ゲートの解除は 🙋 ラベルだけ

Review / DoD / Blocked / Discussing などの「人間の番」は、**Issue / PR いずれかの `🙋 HITL` ラベルを
外したときだけ**解除される（OR セマンティクス・#813）。

人間のコメントや Request changes だけでは解除しない。以前は「人間が最後に発言した」ことや
「新しい Request changes がある」ことでも解除していたが、コメントするたびに worker が動き出すと
人間が気軽にコメントできない。対応してほしいことは Request changes にまとめるか、モニターの
「AI に直してもらう」に書いて、🙋 を外して渡す:

1. PR が出て、autopilot が review フェーズで指摘をまとめる（`[M1]` / `[Q1]` / `[FYI1]` …）。
2. 人間は自由にコメントする（ここでは何も動かない）。
3. 直してほしいことを **Request changes** で出す。本文に「FYI1 を直して」のように ID を書くか、
   対象のコメントの URL を貼る。
   - または、モニターの **「AI に直してもらう」** を押し、出てくる bot の指摘を見ながら直してほしいことを
     書いて送る。daemon が目印付きのコメント（`<!-- autopilot-monitor-instruction -->`・Bot 名義・本文に誰の
     指示か）を PR に残してから 🙋 を外す（4 と同じ）。Bot は自分の PR に Request changes を出せないので
     コメントにしている。
4. PR（か Issue）の 🙋 を外す → address-review が、**まだ対応していない Request changes と、まだ対応していない
   モニターの指示コメントで指定されたことだけ**に対応する（`selectRequestedReviews` / `selectMonitorInstructions`）。
   対応したレビューと指示コメントの ID はまとめコメントのマーカー（`addressReviewMarker` の `handled-reviews` /
   `handled-instructions`）に残るので、二重に対応しない。どちらも無ければ何もしない。
   目印の無いふつうのコメントは指示として扱わない。

**信用する書き手**（#2900）: 指示として読むのは、リポジトリへの書きこみの権限（`admin`・`maintain`・`write`）がある人の
Request changes と、autopilot の Bot が書いた目印つきのコメントだけ（`isTrustedAuthor`）。外部の人（権限が `read` か無し）の
レビュー・コメント・目印は、どの段も読まない（状態も変えない）。「答えたのに 🙋 が付いたまま」の知らせも、権限がある人の
コメント・レビューだけで出す。詳しくは [`README.md`](./README.md) の「信用する書き手」。

**外部の人が書いた Issue**（#2901）: どのフェーズも、worker を起こす直前に Issue を書いた人といまの本文を最後に書いた人を確かめ、
信用する書き手でなければ worker を起こさずに **Blocked + 🙋** にする（既存の Blocked の出口と同じ。状態は増えていない）。
書き手を読めなかった回は Status に触らず見送る。詳しくは [`README.md`](./README.md) の「外部の人が書いた Issue を任せるとき」。

**答えの無い質問がある Issue**（#4410）: Issue に手をつける段（triage・implement・decompose）を **New Item / Sprint Backlog から**始めるときは、worker を起こす直前に、
Bot が書いた質問のコメント（`<!-- autopilot-monitor-questions issue=N round=R -->`。worker の結果・follow-up の `mode:"ask"`・
`bin/autopilot-ask` が書く）のうち、いちばん新しい round に答えがあるかを確かめる（`pendingMonitorQuestions` / `questionsHoldPlan`）。
答えとみなすのは、その round の答えのコメント（モニター）・質問より後の人間のコメント（GitHub で答えた）・質問より後に Issue の 🙋 を
外した記録（答えずに AI のおすすめで進める）のどれか。どれも無ければ worker を起こさず、**Status は変えずに 🙋 を付け**、説明を
round ごとに 1 度だけ書く（`<!-- autopilot-questions-hold issue=N round=R -->`）。New Item / Sprint Backlog + 🙋 は既にある人間待ちの形で、
人間が 🙋 を外せば（答えたあと・答えずに）次の tick で同じ段へ進む（D の出口。状態は増えていない）。読めなかった回は Status に触らず見送る。
🙋 を外して開いた段（Blocked・In Progress の Triaging / Decomposing / Awaiting Continuation から）は、外したことが人間の合図なので確かめない
（そこは面の同期の対象で、止めて付けた 🙋 を同じ tick の古い item が外し、その記録で進んでしまうため。判断は `needsPendingQuestionsCheck`）。

ゲートの解除そのもの（🙋 を外したときだけ）は変わらない。モニターの指示は「指示の入口」が増えただけで、
状態・遷移は増えていない。

ラベルで開くので、同じ解除で何度も dispatch されることも無い（worker が終わると daemon が 🙋 を
付け直す）。発言や処理済みレビューの時刻を覚えておく watermark は要らない。

### モニターの「答えて先へ進める」も 🙋 を外す合図

worker が `signal=hitl` の結果に `questions`（選択肢と推奨）を書くと、モニターで選んで答えられる。
**「答えて先へ進める」**（人間の明示操作）を押したときだけ、daemon が答えを Issue にマーカー付きで書き、
Issue / PR の 🙋 を外す。人間が 🙋 を外したのと同じ意味なので、上の「ラベルだけ」の考えは変わらない。
**「メモだけ保存」やコメントでは開かない。**

- daemon は外した Issue を覚え（`state.monitorReleases`）、`phaseForItem` に `ctx.monitorReleased` を渡す
  （`withMonitorReleases`）。`isGateReleased` はこれでも開く。Project の一覧の読み直しが遅れて
  `hitlLabel` が残って見えても、すぐ先へ進めるため。
- steady-state の面の同期（PR 投影）は、覚えている Issue の 🙋 を古い item から付け直さない
  （`hitlLabelAction` の `monitorReleased`。人間が外した 🙋 を付け直さない force 分岐と同じ考え）。
  worker の結果を受けた同期（force）は、これまでどおり付ける。
- 覚えは、その Issue の worker を起こすとき（答えを渡すとき）と、一覧で 🙋 が外れて見えたときに消す
  （`pruneMonitorReleases`）。daemon を起動し直すと消えるが、そのときは一覧の 🙋 が外れているので同じ。
  ただし **Blocked のままの Issue は、一覧で 🙋 が外れて見えても worker を起こすまで覚えておく**（#3596）。
  モニターで答えた実作業の判断待ちを元のフェーズへ戻す（#14）ための目印で、消すとラベルを外しただけの
  Blocked と見分けられず triage に回る。daemon を起動し直して覚えが消えたときは、従来どおり triage に回る
  （そのときも triage は Sprint Backlog を Backlog へ下げない）。
- 覚えは `{ at, seenGone }` の形で、`seenGone` は「外したあと、一覧で 🙋 が外れて見えたことがある」。
  **一度外れて見えたあとに一覧で 🙋 が見えたら、人間が考え直して付け直したとみなして覚えを消す**（#3601）。
  worker の起動が同じ tick にできない（並列の上限・一時停止・`autopilot-after` の待ち）あいだに人間が 🙋 を
  付け直しても、その 🙋 を無視して worker を起こさない。外れて見える前の 🙋 は一覧の読み直しの遅れなので、覚えを残す。

モニターの「**AI に任せる**」（`POST /delegate`）も同じ流れで 🙋 を外す（覚え方も同じ）。新しい状態や遷移は無く、
人間の H の操作（🙋 を外す。まだ分解していない EPIC は Backlog → Sprint Backlog）を daemon が代わりに行うだけ。
外しても `phaseForItem` が null になる item（トラッカー・人間がする作業など）は受けない（`planDelegate`）。
まだ分解していない EPIC（#5 の Kind=EPIC）は、🙋 が無くても受ける。モニターで質問に答えると 🙋 は外れるが、
Status は Backlog のまま残るため（🙋 を条件にすると、作業机の「分解を始めてもらう」が断られて出口が塞がる）。
**設計がまだの EPIC**（本文に `合意:` の行が無い）と、まだ始まっていないその子は、モニターからは始めない（`undesigned`。板の `designBlock` と、押したときの本文・
`epic-design-gate.js`）。出口は、合意の行を書くことと、人間が GitHub で Status や 🙋 を動かすこと（`phaseForItem` は変えていない）。
Backlog の Issue（#5 の Kind=EPIC・Task 以外）も、モニターの「AI に始めてもらう」で Sprint Backlog へ動かせる（`planDelegate` の
`start`）。triage が「いまは進めない」と置いたもの（🙋 なし）はそのまま受け、🙋 の付いたもの（人間がする作業）は、人間が
モニターで確かめたとき（body の `confirmHumanWork: true`）だけ受ける（ほかは 409 `human-work`）。動かした先は #7。
作業机に出す「任せる」系の操作（`act: 'delegate'`）は、必ず `planDelegate` が受けるものだけにする
（`test/human-action.test.js` が Status × AI Status × Kind × 🙋 × 🧭 を並べて確かめる）。

### モニターで話して作った Issue の入口（#6134）

人間が「新しいアイデアを話す」の窓で、公開される文を確かめて押したときだけ、daemon が Bot の名前で作る（付けるものの表は [`talk.md`](talk.md) の「GitHub に作る」）。
EPIC は Backlog + 🙋 + 段階 `✏️ 設計の順番を決める`（人間が設計を合意するまで始めない）、小さなタスクは Sprint Backlog・Kind=Issue・Size=small（triage を通さず implement から）。
頼みを分けて作ったもので「1 つめのあとで」とあれば、本文に `autopilot-after: #<1 つめ>` が入り、ふだんの順番待ちと同じに待つ（1 つめを先に作ったときだけ）。案を待っているあいだは、何も作らない。

### follow-up の Issue の入口（#3785）

review・address-review などの worker が作った follow-up の Issue は、結果の `followUps` を受けて daemon が
Project に入れる（`applyFollowUpEnroll`）。新しい状態は無く、次の既存の状態のどれかで入る:

| follow-up の `mode` | 入る状態 | 出口 |
|---|---|---|
| `autopilot`（既定） | Sprint Backlog / — / 🙋 なし（Kind=Issue） | #7（`autopilot-after: #<親>` があれば親の完了まで待つ） |
| `ask`（仕様・方針の選択・モックアップが要る） | Sprint Backlog / — / 🙋 あり + 質問 | #8（モニターで答えると 🙋 が外れて #7） |
| `human-task`（人間しかできない作業） | Backlog / — / 🙋 あり | #5（人間が済ませて閉じる・「AI に始めてもらう」） |
| `epic`（「<EPIC> のフォローアップ」の EPIC・#3905） | Backlog / EPIC Decomposed / 🙋 あり（Kind=EPIC・列「段階」「EPIC なに待ち」つき） | #16d（いつ始めるかは人間が決める） |
| `deferred`（後続の EPIC の子） | Icebox / — / 🙋 なし（Kind=Issue） | #20（後続の EPIC を始めるときに、進めるものを Sprint Backlog へ動かす） |

**分解の途中の triage**: decompose の worker は子を担当つきで作るので、daemon が Status を書く前の短いあいだに、
子が New Item と見られて triage が走ることがある。そのとき分解の側は Status を書かず、triage の結果が残る。
親が In Progress の EPIC なら、triage が Backlog を返しても daemon が Sprint Backlog にする（`startEpicChildIntents`）。
develop 宛ての `🧱 infra` の子は EPIC の流れに入らず、Backlog・🙋 なしのまま止まって、待っている兄弟も始まらなかったため。
始めていない・止めた EPIC（Backlog など）の子は、いままでどおり Backlog に置く。

## 状態遷移表

「出口」列が空の状態は存在してはならない（テストが担保）。

| # | 状態（Status / AI Status / HITL） | 意味 | 出口トリガー | 遷移先 |
|---|---|---|---|---|
| 1 | New Item / — / なし | 起票直後 | **A: triage** | Backlog（+提案で Discussing/HITL、質問で HITL）。**親が In Progress の EPIC なら Sprint Backlog**（#7。下の「分解の途中の triage」） |
| 2 | In Progress / Triaging / **あり** | triage の質問・Icebox 提案待ち（Status は動かさない） | H: 解除 → **A: triage 再実行** / H: Status 移動 | 再トリアージ / 人間の決定 |
| 3 | New Item・Backlog / **Discussing** / あり | 方針提案への返信待ち | H: 解除 → **A: discuss** | #4 |
| 4 | New Item・Backlog / **Discussing** / なし(解除済み) | 人間が返信済み | **A: discuss** | 承認→ Sprint Backlog（implement へ直接ハンドオフ）/ 継続→ #3 / 見送り提案→ #3（Status は動かさない） |
| 5 | Backlog / —（Discussing 以外） / 任意 | やると決めた（キュー前） | H: Status → Sprint Backlog（Kind=EPIC は、合意の行があればモニターの「分解を始めてもらう」でも。Kind=Issue はモニターの「AI に始めてもらう」でも。どちらも 🙋 の有無は問わないが、🙋 付きの Issue（人間の作業）は人間の確かめ `confirmHumanWork` が要る） | #6/#7 |
| 6 | Sprint Backlog / — / なし（Kind=EPIC・tracking 無し） | 分解待ち EPIC | **A: decompose** | In Progress + Decomposing + HITL（#6b）/ 分解済みなら In Progress + EPIC Decomposed + 🧭 tracking |
| 6b | In Progress / **Decomposing** / **あり** | decompose の分解案提示・承認待ち（Status は動かさない） | H: 解除 → **A: decompose 再実行**（分解案コメントの有無で phase A/B を自動判定） | sub-issue 作成 → #16 / #6 |
| 6c | #1・#3〜#6b・#20 の Icebox・分解の区切り（In Progress / Awaiting Continuation）・分解の前か途中で止まった #14・#14c（Blocked で、AI Status が空・Triaging・Understanding・Discussing・Decomposing・Awaiting Continuation）のうち、**子が先に付いている** Kind=EPIC（🧭 なし） | 分解の前に作った Issue が、もう子になっている（#5553） | 子の無いときと同じ。daemon は `🧭 tracking` を付けない（`epicUnsplit`。付けると #21 に入り、分解が始まらない） | 子の無いときと同じ。decompose は先にある子を残し、同じ中身の子を作らない |
| 7 | Sprint Backlog / — / なし（leaf） | 実装キュー | **A: implement**（`autopilot-after:` 未完了依存があれば待ち） | In Progress + Self-Reviewing → #9 |
| 8 | Sprint Backlog / — / **あり** | 人間が明示的に一時停止 | H: ラベル解除 | #7 |
| 9 | In Progress / Self-Reviewing / なし | implement 完了直後 | **A: review**（自動） | Review + HITL（#12）/ 画面が変わる小さな PR なら #12a |
| 10 | In Progress / Implementing 等 / 任意（run あり） | worker 実行中 | run 完了（結果ファイル）/ H: `POST /stop`（人間が止める・#3500） | 結果の nextStatus へ（実作業系フェーズが nextStatus / nextAiStatus なしの hitl で終えたら **Blocked + HITL**（#14）。In Progress のままだと #11 の stalled 復帰が人間の返事を待たず起動し直すため・#1310）。`POST /stop` は restart せずに **Blocked + HITL**（#14・#3500） |
| 11 | In Progress / 実作業系 AI Status / **任意**（run なし） | worker 消失（異常終了・daemon 再起動・Blocked マーキング失敗の残渣 #972） | **D: stalled 復帰**（毎 tick・worker 不在なら対応フェーズへ再 dispatch。🙋 HITL 残渣も含む・#995。`autopilot-after` が解けていなければ ⏳ で待ち、人間が `POST /stop` で止めた Issue は除く・#3500）。非 HITL でなお動かない深いケースは **D: stuck 検知**（run の上限 + 5 分。既定 65 分）| 対応フェーズへ再開（Implementing/Creating PR→implement, Self-Reviewing→review, Addressing Comments→address-review, Running DoD→verify, Understanding→understand）/ deeper fallback は Blocked + HITL（#14） |
| 12a | DoD / **Running DoD** / なし | 「人間が先に見る」「AI が確かめる」小さな PR（`screen-sort.js`・#6118）の、画面を撮る前。review / address-review の done を daemon が置きかえて入れる（`planShot`）。#12 から、見る点に関わる版が来たときにも入る。全部［よい］のあとと「AI が確かめる」は、関わらない版でも入る（`watchScreens`・#6119〜#6121）。人間が画面の確認に替えたときにも入る（`switchOnce`・#6121） | **A: verify**（前と、あとの画面を撮る） | DoD + HITL・AI Status 空（#12）。いまの版をもう撮ってあれば、ここを通らず #12。撮れなかったものも訳を付けて #12 へ |
| 12 | Review・DoD / 任意 / **あり** | 人間レビュー / headful 検証待ち | H: merge → **D: merge-progression** / H: 解除（小さな PR の［気になる］・［まだ出さない］は daemon が代わりに外す）→ **A: address-review**（コメント・レビュー送信だけでは動かない）/ 画面を撮った小さな PR の CI の失敗・コンフリクトは、この状態のまま **D: resolve-conflict**（`startFix`・#6120） | Close / #13 / 直して版が変われば #12a |
| 13 | Review・DoD / 任意（DoD では Running DoD 以外） / なし(解除済み) | 差し戻し済み | **A: address-review** | 未対応の Request changes で指定された分に対応後 Review + HITL（#12）/ 未対応の Request changes が無ければ何もせず #12 |
| 14 | Blocked / 任意 / **あり** | run 失敗・stall・実作業系フェーズの判断待ち（hitl）の人間対処待ち | H: 解除 → **A: address-review（PR あり）/ triage（PR なし）** / H: モニターの「答えて先へ進める」「AI に任せる」で解除（`monitorReleased`）し、AI Status が実作業系（Implementing など）→ **A: 元のフェーズ**（#11 の表と同じ写像・`blockedResumePhase`・#3596）/ H: Status 移動 / H: merge → **D: merge-progression**（#17） | 再開・再ルート / Close。実作業系 AI Status（Understanding を除く）の Blocked から戻った triage は、Status を Backlog へ下げず Sprint Backlog に留める（人間が置いた Sprint Backlog を AI が下げない・`keepSprintBacklogIntents`・#3596） |
| 14b | Blocked / 任意 / 任意（🧭 トラッカー） | 分解済みの EPIC が止まった（リリース確認の失敗・区切りの上限 など） | 🙋 を外すだけでは動かない。H: Status を In Progress に戻して 🙋 を外す（AI Status が Release Check・EPIC Decomposed と、子が全部済んだ Awaiting Continuation のどれでもなければ、EPIC Decomposed にする。子が 0 件なら Sprint Backlog にして 🧭 と 🙋 を外す）。この手順は、モニターの行と、止まったときのコメントの両方に出る（`restartSteps`）。🙋 だけを外しても、モニターは人間の番のまま出す（`epicHalted`） | #16 / #16b / #22b |
| 14c | Blocked / **Decomposing・Awaiting Continuation** / 任意（Kind=EPIC・🧭 なし） | 分解の途中で失敗・区切りの上限で止まった | H: 🙋 を外す → **A: decompose**（子と PR の有無によらない。triage に回さない・`epicCut`）。手順は、モニターの行と止まったときのコメントの両方に出る（`restartSteps`） | #6 と同じ（もうある子は残す） |
| 15 | Blocked / 任意 / なし | ラベルだけ外された Blocked | **A: address-review / triage**（#14 と同じ。モニターでの解除なら元のフェーズ） | 再開・再ルート |
| 16 | In Progress / EPIC Decomposed / —（トラッカー） | 子の実装を追跡 | **D: リリース確認に入れる**（子が全部済んだ、または残りがリリース後の作業（`🚀 after-release` か、親を `autopilot-after:` で待つ子）だけ。`releaseCheckReady` → AI Status=Release Check。🙋 の有無は問わず、付いていれば daemon が外す（AI の回は autopilot が確かめる・`releaseHitl`）→ #16b。外せなかったときは #16c）→ #16b / #16c / H: 子完了後に close（統合 PR の `Closes #epic` 等）→ **D: closed-reconcile** / H: topic → develop の PR を GitHub でマージ → D: 「EPIC を閉じる」を出す → H: 押す（`POST /release-check/close`・#2544）→ Close / H: Done へ移動（HITL 運用） （🙋 を外しても動かない。topic → develop の PR に書かれたレビューは #16b で受ける）| #16b / #16c / Close / Done |
| 16b | In Progress / **Release Check** / なし（🧭 トラッカー） | リリース確認の段（#2430） | **A: release-check**（観点をまとめるか結果を受けるかは、トラッカーの目印付きコメントと、topic → develop の PR の人間のまだ受けていないレビュー・コメントから決める・`releaseCheckMode` / `selectPrFeedback`） | AI の回（`isAiReleaseRound`。AI の結果の NG が 0 になるまで・上限 4 回。`aiReleaseEndRound`・#3911）: 観点をまとめた → #16b（🙋 なし。次の run が `verify` で AI が確かめ、続けて結果を受ける）/ AI が確かめて全部 OK → AI の回はそこで終わり、次の round（人間の回）の観点をまとめる → #16c / プレビューが無い → #16c（`hitlKind: environment`）/ 人間の回（AI の回が終わった次の round から）: 観点をまとめた → #16c / 全部 OK → #16c（develop へのマージは人間）/ NG・PR のレビューから sub-issue を作った → In Progress + EPIC Decomposed（#16。作った子が全部済むと次の round の #16b）。AI の回からのやり直し（#3944）: 人間の回の #16c で、モニターの「AI の回からやり直す」か `bin/release-ai-redo` → daemon がトラッカーに `<!-- autopilot-release-ai-redo from=N -->` を書いて 🙋 を外す → #16b（round N から AI の回。判定は目印より後の結果だけ・`aiReleaseStartRound`）。確かめ直し（#6078）: 人間の回の #16c のあいだに、観点に関わる所が変わった → daemon がトラッカーに `<!-- autopilot-release-recheck … -->` を書いて 🙋 を外す → #16b（`recheck`。round は同じ。関わる観点だけを確かめて撮り直し、`autopilot-release-rechecked` を書く → #16c / 直しの sub-issue を作った → #16）。まだ出さない（#6080）: 全部 OK の #16c で、人間が確認の画面に理由を書く → daemon が `<!-- autopilot-release-notyet … -->` を書いて 🙋 を外す → #16b（`plan`。代わりの案を `autopilot-release-plan` に書く → #16c / 理由に沿って直しの sub-issue を作った → #16 / 始まる前に人間が渡すのを取り消した → #16c）。マージを待つあいだに版が変わり、関わる観点がある → daemon が `<!-- autopilot-release-reopen … -->` を書いて 🙋 を外す → #16b（`collect`。次の round の観点をまとめる → #16c） |
| 16c | In Progress / **Release Check** / **あり**（🧭 トラッカー） | 人間がプレビューで確かめる | H: 🙋 を外す（トラッカーの 🙋 だけ。topic → develop の PR にレビューを書いてから外してもよい。モニターの「確認の結果を書く」は結果のコメントを書いてから外す。観点のコメントがまだ無ければ、ダイアログの「AI に観点をまとめてもらう」で外す）→ **A: release-check** / H: 全部 OK のあと、確認の画面の「認める」か、作業机の「GitHub で Approve してマージする」（`POST /release-check/merge-check`。自動で確かめ、押す直前にも確かめる。Bot はマージしない・#2544・#3259・#6080。develop は人間の Approve が必須）→ 通れば PR を開き、H: GitHub で Approve して topic → develop の PR をマージ → **D: EPIC を終わらせる**（`applyReleaseMergedEpics`。Status=Close・AI Status 空・🙋 を外して Issue を閉じる）→ Close/ H: close → **D: closed-reconcile** | #16b / Close |
| 16d | **Backlog** / EPIC Decomposed など / 任意（🧭 トラッカー） | 分解済みで、まだ始めていない・止めた EPIC（フォローアップの EPIC はここに入る） | H: 分け方を合意して、進める子を Sprint Backlog に、EPIC を **In Progress** に動かす（autopilot は Backlog の 🧭 を動かさない。Sprint Backlog に置いても、🙋 を外しても何も始まらない）/ H: 閉じる | #16 / Close |
| 17 | PR 後の非終端（leaf・Status が In Progress / Blocked / Review / DoD）/ 任意 / 任意 | — | H: PR merge → **D: merge-progression**（🙋 の有無を問わない。🙋 は face sync が両面から外す） | Close（GitHub issue も close。**`🧱 infra` の Issue は閉じない**: prod デプロイ成功で `Deploy Infra` workflow が閉じる・`shouldCloseIssueOnMerge`） |
| 18 | 任意の非終端 | — | H: Issue close → **D: closed-reconcile**。GitHub で閉じた Issue は、拾う判定（`selectActionable`・stalled 復帰）の前に外す（`excludeClosedItems`）。フェーズが Issue を閉じて done で終えたときは、daemon が GitHub の状態を見て Status=Close・AI Status 空にする（`closedRunIntents`。`nextStatus` が空でも New Item に戻らない） | Close |
| 19 | In Progress / —（AI Status 空） / 任意 | 人間が手動で置いた作業中 | H: Status 移動（autopilot は所有しない） | 人間の決定 |
| 20 | Icebox / Close / Done | 終端・保留 | H: Status 移動（再開は人間のみ。例外は下の確かめ直し）。モニターの答えの「Icebox に置き、N 日後に確かめ直す」（#4299）でも、ここに来て日が本文に書かれる。Icebox（と Backlog）で本文に `autopilot-recheck:` の日がある Issue は、その日が来たら **D: 確かめ直し**（組みこみのタスク `recheck`・#4287）: 進められる → Sprint Backlog（#7。もとから 🙋 が付いていれば #8）。ただし Issue に開いた PR があれば（review・verify などの質問から置いたもの）Blocked・AI Status 空へ（#15 → address-review が PR の続きを受ける。implement から始めて PR を作り直さない・#4313。もとから 🙋 が付いていれば PR にも 🙋 を付けて #14）/ まだ → 次の日の目印を書いて Icebox のまま / 確かめられない → 🙋 を付けて Backlog へ（Icebox の 🙋 はモニターの人間待ちに出ないため。#5。開いた PR があれば Backlog ではなく Blocked へ移し、PR にも 🙋 を付ける（#14。Blocked の解除は片面の 🙋 が無いだけで開くため）。Backlog はそのまま。人間が本文の日を書きかえるか Status を動かす）。PR の有無は、Status を動かしうる結果のときだけ確かめる Issue ごとに `findPrForIssue` で読み（`recheckNeedsPr`）、読めなければ書かずに次の回へ回す。🙋 はいつも Status より先に付ける。Close / Done で GitHub でも閉じてから 7 日たった項目は、**D: 自動のアーカイブ**（`selectArchivableItems`・状態は変えず Project の一覧から外すだけ。人間が戻した項目は 30 日は外さない） | — |
| 21 | 🧭 tracking ラベル付き（全状態） | トラッカー | #16〜#18・#22b のみ（フェーズは #16b / #22b の release-check だけ） | — |
| 22 | In Progress / **Awaiting Continuation** / **あり** | 協調的チェックポイント（EPIC #906）: soft-limit で worker が安全に中断し継続待ち | H: 解除 → **A: 元フェーズへ再 dispatch**（continuation ファイルの marker から復元。不明なら implement、Kind=EPIC なら decompose） | #10 の元フェーズへ戻る（実行中の run の扱いは #10 と同じ） |
| 22b | In Progress / **Awaiting Continuation** / 任意（🧭 トラッカー） | リリース確認の区切り（#4353・#4446）: release-check の worker が soft-limit で止まった | 🙋 なし（daemon は区切りの結果で 🙋 を付けない・`resolveRunOutcome`）→ **A: release-check を続きから**（トラッカーの段は release-check だけなので、続きのファイルの phase によらない。読めないときも、分解の前の古い phase のときも release-check で、implement には倒さない・#4446）/ 🙋 あり → H: 外す（モニターの「続きを始めてもらう」も受ける・`planDelegate`）→ A: release-check。続けて区切った回数が上限を超えると、Blocked にせず（トラッカーの Blocked は 🙋 を外しても再開しない）**D: 🙋 を付けて止める**（Awaiting Continuation のまま。`checkpointEscalationAction`・#4451）→ この行の 🙋 ありへ | #16b / #16c / #16（release-check の結果どおり）/ #22b（🙋 あり） |
| 23 | Review / — / なし（Issue と PR のどちらかの 🙋 が外れている。PR の base が `topic/...`・EPIC の流れ） | review の Must が 0。topic への自動マージ待ち | **D: 自動マージ**（`applyEpicAutoMerge`。CI 通過（チェックが 0 件なら Actions が起動していないとみなし、マージせずに待つ）・コンフリクト無し・まだ対応していない Request changes 無しでマージ → #17 で Close + Issue を閉じる）。コンフリクトは resolve-conflict（worktree が汚れて追従できなければ Blocked + 🙋・#14・#3841）、CI 失敗・Request changes は #24 へ | Close / #24 / #14 |
| 24 | In Progress / **Addressing Comments** / なし | EPIC の流れの Must の直し（review が Must を残した・CI 失敗） | **A: address-review**（自動の直し）。worker 不在なら #11 の stalled 復帰も同じ | In Progress + Self-Reviewing（#9 → review）/ 3 回直しても Must が残れば Blocked + 🙋（#14・EPIC の決定待ちに載る） |
| 24b | Review / DoD / In Progress + Running DoD（run なし。EPIC の子は 🙋 なしだけ、小さなタスクは 🙋 ありか Running DoD だけ。🙋 の外れた小さなタスクは #13 の差し戻しなので引き戻さず、address-review が頼みも直す） | 人間がモニターの作業の所で頼み、直すのを待っている（#6274・`talk.md`） | **D: 引き戻し**（`applyTalkFixes`。🙋 → AI Status → Status の順に書く。🙋 を外せなければ何も変えず、次の巡回でやり直す。そのあとで失敗したら、小さなタスクは #13 の差し戻しの形になり、address-review が頼みも直す。自動マージ・着手より先）→ A: review が頼みを直してからレビューする | In Progress + Self-Reviewing（#9） |
| 24c | 合意ずみの EPIC と、その下の子（全状態。Done・Close と、topic → develop の PR がもうマージされて［EPIC を閉じる］を待つ EPIC〔`epicCloseOffer`〕は除く） | 人間がモニターで［設計に戻す］を押した（#6276・`talk.md` の「合意を変える頼み」）。止めた記録（`returns/<EPIC>.json`）が正で、子の Status・AI Status・🙋 は変えない。EPIC だけを Backlog・🙋・段階「✏️ 設計の順番を決める」にする。EPIC の AI Status は、分けた EPIC なら `EPIC Decomposed`（合意しなおしたあと、子が全部済むと #16 から確認に入れる）、分ける前なら空 | H: ［続きから動かす］（設計の相談が始まるまで）/ H: 合意しなおす（本文の `合意:` の行）→ **D: 止めを外す**（`settleReagreed`）/ H: EPIC を閉じる → **D: 止めを外す**。止まっているあいだは A（フェーズ）・自動マージ・引き戻しを起こさない（`isReturned`） | 子は止めたときの行に戻る。取り消しなら EPIC も元の行 |
| 24d | 小さなタスク（済みのほかの全状態） | 人間がモニターで［EPIC にする］を押した（#6277・`talk.md` の「小さなタスクのストーリーを変える頼み」）。#24c と同じ記録（`from: 'small'`）で止め、同じ Issue を Kind=EPIC・Size 空・Backlog・AI Status 空（フォローアップがあれば `EPIC Decomposed`。巡回が 🧭 を付ける）・🙋・段階「✏️ 設計の順番を決める」にする。列は、止めた worker が終わりきってから書く | H: ［続きから動かす］（設計の相談が始まるまで）/ H: 設計して合意する → **D: 止めを外す** → A: 分解（#1 と同じ）/ H: Issue を閉じる・残した PR をマージする → **D: 止めを外す** | 取り消しなら、Kind・Size・Status・AI Status・🙋 が前の値に戻り、🧭 が外れ、元の行 |
| 25 | **Kind=Task**（全状態・🧭 の有無も問わない） | タスクの Issue（一度きり・定期の仕事。PR を作らない） | H: Issue close → **D: closed-reconcile**（#18）/ H: Status・Kind を変える（Kind を Issue / EPIC に直せば、その Status の行に戻る。Icebox に置けば止まる）/ 担当の Issue（人間の名義のものだけ） → **D: 聞く・実行する**（`selectTaskIssueItems` → `taskStepPlan`・#4644。下の「タスクの実行」）。A（フェーズ）と、ほかの D は無い | Close（一度きりが済んだ）/ Status はそのまま（定期・返事を待つ）/ Blocked + 🙋（人間の名義でない）/ 人間の決定 |
| 26 | **ラベル `🖥 ホストで続ける` 付き**（全状態） | 外の人の文に当たって止めた Issue。ホストの AI と人間が続ける（[`outside-text.md`](./outside-text.md)） | H: Issue close → **D: closed-reconcile**（#18）/ H: PR merge → **D: merge-progression**（#17）/ H: ラベルを外す（その Status の行に戻る）。🙋 を外しても拾わない | 人間の決定 |

### Kind=Task（#25）

Kind=Task の Issue は、Status・AI Status・🙋・🧭 がどの組み合わせでも `phaseForItem` が null を返す。フェーズを通らずに
worker を起こす・Project のフィールドを書く経路も外す（判定は `isTaskItem`）:

- stalled 復帰（#11）・stuck 検知（→ Blocked）・merge-progression（#17）・自動マージ（#23）・リリース確認（#16〜#16c）・
  確かめ直し（#20）・モニターの「AI に任せる」（409 `task`）・`POST /inject`（409）。
- 表のほかの行は、Kind=Task でない item のもの。Kind が空の item は、これまでどおり Kind=Issue と同じに動く。
- daemon は、予定・ゴーサイン・結果のどれでも Project のフィールドを変えない（正は本文・Bot の目印・🙋）。書くのは、人間の名義でない
  Issue を Blocked にするとき、Issue が閉じたあとに Status を Close にそろえるとき（#18）、人間がモニターで
  コンフリクトの解消・優先度の ▲▼ を押したときだけ。モニターの答え・🙋 を外す操作は断る（Bot の名義で外れるため）。
- 人間が手で流す CLI（`autopilot <phase> <issue>`）は Kind を見ないので、Kind=Task の Issue には使わない。
- 🙋 付きの Kind=Task は、モニターの作業机に札「返事」（始めてよいか）/「答える」（案・質問）/「確かめる」（始められない）の行で出る（`humanWaitReason` は `hand`）。ゴーサインは、書きこみの権限がある人間が
  GitHub で 🙋 を外すこと。先の Issue やリリースを待つもの（⏳・`🚀 after-release`）は、ほかと同じく依存待ち。

#### タスクの実行（#4644）

daemon の tick が、担当の Kind=Task（終端と Icebox を除く。ほかの Status は区別しない）を 1 つずつ見る。
状態は、Bot の最後の目印（`<!-- autopilot-task … state=… -->`）と 🙋 から `taskStepPlan` が決める。

| 最後の目印 | 🙋 | すること | 次の目印 |
|---|---|---|---|
| 無い・本文が変わった | 任意 | **予定を待たずにすぐ** 🙋 を付けて聞く（実行はしない） | `waiting` |
| `waiting`（本文が同じ） | あり | 人間を待つ | — |
| `done`・`failed`（本文が同じ） | あり | 人間が止めている・失敗で止まっている（`paused`）。動かさない | — |
| `waiting`・`done`・`failed`（本文が同じ） | なし | 予定が来たら、目印を書きかえてから worker を起こす。来ていなければ何もしない | `running` |
| `running`（この daemon の worker が動いている） | — | 終わったら結果を書く | `done` / `asked` / `failed` |
| `running`（worker がいない = 途中で落ちた） | 任意 | **もう一度は動かさない**。失敗として書く | `failed` |
| `asked` | あり | 人間の答えを待つ（次の予定が来ても重ねない） | — |
| `asked` | なし | 同じ回の続きを行う（本文が変わっていれば、先に聞き直す） | `running` / `waiting` |
| `asked`（ホストへの頼み・#4645） | なし。`RESULT.md` も、代わりの答えも無い | worker を起こさずに 🙋 を付け直して待つ（`hostHandoffStep` の `missing`） | — |

- **始める直前に、最後に 🙋 を外した人を毎回見る**（`hitlReleasePlan`）。書きこみの権限がある人間でなければ始めず、🙋 を付け直して聞き直す
  （`asked` のときは説明だけを書いて `asked` のまま）。確かめられなければ見送る。
- 一度きりは `done` で Issue を閉じる（`autopilot-task-last:` があれば、人間が済ませたときに閉じる）。定期は開いたまま次の予定を待つ。`failed` は、どちらも 🙋 で止める。
- **最後に人間かホストがすること**（`autopilot-task-last:`）は、この表の状態を増やさない。`done` の結果のコメントに別の目印を足すだけで、🙋 も次の予定も動かさない。
- 書く順は「🙋 → `waiting`」「`running` → worker の起動」。途中で落ちても、人間を待たずに動く・二重に動くことが無い。
- `⏳`（`autopilot-after`）・`🚀 after-release` のあいだは聞かない。予定の形が誤っていれば、誤りを 1 度だけ書いて 🙋。

**組みこみのタスク**（`autopilot-task-builtin:`・#4646）も同じ表で動き、worker の代わりに決まったコードを daemon の中で動かして、結果のコメント 1 つを書きかえる。違いは次の 2 つ:

- `failed` の次の予定は 1 時間後（cron の次の予定のほうが早ければそちら・`nextRunAfterResult`）。🙋 は付けない。
- `running` の目印は書かない。どれも何度動かしても同じ結果になるので、途中で落ちたら同じ回を動かしなおす。

## 設計の段と番（モニターから頼む設計・#6126）

作業机の［設計を頼む］で始まる設計は、Status / AI Status とは**別の記録**で動く。GitHub の Project の選択肢は増やさない。
移り方は `design.js` の `designStep` の 1 か所だけが決める。記録は EPIC ごとに `tmp/autopilot-state/design/<EPIC>.json`（git に入らない）。

段は `story`（ストーリー）→ `criteria`（見本と基準）→ `verify`（検証）→ `handoff`（autopilot に渡す）。番は `ai` / `human` / `done`（渡した）。
AI が案を作るのは `story` と `criteria`（`design.js` の `DRAFT_KEYS`）。`verify` は案を作らず、下の「検証の区切り」で進む。合格すると、聞かずに `handoff` に進み、下の「渡す段の区切り」で GitHub に書いて `done` になる。

| 起きること | AI の番（待っている） | AI の番（動いている） | 人間の番（案がある） | 人間の番（止まった） |
|---|---|---|---|---|
| 頼む（`ask`。休んでいる設計は下の「休んでいる設計」、ほかの相談中は「相談は 1 つずつ」） | 断る | 断る（120 分動いていなければ、前の worker を止めて、次の回を始める） | 断る | 同じ段の次の回を始める。答えは残る |
| 始める（`start`） | 動いているになる | 断る | 断る | 断る |
| AI の結果（`result`） | 捨てる | 回と段が合い、案の形がよければ人間の番。前の決めが欠けるなど形が悪ければ、理由を添えて次の回（3 回続いたら止まる）。回か段が違えば捨てる | 捨てる | 捨てる |
| 検証の 1 区切り（`work`） | 捨てる | 回と区切りが合い、形がよければ次の区切り（変わる所・質問があれば人間の番）。悪ければ `result` と同じ。流す区切り（`run`）の結果は、worker からは受け取らない | 捨てる | 捨てる |
| 流した結果（`ran`。daemon だけ） | 捨てる | 合格なら `handoff` へ。合格しなければ `fix`、3 回続けば人間の番（下の表） | 捨てる | 捨てる |
| 渡す前の確かめ（`checked`） | 捨てる | 回と区切りが合い、形がよければ `write` へ。公開しないことに当たりそうな言葉・食い違いがあれば人間の番。悪ければ `result` と同じ | 捨てる | 捨てる |
| 本文を書き始める（`sending`）・書いた結果（`wrote`）。daemon だけ | 捨てる | 書いていれば受ける。書けたら `done`（下の表） | 捨てる | 自動の書き直しの途中なら受ける。ほかは捨てる |
| 動いている印（`beat`） | 捨てる | `aiAt` を進める（worker の画面が動いているあいだ、1 分ごと） | 捨てる | 捨てる |
| AI の失敗（`fail`） | 次の回（外の人の文があるときは、すぐ止まる） | 次の回。3 回続いたら止まる | 捨てる | 捨てる |
| 書きかけ（`save`） | 前の回のページからなら、捨てずに次のページへ移す。それ以外は断る | 同じ | 番号（`rev`）を 1 つ進めて残す。前の回のページからのものも、いまのページへ移す | 前の回のページからなら残す |
| 答え（`answer`） | 断る（もう送ってある: `sent`・ページが新しくなった: `moved`） | 同じ | 見ていた答えが記録と違えば断る（`changed`）。足りなければ断る（`lacks`）。受けたら次の回へ: 「違う」・「どれでもない」があるか、言葉だけで「もう一度」を選べば**同じ段**、ほかは**次の段**（検証の段のページは、下の表） | 断る |
| daemon の起動（`restart`） | そのまま | 前の回を捨て、同じ段・同じ区切りを次の回で始める（失敗に数えない） | そのまま | そのまま |
| 長く動いていない（`stall`。daemon の巡回） | 捨てる | 120 分動いていなければ、止まった回数（`stalls`）を 1 つ増やす。同じ止まりは 1 回だけ。番は変えないので、［もう一度頼む］の前に届いた結果は受ける | 捨てる | 捨てる |
| GitHub から EPIC を読めない（`unread`。daemon だけ） | 読めなかった時刻（`unread`）を残す。番・回・失敗の数は変えない（下の「[GitHub から読めないあいだ](#github-から読めないあいだ6216)」） | 捨てる | 捨てる | 捨てる |
| 読めるようになったが、AI の枠が無い（`readable`。daemon だけ） | `unread` を消す。ほかは変えない | 捨てる | 捨てる | 捨てる |
| 前の答えまで戻す（`back`） | 選んだ答えと、そのあとの答えを取り消し、そのときの段・ページ・検証の途中に戻して人間の番 | 同じ。回を進めて worker を止め、途中の結果は捨てる | 同じ。まだ送っていない言葉は、取り消した答えと一緒に残す | 同じ |
| ホストの結果・断りが戻る（`hostBack`）・頼みの取り下げ（`hostWithdraw`）・指示書ができた（`hostIssued`） | 頼みの様子だけを変える（番・回・書きかけは変えない）。休んでいるあいだも受ける。待っていない頼みなら断る | 同じ。作業は止めない | 同じ | 同じ |
| ホストで続ける（`hostContinue`） | 断る | 3 回続けて止まっていれば、回を進めて worker を止め、頼みだけのページを人間の番に出す | 断る | 3 回続けて止まっていれば同じ |
| やめる（`quit`） | 休ませる（`rest`） | 同じ。回を進めて worker を止める | 休ませる。案と書きかけは残る | 休ませる |
| EPIC が閉じる（`closed`） | 休ませて、知らせる | 同じ。回を進めて worker を止める | 休ませて、知らせる | 同じ |
| `合意:` の行が書かれる（`close`） | 記録を消す | 記録を消し、worker を止める。あとから届いた結果は捨てる | 記録を消す | 記録を消す |

### 戻す・やめる・あとで で、何が残るか

| いまの段 | ［ここまで戻す］ | ［設計をやめる］・［あとで］・閉じる |
|---|---|---|
| ストーリー・見本と基準 | 選んだ答えから後ろが取り消し。前の答えは残る。ページは、そのとき送った「違う」・言葉・選んだ答えの入った形 | 答え・案・書きかけは全部残る。AI の作業の途中は捨てる |
| 検証 | 同じ。検証の途中（記録の `verify`）と置き場のファイルも、答えを送ったときの写し（答えの `was`・`<EPIC>-verify/at-<回>/`）に戻す。検証より前の答えまで戻すと、検証は無かったことになる | 同じ。検証で書いたファイルも残り、同じ区切りから続ける |
| 渡す（確かめ・言葉の相談） | 同じ | 同じ |
| 渡す（GitHub に書いている・本文を書き始めた）・渡したあと | 断る。GitHub に書いたものは、戻しても消えないため | 断る（閉じたときだけ、書くのを止める）。止めたいときは GitHub で EPIC を閉じる |

- 取り消した答えは記録の `undone` に移し、印を付けて見せるだけにする。AI に渡す材料・合意した内容（`agreedOf`）は `answers` だけを見るので、取り消したものは混ざらない。
- どの AI の結果かは、回の番号（`run`）と頼んだ時刻で見分ける。戻す・やめる・閉じる・［もう一度頼む］・起動し直し は、AI の番ならどれも回を進めるので、前の worker の案・失敗・動いている印・書いたファイルは、あとから届いても使われない。

### 休んでいる設計（やめた・閉じられた）

記録に `rest`（`why` は `quit` か `closed`）が付いているあいだは、設計中に数えず、AI も始めない。EPIC は設計の順番の並びに戻る。
頼む（`ask`）と続きから始まる。答える途中の案があれば、AI を待たずにそのページから。AI の番だったら、同じ段・同じ区切りの次の回から。

- 閉じられた EPIC は、開き直してから頼む。Status が `Close` のままなら `Backlog` に戻す（戻さないと、次の巡回でまた閉じたとみなす）。閉じたまま 30 日たつと記録を消す。
  それまでは、続きを頼めるよう、Project の自動のアーカイブから外す（アーカイブすると一覧に出ず、頼めなくなる）。［分かった］を押しても、たたんだ「閉じられた設計」から頼める。
- ［あとで］は、やめてから、作業机の「いまはやらない」に外す。2 つめのしくみは作らない。Icebox・Project の「段階」・`💤 later` は変えない。

### GitHub から読めないあいだ（#6216）

AI を始める前に、daemon は EPIC の書き手（`checkTrust`）と、渡す段では本文（`readForCheck`）を GitHub で読む。どちらかを読めないと、始めずに、記録に `unread` を残す。
読まない区切り（検証の `scenes`・`run`）では起きない。GitHub に**書けない**ときは、別の数え方（`RETRY_GAPS_MS`。下の「渡す段の区切り」）。

| `unread` の値 | 中身 |
|---|---|
| `since` | はじめて読めなかった時刻。画面に「GitHub からこの EPIC を読めません（23:40 から）」と出す。［もう一度頼む］を押しても変えない |
| `from` | 2 時間（`turnStaleMinutes`）を数えはじめる時刻。［もう一度頼む］を押すと、押した時刻から数え直す。試していない時間があれば、その分だけ後ろへずらす |
| `last` | 最後に試して、読めなかった時刻。2 時間は `from` からここまでで数える |

- 巡回ごとにもう一度読み、読めたら人間が押さなくても続く。**3 回の失敗にも、止まった回数（`stalls`）にも数えない**。
- 2 時間を過ぎると人間の番に出し、［もう一度頼む］を押せるようにする。記録の番（`turn`）は `ai` のままなので、そのあとも自動で読みに行く。試していないあいだ（一時停止中・ほかの設計が動いている・daemon が止まっていた）は、2 時間に数えない。
  前に試した時刻（数え直したあとは、頼んだ時刻）から、巡回の間隔の 2 倍（短くても 10 分。`unreadGapMs`）より長く空いて次も読めなかったら、越えた分を試していない時間とみなし、`from` を後ろへずらす。空いた 1 回につき、数えるのはこの長さまで。
- AI の枠が空いていなくても、印のある EPIC は読みに行く。読めたら、始めずに印だけを消し（`readable`）、文を「AI の手が空くと…」に戻す。
- 起動のすぐあとで、一覧（板）を読んでいる途中なら、渡す段でも印を付けない。
- 印が残るのは、AI が始まるのを待っているあいだだけ。始まる・戻す・やめる・閉じる のどれでも消える（`dropUnread`）。daemon を起動し直しても残る。
- 読めない EPIC は、同じ見回りの中で飛ばし、読めるほかの設計を先に始める。
- 板を読めずに巡回が失敗した回でも、頼まれた設計は試す（認証の失敗で自動の一時停止になったときは試さない）。

### 止まった回数（`stalls`）

2 時間動かないことと、3 回続けて案を作れずに止まったことを、1 回ずつ数える。AI の結果で先へ進むか、戻すと 0 になる。動いていたと分かったら（`beat`）、数えた分を取り消す。
daemon を起動し直しても残る。3 回続くと、［もう一度頼む］と並べて［ホストで続ける］を出す（下の「ホストに頼むこと」）。GitHub に書けない・GitHub から読めない失敗は数えない（自動でやり直すため）。

渡したあと（`done`）は、答えも書きかけも受け取らない。記録は EPIC が閉じるまで残す。受けるのは `close`・`closed` と、本文の `合意:` の行が消えた EPIC をもう一度頼む `ask`（新しい設計になる）だけ。

回の番号は、はじめて頼んだ時刻（秒）から始めて 1 つずつ増やす。閉じて頼み直しても前の設計の回と重ならないので、開いたままの前のページから、新しい案には答えられない。

答えには、人間が見ていたページ・回・押した 1 回の印（`key`）を一緒に残す。同じ印でもう一度届いたものは、受けたことにして 2 度数えない。
答えを受けた設計は、ほかの案作りより先に始める。人間を待たせていない検証は、その合間に進める（順は下の「[相談は 1 つずつ](#相談は-1-つずつ次の-epic-は案まで6141)」）。案を出し直したときの書きかけは、同じ番号の項目へ移し、番号が無くなった言葉は「ほかに伝えたいこと」に入れる。

### 相談は 1 つずつ・次の EPIC は案まで（#6141）

（判断は `design-ahead.js`）

**相談中**は、やめていない・渡していない設計のうち、ストーリーか見本と基準の段のもの（AI の番・止まったものも）と、検証・渡す段でページが出ているもの。
検証と渡す段が AI の番のあいだは相談中に数えないので、次の相談を始められる。🖥 ホストで続ける EPIC も数えない。相談中かは記録に持たず、いつも全部の記録から数える。

ほかが相談中のときに頼むと、記録に `ahead` が付き、**ストーリーの案まで**を作る。`ahead` のあいだは、答えも書きかけも受け取らず、ページも開かない。

| 頼む EPIC | ほかの相談が無い | ほかの相談中 |
|---|---|---|
| まだ頼んでいない・ストーリーの段でやめた | ふつうの設計 | `ahead` で始める。ほかに `ahead` があれば断る（作っている・できた・止まった のどれでも） |
| 見本と基準より先まで進んでやめた | 続きから | 断る（相談のあとで） |
| `ahead` で、案を作っている・待っている | `ahead` を外す。作業は止めない | 断る（もう頼んである） |
| `ahead` で、案ができた | `ahead` を外す。AI を待たずにページが出る | 断る（相談のあとで） |
| `ahead` で、止まった | `ahead` を外して、次の回を始める | `ahead` のまま、次の回を始める |

2 つの EPIC の段と番の組み合わせ。A が先の EPIC、B が次に頼んだ EPIC。

| A | B | 先に動く AI | 作業机・「次の 1 件」に出るもの |
|---|---|---|---|
| ストーリー・見本と基準で人間の番 | 案を作っている（`ahead`） | B | A だけ |
| 同じ | 案ができた（`ahead`） | なし | A だけ。B は並びに「ストーリーの案ができています」 |
| ストーリー・見本と基準で AI の番（答えが届いた） | 案を待っている（`ahead`） | A。B が動いていれば、その回が済みしだい | なし。B は並びに、何を待っているかを出す |
| 検証・渡す段で AI の番 | 案ができた（`ahead`） | A で決まったことを B がまだ知らなければ、B を直す → A。知っていれば A | B（［設計を頼む］）。直しているあいだは出さない |
| 検証・渡す段で AI の番 | ふつうの設計で AI の番 | B → A。A の区切りが動いていれば、それが済みしだい B | なし。待っているほうに、何を待っているかを出す |
| 検証・渡す段で AI の番 | ふつうの設計で人間の番 | A | B |
| 検証・渡す段から戻って人間の番 | 案ができた（`ahead`） | なし | A だけ |
| 検証・渡す段から戻って人間の番 | ふつうの設計で人間の番 | なし | A と B の両方。枠の上に 2 つあることを出し、どのページにも番号と題を出す |

- AI が動く順（`designNext`）: GitHub に書く・答えが届いたもの → 人間が待っているはじめの案 → 先に作っておく案（`ahead`） → 検証・渡す前の確かめ。案作りは 1 回で済むので、何回もかかる検証より先にする。
- **譲るのは区切りの境目だけ。** 動いている worker は止めない。検証の区切り（仕様書・場面・試作・流す・直す）は 1 つ済むごとにファイルと記録に残るので、あいだにほかの設計が入ってもやり直しにならない。
- 待っているあいだは `startedAt` が空なので、2 時間に数えない。
- **案が止まったとき**: 板には `designAhead` でなく、ふつうの設計と同じ `design` を載せる（もう一度頼む・やめる・ホストで続ける道を同じ枠に出す）。`ahead` は付いたまま（［ホストで続ける］を押したときは外れ、手順のページが相談中でも開く）。
- **断るとき（`slot`・`talk`・`later`）は、何も変えない。** 前の設計の記録を消す・Status を戻すのは、受けると決まってから。
- **案を直す（`recheck`）**: 案を作ったときに決まっていたこと（`basis`。見本と基準まで合意した設計の `<EPIC>:<答えの回>`）を控えておき、相談が終わったときに増えていれば、
  元の案を `seed` に残して、次の回で AI に直させる。案を作っているあいだに決まったときも、届いた案をそのまま出さずに直す。直しに失敗しても `seed` は残る。
  A の検証で決めが変わった分は、ここでは見ない。渡す直前の照らし合わせで見つける。

| 値 | 書く | 読む | 消える |
|---|---|---|---|
| `ahead` | `ask` | `designStep`（答え・書きかけ・順番）・板の `designAhead`・相談のページの口 | 相談が無いときの `ask`・`hostContinue`・記録が消えるとき。やめても残るが、次の `ask` で付け直す |
| `basis`（案に入っている、ほかの設計の決まったこと） | ストーリーの段のはじめの `start`・`result` | `recheck`・`result`・worker に渡す `others` | 記録が消えるとき |
| `giving`（いまの回の AI に渡したもの。失敗した回の分は `basis` に入れない） | ストーリーの段の `start` | `result` | 案が届いたとき（`basis` になる） |
| `seed` | `recheck`・`result` | worker に渡す `recheck`・書きかけを移すとき | 直した案が届いたとき |

### ホストに頼むこと（#6139）

頼みは記録の `hosts` に、EPIC の中で通しの番号で持つ（`design-host.js`）。様子は `waiting` → `done` / `refused` / `withdrawn` の 1 回だけ。
人間が見て送るまでは「まだ見ていない」（`seen` が無い）で、次のページに出し続ける。送ったときに**画面に見えていた様子と同じもの**だけを、見たことにする。

| いつ | どうなる |
|---|---|
| 頼みの入った案・検証のページ | ページに並べて出す。待っているあいだも答えは送れる |
| 頼みだけが返った | 頼みだけのページ（`draft.kind:"host"`）。同じ段・同じ区切りのまま |
| AI の作業中に戻った | 作業は止めない。作業中の AI に渡し、次のページにも出す |
| 検証に合格したとき、待っている・まだ見ていない結果がある | 渡さず、`handoff` の段で頼みだけのページを人間の番に出す |
| 戻す・やめる・閉じる | 頼みも結果も残る。結果を見た答えまで戻すと、もう一度見せる |
| 記録を消す | 指示書の置き場も消す |

| 頼みだけのページへの答え | 行き先 |
|---|---|
| 待っている頼みがあり、言葉が無い | 送れない（`lacks`）。結果を待つか、取り下げるか、言葉を書く |
| `story`・`criteria` | 同じ段の続き |
| `verify` | `spec` から検証し直す。言葉があるとき・前のページに書いた言葉にまだ応えていないときは、変わる所か質問のページをもう一度出すまで進まない |
| `handoff` で、結果か断りを見た・言葉がある | `verify` の `spec` から検証し直す |
| `handoff` で、全部取り下げただけ | 渡す前の確かめ（`check`）へ |

**受け渡し**（`design-host-io.js`）: daemon が共有の checkout の `notes/host-handoff/<16 桁の乱数>/INSTRUCTIONS.md` を書き、場所と sha256 をモニターの案内にだけ出す。GitHub には書かない。
結果は同じ置き場の `RESULT.md` で戻り、巡回と画面の読み直しのときに、自分の記録にある置き場だけを読む（ふつうのファイルだけ・はじめの 64 KB だけ・鍵に見えるものは伏せる）。記録に書けたら置き場ごと消す。
だれが書いたかは機械では確かめられない（コンテナからも書ける）。ホストの Claude の報告と同じかを人間が見て送るまで、先へ進めない。

### 検証の区切り（#6131）

検証は 1 回の worker に収まらないので、区切って進める（`design-verify.js`。区切りは記録の `verify.step`）。1 つ済むごとに、次の回が始まる。

| 区切り | だれが | 済むと |
|---|---|---|
| `spec` 仕様書 | 設計の worker（`autopilot-design`） | `scenes` |
| `scenes` 場面 | 仕様書だけを渡した別の worker（`autopilot-design-scenes`） | 試作がまだなら `proto`、あれば `run` |
| `proto` 試作 | 設計の worker | `run`。決めを足した、場面の見直しを頼んだ → `scenes` |
| `run` 流す | **daemon**（`bin/epic-verify run --detail`） | 合格 → `handoff` の段。合格しない → `fix`。場面のファイルが読めない → `scenes` |
| `fix` 直す | 設計の worker | 決め・仕様書を変えた、場面の見直しを頼んだ → `scenes`。試作だけ → `run` |

- どの設計の worker の区切りからも、変わる所（`changes`）か質問（`questions`）を返すと、人間の番のページになる。
- 終わらなければ `more:true` で同じ区切りを続ける（4 回まで。超えると失敗に数える）。
- 合格しないことが 3 回続く（`VERIFY_MAX_FAILS`）か、8 回流しても終わらない（`VERIFY_MAX_ROUNDS`）と、人間の番に出す。
  決まらない場面だけが残った回と、場面のファイルが読めなかった回は、3 回に数えない。

| ページ（`draft.kind`） | 答え | 行き先 |
|---|---|---|
| `changes` 変わる所・質問 | 「違う」が無い | 合意した内容に反映し、`spec` から検証し直す |
| | 「違う」がある | `criteria` の段 |
| | 言葉だけ・「どれでもない」 | `spec`。変わる所か質問のページを、もう一度出すまで進まない |
| `failed` 合格しなかった | 何も書かない | `fix`（もう 3 回） |
| | 言葉がある | `criteria` の段 |

### 渡す段の区切り（#6136）

| 区切り（`handoff.step`） | だれが | 済むと |
|---|---|---|
| `check` 確かめる | 設計の worker。書く文の全体を読み、公開しないことと、進行中のほかの EPIC との食い違いを見る | `write`。当たりがあれば `private` のページ、食い違いがあれば `verify` の段の `changes` のページ |
| `write` 書く | **daemon**（`design-handoff-io.js`。worker は使わない） | `done`。本文が変わっていた・確かめてから 1 時間たった → `check` |

| `private` のページの答え | 行き先 |
|---|---|
| 1 つでも「言い換える」 | 合意した文の全部に言い換えを当て、`verify` の `spec` から検証し直す |
| 全部「この言葉は出してよい」 | `write`。その言葉では、もう止まらない |
| 「どれでもない」・言葉がある | `check`。言い換えを直したページをもう一度出すまで進まない（「出してよい」と答えた言葉も、もう一度出せる） |

- **ホストの結果を待つあいだは渡さない**（`handoffHold`。記録の `hosts` に `state:"waiting"` が 1 つでもあれば、選ばず・始めない）。
- 見るのは、これから書く文だけ。人間が書いた言葉（「違う」・「どれでもない」・「ほかに伝えたいこと」）は、書く文に入れないので、当たっていても止めない。

GitHub に書く順。**分解が始まるのは、合意の行・🙋 が無い・Status の 3 つがそろい、しかも設計の記録が `done` のときだけ**（`isDesignHeld`）なので、どこで失敗しても始まらない。

| 順 | 書くもの | ここで失敗したとき GitHub に残るもの | 書き直すと |
|---|---|---|---|
| 1 | Project の「段階」（待つ相手が開いていれば `⏩`、無ければ `🛠`） | 前のまま | 同じ値を書く |
| 2 | Project の「EPIC なに待ち」 | 段階だけが新しい | 同じ値を書く |
| 3 | 本文（節と合意の行を 1 回の書きこみで） | 段階・なに待ちだけが新しい。届いたのに返事が失われることもある | **読み直し、自分の合意の行があれば書かない**。無ければ書く |
| 4 | 🙋 を外す | 合意ずみで人間の番。始まらない | 付いていれば外す |
| 5 | Status（🧭 なら `In Progress`、ほかは `Sprint Backlog`） | 合意ずみの Backlog。始まらない | 同じ値を書く |

- 書けなければ 1 分・5 分・15 分の間をあけて書き直す（`RETRY_GAPS_MS`）。3 回めの失敗で人間の番に出し、そのあとも 15 分ごとに自動で試す。［もう一度頼む］ですぐ試せる。
  回の番号は進めない（「いまはやらない」に外したものを、書き直すたびに出し直さないため）。
  確かめてから 1 時間たって `check` からやり直しても、書けなかった回数は残す（次に書けなければ、すぐ人間の番）。
- くり返しても同じ失敗（外の人の文・書く文が分解の前の検査に通らない・大きすぎる）は、自動では書き直さず人間の番に出す。
- 本文は、確かめるとき・書き始め・書く直前の 3 回読む。確かめたときと違えば、書かずに `check` からやり直す（人間の直しを消さない）。
  だれが最後に書いたかは、書くたびに `checkTrust` で確かめる。自分の合意の行（`handoff.sent`）がある本文は、あとの人間の直しもそのまま残す。
- ほかの人が書いた合意の行があれば、会話の設計が先に済んだので、何も書かずに記録を消す。

**合意した内容が変わるか**は、2 つに分けて見る。

- **AI が見分ける**: 直しが、基準の意味・できること・人間が選んだ答え・見せた絵を変えるか（決め方の正は `.claude/skills/epic-design/SKILL.md` の「聞くことは、段ごとに 1 つ」）。迷ったら見せる。
- **機械が見る**: 合意した番号（ストーリー・基準・決め・選んだ答え・見本）の文と絵は、`changes` のページに人間が合意したときだけ変わる（`agreedOf`）。仕様書と本文は、毎回そこから作る。
  ストーリーの節だけは AI が書く（機械が照らすのは番号）ので、合意したストーリーの文も「人間が決めたこと」にいつも並べる。
  見本の変更は、絵ではなく「何が変わったか」の 1 文を「人間が決めたこと」に入れる（入れないと、場面を書く AI がまた「決まらない」と挙げる）。
  「検証で決めたこと」に合意ずみの番号を使うと差し戻す。前の文は AI に書かせず、合意したページから写す。前の決めの無いもの・前と同じものも差し戻す。

ファイルの置き場と、読み書きする所:

| もの | だれが書く | だれに見える | いつ消える |
|---|---|---|---|
| `design/<EPIC>.json` の `verify`（区切り・回数・決まらない場面・決めたこと・最後の結果・合格の結果） | daemon（`designStep`） | 設計の worker（材料の JSON）・画面の文 | EPIC が閉じる・`合意:` の行が書かれる。見本と基準に合意し直すと、はじめから |
| 同じファイルの `handoff`（区切り・比べた結果・確かめた本文の版・書けなかった回数・次に書く時刻・本文を書き始めた印）・`doneAt` | daemon（`designStep`） | 画面の文・`isDesignHeld`・`reconcileDesigns`・`askDesign` | 合格のたびにはじめから。言い換えた・食い違ったときは消える |
| `notes/epic-<EPIC>/samples/`（合意した見本。main checkout・git の外） | daemon（渡すとき） | 分解したあとの子の worker・人間 | 消さない |
| `design/<EPIC>-verify/`（`story.md`・`ops.md`・`proto.mjs`・`scenes.mjs`・流すときの `body.md` と、前に流したときの写し `ran/`） | daemon（worker が書いたものを取りこむ） | 下の 2 行で写した分だけ | 同じ |
| 設計の worktree の `tmp/design-verify/` | 設計の worker | 設計の worker。`spec`・`proto` では場面（`scenes.mjs`）を置かない | 1 回ごと（取りこんだあと） |
| `design-scenes` の worktree の `tmp/design-verify/` | 場面を書く worker | 場面を書く worker。`spec.md` と、前に自分が書いた `scenes.mjs` だけ | 1 回ごと |

場面を書く worker から答えを見えなくする守り（e4）は 3 つ重ねる。**渡さない**: EPIC の番号・答え・試作・流した結果を、環境変数・材料・worktree のどこにも入れない
（伝わるのは、見直す番号と、道具がファイルを読めなかった理由だけ）。**手順書**: 読んでよいものを決める。**道具の拒否**: 状態の置き場・設計の worktree・`docs`・`notes`・GitHub・ウェブを `deny` にする
（worker は root で動くので、越えようとすれば越えられる。足しの守り）。

流すときは、AI が書いたコードを動かすので、daemon の環境（トークン）を渡さず、Node の `--permission` で、読めるのを道具と置き場だけにする。10 分で止める。EPIC が閉じた・頼み直した・daemon が止まるときは、すぐ止める。

設計中の EPIC と、まだ始まっていない子は、triage・understand・discuss・decompose・implement に動かさない（`isDesignHeld`。巡回の候補と
`dispatch` の入口の両方で止める）。「始める」ボタンと `/delegate`・`/answer`・`/inject` は、これまでどおり `epic-design-gate.js` が断る。

会話で進める設計の印（`autopilot-turn` のコメント・`epic-turn.js`）とは、**互いに書きかえない**。モニターの設計は、この印を書かず、
印があれば頼む前に知らせる。両方があるときは、モニターの設計の番を見せる。

## 不変条件（テストで担保）

`tools/autopilot/test/state-machine.test.js` が Status × AI Status × HITL × Kind ×
解除シグナルの全組み合わせを列挙して検証する:

- **I1（出口保証）**: すべての非終端状態に、A / D / H いずれかの出口トリガーが定義されている。
  「どのトリガーでも遷移できない状態」はテスト失敗になる。
- **I2（ラベルでだけ開く）**: autopilot が item を置く人間ゲート（Review / DoD / Blocked / Discussing など）は、
  Issue / PR いずれかの 🙋 を外すと**必ず解除**され、🙋 が残っている間は人間のコメントや
  Request changes では**解除されない**（人間が気軽にコメントできるように）。モニターの
  「答えて先へ進める」（daemon が 🙋 を外す・`ctx.monitorReleased`）でも必ず解除される。
- **I3（解除後の遷移先保証）**: ゲート解除後の `phaseForItem` は必ず非 null（解除したのに何も
  起きない、を許さない）。Blocked も PR の有無に応じて address-review / triage に必ず落ちる（モニターで解除した実作業の判断待ちは元のフェーズ・#3596。分解の途中で止まった EPIC は decompose・#14c）。
- **I4（提案で退避系へ動かさない）**: hitl 提案（signal=hitl）で Status を Icebox / Close へ
  動かさない（プロンプト規約）。提案段階で退避系へ動かすと、人間がラベルだけ外したときに
  出口の無い状態に落ちるため。Icebox への遷移は人間の確定操作のみ。モニターで人間が質問の選択肢
  「Icebox に置き、N 日後に確かめ直す」（選択肢の `recheck`・#4299）を選んで「答えて先へ進める」を押したときは、人間の確定操作として
  daemon が本文に `autopilot-recheck:` の日を書いて Icebox に移し 🙋 を外す。出口は #20 の確かめ直し（D）がある。
- **Release Check の出口**: 🧭 トラッカーの Release Check は、🙋 なしなら必ず release-check に進み、🙋 ありは人間の番。
  トラッカーでない item に Release Check が付いたときは出口が無いので、stuck 検知（`isStuckCandidate`）で Blocked へ回す。
  リリース確認の worker が checkpoint を返したトラッカーの Awaiting Continuation（#22b）も、🙋 なしなら release-check へ戻る
  （トラッカーの段は release-check だけ。🧭 で一律に締め出すと、出口の無い状態になる・#4446）。
  リリース確認の観点・結果・結果を受けたことは、トラッカーの目印付きコメント（`autopilot-release-check` / `autopilot-release-review` /
  `autopilot-release-result` の `round=N`）だけで管理し、NG から作る sub-issue は本文の目印（`autopilot-release-ng`）で二重に作らない（I5 と同じ考え）。
- **I5（二重対応の防止）**: address-review は、まとめコメントのマーカー（`addressReviewMarker`）に
  残したレビュー ID と指示コメントの ID を対応済みとみなし、同じ Request changes・同じモニターの指示に
  二重に対応しない（`selectRequestedReviews` / `selectMonitorInstructions`）。daemon の再起動に左右されない（状態ファイルを持たない）。

## 状態・トリガーを変更するときのチェックリスト

1. `phases.js` の純粋関数（`phaseForItem` / `isGateReleased` / select 系）を変更する
2. 本ドキュメントの遷移表を更新する
3. `test/state-machine.test.js` の期待値（HUMAN_DRIVEN whitelist / gate 集合）を更新する
4. 網羅テストが「出口の無い状態」を検出しないことを確認する（`node --test`）

## 学びの見直しの Issue（#4488）

モニターの「📝 学びを PR にする」で daemon が作る**学びの見直しの Issue**は、新しい状態を持たない。作ったときから
**Backlog・Kind=Issue・🙋**（上の表の「人間がする作業」と同じ形）に置くので、`phaseForItem` は null で、Issue のフェーズは走らない。
見直しの worker（`learnings-review`）と学びの PR の worker（`learnings`）は、`current-status` と同じく Issue に結びつかない worker
（`AUTOPILOT_ISSUE=0`・`PHASE_BY_COMMAND` に入れない）で、モニターのボタンからだけ起こす。段（`reviewing` / `waiting` / `redo` / `pr`）は
`tmp/autopilot-learnings/.review.json` に持つ。daemon が worker の途中で止まって `reviewing` のまま残っても、モニターのボタンは
ページがあれば「答えを送った」、無ければ「やり直す」になる（`learningsAction`・`learningsReviewMode`。出口を失わない）。
学びの PR ができたら、daemon が Issue と PR の両方に 🙋 を付けてから **Review**（AI Status は空）に移す（`handOffLearningsPr`・#5055）。
ここからはふつうの PR の人間のレビュー待ちと同じで、🙋 を外すと address-review が動く（新しい遷移は足していない）。出口は、学びの PR の `Closes`（マージで閉じる）か、人間が閉じること
（閉じたあとにボタンを押すと、daemon は記録を消し、学びを残す）。

---

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License**
(not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
