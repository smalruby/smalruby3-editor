/**
 * コース「AI に相談してつくろう」（小学 6 年・生成AI・プログラミング的思考の見直し・#3703）の仕様。
 * スクリプトの実行を答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。本物の VM で code を
 * 動かすのは challenge-goals-per-locale-ai.test.js。
 */
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    SUBJECTS,
    courseSize,
    findChallenge,
    findCourse,
    localizeCode,
    validateCourse,
    validateQuiz,
} from '../../../../src/lib/lessons/courses';
import {
    createFacts,
    evaluateGoal,
    recordExecution,
    recordSay,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';
import { HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'ai-ni-soudan-shite-tsukurou';
const IDS = ['ai-l1-walk', 'ai-l1-greet', 'ai-l1-fix', 'ai-l1-ask', 'ai-l1-touch'];
const challenge = (id) => findChallenge(id).challenge;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
const CLICK = { hat: 'event_whenthisspriteclicked', fields: {} };
// 1 回の実行を記録する。ops は [opcode, args] の並び
const record = (facts, trigger, ops) => {
    const run = startRun(facts, { trigger, targetId: 'cat' });
    ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
};
const evaluate = (id, runs, { says = [] } = {}) => {
    const facts = createFacts();
    runs.forEach(([trigger, ops]) => record(facts, trigger, ops));
    says.forEach((text) => recordSay(facts, { text, targetId: 'cat' }));
    return evaluateGoal(challenge(id).goal, facts, { variables: [] }).satisfied;
};
const EDGE = ['sensing_touchingobject', { TOUCHINGOBJECTMENU: '_edge_' }];
const MOUSE = ['sensing_touchingobject', { TOUCHINGOBJECTMENU: '_mouse_' }];

describe('course "AI に相談してつくろう" (#3703)', () => {
    test('is a blocks course for 小学 6 年生 (各教科), in the category きほん', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [6, 6], subject: SUBJECTS.GENERAL });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('AI に相談してつくろう');
        expect(course.lessons.map((l) => l.id)).toEqual(['ai-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('has the 5 challenges: the first 3 are required and the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            'AI に相談して歩かせよう',
            '予想してから確かめよう',
            'AI の答えを直そう',
            '質問するプログラムをつくろう',
            'さわると色が変わるネコ',
        ]);
    });

    test('every challenge asks the AI: a hint points at 「AI に相談」 (or its panel)', () => {
        IDS.map(challenge).forEach((c) => {
            expect(c.steps.some((s) => s.target === HINT_TARGETS.GENAI)).toBe(true);
        });
        // 1 と 2 と 4 と 5 は、はじめのヒントで相談の顔を照らす（3 は AI の答えを動かして確かめるところから）
        ['ai-l1-walk', 'ai-l1-greet', 'ai-l1-ask', 'ai-l1-touch'].forEach((id) => {
            expect(challenge(id).steps[0]).toMatchObject({ target: HINT_TARGETS.GENAI, spotlight: true });
        });
    });

    test('3 starts from the AI answer that stops before the edge (the code of 1)', () => {
        expect(challenge('ai-l1-fix').setup.code).toBe(challenge('ai-l1-walk').code);
        expect(challenge('ai-l1-fix').code).toMatch(/until touching\?\("_edge_"\)/);
    });

    test('every challenge has a valid goal, a code and hints', () => {
        IDS.map(challenge).forEach((c) => {
            expect(validateGoal(c.goal)).toEqual([]);
            expect(c.code).toBeTruthy();
            expect(c.steps.length).toBeGreaterThan(2);
            expect(c.debug.length).toBeGreaterThanOrEqual(2);
        });
    });

    // 顔は生成AI を「使う」にしたクラスの生徒にだけ出る。出ないときも、「AI に相談」を押すよう言うページと
    // 「うまく動かないときは」の 1 つめで、ヒントのブロックを見て自分で組めると分かるようにする（#3777）
    test('when 「AI に相談」 is not shown, the hints say to build from the blocks of the hint', () => {
        const fallback = {
            ja: /「AI に相談」が出ていないときは、.*ヒントのブロックを見て、自分で/,
            jaHira: /「AI に そうだん」が でて いない ときは、.*ヒントの ブロックを みて、じぶんで/,
            en: /If "Ask AI" is not shown, look at the blocks in the .*hint.* yourself/,
        };
        const expectFallback = (messageId) => {
            expect({ messageId, ja: ja[messageId] }).toEqual({
                messageId,
                ja: expect.stringMatching(fallback.ja),
            });
            expect({ messageId, jaHira: jaHira[messageId] }).toEqual({
                messageId,
                jaHira: expect.stringMatching(fallback.jaHira),
            });
            expect({ messageId, en: en[messageId] }).toEqual({
                messageId,
                en: expect.stringMatching(fallback.en),
            });
        };
        // 「AI に相談」を押すよう言う最初のページ
        [
            ['ai-l1-walk', 0],
            ['ai-l1-greet', 0],
            ['ai-l1-fix', 2],
            ['ai-l1-ask', 0],
            ['ai-l1-touch', 0],
        ].forEach(([id, index]) => {
            const step = challenge(id).steps[index];
            expect(step.target).toBe(HINT_TARGETS.GENAI);
            expect(ja[step.title.id]).toMatch(/「AI に相談」/);
            expectFallback(step.title.id);
        });
        // 「うまく動かないときは」の 1 つめ（3 は自分で直すチャレンジなので、直し方の案内のまま）
        ['ai-l1-walk', 'ai-l1-greet', 'ai-l1-ask', 'ai-l1-touch'].forEach((id) => {
            expectFallback(challenge(id).debug[0].id);
        });
    });

    test('the code of each locale uses the words of that locale', () => {
        expect(localizeCode(challenge('ai-l1-greet').code, 'ja')).toMatch(/say\("こんにちは！", 2\)/);
        expect(localizeCode(challenge('ai-l1-greet').code, 'en')).toMatch(/say\("Hello!", 2\)/);
        expect(localizeCode(challenge('ai-l1-ask').code, 'ja')).toMatch(/answer \+ "が好きなんだね"/);
        expect(localizeCode(challenge('ai-l1-ask').code, 'ja-Hira')).toMatch(/answer \+ "が すきなんだね"/);
        expect(localizeCode(challenge('ai-l1-ask').code, 'en')).toMatch(/"You like " \+ answer/);
    });

    test('the quizzes of the required challenges are valid', () => {
        ['ai-l1-walk', 'ai-l1-greet', 'ai-l1-fix'].forEach((id) =>
            expect(validateQuiz(challenge(id).quiz)).toEqual([]),
        );
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.ai-ni-soudan-shite-tsukurou|lesson\.ai-|challenge\.ai-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(40);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, jaHira: typeof jaHira[id] }).toEqual({ id, jaHira: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
        expect(
            Object.keys(en)
                .filter((id) => /^gui\.lessons\.challenge\.ai-/.test(id))
                .sort(),
        ).toEqual(ids.filter((id) => /^gui\.lessons\.challenge\.ai-/.test(id)).sort());
    });
});

