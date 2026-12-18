# .devcontainer

Claude Code をホスト直接実行せず、隔離されたコンテナ内で動かすための devcontainer 設定です。

## 設計方針

- **compose の形（`compose.yml`）**: 開発用のコンテナ（`app`。リポジトリ直下の `Dockerfile`）を**外へ出られないネットワーク**に置き、
  名前で絞るプロキシ（`proxy`。`proxy/`）だけを出口にする。規則はコンテナの外にあるので、コンテナの中の root（AI・worker）では外せない。
  詳細は下記「外へ出られないネットワークとプロキシ」。
- **既存 `docker compose` ワークフローには影響なし**: `docker compose up app` / `docker compose run --rm app ...` / `bin/dx` は従来通り使える。devcontainer はそれと**別の経路**で動く。
- **named volume を共有**: `docker compose run app npm install` で作った `node_modules` を devcontainer も使う。`bin/dx` の起動高速化メリットと同じ。git worktree 切替時も再インストール不要。
- **個人別設定はテンプレート方式**: `.devcontainer/devcontainer.json` は `.gitignore` 対象。`devcontainer.json.example` をコピーして自分の mount を編集する。
- **外への通信は名前で絞る**: Bot（GitHub App）の秘密鍵や in-container Claude ログインなど非公開認証情報がコンテナに到達するため、
  隔離ガイドラインに沿って到達先を限定する。規則はコンテナの外のプロキシにだけあり、コンテナの中には iptables の規則を張らない
  （コンテナの中の root が書きかえ・消せる規則は、境目にならないため）。止めるもの・止めないものは下記「外への通信で守るもの・守らないもの」。

## 利用者の前提

このディレクトリの devcontainer は、**ホスト用の clone の `bin/devc`（公式の devcontainer CLI）** で動かす人向けです（VS Code Dev Containers でも開ける）。`docker compose run --rm app ...` で十分な人は無視して構いません。

## 初回セットアップ

### 1. devcontainer CLI を入れる（ホスト）

```bash
npm install -g @devcontainers/cli --before "$(date -v-3d +%Y-%m-%d)"   # 0.92 以上（bin/devc が版を確かめる）
```

### 2. 控えの `devcontainer.json` と `compose.mounts.yml` を作る（ホスト）

`bin/devc` は、共有の checkout の `devcontainer.json` を使わない（コンテナの中の root が書きかえられるため）。
ホストの **控え** を `--config` で渡す。控えの置き場は `~/.config/smalruby-devcontainer/`。

```bash
cd path/to/smalruby3-editor-host
mkdir -p ~/.config/smalruby-devcontainer
cp .devcontainer/devcontainer.json.example ~/.config/smalruby-devcontainer/devcontainer.json
cp .devcontainer/compose.mounts.yml.example ~/.config/smalruby-devcontainer/compose.mounts.yml
# compose.mounts.yml の個人マウント（~/ghq・Bot の鍵・Claude の設定など）は、使うものだけコメントを外す
```

- 控えの `devcontainer.json` に **`mounts` を書かない**。devcontainer CLI（と VS Code）は compose の形で `mounts` の
  `readonly` を黙って捨てる（読むだけのはずのマウントがコンテナの root から書ける。T14）。読むだけのマウントは
  `compose.mounts.yml` に `read_only: true` で書く。`bin/devc` は控えに `mounts`・`runArgs`・`capAdd`・`privileged` などがあれば止まる。
- features の版を固定したいときは、控えの隣に `devcontainer-lock.json` を置く（あれば `--frozen-lockfile` で使う）。
- 控え・`compose.mounts.yml`・lockfile を変えたら、`bin/devc up --rebuild` で作り直す（`bin/devc up` が知らせる）。
- VS Code Dev Containers で開くときは、共有の checkout の `.devcontainer/devcontainer.json`（`.gitignore` 対象）に同じものを置く。

### 3. コンテナに渡すトークン（公開リポジトリを読むだけ）

コンテナには、人間の普段の gh のトークン（`gh auth token`）を渡さない。autopilot の worker は
公開リポジトリの文を読んで root で動くので、操られるとコンテナの中のトークンを読める（脅威の洗い出しの T15）。
書きこみ（コミット・PR・コメント）は Bot（`bin/bot-git` / `bin/bot-gh`）だけで行う。

1. GitHub の Settings → Developer settings → Fine-grained tokens で、**Repository access を
   「Public repositories」**（読むだけ。権限は何も足さない）にしたトークンを作る。
2. ホストの `~/.config/smalruby-gh/container-token` に保存し、`chmod 600`。
3. 起動はホスト用の clone の `bin/devc up`（下の「起動方法」）。このファイルを `GH_TOKEN` にして渡す。

`initialize.sh` は、`GH_TOKEN` が無いときと、普段の gh のトークンと同じときに警告を出します。

## 起動方法

### VS Code Dev Containers

```bash
export GH_TOKEN=$(cat ~/.config/smalruby-gh/container-token)   # 読むだけのトークン (上述)
code /path/to/smalruby3-editor
```

VS Code 側で `Cmd+Shift+P` → **Dev Containers: Reopen in Container**。

VS Code で開いたときは、`bin/devc` の起動の前の確かめ（下）が走らない。起動のあとに、ホスト用の clone で
`bin/devcontainer-verify-egress` を手で流す。

### `bin/devc`（devcontainer CLI。ふだんはこれ）

**ホスト用の clone（コンテナにマウントしない clone）から実行する。** 使い方の正は `bin/devc` の頭のコメント。

```bash
cd path/to/smalruby3-editor-host
git pull -q origin develop
bin/devc up --enter        # 確かめてから起動し、tmux の work セッションに入る。既定の workspace は、同じ親ディレクトリの smalruby3-editor
bin/devc up                # 起動だけ
bin/devc up --rebuild      # app のコンテナを作り直す（Dockerfile・features・控え・compose.mounts.yml を変えたとき）
bin/devc enter             # 起動済みで、入るだけ（別の端末から入っていれば何もしない。もう 1 つ入るときは --force）
bin/devc status            # コンテナとトンネルの様子
bin/devc tunnel            # ポートのトンネルだけを起動し直す
bin/devc stop              # 止める（トンネルも止める）
bin/devc down              # コンテナとネットワークを消す（external の named volume は残る）
bin/devc check             # 確かめだけ（止めない・起動しない）
```

- `bin/devc up` は、先にコンテナを止め、共有の checkout の `.devcontainer/`・リポジトリ直下の `Dockerfile`・`.dockerignore` が
  ホスト用の clone の origin/develop と同じか、`.devcontainer/` に知らないファイルが無いか、個人の許可の一覧がプロキシと同じ検査に
  通るか、控えに `mounts` が無いかを確かめてから `devcontainer up` する。どれかが違えば起動しない。
  起動のあとは `bin/devcontainer-verify-egress` で外への規則と読むだけのマウントを確かめ、外れたら止める（下の「起動のあとの確認」）。
- `.devcontainer/` を変えた PR をマージした直後で、共有の checkout をまだ pull していないときは、`bin/devc up --ref <develop の commit>` で
  その版と比べる（違うときは、`bin/devc` が候補の commit を出す）。
- 入るときは `docker exec -it ... tmux new-session -A -s work`。SSH を使わないので、ホストの SSH エージェントはコンテナへ渡らない。
  `GH_TOKEN` は名前だけを渡す（値をホストの `ps` に出さない）。
- ポートは `tools/devc-tunnel.mjs` が、ホストの `127.0.0.1` からコンテナの `127.0.0.1` へ転送する（既定は 8601・8787。
  `DEVC_FORWARD="8601 8787 8788"` のように変えられる）。ポートを公開しないので、`internal` のネットワークのままでよい。
- worktree の workspace は `--workspace path/to/smalruby3-editor-<feature>` で指す。compose のプロジェクトは `<名前>_devcontainer`。
- devpod から移る人は、下の「devpod から移る」。

