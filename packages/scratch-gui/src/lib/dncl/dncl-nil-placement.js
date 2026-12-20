// === Smalruby: This file is Smalruby-specific (where 不定 can be written in the Japanese) ===
//
// ja-notation reads `不定` (Ruby's `nil`) anywhere a value can be written, as Ruby has `nil`
// everywhere. The blocks have it in two places only (issue #3141): the right side of "=" that
// compares with it (`x == 不定` / `x != 不定`, either side in the Japanese) and the value a function
// returns (`不定 を返す`). Anywhere else (`x = 不定`, `表示する(不定)`) the Ruby makes no blocks, so the
// Japanese tells where `不定` can be written, at the `不定` (issue #3371), rather than leaving it to
// the general error of the converter. The rule is the blocks', so it lives here and not in
// ja-notation.
//
// The Ruby written in Japanese has the same rule (issue #4463): ja-notation reads Ruby's `nil` as
// `不定` anywhere, but `@a = nil` makes no blocks either (Scratch has no nil), so such a `nil` is told
// on the Ruby line rather than written as `a = 不定` without a word.

/** The word of `nil` in the Japanese (`NIL_WORD` of ja-notation's ja-ast.js). */
const NIL_WORD = '不定';

/** The id of the error of a `不定` where the blocks cannot have it. */
const NIL_PLACEMENT_ERROR_ID = 'nilPlacement';

/**
 * The words of the error. Japanese only: the Japanese tab is offered only in the Japanese locales.
 * @type {string}
 */
const NIL_PLACEMENT_MESSAGE = `「${NIL_WORD}」は「==」か「!=」で比べるときと「${NIL_WORD} を返す」だけに書けます`;

/** The word of the Ruby the Japanese writes as `不定`. */
const RUBY_NIL_WORD = 'nil';

/**
 * The words of the error of a Ruby `nil` where the blocks cannot have it (Ruby → Japanese).
 * @type {string}
 */
const NIL_PLACEMENT_RUBY_MESSAGE =
    `「${RUBY_NIL_WORD}」は日本語タブでは「==」か「!=」で比べるときと「return ${RUBY_NIL_WORD}」` +
    `（${NIL_WORD} を返す）だけに書けます`;

/** The operators whose sides may be `不定`. */
const COMPARISONS = new Set(['==', '!=']);

/**
 * Whether a child of a node is a place where `不定` can be written.
 * @param {object} node - The parent node.
 * @param {string} key - The key of the child.
 * @returns {boolean} True for a side of `==` / `!=` and the value of `を返す`.
 */
const nilAllowedAt = (node, key) =>
    (node.type === 'Binary' && COMPARISONS.has(node.operator) && (key === 'left' || key === 'right')) ||
    (node.type === 'Return' && key === 'value');

/**
 * The `不定` of a JaAST written where the blocks cannot have it, in the order of the source.
 * @param {object} program - The JaAST Program of ja-notation (read from the Japanese or the Ruby:
 *   its lines and columns are those of the source it was read from).
 * @param {{name: string, message: string}} [words] - The name and the message of the errors
 *   (the Japanese ones by default; `RUBY_NIL_WORDS` for a program read from Ruby).
 * @returns {Array<object>} The errors `{line, column, id, name, message}` (1-based column).
 */
const misplacedNils = (program, words = { name: NIL_WORD, message: NIL_PLACEMENT_MESSAGE }) => {
    const found = [];
    // A stack rather than a recursion: a deep program must not overflow (as ja-notation does).
    const stack = [{ node: program, allowed: false }];
    while (stack.length > 0) {
        const { node, allowed } = stack.pop();
        if (Array.isArray(node)) {
            for (let i = node.length - 1; i >= 0; i--) stack.push({ node: node[i], allowed: false });
        } else if (node && typeof node === 'object') {
            if (node.type === 'Nil') {
                if (!allowed) {
                    found.push({
                        line: node.line,
                        column: node.column + 1,
                        id: NIL_PLACEMENT_ERROR_ID,
                        name: words.name,
                        message: words.message,
                    });
                }
            } else {
                const keys = Object.keys(node);
                for (let i = keys.length - 1; i >= 0; i--) {
                    const child = node[keys[i]];
                    if (child && typeof child === 'object') {
                        stack.push({ node: child, allowed: nilAllowedAt(node, keys[i]) });
                    }
                }
            }
        }
    }
    return found.sort((a, b) => a.line - b.line || a.column - b.column);
};

/** The words of the errors of a program read from Ruby (`misplacedNils(program, RUBY_NIL_WORDS)`). */
const RUBY_NIL_WORDS = { name: RUBY_NIL_WORD, message: NIL_PLACEMENT_RUBY_MESSAGE };

/**
 * The Ruby `nil` written where the blocks cannot have it, for the Ruby → Japanese (issue #4463).
 * @param {object} program - The JaAST Program ja-notation read from the Ruby.
 * @returns {Array<object>} The errors on the Ruby lines `{line, column, id, name, message}`.
 */
const misplacedRubyNils = (program) => misplacedNils(program, RUBY_NIL_WORDS);

export {
    misplacedNils,
    misplacedRubyNils,
    NIL_PLACEMENT_ERROR_ID,
    NIL_PLACEMENT_MESSAGE,
    NIL_PLACEMENT_RUBY_MESSAGE,
};
