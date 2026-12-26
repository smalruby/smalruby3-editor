// === Smalruby: This file is Smalruby-specific (a koshien AI written in the Japanese mode, #2732) ===
/**
 * A koshien AI written in the Japanese mode becomes Ruby, the blocks of the koshien extension and
 * the Ruby of "AI を保存", and the blocks reach the goal in the practice game.
 */
import VM from '@smalruby/scratch-vm';
import fs from 'fs';
import path from 'path';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { generateProjectCode } from '../../../../src/lib/ruby-script-preview';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Each turn: look around, go to the nearest item if there is one, or else to the goal (the
// example of the decision page of #2716).
const JAPANESE = [
    'ゲームに接続する("player1")',
    'メッセージを出す("日本語で書いた AI")',
    '自分の座標() ≠ ゴールの座標() の間繰り返す:',
    '｜  マップ情報を取得する(自分の座標())',
    '｜  アイテムの一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "ab")',
    '｜  もし 要素数(アイテムの一覧) > 0 ならば:',
    '｜  ｜  経路 = 最短経路(自分の座標(), アイテムの一覧[0], [])',
    '｜  そうでなければ:',
    '｜  ⎿  経路 = ゴールまでの最短経路()',
    '｜  移動する(経路[1])',
    '⎿  ターンを終了する()',
].join('\n');

// The example AIs of the docs (#2735): each is a ```text block after a marker
// `<!-- koshien-example: name -->`, so the docs show programs that reach the goal.
const DOCS = path.resolve(__dirname, '../../../../../../docs/dncl/koshien.md');
const EXAMPLE_RE = /<!-- koshien-example: ([\w-]+) -->\s*```text\n([\s\S]*?)\n```/g;
const docsExamples = () => [...fs.readFileSync(DOCS, 'utf8').matchAll(EXAMPLE_RE)].map((m) => [m[1], m[2]]);

describe('a koshien AI written in the Japanese mode (#2732)', () => {
    let vm;

    afterEach(() => {
        if (vm) {
            vm.stopAll();
            vm.runtime.quit();
            vm = null;
        }
    });

    /**
     * A project with the koshien extension and the blocks of the Japanese in the sprite.
     * @param {string} [japanese] - The Japanese program.
     * @returns {Promise<{sprite: object, stage: object}>} The targets.
     */
    const loadJapanese = async (japanese = JAPANESE) => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        await vm.extensionManager.loadExtensionURL('koshien');
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        const stage = vm.runtime.getTargetForStage();
        vm.setEditingTarget(sprite.id);

        const { ruby, errors } = dnclToRuby(japanese);
        expect(errors).toEqual([]);
        const converter = await targetCodeToBlocks(vm, sprite, ruby, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        return { sprite, stage };
    };

    test('it becomes the blocks of the koshien extension and the Ruby of "AI を保存"', async () => {
        const { sprite, stage } = await loadJapanese();
        const opcodes = new Set(Object.values(sprite.blocks._blocks).map((b) => b.opcode));
        [
            'koshien_connectGame',
            'koshien_setMessage',
            'koshien_getMapArea',
            'koshien_locateObjects',
            'koshien_calcRoute',
            'koshien_calcGoalRoute',
            'koshien_moveTo',
            'koshien_turnOver',
            'koshien_targetCoordinate',
        ].forEach((opcode) => expect(opcodes).toContain(opcode));
        // The lists are lists of the sprite (R3).
        const lists = Object.values(sprite.variables).filter((v) => v.type === 'list');
        expect(lists.map((v) => v.name).sort()).toEqual(['アイテムの一覧', '経路']);

        const saved = generateProjectCode(vm, {
            stage: { id: stage.id },
            sprites: { [sprite.id]: { order: 0 } },
            version: '2',
            forSave: true,
        });
        expect(saved).toMatch(/koshien\.when_connect_game\(name: "player1"\) do/);
        expect(saved).toMatch(/koshien\.calc_route\(result: @経路, src: koshien\.player, dst: @アイテムの一覧\[0\]/);
        expect(saved).toMatch(/koshien\.calc_route\(result: @経路\)/);
    });

    /**
     * Play the practice game on a map until the game is over.
     * @param {string} mapId - The map.
     * @returns {Promise<object>} The state of the practice game.
     */
    const play = async (mapId) => {
        vm.runtime.getKoshienMockConfig = () => ({ mapId, side: 1, rival: 'stop', turnInterval: 0, seed: 1 });
        vm.start();
        vm.greenFlag();
        const deadline = Date.now() + 30000;
        while (Date.now() < deadline) {
            await sleep(100);
            const s = vm.runtime.koshienMockState;
            if (s && (s.finished || (s.game && s.game.over))) break;
        }
        return vm.runtime.koshienMockState;
    };

    const expectGoal = (state) => {
        expect(state.finished).toBe(true);
        expect(state.journal.filter((j) => j.kind === 'error')).toEqual([]);
        // The VM has no language setting here, so the journal is in English (#4209).
        expect(state.journal.some((j) => /Reached the goal!/.test(j.text))).toBe(true);
    };

    test.each(['meadow', 'canal', 'vault', 'maze'])(
        'it reaches the goal in the practice game on %s',
        async (mapId) => {
            await loadJapanese();
            expectGoal(await play(mapId));
        },
        60000,
    );

    test('an AI with the "forever" block reaches the goal too (#4982)', async () => {
        const { sprite } = await loadJapanese(
            [
                'ゲームに接続する("player1")',
                '1 == 1 の間繰り返す:',
                '    もし 自分の座標() != ゴールの座標() ならば:',
                '        マップ情報を取得する(自分の座標())',
                '        経路 = ゴールまでの最短経路()',
                '        移動する(経路[1])',
                '    ターンを終了する()',
            ].join('\n'),
        );
        expect(Object.values(sprite.blocks._blocks).map((b) => b.opcode)).toContain('control_forever');
        expectGoal(await play('meadow'));
    }, 60000);

    test('a position not seen yet is 不定 in the practice game, as nil is in the real game (#3141)', async () => {
        await loadJapanese(
            [
                'ゲームに接続する("player1")',
                'もし 相手の座標() == 不定 ならば:',
                '⎿  メッセージを出す("まだ見ていない")',
                'もし 相手の座標() != 不定 ならば:',
                '⎿  メッセージを出す("見た")',
                'もし 自分の座標() == 不定 ならば:',
                '⎿  メッセージを出す("自分が不定")',
                '自分の座標() != ゴールの座標() の間繰り返す:',
                '｜  マップ情報を取得する(自分の座標())',
                '｜  経路 = ゴールまでの最短経路()',
                '｜  移動する(経路[1])',
                '⎿  ターンを終了する()',
            ].join('\n'),
        );
        const state = await play('meadow');
        expectGoal(state);
        const messages = state.journal.filter((j) => /^Message /.test(j.text)).map((j) => j.text);
        expect(messages).toEqual(['Message "まだ見ていない"']);
    }, 60000);

    test('the docs have the example AIs (#2735)', () => {
        expect(docsExamples().map(([name]) => name)).toEqual(['goal', 'items', 'functions', 'avoid']);
    });

    describe.each(docsExamples())('the example AI "%s" of the docs (#2735)', (name, japanese) => {
        test.each(['meadow', 'canal', 'vault', 'maze'])(
            'it reaches the goal in the practice game on %s',
            async (mapId) => {
                await loadJapanese(japanese);
                expectGoal(await play(mapId));
            },
            60000,
        );
    });
});
