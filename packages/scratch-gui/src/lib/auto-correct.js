// === Smalruby: This file is Smalruby-specific (fullwidth-to-halfwidth auto-correct for Ruby tab) ===

/**
 * Default auto-correct settings — all conversions enabled.
 */
const defaultSettings = {
    fullwidthNumbers: true,
    fullwidthAlpha: true,
    fullwidthSymbols: true,
    fullwidthSpace: true,
};

// Fullwidth ASCII symbols mapped to halfwidth equivalents.
// Range U+FF01..U+FF5E corresponds to '!'(0x21)..'~'(0x7E).
// Numbers (FF10-FF19) and letters (FF21-FF3A, FF41-FF5A) are handled separately.
const FULLWIDTH_SYMBOL_MAP = {};
for (let i = 0xff01; i <= 0xff5e; i++) {
    const half = String.fromCharCode(i - 0xff01 + 0x21);
    const full = String.fromCharCode(i);
    // Skip digits 0-9
    if (half >= '0' && half <= '9') continue;
    // Skip uppercase A-Z
    if (half >= 'A' && half <= 'Z') continue;
    // Skip lowercase a-z
    if (half >= 'a' && half <= 'z') continue;
    FULLWIDTH_SYMBOL_MAP[full] = half;
}

// Extra symbols commonly produced by Japanese IME that fall outside FF01-FF5E.
const EXTRA_SYMBOL_MAP = {
    '\u201C': '"', // " left double quotation mark
    '\u201D': '"', // " right double quotation mark
    '\u2018': "'", // ' left single quotation mark
    '\u2019': "'", // ' right single quotation mark
    '\u2212': '-', // − minus sign
};

// The Japanese comma and period, typed with an IME in place of `,` and `.`
// (`go_to([10、 20])`, `x。to_s`). Only in Ruby: in the Japanese tab they are
// its punctuation (`ずつ増やしながら、繰り返す:`).
const JAPANESE_PUNCTUATION_MAP = {
    '\u3001': ',', // 、 ideographic comma
    '\u3002': '.', // 。 ideographic full stop
};

// The remainder operator as the Japanese tab writes it.
const JAPANESE_REMAINDER = '\uFF05';

/**
 * Build a regex that matches fullwidth characters according to the given settings.
 * @param {object} settings - The auto-correct settings.
 * @returns {RegExp|null} A regex, or null if nothing to match.
 */
const buildPattern = (settings) => {
    const parts = [];
    if (settings.fullwidthNumbers) {
        parts.push('\uFF10-\uFF19'); // ０-９
    }
    if (settings.fullwidthAlpha) {
        parts.push('\uFF21-\uFF3A'); // Ａ-Ｚ
        parts.push('\uFF41-\uFF5A'); // ａ-ｚ
    }
    if (settings.fullwidthSymbols) {
        // All fullwidth symbols (excluding digits and letters handled above)
        parts.push('\uFF01-\uFF0F'); // ！ to ／
        parts.push('\uFF1A-\uFF20'); // ： to ＠
        parts.push('\uFF3B-\uFF40'); // ［ to ｀
        parts.push('\uFF5B-\uFF5E'); // ｛ to ～
        // Extra symbols from Japanese IME
        parts.push('\u201C\u201D'); // "" smart double quotes
        parts.push('\u2018\u2019'); // '' smart single quotes
        parts.push('\u2212'); // − minus sign
        parts.push('\u3001\u3002'); // 、。 Japanese comma and period
    }
    if (settings.fullwidthSpace) {
        parts.push('\u3000'); // ideographic space
    }
    if (parts.length === 0) return null;
    return new RegExp(`[${parts.join('')}]`, 'g');
};

/**
 * Replace a single fullwidth character with its halfwidth equivalent.
 * @param {string} ch - A single fullwidth character.
 * @param {object} settings - The auto-correct settings.
 * @returns {string} The halfwidth equivalent, or the original character.
 */
