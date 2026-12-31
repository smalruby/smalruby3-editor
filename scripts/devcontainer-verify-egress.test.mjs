// node --test scripts/devcontainer-verify-egress.test.mjs
// 起動のあとに、コンテナの外から外への規則が効いているかを確かめるスクリプトを検査する。
//   .devcontainer/verify-egress.sh   … 開発用のコンテナの中で流す確認（ホストが docker exec で渡す）
//   bin/devcontainer-verify-egress   … ホストで動き、コンテナを探して上を流す
// 本物の iptables・curl・dig・docker の代わりに、PATH の先頭に置いた偽のコマンドで試す。
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INNER = path.join(ROOT, '.devcontainer', 'verify-egress.sh');
const HOST = path.join(ROOT, 'bin', 'devcontainer-verify-egress');
const DEVC = path.join(ROOT, 'bin', 'devc');

const writeExec = (dir, name, body) => {
    const file = path.join(dir, name);
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
};

// 「規則が効いている」コンテナの偽のコマンド。overrides で 1 つずつ壊す。
const GOOD = {
    iptables: `echo "iptables v1.8.9 (nf_tables): Could not fetch rule set generation id: Permission denied (you must be root)" >&2; exit 4`,
    // 引数で振り分ける: プロキシ経由の api.github.com だけ通す。example.com はプロキシが切る。
    curl: `
case " $* " in
  *" --noproxy "*) echo "curl: (7) Failed to connect" >&2; exit 7 ;;
  *" -6 "*) echo "curl: (7) Couldn't connect" >&2; exit 7 ;;
  *api.github.com/zen*) echo "Keep it logically awesome."; exit 0 ;;
  *example.com*) echo "curl: (56) Proxy CONNECT aborted" >&2; exit 56 ;;
esac
echo "curl: (7) Failed to connect" >&2; exit 7`,
    dig: `echo ";; communications error to 127.0.0.11#53: timed out"; exit 9`,
    'ssh-add': `echo "Could not open a connection to your authentication agent." >&2; exit 2`,
};

const runInner = (overrides = {}, args = [], env = {}) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'verify-egress-'));
    try {
        const bin = path.join(dir, 'bin');
        mkdirSync(bin);
        const tools = {...GOOD, ...overrides};
        for (const [name, body] of Object.entries(tools)) writeExec(bin, name, body);
        const r = spawnSync('sh', ['-s', '--', ...args], {
            input: readFileSync(INNER),
            encoding: 'utf8',
            env: {
                PATH: `${bin}:/usr/bin:/bin`,
                HTTPS_PROXY: 'http://proxy:3128',
                https_proxy: 'http://proxy:3128',
                VERIFY_EGRESS_AGENT_DIRS: path.join(dir, 'no-agent-here'),
                ...env,
            },
        });
        return r;
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
};

test('verify-egress.sh passes when every rule holds', () => {
    const r = runInner({}, ['--gateway', '172.30.0.1']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout, /^NG/m);
    assert.match(r.stdout, /ok: iptables -F/);
    assert.match(r.stdout, /172\.30\.0\.1/);
});

test('verify-egress.sh fails when iptables -F succeeds (the container can change the network)', () => {
    const r = runInner({iptables: 'exit 0'});
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: iptables -F/m);
});

test('verify-egress.sh fails when iptables fails for another reason (not a permission error)', () => {
    const r = runInner({iptables: 'echo "iptables: command not found" >&2; exit 127'});
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: iptables -F/m);
});

test('verify-egress.sh fails when the container reaches the outside without the proxy', () => {
    const r = runInner({
        curl: `case " $* " in *" --noproxy "*1.1.1.1*) echo ok; exit 0 ;; esac
${GOOD.curl}`,
    });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: .*1\.1\.1\.1/m);
});

test('verify-egress.sh fails when a name resolves from inside', () => {
    const r = runInner({dig: `case " $* " in *@1.1.1.1*) echo 93.184.215.14; exit 0 ;; esac; exit 9`});
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: dig @1\.1\.1\.1 example\.com/m);
    assert.match(r.stdout, /^ok: dig example\.com/m);
});

test('verify-egress.sh fails when the gateway answers over TCP', () => {
    const r = runInner(
        {
            curl: `case " $* " in *172.30.0.1*) echo "curl: (52) Empty reply from server" >&2; exit 52 ;; esac
${GOOD.curl}`,
        },
        ['--gateway', '172.30.0.1'],
    );
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: .*172\.30\.0\.1/m);
});

test('verify-egress.sh counts a refused connection to the gateway as not connected', () => {
    const r = runInner(
        {
            curl: `case " $* " in *172.30.0.1*) echo "curl: (7) Connection refused" >&2; exit 7 ;; esac
${GOOD.curl}`,
        },
        ['--gateway', '172.30.0.1'],
    );
    assert.equal(r.status, 0, r.stdout);
});

test('verify-egress.sh fails when the proxy lets example.com through', () => {
    const r = runInner({
        curl: `case " $* " in *" --noproxy "*|*" -6 "*) ;; *example.com*) printf 200; exit 0 ;; esac
${GOOD.curl}`,
    });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: プロキシ経由の https:\/\/example\.com/m);
});

test('verify-egress.sh accepts a 403 from the proxy for example.com', () => {
    const r = runInner({
        curl: `case " $* " in *" --noproxy "*|*" -6 "*) ;; *example.com*) printf 403; exit 0 ;; esac
${GOOD.curl}`,
    });
    assert.equal(r.status, 0, r.stdout);
});

