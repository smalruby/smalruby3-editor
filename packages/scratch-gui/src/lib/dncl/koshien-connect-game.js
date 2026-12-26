// === Smalruby: This file is Smalruby-specific (the koshien connect HAT from the Japanese, #2728) ===
//
// A koshien AI starts at the connect HAT (`koshien.when_connect_game(name:) do ... end`), and the
// Japanese is written from the top down with no HAT. So the first line of a koshien program is
// `ゲームに接続する(名前)`, and every statement below it is put into the HAT (R1 of #2716).
// ja-notation writes the line as a plain call (`koshien.connect_game(名前)`, the table entry
// below), and `wrapConnectGame` makes the HAT from the Ruby lines and the Japanese line of each,
// so the line map (the line numbers and the trace) stays.

/** The Japanese of the connect line. */
const CONNECT_GAME = 'ゲームに接続する';

/** The Ruby that ja-notation writes for the connect line, before it becomes the HAT. */
const CONNECT_CALL = 'koshien.connect_game(';

const PLACE_MESSAGE = `「${CONNECT_GAME}」は、プログラムの 1 行目に 1 回だけ書いてください`;
const BEFORE_MESSAGE = `「${CONNECT_GAME}」より前に命令は書けません。「${CONNECT_GAME}」を 1 行目に書いてください`;

/**
 * The entry of `ゲームに接続する` in the function table of ja-notation.
 * @type {object}
 */
const CONNECT_GAME_FUNCTION = {
    build: (args, ruby) =>
        args.length === 1 ? ruby.send(ruby.send(null, 'koshien', null), 'connect_game', args) : null,
};

/**
 * Whether a JaAST node is a call of `ゲームに接続する`.
 * @param {object} node - The node.
 * @returns {boolean} True if it is.
 */
const isConnectCall = (node) => Boolean(node) && node.type === 'Call' && node.name === CONNECT_GAME;

/**
 * Every call of `ゲームに接続する` in a JaAST (a plain JSON tree), with a stack of its own.
 * @param {object} program - The JaAST.
 * @returns {Array<object>} The calls.
 */
const connectCalls = (program) => {
    const calls = [];
    const nodes = [program];
    while (nodes.length > 0) {
        const node = nodes.pop();
        if (Array.isArray(node)) {
            node.forEach((child) => nodes.push(child));
        } else if (node && typeof node === 'object') {
            if (isConnectCall(node)) calls.push(node);
            Object.values(node).forEach((value) => {
                if (value && typeof value === 'object') nodes.push(value);
            });
        }
    }
    return calls;
};

/**
 * Whether a top-level statement may come before the connect line: a comment (as the sentences
 * of the problem settings at the top) and a function definition, which becomes a script of its
 * own (a custom block) and runs only when it is called.
 * @param {object} statement - The statement.
 * @returns {boolean} True if it may.
 */
const mayComeBefore = (statement) => statement.type === 'Comment' || statement.type === 'FunctionDef';

/**
 * Whether a Ruby line is at the top level and not blank.
 * @param {string} text - The Ruby line.
 * @returns {boolean} True if it is.
 */
const isTopLevel = (text) => text !== '' && !/^\s/.test(text);

/**
 * Make the connect HAT of a koshien program from the Ruby of ja-notation.
 *
 * The statements below the connect line go into the HAT, in their order. A function defined
 * below it (with the comment lines just above it) goes after the HAT, as a `def` is not put in a
 * block; the calls of it stay in the HAT. The blank lines and the comment lines at the end (after the
 * last statement) stay after the HAT.
 * A statement other than a comment or a function definition before the connect line, and a
 * connect line that is not a statement of the top level or is a second one, are errors.
 * @param {object} program - The JaAST of the Japanese.
 * @param {string} ruby - The Ruby of ja-notation.
 * @param {Array<number>} jaLines - The Japanese line of each Ruby line.
 * @returns {?{ruby: ?string, jaLines: ?Array<number>, errors: Array<object>}} The Ruby with the
 *   HAT and its Japanese lines, or the errors (`{line, column, message}`); null when the program
 *   has no connect line.
 */
