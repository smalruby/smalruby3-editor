/**
 * 「まちがいをなおそう」のチャレンジ（#3704）。まちがいの入ったプログラム（setup.code）から始め、
 * 予想 → 実行 → 照らし合わせ → 直す をする（小学校から高校まで通す柱の入口）。
 * 「きょうからプログラマー」のレッスン 1 と「リズムをつくろう」に 1 つずつ、発展（☆）で置く。
 */
import { findChallenge, localizeCode, validateQuiz } from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import { HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import { OPERATIONS, rhythmFlag } from '../../../helpers/lesson-goal-operations';
import { WAIT_FOR_GOAL_MS, prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const FIX_IDS = ['blocks-l1-fix-arrow', 'rhythm-l1-fix'];
const challenge = (id) => findChallenge(id).challenge;

const record = (facts, trigger, ops) => {
    const run = startRun(facts, { trigger, targetId: 'cat' });
    ops.forEach(([opcode, args]) => recordExecution(facts, run, opcode, args));
};
const satisfied = (id, runs) => {
    const facts = createFacts();
    runs.forEach(([trigger, ops]) => record(facts, trigger, ops));
    return evaluateGoal(challenge(id).goal, facts, {}).satisfied;
};
const key = (k) => ({ hat: 'event_whenkeypressed', fields: { KEY_OPTION: k } });
const FLAG = { hat: 'event_whenflagclicked' };
const changeY = (dy) => ['motion_changeyby', { DY: dy }];
const drum = (beats) => ['music_playDrumForBeats', { DRUM: '1', BEATS: beats }];
const rest = () => ['music_restForBeats', { BEATS: 1 }];
const repeat = (n) => ['control_repeat', { TIMES: n }];
const measures = (n) => Array.from({ length: n }, () => [drum(1), drum(1), drum(1), rest()]).flat();

describe('the challenges "まちがいをなおそう" (#3704)', () => {
    test('are advanced at the end of the lesson, so the published numbers stay: kyou-kara-programmer lesson 1 and the rhythm course', () => {
        const arrow = findChallenge('blocks-l1-fix-arrow');
        expect(arrow.course.id).toBe('kyou-kara-programmer');
        expect(arrow.lesson.id).toBe('blocks-l1');
        expect(arrow.lesson.challenges.map((c) => c.id)).toEqual([
            'blocks-l1-key-sound',
            'blocks-l1-arrow-move',
            'blocks-l1-click-say',
            'blocks-l1-repeat',
            'blocks-l1-fix-arrow',
        ]);
        const rhythm = findChallenge('rhythm-l1-fix');
        expect(rhythm.course.id).toBe('rizumu-wo-tsukurou');
        expect(rhythm.lesson.challenges.map((c) => c.id)).toEqual([
            'rhythm-l1-beat',
            'rhythm-l1-repeat',
            'rhythm-l1-ending',
            'rhythm-l1-together',
            'rhythm-l1-melody',
            'rhythm-l1-fix',
        ]);
        FIX_IDS.forEach((id) => expect(challenge(id).advanced).toBe(true));
        // 必須の数は変わらない（レッスンの ✓・コースの「n / m」は今までどおり）
        expect(arrow.lesson.checkCount).toBe(4);
        expect(rhythm.lesson.checkCount).toBe(3);
    });

    test('start from a program with a bug, and the answer is a different program', () => {
        FIX_IDS.forEach((id) => {
            const c = challenge(id);
            expect(typeof c.setup.code).toBe('string');
            expect(c.code).not.toBe(c.setup.code);
            expect(validateGoal(c.goal)).toEqual([]);
            expect(validateQuiz(c.quiz)).toEqual([]);
            expect(c.debug).toHaveLength(2);
        });
        expect(challenge('rhythm-l1-fix').setup.extensions).toEqual(['music']);
    });

    test('the first hint asks to predict and run, then to fix, and the last one to try it again', () => {
        FIX_IDS.forEach((id) => {
            const { steps } = challenge(id);
            expect(steps[0].target).toBe(HINT_TARGETS.CODE_AREA);
            expect(steps[0].spotlight).toBe(true);
            expect(ja[steps[0].title.id]).toMatch(/予想/);
            expect(ja[steps[1].title.id]).toMatch(/なおそう/);
            expect([HINT_TARGETS.KEYBOARD, HINT_TARGETS.GREEN_FLAG]).toContain(steps[steps.length - 1].target);
        });
    });

    test('the quiz tells the cycle: predict, run, compare and fix', () => {
        FIX_IDS.forEach((id) => {
            const { quiz } = challenge(id);
            expect(ja[quiz.choices[quiz.answer].id]).toMatch(/予想/);
            expect(ja[quiz.explanation.id]).toMatch(/予想.*実行.*照らし合わせ.*直す/);
        });
    });

    test('every message is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            FIX_IDS.some((fix) => id.startsWith(`gui.lessons.challenge.${fix}.`)),
        );
        expect(ids.length).toBeGreaterThan(15);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
    });

    test('blocks-l1-fix-arrow: the bug moves the cat up with the down arrow key', () => {
        expect(challenge('blocks-l1-fix-arrow').setup.code).toBe(
            'when_key_pressed("up arrow") do\n  self.y += 10\nend\n\nwhen_key_pressed("down arrow") do\n  self.y += 10\nend\n',
        );
        const up = [key('up arrow'), [changeY(10)]];
        // まちがいのまま: 下向き矢印キーでも上へ動く
        expect(satisfied('blocks-l1-fix-arrow', [up, [key('down arrow'), [changeY(10)]]])).toBe(false);
        // なおした
        expect(satisfied('blocks-l1-fix-arrow', [up, [key('down arrow'), [changeY(-10)]]])).toBe(true);
    });

    test('rhythm-l1-fix: the bug repeats the measure only 3 times', () => {
        expect(challenge('rhythm-l1-fix').setup.code).toMatch(/^when_flag_clicked do\n {2}3\.times do\n/);
        expect(satisfied('rhythm-l1-fix', [[FLAG, [repeat(3), ...measures(3)]]])).toBe(false);
        expect(satisfied('rhythm-l1-fix', [[FLAG, [repeat(4), ...measures(4)]]])).toBe(true);
    });
});

describe('the program with the bug does not satisfy the goal in the real VM (#3704)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test('blocks-l1-fix-arrow', async () => {
        const run = await prepareRun(
            'blocks-l1-fix-arrow',
            'ja',
            localizeCode(challenge('blocks-l1-fix-arrow').setup.code, 'ja'),
        );
        vm = run.vm;
        await OPERATIONS['blocks-l1-fix-arrow'](run.ctx);
        await sleep(500);
        expect(run.isSatisfied()).toBe(false);
    }, 20000);

    test('rhythm-l1-fix', async () => {
        const run = await prepareRun(
            'rhythm-l1-fix',
            'ja',
            localizeCode(challenge('rhythm-l1-fix').setup.code, 'ja'),
        );
        vm = run.vm;
        await rhythmFlag(vm, run.ctx.stage);
        expect(await until(run.isSatisfied, WAIT_FOR_GOAL_MS / 3)).toBe(false);
    }, 20000);
});