const replaceChar = (ch, settings) => {
    const code = ch.charCodeAt(0);

    // Fullwidth digits ０(FF10) - ９(FF19)
    if (code >= 0xff10 && code <= 0xff19) {
        if (!settings.fullwidthNumbers) return ch;
        return String.fromCharCode(code - 0xff10 + 0x30);
    }

    // Fullwidth uppercase Ａ(FF21) - Ｚ(FF3A)
    if (code >= 0xff21 && code <= 0xff3a) {
        if (!settings.fullwidthAlpha) return ch;
        return String.fromCharCode(code - 0xff21 + 0x41);
    }

    // Fullwidth lowercase ａ(FF41) - ｚ(FF5A)
    if (code >= 0xff41 && code <= 0xff5a) {
        if (!settings.fullwidthAlpha) return ch;
        return String.fromCharCode(code - 0xff41 + 0x61);
    }

    // Ideographic space
    if (code === 0x3000) {
        if (!settings.fullwidthSpace) return ch;
        return ' ';
    }

    // Fullwidth symbols (FF01-FF5E range)
    if (settings.fullwidthSymbols && FULLWIDTH_SYMBOL_MAP[ch]) {
        return FULLWIDTH_SYMBOL_MAP[ch];
    }

    // Extra symbols (smart quotes, minus sign, etc.)
    if (settings.fullwidthSymbols && EXTRA_SYMBOL_MAP[ch]) {
        return EXTRA_SYMBOL_MAP[ch];
    }

    // The Japanese comma and period
    if (settings.fullwidthSymbols && JAPANESE_PUNCTUATION_MAP[ch]) {
        return JAPANESE_PUNCTUATION_MAP[ch];
    }

    return ch;
};

// The quotes that open and close a string, half-width, full-width and smart
// ones alike: an IME writes `＂` or `“`, and they become `"` only after the
// string is found, so the full-width ones have to be read as quotes too.
const DOUBLE_QUOTES = '"\uFF02\u201C\u201D';
const SINGLE_QUOTES = "'\uFF07\u2018\u2019";

/**
 * Whether `ch` is a `/`, half-width or full-width.
 * @param {string} ch - A character.
 * @returns {boolean} True for `/` and `／`.
 */
const isSlash = (ch) => ch === '/' || ch === '\uFF0F';

/**
 * Whether a Ruby `#{` (half-width or full-width) starts at `index`.
 * @param {string} code - The source code.
 * @param {number} index - The character index.
 * @returns {boolean} True for `#{`, `#\uFF5B`, `\uFF03{` and `\uFF03\uFF5B`.
 */
const isInterpolationStart = (code, index) =>
    (code[index] === '#' || code[index] === '\uFF03') && (code[index + 1] === '{' || code[index + 1] === '\uFF5B');

/**
 * The index of the `}` that closes a `#{`, counting the braces in between
 * (`#{h[{a: 1}]}`), or of the end of the line if it is not closed on its line.
 * @param {string} code - The source code.
 * @param {number} index - The index just after the `{` of `#{`.
 * @returns {number} The index of the closing `}` (or `\uFF5D`), or of the `\n` (or the length of the code).
 */
const findInterpolationEnd = (code, index) => {
    let depth = 0;
    for (let i = index; i < code.length; i++) {
        if (code[i] === '\n') return i;
        if (code[i] === '{' || code[i] === '\uFF5B') {
            depth++;
        } else if (code[i] === '}' || code[i] === '\uFF5D') {
            if (depth === 0) return i;
            depth--;
        }
    }
    return code.length;
};

/**
 * Find the string literals and the comments of the source with a simple state
 * machine. A string region is `[start, end]` (the indexes of its quotes); a
 * comment region is `[start, end]` from the first character after its mark to
 * the end of its line, so the mark itself can still be made half-width
 * (`＃` → `#`) but what is written after it stays as it is: a comment is
 * a sentence, and its `，` and `（` are meant (Issue #1731, S10).
 *
 * A comment starts with `#` (or `＃`). With `slashComments`, `//` (or `／／`)
 * starts one too (the Japanese tab, when its settings say so). With
 * `japanese`, `「…」` is a string as well. Without `japanese`, a `#{…}` in
 * a double-quoted string is code: the string is split into two regions there.
 *
 * A string ends at the end of its line, in both tabs. While a quote is being
 * typed, the rest of the program has one quote too many: if a string went on
 * to the next lines, the strings below would be read as code and be changed.
 * The Japanese tab reads a string so too.
 * @param {string} code - The source code.
 * @param {object} [options] - How the source is read.
 * @param {boolean} [options.japanese] - Whether it is the Japanese tab's code.
 * @param {boolean} [options.slashComments] - Whether `//` starts a comment.
 * @returns {{strings: Array<[number, number]>, comments: Array<[number, number]>}} The regions.
 */
