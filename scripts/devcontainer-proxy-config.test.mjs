// node --test scripts/devcontainer-proxy-config.test.mjs
// devcontainer の外向きのプロキシ（.devcontainer/proxy/）の許可の一覧と設定を検査する。
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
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

test('the common allowlist keeps the destinations the current firewall allows by name', () => {
    const names = new Set(listNames(read(ALLOWLIST)));
    const firewall = read(path.join(ROOT, '.devcontainer', 'init-firewall.sh'));
    const block = firewall.match(/^EXTRA_HOSTS=\(\n([\s\S]*?)^\)/m);
    assert.ok(block, 'EXTRA_HOSTS not found in init-firewall.sh');
    const extraHosts = listNames(block[1]);
    assert.ok(extraHosts.length > 0);
    for (const host of extraHosts) {
        assert.ok(names.has(host), `missing from allowlist.txt: ${host}`);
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
