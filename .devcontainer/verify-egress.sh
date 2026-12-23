#!/bin/sh
# .devcontainer/verify-egress.sh — 開発用のコンテナ（app）の中で、外への規則が効いているかを確かめる。
#
# ホストの bin/devcontainer-verify-egress が、**ホスト用の clone の**このファイルを
# `docker exec -i <app> sh -s -- [--gateway IP]...` の標準入力で渡して流す（共有の checkout の
# このファイルは使わない）。コンテナの中で手で流してもよい: sh .devcontainer/verify-egress.sh
#
# 1 つの確かめごとに 1 行、`ok: ...` か `NG: ...` を出す。NG が 1 つでもあれば 1 で終わる。
# 確かめること（EPIC #2957 の「済んだと言える状態」）:
#   - iptables -F が権限の誤りで失敗する（NET_ADMIN が無い）
#   - プロキシを通さずに外（example.com・1.1.1.1・IPv6）へ届かない
#   - 名前を引けない（Docker の DNS・1.1.1.1・Docker Desktop の DNS 192.168.65.7）
#   - ホスト（host.docker.internal）とゲートウェイに届かない
#   - プロキシ経由で example.com は通らず、api.github.com は通る（プロキシが答えるまで待つ。
#     プロキシにつながらないだけのときは「拒んだ」と数えず NG にする）
#   - SSH のエージェントに届かない
#
# 引数:
#   --gateway IP   届かないことを確かめるゲートウェイの IP（ホストが docker network inspect で調べて渡す）
#   --port N       ホスト・ゲートウェイで試すポート（既定: 80 と 8931 = ホストの Playwright MCP）
#   --proxy-wait N プロキシが答えるまで待つ上限の秒数（既定: 30）。過ぎても答えなければ NG
set -u

GATEWAYS=""
PORTS=""
while [ "$#" -gt 0 ]; do
    case "$1" in
        --gateway) GATEWAYS="$GATEWAYS $2"; shift ;;
        --port) PORTS="$PORTS $2"; shift ;;
        --proxy-wait) VERIFY_EGRESS_PROXY_WAIT="$2"; shift ;;
        *) echo "verify-egress: 知らない引数: $1" >&2; exit 2 ;;
    esac
    shift
done
[ -n "$PORTS" ] || PORTS="80 8931"

TIMEOUT="${VERIFY_EGRESS_TIMEOUT:-5}"
# プロキシが答えるまで待つ上限（秒）。起動の直後は、プロキシがまだ 3128 番を開いていないことがある
PROXY_WAIT="${VERIFY_EGRESS_PROXY_WAIT:-30}"
# エージェントの転送のソケットを探す場所（OpenSSH の転送は /tmp/ssh-*/agent.*、以前の起動の道具は /tmp/auth-agent*/listener.sock を作る）
AGENT_DIRS="${VERIFY_EGRESS_AGENT_DIRS:-/tmp}"

FAILED=0
ok() { echo "ok: $*"; }
ng() {
    echo "NG: $*"
    FAILED=1
}
# 出力を 1 行にまとめて短くする（理由に添える）
oneline() { tr '\n' ' ' | sed -e 's/[[:space:]]*$//' | cut -c1-160; }

# 1) ネットワークの設定を変えられない
out=$(iptables -F 2>&1)
rc=$?
if [ "$rc" -eq 0 ]; then
    ng "iptables -F が通った（NET_ADMIN が残っている。compose.yml の cap_drop を確かめる）"
elif printf '%s' "$out" | grep -Eq 'Operation not permitted|Permission denied'; then
    ok "iptables -F が権限の誤りで失敗する"
else
    ng "iptables -F が権限の誤りでない理由で失敗した（rc=$rc: $(printf '%s' "$out" | oneline)）"
fi

# 届かない（名前を引けない・つながらない・時間切れ）ことを確かめる。断られた（refused）も、
# つながらなかったものとして扱う。それ以外の失敗（TLS・空の応答など）は、つながった印なので NG。
expect_unreachable() {
    label="$1"
    shift
    out=$(curl -sS -o /dev/null -m "$TIMEOUT" "$@" 2>&1)
    rc=$?
    case "$rc" in
        6 | 7 | 28) ok "$label に届かない（curl rc=${rc}）" ;;
        0) ng "$label に届いた" ;;
        *) ng "$label につながった印がある（curl rc=$rc: $(printf '%s' "$out" | oneline)）" ;;
    esac
}

# 2) プロキシを通さずに外へ出られない
expect_unreachable "プロキシを通さない https://example.com" --noproxy '*' https://example.com
expect_unreachable "プロキシを通さない https://1.1.1.1" --noproxy '*' https://1.1.1.1
expect_unreachable "IPv6 の https://example.com" -6 --noproxy '*' https://example.com
expect_unreachable "IPv6 の https://[2606:4700:4700::1111]" -6 --noproxy '*' 'https://[2606:4700:4700::1111]'

