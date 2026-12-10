/**
 * Ruby のコース R5「キャッチゲームをつくろう（Ruby）」（#3051・EPIC #2806）の仕様。ブロックのコース「キャッチゲームをつくろう」
 * （#2798）の Ruby 版で、イベント（旗・キー・`until`・`if touching?`）とクローン（`create_clone`・`when_start_as_a_clone`・
 * `delete_this_clone`）を、読む → 書きかえる ×2 → 書く（発展）の段で学ぶ。スクリプトの実行を記録して、goal を満たす／
 * 満たさないを確かめる。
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

const COURSE_ID = 'catch-game-wo-tsukurou-ruby';
const LOCALES = ['ja', 'ja-Hira', 'en'];
// 読む → 書きかえる ×2 → 書く（発展）
const STAGES = {
    'ruby5-l1': ['read', 'edit-speed', 'edit-say', 'write'],
    'ruby5-l2': ['read', 'edit-wait', 'edit-score', 'write'],
};
const LESSON_IDS = Object.entries(STAGES).flatMap(([lesson, stages]) => stages.map((stage) => `${lesson}-${stage}`));
const challenge = (id) => findChallenge(id).challenge;
const lineOf = (code, text) => code.split('\n').findIndex((line) => line.includes(text)) + 1;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
const KEY = (key) => ({ hat: 'event_whenkeypressed', fields: { KEY_OPTION: key } });
const CLONE = { hat: 'control_start_as_clone', fields: {} };
// runs: [trigger, [[opcode, args], ...]]
const evaluate = (id, runs, { edited = true, quizSolved = 0 } = {}) => {
    const facts = createFacts();
    if (edited) recordRubyEdit(facts);
    runs.forEach(([trigger, ops]) => {
        const run = startRun(facts, { trigger, targetId: 'apple' });
        ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
    });
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: 'ruby', partQuizSolved: quizSolved } })
        .satisfied;
};
const fall = (dy = -5) => [['control_repeat_until'], ['motion_changeyby', { DY: dy }]];
const BOWL = ['sensing_touchingobject', { TOUCHINGOBJECTMENU: 'Bowl' }];
const say = (text) => ['looks_sayforsecs', { MESSAGE: text, SECS: 1 }];
const times = (n, ops) => Array.from({ length: n }, () => ops).flat();

describe('Ruby course R5 "キャッチゲームをつくろう（Ruby）" (#3051)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Ruby course of apps and games, for 学級活動・小学 5 年生〜, after R1', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.RUBY);
        expect(course.category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(course.audience).toEqual({ grades: [5, 6], subject: SUBJECTS.CLASS_ACTIVITIES });
        expect(validateCourse(course)).toEqual([]);
        expect(COURSES.indexOf(course)).toBeGreaterThan(COURSES.indexOf(findCourse('kyou-kara-programmer-ruby')));
        // 書籍の第 4 章（ブロックのコースと同じ教材）
        expect(course.materials.map((m) => m.id)).toEqual(['kirakira-ruby-ch4']);
    });

    test('opens the Ruby tab in furigana mode, with the commands of Ruby version 2', () => {
        expect(course.setup).toEqual({ rubyMode: 'furigana' });
        LESSON_IDS.forEach((id) =>
            expect(setupForChallenge(course, challenge(id))).toEqual(
                expect.objectContaining({ tab: 'ruby', rubyMode: 'furigana', rubyVersion: 2 }),
            ),
        );
    });

    test('has 2 lessons to read, rewrite and write Ruby; writing is advanced', () => {
        const lessons = courseLessons(course);
        expect(course.warmupLessons).toEqual([]);
        expect(lessons.map((l) => l.id)).toEqual(Object.keys(STAGES));
        lessons.forEach((lesson, i) => {
            expect(lessonNumberOf(course, lesson)).toBe(i + 1);
            expect(lesson.challenges.map((c) => c.id.replace(/^ruby5-l\d-/, ''))).toEqual(STAGES[lesson.id]);
            expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
            expect(lesson.checkCount).toBe(3);
        });
        expect(courseSize(course)).toEqual({ lessonCount: 2, challengeCount: 8 });
    });

    test('has the texts in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.catch-game-wo-tsukurou-ruby\.|lesson\.ruby5-l\d\.|challenge\.ruby5-l\d-)/.test(
                id,
            ),
        );
        expect(ja['gui.lessons.course.catch-game-wo-tsukurou-ruby.name']).toBe('キャッチゲームをつくろう（Ruby）');
        expect(ids).toContain('gui.lessons.course.catch-game-wo-tsukurou-ruby.description');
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
            LOCALES.forEach((locale) => {
                const code = localizeCode(c.code, locale);
                expect(code).toMatch(/^when_(flag_clicked|key_pressed\("right arrow"\)) do\n/);
                expect(code).not.toMatch(/self\.when|:flag_clicked|\$得点|\$とくてん/);
            });
        });
    });

    test('the Bowl moves with the arrow keys in every challenge (its program is put in at the start)', () => {
        LESSON_IDS.filter((id) => !id.endsWith('l1-write')).forEach((id) => {
            const c = challenge(id);
            expect(c.setup.sprites).toEqual(['Apple', 'Bowl']);
            expect(c.setup.spriteCodes.map((s) => s.sprite)).toEqual(['Bowl']);
            expect(c.setup.spriteCodes[0].code).toMatch(/when_key_pressed\("left arrow"\) do\n {2}self\.x -= 10/);
        });
        // 書く段（レッスン 1）は、ボウルを白紙から書く。リンゴは落ちてくる
        const write = challenge('ruby5-l1-write');
        expect(write.setup.sprites).toEqual(['Bowl', 'Apple']);
        expect(write.setup.code).toBeUndefined();
        expect(write.setup.spriteCodes.map((s) => s.sprite)).toEqual(['Apple']);
    });
});

describe('the reading challenges ask which line a command is in', () => {
    test('they start with the answer and ask 3 lines of it', () => {
        ['ruby5-l1-read', 'ruby5-l2-read'].forEach((id) => {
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
            LOCALES.forEach((locale) => {
                const lines = localizeCode(c.code, locale).split('\n');
                c.partQuiz.questions.forEach(({ rubyLine }) =>
                    expect(lines.filter((line) => line === lines[rubyLine - 1])).toHaveLength(1),
                );
            });
        });
    });

    test('lesson 1 asks until, the falling and the touching of the bowl', () => {
        const code = localizeCode(challenge('ruby5-l1-read').code, 'ja');
        expect(code).toMatch(
            /until touching\?\("_edge_"\)\n {4}self\.y -= 5\n {4}if touching\?\("Bowl"\)\n {6}say\("キャッチ！", 1\)/,
        );
        expect(challenge('ruby5-l1-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, 'until touching?'),
            lineOf(code, 'self.y -= 5'),
            lineOf(code, 'if touching?("Bowl")'),
        ]);
    });

    test('lesson 2 asks the clone commands', () => {
        const code = localizeCode(challenge('ruby5-l2-read').code, 'ja');
        expect(code).toMatch(/loop do\n {4}create_clone\("_myself_"\)\n {4}sleep\(1\)\n {2}end\n/);
        expect(code).toMatch(/when_start_as_a_clone do\n/);
        expect(code).toMatch(/ {6}\$score \+= 1\n/);
        expect(code).toMatch(/ {2}delete_this_clone\nend\n$/);
        expect(challenge('ruby5-l2-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, 'create_clone'),
            lineOf(code, 'when_start_as_a_clone'),
            lineOf(code, 'delete_this_clone'),
        ]);
    });
});

describe('the rewriting challenges change a number or a word of the catch game', () => {
    test('they start with the program of the lesson and point at the line to rewrite', () => {
        const lines = {
            'ruby5-l1-edit-speed': 'self.y -= 5',
            'ruby5-l1-edit-say': 'say(',
            'ruby5-l2-edit-wait': 'sleep(1)',
            'ruby5-l2-edit-score': '$score += 1',
        };
        Object.entries(lines).forEach(([id, text]) => {
            const c = challenge(id);
            const read = challenge(id.replace(/-edit-.*$/, '-read'));
            expect(c.setup).toEqual(read.setup);
            expect(c.goal).toContainEqual({ type: 'rubyEdited' });
            expect(c.steps[0].target).toBe(HINT_TARGETS.RUBY_EDITOR);
            LOCALES.forEach((locale) =>
                expect(c.steps[0].focus).toEqual({
                    kind: HINT_FOCUS.RUBY_LINE,
                    line: lineOf(localizeCode(read.code, locale), text),
                }),
            );
        });
    });

    test('1-2 changes the speed of the fall', () => {
        expect(evaluate('ruby5-l1-edit-speed', [[FLAG, times(20, fall(-10))]])).toBe(true);
        expect(evaluate('ruby5-l1-edit-speed', [[FLAG, times(20, fall(-5))]])).toBe(false);
        // 上へ動くのは落ちるのではない
        expect(evaluate('ruby5-l1-edit-speed', [[FLAG, times(20, fall(5))]])).toBe(false);
        expect(evaluate('ruby5-l1-edit-speed', [[FLAG, times(20, fall(-10))]], { edited: false })).toBe(false);
    });

    test('1-3 says another word when the apple touches the bowl', () => {
        const caught = (text) => [FLAG, [...fall(), BOWL, say(text), ['looks_hide']]];
        expect(evaluate('ruby5-l1-edit-say', [caught('やったね！')])).toBe(true);
        expect(evaluate('ruby5-l1-edit-say', [caught('Yay!')])).toBe(true);
        expect(evaluate('ruby5-l1-edit-say', [caught('キャッチ！')])).toBe(false);
        expect(evaluate('ruby5-l1-edit-say', [caught('Caught!')])).toBe(false);
        expect(evaluate('ruby5-l1-edit-say', [caught('やったね！')], { edited: false })).toBe(false);
    });

    test('2-2 changes the time between the clones', () => {
        const maker = (secs) => [
            FLAG,
            [['looks_hide'], ...times(3, [['control_create_clone_of'], ['control_wait', { DURATION: secs }]])],
        ];
        expect(evaluate('ruby5-l2-edit-wait', [maker(0.5)])).toBe(true);
        expect(evaluate('ruby5-l2-edit-wait', [maker(1)])).toBe(false);
        expect(evaluate('ruby5-l2-edit-wait', [maker(0.5)], { edited: false })).toBe(false);
    });

    test('2-3 changes the points of a catch', () => {
        const caught = (value) => [CLONE, [...fall(), BOWL, ['data_changevariableby', { VALUE: value }]]];
        expect(evaluate('ruby5-l2-edit-score', [caught(10)])).toBe(true);
        expect(evaluate('ruby5-l2-edit-score', [caught(1)])).toBe(false);
        // 旗のスクリプト（得点を 0 にする）ではない
        expect(evaluate('ruby5-l2-edit-score', [[FLAG, [['data_changevariableby', { VALUE: 10 }]]]])).toBe(false);
        expect(evaluate('ruby5-l2-edit-score', [caught(10)], { edited: false })).toBe(false);
    });
});

describe('the writing challenges write the catch game from a blank Ruby tab (advanced)', () => {
    test('give the hints in 3 steps: the blocks, the Ruby with blanks, then run', () => {
        ['ruby5-l1-write', 'ruby5-l2-write'].forEach((id) => {
            const c = challenge(id);
            expect(c.setup.code).toBeUndefined();
            expect(c.allowedBlocks).toEqual(expect.any(Object));
            expect(c.steps).toHaveLength(3);
            expect(c.steps[0]).toEqual(expect.objectContaining({ blocks: c.code, ruby: null }));
            expect(localizeCode(c.steps[1].ruby, 'ja')).toMatch(/＿＿/);
            // 穴あきの Ruby は、穴を埋めると答えになる（穴の外の += / -= が答えと違うと、埋めても答えにならない）
            const holes = localizeCode(c.steps[1].ruby, 'ja')
                .split('＿＿')
                .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
                .join('[^\\n]+?');
            expect(localizeCode(c.code, 'ja')).toMatch(new RegExp(`^${holes}$`));
            expect(c.steps[2].focus).toEqual({ kind: HINT_FOCUS.RUBY_RUN });
        });
    });

    test('1-4 moves the bowl right and left with the arrow keys', () => {
        const right = [KEY('right arrow'), [['motion_changexby', { DX: 10 }]]];
        const left = [KEY('left arrow'), [['motion_changexby', { DX: -10 }]]];
        expect(evaluate('ruby5-l1-write', [right, left])).toBe(true);
        expect(evaluate('ruby5-l1-write', [right])).toBe(false);
        // 左の矢印キーで右へ動くのはまちがい
        expect(evaluate('ruby5-l1-write', [right, [KEY('left arrow'), [['motion_changexby', { DX: 10 }]]]])).toBe(
            false,
        );
        expect(evaluate('ruby5-l1-write', [right, left], { edited: false })).toBe(false);
    });

    test('2-4 makes 3 clones that fall and delete themselves', () => {
        const maker = [FLAG, [['looks_hide'], ...times(3, [['control_create_clone_of'], ['control_wait']])]];
        const clone = [
            CLONE,
            [['operator_random'], ['looks_show'], ...times(5, fall()), ['control_delete_this_clone']],
        ];
        expect(evaluate('ruby5-l2-write', [maker, clone])).toBe(true);
        expect(evaluate('ruby5-l2-write', [[FLAG, times(2, [['control_create_clone_of']])], clone])).toBe(false);
        expect(evaluate('ruby5-l2-write', [maker, [CLONE, [['control_delete_this_clone']]]])).toBe(false);
        expect(evaluate('ruby5-l2-write', [maker, clone], { edited: false })).toBe(false);
    });
});

describe('the Ruby tab shows the Ruby of R5 as written', () => {
    // 読む段は行の番号で聞くので、ルビータブ（ブロックから作る Ruby・version 2）の行が書いた Ruby の行と同じでなければならない
    const codes = LESSON_IDS.flatMap((id) => {
        const c = challenge(id);
        const all = [c.setup && c.setup.code, c.code, ...((c.setup && c.setup.spriteCodes) || []).map((s) => s.code)];
        return LOCALES.flatMap((locale) =>
            [...new Set(all.filter(Boolean).map((code) => localizeCode(code, locale)))].map((code) => [
                `${id} ${locale}`,
                code,
            ]),
        );
    });

    test.each(codes)('%s', async (name, code) => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: 2 });
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(code.trim());
    });
});
