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

// The characters `replaceChar` makes half-width, all of them one UTF-16 unit
// long like what they become: `normalize` keeps the indexes of the source.
const NORMALIZE_PATTERN = /[\uFF01-\uFF5E\u3000\u201C\u201D\u2018\u2019\u2212\u3001\u3002]/g;

/**
 * The source with every full-width character made half-width, one character
 * for one, so a here document or a percent literal written in full-width
 * (`＜＜～ＥＯＳ`, `％ｗ［`) is read as it will be written after the correction.
 * @param {string} code - The source code.
 * @returns {string} The half-width source, as long as `code`.
 */
const normalize = (code) => code.replace(NORMALIZE_PATTERN, (ch) => replaceChar(ch, defaultSettings));

// `<<~EOS`, `<<-EOS`, `<<EOS`, and the same with the name in quotes (`<<~'EOS'`).
const HEREDOC_OPENER = /<<([~-]?)(?:([A-Za-z_]\w*)|(['"`])([A-Za-z_]\w*)\3)/y;

// The brackets that open a percent literal, and the marks that open and close one.
const PERCENT_BRACKETS = { '(': ')', '[': ']', '{': '}', '<': '>' };
const PERCENT_MARKS = '|!/';

/**
 * Push the region `[start, end]` of a text, split at each `#{…}` in it when
 * it interpolates, so the code between `#{` and `}` can be made half-width.
 * @param {Array<[number, number]>} regions - The string regions to push to.
 * @param {string} code - The source code.
 * @param {number} start - The index just before the text (its opening mark).
 * @param {number} end - The index just after the text (its closing mark).
 * @param {boolean} interpolates - Whether a `#{…}` in it is code.
 */
const pushTextRegions = (regions, code, start, end, interpolates) => {
    let from = start;
    if (interpolates) {
        for (let j = start + 1; j < end; j++) {
            if (code[j] === '\\') {
                j++;
            } else if (isInterpolationStart(code, j)) {
                regions.push([from, j]);
                from = Math.min(findInterpolationEnd(code, j + 2), end);
                j = from;
            }
        }
    }
    regions.push([from, end]);
};

/**
 * Read a here document opened at `index` (`<<~EOS`). A `<<` with a space
 * after it (`a << b`, `class << self`) is not one, nor a bare `<<` with a
 * lower-case name (`a<<b`).
 * @param {string} norm - The half-width source (see `normalize`).
 * @param {number} index - The index of the first `<`.
 * @returns {{end: number, name: string, indented: boolean, interpolates: boolean, bare: boolean}|null}
 *     The index just after the opener and how its body is read, or null.
 */
const readHeredocOpener = (norm, index) => {
    HEREDOC_OPENER.lastIndex = index;
    const match = HEREDOC_OPENER.exec(norm);
    if (!match) return null;
    const bare = match[1] === '';
    const name = match[2] || match[4];
    if (bare && !match[3] && !/^[A-Z_]/.test(name)) return null;
    return {
        end: HEREDOC_OPENER.lastIndex,
        name,
        indented: !bare,
        interpolates: match[3] !== "'",
        bare,
    };
};

/**
 * Push the bodies of the here documents opened on the line that ends at
 * `newline`, one after another (`say(<<~A, <<~B)`). A body is a string from
 * the line after its opener to its terminator, which is made half-width.
 * While the terminator of a `<<~` or `<<-` is not written yet, its body goes
 * on to the end of the source, so the lines being typed stay as they are;
 * a bare `<<` with no terminator is not taken as a here document.
 * @param {Array<[number, number]>} regions - The string regions to push to.
 * @param {string} code - The source code.
 * @param {string} norm - The half-width source (see `normalize`).
 * @param {number} newline - The index of the `\n` that ends the opener's line.
 * @param {Array<object>} heredocs - The openers read on that line.
 * @returns {number} The index to read on from.
 */
const pushHeredocBodies = (regions, code, norm, newline, heredocs) => {
    let before = newline;
    for (const heredoc of heredocs) {
        let terminator = -1;
        let lineStart = before + 1;
        while (lineStart <= norm.length) {
            let lineEnd = norm.indexOf('\n', lineStart);
            if (lineEnd === -1) lineEnd = norm.length;
            const line = norm.slice(lineStart, lineEnd).replace(/\s+$/, '');
            if ((heredoc.indented ? line.trimStart() : line) === heredoc.name) {
                terminator = lineStart;
                break;
            }
            lineStart = lineEnd + 1;
        }
        if (terminator === -1) {
            if (heredoc.bare) continue;
            pushTextRegions(regions, code, before, code.length, heredoc.interpolates);
            return code.length;
        }
        pushTextRegions(regions, code, before, terminator, heredoc.interpolates);
        before = norm.indexOf('\n', terminator);
        if (before === -1) return code.length;
    }
    return before;
};

/**
 * Whether a quote or a comment mark (a `#` that does not start `#{`) is at
 * `index` of the half-width source.
 * @param {string} norm - The half-width source (see `normalize`).
 * @param {number} index - The character index.
 * @returns {boolean} True for `"`, `'`, `` ` `` and a `#` of a comment.
 */
const isLineMark = (norm, index) =>
    norm[index] === '"' ||
    norm[index] === "'" ||
    norm[index] === '`' ||
    (norm[index] === '#' && norm[index + 1] !== '{');

/**
 * Read a percent literal opened at `index` (`%w[…]`, `%q(…)`, `%Q{…}`,
 * `%W<…>`, `%q|…|`). Brackets of its kind nest in it, and it goes on to the
 * next lines until it is closed; if it is not closed, it ends with its line.
 * It is not closed either when a quote or a comment mark comes on a line
 * below before its closing mark: while `％ｑ（` is being typed, the `)` of
 * `# 1) まず、` is in a comment.
 * A `%` after a name, a number or a closing bracket is the remainder.
 * `%i[…]` is not read: what is in it are names, made half-width as `:ａ` is.
 *
 * When its opening bracket is half-width, only half-width brackets and `\`
 * are its marks: a full-width `）` in `%q(笑）)` is text, as Ruby reads it.
 * When it is full-width (`％ｑ（`), it is being written with an IME, and the
 * full-width marks close it too.
 * @param {string} code - The source code.
 * @param {string} norm - The half-width source (see `normalize`).
 * @param {number} index - The index of the `%`.
 * @returns {{open: number, close: number, closed: boolean, interpolates: boolean}|null}
 *     The indexes of its opening and closing marks (or the end of its line), or null.
 */
const readPercentLiteral = (code, norm, index) => {
    const kind = norm[index + 1];
    const opener = norm[index + 2];
    if (!kind || !'wWqQ'.includes(kind)) return null;
    if (!opener || !(PERCENT_BRACKETS[opener] || PERCENT_MARKS.includes(opener))) return null;
    if (index > 0 && /[\w)\]}]/.test(norm[index - 1])) return null;
    const closer = PERCENT_BRACKETS[opener] || opener;
    const open = index + 2;
    const interpolates = 'WQ'.includes(kind);
    const marks = code[open] === opener ? code : norm;
    const lineEnd = norm.indexOf('\n', open);
    let depth = 0;
    for (let j = open + 1; j < marks.length; j++) {
        if (lineEnd !== -1 && j > lineEnd && isLineMark(norm, j)) {
            // A quote or a comment on a line below: the closing mark found
            // after it would be in a string or a comment (`# 1) まず、`), and
            // what follows it there would be read as code and be changed.
            break;
        } else if (marks[j] === '\\') {
            j++;
        } else if (marks[j] === closer) {
            if (depth === 0) return { open, close: j, closed: true, interpolates };
            depth--;
        } else if (closer !== opener && marks[j] === opener) {
            depth++;
        }
    }
    return { open, close: lineEnd === -1 ? norm.length : lineEnd, closed: false, interpolates };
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
 *
 * In Ruby, the body of a here document (`<<~EOS` … `EOS`) and what is in a
 * percent literal (`%w[…]`, `%q(…)`) are strings too, over their lines: they
 * have their own end marks, so they do not run on with a quote being typed
 * (Issue #3070).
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
    const ruby = !options.japanese;
    const norm = ruby ? normalize(code) : code;
    // The here documents opened on this line: their bodies start on the next line.
    let heredocs = [];
    let i = 0;
    while (i < code.length) {
        const ch = code[i];
        const closers = closersOf(ch);
        const heredoc = ruby && norm[i] === '<' && norm[i + 1] === '<' ? readHeredocOpener(norm, i) : null;
        const percent = ruby && !heredoc && norm[i] === '%' ? readPercentLiteral(code, norm, i) : null;
        if (ch === '\n' && heredocs.length > 0) {
            i = pushHeredocBodies(strings, code, norm, i, heredocs);
            heredocs = [];
        } else if (heredoc) {
            heredocs.push(heredoc);
            i = heredoc.end;
        } else if (percent) {
            pushTextRegions(strings, code, percent.open, percent.close, percent.interpolates);
            i = percent.closed ? percent.close + 1 : percent.close;
        } else if (closers) {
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
            // Skip the closing quote; a `\n` is left to be read (a here document may start after it).
            if (code[i] !== '\n') i++;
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
