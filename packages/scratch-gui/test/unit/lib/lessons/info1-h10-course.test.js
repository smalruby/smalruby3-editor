/**
 * 高校の情報Ⅰのコース H10「計測データを読み取り、関係を調べよう」（#3689・EPIC #3617）の仕様。
 * 日本語タブ（共通テスト用プログラム表記）で、CSV の文字列を列ごとの配列に直す・折れ線グラフで見る・相関係数を求める・
 * 移動平均でならす・標準偏差でくらべる（言語は日本語・高 1）。
 * 答えと始めのプログラムを本物の VM で押して動かし、本物の見張り（attachGoalMonitor）が答えだけを「できた」にすること、
 * 表示する値とグラフの値、日本語モードの警告（添字の範囲の外など）が出ないことを確かめる。
 */
import VM from '@smalruby/scratch-vm';
import SmalrubyConsole from '@smalruby/scratch-vm/src/extensions/smalruby_console';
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
import { validateGoal } from '../../../../src/lib/lessons/goal';
import { attachGoalMonitor } from '../../../../src/lib/lessons/goal-monitor';
import { PUBLISHED_LESSON_IDS } from '../../../../src/lib/lessons/lesson-ids';
import { coursesForLibrary } from '../../../../src/lib/lessons/library-filter';
import { loadPrism } from '../../../../src/lib/prism-parser';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import { costume, insert, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const COURSE_ID = 'info1-h10-sensor-data';
const LESSON_ID = 'info1-h10-l1';
const ID = (name) => `${LESSON_ID}-${name}`;
const NAMES = ['csv', 'chart', 'correlation', 'smooth', 'deviation'];
const IDS = NAMES.map(ID);
const NOTE = '# すべての配列の添字は 1 から始まる。';
const challenge = (name) => findChallenge(ID(name)).challenge;

beforeAll(() => loadPrism());

describe('情報Ⅰ H10 "計測データを読み取り、関係を調べよう" (#3689)', () => {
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
        expect(PUBLISHED_LESSON_IDS.lessons).toContain(LESSON_ID);
        IDS.forEach((id) => expect(PUBLISHED_LESSON_IDS.challenges).toContain(id));
    });

    test('opens in the Japanese tab with the console extension', () => {
        NAMES.forEach((name) => {
            const setup = setupForChallenge(course, challenge(name));
            expect(setup.tab).toBe('japanese');
            expect(setup.rubyMode).toBe('dncl');
            expect(setup.extensions).toEqual(['smalrubyConsole']);
        });
    });

    test('has 3 required and 2 advanced challenges, allows the Japanese tab, and every challenge has a quiz', () => {
        expect(course.lessons.map((l) => l.id)).toEqual([LESSON_ID]);
        const [lesson] = course.lessons;
        expect(lesson.allowDnclMode).toBe(true);
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => Boolean(c.advanced))).toEqual([false, false, false, true, true]);
        lesson.challenges.forEach((c) => {
            expect(c.quiz).not.toBeNull();
            expect(validateGoal(c.goal)).toEqual([]);
        });
    });

    test('tells that the data is made up, not measured', () => {
        const KEY = `gui.lessons.course.${COURSE_ID}.description`;
        expect(ja[KEY]).toContain('本物の計測値ではない');
        expect(jaHira[KEY]).toContain('ほんものの けいそくちでは ない');
        expect(en[KEY]).toContain('not real measurements');
    });

    test('the programs are written in the Common Test notation, with indexes from 1', () => {
        course.lessons[0].challenges.forEach((c) => {
            [c.code, c.setup.code].forEach((ruby) => {
                const { dncl, errors } = rubyToDncl(ruby);
                expect(errors).toEqual([]);
                expect(dncl.split('\n')[0]).toBe(NOTE);
                expect(dnclToRuby(dncl).ruby).toBe(ruby);
            });
            // 吹き出しに出す日本語は、答えか始めのプログラムを日本語にしたものと同じ
            const shown = [rubyToDncl(c.code).dncl, rubyToDncl(c.setup.code).dncl];
            c.steps.filter((s) => s.ruby).forEach((s) => expect(shown).toContain(s.ruby));
        });
    });

    // [チャレンジ, ステップの番号, 指す行（文言の (NN) と同じ）, その行の文字]
    test.each([
        ['csv', 0, 10, 'Ninzu[i] = 整数(ji)'],
        ['csv', 1, 11, 'ji = ""'],
        ['chart', 0, 4, '折れ線グラフを表示する(Ninzu)'],
        ['chart', 1, 5, 'sa = Nodo[4] - Nodo[6]'],
        ['correlation', 0, 15, 'seki = seki + hensaX * hensaY'],
        ['correlation', 1, 18, 'soukan = seki / 平方根(nijouX * nijouY)'],
        ['smooth', 0, 5, 'Narashi[i] = Nodo[i + 1]'],
        ['smooth', 1, 5, 'Narashi[i] = (Nodo[i] + Nodo[i + 1] + Nodo[i + 2]) / 3'],
        ['deviation', 0, 13, 'nijouA = nijouA + (NodoA[i] - heikinA) * (NodoA[i] - heikinA)'],
        ['deviation', 1, 15, '表示する(平方根(nijouA / n))'],
    ])('the balloon of %s step %d points at the line %d, which it talks about', (name, index, line, text) => {
        const step = challenge(name).steps[index];
        expect(step.focus.line).toBe(line);
        expect(step.ruby.split('\n')[line - 1].trim()).toBe(text);
        const number = `(${String(line).padStart(2, '0')})`;
        [ja, jaHira, en].forEach((messages) => {
            expect(messages[`gui.lessons.challenge.${ID(name)}.step${index + 1}`]).toContain(number);
        });
    });

    // 授業のパソコン（1300×600）の日本語タブに出るのは 18 行目まで。見えていない行は吹き出しが指せず、プログラムにかぶる
    test('the balloons point at lines which the class PC shows without scrolling', () => {
        const lines = course.lessons[0].challenges.flatMap((c) =>
            c.steps.filter((s) => s.focus && s.focus.line).map((s) => s.focus.line),
        );
        expect(Math.max(...lines)).toBeLessThanOrEqual(18);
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

const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume('costume1')],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
});