describe('the goals of the course "AI に相談してつくろう" (#3703)', () => {
    test('1 歩かせる: the flag repeats moving', () => {
        const walk = [['control_repeat'], ['motion_movesteps', { STEPS: 10 }]];
        expect(evaluate('ai-l1-walk', [[FLAG, walk]])).toBe(true);
        // くり返さない
        expect(evaluate('ai-l1-walk', [[FLAG, [['motion_movesteps', { STEPS: 10 }]]]])).toBe(false);
        // 旗ではなく、スクリプトを押して動かした
        expect(evaluate('ai-l1-walk', [[CLICK, walk]])).toBe(false);
    });

    test('2 予想して確かめる: clicking says hello and turns in a repeat', () => {
        const turn = [['looks_sayforsecs'], ['control_repeat'], ['motion_turnright', { DEGREES: 15 }]];
        expect(evaluate('ai-l1-greet', [[CLICK, turn]], { says: ['こんにちは！'] })).toBe(true);
        expect(evaluate('ai-l1-greet', [[CLICK, turn]], { says: ['Hello!'] })).toBe(true);
        // 言わない
        expect(evaluate('ai-l1-greet', [[CLICK, turn]])).toBe(false);
        // 回らない
        expect(evaluate('ai-l1-greet', [[CLICK, [['looks_sayforsecs']]]], { says: ['こんにちは！'] })).toBe(false);
    });

    test('3 直す: the flag moves until the edge (not only 10 times)', () => {
        const fixed = [['control_repeat_until'], EDGE, ['motion_movesteps', { STEPS: 10 }]];
        expect(evaluate('ai-l1-fix', [[FLAG, fixed]])).toBe(true);
        // AI の答えのまま（10 回だけ）
        expect(evaluate('ai-l1-fix', [[FLAG, [['control_repeat'], ['motion_movesteps', { STEPS: 10 }]]]])).toBe(
            false,
        );
        // マウスに触れるまで（端ではない）
        expect(
            evaluate('ai-l1-fix', [[FLAG, [['control_repeat_until'], MOUSE, ['motion_movesteps', { STEPS: 10 }]]]]),
        ).toBe(false);
    });

    test('4 質問する: clicking asks and says the answer joined with words', () => {
        const ask = [['sensing_askandwait'], ['operator_join'], ['looks_sayforsecs']];
        expect(evaluate('ai-l1-ask', [[CLICK, ask]], { says: ['りんごが好きなんだね'] })).toBe(true);
        expect(evaluate('ai-l1-ask', [[CLICK, ask]], { says: ['りんごが すきなんだね'] })).toBe(true);
        expect(evaluate('ai-l1-ask', [[CLICK, ask]], { says: ['You like apples'] })).toBe(true);
        // つながない（答えだけを言う）
        expect(
            evaluate('ai-l1-ask', [[CLICK, [['sensing_askandwait'], ['looks_sayforsecs']]]], { says: ['りんご'] }),
        ).toBe(false);
    });

    test('5 さわると色が変わる: forever, if touching the mouse, change the color', () => {
        const touch = [['control_forever'], ['control_if'], MOUSE, ['looks_changeeffectby', { CHANGE: 25 }]];
        expect(evaluate('ai-l1-touch', [[FLAG, touch]])).toBe(true);
        // マウスにさわっていない（色が変わらない）
        expect(evaluate('ai-l1-touch', [[FLAG, touch.slice(0, 3)]])).toBe(false);
        // 「もし」を使わない
        expect(
            evaluate('ai-l1-touch', [[FLAG, [['control_forever'], ['looks_changeeffectby', { CHANGE: 25 }]]]]),
        ).toBe(false);
    });
});