## コンテナ作成後の自動セットアップ (post-create.sh)

`postCreateCommand` で `post-create.sh` がコンテナ内で実行され、以下を行う:

1. **tmux セットアップ**: `tmux.conf` を `~/.tmux.conf` にインストールし、tpm
   (TMUX Plugin Manager) とプラグイン (tmux-sensible) を git clone する
2. **SSH ログイン時の tmux 自動アタッチ**: `~/.bash_profile` に追記。SSH で対話的に入ったときに
   `work` セッションへ入る (`tmux new-session -A -s work`)。端末の無い実行には干渉しない。
   `bin/devc enter` は SSH を使わず、`docker exec` で直接 `work` セッションに入る
3. **git クレデンシャル**: 設定しない。push は Bot（`bin/bot-git` が自分のヘルパーを注入する）だけで行う。
   `GH_TOKEN` は読むだけのトークンなので、素の `git push` は失敗する
4. **プロキシだけを出口にする構成に合わせる**: git の ssh の URL（`git@github.com:`・`ssh://git@github.com/`）を
   https に寄せる（`/etc/gitconfig` の `url.<base>.insteadOf`。`~/.gitconfig` はホストの read-only のマウントなので）。
   apt の取得元を `https://deb.debian.org`・`https://security.debian.org` にする（プロキシは 80 番を通さない）
5. **コミットのフック**: 共有の `core.hooksPath` を `.githooks` にする（値が違うときだけ書く）。
   フック（`.githooks/pre-commit`）は node だけで動くので、`npm install` を
   していない worktree でもコミットの検査が通る。`compose.yml` の `app` の環境に **`HUSKY=0`** を入れて
   いるのは、npm install の `prepare`（upstream の `husky install`）が `core.hooksPath` を `.husky` に
   戻さないようにするため（husky 8 は `HUSKY=0` で install を飛ばす）。upstream の `package.json` を
   変えずに済むよう、環境の側で止めている。`HUSKY=0` は `husky.sh` を読むフック（upstream の `.husky/commit-msg`、
   `.githooks/` が入る前のブランチの `.husky/pre-commit`）も黙って飛ばすので、コンテナでは `.githooks/` のフックだけが動く
6. **smalruby.jp のソース**: `/smalruby.jp` をマウントしていれば、`smalruby-jp.sh` が git の `safe.directory` と
   Claude Code の `permissions.additionalDirectories` に足す（下の「smalruby.jp のソースを扱う」）。無ければ何もしない
7. **worktree セットアップ**: git worktree であれば `bin/setup-worktree` を実行
   (env コピー + npm install + build:dev)。main checkout なら何もしない
7. **Claude Code の status line**: `~/.claude/settings.json` の `statusLine` が、コンテナに無いスクリプト
   （ホストから写した設定の、ホストのパス）を指していれば、`statusline.sh` に差しかえる。`statusLine` が無いときも同じ。
   表示は `repo | branch | ctx:NN% | 5h:NN% 週:NN%`。`ctx` は文脈の使用率で、70% で黄、85% で赤にする
   （コンパクションが近いかの見当）。コンテナで動くスクリプトを指していれば触らない

## 外への通信で守るもの・守らないもの

このコンテナは **非公開認証情報** を持つ:

- Bot（GitHub App）の秘密鍵（ホストの `~/.config/smalruby-bot/private-key.pem` を read-only でマウント）
- in-container でログインする Claude Code の認証

コンテナでは AWS にログインしない（`cdk deploy` と本番のデータの確認はホストで行う）。参考にした隔離のガイドラインでは、
非公開認証情報が届く隔離環境は外への通信を許可の一覧で限定することが必須なので、外への通信をプロキシで名前で絞る。

方針（2026-12-04 に人間と決めた。`.claude/rules/host-handoff.md` の「方針」）:

| | 中身 | どう守るか |
|---|---|---|
| **止める** | AI・worker（コンテナの中の root）が規則を外すこと | 規則はプロキシのコンテナ（`proxy/`）にだけある。開発用のコンテナは `NET_ADMIN`・`NET_RAW` を持たず、Docker のソケットも無い |
| | 規則が張られないまま動くこと | 開発用のコンテナは外へ出られないネットワーク（`internal: true`）にしかいない。プロキシが動いていない・一覧に誤りがあるときは、外へまったく出られない（fail-closed）。起動のたびに `bin/devcontainer-verify-egress` がコンテナの外から確かめる |
| | 任意の宛先（攻撃者のサーバー・ほかへの攻撃）への通信 | 一覧に名前が完全一致で載っている宛先の 443 番だけを通す。IP の範囲（AWS など）は開けない |
| | DNS での持ち出し | 開発用のコンテナからは外の DNS に届かない。外の名前を引くのはプロキシだけで、一覧に無い名前は引かない |
| | ホストへ抜けること（T14） | 開発用のコンテナからホスト（`host.docker.internal`・ゲートウェイ）には届かない。ホストが読むファイル（compose・プロキシのイメージ・一覧）は、起動の前に `bin/devc` が origin/develop と比べる |
| **止めない** | 許可した宛先（GitHub・npm・Anthropic・sentry.io など、誰でも書ける宛先）を使った持ち出し | 方針どおり許容する。コンテナには機密を極力置かず、置いた鍵・トークンは取られる前提で事後に替える（`.claude/rules/host-handoff.md` の「取られたときの事後対応」） |
| | stg の宛て（API・S3 のバケット）への書きこみ・削除・大量の利用 | stg はテストだけに使う（2026-12-17 に人間が決めた）。AI・worker は確認のために stg のデータを自由に作る・変える・消してよく、確認に要る stg の宛ては一覧に足してよい。乗っ取られて不正なものを置かれる・DoS や課金になっても、個人情報や機密は漏れないので許容する。stg の宛ても、持ち出しの道としては上の行（許可した宛先）と同じ扱いになる。本番の宛ては足さない |

- 許可の一覧はワイルドカードを避け、名前をそのまま書く（広げるほど、止めないものが増える）。
- **Remote Control の宛先を塞がない**: `claude.ai` は、人間が別の端末からセッションを見る・操る Claude Code の Remote Control に要る。
  人間が使っているので、一覧から消さない・絞らない。プロキシの形を変えたときも、Remote Control でつながることを確かめる
  （下記「起動のあとの確認」）。

## 外へ出られないネットワークとプロキシ

外への通信の規則を**コンテナの外**に置く。`compose.yml` が 2 つのコンテナを起動する。

```
app ──(internal: true)── proxy ──(egress)── 外
```

| | `app`（開発用のコンテナ） | `proxy`（名前で絞る squid） |
|---|---|---|
| ネットワーク | `internal`（`internal: true`。外へ出られない）だけ | `internal` と `egress` |
| capability | `cap_drop: [NET_ADMIN, NET_RAW]`。Docker のソケットはマウントしない | `cap_drop: [ALL]`・`read_only`・`no-new-privileges`・利用者 `proxy` |
| IPv6 | 使わない（どちらのネットワークも `enable_ipv6: false`） | 同じ |
| ports | 公開しない（`internal` のコンテナは公開できない）。8601・8787 は `bin/devc` が `tools/devc-tunnel.mjs`（`docker exec` の上のトンネル）で転送する | 公開しない。`app` から `proxy:3128` で届く |

`app` の環境変数: `HTTPS_PROXY`・`HTTP_PROXY`（と小文字）= `http://proxy:3128`、`NO_PROXY=localhost,127.0.0.1`、
`NODE_USE_ENV_PROXY=1`（Node 24.5 以降の fetch・http(s) がプロキシを使う）。

**DNS**: `app` から外の DNS には届かない（`internal` には外への道が無い）。コンテナの中の Docker の DNS（127.0.0.11）は
`proxy` などコンテナの名前だけを答え、Docker Engine 26 以降（Docker Desktop 4.29 以降）は `internal` だけにつないだ
コンテナの問い合わせを外へ転送しない（CVE-2024-29018 の修正）。外の名前を引くのはプロキシだけ（CONNECT の名前で渡す）。
**古い Docker では DNS での持ち出しが残る**ので、Docker を上げる。

