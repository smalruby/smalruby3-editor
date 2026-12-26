// === Smalruby: This file is Smalruby-specific (Ruby code encoding helpers for RubyGenerator) ===
import _ from 'lodash';

// A name of Ruby has letters, digits, `_` and any character that is not ASCII. A space that is not ASCII
// (U+3000) is left out: it is easier to read in quotes.
const NAME = '(?:[A-Za-z_]|[^\\x00-\\x7F\\s])(?:\\w|[^\\x00-\\x7F\\s])*';
/** A symbol Ruby writes without quotes (`:x`, `:ok?`, `:a=`, `:@a`, `:$a`). */
const PLAIN_SYMBOL = new RegExp(`^(?:${NAME}[?!=]?|(?:@@?|\\$)${NAME})$`);
/** An operator is a symbol without quotes too (`:+`, `:[]`). */
const OPERATOR_SYMBOL = /^(?:\[\]=?|\*\*?|[+-]@?|[/%~!^&|<>`]|<<|>>|<=>|<=|>=|={2,3}|=~|![=~])$/;
/** A key a hash literal writes without quotes (`{x: 1}`, `{ok?: 1}`). `{a=: 1}` and `{+: 1}` are not Ruby. */
const PLAIN_KEY = new RegExp(`^${NAME}[?!]?$`);

/**
 * Register value encoding and string escaping methods on the RubyGenerator.
 * Handles: quote_, escapeChars_, scalarToCode, infinityToCode, isInfinityCode, listToCode,
 * hashToCode, symbolToCode, symbolKeyToCode, numberOrStringToCode, nosToCode, scrubNakedValue, isString, isWhiteSpace.
 * @param {object} Generator - The RubyGenerator instance.
 * @returns {object} The Generator instance.
 */
export default function (Generator) {
    Generator.isString = function (s) {
        return _.isString(s);
    };

    Generator.isWhiteSpace = function (s) {
        return s === null || (this.isString(s) && s.trim().length === 0);
    };

    Generator.scalarToCode = function (scalar) {
        if (this.isString(scalar)) {
            return this.quote_(scalar);
        }
        return this.infinityToCode(scalar) || scalar;
    };

    /**
     * Infinity as Ruby writes it. `Infinity` is not Ruby and could not be converted again (issue #4718).
     * @param {*} value - A number, or its text.
     * @returns {?string} `Float::INFINITY` or `-Float::INFINITY`, or null when it is another value.
     */
    Generator.infinityToCode = function (value) {
        const text = String(value);
        if (text === 'Infinity') return 'Float::INFINITY';
        return text === '-Infinity' ? '-Float::INFINITY' : null;
    };

    /**
     * Whether a code is what `infinityToCode` writes. An index of it is written as it is: Infinity - 1 is Infinity.
     * @param {*} code - The code of a value.
     * @returns {boolean} True if it is.
     */
    Generator.isInfinityCode = function (code) {
        return /^-?Float::INFINITY$/.test(code);
    };

    Generator.listToCode = function (list) {
        const values = list.map((i) => this.scalarToCode(i)).join(', ');
        return `[${values}]`;
    };

    Generator.hashToCode = function (hash, separator = ': ', brace = true) {
        const lines = [];
        for (const key in hash) {
            const value = hash[key];
            lines.push(`${key}${separator}${value}`);
        }
        let code = lines.join(',\n');
        if (brace) {
            code = ['{', this.prefixLines(code, this.INDENT), '}'].join('\n');
        }
        return code;
    };

    Generator.numberOrStringToCode = function (value) {
        if (Generator.isString(value) && value[0] === '"' && value[value.length - 1] === '"') {
            const s = value.slice(1, value.length - 1);
            const n = Number(s);
            // A text that is not a finite number keeps its quotes ("Infinity", "1e400"): a number too big for a
            // Float is told by its marker (`Generator.text`, issue #4718).
            if (Math.abs(n) === Infinity) return value;
            if (!isNaN(n) && !(n === 0 && Generator.isWhiteSpace(s))) {
                return n;
            }
        }
        return value;
    };
    Generator.nosToCode = Generator.numberOrStringToCode;

    Generator.scrubNakedValue = function (line) {
        return `${line}\n`;
    };

    Generator.escapeChars_ = {
        '"': '\\"',
        '\\': '\\\\',
        '\n': '\\n',
        '\t': '\\t',
        '\r': '\\r',
        '\b': '\\b',
        '\f': '\\f',
        '\v': '\\v',
        '\0': '\\0',
    };

    Generator.quote_ = function (string) {
        let i;
        const s = String(string);
        const sb = ['"'];
        for (i = 0; i < s.length; i++) {
            const ch = s.charAt(i);
            sb.push(Generator.escapeChars_[ch] || ch);
        }
        sb.push('"');
        // `#{`, `#@x` and `#$x` would start an interpolation in a double-quoted Ruby string (issue #4461).
        // `#$` is one before a name or the mark of a special global (`$0`, `$!`, `$"` and so on), not `#$%`.
        return sb.join('').replace(/#(?=\{|@[A-Za-z_@]|\$[A-Za-z_0-9!@;,/\\.~=*$?:"<>&`'+-])/g, '\\#');
    };

    /**
     * A symbol as Ruby writes it: `:x`, `:ok?`, `:+`, and `:"a b"` when it needs quotes.
     * @param {string} name - The name of the symbol, without `:`.
     * @returns {string} The code.
     */
    Generator.symbolToCode = function (name) {
        const isPlain = PLAIN_SYMBOL.test(name) || OPERATOR_SYMBOL.test(name);
        return `:${isPlain ? name : Generator.quote_(name)}`;
    };

    /**
     * A symbol key of a hash literal, before its value: `x:`, and `"a b":` when it needs quotes.
     * @param {string} name - The name of the symbol, without `:`.
     * @returns {string} The code.
     */
    Generator.symbolKeyToCode = function (name) {
        return `${PLAIN_KEY.test(name) ? name : Generator.quote_(name)}:`;
    };

    return Generator;
}
