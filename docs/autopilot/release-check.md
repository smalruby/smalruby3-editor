# autopilot — リリース確認（分解済み EPIC の最後の確認）

> autopilot の全体は [`README.md`](README.md)。確認ページ・作業机の行・ダイアログの画面は [`screens/release-page.md`](screens/release-page.md)。
> 人間に相談するかの線引きと、相談に書く評価は [`consultation.md`](consultation.md)。

EPIC は topic ブランチに sub-issue の PR を集め、最後に人間がプレビューで確かめて develop へ出す
（`.claude/rules/topic-branches.md`）。この最後の確認を autopilot が手伝う。判断は `src/release-check.js`（純粋関数）、
daemon とのつなぎ・HTTP は `src/release-check-http.js`、段のプロンプトは `prompts/autopilot-release-check.md`。

## 1. 入る

🧭 トラッカー（In Progress / EPIC Decomposed）で、sub-issue が全部済んだか、残りが
リリース後の作業だけになったら、daemon がボードを更新したあと
AI Status を **Release Check** にする（`releaseCheckReady` / `selectReleaseCheckEntries`。ボードの値と、dispatch の計画で
既に読んだ本文のキャッシュだけで決め、追加の read はしない。担当がほかの人でボードに載らない子があるときは入らない）。
リリース後の作業とみなすのは、**`🚀 after-release`** ラベルの付いた子と、自分の親 EPIC を `autopilot-after:` で
待っている子（本文のキャッシュがあるときだけ）。decompose は「develop に出してからする作業」の sub-issue に
`🚀 after-release` を付ける（`prompts/autopilot-decompose.md`）。🙋 の有無は問わない。分解済みの EPIC は決まりどおり 🙋 を付けたままのことが多く（`.claude/rules/human-wait.md`）、そのときは入った時点で人間の番になる。「確認の結果を書く」のダイアログの **「AI に観点をまとめてもらう」** で 🙋 を外すと 2. に進む。

## 2. 観点をまとめる

release-check フェーズが topic → develop の PR とプレビューの URL を探し、EPIC の本文・
決めたこと・sub-issue の DoD・見送った指摘・関係する docs の方針から、番号付きの確認の観点（`### R1. <題>` …
「どこを開いて何をすると、どうなれば OK か」）を、トラッカーに目印付きのコメント
`<!-- autopilot-release-check round=N -->` で書く（同じ round があれば PATCH）。続けて **確認ページ**（claude.ai の
artifact）を 1 枚作り（[`screens/release-page.md`](screens/release-page.md)）、観点のコメントにリンクを入れる。終わったら 🙋 で人間に渡す。
観点を書く前に **`tools/autopilot/bin/preview-status --pr <topic → develop の PR>`** でプレビューができているか
（PR が競合していないか・`preview-deploy` が成功したか・URL が開けるか）を確かめる。まだなら
`**プレビュー**: まだありません — <理由>` と書き（`releasePreviewLine`）、**開けない URL を「確かめる場所」として
人間に渡さない**（観点だけを先に出す）。

## 3. 人間が確かめる

