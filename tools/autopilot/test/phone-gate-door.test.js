'use strict';
/** スマホの入口を、いつ開けて、いつ閉じるか（#6125・J11・J13・D40〜D49）。決まりと、本物の https での動き。 */
const test = require('node:test');
const assert = require('node:assert/strict'); // 緩い deepEqual は、物と null を同じとみなすことがある
const fs = require('node:fs');
const http = require('node:http');
const r = require('../phone-gate/rules');
const { MIN, DAY, freePort, setup } = require('./helpers/phone-gate');

const T0 = Date.parse('2027-01-02T03:00:00Z');
const HOME = 'a0:00:00:00:00:01';
const AWAY = 'a0:00:00:00:00:02';
const homes = [{ id: 'h1', router: HOME, addedAt: T0 }];

test('開けるかと、先に出すわけ: 閉じる理由の全部の組み合わせ（D40）', () => {
    const order = ['human', 'mistakes', 'cert', 'network', 'router', 'away', 'empty'];
    for (let bits = 0; bits < 2 ** order.length; bits++) {
        const on = (why) => Boolean(bits & (1 << order.indexOf(why)));
        const plan = r.gatePlan({
            devices: on('empty') ? [] : [{}], pairing: null, cert: { usable: !on('cert') }, address: on('network') ? '' : '192.0.2.1',
            router: on('router') ? '' : on('away') ? AWAY : HOME, door: { homes, human: on('human') ? T0 : 0, mistakes: on('mistakes') ? T0 : 0 },
        });
        // ルーターが分からないあいだは、家かどうかも分からない
        const first = order.find((why) => on(why)) || '';
        assert.deepEqual(plan, { open: !first, reason: first }, bits.toString(2));
    }
});

test('家が 1 つも無いとき: はじめての QR コードを出しているあいだだけ開く（D48・D49）', () => {
    const base = { devices: [], pairing: null, cert: { usable: true }, address: '192.0.2.1', router: HOME, door: { homes: [], human: 0, mistakes: 0 } };
    assert.equal(r.gatePlan(base).reason, 'empty');
    assert.equal(r.gatePlan({ ...base, pairing: {} }).open, true);
    assert.equal(r.gatePlan({ ...base, devices: [{}] }).reason, 'nohome');
    assert.equal(r.gatePlan({ ...base, devices: [{}], pairing: {} }).open, true);
});

test('まちがい: 10 分に 5 回で閉じる。ちょうど 10 分たったものは数えない（f9・D46）', () => {
    const L = r.DEFAULT_LIMITS;
    const run = (times) => times.reduce((s, at) => r.addMistake(s.list, at, L), { list: [], shut: false });
    assert.equal(run([0, 1, 2, 3].map((n) => T0 + n)).shut, false);
    assert.equal(run([0, 1, 2, 3, 4].map((n) => T0 + n)).shut, true);
    assert.equal(run([T0, T0 + 1, T0 + 2, T0 + 3, T0 + 10 * MIN - 1]).shut, true);
    assert.equal(run([T0, T0 + 1, T0 + 2, T0 + 3, T0 + 10 * MIN]).shut, false);
    assert.equal(r.limitsFrom({ mistakeMinutes: 20 }).mistakeMs, 20 * MIN);
});

test('ルーターの番地: Mac のコマンドの文から読む。形が違えば空', () => {
    assert.deepEqual(r.parseRoute('   route to: default\n    gateway: 192.0.2.1\n  interface: en0\n'), { gateway: '192.0.2.1', name: 'en0' });
    assert.deepEqual(r.parseRoute('route: writing to routing socket: not in table'), { gateway: '', name: '' });
    assert.deepEqual(r.parseRoute('gateway: link#12\ninterface: utun3'), { gateway: '', name: 'utun3' });
    const line = (mac, on = 'en0') => `? (192.0.2.1) at ${mac} on ${on} ifscope [ethernet]`;
    assert.equal(r.parseArp(line('a0:0:0:0:0:1'), 'en0'), HOME, '0 を省いた書き方をそろえる');
    assert.equal(r.parseArp(`${line('b0:0:0:0:0:9', 'en5')}\n${line('A0:0:0:0:0:1')}`, 'en0'), HOME, '待つ番地と同じ口のもの');
    for (const bad of ['(incomplete)', 'ff:ff:ff:ff:ff:ff', '0:0:0:0:0:0', 'a0:0:0']) assert.equal(r.parseArp(line(bad), 'en0'), '', bad);
    assert.equal(r.parseArp('192.0.2.1 (192.0.2.1) -- no entry', 'en0'), '');
});

const closed = async (env) => assert.equal((await env.phoneSend('GET', '/')).error, 'ECONNREFUSED');

