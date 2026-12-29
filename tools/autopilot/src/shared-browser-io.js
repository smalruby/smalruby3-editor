'use strict';
/**
 * 使い回しのブラウザの番人と、番人への頼み方（#5575）。判断は `shared-browser.js`。
 *
 * 番人は 127.0.0.1 の決まったポートで待ち受け、それを「コンテナで 1 つ」の鍵にする（`dev-server-io.js` と同じ考え方）。
 * 使う人は、使っているあいだ接続を 1 本張ったままにする。スクリプトが落ちても接続が切れるので、枠は必ず戻る。
 * やりとりは 1 行 1 つの JSON。
 */
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { createLimiter } = require('./shared-browser');

const LOCK_PORT = 8592;
const GUARD_NAME = 'smalruby-shared-browser';
/**
 * 待つ上限。過ぎたら上限を超えて通す（スクリプトの制限時間を使い切らせない）。
 * 画面を開いたまま次の画面を待つと、待ち合って止まることがあるので、そのときだけ短くする。
 */
const SESSION_WAIT_MS = 4 * 60000;
const FIRST_PAGE_WAIT_MS = 60000;
const PAGE_WAIT_MS = 15000;
/** だれも使わなくなってから終わるまで */
const IDLE_MS = 3 * 60000;

function onLines(socket, fn) {
    let buf = '';
    socket.setEncoding('utf8');
    socket.on('data', (d) => {
        buf += d;
        for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
            const line = buf.slice(0, i);
            buf = buf.slice(i + 1);
            let json = null;
            try { json = JSON.parse(line); } catch { /* 番人の相手ではない */ }
            if (json) fn(json);
            else socket.destroy();
        }
    });
}
const send = (socket, json) => { if (!socket.destroyed) socket.write(`${JSON.stringify(json)}\n`); };

/**
 * 番人を立てる。
 * @param {object} opts
 * @param {number} [opts.lockPort]
 * @param {function(): Promise<{ws: string, close: function(): Promise<void>, onClose: function|null}>} opts.launch
 *   ブラウザを起動する。落ちたら `onClose` を呼ぶ
 * @param {object} [opts.limits]
 * @param {number} [opts.idleMs]
 * @param {number} [opts.sessionWaitMs]
 * @param {number} [opts.firstPageWaitMs] まだ画面を開いていないスクリプトの待ち
 * @param {number} [opts.pageWaitMs]
 * @returns {Promise<{stop: function(): Promise<void>, done: Promise<void>}>} 鍵が取れなければ EADDRINUSE で失敗する
 */
async function serve({
    lockPort = LOCK_PORT, launch, limits, idleMs = IDLE_MS, sessionWaitMs = SESSION_WAIT_MS,
    firstPageWaitMs = FIRST_PAGE_WAIT_MS, pageWaitMs = PAGE_WAIT_MS,
}) {
    const limiter = createLimiter(limits);
    const clients = new Map();
    let nextId = 1;
    let browser = null;
    let idleTimer = null;
    let resolveDone;
    let stopping = null;
    const done = new Promise((resolve) => { resolveDone = resolve; });

    const getBrowser = () => {
        browser ??= launch().then((b) => {
            b.onClose = () => { browser = null; };
            return b;
        }, (e) => { browser = null; throw e; });
        return browser;
    };
    const pass = async (id, kind, forced) => {
        const c = clients.get(id);
        if (!c) return;
        clearTimeout(c.timers[kind].shift());
        if (kind === 'page') { send(c.socket, { ok: true, kind, forced }); return; }
        c.using = true;
        try {
            send(c.socket, { ok: true, kind, forced, ws: (await getBrowser()).ws });
        } catch (e) {
            send(c.socket, { ok: false, kind, error: e.message });
        }
    };
    const passAll = (items) => items.forEach((it) => pass(it.id, it.kind, false));
    const waitMs = (id, kind) => {
        if (kind === 'session') return sessionWaitMs;
        return limiter.holdsPage(id) ? pageWaitMs : firstPageWaitMs;
    };
    const request = (id, kind, who) => {
        const c = clients.get(id);
        const ok = kind === 'session' ? limiter.requestSession(id, who) : limiter.requestPage(id);
        c.timers[kind].push(ok ? null : setTimeout(() => {
            if (limiter.force(id, kind)) pass(id, kind, true);
        }, waitMs(id, kind)));
        if (ok) pass(id, kind, false);
    };
    const armIdle = () => {
        clearTimeout(idleTimer);
        if (!clients.size && !stopping) idleTimer = setTimeout(() => stop(), idleMs);
    };

    const server = net.createServer((socket) => {
        const id = nextId;
        nextId += 1;
        socket.on('error', () => {});
        onLines(socket, (m) => {
            if (m.op === 'status') {
                send(socket, {
                    guard: GUARD_NAME, ...limiter.status(), browser: !!browser, users: [...clients.values()].filter((c) => c.using).map((c) => c.who),
                });
            } else if (m.op === 'session' && !clients.has(id)) {
                clearTimeout(idleTimer);
                clients.set(id, { socket, who: String(m.who || ''), using: false, timers: { session: [], page: [] } });
                request(id, 'session', { owner: m.owner, proc: m.proc });
            } else if (m.op === 'page' && clients.has(id)) request(id, 'page');
            else if (m.op === 'release' && clients.has(id)) passAll(limiter.releasePage(id));
        });
        socket.on('close', () => {
            const c = clients.get(id);
            if (!c) return;
            clients.delete(id);
            [...c.timers.session, ...c.timers.page].forEach((t) => clearTimeout(t));
            passAll(limiter.end(id));
            armIdle();
        });
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(lockPort, '127.0.0.1', resolve);
    });
    function stop() {
        stopping ??= (async () => {
            clearTimeout(idleTimer);
            server.close();
            for (const c of clients.values()) c.socket.destroy();
            const b = await Promise.resolve(browser).catch(() => null);
            if (b) await b.close();
            resolveDone();
        })();
        return stopping;
    }
    armIdle();
    return { stop, done };
}

