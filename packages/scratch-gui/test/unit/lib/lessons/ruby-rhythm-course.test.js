/**
 * Ruby のコース R4「リズムをつくろう（Ruby）」（#3050・EPIC #2806）の仕様。ブロックのコース「リズムをつくろう」（#2796）の
 * Ruby 版で、音楽の命令（`music.play_drum`・`music.rest`・`music.instrument`・`music.play_note`）とくり返しを、
 * 読む → 書きかえる ×2 → 書く（発展）の段で学ぶ。スクリプトの実行を記録して、goal を満たす／満たさないを確かめる。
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

const COURSE_ID = 'rizumu-wo-tsukurou-ruby';
// 読む → 書きかえる ×2 → 書く（発展）
const STAGES = {
    'ruby4-l1': ['read', 'edit-drum', 'edit-times', 'write'],
    'ruby4-l2': ['read', 'edit-instrument', 'edit-note', 'write'],
};
const LESSON_IDS = Object.entries(STAGES).flatMap(([lesson, stages]) => stages.map((stage) => `${lesson}-${stage}`));
const challenge = (id) => findChallenge(id).challenge;
const lineOf = (code, text) => code.split('\n').findIndex((line) => line.includes(text)) + 1;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
const KEY = (key) => ({ hat: 'event_whenkeypressed', fields: { KEY_OPTION: key } });
// runs: [trigger, [[opcode, args], ...]]
const evaluate = (id, runs, { edited = true, quizSolved = 0 } = {}) => {
    const facts = createFacts();
    if (edited) recordRubyEdit(facts);
    runs.forEach(([trigger, ops]) => {
        const run = startRun(facts, { trigger, targetId: 'cat' });
        ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
    });
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: 'ruby', partQuizSolved: quizSolved } })
        .satisfied;
};
const drum = (drumNo, beats = 1) => ['music_playDrumForBeats', { DRUM: drumNo, BEATS: beats }];
const rest = ['music_restForBeats', { BEATS: 1 }];
const note = (n, beats = 1) => ['music_playNoteForBeats', { NOTE: n, BEATS: beats }];
// times 回くり返す（control_repeat はくり返しのたびに呼ばれる）
const repeat = (times, body) =>
    Array.from({ length: times }, () => [['control_repeat', { TIMES: times }], ...body]).flat();

describe('Ruby course R4 "リズムをつくろう（Ruby）" (#3050)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Ruby course of sound and shapes, for 音楽・小学 5 年生〜, after R1', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.RUBY);
        expect(course.category).toBe(COURSE_CATEGORIES.SOUND_AND_SHAPES);
        expect(course.audience).toEqual({ grades: [5, 6], subject: SUBJECTS.MUSIC });
        expect(validateCourse(course)).toEqual([]);
        expect(COURSES.indexOf(course)).toBeGreaterThan(COURSES.indexOf(findCourse('kyou-kara-programmer-ruby')));
        // 書籍の第 2 章（ブロックのコースと同じ教材）
        expect(course.materials.map((m) => m.id)).toEqual(['kirakira-ruby-ch2']);
    });

    test('opens the Ruby tab in furigana mode with the music, with the commands of Ruby version 2', () => {
        expect(course.setup).toEqual({ rubyMode: 'furigana', extensions: ['music'] });
        LESSON_IDS.forEach((id) =>
            expect(setupForChallenge(course, challenge(id))).toEqual(
                expect.objectContaining({ tab: 'ruby', rubyMode: 'furigana', rubyVersion: 2, extensions: ['music'] }),
            ),
        );
    });

    test('has 2 lessons to read, rewrite and write Ruby; writing is advanced', () => {
        const lessons = courseLessons(course);
        expect(course.warmupLessons).toEqual([]);
        expect(lessons.map((l) => l.id)).toEqual(Object.keys(STAGES));
        lessons.forEach((lesson, i) => {
            expect(lessonNumberOf(course, lesson)).toBe(i + 1);
            expect(lesson.challenges.map((c) => c.id.replace(/^ruby4-l\d-/, ''))).toEqual(STAGES[lesson.id]);
            expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
            expect(lesson.checkCount).toBe(3);
        });
        expect(courseSize(course)).toEqual({ lessonCount: 2, challengeCount: 8 });
    });

    test('has the texts in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.rizumu-wo-tsukurou-ruby\.|lesson\.ruby4-l\d\.|challenge\.ruby4-l\d-)/.test(id),
        );
        expect(ja['gui.lessons.course.rizumu-wo-tsukurou-ruby.name']).toBe('リズムをつくろう（Ruby）');
        expect(ids).toContain('gui.lessons.course.rizumu-wo-tsukurou-ruby.description');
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
            expect(code).toMatch(/^when_flag_clicked do\n/);
            expect(code).toMatch(/music\./);
            expect(code).not.toMatch(/self\.when|:flag_clicked|^\s*(play_drum|rest|play_note)\(/m);
        });
    });
});

describe('the reading challenges ask which line a command is in', () => {
    test('they start with the answer and ask 3 lines of it', () => {
        ['ruby4-l1-read', 'ruby4-l2-read'].forEach((id) => {
            const c = challenge(id);
            expect(c.setup.code).toEqual(c.code);
            expect(validatePartQuiz(c.partQuiz)).toEqual([]);
            expect(c.partQuiz.questions).toHaveLength(3);
            expect(c.goal).toEqual([{ type: 'partQuiz', count: 3 }]);
            expect(evaluate(id, [], { quizSolved: 2 })).toBe(false);
            expect(evaluate(id, [], { quizSolved: 3 })).toBe(true);
            expect(c.steps[0]).toEqual(
                expect.objectContaining({ target: HINT_TARGETS.RUBY_EDITOR, blocks: c.code, ruby: c.code }),
            );
            // 問う行は、プログラムの中で 1 つしかない文（同じ文の行がほかにあると、どちらを押せばよいか迷う）
            const lines = c.code.split('\n');
            c.partQuiz.questions.forEach(({ rubyLine }) =>
                expect(lines.filter((line) => line === lines[rubyLine - 1])).toHaveLength(1),
            );
        });
    });

    test('lesson 1 asks N.times, the rest and the end of the repeat', () => {
        const code = challenge('ruby4-l1-read').code;
        expect(code).toMatch(
            / {2}4\.times do\n( {4}music\.play_drum\(drum: 1, beats: 1\)\n){3} {4}music\.rest\(1\)\n {2}end\n/,
        );
        expect(challenge('ruby4-l1-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, '4.times do'),
            lineOf(code, 'music.rest(1)'),
            lineOf(code, '  end'),
        ]);
    });

    test('lesson 2 asks the instrument, the key and a note', () => {
        const code = challenge('ruby4-l2-read').code;
        expect(code).toMatch(/when_key_pressed\("1"\) do\n {2}music\.play_note\(note: 60, beats: 1\)\nend\n/);
        expect(challenge('ruby4-l2-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, 'music.instrument = 1'),
            lineOf(code, 'when_key_pressed("1")'),
            lineOf(code, 'note: 62'),
        ]);
    });
});

describe('the rewriting challenges change a number of the music commands', () => {
    const fourMeasures = repeat(4, [drum(1), drum(1), drum(1), rest]);

    test('they start with the program of the lesson and point at the line to rewrite', () => {
        const lines = {
            'ruby4-l1-edit-drum': 'music.play_drum(drum: 1, beats: 1)',
            'ruby4-l1-edit-times': '4.times do',
            'ruby4-l2-edit-instrument': 'music.instrument = 1',
            'ruby4-l2-edit-note': 'note: 64',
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

    test('1-2 plays another drum', () => {
        const bass = repeat(4, [drum(2), drum(1), drum(1), rest]);
        expect(evaluate('ruby4-l1-edit-drum', [[FLAG, bass]])).toBe(true);
        // ▼ の番号は文字で届くこともある
        expect(evaluate('ruby4-l1-edit-drum', [[FLAG, repeat(4, [drum('6'), rest])]])).toBe(true);
        expect(evaluate('ruby4-l1-edit-drum', [[FLAG, fourMeasures]])).toBe(false);
        expect(evaluate('ruby4-l1-edit-drum', [[FLAG, bass]], { edited: false })).toBe(false);
    });

    test('1-3 changes the times of the repeat', () => {
        const eight = repeat(8, [drum(1), drum(1), drum(1), rest]);
        expect(evaluate('ruby4-l1-edit-times', [[FLAG, eight]])).toBe(true);
        expect(evaluate('ruby4-l1-edit-times', [[FLAG, fourMeasures]])).toBe(false);
        expect(evaluate('ruby4-l1-edit-times', [[FLAG, eight]], { edited: false })).toBe(false);
    });

    test('2-2 changes the instrument', () => {
        const organ = [FLAG, [['music_setInstrument', { INSTRUMENT: 3 }]]];
        expect(evaluate('ruby4-l2-edit-instrument', [organ, [KEY('1'), [note(60)]]])).toBe(true);
        const piano = [FLAG, [['music_setInstrument', { INSTRUMENT: 1 }]]];
        expect(evaluate('ruby4-l2-edit-instrument', [piano, [KEY('1'), [note(60)]]])).toBe(false);
        expect(evaluate('ruby4-l2-edit-instrument', [organ], { edited: false })).toBe(false);
    });

    test('2-3 changes the note of the key 3', () => {
        expect(evaluate('ruby4-l2-edit-note', [[KEY('3'), [note(67)]]])).toBe(true);
        expect(evaluate('ruby4-l2-edit-note', [[KEY('3'), [note(64)]]])).toBe(false);
        // ほかのキーの音を変えたのではない
        expect(evaluate('ruby4-l2-edit-note', [[KEY('2'), [note(67)]]])).toBe(false);
        expect(evaluate('ruby4-l2-edit-note', [[KEY('3'), [note(67)]]], { edited: false })).toBe(false);
    });
});

describe('the writing challenges write music from a blank Ruby tab (advanced)', () => {
    test('give the hints in 3 steps: the blocks, the Ruby with blanks, then run', () => {
        ['ruby4-l1-write', 'ruby4-l2-write'].forEach((id) => {
            const c = challenge(id);
            expect(c.setup).toBeNull();
            expect(c.allowedBlocks).toEqual(
                expect.objectContaining({ event: ['event_whenflagclicked'], control: ['control_repeat'] }),
            );
            expect(c.steps).toHaveLength(3);
            expect(c.steps[0]).toEqual(expect.objectContaining({ blocks: c.code, ruby: null }));
            expect(localizeCode(c.steps[1].ruby, 'ja')).toMatch(/＿＿/);
            expect(c.steps[2].focus).toEqual({ kind: HINT_FOCUS.RUBY_RUN });
        });
    });

    test('1-4 writes "don tan" with the bass drum and the snare drum in a repeat', () => {
        const donTan = repeat(8, [drum(2), drum(1)]);
        expect(evaluate('ruby4-l1-write', [[FLAG, donTan]])).toBe(true);
        // くり返しを使わずにならべたもの
        expect(evaluate('ruby4-l1-write', [[FLAG, [drum(2), drum(1), drum(2), drum(1)]]])).toBe(false);
        // スネアドラムだけ
        expect(evaluate('ruby4-l1-write', [[FLAG, repeat(8, [drum(1), drum(1)])]])).toBe(false);
        expect(evaluate('ruby4-l1-write', [[FLAG, donTan]], { edited: false })).toBe(false);
    });

    test('2-4 writes a melody of 3 notes in a repeat', () => {
        const melody = repeat(2, [note(60, 0.5), note(62, 0.5), note(64)]);
        expect(evaluate('ruby4-l2-write', [[FLAG, melody]])).toBe(true);
        expect(evaluate('ruby4-l2-write', [[FLAG, [note(60, 0.5), note(62, 0.5), note(64)]]])).toBe(false);
        expect(evaluate('ruby4-l2-write', [[FLAG, repeat(2, [note(60), note(60)])]])).toBe(false);
        expect(evaluate('ruby4-l2-write', [[FLAG, melody]], { edited: false })).toBe(false);
    });
});

describe('the Ruby tab shows the Ruby of R4 as written', () => {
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
