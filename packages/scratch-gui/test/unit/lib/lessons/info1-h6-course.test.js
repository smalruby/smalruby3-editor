/**
 * 高校の情報Ⅰのコース H6「リストでデータを探して整理しよう」（#3685・EPIC #3617）の仕様。
 * 日本語タブ（共通テスト用プログラム表記）で、配列（リスト）のデータを番号で探す・2 つの表を番号で対応づける・
 * 人口で割ってくらべる・欠ける値を除く・並べ替えて中央値と四分位数を出す（言語は日本語・高 1）。
 * goal はスクリプトの実行を記録して確かめ、答えのプログラムは本物の VM で動かして、表示する値になること・
 * 書きかえる前のプログラムでは値が違うこと・日本語モードの警告（添字の範囲の外など）が出ないことを確かめる。
 */
import VM from '@smalruby/scratch-vm';
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    SUBJECTS,
    findChallenge,
    findCourse,
    validateCourse,
} from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import { PUBLISHED_LESSON_IDS } from '../../../../src/lib/lessons/lesson-ids';
import { coursesForLibrary } from '../../../../src/lib/lessons/library-filter';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const COURSE_ID = 'info1-h6-list-data';
const IDS = [
    'info1-h6-l1-search',
    'info1-h6-l1-join',
    'info1-h6-l1-missing',
    'info1-h6-l1-median',
    'info1-h6-l1-quartile',
];
const NOTE = '# すべての配列の添字は 1 から始まる。';
const challenge = (id) => findChallenge(id).challenge;
const PRINT = 'smalrubyConsole_print';
const REPLACE = 'data_replaceitemoflist';
// 日本語タブの ▶・緑の旗は、ハットの無いプログラムを押して動かす
const CLICK = { stackClick: true };

// 何回か続けて動かしたときの判定（記録はチャレンジのあいだ残る）
const evaluateRuns = (id, runs) => {
    const facts = createFacts();
    runs.forEach((ops) => {
        const run = startRun(facts, { trigger: CLICK, targetId: 'cat' });
        ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
    });
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: 'japanese' } }).satisfied;
};
const evaluate = (id, ops) => evaluateRuns(id, [ops]);
const print = (text) => [PRINT, { TEXT: text }];
const replace = () => [REPLACE, {}];
// 並べ替えのくり返しで、入れかえ（配列の要素の置きかえ）を何回か動かした
const swaps = (n) => Array.from({ length: n }, replace);

beforeAll(() => loadPrism());

