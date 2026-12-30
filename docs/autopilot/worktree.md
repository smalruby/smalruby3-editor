# autopilot — worktree（Issue ごとの隔離作業場）

> autopilot の全体は [`README.md`](README.md)。

worker とセッションの作業場の作り方・消し方。

## worktree（Issue ごとの隔離作業場）

```bash
bin/autopilot-worktree create <issue> [base-ref]   # 軽量（既定 base: origin/develop）
bin/autopilot-worktree create <issue> --full        # npm install + build:dev も行う
bin/autopilot-worktree path <issue>                 # パス表示
bin/autopilot-worktree remove <issue> [--delete-branch]
bin/autopilot-worktree list
bin/autopilot-worktree check-deps [<worktree>]      # 共有の node_modules が lock と同じか
```

**セッションの worktree（#4084）**: 人間と対話するセッションの AI・そのサブエージェントも、同じ軽量の worktree を
Issue の番号なしで作る。素の `git worktree add` は node_modules が無く、単体テストを流せない（RED を確かめられない）ので使わない。

```bash
bin/autopilot-worktree create --name <名前>                         # origin/develop を detach で見る
bin/autopilot-worktree create --name <名前> --detach <ref>          # ある commit を detach で見る
bin/autopilot-worktree create --name <名前> --branch <既存ブランチ>  # PR の取りこみ・ぶつかりの解消
bin/autopilot-worktree create --name <名前> -b <新ブランチ> [<base>] # 新しいブランチ（既定 base: origin/develop）
bin/autopilot-worktree path --name <名前>
bin/autopilot-worktree remove --name <名前> [--delete-branch]
```

置き場は `.autopilot-worktrees/<名前>`。名前は英数字で始まり英数字・`.`・`_`・`-` だけで、`issue-<N>`（worker の置き場）は使えない。
用意するもの（node_modules・prepare の生成物・`.env` の写し・infra の依存）は worker と同じ。`--full` も使える。

**共有の node_modules と lock のずれ（#4084）**: 軽量の worktree の root の `node_modules` は main checkout のもの（人間と共有）で、
develop の lock より古いことがある。worktree を作るとき（worker・セッションとも）、main の `node_modules/.package-lock.json`
（入っている版）と worktree の `package-lock.json` を `tools/autopilot/src/lockfile.js` で比べ、ずれていれば理由と直し方を
warn に出す（作業は止めない）。直し方は、ほかで `npm install` / `npm ci` が走っていないことを確かめてから main で
`npm ci` を 1 回流す（同時に走らせない）。ブランチで lock を変えた（依存を足した）ときは `--full` を使う。
いつでも `bin/autopilot-worktree check-deps .` で確かめられる（ずれ = 終了コード 1）。

daemon も見張る（#4088）。更新の確認（起動直後と 15 分ごと・origin/develop を fetch する）のあとに、main の
`node_modules/.package-lock.json` と `origin/develop:package-lock.json` を同じ比べ方（`lockfile.js`）で比べ、
ずれていればモニターの下の帯に「📦 依存のずれ（N 件）」の札を出す（判断は `src/deps-drift.js`、I/O は daemon の
`checkDepsDrift`。`GET /board` と `GET /status` の `depsDrift`）。札を押すと、違う版の先頭と直し方が出る。
lock の blob と入っている版の更新時刻が前回と同じなら比べ直さない。読めないときは前回の結果を残す。
`npm ci` は**自動では流さない**（install を同時に走らせない決まりのため）。人間待ち（🙋）にもしない。
ほかで install が走っていないときに、人間かセッションの AI が main で 1 回流すと、次の確認で札が消える。
`npm ci` は main の作業ツリーの `package-lock.json` で入れるので、main が origin/develop より古い（lock を変えた PR が develop に
入った直後など）ときは、先に main の develop で `git pull` する（古いまま流しても札は消えない。直し方の手順にも書いてある）。

**root の node_modules には共有の置き場を作らない（#4089・人間の決め）**: infra のように lock の sha256 でキーにした
置き場（下の「infra の共有の置き場」）を root の `node_modules` にも作る案は採らなかった。置き場 1 つで約 1.6 GB を使い、
共有の `/app` のディスクに余裕が無いため。lock を変えるブランチ（依存を足す・上げる PR）は、これまでどおり
`--full`（worktree ごとに `npm install` + `build:dev`）で作る。使い終わった `--full` の worktree は早めに
`remove` して、ディスクを空ける。

