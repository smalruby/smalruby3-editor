# autopilot — 人間の答えから学ぶしくみと、タスク（1 回・定期）

> **🆕 Smalruby 独自** — autopilot（`tools/autopilot/`）の機能。

EPIC 単位の確認（決定ページ）で人間が答えたことから、autopilot が次から同じ判断をできるようにする
「学び」と、決まった時刻に AI か決まったコードを動かす「タスク」（Kind=Task の Issue）の 2 つ。EPIC の無い単独の Issue は
これまでどおり扱う（学びもタスクも Issue の流れを変えない）。

## 学び

### 2 種類

| 種類 | いつためるか | 何をためるか |
|---|---|---|
| `intent`（人間の意図） | 決定ページで人間の答えが AI のおすすめと違ったとき | 理由を人間に聞き、そこから読み取った「次からはこうする」決まり |
| `review`（レビューの観点） | EPIC の前の人間との確認で、レビューで見るべきことが分かったとき | review が見るべき観点 |
| `persona`（ペルソナ・#3911） | リリース確認で、人間の答えが AI のおすすめと違ったとき | 「次からはこう考える」の 1 行。分野のファイルではなく `docs/personas/README.md` の「人間の判断から分かったこと」に足す（`learningTargetFile`） |

### 出どころ（`source.origin`・#4512）

人間の判断は多く出るのに、ためるのを人の手に任せていた・「理由が書いてあるときだけ」の条件があったため、学びがほとんど
たまらなかった。そこで、人間の判断を**理由が無くても粗い下書き**（`draft: true`）として自動でためる。下書きをきれいにするのは、
PR の前の見直し（下の「流れ」の 2）で、AI が関係する PR の全体を見てから行う。

| 出どころ | いつためるか | ためる所 | 種類 |
|---|---|---|---|
| `release-check` | リリース確認の**人間の回**で、観点を NG にしたとき（AI の回を通ったあと。AI の回は上限で NG を残して終わることもあるので、AI が OK にしたとは限らない） | 確認ページの答え（`bin/release-page-answer.js`）とモニターの「確認の結果を書く」（`release-check-http.js` の `recordReleaseDrafts`） | `persona` |
| `decision-page` | 決定待ちで、AI のおすすめと違う答え（別の案・コメント）をしたとき | 同上。セッションの決定ページ（autopilot スキルの E の 5）は `autopilot-learn --origin decision-page --ref "#<EPIC>/<Qid>" --draft` | `intent` |
| `monitor-answer` | モニターの質問で、おすすめ（`recommended`）と違う選択肢・メモだけの答えを選んだとき | daemon の `POST /answer`（答えを書けたあと・`answerHttpContext` の `onAnswered`） | `intent` |
| `judgment-check` | 迷った判断の確かめ（組み込みのタスク `judgment-check`）で、「AI の判断で合っている」以外を選んだとき。分野は質問の鍵（`<分野>/<種類>`）から取る | 同上（確かめの質問を置くとき、結果の `learnOrigin` で置き場に出どころを持たせる） | `review` |
| `address-review` | address-review が人間の Request changes・行コメントを扱ったとき | worker の結果の `learningDrafts`（daemon が結果を反映したあと・`recordResultDrafts`） | `review` |
| `manual` | 人の手でためたもの（出どころの無い古い学びも） | `autopilot-learn`・`POST /learnings` | 指定どおり |

- **同じ答えを 2 度ためない**: 出どころと ref（例 `#<EPIC>/r<round>/R2`・`#<Issue>/r<round>/<質問 ID>`・`#<Issue>/review:<id>`）の鍵を
  置き場の `.seen.json` に覚える（直近 5000 件）。学びを PR にして置き場から消したあとも鍵は残るので、同じ答えは戻らない。
  鍵の無い自動の下書きはためない。`autopilot-learn` も `--ref` を付けると同じ鍵で確かめる。
- **秘密は伏せる**: 人間のメモは `sanitizeForSurface` を通して短くする。個人の名前・本番のデータは自動では見分けられないので、
  見直しで AI が PR に書かないようにする（置き場は gitignore された手元のファイル）。
- **AI の答えはためない**: AI の回の答え（`--source ai`・AI の回の round）は人間の判断ではない。
- セッションの feedback（memory）は、公開しない話も入るので自動では写さない（手で扱う）。
- **出どころごとの件数**は `GET /learnings` の `byOrigin` と、モニターの「📚 学び」の「出どころ: …」に出る。
  見直しの PR にする数（いまは 5 件・`DEFAULT_LEARNINGS_PR_THRESHOLD`）は、この件数を 2 週間ほど数えてから人間と決める。

### 流れ

1. **ためる**: 上の「出どころ」の所が自動でためる。指揮役（autopilot スキルで動く Claude のセッション）も、決定ページの答えを反映したあと
   `tools/autopilot/bin/autopilot-learn`（daemon が止まっていても使える）か `POST /learnings` で 1 件ずつためる。
   置き場は gitignore された `tmp/autopilot-learnings/<id>.json`（1 件 1 ファイル）。毎回コミットしない。
