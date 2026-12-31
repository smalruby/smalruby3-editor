# autopilot スキル — A: 初期化 & 起動サポート

> `autopilot` スキルの一部。`SKILL.md` のモード判定で、このモードになったときに読む。

ゴール: 必要な情報を揃え、起動スクリプト **`tmp/autopilot_up.sh`** を用意し、
**認証が有効なら Claude が自分で daemon を起動する**（Bot の鍵を置くのだけは人間 —
`SKILL.md` の「起動/再起動は Claude が実行してよい」を参照）。

> **ホストでは起動しない**（#2923）: autopilot は devcontainer の中でだけ動かす。
> ホストには本番のデータ・admin の権限・`cdk deploy` の資格があるので、公開リポジトリの文を読んで動く
> autopilot を置かない（決まりの正は `.claude/rules/host-handoff.md` の「コンテナとホストの役割」）。
> `cli.js`（`daemon`・各フェーズ）・`autopilot-supervise`・下の `tmp/autopilot_up.sh` は、
> `/.dockerenv` も `REMOTE_CONTAINERS=true` も無ければ理由を出して止まる。外せる口は無い。
> ホストで頼まれたら、起動せずに、ホスト用の clone の `bin/devc enter` でコンテナに入ってからにするよう返す。

### A-1. 前提チェック（揃っているものはスキップ）

```bash
command -v herdr && command -v gh && command -v claude && node --version   # 実行環境
bin/bot-token --whoami                                                    # bot 認証（最重要）
bin/bot-gh project view 4 --owner smalruby --format json | head -c 200  # Project アクセス
ls ~/.config/autopilot/settings.json 2>/dev/null                          # worker settings（任意）
```

- `bot-token` が失敗する場合、`~/.config/smalruby-bot/config`（APP_ID / INSTALLATION_ID /
  APP_SLUG）と秘密鍵 `~/.config/smalruby-bot/private-key.pem` の有無を確認する。
  鍵はホストのファイルを read-only でマウントしたもので、コンテナには AWS の認証は要らない。
  鍵が無い・鍵を替えた（古い鍵を GitHub で消した）ときは、人間がホストの `~/.config/smalruby-bot/private-key.pem` に新しい鍵を置く（手順は `docs/github-app-bot/README.md` の「鍵のローテーション」）のを人間に依頼する
- 揃えられない項目（App の鍵の入手など）は、何をどこから入手するかを具体的に案内して中断してよい。

### A-2. 不足情報のインタビュー

AskUserQuestion で**不足しているものだけ**聞く（既定値を推奨選択肢の先頭に）:

| 項目 | 既定 | 補足 |
|---|---|---|
| assignee（GitHub login） | `git config user.name` や gh から推定して提案 | enroll モデル。「全件処理（未指定）」も選択肢に |
| 並列数 | 付けない（daemon が空きメモリと CPU から決める。全体 6・重い 2） | モニタの ＋/− で上げ下げできる。`--concurrency` を付けると固定される |
| port | 8787 | Web モニタのポート |
| interval | 300 秒 | ポーリング間隔 |
| worker への追加許可ディレクトリ | なし | 例 `~/ghq`。指定があれば settings.json に反映 |
| フェーズ別 model/effort の上書き | 既定（実装/レビュー系 opus・分類系 sonnet） | こだわりがあるときのみ |

### A-3. ファイル配置

- settings のカスタマイズがあれば `~/.config/autopilot/settings.json` を作成/更新する
  （形式は `tools/autopilot/src/settings.js` の DEFAULT_SETTINGS を参照。addDirs / phases のみ書けばよい）。
- 起動スクリプトを **`tmp/autopilot_up.sh`** として生成し `chmod +x` する（テンプレート）:

```bash
#!/usr/bin/env bash
# autopilot daemon 起動スクリプト（autopilot スキルが生成。人間 or Claude が実行）
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
# devcontainer の外（ホスト）では起動しない（#2923）。外せる口は作らない。
node tools/autopilot/bin/autopilot container-check || exit 1
SESSION=autopilot-daemon
# daemon も worker と同じ herdr で動かす（tmux は使わない・#2387）。worker は herdr の
# session `autopilot` に入り、daemon が止まるときにその session を止めるので、daemon 自身は
# 別の session（autopilot-daemon）に置く。
if herdr session list 2>/dev/null | awk -v s="$SESSION" '$1==s && $2=="running"{f=1} END{exit !f}'; then
    echo "既に起動しています: herdr session attach $SESSION / http://localhost:<PORT>/"
    exit 0
fi
mkdir -p tmp
nohup herdr --session "$SESSION" server >tmp/herdr-autopilot-daemon-server.log 2>&1 &
for _ in $(seq 1 20); do herdr --session "$SESSION" workspace list >/dev/null 2>&1 && break; sleep 0.5; done
PANE=$(herdr --session "$SESSION" workspace create --cwd "$PWD" --label daemon --no-focus \
  | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).result.root_pane.pane_id)')
# daemon は未知エラーで Node 準拠に exit する（#953）。外部 supervisor（autopilot-supervise）が
# 非ゼロ終了のみ再起動し、exit 0（意図的停止）では再起動しない。60 秒 5 回でクラッシュループと
# 見なして諦める。node を直接叩かず必ず supervisor 経由で起動する。ログは supervisor が
# tmp/autopilot-daemon.log に追記する。並列数は daemon が空きメモリと CPU から決めるので
# --concurrency は付けない（付けると上限がその数に固定される）。
herdr --session "$SESSION" pane run "$PANE" \
  "tools/autopilot/bin/autopilot-supervise --assignee <LOGIN> --interval <SEC> --port <PORT>"
echo "started (supervised)."
echo "  monitor: http://localhost:<PORT>/"
echo "  log:     tail -f tmp/autopilot-daemon.log  (or herdr session attach $SESSION)"
echo "  workers: herdr session attach autopilot"
echo "  stop:    curl -X POST -H \"X-Autopilot-Token: \$(cat /tmp/autopilot-http-token-<PORT>)\" localhost:<PORT>/shutdown  (supervisor も停止する)"
```

`<LOGIN>`（未指定なら `--assignee` ごと省略）/`<SEC>`/`<PORT>` はインタビュー結果で埋める。

既に `tmp/autopilot_up.sh` があって作り直すときは、起動コマンドの頭の env（`AUTOPILOT_ARCHIVE_AFTER_DAYS=1` など）を写して残す
（`docs/autopilot/github-api.md` の「tick が遅いとき」）。

### A-4. 起動（Claude が実行してよい）

**Claude が自分で起動する。** `bash tmp/autopilot_up.sh` を実行し（`docker compose` 等で
ラップしない）、数秒待って `curl -s localhost:<PORT>/status` で疎通・assignee・paused・authError・
booting を確認する:

- **`booting: false`**: 稼働している。結果を報告して **D: 運用サポート** に移る。
- **`booting: true` で `authError` なし**: 起動中（Project 情報を取得中）。数秒後にもう一度確かめる。
- **`booting: true` で `authError` あり（Bot のトークンが取れない）**: daemon はモニタだけ立てて起動待ちになっている（#1510）。
  `bin/bot-token --whoami` で原因を見る。鍵が無い・替えたときは、人間がホストの `~/.config/smalruby-bot/private-key.pem` に新しい鍵を置く（手順は `docs/github-app-bot/README.md` の「鍵のローテーション」）のを人間に頼む。
  トークンが取れると daemon が自分で稼働を始める（30 秒ごとに確かめ直す）ので、`/status` の `booting: false` を確認して報告する。

> 起動/再起動の条件と再起動（update autopilot）手順は`SKILL.md` の「起動/再起動は Claude が実行してよい」を参照。
