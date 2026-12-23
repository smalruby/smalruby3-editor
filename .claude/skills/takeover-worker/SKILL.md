---
name: takeover-worker
description: autopilot の worker を止めて、人間と対話するセッションの AI が Issue を引き取り、実装・敵対的レビュー・直しまで済ませてから、autopilot の「人間のレビュー待ち」（Review・🙋）の形に戻す。「worker を止めて引き取って」「セッションで引き取る」「takeover worker #<issue>」「#<issue> を引き取って」などで起動する。
---

# takeover-worker — worker を止めてセッションで引き取り、人間のレビュー待ちまで進める

worker では進めにくい Issue（headful の Playwright と人間のログインが要るもの・人間がセッションで一緒に確かめたいもの）を、
動いている worker から**セッションの AI** が引き取り、実装・敵対的レビュー・直しまで済ませて、
autopilot が正しく拾える「人間のレビュー待ち」の形に戻す。

段ごとに、誰がするかを印で分ける。

- 【AI】セッションの AI がコマンドを実行する。
- 【人間】AI が案内し、人間が行う。人間の手順が済むまで、AI は先へ進まない。

> 始める前に【AI】`.claude/rules/autopilot/` の 4 ファイル（`development.md`・`state-and-labels.md`・`prompts.md`・`github-api.md`）と
> `.claude/rules/human-wait.md` を Read する。`/app` で起動したセッションから `.autopilot-worktrees/issue-<N>/` のファイルを触っても
> paths の付いたルールは読み込まれないので、変える分野のルール（例: `.claude/rules/scratch-gui/`）も自分で Read する。

## 守ること

- **合言葉・秘密の値を出さない**。daemon の合言葉は `$(cat /tmp/autopilot-http-token-8787)` の形でヘッダに渡すだけにし、
  `cat` の結果を画面・ログ・コメント・コミットに出さない。`DEV_BYPASS_TOKEN` などもキー名で書く。
- **`/app` のブランチを切りかえない**（`.claude/rules/working-practices.md`）。作業は worker の worktree
  （`.autopilot-worktrees/issue-<N>`）か、`bin/autopilot-worktree create --name <名前>` で新しく作った worktree で行う
  （素の `git worktree add` は node_modules が無く、テストを流せない）。
- 書きこみは Bot で行う（`bin/bot-git` / `bin/bot-gh`。`.claude/rules/github-app-bot.md`）。
- 人間に言われていない Issue を引き取らない。止める・Status を変える前に、何をするかを人間に見せる。
- daemon を起動・再起動しない（人間が動かしている daemon と取り合いになる）。

## 状態の早見表（`docs/autopilot/state-machine.md` の番号）

| 段 | Status / AI Status / 🙋 | 何が起きるか |
|---|---|---|
| worker が動いている | In Progress / Implementing など / — | #10。`POST /stop` で止められる |
| 止めた直後 | **Blocked** / 元の AI Status / **あり** | #14。daemon が付ける。止めた印（`stopRequests`）があるので stalled の復帰（#11）は起こさない（resolve-conflict を止めたときは Status・AI Status はそのままで 🙋 だけ） |
| セッションの作業中 | **In Progress / 空 / なし** | #19。autopilot は持ち主にならない（`phaseForItem` は null、stuck 検知も対象外）。PR は daemon が Draft にする |
| 人間のレビュー待ち | **Review / 空 / あり（Issue と PR の両方）** | #12。daemon が PR を Ready にし sticky を更新する。🙋 を外すと address-review（develop 宛て）か自動マージ（topic 宛て・#23） |

## 手順

### 1. 動いている worker を見つける【AI】

```bash
N=<issue>
curl -s localhost:8787/board | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));
console.log("running:", JSON.stringify(d.running));
const it=(d.items||[]).find(x=>x.issue==='"$N"'); console.log(it?`#${it.issue} ${it.status} ai=${it.aiStatus||"-"} hitl=${it.hitl}`:"not on board");'
bin/bot-gh pr list --repo smalruby/smalruby3-editor --state all --head "topic/autopilot-$N" \
  --json number,headRefName,baseRefName,isDraft,state,url