test('はじめて覚えた Wi-Fi が家になる。ほかの Wi-Fi で閉じ、戻ると開く（J13・D49）', async (t) => {
    const env = await setup(t);
    await env.newCode();
    assert.equal((await env.state()).willBeHome, true, '［覚える］のそばに出す');
    await env.admin('/api/qr/cancel', { id: (await env.state()).pairing.id });
    assert.equal((await env.state()).homes.length, 0, '押すまで家にしない');
    await env.learn(await env.phone());
    let s = await env.state();
    assert.deepEqual([s.open, s.atHome, s.homes.length, s.willBeHome], [true, true, 1, false]);
    assert.ok(!JSON.stringify(s).includes(HOME), 'ルーターの番地は、ページにも出さない');
    env.router = AWAY;
    s = await env.state();
    assert.deepEqual([s.open, s.reason, s.atHome], [false, 'away', false]);
    await closed(env);
    assert.equal((await env.admin('/api/qr/new')).status, 409, 'ほかの Wi-Fi で覚えさせるには、先に家に足す');
    env.router = HOME;
    assert.equal((await env.state()).open, true);
    env.router = '';
    assert.equal((await env.state()).reason, 'router');
    assert.equal((await env.admin('/api/home/add')).status, 409, '切れているときは断る（D44）');
});

test('家に足す・外す。全部忘れさせても家は残る（D44・D49）', async (t) => {
    const env = await setup(t);
    await env.learn(await env.phone());
    env.router = AWAY;
    await env.admin('/api/home/add');
    await env.admin('/api/home/add');
    let s = await env.state();
    assert.deepEqual([s.open, s.homes.map((h) => h.here)], [true, [false, true]], '2 回足しても 1 つ');
    await env.admin('/api/home/remove', { id: s.homes[1].id });
    s = await env.state();
    assert.deepEqual([s.open, s.reason, s.homes.length], [false, 'away', 1]);
    await env.admin('/api/device/forget', { id: s.devices[0].id });
    env.router = HOME;
    s = await env.state();
    assert.deepEqual([s.devices.length, s.homes.length, s.reason], [0, 1, 'empty']);
});

test('QR コードを出しているあいだに Wi-Fi が替わったら、番地が同じでも取り消す（D39）', async (t) => {
    const env = await setup(t);
    await env.newCode();
    env.router = AWAY;
    const s = await env.state();
    assert.deepEqual([s.pairing, s.notice, s.open], [null, 'network-changed', false]);
});

test('人間が閉じる: 1 回で閉じ、QR コードも消え、起動し直しても・家に戻っても閉じたまま（D39〜D41・D43）', async (t) => {
    const env = await setup(t);
    await env.learn(await env.phone());
    await env.newCode();
    await env.admin('/api/door/shut');
    let s = await env.state();
    assert.deepEqual([s.open, s.reason, s.pairing], [false, 'human', null]);
    await closed(env);
    assert.equal((await env.admin('/api/qr/new')).status, 409);
    env.router = AWAY;
    await env.admin('/api/home/add');
    assert.equal((await env.state()).reason, 'human', '家に足しても開かない（D44）');
    await env.stop();
    const again = await setup(t, { dir: env.home });
    s = await again.state();
    assert.deepEqual([s.open, s.reason], [false, 'human']);
    again.router = 'a0:00:00:00:00:03';
    await again.admin('/api/door/open');
    assert.equal((await again.state()).reason, 'away', 'ほかの Wi-Fi で押した［開く］');
    again.router = HOME;
    assert.equal((await again.state()).open, true, '家に戻ると効く');
});

test('まちがいが 5 回で閉じ、人間が開くまで閉じたまま。端末をまたいで数え、正しく開いても 0 に戻らない（D42・D46・D47）', async (t) => {
    const env = await setup(t);
    const mine = await env.phone();
    await env.learn(mine);
    for (let i = 0; i < 4; i++) assert.equal((await (await env.phone()).open()).status, 401);
    assert.equal((await mine.open()).json.state, 'known');
    assert.equal((await env.state()).open, true);
    assert.equal((await mine.pair('にせもの')).json.state, 'unknown', '5 回めは QR コード');
    let s = await env.state();
    assert.deepEqual([s.open, s.reason, s.shutAt], [false, 'mistakes', env.now]);
    await closed(env);
    env.now += DAY;
    await env.stop();
    const again = await setup(t, { dir: env.home });
    assert.equal((await again.state()).reason, 'mistakes', '時間がたっても・起動し直しても');
    await again.admin('/api/door/open');
    assert.equal((await again.state()).open, true);
    await (await again.phone()).open();
    assert.equal((await again.state()).open, true, '開いたら、数え直す');
});

test('まちがいに数えないもの: 忘れさせた iPhone・期限の切れた QR コード・読んだ QR コードを取り消された iPhone（D36・D45）', async (t) => {
    const env = await setup(t);
    const [mine, gone, late] = [await env.phone(), await env.phone(), await env.phone()];
    await env.learn(mine);
    await env.learn(gone);
    await env.admin('/api/device/forget', { id: (await env.state()).devices[1].id });
    const old = await env.newCode();
    await env.newCode();
    for (let i = 0; i < 6; i++) {
        assert.equal((await gone.open()).json.state, 'unknown');
        assert.equal((await late.pair(old)).json.state, 'expired');
        assert.equal((await late.open()).json.state, 'unknown');
    }
    assert.equal((await env.state()).open, true);
    await env.stop();
    const again = await setup(t, { dir: env.home });
    // 名前の同じ中継に、同じ鍵で来る（起動し直しても、前に正しかった鍵を覚えている）
    assert.equal(again.past().length, 3);
});

