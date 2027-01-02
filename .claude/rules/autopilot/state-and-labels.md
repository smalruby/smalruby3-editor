---
paths:
  - "tools/autopilot/**"
  - "bin/autopilot-*"
  - "bin/bot-*"
  - "docs/autopilot/**"
  - ".claude/skills/autopilot/**"
  - ".claude/skills/check-autopilot/**"
---

# autopilot — 状態機械・ラベル・単一ライターの規約

状態遷移の**正準表と不変条件の解説**は `docs/autopilot/state-machine.md`。本ファイルは
「変更するときに何と何を対で更新するか」「逸脱をどう見分けるか」に限定する。

## 状態・トリガーを変更するときの 3 点セット（必須）

`phaseForItem` / `isGateReleased` / select 系（`tools/autopilot/src/phases.js`）、
Status / AI Status / ラベルの集合を変更したら、**必ず次の 3 つを同時に更新**する:

1. `tools/autopilot/src/phases.js` の純粋関数
2. `docs/autopilot/state-machine.md` の遷移表
3. `tools/autopilot/test/state-machine.test.js` の期待値（HUMAN_DRIVEN whitelist / gate 集合）

このテストは Status × AI Status × HITL × Kind × 解除シグナルの全組み合わせを列挙して
「**出口の無い状態が存在しない**」ことを機械的に担保する。テストを黙らせる方向の変更
（whitelist に安易に足して出口なし状態を許す等）は逸脱。

### 遷移設計の不変条件（要点。全文は state-machine.md）

- **I1 出口保証**: すべての非終端状態に A（フェーズ）/ D（daemon tick）/ H（人間）いずれかの
  出口トリガーを定義する。
- **I2〜I3 ゲート解除**: 人間ゲート（Review / DoD / Blocked / Discussing / Awaiting
  Continuation など）は **Issue / PR いずれかの 🙋 を外したときだけ**解除する（`isGateReleased`）。
  人間のコメントや Request changes をゲート解除のシグナルにしない（コメントで worker が動き出すと
  人間が気軽にコメントできない）。新しいゲートを作るときも同じ。解除後の `phaseForItem` は必ず非 null。
- **I4 提案で退避系へ動かさない**: `signal=hitl` の `nextStatus` に **Icebox / Close / Done を
  提案しない**（プロンプト側の規約。出口の無い状態に落ちる）。Icebox への遷移は人間のみ
  （モニターで人間が選択肢の `recheck` を選んだときは、人間の確定操作として daemon が Icebox に移す・#4299）。
- **I5 二重対応の防止**: address-review が対応した Request changes のレビュー ID は、まとめコメントの
  マーカー（`addressReviewMarker`）に残し、`selectRequestedReviews` で未対応のものだけを選ぶ。
  時刻の watermark や daemon の状態ファイルで管理しない（再起動やコメントの前後関係に左右されない）。

## 単一ライター原則（書き込み責務の分離）

| 書き込み対象 | 書いてよいのは | 備考 |
|---|---|---|
| Project フィールド（Status / AI Status / Size / Kind） | **daemon / CLI のみ**（`project.applyIntents`） | プロンプトは結果ファイルで意図を伝えるだけ（`applyResult` が意図に変換） |
| `🙋 HITL` ラベル（Issue/PR 両面） | **daemon のみ**（face sync） | プロンプトは `hitl` / `signal=hitl` で希望を伝える（`hitlDesireFromResult`） |
| Issue / PR への副作用（コメント・PR 作成・sub-issue 作成・commit・sub-issue の assignee / `🤖 autopilot` ラベル） | **プロンプト（worker）** | Issue 自体のプロパティは Project 状態と別物（#914） |
| follow-up の Issue（worker が作ったもの）の Project・担当・`🤖 autopilot`・🙋・本文の `autopilot-base:` / `autopilot-after:` | **daemon のみ**（`applyFollowUpEnroll`） | worker は Issue を作って結果の `followUps` で渡すだけ。判断は `followUpEnrollPlan`（#3785） |
| 消えた topic を指す本文の `autopilot-base:`（着手のとき） | **daemon のみ**（`resolveDispatchBase`） | 消すだけ。Kind=Task と、信用しない人が最後に書いた本文は書きかえない（#3793） |
| PR の Draft/Ready・sticky コメント・その他投影ラベル | **daemon**（PR 投影・face sync） | Project が真実、PR 側は読み取り投影 |