軽量モードは `.env` をコピーし `node_modules`/dist を main checkout へ symlink するので、
`npm install` / `build:dev` 無しで即作業できる（`@smalruby/*` は main の dist に解決される）。
単一パッケージのソース編集を想定。クロスパッケージのソース編集は `--full`。

ブランチにだけある新しいワークスペースのパッケージ（main の `node_modules` にリンクが無いもの。例: topic ブランチの
`@smalruby/ja-notation`）は、worktree の中の `packages/node_modules/<name>` に相対 symlink を張って解決させる
（`packages/<pkg>/...` から上へたどると `packages/node_modules` を通る）。共有の `node_modules`（named volume）には書かない。

`infra/<project>/node_modules`（npm workspaces の外）は、main checkout の入っている版
（`node_modules/.package-lock.json`）が worktree の `package-lock.json` と同じときだけ main へ symlink し、
違う・main に無いときは lock でキーにした**共有の置き場**へ symlink する。
main checkout は人間と共有で develop より古いことがあり、そのまま共有すると worktree の lock に足された
依存が無くてテストが読み込めないため。比べるのは package ごとの `version` / `resolved`
（`tools/autopilot/src/lockfile.js`。他プラットフォーム向けの optional 依存は無くてよい）。
`npm ci` は lock に固定された版を入れるので 3 日ルールに反しない。

**infra の共有の置き場（#1456）**: worktree ごとに `npm ci` すると 1 worktree あたり約 1.45 GB・約 4 分
（5 プロジェクト分）かかるため、`<WT_ROOT>/.infra-node-modules/<project>-<package-lock.json の sha256 先頭16桁>/`
に 1 回だけ入れ（worktree の `package.json` / `package-lock.json` をコピーして `npm ci`）、同じ lock の worktree
（同じ develop から切ったもの）はそこを共有する。

- 作りかけは `<置き場>.tmp.<pid>` に入れ、完成してから rename で置く（途中の状態は見えない）。
- 作成・リンク・掃除は置き場ごとの `<置き場>.lock`（`mkdir` の排他）の中で行う。持ち主の pid が死んだロックは
  奪う。ロックが待ちの上限（`AUTOPILOT_INFRA_LOCK_WAIT` 秒・既定 900）までに取れなければ、従来どおり worktree で
  `npm ci` する。置き場の中身が lock と合わなければ入れ直す。
- どの worktree の `infra/*/node_modules` からも指されなくなった置き場は、worktree の片付け（下の #1362・
  `bin/autopilot-worktree remove`）の後に `bin/autopilot-worktree prune-infra-store` が消す（ロック中のものは
  飛ばす。持ち主の死んだ作りかけ・ロックも消す）。手で呼んでもよい。登録済みの worktree に見えないものが
  1 つでもあると（ホストから呼んでコンテナの `/app/...` が見えない等）、使用中かを確かめられないので何も消さない。

**自動の片付け（#1362）**: daemon が PR の merge を検知して Project を Close に進めたとき
（merge-progression）と、GitHub で閉じた Issue を Close に揃えたとき（closed-reconcile）に、その Issue の
worktree とローカルブランチを片付ける（🧱 infra の Issue も対象）。リモートブランチは消さない
（`gh pr merge --delete-branch` に任せる）。ローカルブランチは autopilot が作った `topic/autopilot-*` だけ
消し、`--pr` で別名のブランチを checkout していた場合は worktree だけ消す。gitignore されたファイル
（`tmp/` のスクショや結果 JSON など）は worktree ごと消える。次のどれかに当てはまるときは**消さずに**
daemon ログに理由を残す（残った worktree は `bin/autopilot-worktree remove` で手で消す）:

- その Issue の worker が実行中
- worktree に未コミットの変更か未追跡ファイルがある（`git status --porcelain` が空でない）
- ブランチの先端が `origin/<base>`（`autopilot-base:` の値、無ければ develop。fetch 後）に含まれない
  （merge せずに閉じた Issue はここで残る）
- detached HEAD でブランチが分からない、または判定中に git がエラーになった

判定は `phases.js` の `shouldCleanupWorktree`（純粋関数）、git の実行は daemon の `cleanupIssueWorktree`。
片付けに失敗しても Close への前進は止めない。

**手元の dev server は 1 つまで（#5567）**: webpack の dev server は 1 つで 2〜3 GB を使い、2 つ重なると 8 GB のコンテナで
ほかの worker を始められなくなる。画面の確かめは CI のブランチのプレビューで行い、手元の dev server は例外にする。

