'use strict';
// SPDX-License-Identifier: MIT
/**
 * image-clean.js — 公開する画像から、位置・撮った機械・メモなどを落とす純粋関数（#6134）。
 *
 * 消すものを並べるのではなく、絵を出すのに要る部分だけを残す（知らない部分に何が入っていても出さない）。絵は作り直さないので、画質は変わらない。
 * 読めない形は、そのまま通さずに投げる。
 */

const bad = () => { throw new Error('image cannot be cleaned'); };
/** n バイト読めるところまでで切る。足りなければ投げる */
const take = (buf, from, n) => (from + n <= buf.length ? buf.subarray(from, from + n) : bad());

/** EXIF の向き（2〜8）。無い・読めないなら null */
function orientationOf(data) {
    try {
        const tiff = data.subarray(6);
        const little = tiff.toString('latin1', 0, 2) === 'II';
        const u16 = (at) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
        const ifd = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
        for (let i = 0; i < u16(ifd); i++) {
            const at = ifd + 2 + i * 12;
            if (u16(at) === 0x112) return u16(at + 8) >= 2 && u16(at + 8) <= 8 ? u16(at + 8) : null;
        }
    } catch { /* 途中で切れている */ }
    return null;
}

/** 向きだけの EXIF。落とすと、スマホの写真が横倒しになる */
const orientationSegment = (o) => Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from('Exif\0\0MM'), 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);

function cleanJpeg(buf) {
    const out = [take(buf, 0, 2)];
    for (let at = 2; ;) {
        if (take(buf, at, 2)[0] !== 0xff) bad();
        const marker = buf[at + 1];
        if (marker === 0xff) { at += 1; continue; } // 詰めもの
        if (marker === 0xd9) { out.push(buf.subarray(at, at + 2)); return Buffer.concat(out); } // ここより後ろは絵ではない
        const size = take(buf, at + 2, 2).readUInt16BE(0);
        if (size < 2) bad();
        const seg = take(buf, at, size + 2);
        const name = seg.toString('latin1', 4, 16);
        const o = marker === 0xe1 && name.startsWith('Exif\0') ? orientationOf(seg.subarray(4)) : null;
        if (o) out.push(orientationSegment(o));
        // 付け足しの部分（APPn・メモ）で残すのは、JFIF・色の決まり（ICC・Adobe）だけ
        const extra = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
        if (!extra || (marker === 0xe0 && name.startsWith('JFIF\0')) || (marker === 0xe2 && name.startsWith('ICC_PROFILE\0')) || (marker === 0xee && name.startsWith('Adobe'))) out.push(seg);
        at += size + 2;
        if (marker !== 0xda) continue;
        const from = at;
        while (!(take(buf, at, 2)[0] === 0xff && buf[at + 1] !== 0 && !(buf[at + 1] >= 0xd0 && buf[at + 1] <= 0xd7))) at += 1;
        out.push(buf.subarray(from, at));
    }
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT']);
function cleanPng(buf) {
    const out = [take(buf, 0, 8)];
    for (let at = 8; ;) {
        const chunk = take(buf, at, take(buf, at, 8).readUInt32BE(0) + 12);
        const type = chunk.toString('latin1', 4, 8);
        if (PNG_KEEP.has(type)) out.push(chunk);
        if (type === 'IEND') return Buffer.concat(out);
        at += chunk.length;
    }
}

function cleanGif(buf) {
    const table = (flags) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
    /** 小分けのデータの終わり */
    const blocksEnd = (at) => { let i = at; while (take(buf, i, 1)[0]) i += buf[i] + 1; return i + 1; };
    let at = 13 + table(take(buf, 0, 13)[10]);
    const out = [take(buf, 0, at)];
    for (;;) {
        const kind = take(buf, at, 1)[0];
        if (kind === 0x3b) { out.push(buf.subarray(at, at + 1)); return Buffer.concat(out); }
        let end;
        let keep = true;
        if (kind === 0x2c) end = blocksEnd(at + 10 + table(take(buf, at, 10)[9]) + 1);
        else if (kind === 0x21) {
            end = blocksEnd(at + 2);
            // 絵の時間と、くり返しの回数だけを残す
            keep = buf[at + 1] === 0xf9 || (buf[at + 1] === 0xff && buf.toString('latin1', at + 3, at + 14) === 'NETSCAPE2.0');
        } else bad();
        if (keep) out.push(take(buf, at, end - at));
        at = end;
    }
}

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
function cleanWebp(buf) {
    const end = take(buf, 0, 12).readUInt32LE(4) + 8;
    take(buf, 0, end);
    const out = [Buffer.from('WEBP')];
    for (let at = 12; at < end;) {
        const size = take(buf, at, 8).readUInt32LE(4);
        const chunk = Buffer.from(take(buf, at, 8 + size + (size % 2)));
        const type = chunk.toString('latin1', 0, 4);
        if (type === 'VP8X') chunk[8] &= ~0x0c; // EXIF と XMP があるという印
        if (WEBP_KEEP.has(type)) out.push(chunk);
        at += chunk.length;
    }
    const body = Buffer.concat(out);
    const head = Buffer.from('RIFF\0\0\0\0');
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body]);
}

/**
 * @param {Buffer} buf
 * @param {string} type talk.js の imageTypeOf の種類
 * @returns {Buffer} 絵に要る部分だけの画像
 */
function cleanImage(buf, type) {
    const clean = { jpg: cleanJpeg, png: cleanPng, gif: cleanGif, webp: cleanWebp }[type];
    return clean ? clean(buf) : bad();
}

module.exports = { cleanImage };
