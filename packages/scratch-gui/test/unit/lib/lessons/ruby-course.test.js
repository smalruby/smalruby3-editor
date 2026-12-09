/**
 * Ruby のコース R1「きょうからプログラマー（Ruby）」の土台と、レッスン 0「ルビータブをたんけんしよう」（#3045・EPIC #2806）の仕様。
 * スクリプトの実行を答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。
 */
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    SUBJECTS,
    courseLessons,
    courseSize,
    findChallenge,
    findCourse,
    lessonNumberOf,
    validateCourse,
} from '../../../../src/lib/lessons/courses';
import {
    createFacts,
    evaluateGoal,
    recordExecution,
    recordRubyEdit,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';
import { HINT_FOCUS, HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import { libraryLanguages } from '../../../../src/lib/lessons/library-filter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'kyou-kara-programmer-ruby';
const IDS = ['ruby1-l0-open', 'ruby1-l0-run', 'ruby1-l0-edit', 'ruby1-l0-command-list'];
const challenge = (id) => findChallenge(id).challenge;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
// ツールバーの ▶ はカーソルのある行のスクリプトを押して動かす（ハットのきっかけではない）
const CLICK = { stackClick: true };
const record = (facts, trigger, ops) => {
    const run = startRun(facts, { trigger, targetId: 'cat' });
    ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
};
const evaluate = (id, { before = [], edited = false, after = [], tab = 'ruby' } = {}) => {
    const facts = createFacts();
    before.forEach(([trigger, ops]) => record(facts, trigger, ops));
    if (edited) recordRubyEdit(facts);
    after.forEach(([trigger, ops]) => record(facts, trigger, ops));
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: tab } }).satisfied;
};
const MOVE = ['motion_movesteps', { STEPS: 10 }];
const turn = (degrees) => ['motion_turnright', { DEGREES: degrees }];

describe('Ruby course R1 "きょうからプログラマー（Ruby）" (#3045)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Ruby course in the category basics, for 小学 5 年生 and up, after the blocks course', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.RUBY);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [5, 9], subject: SUBJECTS.GENERAL });
        expect(validateCourse(course)).toEqual([]);
        // ブロックのコースのあとに置く（レッスン表の言語の帯は、コースのある言語のボタンだけを出す）
        expect(COURSES.indexOf(course)).toBeGreaterThan(COURSES.indexOf(findCourse('kyou-kara-programmer')));
        expect(libraryLanguages(COURSES)).toEqual([LANGUAGES.BLOCKS, LANGUAGES.RUBY]);
    });

    test('opens the Ruby tab in furigana mode with the commands of Ruby version 2', () => {
        expect(course.setup).toEqual({ rubyMode: 'furigana' });
        IDS.filter((id) => id !== 'ruby1-l0-open').forEach((id) =>
            expect(setupForChallenge(course, challenge(id))).toEqual(
                expect.objectContaining({ tab: 'ruby', rubyMode: 'furigana', rubyVersion: 2 }),
            ),
        );
    });

    test('has lesson 0 only, as the warmup outside the count of the course (lessons 1-3 come next)', () => {
        expect(course.lessons).toEqual([]);
        expect(courseSize(course)).toEqual({ lessonCount: 0, challengeCount: 0 });
        const [lesson0] = courseLessons(course);
        expect(lesson0.id).toBe('ruby1-l0');
        expect(lesson0.warmup).toBe(true);
        expect(lessonNumberOf(course, lesson0)).toBe(0);
        expect(lesson0.autoAdvanceHints).toBe(true);
        expect(lesson0.challenges.map((c) => c.id)).toEqual(IDS);
    });

    test('has the name, the description and the lesson name in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.kyou-kara-programmer-ruby\.|lesson\.ruby1-l0\.|challenge\.ruby1-l0-)/.test(id),
        );
        expect(ids).toEqual(
            expect.arrayContaining([
                'gui.lessons.course.kyou-kara-programmer-ruby.name',
                'gui.lessons.course.kyou-kara-programmer-ruby.description',
                'gui.lessons.lesson.ruby1-l0.name',
            ]),
        );
        expect(ja['gui.lessons.course.kyou-kara-programmer-ruby.name']).toBe('きょうからプログラマー（Ruby）');
        expect(ja['gui.lessons.lesson.ruby1-l0.name']).toBe('ルビータブをたんけんしよう');
        ids.forEach((id) => {
            expect(en[id]).toEqual(expect.any(String));
            expect(jaHira[id]).toEqual(expect.any(String));
            expect(jaHira[id]).not.toMatch(/[一-龯]/);
        });
        // 課題・ヒント・うまく動かないときの文が、どのチャレンジにもある
        IDS.forEach((id) => {
            const c = challenge(id);
            [c.name, c.task, ...c.steps.map((s) => s.title), ...c.debug].forEach((m) => expect(ids).toContain(m.id));
        });
    });
});