const connect = (lockPort) => new Promise((resolve, reject) => {
    const socket = net.connect(lockPort, '127.0.0.1', () => resolve(socket));
    socket.once('error', reject);
});

/** 番人を切り離して起動する。cwd は作業場の外にする（作業場の後片付けに、ほかの人も使うブラウザを止めさせない） */
function startGuard() {
    const { NODE_OPTIONS: _drop, ...env } = process.env;
    spawn(process.execPath, [path.join(__dirname, '..', 'bin', 'shared-browser'), 'serve'], {
        cwd: os.tmpdir(), env, detached: true, stdio: 'ignore',
    }).unref();
}

/**
 * ブラウザを使う枠をもらう。番人がいなければ起動する。
 * @param {object} opts
 * @param {number} [opts.lockPort]
 * @param {string} opts.who だれが使うか（`status` に出す）
 * @param {string} [opts.owner] どの作業か（1 つの作業が使える数に上限がある）
 * @param {string|number} [opts.proc] どのプロセスか
 * @param {function(): void} [opts.start]
 * @param {number} [opts.startWaitMs] 番人が立つまで待つ時間
 * @param {function(string): void} [opts.warn]
 * @returns {Promise<{ws: string, forced: boolean, page: function(): Promise<object>, releasePage: function(): void, end: function(): void}>}
 *   使えなければ失敗する（呼ぶ側が自分で起動する）
 */
async function acquire({
    lockPort = LOCK_PORT, who, owner, proc, start = startGuard, startWaitMs = 8000, warn = () => {},
}) {
    let socket = await connect(lockPort).catch(() => null);
    if (!socket) {
        start();
        for (const end = Date.now() + startWaitMs; !socket && Date.now() < end;) {
            await sleep(100);
            socket = await connect(lockPort).catch(() => null);
        }
        if (!socket) throw new Error('使い回しのブラウザの番人が立たない');
    }
    const waiting = [];
    let closed = false;
    socket.on('error', () => {});
    socket.on('close', () => {
        closed = true;
        waiting.splice(0).forEach((w) => w.reject(new Error('使い回しのブラウザの番人とのつながりが切れた')));
    });
    onLines(socket, (m) => {
        const w = waiting.shift();
        if (!w) return;
        if (m.ok) w.resolve(m);
        else w.reject(new Error(m.error || '使い回しのブラウザを使えない'));
    });
    const ask = async (json, label) => {
        if (closed) throw new Error('使い回しのブラウザの番人がいない');
        // 答えを待つあいだだけ、このプロセスを終わらせない
        socket.ref();
        const note = setTimeout(() => warn(`${label}の順番を待っている（ほかの確かめが使っている）`), 2000);
        try {
            return await new Promise((resolve, reject) => { waiting.push({ resolve, reject }); send(socket, json); });
        } finally {
            clearTimeout(note);
            if (!waiting.length) socket.unref();
        }
    };
    try {
        const { ws, forced } = await ask({ op: 'session', who, owner, proc }, 'ブラウザ');
        return {
            ws,
            forced,
            page: () => ask({ op: 'page' }, '画面を開く'),
            releasePage: () => send(socket, { op: 'release' }),
            end: () => socket.destroy(),
        };
    } catch (e) {
        socket.destroy();
        throw e;
    }
}

/**
 * いまの様子を番人に聞く。
 * @param {{lockPort?: number}} [opts]
 * @returns {Promise<object|null>} 番人がいなければ null
 */
async function queryStatus({ lockPort = LOCK_PORT } = {}) {
    const socket = await connect(lockPort).catch(() => null);
    if (!socket) return null;
    try {
        return await new Promise((resolve, reject) => {
            socket.once('error', reject);
            socket.once('close', () => reject(new Error(`127.0.0.1:${lockPort} は使い回しのブラウザの番人ではない`)));
            socket.setTimeout(3000, () => socket.destroy());
            onLines(socket, (m) => (m.guard === GUARD_NAME ? resolve(m) : socket.destroy()));
            send(socket, { op: 'status' });
        });
    } finally {
        socket.destroy();
    }
}

module.exports = { LOCK_PORT, serve, acquire, queryStatus };