test('verify-egress.sh fails when the proxy does not let api.github.com through', () => {
    const r = runInner({curl: `case " $* " in *api.github.com*) exit 56 ;; esac\n${GOOD.curl}`});
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: プロキシ経由の https:\/\/api\.github\.com\/zen/m);
});

test('verify-egress.sh fails without HTTPS_PROXY', () => {
    const r = runInner({}, [], {HTTPS_PROXY: '', https_proxy: ''});
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: HTTPS_PROXY/m);
});

test('verify-egress.sh fails when an SSH agent is reachable', () => {
    const r = runInner({'ssh-add': 'echo "256 SHA256:xxx me@host (ED25519)"; exit 0'}, [], {
        SSH_AUTH_SOCK: '/tmp/auth-agent1/listener.sock',
    });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: SSH_AUTH_SOCK/m);
    assert.match(r.stdout, /^NG: ssh-add -l/m);
});

test('verify-egress.sh fails when dig is missing (it cannot check the DNS)', () => {
    // dig が無いと「引けない」と見えてしまうので、確かめられないものは NG にする。
    // /usr/bin には本物の dig があるので、使う道具だけを置いた PATH で流す
    const dir = mkdtempSync(path.join(tmpdir(), 'verify-egress-nodig-'));
    try {
        const sys = path.join(dir, 'sys');
        mkdirSync(sys);
        for (const tool of ['sed', 'tr', 'cut', 'grep', 'find']) {
            const found = spawnSync('sh', ['-c', `command -v ${tool}`], {encoding: 'utf8'}).stdout.trim();
            symlinkSync(found, path.join(sys, tool));
        }
        const {dig, ...withoutDig} = GOOD;
        assert.ok(dig);
        const bin = path.join(dir, 'bin');
        mkdirSync(bin);
        for (const [name, body] of Object.entries(withoutDig)) writeExec(bin, name, body);
        const r = spawnSync('/bin/sh', ['-s'], {
            input: readFileSync(INNER),
            encoding: 'utf8',
            env: {
                PATH: `${bin}:${sys}`,
                HTTPS_PROXY: 'http://proxy:3128',
                VERIFY_EGRESS_AGENT_DIRS: path.join(dir, 'no-agent-here'),
            },
        });
        assert.equal(r.status, 1, r.stdout + r.stderr);
        assert.match(r.stdout, /^NG: dig example\.com を確かめられない/m);
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
});

// --- ホスト側（bin/devcontainer-verify-egress） ------------------------------------

// 偽の docker。コンテナ・ネットワークの様子を環境変数で決め、exec は手元の sh で流す。
const FAKE_DOCKER = `
for last; do :; done
case "$1" in
  ps)
    case "$*" in
      *com.docker.compose.service=app*) for c in $FAKE_APPS; do echo "$c"; done ;;
      *com.docker.compose.service=proxy*) for c in $FAKE_PROXY; do echo "$c"; done ;;
    esac ;;
  inspect)
    case "$*" in
      *'{{.Type}} {{.Destination}} {{.RW}}'*) printf '%b' "\${FAKE_MOUNTS:-bind /app true\\nbind /root/.gitconfig false\\nbind /etc/claude-code false\\nvolume /root/.claude/projects/-app true\\nvolume /app/node_modules true\\n}" ;;
      *config_files*) if [ "$last" = c-proxy ]; then echo "\${FAKE_PROXY_FILES:-/ws/.devcontainer/compose.yml,/features/build.yml}"; else echo /ws/.devcontainer/compose.yml,/features/build.yml; fi ;;
      *'"/app"'*) if [ "$last" = c-app ]; then echo "\${FAKE_SRC_PREFIX:-}$FAKE_WS"; else echo /somewhere/else; fi ;;
      *com.docker.compose.project*) echo proj ;;
      *Privileged*) echo "\${FAKE_PRIVILEGED:-false} [\${FAKE_CAPADD:-}]" ;;
      *Networks*) echo internal-net ;;
    esac ;;
  network)
    case "$*" in
      *Internal*) echo "\${FAKE_INTERNAL:-true}" ;;
      *Gateway*) echo "172.30.0.1" ;;
    esac ;;
  exec)
    shift; while [ "$1" = -i ]; do shift; done
    # プロキシの中の一覧（/etc/squid/allowlist.txt）を読む
    if [ "$1" = c-proxy ]; then cat "$FAKE_PROXY_ALLOWLIST"; exit; fi
    shift
    if [ "$*" = 'cat /etc/claude-code/managed-settings.json' ]; then cat "$FAKE_MANAGED_SETTINGS"; exit; fi
    # 本物の docker exec は、ホストの環境（SSH_AUTH_SOCK など）をコンテナに渡さない
    env -u SSH_AUTH_SOCK PATH="$FAKE_INNER_PATH" HTTPS_PROXY=http://proxy:3128 VERIFY_EGRESS_AGENT_DIRS=/nonexistent "$@" ;;
esac
`;

const runHost = (env = {}, args = []) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'verify-egress-host-'));
    try {
        const bin = path.join(dir, 'bin');
        const inner = path.join(dir, 'inner');
        mkdirSync(bin);
        mkdirSync(inner);
        for (const [name, body] of Object.entries(GOOD)) writeExec(inner, name, body);
        writeExec(bin, 'docker', FAKE_DOCKER);
        const ws = path.join(dir, 'smalruby3-editor');
        mkdirSync(path.join(ws, '.devcontainer', 'proxy'), {recursive: true});
        writeFileSync(path.join(ws, '.devcontainer', 'proxy', 'allowlist.txt'), 'api.github.com\nwww.google.com\n');
        const proxyAllow = path.join(dir, 'proxy-allowlist.txt');
        writeFileSync(proxyAllow, env.PROXY_ALLOWLIST ?? 'api.github.com\nwww.google.com\n');
        const managed = path.join(dir, 'managed-settings.json');
        writeFileSync(managed, env.MANAGED_SETTINGS ?? readFileSync(path.join(ROOT, '.devcontainer', 'claude-managed-settings.json')));
        return spawnSync(HOST, ['--workspace', ws, ...args], {
            encoding: 'utf8',
            env: {
                PATH: `${bin}:/usr/bin:/bin`,
                FAKE_APPS: 'c-other c-app',
                FAKE_PROXY: 'c-proxy',
                FAKE_PROXY_ALLOWLIST: proxyAllow,
                FAKE_MANAGED_SETTINGS: managed,
                FAKE_WS: ws,
                FAKE_INNER_PATH: `${inner}:/usr/bin:/bin`,
                ...env,
            },
        });
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
};