- **`tools/autopilot/bin/dev-server start`**（`--port`・`--minutes`）だけで起動する。番人のプロセスが 127.0.0.1:8591 で待ち受け、
  それを「コンテナで 1 つ」の鍵にする。番人が終わればポートが空くので、古い鍵は残らない。
- 最長 15 分で、プロセスグループごと止まる。`stop` は自分の作業場のものだけを止める。`status` は、だれが使っているかと残りの時間を出す。
- ほかの作業場が使っている・番人の外で動いている（人間の `npm start` など）・空きメモリが 3 GB 未満のときは、起動せずに終了コード 3 で返し、
  プレビューで確かめるよう案内する。ほかのものは止めない。
- 動かしているあいだ、その作業は見立てによらず「重い」と数える（`phases.js` の `devServerIssues` → daemon の `runningWorkersForPlan`。
  モニターの重さの表示も同じ）。
- 判断は `src/dev-server.js`、番人は `src/dev-server-io.js`。

**画面の確かめのブラウザは 1 つを使い回す（#5575）**: 重いのは、ブラウザの数より同時に開いているエディタの枚数
（1 枚で約 400 MB・何もしなくても 0.2〜0.4 コア）。使い回しと合わせて、同時に使う数に上限を付ける。

- **仕込み**: runner が worker の `NODE_OPTIONS` に `--require …/src/shared-browser-hook.js` を足す（前からある値は残す）。Playwright の
  `chromium.launch` が、番人のブラウザへの接続に替わる。確かめのスクリプト・自作のスクリプト・pw-check のどれも、書き方はそのままでよい。
  セッションの AI は `tools/playwright-verify/on-preview.mjs` で流すと同じになる。
- **番人**（`bin/shared-browser serve`）: 要るときに自動で起動し、127.0.0.1:8592 を「コンテナで 1 つ」の鍵にする。だれも使わなくなって 3 分で終わる。
  ブラウザが落ちたら、次の人のために起動し直す。様子は `bin/shared-browser status`。
- **上限**: 同時にスクリプト 3 本（1 つの作業につき 2 本）・画面 5 枚（1 本につき 3 枚）。超えたら先に来た順に待つ。使う人は接続を
  張ったままにするので、スクリプトが落ちても枠は戻る。1 本のスクリプトが 2 つめのブラウザを開くときは待たせず、1 本と数える。
- **待ちすぎたとき**は、上限を超えて通す（制限時間を使い切らせない）。スクリプトは 4 分・1 枚目の画面は 60 秒・2 枚目からは 15 秒。
  2 枚目からが短いのは、画面を開いたまま待ち合って止まらないようにするため。待ちを短くすると上限が破れ、画面が 18 枚まで増えたことがある（#5605）。
- 作業は `AUTOPILOT_ISSUE`（無ければ cwd）、スクリプトはプロセスで見分ける。
- **使い回さないもの**: 目に見える起動（`headless: false`）・`channel`・`slowMo`・ほかの人に響く引数（`--disable-web-security` など）。
  番人が使えないときも、これまでどおり自分で起動する。`AUTOPILOT_SHARED_BROWSER=off` で切れる。
- 判断は `src/shared-browser.js`、番人は `src/shared-browser-io.js`、仕込みは `src/shared-browser-hook.js`。
  Selenium の integration テストと Playwright MCP は対象外。

**dev server・ブラウザの後片付け（#1381・#2463）**: worker が UI 確認で起動した dev server（`webpack serve` /
`npm start`）は、worker の tmux を閉じても残り、8601 をふさいだり、別の worktree の古いコードを返したり、
親を失って大きくなり続けたりする。integration テストや pw-check を途中で止めたときのブラウザ
（chromedriver・chromium・headless_shell）も、作業場が消えたあとまで残る。

- **worker**: implement・verify・review・address-review・resolve-conflict のプロンプトの「終わる前の後片付け」で、
  dev server は `setsid -f` で起動して PGID を記録しプロセスグループごと止め、結果ファイルを書く前に
  **`tools/autopilot/bin/cleanup-leftovers`**（`--dry-run` で一覧だけ）を流す。自分の worktree を cwd に持つ
  dev server・ブラウザだけを止める。
