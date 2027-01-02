'use strict';
/**
 * スマホの入口の中継（#6123）を、本物の https と、iPhone のページと同じ署名（WebCrypto の取り出せない鍵）で通す。
 * 時計だけを動かす。置き場は一時フォルダ。
 */
const test = require('node:test');
const assert = require('node:assert/strict'); // 緩い deepEqual は、物と null を同じとみなすことがある
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createStore } = require('../phone-gate/store');
const { MIN, DAY, send, setup } = require('./helpers/phone-gate');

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

test('確認の画面の枠は、鍵に触れない・通信できない・ほかのサイトへ移れない（#6127・f1）', async (t) => {
    const env = await setup(t);
    await env.learn(await env.phone());
    const top = await env.phoneSend('GET', '/');
    const frame = await env.phoneSend('GET', '/view-frame.html');
    const csp = frame.headers['content-security-policy'];
    assert.equal(frame.status, 200);
    assert.match(csp, /sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox(;|$)/);
    assert.ok(!csp.includes('allow-same-origin'), '鍵と同じオリジンにしない');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /img-src data:;/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.ok(!/connect-src/.test(csp));
    assert.match(top.headers['content-security-policy'], /frame-src 'self'/, '枠の中から、ほかのサイトへ移れない');
    assert.ok(!top.headers['content-security-policy'].includes('unsafe-inline'));
    assert.match(top.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.ok(!(await env.page('/')).headers['content-security-policy'].includes('frame-src'), 'Mac のページは変えない');
    assert.equal((await env.page('/view-frame.html')).status, 404);
    for (const p of ['/shared.js', '/desk.js']) {
        const r = await env.phoneSend('GET', p);
        assert.deepEqual([r.status, r.headers['content-type']], [200, 'text/javascript; charset=utf-8'], p);
    }
});
