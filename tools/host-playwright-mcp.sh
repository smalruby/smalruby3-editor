#!/usr/bin/env bash
#
# Start the Playwright MCP server ON THE HOST (macOS) and the reverse tunnel to the
# dev container (tools/devc-tunnel.mjs), in one terminal, so that Claude Code running inside the container
# can drive the real host Chrome headful.
#
# Run this on the HOST in iTerm2 (NOT inside the container), from the host-only clone
# (path/to/smalruby3-editor-host). Do not run it from the checkout shared with the
# container (.claude/rules/host-handoff.md). Start it only while you need it, and stop
# it with Ctrl-C (that stops both the server and the tunnel).
#
#   tools/host-playwright-mcp.sh                                   # server + tunnel
#   WORKSPACE=smalruby3-editor-<feature> tools/host-playwright-mcp.sh  # a worktree's workspace
#   tools/host-playwright-mcp.sh --no-tunnel                       # server only
#
#   # container: .devcontainer/post-create.sh registers it as playwright-host
#   # (local scope) every time the container is created; /mcp → Reconnect.
#   # By hand only if it is missing:
#   claude mcp add --scope local --transport http playwright-host http://localhost:8931/mcp
#
# The server listens on 127.0.0.1 only. The container reaches it through a reverse
# forward over `docker exec` (tools/devc-tunnel.mjs -R), so nothing on the host is opened
# to the container's network (the dev container sits on an internal network and cannot
# reach the host or the docker gateway). The tunnel runs no shell in the container, does
# not forward the SSH agent, and comes back by itself after the container is stopped or
# recreated.
# The server's output goes to ${TMPDIR:-/tmp}/host-playwright-mcp.log.
#
# Notes / gotchas:
#   --host 127.0.0.1   : bind to loopback only. The reverse forward connects from the
#                        host's own sshd side, so 0.0.0.0 is not needed (and would expose
#                        the browser to the LAN / the docker gateway).
#   --allowed-hosts    : MUST be one comma-separated arg WITH ports. Space-separated
#                        values silently keep only the last one. Host-header allowlist
#                        (NOT the bind address — that's --host).
#   --output-dir       : a host-only directory (emptied at start). Do NOT point it at the
#                        shared checkout: the container's root can plant a symlink there
#                        and make this host program write through it. Instead,
#                        tools/devc-push-files.mjs copies each new file into the
#                        container's /app/tmp/to-ai-files/playwright/ (same relative
#                        path) with a shell inside the container. The path the MCP
#                        reports is the host path; in the container, read the same
#                        file name under /app/tmp/to-ai-files/playwright/.
#                        Override the host directory with OUTPUT_DIR=...
#   --user-data-dir    : persistent profile so logins survive restarts. Do not stay
#                        logged in to your everyday Google account there: the container
#                        can drive this browser.
set -euo pipefail

TUNNEL=1
for arg in "$@"; do
  case "$arg" in
    --no-tunnel) TUNNEL=0 ;;
    -h|--help) sed -n '2,40p' "$0"; exit 0 ;;
    *) echo "unknown option: $arg (see --help)" >&2; exit 2 ;;
  esac
done

PORT="${PORT:-8931}"
# Pinned (supply-chain 3-day rule). Bump to a version published at least 3 days ago:
#   npm view @playwright/mcp time --json
PLAYWRIGHT_MCP_VERSION="${PLAYWRIGHT_MCP_VERSION:-0.0.86}"
WORKSPACE="${WORKSPACE:-smalruby3-editor}"
# Repo root = parent of this script's tools/ dir. Resolve so it works from any CWD.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTAINER_OUTPUT_DIR="/app/tmp/to-ai-files/playwright"
if [[ -z "${OUTPUT_DIR:-}" ]]; then
  OUTPUT_DIR="${TMPDIR:-/tmp}"
  OUTPUT_DIR="${OUTPUT_DIR%/}/host-playwright-mcp-output-${WORKSPACE}"
  # Host-only and ours: start empty so old files are not copied again.
  rm -rf "$OUTPUT_DIR"
fi
USER_DATA_DIR="${USER_DATA_DIR:-$HOME/.cache/smalruby-playwright-profile}"
LOG="${TMPDIR:-/tmp}"
LOG="${LOG%/}/host-playwright-mcp.log"

mkdir -p "$OUTPUT_DIR"

if [[ "$TUNNEL" == 0 ]]; then
  echo "Playwright MCP: http://127.0.0.1:${PORT}/mcp (output: $OUTPUT_DIR)" >&2
  exec npx "@playwright/mcp@${PLAYWRIGHT_MCP_VERSION}" \
    --host 127.0.0.1 \
    --port "$PORT" \
    --allowed-hosts "localhost:${PORT},localhost" \
    --browser chrome \
    --user-data-dir "$USER_DATA_DIR" \
    --output-dir "$OUTPUT_DIR"
