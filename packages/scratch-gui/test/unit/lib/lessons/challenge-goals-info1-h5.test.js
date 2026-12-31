/**
 * 高校の情報Ⅰのコース H5「乱数でシミュレーションしよう」（#3684）の goal を、本物の VM で確かめる。
 * info1-h5-course.test.js は実行の記録を手で作って goal を見る。ここでは答えのプログラム（Ruby）を新しい作品に入れ、
 * 日本語タブの ▶ と同じくハットの無いプログラムを押して動かし、本物の見張り（attachGoalMonitor）が
 * 「できた」にするか（もとのプログラム・よくあるまちがいでは「できた」にしないか）を見る。
 * 乱数の結果は毎回変わるので、通らないことを見るものは何回か押す。
 * 共通の部品は test/helpers/lesson-goal-run.js。
 */
import { findChallenge } from '../../../../src/lib/lessons/courses';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const ID = (name) => `info1-h5-l1-${name}`;
const NAMES = ['dice', 'count', 'queue', 'compare'];

// code を入れた作品で、ハットの無いプログラムを times 回押して動かし、「できた」になったか
const satisfiedAfterRuns = async (id, code, times) => {
    const run = await prepareRun(id, 'ja', code);
    const { vm, cat } = run.ctx;
    try {
        const [top] = cat.blocks.getScripts();
        for (let i = 0; i < times && !run.isSatisfied(); i += 1) {
            vm.runtime.toggleScript(top, { target: cat, stackClick: true });
            await until(() => vm.runtime.threads.length === 0, 5000);
            await sleep(30);
        }
        await sleep(50);
        return run.isSatisfied();
    } finally {
        quitVm(vm);
    }
};

beforeAll(() => loadPrism());

describe('H5 goals on the real VM (#3684)', () => {
    test.each(NAMES)(
        '%s: the answer program satisfies the goal',
        async (name) => {
            expect(await satisfiedAfterRuns(ID(name), findChallenge(ID(name)).challenge.code, 1)).toBe(true);
        },
        20000,
    );

    test.each(NAMES)(
        '%s: the program at the start does not satisfy the goal',
        async (name) => {
            expect(await satisfiedAfterRuns(ID(name), findChallenge(ID(name)).challenge.setup.code, 3)).toBe(false);
        },
        20000,
    );

    // debug1 のまちがい: 乱数(6 + 1) は 0〜6。+ が動いて 1〜6 を表示することもあるが、乱数の範囲が 0〜5 でない
    test('dice: 乱数(6 + 1) does not satisfy the goal', async () => {
        expect(await satisfiedAfterRuns(ID('dice'), 'console.puts(rand(6 + 1))\n', 10)).toBe(false);
    }, 20000);
});
