# devcontainer での開発（bin/devc）

このリポジトリの開発は **devcontainer の中で行う** ことを基本とする。参考にしたガイドライン（Claude Code を隔離環境で動かす）に沿うためで、Claude Code をホストで直接動かさない。
コンテナは、**ホスト用の clone の `bin/devc`**（公式の devcontainer CLI `@devcontainers/cli` を包んだもの）で起動する。
使い方の正は `bin/devc` の頭のコメント、設定と守りの正は `.devcontainer/README.md`。

## 前提と全体像

| 観点 | 値 |
|---|---|
| 主用途 | devcontainer の中で開発 (Claude Code, npm, git すべて中で完結) |
| 入り方 | `bin/devc enter`（`docker exec` で tmux の `work` セッションに入る。VS Code Dev Containers でも可） |
| **ホスト側ターミナル** | **iTerm2 必須**（macOS 標準 Terminal.app は OSC 52 非対応のためクリップボード連携不可） |
| host から見える環境 | ブラウザ (ポートのトンネル経由)。**host での git の操作はホスト用の clone で行う**（`.claude/rules/host-handoff.md` の「ホスト用の clone」） |
| **host だけですること** | 本番のデータの確認（`/bug-report`・`/rubytee-monitor`）・admin の操作・CDK deploy。**host では autopilot を動かさない**（`.claude/rules/host-handoff.md` の「コンテナとホストの役割」） |
| **通信 (egress)** | **無制限ではなく allowlist**。開発用のコンテナは外へ出られないネットワークにいて、コンテナの外のプロキシ（`.devcontainer/proxy/`）が名前で絞る。詳細は「外への通信はコンテナの外のプロキシで絞る」 |
| 採用していないもの | `docker compose run --rm app ...`, `bin/dx`, `bin/setup-worktree` (compose 前提なので不要)。devpod（以前の起動の道具。`.devcontainer/README.md` の「devpod から移る」） |

### iTerm2 のクリップボード設定（初回のみ）

```
iTerm2 > Preferences > General > Selection >
    ☑ Applications in terminal may access clipboard
```

これを有効にしないと tmux コピーがホストのクリップボードに届かない。

### GitHub のトークン（コンテナは読むだけ）

- コンテナの `GH_TOKEN` は、**公開リポジトリを読むだけの PAT**（ホストの `~/.config/smalruby-gh/container-token`）。
  `bin/devc` が起動と `enter` のたびに渡す。人間の普段の gh のトークン（`gh auth token`）はコンテナに渡さない。`~/.config/gh` もマウントしない。
- 書きこみ（コミット・push・PR・コメント）は Bot（`bin/bot-git` / `bin/bot-gh`）だけ。素の `git push` は失敗してよい。
- 人間の名義の push（Bot が push できない workflow のファイル）は、ホスト用の clone で行う。private の `education` はコンテナに入れない。
- なぜ: autopilot の worker は root で動き、操られるとコンテナの中のトークンを読める（脅威の洗い出しの T15）。

## 外への通信はコンテナの外のプロキシで絞る (重要・セキュリティ)

このコンテナの外向きの通信は **無制限ではなく allowlist** で限定する。規則は**コンテナの外**にある。
`.devcontainer/compose.yml` が 2 つのコンテナを起動する。

- 開発用のコンテナ（`app`）は、外へ出られないネットワーク（`internal: true`）にだけいる。`NET_ADMIN`・`NET_RAW` を持たず、
  Docker のソケットも無い。外へは `HTTPS_PROXY`（`http://proxy:3128`）を通してしか出られない。
- プロキシのコンテナ（`proxy`。squid）が、一覧に**完全一致**で載っている名前の 443 番だけを通す。
  私的な IP に向く名前・SNI が CONNECT の名前と違うものは切る。中は復号しない。
- コンテナの中に iptables の規則は張らない。コンテナの中の root（AI・worker）が書きかえ・消せる規則は、境目にならないため。

