#!/usr/bin/env bash
# .devcontainer/initialize.sh
#
# Runs on the host before the devcontainer starts (devcontainer.json の
# initializeCommand から呼ばれる)。役割:
#
#   1. GH_TOKEN が export されていなければ案内を出す
#      (コンテナには公開リポジトリを読むだけの PAT を渡す。ホスト用の clone の
#      bin/devpod-up-checked が ~/.config/smalruby-gh/container-token から渡す)
#   2. Claude Code を使う人向けに ~/.claude/projects/-app シンボリックリンクを
#      作成 (per-project memory bridge)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# --- 1) GH_TOKEN チェック -------------------------------------------------
if [[ -z "${GH_TOKEN:-}" ]]; then
    cat <<'MSG' >&2
warning: GH_TOKEN is not set in the host shell.
Start the devcontainer from the host-only clone with bin/devpod-up-checked.
It passes a read-only token for public repositories
(~/.config/smalruby-gh/container-token). Do not pass `gh auth token`.
MSG
# `gh auth token` returns GH_TOKEN itself while it is set, so compare with the stored
# login (GH_TOKEN / GITHUB_TOKEN unset). Otherwise the warning would always fire.
elif command -v gh >/dev/null 2>&1 \
    && [[ "${GH_TOKEN}" == "$(env -u GH_TOKEN -u GITHUB_TOKEN gh auth token 2>/dev/null || true)" ]]; then
    echo "warning: GH_TOKEN is your everyday gh token. Pass the read-only container token instead." >&2
fi

# --- 2) Claude Code per-project memory bridge ----------------------------
# Claude Code をホスト側にインストールしていないユーザは何もしない。
# このセクションは本人が devcontainer.json で
# ~/.claude/projects/-app マウントを有効にしている場合に意味を持つ。
if [[ -d "${HOME}/.claude/projects" ]]; then
    WORKSPACE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
    HOST_PROJECT_SLUG="$(printf '%s' "${WORKSPACE_DIR}" | sed 's:/:-:g')"
    HOST_PROJECT_DIR="${HOME}/.claude/projects/${HOST_PROJECT_SLUG}"
    ALIAS_DIR="${HOME}/.claude/projects/-app"

    mkdir -p "${HOST_PROJECT_DIR}/memory"

    if [[ -L "${ALIAS_DIR}" ]]; then
        CURRENT_TARGET="$(readlink "${ALIAS_DIR}")"
        if [[ "${CURRENT_TARGET}" != "${HOST_PROJECT_DIR}" ]]; then
            rm "${ALIAS_DIR}"
            ln -s "${HOST_PROJECT_DIR}" "${ALIAS_DIR}"
        fi
    elif [[ -e "${ALIAS_DIR}" ]]; then
        echo "warning: ${ALIAS_DIR} exists as a non-symlink; not touching it" >&2
    else
        ln -s "${HOST_PROJECT_DIR}" "${ALIAS_DIR}"
    fi
fi

exit 0
