#!/usr/bin/env bash
# .devcontainer/initialize.sh
#
# Runs on the host before the devcontainer starts (devcontainer.json の
# initializeCommand から呼ばれる)。ホストのファイルは書きかえない。役割:
#
#   GH_TOKEN が export されていなければ案内を出す
#   (コンテナには公開リポジトリを読むだけの PAT を渡す。ホスト用の clone の
#   bin/devc が ~/.config/smalruby-gh/container-token から渡す)

set -euo pipefail

if [[ -z "${GH_TOKEN:-}" ]]; then
    cat <<'MSG' >&2
warning: GH_TOKEN is not set in the host shell.
Start the devcontainer from the host-only clone with bin/devc up.
It passes a read-only token for public repositories
(~/.config/smalruby-gh/container-token). Do not pass `gh auth token`.
MSG
# `gh auth token` returns GH_TOKEN itself while it is set, so compare with the stored
# login (GH_TOKEN / GITHUB_TOKEN unset). Otherwise the warning would always fire.
elif command -v gh >/dev/null 2>&1 \
    && [[ "${GH_TOKEN}" == "$(env -u GH_TOKEN -u GITHUB_TOKEN gh auth token 2>/dev/null || true)" ]]; then
    echo "warning: GH_TOKEN is your everyday gh token. Pass the read-only container token instead." >&2
fi

exit 0