**named volume**: `node_modules`・`~/.npm`・`~/.cache` は、これまでと同じ volume（`smalruby3-editor_smalruby3-editor_*`）を
`external: true` で使う。初めてのマシンで volume が無いと起動に失敗するので、先に一度
`docker compose run --rm app npm install`（リポジトリ直下の `docker-compose.yml`）を流すか、`docker volume create <名前>` で作る。

### プロキシを通すための設定（コンテナの中）

| 使うもの | どう通すか |
|---|---|
| npm・Claude Code・gh・curl・git（https） | `HTTPS_PROXY` / `https_proxy` を読む |
| Node の fetch・http(s) | `NODE_USE_ENV_PROXY=1` |
| git の ssh | 通らない（22 番）。`post-create.sh` が `git@github.com:` を `https://github.com/` に寄せる。ホストの `~/.gitconfig`（read-only でマウント）に逆向きの `url."git@github.com:".insteadOf "https://github.com/"` があると https の取得も ssh に変わって通らないので、ホストのその設定は外すか、条件付きの include に移す |
| apt | 通るのは https だけ。`post-create.sh` が取得元を `https://deb.debian.org` などにする |
| Playwright の chromium（`tools/autopilot/bin/pw-check`・`tools/mcp/playwright-mcp.mjs`） | chromium は `HTTPS_PROXY` を読まないので、起動の引数（Playwright の `proxy`・MCP の `--proxy-server`）で渡す。localhost は通さない |
| Selenium の chromedriver（scratch-gui の integration テスト） | `test/helpers/browser-proxy-args.js` が `--proxy-server` を足す（CI ではプロキシが無いので何もしない） |
| `tools/playwright-verify/` の使い捨てのスクリプト | 外の宛先（プレビュー・stg）を開くときは、`chromium.launch({ proxy: { server: process.env.HTTPS_PROXY } })` を足す |
| メッシュ（AppSync の wss） | ブラウザは CONNECT で `stg.graphql.api.smalruby.app:443` に行く（同じ名前の `/graphql/realtime`）。Node の `ws` は `HTTPS_PROXY` を読まないので通らない（Node からのメッシュの確認は CI かホストで行う） |

### プロキシの中身

| ファイル | 中身 |
|---|---|
| `proxy/Dockerfile` | `debian:bookworm-slim` + `squid-openssl`。利用者 `proxy`（root でない）で動く。一覧に誤りがあればイメージを作らない |
| `proxy/squid.conf` | 通す条件と、ログ・read_only で動かすための設定 |
| `proxy/allowlist.txt` | 共通の許可の一覧（イメージに焼き込む）。1 行 1 つの名前 |
| `proxy/entrypoint.sh` | 一覧の検査（`--check`）、個人の追加の取り込み、使い捨ての証明書づくり、squid の起動 |
| `proxy/sni-match.sh` | SNI と CONNECT の名前が同じかを比べる squid の外部 ACL |

通すのは、次を全部満たす通信だけ。それ以外はすぐに接続を切り、ログ（コンテナの標準出力）に `TCP_DENIED` の行を残す。

- CONNECT（HTTPS のトンネル）で、宛先のポートが 443。`http://` は 403。
- CONNECT の名前が、許可の一覧に**完全一致**で載っている（ワイルドカード・サブドメインすべての指定は書けない）。
  一覧に無い名前は DNS で引かない（引くだけで名前が外に出るため）。
- 名前を引いた IP に、私的な範囲（10/8・172.16/12・192.168/16・127/8・169.254/16 など。Docker Desktop の
  192.168.65.x を含む）が無い。
- TLS の SNI が CONNECT の名前と同じ（`ssl_bump peek` → `splice`。**復号しない**）。違えば切る（ログは `bump=terminate`）。

中は復号しないので、HTTP のメソッドやパスでは絞らない。許可した宛先（GitHub・npm など誰でも書ける宛先）を使った
持ち出しは止めない（`.claude/rules/host-handoff.md` の方針）。目的は、まったく知らない宛先に届かないこと。

**compose での形**（`compose.yml` の `proxy`）:
`user: proxy`（イメージの既定）・`cap_drop: [ALL]`・`read_only: true`・`security_opt: [no-new-privileges:true]`・
`tmpfs: [/run/squid]`（利用者 `proxy` が書けるよう uid・gid は 13）。書くのは `/run/squid` だけ（pid・使い捨ての証明書・個人の追加の写し・ログの FIFO）。
管理の口（cachemgr・ICP・HTCP・SNMP）は開けない。拒んだものは `docker logs <プロキシのコンテナ> | grep TCP_DENIED` で見る（ホストで）。

補足:

- squid は ssl-bump のポートに証明書を求めるので、起動のたびに使い捨ての自己署名の証明書を `/run/squid` に作る
  （イメージに鍵を入れない）。復号に使わず、クライアントが信用することも無い。
- root でない squid は `/dev/stdout` を開き直せないので、アクセスのログは `/run/squid` の FIFO を通して
  `entrypoint.sh` の標準出力に流す。
- 私的な IP で拒んだときだけ、squid 5 では接続をすぐに切れず、使い捨ての証明書で誤りのページを出そうとする。
  クライアントは信用しないので失敗し、宛先へは繋がない。
- `bin/devc` は、`.devcontainer/` のサブディレクトリ（`proxy/`）の中と、compose の build が読む
  リポジトリ直下の `Dockerfile`・`.dockerignore` も origin/develop と比べ、知らないファイルがあれば止まる
  （書きかえられたイメージや一覧・`privileged` を足した compose がホストの Docker で使われないように）。

### 許可の一覧を足す

| 誰に効かせるか | どこに書くか | 反映のしかた |
|---|---|---|
| 全員 | `proxy/allowlist.txt`（共通の一覧。プロキシのイメージに焼き込む） | PR にして develop に入れ、ホスト用の clone を更新してから `bin/devc up`（下の「プロキシのイメージの作り直し」） |
| 自分だけ | ホストの `~/.config/smalruby-devcontainer/proxy/allowlist.local`（共有の checkout には置かない） | `bin/devc up` |

- どちらも、1 行に 1 つの名前をそのまま書く（`#` から行末はコメント）。ワイルドカード・先頭の `.`・IP・CIDR・ポート・URL は書けない。
- 共通の一覧を変えたら `node --test scripts/devcontainer-proxy-config.test.mjs` で検査する（重複・ワイルドカード・形。`npm run lint` にも入っている）。
- 個人の一覧は、`compose.yml` がそのディレクトリを**プロキシのコンテナの `/etc/squid/local` にだけ** read-only で渡す
  （開発用のコンテナからは見えない・書けない）。ディレクトリやファイルが無ければ追加なしで動く。
  `bin/devc` が起動の前にプロキシと同じ検査をホストで流し、誤りがあれば止まる
  （検査を通らない一覧では、プロキシは起動しない。外へは出られないまま）。
- 何を足すかは、下の拒否のログで決める。足すのは使う名前だけにする（広げるほど、止めないものが増える）。

#### プロキシのイメージの作り直し

- compose はイメージがあれば作り直さないので、止めたコンテナを起こすだけでは、共通の一覧を変えても**古いイメージの一覧のまま**動く。
- そこで `bin/devc up` が、確かめのあと `devcontainer up` の前に、ホスト用の clone の origin/develop の
  `.devcontainer/proxy` から、compose が使う名前（`<プロジェクト>-proxy`）でイメージを作り（`docker build`）、
  プロキシのコンテナを消す。`devcontainer up` が新しいイメージでプロキシを作り直す。
