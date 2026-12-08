# .devcontainer/proxy/Dockerfile — 名前で絞る外向きのプロキシ（squid）のイメージ
#
# 共通の許可の一覧（allowlist.txt）と設定（squid.conf）はイメージに焼き込む。開発用のコンテナからは
# 書きかえられない。個人の追加はホストの控えを /etc/squid/local/allowlist.local に read-only で渡す。
#
# compose では次の形で動かす（compose のファイルは EPIC #2957 の 2 番目）:
#   user: proxy（イメージの既定）・cap_drop: [ALL]・read_only: true・security_opt: [no-new-privileges:true]
#   tmpfs: /run/squid（pid・使い捨ての証明書・個人の追加の検査済みの写し）
# 待ち受けは 3128（root でなくても開けるポート）。管理の口は開けない。
FROM debian:bookworm-slim

# squid-openssl: ssl_bump（peek・splice）に OpenSSL が要る。openssl: 使い捨ての証明書を作る。
RUN apt-get update \
    && apt-get install -y --no-install-recommends squid-openssl openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && rm -f /etc/squid/conf.d/*.conf \
    && install -d -o proxy -g proxy -m 0750 /run/squid \
    && install -d -m 0755 /etc/squid/local

COPY squid.conf /etc/squid/squid.conf
COPY allowlist.txt /etc/squid/allowlist.txt
COPY --chmod=0755 entrypoint.sh /usr/local/bin/entrypoint.sh
COPY --chmod=0755 sni-match.sh /usr/local/bin/sni-match.sh

# 一覧に誤りがあれば、イメージを作らない。
RUN /usr/local/bin/entrypoint.sh --check /etc/squid/allowlist.txt

USER proxy
EXPOSE 3128
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