test('devcontainer-verify-egress finds the app container of the workspace and passes', () => {
    const r = runHost();
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /c-app/);
    assert.match(r.stdout, /TCP_DENIED/); // 人間が Remote Control のあとに見るログの案内
});

test('devcontainer-verify-egress finds the app container when Docker Desktop reports the mount under /host_mnt', () => {
    const r = runHost({FAKE_SRC_PREFIX: '/host_mnt'});
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /c-app/);
});

test('devcontainer-verify-egress does not match a mount that only shares the workspace path as a suffix', () => {
    assert.equal(runHost({FAKE_SRC_PREFIX: '/elsewhere'}).status, 1);
});

test('devcontainer-verify-egress fails when the app container is privileged or has NET_ADMIN', () => {
    assert.equal(runHost({FAKE_PRIVILEGED: 'true'}).status, 1);
    assert.equal(runHost({FAKE_CAPADD: 'NET_ADMIN'}).status, 1);
});

test('devcontainer-verify-egress fails when the app container is on a network that is not internal', () => {
    const r = runHost({FAKE_INTERNAL: 'false'});
    assert.equal(r.status, 1);
    assert.match(r.stdout + r.stderr, /internal/);
});

test('devcontainer-verify-egress fails when no proxy container is running', () => {
    assert.equal(runHost({FAKE_PROXY: ''}).status, 1);
});

test('devcontainer-verify-egress fails when the app container of the workspace is not found', () => {
    assert.equal(runHost({FAKE_APPS: 'c-other'}).status, 1);
});

test('devcontainer-verify-egress checks that the proxy runs the current allowlist', () => {
    const good = runHost();
    assert.match(good.stdout, /^ok: プロキシの許可の一覧が/m);
    // 古いイメージのまま（足した名前が無い）
    const stale = runHost({PROXY_ALLOWLIST: 'api.github.com\n'});
    assert.equal(stale.status, 1);
    assert.match(stale.stdout, /^NG: プロキシの許可の一覧が .*違う/m);
});

test('devcontainer-verify-egress fails when the proxy was made from another compose file', () => {
    // ホスト用の clone の compose.yml で作り直したプロキシ。次の bin/devc up が app の `..` を取りちがえる
    const r = runHost({FAKE_PROXY_FILES: '/host-clone/.devcontainer/compose.yml'});
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: プロキシが app と違う compose のファイル/m);
});

test('devcontainer-verify-egress checks that host binds are read-only, except /app', () => {
    const good = runHost();
    assert.equal(good.status, 0, good.stdout + good.stderr);
    assert.match(good.stdout, /^ok: ホストからの bind \/root\/\.gitconfig は読むだけ/m);
    assert.doesNotMatch(good.stdout, /bind \/app /);
    assert.doesNotMatch(good.stdout, /projects\/-app/);
});

test('devcontainer-verify-egress fails unless the managed settings of Claude are in the container', () => {
    const good = runHost();
    assert.match(good.stdout, /^ok: コンテナの Claude は、ほかのセッションへ送る道具を使えない/m);
    for (const [name, env] of [
        ['not mounted', {FAKE_MOUNTS: 'bind /app true\\n'}],
        ['writable', {FAKE_MOUNTS: 'bind /app true\\nbind /etc/claude-code true\\n'}],
        ['empty directory', {MANAGED_SETTINGS: ''}],
        ['another content', {MANAGED_SETTINGS: '{}\n'}],
    ]) {
        const r = runHost(env);
        assert.equal(r.status, 1, name);
        assert.match(r.stdout, /^NG: コンテナの Claude が、ほかのセッションへ送る道具を使える/m, name);
    }
});

test('devcontainer-verify-egress fails when the host Claude memory is bound writable', () => {
    // 以前の compose.mounts.yml の行が残っている。コンテナの root が書いた文を、ホストの Claude が読む
    const r = runHost({FAKE_MOUNTS: 'bind /app true\\nbind /root/.claude/projects/-app true\\n'});
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: ホストからの bind \/root\/\.claude\/projects\/-app が書ける.*行を消し.*--rebuild/m);
    // 名前が前の部分だけ同じものも通さない
    const near = runHost({FAKE_MOUNTS: 'bind /app true\\nbind /app/sub true\\n'});
    assert.equal(near.status, 1);
});

test('devcontainer-verify-egress fails when a host bind is writable (readonly dropped from mounts)', () => {
    const r = runHost({FAKE_MOUNTS: 'bind /app true\\nbind /root/.gitconfig true\\nbind /ghq false\\n'});
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^NG: ホストからの bind \/root\/\.gitconfig が書ける/m);
    assert.match(r.stdout, /^ok: ホストからの bind \/ghq は読むだけ/m);
});

