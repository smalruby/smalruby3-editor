'use strict';
/** スマホの入口の決まり（#6123）: QR コード・4 けた・覚える日数・入口を開けるか・証明書の作り直し。 */
const test = require('node:test');
const assert = require('node:assert/strict'); // 緩い deepEqual は、物と null を同じとみなすことがある
const r = require('../phone-gate/rules');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const T0 = Date.parse('2027-01-02T03:00:00Z');
const L = r.DEFAULT_LIMITS;
const SECRET = Buffer.alloc(32, 7);
const codeOf = (n) => r.makeCode(SECRET, Buffer.alloc(16, n));
const shown = (n = 1, at = T0) => r.newPairing({ id: `p${n}`, code: codeOf(n), now: at });
const claim = (pairing, over = {}) => r.claimPairing({
    pairing, code: codeOf(1), secret: SECRET, keyId: 'A', publicKey: { x: 'x', y: 'y' }, label: 'iPhone', digits: '4816', now: T0 + MIN, limits: L, ...over,
});

test('QR コード: 5 分の前は使え、ちょうど 5 分とそのあとは使えない（J12・D33）', () => {
    assert.equal(claim(shown(), { now: T0 + 5 * MIN - 1 }).ok, true);
    for (const now of [T0 + 5 * MIN, T0 + 5 * MIN + 1]) {
        assert.deepEqual(claim(shown(), { now }), { ok: false, reason: 'expired', mistake: false });
    }
});

test('QR コード: 1 台が読んだら、2 台めは使えない。同じ iPhone の読み直しは同じ 4 けた（J12）', () => {
    const first = claim(shown());
    assert.equal(first.pairing.claim.digits, '4816');
    assert.deepEqual(claim(first.pairing, { keyId: 'B', digits: '1111' }), { ok: false, reason: 'used', mistake: false });
    const again = claim(first.pairing, { digits: '2222' });
    assert.equal(again.ok, true);
    assert.equal(again.pairing.claim.digits, '4816');
    assert.equal(again.pairing.claim.at, T0 + MIN, '読み直しても、待つ 5 分は延びない');
});

test('QR コード: 新しいものを出すと、前のものは使えない。まちがいには数えない（D35・D45）', () => {
    assert.deepEqual(claim(shown(2)), { ok: false, reason: 'expired', mistake: false });
    assert.deepEqual(claim(null), { ok: false, reason: 'expired', mistake: false });
});

test('QR コード: Mac が出したことの無いものだけを、まちがいに数える（D45）', () => {
    for (const code of ['', 'x', undefined, 5, r.makeCode(Buffer.alloc(32, 8), Buffer.alloc(16, 1)), `${codeOf(1)}A`]) {
        assert.deepEqual(claim(shown(), { code }), { ok: false, reason: 'unknown', mistake: true });
    }
});

test('読んだあとは、Mac で押すまで 5 分待ち、ちょうど 5 分で取り消す（D34）', () => {
    const { pairing } = claim(shown(), { now: T0 + 4 * MIN });
    assert.ok(r.currentPairing(pairing, T0 + 9 * MIN - 1, L));
    assert.equal(r.currentPairing(pairing, T0 + 9 * MIN, L), null);
    assert.equal(r.currentPairing(shown(), T0 - 1, L), null, '時計が戻ったら使えない');
});

test('Mac で押すまで覚えない。見えている 4 けたと番号が合うときだけ覚える（J12）', () => {
    const { pairing } = claim(shown());
    const ask = (over) => r.approvePairing({ pairing, devices: [], id: 'p1', digits: '4816', now: T0 + 2 * MIN, limits: L, ...over });
    assert.equal(r.phoneState({ devices: [], pairing, keyId: 'A', now: T0 + 2 * MIN, limits: L }), 'waiting');
    assert.equal(ask({ pairing: shown() }).ok, false, 'まだだれも読んでいない');
    assert.equal(ask({ id: 'p0' }).ok, false);
    assert.equal(ask({ digits: '4817' }).ok, false);
    assert.equal(ask({ now: T0 + 6 * MIN }).ok, false, '待ちの 5 分が過ぎた');
    const ok = ask({});
    assert.equal(ok.devices.length, 1);
    assert.equal(r.phoneState({ devices: ok.devices, pairing: null, keyId: 'A', now: T0 + 2 * MIN, limits: L }), 'known');
    assert.equal(r.phoneState({ devices: ok.devices, pairing: null, keyId: 'B', now: T0 + 2 * MIN, limits: L }), 'unknown');
});

