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

# ----- git クレデンシャル (HTTPS push 認証) -----
# ホストの ~/.gitconfig は読み取り専用バインドマウント (fakeowner ro) のため
# `gh auth setup-git` (global 書き込み) は失敗する。代わりに repo-local 設定で
# gh をクレデンシャルヘルパーに指定し、gh が持つ GH_TOKEN 認証を git push でも
# 使い回す。これで URL へのトークン埋め込みが不要になり、git も gh API
# (issue/PR) も同一トークンに一本化される。github.com 向けに限定するので
# origin / upstream (どちらも github.com) の両方をカバーする。
if command -v gh &>/dev/null; then
    CRED_HELPER='!gh auth git-credential'
    if [[ "$(git config --local --get credential.https://github.com.helper 2>/dev/null)" != "${CRED_HELPER}" ]]; then
        git config --local credential.https://github.com.helper "${CRED_HELPER}"
        echo "post-create: configured gh as git credential helper for github.com"
    fi
    # private の教材リポジトリ (/education。マウントしたときだけ) にも同じ設定を入れる。
    # 書くのは /education 自身の local 設定で、この repo の .git/config は変えない。
    if [[ -d /education/.git ]] && [[ "$(git -C /education config --local --get credential.https://github.com.helper 2>/dev/null)" != "${CRED_HELPER}" ]]; then
        git -C /education config --local credential.https://github.com.helper "${CRED_HELPER}"
        echo "post-create: configured gh as git credential helper for /education"
    fi
fi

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