2. **見直す**（#4488）: 5 件たまるか、いちばん古いものが 14 日たつと、モニターの「📚 学び」に
   「📝 学び N 件を見直して PR にする」が出る。押すと daemon が**学びの見直しの Issue**を 1 つ作る
   （題 `docs(autopilot): ためた学び N 件を見直す`・本文に学びの一覧ともとの場面へのリンク・id の印
   `<!-- autopilot-learnings-review ids=… -->`・Kind=Issue・Status=Backlog・🙋・担当は daemon の担当）。
   続けて worker（`prompts/autopilot-learnings-review.md`）が、学び 1 件ごとに**関係する PR の全体像**（元の EPIC・topic → develop の PR・
   問いと答えに出てくる Issue と PR・そのあとの人間の答え・すでにある決まり・**書く先のファイルの履歴**（`git log -p`）・関係する学びの ADR）を読み、なぜずれたか・本当の学びの候補・書く先・
   すでにある決まりとの重なりや食い違いを、ページ（artifact・テンプレートは `tools/autopilot/templates/learnings-review/`）にまとめる。
   前提が誤りで直した・消した決まりは、似た答えがまた来ても同じ形に戻さない（戻す案には、前の理由がいまは当てはまらない根拠を書く）。
   直したほうがよい学びが上、ずれの無いものは短く、最後に全部を通して見た学び（G1）。daemon が Issue に URL を書き、🙋 で人間に渡す。
3. **人間と話す**: 人間はページで学びごとに「採る・直して採る・考え直して・捨てる」を選んで「答えを送る」を押し、
   モニターの「📨 答えを送った」を押す。worker が答え（db の `answers/round-N`）を読み、`bin/learnings-review-page.js --answer` で次の段を決める:
   「考え直して」か答えていない行があれば、**同じ URL のページ**を直して次の回にする（前の答えとコメントは残す）。全部が決まったら次へ。
   すでにある決まりを直す案は、PR に入れずに Issue を作る（PR は `docs/` だけのまま）。
4. **PR にする**: daemon が合意した文だけを作業メモにして、worker（`prompts/autopilot-learnings.md`）に書かせる。PR の題は日本語、本文に
   学びごとのもとの場面・見直しの Issue・ページへのリンクと `Closes #<見直しの Issue>` を入れる。
   - **変えた・捨てた理由は ADR に残す**: すでにある決まりを変えた・消した学びと、捨てた・「書かない」にした学びがあれば、同じ PR に ADR を
     1 つ入れる（`docs/adr/README.md` の「学びを変えた・捨てた理由」）。作業メモでは「ADR に残す学び」の節に分けて渡す（`learningsAdrItems`）。
     `learned/*.md` とペルソナの docs には経緯を書かない。全部「捨てる」・「書かない」の回も、ADR だけの PR にする。
   - **理由を頼む**: PR ができると daemon が、人間の理由が無い学びを並べたコメントを PR に 1 回だけ書く（目印 `<!-- autopilot-learnings-reason-request`・
     `renderLearningReasonRequest`）。答えは任意で、無ければ ADR に「理由は聞いていない」のまま残る。
   - **渡し方**: daemon は PR を作った worktree を片づけ（ブランチは残す）、Issue と PR に 🙋 を付けて、見直しの Issue を Status=Review にする。
     人間が PR に理由をコメントして 🙋 を外すと、address-review が ADR に書き足して 🙋 で戻す（`selectLearningReasonAnswers`）。
     コメントだけでは動かない。Request changes も、ふつうの PR と同じく扱う。渡すのに失敗したら、次の「PR を開く」でやり直す。
5. **人間が GitHub で Approve してマージする**（#3259）: 同じボタンが「👀 PR #N を開く（GitHub で Approve してマージ）」になる。
   develop のルールセットは人間の Approve を 1 つ必須にしているので、Bot はマージしない。押すと PR を新しいタブで開き、
   daemon が CI と変えたファイルを確かめて欄に出す。PR が変えてよいのは `docs/` と `.claude/` だけで、
   それ以外が入っていたら「マージしてよい」とは出さない。人間が GitHub で Approve してマージしたあと、もう一度押すと、
   daemon がマージを見て PR に入れた学び（「捨てる」にしたものも）と見直しの記録を置き場から消す。PR が閉じられていたら記録だけ消し、学びは残る（もう一度 PR にできる）。

### 読むとき

- 置き場は `docs/autopilot/learned/<area>.md`。分野の名前は `.claude/rules/<area>/` と同じ。
  どの分野にも当てはまらないものは `general`。
- review と implement は、変えるファイルから `learnedRuleFilesFor`（`src/learnings.js`）で分野を出し、
  そのファイルだけ読む（`touchedRuleAreas` と同じ分け方。不要な決まりを読まない）。
- `.claude/` の下に置かないのは、root で動く worker が `.claude/` を書くと許可の確認で止まるため。

## タスク

タスクの定義・予定・結果は、すべて Issue（Kind=Task）に置く（EPIC #4430）。daemon の手元のファイルには持たない。

### タスクの Issue（Kind=Task）

Issue 1 つがタスク 1 つ。人間が GitHub だけで足す・直す・止めることができ、autopilot が動かなくても、本文を読めば人間が行える。

#### 人間の名義だけで動く

