# 下の帯（`footer`）

動いている autopilot の版・更新の有無と、daemon の動作ログの最新の行を出す帯。

- **部品**: `monitor.js`・`daemon-log.js`・`version.js`（`tools/autopilot/src/`）
- **data-testid**: 動作ログの行 `daemon-log`・全文のツールチップ `daemon-log-tip`・読み取りの予備の知らせ `read-fallback`

## 下の帯の動作ログ（#2668）

tick が走っているときなどに autopilot が動いていることを人間に伝えるため、下の帯の空いたところに、
daemon の動作ログ（`tmp/autopilot-daemon.log` の `[autopilot-daemon] ...` と同じ行）の**最新の行**を時刻つきで流す。

- daemon は log の行を、stderr に書くのと同時にメモリの小さなリングバッファ（直近 50 行・時刻と通し番号つき）にも残す。
  行は 1 行にまとめ、`sanitizeForSurface` で機密を伏せてから残す（`tools/autopilot/src/daemon-log.js` の純粋関数）。
- モニターは `GET /daemon-log?since=<番号>` を 2 秒ごとに読む（daemon のメモリを読むだけで GitHub に触らない）。
  新しい行が来るたびに帯の行が変わり、時刻が少しのあいだ濃くなる。daemon を再起動して番号が戻ったら取り直す。
- 帯に入りきらない行は `…` で切る。押すと全文をツールチップで出し、もう一度押すか、外を押すか、`Esc` で閉じる。
- `GET /daemon-log` の返り値は `{seq, lines:[{seq, at, text}]}`（`since` より新しい行だけ・古い順）。

![下の帯の動作ログ（押して全文を出したところ）](../screenshots/monitor-daemon-log.png)

## 稼働バージョン表示と更新検知（#885）

daemon はモジュールを**起動時にロード**するので「動いているコード = 起動時のコミット」。
以降 working tree が進んでも稼働中コードは起動時コミットのままなので、**今どのブランチ・
どのコミットで動いているか**を常時可視化し、さらに `tools/autopilot/` に更新があるかを
定期チェックして「再起動が必要か」を判断しやすくする。

- **稼働バージョン**: daemon は起動時に動作中 checkout（`project.REPO_ROOT`）の
  `git rev-parse --abbrev-ref HEAD`（ブランチ）と `HEAD`（コミット・`--short` も）を取得して
  `state.version = {branch, commit, shortCommit}` に保持し、`GET /board`・`GET /status` に載せる。
  モニタのフッターに `develop @ 9380da0` のように**常時表示**する（取得できなければ「version —」）。
- **更新検知（~15 分ごと）**: 起動直後に 1 回 + 以降 15 分間隔（`unref` タイマー）で
  既定ブランチ（`origin/develop`）を `git fetch`（remote-tracking ref のみ更新・working tree は
  触らない）し、`git log <起動時コミット>..origin/develop -- tools/autopilot` の件数で
  **更新あり**を判定する。結果は `state.autopilotUpdate = {available, behind, commits, checkedAt, error}`
  として `/board`・`/status` に載る。private repo なので fetch の認証は既存の gh credential
  helper に委ねる。**失敗（ネットワーク/認証）時は前回値（available/behind/commits）を保持**し、
  `error` だけを控えめに surface して表示を崩さない。頻度は `UPDATE_CHECK_INTERVAL_MS` 定数で調整可能。
- **更新ありの表示 + 更新手順**: 更新ありのときフッターに **`⬆️ 更新あり（N 件）`** バッジを表示。
  押すと**更新手順モーダル**（テキスト表示のみ・実行はしない）を出す:
  - 主導線: Claude の autopilot セッションで **`update autopilot`** と指示（コピー用ボタンつき）
  - 手動手順: `curl -X POST -H "X-Autopilot-Token: $(cat /tmp/autopilot-http-token-8787)" localhost:8787/shutdown` → `/app` で `git pull` →
    `bash tmp/autopilot_up.sh` で再起動
  - `tools/autopilot` の差分コミット一覧（短 SHA + 件名）も表示
- 実装: 判定は `tools/autopilot/src/version.js`（`readVersion` / `checkAutopilotUpdate` —
  git は `execFile` で実行し `deps.execFileP` で差し替え可能）、daemon 連携は
  `checkForUpdate` / `startUpdateChecks`（`tools/autopilot/src/daemon.js`）。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