逸脱例: プロンプトが `gh project item-edit` を直接叩く / daemon 以外が 🙋 を付け外しする
コードを書く — どちらも二重ライター競合を生むので却下。

## ラベル規約（定数は `phases.js` に集約）

| ラベル | 定数 | 意味 | 付け外しの主体 |
|---|---|---|---|
| `🤖 autopilot` | `AUTOPILOT_LABEL` | autopilot 管理対象。**広い GitHub 問い合わせの限定キー**を兼ねる | daemon が非終端 item に毎 tick 担保（label healing）。外さない |
| `🙋 HITL` | `HITL_LABEL` | 人間の番（**HITL の唯一の真実**・#813。Project に HITL フィールドは無い） | set = daemon が Issue/PR 両面へ一括付与。release = 人間（どちらか片面の除去で OR 解除）。steady-state 同期では**人間が外したラベルを再付与しない**（`hitlLabelAction` の force 分岐） |
| `🧭 tracking` | `TRACKING_LABEL` | 分解済み親のトラッカー（作業 item ではない） | daemon が**分解済み**（子があり、`epicUnsplit` でない）の Kind=EPIC に付与（`labelActions`）。子の数だけで決めない（#5553）。**未分解 EPIC には付けない**（付けると `phaseForItem` が decompose 前に締め出して分解が走らないデッドロックになる・#680/#681/#1130）。**自動では外さない**（人間の手動トラッカー指定を潰さない） |
| `⏳ waiting` | `WAITING_LABEL` | `autopilot-after` の先行 Issue 待ち | daemon が**毎 tick 状態から動的に導出**して付け外し（`waitingLabelAction`）。静的に一度付ける実装にしない |
| `🔬 spike` | `SPIKE_LABEL` | 要件の相談・調査中（Discussing / triage・understand の質問 🙋 待ち） | daemon が**毎 tick 状態から導出**して付け外し（`isSpikeItem` → `labelActions`）。Issue 面だけ（PR は `skipSpike`）。終端に残ったものは healing が外す。人間の手動付与は扱わない（導出が正） |
| `🐞 既存の不具合`・`📐 仕様の変更` | `EXISTING_BUG_LABEL`・`SPEC_CHANGE_LABEL` | 後続の EPIC へ出したものの種類（`docs/autopilot/decision-promises.md`） | daemon が後続の Issue を作るときにどちらか 1 つを付ける（`deferral.js`。`bugBasis` があれば前者）。release-check の worker とセッションが作る後続の Issue も同じ。状態からは導出しない（人間・セッションが付け替えてよい） |
| `🔒 個人情報` | `PRIVACY_LABEL` | 後続の EPIC へ出したもののうち、人が分かる情報が見えてはいけない人に見える・端末に残るもの | 種類のラベルと別に付ける（`deferral.js`。`privacy` があれば）。付け方は `🐞`・`📐` と同じ |
| `🧱 infra` | `INFRA_LABEL` | infra だけを変える Issue（infra-first・後方互換のみ・develop へ先行マージ） | Issue を作る側（decompose / 人間）が付ける。**daemon は読むだけ**（merge で GitHub の Issue を閉じない・`autopilot-after` の相手としては GitHub で closed まで未完了）。prod デプロイ成功で `Deploy Infra` workflow が閉じる |
| `🖥 ホストで続ける` | `HOST_ONLY_LABEL` | 外の人の文に当たって止めた Issue。ホストの AI と人間が続ける（`docs/autopilot/outside-text.md`） | 付けるのは daemon（`handOverToHost`）、外すのは人間だけ。付いているあいだ `phaseForItem` は null |
| `👥 human-review-required` | `HUMAN_REVIEW_LABEL` | 本人以外のレビューを必須にする PR | 人間が付ける。**autopilot は付けも外しもしない**（worker は workflow のファイルを push しないので、個人トークン経路の PR はもう作らない・#2902） |

### ラベル判定は `labelActions()` が唯一の真実（二重定義しない）

ラベルの付け外しを決める判定は **`phases.js` の `labelActions()`（と薄いラッパ
`healingLabelActions()`）だけ**に置く。daemon の label healing（`applyLabelHealing`）は
この純粋関数を呼ぶだけで、**同じ判定を自前で書かない** — 判定を 2 経路に持つと
`decomposed` ガードのような後付け修正が片方にしか当たらず、未分解 EPIC への 🧭 付与
（= decompose デッドロック）が復活する（#1130 が #680/#681 の再発）。

