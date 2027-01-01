// node --test scripts/devcontainer-proxy-config.test.mjs
// devcontainer の外向きのプロキシ（.devcontainer/proxy/）の許可の一覧と設定を検査する。
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROXY = path.join(ROOT, '.devcontainer', 'proxy');
const ALLOWLIST = path.join(PROXY, 'allowlist.txt');
const ENTRYPOINT = path.join(PROXY, 'entrypoint.sh');
const SNI_MATCH = path.join(PROXY, 'sni-match.sh');

const read = file => readFileSync(file, 'utf8');
const listNames = text =>
    text
        .split('\n')
        .map(line => line.replace(/#.*$/, '').trim())
        .filter(Boolean);

const NAME = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;

const checkFile = content => {
    const dir = mkdtempSync(path.join(tmpdir(), 'proxy-allowlist-'));
    try {
        const file = path.join(dir, 'allowlist');
        writeFileSync(file, content);
        return spawnSync('sh', [ENTRYPOINT, '--check', file], {encoding: 'utf8'});
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
};

test('the common allowlist has only exact, lowercase, unique names', () => {
    const names = listNames(read(ALLOWLIST));
    assert.ok(names.length > 0);
    for (const name of names) {
        assert.match(name, NAME, `not an exact name: ${name}`);
        assert.ok(!name.includes('*'), `wildcard: ${name}`);
    }
    const dups = names.filter((n, i) => names.indexOf(n) !== i);
    assert.deepEqual(dups, []);
});

test('the common allowlist passes the same check the image and the container run', () => {
    const r = spawnSync('sh', [ENTRYPOINT, '--check', ALLOWLIST], {encoding: 'utf8'});
    assert.equal(r.status, 0, r.stderr);
});

test('the common allowlist keeps the destinations the old in-container firewall allowed by name', () => {
    const names = new Set(listNames(read(ALLOWLIST)));
    // 以前の init-firewall.sh の EXTRA_HOSTS。プロキシへ移ったときに黙って塞がらないよう、名前で残す
    for (const host of [
        'api.anthropic.com',
        'claude.ai',
        'sentry.io',
        'registry.npmjs.org',
        'objects.githubusercontent.com',
        'codeload.github.com',
        'nodejs.org',
        'deb.debian.org',
        'security.debian.org',
        'cdn.jsdelivr.net',
        'accounts.google.com',
        'apis.google.com',
    ]) {
        assert.ok(names.has(host), `missing from allowlist.txt: ${host}`);
    }
});

test('the in-container iptables firewall is gone (the rules live in the proxy outside the container)', () => {
    assert.equal(existsSync(path.join(ROOT, '.devcontainer', 'init-firewall.sh')), false);
    for (const file of [
        '.devcontainer/devcontainer.json.example',
        '.devcontainer/compose.yml',
        '.devcontainer/post-create.sh',
        'Dockerfile',
        '.gitignore',
        '.claude/rules/devcontainer-workflow.md',
        '.claude/rules/host-handoff.md',
        '.claude/skills/devcontainer-setup/SKILL.md',
    ]) {
        const text = read(path.join(ROOT, file));
        assert.doesNotMatch(text, /init-firewall|firewall-allow\.local|\bipset\b/, file);
    }
});

test('the common allowlist has GitHub, npm, Anthropic (Remote Control), the preview and the stg APIs', () => {
    const names = new Set(listNames(read(ALLOWLIST)));
    for (const host of [
        'github.com',
        'api.github.com',
        'registry.npmjs.org',
        'api.anthropic.com',
        'claude.ai',
        'sentry.io',
        'preview.smalruby.app',
        'stg.api.smalruby.app',
        'stg.graphql.api.smalruby.app',
        'stg.rubytee.api.smalruby.app',
        'stg.classroom.api.smalruby.app',
        'stg.bug-report.api.smalruby.app',
    ]) {
        assert.ok(names.has(host), `missing: ${host}`);
    }
    // 本番の API には向けない（開発用のコンテナから本番のデータに触れない）
    for (const host of names) {
        assert.ok(!/(^|\.)api\.smalruby\.app$/.test(host) || host.startsWith('stg.'), `prod API: ${host}`);
    }
});

test('the common allowlist has the stg S3 buckets the browser reaches with presigned URLs, and no prod bucket', () => {
    const names = new Set(listNames(read(ALLOWLIST)));
    for (const host of [
        'smalruby-shared-assignments-stg.s3.ap-northeast-1.amazonaws.com',
        'smalruby-classroom-submissions-stg.s3.ap-northeast-1.amazonaws.com',
        'smalruby-bug-report-stg.s3.ap-northeast-1.amazonaws.com',
    ]) {
        assert.ok(names.has(host), `missing: ${host}`);
    }
    // S3 は stg のバケット（名前が -stg で終わる）だけ。本番のバケットには向けない
    for (const host of names) {
        if (!host.endsWith('.amazonaws.com')) continue;
        assert.match(host, /^[a-z0-9-]+-stg\.s3\.ap-northeast-1\.amazonaws\.com$/, `not a stg bucket: ${host}`);
    }
});

test('the check accepts comments, blank lines and exact names', () => {
    const r = checkFile('# comment\n\nexample.com\nfoo-bar.example.co.jp # trailing comment\n');
    assert.equal(r.status, 0, r.stderr);
});

for (const [label, content, message] of [
    ['a wildcard', '*.example.com\n', 'ワイルドカード'],
    ['a leading dot', '.example.com\n', "先頭の '.'"],
    ['a duplicate', 'example.com\nexample.com\n', '2 回以上'],
    ['an IP address', '1.1.1.1\n', '名前の形でない'],
    ['a port', 'example.com:443\n', '名前の形でない'],
    ['a URL', 'https://example.com/\n', '名前の形でない'],
    ['uppercase', 'Example.com\n', '名前の形でない'],
    ['a single label', 'localhost\n', '名前の形でない'],
    ['two names on a line', 'example.com example.org\n', '1 行に 1 つ'],
]) {
    test(`the check rejects ${label}`, () => {
        const r = checkFile(content);
        assert.equal(r.status, 1);
        assert.match(r.stderr, new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    });
}

test('the check fails for a missing file', () => {
    const r = spawnSync('sh', [ENTRYPOINT, '--check', path.join(PROXY, 'no-such-file')], {encoding: 'utf8'});
    assert.equal(r.status, 1);
});

test('the check fails for a directory (a bind mount of a missing host file)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'proxy-allowlist-dir-'));
    try {
        const r = spawnSync('sh', [ENTRYPOINT, '--check', dir], {encoding: 'utf8'});
        assert.equal(r.status, 1);
        assert.match(r.stderr, /読めるファイルでない/);
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
});

test('sni-match.sh answers OK only when the CONNECT name and the SNI are the same', () => {
    const input = [
        'github.com github.com -',
        'GitHub.com github.com. -',
        'github.com evil.example.com -',
        'github.com - -',
        '- - -',
        'github.com',
    ].join('\n');
    const r = spawnSync('sh', [SNI_MATCH], {input: `${input}\n`, encoding: 'utf8'});
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trim().split('\n'), ['OK', 'OK', 'ERR', 'ERR', 'ERR', 'ERR']);
});

const conf = read(path.join(PROXY, 'squid.conf'));
const directives = conf
    .split('\n')
    .map(line => line.replace(/#.*$/, '').trim())
    .filter(Boolean);

test('squid.conf allows only CONNECT to port 443 for listed names, and denies the rest', () => {
    const access = directives.filter(d => d.startsWith('http_access '));
    assert.deepEqual(access, [
        'http_access deny !CONNECT',
        'http_access deny !https_port',
        'http_access deny !allowed_names !allowed_local',
        'http_access deny private_dst',
        'http_access allow CONNECT',
        'http_access deny all',
    ]);
    assert.ok(directives.includes('acl https_port port 443'));
    // 拒んだ CONNECT はすぐに切る（いったん 200 を返して誤りのページを TLS で見せない）
    for (const acl of ['https_port', 'allowed_local', 'all']) {
        assert.ok(directives.includes(`deny_info TCP_RESET ${acl}`), `missing deny_info for ${acl}`);
    }
    assert.ok(directives.includes('acl allowed_names dstdomain -n "/etc/squid/allowlist.txt"'));
    assert.ok(directives.includes('acl allowed_local dstdomain -n "/run/squid/allowlist.local.txt"'));
});

test('squid.conf denies names that resolve to private addresses', () => {
    const ranges = directives
        .filter(d => d.startsWith('acl private_dst dst '))
        .flatMap(d => d.split(/\s+/).slice(3));
    for (const cidr of [
        '10.0.0.0/8',
        '172.16.0.0/12',
        '192.168.0.0/16',
        '127.0.0.0/8',
        '169.254.0.0/16',
        '198.18.0.0/15',
        '224.0.0.0/4',
        '240.0.0.0/4',
    ]) {
        assert.ok(ranges.includes(cidr), `missing: ${cidr}`);
    }
    // squid は IPv4 を IPv4-mapped で持つので、::ffff:0:0/96 を入れると IPv4 がすべて拒まれる
    assert.ok(!ranges.some(r => r.startsWith('::ffff')));
});

test('squid.conf peeks and splices only when the SNI equals the CONNECT name, and never bumps', () => {
    const bump = directives.filter(d => d.startsWith('ssl_bump '));
    assert.deepEqual(bump, [
        'ssl_bump peek step1',
        'ssl_bump splice step2 sni_matches_connect',
        'ssl_bump terminate all',
    ]);
    const helper = directives.find(d => d.startsWith('external_acl_type sni_match '));
    assert.ok(helper);
    assert.match(helper, /%>rd %ssl::>sni \/usr\/local\/bin\/sni-match\.sh$/);
    const port = directives.find(d => d.startsWith('http_port '));
    assert.match(port, /^http_port 3128 ssl-bump /);
    assert.match(port, /generate-host-certificates=off/);
});

test('squid.conf keeps the management interfaces closed and logs every request', () => {
    for (const d of ['icp_port 0', 'htcp_port 0', 'snmp_port 0', 'cache deny all', 'pinger_enable off']) {
        assert.ok(directives.includes(d), `missing: ${d}`);
    }
    assert.ok(!directives.some(d => /manager/.test(d)), 'cachemgr must not be allowed');
    assert.ok(directives.includes('access_log stdio:/run/squid/access.log.fifo logformat=smalruby'));
    assert.match(read(ENTRYPOINT), /\nwhile cat "\$FIFO"; do :; done &\n/);
    // read_only のファイルシステムで書くのは /run/squid だけ
    for (const d of directives.filter(x => /^(pid_filename|coredump_dir) /.test(x))) {
        assert.match(d, / \/run\/squid(\/|$)/);
    }
});

test('the image runs squid as a non-root user with the allowlist baked in', () => {
    const dockerfile = read(path.join(PROXY, 'Dockerfile'));
    const users = dockerfile.match(/^USER\s+(\S+)/gm) ?? [];
    assert.deepEqual(users, ['USER proxy']);
    assert.match(dockerfile, /^COPY allowlist\.txt \/etc\/squid\/allowlist\.txt$/m);
    assert.match(dockerfile, /^COPY squid\.conf \/etc\/squid\/squid\.conf$/m);
    assert.match(dockerfile, /^RUN \/usr\/local\/bin\/entrypoint\.sh --check \/etc\/squid\/allowlist\.txt$/m);
});

// --- compose の形（開発用のコンテナを外へ出られないネットワークに置き、プロキシだけを出口にする）---
const COMPOSE = path.join(ROOT, '.devcontainer', 'compose.yml');
const EXAMPLE = path.join(ROOT, '.devcontainer', 'devcontainer.json.example');

// compose.yml から、2 段目（サービス・ネットワーク・volume）の 1 つ分の行を取り出す。
// YAML の読み手を依存に足さないため、字下げで区切る（compose.yml は 2 つの空白で字下げする）。
const composeBlock = (section, name) => {
    const lines = read(COMPOSE).split('\n');
    const top = lines.findIndex(l => l === `${section}:`);
    assert.ok(top >= 0, `${section}: not found in compose.yml`);
    const start = lines.findIndex((l, i) => i > top && l === `  ${name}:`);
    assert.ok(start >= 0, `${section}.${name} not found in compose.yml`);
    const body = [];
    for (const l of lines.slice(start + 1)) {
        if (/^\S/.test(l) || /^ {2}\S/.test(l)) break;
        body.push(l.replace(/\s+#.*$/, '').replace(/^\s*#.*$/, ''));
    }
    return body.filter(l => l.trim()).join('\n');
};

// devcontainer.json.example は JSONC。コメント（行の頭の // と行末の // ）と末尾のカンマを外して読む。
const readJsonc = file =>
    JSON.parse(
        read(file)
            .split('\n')
            .map(l => (/^\s*\/\//.test(l) ? '' : l.replace(/,?\s+\/\/ .*$/, m => (m.startsWith(',') ? ',' : ''))))
            .join('\n')
            .replace(/,(\s*[}\]])/g, '$1'),
    );

test('the dev container sits only on the internal network, without NET_ADMIN / NET_RAW or the docker socket', () => {
    const app = composeBlock('services', 'app');
    assert.match(app, /\n {4}networks:\n {6}- internal$/m);
    assert.doesNotMatch(app, /egress/);
    assert.match(app, /cap_drop:\n {6}- NET_ADMIN\n {6}- NET_RAW/);
    assert.doesNotMatch(app, /cap_add|privileged|network_mode|docker\.sock|pid:|ipc: host/);
    assert.doesNotMatch(app, /^\s{4}ports:/m, 'ports are forwarded by bin/devc (tools/devc-tunnel.mjs), not published');
});

test('the dev container goes out only through the proxy', () => {
    const app = composeBlock('services', 'app');
    for (const env of [
        'HTTPS_PROXY: http://proxy:3128',
        'HTTP_PROXY: http://proxy:3128',
        'https_proxy: http://proxy:3128',
        'http_proxy: http://proxy:3128',
        'NO_PROXY: localhost,127.0.0.1',
        'no_proxy: localhost,127.0.0.1',
        "NODE_USE_ENV_PROXY: '1'",
    ]) {
        assert.ok(app.includes(`      ${env}\n`) || app.endsWith(`      ${env}`), `missing env: ${env}`);
    }
});

test('the dev container skips husky install, so core.hooksPath stays .githooks (#3073)', () => {
    const app = composeBlock('services', 'app');
    assert.ok(app.includes("      HUSKY: '0'\n"), "missing env: HUSKY: '0'");
});

test('the internal network cannot reach outside and has no IPv6', () => {
    const internal = composeBlock('networks', 'internal');
    assert.match(internal, /internal: true/);
    assert.match(internal, /enable_ipv6: false/);
    const egress = composeBlock('networks', 'egress');
    assert.doesNotMatch(egress, /internal: true/);
    assert.match(egress, /enable_ipv6: false/);
});

test('the proxy is locked down and gets the personal list read-only', () => {
    const proxy = composeBlock('services', 'proxy');
    assert.match(proxy, /context: proxy$/m);
    assert.match(proxy, /networks:\n {6}- internal\n {6}- egress/);
    assert.match(proxy, /cap_drop:\n {6}- ALL/);
    assert.match(proxy, /read_only: true/);
    assert.match(proxy, /- no-new-privileges:true/);
    assert.match(proxy, /- \/run\/squid:/);
    assert.doesNotMatch(proxy, /cap_add|privileged|ports:|user: root|docker\.sock/);
    // 個人の追加はホストの控えのディレクトリから、プロキシにだけ read-only で渡す
    assert.match(proxy, /source: \$\{HOME\}\/\.config\/smalruby-devcontainer\/proxy\n {8}target: \/etc\/squid\/local\n {8}read_only: true/);
    // long syntax の bind は既定ではホストのディレクトリを作らず、無いと起動に失敗する
    assert.match(proxy, /read_only: true\n {8}bind:\n {10}create_host_path: true/);
    assert.doesNotMatch(composeBlock('services', 'app'), /smalruby-devcontainer\/proxy|\/etc\/squid/);
});

test('the dev container image stops before the stage that copies repository files', () => {
    // 起動の道具によっては features を足すとき、build の context を devcontainer.json のあるディレクトリ（.devcontainer/）に
    // するので、リポジトリのファイルを COPY する段まで作ると "not found" で落ちる。
    assert.match(composeBlock('services', 'app'), /\n {6}target: base$/m);
    const dockerfile = read(path.join(ROOT, 'Dockerfile'));
    const stages = [...dockerfile.matchAll(/^FROM \S+ AS (\S+)$/gm)].map(m => m[1]);
    assert.deepEqual(stages, ['base', 'app']);
    const base = dockerfile.slice(0, dockerfile.indexOf('\nFROM base AS app'));
    assert.doesNotMatch(base, /^(COPY|ADD) /m, 'the base stage must not read files from the build context');
});

test('the dev container image draws Japanese with a Japanese font', () => {
    // Playwright の --with-deps は中国語の字形のフォント（WenQuanYi Zen Hei）を入れるので、
    // 日本語のフォントを入れるだけでなく、Playwright の段のあとで中国語のフォントを使わせない設定が要る。
    const dockerfile = read(path.join(ROOT, 'Dockerfile'));
    const base = dockerfile.slice(0, dockerfile.indexOf('\nFROM base AS app'));
    assert.match(base, /\bfonts-noto-cjk\b/);
    const conf = base.indexOf('/etc/fonts/conf.d/52-smalruby-ja.conf');
    assert.ok(conf > base.indexOf('playwright install chromium --with-deps'), 'the font settings come after Playwright');
    assert.match(base, /<rejectfont><glob>\/usr\/share\/fonts\/truetype\/wqy\/\*<\/glob><\/rejectfont>/);
    assert.match(base, /fc-match sans-serif \| grep -F 'Noto Sans CJK JP'/);
});

test('the shared named volumes stay external with their current names', () => {
    for (const [key, name] of [
        ['node_modules', 'smalruby3-editor_smalruby3-editor_node_modules'],
        ['root_npm', 'smalruby3-editor_smalruby3-editor_root_npm'],
        ['root_cache', 'smalruby3-editor_smalruby3-editor_root_cache'],
    ]) {
        const v = composeBlock('volumes', key);
        assert.match(v, /external: true/);
        assert.match(v, new RegExp(`name: ${name}$`, 'm'));
    }
});

test('devcontainer.json.example uses the compose file and drops the in-container firewall', () => {
    const json = readJsonc(EXAMPLE);
    // 1 つ目は共有の checkout の compose.yml（bin/devc は控えを --config で渡すので、workspace からの絶対パス）。
    // 2 つ目は、ホストのファイルを read_only でマウントする個人の compose ファイル。
    assert.deepEqual(json.dockerComposeFile, [
        '${localWorkspaceFolder}/.devcontainer/compose.yml',
        '${localEnv:HOME}/.config/smalruby-devcontainer/compose.mounts.yml',
    ]);
    // mounts は書かない（devcontainer CLI と VS Code は compose の形で readonly を黙って捨てる）
    assert.equal(json.mounts, undefined);
    assert.equal(json.service, 'app');
    assert.deepEqual(json.runServices, ['app', 'proxy']);
    assert.equal(json.workspaceFolder, '/app');
    assert.deepEqual(json.forwardPorts, [8601, 8787]);
    assert.equal(json.build, undefined);
    assert.equal(json.dockerFile, undefined);
    assert.equal(json.runArgs, undefined);
    assert.equal(json.capAdd, undefined);
    assert.equal(json.privileged, undefined);
    assert.equal(json.postStartCommand, undefined);
    assert.doesNotMatch(read(EXAMPLE), /^\s*"postStartCommand"/m);
});

test('post-create.sh moves git ssh URLs and apt sources to https (only CONNECT 443 goes out)', () => {
    const post = read(path.join(ROOT, '.devcontainer', 'post-create.sh'));
    assert.match(post, /^git config --system --add url\."https:\/\/github\.com\/"\.insteadOf "git@github\.com:"$/m);
    assert.match(post, /^git config --system --add url\."https:\/\/github\.com\/"\.insteadOf "ssh:\/\/git@github\.com\/"$/m);
    assert.match(post, /https:\/\/\\1\.debian\.org/);
});

// post-create.sh の「Claude Code の設定」の節だけを、仮のホームで動かす。
const seedClaudeSettings = ({own, existing}) => {
    const post = read(path.join(ROOT, '.devcontainer', 'post-create.sh'));
    const section = post.match(/^# ----- Claude Code の設定 -----\n[\s\S]*?(?=^# ----- )/m);
    assert.ok(section, 'the section of the Claude settings');
    const home = mkdtempSync(path.join(tmpdir(), 'claude-settings-'));
    try {
        mkdirSync(path.join(home, '.claude'));
        const settings = path.join(home, '.claude', 'settings.json');
        // ホストの設定の写しを持ち込む古いマウントが残っていても、読まない
        writeFileSync(path.join(home, '.claude', 'settings.host.json'), '{"hooks":{"from":"the host"}}');
        if (own) writeFileSync(path.join(home, '.claude', 'settings.container.json'), own);
        if (existing) writeFileSync(settings, existing);
        const result = spawnSync('bash', ['-euo', 'pipefail', '-c', section[0].replaceAll('/app/', `${ROOT}/`)], {
            env: {PATH: process.env.PATH, HOME: home},
            encoding: 'utf8',
        });
        assert.equal(result.status, 0, result.stderr);
        return read(settings);
    } finally {
        rmSync(home, {recursive: true, force: true});
    }
};

test('the Claude in the container starts from settings of its own, never from those of the host', () => {
    const example = read(path.join(ROOT, '.devcontainer', 'claude-settings.json.example'));
    assert.equal(seedClaudeSettings({own: '{"model":"opus"}'}), '{"model":"opus"}');
    assert.equal(seedClaudeSettings({}), example);
    // コンテナの中で変えたもの（/model など）を残す
    assert.equal(seedClaudeSettings({own: '{"model":"opus"}', existing: '{"model":"sonnet"}'}), '{"model":"sonnet"}');

    const mounts = read(path.join(ROOT, '.devcontainer', 'compose.mounts.yml.example'));
    assert.doesNotMatch(mounts, /\/\.claude\/settings\.json"/);
    assert.match(
        mounts,
        /source: "\$\{HOME\}\/\.config\/smalruby-devcontainer\/claude-settings\.json", target: \/root\/\.claude\/settings\.container\.json, read_only: true/,
    );
});

test('claude-settings.json.example names nothing that only the host has', () => {
    const text = read(path.join(ROOT, '.devcontainer', 'claude-settings.json.example'));
    const settings = JSON.parse(text);
    assert.doesNotMatch(text, /\/Users\/|~\/|iterm/i);
    assert.equal(settings.hooks, undefined);
    assert.equal(settings.statusLine.command, 'bash /app/.devcontainer/statusline.sh');
    assert.ok(existsSync(path.join(ROOT, '.devcontainer', 'statusline.sh')));
    // だれのコンテナにも入る見本なので、許可を緩める設定は入れない（使う人が自分の控えに書く）
    assert.equal(settings.permissions, undefined);
    assert.equal(settings.skipAutoPermissionPrompt, undefined);
});

test('the container has no way to the Chrome of the host', () => {
    for (const f of ['.devcontainer/post-create.sh', 'bin/devc', '.mcp.json']) {
        assert.doesNotMatch(read(path.join(ROOT, f)), /playwright-host|host-playwright-mcp|8931/, f);
    }
    // ホストだけで使う MCP のサーバー。コンテナへのトンネルも、ファイルの写しも張らない
    assert.doesNotMatch(read(path.join(ROOT, 'tools', 'host-playwright-mcp.sh')), /devc-tunnel|devc-push|docker/);
});

test('the Claude in the container cannot message other sessions, and cannot change that', () => {
    const settings = JSON.parse(read(path.join(ROOT, '.devcontainer', 'claude-managed-settings.json')));
    assert.deepEqual(settings, {
        permissions: {deny: ['SendMessage', 'ListAgents', 'RemoteTrigger', 'SendToProject', 'SendToProjectContext']},
    });
    // 人間が別の端末から指示する Remote Control は止めない
    assert.doesNotMatch(JSON.stringify(settings), /disableRemoteControl|crossSessionInbound/);
    // ホストの控えのディレクトリを読むだけで渡す。共有の checkout のものは、コンテナから書きかえられる
    assert.match(
        composeBlock('services', 'app'),
        /- type: bind\n\s+source: \$\{HOME\}\/\.config\/smalruby-devcontainer\/claude-code\n\s+target: \/etc\/claude-code\n\s+read_only: true\n\s+bind:\n\s+create_host_path: true/,
    );
});

const runStatusLine = (input) => {
    const result = spawnSync('bash', [path.join(ROOT, '.devcontainer', 'statusline.sh')], {
        input: JSON.stringify(input),
        encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    // Leave out the colors.
    return result.stdout.replace(/\x1b\[[0-9;]*m/g, '');
};

test('statusline.sh shows the repo, the branch, the context use and the rate limits', () => {
    const line = runStatusLine({
        workspace: {current_dir: ROOT},
        context_window: {used_percentage: 73},
        rate_limits: {five_hour: {used_percentage: 42.4}, seven_day: {used_percentage: 18}},
    });
    assert.match(line, /^[^|]+ \| [^|]+ \| ctx:73% \| 5h:42% 週:18%$/);
});

test('statusline.sh works out the context use from current_usage when no percentage is given', () => {
    const line = runStatusLine({
        workspace: {current_dir: ROOT},
        context_window: {
            context_window_size: 200000,
            current_usage: {input_tokens: 1000, cache_creation_input_tokens: 9000, cache_read_input_tokens: 90000},
        },
    });
    assert.match(line, / \| ctx:50%$/);
});

test('statusline.sh colors the context use from 70% (yellow) and 85% (red)', () => {
    const color = (pct) => spawnSync('bash', [path.join(ROOT, '.devcontainer', 'statusline.sh')], {
        input: JSON.stringify({workspace: {current_dir: ROOT}, context_window: {used_percentage: pct}}),
        encoding: 'utf8',
    }).stdout;
    assert.doesNotMatch(color(69), /\x1b\[3\dm/);
    assert.match(color(70), /\x1b\[33mctx:70%/);
    assert.match(color(85), /\x1b\[31mctx:85%/);
});

test('compose.mounts.yml.example mounts every host file read-only', () => {
    const text = read(path.join(ROOT, '.devcontainer', 'compose.mounts.yml.example'));
    const entries = text.split('\n').filter(line => /type: bind/.test(line));
    assert.ok(entries.length >= 7);
    for (const line of entries) {
        assert.match(line, /read_only: true\}/, line);
    }
    assert.doesNotMatch(text, /\.claude\/projects/, 'the host Claude memory is not mounted');
});

test('the Claude memory lives in a named volume of the compose project, and initialize.sh leaves the host alone', () => {
    const app = composeBlock('services', 'app');
    assert.match(app, /- type: volume\n\s+source: claude_project\n\s+target: \/root\/\.claude\/projects\/-app\n/);
    // external・固定の名前にすると、ほかの workspace のコンテナと混ざる
    const text = read(path.join(ROOT, '.devcontainer', 'compose.yml'));
    const block = text.slice(text.search(/^volumes:/m)).match(/^ {2}claude_project:(.*)\n((?: {4}.*\n)*)/m);
    assert.ok(block, 'claude_project is declared');
    assert.doesNotMatch(block[0], /external|name:/);
    // ホストで動くので、ホストの ~/.claude に触れない
    assert.doesNotMatch(read(path.join(ROOT, '.devcontainer', 'initialize.sh')), /\.claude\/projects/);
});

test('shell scripts in .devcontainer brace a variable that is followed by a non-ASCII character', () => {
    // macOS の bash 3.2 は、$file（ のように変数の直後に続く全角の文字のバイトを変数名の一部と読み、
    // set -u で「unbound variable」になって止まる。${file}（ と波かっこで囲む。
    const dir = path.join(ROOT, '.devcontainer');
    const files = readdirSync(dir, {recursive: true})
        .map(String)
        .filter(name => name.endsWith('.sh'));
    assert.ok(files.length > 0);
    const found = [];
    for (const name of files) {
        read(path.join(dir, name))
            .split('\n')
            .forEach((line, i) => {
                if (/^\s*#/.test(line)) return;
                if (/\$[A-Za-z_][A-Za-z0-9_]*[^\x00-\x7F]/.test(line)) found.push(`${name}:${i + 1}`);
            });
    }
    assert.deepEqual(found, []);
});
