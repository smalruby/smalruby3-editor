# autopilot — 担当と投入の順番

> autopilot の全体は [`README.md`](README.md)。

どの Issue を、だれの daemon が、どの順で始めるか。本文のディレクティブと、待ちを表すラベルもここ。

## enroll モデル — 開発者個人ごとの daemon と担当者ベースの取り分け

プロジェクトに携わる**開発者個人個人が自分の autopilot（daemon）を起動する**運用を想定する。

daemon に `--assignee <GitHub login>`（または env `AUTOPILOT_ASSIGNEE`）を渡すと:

- **自分がオーナーの item だけ**を処理する。オーナー = **assignee の辞書順先頭**
  （複数 assignee の Issue を複数開発者の daemon が同時に拾わない決定的タイブレーク）。
  本文に `autopilot-assignee: <login>` ディレクティブがあり、それが Assignees に含まれて
  いれば辞書順先頭より優先してオーナーになる（下記ディレクティブ表・#938）。
- **未 assign の item は誰も拾わない**。Issue を autopilot に処理させる enroll 手順は
  「① Project に追加 → ② 担当者を assign → ③ Status を設定（例 Sprint Backlog）」。
- `--assignee` 未指定は従来どおり全件処理（単一 daemon 運用）。ほかの開発者の daemon と同じ Project で動かすときは、
  必ず自分の login を指定する。Bot の鍵は開発者ごとに別の 1 本を使う（`docs/github-app-bot/README.md` の「ほかの開発者に鍵を渡す」）。
- **共同担当（オーナーでない Assignees）は自分の monitor で観察できる**（dispatch はしない）。
  Web モニタの俯瞰ボードは「自分がオーナー」ではなく「**自分が Assignees のいずれか**」の
  item を表示する（[`screens/issues.md`](screens/issues.md) 参照）。ある機能に詳しくない担当が別の担当に駆動を
  引き継ぎつつ、進捗だけ自分の monitor で見続けたいケースを想定する。

### 投入順は 優先度 → 続きの作業か → Project Board view の見た目

着手候補は、まず **Project の `Priority`**（P0〜P3。P0 が最優先）の順に並べる。sub-issue は自分に
`Priority` が無ければ**親の EPIC の値を継ぐ**（親の親まで遡る。どこにも無ければ P2 とみなす）。
`autopilot-after` が解けていないものは除く。

同じ優先度の中は、**続きの作業を新しい作業より先に**する（人間を待たせない・作りかけを減らす）:

1. 人間のレビューへの直し（`address-review`。Request changes・モニターの指示）
2. PR がある作業の続き（`review`・`verify` など、すでに PR を作ったもの）
3. 新しく始める作業（`triage`・`implement`・`decompose` など）

判定は daemon が dispatch のために持っている値（次のフェーズ・PR の有無）だけで行い、GitHub の read は
増やさない（`scheduler.workStage`）。優先度は段より強い（P0 の新しい作業は P1 の直しより先）。
同じ段の中は **Board view の見た目**（Status 列順 = Status フィールドの option 定義順、列内は Project の
手動並び順）の順。Project 上で上に置いた item から処理される。同じ優先度に段の違う候補が並んだときは、
モニターの上の帯の worker の札を押して出る窓の理由の最後に「順: 同じ P1 で、直しを先に」のように出る。優先度はモニターの行の ⋯ でも変えられる
（下記「並列の計画と優先度」）。

### 並列の計画と優先度

同時に動かす worker の数は固定ではなく、**dispatch のたびに作業の重さと空きメモリ・CPU から決める**
（判断は `tools/autopilot/src/scheduler.js` の純粋関数。daemon は `/proc/meminfo` と `os.loadavg()` を読んで渡すだけ）。

