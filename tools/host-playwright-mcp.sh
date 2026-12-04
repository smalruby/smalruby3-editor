#!/usr/bin/env bash
#
# Start the Playwright MCP server ON THE HOST (macOS) so that Claude Code running
# inside the devpod container can drive the real host Chrome headful.
#
# Run this on the HOST in iTerm2 (NOT inside the container), from the host-only clone
# (path/to/smalruby3-editor-host). Do not run it from the checkout shared with the
# container (.claude/rules/host-handoff.md).
#
# The server listens on 127.0.0.1 only. The container reaches it through an SSH
# reverse forward, so nothing on the host is opened to the container's network
# (the docker gateway is not in the firewall allowlist):
#
#   # host: enter the container with the tunnel (keep this session open while you use it)
#   env -u SSH_AUTH_SOCK devpod ssh smalruby3-editor --agent-forwarding=false -R 8931:localhost:8931
#
#   # container: point the local MCP scope at it once, then /mcp → Reconnect
#   claude mcp add --scope local --transport http playwright http://localhost:8931/mcp
#
# Notes / gotchas:
#   --host 127.0.0.1   : bind to loopback only. The reverse forward connects from the
#                        host's own sshd side, so 0.0.0.0 is not needed (and would expose
#                        the browser to the LAN / the docker gateway).
#   --allowed-hosts    : MUST be one comma-separated arg WITH ports. Space-separated
#                        values silently keep only the last one. Host-header allowlist
#                        (NOT the bind address — that's --host).
#   --output-dir       : must be the shared checkout's tmp/ so screenshots land in
#                        /app/tmp/ inside the container. By default, when this script
#                        lives in "<name>-host", it uses the sibling "<name>/tmp".
#                        Override with OUTPUT_DIR=...
#   --user-data-dir    : persistent profile so logins survive restarts. Do not stay
#                        logged in to your everyday Google account there: the container
#                        can drive this browser.
set -euo pipefail

PORT="${PORT:-8931}"
# Repo root = parent of this script's tools/ dir. Resolve so it works from any CWD.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -z "${OUTPUT_DIR:-}" ]]; then
  if [[ "$REPO_ROOT" == *-host && -d "${REPO_ROOT%-host}" ]]; then
    OUTPUT_DIR="${REPO_ROOT%-host}/tmp"
  else
    OUTPUT_DIR="$REPO_ROOT/tmp"
  fi
fi
USER_DATA_DIR="${USER_DATA_DIR:-$HOME/.cache/smalruby-playwright-profile}"

mkdir -p "$OUTPUT_DIR"
echo "Playwright MCP: http://127.0.0.1:${PORT}/mcp (output: $OUTPUT_DIR)" >&2

exec npx @playwright/mcp@latest \
  --host 127.0.0.1 \
  --port "$PORT" \
  --allowed-hosts "localhost:${PORT},localhost" \
  --browser chrome \
  --user-data-dir "$USER_DATA_DIR" \
  --output-dir "$OUTPUT_DIR"