モニターの「作業机」の行（札「🚀 リリース確認」）のボタンが **「確かめる」** になる。押すと、モニターの中に確認の画面が開き、
観点ごとに合意した絵といまの画面を見比べられる（[`screens/release-page.md`](screens/release-page.md) の「モニターの中の確認の画面」）
（確認ページがまだ無いときは、プレビューへのリンクと、確認の結果を書くダイアログを出す）。
観点ごとに［よい］［気になる］を選び、［気になる］には言葉を書いて、**［答えを送る］を 1 回押すと AI に届く**
（「AI に渡す」を押す必要は無い。AI の番のあいだは答える所が閉じ、理由が出る）。
claude.ai の確認ページ（⋯ の「📄 確認ページを開く」）でも答えられる。そのときだけ、送ったあとに ⋯ の
**「✨ 確認ページの答えを AI に渡す」**（トラッカーの 🙋 を外す、でも同じ）を押す（`POST /delegate`）。両方で答えたら、先に届いたほうを使う。
渡したあとは、worker が答えを読み、`<!-- autopilot-release-review round=N -->` のコメントを Bot で書いてから 4. に進む。
**答えを送る前に渡したとき**（ページの答えが下書きのまま・同じ round の結果も PR のまだ受けていないレビューも無い・
観点を書いたあとに子が足されていない・`releasePageUnanswered`）は、worker は観点をまとめ直さず、トラッカーに「確認ページの答えがまだありません。答えを送ってから、
もう一度渡してください」と書いて 🙋 を戻す。
AI といっしょに確かめるときは、セッションで「リリース確認 #<EPIC>」と頼む（スキル `.claude/skills/release-check/SKILL.md`。
AI が観点を 3〜5 件ずつのまとまりにして画面を動かし、人間の判定を確認ページに書く。書いたあとは**セッションの AI が daemon の
`POST /delegate` で AI に渡す**。daemon が動いていない・断られたときだけ、人間に ⋯ の「確認ページの答えを AI に渡す」を頼む）。
**モニターのダイアログ「確認の結果を書く」も残す**（確認ページが開けないときの予備。⋯ の「✨ 確認の結果を書く」）。
ダイアログは観点のコメントを整形して見せ、観点ごとに **OK / NG** と
メモ、全体のコメントを書ける（`GET /release-check?issue=N` で押したときだけトラッカーのコメントを 1 回読む）。
「送る」で `POST /release-check/review`。daemon は結果を `<!-- autopilot-release-review round=N -->` のコメントとして
Bot で書いてから 🙋 を外す（同じ round の結果は二重に書かない・`planReleaseReviewPost`。確認ページとモニターの両方から
送っても、先に書いたほうだけが残る）。

## 4. 結果を受ける

release-check が結果を読み、NG とコメントの指摘、確認ページの決定待ちで「推奨でよい」以外を選んで
直しが要るものごとに EPIC の sub-issue を作る（決定待ちの目印は `point=D1` など。本文の行頭に
`autopilot-base: <topic ブランチ>`、目印 `<!-- autopilot-release-ng epic=E round=N point=R1 -->` で二重に作らない・
`planReleaseResult`）。daemon が sub-issue を Sprint Backlog / Kind=Issue にし、トラッカーは EPIC Decomposed に戻る。
**topic の無い EPIC**（子がどれも `autopilot-base:` を持たず、develop へ直接入ったもの）は、sub-issue を作る前に
release-check が **develop から topic を作る**（`releaseTopicPlan`・#3003）。名前は EPIC の題の範囲から
`topic/<範囲>-<EPIC>`（範囲が無ければ `topic/epic-<EPIC>`。範囲が `autopilot` なら子の head と取り違えないよう
`topic/autopilot-epic-<EPIC>`・`releaseTopicBranchName`）。子の本文に `autopilot-base:` があるか、同じ名前のブランチが
もうリモートにあれば作らない。作るのは Bot（`bin/bot-git push origin origin/develop:refs/heads/<topic>`）。直しの子の本文に
その topic を書くので、それ以降の round と daemon の `epicTopicBranch` はその子から topic を取れ、直しが topic にマージされると
daemon が topic → develop の draft の PR を作る。push が失敗してリモートにも無いときは、sub-issue を作らずにエラーで止まる
（無いブランチを base にした子は worktree を作れないため）。round 1 の観点にはプレビューが無い（topic → develop の PR が無く、
変更はもう develop に入っている。`release-page-render` の `--pr` は省く）。次の round から topic のプレビューになる。NG の直しは同じ EPIC の sub-issue にする。
**後回し**（観点は OK だが気になる点を後で直す。確認ページの OK のメモ・決定待ちやコメントで「後で」とされたもの。
`planReleaseResult` の `later`）は、この EPIC の確認を止めず、**「<EPIC> のフォローアップ」の EPIC の子**にする
（下の「フォローアップの EPIC」）。

