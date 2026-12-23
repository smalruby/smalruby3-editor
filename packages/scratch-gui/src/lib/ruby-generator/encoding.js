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
 * Handles: quote_, escapeChars_, scalarToCode, listToCode, hashToCode,
 * symbolToCode, symbolKeyToCode, numberOrStringToCode, nosToCode, scrubNakedValue, isString, isWhiteSpace.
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
        return scalar;
    };

    Generator.listToCode = function (list) {
        const values = list
            .map((i) => {
                if (this.isString(i)) {
                    return this.quote_(i);
                }
                return i;
            })
            .join(', ');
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
        return sb.join('');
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