### なぜ必要か

参考にしたガイドラインは「隔離環境でもネットワーク接続先を限定する (firewall で
ドメイン allowlist 等)」を **必須要件** とする。本 devcontainer は開発者の PC 上で動き、
かつ **Bot（GitHub App）の秘密鍵をコンテナから読み**、Claude も
in-container ログインする。つまり **非公開認証情報がコンテナに到達する** ため、
ガイドラインの考え方では allowlist が必須になる。

> 要件強度は階層ラベルではなく「隔離環境が到達できる資産の機微度」で決まる。
> 守りたい資産はディスク隔離で到達不能にし、非公開認証情報を持つ環境では egress を
> allowlist で限定する。

### 止めるもの・止めないもの

- **止める**: AI・worker が規則を外すこと、規則が張られないまま動くこと（プロキシが無ければ外へ出られない・fail-closed）、
  **任意の宛先**（攻撃者のサーバー・ほかへの攻撃）への通信、DNS での持ち出し、コンテナからホストへ届くこと。
- **止めない**: 許可した宛先（GitHub・npm・Anthropic・sentry.io など、誰でも書ける宛先）を使った持ち出し。
  方針（`.claude/rules/host-handoff.md` の「方針」）どおり許容し、鍵・トークンを事後に替えて対応する。
- 表と理由の正は `.devcontainer/README.md` の「外への通信で守るもの・守らないもの」。

### 許可している宛先 (概要)

正は `.devcontainer/proxy/allowlist.txt`（名前をそのまま 1 行ずつ。ワイルドカード・IP の範囲は書けない）。

- **GitHub** … `github.com`・`api.github.com` など、git / gh / upstream fetch に使う名前
- **npm** … `registry.npmjs.org` + バイナリ取得元 (`objects.githubusercontent.com` / `codeload.github.com` / `nodejs.org`)
- **Google** … `accounts.google.com`・`apis.google.com`・`www.google.com`（Google のログインと画面の部品）
- **Anthropic** … `api.anthropic.com`, `claude.ai`, `sentry.io`。
  `claude.ai` は Claude Code の **Remote Control**（人間が別の端末からセッションを見る・操る）に要る。**人間が使っているので、塞がない**
  （一覧から消す・絞るとき、プロキシの形を変えるときも、Remote Control の宛先を残し、つながることを確かめる）
- **プレビューと stg の API** … `preview.smalruby.app` と stg の API の名前、stg の S3 のバケットの名前（みんなの課題・提出・不具合の報告の添付。stg はテストだけに使うので、確認に要る stg の宛ては足してよい・`.claude/rules/host-handoff.md` の「方針」）。AWS の IP の範囲は開けない（名前で通すので要らない）。
  本番の API の名前は入れない。コンテナは AWS にログインしないので、SSO の宛先も入れない
- **DNS** … 開発用のコンテナからは外の DNS に届かない。外の名前を引くのはプロキシだけ
- IPv6 は使わない（どちらのネットワークも `enable_ipv6: false`）

### 運用

- **イメージを作るときの取得はプロキシと関係ない**（ホストの Docker が取る）。影響するのは**起動後**の
  `npm install` / `git fetch` / `apt-get` など。
- 詰まったら、**ホストで**プロキシの拒否のログを見て、弾かれた名前を特定する:
  `docker logs <プロキシのコンテナ> 2>&1 | grep TCP_DENIED`（開発用のコンテナからは見えない）。
- 名前を足す:
  - 全員に効かせる: `.devcontainer/proxy/allowlist.txt` に足して PR にする（`node --test scripts/devcontainer-proxy-config.test.mjs` で検査）。
  - 自分だけ: ホストの `~/.config/smalruby-devcontainer/proxy/allowlist.local` に足す（共有の checkout には置かない。
    プロキシのコンテナにだけ read-only で渡る）。
  - どちらも、ホスト用の clone の `bin/devc up` で反映する（プロキシのイメージを origin/develop から作り直す）。
