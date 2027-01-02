'use strict';
// 公開する画像から、位置などの情報を落とす（#6134）
const { test } = require('node:test');
const assert = require('node:assert');
const { cleanImage } = require('../src/image-clean');

const SECRET = Buffer.from('GPS35.0N135.0E');
const be16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const be32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const seg = (m, data) => Buffer.concat([Buffer.from([0xff, m]), be16(data.length + 2), data]);
const exif = (orientation, little = false) => {
    const u16 = (n) => { const b = Buffer.alloc(2); if (little) b.writeUInt16LE(n); else b.writeUInt16BE(n); return b; };
    const u32 = (n) => (little ? le32(n) : be32(n));
    return Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from(little ? 'II' : 'MM'), u16(42), u32(8), u16(1), u16(0x112), u16(3), u32(1), u16(orientation), u16(0), u32(0), SECRET]);
};
const SCAN = Buffer.from([1, 2, 0xff, 0x00, 3, 0xff, 0xd0, 4]);
const jpeg = (...segs) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0x')), ...segs, seg(0xdb, Buffer.from('table')), seg(0xda, Buffer.from('scan')), SCAN, Buffer.from([0xff, 0xd9]), SECRET]);

test('JPEG: 位置・メモ・うしろに付いたものを落とし、絵と向きだけを残す', () => {
    for (const little of [false, true]) {
        const out = cleanImage(jpeg(seg(0xe1, exif(6, little)), seg(0xe2, Buffer.concat([Buffer.from('MPF\0'), SECRET])), seg(0xe2, Buffer.from('ICC_PROFILE\0color')), seg(0xed, SECRET), seg(0xfe, SECRET)), 'jpg');
        assert.ok(!out.includes(SECRET));
        assert.ok(out.includes('ICC_PROFILE') && out.includes('table') && out.includes(SCAN));
        assert.deepEqual([...out.subarray(-2)], [0xff, 0xd9]);
        const at = out.indexOf('Exif\0\0');
        assert.equal(out.readUInt16BE(at + 6 + 8 + 2 + 8), 6, '向き');
    }
    assert.ok(!cleanImage(jpeg(seg(0xe1, exif(1))), 'jpg').includes('Exif'));
    assert.ok(!cleanImage(jpeg(seg(0xe1, Buffer.from('Exif\0\0MM'))), 'jpg').includes('Exif'), '読めない向きは、付けない');
});

test('PNG・GIF・WebP も、絵に要るものだけを残す', () => {
    const chunk = (t, d) => Buffer.concat([be32(d.length), Buffer.from(t), d, be32(0)]);
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', Buffer.alloc(13)), chunk('tEXt', SECRET), chunk('iTXt', SECRET), chunk('eXIf', SECRET), chunk('tIME', Buffer.alloc(7)), chunk('xxXx', SECRET), chunk('PLTE', Buffer.from('pal')), chunk('IDAT', Buffer.from('data')), chunk('IEND', Buffer.alloc(0)), SECRET]);
    const p = cleanImage(png, 'png');
    assert.ok(!p.includes(SECRET) && !p.includes('tIME') && p.includes('PLTE') && p.includes('data'));

    const sub = (d) => Buffer.concat([Buffer.from([d.length]), d, Buffer.from([0])]);
    const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([1, 0, 1, 0, 0x80, 0, 0]), Buffer.alloc(6), Buffer.from([0x21, 0xfe]), sub(SECRET), Buffer.from([0x21, 0xff, 11]), Buffer.from('XMP DataXMP'), sub(SECRET),
        Buffer.from([0x21, 0xff, 11]), Buffer.from('NETSCAPE2.0'), sub(Buffer.from([1, 0, 0])), Buffer.from([0x21, 0xf9]), sub(Buffer.alloc(4)), Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0]), Buffer.from([2]), sub(Buffer.from('pix')), Buffer.from([0x3b]), SECRET]);
    const g = cleanImage(gif, 'gif');
    assert.ok(!g.includes(SECRET) && g.includes('NETSCAPE2.0') && g.includes('pix') && g[g.length - 1] === 0x3b);

    const riff = (t, d) => Buffer.concat([Buffer.from(t), le32(d.length), d, Buffer.alloc(d.length % 2)]);
    const inner = Buffer.concat([Buffer.from('WEBP'), riff('VP8X', Buffer.from([0x2c, 0, 0, 0, 1, 0, 0, 1, 0, 0])), riff('ICCP', Buffer.from('icc')), riff('VP8 ', Buffer.from('pixel')), riff('EXIF', SECRET), riff('XMP ', SECRET)]);
    const w = cleanImage(Buffer.concat([Buffer.from('RIFF'), le32(inner.length), inner, SECRET]), 'webp');
    assert.ok(!w.includes(SECRET) && w.includes('pixel'));
    assert.equal(w.readUInt32LE(4), w.length - 8);
    assert.equal(w[20], 0x20, 'EXIF と XMP があるという印を消す');
});

test('途中で切れた画像・知らない形は、そのまま通さずに断る', () => {
    const whole = { jpg: jpeg(), png: Buffer.from('89504e470d0a1a0a0000ffff49484452', 'hex'), gif: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00\x21\xfe\x09', 'latin1'), webp: Buffer.concat([Buffer.from('RIFF'), le32(400), Buffer.from('WEBPVP8 '), le32(300)]) };
    for (const [type, buf] of Object.entries(whole)) assert.throws(() => cleanImage(type === 'jpg' ? buf.subarray(0, 20) : buf, type), type);
    assert.throws(() => cleanImage(SECRET, 'svg'));
});