- **重さ**（heavy / light）。重さの原因は CPU とメモリ。決め方の順番:
  1. Issue 本文の `autopilot-weight: heavy|light`（行頭のみ・下のディレクティブ表）
  2. 中身で重さが変わるフェーズ（implement・verify・address-review）は、タイトルと本文の
     言葉から推測する。表（`LOAD_PATTERNS`）: jest・integration・ブラウザ（playwright / selenium / e2e /
     スクリーンショット）・webpack / build / dev server・`packages/scratch-gui` は重い（2 点）、lint・テスト・
     scratch-vm（tap）は 1 点。docs だけ・`tools/autopilot` は軽い。重い点が 2 以上で重い、軽い点の方が
     大きければ軽い。「テスト」だけでは重くしない（ほとんどの Issue に出るため）
  3. フェーズの既定: implement・verify・release-check（headless の Playwright でプレビューを確かめる）は重い。
     triage・understand・decompose・discuss・review・address-review は軽い。
     resolve-conflict は重い（develop が進むと一度にたくさん始まるため。下の「コンフリクトの解消を始める数」）
  - 動いているあいだに手元の dev server（webpack）を起動した作業は、見立てが軽くても重いと数える（#5567）
- **コンフリクトの解消を始める数**（`conflictCapacity`）: develop の取りこみ・取りこみの CI の直し・topic 宛ての PR の解消・小さなタスクの PR の自動の直しは、
  下の表の重い作業の上限・空きメモリ・負荷で始めてよいかを決める。始められないものは待たせ、次の tick で見直す。
  待っているあいだは、新しく始める重い作業の枠を 1 つ減らして空ける（先に走る dispatch に先を越され続けないため）。
  モニターの「解消」ボタンは人間が頼んだものなので、待たせずに始める。
- **計画**（既定。`settings.json` の `scheduler` で変えられる）:

  | 設定 | 既定 | 意味 |
  |---|---|---|
  | `maxTotal` | 6 | 同時に動かす worker の上限（CLI の `--concurrency` を付けたときはその値） |
  | `maxHeavy` | 2 | 同時に動かす重い worker の上限 |
  | `heavyMinMemMb` | 2560 | 空きメモリがこれ未満なら重いものを始めない |
  | `anyMinMemMb` | 1024 | 空きメモリがこれ未満なら新しい作業を始めない |
  | `heavyMemMb` / `lightMemMb` | 1500 / 300 | 同じ tick で始めた分として空きから引く見込み（始めてすぐにはメモリが減らないため） |
  | `heavyMaxLoadPerCpu` / `maxLoadPerCpu` | 1.0 / 2.0 | 1 CPU あたりの loadavg（1 分）がこれ以上なら重いもの / 新しい作業を始めない |

  優先度の順に見て、重いものが上限やメモリ・CPU で始められないときも、後ろの軽いものは始める
  （軽い仕事で空きを埋める）。決めた理由（例「空き 4.5GB・負荷 0.32/CPU・実行中 1（重い 1）→ 2 件開始
  （重い 1・軽い 1）。待ち 重いものの上限 2 で 1 件」）を daemon のログと、モニターの上の帯の worker の札（押して出る窓）に出す。
- **モニターでの操作**: 上の帯の worker の札（「worker 3/3 · 重 1/1 · 5.4GB ▾」）を押して出る窓の −/+ で、全体・重いの上限を一時的に変えられる（`POST /scheduler`。
  再起動で消える。ずっと変えるなら `settings.json`）。行の ⋯ の「優先度」で `Priority` を P0〜P3 のどれかにする
  （`POST /priority` の `{issue, priority}`。いまの値のボタンを押した形で出す）。**EPIC の行で変えると、自分の値を
  持たない sub-issue にも効く**（メニューにも添えて書く）。優先度は行の左端の帯（灰色の濃さ）で見せ、継いだ値かどうかは
  帯と題名のツールチップに出す。
- 親（EPIC）の番号は本文と同じ REST 1 回（`parent_issue_url`）で取り、本文と同じ TTL でキャッシュする
  （追加の API なし）。空きがある tick は、優先度の継承と重さの推定のために全候補の本文を読む。

### 本文ディレクティブ（行頭のみ反応）

Issue 本文の**行頭**に書くディレクティブで挙動を制御できる（本文中の言及では発火しない。
行頭からの HTML コメント `<!-- ... -->` 内でも可）:

