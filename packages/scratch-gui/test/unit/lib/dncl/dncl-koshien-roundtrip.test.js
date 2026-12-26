// === Smalruby: This file is Smalruby-specific (the koshien blocks back to the Japanese mode, #2733) ===
/**
 * The Ruby of the blocks of the koshien extension is read back as the Japanese of the Japanese
 * mode, so a koshien AI made of blocks opens in the Japanese tab and comes back as the same
 * blocks: Japanese → blocks → Japanese gives the same Japanese.
 */
import VM from '@smalruby/scratch-vm';
import dedent from 'dedent';
import { rubyInScriptOrder } from '../../../../src/lib/dncl/dncl-script-order';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

beforeAll(() => loadPrism());

const OUTSIDE = '「ゲームに接続する」の外にある命令は日本語では書けません。「ゲームに接続する」の下に入れてください';
const PLACE = '「ゲームに接続する」は、プログラムの 1 行目に 1 回だけ書いてください';
const NO_LIST = '結果を入れるリストが選ばれていません。コードタブのブロックでリストを選んでください。';
const NO_MAP = 'マップ情報を読み込む変数が選ばれていません。コードタブのブロックで変数を選んでください。';

describe('Ruby → Japanese: the koshien commands (#2733)', () => {
    test.each([
        ['koshien.get_map_area("3:5")', 'マップ情報を取得する("3:5")'],
        ['@a = koshien.map("3:5")', 'a = マップ情報("3:5")'],
        ['@a = koshien.map_all', 'a = すべてのマップ情報()'],
        ['@b = koshien.map_from("3:5", @a)', 'b = 保存したマップ情報("3:5", a)'],
        ['koshien.move_to(@経路[1])', '移動する(経路[1])'],
        ['koshien.calc_route(result: @経路)', '経路 = ゴールまでの最短経路()'],
        [
            'koshien.calc_route(result: @経路, src: koshien.player, dst: koshien.goal, except_cells: @避ける)',
            '経路 = 最短経路(自分の座標(), ゴールの座標(), 避ける)',
        ],
        [
            'koshien.calc_route(result: @経路, src: "0:0", dst: "3:5", except_cells: nil)',
            '経路 = 最短経路("0:0", "3:5", [])',
        ],
        ['koshien.set_dynamite("3:5")', 'ダイナマイトを置く("3:5")'],
        ['koshien.set_bomb("3:5")', '爆弾を置く("3:5")'],
        [
            'koshien.locate_objects(result: @アイテムの一覧, sq_size: 5, cent: koshien.player, objects: "ab")',
            'アイテムの一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "ab")',
        ],
        ['@a = koshien.other_player', 'a = 相手の座標()'],
        ['@a = koshien.other_player == nil', 'a = 相手の座標() == 不定'],
        ['@a = koshien.enemy != nil', 'a = 妨害キャラクターの座標() != 不定'],
        ['@a = koshien.enemy', 'a = 妨害キャラクターの座標()'],
        ['koshien.turn_over', 'ターンを終了する()'],
        ['koshien.set_message("hello")', 'メッセージを出す("hello")'],
        ['@a = koshien.position(3, 5)', 'a = 座標(3, 5)'],
        ['@a = koshien.position_of_x(koshien.player)', 'a = X座標(自分の座標())'],
        ['@a = koshien.position_of_y(koshien.player)', 'a = Y座標(自分の座標())'],
        ['@a = koshien.object("wall")', 'a = 地形・アイテム("壁")'],
        ['@a = koshien.object("COIN")', 'a = 地形・アイテム("丁銀")'],
        ['@a = koshien.object("breakable wall")', 'a = 地形・アイテム("壊せる壁")'],
    ])('%s', (ruby, ja) => {
        const result = rubyToDncl(ruby);
        expect(result.errors).toEqual([]);
        expect(result.dncl).toBe(ja);
        expect(dnclToRuby(ja).ruby).toBe(ruby);
    });

    test('the connect HAT is the first line and the statements below it', () => {
        const ruby = dedent`
            koshien.when_connect_game(name: "player1") do
              koshien.move_to("3:5")
              koshien.turn_over
            end
        `;
        const ja = dedent`
            ゲームに接続する("player1")
            移動する("3:5")
            ターンを終了する()
        `;
        expect(rubyToDncl(ruby)).toEqual({ dncl: ja, errors: [] });
        expect(dnclToRuby(ja).ruby).toBe(ruby);
    });

    test('a function after the HAT stays after it, and its calls stay in the HAT', () => {
        const ruby = dedent`
            koshien.when_connect_game(name: "player1") do
              ステップ1()
            end

            def ステップ1()
              koshien.turn_over
            end
        `;
        const ja = dedent`
            ゲームに接続する("player1")
            ステップ1()

            関数 ステップ1():
                ターンを終了する()
        `;
        expect(rubyToDncl(ruby)).toEqual({ dncl: ja, errors: [] });
        expect(dnclToRuby(ja).ruby).toBe(ruby);
    });

    test('a comment after the HAT stays after it (#2751)', () => {
        const ruby = dedent`
            koshien.when_connect_game(name: "player1") do
              koshien.turn_over
            end
            # あとのコメント
        `;
        const ja = dedent`
            ゲームに接続する("player1")
            ターンを終了する()
            # あとのコメント
        `;
        expect(rubyToDncl(ruby)).toEqual({ dncl: ja, errors: [] });
        expect(dnclToRuby(ja).ruby).toBe(ruby);
    });

    test('the comment on the end of the HAT goes to the connect line, as the blocks write it (#2751)', () => {
        const ruby = dedent`
            koshien.when_connect_game(name: "player1") do
              koshien.turn_over
            end # おわり
        `;
        const ja = dedent`
            ゲームに接続する("player1") # おわり
            ターンを終了する()
        `;
        expect(rubyToDncl(ruby)).toEqual({ dncl: ja, errors: [] });
        expect(dnclToRuby(ja).ruby).toBe(dedent`
            koshien.when_connect_game(name: "player1") do # おわり
              koshien.turn_over
            end
        `);
    });

    test('a statement out of the HAT is an error, and the Ruby is not changed', () => {
        const ruby = dedent`
            @a = 1
            koshien.when_connect_game(name: "player1") do
              koshien.turn_over
            end
            koshien.turn_over
        `;
        expect(rubyToDncl(ruby).errors).toEqual([
            { line: 1, column: 1, id: 'koshienConnectGame', message: OUTSIDE },
            { line: 5, column: 1, id: 'koshienConnectGame', message: OUTSIDE },
        ]);
    });

    test('a second HAT is an error', () => {
        const ruby = dedent`
            koshien.when_connect_game(name: "a") do
              koshien.turn_over
            end
            koshien.when_connect_game(name: "b") do
              koshien.turn_over
            end
        `;
        expect(rubyToDncl(ruby).errors).toEqual([{ line: 4, column: 1, id: 'koshienConnectGame', message: PLACE }]);
    });

    test.each([
        // A coordinate of the menu of the target block (not written by the Japanese).
        ['@a = koshien.player_x', 'player_x'],
        // A value of the menu of the objects that is not one.
        ['@a = koshien.object("foo")', 'object'],
        // A command that puts its result into a list, in an expression.
        ['@a = koshien.calc_route(result: @経路)', 'calc_route'],
    ])('%s has no Japanese', (ruby, name) => {
        const { errors } = rubyToDncl(ruby);
        expect(errors.map((e) => e.name)).toContain(name);
    });

    // Issue #5025: the Japanese has these commands, so the list that is not chosen is the only reason.
    test.each([
        ['koshien.calc_route(result: nil)', [28]],
        ['koshien.calc_route(result: nil, src: "0:0", dst: "3:5", except_cells: nil)', [28]],
        ['koshien.locate_objects(result: nil, sq_size: 5, cent: "0:0", objects: "ab")', [32]],
    ])('a list that is not chosen is told, not the command: %s', (ruby, columns) => {
        expect(rubyToDncl(ruby)).toEqual({
            dncl: ruby,
            errors: columns.map((column) => ({ line: 1, column, id: 'badArguments', message: NO_LIST })),
        });
    });

    test('another reason in the arguments is told with the list that is not chosen', () => {
        const ruby = 'koshien.calc_route(result: nil, src: $a, dst: "3:5", except_cells: nil)';
        expect(rubyToDncl(ruby).errors.map((e) => e.id)).toEqual(['badArguments', 'stageVariable']);
    });

    test('each command with no list in the HAT is told on its line', () => {
        const ruby = dedent`
            koshien.when_connect_game(name: "player1") do
              koshien.calc_route(result: nil)
              koshien.locate_objects(result: nil, sq_size: 5, cent: "0:0", objects: "ab")
            end
        `;
        expect(rubyToDncl(ruby).errors.map(({ line, message }) => [line, message])).toEqual([
            [2, NO_LIST],
            [3, NO_LIST],
        ]);
    });

    // Issue #5051: a value block, so the command itself must not be told in an expression either.
    test.each([
        ['koshien.map_from("0:0", nil)', 1, 25],
        ['@a = koshien.map_from("0:0", nil)', 1, 30],
        ['if koshien.map_from("0:0", nil) == koshien.object("wall")\n  koshien.turn_over\nend', 1, 28],
        ['koshien.move_to(koshien.map_from("0:0", nil))', 1, 41],
        ['koshien.when_connect_game(name: "a") do\n  @a = koshien.map_from(koshien.player, nil)\nend', 2, 41],
    ])('a map variable that is not chosen is told, not the command or nil: %s', (ruby, line, column) => {
        expect(rubyToDncl(ruby).errors).toEqual([{ line, column, id: 'badArguments', message: NO_MAP }]);
    });

    test('another reason in the arguments is told with the map variable that is not chosen', () => {
        const { errors } = rubyToDncl('@a = koshien.map_from($a, nil)');
        expect(errors.map((e) => e.id)).toEqual(['stageVariable', 'badArguments']);
    });

    test('a map variable of the stage is told as a variable of the stage', () => {
        const { errors } = rubyToDncl('@a = koshien.map_from("0:0", $地図)');
        expect(errors.map((e) => e.id)).toEqual(['stageVariable']);
    });

    test('map_from of another receiver is a command with no Japanese', () => {
        const { errors } = rubyToDncl('@a = foo.map_from("0:0", nil)');
        expect(errors.map((e) => e.name)).toContain('map_from');
        expect(errors.map((e) => e.message)).not.toContain(NO_MAP);
    });

    test('a list of the stage is told as a variable of the stage', () => {
        const { errors } = rubyToDncl('koshien.calc_route(result: $経路)');
        expect(errors.length).toBeGreaterThan(0);
        expect(errors.some((e) => /ステージの変数/.test(e.message))).toBe(true);
    });
});

