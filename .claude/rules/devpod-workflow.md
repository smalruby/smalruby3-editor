# devpod-based Development Workflow

このリポジトリの開発は **devpod 経由で devcontainer 内で行う** ことを基本とする。参考にしたガイドライン（Claude Code を隔離環境で動かす）に沿うためで、Claude Code をホスト直接実行しない。

## 前提と全体像

| 観点 | 値 |
|---|---|
| 主用途 | devcontainer の中で開発 (Claude Code, npm, git すべて中で完結) |
| エディタ | devpod ssh + tmux (VS Code Dev Containers でも可) |
| **ホスト側ターミナル** | **iTerm2 必須**（macOS 標準 Terminal.app は OSC 52 非対応のためクリップボード連携不可） |
| host から見える環境 | ブラウザ (port forwarding 経由)。**host での git の操作はホスト用の clone で行う**（`.claude/rules/host-handoff.md` の「ホスト用の clone」） |
| **host だけですること** | 本番のデータの確認（`/bug-report`・`/rubytee-monitor`）・admin の操作・CDK deploy。**host では autopilot を動かさない**（`.claude/rules/host-handoff.md` の「コンテナとホストの役割」） |
| **通信 (egress)** | **無制限ではなく allowlist**。開発用のコンテナは外へ出られないネットワークにいて、コンテナの外のプロキシ（`.devcontainer/proxy/`）が名前で絞る。詳細は「外への通信はコンテナの外のプロキシで絞る」 |
| 採用していないもの | `docker compose run --rm app ...`, `bin/dx`, `bin/setup-worktree` (compose 前提なので不要) |
| 例外的に host で必要 | `docker compose` 自体は dev server を host から開きたい人のために残してあるが、本人は使わない |

### iTerm2 のクリップボード設定（初回のみ）

```
iTerm2 > Preferences > General > Selection >
    ☑ Applications in terminal may access clipboard
```

これを有効にしないと tmux コピーがホストのクリップボードに届かない。

### GitHub のトークン（コンテナは読むだけ）

- コンテナの `GH_TOKEN` は、**公開リポジトリを読むだけの PAT**（ホストの `~/.config/smalruby-gh/container-token`）。
  人間の普段の gh のトークン（`gh auth token`）はコンテナに渡さない。`~/.config/gh` もマウントしない。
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
  - どちらも `devpod stop` → `bin/devpod-up-checked` で反映する。
- 起動のたびに、ホストの `bin/devcontainer-verify-egress` がコンテナの外から規則が効いているかを確かめ、外れたら止める。
- 手順・ログの見方・確かめることの一覧は `.devcontainer/README.md` の「外へ出られないネットワークとプロキシ」。

## 認証はホストに rw マウントしない (原則)

新しい認証をコンテナに持ち込むときは必ず守る:

- **ホストの認証ディレクトリを rw bind マウントしない。** 「壊れた / 復号できない
  認証を自動削除・再生成する」ツールは、コンテナ側で鍵が無く認証を誤って「壊れている」
  と判定し削除すると、rw 共有では **ホスト側の認証ファイルまで巻き添えで消す**
  (別案件で実際に発生した事故)。
- 認証は **in-container login** で取得し、**コンテナ専用 fs / volume** に置いて分離する。
- smalruby は既にこの原則に沿う: Claude=in-container ログイン、AWS=コンテナでは認証しない、
  Bot の鍵=ホストのファイルを read-only、`~/.gitconfig`=read-only、gh=読むだけの `GH_TOKEN` env のみ（`~/.config/gh` はマウントしない）。**この方針を維持する。**

## 起動からの流れ (毎日のルーチン)

### 1. 初回 / `devpod delete` 後のセットアップ

