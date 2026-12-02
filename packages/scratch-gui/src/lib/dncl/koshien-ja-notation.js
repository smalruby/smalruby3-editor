// === Smalruby: This file is Smalruby-specific (the koshien commands of the Japanese mode, #2732) ===
//
// The Japanese of the commands of the koshien extension, in the function table of ja-notation
// (./ja-notation-table.js). The words were decided with a human (#2716): they come from the names
// of the blocks. The Ruby is the `koshien.*` of the converter (../ruby-to-blocks-converter/koshien.js).
//
// - The commands that put their result into a list (`calc_route(result:)`, `locate_objects(result:)`)
//   return it as a value in the Japanese (`経路 = ゴールまでの最短経路()`, R2), and the list is the
//   variable on the left, a list of the sprite as in the Japanese mode (`@経路`, R3).
// - A coordinate is a string (`"3:5"`, R5). A string written as an argument that takes a
//   coordinate may have any separator that is not a digit (`"3;5"`, `"3、5"`, full-width digits):
//   it is written as `"3:5"` in the Ruby, so what the student means works.
import { CONNECT_GAME, CONNECT_GAME_FUNCTION } from './koshien-connect-game';

/**
 * The receiver `koshien`.
 * @param {object} ruby - The helpers of ja-notation.
 * @returns {object} The node.
 */
const koshien = (ruby) => ruby.send(null, 'koshien', null);

/** The digits of a coordinate, half-width or full-width. */
const COORDINATE_RE = /^\s*([0-9０-９]+)[^0-9０-９]+([0-9０-９]+)\s*$/;

/**
 * Half-width digits for full-width ones.
 * @param {string} text - The digits.
 * @returns {string} The half-width digits.
 */
const halfWidth = (text) => text.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/**
 * A coordinate argument: a string of two numbers with any separator is written `"x:y"`; any
 * other value (a variable, a call) is as it is.
 * @param {object} arg - The Ruby of the argument.
 * @param {object} ruby - The helpers of ja-notation.
 * @returns {object} The Ruby.
 */
const coordinate = (arg, ruby) => {
    if (!ruby.isString(arg)) return arg;
    const m = arg.raw.slice(1, -1).match(COORDINATE_RE);
    if (!m) return arg;
    return ruby.string(`${Number(halfWidth(m[1]))}:${Number(halfWidth(m[2]))}`);
};

/**
 * A command of koshien: `koshien.method(args)`, with the given number of arguments (no
 * parentheses when there is none). The arguments at `coordinates` are coordinates.
 * @param {string} method - The method of koshien.
 * @param {number} count - The number of arguments.
 * @param {Array<number>} [coordinates] - The indexes of the coordinate arguments.
 * @returns {object} The table entry.
 */
const command = (method, count, coordinates = []) => ({
    build: (args, ruby) => {
        if (args.length !== count) return null;
        const values = args.map((arg, i) => (coordinates.includes(i) ? coordinate(arg, ruby) : arg));
        return ruby.send(koshien(ruby), method, count === 0 ? null : values);
    },
});

/**
 * Whether a node is a variable (the list a command puts its result into, or reads).
 * @param {object} node - The Ruby node.
 * @returns {boolean} True if it is.
 */
const isVariable = (node) => node.type === 'InstanceVariableReadNode' || node.type === 'LocalVariableReadNode';

const EXCEPT_CELLS_MESSAGE = '「最短経路」の 3 つ目（通らない座標）には、座標の配列の変数か [] を書いてください';
const MAP_MESSAGE = '「保存したマップ情報」の 2 つ目には、「すべてのマップ情報()」を代入した変数を書いてください';

/**
 * The Japanese names of the terrain and the items (`地形・アイテム("壁")`), as the menu of the block
 * shows them, and the value of the menu (`koshien.object("wall")`).
 */
const KOSHIEN_OBJECTS = {
    未探索のマス: 'unknown',
    空間: 'space',
    壁: 'wall',
    蔵: 'storehouse',
    ゴール: 'goal',
    水たまり: 'water',
    壊せる壁: 'breakable wall',
    お茶: 'tea',
    和菓子: 'sweets',
    丁銀: 'COIN',
    シロイルカ: 'dolphin',
    草薙剣: 'sword',
    毒キノコ: 'poison',
    蛇: 'snake',
    トラバサミ: 'trap',
    爆弾: 'bomb',
};