| ディレクティブ | 意味 |
|---|---|
| `autopilot-base: <branch>` | PR 先・worktree 分岐元のベースブランチ（EPIC サブ Issue を親 epic ブランチに積む等） |
| `autopilot-after: #N [#M ...]` | 依存宣言。N（と M …）が完了（GitHub closed / Project Close・Done。**N が `🧱 infra` なら GitHub closed のみ**＝prod デプロイ後）するまで着手しない。ブロック中は次点候補が繰り上がる。**待ち Issue は Sprint Backlog に置く**（Backlog はそもそも着手候補にならないので先行 Close で自動着手しない）。ゲート中は daemon が `⏳ waiting` ラベルを付け、先行 Close で自動除去 → 次 tick で着手 |
| `autopilot-weight: heavy\|light` | 作業の重さを明示する（上の「並列の計画と優先度」）。中身からの推測より優先する |
| `autopilot-recheck: YYYY-MM-DD` と `autopilot-recheck-what: <条件 1 行>` | 外のもの（npm の新しい版・上流の直し）を待って **Icebox / Backlog** に置いた Issue を、その日（JST）から AI が確かめ直す（下の「外のものを待つ Issue の確かめ直し」・#4287） |
| `autopilot-assignee: <login>`（`@login` も可） | 複数 assignee の Issue でオーナー（駆動する担当）を明示指定する（#938）。指定 login が Assignees に含まれていなければ無視して従来どおり辞書順先頭。指定した担当の daemon（`--assignee <login>`）だけが駆動し、他の担当の daemon は駆動しない。共同担当（非オーナー）は自分の monitor で Issue を観察できる（[`screens/issues.md`](screens/issues.md) 参照） |

本文は 10 分の TTL でキャッシュする。ただし worker は本文を書きかえうる（triage が `autopilot-after:` を足す・
decompose / release-check が sub-issue を作る）ので、**worker が終わったら（どのフェーズでも）その Issue と、
結果の `createdSubIssues` のキャッシュを捨て**、次の tick で本文を取り直す（`forgetDirectives`）。
捨てたときに取得の途中だった本文は、書きかえる前のものかもしれないので、キャッシュに戻さない。
人間やセッションが本文を書きかえたとき（すでにある子の本文を手で直すなど）は、これまでどおり最大 10 分で反映される。
ネット断などで本文を取得できなかったときは
「ディレクティブが無い」とはみなさない（fail-closed）: 前回取得した値があればそれを使い、
一度も取得できていない Issue はその tick では dispatch しない（次 tick で取り直す）。
`autopilot-after` 待ちの Issue が動き出したり、`autopilot-base` 指定の Issue が既定 base で
作業を始めたりしないため。

**宣言の topic が先に消えていたとき**: 着手（PR のコンフリクトの解消を含む）のたびに、`autopilot-base: topic/...` の
ブランチがリモートにあるかを確かめる。無ければ develop 宛てに読みかえ、本文の `autopilot-base:` の行を Bot が消す
（`resolveDispatchBase`・`dropBaseDirective`）。follow-up は EPIC の孫なので EPIC の topic → develop のマージを止めず、
着手の前に topic が消えることがあるため。有無を確かめられなかったとき（404 でない失敗）は宣言のまま進む。
develop 宛てになった Issue は EPIC の流れから外れ、マージは人間が行う。Kind=Task の Issue は本文を書きかえない
（最後に書いた人が Bot になると動かせなくなる）。信用しない人が最後に書いた本文も書きかえない
（Bot が最後の書き手になると、書き手の確かめが次から通ってしまう）。「ベースブランチ」の節で宣言した本文は、節を残して
`autopilot-base: develop` を頭に足す。

### 🧭 tracking ラベル（分解済み親のトラッカー化）

sub-issue に分解済みの親（Kind=EPIC）には daemon が **`🧭 tracking` ラベル**を付与する。
以後の tick はラベルだけで「作業 item ではない」と判定でき、merge 検知・PR 投影・
フェーズ選択から低コストに除外される（完了は closed-reconcile が拾う）。人間が任意の
Issue に手動で付けてトラッカー化してもよい（autopilot は外さない。外せば作業 item に戻る）。

**分解済みかは、子の数だけでは決めない**（#5553）。分解の前に作った Issue が先に子に付いていることがあり、そこで付けると分解が始まらなくなる。
次の EPIC には、子があっても付けない（`human-action.js` の `epicUnsplit`。ラベル・作業机・EPIC の流れが同じ関数を使う）:

- New Item・Backlog・Sprint Backlog・Icebox で、AI Status が空か、下の分解の前・途中の値（分解案を見て Backlog に戻したものなど）
- In Progress で、AI Status が Triaging・Understanding・Discussing・Decomposing・Awaiting Continuation（分解の前・途中。`🧭` の付いた EPIC のリリース確認の区切りは別）
- Blocked で、AI Status が空・Triaging・Understanding・Discussing（分解を始める前に止まった。🙋 を外すと triage から再開する）

分解の途中（Decomposing・Awaiting Continuation）で失敗して Blocked になり、子があるものには付く。子が一部しか無いことがあるので、
人間が見て動かし直す（手順は `screens/desk.md` の「止まった EPIC」）。

止めて Backlog に置いた分解済みの EPIC は、AI Status（EPIC Decomposed など）が残っているので、いままでどおり付く。**AI Status を消すと、分解の前とみなす**。

### ⏳ waiting ラベル（先行 Issue 待ちの可視化）

`autopilot-after:` の先行 Issue がまだ完了しておらず、ゲートで着手を待たされている leaf には
daemon が **`⏳ waiting` ラベル**を付ける。GitHub Projects の view や Web モニタで「他 Issue 待ち」
を一目で判別できる。🧭 tracking と同じく **状態から毎 tick 動的に導出**し（静的な一度付けでは
なく）、先行 Issue が Close された瞬間に自動で外す → 次 tick で着手する。順序付きで分解した
EPIC の leaf は **全部 Sprint Backlog に入れておけば**、依存順に自動で 1 つずつ流れる（並列
衝突はゲーティングが防ぐ）。

🙋 が付いた Issue（始めてよいかの返事待ちの Sprint Backlog・人間の作業の Backlog）も、先行 Issue が未完了なら
`⏳ waiting` を付ける（`selectHitlAfterWaitItems`。🙋 の item は着手の候補に入らないので、別に選んで判定する）。
モニターでは「人間の番」ではなく「依存待ち」と出し、作業机では「人間の番ではない」の欄に
「⏳ 先に済ませる Issue（#…）を待っている」と出す。先行 Issue が閉じた tick で ⏳ が外れ、「人間の番」に戻る。
🙋 は外さない（依存が解けても自動では進めない）。本文は `getDirectives` の TTL キャッシュで読む。

**おたがいを待つ輪**（A が B を待ち、B が A を待つ。3 つ以上で回るものも）の中の相手は、待たない（`phases.js` の `splitAfterLoop`。
`unresolvedAfterFor` の 1 か所で外すので、着手・🙋 の依存待ち・stalled の復帰・タスクの全部に効く）。輪のままだと、どれも永久に始まらない。
輪の外の相手は、これまでどおり待つ。相手の本文を読んだあとで分かるので、⏳ は遅くとも次の tick で外れる。
輪に入っているものの本文は、`checkClosedStates` が tick ごとに読み直す（TTL の控えつき）。作業中の Issue の本文を人間が直して
輪でなくなったら、相手はまた待つ。daemon のログに輪の番号を出す。

上のどちらの対象にも入らない Status へ人間が動かした item（例: セッションで始めるために In Progress にした・
そのあと Review になった）は、依存を待つ状態ではもう無いので、次の tick で ⏳ を外す（`selectStaleWaitingItems`）。
実行中・🧭 トラッカー・担当外は触らない。一時停止中は tick が動かないので、まとめて外れることはない。

### 🔬 spike ラベル（要件の相談中の可視化）

技術調査に加え、要件が決まっていないときに人間と決めきる行動も **Spike** とみなし、その間は
daemon が Issue に **`🔬 spike` ラベル**を付ける。GitHub のラベル絞り込みで「相談中」を探せる。
⏳ waiting と同じく **状態から毎 tick 導出**する（判定は `phases.js` の `isSpikeItem` →
`labelActions`）。

