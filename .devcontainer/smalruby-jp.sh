#!/usr/bin/env bash
# .devcontainer/smalruby-jp.sh
#
# smalruby.jp のソース (公開の smalruby/smalruby.github.com) を、ホストの clone から
# /smalruby.jp にマウントしたときに、コンテナの中で扱えるようにする (post-create.sh から呼ぶ)。
# マウントしていなければ何もしない。
#
# - git: ホストの持ち主のファイルなので、root の git が「dubious ownership」で止まる。
#   システムの設定 (/etc/gitconfig) の safe.directory に足す (~/.gitconfig はホストの read-only のマウント)。
# - Claude Code: /app で起動した Claude から /smalruby.jp を読み書きできるよう、
#   ~/.claude/settings.json の permissions.additionalDirectories に足す (毎回 --add-dir を付けなくてよい)。
#
# 公開リポジトリなので、コンテナ (autopilot の worker を含む) に入れてよい。
# private の education とは違う (.claude/rules/education-content.md)。
#
# テスト用に、場所は環境変数で替えられる (scripts/devcontainer-smalruby-jp.test.mjs)。

set -euo pipefail

SMALRUBY_JP_DIR="${SMALRUBY_JP_DIR:-/smalruby.jp}"
CLAUDE_SETTINGS="${CLAUDE_SETTINGS:-${HOME}/.claude/settings.json}"

if [[ ! -d "${SMALRUBY_JP_DIR}" ]]; then
    echo "smalruby-jp: ${SMALRUBY_JP_DIR} is not mounted, skipped"
    exit 0
fi

# 一覧を先に受けてから探す (pipefail の下で grep -q が先に終わると、git が SIGPIPE で落ちて二重に足すため)。
safe_dirs="$(git config --system --get-all safe.directory 2>/dev/null || true)"
if ! grep -qxF "${SMALRUBY_JP_DIR}" <<< "${safe_dirs}"; then
    git config --system --add safe.directory "${SMALRUBY_JP_DIR}"
    echo "smalruby-jp: git safe.directory += ${SMALRUBY_JP_DIR}"
fi

mkdir -p "$(dirname "${CLAUDE_SETTINGS}")"
node - "${CLAUDE_SETTINGS}" "${SMALRUBY_JP_DIR}" <<'EOF'
const fs = require('fs');
const [file, dir] = process.argv.slice(2);
const settings = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
settings.permissions = settings.permissions || {};
const dirs = settings.permissions.additionalDirectories || [];
if (!dirs.includes(dir)) {
    settings.permissions.additionalDirectories = [...dirs, dir];
    fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
    console.log(`smalruby-jp: ${file} permissions.additionalDirectories += ${dir}`);
}
EOF
