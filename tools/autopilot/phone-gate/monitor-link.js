'use strict';
/**
 * monitor-link.js — 中継からモニター（Mac の 127.0.0.1:8787）への通信（#6125・f1）。
 * 名前（Host・Origin）と合言葉はここで付ける。iPhone から来た頭（ヘッダ）は 1 つも渡さない。合言葉は、記録にも返事にも出さない。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */
const http = require('node:http');

const MAX_REPLY = 16 * 1024 * 1024;
const TOUCH_MS = 20000;

/**
 * @param {{port: number, now: () => number, timeoutMs?: number}} o
 * @returns {{ask: Function, touch: Function}}
 */
function createMonitorLink({ port, now, timeoutMs = 60000 }) {
    const name = `localhost:${port}`;
    let token = '';
    let touchedAt = -Infinity;

    const send = (method, path, data) => new Promise((ok, ng) => {
        const body = data === undefined ? undefined : JSON.stringify(data);
        const req = http.request({
            host: '127.0.0.1', port, method, path, agent: false, timeout: timeoutMs,
            headers: {
                host: name, origin: `http://${name}`,
                ...(method === 'GET' ? {} : { 'x-autopilot-token': token, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body || '') }),
            },
        }, (res) => {
            const parts = [];
            let size = 0;
            res.on('data', (d) => {
                size += d.length;
                if (size > MAX_REPLY) req.destroy(new Error('too large'));
                else parts.push(d);
            });
            res.on('end', () => ok({ status: res.statusCode, type: res.headers['content-type'] || '', body: Buffer.concat(parts) }));
            res.on('error', ng);
        });
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', ng);
        req.end(body);
    });

    /** 合言葉は、モニターのページに埋めてある。起動し直すと替わるので、断られたら読み直す */
    async function readToken() {
        const found = /<meta name="autopilot-token" content="([A-Za-z0-9_-]+)">/.exec((await send('GET', '/')).body.toString('utf8'));
        if (!found) throw new Error('no token');
        token = found[1];
    }

    /**
     * モニターに 1 回聞く。つながらなければ投げる。
     * @param {string} method
     * @param {string} path
     * @param {object} [data] 書きこみの中身
     * @returns {Promise<{status: number, type: string, body: Buffer}>}
     */
    async function ask(method, path, data) {
        if (!token) await readToken();
        let reply = await send(method, path, data);
        if (reply.status === 403) { // 守りで断られたものは、まだ何もしていないので、もう一度送ってよい
            await readToken();
            reply = await send(method, path, data);
        }
        if (reply.body.includes(token)) throw new Error('token in reply');
        return reply;
    }

    return {
        ask,
        /** 人間がさわった（D11）。続けては送らない。届かなくても、ほかのことは止めない */
        touch() {
            if (now() - touchedAt < TOUCH_MS) return;
            touchedAt = now();
            ask('POST', '/away', { touch: true }).catch(() => {});
        },
    };
}

module.exports = { createMonitorLink };