- 起動のたびに、ホストの `bin/devcontainer-verify-egress` がコンテナの外から規則が効いているかを確かめ、外れたら止める。
- 手順・ログの見方・確かめることの一覧は `.devcontainer/README.md` の「外へ出られないネットワークとプロキシ」。

## 認証はホストに rw マウントしない (原則)

新しい認証をコンテナに持ち込むときは必ず守る:

- **ホストの認証ディレクトリを rw bind マウントしない。** 「壊れた / 復号できない
  認証を自動削除・再生成する」ツールは、コンテナ側で鍵が無く認証を誤って「壊れている」
  と判定し削除すると、rw 共有では **ホスト側の認証ファイルまで巻き添えで消す**
  (別案件で実際に発生した事故)。
- 認証は **in-container login** で取得し、**コンテナ専用 fs / volume** に置いて分離する。
- 読むだけのマウントは、ホストの `~/.config/smalruby-devcontainer/compose.mounts.yml` に `read_only: true` で書く。
  devcontainer.json の `mounts` には書かない（devcontainer CLI と VS Code は compose の形で `readonly` を黙って捨てる。T14）。
- smalruby は既にこの原則に沿う: Claude=in-container ログイン、AWS=コンテナでは認証しない、
  Bot の鍵=ホストのファイルを read-only、`~/.gitconfig`=read-only、gh=読むだけの `GH_TOKEN` env のみ（`~/.config/gh` はマウントしない）。**この方針を維持する。**

## 起動からの流れ (毎日のルーチン)

### 1. 初回のセットアップ（ホスト）

```bash
# devcontainer CLI（0.92 以上）
npm install -g @devcontainers/cli --before "$(date -v-3d +%Y-%m-%d)"

# 控え（共有の checkout の devcontainer.json は使わない。コンテナから書きかえられるため）
cd path/to/smalruby3-editor-host
mkdir -p ~/.config/smalruby-devcontainer
cp .devcontainer/devcontainer.json.example ~/.config/smalruby-devcontainer/devcontainer.json
cp .devcontainer/compose.mounts.yml.example ~/.config/smalruby-devcontainer/compose.mounts.yml
# compose.mounts.yml の個人マウントは、使うものだけコメントを外す
```

詳細は `.devcontainer/README.md` の「初回セットアップ」（または `/devcontainer-setup` スキル）。

### 2. ホストシェルでの 1 行ルーチン

**ホスト用の clone から**起動する。`bin/devc up` は、先にコンテナを止め、共有の checkout の `.devcontainer/`（compose・プロキシを含む）・
リポジトリ直下の `Dockerfile`・個人の設定が書きかえられていないかを origin/develop と比べて確かめてから、
読むだけのトークンを渡して `devcontainer up` する（`devcontainer up` は `initialize.sh` をホストで動かし、compose のファイルはホストの Docker が読むため）。
起動のあとは `bin/devcontainer-verify-egress` が、コンテナの外から外への規則が効いているかを確かめ、外れたら止める
（確かめることの一覧は `.devcontainer/README.md` の「起動のあとの確認」）。

```bash
cd path/to/smalruby3-editor-host
git pull -q origin develop
bin/devc up --enter        # 起動して入る。既定の workspace は、同じ親ディレクトリの smalruby3-editor
```

- `--enter`: 起動したら tmux の `work` セッションに入る。
  - すでに起動していれば、確かめも up もせずに入る。起動しなおして確かめたいときは、`bin/devc stop` → `bin/devc up --enter`。
  - すでに別の端末から入っていれば（コンテナの tmux にクライアントがいれば）、「すでに別の端末から入っています」とだけ出して終える。
    もう 1 つ入る（同じ `work` セッションを 2 つの画面で共有する）ときは `--enter=force`。
  - 端末が無いとき（AI が呼んだとき）は、入らずに「起動している」とだけ出して終える。
