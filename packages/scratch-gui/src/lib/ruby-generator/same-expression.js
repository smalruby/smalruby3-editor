// === Smalruby: This file is Smalruby-specific (whether two Ruby expressions differ only in how they are written) ===
/**
 * Whether two texts of a Ruby expression are the same expression written in two ways: the spaces, the
 * parentheses, the quotes, the form of a number, `self.`, `and` / `&&` (issue #5133).
 *
 * The generator uses it to tell a subject of `case` that was changed on the blocks screen from one that
 * is only written in another way than the generator writes it. It does not use prism: the Ruby of a
 * saved project is generated before prism is loaded.
 *
 * It reads only the expressions that blocks can hold. Two texts it cannot read are compared by their tokens.
 */

const BINARY_ORDERS = [
    ['or', 'and'],
    ['..', '...'],
    ['||'],
    ['&&'],
    ['==', '!=', '===', '=~', '!~', '<=>'],
    ['<', '<=', '>', '>='],
    ['|', '^'],
    ['&'],
    ['<<', '>>'],
    ['+', '-'],
    ['*', '/', '%'],
];
const ORDER_OF_OPERATOR = new Map(BINARY_ORDERS.flatMap((names, order) => names.map((name) => [name, order])));
// `not` is looser than all the operators but `and` / `or`
const NOT_ORDER = 1;
const OPERATOR_NAMES = { and: '&&', or: '||' };
// `1 + (2 + 3)` is written `1 + 2 + 3`: the value is the same
const ASSOCIATIVE = new Set(['+', '*', '&&', '||']);

const TOKEN_PATTERNS = [
    ['space', /\s+/y],
    ['number', /0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?/y],
    ['label', /[\p{L}_][\p{L}\p{N}_]*:(?!:)/uy],
    ['variable', /(?:@@?|\$)[\p{L}_][\p{L}\p{N}_]*/uy],
    ['name', /[\p{L}_][\p{L}\p{N}_]*(?:[?!](?!=))?/uy],
    ['symbol', /:[\p{L}_][\p{L}\p{N}_]*[?!]?/uy],
    ['operator', /<=>|===|\.\.\.|&&|\|\||&\.|::|==|!=|=~|!~|<=|>=|<<|>>|\*\*|\.\.|[-+*/%<>!&|^.,()[\]]/y],
];
const ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', s: ' ', e: '\x1b', a: '\x07' };
// The code points of a letter: "\u3042", "\u{3042 3044}", "\x41", "\101"
const CODE_ESCAPE_PATTERN = /u\{([\da-fA-F\s]+)\}|u([\da-fA-F]{4})|x([\da-fA-F]{1,2})|([0-7]{1,3})/y;

/**
 * Read the escape of a letter written with its code.
 * @param {string} source - The source.
 * @param {number} at - The offset after the backslash.
 * @returns {?{text: string, end: number}} The letters and the offset after the escape, or null when it is not one.
 */
const readCodeEscape = (source, at) => {
    CODE_ESCAPE_PATTERN.lastIndex = at;
    const match = CODE_ESCAPE_PATTERN.exec(source);
    if (!match) return null;
    const [all, list, unicode, hex, octal] = match;
    const codes = octal
        ? [parseInt(octal, 8)]
        : (list || unicode || hex)
              .trim()
              .split(/\s+/)
              .map((c) => parseInt(c, 16));
    if (codes.some((code) => !(code <= 0x10ffff))) return null;
    return { text: String.fromCodePoint(...codes), end: at + all.length };
};

/**
 * Read a string from its opening quote.
 * @param {string} source - The source.
 * @param {number} start - The offset of the quote.
 * @returns {?{parts: Array<string|{source: string}>, end: number}} The texts and the sources of `#{...}`.
 */