const OBJECT_MESSAGE = `「地形・アイテム」には、${Object.keys(KOSHIEN_OBJECTS)
    .map((name) => `"${name}"`)
    .join('・')} のどれかを書いてください`;

/**
 * The value of the menu of `地形・アイテム("壁")`, or null.
 * @param {object} arg - The Ruby of the argument.
 * @param {object} ruby - The helpers of ja-notation.
 * @returns {?string} The value.
 */
const objectValue = (arg, ruby) => {
    if (!ruby.isString(arg)) return null;
    const name = arg.raw.slice(1, -1).trim();
    return Object.prototype.hasOwnProperty.call(KOSHIEN_OBJECTS, name) ? KOSHIEN_OBJECTS[name] : null;
};

/** The koshien commands of the Japanese mode. */
const KOSHIEN_FUNCTIONS = {
    [CONNECT_GAME]: CONNECT_GAME_FUNCTION,
    マップ情報を取得する: command('get_map_area', 1, [0]),
    マップ情報: command('map', 1, [0]),
    すべてのマップ情報: command('map_all', 0),
    保存したマップ情報: {
        build: (args, ruby) => {
            if (args.length !== 2) return null;
            if (!isVariable(args[1])) return ruby.fail(MAP_MESSAGE);
            return ruby.send(koshien(ruby), 'map_from', [coordinate(args[0], ruby), args[1]]);
        },
    },
    移動する: command('move_to', 1, [0]),
    // `経路 = ゴールまでの最短経路()` is `koshien.calc_route(result: @経路)`.
    ゴールまでの最短経路: {
        assignsArray: true,
        build: (args, ruby, target) =>
            args.length === 0 ? ruby.send(koshien(ruby), 'calc_route', [ruby.keywords({ result: target })]) : null,
    },
    // `経路 = 最短経路(始点, 終点, 通らない座標)`; `[]` for no cell to avoid is `nil`.
    最短経路: {
        assignsArray: true,
        arrayArgument: 2,
        build: (args, ruby, target) => {
            if (args.length !== 3) return null;
            const except = args[2];
            const noCell = except.type === 'ArrayNode' && except.elements.length === 0;
            if (!noCell && !isVariable(except)) return ruby.fail(EXCEPT_CELLS_MESSAGE);
            return ruby.send(koshien(ruby), 'calc_route', [
                ruby.keywords({
                    result: target,
                    src: coordinate(args[0], ruby),
                    dst: coordinate(args[1], ruby),
                    except_cells: noCell ? { type: 'NilNode' } : except,
                }),
            ]);
        },
    },
    ダイナマイトを置く: command('set_dynamite', 1, [0]),
    爆弾を置く: command('set_bomb', 1, [0]),
    // `アイテムの一覧 = 範囲内の地形・アイテム(中心, 範囲, "abcde")`.
    '範囲内の地形・アイテム': {
        assignsArray: true,
        build: (args, ruby, target) =>
            args.length === 3
                ? ruby.send(koshien(ruby), 'locate_objects', [
                      ruby.keywords({
                          result: target,
                          sq_size: args[1],
                          cent: coordinate(args[0], ruby),
                          objects: args[2],
                      }),
                  ])
                : null,
    },
    自分の座標: command('player', 0),
    ゴールの座標: command('goal', 0),
    相手の座標: command('other_player', 0),
    妨害キャラクターの座標: command('enemy', 0),
    ターンを終了する: command('turn_over', 0),
    メッセージを出す: command('set_message', 1),
    座標: command('position', 2),
    X座標: command('position_of_x', 1, [0]),
    Y座標: command('position_of_y', 1, [0]),
    '地形・アイテム': {
        build: (args, ruby) => {
            if (args.length !== 1) return null;
            const value = objectValue(args[0], ruby);
            return value ? ruby.send(koshien(ruby), 'object', [ruby.string(value)]) : ruby.fail(OBJECT_MESSAGE);
        },
    },
};

export { KOSHIEN_FUNCTIONS, KOSHIEN_OBJECTS };
