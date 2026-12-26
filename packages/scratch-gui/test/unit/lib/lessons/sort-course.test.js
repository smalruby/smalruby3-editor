/**
 * コース「ならべかえ・さがす」（小学 6 年・小学校の情報の領域・#3700）の仕様。
 * 判定は、言ったとき（そのときの変数と答え）とリストの中身で見る。言ったことと答え・スクリプトの実行を
 * 記録して、goal を満たす／満たさないを確かめる。本物の VM で code を動かすのは
 * challenge-goals-per-locale-sort.test.js。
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
    recordAnswer,
    recordExecution,
    recordSay,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'narabekae-sagasu';
const IDS = ['sort-l1-list', 'sort-l1-search', 'sort-l1-count', 'sort-l1-sort', 'sort-l1-binary'];
const challenge = (id) => findChallenge(id).challenge;
const FLAG = { hat: 'event_whenflagclicked' };
const cards = (value, name = 'カード') => ({ variables: [{ name, type: 'list', value, isStage: true }] });
const evaluate = (id, facts, snapshot = { variables: [] }) =>
    evaluateGoal(challenge(id).goal, facts, snapshot).satisfied;

// 旗の 1 回の実行で、ops を動かし、answer を入力して（null なら聞かない）、variables のときに言う
const flagRun = (facts, { ops = [], answer = null, variables = {} }) => {
    const run = startRun(facts, { trigger: FLAG, targetId: 'cat' });
    ops.forEach(([opcode, args]) => recordExecution(facts, run, opcode, args || {}));
    if (answer !== null) recordAnswer(facts, answer);
    recordSay(facts, { targetId: 'cat', text: 'x', run, variables });
};

describe('course "ならべかえ・さがす" (#3700)', () => {
    test('is a blocks course for 小学 6 年, in the category きほん', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [6, 6], subject: SUBJECTS.GENERAL });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('ならべかえ・さがす');
        expect(course.lessons.map((l) => l.id)).toEqual(['sort-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('has the 5 challenges: list → search → fix the count are required, the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            'カードをリストに入れよう',
            'ひとつずつさがそう',
            'なおそう: 何回でみつかる？',
            'ならべかえよう',
            'まん中からさがそう',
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

    test('the fix challenge starts with the program that counts from 0, and shows the diagram', () => {
        const c = challenge('sort-l1-count');
        expect(c.activityDiagram).toBe(true);
        expect(localizeCode(c.setup.code, 'ja')).toContain('$回数 = 0');
        expect(localizeCode(c.code, 'ja')).toContain('$回数 = 1');
        expect(localizeCode(c.setup.code, 'ja-Hira')).toContain('$かいすう = 0');
        expect(localizeCode(c.setup.code, 'en')).toContain('$count = 0');
    });

    test('the quizzes are valid', () => {
        ['sort-l1-list', 'sort-l1-search', 'sort-l1-count'].forEach((id) =>
            expect(validateQuiz(challenge(id).quiz)).toEqual([]),
        );
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.narabekae-sagasu|lesson\.sort-|challenge\.sort-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(50);
        ids.forEach((id) => {
            expect(typeof en[id]).toBe('string');
            expect(typeof jaHira[id]).toBe('string');
            expect(jaHira[id]).not.toMatch(/\p{Script=Han}/u);
        });
    });
});

describe('the goals of the course "ならべかえ・さがす" (#3700)', () => {
    test('1 リスト: 5 cards in the list "カード", emptied and added in one run', () => {
        const facts = createFacts();
        flagRun(facts, { ops: [['data_deletealloflist'], ...Array(5).fill(['data_addtolist'])] });
        expect(evaluate('sort-l1-list', facts, cards([8, 3, 7, 1, 5]))).toBe(true);
        expect(evaluate('sort-l1-list', facts, cards([8, 3, 7, 1, 5], 'cards'))).toBe(true);
        expect(evaluate('sort-l1-list', facts, cards([8, 3, 7]))).toBe(false);
        const noClear = createFacts();
        flagRun(noClear, { ops: Array(5).fill(['data_addtolist']) });
        expect(evaluate('sort-l1-list', noClear, cards([8, 3, 7, 1, 5]))).toBe(false);
    });

    test('2 さがす: says when the number is 3 (7 is the 3rd card)', () => {
        const ops = [['control_repeat_until'], ['data_itemoflist'], ['data_changevariableby']];
        const found = createFacts();
        flagRun(found, { ops, variables: { 番号: 3 } });
        expect(evaluate('sort-l1-search', found)).toBe(true);
        const enFound = createFacts();
        flagRun(enFound, { ops, variables: { number: 3 } });
        expect(evaluate('sort-l1-search', enFound)).toBe(true);
        // says before counting up (place 1), or without the loop
        const wrong = createFacts();
        flagRun(wrong, { ops, variables: { 番号: 1 } });
        expect(evaluate('sort-l1-search', wrong)).toBe(false);
        const noLoop = createFacts();
        flagRun(noLoop, { ops: [['data_itemoflist']], variables: { 番号: 3 } });
        expect(evaluate('sort-l1-search', noLoop)).toBe(false);
    });

    test('3 なおそう: the first program (counts 1 less) does not pass, the fixed one does', () => {
        const counted = (pairs) => {
            const facts = createFacts();
            pairs.forEach(([answer, count]) => flagRun(facts, { answer, variables: { 回数: count } }));
            return evaluate('sort-l1-count', facts);
        };
        // 7 is the 3rd card and 1 the 4th
        expect(
            counted([
                ['7', 2],
                ['1', 3],
            ]),
        ).toBe(false);
        expect(
            counted([
                ['7', 3],
                ['1', 4],
            ]),
        ).toBe(true);
        // both numbers are needed
        expect(counted([['7', 3]])).toBe(false);
        const en = createFacts();
        flagRun(en, { answer: '7', variables: { count: 3 } });
        flagRun(en, { answer: '1', variables: { count: 4 } });
        expect(evaluate('sort-l1-count', en)).toBe(true);
    });

    test('4 ならべかえ: the list is in order and the cards were swapped in a loop', () => {
        const swapped = createFacts();
        flagRun(swapped, {
            ops: [['control_repeat'], ['operator_gt'], ['data_replaceitemoflist'], ['data_replaceitemoflist']],
        });
        expect(evaluate('sort-l1-sort', swapped, cards([1, 3, 5, 7, 8]))).toBe(true);
        expect(evaluate('sort-l1-sort', swapped, cards([3, 7, 1, 5, 8]))).toBe(false);
        // adding the cards already in order does not pass
        const added = createFacts();
        flagRun(added, { ops: [['data_deletealloflist'], ...Array(5).fill(['data_addtolist'])] });
        expect(evaluate('sort-l1-sort', added, cards([1, 3, 5, 7, 8]))).toBe(false);
    });

    test('5 まん中から: finds 8 in 3 looks or fewer (one by one takes 5)', () => {
        const ops = [
            ['control_repeat_until'],
            ['control_if_else'],
            ['operator_lt'],
            ['data_itemoflist'],
            ['data_changevariableby'],
        ];
        const search = (count, runOps = ops) => {
            const facts = createFacts();
            flagRun(facts, { ops: runOps, answer: '8', variables: { 回数: count } });
            return evaluate('sort-l1-binary', facts);
        };
        expect(search(3)).toBe(true);
        expect(search(5)).toBe(false);
        // forgetting to count up keeps the count at 1, which must not pass as "3 looks or fewer"
        expect(search(1, ops.slice(0, -1))).toBe(false);
    });
});
