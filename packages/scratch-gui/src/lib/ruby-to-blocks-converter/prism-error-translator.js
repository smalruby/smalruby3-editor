// === Smalruby: This file is Smalruby-specific (Prism parser error message translator) ===

/**
 * Message definitions for prism error translations.
 * Not using defineMessages because these contain literal { } characters
 * that conflict with ICU message format parsing.
 * Translations are managed directly in locale files (ja.js, ja-Hira.js).
 */
const messages = {
    expectedCloseArgs: {
        defaultMessage: '`)` is missing.\nAdd `)` to close the arguments.',
        id: 'gui.smalruby3.prismError.expectedCloseArgs',
    },
    expectedCloseArray: {
        defaultMessage: '`]` is missing.\nAdd `]` to close the array.',
        id: 'gui.smalruby3.prismError.expectedCloseArray',
    },
    expectedCloseHash: {
        defaultMessage: '`}` is missing.\nAdd `}` to close the hash.',
        id: 'gui.smalruby3.prismError.expectedCloseHash',
    },
    expectedBlockEndBrace: {
        defaultMessage: '`}` is missing.\nAdd `}` to close the block that begins with `{`.',
        id: 'gui.smalruby3.prismError.expectedBlockEndBrace',
    },
    expectedBlockEndDo: {
        defaultMessage: '`end` is missing.\nAdd `end` to close the block that begins with `do`.',
        id: 'gui.smalruby3.prismError.expectedBlockEndDo',
    },
    expectedEndForDef: {
        defaultMessage: '`end` is missing for `def`.\nAdd `end` to close the `def` statement.',
        id: 'gui.smalruby3.prismError.expectedEndForDef',
    },
    expectedEndForClass: {
        defaultMessage: '`end` is missing for `class`.\nAdd `end` to close the `class` statement.',
        id: 'gui.smalruby3.prismError.expectedEndForClass',
    },
    expectedEndForWhile: {
        defaultMessage: '`end` is missing for `while`.\nAdd `end` to close the `while` statement.',
        id: 'gui.smalruby3.prismError.expectedEndForWhile',
    },
    expectedEndForUntil: {
        defaultMessage: '`end` is missing for `until`.\nAdd `end` to close the `until` statement.',
        id: 'gui.smalruby3.prismError.expectedEndForUntil',
    },
    expectedEndForCase: {
        defaultMessage: '`end` is missing for `case`.\nAdd `end` to close the `case` statement.',
        id: 'gui.smalruby3.prismError.expectedEndForCase',
    },
    expectedEndForBegin: {
        defaultMessage: '`end` is missing for `begin`.\nAdd `end` to close the `begin` statement.',
        id: 'gui.smalruby3.prismError.expectedEndForBegin',
    },
    expectedEndForModule: {
        defaultMessage: '`end` is missing for `module`.\nAdd `end` to close the `module` statement.',
        id: 'gui.smalruby3.prismError.expectedEndForModule',
    },
    expectedEndForConditional: {
        defaultMessage: '`end` is missing.\nAdd `end` to close the conditional clause (if/unless).',
        id: 'gui.smalruby3.prismError.expectedEndForConditional',
    },
    expectedEndForElse: {
        defaultMessage: '`end` is missing for `else`.\nAdd `end` to close the `else` clause.',
        id: 'gui.smalruby3.prismError.expectedEndForElse',
    },
    unterminatedString: {
        defaultMessage: 'The string is not closed.\nAdd a closing `"` or `\'` to terminate the string.',
        id: 'gui.smalruby3.prismError.unterminatedString',
    },
    unexpectedEndOfInput: {
        defaultMessage: 'The code ended unexpectedly.\nCheck for missing `end`, `)`, `]`, or `}`.',
        id: 'gui.smalruby3.prismError.unexpectedEndOfInput',
    },
    unexpectedEnd: {
        defaultMessage:
            'Extra `end` found.\nBefore deleting it, check the lines above for a missing `do` or `if` (e.g. `5.times do`). If nothing is missing, delete the unnecessary `end`.',
        id: 'gui.smalruby3.prismError.unexpectedEnd',
    },
    cannotParseExpression: {
        defaultMessage: 'Cannot understand this expression.\nCheck the spelling and syntax.',
        id: 'gui.smalruby3.prismError.cannotParseExpression',
    },
    expectedHashRocket: {
        defaultMessage: '`=>` is missing between the hash key and value.\nAdd `=>` or use the `key:` syntax.',
        id: 'gui.smalruby3.prismError.expectedHashRocket',
    },
    expectedThenOrSemicolon: {
        defaultMessage: '`then`, `;`, or a newline is missing.\nAdd `then` or put the body on the next line.',
        id: 'gui.smalruby3.prismError.expectedThenOrSemicolon',
    },
    expectedBlockParamPipe: {
        defaultMessage: '`|` is missing.\nAdd `|` to close the block parameters.',
        id: 'gui.smalruby3.prismError.expectedBlockParamPipe',
    },
    expectedCloseParams: {
        defaultMessage: '`)` is missing.\nAdd `)` to close the parameters.',
        id: 'gui.smalruby3.prismError.expectedCloseParams',
    },
    invalidBreak: {
        defaultMessage:
            '`break` can be used only in a loop, and there is no block for break.' +
            '\nStop the loop with its condition instead (e.g. until x > 3 ... end, the "repeat until" block).',
        id: 'gui.smalruby3.prismError.invalidBreak',
    },
    invalidNext: {
        defaultMessage:
            '`next` can be used only in a loop, and there is no block for next.' +
            '\nPut the commands in if instead, so that they run only when they should (e.g. if x <= 3 ... end).',
        id: 'gui.smalruby3.prismError.invalidNext',
    },
    invalidRedo: {
        defaultMessage:
            '`redo` can be used only in a loop, and there is no block for redo.' +
            '\nDelete redo, and repeat the commands with a loop that stops with its condition (e.g. until x > 3 ... end).',
        id: 'gui.smalruby3.prismError.invalidRedo',
    },
    invalidRetry: {
        defaultMessage:
            '`retry` can be used only in rescue, and there is no block for retry.' +
            '\nDelete retry, and repeat the commands with a loop that stops with its condition (e.g. until x > 3 ... end).',
        id: 'gui.smalruby3.prismError.invalidRetry',
    },
    missingEndAt: {
        defaultMessage:
            'The `{ KEYWORD }` on line { LINE } has no `end`.' +
            '\nAfter the commands in it, write `end` with the same space on the left as the `{ KEYWORD }` line.',
        id: 'gui.smalruby3.prismError.missingEndAt',
    },
    missingQuoteAt: {
        defaultMessage:
            'The string on line { LINE } is not closed.\nWrite `{ QUOTE }` both before and after a string, like `{ EXAMPLE }`.',
        id: 'gui.smalruby3.prismError.missingQuoteAt',
    },
    missingCommaInArray: {
        defaultMessage:
            'There is no `,` before `{ TOKEN }`.\nSeparate the values of an array with `,`, like `[1, 2]`.',
        id: 'gui.smalruby3.prismError.missingCommaInArray',
    },
    missingCommaInArgs: {
        defaultMessage:
            'There is no `,` before `{ TOKEN }`.\nSeparate the values in `(` and `)` with `,`. To join them, write `+` between them.',
        id: 'gui.smalruby3.prismError.missingCommaInArgs',
    },
    missingDoAt: {
        defaultMessage: 'There is no `do` at the end of line { LINE }.\nWrite `do` there, like `{ EXAMPLE }`.',
        id: 'gui.smalruby3.prismError.missingDoAt',
    },
    missingIfAt: {
        defaultMessage:
            'There is no `if` at the beginning of line { LINE }.\nWrite `if` before the condition, like `{ EXAMPLE }`.',
        id: 'gui.smalruby3.prismError.missingIfAt',
    },
    clauseWithoutOpener: {
        defaultMessage:
            'There is no `{ OPENER }` for this `{ TOKEN }`.\nCheck for a missing `{ OPENER }` above it, or an extra `end` before it.',
        id: 'gui.smalruby3.prismError.clauseWithoutOpener',
    },
    unexpectedLocalVariableOrMethod: {
        defaultMessage:
            'Unexpected variable or method found where the code should have ended.\nCheck for missing `end` or extra statements.',
        id: 'gui.smalruby3.prismError.unexpectedLocalVariableOrMethod',
    },
    invalidSymbol: {
        defaultMessage: '`:` is not used correctly.\nTo use `:` as a string, put `"` around it, like `":"`.',
        id: 'gui.smalruby3.prismError.invalidSymbol',
    },
    unterminatedSymbol: {
        defaultMessage:
            'The string after `:` is not closed.\nTo use `:` as a string, put `"` before and after it, like `":"`.',
        id: 'gui.smalruby3.prismError.unterminatedSymbol',
    },
    unterminatedInterpolatedString: {
        defaultMessage:
            'The string is not closed.\nPut `"` around the string, and close `{ OPEN }` in it with `}` (e.g. `{ EXAMPLE }`).',
        id: 'gui.smalruby3.prismError.unterminatedInterpolatedString',
    },
    unclosedInterpolation: {
        defaultMessage: '`}` is missing.\nClose `{ OPEN }` in the string with `}` (e.g. `{ EXAMPLE }`).',
        id: 'gui.smalruby3.prismError.unclosedInterpolation',
    },
    unexpectedToken: {
        defaultMessage:
            '`{ TOKEN }` cannot be here.\nCheck for a missing `}`, `"` or `(` before it, or an extra `{ TOKEN }`.',
        id: 'gui.smalruby3.prismError.unexpectedToken',
    },
    unexpectedValue: {
        defaultMessage: 'This cannot follow what is before it.\nCheck for a missing `}`, `"` or `+` before it.',
        id: 'gui.smalruby3.prismError.unexpectedValue',
    },
    missingValue: {
        defaultMessage:
            'A value (a number, a string and so on) is missing here.\nTo use a symbol as a string, put `"` around it, like `","`.',
        id: 'gui.smalruby3.prismError.missingValue',
    },
    missingMethodName: {
        defaultMessage:
            'There is no command after `.`.\nWrite a command after `.`. To use `.` as a string, put `"` around it, like `"."`.',
        id: 'gui.smalruby3.prismError.missingMethodName',
    },
    cannotAssign: {
        defaultMessage:
            'A value cannot be put in a variable this way.\nTo use `=` or `,` as a string, put `"` around it, like `"="`.',
        id: 'gui.smalruby3.prismError.cannotAssign',
    },
    expectedCloseBracket: {
        defaultMessage: '`{ CLOSE }` is missing.\nClose `{ OPEN }` with `{ CLOSE }`.',
        id: 'gui.smalruby3.prismError.expectedCloseBracket',
    },
    unterminatedRegexp: {
        defaultMessage: '`/` is not closed.\nTo use `/` as a string, put `"` around it, like `"/"`.',
        id: 'gui.smalruby3.prismError.unterminatedRegexp',
    },
    unfinishedBefore: {
        defaultMessage: 'What is before `{ TOKEN }` is not finished.\nCheck for a missing `}`, `"` or `)`.',
        id: 'gui.smalruby3.prismError.unfinishedBefore',
    },
};