```

- `running` に `{issue: N, phase}` があれば worker が動いている。無ければ 3 は飛ばす（4 へ）。
- worker の PR は head が `topic/autopilot-<N>`（`--search "$N"` で探さない。`#N` に触れた別の PR を取り違える）。
  base（develop か `topic/...`）を覚えておく（8 で使う）。

### 2. 止める前に確かめる【AI】

- **すでにマージされていないか**: 1 の PR の `state` が `MERGED` なら引き取らない。人間に知らせて止まる。
- **止める時機**: Self-Reviewing（review）のあとは daemon が自動で先へ進む。topic 宛てで review の Must が 0 なら、
  Review・🙋 なしになり、CI が通ると topic へ自動でマージされる（#23）。引き取りたいなら、review が終わる前に止める。
  phase が `review` のときは、止めるかを人間に確かめる。
- worker が結果を書き終える直前に止めると、止めは効かずに結果が反映される（`stopRequestsAfterRun`）。
  そのときは 3 のあと Blocked にならない。4 の前に Status をもう一度見る。

### 3. worker を止める【AI】（人間の了承のあと）

```bash
curl -s -X POST -H "X-Autopilot-Token: $(cat /tmp/autopilot-http-token-8787)" "localhost:8787/stop?issue=$N"
```

- `{"stopped": N}` が返れば、daemon が worker を止め、restart せずに **Blocked + 🙋** にして理由をコメントする（#3500）。
- `404 not running` は、もう走っていない（終わった・別の phase へ移った）。1 から見直す。
- 次へ進む前に、`/board` で **Status=Blocked・hitl=true** になったことを確かめる（下の「止めた印」の理由）。
- phase が `resolve-conflict`（コンフリクトの解消）のときは、Blocked にならない。daemon は merge を中断して元に戻し、
  **Status と AI Status はそのまま**で 🙋 だけを付ける（#3506）。このときは `hitl=true` になったことだけを確かめて 4 へ進む。

### 4. セッションの作業の形にする【AI】

`.claude/rules/human-wait.md` のとおり、Status=**In Progress**、AI Status=**空**、🙋 を外す（#19）。
Project のフィールドは Bot で書く（人間の代わりにセッションが行う操作。単一ライターの決まりは daemon と worker の間のもの）。

```bash
cd <worktree か /app>   # どこでもよい。tools/autopilot/src/project.js を使う
N=<issue> node -e '
const p = require("./tools/autopilot/src/project.js");
(async () => {
  const owner = "smalruby", num = 4, issue = Number(process.env.N);
  const token = await p.botToken();
  const proj = await p.getProject(owner, num, token);
  const ctx = { projectId: proj.id, fields: await p.getFields(owner, num, token) };
  const itemId = await p.findItemId(owner, num, issue, token);
  if (!itemId) throw new Error("not in project");
  // 順番が大事: AI Status を先に空にしてから Status を In Progress にする（下の「順番に注意」）
  console.log(await p.applyIntents(ctx, itemId, [
    { field: "AI Status", value: null },
    { field: "Status", value: "In Progress" },
  ], token));
})().catch((e) => { console.error(e.message); process.exit(1); });'
bin/bot-gh issue edit "$N" --repo smalruby/smalruby3-editor --remove-label "🙋 HITL"
bin/bot-gh pr edit <PR> --repo smalruby/smalruby3-editor --remove-label "🙋 HITL"
```

- **止めた印（`stopRequests`）**: daemon のメモリにあり、item が「In Progress + 実作業系の AI Status」でなくなった次の tick で
  捨てられる（`pruneStopRequests`）。3 のあと Blocked になるのを待ってから 4 をすれば、印はもう消えている。
  Blocked を待たずに 4 をした場合も、AI Status が空なので次の tick で消える。
