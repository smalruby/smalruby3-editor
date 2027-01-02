'use strict';
/**
 * qr.js — QR コードの点の並びを作る（#6123）。依存を足さないための小さな実装で、要る分だけを持つ:
 * 8 ビットの文字・誤り訂正 M・型番 1〜6（106 バイトまで。型番 7 からは要る情報が増えるので持たない）。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */

/** 型番ごとの [かたまりの数, 1 つの中身のバイト, 1 つの誤り訂正のバイト, 位置合わせの点] */
const VERSIONS = [
    null, [1, 16, 10, []], [1, 28, 16, [6, 18]], [1, 44, 26, [6, 22]], [2, 32, 18, [6, 26]], [2, 43, 24, [6, 30]], [4, 27, 16, [6, 34]],
];

const MASKS = [
    (i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
    (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
    (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0,
];

/** GF(256) のかけ算（0x11d） */
function mul(a, b) {
    let r = 0;
    for (let i = 7; i >= 0; i--) r = (r << 1) ^ ((r >> 7) * 0x11d) ^ (((b >> i) & 1) * a);
    return r;
}

/** リード・ソロモンの誤り訂正のバイト */
function errorBytes(data, n) {
    const gen = new Array(n).fill(0);
    gen[n - 1] = 1;
    for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) {
        for (let j = 0; j < n; j++) gen[j] = mul(gen[j], root) ^ (j + 1 < n ? gen[j + 1] : 0);
    }
    const rest = new Array(n).fill(0);
    for (const b of data) {
        const f = b ^ rest.shift();
        rest.push(0);
        for (let j = 0; j < n; j++) rest[j] ^= mul(gen[j], f);
    }
    return rest;
}

function codewords(bytes, [blocks, perBlock, ecc]) {
    const bits = [0, 1, 0, 0];
    const push = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
    push(bytes.length, 8);
    for (const b of bytes) push(b, 8);
    const total = blocks * perBlock * 8;
    push(0, Math.min(4, total - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; data.length < total / 8; pad ^= 0xec ^ 0x11) data.push(pad);
    const parts = Array.from({ length: blocks }, (_, b) => data.slice(b * perBlock, (b + 1) * perBlock));
    const errs = parts.map((p) => errorBytes(p, ecc));
    const out = [];
    for (let i = 0; i < perBlock; i++) for (const p of parts) out.push(p[i]);
    for (let i = 0; i < ecc; i++) for (const e of errs) out.push(e[i]);
    return out;
}

/** 読みにくさの点数（小さいほどよい。規格の 4 つの決まり） */
function penalty(m) {
    const n = m.length;
    let score = 0;
    let dark = 0;
    const lines = [...m, ...m.map((_, j) => m.map((row) => row[j]))];
    for (const line of lines) {
        const s = line.join('');
        for (const run of s.match(/0+|1+/g)) if (run.length >= 5) score += run.length - 2;
        for (let i = 0; i + 11 <= n; i++) {
            const w = s.slice(i, i + 11);
            if (w === '10111010000' || w === '00001011101') score += 40;
        }
    }
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            dark += m[i][j];
            if (i && j && m[i][j] === m[i - 1][j] && m[i][j] === m[i][j - 1] && m[i][j] === m[i - 1][j - 1]) score += 3;
        }
    }
    return score + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
}

/**
 * 文字から QR コードの点の並びを作る。
 * @param {string} text 入れる文字（106 バイトまで）
 * @returns {number[][]} 1 が黒。まわりの余白は入っていない（4 つ分あける）
 */
function qrMatrix(text) {
    const bytes = Buffer.from(text);
    const version = VERSIONS.findIndex((v) => v && v[0] * v[1] - 2 >= bytes.length);
    if (version < 0) throw new Error('QR コードに入れる文字が長すぎる');
    const [, , , align] = VERSIONS[version];
    const n = 17 + version * 4;
    const m = Array.from({ length: n }, () => new Array(n).fill(0));
    const fixed = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (i, j, v) => {
        if (i < 0 || j < 0 || i >= n || j >= n) return;
        m[i][j] = v ? 1 : 0;
        fixed[i][j] = true;
    };
    for (let k = 0; k < n; k++) { set(6, k, k % 2 === 0); set(k, 6, k % 2 === 0); }
    for (const [ci, cj] of [[3, 3], [3, n - 4], [n - 4, 3]]) {
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const d = Math.max(Math.abs(i), Math.abs(j)); set(ci + i, cj + j, d !== 2 && d !== 4); }
    }
    for (const a of align) {
        for (const b of align) {
            if ((a === 6 && (b === 6 || b === n - 7)) || (a === n - 7 && b === 6)) continue;
            for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(a + i, b + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
        }
    }
    const format = (mask) => {
        let rem = mask; // 誤り訂正 M の印は 00
        for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
        const bits = ((mask << 10) | rem) ^ 0x5412;
        const bit = (i) => (bits >> i) & 1;
        for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
        set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
        for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
        for (let i = 0; i < 8; i++) set(8, n - 1 - i, bit(i));
        for (let i = 8; i < 15; i++) set(n - 15 + i, 8, bit(i));
        set(n - 8, 8, 1);
    };
    format(0);
    const words = codewords(bytes, VERSIONS[version]);
    let at = 0;
    for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
        if (right === 6) right = 5;
        for (let k = 0; k < n; k++) {
            const i = up ? n - 1 - k : k;
            for (const j of [right, right - 1]) {
                if (fixed[i][j]) continue;
                m[i][j] = at < words.length * 8 ? (words[at >> 3] >> (7 - (at & 7))) & 1 : 0;
                at++;
            }
        }
    }
    const flip = (mask) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!fixed[i][j] && MASKS[mask](i, j)) m[i][j] ^= 1; };
    let best = 0;
    let low = Infinity;
    for (let mask = 0; mask < 8; mask++) {
        flip(mask);
        format(mask);
        const p = penalty(m);
        if (p < low) { low = p; best = mask; }
        flip(mask);
    }
    flip(best);
    format(best);
    return m;
}

module.exports = { qrMatrix };
