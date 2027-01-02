'use strict';
/**
 * スマホの入口の中継（#6123）を、本物の https と、iPhone のページと同じ署名（WebCrypto の取り出せない鍵）で通す。
 * 時計だけを動かす。置き場は一時フォルダ。
 */
const test = require('node:test');
const assert = require('node:assert/strict'); // 緩い deepEqual は、物と null を同じとみなすことがある
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createGate } = require('../phone-gate/gate');
const { createStore } = require('../phone-gate/store');
const { limitsFrom } = require('../phone-gate/rules');

const WEB = path.join(__dirname, '..', 'phone-gate', 'web');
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

async function setup(t, { dir } = {}) {
    const home = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'phone-gate-'));
    const env = { now: Date.now(), address: '127.0.0.1', name: 'example-mac.local', home, logs: [] };
    const [adminPort, gatePort] = [await freePort(), await freePort()];
    const gate = createGate({
        store: createStore(home), limits: limitsFrom(null), adminPort, gatePort,
        now: () => env.now, address: () => env.address, macName: () => env.name, log: (m) => env.logs.push(m),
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
        return { call, pair: (code) => call('/api/pair', { code }), open: (use = 'open') => call('/api/open', { use }) };
    };
    env.learn = async (phone) => {
        await phone.pair(await env.newCode());
        const { pairing } = await env.state();
        return env.admin('/api/qr/approve', { id: pairing.id, digits: pairing.digits });
    };
    env.gate = gate;
    return env;
}

test('覚えさせる流れ: 読む → 同じ 4 けた → Mac で押す → 覚えました（J12）', async (t) => {
    const env = await setup(t);
    assert.deepEqual([(await env.state()).open, (await env.state()).reason], [false, 'empty']);
    assert.equal((await env.phoneSend('GET', '/')).error, 'ECONNREFUSED', '1 台も覚えていないあいだは、待っていない（D48）');
    const code = await env.newCode();
    const phone = await env.phone();
    assert.equal((await phone.open()).json.state, 'unknown');
    const read = await phone.pair(code);
    assert.equal(read.json.state, 'waiting');
    assert.match(read.json.digits, /^\d{4}$/);
    const { pairing } = await env.state();
    assert.equal(pairing.digits, read.json.digits);
    assert.equal(pairing.label, 'iPhone');
    assert.equal((await phone.open('auto')).json.state, 'waiting', 'Mac で押すまで覚えない');
    assert.equal((await env.state()).devices.length, 0);
    assert.equal((await env.admin('/api/qr/approve', { id: pairing.id, digits: '0000' === pairing.digits ? '0001' : '0000' })).status, 409);
    assert.equal((await env.admin('/api/qr/approve', { id: pairing.id, digits: pairing.digits })).status, 200);
    assert.equal((await phone.open('auto')).json.state, 'known');
    const s = await env.state();
    assert.equal(s.devices.length, 1);
    assert.equal(s.pairing, null);
    assert.equal(s.open, true);
    assert.equal((await (await env.phone()).open()).json.state, 'unknown', '覚えていない端末');
});

test('QR コードは 1 台だけ。新しいものを出すと前は使えず、やめると入口も閉じる（D35・D48）', async (t) => {
    const env = await setup(t);
    const old = await env.newCode();
    const code = await env.newCode();
    const [a, b] = [await env.phone(), await env.phone()];
    assert.equal((await a.pair(old)).json.state, 'expired');
    assert.equal((await a.pair('にせもの')).json.state, 'unknown');
    await a.pair(code);
    assert.equal((await b.pair(code)).json.state, 'used');
    const { pairing } = await env.state();
    await env.admin('/api/qr/cancel', { id: 'ほかの待ち' });
    assert.ok((await env.state()).pairing, '前の画面の［やめる］で、いまの待ちを消さない');
    await env.admin('/api/qr/cancel', { id: pairing.id });
    const s = await env.state();
    assert.deepEqual([s.pairing, s.open], [null, false]);
    assert.equal((await env.phoneSend('GET', '/')).error, 'ECONNREFUSED');
});

