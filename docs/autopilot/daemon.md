# autopilot — daemon の起動・停止・一時停止

> autopilot の全体は [`README.md`](README.md)。

常駐の daemon を動かす人が読む。CLI とテストの流し方もここ。

## daemon（常駐・本番運用）

実ワークロードは **常駐 daemon** が回す。Project をポーリングし、着手可能な item を並行上限内で
拾って Claude runner にディスパッチし、結果を Project に反映する。pause/resume/force-stop と
Web モニタは daemon が立てる HTTP サーバ（既定 `:8787`）で操作する。

### 起動

**autopilot は devcontainer の中でだけ起動する。ホストでは起動しない**（#2923）。
ホストには本番のデータ・admin の権限・`cdk deploy` の資格があり、公開リポジトリの文を読んで動く
autopilot をそこに置かない（決まりの正は `.claude/rules/host-handoff.md` の「コンテナとホストの役割」）。
`autopilot daemon`・各フェーズの実行・`tools/autopilot/bin/autopilot-supervise`・起動スクリプト
（`tmp/autopilot_up.sh`）は、`/.dockerenv` も `REMOTE_CONTAINERS=true` も無ければ
理由を出して止まる（判定は `phases.js` の `containerGuard`。`autopilot container-check` で確かめられる）。
環境変数などで外す口は作らない。

```bash
# 既定: owner=smalruby / project=4 / repo=smalruby/smalruby3-editor / interval=300s / port=8787
# 並列の数は settings.json の scheduler で動的に決める（--concurrency は全体の上限を固定したいときだけ）
node tools/autopilot/bin/autopilot daemon

# オプション指定の例（並行 3・60 秒ポーリング・ポート 9000）
node tools/autopilot/bin/autopilot daemon --concurrency 3 --interval 60 --port 9000

# 1 サイクルだけ回して終了（動作確認・cron 的運用）
node tools/autopilot/bin/autopilot daemon --once
```

daemon オプション: `--owner` / `--project` / `--repo` / `--concurrency` / `--interval`（秒）/
`--port` / `--once` / **`--assignee <login>`**（enroll モデル: 自分がオーナーの item だけ処理。
env `AUTOPILOT_ASSIGNEE` でも可）。起動すると PID ファイル（`$TMPDIR/autopilot-daemon.pid`、通常
`/tmp/autopilot-daemon.pid`）を書き、ログを stderr に出す。バックグラウンド常駐は herdr の session（`autopilot-daemon`。worker の `autopilot` とは分ける）で。

```bash
# herdr で常駐させる例（クラッシュ耐性を持たせるため supervisor 経由で起動する・#953）
nohup herdr --session autopilot-daemon server >/dev/null 2>&1 &
PANE=$(herdr --session autopilot-daemon workspace create --cwd "$PWD" --label daemon --no-focus \
  | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).result.root_pane.pane_id)')
herdr --session autopilot-daemon pane run "$PANE" 'tools/autopilot/bin/autopilot-supervise --port 8787'
```

> **起動 / 再起動 / 更新反映（update autopilot）は Claude（autopilot スキル）が実行してよい。**
> autopilot スキルが生成する起動ラッパ（herdr） `tmp/autopilot_up.sh` があれば、Claude が
> `bash tmp/autopilot_up.sh` で起動・再起動できる（従来「人間のみ」だったが解禁）。
> **Bot のトークンが取れなくても起動してよい** — daemon はモニタを立てて起動待ちになり、
> トークンが取れると稼働を始める（下の「認証の無人運用」）。
> **Bot の鍵を置くのだけは人間**（ホストのファイル）。Claude は起動したあと
> モニタの URL を伝え、鍵が無い・替えたときは新しい鍵を置くのを人間に頼む。再起動は `POST /shutdown` →（必要なら `git pull`）→
> `bash tmp/autopilot_up.sh`。詳細は `.claude/skills/autopilot/SKILL.md`。

##### クラッシュ耐性（外部 supervisor・#953）

daemon の**未知の非認証エラー**は、Node 公式の指針（`uncaughtException` 後のプロセスは
「未定義の状態」で継続は非推奨）に従い **`process.exit(1)` でいったん終了**する（「log して
継続」はしない）。落ちた daemon を無人で立て直すために **`tools/autopilot/bin/autopilot-supervise`**
（bash 監視ループ・MIT）経由で起動する。`tmp/autopilot_up.sh`（autopilot スキルが生成）も
これを使う。

- **非ゼロ終了（クラッシュ）のみ再起動**する。**exit 0（`POST /shutdown` / SIGTERM / SIGINT に
  よる意図的停止）ではループを抜けて停止のまま**にする（正常に止めたものを再起動し続けない）。
- **exit 78（devcontainer の外・`CONTAINER_GUARD_EXIT_CODE`）でも再起動しない**。supervise は起動の前にも
  `autopilot container-check` で 1 回確かめ、外ならループに入らない。
- **クラッシュループ防止**: 60 秒以内に 5 回落ちたら再起動を諦め、人間向けの明示メッセージを
  ログに残して終了する（閾値は `AUTOPILOT_MAX_RESTARTS` / `AUTOPILOT_RESTART_WINDOW`）。
- 各 (再)起動を **時刻 + 前回 exit code** 付きで `tmp/autopilot-daemon.log` に記録する。
- **認証エラーは exit しない**: Bot のトークンが取れない等は従来どおりプロセス内で **auto-pause**
  （`pausedBy:"auth"`・#949）して耐え、回復で auto-resume する（下の「認証の無人運用」を参照）。

##### stalled / 孤児 worker の自動復帰（#953 起動時 → #995 定常 tick）

crash → supervisor 再起動では daemon の in-memory 状態（`state.running`）を失うが、worker は
tmux の別プロセスなので**生き残りうる**。また worker が異常終了・**Blocked マーキングの一時失敗**
（#972: address-review の tMax 失敗 → Blocked にする `gh` が SSO 失効で失敗 → Status=In Progress /
🙋 HITL のまま残留）でも in-flight AI Status のまま worker が消える。

