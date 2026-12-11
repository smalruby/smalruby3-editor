// A small QR code encoder for the standard assignments pages (CC0).
// It only does what the pages need: byte mode, error correction level M, versions 1 to 10
// (up to 213 bytes, enough for a URL). The result is drawn as an inline SVG at build time,
// so the pages need no library and no outside service.
// The steps follow the QR code specification (ISO/IEC 18004): data bits, Reed-Solomon
// error correction, interleaving, function patterns, the zigzag placement and the mask
// with the lowest penalty.

const MAX_VERSION = 10;
// Error correction level M: codewords per block and the number of blocks, by version (index 0 = version 1)
const ECC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const NUM_BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
// The format bits of level M
const ECC_FORMAT_BITS = 0;

const rawDataModules = (ver) => {
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
        const numAlign = Math.floor(ver / 7) + 2;
        result -= (25 * numAlign - 10) * numAlign - 55;
        if (ver >= 7) result -= 36;
    }
    return result;
};

const totalCodewords = (ver) => Math.floor(rawDataModules(ver) / 8);
const dataCodewords = (ver) => totalCodewords(ver) - ECC_PER_BLOCK[ver - 1] * NUM_BLOCKS[ver - 1];
// mode (4 bits) + length (8 bits up to version 9, 16 bits from version 10) + the bytes
const countBits = (ver) => (ver <= 9 ? 8 : 16);
const capacityBytes = (ver) => Math.floor((dataCodewords(ver) * 8 - 4 - countBits(ver)) / 8);

const alignmentPositions = (ver) => {
    if (ver === 1) return [];
    const size = ver * 4 + 17;
    const numAlign = Math.floor(ver / 7) + 2;
    const step = Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
    const result = [6];
    for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
};

// Multiplication in GF(2^8) with the polynomial 0x11D
const gfMultiply = (x, y) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
        z = (z << 1) ^ ((z >>> 7) * 0x11d);
        z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
};

const rsDivisor = (degree) => {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
        for (let j = 0; j < degree; j++) {
            result[j] = gfMultiply(result[j], root);
            if (j + 1 < degree) result[j] ^= result[j + 1];
        }
        root = gfMultiply(root, 0x02);
    }
    return result;
};

const rsRemainder = (data, divisor) => {
    const result = divisor.map(() => 0);
    data.forEach((b) => {
        const factor = b ^ result.shift();
        result.push(0);
        divisor.forEach((coef, i) => {
            result[i] ^= gfMultiply(coef, factor);
        });
    });
    return result;
};

const encodeData = (bytes, ver) => {
    const bits = [];
    const push = (value, length) => {
        for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
    };
    push(0b0100, 4);
    push(bytes.length, countBits(ver));
    bytes.forEach((b) => push(b, 8));
    const capacity = dataCodewords(ver) * 8;
    push(0, Math.min(4, capacity - bits.length));
    push(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
        codewords.push(bits.slice(i, i + 8).reduce((acc, b) => (acc << 1) | b, 0));
    }
    return codewords;
};

const addEccAndInterleave = (data, ver) => {
    const numBlocks = NUM_BLOCKS[ver - 1];
    const eccLen = ECC_PER_BLOCK[ver - 1];
    const raw = totalCodewords(ver);
    const numShortBlocks = numBlocks - (raw % numBlocks);
    const shortBlockLen = Math.floor(raw / numBlocks);
    const divisor = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < numBlocks; i++) {
        const dat = data.slice(k, k + shortBlockLen - eccLen + (i < numShortBlocks ? 0 : 1));
        k += dat.length;
        const ecc = rsRemainder(dat, divisor);
        if (i < numShortBlocks) dat.push(0);
        blocks.push(dat.concat(ecc));
    }
    const result = [];
    for (let i = 0; i < blocks[0].length; i++) {
        blocks.forEach((block, j) => {
            if (i !== shortBlockLen - eccLen || j >= numShortBlocks) result.push(block[i]);
        });
    }
    return result;
};

const MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

class Matrix {
    constructor(ver) {
        this.ver = ver;
        this.size = ver * 4 + 17;
        this.modules = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
        this.isFunction = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
    }

    setFunction(x, y, dark) {
        this.modules[y][x] = dark;
        this.isFunction[y][x] = true;
    }

    drawFunctionPatterns() {
        const { size } = this;
        for (let i = 0; i < size; i++) {
            this.setFunction(6, i, i % 2 === 0);
            this.setFunction(i, 6, i % 2 === 0);
        }
        [
            [3, 3],
            [size - 4, 3],
            [3, size - 4],
        ].forEach(([cx, cy]) => {
            for (let dy = -4; dy <= 4; dy++) {
                for (let dx = -4; dx <= 4; dx++) {
                    const dist = Math.max(Math.abs(dx), Math.abs(dy));
                    const x = cx + dx;
                    const y = cy + dy;
                    if (x >= 0 && x < size && y >= 0 && y < size) this.setFunction(x, y, dist !== 2 && dist !== 4);
                }
            }
        });
        const pos = alignmentPositions(this.ver);
        const last = pos.length - 1;
        pos.forEach((px, i) =>
            pos.forEach((py, j) => {
                if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
                for (let dy = -2; dy <= 2; dy++) {
                    for (let dx = -2; dx <= 2; dx++) {
                        this.setFunction(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
                    }
                }
            }),
        );
        this.drawFormatBits(0);
        this.drawVersion();
    }

    drawFormatBits(mask) {
        const data = (ECC_FORMAT_BITS << 3) | mask;
        let rem = data;
        for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        const bits = ((data << 10) | rem) ^ 0x5412;
        const bit = (i) => ((bits >>> i) & 1) !== 0;
        const { size } = this;
        for (let i = 0; i <= 5; i++) this.setFunction(8, i, bit(i));
        this.setFunction(8, 7, bit(6));
        this.setFunction(8, 8, bit(7));
        this.setFunction(7, 8, bit(8));
        for (let i = 9; i < 15; i++) this.setFunction(14 - i, 8, bit(i));
        for (let i = 0; i < 8; i++) this.setFunction(size - 1 - i, 8, bit(i));
        for (let i = 8; i < 15; i++) this.setFunction(8, size - 15 + i, bit(i));
        this.setFunction(8, size - 8, true);
    }

    drawVersion() {
        if (this.ver < 7) return;
        let rem = this.ver;
        for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
        const bits = (this.ver << 12) | rem;
        for (let i = 0; i < 18; i++) {
            const dark = ((bits >>> i) & 1) !== 0;
            const a = this.size - 11 + (i % 3);
            const b = Math.floor(i / 3);
            this.setFunction(a, b, dark);
            this.setFunction(b, a, dark);
        }
    }

    drawCodewords(data) {
        const { size } = this;
        let i = 0;
        for (let right = size - 1; right >= 1; right -= 2) {
            if (right === 6) right = 5;
            for (let vert = 0; vert < size; vert++) {
                for (let j = 0; j < 2; j++) {
                    const x = right - j;
                    const upward = ((right + 1) & 2) === 0;
                    const y = upward ? size - 1 - vert : vert;
                    if (!this.isFunction[y][x] && i < data.length * 8) {
                        this.modules[y][x] = ((data[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
                        i++;
                    }
                }
            }
        }
    }

    applyMask(mask) {
        for (let y = 0; y < this.size; y++) {
            for (let x = 0; x < this.size; x++) {
                if (!this.isFunction[y][x] && MASKS[mask](x, y)) this.modules[y][x] = !this.modules[y][x];
            }
        }
    }

    penalty() {
        const { size, modules } = this;
        let result = 0;
        const lines = [];
        for (let i = 0; i < size; i++) {
            lines.push(modules[i]);
            lines.push(modules.map((row) => row[i]));
        }
        // Rule 1: runs of 5 or more of the same color
        lines.forEach((line) => {
            let run = 1;
            for (let i = 1; i <= line.length; i++) {
                if (i < line.length && line[i] === line[i - 1]) {
                    run++;
                } else {
                    if (run >= 5) result += 3 + (run - 5);
                    run = 1;
                }
            }
        });
        // Rule 2: 2x2 blocks of the same color
        for (let y = 0; y < size - 1; y++) {
            for (let x = 0; x < size - 1; x++) {
                const c = modules[y][x];
                if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) result += 3;
            }
        }
        // Rule 3: patterns that look like a finder (1011101 with 4 light modules on a side)
        const finderLike = [
            [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0],
            [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1],
        ];
        lines.forEach((line) => {
            for (let i = 0; i + 11 <= line.length; i++) {
                finderLike.forEach((pattern) => {
                    if (pattern.every((p, k) => line[i + k] === (p === 1))) result += 40;
                });
            }
        });
        // Rule 4: balance of dark and light
        const dark = modules.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
        const total = size * size;
        result += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
        return result;
    }
}

/**
 * The smallest version (1 to 10) that holds the bytes at level M.
 * @param {number} length the number of bytes
 * @returns {number} the version
 */
export const versionFor = (length) => {
    for (let ver = 1; ver <= MAX_VERSION; ver++) {
        if (length <= capacityBytes(ver)) return ver;
    }
    throw new Error(`too long for a QR code of version ${MAX_VERSION}: ${length} bytes`);
};

/**
 * Encode text (UTF-8, byte mode, level M) into the modules of a QR code.
 * @param {string} text the text, such as a URL
 * @param {object} [options] options
 * @param {number} [options.mask] a fixed mask (0 to 7). Without it, the mask with the lowest penalty is used
 * @returns {{version: number, mask: number, size: number, modules: boolean[][]}} rows of modules (true = dark)
 */
export const encodeQr = (text, options = {}) => {
    const bytes = [...new TextEncoder().encode(text)];
    const ver = versionFor(bytes.length);
    const codewords = addEccAndInterleave(encodeData(bytes, ver), ver);
    const make = (mask) => {
        const m = new Matrix(ver);
        m.drawFunctionPatterns();
        m.drawCodewords(codewords);
        m.applyMask(mask);
        m.drawFormatBits(mask);
        return m;
    };
    let mask = options.mask;
    if (mask === undefined) {
        const penalties = MASKS.map((_, k) => make(k).penalty());
        mask = penalties.indexOf(Math.min(...penalties));
    }
    const m = make(mask);
    return { version: ver, mask, size: m.size, modules: m.modules };
};

/**
 * Draw a QR code as an inline SVG (dark modules on white, with the quiet zone of 4 modules).
 * @param {string} text the text, such as a URL
 * @param {object} [options] options
 * @param {number} [options.size] the width and height in CSS pixels
 * @param {string} [options.label] the accessible name of the image
 * @returns {string} the SVG
 */
export const qrSvg = (text, options = {}) => {
    const { size: n, modules } = encodeQr(text);
    const quiet = 4;
    const full = n + quiet * 2;
    const path = [];
    modules.forEach((row, y) => {
        for (let x = 0; x < n; x++) {
            if (!row[x]) continue;
            let w = 1;
            while (x + w < n && row[x + w]) w++;
            path.push(`M${x + quiet} ${y + quiet}h${w}v1h-${w}z`);
            x += w - 1;
        }
    });
    const px = options.size || 160;
    const label = options.label ? ` role="img" aria-label="${options.label}"` : ' aria-hidden="true"';
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" width="${px}" height="${px}"` +
        ` shape-rendering="crispEdges"${label}><rect width="${full}" height="${full}" fill="#fff"/>` +
        `<path fill="#000" d="${path.join('')}"/></svg>`
    );
};
