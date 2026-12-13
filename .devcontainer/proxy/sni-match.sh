#!/bin/sh
# .devcontainer/proxy/sni-match.sh — squid の外部 ACL のヘルパー。
#
# 1 行に「CONNECT の名前（%>rd） SNI（%ssl::>sni） [%DATA]」を受け取り、2 つが同じ名前なら OK、
# 違う・どちらかが無い（'-'）なら ERR を返す。大文字・小文字と末尾の '.' は無視する。
# squid.conf の ssl_bump で、OK のときだけ splice（復号せずに通す）し、ほかは terminate する。
# 許可の一覧に載った名前で CONNECT し、SNI だけ別の名前にして、同じ CDN の別の宛先へ
# 抜ける（ドメインフロンティング）のを止めるため。
while IFS= read -r line; do
    set -f
    # shellcheck disable=SC2086
    set -- $line
    set +f
    host=$(printf '%s' "${1:--}" | tr 'A-Z' 'a-z')
    sni=$(printf '%s' "${2:--}" | tr 'A-Z' 'a-z')
    host="${host%.}"
    sni="${sni%.}"
    if [ "$host" != "-" ] && [ -n "$host" ] && [ "$host" = "$sni" ]; then
        echo OK
    else
        echo ERR
    fi
done
