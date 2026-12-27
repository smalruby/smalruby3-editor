FROM node:24-bookworm-slim AS base
LABEL maintainer="Kouji Takao"

ENV LANG=C.UTF-8
ENV DEBIAN_FRONTEND=noninteractive

RUN \
  set -eux \
  && apt update \
  && apt install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    git \
    curl \
    chromium \
    chromium-driver \
    libgl1-mesa-dri \
    libglapi-mesa \
    libosmesa6 \
    fontconfig fonts-ipafont-gothic fonts-noto-cjk fonts-thai-tlwg fonts-kacst fonts-freefont-ttf libxss1

# Refuse to build on a stale base image. The eMudhra intermediate CA keys leaked
# (2026-10); Debian 12 drops the affected roots in ca-certificates 20250419~deb12u2.
# The check is tied to Debian 12, so a base image on another release fails here
# until this line is updated for it.
RUN grep -q '^12\.' /etc/debian_version \
  && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' ca-certificates)" ge 20250419~deb12u2 \
  || { echo "Debian $(cat /etc/debian_version) / ca-certificates $(dpkg-query -W -f='${Version}' ca-certificates): rebuild with --pull, or update this check for the new base" >&2; exit 1; }
# Node.js 24.22.1 is the security release that updates the bundled root store for the
# eMudhra compromise. Any other major fails so the check is revisited when the base moves.
RUN node -e "const [a, b, c] = process.versions.node.split('.').map(Number); \
  if (a !== 24 || b < 22 || (b === 22 && c < 1)) { console.error('Node.js ' + process.version + ' is not 24.22.1+ (rebuild with --pull)'); process.exit(1); }"

# Development convenience tools (separate layer to avoid busting app build cache)
#
# iptables / dnsutils (dig) are used by .devcontainer/verify-egress.sh, which the host runs
# inside the dev container after start to make sure `iptables -F` is refused (no NET_ADMIN)
# and that names cannot be resolved outside the proxy. The egress rules themselves live in
# the proxy container (.devcontainer/proxy/), not in this image.
RUN \
  set -eux \
  && apt install -y --no-install-recommends \
    dnsutils \
    iptables \
    iputils-ping \
    jq \
    less \
    lsof \
    lv \
    netcat-openbsd \
    openssh-client \
    procps \
    python3 \
    tmux \
    vim

# AWS CLI v2 — needed to deploy the CDK infra projects (infra/*) from inside
# the container. CDK itself comes from each project's npm devDependencies, but
# the aws CLI is not an npm package so it is installed here for reproducibility.
RUN \
  set -eux \
  && apt install -y --no-install-recommends unzip \
  && curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-$(uname -m).zip" -o /tmp/awscliv2.zip \
  && unzip -q /tmp/awscliv2.zip -d /tmp \
  && /tmp/aws/install \
  && rm -rf /tmp/aws /tmp/awscliv2.zip \
  && aws --version

# herdr — the terminal the autopilot daemon and its workers run in (tools/autopilot).
# It shows whether a claude worker is working or stopped at a prompt, which tmux cannot.
# Pinned to a release with a checked sha256 per architecture (supply-chain rule: the
# release must be 3+ days old). To update, take the digests from the GitHub release.
ARG HERDR_VERSION=0.9.5
RUN \
  set -eux \
  && arch="$(uname -m)" \
  && case "$arch" in \
       x86_64) sha=14d9e8bc8b4a9e0118d77c32266f76d461f09b40342eb23752960bd89f59929d ;; \
       aarch64) sha=17d7536f2da50859523680ef279dffcac8e4a235f4e46fe8da6c2ec44141897c ;; \
       *) echo "herdr: unsupported architecture $arch" >&2; exit 1 ;; \
     esac \
  && curl -fsSL "https://github.com/herdrdev/herdr/releases/download/v${HERDR_VERSION}/herdr-linux-${arch}" -o /usr/local/bin/herdr \
  && echo "${sha}  /usr/local/bin/herdr" | sha256sum -c - \
  && chmod +x /usr/local/bin/herdr \
  && herdr --version

# Install Playwright and its dependencies
RUN npx playwright install chromium --with-deps

# Draw Japanese with Japanese glyphs (Noto Sans CJK JP) in the headless browsers. Playwright's
# --with-deps installs WenQuanYi Zen Hei, which fontconfig prefers for CJK text and which has
# Chinese glyph shapes, so it is rejected here. The file is numbered after 49-sansserif.conf;
# an earlier number has no effect. It is written with printf because the base stage must not
# COPY repository files (see the end of this file). The last lines fail the build when the
# Japanese font is not the one chosen.
RUN \
  set -eux \
  && printf '%s\n' \
    '<?xml version="1.0"?>' \
    '<!DOCTYPE fontconfig SYSTEM "fonts.dtd">' \
    '<fontconfig>' \
    '  <match target="pattern"><test name="family"><string>sans-serif</string></test><edit name="family" mode="prepend" binding="strong"><string>Noto Sans CJK JP</string></edit></match>' \
    '  <match target="pattern"><test name="family"><string>serif</string></test><edit name="family" mode="prepend" binding="strong"><string>Noto Serif CJK JP</string></edit></match>' \
    '  <match target="pattern"><test name="family"><string>monospace</string></test><edit name="family" mode="append" binding="strong"><string>Noto Sans Mono CJK JP</string></edit></match>' \
    '  <selectfont><rejectfont><glob>/usr/share/fonts/truetype/wqy/*</glob></rejectfont></selectfont>' \
    '</fontconfig>' \
    > /etc/fonts/conf.d/52-smalruby-ja.conf \
  && fc-cache -f \
  && fc-match sans-serif | grep -F 'Noto Sans CJK JP' \
  && fc-match serif | grep -F 'Noto Serif CJK JP' \
  && test -z "$(fc-list | grep -i wqy)"

# Link chromium to google-chrome just in case
RUN ln -s /usr/bin/chromium /usr/bin/google-chrome

ENV NODE_OPTIONS="--max-old-space-size=4000"

EXPOSE 8601

# The devcontainer (.devcontainer/compose.yml) stops at the `base` stage: it overrides the
# entrypoint, and some launchers build the features-extended image with a context that is not the
# repository root, so a COPY of a repository file would fail there ("/entrypoint.sh": not found).
# docker-compose.yml (docker compose run app) builds the last stage, as before.
FROM base AS app
COPY entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh
ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["npm", "start"]