daemon は **起動時に 1 度**（`recoverOrphanedWorkers`）と **毎 tick 冒頭**（`recoverStalledInFlightWorkers`）
の両方で、**実作業系 AI Status（Understanding / Implementing / Creating PR / Self-Reviewing /
Addressing Comments / Running DoD）なのに worker が生存していない item を対応フェーズへ自動で
再ディスパッチ**する（`selectStalledInFlightItems` 純粋関数）。生存判定は
**in-memory running ∪ `tmux list-sessions`** のユニオン。これで手動 inject なしに復帰する。

- 一時停止中（human・auth・usage）は、起動時の `recoverOrphanedWorkers` も tick と同じく何もしない（#4158）。
  再開のあとの tick の `recoverStalledInFlightWorkers` が拾う。
- 実作業系 AI Status は dispatch のみが設定するため、**🙋 HITL が付いていても**「人間の番」では
  なく異常終了の残渣とみなし再開する（#972 の固着解消）。人間の判断待ち HITL（Triaging /
  Decomposing / Discussing / Awaiting Continuation / EPIC Decomposed）はこの集合に入らないので
  誤って再開されない。
- 実作業系フェーズ（implement 等）が **意図して** `signal=hitl` で人間に返したとき（nextStatus /
  nextAiStatus なし）は、`applyResult` が Status を **Blocked** にする。In Progress のまま残すと
  ここで「止まった worker」とみなされ、返事を待たず毎 tick 起動し直されるため（#1310）。🙋 を外すと
  Blocked の出口（PR ありは address-review・無ければ triage）で再開する。モニターの「答えて先へ進める」
  「AI に任せる」で開いたときは、元のフェーズ（implement など）へ戻る。triage に回ったときも、Sprint Backlog に
  あった Issue を Backlog へ下げない（#3596）。Blocked の書き込みが
  一時失敗して In Progress + 🙋 だけ残った場合は、従来どおり上の自動再開に任せる（#972）。
- 生存中 worker を持つ item・この daemon が所有中の item は触らず完走させる。
- 毎 tick 走るため Self-Reviewing の happy-path も対象に入るが、**空き容量（`cfg.concurrency -
  running`）の分だけ再開**し溢れは次 tick へ回すので並行上限を跨がない。recovery が tick 冒頭で
  running を埋めるので selectActionable / stuck 検知と二重ディスパッチせず、Blocked より再開を優先する。
- この daemon が直前に結果を反映して実作業系 AI Status になった item（例: implement の done →
  Self-Reviewing）は、ふつうの受け渡しとして `#N: 受け渡し（AI Status=…）→ review を起動` とログに出し、
  `stalled in-flight worker` / `stalled recovery: N 件` には数えない（#2582）。daemon の再起動で記録が
  消えた item や、AI Status が記録と違う item は、これまでどおり stalled として復帰する。
- **`autopilot-after` を守る（#3500）**: この経路は tick の候補の選別を通らないので、再ディスパッチの前に
  同じ判定（`unresolvedAfterFor`）で依存を確かめる。解けていなければ起動せず、`#N: autopilot-after 待ち
  (未完了: #M) → implement を再ディスパッチしない` とログに出し、⏳ waiting を付けてモニターに「先に済ませる
  Issue」を出す。依存が済んだ tick で起動し、⏳ を外す。本文を一度も取れていない item も起動しない（#1309。⏳ も
  付け外ししない）。並列の空きが無い tick も、⏳ の付いた item は依存を判定して ⏳ を保つ・外す（起動は空いた tick）。
  例: Blocked・Implementing・🙋 の Issue から 🙋 を外して In Progress に動かしても、先行の Issue が開いて
  いるあいだは implement が始まらない。
- **人間が止めた Issue は起動し直さない（#3500）**: `POST /stop` で止めた Issue は「止めた印」が付き、
  印のあるあいだ（In Progress + 実作業系 AI Status のあいだ・`pruneStopRequests`）はここで拾わない。

##### worker を止める（`POST /stop`・#3500）

`POST /stop?issue=N` は **止めるだけ**の操作。止めた Issue は、人間が再開するまで autopilot が起動しない。

1. daemon が止めた印（`state.stopRequests`）を付け、worker のセッションを消す。割り込みの resolve-conflict の
   worker には、この印ではなく別の印（`state.conflictStops`）を付ける（下の「resolve-conflict を止めたとき」）。
2. runner は印を見て、「結果なしでプロセスが死んだ」とみなした restart（`launch (attempt 2)`）をせずに終える。
   起動の前（restart を含む）にも印を確かめる。
3. dispatch が `Blocked` + 🙋 にし、「人間が止めた」と Issue にコメントする（AI Status はそのまま）。
4. 再開は 🙋 を外す（Blocked の出口: PR があれば address-review・無ければ triage・分解の途中の EPIC は decompose）か、Status を動かす。
   モニターの「投入」（`/inject`）でも始められる。着手した時点で印は消える。

押したときに worker が結果ファイルを書き終えていたら、止めは効かずに結果を反映し、印は捨てる（残すと、
次のフェーズへ受け渡した item を stalled の復帰が拾わず、🙋 も無いまま止まる・`stopRequestsAfterRun`）。
Blocked にする書き込みが失敗して In Progress のまま残ったときは、印が残るので stalled の復帰も起動しない。
印は daemon のメモリにだけあり、daemon を再起動すると消える（そのときは stalled の復帰の対象に戻る）。

**resolve-conflict を止めたとき（#3506）**: 着手時の解消・モニターの「解消」・topic の取り込みで動いている
resolve-conflict の worker を止めると、`runConflictResolver` が印（`state.conflictStops`）を見て restart せずに終わり、
merge を中断（`git merge --abort`）して元に戻す。そのあとは解消できなかったときと同じく、「人間が止めた」と理由を残して
人間へ渡す（着手時の解消は Blocked + 🙋、「解消」ボタンは Status を変えずに 🙋、topic の取り込みは EPIC にコメント）。
印を dispatch の `state.stopRequests` と分けるのは、解消のあとに実作業系の AI Status に戻った item の stalled の復帰を
止め続けないため。印は呼び出し側の終わり（finally）で必ず捨てる。