- **プロキシを手で作り直すときも、ホスト用の clone の `compose.yml` で `docker compose` を動かさない。**
  compose のプロジェクトはコンテナを作ったファイルを覚え、次の起動でそれを使うので、`app` の `..`
  （共有の checkout）がホスト用の clone として `/app` にマウントされてしまう。作り直すときは `bin/devc up` を流す。
  `bin/devcontainer-verify-egress` は、プロキシの一覧が共有の checkout の
  `allowlist.txt` と同じかと、プロキシが `app` と同じ compose のファイルで作られたかを確かめる。

### 拒否のログを見る

プロキシは、拒んだ CONNECT を `TCP_DENIED` の行でコンテナの標準出力に出す。**ホストで**見る（開発用のコンテナからは
Docker のソケットが無いので見えない）:

```bash
docker ps --format '{{.Names}}' | grep proxy                 # プロキシのコンテナの名前
docker logs <プロキシのコンテナ> 2>&1 | grep TCP_DENIED       # 拒んだもの
docker logs -f <プロキシのコンテナ> 2>&1 | grep TCP_DENIED    # 流しながら見る
```

- 行の中の `CONNECT <名前>:443` が、拒んだ宛先。一覧に無い名前・443 以外のポート・`http://`・私的な IP に向く名前が出る。
- SNI が CONNECT の名前と違って切ったものは、`bump=terminate` の行になる。
- コンテナの中では、拒まれた通信はプロキシに接続を切られてすぐに失敗する（待たされない。curl では
  `Proxy CONNECT aborted` や `Connection reset by peer`。`http://` は 403）。`npm install` などが失敗したら、まずこのログを見る。

### devpod から移る

以前は devpod で起動していた。devpod は compose の形で `mounts` の `readonly` を捨てる・features の build context を壊すなどの
不具合があり、fork を保守し続ける手間もあるので、公式の devcontainer CLI（`bin/devc`）に移した。

1. 上の「初回セットアップ」の 1・2 で、devcontainer CLI と控え（`~/.config/smalruby-devcontainer/`）を用意する。
   以前の `devcontainer.json` の個人の `mounts` は、`compose.mounts.yml` に `read_only: true` で写す。
2. devpod の workspace を消す（`devpod delete <workspace の名前>`）。named volume（node_modules など）は external なので残る。
3. `bin/devc up --enter` で起動する。Claude Code はコンテナごとにログインし直す。

### 人間が実機で確かめること（compose の形にしたとき）

コンテナの中からは試せないので、最初に `bin/devc up` するときに人間が確かめる。

- [ ] `bin/devc up` が compose の形で通る（features の claude-code・github-cli が入る。`compose.yml` の app は Dockerfile の `base` の段で止める＝下記「なぜ以前は docker-compose を使わなかったか」）
- [ ] named volume（`node_modules` など）がこれまでのものとして見える（`ls /app/node_modules | head`）
- [ ] ホストの `localhost:8601`（dev server）・`localhost:8787`（autopilot のモニター）に転送される（`bin/devc status` でトンネルが running）
- [ ] `bin/devc enter` で tmux の `work` セッションに入り、`claude` が動く。Remote Control で別の端末からつながる
- [ ] `compose.mounts.yml` のマウントと、控えの `remoteEnv`・`containerEnv` が効く（`~/.gitconfig`・
      `~/.config/smalruby-bot` が read-only で見え、`bin/bot-token --whoami` が通る。`echo "$GH_TOKEN" | head -c 4` が空でない）
- [ ] `iptables -F` が `Operation not permitted`、`curl --noproxy '*' -m 5 https://example.com` が失敗、
      `curl -m 5 https://example.com` が失敗（プロキシが切る）、`curl -s https://api.github.com/zen` が通る
- [ ] `npm install`・`git fetch`・`gh pr list`・`sudo apt-get update`（root なら `apt-get update`）が通る。
      そのあと `docker logs <プロキシのコンテナ> | grep TCP_DENIED` を見て、足りない名前（例: `raw.githubusercontent.com`）を
      `proxy/allowlist.txt` に足す（ワイルドカードにしない）
- [ ] コンテナの中のブラウザ（`tools/autopilot/bin/pw-check`）で `https://preview.smalruby.app/` と stg の API が開け、
      メッシュの wss（`stg.graphql.api.smalruby.app`）がつながる
- [ ] `dig example.com`・`dig @1.1.1.1 example.com` が失敗する（Docker Engine 26 以降か）
- [ ] Remote Control で別の端末からつながる。そのあと、プロキシの拒否のログに Anthropic の名前が出ていない
      （`docker logs <プロキシのコンテナ> 2>&1 | grep TCP_DENIED | grep -Ei 'anthropic|claude'`。出ていたら一覧に足す）

### 起動のあとの確認（コンテナの外から）

`bin/devc up` は `devcontainer up` のあとに **`bin/devcontainer-verify-egress`** を呼び、コンテナの外（ホスト）から
規則が効いているかを確かめる。**1 つでも外れたらコンテナを止めて終わる**。規則を変えたあと・Docker を上げたあと・VS Code で開いたあとに、
ホスト用の clone で `bin/devcontainer-verify-egress [--workspace <共有の checkout>]` と手で流してもよい。

| どこで | 確かめること |
|---|---|
| ホスト（`docker inspect`） | 共有の checkout を `/app` にマウントした compose の `app` と、同じプロジェクトの `proxy` が動いている。`app` が `privileged` でなく、`NET_ADMIN`・`NET_RAW` を足しておらず、つながるネットワークがすべて `internal` |
| ホスト（`docker exec`・`docker inspect`） | `proxy` の中の許可の一覧が、共有の checkout の `proxy/allowlist.txt` と同じ。`proxy` が `app` と同じ compose のファイルで作られた |
| `app` の中（`docker exec`） | `iptables -F` が権限の誤り（`Operation not permitted` / `Permission denied`）で失敗する |
| | `curl --noproxy '*'` で `https://example.com`・`https://1.1.1.1` に届かない。`curl -6` でも届かない |
| | `dig example.com`・`dig @1.1.1.1 example.com`・`dig @192.168.65.7 example.com` で名前が引けない |
| | `host.docker.internal` と、`app` のネットワークのゲートウェイ（80・8931 番）に届かない |
| | プロキシ経由で `https://example.com` は拒まれ（プロキシが接続を切るか 403）、`https://api.github.com/zen` は通る |
| | `SSH_AUTH_SOCK` が無く、`ssh-add -l` が何も返さない。`/tmp` に生きているエージェントのソケットが無い |

- `bin/devc enter` は SSH を使わない（`docker exec`）ので、ホストの SSH エージェントはコンテナへ渡らない。
- `app` の中で流すスクリプト（`.devcontainer/verify-egress.sh`）は、**ホスト用の clone のもの**を標準入力で渡す。
  共有の checkout のものはコンテナから書きかえられるので使わない。
- 「届かない」は、名前を引けない・つながらない・時間切れ（curl の 6・7・28）。断られた（refused）もつながらなかったものとして扱う。
  TLS の誤りや空の応答など、それ以外の失敗は「つながった印」として NG にする。
- 自動では確かめられないので、最後に人間が確かめることを出す: **Remote Control で別の端末からつながること**と、
  そのあと**プロキシの拒否のログ（`TCP_DENIED`）に Anthropic の名前が出ていないこと**（出ていたら `proxy/allowlist.txt` に足す）。

## Playwright MCP (コンテナの内外どちらでも動く headless 構成)

リポジトリの `.mcp.json` は `playwright` MCP サーバを **committed 済み**で、コンテナ内でも
ホストでも**追加設定なしで headless 動作**する。実体は薄いラッパー
`tools/mcp/playwright-mcp.mjs` を経由する:

```json
"playwright": {
  "type": "stdio",
  "command": "node",
  "args": ["tools/mcp/playwright-mcp.mjs"],
  "env": {}
}
```

### なぜ素の `npx @playwright/mcp@latest` ではダメか (Issue #999)

- `@playwright/mcp@latest` は既定で **headful** 起動する → **display の無いコンテナ
  コンテナではブラウザ起動に失敗**する。
