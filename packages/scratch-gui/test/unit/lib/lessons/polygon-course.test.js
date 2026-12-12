/**
 * コース「正多角形をかこう」（算数・小学 5 年・書籍の第 5 章への入り口・#1635）の仕様。
 * 判定は回る角度と回数で見る（「図形が閉じた」「線を描いた」は見られないので、その代わり）。旗のスクリプトの実行を
 * 答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。本物の VM で code を動かすのは
 * challenge-goals-per-locale-polygon.test.js。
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
    validateCourse,
    validateQuiz,
} from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'seitakakkei-wo-kakou';
const IDS = [
    'polygon-l1-triangle',
    'polygon-l1-repeat',
    'polygon-l1-heptagon',
    'polygon-l1-star',
    'polygon-l1-circle',
];
const challenge = (id) => findChallenge(id).challenge;

// 旗のスクリプトの 1 回の実行を記録する。ops は [opcode, args] の並び
const flagRun = (facts, ops) => {
    const run = startRun(facts, { trigger: { hat: 'event_whenflagclicked' }, targetId: 'cat' });
    ops.forEach(([opcode, args]) => recordExecution(facts, run, opcode, args));
};
const times = (n, ops) => Array.from({ length: n }, () => ops).flat();
const move = (steps = 100) => ['motion_movesteps', { STEPS: steps }];
const right = (degrees) => ['motion_turnright', { DEGREES: degrees }];
const left = (degrees) => ['motion_turnleft', { DEGREES: degrees }];
const PEN = [
    ['pen_clear', {}],
    ['pen_penDown', {}],
];
const satisfied = (id, runs) => {
    const facts = createFacts();
    runs.forEach((ops) => flagRun(facts, ops));
    return evaluateGoal(challenge(id).goal, facts, {}).satisfied;
};

describe('course "正多角形をかこう" (#1635)', () => {
    test('is a blocks course of 正多角形 for 算数・小学 5 年, in the category 音と図形', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.SOUND_AND_SHAPES);
        expect(course.audience).toEqual({ grades: [5, 5], subject: SUBJECTS.MATH });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('正多角形をかこう');
        expect(course.lessons.map((l) => l.id)).toEqual(['polygon-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('has the 5 challenges: the first 3 are required and the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            '正三角形をかこう',
            'くり返しで正多角形',
            '計算して正七角形',
            '星をかこう',
            '円に近づけよう',
        ]);
    });

    test('every challenge loads the pen, starts from the flag and has a goal, a code and hints', () => {
        IDS.map(challenge).forEach((c) => {
            expect(c.setup).toEqual({ extensions: ['pen'] });
            expect(validateGoal(c.goal)).toEqual([]);
            c.goal.forEach((condition) => expect(condition.trigger).toEqual({ hat: 'event_whenflagclicked' }));
            expect(typeof c.code).toBe('string');
            expect(c.code).toMatch(/^when_flag_clicked do\n {2}pen\.clear\n {2}pen\.down\n/);
            expect(c.steps.length).toBeGreaterThan(2);
            expect(c.debug).toHaveLength(2);
        });
    });

    test('the quizzes of the required challenges are valid', () => {
        ['polygon-l1-triangle', 'polygon-l1-heptagon'].forEach((id) =>
            expect(validateQuiz(challenge(id).quiz)).toEqual([]),
        );
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.seitakakkei-wo-kakou|lesson\.polygon-|challenge\.polygon-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(40);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, jaHira: typeof jaHira[id] }).toEqual({ id, jaHira: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
        expect(
            Object.keys(en)
                .filter((id) => /^gui\.lessons\.challenge\.polygon-/.test(id))
                .sort(),
        ).toEqual(ids.filter((id) => /^gui\.lessons\.challenge\.polygon-/.test(id)).sort());
    });

    test('ja-Hira reads 多角形 as in the math textbook (かくけい) and says 1 つの へん, not 1 ぺん', () => {
        const texts = Object.keys(jaHira)
            .filter((id) => id.startsWith('gui.lessons.'))
            .map((id) => jaHira[id]);
        // 「\d ぺん」だけを見る（ほかのコースの「あたまの てっぺん」などで落ちないように）
        expect(texts.filter((text) => /かっけい|\d ?ぺん/.test(text))).toEqual([]);
        expect(jaHira[`gui.lessons.course.${COURSE_ID}.name`]).toBe('せいたかくけいを かこう');
        expect(jaHira['gui.lessons.challenge.polygon-l1-triangle.task']).toMatch(
            /1 つの へんが 100 ほの せいさんかくけい/,
        );
    });

    test('introduces Chapter 5 of the book as the related material (no link until the human decides it)', () => {
        const { materials } = findCourse(COURSE_ID);
        expect(materials.map((m) => [m.id, m.kind, m.url])).toEqual([
            ['kirakira-ruby-ch5', MATERIAL_KINDS.BOOK, 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/'],
        ]);
        expect(ja[materials[0].title.id]).toMatch(/第 5 章/);
        expect(ja[materials[0].note.id]).toMatch(/第 5 章/);
        expect(jaHira[materials[0].title.id]).not.toMatch(/\p{Script=Han}/u);
        expect(jaHira[materials[0].note.id]).not.toMatch(/\p{Script=Han}/u);
        expect(en[materials[0].title.id]).toMatch(/Chapter 5/);
        expect(en[materials[0].note.id]).toMatch(/Chapter 5/);
    });

    test('the task of challenge 1 shows the picture of the inner and the turning angles', () => {
        const c = challenge('polygon-l1-triangle');
        expect(c.image.src).toBeTruthy();
        expect(ja[c.image.alt.id]).toMatch(/60/);
        expect(ja[c.image.alt.id]).toMatch(/120/);
    });
});

describe('the goals of the course "正多角形をかこう" (#1635)', () => {
    test('1 正三角形: 3 moves and 3 turns of 120 degrees with the pen down', () => {
        const triangle = (degrees) => [...PEN, ...times(3, [move(), right(degrees)])];
        expect(satisfied('polygon-l1-triangle', [triangle(120)])).toBe(true);
        // 左に回っても正三角形
        expect(satisfied('polygon-l1-triangle', [[...PEN, ...times(3, [move(), left(120)])]])).toBe(true);
        // 角の大きさ（60 度）だけ回ると閉じない
        expect(satisfied('polygon-l1-triangle', [triangle(60)])).toBe(false);
        // ペンを下ろさないと線がかけない
        expect(satisfied('polygon-l1-triangle', [times(3, [move(), right(120)])])).toBe(false);
    });

    test('2 くり返しで正多角形: a square (90 x 4) and a hexagon (60 x 6) with "repeat", in any runs', () => {
        const repeat = ['control_repeat', { TIMES: 4 }];
        const square = [...PEN, repeat, ...times(4, [move(), right(90)])];
        const hexagon = [...PEN, ['control_repeat', { TIMES: 6 }], ...times(6, [move(), right(60)])];
        expect(satisfied('polygon-l1-repeat', [[...square, ...times(6, [move(), right(60)])]])).toBe(true);
        expect(satisfied('polygon-l1-repeat', [square, hexagon])).toBe(true);
        expect(satisfied('polygon-l1-repeat', [square])).toBe(false);
        // 正六角形の角の大きさ（120 度）だけ回ると、正三角形になる
        expect(satisfied('polygon-l1-repeat', [square, [...PEN, repeat, ...times(6, [move(), right(120)])]])).toBe(
            false,
        );
        // 「繰り返す」を使わずにならべただけ
        expect(
            satisfied('polygon-l1-repeat', [
                [...PEN, ...times(4, [move(), right(90)]), ...times(6, [move(), right(60)])],
            ]),
        ).toBe(false);
    });

    test('3 正七角形: turns 180 - 180 x (7 - 2) / 7 seven times, calculated with the operators', () => {
        const angle = 180 - (180 * (7 - 2)) / 7;
        const calc = [
            ['operator_subtract', { NUM1: 7, NUM2: 2 }],
            ['operator_multiply', { NUM1: 180, NUM2: 5 }],
            ['operator_divide', { NUM1: 900, NUM2: 7 }],
            ['operator_subtract', { NUM1: 180, NUM2: 900 / 7 }],
        ];
        const heptagon = (ops) => [...PEN, ['control_repeat', { TIMES: 7 }], ...times(7, [move(70), ...ops])];
        expect(satisfied('polygon-l1-heptagon', [heptagon([...calc, right(angle)])])).toBe(true);
        // 計算を自分でして 51.4 と書いた（演算のブロックを使っていない）
        expect(satisfied('polygon-l1-heptagon', [heptagon([right(51.4)])])).toBe(false);
        // 1 つの角の大きさ（128.57…）だけ回った
        expect(satisfied('polygon-l1-heptagon', [heptagon([...calc.slice(0, 3), right(900 / 7)])])).toBe(false);
        // 演算のブロックを別の実行で動かしただけ（回す角度は自分で計算した 51.43）
        expect(satisfied('polygon-l1-heptagon', [heptagon([right(51.43)]), [...PEN, ...calc]])).toBe(false);
        // 6 回しか回っていない
        expect(
            satisfied('polygon-l1-heptagon', [
                [...PEN, ['control_repeat', { TIMES: 6 }], ...times(6, [move(70), ...calc, right(angle)])],
            ]),
        ).toBe(false);
    });

    test('4 星: turns 144 degrees 5 times with "repeat"', () => {
        const star = (degrees) => [...PEN, ['control_repeat', { TIMES: 5 }], ...times(5, [move(), right(degrees)])];
        expect(satisfied('polygon-l1-star', [star(144)])).toBe(true);
        // 正五角形（72 度）は星にならない
        expect(satisfied('polygon-l1-star', [star(72)])).toBe(false);
    });

    test('5 円に近づける: turns 36 times or more with "repeat"', () => {
        const polygon = (n) => [
            ...PEN,
            ['control_repeat', { TIMES: n }],
            ...times(n, [move(10), right(180 - (180 * (n - 2)) / n)]),
        ];
        expect(satisfied('polygon-l1-circle', [polygon(36)])).toBe(true);
        expect(satisfied('polygon-l1-circle', [polygon(60)])).toBe(true);
        expect(satisfied('polygon-l1-circle', [polygon(12)])).toBe(false);
    });
});
