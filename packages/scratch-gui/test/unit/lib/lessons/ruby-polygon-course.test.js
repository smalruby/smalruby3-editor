/**
 * Ruby のコース R2「正多角形をかこう（Ruby）」（#3048・EPIC #2806）の仕様。ブロックのコース「正多角形をかこう」（#1635）の
 * Ruby 版で、`pen.down`・`N.times`・`360 / n`・変数を、読む → 書きかえる ×2 → 書く（発展）の段で学ぶ。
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
    localizeCode,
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

const COURSE_ID = 'seitakakkei-wo-kakou-ruby';
// 読む → 書きかえる ×2 → 書く（発展）
const STAGES = {
    'ruby2-l1': ['read', 'edit-hexagon', 'edit-size', 'write'],
    'ruby2-l2': ['read', 'edit-octagon', 'edit-circle', 'write'],
    'ruby2-l3': ['read', 'edit-n', 'edit-star', 'write'],
};
const LESSON_IDS = Object.entries(STAGES).flatMap(([lesson, stages]) => stages.map((stage) => `${lesson}-${stage}`));
const challenge = (id) => findChallenge(id).challenge;
const lineOf = (code, text) => code.split('\n').findIndex((line) => line.includes(text)) + 1;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
const record = (facts, trigger, ops) => {
    const run = startRun(facts, { trigger, targetId: 'cat' });
    ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
};
const evaluate = (id, { edited = false, before = [], after = [], quizSolved = 0 } = {}) => {
    const facts = createFacts();
    before.forEach((ops) => record(facts, FLAG, ops));
    if (edited) recordRubyEdit(facts);
    after.forEach((ops) => record(facts, FLAG, ops));
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: 'ruby', partQuizSolved: quizSolved } })
        .satisfied;
};
// 旗で、ペンを下ろして、times 回（steps 歩動かす・degrees 度回す）を実行した記録
const polygon = (times, steps, degrees, { turn = 'motion_turnleft', before = [] } = {}) => [
    ['pen_clear'],
    ['pen_penDown'],
    ...before,
    ['control_repeat', { TIMES: times }],
    ...Array.from({ length: times }, () => [
        ['motion_movesteps', { STEPS: steps }],
        [turn, { DEGREES: degrees }],
    ]).flat(),
];

describe('Ruby course R2 "正多角形をかこう（Ruby）" (#3048)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Ruby course of sound and shapes, for 算数・小学 5 年生〜, after R1', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.RUBY);
        expect(course.category).toBe(COURSE_CATEGORIES.SOUND_AND_SHAPES);
        expect(course.audience).toEqual({ grades: [5, 6], subject: SUBJECTS.MATH });
        expect(validateCourse(course)).toEqual([]);
        expect(COURSES.indexOf(course)).toBeGreaterThan(COURSES.indexOf(findCourse('kyou-kara-programmer-ruby')));
        // 書籍の第 5 章（ブロックのコースと同じ教材）
        expect(course.materials.map((m) => m.id)).toEqual(['kirakira-ruby-ch5']);
    });

    test('opens the Ruby tab in furigana mode with the pen, with the commands of Ruby version 2', () => {
        expect(course.setup).toEqual({ rubyMode: 'furigana', extensions: ['pen'] });
        LESSON_IDS.forEach((id) =>
            expect(setupForChallenge(course, challenge(id))).toEqual(
                expect.objectContaining({ tab: 'ruby', rubyMode: 'furigana', rubyVersion: 2, extensions: ['pen'] }),
            ),
        );
    });

    test('has 3 lessons to read, rewrite and write Ruby; writing is advanced', () => {
        const lessons = courseLessons(course);
        expect(course.warmupLessons).toEqual([]);
        expect(lessons.map((l) => l.id)).toEqual(Object.keys(STAGES));
        lessons.forEach((lesson, i) => {
            expect(lessonNumberOf(course, lesson)).toBe(i + 1);
            expect(lesson.challenges.map((c) => c.id.replace(/^ruby2-l\d-/, ''))).toEqual(STAGES[lesson.id]);
            expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
            expect(lesson.checkCount).toBe(3);
        });
        expect(courseSize(course)).toEqual({ lessonCount: 3, challengeCount: 12 });
    });

    test('has the texts in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.seitakakkei-wo-kakou-ruby\.|lesson\.ruby2-l\d\.|challenge\.ruby2-l\d-)/.test(id),
        );
        expect(ja['gui.lessons.course.seitakakkei-wo-kakou-ruby.name']).toBe('正多角形をかこう（Ruby）');
        expect(ids).toContain('gui.lessons.course.seitakakkei-wo-kakou-ruby.description');
        ids.forEach((id) => {
            expect(en[id]).toEqual(expect.any(String));
            expect(jaHira[id]).toEqual(expect.any(String));
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/[一-龯]/) });
        });
        Object.keys(STAGES).forEach((id) => expect(ids).toContain(`gui.lessons.lesson.${id}.name`));
        LESSON_IDS.forEach((id) => {
            const c = challenge(id);
            const quiz = c.partQuiz ? c.partQuiz.questions.map((question) => question.name) : [];
            [c.name, c.task, ...c.steps.map((s) => s.title), ...c.debug, ...quiz].forEach((m) =>
                expect(ids).toContain(m.id),
            );
        });
    });

    test('every challenge has a goal that validates, hints and the answer program in Ruby version 2', () => {
        LESSON_IDS.forEach((id) => {
            const c = challenge(id);
            expect(validateGoal(c.goal)).toEqual([]);
            expect(c.steps.length).toBeGreaterThan(0);
            expect(c.debug.length).toBeGreaterThan(0);
            const code = localizeCode(c.code, 'ja');
            expect(code).toMatch(/^when_flag_clicked do\n {2}pen\.clear\n {2}pen\.down\n/);
            expect(code).not.toMatch(/self\.when|:flag_clicked/);
        });
    });
});

describe('the reading challenges ask which line a command is in', () => {
    test('they start with the answer and ask 3 lines of it', () => {
        ['ruby2-l1-read', 'ruby2-l2-read', 'ruby2-l3-read'].forEach((id) => {
            const c = challenge(id);
            expect(c.setup.code).toEqual(c.code);
            expect(validatePartQuiz(c.partQuiz)).toEqual([]);
            expect(c.partQuiz.questions).toHaveLength(3);
            expect(c.goal).toEqual([{ type: 'partQuiz', count: 3 }]);
            expect(evaluate(id, { quizSolved: 2 })).toBe(false);
            expect(evaluate(id, { quizSolved: 3 })).toBe(true);
            expect(c.steps[0]).toEqual(
                expect.objectContaining({ target: HINT_TARGETS.RUBY_EDITOR, blocks: c.code, ruby: c.code }),
            );
        });
    });

    test('lesson 1 asks pen.down, N.times and turn_left', () => {
        const code = challenge('ruby2-l1-read').code;
        expect(challenge('ruby2-l1-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, 'pen.down'),
            lineOf(code, '4.times do'),
            lineOf(code, 'turn_left(90)'),
        ]);
    });

    test('lesson 2 asks pen.clear, N.times and the turn of 360 / n', () => {
        const code = challenge('ruby2-l2-read').code;
        expect(code).toMatch(/turn_left\(360 \/ 6\)/);
        expect(challenge('ruby2-l2-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, 'pen.clear'),
            lineOf(code, '6.times do'),
            lineOf(code, 'turn_left(360 / 6)'),
        ]);
    });

    test('lesson 3 asks the variable, the times of the variable and the turn of 360 / $n', () => {
        const code = challenge('ruby2-l3-read').code;
        expect(code).toMatch(/\$n = 6\n {2}\$n\.times do\n/);
        expect(challenge('ruby2-l3-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, '$n = 6'),
            lineOf(code, '$n.times do'),
            lineOf(code, 'turn_left(360 / $n)'),
        ]);
    });
});

describe('the rewriting challenges change only numbers to change the shape', () => {
    test('they start with the program of the lesson and point at the line to rewrite', () => {
        const lines = {
            'ruby2-l1-edit-hexagon': '4.times do',
            'ruby2-l1-edit-size': 'move(100)',
            'ruby2-l2-edit-octagon': '6.times do',
            'ruby2-l2-edit-circle': '6.times do',
            'ruby2-l3-edit-n': '$n = 6',
            'ruby2-l3-edit-star': '$n = 6',
        };
        Object.entries(lines).forEach(([id, text]) => {
            const c = challenge(id);
            const read = challenge(id.replace(/-edit-.*$/, '-read'));
            expect(c.setup.code).toEqual(read.code);
            expect(c.goal).toContainEqual({ type: 'rubyEdited' });
            expect(c.steps[0].target).toBe(HINT_TARGETS.RUBY_EDITOR);
            expect(c.steps[0].focus).toEqual({ kind: HINT_FOCUS.RUBY_LINE, line: lineOf(read.code, text) });
        });
    });

    test('1-2 draws a regular hexagon (6 times, 60 degrees)', () => {
        expect(evaluate('ruby2-l1-edit-hexagon', { edited: true, after: [polygon(6, 100, 60)] })).toBe(true);
        // 右に回しても同じ正六角形
        const right = polygon(6, 100, 60, { turn: 'motion_turnright' });
        expect(evaluate('ruby2-l1-edit-hexagon', { edited: true, after: [right] })).toBe(true);
        expect(evaluate('ruby2-l1-edit-hexagon', { edited: true, after: [polygon(4, 100, 90)] })).toBe(false);
        expect(evaluate('ruby2-l1-edit-hexagon', { after: [polygon(6, 100, 60)] })).toBe(false);
    });

    test('1-3 changes the length of a side', () => {
        expect(evaluate('ruby2-l1-edit-size', { edited: true, after: [polygon(4, 50, 90)] })).toBe(true);
        expect(evaluate('ruby2-l1-edit-size', { edited: true, after: [polygon(4, 100, 90)] })).toBe(false);
        expect(evaluate('ruby2-l1-edit-size', { after: [polygon(4, 50, 90)] })).toBe(false);
    });

    test('2-2 draws a regular octagon with 360 / 8', () => {
        expect(evaluate('ruby2-l2-edit-octagon', { edited: true, after: [polygon(8, 60, 45)] })).toBe(true);
        expect(evaluate('ruby2-l2-edit-octagon', { edited: true, after: [polygon(8, 60, 60)] })).toBe(false);
        expect(evaluate('ruby2-l2-edit-octagon', { edited: true, after: [polygon(6, 60, 60)] })).toBe(false);
        expect(evaluate('ruby2-l2-edit-octagon', { after: [polygon(8, 60, 45)] })).toBe(false);
    });

    test('2-3 comes near a circle with 36 corners', () => {
        expect(evaluate('ruby2-l2-edit-circle', { edited: true, after: [polygon(36, 10, 10)] })).toBe(true);
        expect(evaluate('ruby2-l2-edit-circle', { edited: true, after: [polygon(12, 10, 30)] })).toBe(false);
        expect(evaluate('ruby2-l2-edit-circle', { after: [polygon(36, 10, 10)] })).toBe(false);
    });

    test('3-2 changes only the variable to draw another regular polygon', () => {
        const withN = (n) => polygon(n, 60, 360 / n, { before: [['data_setvariableto', { VALUE: n }]] });
        expect(evaluate('ruby2-l3-edit-n', { edited: true, after: [withN(8)] })).toBe(true);
        expect(evaluate('ruby2-l3-edit-n', { edited: true, after: [withN(3)] })).toBe(true);
        expect(evaluate('ruby2-l3-edit-n', { edited: true, after: [withN(6)] })).toBe(false);
        expect(evaluate('ruby2-l3-edit-n', { after: [withN(8)] })).toBe(false);
    });

    test('3-3 draws a star with 5 corners (144 degrees)', () => {
        const star = polygon(5, 60, 144, { before: [['data_setvariableto', { VALUE: 5 }]] });
        expect(evaluate('ruby2-l3-edit-star', { edited: true, after: [star] })).toBe(true);
        const pentagon = polygon(5, 60, 72, { before: [['data_setvariableto', { VALUE: 5 }]] });
        expect(evaluate('ruby2-l3-edit-star', { edited: true, after: [pentagon] })).toBe(false);
        expect(evaluate('ruby2-l3-edit-star', { after: [star] })).toBe(false);
    });

    test('3-3 makes the star big so that the cat does not hide it', () => {
        // ネコ（およそ 96 × 101）が中央にいるので、辺が 60 の星はほとんどネコの下に隠れる
        const c = challenge('ruby2-l3-edit-star');
        const read = challenge('ruby2-l3-read').code;
        expect(c.code).toMatch(/move\(150\)/);
        expect(c.code).toMatch(/turn_left\(720 \/ \$n\)/);
        expect(c.steps.map((s) => s.focus)).toEqual([
            { kind: HINT_FOCUS.RUBY_LINE, line: lineOf(read, '$n = 6') },
            { kind: HINT_FOCUS.RUBY_LINE, line: lineOf(read, 'turn_left(360 / $n)') },
            { kind: HINT_FOCUS.RUBY_LINE, line: lineOf(read, 'move(60)') },
            null,
        ]);
        expect(c.steps[3].target).toBe(HINT_TARGETS.GREEN_FLAG);
        // 判定は辺の長さによらない（辺が 150 でも 60 のままでも、星ならできた）
        [150, 60].forEach((steps) => {
            const star = polygon(5, steps, 144, { before: [['data_setvariableto', { VALUE: 5 }]] });
            expect(evaluate('ruby2-l3-edit-star', { edited: true, after: [star] })).toBe(true);
        });
    });
});

describe('the writing challenges write a polygon from a blank Ruby tab (advanced)', () => {
    test('give the hints in 3 steps: the blocks, the Ruby with blanks, then run', () => {
        ['ruby2-l1-write', 'ruby2-l2-write', 'ruby2-l3-write'].forEach((id) => {
            const c = challenge(id);
            expect(c.setup).toBeNull();
            expect(c.allowedBlocks).toEqual(
                expect.objectContaining({
                    pen: ['pen_clear', 'pen_penDown'],
                    control: ['control_repeat'],
                }),
            );
            expect(c.steps).toHaveLength(3);
            expect(c.steps[0]).toEqual(expect.objectContaining({ blocks: c.code, ruby: null }));
            expect(localizeCode(c.steps[1].ruby, 'ja')).toMatch(/＿＿/);
            expect(c.steps[2].focus).toEqual({ kind: HINT_FOCUS.RUBY_RUN });
        });
    });

    test('1-4 writes a regular triangle', () => {
        expect(evaluate('ruby2-l1-write', { edited: true, after: [polygon(3, 100, 120)] })).toBe(true);
        expect(evaluate('ruby2-l1-write', { edited: true, after: [polygon(3, 100, 60)] })).toBe(false);
        expect(evaluate('ruby2-l1-write', { after: [polygon(3, 100, 120)] })).toBe(false);
    });

    test('2-4 writes a regular decagon with 360 / 10', () => {
        expect(challenge('ruby2-l2-write').allowedBlocks.operators).toEqual(['operator_divide']);
        expect(evaluate('ruby2-l2-write', { edited: true, after: [polygon(10, 40, 36)] })).toBe(true);
        expect(evaluate('ruby2-l2-write', { edited: true, after: [polygon(6, 40, 60)] })).toBe(false);
    });

    test('3-4 writes a regular pentagon with a variable', () => {
        expect(challenge('ruby2-l3-write').allowedBlocks.data).toEqual(['data_setvariableto', 'data_variable']);
        const withN = polygon(5, 60, 72, { before: [['data_setvariableto', { VALUE: 5 }]] });
        expect(evaluate('ruby2-l3-write', { edited: true, after: [withN] })).toBe(true);
        // 変数を使わずに書いたもの
        expect(evaluate('ruby2-l3-write', { edited: true, after: [polygon(5, 60, 72)] })).toBe(false);
        expect(evaluate('ruby2-l3-write', { after: [withN] })).toBe(false);
    });
});

describe('the Ruby tab shows the Ruby of R2 as written', () => {
    // 読む段は行の番号で聞くので、ルビータブ（ブロックから作る Ruby・version 2）の行が書いた Ruby の行と同じでなければならない
    const codes = LESSON_IDS.flatMap((id) => {
        const c = challenge(id);
        return [...new Set([c.setup && c.setup.code, c.code].filter(Boolean))].map((code) => [id, code]);
    });

    test.each(codes)('%s', async (name, code) => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: 2 });
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(code.trim());
    });
});
