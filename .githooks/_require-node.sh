# Sourced by the hooks in .githooks/. Stop the commit when node is missing: the checks are required.
if ! command -v node >/dev/null 2>&1; then
    echo "error: the git hooks of this repository need node, but node is not on PATH." >&2
    echo "  Install Node.js 22.x (https://nodejs.org/, or nvm / your package manager) and commit again." >&2
    echo "  コミット前の検査には node が要ります。Node.js 22.x を入れてから、もう一度コミットしてください。" >&2
    exit 1
fi