作った子が全部済むと、1. から次の round になる。全部 OK なら topic → develop の PR の本文を更新して 🙋 で人間に返す。
受けたことは `<!-- autopilot-release-result round=N -->` で残す。
**topic → develop の PR に人間が直接書いたレビュー・コメント**（Request changes・レビューの本文・行コメント・
PR のコメント。Bot のものは読まない）も、この段で結果として受ける（`selectPrFeedback`）。直してほしいことごとに
EPIC の sub-issue を作り（本文に目印 `<!-- autopilot-release-pr epic=E ref=review-<id> -->`。行コメントは
`review-comment-<id>`、PR のコメントは `comment-<id>`）、直すことが無かったものは結果のコメントに
`<!-- autopilot-release-pr-seen refs=... -->` で残す。どちらも次から読まない（`handledPrFeedbackRefs`。時刻や
状態ファイルでは管理しない）。段に入る合図は今と同じ**トラッカーの 🙋 を外したときだけ**（PR に書いただけでは
動き出さない）。PR の 🙋 は合図にしない（topic → develop の PR は autopilot の head ブランチではないので、daemon は
🙋 を投影しない）。子が残っているあいだに書いたレビューは、そのときは動かず、リリース確認に入ってから
未対応のものとして受ける。モニターのまだ受けていない結果が無いとき（PR のレビューだけを受けるとき）は
`autopilot-release-result` の目印を書かず（あとで書かれたモニターの結果を取りこぼさないため）、作るものが無ければ
続けて観点をまとめる。

### フォローアップの EPIC（#3905）

元の EPIC 1 つにつき 1 つ。`tools/autopilot/bin/epic-followup` が探し・作り・子を足す
（判断は `src/epic-followup.js`）。

- `find <EPIC>` は探すだけ、`ensure <EPIC>` は無ければ作る、`add <EPIC> <Issue>...` は子を足す。フォローアップの EPIC そのものを
  渡すと元の EPIC に読みかえる（フォローアップのフォローアップを作らない）。
- 探すのは、開いている Issue の本文の印 `<!-- autopilot-followup-epic of=#N -->` か題の「（#N）のフォローアップ」
  （Bot かメンバーが作ったものだけ）。題だけで見つけたものには印を足す。二重に作らない。
- 作るときは、題 `feat(<範囲>): <元の題>（#N）のフォローアップ`・本文（印・進め方・「## 子」）・担当は元の EPIC と同じ・
  topic は `epic-topic ensure`（develop から）。**元の EPIC の sub-issue にはしない**（元の EPIC の完了を止めない）。
- 子はフォローアップの EPIC の sub-issue にし（親があれば付けかえる）、本文の行頭を `autopilot-base: <フォローアップの topic>` と
  `autopilot-after: #<元の EPIC>` にする。元の EPIC の topic のコードの上で直すので、元の EPIC が develop に入ってから着手する
  （確認の途中に topic へマージされて、確認中の topic とぶつかる・変わるのを防ぐ）。
- topic は元の EPIC が develop に入る前に develop から作るので、daemon は子の新しいブランチを topic から切る前に、
  **独自のコミットの無い topic を develop へ早送り**する（`topicFastForwardPlan`・`fastForwardTopicBase`）。
- Project #4 のフィールドと 🙋 は daemon が書く。worker は結果の `followUps` に、フォローアップの EPIC を `mode:"epic"`
  （Kind=EPIC・Backlog・EPIC Decomposed・🙋）、子を `deferred`（Icebox・🙋 なし）で入れる。セッションが流した
  `epic-followup` は、何も付けなくても EPIC と足した子を同じ形で Project に入れる（付け忘れて、どの画面にも出ない EPIC ができたため）。
  worker の中では入れず、daemon は `--no-enroll` を付けて呼ぶ（書くのは daemon だけ）。
