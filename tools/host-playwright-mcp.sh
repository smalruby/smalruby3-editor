#!/usr/bin/env bash
#
# Start the Playwright MCP server ON THE HOST (macOS) and the SSH reverse tunnel to the
# devpod container, in one terminal, so that Claude Code running inside the container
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
# The server listens on 127.0.0.1 only. The container reaches it through an SSH
# reverse forward (`devpod ssh -R`), so nothing on the host is opened to the
# container's network (the dev container sits on an internal network and cannot reach
# the host or the docker gateway). The tunnel session runs no shell and no devpod
# services, does not forward the SSH agent, and is re-opened every 5 seconds while it
# is down (devpod stop/up, sleep).
# The server's output goes to ${TMPDIR:-/tmp}/host-playwright-mcp.log.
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
if [[ -z "${OUTPUT_DIR:-}" ]]; then
  if [[ "$REPO_ROOT" == *-host && -d "${REPO_ROOT%-host}" ]]; then
    OUTPUT_DIR="${REPO_ROOT%-host}/tmp"
  else
    OUTPUT_DIR="$REPO_ROOT/tmp"
  fi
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
cleanup() {
  trap - INT TERM EXIT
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
Ctrl-C here stops both the server and the tunnel.
EOF

while kill -0 "$MCP_PID" 2>/dev/null; do
  echo "tunnel: opening to ${WORKSPACE} (-R ${PORT}:localhost:${PORT}). It is up when devpod prints its \"Reverse forwarding\" line." >&2
  env -u SSH_AUTH_SOCK devpod ssh "$WORKSPACE" \
    --agent-forwarding=false \
    --start-services=false \
    -R "${PORT}:localhost:${PORT}" \
    --command 'exec sleep infinity' </dev/null &
  TUNNEL_PID=$!
  wait "$TUNNEL_PID" || true
  TUNNEL_PID=""
  kill -0 "$MCP_PID" 2>/dev/null || break
  echo "tunnel: closed. Re-opening in 5 seconds (Ctrl-C to stop)." >&2
  sleep 5
done

echo "Playwright MCP exited. Last lines of $LOG:" >&2
tail -n 20 "$LOG" >&2
exit 1