```bash
# 一度だけ: devpod（v0.26 以上。下の「ホストの devpod」）を入れ、provider を登録して設定を 3 つ止める
devpod provider add docker
devpod context set-options -o SSH_AGENT_FORWARDING=false \
    -o SSH_INJECT_GIT_CREDENTIALS=false -o SSH_INJECT_DOCKER_CREDENTIALS=false

# 各 worktree で必要: devcontainer.json を個人用にカスタマイズ
# 詳細は .devcontainer/README.md
cp .devcontainer/devcontainer.json.example .devcontainer/devcontainer.json
# 必要なら mounts を編集 (Claude マウントの有効化など)

# または対話的に: /devcontainer-setup スキル
```

### ホストの devpod（版と設定）

- **v0.26 以上を使う**。loft-sh/devpod の v0.6.x（`brew install devpod`・DevPod.app）は、compose の形で devcontainer.json の
  `mounts` の `readonly` を捨てる。読むだけのはずのマウントが書けるようになり、コンテナからホストの `~/.gitconfig`・`~/.claude` を
  書きかえられる（T14）。ほかに features + compose の build の不具合も 2 つある。人間は takaokouji/devpod（skevetter/devpod v0.26.3 を
  土台に直した fork）を build してホストで使う。
- **設定 `SSH_AGENT_FORWARDING`・`SSH_INJECT_GIT_CREDENTIALS`・`SSH_INJECT_DOCKER_CREDENTIALS` を `false` にする**（既定は `true`）。
- `bin/devpod-up-checked` は、版が v0.26 より前か、3 つの設定のどれかが `false` でなければ止まる。詳細は `.devcontainer/README.md` の「ホストの devpod」。
- devpod の不具合らしいものを見つけたら、人間に伝える（devpod の fork の保守はホストで行う）。

### 2. ホストシェルでの 1 行ルーチン

**ホスト用の clone から**起動する。先に `devpod stop` し、共有の checkout の `.devcontainer/`（compose・プロキシを含む）・
リポジトリ直下の `Dockerfile` と個人の設定が書きかえられていないかを確かめてから、読むだけのトークンを渡して
`devpod up` する（`devpod up` は `initialize.sh` をホストで動かし、compose のファイルはホストの Docker が読むため）。
起動のあとは `bin/devcontainer-verify-egress` が、コンテナの外から外への規則が効いているかを確かめ、外れたら止める
（確かめることの一覧は `.devcontainer/README.md` の「起動のあとの確認」）。

```bash
cd path/to/smalruby3-editor-host
git pull -q origin develop
bin/devpod-up-checked --ssh        # 起動して入る。既定の workspace は、同じ親ディレクトリの smalruby3-editor
```

- `--ssh`: 起動したら `env -u SSH_AUTH_SOCK devpod ssh <workspace の名前>` で入る。名前は workspace のディレクトリ名から決める。
  - すでに起動していれば、止めずにそのまま入る（`devpod stop`・確かめ・`devpod up`・外への規則の確かめをしない。`initialize.sh` はホストで走らない）。
    起動しなおして確かめたいときは、`--ssh` を付けずに実行してから入る。
  - すでに別の端末から入っていれば（コンテナの tmux にクライアントがいれば）、「すでに ssh で接続しています」とだけ出して終える。
  - `--ssh=force` は、入っていても、もう 1 つ入る（同じ `work` セッションを 2 つの画面で共有する）。
  - 端末が無いとき（AI が呼んだとき）は、入らずに「起動した」とだけ出して終える。
- `--ssh` を付けなければ、起動だけする。

### 3. tmux で入って作業

起動済みで、入るだけのとき:

```bash
env -u SSH_AUTH_SOCK devpod ssh smalruby3-editor
```

**`env -u SSH_AUTH_SOCK` を必ず付ける**（`bin/devpod-up-checked --ssh` は自分で外す）。 devpod は SSH エージェントを既定でコンテナへ転送する。
付けないと、コンテナの中の root（autopilot の worker を含む）が、ホストの SSH 鍵で GitHub への push や
ほかのサーバーへのログインができてしまう（git は `GH_TOKEN` と Bot で動くので、外しても困らない）。
コンテナの中で `echo "$SSH_AUTH_SOCK"; ssh-add -l` が何も返さないことを確かめる。
`bin/devpod-up-checked` は `devpod up` の前に自分で外している。