### 監視（Web モニタ）

ブラウザで **`http://localhost:8787/`** を開くと**モニター**が表示される
（5 秒ごとに `/board` をポーリング。詳細は[`README.md` の「Web モニタ（作業机＋表）」](README.md#web-モニタ作業机表)）。

上の行の ⋯ の「tick を 1 回走らせる」は interval（既定 5 分）を待たず `POST /tick` を叩いて 1 サイクルだけ
即実行する（レビュー直後など「今すぐ次を処理させたい」とき用）。実行中は再入防止で `409 busy`、
pause 中は no-op（`paused:true` で返る。マージしたものの片づけは、板の読み直しの側で進む・「停止中の片づけ」の節）。

### 書き込みの守り（127.0.0.1・合言葉・Origin / Host）

daemon の HTTP は、ほかのサイトや別のマシンから状態を変えられないように、次の 3 つで守る
（判断は `tools/autopilot/src/http-guard.js` の純粋関数。ルーティングの手前の 1 か所でかけるので、
あとから足す POST にも自動でかかる）。

- **127.0.0.1 だけで待つ**。`bin/devc` のポートのトンネル（`tools/devc-tunnel.mjs`）はコンテナの中の localhost へつなぐので、
  ホストのブラウザからは今までどおり `http://localhost:8787/` で開ける。待ち受けのアドレスは env
  `AUTOPILOT_HTTP_HOST` で変えられる（例: `0.0.0.0`。変えるときは守りの残り 2 つが効いていることを確かめる）。
- **合言葉（トークン）**: daemon は起動ごとに 32 バイトの乱数の合言葉を作り、モニターの HTML
  （`GET /`）に埋めて配る（`cache-control: no-store`）。状態を変える要求（**GET / HEAD 以外の全部**）は
  ヘッダ `X-Autopilot-Token` の値を時間一定の比較（`crypto.timingSafeEqual`）で確かめ、無い・違うと `403`。
  モニターの JS は `fetch` を 1 か所で包んで自動で付ける。合言葉はログ・GitHub には出さない。
  開いたままのモニターが daemon の再起動をまたぐと合言葉が古くなるので、包みは `403`（`forbidden: token`）を受けたら
  同じオリジンの `GET /` から新しい合言葉を読み直して 1 回だけやり直す（それでも通らなければ「ページを読み直してください」）。
- **Origin / Host**: `Host` が `localhost` / `127.0.0.1` / `[::1]` と待っているポートでなければ、GET も含めて
  `403`（DNS rebinding 対策）。`Origin` が付いていれば同じく自分自身（`http://`）だけを許す（CSRF 対策）。
  `Origin` の無い要求（curl など）は合言葉で守る。ポート転送が別のポート（例: 8788）に振られて開けないときは、
  env `AUTOPILOT_HTTP_ALLOWED_HOSTS=localhost:8788`（カンマ区切り）で足す。
- **GitHub の文を HTML として描かない**（脅威 T7）: 同じページのスクリプトは合言葉を使えるので、題名・コメント・質問・
  指摘・ログなどを HTML に差しこめると、🙋 を外す・マージするなどを動かせる。モニターでは、GitHub の文は
  `esc`（`&<>"'`）か `textContent` を通し、markdown は `renderMiniMarkdown`（先に全部をエスケープする）で描く。
  `href` に入れる URL は `safeHref`（`https://` だけを通し、ほかは `#`）を通す。`onclick` の中の JS の文字列は
  `esc(JSON.stringify(...))` にする（属性の値は `&quot;` が `"` に戻るので、HTML のエスケープだけでは守れない）。
  `test/monitor-xss.test.js` が `<img src=x onerror=...>` のような題名・`javascript:` の URL で確かめる。

**CLI（curl）からの書き込み**: 合言葉は daemon が `<os.tmpdir()>/autopilot-http-token-<port>`
（コンテナでは `/tmp/autopilot-http-token-8787`）に **0600** で書き、止まるときに消す。curl はここから読んで付ける。
合言葉と PID のファイルは **`listen` に成功してから**書き、止まるときは**中身が自分のもののときだけ**消す。
同じポートで既に daemon が動いていれば、2 つ目の daemon は何も書かず・worker の端末にも触らずに終わる（exit 0）。
こうしないと、2 つ目がファイルを上書きして消し、動いている daemon への `POST` が `forbidden: token` になる。
**worker は daemon を起動しない**。既定のポート（8787）はもちろん、別のポートでも同じ Project を動かし（二重に書く）、
終わるときに herdr の session ごと動いている daemon の worker を止める。確かめるときは unit テスト（`startHttp` を port 0 で）で:

```bash
TOKEN_HEADER="X-Autopilot-Token: $(cat /tmp/autopilot-http-token-8787)"
curl -X POST -H "$TOKEN_HEADER" localhost:8787/tick | jq
```

読み取り（`GET /status` / `/board` / `/log` など）には合言葉は要らない。

HTTP API（curl からも操作可能。POST は上の合言葉のヘッダを付ける）:

| メソッド・パス | 用途 |
|---|---|
| `GET /` | Web モニタ（俯瞰ボード HTML） |
| `GET /board` | 俯瞰ボードデータ（items（人間の作業を出す日 `lookDate`・おたがいを待つ輪の相手 `waitingLoop` を含む）。EPIC は合意の行の有無 `agreed`、設計がまだの EPIC とその子は `designBlock`（EPIC の番号）、だれの番かの印 `turn`（`{state, at, stale, pr, url, note}`）を持つ + 読めなかったときの `boardError` + 設計の順番 `designOrder`（`{view, url, numbers, at, error, failedAt}`。`at` は `numbers` を読んだ時刻、`failedAt` はそのあと読めなかった時刻。まだ読んでいなければ `numbers` は null。設定 `designView` が無ければ null）+ running + history + auth 状態 + `claudeUsage` + `usagePause` / `usageOverrides` + `version` + `autopilotUpdate` + `epicGroups` + `currentStatus` + `monitorQuestions`（モニターで答える質問）+ `humanWait`（🙋 の付いた人間待ちと「AI に任せる」が押せるか `[{issue, title, status, aiStatus, kind, delegate:{ok, action?, nextPhase?, code?, error?}}]`）+ 並列の計画 `schedule` / `schedulerLimits` / `schedulerOverrides` + GitHub API の残り `rate`（少ないほう）/ `rateLimits`（トークン → `core` / `graphql` の `{remaining, limit, reset}`）/ `rateThresholds`（`{skip, warn}`）+ まだ残っている片づけ `mergeTidies`（`[{issue, kind, left, closeFails, stuck, at}]`。`stuck` は 3 回続けて閉じられなかった）+ 人間のマージを受け取った知らせ `merged`（`[{issue, stopped?, stuck?}]`））を JSON で返す。items は `priority`（自分の値）と `effectivePriority`（`{priority, source: own\|inherited\|default, from}`）を持つ |
| `GET /status.json` | 現在地の材料（`buildStatusMaterial`）: `groups`（EPIC ごと）・`priorities`（優先している順）・`running`・`waitingHuman`・`nextInterview`・`pendingDecisionsTotal`・`blocked`・`recentHistory`・`currentStatus` |
| `GET /api-usage` | GitHub API の呼び出しの記録の集計（`{generatedAt, windows:[{key:'1h'\|'24h', calls, cost, rateLimited, fallbacks, failures, byToken, byCaller}], remaining:[{tokenKinds, resource, remaining, used, autopilotCost, outside, resetAt}]}`）。記録のファイルを読むだけで GitHub に触らない（[`github-api.md` の「API の呼び出しの記録」](github-api.md#api-の呼び出しの記録2697)） |
| `GET /status` | `{paused, pausedBy, pausedAt, authError, reauthHint, booting, bootWait, notice, assignee, concurrency, claudeUsage, usagePause, usageOverrides, version, autopilotUpdate, running:[{issue,phase}], monitorQuestions}`。`pausedBy` は `human` / `auth` / `usage`。`usagePause` は判定結果（`pause, window, percent, threshold, resetsAt, thresholds, forced[]`） |
| `GET /log?issue=<n>` | 実行中 item の画面（herdr / tmux の pane。人間観測用） |
| `GET /blocked` | 止まっている（人間の答えを待つ）worker の一覧（画面・理由・選択肢）と、答えの履歴 |
| `POST /blocked/answer` | body `{issue, keys:["1"]}` か `{issue, text:"..."}`。止まっている worker に人間の答えを送る（キーは `1`〜`9` / `enter` / `esc` / `up` / `down` など決まったものだけ） |
| `POST /answer` | body `{issue, answers:[{q, key, note?}], proceed: boolean}`。`q` は質問の `id`。質問の JSON と同じ名前の `id` で送っても受ける（`q` と `id` の両方があって値がちがえば 400・#3551）。モニターで質問に答える（「モニターで答える」の節）。`proceed:false` はメモだけ保存（daemon のローカル）、`proceed:true` は答えを Issue に記録して 🙋 を外す（全部の質問に答えが要る。足りなければ 400、worker が実行中なら 409）。設計がまだの EPIC は、答えを書くだけで 🙋 を外さない（`{released:false, held, message}`） |
| `GET /delegate/findings` | `?issue=N`。「AI に直してもらう」のダイアログで見せる、PR のいちばん新しい round の bot の指摘（`{issue, pr, findings:{round, id, body, counts}\|null, pendingInstructions:[]}`）。押したときだけ REST を 1 回。Project に無いと 404 |
| `POST /delegate` | body `{issue, instruction?}`。`instruction` があれば、目印付きのコメントとして Bot で PR に残してから 🙋 を外す（address-review の段だけ。空は 400・ほかの段は 409 `no-instruction-phase`・PR が無いと 409 `no-pr`）。モニターの「AI に任せる」（「モニターの『AI に任せる』」の節）。🙋 を外して（まだ分解していない EPIC は Sprint Backlog へ動かしてから）autopilot に渡し、pause 中でなければ 1 tick 回す。`{ok:true, issue, action:'release'\|'decompose', nextPhase}`。入力が違うと 400、Project に無いと 404、🙋 が無い（まだ分解していない EPIC を除く）・worker が実行中・答え待ちの質問がある・トラッカー・止まった EPIC（`halted`）・人間がする作業・設計がまだの EPIC（`undesigned`）・押したときに読み直したら AI が確かめ / 直しを始めていたリリース確認（`ai-turn`・#6030）などは 409 `{error, code, issue, message}`（`message` は人間向けの日本語の文。断ったことは daemon のログにも残す）、GitHub に書けないと 502 |
| `GET /release-check/page?issue=N` | モニターの中で開く確認の画面（HTML・#6075）。開くたびに GitHub を 3 回読む（会話・本文・PR の版）。始まっていない確認は 409。[`screens/release-page.md`](screens/release-page.md) の「モニターの中の確認の画面」 |
| `GET /release-check/shot?issue=N&kind=agreed\|now&…` | その画面の絵を 1 枚。決めた置き場の画像だけで、ほかは 404 |
| `POST /release-check/undo?issue=N` | リリース確認の「答えを AI に渡す」を、AI が読み始める前に取り消す（🙋 を付け直す・#5614）。渡していなければ 409 `no-handover`、読み始めていれば 409 `busy` |
| `GET /release-check` | `?issue=N`。「確認の結果を書く」のダイアログで見せる、トラッカーのいちばん新しい round の観点（`{issue, check:{round, id, body, points:[{id,title,body}], previewUrl}\|null, reviewed}`）。押したときだけ REST を 1 回。Project に無いと 404 |
| `POST /release-check/merge-check` | `?issue=N`（画面を開いているあいだの自動の確かめは `&auto=1`。小さな PR で行の版だけが古いとき、止めずに続ける）。全部 OK の EPIC の topic → develop の PR を、人間が GitHub で Approve してマージする前に確かめる（#2544・#3259）。**Bot は Approve・マージをしない**。版が変わっていれば、先にいまの版に合わせる（関わる観点があれば受け入れ確認に戻す・無ければ全部 OK の目印を書き直す・#6080）。通れば `{ok:true, issue, pr, url, head, notes:[{code, text}], reason, words}`（`head` は確かめた topic の SHA の短い形。`notes` は `protected` / `draft` と、いつも最後にリリースの分類の `release-after-school` / `release-anytime` / `release-unknown`）。モニターは注意の頭に、`mergeNoteIcon` の印を付ける（`protected` / `draft` / `release-unknown` と知らない code は ⚠️、文の頭に 🕘 / 🏫 がある分類の案内 `release-anytime` / `release-after-school` は付けない）。断ると 409（`code` は `src/release-merge.js` の `REFUSE_TEXT` のキーと、印で断る `fixing` / `fixed-after-ok` / `ai-turn`・#6030、止まった EPIC の `halted`）、読み取りの失敗は 502。断るときも `message`・`words`（3 つの文）・`version`・`turn` を返す。Project に無いと 404 |
| `POST /release-check/close` | `?issue=N`。topic → develop の PR は merged なのに開いたままの EPIC を、PR を読み直して確かめてから Close にして閉じる（「EPIC を閉じる」・#2544）。材料が無いと 409 `no-offer`、PR がまだ merged でないと 409 `pr-not-merged`、worker の実行中・二重押しは 409、閉じきれないと 502 |
| `POST /host-turn/check` | `?issue=N`。ホストの手が要る 1 件だけ GitHub を読み直し、板に映す（[`screens/host-guide.md`](screens/host-guide.md)）。GitHub には書かない。読めなければ 502 |
| `POST /epic-turn/answered` | `?issue=N`。設計の相談のページで答えたことを知らせ、印を `reading`（AI が答えを読んでいます）に替える（モニターの「答えた」・#6030）。答え待ちの印が無いと 409 `not-asking`。GitHub の印を読み直し、もう先へ進んでいれば書かずに `unchanged: true` |
| `POST /screen-check/open` | `?issue=N`。［画面を見る］を押したとき。PR の版が行と同じなら `open:true`。違えば `open:false` と知らせの文を返し、板の行の版を新しくする。GitHub を読めなければ `open:true` |
| `POST /screen-check/switch` | `?issue=N`。「PR を見る」の行を、人間が画面の確認に替える。`shooting:true` なら AI が画面を撮る番になった。見る画面が無い・終わった・AI の番は 409、GitHub を読めないときは 502（[`small-pr-check.md`](small-pr-check.md)） |
| `POST /aside` | body `{key: Issue の番号か "learn", aside: boolean, needs: [画面で見ていた用]}`。作業机の「いまはやらない」に外す / 戻す（`tmp/autopilot-state/aside.json`）。`needs` は `GET /board` の `deskNeeds[key]`。いまの用がそれより増えていれば `409 {code:"changed", notNow:true}`。外したものは `GET /board` の `aside`。GitHub には書かない（[いまはやらない](screens/desk.md#いまはやらない)） |
| `POST /human-plan/done` / `draft` / `accept` / `reject` | `?issue=N`。人間の作業の予定を済みにする / AI に案を頼む / 案を本文に書く / 案を捨てる。`done`・`accept`・`reject` は body `{id}`（画面に出ている予定・案の印）。いまのものと違えば 409。GitHub に書けなければ 502（[`screens/desk.md`](screens/desk.md#人間の作業の予定)） |
| `POST /desk/reread` | `?issue=N`。GitHub の画面から戻ったときに、次の 1 件の PR だけを読み直し、板の表示を直す（[`screens/desk.md`](screens/desk.md#マージapprove閉じた-pr)）。GitHub には書かず、Issue も閉じない。同じ Issue は 30 秒に 1 回。読まなかった・読めなかったときも 200 で `{read:false}` |
| `POST /design-order/sync` | 設計の順番（設定 `designView` のビュー）をすぐ読み直す。`{ok, at, recent}`。読めなければ `502`（前の順番は `GET /board` の `designOrder` に残る）、設定が無ければ `409`。前の［同期］から 5 秒のあいだは読み直さずに、前の結果を返す（`recent: true`）。GitHub には書かない（[次に設計する EPIC](screens/desk.md#次に設計する-epic)） |
| `POST /design/ask` | body `{issue, seen?}`。EPIC の設計を頼む（#6126）。合意ずみ・閉じた・もう頼んだものは `409`。ほかのセッションが設計中なら `409` と `{code:"owner", owner}` を返し、その文を `seen` に入れて送り直すと受ける。ほかの相談中は、ストーリーの案までを受けて `ahead: true` を返す。案を 2 つ頼んだとき（`slot`）・相談のあとでないと進めないとき（`talk`・`later`）は、`code` と理由を付けて `409`（#6141）。記録は `tmp/autopilot-state/design/<EPIC>.json`、検証のファイルは `design/<EPIC>-verify/`（#6131・`state-machine.md`） |
| `GET /design/page` | `?issue=N&run=R`（`&theme=light\|dark`）。枠の中で開く相談のページ（HTML・#6128）。`sandbox` と CSP の頭を付ける。回が古ければ 409、頼んでいなければ 404 の 1 枚。GitHub は読まない |
| `POST /design/draft` | body `{issue, run, patch}`。相談の書きかけのうち、変えた所だけを残す。返事の `form` がいまの書きかけ。先に答えが送られていれば `late:true` で、言葉は次のページに残す。GitHub には書かない |
| `POST /design/answer` | body `{issue, run, seen, key}`。答えを受け、すぐ AI の続きを始める。`seen` は画面に見えていた答え、`hosts`（省ける）は見えていたホストへの頼みの様子 `[{n, state}]`、`key` は押した 1 回の印（同じ印は 2 度数えない）。断るときは 409 で `code`（`sent`・`moved`・`changed`・`lacks`）と、いまの書きかけ `form`。記録を書けなければ 500 で、受けたことにしない |
| `POST /design/back` | body `{issue, run, count}`。`run` の答えまで設計を戻す（#6137）。`count` は画面に出ていた、取り消していない答えの数で、違えば見ていない答えがあるので 409 `moved`。渡したあと・GitHub に書いているあいだは 409 `locked` |
| `POST /design/quit` | body `{issue, later?}`。設計をやめて並びに戻す。作りかけは残る。`later: true` なら、並びからも外して「いまはやらない」へ（返事の `aside`。ほかの用があれば外さずに `false`）。断り方は `/design/back` と同じ |
| `POST /design/withdraw` | body `{issue, n}`。ホストへの頼み `n` を取り下げ、指示書を消す（#6139）。結果が戻ったあと・取り下げずみは 409 `moved` |
| `POST /design/host` | body `{issue}`。［ホストで続ける］。3 回続けて止まっていなければ 409。いまの AI を止め、ここまでの答えの入った指示書を作って、頼みだけのページを出す |
| `POST /design/seen` | body `{issue}`。設計中に閉じられた知らせ（`GET /board` の `designClosed`）を見たことにする（`seen: true` になり、画面ではたたむ）。作りかけは残す |
| `POST /finished/seen` | `?issues=1,2&date=YYYY-MM-DD`。済みを画面に出した日（見た日）を覚える（`tmp/autopilot-state/finished.json`）。初めて見た日だけを残す。GitHub には書かない（[マージから本番まで](screens/epic-flow.md#マージから本番まで)） |
| `GET /talks`・`GET /talks/image`・`POST /talks`・`/talks/again`・`/talks/pick`・`/talks/answer`・`/talks/choose`・`/talks/split`・`/talks/first`・`/talks/propose`・`/talks/unknown`・`/talks/draft`・`/talks/mark`・`/talks/images`・`/talks/make`・`/talks/add`・`/talks/task`・`/talks/handed`・`/talks/close`・`/talks/stop`・`/talks/remove` | 人間が話したこと（言葉・画像・AI の見分け）を見る・渡す・もう一度頼む・GitHub に作る・やめる・消す。GitHub に書くのは `/talks/make` と `/talks/add` だけ（`/talks/task` は読むだけ）。形は [`talk.md`](talk.md) |
| `POST /release-check/review` | 人間の答えを受ける口。モニターの画面は body `{issue, round, seen}`（`seen` は見えている答え）か `{issue, resume:true}`（続きを送る）か `{issue, round, notYet:{reason, version}}`（［まだ出さない］の理由・#6080）、ダイアログは `{issue, round, results:[{id:"R1", verdict:"ok"\|"ng", note?}], comment?}`。どちらも同じ判断を通し、GitHub を読み直してから結果のコメントを Bot で書き、🙋 を外す。断るときは 409 で `code`（`ai-turn`・`halted`（止まった EPIC）・`not-release-check`・`merged`・`closed`・`stale-round`・`already-answered`・`draft-changed`・`incomplete`・`unknown-picture`（印の付いた絵が置き場に無い）・`in-flight`・`no-answer`）と `message`。GitHub を読めなければ 502 で何も書かない。表は [`screens/release-page.md`](screens/release-page.md) の「だれの番か・答える所を開くか」 |
| `POST /release-check/draft` | 確認の画面の書きかけを 1 つの置き場（`tmp/autopilot-state/release-drafts.json`）に残す。変えた観点だけを送る。GitHub は読まない・書かない |
| `POST /tick` | interval を待たず 1 サイクル即実行。`{ran, paused, picked:[...], running:[...]}` を返す。実行中は `409 {busy:true}`、pause 中は `{ran:true, paused:true, picked:[]}` の no-op |
| `POST /pause` | 新規ディスパッチを止める（実行中はそのまま。マージしたものの片づけは進む）。再起動をまたいで残す（`tmp/autopilot-state/human-pause-<port>.json`） |
| `POST /resume` | ポーリング再開（usage の auto-pause 中は `409 {forceResumeRequired:true}`）。人間の pause のファイルを消す |
| `POST /force-resume` | Claude 使用量の auto-pause を強制再開。超過中の枠はその枠の次のリセットまで auto-pause しない。`{paused, pausedBy, overrides}` |

| `POST /refresh` | 俯瞰ボードを即時再取得（`listItems`）。モニタの上の行の ⋯ の「更新」。レート僅少時は `{refreshed:false, skipped:'rate-limited'}` で no-op |
| `POST /later` | body `{issue, later: boolean}`。`💤 later` を付与 / 除去する（モニタの「💤 あとで」/「↩ 今やる」）。Issue 単位で直列化し連続リクエストは最後の目標へ畳み込む。既に目的の状態なら書き込まない。`{issue, later, changed}` を返す |
| `POST /priority` | body `{issue, direction: 'up'\|'down'}` か `{issue, priority: 'P0'..'P3'}`。Project の `Priority` を書く（モニタの行の ⋯ は `priority` を送る）。`{issue, priority, from}` を返す |
| `POST /failures/dismiss` | body `{id}`。モニターの失敗の一覧から 1 件を消す（#2875）。無い id は `{dismissed:0}`（別のタブで片づけ済み） |
| `POST /failures/clear` | モニターの失敗の一覧をすべて消す。`{dismissed: 消した件数}` |
| `POST /scheduler` | body `{maxTotal, maxHeavy, ...}`（`null` で上書きを外す）。並列の上限を一時的に変える（再起動で消える）。`{overrides, limits}` を返す |
| `POST /stop?issue=<n>` | その item の worker（herdr の workspace / tmux の session）を止めて force-stop。止めた Issue は Blocked + 🙋 になり、人間が再開するまで起動し直さない（#3500・「worker を止める」） |
| `POST /inject?issue=<n>&phase=<p>` | 並行上限を超えて 1 フェーズを割り込み投入。Kind=Task の Issue は 409 で断る。設計がまだの EPIC と子は、始める段なら 409 `undesigned` |
| `POST /resolve-conflict?issue=<n>` | PR の base とのコンフリクトを AI に解消させる（モニタの 🔀 解消）。Status と 🙋 は変えない。並行上限の外。実行中なら 409、OPEN の PR が無ければ 409。EPIC の topic → develop の PR は、PR に直接 push せず develop を topic に取り込む PR を作って解く（取り込み中・取り込む PR の CI 待ちなら始め直さず、応答の `message` で何を待っているかを返す。競合で人間に渡した取り込む PR は、PR を作り直さずにそのブランチの競合を解いて push する） |
| `POST /current-status` | 「🧭 現在地を作る」。現在地の artifact を作り直す worker を 1 つ起動する（202）。走っている間は 409 |
| `POST /shutdown` | daemon プロセスを安全停止 |

```bash
TOKEN_HEADER="X-Autopilot-Token: $(cat /tmp/autopilot-http-token-8787)"
curl -s localhost:8787/status | jq                            # 状態確認（合言葉は要らない）
curl -X POST -H "$TOKEN_HEADER" localhost:8787/tick | jq        # 今すぐ 1 tick 実行
curl -X POST -H "$TOKEN_HEADER" localhost:8787/pause            # 一時停止
curl -X POST -H "$TOKEN_HEADER" localhost:8787/resume           # 再開
curl -X POST -H "$TOKEN_HEADER" 'localhost:8787/stop?issue=123' # #123 を force-stop
```

### 停止

```bash
# 安全停止（推奨）: HTTP で止める（合言葉のヘッダが要る）
curl -X POST -H "X-Autopilot-Token: $(cat /tmp/autopilot-http-token-8787)" localhost:8787/shutdown

# または PID ファイル経由（pkill -f は daemon 自身を巻き込むため使わない）
kill "$(cat /tmp/autopilot-daemon.pid)"
```

SIGTERM / SIGINT でも終了し、PID ファイルは終了時に削除される。

## 認証の無人運用（auto-pause と回復）

- **GitHub App 秘密鍵**: ローカルの `~/.config/smalruby-bot/private-key.pem`（ホストのファイルを read-only でマウント）。
  コンテナは AWS にログインしない。鍵は取られうる前提で置き、そのかわりすぐに替えられるようにする
  （替え方の正は `docs/github-app-bot/README.md` の「鍵のローテーション」）。
- **トークンが取れないときの auto-pause**: daemon は interval ごとに認証ヘルスチェックを行い、
  bot トークンが取得できなくなると **auto-pause**（`pausedBy: "auth"`）して Web モニタに
  手順（鍵のファイルと `bin/bot-token --whoami` を確かめる。鍵が無い・替えたときは人間が新しい鍵を置く）を表示する。
  回復すると**自動で resume** する（人間が押した pause は上書きしない）。

- **トークンが取れないままでも起動できる（起動待ち）**: 鍵のファイルが無いときのように、起動の時点で
  bot トークンが取れないときも daemon は落ちない。先に Web モニタを立て、**起動待ち**
  （`booting: true` + `pausedBy: "auth"`・`notice: "boot-auth"`・状態ピル **`認証待ち`**）として
  「Bot のトークンが取れません（autopilot は起動待ち）」と、鍵の確かめ方を表示する。人間が鍵を置き直すと
  （30 秒ごとに確かめ直す）、Project の情報を取って稼働を始める。起動待ちの間は Project 情報が要る操作
  （`/tick` / `/refresh` / `/resume` / `/later` / `/inject` / `/resolve-conflict`）を `503 {booting:true}` で断る。
  認証が通る起動でも、最初に Project 情報を取り終えるまでの数秒は `booting: true`（`notice: "starting"`・
  ピル **`起動中`**）。稼働中にトークンが取れなくなったときは `notice: "auth"`（auto-pause 中）。
  **GitHub API のレート制限**（`API rate limit exceeded` / secondary rate limit）で起動できないときも
  exit しない（exit すると supervisor の再起動でまた落ちるだけなので）。モニタを立てたまま
  **起動待ち**（`booting: true` + `bootWait: {reason:"rate-limit", message, resetAt, retryAt}`・
  `notice: "boot-rate-limit"`・ピル **`API 待ち`**）にし、`gh api rate_limit`（レート消費なし）で残量 0 の
  資源のリセット時刻を見て、その少し後に取り直す。リセットが分からないときは 30 秒から倍々で待つ
  （1 回は最長 10 分。過ぎたら残量を見直す）。レート制限では auth の pause にしない。
  認証・レート制限以外の起動エラー（GitHub に届かない等）は従来どおり exit して supervisor に任せる。
  `--once` は待たずに終了する。

## 人間の一時停止は再起動をまたいで残る

人間が止めた（`POST /pause`・モニタの「一時停止」、`pausedBy: "human"`）ことは
**`tmp/autopilot-state/human-pause-<port>.json`**（`AUTOPILOT_STATE_DIR` で置き場を変えられる。
`monitor-answers.json` と同じ置き場）に残す。daemon は起動時、HTTP を立てる前・最初の tick より前に
このファイルを読み、あれば **pause したまま**始める（`/status` の `pausedAt` に止めた時刻）。
crash → `autopilot-supervise` の再起動で、人間の知らないうちに tick が回るのを防ぐため。
起動のときの孤児の復帰（in-flight のまま worker のいない item の再ディスパッチ・`recoverOrphanedWorkers`）も、
一時停止中（human・auth・usage のどれでも）は worker を起こさない。再開のあとの tick の `recoverStalledInFlightWorkers` が拾う。

- ファイルを消すのは人間の再開（`POST /resume`・モニタの「再開」）だけ。起動待ちの間も、人間の pause の
  `/resume` だけは通す（ほかの pause の `/resume` は従来どおり `503 {booting:true}`）。
- auth / usage の auto-pause はファイルに残さない（起動時に改めて判定する）。auto-resume は人間の pause を
  外さない（`authRecoveryPatch` / `usagePauseAction` は `pausedBy` が `auth` / `usage` のときだけ外す）。
- 判断は `phases.js` の `restoredHumanPause` / `humanPauseFileAction`、読み書きは daemon の
  `restoreHumanPause` / `persistHumanPause`。

## 停止中の片づけ

人間の一時停止（human）・使用量の停止（usage）のあいだも、**マージしたもの・GitHub で閉じたものの片づけ**は進む。
残った言葉を新しい Issue にする → Status を Close にする → Issue を閉じる（🧱 infra は閉じない）→ 🙋 を外す → worktree を消す、の順。
新しい作業（worker・タスク・topic の取りこみ・自動のマージ・CI の直し）は始めない。待ちが外れたものも、始まるのは再開のあと。

- **いつ動くか**: 停止中の tick は何もしないので、板を読み直したあとに動く（`tidyWhilePaused`）。モニターを開いていれば 5 分ごと、
  だれも見ていなければ 30 分ごと。［更新］でも動く。相手は、読み直した板の PR と Issue の様子から選ぶ。
- **動かないとき**: 認証の失敗による停止・起動待ち・板を読めなかった回。人間の停止と認証の失敗が重なったときも動かない（`mayTidy`）。
  GitHub API の残りが少ないあいだは、板を読み直さないので動かない。停止中の tick が残りだけを見て（0 点）、戻れば動く。
- **途中で失敗したら**: 残りを `tmp/autopilot-state/merge-tidy.json` に覚え、次の回（動いているときは tick）に残りだけを続ける。再起動をまたいで残る。
  - 閉じる呼び出しの返事が切れたら、閉じているかを読んでから決める。読めなければ、次の回に読む。
  - 開いたままと分かった失敗だけを数え、3 回続いたら `GET /board` の `mergeTidies` の `stuck` が true になり、作業机の知らせが「GitHub で閉じてください」に替わる。くり返しは続ける。
  - 印（🙋・PR の面）は 5 回でやめる。worktree は 1 回だけ試す。
- **開き直した Issue**: マージのあとで人間が開き直した Issue は、もう閉じない（`getMergeFacts` の `reopened`）。開き直したあとに別の PR をマージすれば、また片づける。
- 覚えと進め方は `merge-tidy.js`、相手を選ぶのは daemon の `applyMergeProgression`・`applyClosedReconcile`・`tidyWhilePaused`。

## Claude 使用量の auto-pause と強制再開

Claude の使用量（セッション枠）が 100% に達すると worker はプロンプトを受け付けなくなり、
watchdog の再起動も効かずに `stalled; restart limit reached` で Blocked になる。そこで
手前で **auto-pause**（`pausedBy: "usage"`）して新しいタスクを入れないようにする。

- **閾値**: セッション（直近 5 時間）**90%** 以上、または週間（7 日）**95%** 以上。
  settings の `usagePause` で変更できる（部分指定は既定とマージ。100 より大きくするとその枠では止めない）:
  ```json
  { "usagePause": { "sessionPercent": 85, "weeklyPercent": 98 } }
  ```
- **止めるのは新規ディスパッチだけ**。実行中の worker はそのまま続ける（既存の pause と同じ）。
- **判定しないケース**: usage が読めない（ファイル無し・非サブスク）とき、その枠の `resetsAt` を
  過ぎているとき（枠はリセット済み）、`resetsAt` が無く usage ファイルが枠の長さ以上古いとき。
  usage は worker 稼働時にしか更新されないが、`resetsAt` を過ぎれば据え置きのままでも**自動で再開**する。
- **人間 / 認証の pause は上書きしない**。自動再開するのは `pausedBy: "usage"` のときだけ。
- **強制再開**（`POST /force-resume`・モニタの `⚡ 強制再開…` → `再開する` の 2 段階）: いま閾値を
  超えている枠に「その枠の次のリセットまで」の override を付けて再開する。override は**枠ごと**で、
  セッションで強制したあとに週間が閾値を超えたら、週間側で改めて auto-pause する。リセット時刻を
  過ぎると override は自動で外れて通常の判定に戻る（daemon 再起動でも外れる＝in-memory）。
- **usage pause 中の `POST /resume` は `409 {forceResumeRequired:true}`** を返し解除しない（次の再評価で
  即また pause される上、上限に近いことを見落とさせないため）。モニタの ▶ は強制再開の確認段を開く。
- 判定は `phases.js` の純粋関数（`usagePausePlan` / `usageForceOverrides` / `usagePauseAction`）。
  daemon は usage を読み直すたび（毎 tick・`GET /board`・worker 完了時）に再評価する。usage は
  ローカルファイル読みなので GitHub API を消費しない。

## CLI（単発フェーズ実行・動作確認）

```bash
# あるフェーズだけを 1 Issue で試す
node tools/autopilot/bin/autopilot <phase> <issue> [options]

# 例: triage を試す（claude を起動せず配線だけ確認）
node tools/autopilot/bin/autopilot triage 123 --dry-run

# 実 claude で triage を通す（worktree を作って実行、結果を Project に反映）
node tools/autopilot/bin/autopilot triage 123
```

主なオプション: `--owner` / `--project` / `--repo` / `--command`（claude 起動コマンド差し替え）/
`--worktree <path>` / `--no-worktree` / `--dry-run` / `--no-apply`。

`phase` は `triage` / `discuss` / `understand` / `decompose` / `implement` / `review` /
`address-review` / `verify`（`tools/autopilot/src/phases.js` の `PHASE_BY_COMMAND`）。

## テスト

```bash
cd tools/autopilot && node --test    # 純粋ロジックの unit テスト（依存なし）
```

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
