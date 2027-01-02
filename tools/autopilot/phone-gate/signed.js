'use strict';
/**
 * signed.js — iPhone の中の取り出せない鍵の署名で見分ける（#6123・D2）。cookie は使わない。
 *
 * 署名するのは「方法・行き先・相手の名前・1 回だけの番号・本文の sha256」。どれが変わっても通らない。
 * 番号は Mac の印（HMAC）付きで配るので、配った分を覚えておかなくてよい（覚えるのは、正しい署名で使われた番号だけ。
 * 覚えていない端末が番号を取り続けても、メモリは増えない）。時計・乱数は引数で受ける。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */
const crypto = require('node:crypto');

/** 署名する文。web/signed-text.js と同じ形（phone-gate-flow.test.js が、同じであることを確かめる） */
function signedText({ method, path, host, nonce, body }) {
    const hash = crypto.createHash('sha256').update(body).digest('hex');
    return ['autopilot-phone-v1', method, path, host, nonce, hash].join('\n');
}

function publicKeyOf(jwk) {
    if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256') return null;
    const { x, y } = jwk;
    if (![x, y].every((v) => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v))) return null;
    try {
        return crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x, y }, format: 'jwk' });
    } catch {
        return null; // 曲線の上に無い点
    }
}

/** 公開鍵から iPhone の番号を作る。形が違えば空 */
function keyIdOf(jwk) {
    const key = publicKeyOf(jwk);
    return key ? crypto.createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex') : '';
}

/** 署名が合うか */
function verifySigned({ method, path, host, nonce, body, sig, publicKey }) {
    const key = publicKeyOf(publicKey);
    if (!key || typeof sig !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(sig)) return false;
    const text = Buffer.from(signedText({ method, path, host, nonce, body }));
    return crypto.verify('sha256', text, { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'));
}

/**
 * 1 回だけ使える番号。
 * @param {{secret: Buffer, limitMs: number}} o
 * @returns {{issue: Function, fresh: Function, spend: Function, size: Function}}
 */
function nonceBox({ secret, limitMs }) {
    const spent = new Map();
    const tag = (head) => crypto.createHmac('sha256', secret).update(`nonce:${head}`).digest('base64url');
    const live = (at, now) => now >= at && now < at + limitMs;
    const atOf = (nonce) => parseInt(nonce.split('.')[0], 36);
    return {
        issue(now, random) {
            const head = `${now.toString(36)}.${random.toString('base64url')}`;
            return `${head}.${tag(head)}`;
        },
        fresh(nonce, now) {
            if (typeof nonce !== 'string' || nonce.length > 120) return false;
            const cut = nonce.lastIndexOf('.');
            const a = Buffer.from(tag(nonce.slice(0, Math.max(cut, 0))));
            const b = Buffer.from(nonce.slice(cut + 1));
            return a.length === b.length && crypto.timingSafeEqual(a, b) && live(atOf(nonce), now) && !spent.has(nonce);
        },
        spend(nonce, now) {
            for (const [n, at] of spent) if (!live(at, now)) spent.delete(n);
            spent.set(nonce, atOf(nonce));
        },
        size: () => spent.size,
    };
}

module.exports = { signedText, keyIdOf, verifySigned, nonceBox };