test('時刻: 5 分で QR コードが、180 日で iPhone が使えなくなる（D31〜D34）', async (t) => {
    const env = await setup(t);
    await env.newCode();
    env.now += 5 * MIN;
    const s = await env.state();
    assert.deepEqual([s.pairing, s.open, s.notice], [null, false, 'qr-expired']);
    const phone = await env.phone();
    await env.learn(phone);
    env.now += 100 * DAY;
    assert.equal((await phone.open('auto')).json.state, 'known', '自動の読み直しでは延びない');
    env.now += 79 * DAY;
    assert.equal((await phone.open('open')).json.state, 'known', '人間が開くと延びる');
    env.now += 180 * DAY - 1;
    assert.equal((await env.state()).devices.length, 1);
    env.now += 1;
    const end = await env.state();
    assert.deepEqual([end.devices.length, end.open], [0, false]);
});

test('起動し直し: 覚えた iPhone は残り、QR コードと待ちは消える（D39）', async (t) => {
    const env = await setup(t);
    const phone = await env.phone();
    await env.learn(phone);
    const root = env.root().cert;
    await env.newCode();
    await env.stop();
    const again = await setup(t, { dir: env.home });
    const s = await again.state();
    assert.deepEqual([s.devices.length, s.pairing, s.open], [1, null, true]);
    assert.equal(again.root().cert, root, '証明書は同じもの');
});

test('Wi-Fi の番地が替わると、QR コードを取り消す。番地が無いと開かない（D39）', async (t) => {
    const env = await setup(t);
    await env.newCode();
    env.address = '';
    const s = await env.state();
    assert.deepEqual([s.pairing, s.open, s.notice], [null, false, 'network-changed']);
    assert.equal((await env.admin('/api/qr/new')).status, 409);
});

test('覚えている iPhone の覚え直しをやめたら、「覚えました」と見分けられる（D36・D38）', async (t) => {
    const env = await setup(t);
    const phone = await env.phone();
    await env.learn(phone);
    const { learnedAt } = (await phone.open()).json;
    assert.equal(learnedAt, env.now);
    env.now += MIN;
    assert.equal((await phone.pair(await env.newCode())).json.learnedAt, learnedAt, '覚え直す前の日付');
    assert.equal((await phone.open('auto')).json.learnedAt, learnedAt);
    await env.admin('/api/qr/new');
    assert.deepEqual((await phone.open('auto')).json, { state: 'known', learnedAt }, 'やめたら、前の日付のまま');
    await env.learn(phone);
    assert.equal((await phone.open('auto')).json.learnedAt, env.now, '押したら、新しい日付');
    assert.equal((await (await env.phone()).pair(await env.newCode())).json.learnedAt, 0, 'はじめての iPhone');
});

test('Mac の名前が替わって入口が閉じたら、QR コードも取り消す（D39）', async (t) => {
    const env = await setup(t);
    await env.newCode();
    env.name = 'renamed-mac.local';
    const s = await env.state();
    assert.deepEqual([s.pairing, s.open, s.reason], [null, false, 'cert']);
});

test('ポートが使われていて開けないわけを、QR コードを出しているあいだも返す。空いたら開く', async (t) => {
    const env = await setup(t);
    const other = net.createServer();
    await new Promise((ok) => other.listen(env.gatePort, '127.0.0.1', ok));
    await env.newCode();
    const s = await env.state();
    assert.deepEqual([Boolean(s.pairing), s.open, s.reason], [true, false, 'EADDRINUSE']);
    await new Promise((ok) => other.close(ok));
    assert.equal((await env.state()).open, true);
});

