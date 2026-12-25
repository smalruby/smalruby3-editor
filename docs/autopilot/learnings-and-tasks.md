# autopilot — 人間の答えから学ぶしくみと、タスク（1 回・定期）

> **🆕 Smalruby 独自** — autopilot（`tools/autopilot/`）の機能。

EPIC 単位の確認（決定ページ）で人間が答えたことから、autopilot が次から同じ判断をできるようにする
「学び」と、Issue に結びつかない仕事を worker にさせる「タスク」の 2 つ。EPIC の無い単独の Issue は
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
   問いと答えに出てくる Issue と PR・そのあとの人間の答え・すでにある決まり）を読み、なぜずれたか・本当の学びの候補・書く先・
   すでにある決まりとの重なりや食い違いを、ページ（artifact・テンプレートは `tools/autopilot/templates/learnings-review/`）にまとめる。
   直したほうがよい学びが上、ずれの無いものは短く、最後に全部を通して見た学び（G1）。daemon が Issue に URL を書き、🙋 で人間に渡す。
3. **人間と話す**: 人間はページで学びごとに「採る・直して採る・考え直して・捨てる」を選んで「答えを送る」を押し、
   モニターの「📨 答えを送った」を押す。worker が答え（db の `answers/round-N`）を読み、`bin/learnings-review-page.js --answer` で次の段を決める:
   「考え直して」か答えていない行があれば、**同じ URL のページ**を直して次の回にする（前の答えとコメントは残す）。全部が決まったら次へ。
   すでにある決まりを直す案は、PR に入れずに Issue を作る（PR は `docs/` だけのまま）。全部「捨てる」なら学びを片づけて Issue を閉じる。
4. **PR にする**: daemon が合意した文だけを作業メモにして、worker（`prompts/autopilot-learnings.md`）に書かせる。PR の題は日本語、本文に
   学びごとのもとの場面・見直しの Issue・ページへのリンクと `Closes #<見直しの Issue>` を入れる。
5. **人間が GitHub で Approve してマージする**（#3259）: 同じボタンが「👀 PR #N を開く（GitHub で Approve してマージ）」になる。
   develop のルールセットは人間の Approve を 1 つ必須にしているので、Bot はマージしない。押すと PR を新しいタブで開き、
   daemon が CI と変えたファイルを確かめて欄に出す（読むだけ）。PR が変えてよいのは `docs/` と `.claude/` だけで、
   それ以外が入っていたら「マージしてよい」とは出さない。人間が GitHub で Approve してマージしたあと、もう一度押すと、
   daemon がマージを見て PR に入れた学び（「捨てる」にしたものも）と見直しの記録を置き場から消す。PR が閉じられていたら記録だけ消し、学びは残る（もう一度 PR にできる）。

### 読むとき

- 置き場は `docs/autopilot/learned/<area>.md`。分野の名前は `.claude/rules/<area>/` と同じ。
  どの分野にも当てはまらないものは `general`。
- review と implement は、変えるファイルから `learnedRuleFilesFor`（`src/learnings.js`）で分野を出し、
  そのファイルだけ読む（`touchedRuleAreas` と同じ分け方。不要な決まりを読まない）。
- `.claude/` の下に置かないのは、root で動く worker が `.claude/` を書くと許可の確認で止まるため。

## タスク

Issue に結びつかない仕事（例: 毎朝の不具合報告の確認）を、worker（`prompts/autopilot-task.md`）に実行させる。

### 定義

| 置き場 | 中身 |
|---|---|
| `tools/autopilot/tasks.json` | repo 共通（コミットする）。例として既定で止めてある「不具合報告の確認」を置いている |
| `tmp/autopilot-tasks.local.json` | 手元だけ（gitignore）。モニターの「＋ タスクを作る」もここに足す。同じ id は項目ごとに上書きし、`{"id": "...", "enabled": false}` だけで repo のタスクを自分だけ止められる |

```json
{ "tasks": [
  { "id": "bug-report-check", "title": "不具合報告の確認", "enabled": true,
    "schedule": { "type": "cron", "cron": "30 8 * * 1-5", "tz": "+09:00" },
    "prompt": "worker にさせること（または promptFile: repo 相対のパス）" }
] }
```

| `schedule` | いつ実行するか |
|---|---|
| `{ "type": "once" }` | 定義を見つけたらすぐ 1 回 |
| `{ "type": "once", "at": "<時刻>" }` | その時刻に 1 回 |
| `{ "type": "cron", "cron": "分 時 日 月 曜日", "tz": "+09:00" }` | 定期。`*` / `1-5` / `*/15` / `1,3` が使える。曜日の 0 と 7 は日曜。daemon が止まっていて何回分か逃しても、まとめて 1 回だけ実行する |

新しく見つけた cron のタスクは、見つけた時刻より後の予定から実行する（過去の分をさかのぼらない）。

### 実行のしかた

- daemon の tick（pause 中は走らない）で、時刻が来たものを選ぶ（`dueTasks`）。タスクどうしは同時に 1 つまで
  （`cfg.taskConcurrency`）。
