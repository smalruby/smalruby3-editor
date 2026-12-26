/**
 * 高校の情報Ⅰのコース H8「AI の認識を使ってみよう」（#3687・EPIC #3617）の仕様。
 * レッスン 1 はコードタブで TM2Scratch（Teachable Machine のモデル）に見分けさせて、正解と AI の答えをリストに記録する。
 * レッスン 2 は日本語タブ（共通テスト用プログラム表記）で、記録から正解率・左手だけの正解率・学習の写真のかたより・
 * 確度の線引きを評価する。日本語タブのプログラムは本物の VM で動かして、表示する値になること・書きかえる前の
 * プログラムでは値が違うこと・日本語モードの警告が出ないことを確かめる。
 * レッスン 1 のプログラムを動かして goal を確かめるのは challenge-goals-info1-h8.test.js。
 */
import VM from '@smalruby/scratch-vm';
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { insertLanguageFor, setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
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

const COURSE_ID = 'info1-h8-ai-recognition';
const RECORD_IDS = ['info1-h8-l1-record', 'info1-h8-l1-hands'];
const EVALUATE_IDS = ['info1-h8-l2-accuracy', 'info1-h8-l2-group', 'info1-h8-l2-training', 'info1-h8-l2-confidence'];
const NOTE = '# すべての配列の添字は 1 から始まる。';
const challenge = (id) => findChallenge(id).challenge;
const dnclOf = (ruby) => rubyToDncl(ruby).dncl;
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
const print = (text) => ['smalrubyConsole_print', { TEXT: text }];
const IF = ['control_if'];
const DIVIDE = ['operator_divide'];

beforeAll(() => loadPrism());

describe('情報Ⅰ H8 "AI の認識を使ってみよう" (#3687)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Japanese (DNCL) course in the category basics, for 高 1 informatics, between H6 and H9', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.DNCL);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [10, 10], subject: SUBJECTS.INFORMATICS });
        expect(validateCourse(course)).toEqual([]);
        const index = COURSES.indexOf(course);
        expect(index).toBeGreaterThan(COURSES.indexOf(findCourse('info1-h6-list-data')));
        expect(index).toBeLessThan(COURSES.indexOf(findCourse('info1-h9-koshien-ai')));
    });

    test('is published (the course, the lessons and every challenge)', () => {
        expect(PUBLISHED_LESSON_IDS.courses).toContain(COURSE_ID);
        ['info1-h8-l1', 'info1-h8-l2'].forEach((id) => expect(PUBLISHED_LESSON_IDS.lessons).toContain(id));
        [...RECORD_IDS, ...EVALUATE_IDS].forEach((id) => expect(PUBLISHED_LESSON_IDS.challenges).toContain(id));
    });

    test('lesson 1 records with TM2Scratch in the code tab, not in the Japanese mode', () => {
        const [lesson] = course.lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(RECORD_IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, true]);
        // 日本語モードは TM2Scratch のブロックを書けないので、日本語タブを使わせない
        expect(lesson.allowDnclMode).toBe(false);
        lesson.challenges.forEach((c) => {
            const setup = setupForChallenge(course, c);
            expect(setup.tab).toBe('code');
            expect(setup.rubyMode).toBeNull();
            expect(setup.extensions).toEqual(['tm2scratch']);
            // ［プログラムを入れる］も、日本語タブではなくコードタブを開く
            expect(insertLanguageFor(course, c)).toBe(LANGUAGES.BLOCKS);
        });
    });

    test('lesson 2 evaluates the records in the Japanese tab with the console extension', () => {
        const lesson = course.lessons[1];
        expect(lesson.challenges.map((c) => c.id)).toEqual(EVALUATE_IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
        expect(lesson.allowDnclMode).toBe(true);
        lesson.challenges.forEach((c) => {
            const setup = setupForChallenge(course, c);
            expect(setup.tab).toBe('japanese');
            expect(setup.rubyMode).toBe('dncl');
            expect(setup.extensions).toEqual(['smalrubyConsole']);
            expect(insertLanguageFor(course, c)).toBe(LANGUAGES.DNCL);
        });
    });

    test('every challenge has a quiz and a valid goal', () => {
        course.lessons
            .flatMap((l) => l.challenges)
            .forEach((c) => {
                expect(c.quiz).not.toBeNull();
                expect(validateGoal(c.goal)).toEqual([]);
            });
    });

    test('the programs of lesson 2 are written in the Common Test notation, with indexes from 1', () => {
        course.lessons[1].challenges.forEach((c) => {
            [c.code, c.setup.code].forEach((ruby) => {
                const { dncl, errors } = rubyToDncl(ruby);
                expect(errors).toEqual([]);
                expect(dncl.split('\n')[0]).toBe(NOTE);
                expect(dnclToRuby(dncl).ruby).toBe(ruby);
            });
            const shown = [dnclOf(c.code), dnclOf(c.setup.code)];
            const hinted = c.steps.filter((s) => s.ruby);
            expect(hinted.length).toBeGreaterThan(0);
            hinted.forEach((s) => expect(shown).toContain(s.ruby));
        });
    });

    // [チャレンジ, ステップの番号, その行にあるはずの文字]
    test.each([
        ['info1-h8-l2-accuracy', 0, 'Yosoku = ['],
        ['info1-h8-l2-accuracy', 1, 'もし Seikai[i] == Yosoku[i] ならば:'],
        ['info1-h8-l2-group', 0, 'Te = ['],
        ['info1-h8-l2-group', 1, 'もし Te[i] == "左" ならば:'],
        ['info1-h8-l2-training', 0, 'Maisu = [92, 88, 8, 12]'],
        ['info1-h8-l2-training', 1, 'もし Te[i] == "左" ならば:'],
        ['info1-h8-l2-training', 2, '表示する(hidari / goukei * 100)'],
        ['info1-h8-l2-confidence', 0, 'Kakudo = ['],
        ['info1-h8-l2-confidence', 1, 'もし Kakudo[i] >= 0.8 ならば:'],
    ])('the balloon of %s step %d points at the line of %s', (id, index, text) => {
        const step = challenge(id).steps[index];
        expect(step.ruby.split('\n')[step.focus.line - 1]).toContain(text);
        // 文の中の行番号も、指す行と同じ
        const line = ja[step.title.id].match(/\((\d\d)\)/);
        if (line) expect(Number(line[1])).toBe(step.focus.line);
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
        expect(ids.length).toBeGreaterThan(60);
        ids.forEach((id) => {
            expect([id, typeof ja[id]]).toEqual([id, 'string']);
            expect([id, typeof jaHira[id]]).toEqual([id, 'string']);
            expect([id, typeof en[id]]).toEqual([id, 'string']);
        });
    });
});