- はじめて入れるときだけ、列「段階」に `⏸ まだ設計できない` を入れ、列「EPIC なに待ち」に元の EPIC の番号を書く。人間に見せるだけの印で、あとから読まない・
  直さない。名前は `src/phases.js` の `EPIC_STAGE_FIELD`・`EPIC_STAGE_NOT_READY`・`EPIC_WAIT_FIELD`。
- **始めるとき**: Backlog のあいだも、子を足す・同じ元の EPIC のものを探して使い回すのは変わらない（開いている Issue の印で探し、Status を見ない）。
  リリース確認には入らない。人間と分け方を合意したら（`/epic-design` の「後続の EPIC」）、進める子を Sprint Backlog に、EPIC を
  **In Progress** に動かし、2 つの列も直す。AI Status は EPIC Decomposed のまま。Sprint Backlog に置いても何も始まらない。
- EPIC の子の PR のレビューで見送った follow-up も、同じフォローアップの EPIC の子にする（`autopilot-review.md` のステップ 5）。
- 子は topic に AI のレビューでマージされ、topic → develop の draft の PR ができ、子が全部済むとフォローアップの EPIC の
  リリース確認で 1 回にまとめて確かめる（ふつうの EPIC と同じ流れ）。

## 5. develop へのマージは人間が GitHub で行う

