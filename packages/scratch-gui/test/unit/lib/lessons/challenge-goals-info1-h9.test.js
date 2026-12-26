/**
 * 高校の情報Ⅰのコース H9「甲子園の AI をつくろう」（#3688）の goal を、本物の VM と練習ゲームで確かめる。
 * info1-h9-course.test.js は練習ゲームの状態を手で作って goal を見る。ここでは答えのプログラム（Ruby）を
 * 甲子園の拡張機能を読み込んだ作品に入れ、チャレンジの練習設定（マップ・自分の側・相手 AI）で緑の旗を押して
 * ゲームの終わりまで動かし、本物の見張り（attachGoalMonitor）が「できた」にするか
 * （始めのプログラムでは「できた」にしないか）を見る。相手は止まる AI なので、結果は毎回同じ。
 */
import VM from '@smalruby/scratch-vm';
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import { findChallenge, findCourse } from '../../../../src/lib/lessons/courses';
import { attachGoalMonitor } from '../../../../src/lib/lessons/goal-monitor';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { costume, insert, quitVm, sleep } from '../../../helpers/lesson-goal-run';

const COURSE = findCourse('info1-h9-koshien-ai');
const ID = (name) => `info1-h9-l1-${name}`;
const NAMES = ['goal', 'items', 'avoid', 'function'];

const target = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume(isStage ? 'backdrop1' : 'costume1')],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

// code を入れた作品で、チャレンジの練習設定のゲームを終わりまで動かし、「できた」になったか
const satisfiedAfterGame = async (id, code) => {
    const { challenge } = findChallenge(id);
    const setup = setupForChallenge(COURSE, challenge);
    const vm = new VM();
    try {
        await vm.loadProject({
            targets: [target(true, 'Stage'), target(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        for (const extensionId of setup.extensions) {
            await vm.extensionManager.loadExtensionURL(extensionId);
        }
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        await insert(vm, sprite, code);
        // 練習設定はチャレンジのもの。ターンの間は待たない
        vm.runtime.getKoshienMockConfig = () => ({ ...setup.koshien, turnInterval: 0 });
        let satisfied = false;
        attachGoalMonitor(vm, challenge.goal, () => {
            satisfied = true;
        });
        vm.start();
        vm.greenFlag();
        const deadline = Date.now() + 30000;
        while (Date.now() < deadline) {
            await sleep(100);
            const state = vm.runtime.koshienMockState;
            if (state && state.game && state.game.over) break;
        }
        await sleep(300);
        return satisfied;
    } finally {
        quitVm(vm);
    }
};

beforeAll(() => loadPrism());

describe('H9 goals on the real VM and the practice game (#3688)', () => {
    test.each(NAMES)(
        '%s: the answer program satisfies the goal',
        async (name) => {
            expect(await satisfiedAfterGame(ID(name), findChallenge(ID(name)).challenge.code)).toBe(true);
        },
        40000,
    );

    test.each(NAMES)(
        '%s: the program at the start does not satisfy the goal',
        async (name) => {
            expect(await satisfiedAfterGame(ID(name), findChallenge(ID(name)).challenge.setup.code)).toBe(false);
        },
        40000,
    );
});
