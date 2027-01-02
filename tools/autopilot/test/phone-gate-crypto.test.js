'use strict';
/** スマホの入口の証明書・署名・QR コード（#6123）。証明書は、本物の openssl と TLS で確かめる。 */
const test = require('node:test');
const assert = require('node:assert/strict'); // 緩い deepEqual は、物と null を同じとみなすことがある
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const { spawnSync } = require('node:child_process');
const x = require('../phone-gate/x509');
const s = require('../phone-gate/signed');
const { qrMatrix } = require('../phone-gate/qr');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const NAME = 'example-mac.local';
const root = x.createRoot({ name: NAME, now: NOW, days: 1826 });

const verify = (leafPem) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-x509-'));
    try {
        fs.writeFileSync(path.join(dir, 'ca.pem'), root.cert);
        fs.writeFileSync(path.join(dir, 'leaf.pem'), leafPem);
        const p = spawnSync('openssl', ['verify', '-x509_strict', '-purpose', 'sslserver', '-CAfile', path.join(dir, 'ca.pem'), path.join(dir, 'leaf.pem')], { encoding: 'utf8' });
        return `${p.stdout}${p.stderr}`;
    } finally {
        fs.rmSync(dir, { recursive: true });
    }
};

test('証明書: openssl の厳しい確かめに通り、Mac の名前だけに効く（J14・D52）', () => {
    const leaf = x.createLeaf({ root, name: NAME, now: NOW, days: 365 });
    assert.match(verify(leaf.cert), /: OK/);
    const c = new crypto.X509Certificate(leaf.cert);
    assert.equal(c.subjectAltName, `DNS:${NAME}`);
    assert.equal(c.ca, false);
    assert.equal(Math.round((Date.parse(c.validTo) - NOW) / DAY), 365);
    const ca = new crypto.X509Certificate(root.cert);
    assert.equal(ca.ca, true);
    assert.equal(Math.round((Date.parse(ca.validTo) - NOW) / DAY), 1826);
});

test('証明書: もとの証明書で、ほかの名前・番地の証明書を作っても、信じられない（nameConstraints）', () => {
    assert.match(verify(x.createLeaf({ root, name: 'www.example.com', now: NOW, days: 365 }).cert), /permitted subtree violation/);
    assert.match(verify(x.createLeaf({ root, name: NAME, ip: '192.0.2.1', now: NOW, days: 365 }).cert), /excluded subtree violation/);
});

test('証明書: Mac の証明書は、もとの証明書より長くしない', () => {
    const leaf = x.createLeaf({ root, name: NAME, now: NOW + 1700 * DAY, days: 365 });
    assert.equal(leaf.notAfter, root.notAfter);
});

test('証明書: 本物の https でつながる。もとの証明書が無いと、つながらない', async () => {
    const leaf = x.createLeaf({ root, name: NAME, now: NOW, days: 365 });
    const srv = https.createServer({ key: leaf.key, cert: leaf.cert }, (q, a) => a.end('ok'));
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    const get = (opt) => new Promise((ok) => {
        https.get({ host: '127.0.0.1', port: srv.address().port, servername: NAME, agent: false, ...opt }, (a) => { a.resume(); ok(a.statusCode); })
            .on('error', (e) => ok(e.code));
    });
    assert.equal(await get({ ca: root.cert }), 200);
    assert.equal(await get({ ca: root.cert, servername: 'other.local' }), 'ERR_TLS_CERT_ALTNAME_INVALID');
    assert.equal(await get({}), 'UNABLE_TO_VERIFY_LEAF_SIGNATURE');
    srv.close();
});

const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = pair.publicKey.export({ format: 'jwk' });
const request = (over = {}) => ({ method: 'POST', path: '/api/open', host: 'example-mac.local:8791', body: '{"use":"open"}', ...over });
const sign = (req, nonce, key = pair.privateKey) =>
    crypto.sign('sha256', Buffer.from(s.signedText({ ...req, nonce })), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');

test('署名: 中身・行き先・相手の名前のどれが変わっても通らない（D2）', () => {
    const box = s.nonceBox({ secret: Buffer.alloc(32, 1), limitMs: 60000 });
    const nonce = box.issue(NOW, crypto.randomBytes(16));
    const sig = sign(request(), nonce);
    const ok = (req, key = jwk) => s.verifySigned({ ...req, nonce, sig, publicKey: key });
    assert.equal(ok(request()), true);
    assert.equal(ok(request({ body: '{"use":"auto"}' })), false);
    assert.equal(ok(request({ path: '/api/pair' })), false);
    assert.equal(ok(request({ host: 'evil.local:8791' })), false);
    assert.equal(ok(request(), crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ format: 'jwk' })), false);
    for (const bad of ['', 'x', undefined, 'A'.repeat(86)]) assert.equal(s.verifySigned({ ...request(), nonce, sig: bad, publicKey: jwk }), false);
});

