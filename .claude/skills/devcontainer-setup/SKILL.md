---
name: devcontainer-setup
description: smalruby3-editor の devcontainer の控え（ホストの ~/.config/smalruby-devcontainer/ の devcontainer.json と compose.mounts.yml）を対話的に作成する。テンプレート (.example) を基に、利用者の環境に合わせて個人マウントを ON/OFF する。ホスト用の clone の bin/devc（devcontainer CLI）で開発したい人が初回に使う。
---

# /devcontainer-setup - devcontainer の控えを対話的に作る

`bin/devc` は、共有の checkout の `.devcontainer/devcontainer.json` を使わない（コンテナの中の root が書きかえられるため）。
ホストの **控え** を使う:

- `~/.config/smalruby-devcontainer/devcontainer.json`（`.devcontainer/devcontainer.json.example` の写し）
- `~/.config/smalruby-devcontainer/compose.mounts.yml`（`.devcontainer/compose.mounts.yml.example` の写し。読むだけのマウント）
- `~/.config/smalruby-devcontainer/claude-settings.json`（`.devcontainer/claude-settings.json.example` の写し。コンテナの Claude の設定。好みを入れる人だけ）

本スキルは AskUserQuestion を使って、これらを対話的に作る。

## 前提

- **ホストの Claude が、ホスト用の clone（コンテナにマウントしない clone）の root から起動する**
- `.devcontainer/devcontainer.json.example` と `.devcontainer/compose.mounts.yml.example` が存在する

## 実行フロー

### Step 1: devcontainer CLI と既存の控えの確認

```bash
devcontainer --version     # 0.92 以上。無ければ npm install -g @devcontainers/cli --before "$(date -v-3d +%Y-%m-%d)" を案内
ls ~/.config/smalruby-devcontainer/ 2>/dev/null
```

控えがすでにあれば、AskUserQuestion で「上書き」「中止」「diff を見る」を提示する。中止が選ばれたら終える。

### Step 2: 個人マウントの選択 (multiSelect)

`AskUserQuestion` で multiSelect:

- 質問: 「以下の個人マウントのうち、有効にするものを選んでください（どれも読むだけ）」
- header: "Mounts"
- multiSelect: true
- options:
  - "ghq (~/ghq → /ghq)" — 関連 OSS の参照
  - "Bot の設定と鍵 (~/.config/smalruby-bot)" — autopilot・`bin/bot-git` を使う人
  - "Claude Code の設定・skills (claude-settings.json, skills, plugins)" — 設定はコンテナ専用の控えを作り、skills と plugins は host のものを読むだけで渡す。container 内 Claude は別にログインする (auth は意図的に共有しない)
  - "admin のトークン (~/.config/smalruby-gh)" — `bin/gh-admin` を使う人だけ

**重要**: `~/.claude.json` の bind は **オプションから外している**。container と host の auth を分けるため。
詳細は `.devcontainer/README.md` の「Claude Code 認証は マウントしない」。

### Step 3: ホスト側の状態確認

選ばれた mount のソースが host に存在するか確認する（`~/ghq`・`~/.config/smalruby-bot/private-key.pem` の有無など。鍵の中身は読まない）。
無いものが選ばれたら、AskUserQuestion で「作成する」「選択を取り消す」「気にせず進める」を出す。

### Step 4: 控えの生成

```bash
mkdir -p ~/.config/smalruby-devcontainer
cp .devcontainer/devcontainer.json.example ~/.config/smalruby-devcontainer/devcontainer.json
cp .devcontainer/compose.mounts.yml.example ~/.config/smalruby-devcontainer/compose.mounts.yml
```

選ばれたマウントの行のコメントを、`compose.mounts.yml` の中で Edit ツールで外す。

「Claude Code の設定・skills」が選ばれたら、`cp .devcontainer/claude-settings.json.example ~/.config/smalruby-devcontainer/claude-settings.json` で
写し、入れたい好み（モデル・色・auto mode など）を聞いて書き足す。host の `~/.claude/settings.json` を丸ごと写さない
（理由と書いてよいものは `.devcontainer/README.md` の「Claude Code の設定はコンテナ専用」）。

- **`devcontainer.json` に `mounts` を足さない**。devcontainer CLI は compose の形で `readonly` を黙って捨てる。
  `bin/devc` は控えに `mounts` があれば起動しない。
- 外した行の全部に `read_only: true` が付いていることを確かめる（例外は無い。Claude のメモリはコンテナ専用の volume で、マウントしない）。
  古い控えに `/root/.claude/projects/-app` の行があれば、消すよう案内する。

### Step 5: トークンの案内

コンテナに渡すのは、**公開リポジトリを読むだけの PAT**（`~/.config/smalruby-gh/container-token`）。無ければ
`.devcontainer/README.md` の「コンテナに渡すトークン」を案内する。`gh auth token`（人間の普段のトークン）は渡さない。

### Step 6: 次のステップの案内

```text
ホスト用の clone で:
    bin/devc up --enter      # 確かめてから起動して、tmux の work セッションに入る
```

- 外への通信はプロキシで絞る。`npm install` などが止まったら、ホストでプロキシのログ
  (`docker logs <プロキシのコンテナ> 2>&1 | grep TCP_DENIED`) を見て、名前を許可の一覧に足す
  (共通は `.devcontainer/proxy/allowlist.txt`、自分だけは `~/.config/smalruby-devcontainer/proxy/allowlist.local`)。
- 詳細は `.devcontainer/README.md` の「起動方法」と「外へ出られないネットワークとプロキシ」。

## 設計上の注意

- 本スキルは **控えを作るだけ**。コンテナの起動・テストは行わない (副作用が大きいため)
- 共有の checkout の `.devcontainer/` には何も書かない（VS Code で開く人だけ、自分で `.devcontainer/devcontainer.json` を置く）
- 既存の控えがある場合は安全側に倒す (上書きには明示的な確認)
