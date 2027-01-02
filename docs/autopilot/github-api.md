# autopilot — GitHub API の制限対策と、tick の速さ

> autopilot の全体は [`README.md`](README.md)。

API の呼び出しを減らすしくみと、tick が遅いときの調べ方。

## GitHub API レート制限対策

Bot 単独・GraphQL 偏重だとレート制限に当たる（実測: Bot の GraphQL 残 0 / REST 残 4987）。
次の分散・削減を行う:

| 対策 | 内容 |
|---|---|
| **トークン分散** | **書き込み**（コメント・ラベル・Draft/Ready・Project 編集・close）= Bot（名義が見える操作）。**読み取り**（一覧・PR/Issue 情報・レビュー状態・アクティビティ）= 個人トークン（`AUTOPILOT_READ_TOKEN` → env `GH_TOKEN` → `gh auth token` → Bot フォールバック）。`AUTOPILOT_READS=bot` で従来動作。**読み取りのトークンが上限のエラーを返したら、その 1 回を Bot で流し直し**、応答の `X-RateLimit-Reset`（取れなければ 1 時間）まで読み取りのトークンを「使い切り」と覚えて、そのあいだの読み取りを Bot へ回す（`project.js` の `ghWithReadFallback`。判断は `phases.js` の `shouldRetryReadWithBot` / `readExhaustionFromError` / `isReadExhausted`）。書き込みは Bot のまま |
| **GraphQL / REST の使い分け** | バッチ読み（ボード enrichment・closed 状態一括確認・レビュー状態）= GraphQL（alias 50〜100 件/回）。単発読み（PR 情報 `/pulls/N`・Issue メタ `/issues/N`・コメント一覧）= REST。別枠の予算を並行活用する。**Project の項目の一覧（`listItems`）は REST＋ETag**（下の「Project の項目を REST＋ETag で読む」） |
| **問い合わせ対象の限定** | Issue/PR の広い問い合わせは **`🤖 autopilot` ラベル付き限定**（label healing が非終端 item に毎 tick 担保）。**ステータス限定**: 終端（Close/Done）は定常問い合わせから除外。旧「リポジトリ全体の closed 一覧（最大 1000 件 × 毎 tick）」は廃止し、**非終端 item + `autopilot-after` 依存先だけ**の state をバッチ確認（`getIssueStates`） |
| **書き込み削減** | sticky コメントは**内容が変わったときだけ** PATCH（`stickyUpsertPlan`）。Issue ラベルは item-list の値を再利用して面同期の再取得を廃止 |
| **残量監視・自動退避** | `rate_limit`（レート消費なし）を tick ごとに Bot / 個人の両方で確認し、最小残量をモニタに表示。**残量 < 200 で低優先処理（PR 面投影・ボード更新）を自動スキップ**（warn は < 500）。dispatch・merge 検知は継続し、回復で自動復帰。`rate_limit` の口は同じ人の別のトークンの消費を数えないことがあるので、**読み取りの「使い切り」のあいだは read の GraphQL を残り 0 として扱う**（`withReadExhaustion`）。`/status`・`/board` の `readFallback` に「読み取りのトークンを使い切り・HH:MM まで Bot で読んでいます」を出し、モニターの最下部の帯にも出す。ボタンの口（`POST /delegate`・`POST /answer`）が上限で失敗したときは、gh のコマンド行ではなく何が起きたかと戻る時刻を返す（`rateLimitSurfaceMessage`） |
| **呼び出しの記録** | すべての gh の呼び出しを、呼び出し元の名前・点数つきで 1 行ずつ記録する（下の「API の呼び出しの記録」） |

### Project の項目を REST＋ETag で読む（#2698）

`listItems`（tick・ボードの取り直し・`findItemId`）は、`gh project item-list`（GraphQL・1 回約 100 点）ではなく、
REST の `GET /orgs/{owner}/projectsV2/{n}/items`（無ければ `users/...`）で読む。

