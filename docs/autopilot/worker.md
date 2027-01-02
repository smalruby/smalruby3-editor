# autopilot — worker の設定・端末・止まったとき

> autopilot の全体は [`README.md`](README.md)。

worker がどの設定で起動し、どの端末で動き、止まったらどうなるか。

## worker 設定（フェーズ別 model / effort・追加ディレクトリ）と起動時スナップショット

worker（子 claude）の起動構成は `tools/autopilot/src/settings.js` の
**DEFAULT_SETTINGS（推奨構成: 実装・レビュー系 = opus、分類・対話系 = sonnet）** を基底に、

1. リポジトリ共通の `tools/autopilot/settings.json`（任意・コミット可）
2. 開発者ごとの `~/.config/autopilot/settings.json`（または env `AUTOPILOT_SETTINGS` のパス）

の順で deep merge して決まる。設定例:

```json
{
  "addDirs": ["~/ghq"],
  "phases": {
    "default": { "effort": "medium" },
    "implement": { "model": "opus", "effort": "high" }
  }
}
```

- `addDirs` は worker に読み書きを許可する追加ディレクトリ（`--add-dir`）。参照リポジトリ群
  （ghq 等）を許可する用途。
- `phases.<phase>.model` / `.effort` / `.args` でフェーズ単位に上書き。`effort` は
  `--effort` フラグになるため、対応していない Claude Code では指定しない（既定は未指定）。