- **並列の計画（`scheduler.js`）に数える**: Issue の worker を先に計画し、そのあと残りの枠（全体の上限・重いものの
  上限・空きメモリ・CPU）でタスクを始める（daemon の `planExtraSlots`）。枠が無ければ始めず、「いま実行」は次の tick に残る。
  逆に、実行中のタスク・学びの PR の worker・現在地の job も Issue の計画の「実行中」に数える（`runningWorkersForPlan`）。
  同じ claude を動かすので、メモリの見込みを分けると上限が守れないため。
- タスクの重さは `taskWeight`: 定義の `"weight": "heavy" | "light"` が先、無ければプロンプトを Issue と同じ重さの表
  （`LOAD_PATTERNS`）で見て、手がかりが無ければ軽い。学びの PR の worker は軽い。
- 現在地の job（`current-status-job.js`）とは起動のしかたを共通にしていない。現在地は git を使わない一時ディレクトリで、
  テンプレートと材料の JSON を渡すだけなのに対し、タスクと学びの PR はコミット・PR を作るので git の worktree が要るため。
  共通なのは `runPhase` を呼ぶところだけ。
- worktree は `bin/autopilot-worktree create task-<id>`（`.autopilot-worktrees/issue-task-<id>`）。毎回、変更が
  残っていなければ `origin/develop` にそろえてから始める。tmux のセッションは `autopilot-task-<id>`。
- 実行の記録（前回の時刻・結果・要約）は `tmp/autopilot-tasks-state.json`。
- モニターの「🗓 タスク」で、予定・次の実行・前回の結果を見て、「▶ いま実行」で予定を待たずに実行できる。
  手で実行しても定期の予定は動かない（1 回のタスクは済んだことになる）。

### 組み込みのタスク（`builtin`）

daemon が自分で行うタスク（`weekly-x-post` と `recheck` だけは軽い worker も起こすが、GitHub に書くのは daemon）。定義に `prompt` の代わりに `"builtin": "<名前>"` を書く
（知らない名前は正しくない定義になる。モニターの「＋ タスクを作る」からは作れない）。

| `builtin` | すること |
|---|---|
| `credential-expiry` | Bot の鍵と読むだけの PAT の期限の見張り（下） |
| `seo-monthly` | 毎月 1 日に「SEO の月次」の人間待ちの Issue を作る（下） |
| `weekly-x-post` | 毎週月曜日に「今週のスモウルビー」の X の文案を入れた人間待ちの Issue を作る。文案は軽い worker（`autopilot-weekly-x-post`）が書く（下） |
| `recheck` | 確かめ直す日が来た Icebox / Backlog の Issue を確かめる（毎時 20 分・#4287）。Issue ごとに軽い worker（`autopilot-recheck`）を起こすが、Status・🙋・目印のコメントを書くのは daemon。詳しくは `README.md` の「外のものを待つ Issue の確かめ直し」 |

#### 鍵と読むだけの PAT の期限の見張り（`credential-expiry-check`）

- `tools/autopilot/tasks.json` の `credential-expiry-check`。週 1 回（月曜 8:30 JST）・軽い。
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
  前の知らせ（Issue の番号・段・対象）は `tmp/autopilot-tasks-state.json` のこのタスクの `credentialAlert` に持つ。記録が無いときは、
  同じ担当の目印で Bot が作った開いた Issue を探し、あればそれを使う（二重に作らない）。Issue が閉じられていて、まだ 14 日を
  切っていれば作り直す。期限が延びたら記録を消す。
- 開発者ごとに daemon が動き、鍵も人ごとに別なので、それぞれの daemon が自分の鍵と PAT だけを見る（本文の 1 行目の目印
  `<!-- autopilot-credential-rotation assignee=<担当> -->` で分ける）。
- 判断は `credentials.js` の `credentialAlertPlan`（純粋関数）。手で確かめるときは `bin/credential-expiry`（`--json` もある）。

#### SEO の月次（`seo-monthly`）

- `tools/autopilot/tasks.json` の `seo-monthly`。毎月 1 日 9:00（JST）・軽い。smalruby.jp と smalruby.app の SEO を、毎月 1 回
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
- 同じ月の Issue は 1 つだけ。月ごとの Issue の番号は `tmp/autopilot-tasks-state.json` のこのタスクの `seoMonthly.issues` に持つ
  （13 か月分。先月の Issue へのリンクにも使う）。その月の記録があれば、閉じられていても作り直さない。記録が無いときは、
  Bot が作ったその月の Issue を、本文の 1 行目の目印 `<!-- autopilot-seo-monthly month=YYYY-MM -->` か題で探し、あれば作らない。
  探す相手は、開いた人間待ちの一覧（`listOpenIssuesByLabel`）と、題の search（`searchIssuesByTitle`。句「SEO の月次」・閉じたもの・
  🙋 を外したものも入る）の 2 つ。search の索引は作ってからしばらく遅れるので、作ったばかりの Issue は開いた一覧で拾う。
  これで、ほかの開発者の daemon が作ったその月の Issue が閉じられた・🙋 を外されたあとに、予定を逃した daemon が月の半ばに動いても二重にしない。
  開発者ごとに daemon が動いても月に 1 つにするため、目印に担当を入れず、探すときも担当で絞らない。片方が落ちてももう片方で探し、
  両方とも探せなかったときは作る（逃すと次は来月）。2 つの daemon が同じ分に動いて重なるときの二重はまれなので受け入れる（人間が片方を閉じる）。