- **ETag**: 1 ページ 100 件で、ページごとに応答の `ETag` と `Link` と中身を daemon のメモリに覚え、次は `If-None-Match` を送る。
  **304（変わっていない）は上限に数えない**ので、一覧が変わっていなければ 0 点。変わったページだけ 200（REST の `core` で 1 点）。
  再起動のあとは 1 回だけ全部取り直す（フィールドの一覧 1 点 + ページ数）。
- **トークンごとに覚える**: ETag はトークンごとに違う（Bot の ETag を読み取りのトークンで送ると 200 になる）。tick は読み取りの
  トークン、ボードの取り直しや `findItemId` は Bot で読むので、覚えはトークンごと（sha256 の頭をキーにし、トークンそのものは置かない）。
  Bot のトークンは 1 時間ごとに替わるので、覚えるのは 4 つまでにし、古いものから捨てる。
- **形**: フィールドの値は `fields=<Status / AI Status / Kind / Size / Priority / 段階 などの id>` を付けたときだけ返る。ラベル・担当は
  `content.labels` / `content.assignees`、項目の id は `node_id`。`src/project-rest.js` の `restItemToGhItem` で item-list の
  形にしてから `normalizeProjectItem` を通すので、daemon から見える形は変わらない（並び順も同じ手動の並び順）。
- **戻し方**: env `AUTOPILOT_ITEMS_READS=graphql` で従来の `gh project item-list` に戻せる。
- **確かめ方**: `GET /api-usage`・モニターの ⋯「API の使い方」の `listItems` の行が、REST で 0 点（304）になっていること。

### Project の一覧を短い間にくり返し取らない（#2705）

`project.listItems` の入口で、直近に取った一覧を使い回す。tick・`POST /tick`・`/inject`・`/delegate`・リリース確認・
ボードの取り直し・`findItemId` は、どれもこの入口を通る。

- **60 秒以内なら使い回す**: 既定は 60 秒。env `AUTOPILOT_ITEMS_MEMO_MS` で変えられ、`0` で使い回さない。
  覚えるのは daemon のメモリだけ（トークンを問わず 1 つ。一覧の中身はトークンで変わらない）。
- **取りに行っている最中なら分け合う**: 同じ時に 2 つの道から呼ばれても、取りに行くのは 1 回。
- **書いたら捨てる**: daemon が Project を書いたとき（`setField`・`addIssue`・`editLabels`）は覚えを捨て、次は取り直す。
  取りに行っている最中に書き込みがあれば、その結果は覚えない（書き込みより前の一覧なので）。
- **「更新」は取り直す**: モニターの「更新」（`POST /refresh`）は使い回さない。
- **［同期］は相乗りもしない**: 設計の順番の［同期］は `{fresh: true}` で、取りに行っている最中のものが終わるのを待ってから取り直す
  （人間が GitHub で替える前に読み始めた一覧で答えないため）。
- 呼び出しごとに別の配列を返すので、daemon が受け取った一覧を書きかえても覚えは変わらない。
- 判断は `phases.js` の `listItemsMemoAction`（純粋関数）、覚えと取得は `project.js` の `listItemsMemoized`。

### 設計の順番と段階を 1 組で読む（#6356）

設計の順番（ビュー `designView`）・EPIC の「段階」・本文の `合意:` の行・Issue の開閉は、別々の問い合わせで返る。
そろって読めたときだけ、`GET /board` の `designOrder` を全部まとめて新しくする。どれか 1 つでも読めなければ、全部を前の組のまま残す。

| 読むもの | 5 分ごとの板の読み直し | ［同期］ |
|---|---|---|
| ビューの並びと段階（`getViewOrder`） | REST＋ETag。`fields=<段階の id>` を付ける（付けないと題だけが返る） | 同じ |
| ビューに出ていない EPIC の段階 | いつもの一覧（`listItems`）に欄を足したもの。問い合わせは増えない | 一覧を取り直す（REST＋ETag） |
| 本文の `合意:` の行・開閉 | 板のまとめ読み（`getBoardEnrichment`）の結果を使う | `getEpicBodies`（GraphQL・50 件で 1 回） |

