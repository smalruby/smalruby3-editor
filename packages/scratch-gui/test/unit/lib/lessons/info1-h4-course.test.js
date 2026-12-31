/**
 * 高校の情報Ⅰのコース H4「関数で整理し、テストで確かめる」（#3683・EPIC #3617）の仕様。
 * 日本語タブ（共通テスト用プログラム表記）で、問題文で用意された関数を `関数 名前(引数):` で定義して使い、
 * 期待する値とくらべるテストで確かめる（言語は日本語・高 1）。
 * 答えのプログラムと始めのプログラムを本物の VM で動かし、実行の記録（vm-execution-hook）から goal を判定して、
 * 答えはできたになり、始めのプログラムはできたにならないこと・日本語モードの警告が出ないことを確かめる。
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
import { hookOpcodeExecution } from '../../../../src/lib/lessons/vm-execution-hook';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const COURSE_ID = 'info1-h4-function';
const IDS = [
    'info1-h4-l1-define',
    'info1-h4-l1-test',
    'info1-h4-l1-use',
    'info1-h4-l1-boundary',
    'info1-h4-l1-combine',
];
const NOTE = '# すべての配列の添字は 1 から始まる。';
const challenge = (id) => findChallenge(id).challenge;
// 日本語タブの ▶・緑の旗は、ハットの無いプログラムを押して動かす
const CLICK = { stackClick: true };

beforeAll(() => loadPrism());

describe('情報Ⅰ H4 "関数で整理し、テストで確かめる" (#3683)', () => {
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
        expect(course.lessons.map((l) => l.id)).toEqual(['info1-h4-l1']);
        const [lesson] = course.lessons;
        expect(lesson.allowDnclMode).toBe(true);
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        lesson.challenges.forEach((c) => {
            expect(c.quiz).not.toBeNull();
            expect(validateGoal(c.goal)).toEqual([]);
        });
    });

    test('the programs are written in the Common Test notation, with the functions defined by `関数`', () => {
        course.lessons[0].challenges.forEach((c) => {
            [c.code, c.setup.code].forEach((ruby) => {
                const { dncl, errors } = rubyToDncl(ruby);
                expect(errors).toEqual([]);
                expect(dncl.split('\n')[0]).toBe(NOTE);
                // 問題文で用意された関数を、自分で定義している（関数の定義は呼び出しより前に置く）
                expect(dncl.split('\n')[1]).toMatch(/^関数 /);
                expect(dnclToRuby(dncl).ruby).toBe(ruby);
            });
            // 吹き出しに出す日本語は、日本語タブで書ける形で、Ruby の答えか始めのプログラムと同じ
            const hintRubies = c.steps.filter((s) => s.ruby).map((s) => dnclToRuby(s.ruby));
            expect(hintRubies.length).toBe(2);
            hintRubies.forEach(({ ruby, errors }) => {
                expect(errors || []).toEqual([]);
                expect([c.code, c.setup.code]).toContain(ruby);
            });
        });
        expect(rubyToDncl(challenge('info1-h4-l1-define').code).dncl).toBe(
            `${NOTE}\n関数 大きいほう(a, b):\n    もし a > b ならば:\n        a を返す\n    そうでなければ:\n` +
                '        b を返す\n表示する(大きいほう(3, 8))\n',
        );
        expect(rubyToDncl(challenge('info1-h4-l1-test').code).dncl).toContain(
            'もし 大きいほう(5, 5) == 5 ならば:\n    ok = ok + 1\n表示する(ok)\n',
        );
        expect(rubyToDncl(challenge('info1-h4-l1-use').code).dncl).toContain(
            '    saidai = 大きいほう(saidai, Tensu[i])\n',
        );
        expect(rubyToDncl(challenge('info1-h4-l1-boundary').code).dncl).toContain('もし ninzu >= 10 ならば:');
        expect(rubyToDncl(challenge('info1-h4-l1-combine').code).dncl).toContain(
            '    大きいほう(大きいほう(a, b), c) を返す\n',
        );
    });

    test('the hints point at the lines they talk about', () => {
        // [チャレンジ, 吹き出しの行（1 ページ目・2 ページ目）, その行の日本語（始め・答え）]
        const lines = [
            ['info1-h4-l1-define', [2, 3], ['関数 大きいほう(a, b):', '    もし a > b ならば:']],
            [
                'info1-h4-l1-test',
                [8, 12],
                ['もし 大きいほう(3, 8) == 8 ならば:', 'もし 大きいほう(5, 5) == 5 ならば:'],
            ],
            [
                'info1-h4-l1-use',
                [10, 10],
                ['    もし Tensu[i] > saidai ならば:', '    saidai = 大きいほう(saidai, Tensu[i])'],
            ],
            ['info1-h4-l1-boundary', [10, 3], ['もし 料金(10) == 4000 ならば:', '    もし ninzu >= 10 ならば:']],
            [
                'info1-h4-l1-combine',
                [10, 8],
                ['もし いちばん大きい(1, 2, 3) == 3 ならば:', '    大きいほう(大きいほう(a, b), c) を返す'],
            ],
        ];
        lines.forEach(([id, [first, second], [startLine, answerLine]]) => {
            const c = challenge(id);
            expect([id, c.steps[0].focus.line, c.steps[1].focus.line]).toEqual([id, first, second]);
            expect(rubyToDncl(c.setup.code).dncl.split('\n')[first - 1]).toBe(startLine);
            expect(rubyToDncl(c.code).dncl.split('\n')[second - 1]).toBe(answerLine);
        });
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
 * Run the Ruby of a challenge (the Japanese tab's program: function definitions and a script without a hat)
 * like the ▶ of the Japanese tab, record the execution as the lesson goal watcher does, and evaluate the goal.
 * @param {VM} vm - The VM.
 * @param {object} c - The challenge.
 * @param {string} ruby - The program.
 * @param {object} [facts] - The facts of the earlier runs (the watcher keeps them until the challenge ends).
 * @returns {Promise<{satisfied: boolean, printed: Array<string>, violations: Array<object>}>} The result.
 */
