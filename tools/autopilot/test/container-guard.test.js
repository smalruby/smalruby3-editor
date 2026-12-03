'use strict';
// devcontainer の外（ホスト）では autopilot を起動しない（#2923）。
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { containerGuard, CONTAINER_GUARD_EXIT_CODE } = require('../src/phases');
const { main } = require('../src/cli');

test('containerGuard: /.dockerenv があればコンテナの中', () => {
    const r = containerGuard({ dockerenvExists: true, env: {} });
    assert.equal(r.inside, true);
    assert.equal(r.reason, null);
});

test('containerGuard: DEVPOD=true ならコンテナの中', () => {
    assert.equal(containerGuard({ dockerenvExists: false, env: { DEVPOD: 'true' } }).inside, true);
});

test('containerGuard: REMOTE_CONTAINERS=true ならコンテナの中', () => {
    assert.equal(containerGuard({ dockerenvExists: false, env: { REMOTE_CONTAINERS: 'true' } }).inside, true);
});

test('containerGuard: どの印も無ければ外。理由を返す', () => {
    const r = containerGuard({ dockerenvExists: false, env: { HOME: '/Users/x' } });
    assert.equal(r.inside, false);
    assert.match(r.reason, /devcontainer/);
    assert.match(r.reason, /host-handoff\.md/);
});

test('containerGuard: true 以外の値（false・1・空）は印とみなさない', () => {
    for (const v of ['false', '1', '', 'TRUE ']) {
        assert.equal(containerGuard({ dockerenvExists: false, env: { DEVPOD: v, REMOTE_CONTAINERS: v } }).inside, false, v);
    }
});

test('containerGuard: 外せる口（環境変数）を作らない', () => {
    const env = { AUTOPILOT_ALLOW_HOST: '1', AUTOPILOT_SKIP_CONTAINER_CHECK: '1', CI: 'true' };
    assert.equal(containerGuard({ dockerenvExists: false, env }).inside, false);
});

test('containerGuard: 引数が無くても外として扱う（安全側）', () => {
    assert.equal(containerGuard().inside, false);
    assert.equal(containerGuard({}).inside, false);
});

test('cli: コンテナの外では daemon を起動せず、理由を出して止まる', async () => {
    const errs = [];
    let started = false;
    const code = await main(['daemon', '--once'], {
        dockerenvExists: () => false,
        env: {},
        stderr: (s) => errs.push(s),
        startDaemon: async () => { started = true; },
    });
    assert.equal(code, CONTAINER_GUARD_EXIT_CODE);
    assert.equal(started, false);
    assert.match(errs.join(''), /devcontainer/);
});

test('cli: コンテナの中では daemon をいまと同じに起動する', async () => {
    let got = null;
    const code = await main(['daemon', '--port', '9000'], {
        dockerenvExists: () => true,
        env: {},
        stderr: () => {},
        startDaemon: async (opts) => { got = opts; },
    });
    assert.equal(code, 0);
    assert.equal(got.port, 9000);
});

test('cli: container-check は中なら 0、外なら理由を出して非ゼロ', async () => {
    const errs = [];
    assert.equal(await main(['container-check'], { dockerenvExists: () => true, env: {}, stderr: () => {} }), 0);
    const code = await main(['container-check'], { dockerenvExists: () => false, env: {}, stderr: (s) => errs.push(s) });
    assert.equal(code, CONTAINER_GUARD_EXIT_CODE);
    assert.match(errs.join(''), /devcontainer/);
});

test('cli: コンテナの外では 1 フェーズの実行も止まる', async () => {
    const errs = [];
    const code = await main(['triage', '1', '--dry-run'], {
        dockerenvExists: () => false,
        env: {},
        stderr: (s) => errs.push(s),
    });
    assert.equal(code, CONTAINER_GUARD_EXIT_CODE);
    assert.match(errs.join(''), /devcontainer/);
});

// autopilot-supervise は daemon を起動する前に確かめ、外なら再起動のループに入らない。
// テストの実行環境が外かもしれないので、判定は AUTOPILOT_CONTAINER_CHECK_CMD の seam で差し替える
// （これは判定のコマンドを差し替える試験用の口で、外で起動させる口ではない。既定は cli の container-check）。
function runSupervise(checkCmd, daemonExit = 0) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-guard-'));
    const marker = path.join(dir, 'launched');
    const stub = path.join(dir, 'daemon-stub.sh');
    fs.writeFileSync(stub, `#!/usr/bin/env bash\necho x >> ${marker}\nexit ${daemonExit}\n`, { mode: 0o755 });
    const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    const r = spawnSync(path.join(repo, 'tools/autopilot/bin/autopilot-supervise'), [], {
        encoding: 'utf8',
        env: {
            ...process.env,
            AUTOPILOT_LOG: path.join(dir, 'daemon.log'),
            AUTOPILOT_DAEMON_CMD: stub,
            AUTOPILOT_CONTAINER_CHECK_CMD: checkCmd,
        },
    });
    const launched = fs.existsSync(marker);
    const launches = launched ? fs.readFileSync(marker, 'utf8').split('\n').filter(Boolean).length : 0;
    fs.rmSync(dir, { recursive: true, force: true });
    return { status: r.status, out: r.stdout + r.stderr, launched, launches };
}

test('autopilot-supervise: 判定が外なら daemon を起動せずに止まる', () => {
    const r = runSupervise('false');
    assert.notEqual(r.status, 0);
    assert.equal(r.launched, false);
    assert.match(r.out, /起動しません/);
});

test('autopilot-supervise: 判定が中なら daemon を起動する', () => {
    const r = runSupervise('true');
    assert.equal(r.status, 0);
    assert.equal(r.launched, true);
});

test('autopilot-supervise: daemon が exit 78（コンテナの外）なら再起動しない', () => {
    const r = runSupervise('true', CONTAINER_GUARD_EXIT_CODE);
    assert.notEqual(r.status, 0);
    assert.equal(r.launches, 1);
    assert.match(r.out, /exit 78/);
});

// worker（root）が firewall を消せないよう、supervisor は CAP_NET_ADMIN を bounding set から外してから
// daemon を起動する（脅威の洗い出しの T16）。権限を持たない環境（CI など）では確かめようがないので飛ばす。
const canDropNetAdmin = spawnSync('bash', ['-c', 'command -v setpriv && capsh --has-b=cap_net_admin'], {
    stdio: 'ignore',
}).status === 0;
test('autopilot-supervise: daemon から CAP_NET_ADMIN を外す', { skip: !canDropNetAdmin }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-caps-'));
    const marker = path.join(dir, 'caps');
    const stub = path.join(dir, 'daemon-stub.sh');
    fs.writeFileSync(
        stub,
        `#!/usr/bin/env bash\nif capsh --has-b=cap_net_admin >/dev/null 2>&1; then echo kept; else echo dropped; fi > ${marker}\n`,
        { mode: 0o755 },
    );
    const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    spawnSync(path.join(repo, 'tools/autopilot/bin/autopilot-supervise'), [], {
        encoding: 'utf8',
        env: {
            ...process.env,
            AUTOPILOT_LOG: path.join(dir, 'daemon.log'),
            AUTOPILOT_DAEMON_CMD: stub,
            AUTOPILOT_CONTAINER_CHECK_CMD: 'true',
        },
    });
    const got = fs.readFileSync(marker, 'utf8').trim();
    fs.rmSync(dir, { recursive: true, force: true });
    assert.equal(got, 'dropped');
});
