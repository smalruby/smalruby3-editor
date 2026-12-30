'use strict';
// コンテナで 1 つのブラウザを使い回し、同時に開く数に上限を付ける（#5575）
const { test } = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { setTimeout: sleep } = require('node:timers/promises');
const { createLimiter, isShareableLaunch, withSharedBrowserHook } = require('../src/shared-browser');
const { serve, acquire, queryStatus } = require('../src/shared-browser-io');
const { patchChromium } = require('../src/shared-browser-hook');

test('isShareableLaunch: ふつうの headless だけを使い回す。特別な引数・目に見える起動は自分で起動する', () => {
    for (const o of [undefined, {}, { headless: true }, { headless: true, channel: undefined, slowMo: 0 },
        { args: ['--enable-unsafe-swiftshader', '--mute-audio'] }, { args: ['--disable-dev-shm-usage'], proxy: { server: 'http://proxy:3128' } }]) {
        assert.equal(isShareableLaunch(o, {}), true, JSON.stringify(o));
    }
    for (const o of [{ headless: false }, { channel: 'chrome' }, { executablePath: '/x' }, { slowMo: 100 },
        { args: ['--disable-web-security'] }, { args: ['--use-fake-device-for-media-stream'] }]) {
        assert.equal(isShareableLaunch(o, {}), false, JSON.stringify(o));
    }
    assert.equal(isShareableLaunch({}, { AUTOPILOT_SHARED_BROWSER: 'off' }), false);
});

test('withSharedBrowserHook: 前からある NODE_OPTIONS を残し、二重に足さない', () => {
    const a = withSharedBrowserHook({ X: '1' }, '/t/hook.js');
    assert.deepEqual(a, { X: '1', NODE_OPTIONS: '--require /t/hook.js' });
    const b = withSharedBrowserHook({ NODE_OPTIONS: '--max-old-space-size=4000' }, '/t/hook.js');
    assert.equal(b.NODE_OPTIONS, '--max-old-space-size=4000 --require /t/hook.js');
    assert.equal(withSharedBrowserHook(b, '/t/hook.js').NODE_OPTIONS, b.NODE_OPTIONS);
});

test('createLimiter: 使う人の上限を超えたら待ち、先に来た順に進む', () => {
    const l = createLimiter({ maxSessions: 1, maxPages: 6, pagesPerSession: 3 });
    assert.equal(l.requestSession('a'), true);
    assert.equal(l.requestSession('b'), false);
    assert.equal(l.requestSession('c'), false);
    assert.deepEqual(l.end('a'), [{ id: 'b', kind: 'session' }]);
    // 待っているあいだにいなくなった人は飛ばす
    assert.deepEqual(l.end('c'), []);
    assert.deepEqual(l.end('b'), []);
    assert.equal(l.status().sessions, 0);
});

test('createLimiter: 画面の数は、全体と 1 人の両方の上限で待つ', () => {
    const l = createLimiter({ maxSessions: 3, maxPages: 3, pagesPerSession: 2 });
    l.requestSession('a'); l.requestSession('b');
    assert.equal(l.requestPage('a'), true);
    assert.equal(l.requestPage('a'), true);
    assert.equal(l.requestPage('a'), false); // 1 人 2 枚まで
    assert.equal(l.requestPage('b'), true);
    assert.equal(l.requestPage('b'), false); // 全体 3 枚まで
    // b が閉じると全体は空くが、a は自分の上限のまま。後ろの b が先に進む
    assert.deepEqual(l.releasePage('b'), [{ id: 'b', kind: 'page' }]);
    // a がいなくなると、a の 2 枚と待ちが消える
    assert.deepEqual(l.end('a'), []);
    assert.deepEqual(l.status(), { sessions: 1, pages: 1, waiting: 0 });
});

test('createLimiter: force は上限を超えて通す（待ちすぎて止まらないため）', () => {
    const l = createLimiter({ maxSessions: 1, maxPages: 1, pagesPerSession: 1 });
    l.requestSession('a'); l.requestSession('b');
    assert.equal(l.force('b', 'session'), true);
    assert.equal(l.force('b', 'session'), false); // もう待っていない
    assert.deepEqual(l.status(), { sessions: 2, pages: 0, waiting: 0 });
});

