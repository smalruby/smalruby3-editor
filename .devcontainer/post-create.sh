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


# ----- 対話のシェルから firewall を変える権限を外す -----
# コンテナは firewall を張るために NET_ADMIN 付きで動く。対話のシェル（と、その中の Claude・tmux・
# autopilot）は root なので、外さないと操られた Claude が firewall を消せる。ログインのはじめに
# bounding set から外して入り直す（外したあとは root でも取り戻せない）。firewall を張り直すのは、
# コンテナの起動（postStartCommand）か、ホストからの `devpod ssh <workspace> --command ...`（下の README）。
# tmux の自動アタッチより前に置く（tmux のサーバーが権限を持ったまま立つと、そこから開く窓も持つ）。
# 対話の SSH ログイン（SSH_TTY あり・対話のシェル）のときだけ入り直す。devpod は起動のときに
# `bash -lic env` のような形で環境を読み、postStartCommand も流す。そこで入り直すと、元のコマンドを
# 落として入力待ちで止まる・init-firewall.sh が権限を失って張れない、になる。
CAP_DROP='# Drop the firewall capabilities from interactive shells (devpod devcontainer)
if [[ -n "${SSH_TTY:-}" && $- == *i* && -z "${BASH_EXECUTION_STRING:-}" ]] && command -v setpriv &>/dev/null \
    && capsh --has-b=cap_net_admin >/dev/null 2>&1; then
    exec setpriv --bounding-set=-net_admin,-net_raw --inh-caps=-net_admin,-net_raw -- bash -l
fi
'
if ! grep -q 'Drop the firewall capabilities' "${HOME}/.bash_profile" 2>/dev/null; then
    { printf '%s\n' "${CAP_DROP}"; cat "${HOME}/.bash_profile" 2>/dev/null || true; } > "${HOME}/.bash_profile.new"
    mv "${HOME}/.bash_profile.new" "${HOME}/.bash_profile"
    echo "post-create: interactive shells drop CAP_NET_ADMIN / CAP_NET_RAW"
fi

# ----- SSH ログイン時の tmux 自動アタッチ -----
# SSH_TTY が set されている（対話ログイン）ときだけ tmux に入る。
# `devpod ssh -- command` のような非対話実行には干渉しない。
BASH_PROFILE="${HOME}/.bash_profile"
TMUX_AUTO_ATTACH='
# Auto-attach to tmux on interactive SSH login (devpod devcontainer)
if [[ -z "${TMUX:-}" ]] && command -v tmux &>/dev/null && [[ -n "${SSH_TTY:-}" ]]; then
    exec tmux new-session -A -s work
fi'

if ! grep -q 'tmux new-session' "${BASH_PROFILE}" 2>/dev/null; then
    echo "${TMUX_AUTO_ATTACH}" >> "${BASH_PROFILE}"
    echo "post-create: tmux auto-attach configured in ${BASH_PROFILE}"
fi

# ----- private の教材リポジトリ (/education) を Claude Code に渡す -----
# /education があれば、対話で起動する claude に --add-dir /education を付け、
# /education の CLAUDE.md と .claude/rules も読み込ませる (設定の
# permissions.additionalDirectories では読み込まれないため、起動の引数で渡す)。
# autopilot の worker は daemon が別のコマンドで起動するので、/education を見ない。
CLAUDE_EDUCATION='
# Claude Code: private の教材リポジトリ (/education) を追加ディレクトリにする
if [[ -d /education ]]; then
    export CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1
    alias claude="claude --add-dir /education"
fi'

if ! grep -q 'add-dir /education' "${BASH_PROFILE}" 2>/dev/null; then
    echo "${CLAUDE_EDUCATION}" >> "${BASH_PROFILE}"
    echo "post-create: claude --add-dir /education configured in ${BASH_PROFILE}"
fi

# ----- git クレデンシャル -----
# コンテナには人間の書きこみの権限を置かない。push は Bot (bin/bot-git が自分のヘルパーを
# 注入する) だけで行い、gh を git のクレデンシャルヘルパーにはしない。GH_TOKEN は公開リポジトリを
# 読むだけの PAT なので、素の git push は失敗してよい。/education の push はホストで行う
# (.claude/rules/host-handoff.md の「ホスト用の clone」)。

# ----- git / worktree セットアップ -----
GIT_COMMON_DIR=$(git rev-parse --git-common-dir 2>/dev/null || echo "")
GIT_DIR=$(git rev-parse --git-dir 2>/dev/null || echo "")

if [[ -z "${GIT_COMMON_DIR}" ]]; then
    echo "post-create: not a git repository, skipping setup"
    exit 0
fi

GIT_COMMON_ABS=$(cd "${GIT_COMMON_DIR}" && pwd)
GIT_DIR_ABS=$(cd "${GIT_DIR}" && pwd)

if [[ "${GIT_COMMON_ABS}" == "${GIT_DIR_ABS}" ]]; then
    echo "post-create: main checkout detected, no worktree setup needed"
    exit 0
fi

echo "post-create: worktree detected, running bin/setup-worktree"
exec bin/setup-worktree
