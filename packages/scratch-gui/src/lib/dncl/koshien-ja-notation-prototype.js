// === Smalruby: This file is Smalruby-specific (PROTOTYPE: koshien in the Japanese mode, #2717) ===
//
// A throwaway spike: the provisional Japanese commands of the koshien extension,
// added to the Smalruby table of ja-notation, and the step that turns the
// program into the v2 form of the koshien AI (the connect HAT). The words are
// provisional; a human decides the final ones.
import { jaToRuby } from '@smalruby/ja-notation';
import { SMALRUBY_JA_NOTATION } from './ja-notation-table';

/**
 * The receiver `koshien`.
 * @param {object} ruby - The helpers of ja-notation.
 * @returns {object} The node.
 */
const koshien = (ruby) => ruby.send(null, 'koshien', null);

/**
 * A command of koshien with a fixed number of arguments.
 * @param {string} method - The method of koshien.
 * @param {number} count - The number of arguments.
 * @returns {object} The table entry.
 */
const command = (method, count) => ({
    build: (args, ruby) => {
        if (args.length !== count) return null;
        return ruby.send(koshien(ruby), method, count === 0 ? null : args);
    },
});

/**
 * WORKAROUND: ja-notation's RubyAST has no keyword arguments, so `result: $x`
 * is written as a name read whose name is the whole text (write-ruby prints a
 * name as it is). A real implementation adds a keyword hash node.
 * @param {string} key - The keyword.
 * @param {object} value - A variable read node.
 * @returns {?object} The node, or null when the value is not a variable.
 */
const keyword = (key, value) => {
    if (value.type !== 'LocalVariableReadNode' && value.type !== 'InstanceVariableReadNode') return null;
    return { type: 'LocalVariableReadNode', name: `${key}: ${value.name}` };
};

const KOSHIEN_FUNCTIONS = {
    // Marker: becomes the connect HAT in `wrapConnectGame`.
    ゲームに接続する: command('connect_game', 1),
    まわりを調べる: command('get_map_area', 1),
    自分の座標: command('player', 0),
    ゴールの座標: command('goal', 0),
    移動する: command('move_to', 1),
    ターンを終了する: command('turn_over', 0),
    ゴールまでの最短経路: {
        arrayArgument: true,
        build: (args, ruby) => {
            if (args.length !== 1) return null;
            const result = keyword('result', args[0]);
            return result ? ruby.send(koshien(ruby), 'calc_route', [result]) : null;
        },
    },
};

/**
 * WORKAROUND: the lists that koshien fills (`calc_route(result:)`) are global
 * lists of the v2 Ruby (`$名前`), so every array of the Japanese is a global
 * list here; the other names stay as in the Japanese mode.
 * @param {string} name - The Japanese name.
 * @param {{array: boolean}} info - Whether the program uses it as an array.
 * @returns {string} The Ruby name.
 */
const variable = (name, info) => (info.array ? `$${name}` : SMALRUBY_JA_NOTATION.variable(name, info));

const KOSHIEN_JA_NOTATION = {
    ...SMALRUBY_JA_NOTATION,
    variable,
    functions: { ...SMALRUBY_JA_NOTATION.functions, ...KOSHIEN_FUNCTIONS },
};

const CONNECT = /^koshien\.connect_game\((.+)\)$/;

/**
 * Turn the flat `koshien.connect_game(X)` (the first top-level line that is
 * one) into the v2 HAT `koshien.when_connect_game(name: X) do ... end` around
 * the top-level statements that follow it. Function definitions (`def`) stay
 * outside the HAT (they are custom blocks of the sprite).
 * @param {string} ruby - The Ruby from ja-notation.
 * @returns {string} The Ruby of the koshien AI.
 */
const wrapConnectGame = (ruby) => {
    const lines = ruby.split('\n');
    const at = lines.findIndex((line) => CONNECT.test(line));
    if (at < 0) return ruby;
    const name = lines[at].match(CONNECT)[1];
    const before = lines.slice(0, at);
    const defs = [];
    const body = [];
    let inDef = false;
    lines.slice(at + 1).forEach((line) => {
        if (/^def /.test(line)) inDef = true;
        (inDef ? defs : body).push(line);
        if (inDef && line === 'end') inDef = false;
    });
    return [
        ...before,
        ...defs,
        `koshien.when_connect_game(name: ${name}) do`,
        ...body.map((line) => (line === '' ? line : `  ${line}`)),
        'end',
    ].join('\n');
};

/**
 * Japanese → the Ruby of a koshien AI (v2).
 * @param {string} source - The Japanese.
 * @returns {{ruby: ?string, flatRuby: ?string, errors: Array<object>}} The Ruby.
 */
const koshienJaToRuby = (source) => {
    const result = jaToRuby(source, KOSHIEN_JA_NOTATION);
    if (result.ruby === null) return { ruby: null, flatRuby: null, errors: result.errors };
    return { ruby: wrapConnectGame(result.ruby), flatRuby: result.ruby, errors: [] };
};

export { KOSHIEN_JA_NOTATION, koshienJaToRuby, wrapConnectGame };