describe('H10 programs and goals on the real VM (#3689)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    /**
     * Press the programs one after another in one project, as ▶ of the Japanese tab does, with the goal watched.
     * @param {string} name - The challenge.
     * @param {Array<string>} programs - The Ruby of each run.
     * @returns {Promise<{shown: Array, violations: Array<object>, satisfied: boolean}>} The lines and the charts shown
     *   (a chart is `[type, list, values]`), the warnings of the Japanese mode, and whether the goal was met.
     */
    const run = async (name, programs) => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        await vm.extensionManager.loadExtensionURL('smalrubyConsole');
        const sprite = vm.runtime.targets.find((t) => !t.isStage);
        vm.setEditingTarget(sprite.id);
        const shown = [];
        vm.runtime.on('SMALRUBY_CONSOLE_PRINT', (text) => shown.push(text));
        // グラフの命令はソースの実装を使う（手元の scratch-vm の dist は古いことがあり、グラフの命令が入っていない）
        const smalrubyConsole = new SmalrubyConsole(vm.runtime);
        vm.runtime._primitives.smalrubyConsole_chart = smalrubyConsole.chart.bind(smalrubyConsole);
        vm.runtime.on(SmalrubyConsole.CHART_EVENT, ({ type, name: list, values }) =>
            shown.push([type, list, values]),
        );
        const violations = [];
        vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => violations.push(e));
        RuntimeChecks.of(vm.runtime).setEnabled(true);
        let satisfied = false;
        attachGoalMonitor(vm, challenge(name).goal, () => {
            satisfied = true;
        });
        vm.start();
        for (const program of programs) {
            await insert(vm, sprite, program);
            const [top] = sprite.blocks.getScripts();
            vm.runtime.toggleScript(top, { target: sprite, stackClick: true });
            expect(await until(() => vm.runtime.threads.length === 0, 15000)).toBe(true);
            await sleep(50);
        }
        return { shown, violations, satisfied };
    };

    const NODO = [600, 900, 1100, 1200, 700, 500, 800, 1000];
    const NINZU = [20, 28, 30, 30, 12, 8, 26, 30];

    // [チャレンジ, 答えが見せるもの, 書きかえる前のプログラムが見せるもの]
    test.each([
        [
            'csv',
            ['20人 600ppm', '28人 900ppm', '30人 1100ppm', '30人 1200ppm'],
            ['20人 20600ppm', '28人 28900ppm', '30人 301100ppm', '30人 301200ppm'],
        ],
        ['chart', [['line', '_array_Nodo_', NODO], '700'], [['line', '_array_Ninzu_', NINZU], '400']],
        ['correlation', [expect.stringMatching(/^0\.866/)], ['13000']],
        [
            'smooth',
            [['line', '_array_Narashi_', [720, 740, 760, 780, 800, 820]]],
            [['line', '_array_Narashi_', [780, 680, 760, 840, 740, 820]]],
        ],
        ['deviation', ['200', '50'], ['800', '800']],
    ])(
        '%s: only the answer meets the goal, and neither program is warned about',
        async (name, answer, before) => {
            const answered = await run(name, [challenge(name).code]);
            expect(answered).toEqual({ shown: answer, violations: [], satisfied: true });
            quitVm(vm);
            const started = await run(name, [challenge(name).setup.code]);
            expect(started).toEqual({ shown: before, violations: [], satisfied: false });
        },
        30000,
    );

    // 記録はチャレンジのあいだ残るので、始めのプログラムの実行と、値だけを書いて見せた実行を合わせて、できたにしない
    test.each([
        ['csv', 'console.puts("30人 1200ppm")\n'],
        ['chart', 'console.puts(700)\n'],
        ['correlation', 'console.puts(0.866)\n'],
        ['smooth', '@_array_Narashi_ = [720, 740, 760, 780, 800, 820]\nconsole.line_chart(@_array_Narashi_)\n'],
        ['deviation', 'console.puts(200)\nconsole.puts(50)\n'],
    ])(
        '%s: showing the values without computing them is not done',
        async (name, byHand) => {
            const { satisfied } = await run(name, [challenge(name).setup.code, byHand]);
            expect(satisfied).toBe(false);
        },
        30000,
    );

    const edited = (name, from, to) => {
        const { code } = challenge(name);
        expect(code).toContain(from);
        return code.replace(from, to);
    };

    // 1-1 の「うまくいかないとき」に書いた置きちがい。人数も正しくならない
    test.each([
        ['above the line (10)', '      @_array_Ninzu_', '      @ji = ""\n      @_array_Ninzu_'],
        ['inside そうでなければ', '    else\n', '    else\n      @ji = ""\n'],
    ])(
        'csv: emptying ji %s loses the people too and is not done',
        async (where, from, to) => {
            const start = challenge('csv').setup.code;
            expect(start).toContain(from);
            const { shown, satisfied } = await run('csv', [start.replace(from, to)]);
            expect(shown[0]).toMatch(/^0人 /);
            expect(satisfied).toBe(false);
        },
        30000,
    );

    test('chart: the difference with the chart of the people is not done', async () => {
        const wrong = edited('chart', 'line_chart(@_array_Nodo_)', 'line_chart(@_array_Ninzu_)');
        expect((await run('chart', [wrong])).satisfied).toBe(false);
    }, 30000);

    test('correlation: the value rounded to two decimals, or square roots taken one by one, is also done', async () => {
        const rounded = edited('correlation', 'puts(@soukan)', 'puts((@soukan * 100).round / 100)');
        expect((await run('correlation', [rounded])).satisfied).toBe(true);
        quitVm(vm);
        const separate = edited(
            'correlation',
            'Math.sqrt(@nijouX * @nijouY)',
            '(Math.sqrt(@nijouX) * Math.sqrt(@nijouY))',
        );
        expect((await run('correlation', [separate])).satisfied).toBe(true);
    }, 30000);

    test('smooth: without the parentheses, only the last value is divided and it is not done', async () => {
        const { code } = challenge('smooth');
        const wrong = code.replace(/= \((.*)\) \/ 3/, '= $1 / 3');
        expect(wrong).not.toBe(code);
        const { satisfied } = await run('smooth', [wrong]);
        expect(satisfied).toBe(false);
    }, 30000);

    test('smooth: repeating as many times as the records goes out of the arrays and is warned about', async () => {
        const wrong = edited('smooth', '@_array_Narashi_.length', '@_array_Nodo_.length');
        expect((await run('smooth', [wrong])).violations).not.toEqual([]);
    }, 30000);

    test('deviation: forgetting to divide by n is not done', async () => {
        const wrong = challenge('deviation').code.replace(/ \/ @n\)\)/g, '))');
        expect(wrong).not.toBe(challenge('deviation').code);
        expect((await run('deviation', [wrong])).satisfied).toBe(false);
    }, 30000);
});

describe('the lessons library shows H10 only with the Japanese tab', () => {
    test('a Japanese locale shows the Japanese language; others do not', () => {
        expect(coursesForLibrary(COURSES, true).map((c) => c.id)).toContain(COURSE_ID);
        expect(coursesForLibrary(COURSES, false).map((c) => c.id)).not.toContain(COURSE_ID);
    });
});