autopilot のコンテナは乗っ取られうる。乗っ取られると、Bot の名義で Issue を作る・書きかえる・🙋 を外すことが、だれにでもできてしまう。
決まった時刻に勝手に動くタスクがそれに従うと、外から好きな指示を入れられる。そこで、次の 3 つがどれも**書きこみの権限がある人間**のときだけ動かす
（Bot の名義は、autopilot 自身の Bot でも通さない。判断は `phases.js` の `issueTrustPlan` の `humanOnly` と `hitlReleasePlan`）。

| 見るもの | 違ったとき |
|---|---|
| Issue を作った人・本文を最後に書いた人 | 動かさずに Blocked + 🙋。理由と直し方をコメントする |
| 最後に 🙋 を外した人（始める直前に毎回見る） | 動かさずに 🙋 を付け直し、もう一度聞く。質問・頼みの答え待ちのときは、答え待ちのまま付け直す |
| 権限や履歴を読めない（通信の失敗など） | 決めつけずに見送り、次の tick でもう一度見る |

- 目的: 乗っ取られた Bot の名義だけでは、タスクを足す・変える・始めることができないようにする。
- 限り: 確かめるのはコンテナの中の daemon なので、daemon そのものを書きかえられたら効かない。そのときに頼るのは外の守り
  （develop の承認の必須・外への通信の制限・ホストに置いた権限）で、これはその手前の足しの守り。
- だから、モニターからはタスクを作る・ゴーサインを出す・質問に答えることができない（モニターの操作は Bot の名義で書くため）。どれも GitHub で行う。

#### 作り方

モニターの「🗓 タスク」の「＋ タスクの下書きを作る」は、題と本文を整えて、GitHub の「新しい Issue」の画面を開くリンクを出す（Issue は作らない）。
人間が GitHub で作り、下の 2 を行う。下書きを使わないときは:

1. Issue を作り、本文の**行頭**に予定を書く。残りの本文が「させること」になる。
2. `🙋 HITL` を付け、Project #4 に入れて **Kind=Task** にし（Status より先に Kind。空のままだと、ふつうの Issue として扱われる）、担当を、動かす daemon の担当にする（Status は Icebox・Close・Done のほかなら何でもよい）。

```text
autopilot-task-at: 2026-12-27 09:00        # 一度きり（JST）
autopilot-task-cron: 0 9 * * 1             # 定期（JST）。at とどちらか 1 つ
autopilot-task-where: host                 # 任意。ホストでしかできない作業
autopilot-task-weight: heavy               # 任意。並列の計画の重さ（heavy / light）
autopilot-task-builtin: seo-monthly        # 組みこみのタスクだけ。下の「組みこみのタスク」
```

- **ゴーサインは、作ったときと本文が変わったときだけ**。予定を待たずにすぐ、daemon が「これから行うこと・予定」をコメントし、🙋 を付けて聞く。
  人間が GitHub で 🙋 を外すと、予定が来るたびに聞かずに実行する。毎回聞くと、読まずに外す癖がつき、本当に見てほしい変更を見落とすため。
- **止める**ときは 🙋 を付ける（外すと、逃した回を重ねずに次の予定から続く）か、閉じるか、Icebox に置く。
- **`autopilot-task-builtin:` と `autopilot-task-where:` は一緒に書けない**。組みこみは daemon の中（コンテナ）で動くので、ホストでは行えない。
  一緒に書くと動かさず、どちらの行を消せばよいかをコメントして 🙋 で止まる。
- 「これから行うこと」は本文から予定の行（コードブロックの外の `autopilot-task-…:`）だけを除いたもの。ほかの `autopilot-…:` の行も、
  閉じた HTML コメントの後ろに文が続く予定の行も、worker に渡るので見せる（モニターも同じ）。予定の行の後ろの ` # 説明` は、行ごと見せない。
  worker には渡るので、させることは ` # ` の後ろに書かない。
  コメントではコードブロックに入れて、素の文のまま出す。Markdown として描くと、リンクの定義（`[//]: # (文)`）・使われていない脚注・
  コードブロックの始まりの行の文・表の余った列が画面に出ず、見えない指示にゴーサインを出してしまうため。そのかわり、リンクは押せない。
  GitHub はコードブロックを折り返さないので、長い行は横に送って読む（見出しにもそう書く。モニターは折り返す）。
  外したあとに本文が変わっていたら、実行せずにもう一度聞く（コメントの目印の sha256 で見る）。
- **結果**は daemon が同じ Issue にコメントする。一度きりは済んだら閉じる。定期は開いたまま次の予定を待つ。
- **質問・頼みが返ったら**、中身を結果のコメントに書き、🙋 を付けて開いたまま残す。人間が GitHub でコメントして答え、🙋 を外すと、同じ回の続きを行う。
- **ホストでしかできない作業**（`autopilot-task-where: host`、または worker が `assist` の `kind:"host"` を返したとき）は、worker が指示書を書き、
  daemon が結果のコメントに指示書のパス・sha256・ホストの Claude に貼る文を載せて 🙋 で待つ。人間がホストの Claude に貼り、`RESULT.md` ができたら
  GitHub で 🙋 を外す。worker が `RESULT.md` を確かめ、daemon がその回を済みにする（一度きりは閉じ、定期は次の予定へ）。
  それまで、同じ回をもう一度頼まず、次の回も重ねない。
  - **`RESULT.md` が無いまま** 🙋 が外れたら、worker を起こさずに 🙋 を付け直し、「結果がありません」と 1 度だけコメントする（できたら、また外す）。
  - `RESULT.md` なしで進めたい・頼みを取り下げたいときは、そのコメントのあとに、どうするかを書いてから 🙋 を外す。
  - worker が `RESULT.md` を確かめたうえで質問を返したら、指示書のディレクトリは残す。答えの続きの worker には、頼みが済んでいることを伝える。
  - `RESULT.md`・コメントに、秘密の値・本番のデータ・個人情報を書かない（手順の正は `.claude/rules/host-handoff.md`）。