- `--browser chromium --headless` を足しても、その MCP 版がバンドルする playwright-core は
  **自分専用の新しい chromium リビジョン**を要求し、未導入なら**起動時に
  `cdn.playwright.dev` からダウンロード**しようとする。このホストは **egress allowlist
  で `cdn.playwright.dev` を遮断**しているため**ダウンロードに失敗**する
  （「Playwright was just installed or updated. Please run npx playwright install」で停止）。

### ラッパーが何をするか

`tools/mcp/playwright-mcp.mjs` は、**リポジトリの `playwright`（root `node_modules`）が
イメージビルド時（外への通信を絞る前）に既に導入済みの chromium** の実行ファイルパスを
`require('playwright').chromium.executablePath()` で解決し、それを
`@playwright/mcp` に `--executable-path <path> --headless` で渡す。

- **コンテナ内**: ビルド時導入済み chromium を使うので**追加ダウンロード不要**→ 動く。
- **ホスト**: 同じ解決でホストの chromium を使う（未導入でもホストは egress 制限が
  無いので通常どおり取得される）→ 動く。
- 解決できない場合は `--executable-path` を付けず、MCP 既定挙動へフォールバックする。

疎通確認（コンテナ内、root）:

```bash
node --test tools/mcp/playwright-mcp.test.mjs          # ラッパーの単体テスト
claude mcp list                                         # playwright が ✓ connected
```

### ホストで headful に見たい場合 (opt-in・committed 設定は変えない)

headful はホスト固有なので committed `.mcp.json` には入れない。ホストで
**HTTP server mode の Playwright MCP** を起動し、コンテナの Claude は **local scope** の
`playwright-host`（`http://localhost:8931/mcp`）で使う。名前は committed `.mcp.json` の headless の
`playwright` とぶつけない（ツールは `mcp__playwright-host__*`）。

local scope の登録はコンテナの中の `~/.claude.json` に入り、作り直すと消える。そのため
**`post-create.sh` がコンテナを作るたびに自動で登録する**（すでにあれば何もしない。`claude` が無い・失敗しても
post-create は止めずに理由を出す）。人間がするのは、使うときにホストでスクリプトを起動することだけ:

```bash
# ホスト側 (iTerm2)・ホスト用の clone で。サーバーとトンネルを 1 つのターミナルで起動する
# （使うあいだは開いたままにし、終わったら Ctrl-C で両方を止める）:
tools/host-playwright-mcp.sh
#   worktree の workspace なら: WORKSPACE=smalruby3-editor-<feature> tools/host-playwright-mcp.sh
# コンテナ側: 登録は post-create.sh が済ませている。claude mcp list に playwright-host が出る。
# 出ないとき（古いコンテナ・登録の失敗）だけ、手で張る:
#   claude mcp add --scope local --transport http playwright-host http://localhost:8931/mcp
# Claude の /mcp で playwright-host を Reconnect
```

**人間が使うときだけ立てる**。サーバーはホストの `127.0.0.1` だけで待ち受け、コンテナからは SSH のリバースフォワードで届く。
開発用のコンテナは外へ出られないネットワークにいるので、docker のゲートウェイ・`host.docker.internal` からホストには届かない
（コンテナからホストへの道を増やさない）。worker の MCP の設定（committed の `.mcp.json`）には入れない。
スクリプトはサーバーが答えるのを待ってから、`tools/devc-tunnel.mjs -R`（`docker exec` 1 本の上でポートをつなぐ。
コンテナからは 8931 番しか開けない）でトンネルを張る。サーバーの出力は
`$TMPDIR/host-playwright-mcp.log` に書く。トンネルは、このスクリプトが動いているあいだだけ使える。コンテナで
`curl -s -o /dev/null -w '%{http_code}' localhost:8931/mcp` が `400` を返せばつながっている。

**起動していないときは、コンテナから届かない**:

- コンテナの `localhost:8931` は、スクリプトのトンネルがあるあいだだけ開く。スクリプトを止めると、
  `curl -s -m 5 localhost:8931/mcp` は `connection refused`（終了コード 7）で失敗する。
- ホストへの別の道（`host.docker.internal`・`app` のネットワークのゲートウェイの 8931 番）に届かないことは、
  起動のたびに `bin/devcontainer-verify-egress` が確かめる（届けば NG で止まる。下記「起動のあとの確認」）。
- スクリプトを止めているあいだ、Claude Code の `/mcp` では `playwright-host` が接続できない表示になる
  （届かないのが正しい。登録は残してよい）。

**スクリーンショットなどのファイルは、コンテナの `/app/tmp/to-ai-files/playwright/` に届く**:

- MCP は、ホストだけの置き場（`$TMPDIR/host-playwright-mcp-output-<workspace>`。起動のたびに空にする）に書く。
  共有の checkout の `tmp/` には書かせない。コンテナの root がそこにシンボリックリンクを仕込むと、ホストの
  プログラムがリンクの先（ホストのファイル）を書きかえてしまうため。
- `tools/devc-push-files.mjs` が新しいファイルを見つけ、`docker exec -i` でコンテナの中のシェルに書かせる
  （書きこみはコンテナの中で起きるので、リンクを仕込まれてもコンテナの中で閉じる）。相対パスはそのまま保つ。
  写すのは普通のファイルだけで、シンボリックリンクと、名前に `[A-Za-z0-9._-]` 以外を含むものは写さない。
- MCP が返すパスはホストの形（`../Users/...` など）のまま。**コンテナでは同じファイル名を
  `/app/tmp/to-ai-files/playwright/` の下で読む**（書いてから 1〜2 秒で届く）。
- **スクリーンショットなどに `filename` を付けない**。MCP は、LLM が付けた名前をクライアントの作業場
  （コンテナの Claude Code の root の `/app`）を起点に解決するので、`shot.png` だけでもホストでは `/app/shot.png` になり、
  ホストに `/app` が無いので失敗する。名前を付けなければ、置き場の中に `page-<時刻>.png` などの名前で書かれて届く。

`--allowed-hosts` はポート込みカンマ区切り 1 引数など、ハマりどころは `tools/host-playwright-mcp.sh` の先頭コメントに集約してある。
ホスト Chrome を直接操作する一般的な背景は `.claude/rules/scratch-gui/e2e-test.md`
（→ memory `reference_host_playwright_mcp.md`）も参照。

## ホストでテストを流す（`bin/host-test`）

workflow のファイルを含む PR を、人間がホスト用の clone で push する前に確かめたいとき、また、コンテナを信用できないとき
（乗っ取りを疑ったとき）は、**ホスト用の clone の中で** `bin/host-test` を使う。ホストの docker で、関係するテストを 1 ファイルずつ流す。

```bash
# ホスト用の clone（かその worktree）で
bin/host-test gui test/unit/lib/<名前>.test.js     # scratch-gui の jest（--runInBand）
bin/host-test vm  test/unit/<名前>.js              # scratch-vm の tap（--disable-coverage）
bin/host-test lint packages/scratch-gui/src/lib/<名前>.js   # そのファイルのパッケージで eslint と prettier --check
bin/host-test build                               # vm・render などを変えたあと、workspace の dist/ を作り直す
bin/host-test reset                               # volume を消して初めから作る
```

- ディレクトリは渡さない。全体は CI が流す（CLAUDE.md の「ローカルで流すテストの範囲」）。
- 初回と `package-lock.json` が変わったときは、先に `npm ci` と、テストに要る workspace の `build:dev`
  （task-herder・scratch-svg-renderer・scratch-render・scratch-vm。scratch-gui の webpack は流さない）が走る。数分かかる。
- root の検査（`npm run lint:secrets`・`npm run lint:rules`）は node だけで動くので、ホスト用の clone で直接流してよい。

### 守っていること

