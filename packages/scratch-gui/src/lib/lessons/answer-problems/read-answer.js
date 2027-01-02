// === Smalruby: This file is Smalruby-specific (answer problems: read what the student wrote) ===
// 生徒が欄に書いた答えを読む純粋関数。書き方のゆれ（全角・空白・いろいろなマイナス・単位・桁の「,」）は同じ数にする。

// 全角の － は NFKC で - になる。ほかの、マイナスのつもりで入る横棒
const MINUS = /^[‐‑‒–—―−ー─]/;
const NUMBER = /^([+-]?)\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(.*)$/;
// 単位（「円」「L」など）。数字・記号の入ったものは、計算の途中や打ちまちがいなので単位とみなさない
const UNIT = /^[^\d\s+\-*/÷×%=<>.,][^\d+*/÷×=<>]*$/;

const normalize = (text) => String(text).normalize('NFKC').trim();

/**
 * 書いた答えを数として読む。
 * @param {string} text - 書いた文字。
 * @returns {?number} 数。数として読めなければ null。
 */
export const readNumber = (text) => {
    const match = normalize(text).replace(MINUS, '-').replace(/、/g, ',').match(NUMBER);
    if (!match) return null;
    const [, sign, whole, fraction = '', unit] = match;
    if (unit !== '' && !UNIT.test(unit)) return null;
    const value = Number(`${whole.replace(/,/g, '')}${fraction}`);
    // -0 は 0 にそろえる
    return sign === '-' && value !== 0 ? -value : value;
};

/**
 * 何も書いていないか。
 * @param {?string} text - 書いた文字。
 * @returns {boolean} 空か空白だけなら true。
 */
export const isBlankAnswer = (text) => typeof text === 'undefined' || text === null || normalize(text) === '';

// 小数の計算の誤差（0.1 + 0.2）を消す
const round = (value) => Number(value.toPrecision(12));

/**
 * 値を、生徒が書く形の文字にする（表・変数・答えを見せるとき）。
 * @param {?(number|string|boolean|Array)} value - 値。null（表の、空のままにする所）は空の文字。
 * @returns {string} 文字。
 */
export const formatValue = (value) => {
    if (value === null) return '';
    if (Array.isArray(value)) return `[${value.map(formatValue).join(', ')}]`;
    if (typeof value === 'number') return String(round(value));
    if (typeof value === 'boolean') return value ? '真' : '偽';
    return String(value);
};

const TRUTH = { 真: true, true: true, 偽: false, false: false };

/**
 * 書いた答えが、正しい値と同じか。
 * @param {string} text - 書いた文字。
 * @param {number|string|boolean} expected - 正しい値。
 * @returns {boolean} 同じなら true。
 */
export const isSameAnswer = (text, expected) => {
    if (typeof expected === 'number') {
        const value = readNumber(text);
        return value !== null && round(value) === round(expected);
    }
    if (typeof expected === 'boolean') return TRUTH[normalize(text).toLowerCase()] === expected;
    const bare = normalize(text).replace(/^(["'「])(.*)(["'」])$/, '$2');
    return bare === normalize(expected);
};