- 変わっていなければ、一覧もビューも 304 で、API の残りは減らない。段階の id は、一覧が起動のときに 1 回読むフィールドの一覧から取る。
- 読んでいるあいだに人間や autopilot が書きかえて、読んだものどうしが食い違ったときは、`design-order.js` が決める。ふつうはビューを正とし、
  autopilot が書いたもの（`design-handoff-io.js` の段階と `合意:` の行）は、書く前に読み始めたものより新しいとみなす。
- autopilot が書いた値は、読み直しを待たずに最後の組へ写す（`noteDesignWrite`）。読んだ時刻は変えない。
- 列「段階」の無い Project では、ビューの並びだけを読む。

### 終わった項目を Project でアーカイブする（#2706）

一覧の取得（`listItems`）はアーカイブしていない項目を全部読むので、終わった項目が積もると 1 回の点数が増える
（2026-12-01 は 576 項目のうち 545 項目が終わった項目で、手でまとめてアーカイブした）。daemon は tick の低い優先の処理
（PR 面投影のあと）で、次の項目を Project でアーカイブする。

- **選ぶ項目**: Status が Close / Done で、GitHub の Issue（または PR）が閉じていて、閉じてから **7 日**以上たったもの。
  1 回の tick で多くても 20 項目。古く閉じたものから。実行中の項目は選ばない。
- **新しい読み取りはしない**: 閉じた時刻（`closedAt`）と状態（`contentState`）は、一覧の REST の項目（`content.closed_at` /
  `content.state`）から取る。`AUTOPILOT_ITEMS_READS=graphql`（`gh project item-list`）で読んでいるあいだは、閉じた時刻が無いので
  アーカイブしない。
- **設計の途中で閉じた EPIC は外す**: モニターの設計の作りかけを残しているあいだ（閉じてから 30 日）はアーカイブしない。開き直したときに続きを頼めるようにするため。
- **人間が戻したとき**: Project の画面の「アーカイブした項目」から戻すと、一覧にまた出る。daemon はそれを見て、その項目を
  **30 日**はアーカイブしない（覚えは daemon のメモリだけ。再起動すると忘れる）。
- **状態は変えない**: Status・AI Status・ラベルはそのまま。先行 Issue（`autopilot-after`）の判定は GitHub で閉じているかで決まるので、
  アーカイブして一覧から消えても変わらない。
- **長さを変える**: env `AUTOPILOT_ARCHIVE_AFTER_DAYS`（既定 7。`0` でアーカイブしない）。
  `tmp/autopilot_up.sh` の起動コマンドの頭に付けて残す（下の「tick が遅いとき」）。
- 判断は `phases.js` の `selectArchivableItems` / `archiveBookkeeping`、アーカイブは `project.js` の `archiveItem`、
  呼び出しは daemon の `applyAutoArchive`。レートの残りが少ない tick では、ほかの低い優先の処理と一緒に飛ばす。

### マージから本番までの読み取り

マージしたものが本番に出たかは、板を読み直したあとに REST で読む（`finished-io.js`）。1 回に調べるのは、新しく閉じた Issue 20 件と
デプロイの run 20 件まで。残りは次の回に回す。結果は `finished.json` に残し、本番に出たもの・同じ run は読み直さない。本番を待つものが無ければ run を読まない。

### API の呼び出しの記録（#2697）

何がどれだけ API を使っているかを数字で見るため、`project.js` の `gh()` を通るすべての呼び出しを記録する。

- **置き場**: `tmp/autopilot-api-ledger.jsonl`（daemon の checkout の `tmp/`。1 行 1 件の JSON を追記）。8 MB を超えたら
  `.1` へ移して新しく始める（古い `.1` は消える。おおよそ 1〜2 日分）。env `AUTOPILOT_API_LEDGER` で場所を変えられ、`off` で記録しない。