describe('H8 goals of lesson 2', () => {
    test('2-1 accuracy: printed 70 with もし and a division (not 100 by counting every record)', () => {
        expect(evaluate('info1-h8-l2-accuracy', [IF, DIVIDE, print(70)])).toBe(true);
        expect(evaluate('info1-h8-l2-accuracy', [DIVIDE, print(100)])).toBe(false);
        // 値だけを書いて表示しても、できたにならない
        expect(evaluate('info1-h8-l2-accuracy', [print(70)])).toBe(false);
    });

    test('2-2 group: printed the accuracy of the left hand (40)', () => {
        expect(evaluate('info1-h8-l2-group', [IF, DIVIDE, print(40)])).toBe(true);
        expect(evaluate('info1-h8-l2-group', [IF, DIVIDE, print(70)])).toBe(false);
        // 右手の正解率・左手の正解の数を全部の数でわったもの
        expect(evaluate('info1-h8-l2-group', [IF, DIVIDE, print(100)])).toBe(false);
        expect(evaluate('info1-h8-l2-group', [IF, DIVIDE, print(20)])).toBe(false);
    });

    test('2-3 training: printed the share of the left hand photos (10), not the total', () => {
        expect(evaluate('info1-h8-l2-training', [IF, DIVIDE, print(10)])).toBe(true);
        expect(evaluate('info1-h8-l2-training', [print(200)])).toBe(false);
        expect(evaluate('info1-h8-l2-training', [IF, print(20)])).toBe(false);
    });

    test('2-4 confidence: printed how many were answered (8) and their accuracy (87.5)', () => {
        expect(evaluate('info1-h8-l2-confidence', [IF, DIVIDE, print(8), print(87.5)])).toBe(true);
        expect(evaluate('info1-h8-l2-confidence', [IF, DIVIDE, print(10), print(70)])).toBe(false);
        expect(evaluate('info1-h8-l2-confidence', [IF, DIVIDE, print(87.5)])).toBe(false);
    });

    // 記録はチャレンジのあいだ残るので、別々の実行の動きを合わせて、できたにしない
    test.each([
        ['info1-h8-l2-accuracy', [IF, DIVIDE, print(100)], [print(70)]],
        ['info1-h8-l2-group', [IF, DIVIDE, print(70)], [print(40)]],
        ['info1-h8-l2-training', [IF, DIVIDE, print(200)], [print(10)]],
        ['info1-h8-l2-confidence', [IF, DIVIDE, print(10), print(70)], [print(8), print(87.5)]],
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

describe('the answers print the values the goals wait for, in the real VM (#3687)', () => {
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
        ['info1-h8-l2-accuracy', [70], [100]],
        ['info1-h8-l2-group', [40], [70]],
        ['info1-h8-l2-training', [10], [200]],
        ['info1-h8-l2-confidence', [8, 87.5], [10, 70]],
    ])(
        '%s prints %j (the starting program prints %j)',
        async (id, answer, before) => {
            const answerRun = await run(vm, challenge(id).code);
            expect(answerRun.printed).toEqual(answer);
            expect(answerRun.violations).toEqual([]);
            const startingRun = await run(vm, challenge(id).setup.code);
            expect(startingRun.printed).toEqual(before);
            expect(startingRun.violations).toEqual([]);
        },
        20000,
    );

    test('the records tell the story of the texts: the right hand is all correct (100)', async () => {
        const right = challenge('info1-h8-l2-group').code.replace('== "左"', '== "右"');
        const { printed } = await run(vm, right);
        expect(printed).toEqual([100]);
    }, 20000);

    test('raising the line to 0.9 answers fewer (5) and gets all of them right, as the quiz of 2-4 says', async () => {
        const strict = challenge('info1-h8-l2-confidence').code.replace('>= 0.8', '>= 0.9');
        const { printed } = await run(vm, strict);
        expect(printed).toEqual([5, 100]);
    }, 20000);
});

describe('the lessons library shows H8 only with the Japanese tab', () => {
    test('a Japanese locale shows it; others do not', () => {
        expect(coursesForLibrary(COURSES, true).map((c) => c.id)).toContain(COURSE_ID);
        expect(coursesForLibrary(COURSES, false).map((c) => c.id)).not.toContain(COURSE_ID);
    });
});