| 守ること | しくみ |
|---|---|
| 共有の checkout では動かさない（T14） | 起動したディレクトリが docker のコンテナのマウント元か、devpod の workspace の置き場なら止まる。目印のファイルでは見分けない（共有の checkout はコンテナの中の root が書けるので、目印を置かれうる）。repo の root は git を呼ばずに探し、確かめるまで git を呼ばない。そのあとの git も `core.fsmonitor` と hooks を使わない |
| コンテナの中では動かさない | `/.dockerenv`・`DEVPOD_COMPOSE_PROJECT_NAME`・`REMOTE_CONTAINERS` があれば止まる |
| テストからホスト用の clone を書きかえられない | ホスト用の clone をコンテナにマウントしない。作業ツリーのファイル（git が追うものと、まだ追っていない新しいファイル）を tar で写して、volume `smalruby3-editor-host_work` に置く。`.git`・`.env`・gitignore したものは写さない |
| コンテナと node_modules を共有しない | node_modules と npm のキャッシュは `smalruby3-editor-host_work`・`smalruby3-editor-host_npm` に置く。開発用のコンテナと `docker compose`（`smalruby3-editor_smalruby3-editor_*`）の volume は使わない |
| 外への通信を最小にする | 外へ出るのは `npm ci`（と scratch-gui の prepare の取得）だけ。テストと lint は `--network none` で流す |
| イメージ | ホスト用の clone の `Dockerfile` の `base` の段から `smalruby3-editor-host-test` を作る（Dockerfile だけを渡し、作業ツリーを build の context にしない）。作り直すときは `HOST_TEST_REBUILD=1` |

### `bin/dx`・`bin/setup-worktree` との違い

`bin/dx` と `bin/setup-worktree` は、作業ツリーをそのままマウントし、`docker compose`（プロジェクト `smalruby3-editor`）と
**同じ named volume** の node_modules を使う。その volume は開発用のコンテナとも共有しているので、コンテナの worker が書いた
node_modules を、ホストのファイルを書けるコンテナの中で動かすことになる（`.git/hooks` などを書きかえてホストへ抜ける道）。
**ホスト用の clone では `bin/dx`・`bin/setup-worktree`・`docker compose run` を使わず、`bin/host-test` を使う。**

## tmux

### 設定の構成

| ファイル | 役割 |
|---|---|
| `tmux.conf` | tmux 設定本体。`post-create.sh` が `~/.tmux.conf` にインストール |
| `osc52.sh` | コピーモードの選択テキストを OSC 52 (DCS パススルー) でホスト端末のクリップボードへ送るスクリプト |

主な設定: prefix は `C-z`、`mode-keys emacs`、マウスモード ON (`prefix m` でトグル)。

### クリップボード連携 (OSC 52)

コンテナ内には pbcopy/xclip がないため、SSH 越しに **OSC 52** でホスト端末の
クリップボードへコピーする。**ホスト側ターミナルは iTerm2 必須**
(macOS 標準 Terminal.app は OSC 52 非対応)。初回のみ iTerm2 で以下を有効にする:

```
iTerm2 > Preferences > General > Selection >
    ☑ Applications in terminal may access clipboard
```

### コピーモードのキー操作

| キー | 動作 |
|---|---|
| `C-Space` | 選択開始 |
| `y` / `M-w` | 選択をコピーしてコピーモード終了 (`osc52.sh` 経由でホストのクリップボードへ) |
| `C-w` | 同上 (tmux デフォルト。`set-clipboard on` 経由) |
| マウスドラッグを離す | 選択を自動コピーしてコピーモード終了 (`osc52.sh` 経由) |

注意: tmux の emacs コピーモードのキーテーブル名は `copy-mode`
(`copy-mode-emacs` というテーブルは存在しない。vi のみ `copy-mode-vi`)。

### tmux.conf を更新したとき

`post-create.sh` は **既存の `~/.tmux.conf` を上書きしない**。リポジトリ側の
`tmux.conf` が更新された場合、既存コンテナでは手動で反映する:

```bash
cp /app/.devcontainer/tmux.conf ~/.tmux.conf
tmux source-file ~/.tmux.conf   # または prefix r
```

### `GH_TOKEN` を替えたとき

`tmux.conf` の `update-environment` に `GH_TOKEN` を入れてあるので、ホスト用の clone の
`bin/devc enter` で入り直すと（新しいトークンのファイルを読んで渡す）、
そのあとに開くウィンドウは新しい値になる。開いていたシェルと、そこで動いている Claude・
autopilot の daemon は古い値のままなので、新しいウィンドウで起動し直す
（Claude は `claude --continue` で会話を引き継げる）。コンテナごと替えたいときは
`bin/devc stop` → `bin/devc up` でもよい（中のプロセスは全部止まる）。

## マウント解説

### 全員共通 (テンプレートに有効状態で含まれる)

| ホスト側 | コンテナ内 | 用途 |
|---|---|---|
| repo root | `/app` | 作業ディレクトリ |
| `~/.gitconfig` | `/root/.gitconfig` (ro) | git ユーザー情報 |
| named volume `smalruby3-editor_smalruby3-editor_node_modules` | `/app/node_modules` | compose と共有（`compose.yml` に external で書く） |
| named volume `smalruby3-editor_smalruby3-editor_root_npm` | `/root/.npm` | npm cache 共有（同上） |
| named volume `smalruby3-editor_smalruby3-editor_root_cache` | `/root/.cache` | 各種 cache 共有（同上） |
| `~/.config/smalruby-devcontainer/proxy/` | プロキシのコンテナの `/etc/squid/local` (ro) | 個人の許可の追加（`app` には渡さない） |

### 個人 (テンプレートにコメントアウトで含まれる)

| ホスト側 | コンテナ内 | 用途 |
|---|---|---|
| `~/ghq` | `/ghq` | 関連 OSS の参照・push |
| `~/smalruby.github.com` | `/smalruby.jp` (rw) | smalruby.jp のソース（公開の `smalruby/smalruby.github.com`）。下の「smalruby.jp のソースを扱う」 |
| `~/.config/smalruby-bot` | 同上 (ro) | GitHub App bot の設定と秘密鍵 (`private-key.pem`)。rebuild/delete を跨いで永続させる。詳細は下記 |
| `~/.config/smalruby-gh` | 同上 (ro) | repo 設定 (Actions の Variables / Secrets / Environments) 変更用の個人 PAT。`bin/gh-admin` **専用**。詳細は下記 |
| `~/.claude/settings.json` → `settings.host.json` | 同上 (ro) | Claude Code グローバル設定。`post-create.sh` が書き込める `settings.json` へ初回だけ写す (container で `/model` などを変えられる。host は書きかわらない)。`statusLine` がコンテナに無いスクリプトを指すときは、`statusline.sh` に差しかえる |
| `~/.claude/skills` | 同上 (ro) | 自作 skills |
| `~/.claude/plugins` | 同上 (ro) | プラグイン |
| `~/.claude/statusline-command.sh` | 同上 (ro) | カスタム statusline |
| `~/.claude/projects/-app` | `/root/.claude/projects/-app` (rw) | このプロジェクト固有 memory (host と共有) |

### smalruby.jp のソースを扱う（`/smalruby.jp`）

smalruby.jp（NPO のサイト・LP）のソースは、公開の `smalruby/smalruby.github.com` にあり、そこに置いたままにする
（smalruby3-editor には移さない）。公開リポジトリなので、コンテナ（autopilot の worker を含む）に入れてよい（private の education とは違う）。

**人間がホストですること（一度だけ）**

1. ホストで clone する（置き場は自由。テンプレートの既定は `~/smalruby.github.com`）:
   ```bash
   git clone https://github.com/smalruby/smalruby.github.com.git ~/smalruby.github.com
   ```
2. ホストの `~/.config/smalruby-devcontainer/compose.mounts.yml` で、次の行のコメントを外す（置き場を変えたら `source` を合わせる）。
   コンテナで commit するので、`read_only` は付けない。書ける bind は `/app`・memory とこれだけで、`bin/devcontainer-verify-egress` も
   この 3 つだけを許す:
   ```yaml
   - {type: bind, source: "${HOME}/smalruby.github.com", target: /smalruby.jp}
   ```