- **付ける**: AI Status が `Discussing` のとき（🙋 の有無を問わない）。または triage / understand が
  質問を出して `🙋 HITL` で止まっているとき（AI Status が `Triaging` / `Understanding` + 🙋）。
  Status=Blocked で付けるのは understand の質問待ちだけ（triage / discuss が Blocked なのは run 失敗で、
  障害として 🧱 Blocked に数える）。
- **外す**: 実装（implement）以降に進んだとき、または閉じた（Close / Done）・Icebox にしたとき。
  閉じた item でもラベルが残っていれば label healing が外す（item-list の labels だけで判定でき、
  追加の読み取りは要らない）。
- **導出が正**: 人間が手で付けたものも、条件を満たさなければ外す（「人間が Spike を始める」は
  扱わない）。PR には付けない（Issue 面だけ）。

### 🧱 infra ラベル（infra を先に出す・infra-first）

ブランチプレビュー（`https://preview.smalruby.app/<slug>/`）は stg の API を見るので、infra と GUI を同じ PR に入れると新しい API を使う GUI をプレビューで確認できない。そこで **infra（`infra/**`）の変更は GUI と別の sub-issue に
分け、`🧱 infra` ラベルを付けて先に develop へ出す**（手順の正準は
`.claude/rules/infra/development.md` の「infra は別 Issue に分けて先に出す」）。

1. triage は infra とそれ以外の両方に変更が要る Issue を EPIC にし、decompose が infra の leaf
   （`🧱 infra`・`autopilot-base:` なし＝develop 宛て）と残りの leaf（`autopilot-after: #<infra>`）に分ける。
2. infra の PR は**後方互換な変更だけ**・本文は `Refs #N`。人間が develop へマージする。
3. daemon は merge を検知すると Project を Close に進めるが、**GitHub の Issue は閉じない**。
4. `Deploy Infra` workflow が stg → prod へ出し、**prod に出せたら infra の Issue を閉じる**
   （削除・置き換えを含む差分は自動では出さず、PR に知らせる）。
5. `autopilot-after` の相手が 🧱 infra のときは **GitHub で closed になるまで未完了**とみなすので、
   GUI の leaf はここで初めて `⏳ waiting` が外れて動き出し、プレビュー（stg の API）で確認できる。
   確かめる前に stg が develop（または自分の PR）の状態かを確認し、ログインは
   `?devlogin=<DEV_BYPASS_TOKEN>` で省く（手順は `.claude/rules/infra/development.md` の
   「ブランチプレビューで確かめる（stg の API）」）。

ラベルは Issue を作る側（decompose / 人間）が付ける。daemon は付け外ししない。

### 💤 later ラベル（「あとでやる」一覧の分離）