test('createLimiter: 1 つの作業が並べられるのは 2 本まで。後ろのほかの作業が先に進む', () => {
    const l = createLimiter({ maxSessions: 3, sessionsPerOwner: 2 });
    assert.equal(l.requestSession('a1', { owner: '1', proc: 11 }), true);
    assert.equal(l.requestSession('a2', { owner: '1', proc: 12 }), true);
    assert.equal(l.requestSession('a3', { owner: '1', proc: 13 }), false); // 全体は空いているが、作業 1 は 2 本まで
    assert.equal(l.requestSession('b1', { owner: '2', proc: 21 }), true);
    assert.deepEqual(l.end('a1').map((x) => x.id), ['a3']);
});

test('createLimiter: 同じスクリプトの 2 つめのブラウザは待たせず、1 本と数える', () => {
    const l = createLimiter({ maxSessions: 1, sessionsPerOwner: 1 });
    assert.equal(l.requestSession('teacher', { owner: '1', proc: 11 }), true);
    assert.equal(l.requestSession('student', { owner: '1', proc: 11 }), true);
    assert.equal(l.requestSession('other', { owner: '1', proc: 12 }), false);
    assert.deepEqual(l.end('teacher'), []); // まだ student が使っている
    assert.deepEqual(l.end('student').map((x) => x.id), ['other']);
    // 2 つのブラウザのどちらかで開いていれば、画面を持っている
    const m = createLimiter();
    m.requestSession('t', { owner: '1', proc: 11 }); m.requestSession('s', { owner: '1', proc: 11 });
    m.requestPage('t');
    assert.equal(m.holdsPage('s'), true);
    m.releasePage('t');
    assert.equal(m.holdsPage('s'), false);
});

const freePort = () => new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
async function startServer(t, extra = {}) {
    const lockPort = await freePort();
    const browsers = [];
    const launch = async () => {
        const b = { ws: `ws://fake/${browsers.length}`, closed: false, onClose: null, close: async () => { b.closed = true; } };
        browsers.push(b);
        return b;
    };
    const server = await serve({ lockPort, launch, limits: { maxSessions: 1, maxPages: 2, pagesPerSession: 2 }, idleMs: 60000, ...extra });
    t.after(() => server.stop());
    return { lockPort, browsers, server };
}

test('serve: 何人来てもブラウザは 1 つ。落ちた人の分は、待っている人に回る', async (t) => {
    const { lockPort, browsers } = await startServer(t);
    const a = await acquire({ lockPort, who: 'a' });
    let got = null;
    const pending = acquire({ lockPort, who: 'b' }).then((x) => { got = x; });
    await sleep(100);
    assert.equal(got, null);
    assert.deepEqual((await queryStatus({ lockPort })).users, ['a']);
    a.end();
    await pending;
    assert.equal(got.ws, a.ws);
    assert.equal(browsers.length, 1);
    got.end();
});

test('serve: ブラウザが落ちたら、次の人のために起動し直す', async (t) => {
    const { lockPort, browsers } = await startServer(t);
    (await acquire({ lockPort, who: 'a' })).end();
    browsers[0].onClose();
    const b = await acquire({ lockPort, who: 'b' });
    assert.equal(b.ws, 'ws://fake/1');
    b.end();
});

test('serve: 待つ時間が上限を超えたら通す', async (t) => {
    const { lockPort } = await startServer(t, { sessionWaitMs: 100, firstPageWaitMs: 100, pageWaitMs: 100 });
    const a = await acquire({ lockPort, who: 'a' });
    const b = await acquire({ lockPort, who: 'b' });
    assert.equal(b.forced, true);
    await a.page(); await a.page();
    assert.equal((await b.page()).forced, true);
    a.end(); b.end();
});

test('serve: まだ画面を開いていないスクリプトは長く待ち、上限を超えない', async (t) => {
    const { lockPort } = await startServer(t, {
        limits: { maxSessions: 3, sessionsPerOwner: 3, maxPages: 1, pagesPerSession: 3 }, pageWaitMs: 50, firstPageWaitMs: 60000,
    });
    const a = await acquire({ lockPort, who: 'a', owner: '1', proc: 1 });
    const b = await acquire({ lockPort, who: 'b', owner: '1', proc: 2 });
    await a.page();
    let got = null;
    const pending = b.page().then((x) => { got = x; });
    assert.equal((await a.page()).forced, true); // 1 枚持って待つ a は、短く待って通る
    await sleep(150);
    assert.equal(got, null);
    a.end();
    await pending;
    assert.equal(got.forced, false);
    b.end();
});

test('serve: だれも使わなくなると、ブラウザを閉じて終わる', async (t) => {
    const { lockPort, browsers, server } = await startServer(t, { idleMs: 100 });
    (await acquire({ lockPort, who: 'a' })).end();
    await server.done;
    assert.equal(browsers[0].closed, true);
    assert.equal(await queryStatus({ lockPort }), null);
});

