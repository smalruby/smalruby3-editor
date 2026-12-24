/**
 * 高校の情報Ⅰのコース H7「AI に頼んで作り、確かめて直そう」（#3686・EPIC #3617）の仕様。
 * 生成AI に条件を書いて頼み、返ってきたプログラムの妥当性を、手で求めた値・頼んだ条件・足したテスト・2 つの答えのくらべあいで
 * 確かめて直す（言語は日本語・高 1）。
 * 答えのプログラムと始めのプログラム（AI の答え）を本物の VM で動かし、実行の記録（vm-execution-hook）から goal を判定して、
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
import { HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import { PUBLISHED_LESSON_IDS } from '../../../../src/lib/lessons/lesson-ids';
import { coursesForLibrary } from '../../../../src/lib/lessons/library-filter';
import { hookOpcodeExecution } from '../../../../src/lib/lessons/vm-execution-hook';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const COURSE_ID = 'info1-h7-ai-consult';
const IDS = ['info1-h7-l1-ask', 'info1-h7-l1-check', 'info1-h7-l1-judge', 'info1-h7-l1-tests', 'info1-h7-l1-compare'];
const NOTE = '# すべての配列の添字は 1 から始まる。';
const challenge = (id) => findChallenge(id).challenge;
// 日本語タブの ▶・緑の旗は、ハットの無いプログラムを押して動かす
const CLICK = { stackClick: true };

beforeAll(() => loadPrism());

describe('情報Ⅰ H7 "AI に頼んで作り、確かめて直そう" (#3686)', () => {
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
        expect(PUBLISHED_LESSON_IDS.lessons).toContain('info1-h7-l1');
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
        expect(course.lessons.map((l) => l.id)).toEqual(['info1-h7-l1']);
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
                expect(dncl.split('\n')[0]).toBe(NOTE);
                expect(dnclToRuby(dncl).ruby).toBe(ruby);
            });
            // 吹き出しに出す日本語は、Ruby の答えか始めのプログラムを日本語にしたものと同じ
            const shown = [rubyToDncl(c.code).dncl, rubyToDncl(c.setup.code).dncl];
            c.steps.filter((s) => s.ruby).forEach((s) => expect(shown).toContain(s.ruby));
        });
    });

    // [チャレンジ, ステップの番号, その行にあるはずの文字]
    test.each([
        ['info1-h7-l1-ask', 2, 'もし Kion[i] >= 30 ならば:'],
        ['info1-h7-l1-check', 0, 'Kion = [-5, -3, -8, -2, -6]'],
        ['info1-h7-l1-check', 1, 'saidai = 0'],
        ['info1-h7-l1-check', 2, 'saidai = Kion[1]'],
        ['info1-h7-l1-judge', 0, 'もし Nissu[i] >= 2 and Nen[i] >= 2 ならば:'],
        ['info1-h7-l1-judge', 1, 'もし Nissu[i] >= 2 ならば:'],
        ['info1-h7-l1-tests', 0, 'もし 日数(2024) == 366 ならば:'],
        ['info1-h7-l1-tests', 1, 'もし 日数(2100) == 365 ならば:'],
        ['info1-h7-l1-tests', 2, 'もし toshi ％ 400 == 0 or toshi ％ 4 == 0 and toshi ％ 100 != 0 ならば:'],
        ['info1-h7-l1-compare', 0, '表示する(プランA(250))'],
        ['info1-h7-l1-compare', 1, 'もし プランA(kingaku) != プランB(kingaku) ならば:'],
    ])('the balloon of %s step %d points at the line of %s', (id, index, text) => {
        const step = challenge(id).steps[index];
        expect(step.ruby.split('\n')[step.focus.line - 1]).toContain(text);
    });

    test('only the first challenge points at 「AI に相談」, and says what to do when it is not shown', () => {
        const usesGenai = (c) => c.steps.some((s) => s.target === HINT_TARGETS.GENAI);
        expect(course.lessons[0].challenges.map(usesGenai)).toEqual([true, false, false, false, false]);
        // 顔は生成AI を使うクラスの生徒にだけ出る。無くても、次のヒントのプログラムを見て進められる
        const first = challenge('info1-h7-l1-ask');
        expect(first.steps[0].target).toBe(HINT_TARGETS.GENAI);
        expect(ja[first.steps[0].title.id]).toContain('「AI に相談」が出ていないときは');
        expect(first.steps.some((s) => s.ruby)).toBe(true);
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

describe('the answers pass the goals and the starting programs do not, in the real VM (#3686)', () => {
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
        ['info1-h7-l1-ask', ['4'], ['7']],
        ['info1-h7-l1-check', ['-2'], ['0']],
        ['info1-h7-l1-judge', ['4'], ['2']],
        ['info1-h7-l1-tests', ['4'], ['3']],
        ['info1-h7-l1-compare', ['100', '200', '300'], ['300', '300']],
    ])(
        '%s: the answer shows %j, the starting program shows %j',
        async (id, answer, before) => {
            const c = challenge(id);
            const answerRun = await runAndJudge(vm, c, c.code);
            expect(answerRun.printed).toEqual(answer);
            expect(answerRun.violations).toEqual([]);
            expect(answerRun.satisfied).toBe(true);
            const startRun = await runAndJudge(vm, c, c.setup.code);
            expect(startRun.printed).toEqual(before);
            expect(startRun.violations).toEqual([]);
            expect(startRun.satisfied).toBe(false);
        },
        30000,
    );

    // まちがった直し方・値だけを合わせた直し方では、できたにならない
    // [チャレンジ, まちがいの説明, もとのプログラム（code / start）, 置きかえる前, 置きかえた後, 表示する値]
    test.each([
        ['info1-h7-l1-ask', 'leaving out 30 itself (>)', 'code', '>= 30', '> 30', ['3']],
        ['info1-h7-l1-check', 'only showing -2', 'start', 'console.puts(@saidai)', 'console.puts(-2)', ['-2']],
        ['info1-h7-l1-check', 'starting from the found value itself', 'start', '@saidai = 0', '@saidai = -2', ['-2']],
        ['info1-h7-l1-judge', 'only showing 4', 'start', 'console.puts(@ninzu)', 'console.puts(4)', ['4']],
        ['info1-h7-l1-tests', 'showing ok + 1', 'start', 'console.puts(@ok)', 'console.puts(@ok + 1)', ['4']],
        [
            'info1-h7-l1-tests',
            'adding the test without fixing the function',
            'code',
            'toshi % 400 == 0 || toshi % 4 == 0 && toshi % 100 != 0',
            'toshi % 4 == 0',
            ['3'],
        ],
        [
            'info1-h7-l1-tests',
            'fixing 2100 but breaking 2000',
            'code',
            'toshi % 400 == 0 || toshi % 4 == 0 && toshi % 100 != 0',
            'toshi % 4 == 0 && toshi % 100 != 0',
            ['3'],
        ],
        ['info1-h7-l1-compare', 'showing where they agree', 'code', '!=', '==', ['50', '150', '250']],
    ])(
        '%s: %s is not done',
        async (id, _how, base, from, to, shown) => {
            const c = challenge(id);
            const program = base === 'code' ? c.code : c.setup.code;
            const wrong = program.replace(from, to);
            expect(wrong).not.toBe(program);
            const { printed, satisfied } = await runAndJudge(vm, c, wrong);
            expect(printed).toEqual(shown);
            expect(satisfied).toBe(false);
        },
        30000,
    );

    // 記録はチャレンジのあいだ残るので、別々の実行の動きを合わせて、できたにしない
    test('info1-h7-l1-compare: trying 100 and 200 by hand and then a wrong comparison is not done', async () => {
        const c = challenge('info1-h7-l1-compare');
        const facts = createFacts();
        const byHand = c.setup.code.replaceAll('(250)', '(100)');
        expect((await runAndJudge(vm, c, byHand, facts)).printed).toEqual(['200', '100']);
        await runAndJudge(vm, c, c.setup.code, facts);
        const { printed, satisfied } = await runAndJudge(vm, c, c.code.replace('!=', '=='), facts);
        expect(printed).toEqual(['50', '150', '250']);
        expect(satisfied).toBe(false);
        // そのあとで正しく直せば、できたになる
        expect((await runAndJudge(vm, c, c.code, facts)).satisfied).toBe(true);
    }, 30000);

    // 生成AI の答えや自分の直し方は 1 つではない。別の書き方でも、確かめて正しければできたになる
    test.each([
        ['info1-h7-l1-ask', '@nissu = @nissu + 1', '@nissu += 1'],
        ['info1-h7-l1-check', '@saidai = @_array_Kion_[0]', '@saidai = -100'],
        ['info1-h7-l1-judge', '@ninzu = @ninzu + 1', '@ninzu += 1'],
    ])(
        '%s: another right way (%s → %s) is done',
        async (id, from, to) => {
            const c = challenge(id);
            const other = c.code.replace(from, to);
            expect(other).not.toBe(c.code);
            const { satisfied } = await runAndJudge(vm, c, other);
            expect(satisfied).toBe(true);
        },
        30000,
    );
});

describe('the lessons library shows H7 only with the Japanese tab', () => {
    test('a Japanese locale shows the Japanese language; others do not', () => {
        expect(coursesForLibrary(COURSES, true).map((c) => c.id)).toContain(COURSE_ID);
        expect(coursesForLibrary(COURSES, false).map((c) => c.id)).not.toContain(COURSE_ID);
    });
});
