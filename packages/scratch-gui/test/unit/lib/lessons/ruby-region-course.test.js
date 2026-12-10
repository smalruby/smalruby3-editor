/**
 * Ruby のコース R3「ちほうクイズをつくろう（Ruby）」（#3049・EPIC #2806）の仕様。ブロックのコース「ちほうクイズをつくろう」
 * （#2797）の Ruby 版で、`==`（くらべる）と配列（リスト）を、読む → 書きかえる ×2 → 書く（発展）の段で学ぶ。
 * 言った文字と答え・スクリプトの実行を記録して、goal を満たす／満たさないを確かめる。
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
    recordAnswer,
    recordExecution,
    recordRubyEdit,
    recordSay,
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

const COURSE_ID = 'chihou-quiz-wo-tsukurou-ruby';
// 読む → 書きかえる ×2 → 書く（発展）
const STAGES = {
    'ruby3-l1': ['read', 'edit-question', 'edit-say', 'write'],
    'ruby3-l2': ['read', 'edit-add', 'edit-item', 'write'],
};
const LESSON_IDS = Object.entries(STAGES).flatMap(([lesson, stages]) => stages.map((stage) => `${lesson}-${stage}`));
const challenge = (id) => findChallenge(id).challenge;
const lineOf = (code, text) => code.split('\n').findIndex((line) => line.includes(text)) + 1;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
// 旗のスクリプトを 1 回動かした記録。steps は ['op', opcode, args] / ['answer', text] / ['say', text]
const record = (facts, steps) => {
    const run = startRun(facts, { trigger: FLAG, targetId: 'cat' });
    steps.forEach(([kind, ...rest]) => {
        if (kind === 'op') recordExecution(facts, run, rest[0], rest[1] || {});
        if (kind === 'answer') recordAnswer(facts, rest[0]);
        if (kind === 'say') {
            recordExecution(facts, run, 'looks_sayforsecs', { MESSAGE: rest[0] });
            recordSay(facts, { targetId: 'cat', text: rest[0], run });
        }
    });
};
const evaluate = (id, runs, { edited = true, lists = {}, quizSolved = 0 } = {}) => {
    const facts = createFacts();
    if (edited) recordRubyEdit(facts);
    runs.forEach((steps) => record(facts, steps));
    const variables = Object.entries(lists).map(([name, value]) => ({ name, type: 'list', value, isStage: true }));
    return evaluateGoal(challenge(id).goal, facts, {
        variables,
        ui: { activeTab: 'ruby', partQuizSolved: quizSolved },
    }).satisfied;
};
// 旗で 1 問聞いて答え、言った（レッスン 1）
const askRun = (question, answer, text, extra = []) => [
    ['op', 'sensing_askandwait', { QUESTION: question }],
    ['answer', answer],
    ['op', 'control_if_else'],
    ...extra,
    ['say', text],
];

describe('Ruby course R3 "ちほうクイズをつくろう（Ruby）" (#3049)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Ruby course of apps and games, for 社会・小学 5 年生〜, after R2', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.RUBY);
        expect(course.category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(course.audience).toEqual({ grades: [5, 6], subject: SUBJECTS.SOCIAL_STUDIES });
        expect(validateCourse(course)).toEqual([]);
        expect(COURSES.indexOf(course)).toBeGreaterThan(COURSES.indexOf(findCourse('seitakakkei-wo-kakou-ruby')));
        // 書籍の第 3 章（ブロックのコースと同じ教材）
        expect(course.materials.map((m) => m.id)).toEqual(['kirakira-ruby-ch3']);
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
            expect(lesson.challenges.map((c) => c.id.replace(/^ruby3-l\d-/, ''))).toEqual(STAGES[lesson.id]);
            expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
            expect(lesson.checkCount).toBe(3);
        });
        expect(courseSize(course)).toEqual({ lessonCount: 2, challengeCount: 8 });
    });

    test('has the texts in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.chihou-quiz-wo-tsukurou-ruby\.|lesson\.ruby3-l\d\.|challenge\.ruby3-l\d-)/.test(
                id,
            ),
        );
        expect(ja['gui.lessons.course.chihou-quiz-wo-tsukurou-ruby.name']).toBe('ちほうクイズをつくろう（Ruby）');
        expect(ids).toContain('gui.lessons.course.chihou-quiz-wo-tsukurou-ruby.description');
        ids.forEach((id) => {
            expect(en[id]).toEqual(expect.any(String));
            expect(jaHira[id]).toEqual(expect.any(String));
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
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
            expect(Object.keys(c.code).sort()).toEqual(['en', 'ja', 'ja-Hira']);
            const code = localizeCode(c.code, 'ja');
            expect(code).toMatch(/^when_flag_clicked do\n/);
            expect(code).not.toMatch(/self\.when|:flag_clicked/);
            // 変数とリストの名前は英字（R1 と同じ。Ruby の名前を日本語で打たなくてよい）
            expect(code).not.toMatch(/\$[^a-z]/);
            expect(c.code['ja-Hira']).not.toMatch(/\p{Script=Han}/u);
        });
    });
});

describe('the reading challenges ask which line a command is in', () => {
    test('they start with the answer and ask 3 lines of it', () => {
        ['ruby3-l1-read', 'ruby3-l2-read'].forEach((id) => {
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
        });
    });

    test('lesson 1 asks ask, the == of if and else', () => {
        const code = localizeCode(challenge('ruby3-l1-read').code, 'ja');
        expect(code).toMatch(/if answer == "ちゅうごく"/);
        expect(challenge('ruby3-l1-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, 'ask('),
            lineOf(code, 'if answer =='),
            lineOf(code, 'else'),
        ]);
    });

    test('lesson 2 asks push, the == with an item of the list and the count up of the number', () => {
        const code = localizeCode(challenge('ruby3-l2-read').code, 'ja');
        expect(code).toMatch(/\$prefectures\.push\("鳥取"\)/);
        expect(challenge('ruby3-l2-read').partQuiz.questions.map((q) => q.rubyLine)).toEqual([
            lineOf(code, '$prefectures.push("鳥取")'),
            lineOf(code, 'if answer == $regions[$number - 1]'),
            lineOf(code, '$number += 1'),
        ]);
    });
});

describe('the rewriting challenges', () => {
    test('they start with the program of the lesson and point at the line to rewrite', () => {
        const lines = {
            'ruby3-l1-edit-question': 'ask(',
            'ruby3-l1-edit-say': 'say("せいかい！", 2)',
            'ruby3-l2-edit-add': '$prefectures.push("香川")',
            'ruby3-l2-edit-item': '$prefectures.push("宮城")',
        };
        Object.entries(lines).forEach(([id, text]) => {
            const c = challenge(id);
            const read = challenge(id.replace(/-edit-.*$/, '-read'));
            expect(c.setup.code).toEqual(read.code);
            expect(c.goal).toContainEqual({ type: 'rubyEdited' });
            expect(c.steps[0].target).toBe(HINT_TARGETS.RUBY_EDITOR);
            expect(c.steps[0].focus).toEqual({
                kind: HINT_FOCUS.RUBY_LINE,
                line: lineOf(localizeCode(read.code, 'ja'), text),
            });
        });
    });

    test('1-2 asks another prefecture and says "せいかい" for its region', () => {
        const id = 'ruby3-l1-edit-question';
        expect(evaluate(id, [askRun('宮城県は何地方？', 'とうほく', 'せいかい！')])).toBe(true);
        expect(evaluate(id, [askRun('Which region is Miyagi in?', 'Tohoku', 'Correct!')])).toBe(true);
        // 書きかえる前のまま
        expect(evaluate(id, [askRun('鳥取県は何地方？', 'ちゅうごく', 'せいかい！')])).toBe(false);
        // 問いだけ書きかえて、くらべる答えはそのまま
        expect(evaluate(id, [askRun('宮城県は何地方？', 'ちゅうごく', 'せいかい！')])).toBe(false);
        expect(evaluate(id, [askRun('宮城県は何地方？', 'とうほく', 'せいかい！')], { edited: false })).toBe(false);
    });

    test('1-3 says another word for the right answer', () => {
        const id = 'ruby3-l1-edit-say';
        expect(evaluate(id, [askRun('鳥取県は何地方？', 'ちゅうごく', 'やったね！ せいかい！')])).toBe(true);
        expect(evaluate(id, [askRun('鳥取県は何地方？', 'ちゅうごく', 'すごい！')])).toBe(true);
        expect(evaluate(id, [askRun('鳥取県は何地方？', 'ちゅうごく', 'せいかい！')])).toBe(false);
        // 空白を足しただけ
        expect(evaluate(id, [askRun('鳥取県は何地方？', 'ちゅうごく', ' せいかい！ ')])).toBe(false);
        expect(evaluate(id, [askRun('鳥取県は何地方？', 'ちゅうごく', ' すごい！')])).toBe(true);
        // まちがえたときの言葉を書きかえただけ
        expect(evaluate(id, [askRun('鳥取県は何地方？', 'とうほく', 'ざんねん')])).toBe(false);
        expect(evaluate(id, [askRun('鳥取県は何地方？', 'ちゅうごく', 'すごい！')], { edited: false })).toBe(false);
    });

    const listRun = (count, answers, says) => [
        ['op', 'control_repeat', { TIMES: count }],
        ...answers.flatMap((answer, i) => [
            ['op', 'data_itemoflist'],
            ['op', 'sensing_askandwait', { QUESTION: `Q${i}` }],
            ['answer', answer],
            ['say', says[i]],
        ]),
    ];
    const LISTS3 = { prefectures: ['鳥取', '宮城', '香川'], regions: ['ちゅうごく', 'とうほく', 'しこく'] };
    const LISTS4 = {
        prefectures: ['鳥取', '宮城', '香川', '大分'],
        regions: ['ちゅうごく', 'とうほく', 'しこく', 'きゅうしゅう'],
    };

    test('2-2 adds a 4th question to the lists and asks 4 times', () => {
        const id = 'ruby3-l2-edit-add';
        const four = listRun(4, ['a', 'b', 'c', 'd'], ['x', 'y', 'z', 'w']);
        expect(evaluate(id, [four], { lists: LISTS4 })).toBe(true);
        // リストに足しただけで、3 回しか聞かない
        expect(evaluate(id, [listRun(3, ['a', 'b', 'c'], ['x', 'y', 'z'])], { lists: LISTS4 })).toBe(false);
        expect(evaluate(id, [four], { lists: LISTS3 })).toBe(false);
        expect(evaluate(id, [four], { lists: LISTS4, edited: false })).toBe(false);
    });

    test('2-3 changes a question and says "せいかい" for a region not in the first lists', () => {
        const id = 'ruby3-l2-edit-item';
        const changed = listRun(3, ['ちゅうごく', 'ちゅうぶ', 'しこく'], ['せいかい！', 'せいかい！', 'せいかい！']);
        expect(evaluate(id, [changed])).toBe(true);
        const same = listRun(3, ['ちゅうごく', 'とうほく', 'しこく'], ['せいかい！', 'せいかい！', 'せいかい！']);
        expect(evaluate(id, [same])).toBe(false);
        const wrong = listRun(3, ['ちゅうぶ', 'ちゅうぶ', 'ちゅうぶ'], ['こたえは ちゅうごく', 'x', 'y']);
        expect(evaluate(id, [wrong])).toBe(false);
        expect(evaluate(id, [changed], { edited: false })).toBe(false);
    });
});

describe('the writing challenges write from a blank Ruby tab (advanced)', () => {
    test('give the hints in 3 steps: the blocks, the Ruby with blanks, then run', () => {
        ['ruby3-l1-write', 'ruby3-l2-write'].forEach((id) => {
            const c = challenge(id);
            expect(c.setup).toBeNull();
            expect(c.allowedBlocks.event).toEqual(['event_whenflagclicked']);
            expect(c.steps).toHaveLength(3);
            expect(c.steps[0]).toEqual(expect.objectContaining({ blocks: c.code, ruby: null }));
            expect(localizeCode(c.steps[1].ruby, 'ja')).toMatch(/＿＿/);
            expect(c.steps[2].focus).toEqual({ kind: HINT_FOCUS.RUBY_RUN });
        });
    });

    test('1-4 writes a quiz that says "せいかい" for the right answer and another word for a wrong one', () => {
        const id = 'ruby3-l1-write';
        const right = askRun('香川県は何地方？', 'しこく', 'せいかい！');
        const wrong = askRun('香川県は何地方？', 'きんき', 'ざんねん！ しこく地方だよ');
        expect(evaluate(id, [right, wrong])).toBe(true);
        expect(evaluate(id, [right])).toBe(false);
        expect(evaluate(id, [wrong])).toBe(false);
        expect(evaluate(id, [right, wrong], { edited: false })).toBe(false);
    });

    test('2-4 writes a list and says its items in order', () => {
        const id = 'ruby3-l2-write';
        const run = [
            ['op', 'control_repeat', { TIMES: 3 }],
            ['op', 'data_itemoflist'],
            ['say', '鳥取'],
            ['op', 'data_itemoflist'],
            ['say', '宮城'],
            ['op', 'data_itemoflist'],
            ['say', '香川'],
        ];
        expect(evaluate(id, [run], { lists: { prefectures: ['鳥取', '宮城', '香川'] } })).toBe(true);
        expect(evaluate(id, [run], { lists: { prefectures: ['鳥取'] } })).toBe(false);
        // $number をふやし忘れて、同じ県ばかり言う
        const same = [
            ['op', 'control_repeat', { TIMES: 3 }],
            ...[0, 1, 2].flatMap(() => [
                ['op', 'data_itemoflist'],
                ['say', '鳥取'],
            ]),
        ];
        expect(evaluate(id, [same], { lists: { prefectures: ['鳥取', '宮城', '香川'] } })).toBe(false);
        // リストから取り出すだけで、言わない
        const silent = [
            ['op', 'control_repeat', { TIMES: 3 }],
            ['op', 'data_itemoflist'],
            ['op', 'data_itemoflist'],
            ['op', 'data_itemoflist'],
        ];
        expect(evaluate(id, [silent], { lists: { prefectures: ['鳥取', '宮城', '香川'] } })).toBe(false);
        expect(evaluate(id, [run], { lists: { prefectures: ['鳥取', '宮城', '香川'] }, edited: false })).toBe(false);
    });
});

describe('the Ruby tab shows the Ruby of R3 as written', () => {
    // 読む段は行の番号で聞くので、ルビータブ（ブロックから作る Ruby・version 2）の行が書いた Ruby の行と同じでなければならない
    const codes = LESSON_IDS.flatMap((id) => {
        const c = challenge(id);
        return ['ja', 'ja-Hira', 'en'].flatMap((locale) =>
            [...new Set([c.setup && c.setup.code, c.code].filter(Boolean).map((v) => localizeCode(v, locale)))].map(
                (code) => [`${id} ${locale}`, code],
            ),
        );
    });

    test.each(codes)('%s', async (name, code) => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: 2 });
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(code.trim());
    });
});