- **失敗したら**、一度きりも定期も 🙋 で止める（一度きりをもう一度行うときは `autopilot-task-at:` を先の日時に書きかえる。定期は 🙋 を外すと次の予定から続く）。
  聞かずに動くので、止めないと失敗をくり返しても人間が気づかない。
  実行の途中で daemon が落ちたときも失敗にし、同じ回をもう一度は動かさない（どこまで済んだか分からないため）。
- 逃した回が何回あっても、動かすのは 1 回だけ。
- worker が指示として従うのは、本文と人間のコメントだけ。Bot のコメントは「資料」として分けて渡し、題は渡さない（題の変更は、だれが変えたかを見ていないため）。
- 次の予定・回数・始めたかどうかは **Bot のコメントの目印が正**。daemon の手元のファイルには持たない。状態の表は
  `state-machine.md` の「タスクの実行」。
- 作業の worktree は Issue ごとに作り、閉じる・Icebox に置く・担当や Kind を変えると消す（コミットしていない変更・push していない
  コミットがあれば残す。daemon の再起動をはさむと消えずに残ることがある）。
- worker の PR の本文は `Refs #<番号>` にする（`Closes` だと、マージで Issue が閉じて定期のタスクが止まる）。
- **並列の枠**: タスクどうしは、組みこみも合わせて同時に 1 つまで（`cfg.taskConcurrency`）。Issue の worker を先に計画し、残りの枠
  （全体の上限・重いものの上限・空きメモリ・CPU）で始める（daemon の `planExtraSlots`）。逆に、実行中のタスク・学びの PR の worker・
  現在地の job も Issue の計画の「実行中」に数える（`runningWorkersForPlan`）。重さは `autopilot-task-weight:` が先、無ければ本文から推測する（`taskWeight`）。
- することが無い tick は、Issue 1 つにつき REST を 1 回読むだけ。

`GET /tasks` の `issues` に、1 つの Issue が 1 行で入る（daemon が tick で読んだ控え。起動して最初の tick までは空）:

| 項目 | 中身 |
|---|---|
| `issue` / `title` / `status` | 番号・題・Project の Status |
| `state` | `scheduled`（予定を待つ）/ `waiting`（ゴーサイン待ち）/ `queued`（ゴーサインが出て、枠が空くのを待つ）/ `running` / `asked`（質問・頼みの答え待ち）/ `finished`（もう予定が無い）/ `held`（止めている）/ `invalid`（予定を読めない） |
| `heldBy` | `held` の理由: `hitl`（人間が 🙋 で止めている）/ `after`（`waitingOn` の Issue を待つ）/ `after-release` / `blocked`（Blocked + 🙋。聞いた・答えを待つ 🙋 のときは `waiting` / `asked` になる）/ `untrusted`（人間の名義でない。`why` に、だれが書いたか）/ `unavailable`（書き手を確かめられない） |
| `waitingOn` / `errors` | 待っている Issue の番号 / 予定の誤りの文（人間にそのまま見せられる） |
| `type` | `once` / `cron`。予定を読めていないとき（`held`・`invalid`）は null |
| `at` / `cron` / `where` / `weight` / `builtin` | 本文の値（`at` は ms epoch）。無ければ null |
| `run` / `nextRunAt` | 次に実行する回（待っている・実行中はその回）/ その予定（ms epoch。無ければ null） |
| `ask` | ゴーサイン待ちのときだけ `{run, text, cut}`。`text` はこれから行うこと、`cut` は長くて切ったか |
| `last` | 前回の結果 `{run, at, outcome: "done"\|"asked"\|"failed", summary}`。無ければ null |

応答の `issuesReady` は、起動してから 1 回でも読めたか（false なら「まだ読んでいない」、true で空なら「タスクが無い」）。

実行中の pane は `GET /tasks/log?id=issue:<番号>`。

例: 不具合の報告を毎朝確かめたいとき（本番のデータはホストにしか無いので `where: host` にする。以前の `bug-report-check` は、
止めてあり、コンテナからは読めないので移していない）:

```text
autopilot-task-cron: 30 8 * * 1-5
autopilot-task-where: host

ホストの Claude で /bug-report の「Phase 1: 未対応の報告を一覧する」を行い、新しい報告の件数だけを RESULT.md に書く。
報告の本文・名前・作品は書かない。
```

### 組みこみのタスク（`autopilot-task-builtin:`）