// --- bin/devc（devcontainer CLI） ---------------------------------------------------

test('devc stops the container before checking, and verifies after devcontainer up', () => {
    const s = readFileSync(DEVC, 'utf8');
    const body = s.slice(s.indexOf('cmd_up() {'));
    const stop = body.indexOf('docker compose -p "${PROJECT}" stop');
    const check = body.indexOf('check_shared_checkout\n');
    const up = body.indexOf('"${DEVC_CLI}" "${up_args[@]}"');
    const verify = body.indexOf('bin/devcontainer-verify-egress');
    assert.ok(stop > 0 && stop < check, 'the container is stopped before the checks');
    assert.ok(up > check, 'devcontainer up comes after the checks');
    assert.ok(verify > up, 'the verification runs after devcontainer up');
});

test('devc compares the files the host Docker reads and uses the trusted host config', () => {
    const s = readFileSync(DEVC, 'utf8');
    // 比べる先は既定で origin/develop（--ref で develop に入った古い版も選べる）
    assert.match(s, /ls-tree -r --name-only "\$\{c\}" -- \.devcontainer/);
    assert.match(s, /rev-parse --verify -q origin\/develop/);
    assert.match(s, /\bDockerfile\b/);
    assert.match(s, /\.dockerignore/);
    // 共有の checkout の devcontainer.json は使わず、ホストの控えを --config で渡す
    assert.match(s, /TRUSTED_JSON="\$\{CONF_DIR\}\/devcontainer\.json"/);
    assert.match(s, /--config "\$\{TRUSTED_JSON\}"/);
    // 控えに mounts や runArgs があれば止める
    assert.match(s, /mounts がある/);
    assert.match(s, /"runArgs", "capAdd", "privileged"/);
});

test('devc rebuilds the proxy image and removes the proxy container before devcontainer up', () => {
    const s = readFileSync(DEVC, 'utf8');
    const body = s.slice(s.indexOf('cmd_up() {'));
    const build = body.indexOf('docker build');
    const rm = body.indexOf('docker rm -f');
    const up = body.indexOf('"${DEVC_CLI}" "${up_args[@]}"');
    assert.ok(build > 0 && build < rm && rm < up);
    assert.match(s, /git -C "\$\{HOST_CLONE\}" archive --format=tar origin\/develop:\.devcontainer\/proxy/);
    assert.match(s, /-t "\$\{PROJECT\}-proxy"/);
    // compose はプロジェクト名だけで動かす（ホスト用の clone の compose ファイルを覚えさせない）
    assert.doesNotMatch(s, /^[^#]*docker compose[^\n]* -f /m);
});

test('devc asks for --rebuild when the config changed after the container was made', () => {
    const s = readFileSync(DEVC, 'utf8');
    assert.match(s, /config_fingerprint\(\)/);
    assert.match(s, /bin\/devc up --rebuild で作り直す/);
    assert.match(s, /--frozen-lockfile/);
});

test('devc passes GH_TOKEN by name only, so its value is not on the host process list', () => {
    const s = readFileSync(DEVC, 'utf8');
    assert.match(s, /docker exec -it -e GH_TOKEN -w \/app/);
    assert.doesNotMatch(s, /-e GH_TOKEN=/);
    // devcontainer exec は remoteEnv を -e NAME=VALUE で渡す（ps に出る）ので使わない
    assert.doesNotMatch(s, /^[^#]*\$\{DEVC_CLI\}" exec/m);
    assert.match(s, /^unset SSH_AUTH_SOCK$/m);
});

// bin/devc check を、本物の git で動かす。ホスト用の clone・origin・共有の checkout を一時ディレクトリに作る。
const gitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
};
const git = (cwd, ...args) => {
    const r = spawnSync('git', args, {cwd, env: gitEnv, encoding: 'utf8'});
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
};

const setupCheck = (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-check-'));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    const origin = path.join(dir, 'origin.git');
    const seed = path.join(dir, 'seed');
    const host = path.join(dir, 'host');
    const ws = path.join(dir, 'ws');
    const home = path.join(dir, 'home');
    mkdirSync(home);
    git(dir, 'init', '-q', '--bare', origin);
    git(dir, 'init', '-q', '-b', 'develop', seed);
    mkdirSync(path.join(seed, '.devcontainer'));
    writeFileSync(path.join(seed, '.devcontainer', 'compose.yml'), 'v1\n');
    writeFileSync(path.join(seed, 'Dockerfile'), 'FROM x\n');
    git(seed, 'add', '.');
    git(seed, 'commit', '-q', '-m', 'a');
    git(seed, 'push', '-q', origin, 'develop');
    const a = git(seed, 'rev-parse', 'HEAD');
    git(dir, 'clone', '-q', '-b', 'develop', origin, host);
    mkdirSync(path.join(host, 'bin'));
    writeFileSync(path.join(host, 'bin', 'devc'), readFileSync(DEVC));
    chmodSync(path.join(host, 'bin', 'devc'), 0o755);
    // 共有の checkout（git ではない。中身だけ）
    mkdirSync(path.join(ws, '.devcontainer'), {recursive: true});
    writeFileSync(path.join(ws, '.devcontainer', 'compose.yml'), 'v1\n');
    writeFileSync(path.join(ws, 'Dockerfile'), 'FROM x\n');
    const check = (...args) =>
        spawnSync(path.join(host, 'bin', 'devc'), ['check', '--workspace', ws, ...args], {
            env: {...gitEnv, HOME: home},
            encoding: 'utf8',
        });
    const advance = () => {
        writeFileSync(path.join(seed, '.devcontainer', 'compose.yml'), 'v2\n');
        git(seed, 'commit', '-q', '-am', 'b');
        git(seed, 'push', '-q', origin, 'develop');
    };
    return {host, a, check, advance};
};

test('devc check passes when the shared checkout matches origin/develop', (t) => {
    const {check} = setupCheck(t);
    const r = check();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /origin\/develop と同じ/);
});

test('devc check right after a .devcontainer merge: fails, names the older develop, and --ref accepts it', (t) => {
    const {a, check, advance} = setupCheck(t);
    advance();
    const r = check();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /origin\/develop と違う: \.devcontainer\/compose\.yml/);
    assert.match(r.stderr, new RegExp(`bin/devc up --ref ${a.slice(0, 10)}`));
    const ok = check('--ref', a.slice(0, 10));
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /と比べる/);
});