- Project の item-list は sub-issue 件数を返さないため、healing は 🧭 未付与の EPIC についてのみ
  件数を補完してから判定する（board キャッシュ優先 + 不足分だけバッチ GraphQL。レート残量が
  僅少な tick では 🧭 は低優先として追加 read を撃たない）。
  **件数が取れないときは 🧭 を付けない**（デッドロック側に倒れない安全側の既定）。
- healing は **🙋 HITL を扱わない**（`skipHitl`）。人間が外した 🙋 は解除シグナルなので、
  healing が再付与すると今度は人間ゲートで固着する。🙋 の同期は面投影（`syncFacesForItem`）の責務。
- 同じ理由で、ゲート ctx 収集の対象判定（`isGateItem`）も `phaseForItem` と同じ `phases.js` に置く。

新しいラベルを追加するときは: phases.js に定数 + 純粋な action 関数 → daemon が実行、の形に
する（ラベル名リテラルを daemon / プロンプトに直書きしない）。

## フェーズ・AI Status の正準

- フェーズ名 ↔ プロンプト ↔ AI Status の対応の正準は `phases.js` の **`PHASE_BY_COMMAND`**
  （+ checkpoint 用 `AWAITING_CONTINUATION_STATUS`）。
- **新フェーズを追加する手順**: ① `PHASE_BY_COMMAND` にエントリ追加 →
  ② `tools/autopilot/prompts/<skill>.md` を作成（規約は
  `.claude/rules/autopilot/prompts.md`）→ ③ `settings.js` の `DEFAULT_SETTINGS.phases` に
  model 推奨値 → ④ `phaseForItem` に遷移を組み込み 3 点セット更新 →
  ⑤ `docs/autopilot/README.md` の AI Status 表を更新。
- GitHub Projects 側の AI Status option 追加は**人間の操作**（daemon は option を作れない）。
  コードだけ足して option 未追加だと `setField` が失敗する。

## EPIC の流れ（topic 宛ての PR）の規約

- 判断は `src/epic-flow.js`（純粋関数。phases.js を require する側で、phases.js からは require しない）、
  daemon 側の実行は `src/epic-merge.js`。daemon.js には呼び出しだけを置く。
- EPIC の流れかどうかは **PR の base が `topic/...`**（`isEpicFlowBase`）だけで決める。develop 宛ては従来どおり人間。
- 途中の 🙋 は `hitlKind` の `diverge` / `must-exhausted` / `environment` / `assist`（頼み・#3821）/ `behavior`（振る舞いを変える直しを入れる前に聞く・#4281）だけ（EPIC そのものの設計は `design`）。
  review と自動の直しでは `behavior` / `diverge` を受け取らず、`deferral.js` が後続の EPIC の Issue にする（`story` は止まる・#5391）。
  `assist` は状態を増やさず（Blocked + 🙋）、頼みを質問の置き場に 1 問の質問として載せる（`assistToQuestions`）。
  新しい 🙋 の理由を足すときは `epic-flow.js` の `HITL_KINDS` と `contract.js` の `VALID_HITL_KINDS` を対で直す
  （`DECISION_KINDS` / `VALID_DECISION_KINDS` も同じ）。
- Must の直しの回数は**状態ファイルに持たない**。review のまとめコメントの round から数える（`mustFixPlan`）。
- 決定待ちのまとめコメントに worker が書かない（単一ライター）。

## checkpoint（協調的チェックポイント・EPIC #906）の表現規約

- **専用の signal 値を作らない**。checkpoint は既存の `signal:"hitl"` に
  `nextAiStatus:"Awaiting Continuation"` を乗せた形で表現する（`isCheckpointResult`）。
  `contract.js` の `SIGNALS` / `TOKENS` / `validateResult` に checkpoint 分岐を足すのは逸脱。
- `nextStatus` は付けない（Status は In Progress のまま）。checkpoint は**既定で HITL**。例外（🙋 なしで続ける）は
  EPIC の流れの子と 🧭 トラッカーのリリース確認だけで、判断は `epic-flow.js` の `resolveRunOutcome` の 1 か所に置く（#4353）。
- continuation ファイルは `tmp/autopilot-continuation-<issue>.md`（`continuationFilePath`）。
  冒頭マーカー `<!-- autopilot-continuation issue=N phase=P iteration=I -->` +
  見出しは **「完了済み / 残タスク / 次の一手 / 継続して安全か」の日本語 4 つ固定**
  （daemon の `parseContinuationFile` が固定フォーマットとして読む。見出しを変えたら parser と
  autonomous-contract.md §2.5 を対で更新）。