- `designView` は、モニターの「設計の順番」に使う GitHub Projects のビューの番号（[`screens/epic-flow.md`](screens/epic-flow.md#設計の順番)）。
- `turnStaleMinutes` は、確かめ・直し・設計の印が新しくならないとき、止まっているとみなすまでの分（既定 120。[`screens/epic-flow.md`](screens/epic-flow.md#印)）。
- `hostStaleMinutes` は、ホストの AI が引き取ったあと動きが無いとき、止まっているかもしれないとみなすまでの分（既定 1440 = 24 時間。[`screens/host-guide.md`](screens/host-guide.md#だれの番か)）。
- `away` は、席を離れているときの知らせ（[`screens/desk.md`](screens/desk.md#席を離れているときの知らせ)）。`idleMinutes`（さわっていないとみなすまで・既定 5）・
  `gatherMinutes`（知らせの間隔・既定 10）・`lateAnswerHours`（あとから GitHub に書いた答えに返事をする時間・既定 24）・
  `login`（知らせる相手の GitHub の名前。既定は daemon の担当）。`login` は開発者ごとの設定に書き、リポジトリの `settings.json` には書かない。
- `talk` は、話したことを AI が読み終わる・案を書き終わるめやすの分（`baseMinutes`・`perWaitingMinutes`・`maxMinutes`）と、同時に読む数（`maxWorkers`。既定 2）。[`talk.md`](talk.md#めやす)。
- `workerContext` は起動時に読み込むもの。`{"rules":"phase","skills":false,"connectors":false}` が既定（フェーズに要る決まりだけ・スキルの一覧と
  claude.ai のコネクターは無し）。前の形に戻すなら `{"rules":"all","skills":true,"connectors":true}`。理由と一覧は [`prompts.md`](prompts.md)。
- 人間のメモリは、設定によらずいつも読み書きさせない（[`compromise.md`](compromise.md) の「worker を人間のメモリに触れさせない」）。
- env `AUTOPILOT_CLAUDE_CMD` は従来どおり**最優先**（settings を使わず固定コマンドで起動）。

daemon は**起動時にプロンプト一式 + 解決済み settings を tmpdir へスナップショット**し、
run 中に checkout のブランチが切り替わってもプロンプト/設定が変わらない（worker は
スナップショットの絶対パスを Read する。`--add-dir` は daemon が自動で付与）。

### 許可プロンプトで停止しない — `auto` モード + プロンプトを読んで答える

worker は**非対話**で動くので、許可プロンプトで止まると運用が止まる。worker は
**コンテナ内 root** で動くため、`bypassPermissions`（= `--dangerously-skip-permissions`）は
使えない（root で拒否 + 参考にしたガイドラインでも避ける）。そこで **`--permission-mode auto`** を採用する:

- **`auto` モード**は AI classifier（`claude auto-mode defaults` の allow / soft_deny / hard_deny
  ルール）が **通常の開発操作を自動許可・危険操作を自動拒否**し、**対話プロンプトを基本出さない**。
  `bypassPermissions` の「全バイパス」とは異なり危険操作は自動拒否するので、規定に抵触しにくい。
  root でも起動できる。
- **`auto` モードでは allowlist（`--allowedTools` / `permissions.allow`）は機能しない**（classifier が
  判定を握る）。そのため `buildClaudeCommand` は `auto` のときこれらを**出力しない**
  （`acceptEdits` 等にフォールバックしたときの保険として定義だけ残す）。
- **それでも対話プロンプトが出た場合は、止めずに画面を読んで答える**（既定。下の
  「worker の端末（herdr / tmux）と、止まった worker の扱い」）。AI が NG と判定したものだけ一時停止して、
  モニターから人間が答える。settings の `blocked.mode: "hitl"` にすると従来どおり、`tPromptMs`（既定 6 秒）
  で打ち切って Blocked/🙋 にする。
- review/verify フェーズは、トークンを大量消費する `/code-review` などの **動的 Workflow を起動しない**
  （プロンプト内で軽量なインライン敵対的レビューを行う。`autopilot-review.md`）。
- セキュリティ上の位置づけ: `auto` は「全許可(bypass)」ではなく **classifier による限定自動許可**。
  devcontainer はディスク隔離 + egress allowlist 前提（`.claude/rules/devcontainer-workflow.md`）。

## Claude runner の堅牢性

対話 Claude Code を端末（herdr / tmux）で起動し、キーを送って駆動する。完了検出の権威は
**「結果ファイル（`AUTOPILOT_RESULT_FILE`）の出現」**（pane トークンは人間観測用の補助）。
watchdog が次を処理する:

| 課題 | 検出 | 対応 |
|---|---|---|
| 起動しない | pane が準備完了するまでポーリング（ブラインド sleep しない） | `T_ready` 超で kill→再起動 |
| インタビューで停止 | pane 無変化が継続 | `T_idle` 超で再起動（no-interview 指示を強めて再投入） |
| 原因不明の長時間稼働 | 絶対上限 `T_max` / 手動 force-stop（人間を待つあいだは数えない） | worker の端末を止める |
| 終了したのに状態不変 | サブプロセス実体をポーリング（`pane_dead` 等） | 最終結果を反映 |

再起動回数を数え、上限超で `Blocked` + HITL に escalate。判断ロジックは
`tools/autopilot/src/phases.js` の `evaluate`（純粋関数・テスト済み）。

**1 回の run の時間**は settings の `watchdog`（分単位）で決める。既定は 60 分で、52 分の時点で
worker に「まとめに入れ」（協調的チェックポイント）の信号を送る。大きな実装が 1 回に収まらず
checkpoint を繰り返して上限（3 回）に近づくなら、ここを延ばす:

```json
{ "watchdog": { "maxMinutes": 60, "softMinutes": 52 } }
```

- `softMinutes` を省くと `maxMinutes` − 8 分。不正な値（0 以下・`softMinutes` ≥ `maxMinutes`）は既定に戻る。
- run が無いまま作業中の表示が残った item を Blocked にする猶予（stuck 検知）は `maxMinutes` + 5 分。
- 解釈は `phases.js` の `watchdogFromSettings`。変えたら daemon の再起動で反映される。

## worker の端末（herdr / tmux）と、止まった worker の扱い

worker は既定で [herdr](https://github.com/herdrdev/herdr) の上で動かす（tmux に切りかえられる）。herdr は
pane の中の Claude Code の状態（`idle` / `working` / `blocked` / `done`）を判定するので、許可や確認の
プロンプトで止まった worker にすぐ気づける。

### しくみ

- **1 worker = herdr の workspace 1 つ**（label = `autopilot-<phase>-<issue>`。tmux の session 名と同じ）。
  autopilot 専用の herdr の session（既定 `autopilot`）を使い、server は daemon が
  `herdr --session autopilot server` で画面なしに起こす（tmux は使わない）。
- 起こし方: `workspace create --cwd <worktree> --label <name> --env K=V ...` → `pane run <pane> "exec claude ..."`。
  `exec` なので claude が終わると pane と workspace も閉じる（tmux の session が消えるのと同じに扱える）。
- 指示は `pane send-text` → `pane send-keys Enter` で送る（`agent prompt` は Enter が効かないことがある）。
  届いたかどうかは下の「送り直しの決まり」で見る。
- **autopilot が止まるときは全部一緒に止める**: daemon の `exit` で `herdr session stop autopilot`
  （中の worker ごと止まる・ゾンビを残さない）。tmux のときは、その daemon が起こした worker だけを止める。
- 端末の I/O は `terminal.js` にまとめ、runner と daemon は tmux / herdr のコマンドを直接書かない。

### 送り直しの決まり

指示を送ったあと、受理（busy・結果ファイル・blocked）が見えないときの扱い（`phases.js` の
`planResend` / `promptStillInInput` / `acceptWindowFor`・純粋関数）:

- **受理を待つ時間**は `watchdog.acceptWindowMs`（既定 8 秒）。マシンが重いときは、1 CPU あたりの
  loadavg（1 分）の倍率で延ばす（上限 4 倍。値は scheduler と同じ daemon の `readResources`）。
- 待っても受理が見えなければ、送り直す前に画面を読む。**入力欄（最後の `❯` / `>` の行から下）に
  指示の文がまだ残っていれば、文を送らずに Enter だけを送る**。重いときに Enter だけが捨てられると
  文が入力欄に残るので、文と Enter を送り直すと文がつながるだけで送信されないため。残っていなければ、
  今までどおり文と Enter を送る。
- 送り直しを `watchdog.maxSendAttempts`（既定 4 回）まで使い切ってさらに待っても受理が見えず、画面も
  そのあいだ変わっていなければ、黙って `tIdleMs`（10 分）まで待たずに **worker を起こし直す**（`maxRestarts` を
  使い切っていれば失敗として Blocked）。画面が動いているときは、busy の見落としで実は動いているかもしれないので
  殺さずに待つ（そのあとは `tIdleMs` が見る）。人間を待っているあいだ（blocked で一時停止中）は、送り直しも時計も進めない。

### blocked のとき（止めずに続ける）

devcontainer の中で動くので、基本は続けてよい。見回り（3 秒）で 2 回続けて blocked に見えたら:

1. **画面を読む**（herdr の `pane read --source visible`。最後の実線 `───` より下だけを見る）。
2. **決まった形をルールで判定**（`blocked.js` の `classifyBlockedScreen`・純粋関数）:
   - NG（force push・`cdk deploy`・AWS への書き込み・`.env` や鍵・`gh pr merge`・広い `rm -rf` など）→ 一時停止
   - フォルダの信頼の確認 → 「Yes, I trust this folder」を選ぶ
   - 「Do you want to proceed?」型 → **`1. Yes`（今回だけ）**。「always allow」「switch to auto mode」は選ばない
3. **決まった形でなければ AI が判定**: `claude -p --model haiku` に画面を渡し、`{"verdict":"ok"|"ng","keys":[...]}`
   を返させる（tmpdir で動かし CLAUDE.md は読ませない。数秒・数円）。ok なら答え、NG・読めない返事なら一時停止。
4. **同じ画面に 3 回答えても進まない**ときも一時停止する（答えのループを防ぐ）。

**一時停止したら**、モニターの上に「⏸ 止まっている worker」が出て、人間が答えるまで待つ（[`screens/blocked.md`](screens/blocked.md)）。

どれに何と答えたか（ルール・AI・人間）は、daemon のログ・`GET /blocked` の履歴・
`$TMPDIR/autopilot-blocked-log.jsonl` に残る。

### 設定（settings.json）

```json
{
  "terminal": { "backend": "herdr", "herdrSession": "autopilot", "herdrBin": "herdr" },
  "blocked": { "mode": "handle", "judge": true, "judgeModel": "haiku", "judgeTimeoutMs": 90000 }
}
```

- `terminal.backend`: `herdr`（既定）/ `tmux`。env `AUTOPILOT_TERMINAL` が最優先。herdr が入っていなければ
  ログを出して tmux で動く。別の daemon を試すときは env `AUTOPILOT_HERDR_SESSION` で session を分ける。
- `blocked.mode`: `handle`（既定。読んで答える・人間を待つ）/ `hitl`（従来どおり打ち切って HITL）。
- `blocked.judge: false` にすると、決まった形でないものはすべて人間を待つ。
- 解釈は `blocked.js` の `resolveTerminalSettings`。daemon の再起動で反映される。

### herdr の入れ方（devcontainer）

いまは手で入れる（あとで Dockerfile に入れるときはこの版と sha256 を使う）。herdr.dev は外への通信を絞るプロキシの
許可の一覧に無く届かないので、GitHub の releases から取る:

| 版 | ファイル | sha256 |
|---|---|---|
| 0.9.5 | `herdr-linux-aarch64` | `17d7536f2da50859523680ef279dffcac8e4a235f4e46fe8da6c2ec44141897c` |

```bash
curl -fsSL -o /usr/local/bin/herdr \
  https://github.com/herdrdev/herdr/releases/download/v0.9.5/herdr-linux-aarch64
echo "17d7536f2da50859523680ef279dffcac8e4a235f4e46fe8da6c2ec44141897c  /usr/local/bin/herdr" | sha256sum -c -
chmod +x /usr/local/bin/herdr
mkdir -p ~/.config/herdr && printf '[update]\nmanifest_check = false\n' > ~/.config/herdr/config.toml
```

x86_64 の devcontainer では `herdr-linux-x86_64` を使い、release の digest で sha256 を確かめる。
`manifest_check = false` は、許可の一覧の外にある判定ルールの更新を取りに行かないため（同梱のルールで動く）。

### 調べたこと（herdr 0.9.5）

- **イベントの購読**: socket API（`<session>/herdr.sock`、1 行 1 JSON）の `events.subscribe` で
  `pane.agent_status_changed`（pane ごとに `pane_id` が要る）・`pane.exited`・`workspace.closed` などを
  受け取れる。見回り（3 秒の polling）の代わりにできるが、いまは polling のまま（3 秒で十分・
  再接続の扱いが要らない）。速くしたくなったら、runner の待ちをこのイベントで起こす形にする。
- **`agent explain <pane>`** で blocked と判定した規則と根拠が見られる（調べるとき用）。
- herdr の `agent start --kind claude` を使わなくても、pane で claude を起こせば herdr が見つけて判定する。

## Bot 権限外パス（workflows 等）は push しない（人間へ返す）

GitHub App bot は `workflows` 権限を持たないため、`.github/workflows/**` /
`.github/actions/**` を含む push は拒否される。push には **`bin/autopilot-push`** を使う:

- 変更にこれらのパスが**含まれない** → `bin/bot-git push`（Bot 名義・通常経路）
- **含まれる** → **push しない**（`route=refused` を出力し、終了コード 3）。worker は PR を作らずに止まり、
  変えたい差分をマーカー `<!-- autopilot-protected-diff -->` 付きのコメントで Issue に書いて、🙋 で人間に返す。
  人間かセッションの AI が中身を読んでから入れる。

以前は個人のクレデンシャルに切りかえて push し、PR に `👥 human-review-required` を付けていた。
けれどラベルは CI を止めないので、worker が書きかえた workflow が、人間のレビューの前に repo の secrets を
使って動けた（脅威 T11）。そのため autopilot から個人のトークンで push する経路を無くした。

## 手元の lint は変えたファイルだけ（`bin/lint-changed`）

ルートの `npm run lint` は、秘密の検査・hosting のスクリプトのテスト・scratch-vm と scratch-gui の
**全ファイル**の eslint と prettier を流すので重い。worker が流すとコンテナがもたつくので、
implement・review・address-review・resolve-conflict のプロンプトは **`bin/lint-changed`** を使う
（全体は CI が流す。重い処理の一覧は `.claude/rules/parallel-work.md`）。

- **検査するファイル**: base（既定は `origin/$AUTOPILOT_BASE_BRANCH`、無ければ `origin/develop`。
  `--base <ref>` で変えられる）との merge-base からの差分（消したファイルは除く）+
  まだコミットしていない変更 + 新しいファイル。
- **パッケージごと**（`packages/<name>/`・`infra/<name>/`・`tools/autopilot/`）に、そのディレクトリで:
  - eslint: `npx eslint [--max-warnings N] --no-warn-ignored <files>`（`.js` `.jsx` `.mjs` `.cjs` `.ts` `.tsx`。
    `eslint.config.*` の無いパッケージは飛ばす）。`--max-warnings` は `package.json` の `lint` の eslint に合わせる
    （scratch-gui は 0、警告を許している upstream の scratch-vm・scratch-render などは付けない）。`lint` に eslint が
    無い Smalruby のパッケージ（admin など）は 0
  - prettier: `npx prettier --check --ignore-unknown --no-error-on-unmatched-pattern <files>`
    （`package.json` の `lint` に prettier があるパッケージだけ。`.prettierignore` のホワイトリストで外れるものは
    prettier が自分で飛ばす）
  - `format-message lint`: `lint` に含まれるパッケージ（scratch-vm）で、`lint` の glob に合うファイルを変えたときだけ、
    `lint` と同じ引数でそのファイルにかける。npm の scripts は globstar の無い sh で動くので、`src/**/*.js` は
    `src/<dir>/<file>.js` にだけ合う（全体の lint もそれより深いファイルを見ない。深いファイルにかけると古いパーサーが
    `?.` や `import()` で落ち、CI は通るのに手元だけ落ちる）
- **リポジトリ root**: `npm run lint:secrets` と `npm run lint:rules`（`.claude/rules` の paths の検査）はいつも、`npm run test:hosting-scripts` は
  `scripts/hosting/`・`scripts/precompress-assets*` を変えたときだけ。教材の単元（`assignments/src/<単元>/`）のファイルを変えたときは、
  その単元のディレクトリの直下の `*.test.mjs`（ワークシートの形の検査など）を `node --test` で流す（テストのある単元だけ）。
  `assignments/src/` の直下の共有のファイル（`check-public.mjs` など。単元の検査が import する）を変えたときは、全部の単元の検査を流す。
- 変えたファイルが無ければ何もせず 0。どれかが失敗したら 1 で終わり、失敗したパッケージとコマンドを出す。
- `--dry-run` で流すコマンドだけを出す。
- 判断（振り分け・コマンドの組み立て）は `tools/autopilot/src/lint-changed.js` の純粋関数。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