難しく使用頻度も低いので後回しにしたい Issue（例: tutorial 改修）に **人間が付ける**ラベル。
目的は **Web モニタ上の一覧の分離だけ**で、付いていても autopilot の処理（dispatch・ゲート・
merge 検知）は**一切変わらない**。label healing は外さない・付け直さない（人間の操作だけで
付け外しする）。モニタの「💤 あとで」/「↩ 今やる」ボタン（`POST /later`）か、GitHub 上で
直接付け外しする。作業机の［いまはやらない］はこのラベルを使わない（[作業机](screens/desk.md#いまはやらない)）。

## 外のものを待つ Issue の確かめ直し（#4287）

npm の新しい版・上流の直し・ほかのサービスを待つ Issue は、Icebox に置くと忘れられやすい。そこで、本文の**行頭**に
確かめ直す日と条件を書いておくと、その日が来たら AI が確かめ、進められれば Sprint Backlog に戻す。

```text
autopilot-recheck: 2026-12-23
autopilot-recheck-what: 直った tar 8.0.2 以上を同梱した npm と、tar 8 を使う tap が、リリースから 3 日以上たって出ているか
```

- **対象**: Status が **Icebox か Backlog** で、自分の daemon の担当（`ownsItem`）の開いた Issue。ほかの Status では確かめない。
- **いつ**: 組みこみのタスク `recheck`（タスクの Issue・毎時 20 分）が、JST の今日がその日以後のものを選ぶ
  （1 回に 3 件まで・日の古い順）。本文に `autopilot-recheck` を含む `🤖 autopilot` の開いた Issue を検索の API で 1 回だけ探し、tick の Project の一覧と重ねる。
- **確かめる**: Issue ごとに軽い worker（`tools/autopilot/prompts/autopilot-recheck.md`・worktree は `recheck-<N>`）が、読むだけの操作
  （`npm view` など）で条件を確かめ、`ready`（進められる）/ `not-yet`（まだ）/ `unknown`（確かめられない）を結果で返す。
  worker は書きこまない。書き手を信用できない Issue（#2901）は worker に渡さない。
- **daemon が書く**（単一ライター）。どれも Bot のコメントの 1 行目に目印 `<!-- autopilot-recheck at=<次の日> from=<本文の日> attempt=<回数> state=<waiting|ready|unknown> -->` を付ける:

| 結果 | daemon がすること |
|---|---|
| `ready` | Status を **Sprint Backlog**・AI Status を空にする（autopilot が着手する。もとから 🙋 が付いていれば始めてよいかの返事待ちになり、コメントに「🙋 を外すと着手する」と書く）。確かめた結果をコメント |
| `not-yet` | 次の日を決めてコメント（間隔は 3 → 6 → 12 → 24 → 30 日、以後 30 日） |
| `unknown`・回数の上限（8 回）・worker が 3 回続けて失敗 | 🙋 を付け、確かめた結果をコメント。**Icebox なら Backlog へ移す**（Icebox の 🙋 はモニターの人間待ちに出ないため。Backlog + 🙋 は「人間の作業」の行に出る）。Backlog はそのまま |

- **開いた PR がある Issue**（review・verify・address-review の質問から Icebox に置いたもの・#4313）は、Sprint Backlog に戻すと implement から始まり、
  PR を作り直そうとする。そこで `ready` は **Blocked・AI Status 空**にする（🙋 なしなら address-review が PR の続きを受ける。🙋 が付いていれば PR にも付け、
  🙋 を外すと続きから始める）。`unknown` も Icebox からなら Backlog ではなく **Blocked + 🙋**（Issue と PR の両方）にする（Blocked の解除は
  どちらか片面に 🙋 が無いだけで開くため）。PR は Status を動かしうる結果のときだけ `findPrForIssue` で読み（`recheckNeedsPr`）、読めなければ
  書かずに次の回へ回す。🙋 はいつも Status より先に付ける（あいだの tick で解除と読まれないように）。

- 次の日と回数は、**Bot が書いた最後の目印が正**（daemon の状態ファイルに持たない。再起動・開発者ごとの daemon に左右されない）。
  目印の `from` と本文の日が違えば、人間が日を書きかえたとみなして本文の日から数え直す。`ready` と `unknown` のあとは、
  人間が本文の日を書きかえるまで確かめない。
- **次に確かめる日を見る**: Issue の最後の目印のコメント。モニターのタスクの欄の `recheck` の結果（「#4266 まだ（次は 2026-12-26）」）と、
  その下の「🔁 確かめ直しを待つ Issue」の表（Issue・Status・次の日・回数。タスク `recheck` の前の回の結果で、daemon の再起動のあとは次の回まで空。`GET /tasks` の `rechecks`・#4299）。
- **モニターの答えから置く**（#4299）: worker が「外のものを待つので進められない」と質問するときは、選択肢に
  「Icebox に置き、N 日後に確かめ直す」（`recheck: {days, what}`・形は `autonomous-contract.md` §2.3）を添える。
  人間がそれを選んで「答えて先へ進める」を押すと、daemon が ① 答えのコメント ② 本文の `autopilot-recheck:`（JST の今日から N 日後）と
  `autopilot-recheck-what:`（`what`。無ければ前の条件を残す）③ 目印 `state=waiting attempt=0` のコメント ④ Status=Icebox・AI Status を空・🙋 を外す、の順に書く。
  答えは次の worker に渡さない（置き場から消す）。Project の項目が分からないときは何も書かずに 409 で断る（ボードを更新して押し直す）。
  判断は `recheck.js` の `recheckChoice` / `planRecheckPark`、実行は `monitor-answers.js` の `proceedMonitorAnswer`。
- 判断は `tools/autopilot/src/recheck.js`（純粋関数）、実行は `learn-tasks.js` の `runRecheck`。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