SSH ログイン時に `.bash_profile` の自動アタッチ設定が働き、`work` セッションに
入る（なければ新規作成）。devpod ssh は `SSH_TTY` を設定しないので、端末があり、親が devpod の ssh-server のときに入る。`-- bash -lc 'tmux ...'` は TTY が割り当てられないため
tmux が起動しない。

container 内で:
```bash
cd /app
claude                              # 初回ログインが必要 (host とは分離)
npm run lint                        # そのまま動く
npm start                           # dev server をここで起動 → forwardPorts でホストに公開
```

### 4. 終了 / 一時停止

```bash
# 一時停止 (container 残す、状態保持)
devpod stop smalruby3-editor

# 完全削除 (再ログイン必要、image は残る)
devpod delete smalruby3-editor
```

## docker compose ベースの旧ワークフローとの差分

以下は **本ガイドの利用者 (devpod 主体) は基本やらない** が、他のメンバーが
compose で動かしている場合に違いを理解しておくため。

| やりたいこと | 旧 (compose) | 新 (devpod) |
|---|---|---|
| dev server 起動 | `docker compose up app` | container 内で `npm start`, host の `localhost:8601` (forwardPorts で自動転送) |
| lint 1 回 | `bin/dx bash -c "npm run lint"` | container の tmux で `npm run lint` |
| 個別 jest | `bin/dx bash -c "cd packages/scratch-gui && npm exec jest test/xxx"` | 同上、container 内で実行 |
| npm install | `docker compose run --rm app npm install` | container 内で `npm install` (named volume で host 側 compose とも共有される) |
| `docker compose run` でテスト | `docker compose run --rm app npm test` | container 内で `npm test` |
| 単独のフリー仕事 (curl 確認等) | host 上で実行 | 任意。container 内でも OK |
| Playwright MCP | host の Playwright が動く想定 | host の Playwright が container の `localhost:8601` (forwardPorts) を見る |
| CDK deploy | host の `aws-vault` 等で | **ホスト用の clone で人間（またはホストの Claude）が行う**。コンテナでは AWS にログインしない（`.claude/rules/host-handoff.md` の「コンテナとホストの役割」。SSO の手順は `.claude/rules/infra/development.md` の AWS Credentials） |

### named volume の共有挙動 (重要)

`.devcontainer/devcontainer.json` は **既存 docker-compose と同じ named volume** を
マウントするため、以下が同期される:

- `/app/node_modules` ↔ compose の `smalruby3-editor_smalruby3-editor_node_modules`
- `/root/.npm` ↔ `smalruby3-editor_smalruby3-editor_root_npm`
- `/root/.cache` ↔ `smalruby3-editor_smalruby3-editor_root_cache`

これにより、devpod の container で `npm install` した結果を `docker compose run app`
でも (またはその逆でも) そのまま使える。**両方の経路を混在させても OK**。

## git worktree との組み合わせ

git worktree を作るときの挙動が **compose 時代と大きく違う** ので注意。

### compose 時代の挙動 (参考)

- `docker-compose.yml` の `name: smalruby3-editor` で project 名固定
- `docker compose run app` をどの worktree から実行しても、**同じ container を共有** (一個だけ生きている)
- container の `/app` は、container 起動時にバインドされた特定 worktree のパス
- 別 worktree の作業をするには `docker compose down && cd <他 worktree> && docker compose up`
- 結果: **同時に動かせる worktree は実質 1 つ**

### devpod 時代の挙動

- devpod の workspace ID は **host の絶対パス** から生成される (`smalruby3-editor` と `smalruby3-editor-tutorial` は別 workspace)
- worktree ごとに **別の workspace = 別の container** が立ち上がる
- 別 container でも mount 経由で **以下は共有**:
  - named volume の `node_modules` / `.npm` / `.cache` (再 install 不要)
  - bind の `~/.claude/skills` / `~/.claude/projects/-app` (skills と memory)
  - bind の `~/.gitconfig` / `~/ghq`