- 反復上限は `DEFAULT_MAX_CHECKPOINT_ITERATIONS = 3`（超過で Blocked へエスカレーション。🧭 トラッカーだけは Blocked に出口が無いので、Awaiting Continuation のまま 🙋 を付ける・`checkpointEscalationAction`・#4451）。

## bot コメントのマーカー規約

daemon / プロンプトが GitHub に置く「機械が識別するコメント」は必ず **HTML コメントの
マーカー**を持ち、**冪等判定とセット**で実装する（毎 tick / 再実行で重複投稿しない）:

| マーカー | 用途 | 冪等の仕組み |
|---|---|---|
| `<!-- autopilot-sticky-status -->`（`STICKY_MARKER`。旧 `<!-- autopilot:sticky -->` も検出対象） | sticky ステータスコメント | `stickyUpsertPlan` — 本文が同一なら **PATCH スキップ**、重複は先頭に集約して削除 |
| `<!-- autopilot:dod-handoff issue=N pr=M -->` | DoD headful 引き継ぎ | `hasDodHandoffComment` — 既にあれば再投稿しない |
| `<!-- autopilot-pr-link -->` | 非デフォルト base 宛て PR の Issue 側リンク | **base 非デフォルト時のみ**投稿（`needsPrLinkSticky`） |
| `<!-- autopilot-talk id=… -->`（`TALK_MARKER_PREFIX`・`talk-public.js`） | モニターで話して作った Issue の本文の 1 行め | 作ったのに番号を覚えられなかったとき、もう 1 つ作らずに見つける。autopilot の Bot が書いたものだけを信じる |
| `<!-- autopilot-talk-add id=… -->`（`TALK_ADD_MARKER_PREFIX`・`talk-public.js`） | モニターで話したことを EPIC の本文に足した節の、見出しの下（#6135）。**書くのは daemon だけ** | 本文に同じ id の目印があれば足さない。書いたあとに版を見て、消えていれば足し直す（`afterWrite`） |
| `<!-- autopilot-talk-task id=… -->`（`talk-task.js`） | モニターで話して作る定期タスクの本文の 1 行（#6138）。画面が下書きに入れ、**人間が GitHub で作る** | 人間が作った Issue のものだけを信じ、話を済みにする（`linkTaskTalk`）。Bot の書いたものでは結ばない |
| `<!-- autopilot-continuation ... -->` | checkpoint の残タスク | ファイル + コメント。iteration で世代管理 |
| `<!-- autopilot-tracker-status -->`（`TRACKER_STICKY_MARKER`） | 分解済み EPIC（トラッカー）Issue 本体の sub-issue 進捗 + Close 指示（#934） | `upsertMarkedComment` → 内部で `stickyUpsertPlan` を再利用（本文同一なら PATCH スキップ）。対象選別は `needsTrackerSticky`（トラッカー && 非終端 && sub-issue total>0） |
| `<!-- autopilot-epic-decisions count=N -->`（`EPIC_DECISIONS_MARKER`・`epic-flow.js`） | EPIC の Issue の「決定待ち」まとめコメント（1 つ）。**書くのは daemon だけ**（worker は結果の `decisions` で渡す） | `nextEpicDecisionsBody` — 埋めた JSON と合わせて同じものは置きかえ、変わらなければ書かない（`upsertMarkedComment`） |
| `<!-- autopilot-deferred stopped=0\|1 items=<鍵>:<Issue>,… -->`（`deferral.js`） | レビューから後続の EPIC へ出したものの記録（PR へのコメント・閉じた折りたたみ・#5391）。相談で止まった回数の正。**書くのは daemon だけ** | `deferredState`（Bot の同じ鍵があれば Issue を作らない。`stopped=1` を数えて 3 回で止まる） |
| `<!-- autopilot-decisions-unsaved -->`（`UNSAVED_DECISIONS_MARKER`・`epic-flow.js`） | 決定待ちをまとめコメントに書けなかったときに、その分を EPIC に残すコメント（#5335）。**書くのは daemon だけ**。目印を `<!-- autopilot-epic-decisions` で始めない（まとめコメントの重複として消される） | run の結果 1 つにつき 1 回だけ（`appendEpicDecisions` の失敗のとき）。機械は読まない |
| `<!-- autopilot-fix-reset round=N -->`（`FIX_RESET_MARKER`・`epic-flow.js`） | 人間が 🙋 を外した topic 宛ての PR の、Must の直しの回数の数え直し（#2721）。**書くのは daemon だけ** | `fixResetPlan` — いまの round で印があれば書かない。両方の面を外した解除は、直しが尽きたときに timeline から `fixResetRoundFromUnlabels`（印より後の人間の解除だけ・#2725）。数えるのは `roundSinceReset` |
| `<!-- autopilot-review-findings round=N -->`（`reviewFindingsMarker`） | review フェーズの全指摘のまとめコメント（`M1` / `Q1` / `FYI1` 連番・#1248） | `findReviewFindingsComment` — 同じ round が既にあれば **PATCH**（二重投稿しない）。新 round は `nextReviewFindingsRound`、連番の継続は `nextReviewFindingNumbers` |
| `<!-- autopilot-protected-diff -->` | implement が workflow のファイル（Bot 権限外パス）を変えたいときに、push せずに Issue へ書く差分（#2902）。**書くのは worker**、モニターが「ホストですること」を出すために読む（`hostState`。そのあとに 🙋 が外れていれば済み） | プロンプト（`parts/workflow-files.md`）が書く前に同じマーカー・同じ中身のコメントを探す（そのあとに 🙋 が外れていれば書き直す） |
| `<!-- autopilot-topic-sync-handoff pr=N cause=C -->`（`topicSyncHandoffMarker`・`epic-pr.js`） | develop を topic に取り込む PR を人間に渡したときの EPIC へのコメント（#3306）。**書くのは daemon だけ**（`applyEpicTopicSync`） | `shouldPostTopicSyncHandoff`（メモリの `handedOff` と理由）→ 無ければ `hasTopicSyncHandoffComment`（Bot の同じ目印があれば書かない） |
| `<!-- autopilot-topic-sync-fix pr=N round=R -->`（`topicSyncFixMarker`・`epic-pr.js`） | develop を topic に取り込む PR の CI を、AI が直し始めた印（取り込む PR へのコメント・#5086）。直した回数の正。**書くのは daemon だけ**（`runTopicSyncFix`） | `countTopicSyncFixes`（Bot の同じ PR の目印を数える。2 回で人間に渡す） |
| `<!-- autopilot-credential-rotation assignee=<担当> -->`（`credentialAlertMarker`・`credentials.js`） | 鍵と読むだけの PAT の期限が近づいたときの人間待ちの Issue の本文の 1 行目（#3355）。**書くのは daemon だけ**（組みこみのタスク `credential-expiry`） | `pickCredentialAlertIssue`（同じ担当の目印で Bot が作った開いた Issue があれば作らない） |
| `<!-- autopilot-credential-notice stages=<対象>:<段>@<期限>,… -->`（`credentialNoticeMarker`・`credentials.js`） | 上の Issue の本文の 2 行目と、足したコメントの 1 行目。どの対象をどの段まで知らせたか（#4646）。**書くのは daemon だけ** | `credentialNotices` → `credentialAlertPlan`（同じ期限・同じ段は 2 度知らせない） |
| `<!-- autopilot-seo-monthly month=YYYY-MM -->`（`seoMonthlyMarker`・`seo-monthly.js`） | 「SEO の月次」の人間待ちの Issue の本文の 1 行目（#4238）。**書くのは daemon だけ**（組みこみのタスク `seo-monthly`） | `findSeoMonthlyIssue`（Bot が作った、その月の目印か題の Issue があれば、閉じたものでも作らない。担当で絞らない） |
| `<!-- autopilot-recheck at=… from=… attempt=N state=S -->`（`recheckMarker`・`recheck.js`） | 外のものを待つ Issue の確かめ直しの結果のコメントの 1 行目（#4287）。次に確かめる日と回数の正。**書くのは daemon だけ**（組みこみのタスク `recheck`） | Bot の最後の目印（`latestRecheckRecord`）の次の日が来るまで確かめない・書かない（`recheckSchedule` / `selectDueRechecks`）。`ready` / `unknown` のあとは本文の日が変わるまで書かない |
| `<!-- autopilot-release-verify-blocked round=N state=S -->`（`releaseVerifyBlockedMarker`・`release-check.js`） | リリース確認の AI の回（verify）でプレビューが無くて 🙋 で返すときの、トラッカーへの理由と次にすること（#3599）。**書くのは worker**（`bin/release-verify-blocked`） | `planReleaseVerifyBlockedPost` — 同じ round・同じ理由の Bot のコメントがあれば書かない |
| `<!-- autopilot-release-handover state=S -->`（`releaseHandoverMarker`・`release-check-http.js`） | 人間がモニターでリリース確認の答えを AI に渡した（`sent`）・取り消した（`undone`）記録（#5614）。**書くのは daemon だけ** | 渡したかは状態ファイルが正。判定に使うのは、［まだ出さない］の理由よりあとの `undone`（その理由に案を求めない・`pendingAsk`・#6080）だけ |
| `<!-- autopilot-release-ai-redo from=N -->`（`releaseAiRedoMarker`・`release-check.js`） | 人間の回に入ったリリース確認を、round N から AI の回でやり直す指示（#3944）。**書くのは daemon だけ**（`POST /release-check/ai-redo`。CLI は `tools/autopilot/bin/release-ai-redo`）。AI の回の判定は目印より後の結果だけで行う（`aiReleaseStartRound`） | `planReleaseAiRedo` — 同じ N の Bot の目印があれば書かない。AI の回のあいだ・観点が無いときは書かない |
| `<!-- autopilot-release-reply round=N -->`（`replyMarker`・`release-reply.js`） | 確認の画面の［気になる］と気づきへの、AI の返事（#6079）。2 行目に JSON（返事の要るものと、返事）。**書くのは release-check の worker とセッションの AI**（`bin/release-reply`。Bot の名義） | 人間の答えの round ごとに 1 つで、書き足す（`stickyUpsertPlan`）。Bot のものだけを読む。そろったかは `replyStatus` の 1 か所で決め、残りがあれば `answerTurn` は `reading` のまま・`releaseMerge` を出さない。板には、更新の新しい 10 件のコメントから載せる。小さな PR（#6119）では、答え（`autopilot-release-review`。後ろに `autopilot-release-check`）と返事を、Issue でなく **PR の会話**に置く。書くのは答えが daemon、返事が address-review の worker |
| `<!-- autopilot-release-recheck round=N from=… to=… points=R2,… -->`（`recheckMarker`・`release-version.js`） | 人間の回の途中で、観点に関わる所が変わったときの、確かめ直しの頼み（#6078）。**書くのは daemon だけ**（`startRecheck`。書いてから 🙋 を外す） | `pendingRecheck` — 済みの目印が無く、同じ `to` で同じ観点を含む頼みがあれば書かない。これが残っていると `releaseCheckMode` は `recheck` を返す |
| `<!-- autopilot-release-rechecked round=N to=… -->`（`recheckedMarker`・`release-version.js`） | 上の頼みが済んだ目印（#6078）。**書くのは release-check の worker** | 同じ目印があれば書かない。`to` までの頼みが済みになる |
| `<!-- autopilot-release-notyet round=N head=… n=K -->`（`askComment`・`release-approve.js`） | 全部 OK のあと、人間が［まだ出さない］に書いた理由（#6080）。2 行目に JSON。**書くのは daemon だけ**（`notYetOnce`。書いてから 🙋 を外す） | 案がまだ無いあいだ `releaseCheckMode` は `plan` を返す（`pendingAsk`。渡すのを取り消した `release-handover state=undone` があとにあれば返さない）。同じ理由・同じ版のものが残っていれば書かない。小さな PR（#6120）では **PR の会話**に置き（`screenNotYet`）、読むのは `openNotYet` |
| `<!-- autopilot-release-plan round=N head=… n=K -->`（`planComment`・`release-approve.js`） | 上の理由への、代わりの案（#6080）。**書くのは release-check の worker**（`bin/release-plan`） | 同じ n は置きかえる。画面に出すのは、いまの版のものだけ。小さな PR（#6120）では **PR の会話**に、address-review の worker が直したあとの版で書く（`--pr`） |
| `<!-- autopilot-release-reopen round=N from=… to=… -->`（`reopenComment`・`release-approve.js`） | マージを待つあいだに版が変わり、関わる観点があるので受け入れ確認に戻した（#6080）。**書くのは daemon だけ**（`settleApproval`。書いてから 🙋 を外す） | 同じ `to` があれば書かない。これより前の理由には案を求めない |
| `<!-- autopilot-release-left items=5:R2,… -->`（`release-left.js`） | 確認が済む前にマージされ、残った気になる所をフォローアップの EPIC に移した（#6080）。**書くのは daemon だけ** | 書いてあるものは、もう一度移さない |
| `<!-- autopilot-task run=… at=… next=… state=S sha=… -->`（`taskMarker`・`task-issues.js`） | タスクの Issue（Kind=Task）のゴーサイン・開始・結果のコメントの 1 行目（#4644）。次の予定・回数・始めたかどうかの正。**書くのは daemon だけ**（`task-issues-io.js`） | `taskStepPlan`（Bot の最後の目印と 🙋 と本文の sha256）。始める前に、最後に 🙋 を外した人も見る（`hitlReleasePlan`・#5042）。`running` が残っていて worker がいなければ、もう一度は動かさない。組みこみは結果のコメント 1 つを書きかえる（#4646） |
| `<!-- autopilot-task-migrated id=… -->`（`MIGRATED_MARKER_PREFIX`・`builtin-tasks.js`） | 以前の手元の定義から移したタスクの Issue の本文の 1 行目（#4646）。`bin/autopilot-tasks-to-issues` が下書きに入れ、**人間が Issue に貼る** | `taskMigrationPlan`（書きこみの権限がある人間が作った同じ id の Issue があれば、下書きを出さない） |
| `<!-- autopilot-task-release-refused -->`（`task-issues.js`） | 質問・頼みの答え待ちのタスクで、🙋 を外したのが書きこみの権限がある人間でなかったときの説明（#5042）。**書くのは daemon だけ** | 書くたびに 🙋 を付け直すので、また外されるまで次は書かない。機械は読まない |
| `<!-- autopilot-task-host dir=… -->`（`HOST_MARKER_PREFIX`・`task-issues.js`） | タスクの結果のコメント（`asked`）の 2 行目。ホストへの頼みの置き場（#4645）。**書くのは daemon だけ** | `latestHostHandoff`（同じ回の最後の結果のコメントの 2 行目だけを読む） |
| `<!-- autopilot-task-last who=… what=… -->`（`task-issues.js`） | タスクの結果のコメント（`done`）の 2 行目。用意のあと、人間かホストが最後にすること（#6138）。**書くのは daemon だけ** | `taskLasts`（済んだ回より後の、Bot のものだけを読む）。🙋 は付けない |
| `<!-- autopilot-task-last-done run=N -->`（`task-issues.js`） | 上のことを、N 回目まで人間が済ませた記録（#6138）。**書くのは daemon だけ**（`POST /tasks/last-done`） | 同じ回まで済んでいれば書かない |
| `<!-- autopilot-task-host-missing dir=… -->`（`hostMissingMarker`・`task-issues.js`） | `RESULT.md` が無いまま 🙋 が外れたときの説明（#4645）。**書くのは daemon だけ** | 同じ `dir` の目印があれば書かない（🙋 は付け直す）。これより後の人間のコメントは、`RESULT.md` の代わりの答えとみなす |
| `<!-- autopilot-task-invalid sha=… -->`（`taskInvalidMarker`・`task-issues.js`） | タスクの Issue の予定を読めないときの誤りの説明（#4644）。**書くのは daemon だけ** | `hasTaskInvalidComment` — 同じ本文（sha256）の目印があれば書かない |
| `<!-- autopilot-learnings-reason-request issue=N -->`（`LEARNINGS_REASON_REQUEST_MARKER`・`learnings.js`） | 学びの PR で、変えた・捨てた理由を人間に頼むコメント（#5055）。**書くのは daemon だけ**（`handOffLearningsPr`） | `findLearningReasonRequest` — Bot の同じ目印があれば書かない。これより後の人間のコメントを `selectLearningReasonAnswers` が選び、扱った ID は `handled-instructions` に残す |
| `<!-- autopilot-turn state=S at=… fixed=… pr=N url=… note=… -->`（`TURN_MARKER`・`epic-turn.js`） | EPIC の Issue の「だれの番か」の印（#6030）。**書くのは、セッションの AI（`bin/epic-turn`）と、人間が「答えた」を押したときの daemon**。worker は書かない | コメントは 1 つで、書きかえる（`stickyUpsertPlan`）。Bot のものだけを読む（`latestTurn`）。板には、更新の新しい 10 件のコメントから載せる |
| `<!-- autopilot-screen-sort kind=K head=… -->`（`renderSortComment`・`screen-sort.js`） | 小さな PR の画面の確認の分け（PR へのコメント・#6117）。2 行目に JSON（理由・見る点・一度でも「人間が先に見る」になったか・いつ本番に出るか・画面を撮り終えた版 `shot`・人間が画面の確認に替えた印 `chosen` と、もとの分け `from`）。**書くのは daemon だけ**（`recordSort`・`recordShot`・`switchOnce`） | PR に 1 つで、書きかえる（`stickyUpsertPlan`）。Bot のものだけを読む（`latestSort`）。review / address-review の done を DoD（画面を撮る段）へ移すかを `planShot` が決めるのに使う |
| `<!-- autopilot-screen-left issue=N -->`（`screen-check-io.js`） | 小さな PR が直しの途中でマージされ、残った言葉を Issue #N にした印（PR へのコメント・#6119）。**書くのは daemon だけ**（`keepWords`） | Bot の同じ頭のコメントがあれば、もう作らない |
| `<!-- autopilot-untrusted-issue -->`（`UNTRUSTED_ISSUE_MARKER`） | 外部の人が書いた Issue・本文を外部の人が書きかえた Issue（タスクの Issue では、Bot が書いたものも・#5042）を、worker を起こさずに Blocked にしたときの説明（#2901）。**書くのは daemon だけ**（`checkIssueTrust`） | `hasUntrustedIssueComment` — Bot の同じ目印があれば書かない（Blocked にはする） |
| `<!-- autopilot-outside-text at=… -->`（`OUTSIDE_TEXT_MARKER`・`outside-text.js`） | 外の人の文に当たって止め、ホストに渡したときの説明。文は写さない。**書くのは daemon だけ**（`handOverToHost`） | `hasOutsideComment` — 同じ見つけ方（だれが・どこに）の Bot の目印があれば書かない |
| `<!-- autopilot-host-turn state=working\|done -->`（`hostMark`・`host-turn.js`） | ホストの AI が、ホストへの頼み・workflow の push を引き取った・済ませた知らせ（#6032）。**書くのはホストの AI だけ**（`bin/bot-gh issue comment`） | 止まった時刻より後の、Bot の最後の目印だけを読む（`hostState`）。何度書いてもよい（動きとして数える） |
| `<!-- autopilot-away-notice -->`（`NOTICE_MARKER`・`away.js`） | 席を離れているときに、人間の番をスマホに知らせるコメント（#6122）。1 行目の次に `@login`。**書くのは daemon だけ**（`awayStep`） | 書いたコメントの id と番を `away.json` に覚え、同じ番は 1 回だけ（`updateSeen` の `told`）。番が済んだら書き直し（`@` を外す）、全部済んだら消す（`tidyPlan`）。機械は本文を読まない |
| `<!-- autopilot-late-answer issue=N round=R -->`（`lateMarker`・`github-answers.js`） | 先に届いた答えで進めたあと、GitHub に書かれた答えへの「先の答えで進めています。」（#6122）。**書くのは daemon だけ**（`replyLateAnswers`） | `settled-answers.json` の `replied` で、1 つの質問に 1 回だけ。24 時間で覚えを消す |