/** Map from prism's `expected an 'end' to close the 'X' statement` keyword to message key */
const endStatementMap = {
    def: 'expectedEndForDef',
    class: 'expectedEndForClass',
    while: 'expectedEndForWhile',
    until: 'expectedEndForUntil',
    case: 'expectedEndForCase',
    begin: 'expectedEndForBegin',
    module: 'expectedEndForModule',
};

/**
 * `#{` cannot be written in a message (`{` begins a placeholder of ICU), so it is given as a value.
 * @returns {object} The values of the messages of the interpolation.
 */
const interpolationValues = () => ({ OPEN: '#{', EXAMPLE: '"#{x}"' });

/**
 * The values of the messages that name the token prism stopped at.
 * @param {Array<string>} match - The match of the pattern of the rule, with the token in its first group.
 * @returns {object} The values.
 */
const tokenValues = (match) => ({ TOKEN: match[1] });

const OPENERS = { ')': '(', ']': '[' };

/**
 * Translation rules: each rule has a pattern (regex) and a message key, and may have
 * `values(match)` for the placeholders of the message. The first rule that matches is used.
 */
const rules = [
    {
        pattern: /expected a `\)` to close the arguments$/,
        key: 'expectedCloseArgs',
    },
    {
        pattern: /expected a `\]` to close the array$/,
        key: 'expectedCloseArray',
    },
    {
        pattern: /^expected a `\}` to close the hash literal$/,
        key: 'expectedCloseHash',
    },
    {
        pattern: /^expected a block beginning with `\{` to end with `\}`$/,
        key: 'expectedBlockEndBrace',
    },
    {
        pattern: /^expected a block beginning with `do` to end with `end`$/,
        key: 'expectedBlockEndDo',
    },
    {
        pattern: /^expected an `end` to close the `(\w+)` statement$/,
        key: null, // resolved dynamically via endStatementMap
        dynamic: true,
    },
    {
        pattern: /^expected an `end` to close the conditional clause$/,
        key: 'expectedEndForConditional',
    },
    {
        pattern: /^expected an `end` to close the `else` clause$/,
        key: 'expectedEndForElse',
    },
    {
        pattern: /^unterminated string meets end of file$/,
        key: 'unterminatedString',
    },
    {
        pattern: /^unexpected end-of-input, assuming it is closing the parent/,
        key: 'unexpectedEndOfInput',
    },
    {
        pattern: /^unexpected 'end', ignoring it$/,
        key: 'unexpectedEnd',
    },
    {
        pattern: /^cannot parse the expression$/,
        key: 'cannotParseExpression',
    },
    {
        pattern: /^expected a `=>` between the hash key and value$/,
        key: 'expectedHashRocket',
    },
    {
        pattern: /^expected `then` or `;` or '\\n'$/,
        key: 'expectedThenOrSemicolon',
    },
    {
        pattern: /^expected the block parameters to end with `\|`$/,
        key: 'expectedBlockParamPipe',
    },
    {
        pattern: /expected a `\)` to close the parameters$/,
        key: 'expectedCloseParams',
    },
    // break / next / redo / retry outside a loop (or outside rescue): there is no block for them (issue #1609).
    {
        pattern: /^Invalid break$/,
        key: 'invalidBreak',
    },
    {
        pattern: /^Invalid next$/,
        key: 'invalidNext',
    },
    {
        pattern: /^Invalid redo$/,
        key: 'invalidRedo',
    },
    {
        pattern: /^Invalid retry\b/,
        key: 'invalidRetry',
    },
    {
        pattern: /^unexpected local variable or method, expecting end-of-input$/,
        key: 'unexpectedLocalVariableOrMethod',
    },
    // The typos of `split(":")` and `"#{x}"` (issue #4725).
    {
        pattern: /^invalid symbol$/,
        key: 'invalidSymbol',
    },
    {
        pattern:
            /^unterminated (?:symbol|quoted string); expected a closing delimiter for the (?:interpolated|dynamic) symbol$/,
        key: 'unterminatedSymbol',
    },
    {
        pattern: /^unterminated string; expected a closing delimiter for the interpolated string$/,
        key: 'unterminatedInterpolatedString',
        values: interpolationValues,
    },
    {
        pattern: /^cannot parse the string part$/,
        key: 'unterminatedInterpolatedString',
        values: interpolationValues,
    },
    {
        pattern: /^expected a `\}` to close the embedded expression$/,
        key: 'unclosedInterpolation',
        values: interpolationValues,
    },
    {
        pattern: /^expected a matching `([)\]])`$/,
        key: 'expectedCloseBracket',
        values: (match) => ({ OPEN: OPENERS[match[1]], CLOSE: match[1] }),
    },
    {
        pattern: /^unterminated regexp meets end of file/,
        key: 'unterminatedRegexp',
    },
    // The message goes on with the source of the regexp, which may have newlines.
    {
        pattern: /^unmatched close parenthesis: \//,
        key: 'unterminatedRegexp',
    },
    {
        pattern: /; expecting a message to send to the receiver$/,
        key: 'missingMethodName',
    },
    {
        pattern: /^unexpected write target$/,
        key: 'cannotAssign',
    },
    // A separator without its quotes (`split(,)`, `split(-)`…), or a value that is not written yet.
    {
        pattern: /; expected (?:an argument|an expression after the operator|a value in the hash literal)$/,
        key: 'missingValue',
    },
    {
        pattern: /^expected (?:an element for the array|an expression after `=`|a constant after the `::` operator)$/,
        key: 'missingValue',
    },
    {
        pattern: /^expected (?:an expression for the array element|a pattern expression after `=>`)$/,
        key: 'missingValue',
    },
    {
        pattern: /^unexpected '\{', expecting '\}' or a key in the hash literal$/,
        key: 'missingValue',
    },
    {
        pattern: /, expected a receiver for unary `.+`$/,
        key: 'missingValue',
    },
    {
        pattern: /^unexpected `(?:\*\*?|&)`; no anonymous (?:rest|keyword rest|block) parameter$/,
        key: 'missingValue',
    },
    {
        pattern: /^'(?:@@?' without identifiers|\$\W?' is not allowed as a global variable name)/,
        key: 'missingValue',
    },
    {
        pattern: /^expected a closing delimiter for the `%x` or backtick string$/,
        key: 'missingValue',
    },
    // The end of the input is above, as `unexpectedEndOfInput`.
    {
        pattern: /^unexpected '(.+?)', assuming it is closing the parent /,
        key: 'unfinishedBefore',
        values: tokenValues,
    },
    {
        pattern: /^unexpected 'end', expecting end-of-input$/,
        key: 'unexpectedEnd',
    },
    // An `else` with no `if` (issue #4992).
    {
        pattern: /^unexpected '(else|elsif|when)', (?:expecting end-of-input|ignoring it)$/,
        key: 'clauseWithoutOpener',
        values: (match) => ({ TOKEN: match[1], OPENER: match[1] === 'when' ? 'case' : 'if' }),
    },
    {
        pattern: /^unexpected '(.+)', (?:expecting end-of-input|ignoring it)$/,
        key: 'unexpectedToken',
        values: tokenValues,
    },
    {
        pattern: /^unexpected .+, (?:expecting end-of-input|ignoring it)$/,
        key: 'unexpectedValue',
    },
];

