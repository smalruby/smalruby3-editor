/**
 * 高校の情報Ⅰのコース H8「AI の認識を使ってみよう」（#3687）のレッスン 1（TM2Scratch で見分けさせて記録する）の goal を、
 * 本物の VM と本物の見張り（attachGoalMonitor）で確かめる。カメラと Teachable Machine のモデルは使わず、見分けた結果を返す
 * ブロックの関数を差しかえる。旗を押し、聞かれるたびに答えて、リストに記録させる。
 */
import { findChallenge, localizeCode } from '../../../../src/lib/lessons/courses';
import { LOCALES, WAIT_FOR_GOAL_MS, prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const RECORD = 'info1-h8-l1-record';
const HANDS = 'info1-h8-l1-hands';

// label は AI が見分けたもの（'' なら何も見分けていない）。拡張機能は見分けた結果を 1 秒で消して見分け直すので、
// そのあいだに読むと「画像ラベル」は空になる。いちばん悪いときとして、「画像を分類する」で見分けた結果を 1 回だけ返す
const stubClassifier = (vm, label) => {
    let result = '';
    vm.runtime._primitives.tm2scratch_setImageClassificationModelURL = () => {};
    vm.runtime._primitives.tm2scratch_classifyVideoImageBlock = () => {
        result = label;
    };
    vm.runtime._primitives.tm2scratch_getImageLabel = () => {
        const now = result;
        result = '';
        return now;
    };
    vm.runtime.targets.forEach((target) => target.blocks.resetCache());
};

const listOf = (vm, name) =>
    vm.runtime.targets.flatMap((t) => Object.values(t.variables)).find((v) => v.type === 'list' && v.name === name)
        .value;

describe('H8 lesson 1 goals on the real VM (#3687)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    // answers に順に答えて、終わりまで動かす
    const play = async (id, { locale = 'ja', label = 'グー', answers, code = null }) => {
        const run = await prepareRun(id, locale, code);
        vm = run.vm;
        stubClassifier(vm, label);
        vm.greenFlag();
        for (const text of answers) await run.ctx.answer(text);
        await sleep(100);
        return run;
    };
    const six = Array(6).fill('グー');
    const sixWithHands = Array(6).fill(['右', 'グー']).flat();

    test.each(LOCALES)(
        '1-1 record (%s): the answer program records 6 times and satisfies the goal',
        async (locale) => {
            const run = await play(RECORD, { locale, answers: six });
            expect(await until(run.isSatisfied, WAIT_FOR_GOAL_MS)).toBe(true);
            if (locale === 'ja') {
                expect(listOf(vm, '正解')).toEqual(six);
                expect(listOf(vm, 'AIの答え')).toEqual(six);
            }
        },
        20000,
    );

    test.each(LOCALES)(
        '1-2 hands (%s): the answer program also records which hand and satisfies the goal',
        async (locale) => {
            const run = await play(HANDS, { locale, answers: sixWithHands });
            expect(await until(run.isSatisfied, WAIT_FOR_GOAL_MS)).toBe(true);
            if (locale === 'ja') {
                expect(listOf(vm, '手')).toEqual(Array(6).fill('右'));
                expect(listOf(vm, '正解')).toEqual(six);
                expect(listOf(vm, 'AIの答え')).toEqual(six);
            }
        },
        20000,
    );

    test('1-1: not satisfied when the AI recognized nothing (the camera or the model does not work)', async () => {
        const run = await play(RECORD, { label: '', answers: six });
        await sleep(300);
        expect(run.isSatisfied()).toBe(false);
    }, 20000);

    test('1-1: not satisfied before all 6 are recorded', async () => {
        const run = await play(RECORD, { answers: six.slice(1) });
        await sleep(300);
        expect(run.isSatisfied()).toBe(false);
    }, 20000);

    test('1-2: the starting program (without the hand) does not satisfy the goal', async () => {
        const code = localizeCode(findChallenge(HANDS).challenge.setup.code, 'ja');
        const run = await play(HANDS, { answers: six, code });
        await sleep(300);
        expect(run.isSatisfied()).toBe(false);
    }, 20000);
});
