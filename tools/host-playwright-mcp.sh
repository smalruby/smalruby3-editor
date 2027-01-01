#!/usr/bin/env bash
#
# Start a headful Playwright MCP server ON THE HOST (macOS), for the Claude of the host only.
#
# The dev container never uses the Chrome of the host: the container is assumed to be hostile,
# and that browser may hold a human's logins. There is no tunnel to it. When a check in the
# container needs a headful browser (sound, a real login), hand it to the host Claude with an
# instruction file (.claude/rules/host-handoff.md).
#
# Run it from the host-only clone, only while you need it, and stop it with Ctrl-C.
#
#   tools/host-playwright-mcp.sh
#   claude mcp add --scope local --transport http playwright-headful http://127.0.0.1:8931/mcp   # once, in the host clone
#
# Notes / gotchas:
#   --host 127.0.0.1   : bind to loopback only (0.0.0.0 would expose the browser to the LAN).
#   --allowed-hosts    : MUST be one comma-separated arg WITH ports. Space-separated
#                        values silently keep only the last one. Host-header allowlist
#                        (NOT the bind address — that's --host).
#   --isolated         : the profile lives in memory only, so no login is left behind after
#                        the server stops. Borrowing a human's login needs their approval
#                        every time.
set -euo pipefail

case "${1:-}" in
  "") ;;
  -h|--help) sed -n '2,23p' "$0"; exit 0 ;;
  *) echo "unknown option: $1 (see --help)" >&2; exit 2 ;;
esac

PORT="${PORT:-8931}"
# Pinned (supply-chain 3-day rule). Bump to a version published at least 3 days ago:
#   npm view @playwright/mcp time --json
PLAYWRIGHT_MCP_VERSION="${PLAYWRIGHT_MCP_VERSION:-0.0.86}"
OUTPUT_DIR="${OUTPUT_DIR:-${TMPDIR:-/tmp}/host-playwright-mcp-output}"
mkdir -p "$OUTPUT_DIR"

echo "Playwright MCP: http://127.0.0.1:${PORT}/mcp (output: $OUTPUT_DIR). Ctrl-C to stop." >&2
exec npx "@playwright/mcp@${PLAYWRIGHT_MCP_VERSION}" \
  --host 127.0.0.1 \
  --port "$PORT" \
  --allowed-hosts "localhost:${PORT},127.0.0.1:${PORT}" \
  --browser chrome \
  --isolated \
  --output-dir "$OUTPUT_DIR"