Issue の文を worker に渡さず、daemon が決まったコード（`learn-tasks.js` の `runBuiltinTask`）で行うタスク（`weekly-x-post` と `recheck` だけは軽い worker も起こすが、GitHub に書くのは daemon）。予定・ゴーサイン・結果は、
ほかのタスクと同じく Issue に置く。

| 名前 | 予定（JST） | Issue の数 | すること |
|---|---|---|---|
| `credential-expiry` | 月曜 8:30 | 担当ごとに 1 つ | Bot の鍵と読むだけの PAT の期限の見張り（下） |
| `judgment-check` | 平日 16:30 | 担当ごとに 1 つ | AI の迷った判断がたまったら人間に確かめる（`README.md` の「迷った判断の台帳」） |
| `seo-monthly` | 毎月 1 日 9:00 | 全体で 1 つ | 「SEO の月次」の人間待ちの Issue を作る（下） |
| `weekly-x-post` | 月曜 9:00 | 全体で 1 つ | 「今週のスモウルビー」の X の文案を入れた人間待ちの Issue を作る。文案は軽い worker（`autopilot-weekly-x-post`）が書く（下） |
| `recheck` | 毎時 20 分 | 担当ごとに 1 つ | 確かめ直す日が来た Icebox / Backlog の Issue を確かめる（#4287）。Issue ごとに軽い worker（`autopilot-recheck`）を起こすが、Status・🙋・目印のコメントを書くのは daemon。詳しくは `README.md` の「外のものを待つ Issue の確かめ直し」 |

- **ゴーサイン・止め方・人間の名義の確かめ**は、ほかのタスクと同じ（上の「タスクの Issue」）。
- **結果**のコメントは 1 つを毎回書きかえる（毎時のタスクでコメントを積もらせない）。聞いたコメントは、何に同意したかの記録として残す。
- 失敗しても 🙋 は付けず、**1 時間後**（次の予定のほうが早ければその時刻）にやり直す（月 1 回・週 1 回のタスクが、一時的な失敗で 1 回分抜けないように）。途中で daemon が落ちたら、同じ回を動かしなおす（どれも、何度動かしても同じ結果になる）。
- 重さは `autopilot-task-weight:` か軽い（本文の説明からは推測しない）。worker の画面は無い（`weekly-x-post` と `recheck` の worker を除く）。
- **autopilot を止めているとき**は、Issue の本文の「人間が手で行うとき」の手順だけで 1 回行える。手で行ったら（することが無かったときも）、日付と結果をその Issue にコメントする。題・本文・予定の正は `builtin-tasks.js` の `BUILTIN_CATALOG`。

#### 前に何をしたかを、どこから読むか

手元に記録のファイルを持たないので、再起動しても・別のコンテナに移っても、Issue から同じ答えになる。

| 知りたいこと | 以前の記録（`tmp/autopilot-tasks-state.json`） | いまの読み方（読む所） |
|---|---|---|
| 次の予定・回数・前回の結果 | `lastRunAt`・`lastOutcome`・`lastSummary`・`firstSeenAt` | タスクの Issue の、Bot の最後の目印と結果のコメント（`taskSchedule`・`latestTaskResult`） |
| 期限を知らせた Issue と、知らせた段 | `credentialAlert` | 開いた Issue を担当の目印で探し（`pickCredentialAlertIssue`）、段は本文の 2 行目とコメントの 1 行目の `<!-- autopilot-credential-notice … -->` から読む（`credentialNotices`） |
| 開いている確かめの Issue | `judgmentCheck` | Bot が作った開いた Issue を目印で探す（`pickJudgmentCheckIssue`）。聞いた判断は台帳の `asked` の印 |
| その月の SEO の Issue・先月の Issue | `seoMonthly.issues` | その月の目印か題で、閉じたものも探す（`findSeoMonthlyIssue`） |
| その週の X の文案の Issue | `weeklyXPost.issues` | その週の目印か題で、閉じたものも探す（`findWeeklyXPostIssue`）。前の週のもの（文案の worker に渡す）も同じ一覧から選ぶ（`pastWeeklyXPostIssues`） |
| 確かめ直しを待つ一覧（表示だけ） | `recheckWaiting` | daemon のメモリ（再起動のあとは次の回まで空）。次の日・回数の正は各 Issue の目印 |

探し方は 4 つとも同じ（`learn-tasks.js` の `findCandidates`）: 開いた人間待ちの一覧（`listOpenIssuesByLabel`。作った直後も出る）と、
題の search（`searchIssuesByTitle`。閉じたもの・🙋 を外したものも出るが、索引が少し遅れる）の両方を使い、Bot が作ったものだけを信じる。
片方が落ちてももう片方で探す。両方とも落ちたときは、逃すと間が空くもの（期限・月次・週次）は作り、`judgment-check` は聞かずに次の回に回す。

#### 組みこみのタスクの Issue を作る（古い定義から移す）

```bash
tools/autopilot/bin/autopilot-tasks-to-issues    # 作る題と本文の下書きを出す（何も書かない）
```