const readString = (source, start) => {
    const quote = source[start];
    const parts = [''];
    let i = start + 1;
    while (i < source.length && source[i] !== quote) {
        let text = source[i++];
        if (text === '\\') {
            const code = quote === '"' ? readCodeEscape(source, i) : null;
            if (code) {
                parts[parts.length - 1] += code.text;
                i = code.end;
                continue;
            }
            const escaped = source[i++];
            if (quote === "'") {
                text = escaped === "'" || escaped === '\\' ? escaped : `\\${escaped}`;
            } else {
                text = Object.hasOwn(ESCAPES, escaped) ? ESCAPES[escaped] : escaped;
            }
        } else if (quote === '"' && text === '#' && source[i] === '{') {
            const from = ++i;
            for (let depth = 1; depth > 0; i++) {
                if (i >= source.length) return null;
                if (source[i] === '"' || source[i] === "'") {
                    const inner = readString(source, i);
                    if (!inner) return null;
                    i = inner.end - 1;
                } else if (source[i] === '{') depth++;
                else if (source[i] === '}') depth--;
            }
            parts.push({ source: source.slice(from, i - 1) }, '');
            continue;
        }
        parts[parts.length - 1] += text;
    }
    return i < source.length ? { parts, end: i + 1 } : null;
};

/**
 * The token at an offset that is not a string.
 * @param {string} source - The source.
 * @param {number} at - The offset.
 * @returns {?{type: string, text: string}} The token, or null.
 */
const wordAt = (source, at) => {
    for (const [type, pattern] of TOKEN_PATTERNS) {
        pattern.lastIndex = at;
        const match = pattern.exec(source);
        if (match) return { type, text: match[0] };
    }
    return null;
};

/**
 * The tokens of an expression, or null when there is something it does not know.
 * @param {string} source - The source.
 * @returns {?Array<object>} The tokens (`type`, `text`, `spaced`: a space is before it).
 */
const tokenize = (source) => {
    const tokens = [];
    let at = 0;
    let spaced = false;
    while (at < source.length) {
        if (source[at] === '"' || source[at] === "'") {
            const string = readString(source, at);
            if (!string) return null;
            tokens.push({ type: 'string', text: source.slice(at, string.end), parts: string.parts, spaced });
            at = string.end;
            spaced = false;
            continue;
        }
        const found = wordAt(source, at);
        if (!found) return null;
        at += found.text.length;
        if (found.type !== 'space') tokens.push({ ...found, spaced });
        spaced = found.type === 'space';
    }
    return tokens;
};

const numberOf = (text) => Number(text.replace(/_/g, ''));

// A number (`#1`) and a string that a block can take for a number (`"01"`) are put between two of these in the
// text of an expression, so that they can be compared by themselves (see `isSameText`). It is not in the rest
// of the text: the strings are written by JSON.stringify.
const LITERAL_MARK = '\u0001';
const numberText = (number) => `${LITERAL_MARK}#${number}${LITERAL_MARK}`;
const NUMBER_TEXT_PATTERN = new RegExp(`^${LITERAL_MARK}#([^${LITERAL_MARK}]+)${LITERAL_MARK}$`);

/** Reads the tokens of an expression into one text that is the same for all the ways to write it. */
class ExpressionReader {
    constructor(tokens, names) {
        this.tokens = tokens;
        this.names = names;
        this.at = 0;
    }

    get token() {
        return this.tokens[this.at] || { type: 'end', text: '' };
    }

    is(text) {
        return this.token.text === text && this.token.type !== 'string';
    }

    take(text) {
        if (!this.is(text)) return false;
        this.at++;
        return true;
    }

    expect(text) {
        if (!this.take(text)) throw new SyntaxError(`expected ${text}`);
    }

    read() {
        const value = this.binary(0);
        if (this.token.type !== 'end') throw new SyntaxError(`unexpected ${this.token.text}`);
        return value;
    }

    binary(order) {
        if (order <= NOT_ORDER && this.take('not')) {
            const value = `!(${this.binary(NOT_ORDER)})`;
            return order === 0 ? this.binaryAfter(value, 0) : value;
        }
        return this.binaryAfter(order < BINARY_ORDERS.length ? null : this.unary(), order);
    }