（#2544・#3259）develop のルールセットは人間の Approve を 1 つ必須にしているので、
Bot は develop 宛ての PR をマージできない。autopilot は確かめてから、人間に「Approve してマージしてください」と頼むだけにする。
全部 OK のとき、release-check は結果の目印を
`<!-- autopilot-release-result round=N allOk=1 pr=<PR> head=<SHA> -->` にし（`releaseResultMarker`。SHA は人間が確かめたときの
topic の head）、結果ファイルに `allOk` / `pr` / `headSha` を書く。daemon がそれを覚え（`tmp/autopilot-state/release-check-merges.json`）、
確認の画面に **「認める」** を出し（[画面の形](screens/release-page.md#認める)）、「作業机」の行の主ボタンを **「GitHub で Approve してマージする」** にする。
マージの時間の決まりは無い（本番へ出す時間はデプロイの側の Release Gate が守る・`.claude/rules/merge-and-release.md`）。

- **確かめは自動**。確認の画面を開いたとき・押せないあいだ 2 分ごと（窓が見えているときだけ）・［GitHub を開く］を押す直前に
  `POST /release-check/merge-check?issue=N` を呼ぶ。作業机の行のボタンは、押したその場で同じ確かめを通り、通れば PR が新しいタブで開く。
  確かめだけのボタンは無い。
- daemon はそのつどトラッカーのコメント・PR のレビューとコメント・sub-issue の本文・PR を読み直し（1 回に 8 回ほど）、
  `releaseMergeReadiness` / `planReleaseMerge`（`src/release-merge.js`）で確かめる:
  いちばん新しい round の結果が全部 OK で、そのあとに新しい観点・結果・PR のまだ受けていないレビューやコメントが無い
  （本文のある Approve は数えない）、PR が open・develop 宛て・コンフリクト無し・CI が全部通っている、PR の head が目印の SHA と同じ。
  Approve・マージはしない。書くのは、下の「版が変わったとき」の目印だけ。
- 通らなければ 409 で理由を返す。画面では［GitHub を開く］を押せなくして理由を出し、行では理由を出す（押し直すと、もう一度確かめる）。
- PR の Release Gate のラベル（`🕘 release: anytime` / `🏫 release: after-school`）からリリースの分類を読み、「押すと」「元に戻せるか」の文に使う
  （`approveWords`。行の注意は `releaseCategoryNote`）。名前は `scripts/release-gate-pr.mjs` に合わせる。
- 人間が GitHub で Approve してマージする（squash は使えない）。注意（`NOTE_TEXT`）も添える:
  `.github/workflows` などのファイルを含む（差分を読んでから Approve）・ファイルの一覧を全部読めなかった・PR が draft（人間の回が全部 OK なら daemon が外す〔`readyReleasePr`。確かめた版のままのときだけ〕。残っていたら、GitHub で「Ready for review」にしてから）。
- 確かめが重なったら（二重押し・ほかの窓の自動の確かめ）、走っている確かめと同じ結果を返す。ほかの操作を送っている途中・その EPIC で worker が走っているときは 409（`in-flight` / `busy`。「いまはできない」の断りなので、ボタンは押せるまま）。
- **マージを待っているあいだに版が変わったとき**（`settleApproval`。板の読み直し・確かめ・［まだ出さない］の前が同じものを通る）:
  関わる観点があれば `autopilot-release-reopen` を書き、🙋 を外して受け入れ確認に戻す（段は `collect`。関わらない観点の「よい」は引き継ぐ）。
  無ければ、いまの版で「全部 OK」の目印を書き直し、CI が通るまで押せないままにする（AI の worker は起こさない）。
- **［まだ出さない］**: 理由（`autopilot-release-notyet`）を Issue に書いて 🙋 を外す → 段 `plan` の worker が代わりの案（`autopilot-release-plan`・
  `bin/release-plan`）を返す → 人間の番に戻る。案が返ると、作業机・EPIC の流れ・表は「代わりの案が返りました」と出し、作業机の主ボタンは「確認の画面を開く」になる。CI の失敗・コンフリクト・確かめの途中でも、理由があれば送れる。版が変わると案は画面から消え、理由は Issue に残る。
- **残った気になる所**: 確認が済む前に人間が GitHub でじかにマージしたら、EPIC を閉じる前に、まだ直していない［気になる］・気づき・案を返していない理由を
  Issue にして、フォローアップの EPIC の子にする（`src/release-left.js`）。できないあいだは閉じるのを待ち、3 回だめなら、そう Issue に書いて閉じる。
- **人間が GitHub でマージしたら**、EPIC を終わらせる: ボードを更新したあと、Release Check の EPIC ごとに
  topic（子の `autopilot-base:` のキャッシュ）→ develop の merged な PR を 1 回探し、あれば `finishEpicMerge` で
  EPIC を Status=Close・AI Status 空にし、🙋 を外して Issue を閉じる（`applyReleaseMergedEpics` / `selectMergedReleaseEpics`）。
  覚えた PR があればその PR の状態を見る（1 件につき 1 回の read）。覚えた PR の出どころは次の 3 つ:
  - 全部 OK の材料（release-check の worker の結果。確認ページを使ったときだけある）
  - 下の「EPIC を閉じる」の材料
  - daemon が作った・直した topic → develop の PR（`applyEpicTopicPrs` が知らせた番号を EPIC ごとに
    `tmp/autopilot-state/epic-topic-prs.json` に覚える。EPIC を閉じたら忘れる）。子が全部閉じると子がボードから外れて
    topic の名前を数えられなくなるので、確認ページを使わずに人間が PR をマージしたときは、これで気づく。
    topic の名前を数えられるときは名前から探す（人間が PR を作り直してマージしても見落とさない）ので、これは使わない
    （確認の画面の「見ている版」と、版が変わったかの見張りも、この番号で PR を読む・[`screens/release-page.md`](screens/release-page.md)）
- `finishEpicMerge` は Issue を閉じてから Project を Close にする。閉じられなかったときは Project を動かさず、
  次のボードの更新で取り直す（閉じたあとに Project だけ失敗したら closed-reconcile がそろえる）。
- **予備の口「EPIC を閉じる」**: topic → develop の PR は merged なのに、Release Check でない EPIC が開いたまま
  （古い EPIC・途中で人間がマージした・閉じるのに失敗した）のとき、終端でない 🧭 トラッカーについて同じ read で見つけ、
  「作業机」の主ボタンを **「EPIC を閉じる」** にする（`selectEpicCloseOffers`。材料は daemon のメモリだけ）。
  確かめに開いたままの子の一覧を出す。押すと `POST /release-check/close?issue=N` で PR を読み直し（`planEpicClose`）、
  同じ `finishEpicMerge` で閉じる。**開いたままの子は閉じない**（リリース後の作業は EPIC が閉じるのを待って始まるもの。
  閉じるかは人間が決める）。Release Check でない EPIC は開いた子があり得るので、自動では閉じない。
- 確かめのファイルの一覧（メッシュ・workflow のファイル）は、REST でページを送って全部のファイルを読む
  （`gh pr view --json files` は 100 件で切れる）。`changedFiles` より少なければ、断らずに注意（`files-incomplete`）を添える。

![全部 OK の EPIC の行](screenshots/monitor-release-merge-row-light.png)

![代わりの案が返った EPIC の行](screenshots/monitor-release-plan-back-light.png)

![確かめが通らなかったところ（理由を出す）](screenshots/monitor-release-merge-refused-light.png)

どちらの段（まとめる / 受ける）かは、トラッカーの目印付きコメントと、PR のまだ受けていないレビュー・コメントの数だけで
決める（`releaseCheckMode`）。
プレビューの URL は段の結果（`previewUrl`）か、ダイアログを開いたときに覚えたものだけを行に出す（定期では取らない）。

## 回ごとの進め方

（人間の決め・2026-12-13・2026-12-17 #3911）**AI の回は autopilot が人間を待たずに行う**。AI の回は決まった数にせず、
**AI の結果の NG が 0 になるまで続け、上限（`AI_RELEASE_MAX_ROUNDS` = 4 回）に届いたら人間の回へ進む**。どこで終わったかは
トラッカーの結果のコメントから `release-check.js` の `aiReleaseEndRound` が決める（AI の結果で NG が 0 の round か上限の round。
人間の結果があればその前の round。判定は `isAiReleaseRound` / `isHumanReleaseRound`。AI の回を 2 回に決めていたころの EPIC も、
round 3 からの人間の結果で人間の回のまま読める。round 2 の AI の結果に NG があり、round 3 の観点がまだ人間の結果を待っている EPIC は、
新しい決まりどおり round 3 も AI の回になり、🙋 を外すと AI が確かめる（`verify`））。子が全部済んで Release Check に入れるとき、daemon がトラッカーの 🙋 を外し、release-check の worker が
観点をまとめる（`collect`）→ headless の Playwright でプレビューを確かめて AI の結果を書く（`verify`。結果のコメントは
`bin/release-page-answer.js --source ai` で「AI（autopilot）がプレビューで確かめた」と書く）→ 結果を受けて NG ごとに直しの sub-issue を作る、
までを続ける。verify でプレビューが無い（topic → develop の PR が競合・CI が落ちた・20 分待ってもできない）ときは、確かめずに
🙋 で返す。返す前に `tools/autopilot/bin/release-verify-blocked` が、トラッカーへ理由・関係する PR（topic → develop、競合なら
develop を取りこむ PR）・人間がすれば先へ進むことを `<!-- autopilot-release-verify-blocked round=N state=S -->` 付きで書く
（`renderReleaseVerifyBlockedComment`。同じ round・同じ理由のコメントがあれば書かない・`planReleaseVerifyBlockedPost`・#3599）。
round 1 は主に機能性、round 2 からは前の観点を全部引き継ぎ、前の直しが効いたかと、直したところの周りの状態を合わせて
ペルソナの問いで確かめ直す。AI の回で全部 OK なら AI の回はそこで終わり、マージの案内をせずに次の round（人間の回）の観点をまとめる。
上限に届いて終わったときは、残っている NG（`aiReleaseSummary`）を最初の人間の回の観点のコメントの冒頭に書く。
**AI の回が終わった次の round から**（人間の回）は観点をまとめて 🙋 で人間に渡し、
セッションの AI が組ごとに headless で画面を動かし、観点ごとに画面を撮って確認ページに載せる。コンテナではできるところまででよく、画面だけで決められないもの（本物のログイン・音など）は、
**ホストの AI のセッション**が引き継ぎ、人間といっしょに受け入れ確認をする。
人間はページで画面を見ながら判定する。手順の正は `.claude/skills/release-check/SKILL.md`。

## AI の回からのやり直し

（#3944・人間の決め 2026-12-17）人間の回に入った EPIC（古い決まりで AI の回を終えたものなど）を、
人間に相談する前に autopilot がやりきるよう、**AI の回からやり直せる**。

- **口**: モニターの行の ⋯「🔁 AI の回からやり直す」か、`tools/autopilot/bin/release-ai-redo <EPIC>`（動いている daemon の
  `POST /release-check/ai-redo?issue=N` に頼む）。受けるのは、Release Check で 🙋 が付いた人間の回の EPIC だけ
  （AI の回のあいだ・観点がまだ無い・worker が走っているとき・Status が In Progress でないとき（409 `halted`）は断る）。
- **daemon がすること**: トラッカーに Bot の目印 `<!-- autopilot-release-ai-redo from=N -->`（N = いちばん新しい観点の round + 1）を書き、
  🙋 を外す（書くのも外すのも daemon・単一ライター。同じ N の目印があれば書かない・`planReleaseAiRedo`）。目印は Bot が書いたものだけを読む。
- **そのあとの流れ**: round N から、上の AI の回をもう一度行う。`aiReleaseStartRound` が N を返し、`aiReleaseEndRound`・
  `isAiReleaseRound`・`isHumanReleaseRound` は**目印より後の結果だけ**で判定する（目印より前の AI の結果の NG 0 では終わらない）。
  上限は N から数えて `AI_RELEASE_MAX_ROUNDS` 回（`aiReleaseLastRound`）。round N の観点は、それまでの全部の観点（人間の回の観点を含む）を
  引き継ぎ、AI で確かめられるものは全部 AI がペルソナの問いで確かめる。NG は後回しにせず直しの sub-issue にし、相談するものは
  `bin/autopilot-ask` で聞く。AI の回が終わったら、人間の回の観点を 3 つ（相談するもの・AI では確かめられないもの・最後の通しの確認）に
  まとめ直す。
- **答えの扱い**: 人間の回で**まだ送っていない**確認ページの答え（`answers/round-<N-1>` の draft）は使わない（`releaseCheckMode` が
  round N の観点をまとめる段にする）。人間が**送った**答え・モニターの結果は、先に受けて（result の段）直しの sub-issue を作ってから
  round N へ進む。やり直す前の人間の回の OK は引き継がない（`isValidCarryOver`）。
- 状態は増やさない（Release Check の 🙋 を外すだけ。state-machine の #16c → #16b）。

## AI の回では後回しを作らない

（#3911 の P1・P2。人間の決め・2026-12-17）既存の機能の直しは、不具合か UI・UX の改善なので、
少しでも問題だと感じたところは直す。

- AI は迷うもの・気になる点も NG にし、NG はすべて同じ EPIC の topic の直しの sub-issue にする（フォローアップの EPIC へ回すのは、
  [線引き](consultation.md#リリース確認の線引き)で「後続の EPIC へ出すもの」だけ）。
- 公開中の画面で前から起きていて、その EPIC の受け入れ基準に要らないもの（どのレッスンでも使う部品など）は、子にせず、人間に聞かずに
  後続の EPIC へ出す（`mode:"deferred"`）。決め方の正は [決め方の約束](decision-promises.md)の「公開中の画面も変わる直し」。
- [線引き](consultation.md#リリース確認の線引き)で「人間と相談するもの」（合意したストーリーが成り立たないもの）は、sub-issue にしたうえで、結果の `followUps` に
  `mode:"ask"`（`questions`・`reason`）で入れて daemon に返す（`createdSubIssues` には入れない・#4410）。daemon が Sprint Backlog + 🙋 で入れ、
  質問を Issue とモニターに出す。答えを待つあいだも、ほかの直しは止めない。
- AI が直したものは仕様として扱う。次の AI の回で、直したところと、その周りの状態をペルソナで確かめ、問題が無ければ OK にし、
  人間の回の観点には残さない。
- 人間の回の途中で topic の版が変わったら、変わった所に関わる観点だけを AI が確かめ直してから、もう一度聞く（段 `recheck`・#6078。決め方は `screens/release-page.md` の「版が変わったとき」）。
- 人間の回で［気になる］になった観点と気づきには、AI が 1 つずつ返事を書く（直す・直さない・ここでは直さない。`bin/release-reply`・#6079）。全部に付くまで先へ進まない。
  ［気になる］だった観点は、直さないものも、次の回に同じ題でもう一度出す（画面の形は `screens/release-page.md` の「AI の返事と、直したあとの見直し」）。
- 人間の回の観点は、**相談するもの・AI では確かめられないもの（本物のアカウントでのログイン・音 など）・最後の通しの確認**の 3 つだけにする。
  iPad・スマホの実機での確認は、人間に頼まない（`.claude/rules/working-practices.md`）。
- 人間の答えが AI のおすすめと違ったときは、理由を「次からはこう考える」の 1 行にして**ペルソナの学び**（`autopilot-learn --kind persona`）
  としてためる。たまったら、モニターの「📚 学び」と同じ流れで `docs/personas/README.md` の「人間の判断から分かったこと」に PR で足す（Q6）。

## 状態の表

（#3911 の P4）観点を作るとき、worker は画面ごとに状態の組み合わせ（参加の直後・移った直後・開き直し・期限切れ・
📌 あり / なし、授業日が今日・未定・過去、データが 0 件・1 件・たくさん、先生と生徒 など）を、観点のコメントの `## 状態の表` の節に並べる。
AI の回では組み合わせを全部確かめる。EPIC で新しい状態ができた（「移る」のような操作など）ときは、この表を必須にする。

## 見送った FYI の台帳

（#3911 の P6）大きめの FYI（振る舞いが変わる・設定値が増える・infra の変更が要る）の見送りは、人間に
確かめてもらわない。確認ページでは「記録（人間の判断は要りません）」の群（はじめから閉じて数だけを出す）に記録として残るだけにする
（`release-page.js` の `decisionTier` は、採らなかった指摘も `any` にする。人間に見せるのは「相談する」に当たるものだけ）。

- review の worker が FYI を見送るとき、`tools/autopilot/bin/autopilot-fyi-skip add` で台帳（main checkout の
  `tmp/autopilot-fyi-skips.jsonl`・gitignore 済み）に 1 行ためる。判断は `tools/autopilot/src/fyi-skips.js`（純粋関数）。
- **似たものをまとめる鍵**は `<分野>/<種類>`（`fyiSkipKey`）。分野は `.claude/rules/<area>/` と同じ名前（無ければ `general`）、
  種類は `FYI_CATEGORIES`（`wording`・`layout`・`state`・`consistency`・`a11y`・`performance`・`error-handling`・`naming`・
  `refactor`・`test`・`docs`・`security`・`other`）から選ぶ。文から機械的に作る鍵は言いかえで割れるので使わない。
- 同じ鍵の見送りが **2 回以上**（`DEFAULT_FYI_RECUR_THRESHOLD`）くり返したら、release-check が `autopilot-fyi-skip count --epic <N>`
  （`recurringFyiSkips`）で見つけ、「やること」として観点にする（相談するものとして人間の回に載せる）。同じ PR の同じ指摘の
  二重の記録は 1 回に数える。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
