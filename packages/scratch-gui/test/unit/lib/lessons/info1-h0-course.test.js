/**
 * 高校の情報Ⅰのコース H0「日本語タブをたんけんしよう」（#3679・EPIC #3617）の仕様。
 * 日本語タブで書く最初のコース（言語は日本語・高 1）。入口はじゅんびチェックで 2 つに分け、レッスン 1 は日本語タブの部分を
 * 1 つずつさわる。スクリプトの実行を答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。
 */
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    SUBJECTS,
    courseLessons,
    courseReadinessCheck,
    findChallenge,
    findCourse,
    validateCourse,
} from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import { HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import { coursesForLibrary, libraryLanguages } from '../../../../src/lib/lessons/library-filter';
import { loadPrism } from '../../../../src/lib/prism-parser';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'info1-h0-japanese-tab';
const IDS = [
    'info1-h0-l1-open',
    'info1-h0-l1-run',
    'info1-h0-l1-edit',
    'info1-h0-l1-command-list',
    'info1-h0-l1-loop',
];
const challenge = (id) => findChallenge(id).challenge;
const PRINT = 'smalrubyConsole_print';
// 日本語タブの ▶・緑の旗は、ハットの無いプログラムを押して動かす
const CLICK = { stackClick: true };

// 何回か続けて動かしたときの判定（記録はチャレンジのあいだ残る）
const evaluateRuns = (id, runs, { tab = 'japanese' } = {}) => {
    const facts = createFacts();
    runs.forEach((ops) => {
        const run = startRun(facts, { trigger: CLICK, targetId: 'cat' });
        ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
    });
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: tab } }).satisfied;
};
const evaluate = (id, ops, options) => evaluateRuns(id, [ops], options);
const print = (text) => [PRINT, { TEXT: text }];

beforeAll(() => loadPrism());

describe('情報Ⅰ H0 "日本語タブをたんけんしよう" (#3679)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Japanese (DNCL) course in the category basics, for 高 1 informatics', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.DNCL);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [10, 10], subject: SUBJECTS.INFORMATICS });
        expect(validateCourse(course)).toEqual([]);
    });

    test('opens in the Japanese tab with the console extension', () => {
        IDS.forEach((id) => {
            const setup = setupForChallenge(course, challenge(id));
            expect(setup.rubyMode).toBe('dncl');
            expect(setup.extensions).toEqual(['smalrubyConsole']);
        });
        // 1-1 はブロックと見比べるので、コードタブで始める
        expect(setupForChallenge(course, challenge('info1-h0-l1-open')).tab).toBe('code');
        expect(setupForChallenge(course, challenge('info1-h0-l1-run')).tab).toBe('japanese');
    });

    test('splits the two entrances with a readiness check on the blocks basics (lesson 0, warmup)', () => {
        const check = courseReadinessCheck(course);
        expect(check.id).toBe('info1-h0-l0-readiness');
        expect(course.warmupLessons.map((l) => l.id)).toEqual(['info1-h0-l0']);
        expect(course.baseChallenges).toEqual([
            'blocks-l1-click-say',
            'blocks-l1-repeat',
            'blocks-l1-if',
            'blocks-l1-count',
        ]);
        course.baseChallenges.forEach((id) => expect(findChallenge(id).course.language).toBe(LANGUAGES.BLOCKS));
        expect(check.readinessCheck.questions.map((q) => q.baseChallengeId)).toEqual(course.baseChallenges);
        // じゅんびチェックもコースの既定の日本語タブで開くので、日本語タブに鍵をかけない（ルビータブへはじかれない）
        expect(course.warmupLessons[0].allowDnclMode).toBe(true);
        expect(setupForChallenge(course, check).tab).toBe('japanese');
    });

    test('lesson 1 has 3 required and 2 advanced challenges, allows the Japanese tab, and every challenge has a quiz', () => {
        const lesson = course.lessons[0];
        expect(courseLessons(course).map((l) => l.id)).toEqual(['info1-h0-l0', 'info1-h0-l1']);
        expect(lesson.allowDnclMode).toBe(true);
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        lesson.challenges.forEach((c) => {
            expect(c.quiz).not.toBeNull();
            expect(validateGoal(c.goal)).toEqual([]);
        });
    });

    test('the programs are written in the Common Test notation in the Japanese tab', () => {
        courseLessons(course)[1].challenges.forEach((c) => {
            [c.code, c.setup && c.setup.code].filter(Boolean).forEach((ruby) => {
                const { dncl, errors } = rubyToDncl(ruby);
                expect(errors).toEqual([]);
                expect(dnclToRuby(dncl).ruby).toBe(ruby);
            });
            // 吹き出しに出す日本語は、日本語タブで書ける形
            c.steps.filter((s) => s.ruby).forEach((s) => expect(dnclToRuby(s.ruby).errors || []).toEqual([]));
        });
        expect(rubyToDncl(challenge('info1-h0-l1-open').code).dncl).toBe('表示する("こんにちは")\n');
    });

    test('all messages resolve in en / ja / ja-Hira', () => {
        const ids = [];
        const collect = (value) => {
            if (!value || typeof value !== 'object') return;
            if (typeof value.id === 'string' && 'defaultMessage' in value) {
                ids.push(value.id);
                return;
            }
            Object.values(value).forEach(collect);
        };
        collect(courseLessons(course));
        collect(course.name);
        expect(ids.length).toBeGreaterThan(50);
        ids.forEach((id) => {
            expect([id, typeof ja[id]]).toEqual([id, 'string']);
            expect([id, typeof jaHira[id]]).toEqual([id, 'string']);
            expect([id, typeof en[id]]).toEqual([id, 'string']);
        });
    });
});

