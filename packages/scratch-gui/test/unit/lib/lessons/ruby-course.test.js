/**
 * Ruby のコース R1「きょうからプログラマー（Ruby）」の土台と、レッスン 0「ルビータブをたんけんしよう」（#3045・EPIC #2806）の仕様。
 * スクリプトの実行を答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。
 */
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    MATERIAL_KINDS,
    SUBJECTS,
    courseLessons,
    localizeCode,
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
    recordSay,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';
import { HINT_FOCUS, HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import { libraryLanguages } from '../../../../src/lib/lessons/library-filter';
import { validatePartQuiz } from '../../../../src/lib/lessons/part-quiz';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const COURSE_ID = 'kyou-kara-programmer-ruby';
const IDS = ['ruby1-l0-open', 'ruby1-l0-run', 'ruby1-l0-edit', 'ruby1-l0-command-list'];
// レッスン 1〜3 の段（読む → 書きかえる ×2 → 書く・#3046）
const STAGES = {
    'ruby1-l1': ['read', 'edit-say', 'edit-key', 'write'],
    'ruby1-l2': ['read', 'edit-times', 'edit-if', 'write'],
    'ruby1-l3': ['read', 'edit-ask', 'edit-count', 'write'],
    // おいかけっこ（ブロックのコースの「おいかけよう」「つかまえよう」・#3047）
    'ruby1-l4': ['read', 'edit-speed', 'edit-say', 'write'],
};
const LESSON_IDS = Object.entries(STAGES).flatMap(([lesson, stages]) => stages.map((stage) => `${lesson}-${stage}`));
const challenge = (id) => findChallenge(id).challenge;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
// ツールバーの ▶ はカーソルのある行のスクリプトを押して動かす（ハットのきっかけではない）
const CLICK = { stackClick: true };
const record = (facts, trigger, ops, says = []) => {
    const run = startRun(facts, { trigger, targetId: 'cat' });
    ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
    says.forEach((text) => recordSay(facts, { targetId: 'cat', text, run }));
};
const evaluate = (id, { before = [], edited = false, after = [], tab = 'ruby', quizSolved = 0 } = {}) => {
    const facts = createFacts();
    before.forEach(([trigger, ops, says]) => record(facts, trigger, ops, says));
    if (edited) recordRubyEdit(facts);
    after.forEach(([trigger, ops, says]) => record(facts, trigger, ops, says));
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: tab, partQuizSolved: quizSolved } }).satisfied;
};
const KEY = (key) => ({ hat: 'event_whenkeypressed', fields: { KEY_OPTION: key } });
const SPRITE_CLICK = { hat: 'event_whenthisspriteclicked', fields: {} };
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
        expect(libraryLanguages(COURSES)).toEqual([LANGUAGES.BLOCKS, LANGUAGES.RUBY, LANGUAGES.DNCL]);
    });

    test('has the chapter 1 of the book as the related material, like the blocks course (#3349)', () => {
        expect(course.materials.map((m) => [m.id, m.kind, m.url])).toEqual([
            ['kirakira-ruby-ch1', MATERIAL_KINDS.BOOK, 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/'],
        ]);
        expect(course.materials).toEqual(findCourse('kyou-kara-programmer').materials);
    });

    test('opens the Ruby tab in furigana mode with the commands of Ruby version 2', () => {
        expect(course.setup).toEqual({ rubyMode: 'furigana' });
        IDS.filter((id) => id !== 'ruby1-l0-open').forEach((id) =>
            expect(setupForChallenge(course, challenge(id))).toEqual(
                expect.objectContaining({ tab: 'ruby', rubyMode: 'furigana', rubyVersion: 2 }),
            ),
        );
    });

    test('has lesson 0 as the warmup, and lessons 1-3 to read, rewrite and write Ruby (#3046)', () => {
        const [lesson0, ...lessons] = courseLessons(course);
        expect(lesson0.id).toBe('ruby1-l0');
        expect(lesson0.warmup).toBe(true);
        expect(lessonNumberOf(course, lesson0)).toBe(0);
        expect(lesson0.autoAdvanceHints).toBe(true);
        expect(lesson0.challenges.map((c) => c.id)).toEqual(IDS);
        expect(course.lessons).toEqual(lessons);
        expect(lessons.map((l) => l.id)).toEqual(['ruby1-l1', 'ruby1-l2', 'ruby1-l3', 'ruby1-l4']);
        // 各レッスンは 読む → 書きかえる ×2 → 書く（小学生向けなので発展）
        lessons.forEach((lesson, i) => {
            expect(lessonNumberOf(course, lesson)).toBe(i + 1);
            expect(lesson.challenges.map((c) => c.id.replace(/^ruby1-l\d-/, ''))).toEqual(STAGES[lesson.id]);
            expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
            // レッスンの ✓ は必須の 3 つ
            expect(lesson.checkCount).toBe(3);
        });
        expect(courseSize(course)).toEqual({ lessonCount: 4, challengeCount: 16 });
    });

    test('has the name, the description and the lesson name in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.kyou-kara-programmer-ruby\.|lesson\.ruby1-l\d\.|challenge\.ruby1-l\d-)/.test(id),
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
        [...IDS, ...LESSON_IDS].forEach((id) => {
            const c = challenge(id);
            const quiz = c.partQuiz ? c.partQuiz.questions.map((question) => question.name) : [];
            [c.name, c.task, ...c.steps.map((s) => s.title), ...c.debug, ...quiz].forEach((m) =>
                expect(ids).toContain(m.id),
            );
        });
        Object.keys(STAGES).forEach((id) => expect(ids).toContain(`gui.lessons.lesson.${id}.name`));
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
            }),
        );
        // 一覧ははじめから開いている（ブラウザが覚えた開閉）。スイッチを押すと閉じてしまうので、押したことで次の
        // ページへ進めない（#3351）
        expect(c.steps[0].advanceOn).toBeFalsy();
        expect(c.steps[1].focus).toEqual({ kind: HINT_FOCUS.RUBY_LINE, line: 2 });
        expect(c.code).toBe('when_flag_clicked do\n  move(10)\n  turn_right(15)\nend\n');
        expect(evaluate('ruby1-l0-command-list', { edited: true, after: [[FLAG, [MOVE, turn(15)]]] })).toBe(true);
        expect(evaluate('ruby1-l0-command-list', { edited: true, after: [[FLAG, [MOVE]]] })).toBe(false);
        expect(evaluate('ruby1-l0-command-list', { after: [[FLAG, [MOVE, turn(15)]]] })).toBe(false);
    });
});