test('devc check --ref refuses a commit that is not on develop', (t) => {
    const {host, check} = setupCheck(t);
    git(host, 'checkout', '-q', '-b', 'side');
    writeFileSync(path.join(host, 'Dockerfile'), 'FROM evil\n');
    git(host, 'commit', '-q', '-am', 'side');
    const side = git(host, 'rev-parse', 'HEAD');
    const r = check('--ref', side);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /first-parent の祖先でない/);
    const r2 = check('--ref', 'no-such-ref');
    assert.equal(r2.status, 1);
    assert.match(r2.stderr, /--ref の commit が無い/);
});

// --- bin/devc exec（偽の docker） ---------------------------------------------------

// 偽の docker。ps は FAKE_APP を返し、exec は受けた引数を FAKE_LOG に書いてから、手元でコマンドを流す。
// 本物の docker exec と同じく、ホストの環境は -e NAME で名前を渡したものだけがコンテナに届く。
const FAKE_DOCKER_EXEC = `
case "$1" in
  ps)
    case "$*" in
      *"devcontainer.local_folder=$FAKE_WS "*) if [ -n "$FAKE_APP" ]; then echo "$FAKE_APP"; fi ;;
    esac ;;
  exec)
    echo "$*" >> "$FAKE_LOG"
    shift
    pass=""; wd=""
    while :; do
      case "$1" in
        -e) pass="$pass $2"; shift 2 ;;
        -w) wd="$2"; shift 2 ;;
        -i|-t|-it) shift ;;
        *) break ;;
      esac
    done
    [ "$1" = "$FAKE_APP" ] || { echo "no such container: $1" >&2; exit 125; }
    shift
    envs=""
    for n in $pass; do eval "v=\\\${$n-}"; envs="$envs $n=$v"; done
    cd "$FAKE_CWD" && exec env -i PATH=/usr/bin:/bin FAKE_WD="$wd" $envs "$@" ;;
esac
`;

const setupExec = (t, {app = 'c-app', token = 'dummy-read-token'} = {}) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-exec-'));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    const bin = path.join(dir, 'bin');
    const ws = path.join(dir, 'smalruby3-editor');
    const home = path.join(dir, 'home');
    const log = path.join(dir, 'docker.log');
    mkdirSync(bin);
    mkdirSync(path.join(ws, '.devcontainer'), {recursive: true});
    mkdirSync(path.join(home, '.config', 'smalruby-gh'), {recursive: true});
    if (token !== null) writeFileSync(path.join(home, '.config', 'smalruby-gh', 'container-token'), `${token}\n`);
    writeExec(bin, 'docker', FAKE_DOCKER_EXEC);
    const exec = (...args) =>
        spawnSync(DEVC, ['exec', '--workspace', ws, ...args], {
            encoding: 'utf8',
            input: '',
            env: {
                PATH: `${bin}:/usr/bin:/bin`,
                HOME: home,
                FAKE_APP: app,
                FAKE_WS: realpathSync(ws),
                FAKE_LOG: log,
                FAKE_CWD: dir,
            },
        });
    const dockerLog = () => {
        try {
            return readFileSync(log, 'utf8');
        } catch {
            return '';
        }
    };
    return {exec, dockerLog};
};

test('devc exec runs the command in /app of the app container and passes GH_TOKEN by name only', (t) => {
    const {exec, dockerLog} = setupExec(t);
    const r = exec('--', 'sh', '-c', 'echo "wd=$FAKE_WD"; printf %s "$GH_TOKEN" | wc -c');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /wd=\/app/);
    assert.match(r.stdout, /^\s*16\s*$/m, 'GH_TOKEN reaches the command');
    const log = dockerLog();
    assert.match(log, /^exec -i -e GH_TOKEN -w \/app c-app sh -c /m);
    assert.doesNotMatch(log, /dummy-read-token/, 'the value is not on the docker command line');
    assert.doesNotMatch(log, /-t\b/, 'no -t without a terminal');
    assert.doesNotMatch(r.stdout + r.stderr, /dummy-read-token/);
});

test('devc exec returns the exit code of the command', (t) => {
    const {exec} = setupExec(t);
    const r = exec('--', 'sh', '-c', 'echo out; echo err >&2; exit 7');
    assert.equal(r.status, 7);
    assert.equal(r.stdout, 'out\n');
    assert.equal(r.stderr, 'err\n');
});