test('acquire: しくみが無い・起動できないときは失敗を返す（呼ぶ側が自分で起動する）', async () => {
    await assert.rejects(acquire({ lockPort: await freePort(), who: 'a', start: () => {}, startWaitMs: 200 }));
});

function fakeChromium() {
    const calls = [];
    const makePage = () => { const h = []; return { on: () => {}, once: (e, f) => h.push(f), close: async () => h.forEach((f) => f()) }; };
    const makeBrowser = (kind) => {
        const h = [];
        return {
            kind,
            newContext: async () => ({ on: () => {}, newPage: async () => makePage() }),
            once: (e, f) => h.push(f),
            close: async () => h.forEach((f) => f()),
        };
    };
    return {
        calls,
        launch: async (o) => { calls.push(['launch', o]); return makeBrowser('own'); },
        connect: async (ws) => { calls.push(['connect', ws]); return makeBrowser('shared'); },
    };
}

test('patchChromium: 起動の代わりにつなぎ、画面を開く・閉じる・終わるを知らせる', async () => {
    const c = fakeChromium(); const log = [];
    patchChromium(c, {
        env: {},
        acquire: async () => ({ ws: 'ws://x', page: async () => log.push('page'), releasePage: () => log.push('release'), end: () => log.push('end') }),
    });
    const b = await c.launch({ headless: true });
    assert.equal(b.kind, 'shared');
    const p = await (await b.newContext()).newPage();
    await p.close();
    await b.close();
    assert.deepEqual(log, ['page', 'release', 'end']);
});

test('patchChromium: 使い回せないときは、プロキシを足して自分で起動する', async () => {
    const env = { HTTPS_PROXY: 'http://proxy:3128', NO_PROXY: 'localhost' };
    const c = fakeChromium();
    patchChromium(c, { env, acquire: async () => { throw new Error('だめ'); }, warn: () => {} });
    assert.equal((await c.launch({ headless: true })).kind, 'own');
    assert.equal((await c.launch({ args: ['--disable-web-security'] })).kind, 'own');
    assert.deepEqual(c.calls.map(([k, o]) => [k, o.proxy.server]), [['launch', 'http://proxy:3128'], ['launch', 'http://proxy:3128']]);
});

test('hook: --require で読みこむと、import でも require でも chromium.launch が替わる', () => {
    const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
    const { execFileSync } = require('node:child_process');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-hook-'));
    try {
        const core = path.join(dir, 'node_modules', 'playwright-core');
        fs.mkdirSync(core, { recursive: true });
        // 本物の playwright-core と同じ形（import は index.mjs → ./index.js を読む）
        fs.writeFileSync(path.join(core, 'package.json'), JSON.stringify({ name: 'playwright-core', exports: { '.': { import: './index.mjs', require: './index.js' } } }));
        fs.writeFileSync(path.join(core, 'index.mjs'), "import p from './index.js'; export const chromium = p.chromium;");
        fs.writeFileSync(path.join(core, 'index.js'), "module.exports = { chromium: { launch() { return 'own'; }, connect() {} } };");
        fs.writeFileSync(path.join(dir, 'a.mjs'), "import { chromium } from 'playwright-core'; console.log(/isShareableLaunch/.test(chromium.launch));");
        fs.writeFileSync(path.join(dir, 'b.cjs'), "console.log(/isShareableLaunch/.test(require('playwright-core').chromium.launch));");
        const hook = require.resolve('../src/shared-browser-hook');
        for (const f of ['a.mjs', 'b.cjs']) {
            assert.equal(execFileSync(process.execPath, ['--require', hook, f], { cwd: dir, encoding: 'utf8' }).trim(), 'true', f);
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('patchDownload: つないだブラウザでも download.path() でファイルを読める。二重に替えない', async () => {
    const fs = require('node:fs');
    const { patchDownload } = require('../src/shared-browser-hook');
    class Download {
        async path() { throw new Error('Path is not available when connecting remotely'); }

        async saveAs(f) { fs.writeFileSync(f, 'data'); }
    }
    const d = new Download();
    patchDownload(d);
    const { path: patched } = Download.prototype;
    patchDownload(new Download());
    assert.equal(Download.prototype.path, patched);
    const file = await d.path();
    assert.equal(fs.readFileSync(file, 'utf8'), 'data');
    assert.equal(await d.path(), file); // 同じものは 1 回だけ保存する
    fs.rmSync(require('node:path').dirname(file), { recursive: true });
});