3. **App を入れる前に**、smalruby.github.com の `master` にルールセットを張る（リポジトリの Settings → Rules → Rulesets）。
   対象は `master`、「Require a pull request before merging」で Approve を 1 つ必須にし、Bypass list に
   `smalruby3-editor-bot` を入れない（smalruby3-editor の develop と同じ形・脅威の洗い出しの T13）。
   smalruby.jp は GitHub Pages で `master` からそのまま公開されるので、張らないと、乗っ取られたコンテナが
   Bot で `master` へ直接 push して、すぐにサイトを書きかえられる。
4. GitHub App（`smalruby3-editor-bot`）を smalruby.github.com にも入れる（Organization の設定 → GitHub Apps →
   `smalruby3-editor-bot` → Repository access に `smalruby.github.com` を足す）。入れないと、Bot で push・PR を出せない。
   同じ installation に足せば、`~/.config/smalruby-bot/config` の `INSTALLATION_ID` は変えなくてよい。
   PR のマージは、人間が GitHub で Approve して行う（Bot はマージしない）。
5. コンテナを作り直す（ホスト用の clone で `bin/devc up --rebuild`。マウントを足したので、作り直しが要る）。

**コンテナの中で**

- `post-create.sh` が `.devcontainer/smalruby-jp.sh` を呼び、次を行う（`/smalruby.jp` が無ければ何もしない）:
  - git の `safe.directory` に `/smalruby.jp` を足す（ホストの持ち主のファイルなので、root の git が「dubious ownership」で止まるため。
    `~/.gitconfig` は read-only なので、`/etc/gitconfig` に書く）。
  - `~/.claude/settings.json` の `permissions.additionalDirectories` に `/smalruby.jp` を足す。`/app` で起動した Claude Code から、
    `--add-dir /smalruby.jp` を付けずに読み書きできる。
- コミット・push・PR は、ほかと同じく Bot で行う（素の `git push` は読むだけのトークンなので失敗する）:
  ```bash
  /app/bin/bot-git -C /smalruby.jp switch -c <ブランチ>
  /app/bin/bot-git -C /smalruby.jp commit -m "..."
  /app/bin/bot-git -C /smalruby.jp push -u origin <ブランチ>
  /app/bin/bot-gh pr create --repo smalruby/smalruby.github.com --base master --head <ブランチ> ...
  ```
- コンテナを作り直す前の古いコンテナでは、`.devcontainer/smalruby-jp.sh` を手で 1 回流せばよい。

**ホストで気をつけること**

- この clone は、コンテナの中の root（autopilot の worker を含む）が書きかえられる。共有の checkout と同じく、
  **ホストではこの clone で git・Claude・npm を動かさない**（`.git/hooks` や `.git/config` を書きかえられていると、ホストで動いてしまう・T14）。
  ホストで中身を見たいときは、別の clone から `git fetch <この clone> <ブランチ>` で取りこんで読む（`.claude/rules/host-handoff.md` の「ホスト用の clone」と同じ）。

### private の教材リポジトリ（education）はマウントしない

教材のうち公開しないもの（期末試験の問題・解答・採点・打ち合わせの資料）は、private の `smalruby/education` に置き、
**ホストだけ**で扱う（分け方は `.claude/rules/education-content.md`）。devcontainer にはマウントせず、`/app` の中にも置かない。
コンテナの中のものは、公開リポジトリの文に操られた worker に読まれる前提で扱うため。

### Claude Code 認証は **マウントしない** (重要)

`~/.claude.json` は host のものを意図的に共有しない。理由:

- container 内 Claude が auto-update すると host の version 表記を書き換える (host
  側 Claude との不整合発生源になる)
- host secrets / API tokens を container に持ち込まないという Anthropic 公式の
  原則とも整合する

代わりに container 内では **初回 `claude` 起動時にログインを行う**。container fs に
保存された auth は `bin/devc stop` / `bin/devc up` を跨いで永続。`bin/devc down` または
`bin/devc up --rebuild` で消えるが、再ログインは数十秒で済む。

加えて **`DISABLE_AUTOUPDATER=1`** を `containerEnv` に設定済み。container 内
Claude は自動アップデートしない。version 固定は IDE 側で features が install する
最新版を build 時に決め打ちする扱い。

利用の計測も送らない（`containerEnv` の **`DISABLE_TELEMETRY=1`**（Claude Code）・**`GH_TELEMETRY=0`**（gh））。
宛先（datadoghq・`cafe.github.com`）は外への通信を絞るプロキシの許可の一覧に無く、送ると拒否のログが埋まる。
devpod で動かす人向けに、コンテナの中の devpod の agent の計測（`analytics.loft.rocks`）を **`DEVPOD_DISABLE_TELEMETRY=true`** で止めている（`bin/devc` では使わない）。
infra の worker が `cdk synth` を流すときの CDK の CLI の計測は **`CDK_DISABLE_CLI_TELEMETRY=true`** で、お知らせの取得
（`cli.cdk.dev-tools.aws.dev`）は `post-create.sh` が書く `~/.cdk.json`（`notices: false`）で止める。
herdr（autopilot の worker の端末）の版の確認とエージェントの判定の取得（`herdr.dev`）は、`post-create.sh` が書く
`~/.config/herdr/config.toml`（`[update]` の `version_check`・`manifest_check` を `false`）で止める。
`containerEnv` は**コンテナを作り直さないと効かない**（`bin/devc stop` → `bin/devc up` では入らない。`bin/devc up --rebuild`）。

**マウントしないもの (全員)**: `~/.ssh`, `~/.aws`, `~/Documents`, `~/Downloads`,
`~/Desktop`, `~/Library`, 他案件ディレクトリ、**`~/.claude/projects/`,
`~/.claude/sessions/`, `~/.claude/history.jsonl`, `~/.claude/file-history/`,
`~/.claude/shell-snapshots/`** (他プロジェクトの転写・履歴の漏れを防ぐ)。

### 原則: ホストの認証ディレクトリを rw でマウントしない

新たに何かの認証をコンテナに持ち込むときは、必ず次を守る:

- **ホストの認証ディレクトリを rw bind マウントしない。** 特に「壊れた / 復号できない
  認証ファイルを自動削除・再生成する」タイプのツールは危険。コンテナ側の環境 (鍵が
  無い等) で認証を「壊れている」と誤判定して削除すると、rw 共有では **ホスト側の認証
  ファイルまで巻き添えで消える** (別案件で実際に発生し、ホストの認証が切れた)。
- 認証は **コンテナ内で取得 (in-container login)** し、**コンテナ専用の fs / volume** に
  置いてホストと分離する。
- 本 devcontainer はこの原則に沿っている: Claude 認証は in-container ログイン、AWS は
  コンテナでは認証しない、Bot の鍵はホストのファイルを read-only、`~/.gitconfig` は **read-only**、gh は読むだけの `GH_TOKEN` env のみ
  (`~/.config/gh` はマウントしない)。

### GitHub App bot 設定を rebuild を跨いで永続させる

autopilot や bot 名義コミット (`bin/bot-git` / `bin/bot-token`) が使う
`~/.config/smalruby-bot/` は、何もしないと **コンテナ fs 上** に置かれ、
devcontainer rebuild（`bin/devc up --rebuild`・`bin/devc down`）で消える (毎回作り直しになる)。

永続させるには、`config` と秘密鍵を host に置き、ディレクトリごと **read-only** で
bind マウントする (上記「個人マウント」)。鍵は取られうる前提で置き、そのかわりすぐに
替えられるようにする (コンテナに AWS の認証は要らない)。

1. **config を host に置く**: `~/.config/smalruby-bot/config` を **host 側** に用意する
   (中身は APP_ID / INSTALLATION_ID / APP_SLUG。`PRIVATE_KEY_SECRET_ID` は書かない)。
2. **鍵を host に置く**: `~/.config/smalruby-bot/private-key.pem` を **host 側** に置き、
   `chmod 600` にする。替え方は `docs/github-app-bot/README.md` の「鍵のローテーション」。
