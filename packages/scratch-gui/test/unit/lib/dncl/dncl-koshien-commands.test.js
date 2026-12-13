// === Smalruby: This file is Smalruby-specific (the koshien commands of the Japanese mode, #2732) ===
import koshienTranslations from '@smalruby/scratch-vm/src/extensions/koshien/translations.json';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { KOSHIEN_OBJECTS } from '../../../../src/lib/dncl/koshien-ja-notation';

/**
 * The Ruby of the Japanese lines below the connect line, without the connect HAT.
 * @param {Array<string>} lines - The Japanese lines.
 * @returns {{ruby: ?string, errors: Array<object>}} The Ruby lines in the HAT.
 */
const inHat = (lines) => {
    const { ruby, errors } = dnclToRuby(['ゲームに接続する("player1")', ...lines].join('\n'));
    if (ruby === null) return { ruby, errors };
    const body = ruby.split('\n').slice(1, -1);
    return { ruby: body.map((line) => line.replace(/^ {2}/, '')).join('\n'), errors };
};

/**
 * The Ruby of the Japanese lines below the connect line.
 * @param {...string} lines - The Japanese lines.
 * @returns {string} The Ruby lines in the HAT.
 */
const rubyOf = (...lines) => {
    const { ruby, errors } = inHat(lines);
    expect(errors).toEqual([]);
    return ruby;
};

/**
 * The messages of the errors of the Japanese lines below the connect line.
 * @param {...string} lines - The Japanese lines.
 * @returns {Array<string>} The messages.
 */
const errorsOf = (...lines) => {
    const { ruby, errors } = inHat(lines);
    expect(ruby).toBeNull();
    return errors.map(({ line, message }) => `${line}: ${message}`);
};

