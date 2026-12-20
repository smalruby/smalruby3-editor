/**
 * コース「AI に見分けさせよう」（小学 5〜6 年・小学校の情報の領域・#3701）の仕様。
 * 判定は、ブロックの記録（モデルの URL を入れた・確度を使った）と、言ったこと（「〜を受け取ったとき」のスクリプトで
 * 言った文）で見る。AI が何を見分けたかは見られない。スクリプトの実行と言ったことを記録して、goal を満たす／満たさないを
 * 確かめる。本物の VM で code を動かすのは challenge-goals-per-locale-tm.test.js。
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
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'ai-ni-miwakesaseyou';
const IDS = ['tm-l1-teach', 'tm-l1-say', 'tm-l1-fix', 'tm-l1-confidence', 'tm-l1-unsure'];
const challenge = (id) => findChallenge(id).challenge;
const FLAG = { hat: 'event_whenflagclicked' };
const RECEIVED = { hat: 'tm2scratch_whenReceived' };
const MODEL = 'https://teachablemachine.withgoogle.com/models/AbCd1234/';
const SET_URL = ['tm2scratch_setImageClassificationModelURL', { URL: MODEL }];
// TM2Scratch を読み込んでいる作品（loaded が false なら読み込んでいない）
const evaluate = (id, facts, loaded = true) =>
    evaluateGoal(challenge(id).goal, facts, {
        variables: [],
        isExtensionLoaded: (ext) => loaded && ext === 'tm2scratch',
    }).satisfied;

// trigger の 1 回の実行で ops を動かし、text を言う（null なら言わない）
const run = (facts, trigger, ops = [], text = null) => {
    const r = startRun(facts, { trigger, targetId: 'cat' });
    ops.forEach(([opcode, args]) => recordExecution(facts, r, opcode, args || {}));
    if (text !== null) recordSay(facts, { targetId: 'cat', text, run: r });
};

describe('course "AI に見分けさせよう" (#3701)', () => {
    test('is a blocks course for 小学 5〜6 年, in the category きほん', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [5, 6], subject: SUBJECTS.GENERAL });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('AI に見分けさせよう');
        expect(course.lessons.map((l) => l.id)).toEqual(['tm-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('has the 5 challenges: teach → say → fix the data are required, the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            'AI に 2 種類を教えよう',
            '見分けたら話そう',
            'なおそう: 手がないときは？',
            'どれくらい自信がある？',
            '自信がないときは「わからない」',
        ]);
    });

    test('every challenge has a valid goal, a code for every locale and hints', () => {
        IDS.forEach((id) => {
            const c = challenge(id);
            expect(validateGoal(c.goal)).toEqual([]);
            ['ja', 'ja-Hira', 'en'].forEach((locale) => expect(localizeCode(c.code, locale)).toMatch(/\S/));
            expect(c.steps.length).toBeGreaterThan(0);
            expect(c.debug).toHaveLength(2);
        });
    });

    test('the child adds TM2Scratch in the first challenge; the others start with it', () => {
        expect(challenge('tm-l1-teach').setup).toBeFalsy();
        IDS.slice(1).forEach((id) => expect(challenge(id).setup.extensions).toEqual(['tm2scratch']));
    });

    test('3 なおそう starts with the answer of 2 (the sample model URL), so the flag works from the start (#4355)', () => {
        const fix = challenge('tm-l1-fix');
        expect(fix.setup.code).toBe(challenge('tm-l1-say').code);
        ['ja', 'ja-Hira', 'en'].forEach((locale) =>
            expect(localizeCode(fix.setup.code, locale)).toContain('tm.set_image_classification_model_url("https://'),
        );
        // the hint tells the child to change the URL to their own model
        const step = fix.steps[1].title.id;
        expect(ja[step]).toMatch(/自分のモデルの URL に入れかえよう/);
        expect(jaHira[step]).toMatch(/じぶんの モデルの URL に いれかえよう/);
        expect(en[step]).toMatch(/your own model/);
    });

    test('the starting program of 3 なおそう alone does not satisfy its goal in any locale (#4355)', () => {
        ['ja', 'ja-Hira', 'en'].forEach((locale) => {
            const code = localizeCode(challenge('tm-l1-fix').setup.code, locale);
            const said = [...code.matchAll(/say\("([^"]*)"\)/g)].map((m) => m[1]);
            expect(said).toHaveLength(2);
            const facts = createFacts();
            run(facts, FLAG, [SET_URL]);
            said.forEach((text) => run(facts, RECEIVED, [], text));
            expect({ locale, satisfied: evaluate('tm-l1-fix', facts) }).toEqual({ locale, satisfied: false });
        });
    });

    test('the hints to take photos tell the child to keep faces out of them (#4355)', () => {
        ['tm-l1-teach.step2', 'tm-l1-fix.step3'].forEach((key) => {
            const id = `gui.lessons.challenge.${key}`;
            expect(ja[id]).toMatch(/顔が写らない/);
            expect(jaHira[id]).toMatch(/かおが うつらない/);
            expect(en[id]).toMatch(/no face/i);
        });
    });

    test('the classes are グー・パー・なし (ja / ja-Hira) and rock・paper・nothing (en)', () => {
        const fix = challenge('tm-l1-fix').code;
        expect(localizeCode(fix, 'ja')).toContain('tm.when_image_label_received("なし")');
        expect(localizeCode(fix, 'ja-Hira')).toContain('tm.when_image_label_received("グー")');
        expect(localizeCode(fix, 'en')).toContain('tm.when_image_label_received("nothing")');
    });

    test('the quizzes are valid', () => {
        ['tm-l1-teach', 'tm-l1-say', 'tm-l1-fix'].forEach((id) =>
            expect(validateQuiz(challenge(id).quiz)).toEqual([]),
        );
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.ai-ni-miwakesaseyou|lesson\.tm-|challenge\.tm-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(50);
        ids.forEach((id) => {
            expect(typeof en[id]).toBe('string');
            expect(typeof jaHira[id]).toBe('string');
            expect(jaHira[id]).not.toMatch(/\p{Script=Han}/u);
        });
    });
});

describe('the goals of the course "AI に見分けさせよう" (#3701)', () => {
    test('1 教える: TM2Scratch, a Teachable Machine model URL and saying the label forever on the flag', () => {
        const ops = [SET_URL, ['control_forever'], ['tm2scratch_getImageLabel'], ['looks_say']];
        const facts = createFacts();
        run(facts, FLAG, ops);
        expect(evaluate('tm-l1-teach', facts)).toBe(true);
        expect(evaluate('tm-l1-teach', facts, false)).toBe(false);
        // not a Teachable Machine model
        const otherUrl = createFacts();
        run(otherUrl, FLAG, [
            ['tm2scratch_setImageClassificationModelURL', { URL: 'https://example.com/' }],
            ...ops.slice(1),
        ]);
        expect(evaluate('tm-l1-teach', otherUrl)).toBe(false);
        // without saying the label
        const noLabel = createFacts();
        run(noLabel, FLAG, [SET_URL, ['control_forever'], ['looks_say']]);
        expect(evaluate('tm-l1-teach', noLabel)).toBe(false);
    });

    test('2 話す: says rock and paper in the "when received" scripts', () => {
        const facts = createFacts();
        run(facts, FLAG, [SET_URL]);
        run(facts, RECEIVED, [], 'グーだね！');
        expect(evaluate('tm-l1-say', facts)).toBe(false);
        run(facts, RECEIVED, [], 'パーだね！');
        expect(evaluate('tm-l1-say', facts)).toBe(true);
        const enFacts = createFacts();
        run(enFacts, FLAG, [SET_URL]);
        run(enFacts, RECEIVED, [], "It's rock!");
        run(enFacts, RECEIVED, [], "It's paper!");
        expect(evaluate('tm-l1-say', enFacts)).toBe(true);
        // saying them from the flag script is not telling them apart
        const fromFlag = createFacts();
        run(fromFlag, FLAG, [SET_URL], 'グーだね！');
        run(fromFlag, FLAG, [SET_URL], 'パーだね！');
        expect(evaluate('tm-l1-say', fromFlag)).toBe(false);
    });

    test('3 なおそう: says "show me your hand" in a "when received" script', () => {
        const facts = createFacts();
        run(facts, FLAG, [SET_URL]);
        // the program before the fix says rock or paper when there is no hand
        run(facts, RECEIVED, [], 'グーだね！');
        expect(evaluate('tm-l1-fix', facts)).toBe(false);
        run(facts, RECEIVED, [], '手を見せてね');
        expect(evaluate('tm-l1-fix', facts)).toBe(true);
        const hira = createFacts();
        run(hira, FLAG, [SET_URL]);
        run(hira, RECEIVED, [], 'てを みせてね');
        expect(evaluate('tm-l1-fix', hira)).toBe(true);
    });

    test('4 確度: says the confidence forever on the flag', () => {
        const facts = createFacts();
        run(facts, FLAG, [SET_URL, ['control_forever'], ['tm2scratch_imageLabelConfidence'], ['looks_say']]);
        expect(evaluate('tm-l1-confidence', facts)).toBe(true);
        const label = createFacts();
        run(label, FLAG, [SET_URL, ['control_forever'], ['tm2scratch_getImageLabel'], ['looks_say']]);
        expect(evaluate('tm-l1-confidence', label)).toBe(false);
    });

    test('5 わからない: compares the confidence and says "not sure"', () => {
        const ops = [
            SET_URL,
            ['control_forever'],
            ['control_if_else'],
            ['tm2scratch_imageLabelConfidence'],
            ['operator_gt'],
        ];
        const facts = createFacts();
        run(facts, FLAG, ops, 'グー');
        expect(evaluate('tm-l1-unsure', facts)).toBe(false);
        run(facts, FLAG, ops, 'わからない');
        expect(evaluate('tm-l1-unsure', facts)).toBe(true);
        // saying "not sure" without comparing the confidence
        const noCompare = createFacts();
        run(noCompare, FLAG, [SET_URL, ['control_forever'], ['control_if_else']], 'わからない');
        expect(evaluate('tm-l1-unsure', noCompare)).toBe(false);
    });
});
