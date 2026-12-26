/**
 * コース「スモウルビー甲子園にちょうせん（Ruby）」の答えを、変換器でブロックにして練習ゲームで最後まで動かす（#4724）。
 * 変換と練習ゲームを別々に確かめるだけでは、変換したブロックが練習ゲームで止まることに気づけない。
 */
import VM from '@smalruby/scratch-vm';
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import { courseLessons, findChallenge, findCourse, localizeCode } from '../../../../src/lib/lessons/courses';
import { attachGoalMonitor, emitRubyEditApplied } from '../../../../src/lib/lessons/goal-monitor';
import { generateProjectCode } from '../../../../src/lib/ruby-script-preview';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const TIMEOUT = 60000;
const PLAY_TIMEOUT = 30000;

const course = findCourse('koshien-ni-chousen-ruby');
const challenges = courseLessons(course)
    .flatMap((lesson) => lesson.challenges)
    .filter((c) => !c.readinessCheck);

const stageJson = {
    isStage: true,
    name: 'Stage',
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [
        {
            name: 'costume1',
            assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
            md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
            dataFormat: 'svg',
            rotationCenterX: 0,
            rotationCenterY: 0,
        },
    ],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: 0,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const connect = (body) => `koshien.when_connect_game(name: "player1") do\n${body}\nend\n`;

describe('the Ruby course of koshien, played in the practice game (#4724)', () => {
    let vm;

    beforeEach(async () => {
        vm = new VM();
        await vm.loadProject({ targets: [stageJson], monitors: [], extensions: [], meta: { semver: '3.0.0' } });
        await vm.extensionManager.loadExtensionURL('koshien');
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
        vm = null;
    });

    const writeRuby = async (code) => {
        const converter = await targetCodeToBlocks(vm, vm.runtime.getTargetForStage(), code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };

    const readRuby = () =>
        generateProjectCode(vm, {
            stage: { id: vm.runtime.getTargetForStage().id },
            sprites: {},
            version: '2',
            forSave: true,
        });

    // 本物の Ruby が止まる所で AI を止めたエラー。行動の上限などの記録（ゴールしたあとも動く loop do で出る）は数えない
    const errorsOf = (state) =>
        state.journal.filter((j) => j.kind === 'error' && /本番の Ruby/.test(j.text)).map((j) => j.text);

    /**
     * 緑の旗を押して、「できた！」・エラー・ゲームの終わりのどれかまで動かす。
     * @param {object} challenge - 練習の設定と判定を使うチャレンジ。
     * @returns {Promise<{done: boolean, errors: Array<string>}>} 「できた！」になったかと、練習ゲームのエラー。
     */
    const play = async (challenge) => {
        const { koshien } = setupForChallenge(course, challenge);
        vm.runtime.getKoshienMockConfig = () => ({ ...koshien, turnInterval: 0, seed: 1 });
        let done = false;
        const detach = attachGoalMonitor(vm, challenge.goal, () => {
            done = true;
        });
        emitRubyEditApplied(vm);
        vm.start();
        vm.greenFlag();
        const deadline = Date.now() + PLAY_TIMEOUT;
        let state = null;
        let last = false;
        while (!done && !last && Date.now() < deadline) {
            // ゲームが終わったあとも、判定は次の step なので、もう 1 回待つ
            last = Boolean(
                state && (errorsOf(state).length > 0 || state.finished || (state.game && state.game.over)),
            );
            await sleep(100);
            state = vm.runtime.koshienMockState;
        }
        detach();
        return { done, errors: state ? errorsOf(state) : [] };
    };

    test.each(challenges.map((c) => [c.id, c]))(
        'the answer of %s is done',
        async (id, challenge) => {
            await writeRuby(localizeCode(challenge.code, 'ja'));
            expect(await play(challenge)).toEqual({ done: true, errors: [] });
        },
        TIMEOUT,
    );

    // レッスン 2 は、ヒントのとおりに書いて ▶ で進める。▶（ruby-tab.jsx の handleExecuteLine）は、書いた Ruby をブロックにし、
    // カーソルの行のスクリプトを動かす
    describe('lesson 2, played with the run button as the hints say (#4727)', () => {
        const { challenge } = findChallenge('koshien-ruby-l2-by-hand');
        const ROUTE = ['4:2', '5:2', '6:2', '7:2', '8:2', '8:3', '8:4', '8:5', '8:6', '8:7', '8:8', '8:9'];
        // ヒントの Ruby。接続のプログラムのほかは、1 行だけのページと、1 ターン分を並べたページ
        const [oneLine, oneTurn] = challenge.steps
            .map((s) => s.ruby)
            .filter((ruby) => ruby && ruby !== challenge.setup.code);

        // 接続のプログラムのあとに空の行を 1 つはさんだ、命令の 1 行目
        const COMMAND_LINE = challenge.setup.code.split('\n').length + 1;

        const pressRun = async (commands, line = COMMAND_LINE) => {
            const target = vm.runtime.getTargetForStage();
            const code = `${challenge.setup.code}\n${commands}`;
            const converter = await targetCodeToBlocks(vm, target, code, null, { version: '2' });
            expect(converter.errors).toEqual([]);
            await converter.apply();
            const topBlockId = target.blocks.getTopLevelScript(converter.getBlockIdForLine(line));
            const ran = [];
            for (let id = topBlockId; id; id = target.blocks.getNextBlock(id)) {
                ran.push(target.blocks.getBlock(id).opcode);
            }
            emitRubyEditApplied(vm);
            vm.runtime.toggleScript(topBlockId, { target, stackClick: true });
            const deadline = Date.now() + PLAY_TIMEOUT;
            while (vm.runtime.threads.some((t) => t.topBlock === topBlockId) && Date.now() < deadline)
                await sleep(20);
            return ran;
        };

        test(
            'one command at a time for a turn, then the 3 lines of a turn, reaches the goal in 12 turns',
            async () => {
                const { koshien } = setupForChallenge(course, challenge);
                vm.runtime.getKoshienMockConfig = () => ({ ...koshien, turnInterval: 0, seed: 1 });
                let done = false;
                const detach = attachGoalMonitor(vm, challenge.goal, () => {
                    done = true;
                });
                vm.start();

                // ヒント 2 のとおり、接続も緑の旗ではなく、接続のプログラムの行で ▶ を押す
                expect(await pressRun('', 1)).toEqual(['koshien_connectGame']);

                expect(await pressRun(oneLine)).toEqual(['koshien_getMapArea']);
                expect(await pressRun(`koshien.move_to("${ROUTE[0]}")\n`)).toEqual(['koshien_moveTo']);
                expect(await pressRun('koshien.turn_over\n')).toEqual(['koshien_turnOver']);

                // 並べた 3 行は、どの行で ▶ を押しても全部動く。ヒントの座標は 2 ターン目のもの
                expect(oneTurn).toContain(`"${ROUTE[1]}"`);
                for (const [i, position] of ROUTE.slice(1).entries()) {
                    expect(done).toBe(false);
                    expect(await pressRun(oneTurn.replace(ROUTE[1], position), COMMAND_LINE + (i % 3))).toEqual([
                        'koshien_getMapArea',
                        'koshien_moveTo',
                        'koshien_turnOver',
                    ]);
                }
                await sleep(300);
                detach();
                const { journal } = vm.runtime.koshienMockState;
                expect(journal.filter((j) => j.kind === 'error').map((j) => j.text)).toEqual([]);
                expect(done).toBe(true);
            },
            TIMEOUT,
        );
    });

    // 答えと違う書き方でも、本物の Ruby で動くものは止めない
    const RIGHT = 'koshien.move_to("#{koshien.player_x + 1}:#{koshien.player_y}")\nkoshien.turn_over';
    const DOWN = 'koshien.move_to("#{koshien.player_x}:#{koshien.player_y + 1}")\nkoshien.turn_over';
    test.each([
        ['goal[0].to_i', 'koshien.goal[0].to_i', 'koshien.goal[2].to_i'],
        ['position_of_x', 'koshien.position_of_x(koshien.goal)', 'koshien.position_of_y(koshien.goal)'],
    ])(
        'interpolation with %s reaches the goal',
        async (name, x, y) => {
            const { challenge } = findChallenge('koshien-ruby-l3-join');
            await writeRuby(
                connect(
                    `until koshien.player_x == ${x}\n${RIGHT}\nend\nuntil koshien.player_y == ${y}\n${DOWN}\nend\n` +
                        `koshien.set_message("#{${x}}:#{${y}}")`,
                ),
            );
            expect(await play(challenge)).toEqual({ done: true, errors: [] });
        },
        TIMEOUT,
    );

    test(
        'interpolation keeps its Ruby and is not stopped after the project is saved and opened again',
        async () => {
            const { challenge } = findChallenge('koshien-ruby-l3-split');
            await writeRuby(challenge.code);
            const ruby = readRuby();
            expect(ruby).toContain('koshien.move_to("#{koshien.player_x + 1}:#{koshien.player_y}")');

            await vm.loadProject(vm.toJSON());
            expect(readRuby()).toBe(ruby);
            expect(await play(challenge)).toEqual({ done: true, errors: [] });
        },
        TIMEOUT,
    );

    test.each([
        ['a number + text', 'koshien.set_message(koshien.player_x + ":")'],
        ['text + a number', 'koshien.set_message("x:" + koshien.player_x)'],
        ['a number + text in #{ }', 'koshien.set_message("#{koshien.player_x + ":"}2")'],
    ])(
        'joining %s with + still stops the AI',
        async (name, line) => {
            const { challenge } = findChallenge('koshien-ruby-l3-join');
            await writeRuby(connect(`${line}\nkoshien.turn_over`));
            const { done, errors } = await play(challenge);
            expect(done).toBe(false);
            expect(errors).toEqual([expect.stringContaining('TypeError')]);
        },
        TIMEOUT,
    );

    test('a number written in the code + text is still an error of the Ruby tab', async () => {
        const stage = vm.runtime.getTargetForStage();
        const code = connect('koshien.set_message(1 + ":")');
        const converter = await targetCodeToBlocks(vm, stage, code, null, { version: '2' });
        expect(converter.errors).toHaveLength(1);
    });
});
