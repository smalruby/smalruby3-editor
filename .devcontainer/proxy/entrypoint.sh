#!/bin/sh
# .devcontainer/proxy/entrypoint.sh — 名前で絞るプロキシ（squid）を起動する。
#
#   entrypoint.sh                 一覧を検査し、使い捨ての証明書を作って squid を前面で動かす
#   entrypoint.sh --check FILE…   一覧のファイルを検査するだけ（イメージのビルドとテストで使う）
#
# 一覧の形（共通の allowlist.txt も、個人の追加も同じ）:
#   1 行に 1 つの名前。'#' から行末まではコメント。名前は小文字の完全な名前だけ
#   （ワイルドカード・先頭の '.'・IP・ポート・URL は書けない）。同じ名前を 2 回書かない。
#
# 個人の追加は、ホストの控えをプロキシのコンテナにだけ read-only で渡す
# （既定の置き場 /etc/squid/local/allowlist.local。無ければ追加なし）。共有の checkout には置かない。
# 書き方の誤りがあれば、squid を起動せずに止まる（外へは出られないまま = 閉じる側に倒す）。
set -eu

COMMON_LIST="${PROXY_ALLOWLIST:-/etc/squid/allowlist.txt}"
LOCAL_LIST="${PROXY_LOCAL_ALLOWLIST:-/etc/squid/local/allowlist.local}"
RUN_DIR="${PROXY_RUN_DIR:-/run/squid}"

log() { echo "proxy-entrypoint: $*" >&2; }

# 小文字の英数字とハイフンのラベルを '.' でつないだ名前。ラベルは 2 つ以上で、最後のラベルは
# 英字で始まる（数字だけの最後のラベル = IP を弾く）。
NAME_RE='^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$'

# 一覧から名前だけを取り出す（コメント・空白・空行を除く）。
list_names() {
    sed -e 's/#.*$//' -e 's/[[:space:]]//g' -e '/^$/d' "$1"
}

# 一覧を検査する。誤りを標準エラーに出し、1 つでもあれば 1 を返す。
check_list() {
    file="$1"
    # ホストに控えが無いまま bind mount すると、Docker は空のディレクトリを作って渡す。
    # ファイルでなければ、分かる言葉で止める（閉じる側に倒す）。
    if [ ! -f "$file" ] || [ ! -r "$file" ]; then
        log "読めるファイルでない: ${file}（ディレクトリなら、ホストに控えのファイルが無いまま渡している）"
        return 1
    fi
    bad=0
    lineno=0
    # 1 行の中に名前が 2 つ（空白で区切る）あるのも誤り。
    while IFS= read -r line || [ -n "$line" ]; do
        lineno=$((lineno + 1))
        body=$(printf '%s' "$line" | sed -e 's/#.*$//' -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')
        [ -n "$body" ] || continue
        case "$body" in
            *[[:space:]]*)
                log "$file:$lineno: 1 行に 1 つの名前にする: $body"
                bad=1
                continue
                ;;
            *'*'*)
                log "$file:$lineno: ワイルドカードは書けない（名前をそのまま書く）: $body"
                bad=1
                continue
                ;;
            .*)
                log "$file:$lineno: 先頭の '.'（サブドメインすべて）は書けない: $body"
                bad=1
                continue
                ;;
        esac
        if ! printf '%s\n' "$body" | grep -Eq "$NAME_RE"; then
            log "$file:$lineno: 名前の形でない（小文字の完全な名前だけ。IP・ポート・URL は不可）: $body"
            bad=1
        fi
    done < "$file"
    dups=$(list_names "$file" | sort | uniq -d)
    if [ -n "$dups" ]; then
        for d in $dups; do log "$file: 同じ名前が 2 回以上ある: $d"; done
        bad=1
    fi
    return "$bad"
}

if [ "${1:-}" = "--check" ]; then
    shift
    [ "$#" -gt 0 ] || { log "使い方: entrypoint.sh --check FILE..."; exit 2; }
    rc=0
    for f in "$@"; do check_list "$f" || rc=1; done
    exit "$rc"
fi

check_list "$COMMON_LIST" || { log "共通の一覧に誤りがあるので起動しない"; exit 1; }

mkdir -p "$RUN_DIR"
LOCAL_OUT="$RUN_DIR/allowlist.local.txt"
if [ -e "$LOCAL_LIST" ]; then
    check_list "$LOCAL_LIST" || { log "個人の追加（${LOCAL_LIST}）に誤りがあるので起動しない"; exit 1; }
    list_names "$LOCAL_LIST" > "$LOCAL_OUT"
    log "個人の追加: $(wc -l < "$LOCAL_OUT") 件（${LOCAL_LIST}）"
else
    : > "$LOCAL_OUT"
    log "個人の追加: なし"
fi
log "共通の一覧: $(list_names "$COMMON_LIST" | wc -l) 件"

# ssl-bump のポートに要る証明書。peek と splice だけで復号しないので、クライアントには見せない。
# 起動のたびに tmpfs に作り、イメージには鍵を入れない。
CERT="$RUN_DIR/unused-bump-cert.pem"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 \
    -subj "/CN=smalruby-devcontainer-proxy (never used to sign)" \
    -keyout "$CERT" -out "$CERT.crt" >/dev/null 2>&1
cat "$CERT.crt" >> "$CERT"
rm -f "$CERT.crt"
chmod 600 "$CERT"

squid -k parse -f /etc/squid/squid.conf >/dev/null 2>&1 \
    || { squid -k parse -f /etc/squid/squid.conf; log "squid.conf を読めないので起動しない"; exit 1; }

# アクセスのログは FIFO を通して、このプロセスの標準出力（コンテナのログ）に流す。
# root でない squid は /dev/stdout を開き直せないため（squid.conf の「ログ」）。
FIFO="$RUN_DIR/access.log.fifo"
rm -f "$FIFO"
mkfifo -m 600 "$FIFO"
# squid がログを開き直す（squid -k reconfigure など）と cat は EOF で終わる。読み手が居ないと
# squid の open が止まるので、cat が正常に終わったら読み直す（FIFO が消えたなどで失敗したら抜ける）。
while cat "$FIFO"; do :; done &

log "squid を起動する（CONNECT 443・名前の完全一致・SNI の一致）"
exec squid -N -d 1 -f /etc/squid/squid.conf