// The messages of prism that say an `end` (of a `do`, an `if`, a `def`…) is missing.
const MISSING_END_PATTERNS = [
    /^expected a block beginning with `do` to end with `end`$/,
    /^expected an `end` to close the /,
    /^unexpected end-of-input, assuming it is closing the parent/,
];

/**
 * Whether a message of prism says that an `end` is missing.
 * @param {string} errorMessage - The original English error message from prism.
 * @returns {boolean} True for the messages of a missing `end`.
 */
const isMissingEndError = (errorMessage) => MISSING_END_PATTERNS.some((pattern) => pattern.test(errorMessage));

/**
 * The translator without i18n: the defaultMessage with its values (`{ LINE }`) filled.
 * @param {object} message - The message descriptor.
 * @param {object} [values] - The values of its placeholders.
 * @returns {string} The message.
 */
const defaultTranslator = (message, values = {}) =>
    message.defaultMessage.replace(/\{\s*(\w+)\s*\}/g, (placeholder, name) =>
        Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : placeholder,
    );

/**
 * Translates Prism parser error messages using pattern matching.
 * Falls back to the original English message if no pattern matches.
 */
class PrismErrorTranslator {
    /**
     * @param {Function} [translatorFn] - Optional i18n translator function
     *   with signature (message, values) => string.
     *   If not provided, uses defaultMessage directly.
     */
    constructor(translatorFn) {
        this._translator = translatorFn || defaultTranslator;
    }