- 下書きを出すだけで、GitHub にも手元の定義にも書かない。Bot が作ったタスクは動かないので、**人間の名義で** Issue を作り、上の「作り方」の 2 を行う。
- 担当は `--assignee <login>` か環境変数 `AUTOPILOT_ASSIGNEE`。開発者が増えたときも、その人の担当で流すと、担当ごとの 3 つだけが出る。
- 人間が作ったものがもうあれば出さない（Bot が作ったものは、動かないので数えない）。閉じてあるものは、人間が止めたとみなして出さない（開きなおす）。
- 以前の手元の定義（`tmp/autopilot-tasks.local.json`）で止めた（`enabled: false`）・予定を変えた組みこみは、下の表のとおりに扱う。
  道具は、もうある Issue を閉じたり本文を書きかえたりしない（人間が決める）。手元の定義に残すものは、理由と直し方を流すたびに（dry-run でも）出す。

  | 手元の定義 | Issue が無い | Issue が開いている | Issue が閉じてある |
  |---|---|---|---|
  | 止めてある | 作らず、手元の定義に残す（外すと、次に流したときに止めたことが分からず、作ってしまうため） | 手元の定義に残す。止めるなら、その Issue を閉じるか 🙋 を付ける | 手元の定義から外す（Issue が閉じていることが「止めた」記録になる） |
  | 予定が Issue と違う | その予定で作り、手元の定義から外す（JST の cron でない予定は作らずに残す） | 手元の定義に残す。使うなら、Issue の本文の `autopilot-task-cron:` を書きかえる | 左と同じ。動かすなら、書きかえてから開きなおす |
  | 予定が Issue と同じ・予定を書いていない | 作って、手元の定義から外す | 手元の定義から外す | 手元の定義から外す |

- 残った項目が要らなくなったら（止めてあるものを動かしたい・Issue の予定のままでよい・🙋 で止めた・
  JST の cron でない予定を Issue に書き写した）、手元の定義からその項目を消す。
  残りが無くなったら、実行の記録も消す。
- 流す前に daemon を一時停止し（`POST /pause`）、終わったら再開する。Project に入れてから Kind と Status を書くまでのあいだに、
  daemon がふつうの新しい Issue として拾わないようにするため。
- 古い版の daemon が動いているときは断る（同じ月・週の Issue を二重に作らないように。再起動してから流す）。

#### 鍵と読むだけの PAT の期限の見張り（`credential-expiry`）

- worker の環境からは個人のトークン（`GH_TOKEN`）を落とす（`.claude/rules/autopilot/github-api.md`）ので、読むだけの PAT の
  期限は worker からは確かめられない。そのため daemon が `credentials-io.js` を直接呼んで確かめる。
- 期限の取り方（トークンや鍵の中身は読まない・出さない）:
  - 読むだけの PAT: `gh api --include rate_limit` の応答の頭 `github-authentication-token-expiration`（`rate_limit` は上限を消費しない）。
  - Bot の鍵: `~/.config/smalruby-bot/rotated-at`（取り替えた日）+ 90 日。無ければ `private-key.pem` の更新日時 + 90 日。
  - admin の PAT はコンテナでは扱わない（ホストのスキルで確かめる）。
- 残りが **14 日を切った**ものがあれば、daemon が人間待ちの Issue を作る（題名の例:
  「chore(security): Bot の鍵を取り替える（2027-03）」）。Project #4 に入れて「人間がする作業」の形
  （Status=Backlog・Kind=Issue・🙋 HITL・担当は `AUTOPILOT_ASSIGNEE`）にする。取り替えはホストのスキル `/rotate-credentials` で行う。
- 開いた Issue があれば作らない。残りが **7 日・0 日を切った**とき、またはその Issue で知らせていないもう一方が 14 日を切ったときだけ、
  その Issue にコメントを足す（同じ段・同じ対象で 2 度書かない）。
  どの対象をどの段まで知らせたかは、Issue とコメントの目印 `<!-- autopilot-credential-notice stages=<対象>:<段>@<期限>,… -->` に書く。
  期限も書くので、取り替えて期限が延びたものは、知らせていない扱いに戻る。目印の無い古い Issue は、14 日の知らせまで済んだとみなす。
  Issue が閉じられていて、まだ 14 日を切っていれば作り直す。
- 開発者ごとに daemon が動き、鍵も人ごとに別なので、それぞれの daemon が自分の鍵と PAT だけを見る（本文の 1 行目の目印
  `<!-- autopilot-credential-rotation assignee=<担当> -->` で分ける）。
- 判断は `credentials.js` の `credentialAlertPlan`（純粋関数）。手で確かめるときは `bin/credential-expiry`（`--json` もある）。

#### SEO の月次（`seo-monthly`）

- smalruby.jp と smalruby.app の SEO を、毎月 1 回
  「測る → 読む → 決める → 直す」で 1 年回す（人間の決定・2026-12-19）。記録は smalruby3-editor の Issue に置く。
- その月（JST）の人間待ちの Issue を作る。題は `chore(seo): SEO の月次（YYYY-MM）`。Project #4 に入れて「人間がする作業」の形
  （Status=Backlog・Kind=Issue・🙋 HITL・担当は `AUTOPILOT_ASSIGNEE`）にする。