test('にせの署名: 覚えた iPhone の公開鍵を名乗っても通らず、まちがいに数える（D2・f9）', async (t) => {
    const env = await setup(t);
    const mine = await env.phone();
    await env.learn(mine);
    for (let i = 0; i < 5; i++) await mine.call('/api/open', { use: 'open' }, { 'x-phone-sign': 'A'.repeat(86) });
    assert.equal((await env.state()).reason, 'mistakes');
});

test('忘れさせる: その iPhone だけが、すぐ使えなくなる。書きかけを消してよいかも伝える（J11・D29）', async (t) => {
    const env = await setup(t);
    const [a, b, c] = [await env.phone(), await env.phone(), await env.phone()];
    await env.learn(a);
    env.now += 1;
    await env.learn(b);
    const s = await env.state();
    assert.equal((await env.admin('/api/device/forget', { id: 'ほか' })).status, 409);
    await env.admin('/api/device/forget', { id: s.devices[0].id });
    assert.deepEqual((await a.open()).json, { state: 'unknown', wipe: true });
    assert.equal((await b.open()).json.state, 'known');
    assert.deepEqual((await c.open()).json, { state: 'unknown' });
    assert.equal((await a.pair(await env.newCode())).json.wipe, true, '忘れさせたあと、開かずにじかに QR コードを読んでも、書きかけを消す（D29）');
    await env.admin('/api/qr/cancel', { id: (await env.state()).pairing.id });
    await env.learn(a);
    assert.equal((await a.open()).json.state, 'known', '覚え直せる');
    assert.equal((await a.pair(await env.newCode())).json.wipe, undefined, '覚えている iPhone の覚え直しでは、残す');
    await env.admin('/api/qr/cancel', { id: (await env.state()).pairing.id });
    env.now += 180 * DAY;
    await env.newCode();
    assert.deepEqual((await a.open()).json, { state: 'unknown' }, '期限が切れただけなら、書きかけを残す（D31）');
});

test('忘れさせる: Mac に書けなくても、いますぐ使えなくする。書けるようになったら、自分で書く（J11）', async (t) => {
    const env = await setup(t);
    const [lost, mine] = [await env.phone(), await env.phone()];
    await env.learn(lost);
    await env.learn(mine);
    const { devices } = await env.state();
    const write = t.mock.method(fs, 'writeFileSync', () => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); });
    const r = await env.admin('/api/device/forget', { id: devices[0].id });
    assert.deepEqual([r.status, r.json.notice, r.json.devices.length], [200, 'not-saved', 1]);
    assert.deepEqual((await lost.open('auto')).json, { state: 'unknown', wipe: true });
    assert.equal((await mine.open('auto')).json.state, 'known');
    write.mock.restore();
    assert.equal((await env.state()).notice, '', '書けたら、知らせを消す');
    await env.stop();
    const again = await setup(t, { dir: env.home });
    assert.deepEqual((await again.state()).devices.map((d) => d.id), [devices[1].id], '起動し直しても、忘れたまま');
});

test('閉じる: Mac に書けなくても閉じ、書けるようになったら、自分で書く（J11・D41）', async (t) => {
    const env = await setup(t);
    await env.learn(await env.phone());
    const write = t.mock.method(fs, 'writeFileSync', () => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); });
    const r = await env.admin('/api/door/shut');
    assert.deepEqual([r.json.open, r.json.reason, r.json.notice], [false, 'human', 'not-saved']);
    write.mock.restore();
    await env.state();
    await env.stop();
    const again = await setup(t, { dir: env.home });
    assert.equal((await again.state()).reason, 'human');
});

test('忘れさせる・閉じる: モニターの返事を待っている途中でも、その iPhone に渡さない（J11）', async (t) => {
    const monitorPort = await freePort();
    let asked;
    let answer;
    const monitor = http.createServer((req, res) => {
        if (req.url === '/') return res.end('<meta name="autopilot-token" content="tok">');
        if (req.url === '/away') return res.end('{}');
        answer = () => res.end('{"updatedAt":1}');
        return asked();
    }).listen(monitorPort, '127.0.0.1');
    t.after(() => { monitor.closeAllConnections(); monitor.close(); });
    const env = await setup(t, { monitorPort });
    for (const stop of [async () => env.admin('/api/device/forget', { id: (await env.state()).devices[0].id }), () => env.admin('/api/door/shut')]) {
        const phone = await env.phone();
        await env.learn(phone);
        const waiting = new Promise((ok) => { asked = ok; });
        const got = phone.monitor('GET /board');
        await waiting;
        await stop();
        answer();
        assert.equal((await got).status, 0, '返事は届かない');
    }
});
