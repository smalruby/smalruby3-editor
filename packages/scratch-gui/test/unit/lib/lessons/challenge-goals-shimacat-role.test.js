/**
 * ペアでシマネコの役を選んだときの答え（名前を入れかえた形・#2061）でも、goal（「できた」）を満たすことを、
 * 本物の VM で動かして確かめる。
 *
 * 時間のかかるテストを、いくつかのファイル（challenge-goals-*.test.js）に分けて並べて走らせている。
 * 共通の部品は test/helpers/lesson-goal-run.js と lesson-goal-operations.js。
 */
import { findChallenge } from '../../../../src/lib/lessons/courses';
import { ROLES } from '../../../../src/lib/lessons/role-swap';
import { OPERATIONS } from '../../../helpers/lesson-goal-operations';
import { LOCALES, WAIT_FOR_GOAL_MS, prepareRun, quitVm, until } from '../../../helpers/lesson-goal-run';

// ペアでシマネコの役を選んだときの答え（名前を入れかえた形・#2061）でも、判定は変えずに「できた」になる
// （判定は両方の役の名前を通す・先生の判断 p4）
describe('the answer of the Shimacat role (names swapped) also satisfies the goal (#2061)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    const cases = [];
    Object.keys(OPERATIONS)
        .filter((id) => findChallenge(id).challenge.roles)
        .forEach((id) => LOCALES.forEach((locale) => cases.push([id, locale])));

    test('every challenge with roles is checked', () => {
        expect(cases.length).toBe(9 * LOCALES.length);
    });

    test.each(cases)(
        '%s (%s, Shimacat role)',
        async (id, locale) => {
            const run = await prepareRun(id, locale, null, { role: ROLES.SHIMACAT });
            vm = run.vm;
            await OPERATIONS[id](run.ctx);
            expect(await until(run.isSatisfied, WAIT_FOR_GOAL_MS)).toBe(true);
        },
        20000,
    );
});