describe('H0 goals', () => {
    test('1-1 open: printed "こんにちは" in the Japanese tab', () => {
        expect(evaluate('info1-h0-l1-open', [print('こんにちは')])).toBe(true);
        expect(evaluate('info1-h0-l1-open', [print('こんにちは')], { tab: 'code' })).toBe(false);
        expect(evaluate('info1-h0-l1-open', [])).toBe(false);
    });

    test('1-1 points at the Japanese tab first and moves on when it is opened', () => {
        const [first] = challenge('info1-h0-l1-open').steps;
        expect(first.target).toBe(HINT_TARGETS.JAPANESE_TAB);
        expect(first.advanceOn).toEqual({ tab: 'japanese' });
    });

    test('1-2 run: ran to the last line', () => {
        expect(evaluate('info1-h0-l1-run', [print('おはよう'), print('こんにちは'), print('こんばんは')])).toBe(true);
        expect(evaluate('info1-h0-l1-run', [print('おはよう')])).toBe(false);
    });

    test('1-3 edit: printed words other than "こんにちは"', () => {
        expect(evaluate('info1-h0-l1-edit', [print('はじめまして')])).toBe(true);
        expect(evaluate('info1-h0-l1-edit', [print('こんにちは')])).toBe(false);
    });

    test('1-4 command list: printed "合格" inside もし', () => {
        expect(evaluate('info1-h0-l1-command-list', [print(80), ['control_if'], print('合格')])).toBe(true);
        expect(evaluate('info1-h0-l1-command-list', [print(80), ['control_if_else'], print('合格')])).toBe(true);
        expect(evaluate('info1-h0-l1-command-list', [print(80)])).toBe(false);
        expect(evaluate('info1-h0-l1-command-list', [print('合格')])).toBe(false);
    });

    test('1-5 loop: printed up to 10', () => {
        const upTo = (n) => Array.from({ length: n }, (_, i) => print(i + 1));
        expect(evaluate('info1-h0-l1-loop', [['control_repeat_until'], ...upTo(10)])).toBe(true);
        expect(evaluate('info1-h0-l1-loop', [['control_repeat_until'], ...upTo(5)])).toBe(false);
        // くり返しを使わずに 表示する(10) を書いただけでは通さない
        expect(evaluate('info1-h0-l1-loop', [print(10)])).toBe(false);
    });

    // 記録はチャレンジのあいだ残るので、別々の実行の動きを合わせて、できたにしない
    test.each([
        ['info1-h0-l1-command-list', [print(80), ['control_if']], [print('合格')]],
        ['info1-h0-l1-command-list', [print(80), ['control_if_else']], [print('合格')]],
        ['info1-h0-l1-loop', [['control_repeat_until'], print(5)], [print(10)]],
    ])('%s: running the commands and showing the value in separate runs is not done', (id, tried, byHand) => {
        expect(evaluateRuns(id, [tried, byHand])).toBe(false);
        // そのあとで正しく直せば、できたになる
        expect(evaluateRuns(id, [tried, byHand, [...tried, ...byHand]])).toBe(true);
    });
});

describe('the lessons library hides the Japanese courses without the Japanese tab (#3679)', () => {
    test('a Japanese locale shows the Japanese language; others do not', () => {
        expect(libraryLanguages(coursesForLibrary(COURSES, true))).toContain(LANGUAGES.DNCL);
        expect(libraryLanguages(coursesForLibrary(COURSES, false))).toEqual([LANGUAGES.BLOCKS, LANGUAGES.RUBY]);
    });
});
