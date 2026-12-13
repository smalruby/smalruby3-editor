/**
 * コース「マイクロビットで万歩計をつくろう」（理科・小学 6 年・書籍の第 6 章への入り口・#2799）の仕様。
 * 判定は micro:bit More のブロックの記録で見る（LED に何が出たかは見られない）。スクリプトの実行を答えのプログラム
 * どおりに記録して、goal を満たす／満たさないを確かめる。本物の VM で code を動かすのは
 * challenge-goals-per-locale-microbit.test.js。
 */
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    MATERIAL_KINDS,
    SUBJECTS,
    courseSize,
    findChallenge,
    findCourse,
    localizeCode,
    validateCourse,
    validateQuiz,
} from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'manpokei-wo-tsukurou';
const IDS = ['mbit-l1-heart', 'mbit-l1-draw', 'mbit-l1-pedometer', 'mbit-l1-dice', 'mbit-l1-tilt'];
const challenge = (id) => findChallenge(id).challenge;
const mbit = (name) => `microbitMore_${name}`;
const HEART = '0101011111111110111000100';
const SMILE = '0000001010000001000101110';
const FLAG = 'event_whenflagclicked';
const SHAKE = mbit('whenGesture');

// 1 回の実行を記録する。ops は [opcode, args] の並び
const run = (facts, hat, ops) => {
    const r = startRun(facts, { trigger: { hat }, targetId: 'cat' });
    ops.forEach(([opcode, args]) => recordExecution(facts, r, opcode, args));
};
const satisfied = (id, runs, variables = []) => {
    const facts = createFacts();
    runs.forEach(([hat, ops]) => run(facts, hat, ops));
    return evaluateGoal(challenge(id).goal, facts, { variables }).satisfied;
};
const pattern = (matrix) => [mbit('displayMatrix'), { MATRIX: matrix }];
const steps = (value, name = '歩数') => [{ name, value, type: '', isStage: true }];

describe('course "マイクロビットで万歩計をつくろう" (#2799)', () => {
    test('is a blocks course of 理科・小学 6 年, in the category ハードウェア', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.HARDWARE);
        expect(course.audience).toEqual({ grades: [6, 6], subject: SUBJECTS.SCIENCE });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('マイクロビットで万歩計をつくろう');
        expect(course.lessons.map((l) => l.id)).toEqual(['mbit-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('has the 5 challenges: the first 3 are required and the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            'LED に模様を出そう',
            '好きな絵をかこう',
            'ふって万歩計',
            'ふってサイコロ',
            'かたむけてネコを動かそう',
        ]);
    });

    test('every challenge loads micro:bit More and has a goal, a code and hints', () => {
        IDS.map(challenge).forEach((c) => {
            expect(c.setup).toEqual({ extensions: ['microbitMore'] });
            expect(validateGoal(c.goal)).toEqual([]);
            ['ja', 'ja-Hira', 'en'].forEach((locale) => expect(localizeCode(c.code, locale)).toMatch(/microbit\./));
            expect(c.steps.length).toBeGreaterThan(1);
            expect(c.debug).toHaveLength(2);
        });
    });

    test('the first hint of challenge 1 tells how to connect the micro:bit', () => {
        const [first] = challenge('mbit-l1-heart').steps;
        expect(first.blocks).toBeFalsy();
        expect(ja[first.title.id]).toMatch(/つなご/);
    });

    test('introduces Chapter 6 of the book as the related material (no link until the human decides it)', () => {
        const { materials } = findCourse(COURSE_ID);
        expect(materials.map((m) => [m.id, m.kind, m.url])).toEqual([
            ['kirakira-ruby-ch6', MATERIAL_KINDS.BOOK, 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/'],
        ]);
        expect(ja[materials[0].title.id]).toMatch(/第 6 章/);
        expect(jaHira[materials[0].title.id]).not.toMatch(/\p{Script=Han}/u);
        expect(jaHira[materials[0].note.id]).not.toMatch(/\p{Script=Han}/u);
        expect(en[materials[0].note.id]).toMatch(/Chapter 6/);
    });

    test('the quizzes are valid', () => {
        ['mbit-l1-draw', 'mbit-l1-pedometer'].forEach((id) => expect(validateQuiz(challenge(id).quiz)).toEqual([]));
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.manpokei-wo-tsukurou|lesson\.mbit-|challenge\.mbit-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(40);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, jaHira: typeof jaHira[id] }).toEqual({ id, jaHira: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
        expect(
            Object.keys(en)
                .filter((id) => /^gui\.lessons\.challenge\.mbit-/.test(id))
                .sort(),
        ).toEqual(ids.filter((id) => /^gui\.lessons\.challenge\.mbit-/.test(id)).sort());
    });

    test('the code of every locale names the variable of steps in that language', () => {
        const code = challenge('mbit-l1-pedometer').code;
        expect(localizeCode(code, 'ja')).toContain('$歩数 += 1');
        expect(localizeCode(code, 'ja-Hira')).toContain('$ほすう += 1');
        expect(localizeCode(code, 'en')).toContain('$steps += 1');
    });
});

