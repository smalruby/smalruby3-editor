'use strict';
// 手元の dev server をコンテナで 1 つまでにする番人（#5567）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const {
    parseDevServerArgs, planDevServerStart, isWebpackServerProcess, MAX_MINUTES,
} = require('../src/dev-server');
const { runGuard, queryGuard, requestStop } = require('../src/dev-server-io');

const WT = '/app/.autopilot-worktrees/issue-10';
const OTHER = '/app/.autopilot-worktrees/issue-20';
const plenty = { memAvailableMb: 6000 };

test('parseDevServerArgs: 既定は 8601・15 分。15 分より長くはできない', () => {
    assert.deepEqual(parseDevServerArgs(['start']), { command: 'start', port: 8601, minutes: MAX_MINUTES });
    assert.deepEqual(parseDevServerArgs(['start', '--port', '8701', '--minutes', '5']), { command: 'start', port: 8701, minutes: 5 });
    assert.throws(() => parseDevServerArgs(['start', '--minutes', '16']), /15/);
    assert.throws(() => parseDevServerArgs(['start', '--minutes', '0']), /minutes/);
    assert.throws(() => parseDevServerArgs(['start', '--port', 'x']), /port/);
    assert.throws(() => parseDevServerArgs(['start', '--foo']), /--foo/);
    assert.throws(() => parseDevServerArgs([]), /start/);
});

test('isWebpackServerProcess: webpack の本体だけ。コマンドに名前が出るだけのシェルは数えない', () => {
    assert.equal(isWebpackServerProcess('webpack'), true);
    assert.equal(isWebpackServerProcess('node /app/node_modules/.bin/webpack serve --port 8601'), true);
    assert.equal(isWebpackServerProcess('/bin/bash -c for p in x; do grep "webpack serve"; done'), false);
    assert.equal(isWebpackServerProcess('npm start'), false);
    assert.equal(isWebpackServerProcess(null), false);
});

test('planDevServerStart: 空いていれば起動・自分のものが動いていれば使い回す', () => {
    assert.equal(planDevServerStart({ holder: null, procs: [], worktree: WT, ...plenty }).action, 'start');
    const holder = { worktree: WT, port: 8601, expiresAt: 600000 };
    assert.equal(planDevServerStart({ holder, procs: [], worktree: WT, now: 0, ...plenty }).action, 'reuse');
});

test('planDevServerStart: ほかの作業場が使っていれば断り、だれが・あと何分かを出す', () => {
    const holder = { worktree: OTHER, port: 8601, expiresAt: 7 * 60000 };
    const r = planDevServerStart({ holder, procs: [], worktree: WT, now: 0, ...plenty });
    assert.equal(r.action, 'refuse');
    assert.match(r.text, /issue-20/);
    assert.match(r.text, /あと 7 分/);
    assert.match(r.text, /プレビュー/);
});

test('planDevServerStart: 番人の外で動く dev server があっても断る（止めない）', () => {
    const procs = [{ pid: 5, cwd: '/app/packages/scratch-gui', cmd: 'webpack' }];
    const r = planDevServerStart({ holder: null, procs, worktree: WT, now: 0, ...plenty });
    assert.equal(r.action, 'refuse');
    assert.match(r.text, /\/app\/packages\/scratch-gui/);
    assert.deepEqual(r.stopPids, []);
});

test('planDevServerStart: 自分の作業場に残った webpack は止めてから起動する。似た名前の作業場は自分ではない', () => {
    const own = { pid: 6, cwd: `${WT}/packages/scratch-gui`, cmd: 'webpack' };
    const r = planDevServerStart({ holder: null, procs: [own], worktree: WT, now: 0, ...plenty });
    assert.equal(r.action, 'start');
    assert.deepEqual(r.stopPids, [6]);
    const near = { pid: 7, cwd: `${WT}0/packages/scratch-gui`, cmd: 'webpack' };
    assert.equal(planDevServerStart({ holder: null, procs: [near], worktree: WT, now: 0, ...plenty }).action, 'refuse');
});

test('planDevServerStart: 空きメモリが足りなければ起動しない・分からなければ起動する', () => {
    const base = { holder: null, procs: [], worktree: WT, now: 0 };
    const r = planDevServerStart({ ...base, memAvailableMb: 1500 });
    assert.equal(r.action, 'refuse');
    assert.match(r.text, /メモリ/);
    assert.equal(planDevServerStart({ ...base, memAvailableMb: null }).action, 'start');
});

// --- 番人の本体（本物のプロセスとポートで確かめる） ---

const freePort = () => new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (fn, ms = 8000) => {
    for (const end = Date.now() + ms; Date.now() < end;) { if (await fn()) return true; await sleep(50); }
    return false;
};
// 子を 1 つ持つ、止まりにくい偽の dev server（npm → webpack の形）
const FAKE = `const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1e3)']);`
    + `require('fs').writeFileSync(process.argv[1], String(c.pid)); setInterval(()=>{},1e3)`;

async function startFake(t, extra = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-server-'));
    const pidFile = path.join(dir, 'pid');
    const lockPort = await freePort();
    const guard = await runGuard({
        lockPort, worktree: WT, port: 8601, ms: 60000, cwd: dir,
        command: [process.execPath, ['-e', FAKE, pidFile]], ...extra,
    });
    t.after(async () => { await guard.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
    assert.ok(await until(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8')));
    return { guard, lockPort, grandchild: Number(fs.readFileSync(pidFile, 'utf8')) };
}

test('runGuard: 持ち主と期限を答え、2 つ目の番人は立てられない', async (t) => {
    const { lockPort } = await startFake(t);
    const holder = await queryGuard({ lockPort });
    assert.equal(holder.worktree, WT);
    assert.ok(holder.expiresAt > Date.now());
    await assert.rejects(runGuard({ lockPort, worktree: OTHER, port: 8602, ms: 1000, cwd: '/', command: ['true', []] }), /EADDRINUSE/);
});

test('runGuard: 期限が来ると孫のプロセスまで止め、鍵が外れる', async (t) => {
    const { guard, lockPort, grandchild } = await startFake(t, { ms: 1500 });
    assert.equal(await guard.done, 'expired');
    assert.ok(await until(() => !alive(grandchild)));
    assert.equal(await queryGuard({ lockPort }), null);
});

test('runGuard: 止められるのは持ち主の作業場だけ', async (t) => {
    const { guard, lockPort, grandchild } = await startFake(t);
    assert.equal((await requestStop({ lockPort, worktree: OTHER })).ok, false);
    assert.equal(alive(grandchild), true);
    assert.equal((await requestStop({ lockPort, worktree: WT })).ok, true);
    assert.equal(await guard.done, 'stopped');
    assert.ok(await until(() => !alive(grandchild)));
});

test('runGuard: dev server が自分で終わると、番人も終わって鍵が外れる', async (t) => {
    const lockPort = await freePort();
    const guard = await runGuard({
        lockPort, worktree: WT, port: 8601, ms: 60000, cwd: os.tmpdir(), command: [process.execPath, ['-e', '']],
    });
    t.after(() => guard.stop());
    assert.equal(await guard.done, 'exited');
    assert.equal(await queryGuard({ lockPort }), null);
});

test('queryGuard: 関係ないものがポートを使っていたら、空きとは言わない', async (t) => {
    const s = require('node:http').createServer((q, r) => r.end('hello'));
    await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
    t.after(() => s.close());
    await assert.rejects(queryGuard({ lockPort: s.address().port }), /番人ではない/);
});