- `--rebuild`: app のコンテナを作り直す（Dockerfile・features・控え・`compose.mounts.yml` を変えたとき。`bin/devc up` が知らせる）。
  コメントと空行だけの変更では求めない（指紋の決まりは `.devcontainer/README.md` の「初回セットアップ」）。
- `--ref <commit>`: `.devcontainer/` を変えた PR をマージした直後で、共有の checkout がまだ古い develop のとき、その版と比べる。

### 3. 入って作業

起動済みで、入るだけのとき:

```bash
bin/devc enter             # もう 1 つ入るときは --force
```

`docker exec` で入るので SSH を使わず、ホストの SSH エージェントはコンテナへ渡らない。
`GH_TOKEN` は名前だけを渡す（値をホストの `ps` に出さない）。tmux の `update-environment` が新しい値を拾う。

container 内で:
```bash
cd /app
claude                              # 初回ログインが必要 (host とは分離)
npm run lint                        # そのまま動く
npm start                           # dev server をここで起動 → トンネルでホストの localhost:8601 に出る
```

入らずに、コンテナの中でコマンドを 1 つ流すとき（ホストの Claude が確かめを流すときもこれ）:

```bash
bin/devc exec -- bin/bot-token --whoami    # /app で流す。GH_TOKEN を名前だけで渡し、終了コードをそのまま返す
```

- tmux を使わない。`-t` は端末があるときだけ付く。コンテナが動いていなければ止まる（起動はしない）。
- 例: `rotate-credentials` のスキルで、PAT を替えたあとの確かめ（`gh auth status`・`bin/bot-token --whoami`）と daemon の起動を、ホストの Claude が流す。

### 4. 終了 / 一時停止

```bash
bin/devc stop              # 止める（コンテナとトンネル。状態は残る）
bin/devc down              # コンテナとネットワークを消す（Claude の再ログインが要る。named volume は残る）
bin/devc status            # コンテナとトンネルの様子
```

## docker compose ベースの旧ワークフローとの差分

| やりたいこと | 旧 (compose) | 新 (bin/devc) |
|---|---|---|
| dev server 起動 | `docker compose up app` | container 内で `npm start`, host の `localhost:8601`（`bin/devc` のトンネル）で開く |
| lint 1 回 | `bin/dx bash -c "npm run lint"` | container の tmux で `bin/lint-changed` |
| 個別 jest | `bin/dx bash -c "cd packages/scratch-gui && npm exec jest test/xxx"` | 同上、container 内で実行 |
| npm install | `docker compose run --rm app npm install` | container 内で `npm install` (named volume で host 側 compose とも共有される) |
| Playwright MCP | host の Playwright が動く想定 | container 内の headless だけ。**container から host の Chrome は使わない**（道も無い）。headful が要る確認は、指示書で host の Claude に頼む |
| CDK deploy | host の `aws-vault` 等で | **ホスト用の clone で人間（またはホストの Claude）が行う**。コンテナでは AWS にログインしない（`.claude/rules/host-handoff.md` の「コンテナとホストの役割」。SSO の手順は `.claude/rules/infra/development.md` の AWS Credentials） |

### named volume の共有挙動 (重要)

`.devcontainer/compose.yml` は **既存 docker-compose と同じ named volume** を external でマウントするため、以下が同期される:

- `/app/node_modules` ↔ compose の `smalruby3-editor_smalruby3-editor_node_modules`
- `/root/.npm` ↔ `smalruby3-editor_smalruby3-editor_root_npm`
- `/root/.cache` ↔ `smalruby3-editor_smalruby3-editor_root_cache`

`bin/devc down` でも消えない。devcontainer の中で `npm install` した結果を `docker compose run app` でも (またはその逆でも) そのまま使える。

## git worktree との組み合わせ

- ふだんの worktree は、コンテナの中で `.autopilot-worktrees/<名前>` に作る（`.claude/rules/working-practices.md`）。コンテナは 1 つでよい。
- 別の checkout をホストに作って、別のコンテナで動かしたいときは `--workspace` で指す:

```bash
cd path/to/smalruby3-editor-host
bin/devc up --workspace path/to/smalruby3-editor-<feature> --enter
bin/devc stop --workspace path/to/smalruby3-editor-<feature>
```

- compose のプロジェクトは `<ディレクトリ名>_devcontainer` で、workspace ごとに別のコンテナになる。
  named volume（node_modules など）は全部で共有するので、**`npm install` を同時に走らせない**。
- **ポートの衝突**: トンネルは既定でホストの 8601・8787 を使う。2 つ目の workspace は `DEVC_FORWARD="8603 8788"` のように別のポートにする。
- 使っていない workspace は `bin/devc stop`（メモリを食うため）。捨てるときは `bin/devc down --workspace ...` → `git worktree remove`。

## Claude Code を container 内で動かす

### 認証

- 初回起動時 `claude` でログイン (host とは分離)
- `~/.claude.json` は **container 内 fs に保存**、`bin/devc stop` / `up` を跨ぐが、`bin/devc down`・`--rebuild` で消える

### 設定（settings.json）

- host の `~/.claude/settings.json` は `settings.host.json` に read-only で持ち込み、`post-create.sh` が
  書き込める `~/.claude/settings.json` へ初回だけ写す（container での変更は host に届かない）
- host の変更を container に入れ直したいときは、container の `~/.claude/settings.json` を消して作り直す（または手で写す）

### skills, plugins, memory

- host の skills / plugins は read-only で持ち込める（`compose.mounts.yml` の個人マウント）。container 内では編集できない
- memory と会話の記録（`/root/.claude/projects/-app`）は**コンテナ専用の named volume** に置く。host とは共有しない
  （コンテナの root が書いた文を、host の Claude に読ませないため）。`--rebuild`・`down` でも残る

### ほかのセッションとのやりとり

- container の Claude は、ほかのセッションへ送る道具（`SendMessage`・`ListAgents`・`RemoteTrigger` など）を使えない。container は乗っ取られる
  前提なので、host の Claude に頼みごとを送れないようにする。container の中のセッションどうしでも送れない。
- 効かせているのは `/etc/claude-code/managed-settings.json`（正は `.devcontainer/claude-managed-settings.json`。read-only で、container からは変えられない）。
- 人間が別の端末から指示する Remote Control は、そのまま使える。host の Claude から container への一方通行の依頼も届く（返事は求めない）。
- container から host への頼みは、指示書だけ（`.claude/rules/host-handoff.md`）。

### auto-update

- `containerEnv.DISABLE_AUTOUPDATER=1` で抑止済み
- バージョンを上げたい時は `bin/devc up --rebuild`（features の版は控えの隣の `devcontainer-lock.json` で固定できる）

## できなくなること / 制約

| 旧 (compose) | 新 (bin/devc 主体) | 理由 |
|---|---|---|
| `bin/dx bash -c "..."` の手軽さ | container 内で同じことを 1 コマンドで | host 上 docker run が不便なので tmux に入って実行 |
| host の `~/.aws` を使った CDK deploy を container 内から | **CDK deploy はホストで行う**。コンテナでは AWS にログインしない | host の `~/.aws` は mount しない (secret leak 防止)。コンテナは乗っ取られる前提なので、AWS の権限を置かない |
| host の Claude Code 認証を共有 | container 内で別途ログイン | host secrets 持ち込み禁止原則 |
| smalruby3 (Ruby gem) の SDL2 GUI | host で動かす (X server / SDL2 が container 内に無い) | devcontainer は GUI 想定外 |

## トラブルシューティング

### `bin/devc up` が「origin/develop と違う」で止まる

- 共有の checkout の `.devcontainer/`・`Dockerfile` が、ホスト用の clone の origin/develop と違う。
  コンテナの中で書きかえていないかを見る（書きかえていれば元に戻す）。