describe('lesson 0 "ルビータブをたんけんしよう" (#3045)', () => {
    test('every challenge has a card, a goal that validates, hints and the answer program', () => {
        IDS.forEach((id) => {
            const c = challenge(id);
            expect(c.card).toEqual({ category: 'motion', main: 'motion' });
            expect(validateGoal(c.goal)).toEqual([]);
            expect(c.steps.length).toBeGreaterThan(0);
            expect(c.code).toMatch(/^when_flag_clicked do\n/);
        });
    });

    test('0-1 starts on the code tab with blocks, goes to the Ruby tab and compares the blocks with the Ruby', () => {
        const c = challenge('ruby1-l0-open');
        expect(c.setup).toEqual({ tab: 'code', code: 'when_flag_clicked do\n  move(10)\nend\n' });
        expect(c.steps[0]).toEqual(
            expect.objectContaining({ target: HINT_TARGETS.RUBY_TAB, spotlight: true, advanceOn: { tab: 'ruby' } }),
        );
        // ブロックの絵と Ruby の文を並べ、エディタの「move(10)」の行を指す
        expect(c.steps[1]).toEqual(
            expect.objectContaining({
                target: HINT_TARGETS.RUBY_EDITOR,
                focus: { kind: HINT_FOCUS.RUBY_LINE, line: 2 },
                blocks: c.setup.code,
                ruby: c.setup.code,
            }),
        );
        expect(c.steps[2].target).toBe(HINT_TARGETS.GREEN_FLAG);
        // 旗で動かしたのがルビータブにいるとき
        expect(evaluate('ruby1-l0-open', { after: [[FLAG, [MOVE]]] })).toBe(true);
        expect(evaluate('ruby1-l0-open', { after: [[FLAG, [MOVE]]], tab: 'code' })).toBe(false);
        expect(evaluate('ruby1-l0-open', {})).toBe(false);
    });

    test('0-2 runs the program with ▶ of the toolbar', () => {
        const c = challenge('ruby1-l0-run');
        expect(c.setup).toEqual({ code: 'when_flag_clicked do\n  move(10)\n  turn_right(15)\nend\n' });
        expect(c.steps[0]).toEqual(
            expect.objectContaining({
                target: HINT_TARGETS.RUBY_TOOLBAR,
                focus: { kind: HINT_FOCUS.RUBY_RUN },
                advanceOn: { focusClicked: true },
            }),
        );
        // ▶ はスクリプトを押して動かす（旗でも同じに数える）
        expect(evaluate('ruby1-l0-run', { after: [[CLICK, [MOVE, turn(15)]]] })).toBe(true);
        expect(evaluate('ruby1-l0-run', { after: [[FLAG, [MOVE, turn(15)]]] })).toBe(true);
        expect(evaluate('ruby1-l0-run', { after: [[CLICK, [MOVE, turn(15)]]], tab: 'code' })).toBe(false);
    });

    test('0-3 rewrites the number of turn_right in the Ruby tab and runs it', () => {
        const c = challenge('ruby1-l0-edit');
        expect(c.setup).toEqual({ code: 'when_flag_clicked do\n  move(10)\n  turn_right(15)\nend\n' });
        expect(c.steps[0]).toEqual(
            expect.objectContaining({
                target: HINT_TARGETS.RUBY_EDITOR,
                focus: { kind: HINT_FOCUS.RUBY_LINE, line: 3 },
                blocks: 'turn_right(15)\n',
                ruby: 'turn_right(15)\n',
            }),
        );
        expect(c.code).toBe('when_flag_clicked do\n  move(10)\n  turn_right(90)\nend\n');
        expect(evaluate('ruby1-l0-edit', { edited: true, after: [[FLAG, [MOVE, turn(90)]]] })).toBe(true);
        expect(evaluate('ruby1-l0-edit', { edited: true, after: [[CLICK, [MOVE, turn(45)]]] })).toBe(true);
        // 書きかえていない（15 のまま）・ルビータブで書きかえていない
        expect(evaluate('ruby1-l0-edit', { edited: true, after: [[FLAG, [MOVE, turn(15)]]] })).toBe(false);
        expect(evaluate('ruby1-l0-edit', { after: [[FLAG, [MOVE, turn(90)]]] })).toBe(false);
        expect(evaluate('ruby1-l0-edit', { before: [[FLAG, [MOVE, turn(90)]]], edited: true })).toBe(false);
    });

    test('0-4 puts turn_right from the command list, which lists the commands of the challenge only', () => {
        const c = challenge('ruby1-l0-command-list');
        expect(c.setup).toEqual({ code: 'when_flag_clicked do\n  move(10)\nend\n' });
        expect(c.allowedBlocks).toEqual({
            event: ['event_whenflagclicked'],
            motion: ['motion_movesteps', 'motion_turnright'],
        });
        expect(c.steps[0]).toEqual(
            expect.objectContaining({
                target: HINT_TARGETS.RUBY_TOOLBAR,
                focus: { kind: HINT_FOCUS.RUBY_COMMAND_LIST },
                advanceOn: { focusClicked: true },
            }),
        );
        expect(c.steps[1].focus).toEqual({ kind: HINT_FOCUS.RUBY_LINE, line: 2 });
        expect(c.code).toBe('when_flag_clicked do\n  move(10)\n  turn_right(15)\nend\n');
        expect(evaluate('ruby1-l0-command-list', { edited: true, after: [[FLAG, [MOVE, turn(15)]]] })).toBe(true);
        expect(evaluate('ruby1-l0-command-list', { edited: true, after: [[FLAG, [MOVE]]] })).toBe(false);
        expect(evaluate('ruby1-l0-command-list', { after: [[FLAG, [MOVE, turn(15)]]] })).toBe(false);
    });
});