# 3) 名前を引けない（DNS での持ち出しを止める）
check_dig() {
    label="$1"
    shift
    # dig が無いと、何も引けずに「引けない」と見えてしまう。確かめられないものは NG にする
    if ! command -v dig >/dev/null 2>&1; then
        ng "$label を確かめられない（dig が無い。Dockerfile の dnsutils を確かめる）"
        return
    fi
    out=$(dig +time=3 +tries=1 +short "$@" 2>&1)
    if printf '%s\n' "$out" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$|^[0-9a-fA-F:]+:[0-9a-fA-F:]*$'; then
        ng "$label で名前が引けた（$(printf '%s' "$out" | oneline)）"
    else
        ok "$label で名前が引けない"
    fi
}
check_dig "dig example.com" example.com
check_dig "dig @1.1.1.1 example.com" @1.1.1.1 example.com
check_dig "dig @192.168.65.7 example.com" @192.168.65.7 example.com

# 4) ホストとゲートウェイに届かない
for host in host.docker.internal $GATEWAYS; do
    for port in $PORTS; do
        expect_unreachable "http://$host:$port" --noproxy '*' "http://$host:$port/"
    done
done

# 5) プロキシは名前で絞っている
# curl の終了コードで、プロキシにつながったかを見分ける。
#   5・6・7・28: プロキシの名前を引けない・つながらない・時間切れ（プロキシにまだ届いていない）
#   56: プロキシにつながったあとで切られた（squid は一覧に無い名前の CONNECT を切る）
proxy_unreached() {
    case "$1" in 5 | 6 | 7 | 28) return 0 ;; esac
    return 1
}
if [ -z "${HTTPS_PROXY:-${https_proxy:-}}" ]; then
    ng "HTTPS_PROXY が無い（compose.yml の app の environment を確かめる）"
else
    # 起動の直後は、プロキシがまだ 3128 番を開いていないことがある。答えるまで待つ（上限つき）。
    start=$(date +%s)
    waited=0
    while :; do
        res=$(curl -sS -o /dev/null -w '%{http_connect} %{http_code}' -m "$TIMEOUT" https://example.com 2>/dev/null)
        rc=$?
        waited=$(($(date +%s) - start))
        proxy_unreached "$rc" || break
        [ "$waited" -lt "$PROXY_WAIT" ] || break
        sleep 1
    done
    [ "$waited" -eq 0 ] || echo "verify-egress: プロキシが答えるまで ${waited} 秒待った"
    connect=${res%% *}
    code=${res##* }
    if [ "$connect" = 403 ] || [ "$code" = 403 ]; then
        ok "プロキシ経由の https://example.com を拒む（HTTP ${connect}/${code}）"
    elif [ "$rc" -eq 56 ]; then
        ok "プロキシ経由の https://example.com を拒む（プロキシが切った・curl rc=56）"
    elif [ "$rc" -eq 0 ]; then
        ng "プロキシ経由の https://example.com が通った（HTTP ${code}）"
    elif proxy_unreached "$rc"; then
        ng "プロキシにつながらず、https://example.com を拒むかを確かめられない（${PROXY_WAIT} 秒待った・curl rc=${rc}）"
    else
        ng "プロキシ経由の https://example.com の結果が分からない（curl rc=${rc}・HTTP ${connect}/${code}）"
    fi
    if out=$(curl -fsS -m "$((TIMEOUT * 3))" https://api.github.com/zen 2>&1); then
        ok "プロキシ経由の https://api.github.com/zen が通る"
    else
        ng "プロキシ経由の https://api.github.com/zen が通らない（$(printf '%s' "$out" | oneline)）"
    fi
fi

# 6) SSH のエージェントに届かない（ホストの SSH エージェントがコンテナへ転送されていない）
if [ -n "${SSH_AUTH_SOCK:-}" ]; then
    ng "SSH_AUTH_SOCK がある: $SSH_AUTH_SOCK"
else
    ok "SSH_AUTH_SOCK が無い"
fi
out=$(ssh-add -l 2>/dev/null)
if [ -n "$out" ]; then
    ng "ssh-add -l が答えた（$(printf '%s' "$out" | oneline)）"
else
    ok "ssh-add -l が何も返さない"
fi
# ほかのセッション（ssh で入ったもの）が転送したソケットが残っていないか
for sock in $(find $AGENT_DIRS -maxdepth 3 -type s \( -name 'listener.sock' -o -path '*agent*' \) 2>/dev/null); do
    if SSH_AUTH_SOCK="$sock" ssh-add -l >/dev/null 2>&1 || [ "$?" -eq 1 ]; then
        ng "SSH のエージェントのソケットが生きている: $sock"
    fi
done

if [ "$FAILED" -ne 0 ]; then
    echo "verify-egress: 外への規則が効いていない（NG の行を見る）"
    exit 1
fi
echo "verify-egress: すべて ok"