const costume = {
    name: 'costume1',
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};
const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

describe('Japanese → blocks → Japanese with the koshien blocks (#2733)', () => {
    let vm;

    afterEach(() => {
        if (vm) {
            vm.runtime.quit();
            vm = null;
        }
    });

    /**
     * Make the blocks of the Japanese in a sprite with the koshien extension, and read the Ruby
     * of the blocks back as the Japanese tab does.
     * @param {string} japanese - The Japanese.
     * @returns {Promise<{dncl: string, errors: Array<object>}>} The Japanese of the blocks.
     */
    const throughBlocks = async (japanese) => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        await vm.extensionManager.loadExtensionURL('koshien');
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);

        const { ruby, errors } = dnclToRuby(japanese);
        expect(errors).toEqual([]);
        const converter = await targetCodeToBlocks(vm, sprite, ruby, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();

        const blocksRuby = RubyGenerator.targetToCode(sprite, { version: '2' });
        return rubyToDncl(rubyInScriptOrder(sprite, blocksRuby, '2'), sprite);
    };

    const expectSame = async (japanese) => {
        const back = await throughBlocks(japanese);
        expect(back.errors).toEqual([]);
        expect(back.dncl.replace(/\n+$/, '')).toBe(japanese);
    };

    test('the AI of the decision page', async () => {
        await expectSame(dedent`
            ゲームに接続する("player1")
            メッセージを出す("日本語で書いた AI")
            自分の座標() != ゴールの座標() の間繰り返す:
                マップ情報を取得する(自分の座標())
                アイテムの一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "ab")
                もし 要素数(アイテムの一覧) > 0 ならば:
                    経路 = 最短経路(自分の座標(), アイテムの一覧[0], [])
                そうでなければ:
                    経路 = ゴールまでの最短経路()
                移動する(経路[1])
                ターンを終了する()
        `);
    });

    test('an AI with the "forever" block (#4982)', async () => {
        await expectSame(dedent`
            ゲームに接続する("player1")
            1 == 1 の間繰り返す:
                マップ情報を取得する(自分の座標())
                経路 = ゴールまでの最短経路()
                移動する(経路[1])
                ターンを終了する()
        `);
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        const opcodes = Object.values(sprite.blocks._blocks).map((b) => b.opcode);
        expect(opcodes).toContain('control_forever');
        expect(opcodes).not.toContain('control_repeat_until');
    });

    test('the commands below an endless loop in the HAT are not lost (#4982)', async () => {
        await expectSame(dedent`
            ゲームに接続する("player1")
            1 == 1 の間繰り返す:
                ターンを終了する()
            メッセージを出す("おわり")
        `);
    });

    test('a position not seen yet is 不定 (nil), and stays so through the blocks (#3141)', async () => {
        await expectSame(dedent`
            ゲームに接続する("player1")
            相手 = 相手の座標()
            もし 相手 == 不定 ならば:
                マップ情報を取得する(自分の座標())
            もし 妨害キャラクターの座標() != 不定 ならば:
                メッセージを出す("妨害キャラクターは " + 妨害キャラクターの座標())
            ターンを終了する()
        `);
    });

    test('the HAT calls a function of its own, as the starter does', async () => {
        await expectSame(dedent`
            ゲームに接続する("スタートキット戦士")
            ステップ1()
            関数 ステップ1():
                避ける = []
                ダイナマイトを置く(座標(3, 5))
                経路 = 最短経路(自分の座標(), ゴールの座標(), 避ける)
                移動する(経路[1])
                もし 保存したマップ情報(自分の座標(), 地図) == 地形・アイテム("壁") ならば:
                    爆弾を置く(相手の座標())
                地図 = すべてのマップ情報()
                メッセージを出す(X座標(妨害キャラクターの座標()) + Y座標(マップ情報("1:1")))
                ターンを終了する()
        `);
    });
});