test('覚えている iPhone をもう一度覚えさせると、1 台のまま始めからになる（D38）', () => {
    const { pairing } = claim(shown());
    const old = [{ keyId: 'A', publicKey: {}, label: 'iPhone', learnedAt: T0 - 100 * DAY, usedAt: T0 - 90 * DAY }];
    const { devices } = r.approvePairing({ pairing, devices: old, id: 'p1', digits: '4816', now: T0 + 2 * MIN, limits: L });
    assert.deepEqual(devices.map((d) => [d.keyId, d.learnedAt, d.usedAt]), [['A', T0 + 2 * MIN, T0 + 2 * MIN]]);
});

test('180 日: 前は使え、ちょうどで消える。人間が使うと延び、自動の読み直しでは延びない（D31・D32）', () => {
    const d = [{ keyId: 'A', publicKey: {}, label: 'iPhone', learnedAt: T0, usedAt: T0 }];
    assert.equal(r.liveDevices(d, T0 + 180 * DAY - 1, L).length, 1);
    assert.equal(r.liveDevices(d, T0 + 180 * DAY, L).length, 0);
    const human = r.useDevice(d, 'A', T0 + 100 * DAY, true);
    assert.equal(r.liveDevices(human, T0 + 280 * DAY - 1, L).length, 1);
    assert.equal(r.useDevice(d, 'A', T0 + 100 * DAY, false), d);
    assert.equal(d[0].usedAt, T0, '元の一覧を書きかえない');
});

test('入口: 1 台も覚えていないあいだは、QR コードを出しているあいだだけ開く（D48）', () => {
    const door = { homes: [{ router: 'a0:00:00:00:00:01' }], human: 0, mistakes: 0 };
    const base = { devices: [], pairing: null, cert: { usable: true }, address: '192.0.2.1', router: 'a0:00:00:00:00:01', door };
    assert.deepEqual(r.gatePlan(base), { open: false, reason: 'empty' });
    assert.equal(r.gatePlan({ ...base, pairing: shown() }).open, true);
    assert.equal(r.gatePlan({ ...base, devices: [{}] }).open, true);
    assert.equal(r.gatePlan({ ...base, devices: [{}], address: '' }).reason, 'network');
    assert.equal(r.gatePlan({ ...base, devices: [{}], cert: { usable: false } }).reason, 'cert');
});

test('証明書: 30 日前から案内・期限で使えない・名前が変わったら作り直し（D52）', () => {
    const root = { name: 'example-mac.local', notAfter: T0 + 1000 * DAY };
    const leaf = { notAfter: T0 + 365 * DAY };
    const plan = (now, over = {}) => r.certPlan({ name: 'example-mac.local', root, leaf, now, limits: L, ...over });
    assert.deepEqual(plan(T0), { usable: true, root: 'ok', renewLeaf: false, daysLeft: 1000 });
    assert.equal(plan(root.notAfter - 30 * DAY - 1).root, 'ok');
    assert.equal(plan(root.notAfter - 30 * DAY).root, 'soon');
    assert.equal(plan(root.notAfter - 30 * DAY).usable, true);
    assert.deepEqual([plan(root.notAfter).root, plan(root.notAfter).usable], ['expired', false]);
    assert.deepEqual([plan(T0, { name: 'other.local' }).root, plan(T0, { name: 'other.local' }).usable], ['name', false]);
    assert.equal(plan(T0, { root: null }).root, 'missing');
    assert.equal(plan(T0, { name: '' }).root, 'noname');
});