- 本文はチェックリスト:
  - **測る**（ホストの Claude）: Search Console の語・ページごとの表示・クリック・順位、GA4 の検索から来た人・申し込みのリンクの押された数。
    Search Console と GA4 はホストでしか読めない（コンテナには Google のログインが無く、外への通信も絞っている）。
  - **読む**: 先月の直しが効いたか（先月の月次の Issue へのリンク）。
  - **決める**: 次に入れる案を 1〜3 個。人間は採否だけ。
  - **直す**: smalruby.jp は smalruby.github.com の PR、smalruby.app は smalruby3-editor の Issue。
  - 検索の数は公開の Issue に書いてよい。**個人を特定する値は書かない**（どちらも人間の答え・2026-12-19）。
- 同じ月の Issue は 1 つだけ。Bot が作ったその月の Issue を、本文の 1 行目の目印 `<!-- autopilot-seo-monthly month=YYYY-MM -->` か題で探し
  （上の「前に何をしたかを、どこから読むか」）、閉じられていても、あれば作らない。先月の Issue へのリンクも同じ探し方で入れる。
  これで、ほかの開発者の daemon が作ったその月の Issue が閉じられた・🙋 を外されたあとに、予定を逃した daemon が月の半ばに動いても二重にしない。
  開発者ごとに daemon が動いても月に 1 つにするため、目印に担当を入れず、探すときも担当で絞らない。片方が落ちてももう片方で探し、
  両方とも探せなかったときは作る（逃すと次は来月）。2 つの daemon が同じ分に動いて重なるときの二重はまれなので受け入れる（人間が片方を閉じる）。
- 判断は `seo-monthly.js` の `seoMonthlyPlan`（純粋関数）。

#### 今週のスモウルビー（`weekly-x-post`）

- 人間の個人の X のアカウントで毎週 1 回
  「今週のスモウルビー」を出す（人間の決定・2026-12-20）。その文案を入れた人間待ちの Issue を作る。**投稿は人間が行う**（AI は投稿しない）。
- 題は `chore(sns): 今週のスモウルビー（YYYY-MM-DD）`（その週の月曜日）。Project #4 に入れて「人間がする作業」の形
  （Status=Backlog・Kind=Issue・🙋 HITL・担当は `AUTOPILOT_ASSIGNEE`）にする。
- 材料は、先週（月曜 0:00〜日曜 23:59:59・JST）develop にマージした PR（GraphQL の search を 1 ページ 50 件・4 ページまで。
  変えたファイルつき・`listMergedPullRequests`）。変えたファイルのパスで分け、どれにも当たらない PR は外す:

  | 分け先 | パス |
  |---|---|
  | レッスン | `packages/` の中で、パスに `lesson` を含む |
  | クラス管理 | `packages/` の中で、パスに `classroom` を含む・`infra/smalruby-classroom/` |
  | 標準課題 | `assignments/` |
  | エディタ | そのほかの `packages/` |

  外すもの: `tools/`・`bin/`・`docs/`・`.github/`・`.claude/`・`scripts/`・ほかの `infra/`、テスト（`test/`・`*.test.*`）、
  `package.json`・`package-lock.json`、`.` で始まる設定のファイル。
- **文案は軽い worker が書く**（`prompts/autopilot-weekly-x-post.md`・フェーズ `weekly-x-post`）。材料から先生に役立つ変更を
  **1 つだけ**選び、何ができるようになったかを具体的に書く（決まった文だけでは中身が伝わらないため）。daemon が渡すのは、材料の PR の一覧・
  画像の候補・前に出した Issue の番号（4 つまで。同じ話をくり返さないため）。worker は結果を返すだけで、GitHub に書かない。
- 文案の決まりは、daemon が `normalizeWeeklyXPostResult` で検査する（テストで守る）:
  - 「今週のスモウルビー：」で始まる 1 段落。X の数え方（日本語は 2・英数字は 1・URL は 23）で、リンクとハッシュタグを含めて 200 まで。
    上限の 280 との差は、人間が足す「本人の一言」（日本語で 40 字）の余白。一言は人間が書き、AI は作らない。
  - Scratch の名前・教科書の出版社の名前・リンク・ハッシュタグ・`@` を書かない。元の PR が材料の中にある。
  - **エディタを変えた週に「画面は変えていません」と書かない**（公開の文で事実と違うことを言わないため）。
  - リンクは smalruby.app のページのパスだけを受け取り、`utm_source=x&utm_medium=social&utm_campaign=weekly` と
    `#スモウルビー #smalruby` はコードが付ける。
- worker が落ちた・文案が決まりに合わない・PR を読めなかったときは、決まった文案（`renderWeeklyXPostDraft`）で作り、そのことを本文に書く
  （週 1 回なので逃さない）。「授業で使う基本の画面と使い心地は変えていません。」は、エディタを変えた PR が無い週だけ入れる。
- **紹介するものが無い週は休む**（Issue を作らない）。使う人に見える PR が無いとき（worker も起こさない）と、worker が無いと答えたとき。
  理由はタスクの Issue の結果のコメント（モニターの「🗓 タスク」の前回の結果）に残る。
- 本文には、文案と元の PR・添える画像の候補（worker のおすすめと、材料の PR で足した・変えた `docs/**/screenshots/` の画像を 3 つまで）・
  材料の PR の一覧（題の `@` は人を呼ばないよう全角にする）・外した PR の数・確かめることのチェックリストを書く。
  投稿の 1 週間後に、ホストの Claude が表示とリンクのクリックの数を記録する項目を含む（X のログインはホストだけにあるため）。