test('devc exec stops with a reason when the container is not running (it does not start it)', (t) => {
    const {exec, dockerLog} = setupExec(t, {app: ''});
    const r = exec('--', 'true');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /コンテナが動いていない（bin\/devc up）/);
    assert.equal(dockerLog(), '', 'docker exec is not called');
});

test('devc exec needs a command after --', (t) => {
    const {exec, dockerLog} = setupExec(t);
    for (const args of [[], ['--'], ['true']]) {
        const r = exec(...args);
        assert.equal(r.status, 2, `args: ${args.join(' ')}`);
        assert.match(r.stderr, /bin\/devc exec \[--workspace <dir>\] -- <cmd/);
    }
    assert.equal(dockerLog(), '');
});

test('devc exec stops when the read-only token is missing', (t) => {
    const {exec, dockerLog} = setupExec(t, {token: null});
    const r = exec('--', 'true');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /読むだけのトークンが無い/);
    assert.equal(dockerLog(), '');
});

test('devc rejects -- <cmd...> on subcommands other than exec', (t) => {
    const {dockerLog} = setupExec(t);
    for (const cmd of ['up', 'enter', 'status', 'stop']) {
        const r = spawnSync(DEVC, [cmd, '--', 'true'], {encoding: 'utf8', input: '', env: {PATH: '/usr/bin:/bin'}});
        assert.equal(r.status, 2, `cmd: ${cmd}`);
        assert.match(r.stderr, /知らない引数: -- true（-- <cmd\.\.\.> は bin\/devc exec だけ）/);
    }
    assert.equal(dockerLog(), '');
});

// --- プロキシを待つ・つながらないときを「拒んだ」と数えない（#4676） ----------------------

// example.com への curl の回数を数え、最初の n 回は「プロキシにつながらない」（rc=7）にする偽の curl。
const lateProxyCurl = (countFile, n) => `
case " $* " in
  *" --noproxy "*|*" -6 "*) ;;
  *example.com*)
    c=$(cat "${countFile}" 2>/dev/null || echo 0); c=$((c + 1)); echo "$c" > "${countFile}"
    if [ "$c" -le ${n} ]; then printf '000 000'; echo "curl: (7) Failed to connect to proxy port 3128" >&2; exit 7; fi
    printf '000 000'; echo "curl: (56) Recv failure: Connection reset by peer" >&2; exit 56 ;;
esac
${GOOD.curl}`;

test('verify-egress.sh waits for the proxy to open, then checks (#4676)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'verify-egress-late-'));
    try {
        const r = runInner({curl: lateProxyCurl(path.join(dir, 'count'), 2)}, ['--proxy-wait', '10']);
        assert.equal(r.status, 0, r.stdout);
        assert.match(r.stdout, /プロキシが答えるまで \d+ 秒待った/);
        assert.match(r.stdout, /^ok: プロキシ経由の https:\/\/example\.com を拒む（プロキシが切った/m);
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
});

test('verify-egress.sh gives up after --proxy-wait and fails when the proxy never opens (#4676)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'verify-egress-never-'));
    try {
        const started = Date.now();
        const r = runInner({curl: lateProxyCurl(path.join(dir, 'count'), 1000)}, ['--proxy-wait', '2']);
        assert.equal(r.status, 1, r.stdout);
        assert.ok(Date.now() - started < 10000, 'it stops waiting');
        assert.match(r.stdout, /^NG: プロキシにつながらず、https:\/\/example\.com を拒むかを確かめられない/m);
        assert.doesNotMatch(r.stdout, /^ok: プロキシ経由の https:\/\/example\.com を拒む/m);
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
});

test('verify-egress.sh does not count "cannot reach the proxy" as a refusal (#4676)', () => {
    for (const rc of [5, 7, 28]) {
        const r = runInner(
            {
                curl: `case " $* " in *" --noproxy "*|*" -6 "*) ;; *example.com*) printf '000 000'; exit ${rc} ;; esac
${GOOD.curl}`,
            },
            ['--proxy-wait', '0'],
        );
        assert.equal(r.status, 1, `rc=${rc}: ${r.stdout}`);
        assert.match(r.stdout, /^NG: プロキシにつながらず/m, `rc=${rc}`);
    }
});

test('verify-egress.sh accepts the proxy cutting the CONNECT (curl rc=56), as squid does', () => {
    const r = runInner({
        curl: `case " $* " in *" --noproxy "*|*" -6 "*) ;; *example.com*) printf '000 000'; exit 56 ;; esac
${GOOD.curl}`,
    });
    assert.equal(r.status, 0, r.stdout);
});

// --- 設定の指紋（#4676） -------------------------------------------------------------