test('Mac の証明書は 30 日前に自動で作り直す。もとの証明書の期限で切った分は、くり返し作らない（D52）', () => {
    const root = { name: 'a.local', notAfter: T0 + 400 * DAY };
    const plan = (leaf, now) => r.certPlan({ name: 'a.local', root, leaf, now, limits: L }).renewLeaf;
    assert.equal(plan({ notAfter: T0 + 365 * DAY }, T0 + 335 * DAY - 1), false);
    assert.equal(plan({ notAfter: T0 + 365 * DAY }, T0 + 335 * DAY), true);
    assert.equal(plan(null, T0), true);
    assert.equal(plan({ notAfter: root.notAfter }, root.notAfter - DAY), false);
});

test('分・日の上限は、設定で変えられる。おかしな値は既定のまま', () => {
    const l = r.limitsFrom({ qrMinutes: 3, approveMinutes: 2, rememberDays: 30, rootWarnDays: 10 });
    assert.deepEqual([l.qrMs, l.approveMs, l.rememberMs, l.rootWarnMs], [3 * MIN, 2 * MIN, 30 * DAY, 10 * DAY]);
    for (const bad of [0, -1, 'x', null, Infinity, 1e9]) assert.equal(r.limitsFrom({ qrMinutes: bad }).qrMs, 5 * MIN);
    assert.deepEqual(r.limitsFrom(null), L);
});

test('待つ番地: 家の中の番地だけを選ぶ（VPN・Docker・外の番地では待たない）', () => {
    const v4 = (address, internal = false) => ({ family: 'IPv4', address, internal });
    assert.equal(r.lanAddress({ lo0: [v4('127.0.0.1', true)], utun3: [v4('10.0.0.9')], bridge100: [v4('192.168.64.1')] }), '');
    assert.equal(r.lanAddress({ en5: [v4('192.168.9.9')], en0: [{ family: 'IPv6', address: 'fe80::1' }, v4('192.168.1.5')] }), '192.168.1.5');
    assert.equal(r.lanAddress({ en10: [v4('192.168.9.9')], en2: [v4('192.168.1.5')] }), '192.168.1.5', '番号の若い順（文字の順ではない）');
    assert.equal(r.lanAddress({ en0: [v4('203.0.113.5')] }), '');
    assert.equal(r.lanAddress({ en0: [v4('172.32.0.1')] }), '');
    assert.equal(r.lanAddress({ en0: [v4('172.20.10.2')] }), '172.20.10.2');
});

test('Mac の名前を、証明書に入れてよい形だけにする', () => {
    assert.equal(r.localName('Example-Mac\n'), 'example-mac.local');
    assert.equal(r.localName('example-mac.local'), 'example-mac.local');
    for (const bad of ['', 'a b', '-a', 'あ', 'a'.repeat(64), 'a.b.local']) assert.equal(r.localName(bad), '');
});

test('iPhone が証明書を信じずに切ったことだけを見分ける（D3・D51）', () => {
    assert.equal(r.isTrustRefusal('ERR_SSL_TLSV1_ALERT_UNKNOWN_CA'), true);
    assert.equal(r.isTrustRefusal('ERR_SSL_SSLV3_ALERT_CERTIFICATE_UNKNOWN'), true);
    assert.equal(r.isTrustRefusal('ERR_SSL_SSL/TLS_ALERT_CERTIFICATE_UNKNOWN'), true, 'OpenSSL 3.5 からの書き方');
    for (const c of ['ECONNRESET', 'ERR_SSL_HTTP_REQUEST', undefined]) assert.equal(r.isTrustRefusal(c), false);
});

test('証明書の案内は、信じる設定のあとに QR コードを読む順で、警告が出たら進まずに閉じるよう伝える（#6351）', () => {
    const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../phone-gate/web/admin.html'), 'utf8');
    const steps = html.slice(html.indexOf('id="steps"'), html.indexOf('</ol>'));
    const at = ['証明書信頼設定', 'ここまで済ませてから、QR コードを読みます', '警告の画面が出たら、進まずに閉じます', '証明書を信じる設定を済ませてから、もう一度読みます'].map((w) => steps.indexOf(w));
    assert.ok(at.every((n, i) => n > (i ? at[i - 1] : 0)), String(at));
});