- **順番に注意**（書きこみの隙間に tick が来ても worker が起きないように）:
  1. **AI Status を先に空にする**。daemon の Blocked は Status だけを書き、AI Status は実作業系（Implementing など）のまま残る。
     Status を先に In Progress にすると、AI Status を空にするまでの隙間で「In Progress + 実作業系 + worker なし」になり、
     stalled の復帰（#11）が worker を起動し直す（stalled の復帰は 🙋 を見ない。止めた印は Blocked になった時点で消えている）。
  2. **Status を In Progress にしてから 🙋 を外す**。Blocked のまま 🙋 だけを外すと、Blocked の解除として
     address-review / 元のフェーズが起動する（#14）。
- In Progress のあいだ、daemon は PR を Draft にし、PR の 🙋 を Issue に合わせる（PR 面の同期）。

### 5. 引き継いで実装する【AI】

- worker の worktree（`bin/autopilot-worktree path <N>`。無ければ `bin/autopilot-worktree create <N> --pr <PR>`）で、
  PR のブランチ `topic/autopilot-<N>` の差分を読む:
  `git -C <wt> log --oneline origin/<base>..HEAD`・`git -C <wt> diff origin/<base>...HEAD`。
  worker の途中の結果（`tmp/autopilot-result-<N>.json`・`tmp/autopilot-continuation-<N>.md`）があれば読む。
- 人間に案・質問を出すとき、その案がその場で状態を書き換えるもの（移る・切りかえる・行に印を足す）なら、先に影響の範囲を
  調べて添える（`.claude/rules/state-change-impact.md`）。worker の出した案に無ければ、ここで調べて足す。
- 直しは TDD（RED → GREEN）。ローカルで流すのは関係するテストファイルだけと `bin/lint-changed`
  （`CLAUDE.md` の「ローカルで流すテストの範囲」・`.claude/rules/parallel-work.md`）。
- コミットと push は Bot: `bin/bot-git commit ...`・`bin/autopilot-push --base <base>`（workflow のファイルを含むなら
  push されない。`.claude/rules/github-app-bot.md` の「workflow のファイルを変える PR」に従う）。

### 6. 画面で確かめる（要るとき）【AI】【人間】

- 【AI】PR のプレビューの URL を取る: `tools/autopilot/bin/preview-status --pr <PR>`。
- 【AI】Playwright MCP（`playwright-host`・ホストの Chrome・headful）で開く。手順は `.claude/rules/scratch-gui/e2e-test.md`。
  スマホは横長 844×390 で見る。
- 【人間】ログイン（Google・Microsoft など）は人間がする。AI はログインの画面で止まって頼む。
- ホストの Chrome がほかのセッションで使われているときは、コンテナの headless chromium と dev server で代わりに確かめてよい
  （`tools/autopilot/bin/pw-check`。dev server は `tools/autopilot/prompts/autopilot-verify.md` の「dev server の起動と停止」の形）。
  終わったら `tools/autopilot/bin/cleanup-leftovers` で自分のものを止める。

### 7. 敵対的レビューと直し【AI】

- サブエージェントに**差分だけ**を渡してレビューさせる（AI の結論・設計の説明を渡さない。アンカーされたレビューになる）。
  観点: 正確性・セキュリティ・`.claude/rules` への準拠（変更ファイルに合うルール）・テストと docs（DoD）。
  指摘は Must / Question / FYI に分けさせる。サブエージェントには「関係するテストだけ・重いものを重ねない」と書く。
- Must を直す（5 と同じく RED → GREEN）。Question は基本は直し、見送るなら理由を書く。FYI は簡単なら直す。
- 結果と扱い（直した・見送りの理由・follow-up の Issue）を PR に **1 つのコメント**でまとめる（Bot）。
  autopilot のまとめコメントのマーカー（`<!-- autopilot-review-findings ... -->`）は付けない（daemon が数える round を狂わせないため）。
- PR の CI が通るのを待つ: `bin/bot-gh pr checks <PR> --repo smalruby/smalruby3-editor --watch`。

### 8. autopilot に戻す【AI】

daemon が正しく拾う形（`docs/autopilot/state-machine.md` の #12・#23）にそろえる。

| PR の base | 戻す形 | 人間が 🙋 を外したあと |
|---|---|---|
| develop | Status=**Review**・AI Status=**空**・🙋 を **Issue と PR の両方**に付ける | address-review（未対応の Request changes に対応）→ また Review + 🙋（#13）。マージは人間 |
| `topic/...`（EPIC の sub-issue） | 同じ（Review・空・🙋 両方） | daemon の**自動マージ**（#23。CI 通過・コンフリクト無し・未対応の Request changes 無し）。AI が手でマージしない |

