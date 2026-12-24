/**
 * 高校の情報Ⅰのコース H2「配列で合計・平均・最大・最小」（#3681・EPIC #3617）の仕様。
 * 日本語タブ（共通テスト用プログラム表記）で、添字が 1 から始まる 1 次元の配列を読み書きする（言語は日本語・高 1）。
 * goal はスクリプトの実行を記録して確かめ、答えのプログラムは本物の VM で動かして、求める値になること・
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
import { coursesForLibrary, libraryLanguages } from '../../../../src/lib/lessons/library-filter';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const COURSE_ID = 'info1-h2-array';
const IDS = [
    'info1-h2-l1-sum',
    'info1-h2-l1-average',
    'info1-h2-l1-min',
    'info1-h2-l1-min-index',
    'info1-h2-l1-previous',
];
const NOTE = '# すべての配列の添字は 1 から始まる。';
const challenge = (id) => findChallenge(id).challenge;
const PRINT = 'smalrubyConsole_print';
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

beforeAll(() => loadPrism());

describe('情報Ⅰ H2 "配列で合計・平均・最大・最小" (#3681)', () => {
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
            expect(setup.tab).toBe('japanese');
            expect(setup.rubyMode).toBe('dncl');
            expect(setup.extensions).toEqual(['smalrubyConsole']);
        });
    });

    test('has 3 required and 2 advanced challenges, allows the Japanese tab, and every challenge has a quiz', () => {
        expect(course.lessons.map((l) => l.id)).toEqual(['info1-h2-l1']);
        const [lesson] = course.lessons;
        expect(lesson.allowDnclMode).toBe(true);
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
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
            // 吹き出しに出す日本語は、日本語タブで書ける形で、Ruby の答えか始めのプログラムと同じ
            c.steps
                .filter((s) => s.ruby)
                .forEach((s) => {
                    const { ruby, errors } = dnclToRuby(s.ruby);
                    expect(errors || []).toEqual([]);
                    expect(ruby.startsWith(NOTE)).toBe(true);
                });
        });
        expect(rubyToDncl(challenge('info1-h2-l1-sum').code).dncl).toBe(
            `${NOTE}\nTensu = [7, 4, 9, 6, 4]\ngoukei = 0\n` +
                'i を 1 から 要素数(Tensu) まで 1 ずつ増やしながら繰り返す:\n    goukei = goukei + Tensu[i]\n表示する(goukei)\n',
        );
        expect(rubyToDncl(challenge('info1-h2-l1-previous').code).dncl).toContain(
            'もし Kion[i] > Kion[i - 1] ならば:',
        );
        expect(rubyToDncl(challenge('info1-h2-l1-min-index').code).dncl).toContain(
            'もし Tensu[i] <= Tensu[saisho] ならば:',
        );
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

describe('H2 goals', () => {
    test('1-1 sum: printed the sum 30 (not the scores one by one)', () => {
        expect(evaluate('info1-h2-l1-sum', [print(30)])).toBe(true);
        expect(evaluate('info1-h2-l1-sum', [print(7), print(4), print(9), print(6), print(4), print(0)])).toBe(false);
    });

    test('1-2 average: printed the average 6 (not the sum)', () => {
        expect(evaluate('info1-h2-l1-average', [print(6)])).toBe(true);
        expect(evaluate('info1-h2-l1-average', [print(30)])).toBe(false);
    });

    test('1-3 min: printed the minimum 4 with もし (not the maximum)', () => {
        expect(evaluate('info1-h2-l1-min', [['control_if'], print(4)])).toBe(true);
        expect(evaluate('info1-h2-l1-min', [['control_if_else'], print(4)])).toBe(true);
        expect(evaluate('info1-h2-l1-min', [['control_if'], print(9)])).toBe(false);
        expect(evaluate('info1-h2-l1-min', [print(4)])).toBe(false);
    });

    test('1-4 min index: printed the later index 5 (not the earlier 2, nor the minimum value 4)', () => {
        expect(evaluate('info1-h2-l1-min-index', [['control_if'], print(5)])).toBe(true);
        expect(evaluate('info1-h2-l1-min-index', [['control_if'], print(2)])).toBe(false);
        // 添字ではなく値を表示した（saisho = Tensu[i] や 表示する(Tensu[saisho])）ときは、できたにならない
        expect(evaluate('info1-h2-l1-min-index', [['control_if'], print(4)])).toBe(false);
    });

    test('1-5 previous: printed the count 3 with もし (not the changes)', () => {
        expect(evaluate('info1-h2-l1-previous', [['control_if'], print(3)])).toBe(true);
        expect(evaluate('info1-h2-l1-previous', [print(4), print(-1), print(4), print(0), print(2)])).toBe(false);
    });

    // 記録はチャレンジのあいだ残るので、別々の実行の動きを合わせて、できたにしない
    test.each([
        ['info1-h2-l1-min', [['control_if'], print(9)], [print(4)]],
        ['info1-h2-l1-min-index', [['control_if'], print(2)], [print(5)]],
        ['info1-h2-l1-previous', [['control_if'], print(2)], [print(3)]],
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

/**
 * Run the Ruby of a challenge (the Japanese tab's program, no hat) with the runtime checks on.
 * @param {VM} vm - The VM.
 * @param {string} ruby - The program.
 * @returns {Promise<{sprite: object, violations: Array<object>}>} The sprite and the warnings.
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
        .filter((line) => line && !line.startsWith('#') && !line.startsWith('console.puts'))
        .map((line) => `  ${line}`);
    const code = ['when_flag_clicked do', ...body, 'end'].join('\n');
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
    return { sprite, violations };
};
const valueOf = (sprite, name) => Number(sprite.lookupVariableByNameAndType(name, '').value);

describe('the answers give the values the goals wait for, in the real VM (#3681)', () => {
    let vm;

    beforeEach(() => {
        vm = new VM();
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    // [チャレンジ, 表示する変数, 答えの値, 書きかえる前の値（無ければ null）]
    test.each([
        ['info1-h2-l1-sum', 'goukei', 30, 0],
        ['info1-h2-l1-average', 'heikin', 6, null],
        ['info1-h2-l1-min', 'saisho', 4, null],
        ['info1-h2-l1-min-index', 'saisho', 5, 2],
        ['info1-h2-l1-previous', 'kaisu', 3, null],
    ])(
        '%s: %s is %d',
        async (id, name, answer, before) => {
            const answerRun = await run(vm, challenge(id).code);
            expect(valueOf(answerRun.sprite, name)).toBe(answer);
            expect(answerRun.violations).toEqual([]);
            // 答えのプログラムは、表示する行で、その変数を表示する
            expect(challenge(id).code).toContain(`console.puts(@${name})`);
            if (before !== null) {
                const startRunResult = await run(vm, challenge(id).setup.code);
                expect(valueOf(startRunResult.sprite, name)).toBe(before);
                expect(startRunResult.violations).toEqual([]);
            }
        },
        20000,
    );

    test('1-4: holding the value (saisho = Tensu[i]) instead of the index does not give the index 5', async () => {
        const wrong = challenge('info1-h2-l1-min-index').setup.code.replace(
            '@saisho = @i\n',
            '@saisho = @_array_Tensu_[@i - 1]\n',
        );
        expect(wrong).not.toBe(challenge('info1-h2-l1-min-index').setup.code);
        const { sprite, violations } = await run(vm, wrong);
        expect(valueOf(sprite, 'saisho')).toBe(4);
        expect(violations).toEqual([]);
    }, 20000);

    test('the maximum of the starting program of 1-3 is 9', async () => {
        const { sprite, violations } = await run(vm, challenge('info1-h2-l1-min').setup.code);
        expect(valueOf(sprite, 'saidai')).toBe(9);
        expect(violations).toEqual([]);
    }, 20000);
});

describe('the lessons library shows H2 only with the Japanese tab', () => {
    test('a Japanese locale shows the Japanese language; others do not', () => {
        expect(coursesForLibrary(COURSES, true).map((c) => c.id)).toContain(COURSE_ID);
        expect(coursesForLibrary(COURSES, false).map((c) => c.id)).not.toContain(COURSE_ID);
        expect(libraryLanguages(coursesForLibrary(COURSES, false))).toEqual([LANGUAGES.BLOCKS, LANGUAGES.RUBY]);
    });
});