- **1 行に書くこと**: 時刻（`at`）・トークンの種類（`tokenKind`: `bot` / `read` / `board` / `unknown`）・トークンの指紋（`tokenId`。
  sha256 の先頭 12 字。値そのものではない）・`api`（`rest` / `graphql`）・呼び出し元（`caller`）・点数（`cost`）と
  その出どころ（`costSource`: `measured` / `estimate` / `unknown`）・応答の状態（`status`）・ページ数（`requests`）・残り
  （`remaining` / `limit` / `used` / `reset` / `resource`）とその出どころ（`rateSource`: `headers` / `rate_limit`）・成否（`ok`）・
  上限で失敗したか（`rateLimited`）・Bot へ切りかえた呼び出しか（`fallback`。#2690 が付ける）・かかった時間（`ms`）。
  **引数・URL・本文・エラーの文は書かない**（秘密を入れない）。
- **点数の取り方**:
  - `gh api`（REST・GraphQL）には `--include` を足し、応答の頭（`X-RateLimit-*`）と状態を読む。頭は本文から取り除いて
    呼び出し側へ返す（エラーの `stdout` からも除く）。REST は 1 ページ 1 点、304（変わっていない）は 0 点（gh は 304 を
    終了コード 1 で返すが、記録では成功として扱う）。呼び出し側が自分で `--include` を付けたとき（ETag を読む `listItems`）は、
    頭を読んで記録しつつ、頭ごと呼び出し側へ返す。
  - `gh api graphql` の問い合わせ（mutation でなく `--jq` で絞らないもの）には `rateLimit{cost remaining resetAt}` を足し、
    本文の点数を読む（`measured`）。
  - `gh project item-list` / `gh pr view` など api 以外は、呼ぶ前後に `gh api rate_limit`（点数を使わない）を見て、残りの差で
    推定する（`estimate`）。同じトークンをほかで同時に使うと差に混ざる。また `rate_limit` の GraphQL は、実際の応答の頭と
    違う窓の数を返すことがある（2026-12-01 に実測）ので、推定は目安。
- **トークンの種類**: 値で見分ける。`board` は、daemon の `refreshBoard` の文脈の中で Bot のトークンを使った呼び出し。
- **呼び出し元の名前**: `project.js` の関数の名前（`caller`）に、daemon の文脈をつなぐ（`tick:getIssueStates`・
  `refreshBoard:getBoardEnrichment`・`dispatch:setField`・`http/delegate:findPrForIssue`・`trackerStickies:upsertMarkedComment`）。
  文脈は `api-ledger-io.js` の `withApiScope`（`AsyncLocalStorage`）で付ける。

**見方**: `GET /api-usage` が、直近 1 時間・24 時間の、トークン別・呼び出し元別の点数と回数（点数の多い順）、上限で失敗した回数、
Bot へ切りかえた回数を返す（記録のファイルを読むだけ・GitHub に触らない）。モニターでは ⋯ の「API の使い方」で表にする。
「いまの残り」は、応答の頭で見た最新の残り（トークンと資源ごと）と、同じ窓で autopilot が使った点数の合計を並べ、
GitHub の数えた使用から autopilot の分を引いた差を **「autopilot の外」**（人間がほかで使う gh など）として出す。

![API の使い方（⋯ のメニューから開く）](./screenshots/monitor-api-usage.png)

### tick が遅いとき（調べ方と対処）

tick が終わらないと、新しい作業の開始・質問の答えの反映が遅れる。**API を待っている時間**と、**API を呼んでいない空き**
（多くは git）に分けると、原因を絞れる。

**測る**: 「API の呼び出しの記録」から、直近 20 回の tick を出す（daemon の checkout で流す。読むだけ）。