- 別 container なので **以下は per-worktree**:
  - container 内 `~/.claude.json` (Claude 認証) → **各 worktree で初回再ログインが必要**
  - container 内のシェル履歴 / tmux セッション / インストールしたアドホックなツール
  - port forwarding (後述)

### worktree を作るときの手順

```bash
# 1. host で worktree を作る (CLAUDE.md / git-workflow.md の従来手順)
git worktree add ../smalruby3-editor-<feature> -b <type>/<feature> develop
cd ../smalruby3-editor-<feature>

# 2. env ファイルを copy する (compose も devpod も両方使えるよう)
bin/sync-worktree-env

# 3. devcontainer.json を個人用にコピー (worktree 内は .gitignore 対象なので別途必要)
cp .devcontainer/devcontainer.json.example .devcontainer/devcontainer.json
# 必要なら mounts を編集

# 4. devpod を起動して入る（ホスト用の clone から。--workspace でこの worktree を指す）
(cd path/to/smalruby3-editor-host && bin/devpod-up-checked --workspace ../smalruby3-editor-<feature> --ssh)

# 5. 起動済みで、入るだけのとき
env -u SSH_AUTH_SOCK devpod ssh smalruby3-editor-<feature>

# 6. 初回 Claude ログイン (worktree ごとに必要)
claude
```

### `bin/setup-worktree` の扱い

`bin/setup-worktree` は **docker compose 経由で npm install + build:dev を行う**
スクリプトで、compose 利用者向けに作られている。devpod 主体ならこれは不要。

ただし named volume が空 (一度も install していない) の状態で初めて worktree を
立てるときは、最低 1 度は何らかの形で `npm install` を走らせる必要がある。
container 内で:

```bash
docker compose run app npm install   # host 上で
# or
# devpod 内で:
cd /app && npm install
```

どちらでも結果は named volume に入り、以降の worktree で再利用される。

### worktree を捨てるとき

```bash
# host で
cd path/to/smalruby3-editor    # main checkout に戻る
devpod delete smalruby3-editor-<feature>           # devpod workspace を削除
git worktree remove ../smalruby3-editor-<feature>  # worktree を削除
git branch -d <type>/<feature>                     # ブランチ削除 (merge 済みなら)
```

`devpod delete` を忘れると container が残りリソースを食う。

### worktree を複数同時に走らせるときの注意

devpod では **複数 workspace が同時に container 起動可能**。これは compose と
違って **完全並列開発が可能** だが、以下の制約がある:

- **port 衝突**: 各 workspace の `forwardPorts: [8601]` が同時に host port 8601 を
  欲しがる。最初の workspace は 8601、次は 8602 など devpod が自動で別 port に
  振り分ける (`devpod list` で確認できる)
- **メモリ消費**: container 1 つあたり数百 MB〜数 GB。worktree が 5 つあれば
  全部 up しているとそれなりに重い
- **アクティブでない workspace は `devpod stop`**: 停止しても state は残るので
  すぐ再開できる
- **named volume は全 workspace で共有**: `npm install` が 1 つの workspace で
  進行中に他 workspace で並列 install すると競合する。**install は同時に走らせない**

## port forwarding と dev server

| 何を見たいか | 操作 |
|---|---|
| dev server (smalruby editor) | container 内で `npm start` → host の `localhost:8601` (devpod が自動転送) で開く |
| smalruby3-gui (VNC) | これは旧 compose の `smalruby3-gui` サービス専用。devpod ではこのサービス分は立ち上げない。VNC 確認は host から `docker compose up smalruby3-gui` で起動 (devpod と独立) |
| 自分の Playwright MCP | host の Playwright が `localhost:8601` を見るだけ |

`devpod list` で実際に forward されている port を確認できる。

## Claude Code を container 内で動かす

### 認証

- 初回起動時 `claude` でログイン (host とは分離)
- `~/.claude.json` は **container 内 fs に保存**、`devpod stop/up` を跨ぐが
  `devpod delete` で消える。3 ヶ月に 1 度くらい再ログイン覚悟

### 設定（settings.json）