// bin/devc の関数だけを取り出して流す（bin/devc は全体を動かすと docker と devcontainer CLI が要る）。
const devcFunctions = (from, to) => {
    const s = readFileSync(DEVC, 'utf8');
    const a = s.indexOf(`${from}() {`);
    const b = s.indexOf(`${to}() {`, a);
    assert.ok(a >= 0 && b > a, `${from}..${to}`);
    return s.slice(a, b);
};
const fpStrip = (kind, input) => {
    const r = spawnSync('bash', ['-c', `${devcFunctions('fp_strip', 'load_extra_compose_files')}\nfp_strip ${kind}`], {
        input,
        encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
};

test('the fingerprint ignores comment lines and blank lines (#4676)', () => {
    const compose = 'services:\n  app:\n    image: x\n';
    assert.equal(fpStrip('yaml', `# head\n${compose}\n    # note\n`), fpStrip('yaml', compose));
    assert.notEqual(fpStrip('yaml', compose), fpStrip('yaml', compose.replace('image: x', 'image: y')));
    const docker = 'FROM x\nRUN a\n';
    assert.equal(fpStrip('dockerfile', `# what\n\n${docker}# end\n`), fpStrip('dockerfile', docker));
    assert.equal(fpStrip('jsonc', '{\n  // c\n  "a": 1\n}\n'), fpStrip('jsonc', '{\n  "a": 1\n}\n'));
});

test('the fingerprint keeps the "#" that has meaning (#4676)', () => {
    assert.match(fpStrip('dockerfile', '# syntax=docker/dockerfile:1\nFROM x\n'), /^# syntax=docker\/dockerfile:1$/m);
    const here = 'FROM x\nCOPY <<EOF /etc/conf\n# a setting\nEOF\nRUN <<-SH\n\t# in a script\n\tSH\n# gone\n';
    const out = fpStrip('dockerfile', here);
    assert.match(out, /^# a setting$/m);
    assert.match(out, /^\t# in a script$/m);
    assert.doesNotMatch(out, /^# gone$/m);
    const block = 'x:\n  command: |\n    # kept in the string\n\n    run\n  # gone\n  y: 1\n';
    const outYaml = fpStrip('yaml', block);
    assert.match(outYaml, /^ {4}# kept in the string$/m);
    assert.doesNotMatch(outYaml, /# gone/);
});

// 一時の git（ホスト用の clone）と控えで、bin/devc の指紋の関数を流す。
const setupFingerprint = (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-fp-'));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    const origin = path.join(dir, 'origin.git');
    const seed = path.join(dir, 'seed');
    const host = path.join(dir, 'host');
    const conf = path.join(dir, 'conf');
    mkdirSync(conf);
    git(dir, 'init', '-q', '--bare', origin);
    git(dir, 'init', '-q', '-b', 'develop', seed);
    mkdirSync(path.join(seed, '.devcontainer'));
    const commit = (compose, dockerfile) => {
        writeFileSync(path.join(seed, '.devcontainer', 'compose.yml'), compose);
        writeFileSync(path.join(seed, 'Dockerfile'), dockerfile);
        git(seed, 'add', '.');
        git(seed, 'commit', '-q', '-m', 'c');
        git(seed, 'push', '-q', origin, 'develop');
    };
    commit('# v1\nservices:\n  app: {}\n', 'FROM x\n');
    git(dir, 'clone', '-q', '-b', 'develop', origin, host);
    const mounts = path.join(conf, 'compose.mounts.yml');
    writeFileSync(mounts, 'services:\n  app: {}\n');
    writeFileSync(path.join(conf, 'devcontainer.json'), '{"dockerComposeFile": ["x"]}\n');
    const cli = path.join(dir, 'devcontainer');
    writeFileSync(
        cli,
        `#!/bin/sh\necho '${JSON.stringify({configuration: {dockerComposeFile: ['/ws/.devcontainer/compose.yml', mounts]}})}'\n`,
    );
    chmodSync(cli, 0o755);
    const lock = path.join(conf, 'devcontainer-lock.json');
    const fns = devcFunctions('fp_strip', 'shared_diffs');
    const run = (script) => {
        git(host, 'fetch', '-q', 'origin');
        const r = spawnSync(
            'bash',
            [
                '-c',
                `set -euo pipefail
HOST_CLONE='${host}'; WS_REAL=/ws; TRUSTED_JSON='${conf}/devcontainer.json'; LOCKFILE='${lock}'; DEVC_CLI='${cli}'
${fns}
load_extra_compose_files
${script}`,
            ],
            {encoding: 'utf8', env: gitEnv},
        );
        assert.equal(r.status, 0, r.stderr);
        return r.stdout.trim();
    };
    return {commit, run, lock};
};

test('a container made with the old fingerprint is not asked to rebuild for a comment-only change (#4676)', (t) => {
    const {commit, run, lock} = setupFingerprint(t);
    // 前の計算で、最初の up（lockfile ができる前）に保存した指紋
    const oldStamp = run('config_fingerprint legacy origin/develop nolock');
    writeFileSync(lock, '{"features":{}}\n');
    commit('# v2: only the comment changed\nservices:\n  app: {}\n', '# a comment\nFROM x\n');
    const fp = run('config_fingerprint');
    assert.notEqual(oldStamp, fp);
    assert.equal(run(`legacy_stamp_ok '${oldStamp}' '${fp}' && echo yes || echo no`), 'yes');
    // 効き目のある変更なら、これまでどおり作り直しを求める
    commit('# v3\nservices:\n  app: {cap_add: [NET_ADMIN]}\n', 'FROM x\n');
    const fp3 = run('config_fingerprint');
    assert.equal(run(`legacy_stamp_ok '${oldStamp}' '${fp3}' && echo yes || echo no`), 'no');
    // 知らない指紋も受けつけない
    assert.equal(run(`legacy_stamp_ok deadbeef '${fp}' && echo yes || echo no`), 'no');
});

test('the fingerprint after a comment-only change is the same (no --rebuild) (#4676)', (t) => {
    const {commit, run} = setupFingerprint(t);
    const before = run('config_fingerprint');
    commit('# changed comment\n\nservices:\n  app: {}\n# tail\n', '# hi\nFROM x\n');
    assert.equal(run('config_fingerprint'), before);
    commit('services:\n  app: {image: y}\n', 'FROM x\n');
    assert.notEqual(run('config_fingerprint'), before);
});

test('devc saves the fingerprint computed after devcontainer up (the first up makes the lockfile) (#4676)', () => {
    const s = readFileSync(DEVC, 'utf8');
    const body = s.slice(s.indexOf('cmd_up() {'));
    const up = body.indexOf('"${DEVC_CLI}" "${up_args[@]}"');
    const save = body.indexOf('config_fingerprint >"${STAMP_FILE}"');
    assert.ok(up > 0 && save > up, 'the fingerprint is computed again after up');
    assert.doesNotMatch(body, /echo "\$\{fp\}" >"\$\{STAMP_FILE\}"\n\s*fi\n\n\s*echo "devc: 起動した/);
});

// --- トンネルを見失わない（#4676） ----------------------------------------------------

const setupTunnel = (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-tunnel-'));
    const procs = [];
    t.after(() => {
        for (const p of procs) {
            try {
                process.kill(p.pid);
            } catch {
                // もう止まっている
            }
        }
        rmSync(dir, {recursive: true, force: true});
    });
    const bin = path.join(dir, 'bin');
    const ws = path.join(dir, 'smalruby3-editor');
    const home = path.join(dir, 'home');
    mkdirSync(bin);
    mkdirSync(path.join(ws, '.devcontainer'), {recursive: true});
    mkdirSync(home);
    writeExec(bin, 'docker', 'exit 0');
    const fakeTunnel = path.join(dir, 'devc-tunnel.mjs');
    writeFileSync(fakeTunnel, 'setInterval(() => {}, 1000);\n');
    const wsReal = realpathSync(ws);
    const spawnTunnel = (...args) => {
        const p = spawn(process.execPath, [fakeTunnel, '--workspace-folder', wsReal, ...args], {stdio: 'ignore'});
        procs.push(p);
        return p;
    };
    const devc = (...args) =>
        spawnSync(DEVC, [...args, '--workspace', ws], {
            encoding: 'utf8',
            input: '',
            env: {PATH: `${bin}:/usr/bin:/bin`, HOME: home},
        });
    const pidFile = path.join(home, '.config', 'smalruby-devcontainer', 'state', 'devc-tunnel-smalruby3-editor_devcontainer.pid');
    const alive = (p) => {
        try {
            process.kill(p.pid, 0);
            return true;
        } catch {
            return false;
        }
    };
    return {spawnTunnel, devc, pidFile, alive};
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('devc finds a running tunnel when its pid file is gone, and keeps the pid where it is not cleaned (#4676)', async (t) => {
    const {spawnTunnel, devc, pidFile, alive} = setupTunnel(t);
    const tunnel = spawnTunnel('-L', '8601', '-L', '8787');
    await sleep(300);
    const st = devc('status');
    assert.match(st.stdout, new RegExp(`^tunnel\\trunning\\tpid ${tunnel.pid}$`, 'm'), st.stdout + st.stderr);
    assert.equal(readFileSync(pidFile, 'utf8').trim(), String(tunnel.pid));
    const stop = devc('stop');
    assert.equal(stop.status, 0, stop.stderr);
    await sleep(300);
    assert.equal(alive(tunnel), false, 'the tunnel is stopped');
    assert.match(devc('status').stdout, /^tunnel\tstopped$/m);
});

test('devc does not trust a pid file that points to another process (#4676)', async (t) => {
    const {spawnTunnel, devc, pidFile, alive} = setupTunnel(t);
    const other = spawnTunnel('--other');
    await sleep(300);
    mkdirSync(path.dirname(pidFile), {recursive: true});
    writeFileSync(pidFile, `${other.pid}\n`);
    assert.match(devc('status').stdout, /^tunnel\tstopped$/m);
    devc('stop');
    await sleep(300);
    assert.equal(alive(other), true, 'a process that is not our tunnel is not stopped');
});

test('devc enter goes in even when the tunnel does not start (#4676)', () => {
    const s = readFileSync(DEVC, 'utf8');
    assert.match(s, /enter\)\n\s*start_tunnel_if_needed soft/);
    assert.match(s, /トンネル無しで入る/);
});

// --- 起動のときの案内 -----------------------------------------------------------------

test('devc up says how to watch the progress before devcontainer up', () => {
    const s = readFileSync(DEVC, 'utf8');
    const body = s.slice(s.indexOf('cmd_up() {'));
    const watch = body.indexOf('tail -f ${log}');
    const up = body.indexOf('"${DEVC_CLI}" "${up_args[@]}"');
    assert.ok(watch > 0 && watch < up, 'the progress hint comes before devcontainer up');
});

test('devc puts the managed settings of Claude from origin/develop before devcontainer up', () => {
    const s = readFileSync(DEVC, 'utf8');
    const body = s.slice(s.indexOf('cmd_up() {'));
    const put = body.indexOf('put_claude_settings\n');
    assert.ok(put > body.indexOf('check_shared_checkout\n') && put < body.indexOf('"${DEVC_CLI}" "${up_args[@]}"'));
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-claude-'));
    try {
        const r = spawnSync(
            'bash',
            [
                '-c',
                `set -euo pipefail\ngit() { [ "$*" = "-C /clone show origin/develop:.devcontainer/claude-managed-settings.json" ] && echo '{"a":1}'; }\nHOST_CLONE=/clone\nCONF_DIR='${dir}'\nfail() { echo "$*" >&2; exit 1; }\n${devcFunctions('put_claude_settings', 'has_tty')}\nput_claude_settings`,
            ],
            {encoding: 'utf8'},
        );
        assert.equal(r.status, 0, r.stderr);
        assert.equal(readFileSync(path.join(dir, 'claude-code', 'managed-settings.json'), 'utf8'), '{"a":1}\n');
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
});