```bash
node -e '
const L=require("fs").readFileSync("tmp/autopilot-api-ledger.jsonl","utf8").trim().split("\n")
  .map(s=>{try{return JSON.parse(s)}catch{return null}}).filter(r=>r&&/^tick:|^trackerStickies|^refreshBoard/.test(r.caller));
const T=[];let last=0;
for(const r of L){const t=Date.parse(r.at);
  if(r.caller==="tick:listItems"){if(t-last>60000)T.push({at:r.at,t,api:0,pages:0});last=t;T.at(-1).pages++}
  if(T.length)T.at(-1).api+=(r.ms||0)/1000}
T.slice(0,-1).map((x,i)=>({at:x.at,tick:Math.round((T[i+1].t-x.t)/1000)-300,api:Math.round(x.api),pages:x.pages}))
  .slice(-20).forEach(x=>console.log(x.at,"tick",x.tick,"秒 / API",x.api,"秒 / 一覧",x.pages,"ページ"))'
```

- `tick` は「次の tick が始まるまでの時間 − 間隔（300 秒。`--interval` を変えていれば直す）」。間隔のあいだのボードの更新も `api` に
  入るので、`api` のほうが長く出ることがある。モニターの「tick を 1 回走らせる」で早く始まった回は負の値になるので、読まない。
- 目安は 30〜130 秒（worker が多いほど長い）。200 秒を超える回が続いたら、次の表で調べる。

| 見えるもの | 原因 | 対処 |
|---|---|---|
| `tick` が `api` よりずっと長い。`time git status` が何十秒もかかる | macOS からマウントした `/app` では、ファイルの inode だけが変わることがある。git は既定で inode も比べるので、変わっていないファイルの中身を全部読み直す | `git config core.checkStat minimal`（下） |
| 一覧のページが増えていく（1 ページ 100 項目・約 2 秒） | 終わった項目が Project にたまっている | アーカイブまでの日数を短くする（「終わった項目を Project でアーカイブする」の `AUTOPILOT_ARCHIVE_AFTER_DAYS`） |
| git もほかのコマンドも遅い | コンテナの負荷が高い（`/proc/loadavg` が CPU の数の 2〜3 倍）。headless ブラウザの残り・jest・裏の `git gc --auto` | `ps -eo pid,etime,pcpu,args --sort=-pcpu` で見る。止めるのは自分のプロセスだけ |
| `api` が長い | 担当の Issue・EPIC の数だけ 1 件ずつ順に読む | 設定では縮まない。呼び出し元ごとの回数を `GET /api-usage` で見て、コードを直す |

**`core.checkStat=minimal`**: git が「変わったか」を、更新時刻（秒まで）とサイズだけで見分ける。

```bash
git config core.checkStat minimal     # main の checkout で 1 回。全 worktree に効く
git config --unset core.checkStat     # 既定に戻す
```

- 弱み: 同じ秒のうちに、サイズを変えずに書きかえた変更は、見落とすことがある。
- inode だけがずれているかは、`git ls-files --debug <file>` の `ino` / `mtime` / `size` と `stat <file>` を比べて確かめる。
- 1 回だけ試すなら `git -c core.checkStat=minimal status`。読み直した直後は index が新しくなり、既定でも速いので、交互に何度か測る。

**再起動・コンテナの作り直しをまたいで残るか**: どちらもホストの checkout の中のファイルなので、コンテナを作り直しても残る。

| 設定 | 置き場 | 消えるとき |
|---|---|---|
| `core.checkStat` | `.git/config`（全 worktree で共有） | clone し直したとき |
| `AUTOPILOT_ARCHIVE_AFTER_DAYS` | `tmp/autopilot_up.sh` の 2 か所の起動コマンドの頭（`AUTOPILOT_ARCHIVE_AFTER_DAYS=1 tools/autopilot/bin/autopilot-supervise …`） | スクリプトを作り直したとき。効くのは、このスクリプトで起動し直してから（supervisor がクラッシュのあとに起動し直しても、env は前のまま） |

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