- 同じ週の Issue は 1 つだけ。SEO の月次と同じく、本文の 1 行目の目印 `<!-- autopilot-weekly-x-post week=YYYY-MM-DD -->` か題で
  Bot が作ったものを探し、閉じられていても、あれば作らない（担当で絞らない）。
- 判断は `weekly-x-post.js` の `weeklyXPostPlan`・`selectWeeklyMaterial`・`pastWeeklyXPostIssues`・`normalizeWeeklyXPostResult`・`renderWeeklyXPostIssue`（純粋関数）。

## HTTP

| メソッド・パス | すること |
|---|---|
| `GET /learnings` | ためた学びの数・PR にできるか・ボタンの状態・出どころごとの件数（`byOrigin`） |
| `POST /learnings` | 学びを 1 件ためる（body: `{kind, areas, text, reason?, source?: {epic, question, recommendation, answer, origin?, ref?}, draft?}`）。`source.ref` があれば同じ鍵で 2 度ためない |
| `POST /learnings/pr` | 学びの見直しの Issue を作って見直しの worker を起こす。見直しの途中なら続きを進める（答えを読む・やり直す・合意した文で PR を作る）（`?force=1` で件数が少なくても） |
| `POST /learnings/check` | 学びの PR を確かめる（読むだけ。Bot はマージしない）。マージされていれば学びと記録を消す。開いていれば `{merged:false, ready, pr, url, reason}`（`ready` は CI と変えたファイルが通っているか） |
| `GET /tasks` | タスクの Issue（`issues`。形は上の「タスクの Issue」）と、確かめ直しを待つ Issue（`rechecks`） |
| `POST /tasks/draft` | タスクの Issue の下書きを返す（GitHub には書かない。body: `{title, prompt, at?, cron?, where?, weight?}`。`at` と `cron` はどちらか 1 つ・日本時間。`weight` は `heavy` / `light` で、本文に `autopilot-task-weight:` を書く）。応答は `{title, body, url, hasBody}`。`url` は GitHub の「新しい Issue」の画面（🙋 と担当つき）。本文が長いと `url` に入らず `hasBody` が false になるので、`body` を貼る |
| `GET /tasks/log?id=<id>` | 実行中のタスクの pane（`id` は `issue:<番号>`。組みこみは画面が無いことを返す） |

`GET` は手元のファイルとメモリを読むだけで GitHub に触らない。GitHub に触るのはボタンの操作だけ。

## 主要ファイル

| ファイル | 役目 |
|---|---|
| `tools/autopilot/src/learnings.js` | 学びの判断（純粋関数）: 分野のそろえ方・分け方・PR にしてよいか・マージしてよいか・見直しの Issue とページの行・答えから次の段 |
| `tools/autopilot/src/tasks.js` | タスクの予定の計算（純粋関数）: cron の読み方・次の実行・重さ・組みこみのタスクの名前 |
| `tools/autopilot/src/builtin-tasks.js` / `builtin-tasks-io.js` | 組みこみのタスクの Issue の題・本文・手で行う手順と、下書きの計画（純粋関数） / その I/O |
| `tools/autopilot/bin/autopilot-tasks-to-issues` | 組みこみのタスクと古い定義の、Issue の下書きを出す CLI |
| `tools/autopilot/src/learn-tasks.js` | 学びとタスクの I/O（置き場・worker の起動・組みこみのタスクの実行・HTTP） |
| `tools/autopilot/src/task-issues.js` | タスクの Issue の判断（純粋関数）: 本文の予定・目印・次にすること・コメントの文・`GET /tasks` の行 |
| `tools/autopilot/src/task-issues-io.js` | タスクの Issue の I/O（読む・聞く・worker を起こす / 組みこみを動かす・結果を書く・`POST /tasks/draft`） |
| `tools/autopilot/src/credentials.js` | 鍵と読むだけの PAT の期限の判断（純粋関数）: 頭の読み取り・残りの日数・知らせの段・Issue の題名と本文 |
| `tools/autopilot/src/credentials-io.js` | 期限の事実を集める I/O と `bin/credential-expiry` の本体 |
| `tools/autopilot/src/monitor-learn-tasks.js` | モニターの「📚 学び」「🗓 タスク」の欄（HTML・見た目・操作） |
| `tools/autopilot/src/monitor-task-issues.js` | 「🗓 タスク」の一覧の判断と HTML・フォームの値の直し方（純粋関数） |
| `tools/autopilot/bin/autopilot-learn` | 学びを 1 件ためる CLI |
| `tools/autopilot/prompts/autopilot-learnings.md` / `autopilot-learnings-review.md` / `autopilot-task.md` | worker のプロンプト |
| `tools/autopilot/templates/learnings-review/template.html` / `bin/learnings-review-page.js` | 学びの見直しのページの形と、データの確かめ・HTML・答えから次の段を決める道具 |
| `tools/autopilot/test/fixtures/learnings-review-benchmark.json` | 見直しのベンチマーク（はじめての学びの PR の 5 件と、期待する見立て）。`learnings-review` のプロンプトを変える PR では、AI がこの 5 件で 1 回流して見立てが合うかを PR に書く |

---

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