    binaryAfter(first, order) {
        if (order >= BINARY_ORDERS.length) return first;
        let left = first === null ? this.binary(order + 1) : first;
        while (this.token.type !== 'string' && ORDER_OF_OPERATOR.get(this.token.text) === order) {
            const { text } = this.token;
            this.at++;
            left = this.operation(OPERATOR_NAMES[text] || text, left, this.binary(order + 1));
        }
        return left;
    }

    operation(name, left, right) {
        // Without the parentheses of the same operation on either side: `(+ (+ 1 2) 3)` is `(+ 1 2 3)`
        const operands = [left, right].map((operand) =>
            ASSOCIATIVE.has(name) && operand.startsWith(`{${name} `) && operand.endsWith('}')
                ? operand.slice(name.length + 2, -1)
                : operand,
        );
        return `{${name} ${operands.join(' ')}}`;
    }

    // `-5.abs` calls the method of -5, but `- 5.abs` and `-5 ** 2` are the minus of the others
    startsNegativeNumber() {
        const [number, next] = this.tokens.slice(this.at + 1, this.at + 3);
        if (!this.is('-') || !number || number.type !== 'number' || number.spaced) return false;
        return !next || next.text !== '**';
    }

    unary() {
        if (this.take('!')) return `!(${this.unary()})`;
        if (this.startsNegativeNumber()) return this.power();
        const sign = this.is('-') || this.is('+') ? this.token.text : null;
        if (!sign) return this.power();
        this.at++;
        const value = this.unary();
        if (sign === '+') return value;
        const number = value.match(NUMBER_TEXT_PATTERN);
        return number ? numberText(-Number(number[1])) : `-(${value})`;
    }

    power() {
        const base = this.postfix();
        return this.take('**') ? `{** ${base} ${this.unary()}}` : base;
    }

    postfix() {
        let value = this.atom();
        for (;;) {
            if (this.take('.') || this.take('&.') || this.take('::')) {
                value = this.call(value);
            } else if (this.is('[') && !this.token.spaced) {
                this.at++;
                value = `${value}[${this.list(']')}]`;
            } else {
                return value;
            }
        }
    }

    call(receiver) {
        const { type, text } = this.token;
        this.at++;
        if (type === 'operator' && ORDER_OF_OPERATOR.has(text)) {
            this.expect('(');
            const operand = this.list(')');
            return this.operation(text, receiver, operand);
        }
        if (type !== 'name') throw new SyntaxError(`unexpected ${text}`);
        const args = this.args();
        if (receiver === 'self') return `${this.nameOf(text)}(${args})`;
        // `Keyboard.pressed?` is the old way to write `keyboard.pressed?`
        const from = /^\p{Lu}[\p{L}\p{N}_]*\(\)$/u.test(receiver) ? receiver.toLowerCase() : receiver;
        return `${from}.${text}(${args})`;
    }

    args() {
        if (this.is('(') && !this.token.spaced) {
            this.at++;
            return this.list(')');
        }
        return this.startsCommandArgument() ? this.list(null) : '';
    }

    // `foo 1`, `foo -1`, `foo [1]`, but not `x - 1`
    startsCommandArgument() {
        const { type, text, spaced } = this.token;
        if (!spaced) return false;
        if (type === 'name') return !['and', 'or', 'not'].includes(text);
        if (type !== 'operator') return type !== 'end';
        const next = this.tokens[this.at + 1];
        return ['(', '[', '!'].includes(text) || (text === '-' && Boolean(next) && !next.spaced);
    }

    list(close) {
        const items = [];
        if (close && this.take(close)) return '';
        do {
            const label = this.token.type === 'label' ? this.token.text : '';
            if (label) this.at++;
            items.push(`${label}${this.binary(NOT_ORDER)}`);
        } while (this.take(','));
        if (close) this.expect(close);
        return items.join(',');
    }