- `.devcontainer/` を変えた PR をマージした直後なら、コンテナの中で develop を取りこむか、`bin/devc up --ref <commit>` で古い版と比べる
  （`bin/devc` が候補の commit を出す）。

### `gh auth status` が失敗

- ホスト用の clone の `bin/devc` で起動・入っていない（`GH_TOKEN` が渡っていない）
- `~/.config/smalruby-gh/container-token` が無い・期限切れ
- 書きこみは読むだけのトークンでは通らない。`bin/bot-gh` を使う

### container 内の `npm install` が遅い / 競合

- 別の workspace で並行 install していないか確認 (`bin/devc status --workspace ...`)
- named volume が壊れていたら `docker volume rm smalruby3-editor_smalruby3-editor_node_modules` でリセット (要 npm install からやり直し)

### `npm install` / `git fetch` / `apt-get` などが失敗する

外への通信がプロキシで弾かれている可能性が高い (イメージを作るときではなく**起動後**の取得が対象)。

- **ホストで**プロキシの拒否のログを見る: `docker logs <プロキシのコンテナ> 2>&1 | grep TCP_DENIED`
  （`CONNECT <名前>:443` が弾かれた宛先）。開発用のコンテナからは見えない。
- 弾かれた名前を `.devcontainer/proxy/allowlist.txt`（全員）か、ホストの
  `~/.config/smalruby-devcontainer/proxy/allowlist.local`（自分だけ）に足し、`bin/devc up` で反映する
- `git@github.com:` の ssh（22 番）と `http://`（80 番）は通らない。https に寄せる（`post-create.sh` が git と apt を寄せている）
- Node の `ws` など、`HTTPS_PROXY` を読まないものは通らない（`.devcontainer/README.md` の「プロキシを通すための設定」）

### apt が `Unable to connect to deb.debian.org` で失敗する

プロキシは https（443 番）しか通さない。取得元が `http://deb.debian.org` のままになっていないかを見る
（`post-create.sh` が `https://` に寄せる。寄せたあとに足した取得元も `https://` にする）。

### コンテナ内のサービス（autopilot の 8787 など）にホストのブラウザから繋がらない

外への通信を絞るプロキシは原因ではない（転送は `docker exec` の上のトンネル）。次の順で切り分ける。

1. **まず、コンテナ側でそのサービスが動いているかを見る**（いちばん多い原因）。コンテナで
   `node -e 'require("http").createServer((q,s)=>s.end("OK")).listen(8787,"127.0.0.1")' &` を立て、
   ホストの `curl -s localhost:8787` で `OK` が返れば、転送は正常。
2. ホストの `bin/devc status` でトンネルが動いているかを見る。止まっていれば `bin/devc tunnel` で起動し直す
   （ログは `bin/devc status` が出す場所）。ポートがほかに使われていると起動しない。
3. 8601・8787 のほかのポートは、`DEVC_FORWARD="8601 8787 8788" bin/devc tunnel` で足す。

### Claude Code の画面の行頭に全角文字が消え残る

出力が流れているあいだ行頭の 2 列に前の画面の全角文字が残る。fullscreen の描画が差分だけを描くため。
`CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`（毎回全画面を描き直す）で直る。控えの `containerEnv` に入れてあるので、
`bin/devc up --rebuild` で効く。効かないときの予備は `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` か `CLAUDE_CODE_FORCE_SYNC_OUTPUT=1`。

### tmux session が消えた

`bin/devc stop` はコンテナを止めるので session も消える。

## 参考

- 利用ポリシー: 参考にしたガイドライン（Claude Code の隔離環境での利用）
- devcontainer 設計: `.devcontainer/README.md`
- 対話的セットアップ: `/devcontainer-setup` skill
- 旧 worktree 手順 (compose 利用者向け): `.claude/rules/git-workflow.md` の「Git Worktree Setup」
- Anthropic 公式 devcontainer ドキュメント: https://code.claude.com/docs/en/devcontainer