- host の `~/.claude/settings.json` は `settings.host.json` に read-only で持ち込み、`post-create.sh` が
  書き込める `~/.claude/settings.json` へ初回だけ写す（container での変更は host に届かない）
- host の変更を container に入れ直したいときは、container の `~/.claude/settings.json` を消して作り直す（または手で写す）

### skills, plugins

- host で開発した skills / plugins が read-only bind されて container でも使える
- container 内で skills を編集することはできない (ro)

### memory (このプロジェクト固有)

- `~/.claude/projects/-app` を bind rw で共有
- container 内 Claude が memory を書くと host 側 Claude にも反映 (双方向)

### auto-update

- `containerEnv.DISABLE_AUTOUPDATER=1` で抑止済み
- container の Claude version は features が build 時に固定したものに留まる
- バージョン更新したい時は devcontainer rebuild (`devpod delete` → `devpod up`)

## できなくなること / 制約

| 旧 (compose) | 新 (devpod 主体) | 理由 |
|---|---|---|
| `bin/dx bash -c "..."` の手軽さ | container 内で同じことを 1 コマンドで | host 上 docker run が不便なので tmux に入って実行 |
| 1 つの container で全 worktree を切替使用 | 各 worktree が独立 container | devpod の workspace 設計上 |
| host の `~/.aws` を使った CDK deploy を container 内から | **CDK deploy はホストで行う**。コンテナでは AWS にログインしない | host の `~/.aws` は mount しない (secret leak 防止)。コンテナは乗っ取られる前提なので、AWS の権限を置かない |
| host の Claude Code 認証を共有 | container 内で別途ログイン | host secrets 持ち込み禁止原則 |
| smalruby3 (Ruby gem) の SDL2 GUI | host で動かす (X server / SDL2 が container 内に無い) | devcontainer は GUI 想定外 |
| docker compose の他サービス (`infra`, `smalruby3-gui`) との同時起動 | devpod は `app` 相当のみ。他サービスは host から `docker compose up <service>` | devcontainer は単一サービス |

## トラブルシューティング

### `gh auth status` が失敗

- ホスト用の clone の `bin/devpod-up-checked` で起動していない（`GH_TOKEN` が渡っていない）
- `~/.config/smalruby-gh/container-token` が無い・期限切れ
- 書きこみは読むだけのトークンでは通らない。`bin/bot-gh` を使う

### container 内の `npm install` が遅い / 競合

- 別 worktree の workspace で並行 install していないか確認 (`devpod list`)
- named volume が壊れていたら `docker volume rm smalruby3-editor_smalruby3-editor_node_modules` でリセット (要 npm install からやり直し)

### `claude` がいない / バージョンが古い

- features は最新を install する。固定したい時は Dockerfile で `npm install -g @anthropic-ai/claude-code@X.Y.Z`
- バージョン上げたい: `devpod delete` → `devpod up` で features の最新を取り直し

### worktree の `docker compose run app ...` が devpod workspace を壊した

`docker compose` は `name: smalruby3-editor` 固定で project を作る。devpod は
`default-XXX-` prefix で別 project を作る。両者は基本独立だが、**named volume と
port 8601 は共有リソース** なので衝突しうる:

- compose 側で port 8601 を握っていると devpod 側が conflict (DNS 孤立)
- 対処: `docker compose stop app` で compose 側を止める、または devpod を先に
  落としてから compose 起動

### tmux session が消えた

`devpod stop` は container を止めるので session も消える。**永続化させる必要が
ある作業 (長時間 build / 監視) は tmux + nohup or systemd など別途工夫が必要**。

### `npm install` / `git fetch` / `apt-get` などが失敗する

外への通信がプロキシで弾かれている可能性が高い (イメージを作るときではなく**起動後**の取得が対象)。

- **ホストで**プロキシの拒否のログを見る: `docker logs <プロキシのコンテナ> 2>&1 | grep TCP_DENIED`
  （`CONNECT <名前>:443` が弾かれた宛先）。開発用のコンテナからは見えない。
