'use strict';
/**
 * スマホの入口の中継（#6123・#6125）のテストの土台。本物の https と、iPhone のページと同じ署名（WebCrypto の取り出せない鍵）で通す。
 * 時計・番地・ルーター・モニターだけを差しかえる。置き場は一時フォルダ。
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { createGate } = require('../../phone-gate/gate');
const { createStore } = require('../../phone-gate/store');
const { createMonitorLink } = require('../../phone-gate/monitor-link');
const { limitsFrom } = require('../../phone-gate/rules');

const WEB = path.join(__dirname, '..', '..', 'phone-gate', 'web');
const signedText = new Function(`${fs.readFileSync(path.join(WEB, 'signed-text.js'), 'utf8')}; return signedText;`)();
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';

const freePort = () => new Promise((ok) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
});
const send = (mod, opt, body) => new Promise((ok) => {
    const req = mod.request({ agent: false, ...opt }, (res) => {
        const parts = [];
        res.on('data', (d) => parts.push(d));
        res.on('end', () => {
            const text = Buffer.concat(parts).toString();
            let json = null;
            try { json = JSON.parse(text); } catch { /* HTML など */ }
            ok({ status: res.statusCode, headers: res.headers, text, json });
        });
    });
    req.on('error', (e) => ok({ status: 0, error: e.code }));
    req.end(body);
});

async function setup(t, { dir, monitorPort } = {}) {
    const home = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'phone-gate-'));
    const env = { now: Date.now(), address: '127.0.0.1', name: 'example-mac.local', router: 'a0:00:00:00:00:01', home, logs: [] };
    const [adminPort, gatePort] = [await freePort(), await freePort()];
    const gate = createGate({
        store: createStore(home), limits: limitsFrom(null), adminPort, gatePort,
        now: () => env.now, address: () => env.address, router: () => env.router, macName: () => env.name, log: (m) => env.logs.push(m),
        link: createMonitorLink({ port: monitorPort || 1, now: () => env.now }),
    });
    await gate.start();
    let running = true;
    env.stop = async () => { if (running) { running = false; await gate.stop(); } };
    t.after(async () => { await env.stop(); if (!dir) fs.rmSync(home, { recursive: true, force: true }); });

    const adminOrigin = `http://localhost:${adminPort}`;
    const page = (p, headers = {}) => send(http, { host: '127.0.0.1', port: adminPort, path: p, headers: { host: `localhost:${adminPort}`, ...headers } });
    env.token = /name="token" content="([^"]+)"/.exec((await page('/')).text)[1];
    env.page = page;
    env.admin = (p, body = {}, headers = {}) => send(http, {
        host: '127.0.0.1', port: adminPort, path: p, method: 'POST',
        headers: { host: `localhost:${adminPort}`, origin: adminOrigin, 'content-type': 'application/json', 'x-autopilot-token': env.token, ...headers },
    }, JSON.stringify(body));
    env.state = async () => (await env.admin('/api/state')).json;
    env.newCode = async () => {
        const r = await env.admin('/api/qr/new');
        assert.equal(r.status, 200);
        return gate.currentUrl().split('#')[1];
    };
    env.root = () => JSON.parse(fs.readFileSync(path.join(home, 'certs.json'), 'utf8')).root;
    env.gatePort = gatePort;
    const host = () => `${env.name}:${gatePort}`;
    env.phoneSend = (method, p, body, headers = {}) => send(https, {
        host: '127.0.0.1', port: gatePort, path: p, method, servername: env.name, ca: env.root().cert,
        headers: { host: host(), 'user-agent': IPHONE, ...(method === 'POST' ? { origin: `https://${host()}`, 'content-type': 'application/json' } : {}), ...headers },
    }, body);
    env.phone = async () => {
        const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
        const publicKey = await crypto.subtle.exportKey('jwk', keys.publicKey);
        const call = async (p, data, headers = {}, nonceOf = null) => {
            const nonce = nonceOf || (await env.phoneSend('GET', '/api/nonce')).json.nonce;
            const body = JSON.stringify({ ...data, publicKey });
            const text = await signedText({ method: 'POST', path: p, host: host(), nonce, body });
            const sig = Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(text))).toString('base64url');
            const sent = { 'x-phone-nonce': nonce, 'x-phone-sign': sig, ...headers };
            return { ...(await env.phoneSend('POST', p, body, sent)), replay: () => env.phoneSend('POST', p, body, sent) };
        };
        return { call, pair: (code) => call('/api/pair', { code }), open: (use = 'open') => call('/api/open', { use }),
            monitor: (door, more = {}) => call('/api/monitor', { door, ...more }) };
    };
    env.learn = async (phone) => {
        await phone.pair(await env.newCode());
        const { pairing } = await env.state();
        return env.admin('/api/qr/approve', { id: pairing.id, digits: pairing.digits });
    };
    env.past = () => JSON.parse(fs.readFileSync(path.join(home, 'devices.json'), 'utf8')).past;
    env.gate = gate;
    return env;
}

module.exports = { MIN, DAY, freePort, send, setup };