const runAndJudge = async (vm, c, ruby, facts = createFacts()) => {
    await vm.loadProject({
        targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
    vm.setEditingTarget(sprite.id);
    const converter = await targetCodeToBlocks(vm, sprite, ruby, null, { version: '2' });
    expect(converter.errors).toEqual([]);
    await converter.apply();
    const scripts = sprite.blocks
        .getScripts()
        .filter((id) => sprite.blocks.getBlock(id).opcode !== 'procedures_definition');
    // 関数の定義を前に置くので、▶ で動くのは定義のあとの 1 本のスクリプト
    expect(scripts.length).toBe(1);
    const run = startRun(facts, { trigger: CLICK, targetId: sprite.id });
    const printed = [];
    const unhook = hookOpcodeExecution(vm.runtime, (opcode, args) => {
        recordExecution(facts, run, opcode, args);
        if (opcode === 'smalrubyConsole_print') printed.push(String(args.TEXT));
    });
    const violations = [];
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => violations.push(e));
    RuntimeChecks.of(vm.runtime).setEnabled(true);
    vm.start();
    vm.runtime.toggleScript(scripts[0], { target: sprite, stackClick: true });
    // スクリプトが終わるまで待つ（決まった時間だけ待つと、混んだ CI では短すぎることがある・#3677 と同じ）
    const deadline = Date.now() + 15000;
    while (vm.runtime.threads.length > 0 && Date.now() < deadline) {
        await sleep(20);
    }
    expect(vm.runtime.threads).toEqual([]);
    RuntimeChecks.of(vm.runtime).setEnabled(false);
    if (typeof unhook === 'function') unhook();
    const { satisfied } = evaluateGoal(c.goal, facts, { ui: { activeTab: 'japanese' } });
    return { satisfied, printed, violations };
};

describe('the answers pass the goals and the starting programs do not, in the real VM (#3683)', () => {
    let vm;

    beforeEach(() => {
        vm = new VM();
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    // [チャレンジ, 答えが表示する値, 始めのプログラムが表示する値]
    test.each([
        ['info1-h4-l1-define', '8', '3'],
        ['info1-h4-l1-test', '3', '2'],
        ['info1-h4-l1-use', '9', '9'],
        ['info1-h4-l1-boundary', '3', '2'],
        ['info1-h4-l1-combine', '3', '2'],
    ])(
        '%s: the answer shows %s, the starting program shows %s',
        async (id, answer, before) => {
            const c = challenge(id);
            const answerRun = await runAndJudge(vm, c, c.code);
            expect(answerRun.printed).toEqual([answer]);
            expect(answerRun.violations).toEqual([]);
            expect(answerRun.satisfied).toBe(true);
            const startRun = await runAndJudge(vm, c, c.setup.code);
            expect(startRun.printed).toEqual([before]);
            expect(startRun.violations).toEqual([]);
            expect(startRun.satisfied).toBe(false);
        },
        30000,
    );

    test('1-1: showing 8 without fixing the function (表示する(8)) is not done', async () => {
        const c = challenge('info1-h4-l1-define');
        const wrong = c.setup.code.replace('console.puts(大きいほう(3, 8))', 'console.puts(8)');
        expect(wrong).not.toBe(c.setup.code);
        const { printed, satisfied } = await runAndJudge(vm, c, wrong);
        expect(printed).toEqual(['8']);
        expect(satisfied).toBe(false);
    }, 30000);

    test('1-2: showing 3 without adding a test (表示する(ok + 1)) is not done', async () => {
        const c = challenge('info1-h4-l1-test');
        // テストを足さずに表示する値だけ 3 にしても、もし が 3 回動かないのでできたにならない
        const wrong = c.setup.code.replace('console.puts(@ok)', 'console.puts(@ok + 1)');
        expect(wrong).not.toBe(c.setup.code);
        const { printed, satisfied } = await runAndJudge(vm, c, wrong);
        expect(printed).toEqual(['3']);
        expect(satisfied).toBe(false);
    }, 30000);

    // 1-4・1-5 は始めのプログラムにテストが 3 つあるので、関数を直さずにテストのほうを変えても 3 を表示できてしまう。
    // テストの比較（==）で、関数の値と期待する値がそろったことを見るので、できたにならない
    test.each([
        [
            'info1-h4-l1-boundary',
            'changing the expected value of the failing test',
            ['料金(10) == 4000', '料金(10) == 5000'],
        ],
        ['info1-h4-l1-boundary', 'showing ok + 1', ['console.puts(@ok)', 'console.puts(@ok + 1)']],
        [
            'info1-h4-l1-combine',
            'changing the expected value of the failing test',
            ['いちばん大きい(1, 2, 3) == 3', 'いちばん大きい(1, 2, 3) == 2'],
        ],
        ['info1-h4-l1-combine', 'showing ok + 1', ['console.puts(@ok)', 'console.puts(@ok + 1)']],
    ])(
        '%s: %s instead of fixing the function is not done',
        async (id, _how, [from, to]) => {
            const c = challenge(id);
            const wrong = c.setup.code.replace(from, to);
            expect(wrong).not.toBe(c.setup.code);
            const { printed, satisfied } = await runAndJudge(vm, c, wrong);
            expect(printed).toEqual(['3']);
            expect(satisfied).toBe(false);
        },
        30000,
    );

    // 記録はチャレンジのあいだ残るので、別々の実行の動きを合わせて、できたにしない。
    // [チャレンジ, 先に試したプログラム（答えの一部を書きかえる）と表示, 始めのプログラムの表示の行を書きかえたものと表示]
    test.each([
        ['info1-h4-l1-define', ['大きいほう(3, 8))', '大きいほう(3, 7))'], '7', ['大きいほう(3, 8))', '8)'], '8'],
        ['info1-h4-l1-test', ['大きいほう(5, 5) == 5', '大きいほう(5, 5) == 6'], '2', ['(@ok)', '(3)'], '3'],
        ['info1-h4-l1-use', ['console.puts(@saidai)', 'console.puts(@i)'], '6', null, '9'],
        ['info1-h4-l1-boundary', ['@ok = 0', '@ok = 1'], '4', ['(@ok)', '(@ok + 1)'], '3'],
        ['info1-h4-l1-combine', ['@ok = 0', '@ok = 1'], '4', ['(@ok)', '(@ok + 1)'], '3'],
    ])(
        '%s: calling the function and showing the value in separate runs is not done',
        async (id, [from, to], triedShows, byHand, byHandShows) => {
            const c = challenge(id);
            const facts = createFacts();
            const tried = c.code.replace(from, to);
            expect(tried).not.toBe(c.code);
            expect((await runAndJudge(vm, c, tried, facts)).printed).toEqual([triedShows]);
            const wrong = byHand ? c.setup.code.replace(...byHand) : c.setup.code;
            const { printed, satisfied } = await runAndJudge(vm, c, wrong, facts);
            expect(printed).toEqual([byHandShows]);
            expect(satisfied).toBe(false);
            // そのあとで正しく直せば、できたになる
            expect((await runAndJudge(vm, c, c.code, facts)).satisfied).toBe(true);
        },
        30000,
    );
});

describe('the lessons library shows H4 only with the Japanese tab', () => {
    test('a Japanese locale shows the Japanese language; others do not', () => {
        expect(coursesForLibrary(COURSES, true).map((c) => c.id)).toContain(COURSE_ID);
        expect(coursesForLibrary(COURSES, false).map((c) => c.id)).not.toContain(COURSE_ID);
        expect(libraryLanguages(coursesForLibrary(COURSES, false))).toEqual([LANGUAGES.BLOCKS, LANGUAGES.RUBY]);
    });
});