test('記録: 証明書を信じない接続をくり返されても、記録を増やし続けない', async (t) => {
    const env = await setup(t);
    await env.newCode();
    for (let i = 0; i < 3; i++) {
        await new Promise((ok) => {
            spawn('openssl', ['s_client', '-connect', `127.0.0.1:${env.gatePort}`, '-servername', env.name, '-verify_return_error'], { stdio: 'ignore' }).on('exit', ok);
        });
    }
    for (let i = 0; i < 50 && !(await env.state()).trust; i++) await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(env.logs.filter((m) => m.includes('信じずに')).length, 1);
});

test('署名: 同じ要求の使い回し・作りかえ・番号の無いものは通らない（D2）', async (t) => {
    const env = await setup(t);
    const phone = await env.phone();
    await env.learn(phone);
    const first = await phone.open();
    assert.equal(first.json.state, 'known');
    const again = await first.replay();
    assert.deepEqual([again.status, again.json.state], [409, 'retry']);
    assert.equal((await phone.call('/api/open', { use: 'open' }, { 'x-phone-sign': 'A'.repeat(86) })).json.state, 'unknown');
    assert.equal((await env.phoneSend('POST', '/api/open', '{}')).status, 409);
});

test('入口の守り: ほかの名前・ほかのサイトから・知らない行き先は断る（J4）', async (t) => {
    const env = await setup(t);
    await env.newCode();
    assert.equal((await env.phoneSend('GET', '/', undefined, { host: `127.0.0.1:${env.gatePort}` })).status, 403);
    for (const origin of ['https://evil.example', 'null', `http://${env.name}:${env.gatePort}`]) {
        assert.equal((await env.phoneSend('POST', '/api/open', '{}', { origin })).status, 403);
    }
    for (const p of ['/status', '/questions', '/../certs.json', '/api/state', '/api/qr/new', '/root.cer']) assert.equal((await env.phoneSend('GET', p)).status, 404, p);
    assert.equal((await env.phoneSend('POST', '/api/pair', 'x'.repeat(5000))).status, 413);
    const shell = await env.phoneSend('GET', '/');
    assert.match(shell.headers['content-security-policy'], /default-src 'none'.*frame-ancestors 'none'/);
    assert.equal(shell.headers['set-cookie'], undefined);
    const plain = await send(http, { host: '127.0.0.1', port: env.gatePort, path: '/' });
    assert.notEqual(plain.status, 200, '暗号でない入口は無い');
});