- 判断は `seo-monthly.js` の `seoMonthlyPlan`（純粋関数）。

#### 今週のスモウルビー（`weekly-x-post`）

- `tools/autopilot/tasks.json` の `weekly-x-post`。毎週月曜 9:00（JST）・軽い。人間の個人の X のアカウントで毎週 1 回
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
  理由はタスクの記録（モニターのタスクの欄）に残る。
- 本文には、文案と元の PR・添える画像の候補（worker のおすすめと、材料の PR で足した・変えた `docs/**/screenshots/` の画像を 3 つまで）・
  材料の PR の一覧（題の `@` は人を呼ばないよう全角にする）・外した PR の数・確かめることのチェックリストを書く。
  投稿の 1 週間後に、ホストの Claude が表示とリンクのクリックの数を記録する項目を含む（X のログインはホストだけにあるため）。
- 同じ週の Issue は 1 つだけ。週ごとの番号は `tmp/autopilot-tasks-state.json` のこのタスクの `weeklyXPost.issues` に持つ（8 週分）。
  記録が無いときは SEO の月次と同じく、本文の 1 行目の目印 `<!-- autopilot-weekly-x-post week=YYYY-MM-DD -->` か題で、
  開いた人間待ちの一覧と題の search（句「今週のスモウルビー」）から Bot が作ったものを探し、あれば作らない（担当で絞らない）。
- 判断は `weekly-x-post.js` の `weeklyXPostPlan`・`selectWeeklyMaterial`・`normalizeWeeklyXPostResult`・`renderWeeklyXPostIssue`（純粋関数）。

## HTTP

| メソッド・パス | すること |
|---|---|
| `GET /learnings` | ためた学びの数・PR にできるか・ボタンの状態・出どころごとの件数（`byOrigin`） |
| `POST /learnings` | 学びを 1 件ためる（body: `{kind, areas, text, reason?, source?: {epic, question, recommendation, answer, origin?, ref?}, draft?}`）。`source.ref` があれば同じ鍵で 2 度ためない |
| `POST /learnings/pr` | 学びの見直しの Issue を作って見直しの worker を起こす。見直しの途中なら続きを進める（答えを読む・やり直す・合意した文で PR を作る）（`?force=1` で件数が少なくても） |
| `POST /learnings/check` | 学びの PR を確かめる（読むだけ。Bot はマージしない）。マージされていれば学びと記録を消す。開いていれば `{merged:false, ready, pr, url, reason}`（`ready` は CI と変えたファイルが通っているか） |
| `GET /tasks` | タスクの一覧と、正しくない定義 |
| `POST /tasks` | 手元にタスクを足す（body: `{title, prompt, at?, cron?, tz?, id?}`） |
| `POST /tasks/run?id=<id>` | いま実行する |
| `GET /tasks/log?id=<id>` | 実行中のタスクの pane |

`GET` は手元のファイルを読むだけで GitHub に触らない。GitHub に触るのはボタンの操作だけ。

## 主要ファイル

| ファイル | 役目 |
|---|---|
| `tools/autopilot/src/learnings.js` | 学びの判断（純粋関数）: 分野のそろえ方・分け方・PR にしてよいか・マージしてよいか・見直しの Issue とページの行・答えから次の段 |
| `tools/autopilot/src/tasks.js` | タスクの判断（純粋関数）: cron の読み方・次の実行・選び方・記録・組み込みのタスクの名前 |
| `tools/autopilot/src/learn-tasks.js` | 学びとタスクの I/O（置き場・worker の起動・組み込みのタスクの実行・HTTP） |
| `tools/autopilot/src/credentials.js` | 鍵と読むだけの PAT の期限の判断（純粋関数）: 頭の読み取り・残りの日数・知らせの段・Issue の題名と本文 |
| `tools/autopilot/src/credentials-io.js` | 期限の事実を集める I/O と `bin/credential-expiry` の本体 |
| `tools/autopilot/src/monitor-learn-tasks.js` | モニターの「📚 学び」「🗓 タスク」の欄 |
| `tools/autopilot/bin/autopilot-learn` | 学びを 1 件ためる CLI |
| `tools/autopilot/prompts/autopilot-learnings.md` / `autopilot-learnings-review.md` / `autopilot-task.md` | worker のプロンプト |
| `tools/autopilot/templates/learnings-review/template.html` / `bin/learnings-review-page.js` | 学びの見直しのページの形と、データの確かめ・HTML・答えから次の段を決める道具 |
| `tools/autopilot/test/fixtures/learnings-review-benchmark.json` | 見直しのベンチマーク（はじめての学びの PR の 5 件と、期待する見立て）。`learnings-review` のプロンプトを変える PR では、AI がこの 5 件で 1 回流して見立てが合うかを PR に書く |

---

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