**目印は autopilot の Bot が書いたものだけを信じる**（#2900）。daemon はコメントを `listIssueComments`（書いた人を残し、
`screenComments` で信用しない書き手のものを捨てる）からだけ読み、コメント・レビューの書き手の判定は `isTrustedAuthor`
（書きこみの権限がある人 + Bot）1 つを通す。「Bot でない = 人間」で判定する新しいコードを書かない。
Bot かどうかも login の名前だけで比べない（同じ名前の User でなりすませる）。`isAutopilotBot` / `isCiBot` を使う
（種類が Bot であることが必須・id が分かれば id でも比べる）。書いた人の無いコメントは信じない側に倒す。

新種のマーカー付きコメントを追加するときも同じ形（マーカー定数 + 判定純粋関数 +
upsert/skip 計画を phases.js に、I/O を project.js/daemon に）にする。

## 機密のサニタイズ

worker のエラー理由・watchdog の失敗理由など**コマンド出力由来の文字列を GitHub に
surface するときは必ず `sanitizeForSurface`（`phases.js`）を通す**（トークン・API キー・
JWT・PEM・URL クエリを redact、600 字で切り詰め。URL クエリは、決まった `utm_` だけで値が短い英小文字・数字のときだけ残す）。新しい「GitHub にエラーを書く」経路を
追加するとき、この関数を通さない実装は逸脱。生ログはローカル（daemon ログ / worktree）で
確認する運用。
