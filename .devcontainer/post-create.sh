#!/usr/bin/env bash
# .devcontainer/post-create.sh
#
# Runs inside the container after creation (devcontainer.json の
# postCreateCommand から呼ばれる)。
#
# - tmux 設定と tpm を常にセットアップ
# - worktree であれば bin/setup-worktree を実行 (env コピー + npm install + build:dev)
# - main checkout であれば既存の node_modules / dist / .env がそのままあるので
#   何もしない (gh / claude のインストールは devcontainer features が build 時に行う)

set -euo pipefail

cd /app

# ----- Claude Code の設定のシード -----
# devcontainer.json の個人のマウントで、ホストの ~/.claude/settings.json を
# /root/.claude/settings.host.json に read-only で持ち込んだときだけ、書き込める
# /root/.claude/settings.json へ写す (コンテナで /model などを変えられるように)。
# すでにあるときは写さない (コンテナでの変更を残す。作り直すと、またホストから写る)。
CLAUDE_SETTINGS_HOST="${HOME}/.claude/settings.host.json"
CLAUDE_SETTINGS="${HOME}/.claude/settings.json"
if [[ -f "${CLAUDE_SETTINGS_HOST}" && ! -e "${CLAUDE_SETTINGS}" ]]; then
    cp "${CLAUDE_SETTINGS_HOST}" "${CLAUDE_SETTINGS}"
    echo "post-create: seeded ${CLAUDE_SETTINGS} from ${CLAUDE_SETTINGS_HOST}"
fi

# ----- Claude Code の status line -----
# ホストから写した statusLine は、ホストのパスのスクリプトを指していてコンテナで動かないことがある。
# スクリプトがコンテナに無ければ（または statusLine が無ければ）、.devcontainer/statusline.sh
# （repo | branch | ctx:NN% | 5h:NN% 週:NN%）に差しかえる。動くものを指していれば触らない。
# 失敗しても post-create 全体は止めない。
CLAUDE_STATUSLINE="/app/.devcontainer/statusline.sh"
if [[ -f "${CLAUDE_STATUSLINE}" ]] && command -v jq &>/dev/null; then
    [[ -e "${CLAUDE_SETTINGS}" ]] || echo '{}' >"${CLAUDE_SETTINGS}"
    statusline_command=$(jq -r '.statusLine.command // empty' "${CLAUDE_SETTINGS}" 2>/dev/null || true)
    # "bash /path/to/script.sh" の形からスクリプトのパスを取り出す（"~/" はホームに読みかえる）
    statusline_script=$(printf '%s' "${statusline_command}" | sed -E 's#^(bash|sh)[[:space:]]+##; s#[[:space:]].*$##; s#^~/#'"${HOME}"'/#')
    if ! [[ -n "${statusline_script}" && -f "${statusline_script}" ]]; then
        tmp_settings="$(mktemp)"
        if jq --arg cmd "bash ${CLAUDE_STATUSLINE}" '.statusLine = {type: "command", command: $cmd}' \
            "${CLAUDE_SETTINGS}" >"${tmp_settings}"; then
            cat "${tmp_settings}" >"${CLAUDE_SETTINGS}"
            echo "post-create: pointed the Claude Code status line to ${CLAUDE_STATUSLINE}"
        else
            echo "post-create: could not update the status line in ${CLAUDE_SETTINGS} (skipped)" >&2
        fi
        rm -f "${tmp_settings}"
    fi
fi

# ----- ホストの Chrome の Playwright MCP (playwright-host) の登録 -----
# local scope の登録は /root/.claude.json (コンテナの中) に入るので、作り直すと消える。
# 作るたびに登録しなおす (すでにあれば何もしない)。サーバーとトンネルはホストの
# tools/host-playwright-mcp.sh が張る。動いていないあいだは /mcp で「つながらない」と出る (正しい)。
# - 名前は playwright-host。committed の .mcp.json の headless の playwright とぶつけない。
# - .mcp.json には入れない (ホストのサーバーを使わない人・autopilot の worker に出さない)。
# - 失敗しても post-create 全体は止めない。
if command -v claude &>/dev/null; then
    if timeout 30 claude mcp get playwright-host &>/dev/null; then
        echo "post-create: MCP playwright-host already registered"
    elif timeout 30 claude mcp add --scope local --transport http \
        playwright-host http://localhost:8931/mcp &>/dev/null; then
        echo "post-create: registered MCP playwright-host (local scope, http://localhost:8931/mcp)"
    else
        echo "post-create: could not register MCP playwright-host (skipped; register by hand: see .devcontainer/README.md)"
    fi