fi

if curl -s -o /dev/null -m 2 "http://127.0.0.1:${PORT}/mcp"; then
  echo "something already listens on 127.0.0.1:${PORT}. Stop it first (lsof -nP -iTCP:${PORT})." >&2
  exit 1
fi

# Each background job gets its own process group, so Ctrl-C reaches only this script
# and the trap can stop a whole job (npx and its children) with kill -- -<pgid>.
set -m
MCP_PID=""
TUNNEL_PID=""
PUSH_PID=""
cleanup() {
  trap - INT TERM EXIT
  [[ -n "$PUSH_PID" ]] && kill -TERM -- "-$PUSH_PID" 2>/dev/null || true
  [[ -n "$TUNNEL_PID" ]] && kill -TERM -- "-$TUNNEL_PID" 2>/dev/null || true
  [[ -n "$MCP_PID" ]] && kill -TERM -- "-$MCP_PID" 2>/dev/null || true
  echo "stopped (Playwright MCP and tunnel)" >&2
}
trap 'cleanup; exit 130' INT TERM
trap cleanup EXIT

npx "@playwright/mcp@${PLAYWRIGHT_MCP_VERSION}" \
  --host 127.0.0.1 \
  --port "$PORT" \
  --allowed-hosts "localhost:${PORT},localhost" \
  --browser chrome \
  --user-data-dir "$USER_DATA_DIR" \
  --output-dir "$OUTPUT_DIR" \
  >"$LOG" 2>&1 </dev/null &
MCP_PID=$!
echo "Playwright MCP: starting on 127.0.0.1:${PORT} (log: $LOG, output: $OUTPUT_DIR)" >&2

# Wait until the server answers (the first npx run downloads the package).
for _ in $(seq 1 180); do
  if ! kill -0 "$MCP_PID" 2>/dev/null; then
    echo "Playwright MCP exited. Last lines of $LOG:" >&2
    tail -n 20 "$LOG" >&2
    exit 1
  fi
  curl -s -o /dev/null -m 2 "http://127.0.0.1:${PORT}/mcp" && break
  sleep 0.5
done
if ! curl -s -o /dev/null -m 2 "http://127.0.0.1:${PORT}/mcp"; then
  echo "Playwright MCP did not answer in 90 seconds. See $LOG" >&2
  exit 1
fi

cat >&2 <<EOF
Playwright MCP: ready (@playwright/mcp@${PLAYWRIGHT_MCP_VERSION}).
In the container: playwright-host is registered by post-create.sh (claude mcp list). /mcp → Reconnect.
  If it is missing: claude mcp add --scope local --transport http playwright-host http://localhost:${PORT}/mcp
Check from the container: curl -s -o /dev/null -w '%{http_code}' localhost:${PORT}/mcp   # 400 = connected
Files the MCP writes are copied to ${CONTAINER_OUTPUT_DIR}/ in the container.
Ctrl-C here stops the server, the tunnel and the copy.
EOF

# The workspace folder is the shared checkout next to this host clone (WS_DIR overrides it).
WS_DIR="${WS_DIR:-$(dirname "$REPO_ROOT")/${WORKSPACE}}"
WS_DIR="$(cd "$WS_DIR" && pwd -P)"
echo "tunnel: container 127.0.0.1:${PORT} -> host 127.0.0.1:${PORT} (dev container of ${WS_DIR})" >&2
# One docker exec stream; no ssh, no agent. It looks the container up again and reconnects
# by itself when the container is stopped or recreated.
node "$REPO_ROOT/tools/devc-tunnel.mjs" --workspace-folder "$WS_DIR" -R "$PORT" </dev/null &
TUNNEL_PID=$!
# Screenshots and snapshots: copy them into the container as they appear.
echo "files: ${OUTPUT_DIR} -> container ${CONTAINER_OUTPUT_DIR}" >&2
node "$REPO_ROOT/tools/devc-push-files.mjs" --workspace-folder "$WS_DIR" \
  --from "$OUTPUT_DIR" --to "$CONTAINER_OUTPUT_DIR" </dev/null &
PUSH_PID=$!
while kill -0 "$MCP_PID" 2>/dev/null; do
  if ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
    echo "tunnel: stopped (is port ${PORT} already used in the container?)" >&2
    exit 1
  fi
  if ! kill -0 "$PUSH_PID" 2>/dev/null; then
    echo "files: the copy into the container stopped (see the lines above)" >&2
    exit 1
  fi
  sleep 1
done

echo "Playwright MCP exited. Last lines of $LOG:" >&2
tail -n 20 "$LOG" >&2
exit 1