```bash
# 1. 先に 🙋 を Issue → PR の順に付ける（In Progress・AI Status 空のまま。#19 なので何も起きない）
bin/bot-gh issue edit "$N" --repo smalruby/smalruby3-editor --add-label "🙋 HITL"
bin/bot-gh pr edit <PR> --repo smalruby/smalruby3-editor --add-label "🙋 HITL"
# 2. そのあと Status=Review・AI Status=空（4 の node の intents を次に替える）
#   [{ field: "AI Status", value: null }, { field: "Status", value: "Review" }]
```

- **🙋 を付けてから Status を Review にする**。逆の順だと、Review にしてから 🙋 を付けるまでの隙間に tick が来たとき
  「Review・🙋 なし」（人間が解除した形）と読まれ、develop 宛ては address-review が起動し（#13）、topic 宛ては
  CI が通っていれば **topic へ自動でマージされる**（#23。人間の OK を待たずに入る）。
- **🙋 は Issue → PR の順に両方へ付ける**。🙋 の正は Issue で、PR はその写し。In Progress のあいだの同期は PR を Issue に
  合わせるので、Issue に無いまま PR にだけ付けると daemon が PR の 🙋 を外す。Review になったあとは、🙋 は人間の解除の印を
  兼ねるので、daemon の定期の同期は外れた 🙋 を付け直さない（`hitlLabelAction`）。
- **AI Status は空でよい**。review の worker が返す形（`nextAiStatus: null`）と同じで、Review の出口は AI Status を見ない。
  daemon の review をもう一度走らせたいときだけ、In Progress + **Self-Reviewing**・🙋 なしにする（#9。daemon が review を起こし、
  その結果で Review へ進む）。このときは止めた印が消えていること（3 のあと Blocked を一度通ったこと）を確かめる。
  印が残っていると stalled の復帰がこの item を拾わない。
- Draft/Ready と sticky は、Status が Review になれば次の tick で daemon が合わせる（PR を Ready にする・sticky を書きかえる）。
  手で Ready にしなくてよい。PR の本文がセッションの直しと合っているかだけ見直す（`Closes #<N>`。🧱 infra は `Refs #<N>`）。
- topic 宛てで、人間の確認が要らない（EPIC の流れのまま任せる）なら、🙋 を付けずに Review にすれば、そのまま自動マージの候補になる。
  人間がセッションで一緒に確かめたかった Issue なら、🙋 を付けて人間の OK を待つ（既定）。
- 次の tick（既定は 5 分ごと。急ぐときは `curl -s -X POST -H "X-Autopilot-Token: $(cat /tmp/autopilot-http-token-8787)" localhost:8787/tick`）のあとに `/board` で `Review・hitl=true` と PR が Ready になったことを確かめる。

### 9. 人間に頼む【AI】

`.claude/rules/communication.md` に従い、**Issue の番号・短い題名・PR の番号・GitHub の URL・見てほしい点**をそろえて報告する。

```
#<N> <短い題名>（PR #<PR>）— https://github.com/smalruby/smalruby3-editor/pull/<PR>
- したこと: <引き取ってからの直し>
- 敵対的レビュー: Must <数>（直した）・見送り <あれば理由>
- 見てほしい点: <画面・判断>
- 次: develop 宛て → 人間がレビューしてマージ（直してほしければ Request changes を書いて 🙋 を外す）
      topic 宛て → OK なら 🙋 を外す（daemon が topic へ自動でマージ）
```

- develop へのマージの時間は問わない（本番へ出す時間はデプロイの側が守る。メッシュを除く）。頼むときはリリースの分類を添える
  （`.claude/rules/merge-and-release.md` の「リリースの分類」）。
- 引き取りに使った新しい worktree・残ったブラウザや dev server を片づける（`.claude/rules/parallel-work.md` の「後片付け」）。
  worker の worktree は daemon が使うので消さない。