describe('情報Ⅰ H6 "リストでデータを探して整理しよう" (#3685)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Japanese (DNCL) course in the category basics, for 高 1 informatics', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.DNCL);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [10, 10], subject: SUBJECTS.INFORMATICS });
        expect(validateCourse(course)).toEqual([]);
    });

    test('is published (the course, the lesson and every challenge)', () => {
        expect(PUBLISHED_LESSON_IDS.courses).toContain(COURSE_ID);
        expect(PUBLISHED_LESSON_IDS.lessons).toContain('info1-h6-l1');
        IDS.forEach((id) => expect(PUBLISHED_LESSON_IDS.challenges).toContain(id));
    });

    test('opens in the Japanese tab with the console extension', () => {
        IDS.forEach((id) => {
            const setup = setupForChallenge(course, challenge(id));
            expect(setup.tab).toBe('japanese');
            expect(setup.rubyMode).toBe('dncl');
            expect(setup.extensions).toEqual(['smalrubyConsole']);
        });
    });

    test('has 3 required and 2 advanced challenges, allows the Japanese tab, and every challenge has a quiz', () => {
        expect(course.lessons.map((l) => l.id)).toEqual(['info1-h6-l1']);
        const [lesson] = course.lessons;
        expect(lesson.allowDnclMode).toBe(true);
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => Boolean(c.advanced))).toEqual([false, false, false, true, true]);
        lesson.challenges.forEach((c) => {
            expect(c.quiz).not.toBeNull();
            expect(validateGoal(c.goal)).toEqual([]);
        });
    });

    test('the programs are written in the Common Test notation, with indexes from 1', () => {
        course.lessons[0].challenges.forEach((c) => {
            [c.code, c.setup.code].forEach((ruby) => {
                const { dncl, errors } = rubyToDncl(ruby);
                expect(errors).toEqual([]);
                // 冒頭の説明文で、添字は 1 から始まる
                expect(dncl.split('\n')[0]).toBe(NOTE);
                expect(dnclToRuby(dncl).ruby).toBe(ruby);
            });
            // 吹き出しに出す日本語は、日本語タブで書ける形で、Ruby の答えか始めのプログラムを日本語にしたものと同じ
            const shown = [rubyToDncl(c.code).dncl, rubyToDncl(c.setup.code).dncl];
            c.steps
                .filter((s) => s.ruby)
                .forEach((s) => {
                    const { ruby, errors } = dnclToRuby(s.ruby);
                    expect(errors || []).toEqual([]);
                    expect(ruby.startsWith(NOTE)).toBe(true);
                    expect(shown).toContain(s.ruby);
                });
        });
        // 1-1: 3 件目の記録ではなく、町の番号が 3 の記録を探す
        expect(rubyToDncl(challenge('info1-h6-l1-search').setup.code).dncl).toContain('表示する(Kashi[3])');
        expect(rubyToDncl(challenge('info1-h6-l1-search').code).dncl).toContain('もし Machi[i] == 3 ならば:');
        // 1-2: 町の番号で人口の表を引いて、人口でわる
        expect(rubyToDncl(challenge('info1-h6-l1-join').code).dncl).toContain('hitori = Kashi[i] / Jinko[Machi[i]]');
        // 1-3: 欠けた値（-1）を除く
        expect(rubyToDncl(challenge('info1-h6-l1-missing').code).dncl).toContain('もし Akarusa[i] != -1 ならば:');
        // 1-4: 並べ替えたあとの真ん中
        expect(rubyToDncl(challenge('info1-h6-l1-median').code).dncl).toContain('表示する(Jikan[(n + 1) ÷ 2])');
    });

    // [チャレンジ, ステップの番号, その行にあるはずの文字]
    test.each([
        ['info1-h6-l1-search', 0, '表示する(Kashi[3])'],
        ['info1-h6-l1-search', 1, 'もし Machi[i] == 3 ならば:'],
        ['info1-h6-l1-join', 0, 'Jinko = [20, 50, 10, 40, 30]'],
        ['info1-h6-l1-join', 1, 'hitori = Kashi[i] / Jinko[Machi[i]]'],
        ['info1-h6-l1-missing', 0, 'Akarusa = [30, 40, -1, 50, -1, 40]'],
        ['info1-h6-l1-missing', 1, 'もし Akarusa[i] != -1 ならば:'],
        ['info1-h6-l1-median', 0, 'もし Jikan[j] > Jikan[j + 1] ならば:'],
        ['info1-h6-l1-median', 1, '表示する(Jikan[(n + 1) ÷ 2])'],
        ['info1-h6-l1-quartile', 0, '表示する(Jikan[(n + 1) ÷ 2])'],
        ['info1-h6-l1-quartile', 1, '表示する(Jikan[2])'],
    ])('the balloon of %s step %d points at the line of %s', (id, index, text) => {
        const step = challenge(id).steps[index];
        expect(step.ruby.split('\n')[step.focus.line - 1]).toContain(text);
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
        collect(course.lessons);
        collect(course.name);
        collect(course.description);
        expect(ids.length).toBeGreaterThan(50);
        ids.forEach((id) => {
            expect([id, typeof ja[id]]).toEqual([id, 'string']);
            expect([id, typeof jaHira[id]]).toEqual([id, 'string']);
            expect([id, typeof en[id]]).toEqual([id, 'string']);
        });
    });
});