const findRegions = (code, options = {}) => {
    const strings = [];
    const comments = [];
    // The quotes that close a string opened by `ch`, or null if `ch` opens none.
    const closersOf = (ch) => {
        if (DOUBLE_QUOTES.includes(ch)) return DOUBLE_QUOTES;
        if (SINGLE_QUOTES.includes(ch)) return SINGLE_QUOTES;
        if (options.japanese && ch === '\u300C') return '\u300D';
        return null;
    };
    let i = 0;
    while (i < code.length) {
        const ch = code[i];
        const closers = closersOf(ch);
        if (closers) {
            // A `#{…}` in a Ruby double-quoted string is code, not text.
            const interpolates = !options.japanese && closers === DOUBLE_QUOTES;
            let start = i;
            i++; // skip opening quote
            while (i < code.length) {
                // A `\` in a 「…」 is text (the Japanese tab takes it as it is).
                // A `\` at the end of a line does not carry the string on to the next line.
                if (code[i] === '\\' && closers !== '\u300D' && code[i + 1] !== '\n') {
                    i += 2; // skip escaped character
                    continue;
                }
                if (interpolates && isInterpolationStart(code, i)) {
                    // The string stops before `#` and starts again at the `}`,
                    // so `#`, `{`, `}` and the code between can be made half-width.
                    strings.push([start, i]);
                    start = findInterpolationEnd(code, i + 2);
                    i = start;
                    // Not closed on its line: the string ends with the line.
                    if (code[i] !== '}' && code[i] !== '\uFF5D') break;
                    i++;
                    continue;
                }
                if (closers.includes(code[i])) {
                    break;
                }
                if (code[i] === '\n') {
                    break;
                }
                i++;
            }
            // i is now at closing quote or end of string
            strings.push([start, i]);
            i++; // skip closing quote (or move past end)
        } else if (ch === '#' || ch === '\uFF03' || (options.slashComments && isSlash(ch) && isSlash(code[i + 1]))) {
            const start = i + (ch === '#' || ch === '\uFF03' ? 1 : 2);
            i = start;
            while (i < code.length && code[i] !== '\n') {
                i++;
            }
            comments.push([start, i]);
        } else {
            i++;
        }
    }
    return { strings, comments };
};

/**
 * Check if a given index falls inside any comment region.
 * @param {number} index - Character index in the source.
 * @param {Array<[number, number]>} regions - Comment regions.
 * @returns {boolean} True if inside a comment.
 */
const isInComment = (index, regions) => regions.some(([start, end]) => index >= start && index < end);

/**
 * Check if a given index falls inside any string region.
 * @param {number} index - Character index in the source.
 * @param {Array<[number, number]>} regions - String regions.
 * @returns {boolean} True if inside a string literal.
 */
const isInString = (index, regions) => {
    for (const [start, end] of regions) {
        // Exclude both quote delimiters so they remain eligible for conversion
        if (index > start && index < end) {
            return true;
        }
    }
    return false;
};

/**
 * Apply fullwidth-to-halfwidth auto-correction to Ruby source code (or the
 * Japanese tab's code). What is written in a string or a comment stays as it
 * is: it is what is shown or meant, as `"こんにちは！"` (Issue #2621). So do
 * the `％`, `、` and `。` of the Japanese tab. In Ruby, `、` and `。` become
 * `,` and `.` with the full-width symbols.
 * @param {string} code - The Ruby source code.
 * @param {object} settings - The auto-correct settings.
 * @param {object} [options] - How the source is read (see `findRegions`).
 * @returns {string} The corrected source code.
 */
const autoCorrect = (code, settings, options = {}) => {
    if (!code) return code;

    const pattern = buildPattern(settings);
    if (!pattern) return code;

    const regions = findRegions(code, options);

    const result = code.replace(pattern, (match, offset) => {
        if (isInComment(offset, regions.comments) || isInString(offset, regions.strings)) {
            return match;
        }

        // The Japanese tab writes the remainder as `％` (docs/smalruby-dncl-spec.ja.md),
        // so it stays as it is, not to go back and forth (Issue #2557, B17-1).
        if (options.japanese && match === JAPANESE_REMAINDER) {
            return match;
        }

        // `、` and `。` are the Japanese tab's punctuation.
        if (options.japanese && JAPANESE_PUNCTUATION_MAP[match]) {
            return match;
        }

        return replaceChar(match, settings);
    });

    return result;
};

export { autoCorrect, defaultSettings };