    /**
     * Translate a prism error message.
     * @param {string} errorMessage - The original English error message from prism.
     * @returns {string} The translated message, or the original if no match.
     */
    translate(errorMessage) {
        for (const rule of rules) {
            const match = errorMessage.match(rule.pattern);
            if (match) {
                if (rule.dynamic) {
                    const keyword = match[1];
                    const key = endStatementMap[keyword];
                    if (key && messages[key]) {
                        return this._translator(messages[key]);
                    }
                    // Unknown keyword - fall through to return original
                    return errorMessage;
                }
                return this._translator(messages[rule.key], rule.values && rule.values(match));
            }
        }
        return errorMessage;
    }

    /**
     * The hint for an `end` that is missing, on the line of its opener.
     * @param {number} line - The line of the opener (from 1).
     * @param {string} keyword - The keyword of the opener (`do`, `if`…).
     * @returns {string} The translated message.
     */
    missingEndAt(line, keyword) {
        return this._translator(messages.missingEndAt, { LINE: line, KEYWORD: keyword });
    }

    /**
     * The hint for a `do` or an `if` that is forgotten, on its line.
     * @param {number} line - The line (from 1).
     * @param {string} keyword - `do` or `if`.
     * @param {string} example - The line as it should be.
     * @returns {string} The translated message.
     */
    missingOpenerAt(line, keyword, example) {
        const message = keyword === 'do' ? messages.missingDoAt : messages.missingIfAt;
        return this._translator(message, { LINE: line, EXAMPLE: example });
    }

    /**
     * The hint for the closing quote of a string that is forgotten, on its line.
     * @param {number} line - The line of the string (from 1).
     * @param {string} quote - The quote that opens the string.
     * @returns {string} The translated message.
     */
    missingQuoteAt(line, quote) {
        return this._translator(messages.missingQuoteAt, {
            LINE: line,
            QUOTE: quote,
            EXAMPLE: `${quote}abc${quote}`,
        });
    }

    /**
     * The hint for a `,` that is forgotten.
     * @param {string} key - `missingCommaInArray` or `missingCommaInArgs`.
     * @param {string} token - The value after the place of the `,`.
     * @returns {string} The translated message.
     */
    missingCommaAt(key, token) {
        return this._translator(messages[key], { TOKEN: token });
    }
}

export { isMissingEndError };
export default PrismErrorTranslator;