test('署名: 1 回だけ使える番号は、2 回め・1 分たったあと・作りものでは通らない', () => {
    const box = s.nonceBox({ secret: Buffer.alloc(32, 1), limitMs: 60000 });
    const n = box.issue(NOW, crypto.randomBytes(16));
    assert.equal(box.fresh(n, NOW + 59999), true);
    assert.equal(box.fresh(n, NOW + 60000), false);
    assert.equal(box.fresh(n, NOW - 1), false);
    box.spend(n, NOW);
    assert.equal(box.fresh(n, NOW + 1), false);
    assert.equal(s.nonceBox({ secret: Buffer.alloc(32, 2), limitMs: 60000 }).fresh(box.issue(NOW, crypto.randomBytes(16)), NOW), false);
    for (const bad of ['', 'a.b.c', undefined, `${n}x`]) assert.equal(box.fresh(bad, NOW), false);
    box.spend(box.issue(NOW + 120000, crypto.randomBytes(16)), NOW + 120000);
    assert.equal(box.size(), 1, '古い番号は覚えておかない');
});

test('鍵: 形の違う鍵は受け取らない', () => {
    assert.match(s.keyIdOf(jwk), /^[0-9a-f]{64}$/);
    for (const bad of [null, {}, { ...jwk, crv: 'P-384' }, { ...jwk, x: 'AAAA' }, { ...jwk, y: jwk.x }, { ...jwk, x: 5 }]) assert.equal(s.keyIdOf(bad), '');
    assert.equal(s.keyIdOf({ ...jwk, d: 'secret' }), s.keyIdOf(jwk));
});

/** 読み取り側（テスト専用）: 形式の情報・マスク・並べ方・誤り訂正の符号を、作る側と別に読み直す。 */
const readQr = (m) => {
    const size = m.length;
    const version = (size - 17) / 4;
    let fmt = 0;
    for (const [row, col] of [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]]) fmt = (fmt << 1) | m[row][col];
    fmt ^= 0x5412;
    assert.equal(fmt >> 13, 0, '誤り訂正は M');
    const mask = (fmt >> 10) & 7;
    const align = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] }[version];
    const reserved = (i, j) => (i < 9 && j < 9) || (i < 9 && j >= size - 8) || (i >= size - 8 && j < 9) || i === 6 || j === 6
        || align.some((a) => align.some((b) => !((a === 6 && b === 6) || (a === 6 && b === size - 7) || (a === size - 7 && b === 6)) && Math.abs(i - a) < 3 && Math.abs(j - b) < 3));
    const f = [(i, j) => (i + j) % 2, (i) => i % 2, (i, j) => j % 3, (i, j) => (i + j) % 3, (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2,
        (i, j) => ((i * j) % 2) + ((i * j) % 3), (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2][mask];
    const bits = [];
    let up = true;
    for (let right = size - 1; right > 0; right -= 2) {
        if (right === 6) right = 5;
        for (let k = 0; k < size; k++) {
            const i = up ? size - 1 - k : k;
            for (const j of [right, right - 1]) if (!reserved(i, j)) bits.push(m[i][j] ^ (f(i, j) === 0 ? 1 : 0));
        }
        up = !up;
    }
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    const [blocks, data] = { 1: [1, 16], 2: [1, 28], 3: [1, 44], 4: [2, 32], 5: [2, 43], 6: [4, 27] }[version];
    const out = [];
    for (let b = 0; b < blocks; b++) for (let i = 0; i < data; i++) out.push(bytes[b + i * blocks]);
    const all = out.map((v) => v.toString(2).padStart(8, '0')).join('');
    assert.equal(all.slice(0, 4), '0100');
    const n = parseInt(all.slice(4, 12), 2);
    return Buffer.from(Array.from({ length: n }, (_, i) => parseInt(all.slice(12 + i * 8, 20 + i * 8), 2))).toString();
};

test('QR コード: 短い名前から長い名前まで、読み直すと同じ URL になる', () => {
    for (const len of [1, 14, 26, 42, 62, 84, 106]) {
        const text = 'https://example-mac.local:8791/#abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_abcdefghijklmnopqrstuvwxyz'.slice(0, len);
        assert.equal(readQr(qrMatrix(text)), text);
    }
    assert.throws(() => qrMatrix('a'.repeat(300)), /長すぎる/);
});