3. **ro マウントをアンコメント**: `devcontainer.json` の `~/.config/smalruby-bot` 行を
   有効化して rebuild する。

なぜ **read-only** か: `bin/bot-token` はこのディレクトリを **読むだけ**
(発行済み token のキャッシュは `~/.cache/smalruby-bot/` = 別の named volume 側で、
これは rebuild を跨いで残る)。ro にすることで、コンテナ側の誤動作で host の設定を
消す事故を防ぐ (上記「rw でマウントしない」原則の適用)。

### repo 設定用の admin トークンを rebuild を跨いで永続させる

GitHub App の bot トークンでは **repo 設定を変更できない**
(`Resource not accessible by integration`)。Actions の Variables / Secrets /
Environments を触るときだけ、個人の fine-grained PAT を使う。これも
`~/.config/smalruby-gh/` に置くとコンテナ fs 上になり rebuild で消えるので、
host の同じパスから **read-only** で bind マウントする (上記「個人マウント」)。

1. **PAT を作る** (fine-grained・対象は `smalruby/smalruby3-editor` のみ):
   Secrets = Read and write / Variables = Read and write / Metadata = Read。
   有効期限は短めにする。Environments は任意 (既存 Environment の設定を触るときだけ)。

   > **Environment の作成 (`stg` など) はブラウザで行う。** API の
   > `PUT /repos/{owner}/{repo}/environments/{name}` は **`administration=write`** を要求し
   > (`X-Accepted-Github-Permissions` で確認済み)、Environments 権限では 403 になる。
   > `administration=write` はブランチ保護・リポジトリ設定まで及ぶので、この一度きりの操作の
   > ために PAT へ付与しない。
2. **host に置く**: `~/.config/smalruby-gh/admin-token` に保存し `chmod 600`。
3. **ro マウントをアンコメント**: `devcontainer.json` の `~/.config/smalruby-gh` 行を
   有効化して rebuild する。
4. **確認**: コンテナ内で `bin/gh-admin --whoami` → 持ち主と variables / secrets /
   environments の可否が出る。

**`GH_TOKEN` に export しないこと。** `gh` は `GH_TOKEN` を無条件に拾い、autopilot の
読み取りトークン解決も `AUTOPILOT_READ_TOKEN` → `GH_TOKEN` → … の順なので、export すると
**daemon の全読み取りが admin 権限で走る**。使うのは `bin/gh-admin` 経由だけにする
(このラッパは repo 設定の API 以外を実行前に拒否する)。

### Claude Code memory の共有メカニズム

このプロジェクトの memory (`~/.claude/projects/<host slug>/memory/`) はホスト側スラッグがユーザーのパスに依存するため、`initialize.sh` がホスト側に
**`~/.claude/projects/-app` → `~/.claude/projects/<host slug>`** のシンボリックリンクを作成する。コンテナ内では workspace=`/app` のため slug=`-app` で固定され、リンク経由で同じ memory を読み書きできる。他のマシンや他の worktree に切り替えても、`initialize.sh` がそのときの host slug にリンクを張り直す。

## なぜ以前は docker-compose を使わなかったか

> いまは、外への規則をコンテナの外に置くために compose の形（`compose.yml`）に戻した（EPIC #2957）。下の 1〜3 への手当て:
> 1 は原因が分かったので、`compose.yml` の app を Dockerfile の `base` の段で止めて避ける（下の 1 の説明）。2 は `app` が ports を公開しないので起きない。
> 3 は `compose.yml` を共通にし、個人の差は `devcontainer.json`（`mounts` など）に置く。

過去のリビジョンでは `dockerComposeFile` 形式で `app` サービスを共有していたが、以下の問題があり Dockerfile-only に移行した:

1. **devpod での features 失敗**: `dockerComposeFile` + `features` の組み合わせで devpod が Dockerfile-with-features の build context を壊し、`COPY entrypoint.sh` が "not found" で失敗。
   原因: devpod は features を足した Dockerfile の build context を、compose のサービスの `build.context` ではなく、
   `devcontainer.json` の `context`（`build.context`）から決め、どちらも無ければ `devcontainer.json` のあるディレクトリ（`.devcontainer/`）にする
   （devpod の `GetContextPath` と `extendedDockerComposeBuild`）。`dockerFile`・`build.dockerfile` を書くと Dockerfile の形と見なされるので、
   `devcontainer.json` に `"context": ".."` を書けばリポジトリ直下にできるが、`.dockerignore` が無いので、build のたびに
   リポジトリ全体（`.env`・`notes/`・`tmp/` を含む）を builder に送ることになる。そこで、Dockerfile の `COPY entrypoint.sh` を
   最後の段（`app`）に分け、`compose.yml` の app は `target: base` でその手前で止める（compose の形は entrypoint を上書きするので
   entrypoint.sh は要らない。`docker compose run app` の旧ワークフローは最後の段を使うので変わらない）。
   **`base` の段では、リポジトリのファイルを COPY・ADD しない**（`scripts/devcontainer-proxy-config.test.mjs` が見張る）。
   公式の devcontainer CLI は、もとの context を残したまま features を別の名前付きの context で渡すので、これは devpod だけの動き
2. **port 衝突**: 通常 `docker compose up app` と devcontainer 用 compose が同時に host port 8601 を取り合い、後発の network attach が失敗 → DNS 孤立
3. **個人別の override 困難**: compose の override 構文 (`docker-compose.local.yml`) は便利だが、devcontainer.json 自体の個人別カスタマイズには使えない

Dockerfile-only にすることで:
- devpod でも features (claude-code, github-cli) がそのまま動く
- 通常 compose とは独立した volume / network のため衝突が起きない (named volume だけは共有して deps を再利用)
- `.devcontainer/devcontainer.json` 自体を `.gitignore` 対象にして個人別に編集できる

通常開発で `docker compose` を使い続けたい人は、本ディレクトリを無視して従来通り `docker compose run --rm app ...` 等を使えば良い。

## AWS CDK deploy について

**ホストの `~/.aws` は mount しません** (host secrets をコンテナに持ち込まない原則)。
**`cdk deploy` はホスト用の clone で行い、コンテナでは AWS にログインしない**
(`.claude/rules/host-handoff.md` の「コンテナとホストの役割」。SSO の手順は
`.claude/rules/infra/development.md` の AWS Credentials)。`cdk synth` は AWS 認証不要なので
コンテナでも動く。

> `bin/setup-aws-sso` と `infra/aws-sso.env` は、ホストで `cdk deploy` するときの `~/.aws/config` を作るために残している。
> コンテナでは使わない。

## トラブルシューティング

- **gh auth が効かない**: ホスト用の clone の `bin/devc` で起動・入ったか、`~/.config/smalruby-gh/container-token` があるかを確かめる。書きこみは `bin/bot-gh` で行う（読むだけのトークンでは書けない）
- **`/ghq` が空 or マウントエラー**: 控えの `compose.mounts.yml` で ghq 行のコメントを外しているか確認。`ghq root` が `~/ghq` 以外を指している場合は source パスを書き換える
- **node_modules が共有されない**: `docker compose run --rm app npm install` を一度実行して named volume を作ってから devcontainer を起動する
- **控えが無いと言われる**: `~/.config/smalruby-devcontainer/` に `.example` からコピーする (上記「初回セットアップ」を参照)
- **コピーモードの `y` でホストのクリップボードに届かない**: iTerm2 の
  "Applications in terminal may access clipboard" が ON か確認 (上記「tmux」を参照)。
  また `~/.tmux.conf` が古い可能性があるので `cp /app/.devcontainer/tmux.conf ~/.tmux.conf && tmux source-file ~/.tmux.conf` で更新する
- **`M-w` が効かない**: iTerm2 の Profiles > Keys > General > **Left Option key を
  「Esc+」** にすると Option+w が Meta-w として送信される (`y` で代用可能)
