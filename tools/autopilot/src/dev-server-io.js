'use strict';
/**
 * 手元の dev server の番人の I/O（#5567）。判断は `dev-server.js`。
 *
 * 番人は 127.0.0.1 の決まったポートで待ち受け、そのことを「コンテナで 1 つだけ」の鍵にする。鍵をファイルにすると、
 * 番人が落ちたあとに古い鍵が残る。ポートならプロセスが終われば必ず空く。
 */
const http = require('node:http');
const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');

/** 番人が待ち受けるポート（鍵） */
const LOCK_PORT = 8591;
const GUARD_NAME = 'smalruby-dev-server-guard';
/** SIGTERM で終わらない dev server を SIGKILL するまで */
const KILL_AFTER_MS = 3000;

function request({ lockPort, method, path }) {
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port: lockPort, method, path, timeout: 5000 }, (res) => {
            let body = '';
            res.on('data', (d) => { body += d; });
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(body); } catch { /* 番人の答えではない */ }
                if (json && json.guard === GUARD_NAME) resolve(json);
                else reject(new Error(`127.0.0.1:${lockPort} を使っているのは dev server の番人ではない`));
            });
            res.on('error', reject);
        });
        req.on('timeout', () => req.destroy(new Error('dev server の番人が答えない')));
        req.on('error', reject);
        req.end();
    });
}

/**
 * いまの持ち主を番人に聞く。
 * @param {{lockPort?: number}} [opts]
 * @returns {Promise<{worktree: string, port: number, expiresAt: number}|null>} いなければ null
 */
async function queryGuard({ lockPort = LOCK_PORT } = {}) {
    try {
        return await request({ lockPort, method: 'GET', path: '/' });
    } catch (e) {
        if (e.code === 'ECONNREFUSED' || e.code === 'ECONNRESET') return null;
        throw e;
    }
}

/**
 * 番人に止めてもらう。持ち主の作業場からだけ止められる。
 * @param {{lockPort?: number, worktree: string}} opts
 * @returns {Promise<{ok: boolean}>}
 */
function requestStop({ lockPort = LOCK_PORT, worktree }) {
    return request({ lockPort, method: 'POST', path: `/stop?worktree=${encodeURIComponent(worktree)}` });
}

function killGroup(pid, signal) {
    try { process.kill(-pid, signal); return true; } catch { return false; }
}

/**
 * 鍵を取って dev server を動かし、期限・停止・dev server の終了のどれかで片づける。
 * @param {object} opts
 * @param {number} [opts.lockPort]
 * @param {string} opts.worktree 持ち主
 * @param {number} opts.port dev server のポート
 * @param {number} opts.ms 動かしてよい時間
 * @param {string} opts.cwd
 * @param {[string, string[]]} opts.command
 * @param {object} [opts.env]
 * @param {number|'ignore'} [opts.logFd] dev server の出力先
 * @returns {Promise<{stop: function(): Promise<void>, done: Promise<'expired'|'stopped'|'exited'>}>}
 *   鍵が取れなければ EADDRINUSE で失敗する（dev server は起動しない）
 */
async function runGuard({ lockPort = LOCK_PORT, worktree, port, ms, cwd, command, env = process.env, logFd = 'ignore' }) {
    const expiresAt = Date.now() + ms;
    let finish;
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        const reply = (json) => res.setHeader('connection', 'close').end(JSON.stringify({ guard: GUARD_NAME, ...json }));
        if (req.method === 'POST' && url.pathname === '/stop') {
            const ok = url.searchParams.get('worktree') === worktree;
            if (ok) finish('stopped').then(() => reply({ ok }));
            else reply({ ok, worktree });
            return;
        }
        reply({ worktree, port, expiresAt });
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(lockPort, '127.0.0.1', resolve);
    });
    // 別のプロセスグループにして、npm・sh・webpack をまとめて止める
    const child = spawn(command[0], command[1], { cwd, env, detached: true, stdio: ['ignore', logFd, logFd] });
    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });
    let finishing = null;
    let timer = null;
    finish = (reason) => {
        finishing ??= (async () => {
            clearTimeout(timer);
            if (child.pid) {
                killGroup(child.pid, 'SIGTERM');
                for (const end = Date.now() + KILL_AFTER_MS; Date.now() < end && killGroup(child.pid, 0);) await sleep(50);
                killGroup(child.pid, 'SIGKILL');
            }
            // 鍵は、dev server が止まってから外す（次の起動とメモリが重ならない）
            server.close();
            resolveDone(reason);
        })();
        return finishing;
    };
    timer = setTimeout(() => finish('expired'), ms);
    child.once('error', () => finish('exited'));
    child.once('exit', () => finish('exited'));
    return { stop: () => finish('stopped'), done };
}

module.exports = { LOCK_PORT, queryGuard, requestStop, runGuard };