else
    echo "post-create: claude not found, MCP playwright-host not registered"
fi

# ----- 外へ出ない設定 (herdr・CDK) -----
# 外への通信を絞るプロキシで拒まれる取得を、送る側で止める。すでにあるときは書きかえない。
# - herdr (autopilot の worker の端末): 新しい版の確認 (herdr.dev/latest.json) と
#   エージェントの判定の取得 (herdr.dev/agent-detection)。
# - CDK の CLI (infra の cdk synth): お知らせの取得 (cli.cdk.dev-tools.aws.dev)。
#   計測は containerEnv の CDK_DISABLE_CLI_TELEMETRY で止める。
HERDR_CONFIG="${HOME}/.config/herdr/config.toml"
if [ ! -f "${HERDR_CONFIG}" ]; then
    mkdir -p "$(dirname "${HERDR_CONFIG}")"
    printf '[update]\nversion_check = false\nmanifest_check = false\n' > "${HERDR_CONFIG}"
    echo "post-create: wrote ${HERDR_CONFIG}"
fi
if [ ! -f "${HOME}/.cdk.json" ]; then
    printf '{ "notices": false }\n' > "${HOME}/.cdk.json"
    echo "post-create: wrote ${HOME}/.cdk.json"
fi

# ----- tmux セットアップ -----
# .devcontainer/tmux.conf を ~/.tmux.conf にインストールし、
# tpm (TMUX Plugin Manager) とプラグインをセットアップする。
# 既に ~/.tmux.conf が存在する場合は上書きしない。
TMUX_CONF_SRC="/app/.devcontainer/tmux.conf"
TMUX_CONF_DST="${HOME}/.tmux.conf"
TPM_DIR="${HOME}/.tmux/plugins/tpm"

if [[ -f "${TMUX_CONF_SRC}" && ! -f "${TMUX_CONF_DST}" ]]; then
    cp "${TMUX_CONF_SRC}" "${TMUX_CONF_DST}"
    echo "post-create: installed ${TMUX_CONF_DST}"
fi

PLUGINS_DIR="${HOME}/.tmux/plugins"

if [[ ! -d "${TPM_DIR}" ]]; then
    echo "post-create: installing tpm..."
    git clone --depth=1 https://github.com/tmux-plugins/tpm "${TPM_DIR}"
    echo "post-create: tpm installed"
fi

# tpm の install_plugins は tmux サーバが必要なため使えない。
# tmux.conf に列挙したプラグインを直接 git clone する。
# プラグインを追加したときはここも合わせて更新すること。
if [[ ! -d "${PLUGINS_DIR}/tmux-sensible" ]]; then
    echo "post-create: installing tmux-sensible..."
    git clone --depth=1 https://github.com/tmux-plugins/tmux-sensible "${PLUGINS_DIR}/tmux-sensible"
    echo "post-create: tmux-sensible installed"
fi


# ----- SSH ログイン時の tmux 自動アタッチ -----
# 端末のある対話ログインのときだけ、tmux の work セッションに入る（無ければ作る）。
# devpod ssh は SSH_TTY を設定しないので、親が devpod の ssh-server かでも見る。
# `devpod ssh --command ...` のような端末の無い実行や、autopilot の worker の端末
# （親が ssh-server ではない）には干渉しない。bin/devc enter（docker exec で tmux に入る）は、
# この tmux に付いているクライアントの数で「すでに入っているか」を見る。
# 古い形の設定が残っていれば、消してから書き直す。
BASH_PROFILE="${HOME}/.bash_profile"
TMUX_AUTO_ATTACH='# Auto-attach to tmux on interactive SSH login (devpod devcontainer)
if [[ -z "${TMUX:-}" ]] && command -v tmux &>/dev/null && [[ -t 0 && -t 1 ]] \
    && { [[ -n "${SSH_TTY:-}" ]] || ps -o args= -p "${PPID}" 2>/dev/null | grep -q "devpod helper ssh-server"; }; then
    exec tmux new-session -A -s work