describe('dnclToRuby: the koshien commands (#2732)', () => {
    test.each([
        ['マップ情報を取得する(自分の座標())', 'koshien.get_map_area(koshien.player)'],
        ['m = マップ情報("3:5")', '@m = koshien.map("3:5")'],
        ['m = すべてのマップ情報()', '@m = koshien.map_all'],
        ['v = 保存したマップ情報("1:2", マップ)', '@v = koshien.map_from("1:2", @マップ)'],
        ['移動する(経路[1])', 'koshien.move_to(@経路[1])'],
        ['ダイナマイトを置く("3:5")', 'koshien.set_dynamite("3:5")'],
        ['爆弾を置く(相手の座標())', 'koshien.set_bomb(koshien.other_player)'],
        ['p = 自分の座標()', '@p = koshien.player'],
        ['p = ゴールの座標()', '@p = koshien.goal'],
        ['p = 相手の座標()', '@p = koshien.other_player'],
        ['p = 妨害キャラクターの座標()', '@p = koshien.enemy'],
        ['ターンを終了する()', 'koshien.turn_over'],
        ['メッセージを出す("こんにちは")', 'koshien.set_message("こんにちは")'],
        ['p = 座標(3, y + 1)', '@p = koshien.position(3, @y + 1)'],
        ['x = X座標(自分の座標())', '@x = koshien.position_of_x(koshien.player)'],
        ['y = Y座標("3:5")', '@y = koshien.position_of_y("3:5")'],
        [
            'もし マップ情報(p) == 地形・アイテム("壁") ならば:\n    ターンを終了する()',
            'if koshien.map(@p) == koshien.object("wall")',
        ],
        ['a = 地形・アイテム("壊せる壁")', '@a = koshien.object("breakable wall")'],
    ])('%s', (ja, ruby) => {
        expect(rubyOf(ja).split('\n')[0]).toBe(ruby);
    });

    test('a function of the program with the name of a command is the function of the program', () => {
        expect(dnclToRuby(['関数 移動する(x):', '⎿  表示する(x)', '移動する(3)'].join('\n'))).toMatchObject({
            ruby: 'def 移動する(x)\n  console.puts(x)\nend\n移動する(3)',
            errors: [],
        });
    });

    describe('the commands that put their result into a list return it (R2)', () => {
        test('ゴールまでの最短経路: the list is the variable on the left, of the sprite (R3)', () => {
            expect(rubyOf('経路 = ゴールまでの最短経路()', '移動する(経路[1])')).toBe(
                'koshien.calc_route(result: @経路)\nkoshien.move_to(@経路[1])',
            );
        });

        test('最短経路: the start, the end and the list of cells not to pass', () => {
            expect(rubyOf('経路 = 最短経路(自分の座標(), "8:8", 避ける)')).toBe(
                'koshien.calc_route(result: @経路, src: koshien.player, dst: "8:8", except_cells: @避ける)',
            );
        });

        test('最短経路: `[]` is no cell to avoid', () => {
            expect(rubyOf('経路 = 最短経路("0:0", "8:8", [])')).toBe(
                'koshien.calc_route(result: @経路, src: "0:0", dst: "8:8", except_cells: nil)',
            );
        });

        test('範囲内の地形・アイテム', () => {
            expect(rubyOf('アイテムの一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "abcde")')).toBe(
                'koshien.locate_objects(result: @アイテムの一覧, sq_size: 5, cent: koshien.player, objects: "abcde")',
            );
        });

        test('a name that starts with an uppercase letter is a list', () => {
            expect(rubyOf('Route = ゴールまでの最短経路()', 'R = 最短経路("0:0", "1:1", Avoid)')).toBe(
                'koshien.calc_route(result: @_array_Route_)\n' +
                    'koshien.calc_route(result: @_array_R_, src: "0:0", dst: "1:1", except_cells: @_array_Avoid_)',
            );
        });

        test.each([
            ['ゴールまでの最短経路()'],
            ['表示する(ゴールまでの最短経路())'],
            ['A[0] = ゴールまでの最短経路()'],
        ])('written other than `変数 = …` it is an error: %s', (ja) => {
            expect(errorsOf(ja)).toEqual([
                '2: 「ゴールまでの最短経路」は「変数 = ゴールまでの最短経路(…)」のように、変数に代入して書いてください',
            ]);
        });
    });

    describe('a coordinate is a string "x:y", with any separator (R5)', () => {
        test.each([['"3;5"'], ['"3,5"'], ['"3、5"'], ['"３：５"'], ['" 3 - 5 "'], ['"03:05"']])('%s', (text) => {
            expect(rubyOf(`移動する(${text})`)).toBe('koshien.move_to("3:5")');
        });

        test('every argument that takes a coordinate', () => {
            expect(
                rubyOf(
                    'マップ情報を取得する("1;2")',
                    'a = マップ情報("1;2")',
                    'b = 保存したマップ情報("1;2", マップ)',
                    'ダイナマイトを置く("1;2")',
                    '爆弾を置く("1;2")',
                    '経路 = 最短経路("1;2", "3;4", [])',
                    'c = 範囲内の地形・アイテム("1;2", 5, "a")',
                    'x = X座標("1;2")',
                    'y = Y座標("1;2")',
                ),
            ).not.toMatch(/1;2|3;4/);
        });

        test('a string that is not two numbers and the other arguments stay as they are', () => {
            expect(rubyOf('移動する("3")', 'メッセージを出す("3;5")')).toBe(
                'koshien.move_to("3")\nkoshien.set_message("3;5")',
            );
        });
    });

    describe('wrong arguments are told so they can be fixed', () => {
        test.each([
            ['移動する()', '「移動する」の引数の数が違います'],
            ['ターンを終了する(1)', '「ターンを終了する」の引数の数が違います'],
            ['経路 = 最短経路("0:0", "1:1")', '「最短経路」の引数の数が違います'],
            ['p = 座標(1)', '「座標」の引数の数が違います'],
            [
                '経路 = 最短経路("0:0", "1:1", ["2:2"])',
                '「最短経路」の 3 つ目（通らない座標）には、座標の配列の変数か [] を書いてください',
            ],
            [
                'v = 保存したマップ情報("1:2", "x")',
                '「保存したマップ情報」の 2 つ目には、「すべてのマップ情報()」を代入した変数を書いてください',
            ],
        ])('%s', (ja, message) => {
            expect(errorsOf(ja)).toEqual([`2: ${message}`]);
        });

        test('the names of 地形・アイテム are the Japanese of the menu of the block', () => {
            const menu = Object.entries(koshienTranslations.ja)
                .filter(([id]) => id.startsWith('koshien.objectsMenu.'))
                .map(([, name]) => name);
            expect(Object.keys(KOSHIEN_OBJECTS).sort()).toEqual(menu.sort());
        });

        test('地形・アイテム takes the name of the menu', () => {
            const [error] = errorsOf('a = 地形・アイテム("かべ")');
            expect(error).toMatch(/^2: 「地形・アイテム」には、"未探索のマス"・"空間"・"壁"・/);
            expect(error).toMatch(/"爆弾" のどれかを書いてください$/);
        });
    });
});
