// === Smalruby: This file is Smalruby-specific (PROTOTYPE: koshien AI in the Japanese mode, #2717) ===
/**
 * Spike: Japanese → Ruby → koshien blocks → game-server Ruby ("AIを保存"), and
 * the blocks run in the built-in practice game until it ends.
 */
import VM from '@smalruby/scratch-vm';
import { koshienJaToRuby } from '../../../../src/lib/dncl/koshien-ja-notation-prototype';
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

const JAPANESE = process.env.KOSHIEN_JA_SOURCE
    ? require('fs').readFileSync(process.env.KOSHIEN_JA_SOURCE, 'utf8')
    : [
          'ゲームに接続する("player1")',
          't を 1 から 50 まで 1 ずつ増やしながら繰り返す:',
          '    まわりを調べる(自分の座標())',
          '    ゴールまでの最短経路(経路)',
          '    移動する(経路[1])',
          '    ターンを終了する()',
      ].join('\n');

const log = (title, text) => process.stdout.write(`\n===== ${title} =====\n${text}\n`);

describe('PROTOTYPE: koshien AI written in the Japanese mode (#2717)', () => {
    let vm;

    afterEach(() => {
        if (vm) {
            vm.stopAll();
            vm.runtime.quit();
        }
    });

    const maps = (process.env.KOSHIEN_MAPS || 'meadow,canal,vault,maze').split(',');

    test.each(maps)(
        'the AI reaches the goal on %s',
        async (mapId) => {
            const made = koshienJaToRuby(JAPANESE);
            const { flatRuby, errors } = made;
            // Experiment: the list as a sprite variable (`@経路`) instead of a global list.
            const ruby = process.env.KOSHIEN_SPRITE_LIST ? made.ruby.replace(/\$経路/g, '@経路') : made.ruby;
            expect(errors).toEqual([]);
            log('Japanese', JAPANESE);
            log('ja → Ruby (ja-notation)', flatRuby);
            log('Ruby (wrapped in the connect HAT, v2)', ruby);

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

            const converter = await targetCodeToBlocks(vm, sprite, ruby, null, { version: '2' });
            expect(converter.errors).toEqual([]);
            await converter.apply();

            const opcodes = Object.values(sprite.blocks._blocks).map((b) => b.opcode);
            log('opcodes', [...new Set(opcodes)].join(', '));
            log(
                'lists',
                JSON.stringify({
                    stage: Object.values(stage.variables).map((v) => `${v.type}:${v.name}`),
                    sprite: Object.values(sprite.variables).map((v) => `${v.type}:${v.name}`),
                }),
            );

            log(
                'comments',
                JSON.stringify(
                    Object.values(sprite.comments).map((c) => ({ blockId: c.blockId, text: c.text })),
                    null,
                    1,
                ),
            );
            const saved = generateProjectCode(vm, {
                stage: { id: stage.id },
                sprites: { [sprite.id]: { order: 0 } },
                version: '2',
                forSave: true,
            });
            log('game-server Ruby (generateProjectCode, forSave)', saved);
            expect(saved).toMatch(/koshien\.when_connect_game\(name: "player1"\) do/);

            vm.runtime.getKoshienMockConfig = () => ({ mapId, side: 1, rival: 'stop', turnInterval: 0, seed: 1 });
            vm.start();
            vm.greenFlag();
            const deadline = Date.now() + 30000;
            while (Date.now() < deadline) {
                await sleep(100);
                const s = vm.runtime.koshienMockState;
                if (s && s.finished) break;
                if (s && s.game && s.game.over) break;
            }
            const state = vm.runtime.koshienMockState;
            const game = state.game;
            // After the game is over the loop goes on (as `loop do` of the sample AI
            // does), and the mock refuses those actions: only errors before the end count.
            const endAt = state.journal.findIndex((j) => /ゴールしました|ゲーム終了/.test(j.text));
            const errorsInJournal = state.journal
                .slice(0, endAt < 0 ? undefined : endAt)
                .filter((j) => j.kind === 'error');
            log(
                `result on ${mapId}`,
                JSON.stringify(
                    {
                        finished: state.finished,
                        turn: game.turn,
                        over: game.over,
                        pawns: game.pawns.map((p) => ({
                            side: p.side,
                            isUser: p.isUser,
                            x: p.x,
                            y: p.y,
                            score: p.score,
                            status: p.status,
                        })),
                        end: state.journal[endAt],
                        errors: errorsInJournal.slice(0, 5),
                        lastJournal: state.journal.slice(-4),
                    },
                    null,
                    1,
                ),
            );
            expect(state.finished).toBe(true);
            expect(errorsInJournal).toEqual([]);
        },
        60000,
    );
});

describe('PROTOTYPE: the koshien AI back to Japanese (#2717)', () => {
    test('what rubyToDncl does with the v2 koshien AI today', async () => {
        const { loadPrism } = require('../../../../src/lib/prism-parser');
        const { rubyToDncl } = require('../../../../src/lib/dncl/ruby-to-dncl');
        await loadPrism();
        const result = rubyToDncl(koshienJaToRuby(JAPANESE).ruby);
        log('Ruby → Japanese (rubyToDncl, today)', JSON.stringify(result, null, 1));
    });
});