fi'

if [[ -f "${BASH_PROFILE}" ]]; then
    sed -i '/^# Auto-attach to tmux on interactive SSH login (devpod devcontainer)$/,/^fi$/d' "${BASH_PROFILE}"
fi
printf '%s\n' "${TMUX_AUTO_ATTACH}" >> "${BASH_PROFILE}"
echo "post-create: tmux auto-attach configured in ${BASH_PROFILE}"

# ----- git クレデンシャル -----
# コンテナには人間の書きこみの権限を置かない。push は Bot (bin/bot-git が自分のヘルパーを
# 注入する) だけで行い、gh を git のクレデンシャルヘルパーにはしない。GH_TOKEN は公開リポジトリを
# 読むだけの PAT なので、素の git push は失敗してよい。private の education は
# コンテナに入れない (.claude/rules/education-content.md)。

# ----- プロキシだけを出口にする構成に合わせる (compose.yml・EPIC #2957) -----
# 外へ出られるのは、名前で絞るプロキシの CONNECT 443 だけ。ssh (22) と素の http (80) は通らない。
# - git の ssh の URL (git@github.com:...) は https に寄せる。~/.gitconfig はホストの
#   read-only のマウントなので、システムの設定 (/etc/gitconfig) に書く。
# - apt の取得元を https にする (Debian の既定は http://deb.debian.org)。
git config --system --unset-all url."https://github.com/".insteadOf || true
git config --system --add url."https://github.com/".insteadOf "git@github.com:"
git config --system --add url."https://github.com/".insteadOf "ssh://git@github.com/"
for f in /etc/apt/sources.list.d/debian.sources /etc/apt/sources.list; do
    if [[ -f "${f}" ]] && grep -q 'http://\(deb\|security\)\.debian\.org' "${f}"; then
        sed -i 's#http://\(deb\|security\)\.debian\.org#https://\1.debian.org#g' "${f}"
        echo "post-create: apt sources in ${f} now use https"
    fi
done

# ----- smalruby.jp のソース (/smalruby.jp) -----
# compose.mounts.yml の個人のマウントで /smalruby.jp を足したときだけ、git と Claude Code で扱えるようにする。
# 失敗しても post-create 全体は止めない (下のコミットのフックの設定まで進める)。
/app/.devcontainer/smalruby-jp.sh \
    || echo "post-create: smalruby-jp.sh failed (skipped; run .devcontainer/smalruby-jp.sh by hand)"

# ----- git / worktree セットアップ -----
GIT_COMMON_DIR=$(git rev-parse --git-common-dir 2>/dev/null || echo "")
GIT_DIR=$(git rev-parse --git-dir 2>/dev/null || echo "")

if [[ -z "${GIT_COMMON_DIR}" ]]; then
    echo "post-create: not a git repository, skipping setup"
    exit 0
fi

GIT_COMMON_ABS=$(cd "${GIT_COMMON_DIR}" && pwd)
GIT_DIR_ABS=$(cd "${GIT_DIR}" && pwd)

# コミットのフックは .githooks/ にある (node だけで動く。husky も node_modules も要らない)。
# core.hooksPath は main と全 worktree の共有の設定なので、値が違うときだけ書く。
# npm install の prepare (`husky install`) が .husky に戻さないよう、compose.yml で HUSKY=0 にしている。
current_hooks_path=$(git config --get core.hooksPath || true)
if [[ "${current_hooks_path}" != ".githooks" ]]; then
    git config core.hooksPath .githooks
    echo "post-create: core.hooksPath=.githooks (was: ${current_hooks_path:-<unset>})"
fi

if [[ "${GIT_COMMON_ABS}" == "${GIT_DIR_ABS}" ]]; then
    echo "post-create: main checkout detected, no worktree setup needed"
    exit 0
fi

echo "post-create: worktree detected, running bin/setup-worktree"
exec bin/setup-worktree
