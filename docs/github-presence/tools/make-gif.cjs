// Build the README demo GIF from the captured frames (f000.png, f001.png, ...).
// Usage: node docs/github-presence/tools/make-gif.cjs <frames-dir> <out.gif> <width> <height>
// Unchanged pixels become transparent in later frames, which keeps the file small.
const Jimp = require('jimp');
const {GifWriter} = require('omggif');
const fs = require('fs');
const [dir, outPath, outW, outH] = [process.argv[2], process.argv[3], +process.argv[4], +process.argv[5]];
if (!dir || !outPath || !(outW > 0) || !(outH > 0)) {
    console.error('Usage: node make-gif.cjs <frames-dir> <out.gif> <width> <height>');
    process.exit(2);
}
(async () => {
    const files = fs
        .readdirSync(dir)
        .filter(f => /^f\d+\.png$/.test(f))
        .sort();
    if (files.length === 0) throw new Error(`No frames (f000.png, ...) in ${dir}`);
    const frames = [];
    for (const f of files) {
        const img = await Jimp.read(`${dir}/${f}`);
        img.resize(outW, outH, Jimp.RESIZE_BILINEAR);
        frames.push(img.bitmap.data);
    }
    // palette: quantize to 5-6-5 bits, take the 255 most frequent colors
    const q = (r, g, b) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
    const counts = new Map();
    for (const d of frames)
        for (let i = 0; i < d.length; i += 4) {
            const k = q(d[i], d[i + 1], d[i + 2]);
            counts.set(k, (counts.get(k) || 0) + 1);
        }
    const top = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 255)
        .map(e => e[0]);
    const pal = top.map(k => [(((k >> 11) & 31) << 3) | 4, (((k >> 5) & 63) << 2) | 2, ((k & 31) << 3) | 4]);
    const palette = pal.map(([r, g, b]) => (r << 16) | (g << 8) | b);
    while (palette.length < 256) palette.push(0);
    const TRANSP = 255;
    const cache = new Map();
    const nearest = k => {
        if (cache.has(k)) return cache.get(k);
        const r = ((k >> 11) & 31) << 3,
            g = ((k >> 5) & 63) << 2,
            b = (k & 31) << 3;
        let best = 0,
            bd = Infinity;
        for (let j = 0; j < pal.length; j++) {
            const dr = pal[j][0] - r,
                dg = pal[j][1] - g,
                db = pal[j][2] - b;
            const dd = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
            if (dd < bd) {
                bd = dd;
                best = j;
            }
        }
        cache.set(k, best);
        return best;
    };
    const buf = Buffer.alloc(outW * outH * frames.length + 1024 * 1024);
    const gw = new GifWriter(buf, outW, outH, {palette, loop: 0});
    let prev = null;
    frames.forEach((d, fi) => {
        const idx = new Uint8Array(outW * outH);
        for (let p = 0, i = 0; p < idx.length; p++, i += 4) idx[p] = nearest(q(d[i], d[i + 1], d[i + 2]));
        let out = idx,
            opts = {delay: fi === frames.length - 1 ? 200 : 12, disposal: 1};
        if (prev) {
            out = idx.slice();
            for (let p = 0; p < out.length; p++) if (out[p] === prev[p]) out[p] = TRANSP;
            opts.transparent = TRANSP;
        }
        gw.addFrame(0, 0, outW, outH, out, opts);
        prev = idx;
    });
    fs.writeFileSync(outPath, buf.subarray(0, gw.end()));
    console.log(outPath, fs.statSync(outPath).size);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