- **webpack のコマンド行**: webpack-cli は `process.title = "webpack"` で `/proc/<pid>/cmdline` を `webpack` だけに
  書き換える。`webpack serve` だけを探すと npm と sh だけが止まり、webpack そのものが親を失って残るので、
  引数の無い `webpack` も dev server として扱う。

それに加えて daemon が次のときに止める（SIGTERM・種類と PID と理由を daemon ログに残す）:

- **run が終わったとき**: その Issue の worktree を cwd に持つ dev server・ブラウザ
- **worktree を片付けるとき**（上の自動の片付け）: `git worktree remove` の前に、その worktree のもの
- **毎 tick の掃除**: cwd の worktree が削除済みのもの（`/proc/<pid>/cwd` が `(deleted)`）と、
  Status が終端（Close / Done）の Issue の worktree のもの

止めるのは **autopilot の worktree（`.autopilot-worktrees/issue-<N>`）を cwd に持つプロセスだけ**。
main checkout（`/app`）や人間・ほかのセッションが立てた dev server・ブラウザ、worker が実行中の Issue のものは止めない。
ブラウザは実行ファイルの名前（先頭の語）だけで見る（引数にブラウザの名前が出るだけの jest や `pgrep` は含めない）。
`pkill -f` のような広い一致は使わず、`/proc` を読んで PID と cwd で特定する（`/proc` が無い環境では何もしない）。
判定は `phases.js` の `selectLeftoversToStop`（純粋関数）、プロセスの列挙と停止は daemon の
`listProcesses` / `stopWorktreeLeftovers`。

**base 追従（stale 起点の衝突防止・#950/#953）**: 新ブランチ作業フェーズ（implement 等）**と**
PR ブランチ作業フェーズ（review / address-review）の**両方**で、着手時に daemon が作業ブランチを
最新の base（`autopilot-base:` 指定 or develop）へ **merge** して自動追従する（rebase ではなく
merge = 既に push 済みの Draft PR ブランチでも force push 不要）。長時間・複数日にまたがる作業や、
PR 作成後に develop が進んで PR が CONFLICTING になる問題を防ぐ。PR フェーズでは worker が必ずしも
push しないため、clean に追従できたら daemon がその merge を **push** してリモートの PR を mergeable
に保つ（implement は後で worker が自分の commit ごと push するので push 不要）。

**コンフリクトの解消（#1348）**: base 追従がコンフリクトしたら、daemon は merge を途中のまま残し、
本来のフェーズの前に **`autopilot-resolve-conflict`**（AI Status `Resolving Conflicts`）を走らせる。
worker は両側の変更を確かめて解消し（`package-lock.json` は PR 側を採って
`npm install --package-lock-only --before <3日前>` で作り直す）、lint と関係するテストを通してから
merge commit を作り、PR があれば push する。daemon は worker の申告だけでなく、merge が完了して base を
取り込んだこと・PR ブランチのリモートが同じ commit であることを git で確かめる。base を取り込んだかは、
**始めたときに取りこもうとしていた commit**（`MERGE_HEAD`）で見る。解いているあいだに base が進んでも結果を捨てず、
進んだ分は次の追従に任せる。解消できたら本来の
フェーズを続け、できなければ merge を中断して元に戻し、コンフリクトしたファイルと理由を添えて
Blocked + `🙋 HITL` にする。

レビュー待ちなどで着手されない PR は、モニタの **🔀 解消** ボタン（`POST /resolve-conflict`）で
同じ worker を走らせる。こちらは **Status と 🙋 を動かさない**割り込みで、AI Status だけ解消中に
`Resolving Conflicts` にして終わったら元に戻す。clean に merge できる（コンフリクトしていない）
なら worker を起動せず push だけする。解消できなければ理由をコメントし、🙋 を付けて人間に渡す。

**汚れた worktree（#3841）**: base 追従は、worktree にコミットしていない変更や未追跡のファイルがあると
merge を始めない（`skipped-dirty`）。ただし未追跡の生成物（Python のキャッシュ `__pycache__/`・`*.pyc`。
判定は `phases.js` の `classifyDirtyWorktree`）だけなら、`git clean` で消してから追従する。
ほかの汚れが残るときに resolve-conflict（ボタン・topic 宛ての自動マージ）を頼まれたら、worker を起動しても
直せないので、同じ頼みを繰り返さずに **Blocked + 🙋** にし、汚れているファイルの一覧をコメントする
（Status を動かさない上の決まりの例外。🙋 だけでは理由が見えにくく、Blocked なら自動マージの候補からも外れる）。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