- 弾かれた名前を `.devcontainer/proxy/allowlist.txt`（全員）か、ホストの
  `~/.config/smalruby-devcontainer/proxy/allowlist.local`（自分だけ）に足し、`devpod stop` → `bin/devpod-up-checked` で反映する
- `git@github.com:` の ssh（22 番）と `http://`（80 番）は通らない。https に寄せる（`post-create.sh` が git と apt を寄せている）
- Node の `ws` など、`HTTPS_PROXY` を読まないものは通らない（`.devcontainer/README.md` の「プロキシを通すための設定」）
- 詳細は `.devcontainer/README.md`「外へ出られないネットワークとプロキシ」

### `devpod ssh` で `Error tunneling to container ...` が出る

コマンド出力自体は返っており、接続終了時の teardown の **cosmetic なメッセージ**。実害なし。

### workspace 名が衝突する (同名 basename の worktree)

devpod の workspace ID は **host の絶対パス** から生成されるが、basename が同じ
リポジトリ (worktree 含む) が複数あると名前が衝突しうる。
`devpod up . --id <一意な名前>` で明示すると安全。

### Claude Code の画面の行頭に全角文字が消え残る

`devpod ssh` + iTerm2 で、出力が流れているあいだ行頭の 2 列に前の画面の全角文字が残る。
fullscreen の描画が差分だけを描くため。`CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`（毎回全画面を描き直す）で直る。
`.devcontainer/devcontainer.json` の `containerEnv` に入れてあるので、devcontainer を作り直せば効く。
効かないときの予備は `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` か `CLAUDE_CODE_FORCE_SYNC_OUTPUT=1`。

### コンテナ内のサービス（autopilot の 8787 など）にホストのブラウザから繋がらない

外への通信を絞るプロキシは原因ではない（止めるのは外向きの通信だけで、転送は devpod の SSH のトンネルを通る）。次の順で切り分ける。

1. **まず、コンテナ側でそのサービスが動いているかを見る**（いちばん多い原因）。転送が生きていても、
   待ち受けるものが無ければ connection refused になる。コンテナで
   `node -e 'require("http").createServer((q,s)=>s.end("OK")).listen(8787,"0.0.0.0")' &` を立て、
   ホストの `curl -s localhost:8787` で `OK` が返れば、転送は正常。
2. ホストの `lsof -nP -iTCP -sTCP:LISTEN | grep -E ':(8601|8787|8788)'` に `devpod-cl` が出ていれば、
   devpod が自動で転送している。このとき手で `ssh -L` を張ると `Address already in use` になる（失敗ではない）。
3. 出ていないときは、image に焼き込まれた古い `forwardPorts` が勝っている。`devpod delete` → `devpod up` で
   image を作り直すと直る。すぐ使うなら、ホストから `ssh -o ForwardAgent=no -N -L 8787:localhost:8787 smalruby3-editor.devpod`
   （devpod が書く `~/.ssh/config` は `ForwardAgent yes` なので、`-o ForwardAgent=no` を付ける）
   （worktree は `smalruby3-editor-<feature>.devpod`）。

### apt が `Unable to connect to deb.debian.org` で失敗する

プロキシは https（443 番）しか通さない。取得元が `http://deb.debian.org` のままになっていないかを見る
（`post-create.sh` が `https://` に寄せる。寄せたあとに足した取得元も `https://` にする）。
`deb.debian.org` / `security.debian.org` は共通の一覧（`.devcontainer/proxy/allowlist.txt`）に入っている。
ほかの名前が要るときは、上の「`npm install` / `git fetch` / `apt-get` などが失敗する」と同じく拒否のログを見て足す。

## 参考

- 利用ポリシー: 参考にしたガイドライン（Claude Code の隔離環境での利用）
- devcontainer 設計: `.devcontainer/README.md`
- 対話的セットアップ: `/devcontainer-setup` skill
- 旧 worktree 手順 (compose 利用者向け): `.claude/rules/git-workflow.md` の「Git Worktree Setup」
- Anthropic 公式 devcontainer ドキュメント: https://code.claude.com/docs/en/devcontainer
