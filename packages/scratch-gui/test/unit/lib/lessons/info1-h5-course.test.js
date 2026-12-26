/**
 * 高校の情報Ⅰのコース H5「乱数でシミュレーションしよう」（#3684・EPIC #3617）の仕様。
 * 日本語タブ（共通テスト用プログラム表記）で、乱数・度数（リストに数える）・待ち行列（時間の流れのモデル）・値を変えて
 * 結果を比べる形を書く。スクリプトの実行を答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。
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
    findChallenge,
    findCourse,
    validateCourse,
} from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import { loadPrism } from '../../../../src/lib/prism-parser';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'info1-h5-random-simulation';
const IDS = ['info1-h5-l1-dice', 'info1-h5-l1-count', 'info1-h5-l1-queue', 'info1-h5-l1-compare'];
const challenge = (id) => findChallenge(id).challenge;
const PRINT = 'smalrubyConsole_print';
// 日本語タブの ▶・緑の旗は、ハットの無いプログラムを押して動かす
const CLICK = { stackClick: true };

// ops は 1 回の実行（▶ を 1 回押した）で動いたブロック。[opcode, args, 回数]
const evaluate = (id, ops, { variables = [] } = {}) => {
    const facts = createFacts();
    const run = startRun(facts, { trigger: CLICK, targetId: 'cat' });
    ops.forEach(([opcode, args = {}, times = 1]) => {
        for (let i = 0; i < times; i += 1) recordExecution(facts, run, opcode, args);
    });
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: 'japanese' }, variables }).satisfied;
};
const print = (text) => [PRINT, { TEXT: text }];
const variable = (name, value) => ({ name, value, type: '', isStage: false });

beforeAll(() => loadPrism());

describe('情報Ⅰ H5 "乱数でシミュレーションしよう" (#3684)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Japanese (DNCL) course in the category basics, for 高 1 informatics, after H0', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.DNCL);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [10, 10], subject: SUBJECTS.INFORMATICS });
        expect(validateCourse(course)).toEqual([]);
        expect(COURSES.indexOf(course)).toBeGreaterThan(COURSES.indexOf(findCourse('info1-h0-japanese-tab')));
    });

    test('opens every challenge in the Japanese tab with the console extension', () => {
        IDS.forEach((id) => {
            const setup = setupForChallenge(course, challenge(id));
            expect(setup.rubyMode).toBe('dncl');
            expect(setup.tab).toBe('japanese');
            expect(setup.extensions).toEqual(['smalrubyConsole']);
        });
    });

    test('lesson 1 has 3 required and 1 advanced challenges, allows the Japanese tab, and every challenge has a quiz', () => {
        expect(courseLessons(course).map((l) => l.id)).toEqual(['info1-h5-l1']);
        const [lesson] = course.lessons;
        expect(lesson.allowDnclMode).toBe(true);
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
        lesson.challenges.forEach((c) => {
            expect(c.quiz).not.toBeNull();
            expect(validateGoal(c.goal)).toEqual([]);
        });
    });

    test('the programs are written in the Common Test notation in the Japanese tab', () => {
        course.lessons[0].challenges.forEach((c) => {
            [c.code, c.setup && c.setup.code].filter(Boolean).forEach((ruby) => {
                const { dncl, errors } = rubyToDncl(ruby);
                expect(errors).toEqual([]);
                expect(dnclToRuby(dncl).ruby).toBe(ruby);
            });
            // 吹き出しに出す日本語は、答えのプログラムを日本語タブで見た形そのもの
            const hinted = c.steps.filter((s) => s.ruby);
            expect(hinted.length).toBeGreaterThan(0);
            hinted.forEach((s) => expect(s.ruby).toBe(rubyToDncl(c.code).dncl));
        });
        expect(rubyToDncl(challenge('info1-h5-l1-dice').code).dncl).toBe('表示する(乱数(6) + 1)\n');
    });

    test('the queue programs model the time with a loop over minutes and compare the arrival rate', () => {
        const queue = rubyToDncl(challenge('info1-h5-l1-queue').code).dncl;
        expect(queue).toContain('kuru = 4\n');
        expect(queue).toContain('fun を 1 から 60 まで 1 ずつ増やしながら繰り返す:\n');
        const compare = rubyToDncl(challenge('info1-h5-l1-compare').code).dncl;
        expect(compare).toContain('kuru を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n');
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
        collect(course.description);
        expect(ids.length).toBeGreaterThan(30);
        ids.forEach((id) => {
            expect([id, typeof ja[id]]).toEqual([id, 'string']);
            expect([id, typeof jaHira[id]]).toEqual([id, 'string']);
            expect([id, typeof en[id]]).toEqual([id, 'string']);
        });
    });
});

describe('H5 goals', () => {
    test('1-1 dice: printed a number from 1 to 6 made with 乱数 + 1', () => {
        // 乱数(6) は「0 から 5 までの乱数」のブロック（引数は数の入力欄の文字）
        const random6 = ['operator_random', { FROM: '0', TO: '5' }];
        const dice = (n) => evaluate('info1-h5-l1-dice', [random6, ['operator_add'], print(n)]);
        expect(dice(1)).toBe(true);
        expect(dice(6)).toBe(true);
        expect(dice(7)).toBe(false);
        // 書きかえる前の 乱数(6)（0〜5）だけでは、+ 1 が動いていない
        expect(evaluate('info1-h5-l1-dice', [random6, print(3)])).toBe(false);
        // 乱数(6 + 1)（0〜6）は + が動いて 1〜6 を表示することもあるが、乱数の範囲が 0〜6 なので通さない
        expect(
            evaluate('info1-h5-l1-dice', [['operator_random', { FROM: '0', TO: 6 }], ['operator_add'], print(3)]),
        ).toBe(false);
    });

    test('1-2 count: counted 600 throws or more in one run and printed the counts', () => {
        const counted = (n) =>
            evaluate('info1-h5-l1-count', [
                ['operator_random', {}, n],
                ['data_replaceitemoflist', {}, n],
                [PRINT, {}, 6],
            ]);
        expect(counted(600)).toBe(true);
        expect(counted(1000)).toBe(true);
        expect(counted(60)).toBe(false);
    });

    test('1-3 queue: changed kuru to 4 or more and ran the simulation', () => {
        const ran = [['control_repeat_until', {}, 60], ['operator_random', {}, 100], print(3)];
        expect(evaluate('info1-h5-l1-queue', ran, { variables: [variable('kuru', 4)] })).toBe(true);
        expect(evaluate('info1-h5-l1-queue', ran, { variables: [variable('kuru', 3)] })).toBe(false);
        expect(evaluate('info1-h5-l1-queue', [], { variables: [variable('kuru', 4)] })).toBe(false);
        // くり返し（60 分）が動かずに表示しただけでは通さない
        expect(evaluate('info1-h5-l1-queue', [print(3)], { variables: [variable('kuru', 4)] })).toBe(false);
    });

    test('1-4 compare: printed the result of 5 settings in one run', () => {
        const loop = ['control_repeat_until', {}, 300];
        expect(
            evaluate('info1-h5-l1-compare', [loop, ['operator_random', {}, 600], [PRINT, { TEXT: '1: 0' }, 5]]),
        ).toBe(true);
        // 「表示する」を 5 行書くだけでは通さない
        expect(evaluate('info1-h5-l1-compare', [[PRINT, { TEXT: '1: 0' }, 5]])).toBe(false);
        // もとの 60 分のまね（くり返しと乱数 60〜120 回）を 1 回動かして、「表示する(saidai)」を 5 行書いただけでも通さない
        expect(
            evaluate('info1-h5-l1-compare', [
                ['control_repeat_until', {}, 61],
                ['operator_random', {}, 120],
                [PRINT, { TEXT: 3 }, 5],
            ]),
        ).toBe(false);
        expect(evaluate('info1-h5-l1-compare', [['operator_random', {}, 120], print(2)])).toBe(false);
    });
});