    nameOf(name) {
        return Object.hasOwn(this.names, name) ? this.names[name] : name;
    }

    atom() {
        const { type, text, parts } = this.token;
        this.at++;
        switch (type) {
            case 'number':
                return numberText(numberOf(text));
            case 'string':
                return this.string(parts);
            case 'symbol':
                return text;
            case 'variable': {
                const accessor = Object.hasOwn(this.names, text) ? this.names[text] : null;
                return accessor ? `${accessor}()` : text;
            }
            case 'name':
                if (['self', 'true', 'false', 'nil'].includes(text)) return text;
                // The generator writes the string "Infinity" as a number
                if (text === 'Infinity') return numberText(Infinity);
                return `${this.nameOf(text)}(${this.args()})`;
            default:
                if (text === '(') {
                    const value = this.binary(0);
                    this.expect(')');
                    return value;
                }
                if (text === '-' && this.token.type === 'number') {
                    const number = numberOf(this.token.text);
                    this.at++;
                    return numberText(-number);
                }
                if (text === '[') return `[${this.list(']')}]`;
                throw new SyntaxError(`unexpected ${text}`);
        }
    }

    string(firstParts) {
        const all = [...firstParts];
        // `"a" "b"` is `"ab"`
        while (this.token.type === 'string') {
            const [head, ...rest] = this.token.parts;
            all[all.length - 1] += head;
            all.push(...rest);
            this.at++;
        }
        if (all.length === 1 && all[0].trim() && !isNaN(Number(all[0]))) {
            return `${LITERAL_MARK}${JSON.stringify(all[0])}${LITERAL_MARK}`;
        }
        return `"${all
            .map((part) =>
                typeof part === 'string' ? JSON.stringify(part) : `#{${readExpression(part.source, this.names)}}`,
            )
            .join('')}"`;
    }
}

const readExpression = (source, names) => {
    const tokens = tokenize(source);
    if (!tokens) throw new SyntaxError(source);
    return new ExpressionReader(tokens, names).read();
};

const canonicalOf = (source, names) => {
    try {
        return readExpression(source, names);
    } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        const tokens = tokenize(source);
        return `? ${tokens ? tokens.map(({ text }) => text).join(' ') : source.trim()}`;
    }
};

/**
 * Whether two texts of `canonicalOf` are the same. A number is the same as the string of it, as the generator
 * writes the one for the other (`foo("01")` is `foo(1)`), but two strings are the same only when all their
 * letters are: `"01".length` is not `"1".length`.
 * @param {string} a - The text of an expression.
 * @param {string} b - The other one.
 * @returns {boolean} True if they are.
 */
const isSameText = (a, b) => {
    const [as, bs] = [a, b].map((text) => text.split(LITERAL_MARK));
    const isSamePart = (x, y) => {
        if (x === y) return true;
        const literals = [x, y].map((part) => ({ isNumber: part.startsWith('#'), text: part }));
        const [number, string] = literals[0].isNumber ? literals : [...literals].reverse();
        if (!number.isNumber || string.isNumber) return false;
        return Number(number.text.slice(1)) === Number(JSON.parse(string.text));
    };
    // The literals are the odd parts
    return as.length === bs.length && as.every((part, i) => (i % 2 ? isSamePart(part, bs[i]) : part === bs[i]));
};

/**
 * Whether two texts are the same expression, written in the same way or not.
 * @param {string} a - The Ruby code of an expression.
 * @param {string} b - The other one.
 * @param {object} names - The names written in another way in one of them (`{ '@x': 'x' }`: the reader of
 *   `attr_accessor :x`; `{ i: '_bp_1_' }`: a block parameter).
 * @returns {boolean} True if they are.
 */
export const isSameExpression = (a, b, names = {}) =>
    a === b || isSameText(canonicalOf(a, names), canonicalOf(b, names));