describe('H6 goals', () => {
    test('1-1 search: printed the books of town 3 (40) with もし (not the 3rd record, 45)', () => {
        expect(evaluate('info1-h6-l1-search', [['control_if'], print(40)])).toBe(true);
        expect(evaluate('info1-h6-l1-search', [['control_if_else'], print(40)])).toBe(true);
        expect(evaluate('info1-h6-l1-search', [print(45)])).toBe(false);
        // 探さずに 1 件目を表示しても、できたにならない
        expect(evaluate('info1-h6-l1-search', [print(40)])).toBe(false);
    });

    test('1-2 join: printed town 3 with もし and a division (not town 2 by the raw books, nor town 5 by the record order)', () => {
        expect(evaluate('info1-h6-l1-join', [['control_if'], ['operator_divide'], print(3)])).toBe(true);
        expect(evaluate('info1-h6-l1-join', [['control_if'], print(2)])).toBe(false);
        expect(evaluate('info1-h6-l1-join', [['control_if'], ['operator_divide'], print(5)])).toBe(false);
        // 人口でわらずに町の番号 3 を表示しても、できたにならない
        expect(evaluate('info1-h6-l1-join', [['control_if'], print(3)])).toBe(false);
    });

    test('1-3 missing: printed the average without the missing values (40) with もし', () => {
        expect(evaluate('info1-h6-l1-missing', [['control_if'], print(40)])).toBe(true);
        expect(evaluate('info1-h6-l1-missing', [print(158 / 6)])).toBe(false);
        expect(evaluate('info1-h6-l1-missing', [print(40)])).toBe(false);
    });

    test('1-4 median: printed the median 75 after the sort (not the minimum 30, nor 75 without sorting)', () => {
        expect(evaluate('info1-h6-l1-median', [['control_if'], ...swaps(10), print(75)])).toBe(true);
        expect(evaluate('info1-h6-l1-median', [['control_if'], ...swaps(10), print(30)])).toBe(false);
        // 並べ替えずに、もとの 7 番目（75）を表示しても、できたにならない
        expect(evaluate('info1-h6-l1-median', [['control_if'], print(75)])).toBe(false);
    });

    test('1-5 quartile: printed the 1st and the 3rd quartiles (40 and 120) after the sort', () => {
        expect(evaluate('info1-h6-l1-quartile', [['control_if'], ...swaps(10), print(40), print(120)])).toBe(true);
        expect(evaluate('info1-h6-l1-quartile', [['control_if'], ...swaps(10), print(75)])).toBe(false);
        expect(evaluate('info1-h6-l1-quartile', [['control_if'], ...swaps(10), print(40)])).toBe(false);
        expect(evaluate('info1-h6-l1-quartile', [['control_if'], print(40), print(120)])).toBe(false);
    });

    // 記録はチャレンジのあいだ残るので、別々の実行の動きを合わせて、できたにしない
    test.each([
        ['info1-h6-l1-search', [['control_if'], print(45)], [print(40)]],
        ['info1-h6-l1-join', [['control_if'], ['operator_divide'], print(5)], [print(3)]],
        ['info1-h6-l1-missing', [['control_if'], print(158 / 6)], [print(40)]],
        ['info1-h6-l1-median', [['control_if'], ...swaps(10), print(30)], [print(75)]],
        ['info1-h6-l1-quartile', [['control_if'], ...swaps(10), print(75)], [print(40), print(120)]],
    ])('%s: running the commands and showing the value in separate runs is not done', (id, tried, byHand) => {
        expect(evaluateRuns(id, [tried, byHand])).toBe(false);
        // そのあとで正しく直せば、できたになる
        expect(evaluateRuns(id, [tried, byHand, [...tried, ...byHand]])).toBe(true);
    });
});

const costume = {
    name: 'costume1',
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};
const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// テストの VM にはコンソールの拡張機能が無いので、表示する値は配列 Hyouji に足して集める
const OUT = '@_array_Hyouji_';