describe('lessons 1-4: read, rewrite and write the Ruby of the blocks course (#3046)', () => {
    const lineOf = (code, text) => code.split('\n').findIndex((line) => line.includes(text)) + 1;

    test('every challenge has a goal that validates, hints and the answer program in Ruby version 2', () => {
        LESSON_IDS.forEach((id) => {
            const c = challenge(id);
            expect(validateGoal(c.goal)).toEqual([]);
            expect(c.steps.length).toBeGreaterThan(0);
            expect(c.debug.length).toBeGreaterThan(0);
            ['ja', 'ja-Hira', 'en'].forEach((locale) => {
                const code = localizeCode(c.code, locale);
                expect(code).toMatch(/^when_/);
                // version 1 の命令（self.when(:flag_clicked) など）を使わない
                expect(code).not.toMatch(/self\.when|:flag_clicked/);
            });
            // en の作品の文字は英語（日本語の文字が残っていない）
            expect(localizeCode(c.code, 'en')).not.toMatch(/[ぁ-んァ-ヶ一-龯！？]/);
        });
    });

    test('a reading challenge starts with the answer and asks which line a block is in', () => {
        ['ruby1-l1-read', 'ruby1-l2-read', 'ruby1-l3-read', 'ruby1-l4-read'].forEach((id) => {
            const c = challenge(id);
            expect(c.setup.code).toEqual(c.code);
            expect(validatePartQuiz(c.partQuiz)).toEqual([]);
            expect(c.partQuiz.questions).toHaveLength(3);
            // 問いの行は、答えのプログラムの中の行（空の行・end ではない）
            const lines = localizeCode(c.code, 'ja').split('\n');
            c.partQuiz.questions.forEach(({ rubyLine }) => {
                expect(lines[rubyLine - 1]).toBeDefined();
                expect(lines[rubyLine - 1].trim()).not.toMatch(/^(end)?$/);
            });
            expect(c.goal).toEqual([{ type: 'partQuiz', count: 3 }]);
            expect(evaluate(id, { quizSolved: 2 })).toBe(false);
            expect(evaluate(id, { quizSolved: 3 })).toBe(true);
            // 見比べるページ: 吹き出しにブロックの絵と Ruby を並べる
            expect(c.steps[0]).toEqual(
                expect.objectContaining({ target: HINT_TARGETS.RUBY_EDITOR, blocks: c.code, ruby: c.code }),
            );
        });
        const l1 = localizeCode(challenge('ruby1-l1-read').code, 'ja');
        expect(challenge('ruby1-l1-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(l1, 'move(10)'),
            lineOf(l1, 'when_clicked do'),
            lineOf(l1, 'say('),
        ]);
    });

    test('the rewriting challenges start with the program of the lesson and point at what to rewrite', () => {
        ['l1', 'l2', 'l3', 'l4'].forEach((lesson) => {
            const read = challenge(`ruby1-${lesson}-read`);
            STAGES[`ruby1-${lesson}`]
                .filter((stage) => stage.startsWith('edit-'))
                .forEach((stage) => {
                    const c = challenge(`ruby1-${lesson}-${stage}`);
                    expect(c.setup.code).toEqual(read.code);
                    expect(c.goal).toContainEqual({ type: 'rubyEdited' });
                    expect(c.steps[0].target).toBe(HINT_TARGETS.RUBY_EDITOR);
                    expect(c.steps[0].focus.kind).toBe(HINT_FOCUS.RUBY_LINE);
                });
        });
    });

    test('1-2 rewrites the words of say and clicks the sprite', () => {
        const said = (text) => [[SPRITE_CLICK, [['looks_sayforsecs', { MESSAGE: text, SECS: 2 }]]]];
        expect(evaluate('ruby1-l1-edit-say', { edited: true, after: said('やあ！') })).toBe(true);
        expect(evaluate('ruby1-l1-edit-say', { edited: true, after: said('こんにちは！') })).toBe(false);
        expect(evaluate('ruby1-l1-edit-say', { edited: true, after: said('Hello!') })).toBe(false);
        expect(evaluate('ruby1-l1-edit-say', { after: said('やあ！') })).toBe(false);
    });

    test('1-3 rewrites the key and moves with it', () => {
        expect(evaluate('ruby1-l1-edit-key', { edited: true, after: [[KEY('space'), [MOVE]]] })).toBe(true);
        expect(evaluate('ruby1-l1-edit-key', { edited: true, after: [[KEY('right arrow'), [MOVE]]] })).toBe(false);
        expect(evaluate('ruby1-l1-edit-key', { after: [[KEY('space'), [MOVE]]] })).toBe(false);
    });

    test('1-4 writes a program of the flag from a blank Ruby tab (advanced)', () => {
        const c = challenge('ruby1-l1-write');
        expect(c.setup).toBeNull();
        expect(c.allowedBlocks).toEqual(
            expect.objectContaining({ event: ['event_whenflagclicked'], motion: ['motion_movesteps'] }),
        );
        const flagRun = [[FLAG, [MOVE, ['looks_sayforsecs', { MESSAGE: 'やあ', SECS: 2 }]]]];
        expect(evaluate('ruby1-l1-write', { edited: true, after: flagRun })).toBe(true);
        expect(evaluate('ruby1-l1-write', { after: flagRun })).toBe(false);
        expect(evaluate('ruby1-l1-write', { edited: true, after: [[FLAG, [MOVE]]] })).toBe(false);
    });

    test('2-2 rewrites the times and the degrees to draw another shape', () => {
        const run = (degrees) => [
            [FLAG, [['control_repeat', { TIMES: 3 }], ['motion_movesteps', { STEPS: 100 }], turn(degrees)]],
        ];
        expect(evaluate('ruby1-l2-edit-times', { edited: true, after: run(120) })).toBe(true);
        expect(evaluate('ruby1-l2-edit-times', { edited: true, after: run(90) })).toBe(false);
        expect(evaluate('ruby1-l2-edit-times', { after: run(120) })).toBe(false);
    });

    test('2-3 rewrites the words in the if and touches the sprite with the mouse', () => {
        const run = (text) => [
            [SPRITE_CLICK, [['control_forever'], ['sensing_touchingobject'], ['looks_say', { MESSAGE: text }]]],
        ];
        expect(evaluate('ruby1-l2-edit-if', { edited: true, after: run('くすぐったい！') })).toBe(true);
        expect(evaluate('ruby1-l2-edit-if', { edited: true, after: run('さわった！') })).toBe(false);
        expect(evaluate('ruby1-l2-edit-if', { edited: true, after: run('まだだよ') })).toBe(false);
        expect(evaluate('ruby1-l2-edit-if', { after: run('くすぐったい！') })).toBe(false);
    });

    test('2-4 writes a repeat from a blank Ruby tab (advanced)', () => {
        const run = [[FLAG, [['control_repeat', { TIMES: 10 }], MOVE, turn(36)]]];
        expect(evaluate('ruby1-l2-write', { edited: true, after: run })).toBe(true);
        expect(evaluate('ruby1-l2-write', { edited: true, after: [[FLAG, [MOVE, turn(36)]]] })).toBe(false);
    });

    test('3-2 rewrites the question of ask', () => {
        const run = (question) => [[SPRITE_CLICK, [['sensing_askandwait', { QUESTION: question }]]]];
        expect(evaluate('ruby1-l3-edit-ask', { edited: true, after: run('すきなたべものは？') })).toBe(true);
        expect(evaluate('ruby1-l3-edit-ask', { edited: true, after: run('なにをはなす？') })).toBe(false);
        expect(evaluate('ruby1-l3-edit-ask', { after: run('すきなたべものは？') })).toBe(false);
    });

    test('3-3 rewrites how much the variable changes', () => {
        const run = (value) => [[SPRITE_CLICK, [['data_changevariableby', { VARIABLE: 'count', VALUE: value }]]]];
        expect(evaluate('ruby1-l3-edit-count', { edited: true, after: run(10) })).toBe(true);
        expect(evaluate('ruby1-l3-edit-count', { edited: true, after: run(1) })).toBe(false);
        expect(evaluate('ruby1-l3-edit-count', { after: run(10) })).toBe(false);
    });

    test('3-4 writes ask, a variable and say from a blank Ruby tab (advanced)', () => {
        const ops = [
            ['sensing_askandwait', { QUESTION: 'なまえは？' }],
            ['data_setvariableto', { VALUE: 'たろう' }],
        ];
        expect(evaluate('ruby1-l3-write', { edited: true, after: [[FLAG, ops]] })).toBe(true);
        expect(evaluate('ruby1-l3-write', { after: [[FLAG, ops]] })).toBe(false);
        expect(evaluate('ruby1-l3-write', { edited: true, after: [[FLAG, ops.slice(0, 1)]] })).toBe(false);
    });

    describe('lesson 4 "おいかけっこ": the Ruby of "おいかけよう" and "つかまえよう" of the blocks course (#3047)', () => {
        const CAT_CHASE = (towards, steps = 10) => [
            ['motion_pointtowards', { TOWARDS: towards }],
            ['motion_movesteps', { STEPS: steps }],
        ];
        const TOUCHED = ['sensing_touchingobject', { TOUCHINGOBJECTMENU: 'Mouse1' }];

        test('starts with the cat chasing the mouse, and the mouse following the mouse pointer', () => {
            ['ruby1-l4-read', 'ruby1-l4-edit-speed', 'ruby1-l4-edit-say'].forEach((id) => {
                const c = challenge(id);
                expect(c.setup.spriteCodes).toEqual([
                    { sprite: 'Mouse1', code: expect.stringContaining('go_to("_mouse_")') },
                ]);
                expect(c.spriteCodes).toEqual(c.setup.spriteCodes);
                expect(localizeCode(c.setup.code, 'ja')).toMatch(/point_towards\("Mouse1"\)/);
            });
            const l4 = localizeCode(challenge('ruby1-l4-read').code, 'ja');
            expect(challenge('ruby1-l4-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
                lineOf(l4, 'point_towards('),
                lineOf(l4, 'if touching?('),
                lineOf(l4, 'say('),
            ]);
        });

        test('the rewriting challenges point at the line of move and the line of say', () => {
            const l4 = localizeCode(challenge('ruby1-l4-read').code, 'ja');
            expect(challenge('ruby1-l4-edit-speed').steps[0].focus.line).toBe(lineOf(l4, 'move('));
            expect(challenge('ruby1-l4-edit-say').steps[0].focus.line).toBe(lineOf(l4, 'say('));
        });

        test('4-2 rewrites the steps of move to change the speed of the cat', () => {
            const run = (steps) => [[FLAG, CAT_CHASE('Mouse1', steps)]];
            expect(evaluate('ruby1-l4-edit-speed', { edited: true, after: run(5) })).toBe(true);
            expect(evaluate('ruby1-l4-edit-speed', { edited: true, after: run(10) })).toBe(false);
            expect(evaluate('ruby1-l4-edit-speed', { after: run(5) })).toBe(false);
        });

        test('4-3 rewrites the words said when the cat touches the mouse', () => {
            const run = (text) => [[FLAG, [...CAT_CHASE('Mouse1'), TOUCHED, ['looks_say', { MESSAGE: text }]]]];
            expect(evaluate('ruby1-l4-edit-say', { edited: true, after: run('やったね！') })).toBe(true);
            expect(evaluate('ruby1-l4-edit-say', { edited: true, after: run('つかまえた！') })).toBe(false);
            expect(evaluate('ruby1-l4-edit-say', { edited: true, after: run('Caught you!') })).toBe(false);
            expect(evaluate('ruby1-l4-edit-say', { after: run('やったね！') })).toBe(false);
        });

        test('4-4 writes the chase of the mouse pointer from a blank Ruby tab (advanced)', () => {
            const c = challenge('ruby1-l4-write');
            expect(c.setup).toBeNull();
            expect(c.allowedBlocks).toEqual(
                expect.objectContaining({ motion: ['motion_pointtowards', 'motion_movesteps'] }),
            );
            const run = (towards) => [[FLAG, [['control_forever'], ...CAT_CHASE(towards)]]];
            expect(evaluate('ruby1-l4-write', { edited: true, after: run('_mouse_') })).toBe(true);
            expect(evaluate('ruby1-l4-write', { after: run('_mouse_') })).toBe(false);
            expect(evaluate('ruby1-l4-write', { edited: true, after: [[FLAG, [MOVE]]] })).toBe(false);
        });
    });

    test('the writing challenges give the hints in 3 steps: the blocks, the Ruby with blanks, then run', () => {
        ['ruby1-l1-write', 'ruby1-l2-write', 'ruby1-l3-write', 'ruby1-l4-write'].forEach((id) => {
            const c = challenge(id);
            expect(c.steps).toHaveLength(3);
            expect(c.steps[0]).toEqual(expect.objectContaining({ blocks: c.code, ruby: null }));
            expect(localizeCode(c.steps[1].ruby, 'ja')).toMatch(/＿＿/);
            expect(c.steps[2].focus).toEqual({ kind: HINT_FOCUS.RUBY_RUN });
        });
    });
});

describe('the Ruby tab shows the Ruby of the lessons as written (#3046)', () => {
    // 「読む」段の問いは行の番号で聞くので、ルビータブ（ブロックから作る Ruby・version 2）の行が、書いた Ruby の行と
    // 同じでなければならない。始めのプログラムと答えのプログラムを、ブロックにしてから Ruby にもどして比べる
    const codes = LESSON_IDS.flatMap((id) => {
        const c = challenge(id);
        return [c.setup && c.setup.code, c.code]
            .filter(Boolean)
            .flatMap((code) =>
                ['ja', 'ja-Hira', 'en'].map((locale) => [`${id} (${locale})`, localizeCode(code, locale)]),
            );
    });

    test.each(codes)('%s', async (name, code) => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: 2 });
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(code.trim());
    });
});