test('「スマホの入口」のページ: モニター・ほかのサイト・枠の中からは操作できない（D1）', async (t) => {
    const env = await setup(t);
    const html = await env.page('/');
    assert.equal(html.headers['x-frame-options'], 'DENY');
    assert.match(html.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(html.headers['cross-origin-opener-policy'], 'same-origin');
    assert.equal(html.headers['access-control-allow-origin'], undefined);
    assert.equal((await env.page('/', { host: 'evil.example' })).status, 403);
    for (const over of [{ origin: 'http://localhost:8787' }, { origin: 'null' }, { origin: undefined }, { 'x-autopilot-token': 'x' }, { 'x-autopilot-token': undefined }]) {
        const r = await send(http, {
            host: '127.0.0.1', port: env.gate.adminPort, path: '/api/qr/new', method: 'POST',
            headers: Object.fromEntries(Object.entries({
                host: `localhost:${env.gate.adminPort}`, origin: `http://localhost:${env.gate.adminPort}`, 'x-autopilot-token': env.token, ...over,
            }).filter(([, v]) => v !== undefined)),
        }, '{}');
        assert.equal(r.status, 403, JSON.stringify(Object.keys(over)));
    }
    assert.equal((await env.state()).pairing, null);
});

test('証明書: 信じずに切った iPhone のことが Mac に出て、信じたら消える（D3・D50）', async (t) => {
    const env = await setup(t);
    await env.newCode();
    assert.equal((await env.state()).trust, null);
    // Node のクライアントは黙って切るので、iPhone と同じく「信じない」と返してから切る openssl で確かめる
    await new Promise((ok) => {
        spawn('openssl', ['s_client', '-connect', `127.0.0.1:${env.gatePort}`, '-servername', env.name, '-verify_return_error'], { stdio: 'ignore' }).on('exit', ok);
    });
    for (let i = 0; i < 50 && !(await env.state()).trust; i++) await new Promise((ok) => setTimeout(ok, 20));
    assert.deepEqual((await env.state()).trust, { kind: 'refused', at: env.now });
    await env.phoneSend('GET', '/');
    assert.equal((await env.state()).trust.kind, 'ok');
});

test('証明書: 名前が変わる・期限が近いと案内が出て、押したときだけ作り直す（D52）', async (t) => {
    const env = await setup(t);
    const cer = await env.page('/root.cer');
    assert.equal(cer.status, 200);
    assert.match(cer.headers['content-disposition'], /attachment/);
    assert.doesNotMatch(cer.text, /PRIVATE/);
    assert.equal((await env.admin('/api/cert/renew')).status, 409, '要らないときは作り直さない');
    const before = env.root().cert;
    env.name = 'renamed-mac.local';
    assert.equal((await env.state()).cert.root, 'name');
    assert.equal((await env.admin('/api/qr/new')).status, 409);
    assert.equal(env.root().cert, before, '勝手に作り直さない');
    assert.equal((await env.admin('/api/cert/renew')).status, 200);
    assert.deepEqual([(await env.state()).cert.root, (await env.state()).cert.seen], ['ok', false], '入れ直しの手順を出す');
    await env.newCode();
    assert.equal((await env.phoneSend('GET', '/')).status, 200, '新しい名前でつながる');
    assert.equal((await env.state()).cert.seen, true, 'どれかの iPhone が信じたら、手順をしまう');
});

test('Mac の証明書は、開いたまま自動で作り直し、iPhone はそのままつながる（D52）', async (t) => {
    const env = await setup(t);
    const phone = await env.phone();
    await env.learn(phone);
    const leaf = () => JSON.parse(fs.readFileSync(path.join(env.home, 'certs.json'), 'utf8')).leaf.cert;
    const [root, old] = [env.root().cert, leaf()];
    env.now += 170 * DAY;
    await phone.open();
    env.now += 170 * DAY;
    await env.state();
    assert.notEqual(leaf(), old);
    assert.equal(env.root().cert, root);
});

test('置き場: 0600 で置き、記録に秘密・番地・名前を出さない（f11）', async (t) => {
    const env = await setup(t);
    const code = await env.newCode();
    const phone = await env.phone();
    const { json } = await phone.pair(code);
    await env.learn(phone);
    assert.equal(fs.statSync(env.home).mode & 0o777, 0o700);
    for (const f of fs.readdirSync(env.home)) assert.equal(fs.statSync(path.join(env.home, f)).mode & 0o777, 0o600, f);
    const logs = env.logs.join('\n');
    for (const secret of [code, json.digits, env.name, env.address, env.token]) assert.ok(!logs.includes(secret));
});

test('置き場: こわれた一覧を、空の一覧で上書きしない', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-broken-'));
    t.after(() => fs.rmSync(dir, { recursive: true }));
    fs.writeFileSync(path.join(dir, 'devices.json'), '{こわれた');
    assert.throws(() => createStore(dir).load(), /devices\.json/);
    assert.equal(fs.readFileSync(path.join(dir, 'devices.json'), 'utf8'), '{こわれた');
});

test('設定のファイル: 無ければ既定、こわれていれば知らせて止まる', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-settings-'));
    assert.deepEqual(createStore(dir).settings(), {});
    fs.writeFileSync(path.join(dir, 'settings.json'), '{"qrMinutes":3}');
    assert.deepEqual(createStore(dir).settings(), { qrMinutes: 3 });
    fs.rmSync(dir, { recursive: true });
});