/**
 * Run the Ruby of a challenge (the Japanese tab's program, no hat) with the runtime checks on.
 * @param {VM} vm - The VM.
 * @param {string} ruby - The program.
 * @returns {Promise<{printed: Array<number>, violations: Array<object>}>} What it printed, and the warnings.
 */
const run = async (vm, ruby) => {
    await vm.loadProject({
        targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
    vm.setEditingTarget(sprite.id);
    const body = ruby
        .split('\n')
        .filter((line) => line && !line.startsWith('#'))
        .map((line) => `  ${line.replace('console.puts(', `${OUT}.push(`)}`);
    const code = ['when_flag_clicked do', `  ${OUT} = []`, ...body, 'end'].join('\n');
    const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
    expect(converter.errors).toEqual([]);
    await converter.apply();
    const violations = [];
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => violations.push(e));
    RuntimeChecks.of(vm.runtime).setEnabled(true);
    vm.start();
    vm.greenFlag();
    // スクリプトが終わるまで待つ（決まった時間だけ待つと、混んだ CI では短すぎることがある・#3677 と同じ）
    const deadline = Date.now() + 15000;
    while (vm.runtime.threads.length > 0 && Date.now() < deadline) {
        await sleep(20);
    }
    expect(vm.runtime.threads).toEqual([]);
    RuntimeChecks.of(vm.runtime).setEnabled(false);
    const list = sprite.lookupVariableByNameAndType('_array_Hyouji_', 'list');
    return { printed: list.value.map(Number), violations };
};

describe('the answers print the values the goals wait for, in the real VM (#3685)', () => {
    let vm;

    beforeEach(() => {
        vm = new VM();
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    // [チャレンジ, 答えが表示する値, 書きかえる前のプログラムが表示する値]
    test.each([
        ['info1-h6-l1-search', [40], [45]],
        ['info1-h6-l1-join', [3], [2]],
        ['info1-h6-l1-missing', [40], [158 / 6]],
        ['info1-h6-l1-median', [75], [30]],
        ['info1-h6-l1-quartile', [40, 120], [75]],
    ])(
        '%s prints %j (the starting program prints %j)',
        async (id, answer, before) => {
            const answerRun = await run(vm, challenge(id).code);
            expect(answerRun.printed).toEqual(answer);
            expect(answerRun.violations).toEqual([]);
            const startRun2 = await run(vm, challenge(id).setup.code);
            expect(startRun2.printed).toEqual(before);
            expect(startRun2.violations).toEqual([]);
        },
        20000,
    );

    test('1-2: dividing by the population of the record order (Jinko[i]) gives town 5, not town 3', async () => {
        const answer = challenge('info1-h6-l1-join').code;
        const wrong = answer.replace('@_array_Jinko_[@_array_Machi_[@i - 1] - 1]', '@_array_Jinko_[@i - 1]');
        expect(wrong).not.toBe(answer);
        const { printed, violations } = await run(vm, wrong);
        expect(printed).toEqual([5]);
        expect(violations).toEqual([]);
    }, 20000);

    test('1-4: without the sort, the middle of the records is 200, not the median 75', async () => {
        const answer = challenge('info1-h6-l1-median').code;
        const unsorted = answer.replace(/@i = 1\nwhile[\s\S]*?\n {2}@i \+= 1\nend\n/, '');
        expect(unsorted).not.toBe(answer);
        const { printed } = await run(vm, unsorted);
        expect(printed).toEqual([200]);
    }, 20000);
});

describe('the lessons library shows H6 only with the Japanese tab', () => {
    test('a Japanese locale shows the Japanese language; others do not', () => {
        expect(coursesForLibrary(COURSES, true).map((c) => c.id)).toContain(COURSE_ID);
        expect(coursesForLibrary(COURSES, false).map((c) => c.id)).not.toContain(COURSE_ID);
    });
});