describe('the goals of the course "マイクロビットで万歩計をつくろう" (#2799)', () => {
    test('1 模様: shows the heart, from the flag or from a button', () => {
        expect(satisfied('mbit-l1-heart', [[FLAG, [pattern(HEART)]]])).toBe(true);
        expect(satisfied('mbit-l1-heart', [[mbit('whenButtonEvent'), [pattern(HEART)]]])).toBe(true);
        // 違う模様
        expect(satisfied('mbit-l1-heart', [[FLAG, [pattern(SMILE)]]])).toBe(false);
        // ハートに 1 マス足した
        expect(satisfied('mbit-l1-heart', [[FLAG, [pattern('1101011111111110111000100')]]])).toBe(false);
    });

    test('2 好きな絵: shows a pattern that is not the heart and lights a square', () => {
        expect(satisfied('mbit-l1-draw', [[FLAG, [pattern(SMILE)]]])).toBe(true);
        // ハートに 1 マス足しただけでも、自分の絵
        expect(satisfied('mbit-l1-draw', [[FLAG, [pattern('1101011111111110111000100')]]])).toBe(true);
        expect(satisfied('mbit-l1-draw', [[FLAG, [pattern(HEART)]]])).toBe(false);
        // どこも光らない
        expect(satisfied('mbit-l1-draw', [[FLAG, [pattern('0'.repeat(25))]]])).toBe(false);
    });

    test('3 万歩計: adds 1 to the steps and shows them when shaken, 3 steps or more', () => {
        const shake = (name = '歩数') => [
            SHAKE,
            [
                ['data_changevariableby', { VARIABLE: name, VALUE: 1 }],
                [mbit('display'), { TEXT: 1 }],
            ],
        ];
        expect(satisfied('mbit-l1-pedometer', [shake(), shake(), shake()], steps(3))).toBe(true);
        // ほかの locale の名前でも通す
        expect(satisfied('mbit-l1-pedometer', [shake('steps')], steps(3, 'steps'))).toBe(true);
        expect(satisfied('mbit-l1-pedometer', [shake('ほすう')], steps(5, 'ほすう'))).toBe(true);
        // 2 歩まで
        expect(satisfied('mbit-l1-pedometer', [shake(), shake()], steps(2))).toBe(false);
        // 旗で数えた（ふっていない）
        expect(satisfied('mbit-l1-pedometer', [[FLAG, shake()[1]]], steps(3))).toBe(false);
        // LED に出していない
        expect(
            satisfied(
                'mbit-l1-pedometer',
                [[SHAKE, [['data_changevariableby', { VARIABLE: '歩数', VALUE: 1 }]]]],
                steps(3),
            ),
        ).toBe(false);
    });

    test('4 サイコロ: shows a random number from 1 to 6 when shaken', () => {
        const dice = (from, to, hat = SHAKE) => [
            hat,
            [
                ['operator_random', { FROM: from, TO: to }],
                [mbit('display'), { TEXT: 3 }],
            ],
        ];
        expect(satisfied('mbit-l1-dice', [dice(1, 6)])).toBe(true);
        expect(satisfied('mbit-l1-dice', [dice(1, 10)])).toBe(false);
        expect(satisfied('mbit-l1-dice', [dice(1, 6, FLAG)])).toBe(false);
    });

    test('5 かたむける: checks the tilt forever, and changes x both ways', () => {
        const tilt = (dxs) => [
            FLAG,
            [
                ['control_forever', {}],
                [mbit('isTilted'), { DIRECTION: 'LEFT' }],
                ...dxs.map((dx) => ['motion_changexby', { DX: dx }]),
            ],
        ];
        expect(satisfied('mbit-l1-tilt', [tilt([-10, 10])])).toBe(true);
        // 片方にしか動かない
        expect(satisfied('mbit-l1-tilt', [tilt([10, 10])])).toBe(false);
        // 傾きを調べていない
        expect(
            satisfied('mbit-l1-tilt', [
                [
                    FLAG,
                    [
                        ['control_forever', {}],
                        ['motion_changexby', { DX: -10 }],
                        ['motion_changexby', { DX: 10 }],
                    ],
                ],
            ]),
        ).toBe(false);
    });

    // 「[左] に傾いたとき」「[左に傾いた] とき」のハットで作っても、左右に動けば「できた」（#2852）
    test('5 かたむける: the tilt hats that change x both ways also count', () => {
        const hatRun = (facts, hat, fields, dx) => {
            const r = startRun(facts, { trigger: { hat, fields }, targetId: 'cat' });
            recordExecution(facts, r, 'motion_changexby', { DX: dx });
        };
        const tiltHat = (facts, direction, dx) => hatRun(facts, mbit('whenTilted'), { DIRECTION: direction }, dx);
        const gestureHat = (facts, name, dx) => hatRun(facts, SHAKE, { GESTURE: name }, dx);
        const goalOf = (facts) => evaluateGoal(challenge('mbit-l1-tilt').goal, facts, { variables: [] }).satisfied;

        const tilts = createFacts();
        tiltHat(tilts, 'LEFT', -10);
        expect(goalOf(tilts)).toBe(false);
        tiltHat(tilts, 'RIGHT', 10);
        expect(goalOf(tilts)).toBe(true);

        const gestures = createFacts();
        gestureHat(gestures, 'TILT_LEFT', -10);
        gestureHat(gestures, 'TILT_RIGHT', 10);
        expect(goalOf(gestures)).toBe(true);

        // 片方をジェスチャーのハットで作ってもよい
        const mixed = createFacts();
        tiltHat(mixed, 'LEFT', -10);
        gestureHat(mixed, 'TILT_RIGHT', 10);
        expect(goalOf(mixed)).toBe(true);

        // 傾きでないハット・向きの違うハットでは動かしたことにしない
        const others = createFacts();
        gestureHat(others, 'SHAKE', -10);
        tiltHat(others, 'FRONT', 10);
        tiltHat(others, 'ANY', 10);
        expect(goalOf(others)).toBe(false);
        // 右に傾いたのに x を減らしても、左へ動かしたことにしない
        const reversed = createFacts();
        tiltHat(reversed, 'RIGHT', -10);
        tiltHat(reversed, 'LEFT', 10);
        expect(goalOf(reversed)).toBe(false);
    });
});