const wrapConnectGame = (program, ruby, jaLines) => {
    const calls = connectCalls(program);
    if (calls.length === 0) return null;
    const statements = program.body;
    const at = statements.findIndex((s) => s.type === 'ExpressionStatement' && isConnectCall(s.expression));
    const connect = at < 0 ? null : statements[at];
    const errors = [
        ...(at < 0 ? [] : statements.slice(0, at))
            .filter((s) => !mayComeBefore(s))
            .map((s) => ({ line: s.line, column: 1, message: BEFORE_MESSAGE })),
        ...calls
            .filter((call) => !connect || call !== connect.expression)
            .map((call) => ({ line: call.line, column: 1, message: PLACE_MESSAGE })),
    ];
    if (errors.length > 0) {
        return { ruby: null, jaLines: null, errors: errors.sort((a, b) => a.line - b.line) };
    }

    const lines = ruby.split('\n').map((text, index) => ({ text, ja: jaLines[index] }));
    const k = lines.findIndex(({ text, ja }) => ja === connect.line && text.startsWith(CONNECT_CALL));
    const comment = connect.comment ? ` ${connect.comment}` : '';
    const call = comment ? lines[k].text.slice(0, -comment.length) : lines[k].text;
    const name = call.slice(CONNECT_CALL.length, -1);

    const body = [];
    const defs = [];
    let def = null;
    lines.slice(k + 1).forEach((line) => {
        if (def) {
            def.push(line);
            if (/^end(?:\s|$)/.test(line.text)) def = null;
        } else if (/^def\s/.test(line.text)) {
            // The comment lines just above the definition go with it.
            let start = body.length;
            while (start > 0 && isTopLevel(body[start - 1].text) && body[start - 1].text.startsWith('#')) start--;
            def = body.splice(start);
            def.push(line);
            defs.push(def);
        } else {
            body.push(line);
        }
    });
    // The blank lines and the comment lines of the top level after the last statement stay after
    // the HAT (#2751): a comment after `end` in Ruby is one there, and the blocks put both a
    // comment after the last statement and one after the HAT out of the script alike.
    let last = body.length;
    while (last > 0 && (body[last - 1].text === '' || /^#/.test(body[last - 1].text))) last--;
    const endJa = last > 0 ? body[last - 1].ja : connect.line;

    const out = [
        ...lines.slice(0, k),
        { text: `koshien.when_connect_game(name: ${name}) do${comment}`, ja: connect.line },
        ...body.slice(0, last).map(({ text, ja }) => ({ text: text === '' ? text : `  ${text}`, ja })),
        { text: 'end', ja: endJa },
        ...body.slice(last),
        ...defs.flat(),
    ];
    return { ruby: out.map(({ text }) => text).join('\n'), jaLines: out.map(({ ja }) => ja), errors: [] };
};

/**
 * Whether what a program has after an endless loop (`1 == 1 の間繰り返す`) at its top level is a
 * script of its own, as the blocks have it: nothing can be put below the "forever" block. Not in a
 * koshien program, whose statements are all in the HAT: they would be lost there.
 * @param {object} program - The JaAST of the Japanese.
 * @returns {boolean} True if it is.
 */
const scriptEndsAtEndlessLoop = (program) => connectCalls(program).length === 0;

const OUTSIDE_MESSAGE = `「${CONNECT_GAME}」の外にある命令は日本語では書けません。「${CONNECT_GAME}」の下に入れてください`;

/**
 * The id of the errors of the connect HAT read from Ruby: the UI shows their message as it is, as
 * the Japanese tab is only in the Japanese locales (as the syntax errors of ./ja-notation-errors.js).
 */
const CONNECT_GAME_ERROR_ID = 'koshienConnectGame';

/**
 * The errors of the connect HAT read from Ruby (`koshien.when_connect_game(name:) do ... end` is
 * `ゲームに接続する(名前)` and the statements below it; ./koshien-ja-notation.js). The Japanese has
 * no end of the HAT: a statement out of it would come into it when the Japanese is turned back
 * into Ruby, and a second HAT could not be written. So, when the program has the HAT, any other
 * statement of the top level than a comment or a function definition, and a second HAT, are
 * errors (on the Ruby lines), and the blocks are not changed.
 * @param {object} program - The JaAST read from Ruby (`rubyToJa`).
 * @returns {Array<{line: number, column: number, id: string, message: string}>} The errors.
 */
const connectGameRubyErrors = (program) => {
    const hats = program.body.filter(
        (s) => s.type === 'ExpressionStatement' && isConnectCall(s.expression) && s.closeLine,
    );
    if (hats.length === 0) return [];
    const inHat = (s) => hats.some((hat) => s.line > hat.line && s.line <= hat.closeLine);
    return program.body
        .filter((s) => !hats.includes(s) && !mayComeBefore(s) && !inHat(s))
        .map((s) => ({ line: s.line, column: 1, id: CONNECT_GAME_ERROR_ID, message: OUTSIDE_MESSAGE }))
        .concat(
            hats
                .slice(1)
                .map((hat) => ({ line: hat.line, column: 1, id: CONNECT_GAME_ERROR_ID, message: PLACE_MESSAGE })),
        )
        .sort((a, b) => a.line - b.line);
};

export {
    CONNECT_GAME,
    CONNECT_GAME_ERROR_ID,
    CONNECT_GAME_FUNCTION,
    connectGameRubyErrors,
    scriptEndsAtEndlessLoop,
    wrapConnectGame,
};
