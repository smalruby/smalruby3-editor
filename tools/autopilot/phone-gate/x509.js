'use strict';
/**
 * x509.js — スマホの入口の証明書を作る（#6123・J14・D52）。
 *
 * openssl のコマンドを使わず、Node の標準の crypto だけで作る。Mac に初めからある openssl は LibreSSL、コンテナのものは
 * OpenSSL で、入れ方と既定がちがう。同じコードで同じ形にすれば、コンテナのテスト（本物の `openssl verify -x509_strict`）の
 * 結果が、そのまま Mac のものになる。鍵を一時ファイルやコマンドの引数に出さずに済む。
 *
 * - もとの証明書（iPhone に入れるもの）: 名前の制限（nameConstraints）で、この Mac の名前だけに効かせる。番地（IP）は全部断る。
 * - Mac の証明書: Subject Alternative Name は Mac の名前 1 つ。Authority Key Identifier で、もとの証明書を指す。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */
const crypto = require('node:crypto');

const DAY = 24 * 60 * 60 * 1000;

// --- DER（証明書の書き方）の小さな部品 ---
const der = (tag, ...parts) => {
    const body = Buffer.concat(parts);
    const n = body.length;
    const len = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : [0x82, n >> 8, n & 0xff];
    return Buffer.concat([Buffer.from([tag, ...len]), body]);
};
const seq = (...p) => der(0x30, ...p);
const octets = (b) => der(0x04, b);
const TRUE = Buffer.from([0x01, 0x01, 0xff]);
const oid = (text) => {
    const [a, b, ...rest] = text.split('.').map(Number);
    const out = [a * 40 + b];
    for (const v of rest) {
        const s = [v & 0x7f];
        for (let n = Math.floor(v / 128); n > 0; n = Math.floor(n / 128)) s.unshift((n & 0x7f) | 0x80);
        out.push(...s);
    }
    return der(0x06, Buffer.from(out));
};
/** 2049 年までは UTCTime、そのあとは GeneralizedTime（RFC 5280） */
const time = (ms) => {
    const t = `${new Date(ms).toISOString().slice(0, 19).replace(/[-:T]/g, '')}Z`;
    return Number(t.slice(0, 4)) < 2050 ? der(0x17, Buffer.from(t.slice(2))) : der(0x18, Buffer.from(t));
};
const nameOf = (cn) => seq(der(0x31, seq(oid('2.5.4.3'), der(0x0c, Buffer.from(cn)))));
const ext = (id, critical, value) => seq(oid(id), ...(critical ? [TRUE] : []), octets(value));
const ECDSA_SHA256 = seq(oid('1.2.840.10045.4.3.2'));
const toSeconds = (ms) => Math.floor(ms / 1000) * 1000;

/** 鍵の印（Subject Key Identifier）: 公開鍵の SHA-256 の先頭 20 バイト */
const keyMark = (spki) => crypto.createHash('sha256').update(spki).digest().subarray(0, 20);

function build({ subject, issuer, spki, signKey, from, to, extensions }) {
    const serial = crypto.randomBytes(16);
    serial[0] = (serial[0] & 0x7f) | 0x40; // 正の数にする
    const tbs = seq(
        der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), ECDSA_SHA256, nameOf(issuer),
        seq(time(from), time(to)), nameOf(subject), spki, der(0xa3, seq(...extensions)),
    );
    const sig = crypto.sign('sha256', tbs, signKey);
    const b64 = seq(tbs, ECDSA_SHA256, der(0x03, Buffer.from([0]), sig)).toString('base64').match(/.{1,64}/g).join('\n');
    return `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
}

const newKey = () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    return { privateKey, spki: publicKey.export({ type: 'spki', format: 'der' }), pem: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
};

/**
 * もとの証明書を作る。
 * @param {{name: string, now: number, days: number}} o name は「○○.local」
 * @returns {{name: string, subject: string, key: string, cert: string, notAfter: number}}
 */
function createRoot({ name, now, days }) {
    const k = newKey();
    const mark = keyMark(k.spki);
    // 作った日を入れて、作り直したときに、iPhone で古いほうを見分けて消せるようにする
    const subject = `autopilot スマホの入口 ${new Date(now).toISOString().slice(0, 10)}`;
    const notAfter = toSeconds(now + days * DAY);
    const cert = build({
        subject, issuer: subject, spki: k.spki, signKey: k.privateKey, from: now - DAY, to: notAfter,
        extensions: [
            ext('2.5.29.19', true, seq(TRUE, der(0x02, Buffer.from([0])))), // CA・その下に CA を作れない
            ext('2.5.29.15', true, der(0x03, Buffer.from([2, 0x04]))), // keyCertSign だけ
            ext('2.5.29.14', false, octets(mark)),
            ext('2.5.29.35', false, seq(der(0x80, mark))),
            ext('2.5.29.30', true, seq(
                der(0xa0, seq(der(0x82, Buffer.from(name)))), // 許す名前
                der(0xa1, seq(der(0x87, Buffer.alloc(8))), seq(der(0x87, Buffer.alloc(32)))), // 番地は IPv4・IPv6 とも全部断る
            )),
        ],
    });
    return { name, subject, key: k.pem, cert, notAfter };
}

/**
 * Mac の証明書を作る。もとの証明書より長くはしない。
 * @param {{root: object, name: string, now: number, days: number, ip?: string}} o ip は、番地を断ることのテストだけが使う
 * @returns {{key: string, cert: string, notAfter: number}}
 */
function createLeaf({ root, name, now, days, ip }) {
    const k = newKey();
    const signKey = crypto.createPrivateKey(root.key);
    const rootMark = keyMark(crypto.createPublicKey(signKey).export({ type: 'spki', format: 'der' }));
    const notAfter = Math.min(toSeconds(now + days * DAY), root.notAfter);
    const names = [der(0x82, Buffer.from(name)), ...(ip ? [der(0x87, Buffer.from(ip.split('.').map(Number)))] : [])];
    const cert = build({
        subject: name, issuer: root.subject, spki: k.spki, signKey, from: now - DAY, to: notAfter,
        extensions: [
            ext('2.5.29.19', true, seq()),
            ext('2.5.29.15', true, der(0x03, Buffer.from([7, 0x80]))), // digitalSignature だけ
            ext('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))), // サーバーの見分けだけ
            ext('2.5.29.17', false, seq(...names)),
            ext('2.5.29.14', false, octets(keyMark(k.spki))),
            ext('2.5.29.35', false, seq(der(0x80, rootMark))),
        ],
    });
    return { key: k.pem, cert, notAfter };
}

module.exports = { createRoot, createLeaf };
