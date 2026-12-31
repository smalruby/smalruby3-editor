/**
 * Data-shape coverage for the lesson courses (コース › レッスン › チャレンジ).
 *
 * The regressions guarded here are the skeleton every sub-issue builds on (ids are
 * unique and stable, the 11 challenges are split into the 3 lessons of the spec, every challenge has the
 * normalized fields, every message id resolves in en / ja / ja-Hira) and the spec of
 * the challenges whose contents are in (task / palette / hints / goal / code).
 */
import { createIntl } from 'react-intl';
import { allowedBlockOpcode } from '../../../../src/lib/lessons/block-defaults';
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import {
    CATEGORIES,
    COURSE_CATEGORIES,
    COURSE_CATEGORY_ORDER,
    COURSES,
    LANGUAGES,
    MATERIAL_KINDS,
    SUBJECTS,
    courseAudienceLabel,
    courseCategoryMessage,
    validateCourse,
    UNDERSTAND_STEP_KIND,
    defineChallenge,
    defineCourse,
    defineLesson,
    isAnswerHidden,
    findChallenge,
    findCourse,
    challengeCodeCandidates,
    challengeCodeFor,
    challengeQuiz,
    courseLessons,
    courseReadinessCheck,
    courseSize,
    lessonNumberOf,
    readinessQuestion,
    validateReadinessCheck,
    findLesson,
    localizeCode,
    validateQuiz,
} from '../../../../src/lib/lessons/courses';
import { validateGoal } from '../../../../src/lib/lessons/goal';
import { rubyToBlocksXml } from '../../../../src/lib/lessons/hint-blocks';
import { CONNECT_STEP_KIND } from '../../../../src/lib/lessons/hint-pages';
import { HINT_FOCUS, HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import { ROLE_STEP_KIND } from '../../../../src/lib/lessons/lesson-role';
import { validatePartQuiz } from '../../../../src/lib/lessons/part-quiz';
import { normalizePartner } from '../../../../src/lib/lessons/practice-partner';
import { hasAnswerProgram, isReadDiagram } from '../../../../src/lib/lessons/read-diagram';
import { challengeForRole, formatRoleMessage, swapRoleText } from '../../../../src/lib/lessons/role-swap';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

// パレットのブロック（allowedBlocks）を opcode だけで比べる。初期値は block-defaults.test.js で見る
const allowedOpcodes = (challenge) =>
    Object.fromEntries(
        Object.entries(challenge.allowedBlocks).map(([category, entries]) => [
            category,
            entries.map(allowedBlockOpcode),
        ]),
    );

const LOCALES = { en, ja, 'ja-Hira': jaHira };

// 13 のチャレンジを 3 つのレッスンに分ける（#1529）。番号はレッスンの中の番号。「おいかけよう」「つかまえよう」は
// 書籍の第 1 章で抜けていたもの（#2805）
const LESSONS = [
    {
        id: 'blocks-l1',
        names: { ja: 'うごかしてみよう', 'ja-Hira': 'うごかしてみよう', en: "Let's Move" },
        challenges: ['1 キーで音を鳴らそう', '2 矢印キーで動かそう', '3 押したら話そう', '4 くり返そう'],
    },
    {
        id: 'blocks-l2',
        names: { ja: 'えらんで たずねよう', 'ja-Hira': 'えらんで たずねよう', en: 'Choose and Ask' },
        challenges: ['1 おいかけよう', '2 もし〜なら', '3 聞いて答えよう', '4 クイズを作ろう'],
    },
    {
        id: 'blocks-l3',
        names: { ja: 'おぼえて つたえよう', 'ja-Hira': 'おぼえて つたえよう', en: 'Remember and Tell' },
        challenges: [
            '1 数えよう',
            '2 なかまに合図しよう',
            '3 つかまえよう',
            '4 しゃべらせよう',
            '5 メッセージをためよう',
        ],
    },
];

// レッスン 0（画面の部分を覚える warmup）の外のチャレンジ。「試すヒントが最後」「帽子のブロックを描く」「プログラムを入れる」の
// 決まりは、ブロックを置いて作るチャレンジのもの（レッスン 0 はパレット・コードエリアで押して試す・タブを開く・クイズに答える）
// （答えを書く問題は、ブロックを置かずに答えを書くので除く）
const countedChallenges = () =>
    COURSES.flatMap((course) => course.lessons.flatMap((lesson) => lesson.challenges)).filter(
        (c) => !c.answerProblem,
    );
// レッスン 0（warmup）もふくめた全部のチャレンジ
const allChallenges = () => COURSES.flatMap((course) => courseLessons(course).flatMap((lesson) => lesson.challenges));

const collectMessages = () => {
    const messages = [];
    COURSES.forEach((course) => {
        messages.push(course.name);
        // #1780: the course description goes into assignment pages
        messages.push(course.description);
        courseLessons(course).forEach((lesson) => {
            messages.push(lesson.name);
            lesson.challenges.forEach((challenge) => {
                messages.push(challenge.name);
                if (challenge.task) messages.push(challenge.task);
                challenge.steps.forEach((step) => step.title && messages.push(step.title));
                // クラスに参加中の生徒に出す手順の文言（メッシュのつなぎ方）
                challenge.steps.forEach((step) => step.classroomTitle && messages.push(step.classroomTitle));
                challenge.debug.forEach((tip) => messages.push(tip));
                // ふりかえりのクイズ（#1639）
                if (challenge.quiz) {
                    messages.push(challenge.quiz.question, ...challenge.quiz.choices, challenge.quiz.explanation);
                }
                // じゅんびチェック（#2299）
                if (challenge.readinessCheck) {
                    challenge.readinessCheck.questions.forEach((q) =>
                        messages.push(q.question, ...q.choices, q.explanation),
                    );
                }
            });
        });
    });
    return messages;
};

describe('reflection quiz (#1639)', () => {
    test('a challenge has no quiz unless its definition has one', () => {
        expect(defineChallenge({ id: 'x' }).quiz).toBeNull();
    });

    test('challengeQuiz makes the message ids of the question, the 3 choices and the explanation', () => {
        const quiz = challengeQuiz('chat-l1-x', 2);
        expect(quiz.question.id).toBe('gui.lessons.challenge.chat-l1-x.quiz.question');
        expect(quiz.choices.map((c) => c.id)).toEqual([
            'gui.lessons.challenge.chat-l1-x.quiz.choice1',
            'gui.lessons.challenge.chat-l1-x.quiz.choice2',
            'gui.lessons.challenge.chat-l1-x.quiz.choice3',
        ]);
        expect(quiz.answer).toBe(2);
        expect(quiz.explanation.id).toBe('gui.lessons.challenge.chat-l1-x.quiz.explanation');
        expect(validateQuiz(quiz)).toEqual([]);
        expect(defineChallenge({ id: 'chat-l1-x', quiz }).quiz).toBe(quiz);
    });

    test('validateQuiz finds what is wrong with a quiz', () => {
        const ok = challengeQuiz('y', 0);
        expect(validateQuiz(null)).toEqual(['quiz must be an object']);
        expect(validateQuiz({ ...ok, question: null })).toEqual(['question must be a message']);
        expect(validateQuiz({ ...ok, choices: ok.choices.slice(0, 2) })).toEqual(['choices must be 3 messages']);
        expect(validateQuiz({ ...ok, answer: 3 })).toEqual(['answer must be 0, 1 or 2 (the index of choices)']);
        expect(validateQuiz({ ...ok, answer: '1' })).toEqual(['answer must be 0, 1 or 2 (the index of choices)']);
        expect(validateQuiz({ ...ok, explanation: undefined })).toEqual(['explanation must be a message']);
    });

    // きょうからプログラマーは、新しい考え方が出る要所だけに出す（毎回出すと読まずに押すようになるため・#2288）
    test('kyou-kara-programmer has a quiz only at the challenges that bring a new idea', () => {
        const course = COURSES.find((c) => c.id === 'kyou-kara-programmer');
        const withQuiz = courseLessons(course)
            .flatMap((lesson) => lesson.challenges)
            .filter((challenge) => challenge.quiz)
            .map((challenge) => challenge.id);
        expect(withQuiz).toEqual([
            // 「プログラムとは」の問い（書籍の第 1 章・#2805）
            'blocks-l0-flag',
            'blocks-l1-key-sound',
            'blocks-l1-repeat',
            'blocks-l1-if',
            'blocks-l1-ask-answer',
            'blocks-l1-count',
            'blocks-l1-broadcast',
            'blocks-l1-message-list',
        ]);
    });

    // ja-Hira の問い・選択肢・解説に漢字を残さない（FYI2。クイズのあるチャレンジ全部）
    test('the ja-Hira words of every quiz have no kanji', () => {
        Object.keys(jaHira)
            .filter((id) => /^gui\.lessons\.challenge\.[^.]+\.quiz\./.test(id))
            .forEach((id) =>
                expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) }),
            );
        allChallenges()
            .filter((c) => c.quiz)
            .flatMap((c) => [c.quiz.question, ...c.quiz.choices, c.quiz.explanation])
            .forEach(({ id }) => expect(jaHira[id]).not.toMatch(/\p{Script=Han}/u));
    });

    test('every quiz of the courses is valid', () => {
        allChallenges()
            .filter((c) => c.quiz)
            .forEach((c) => expect({ id: c.id, errors: validateQuiz(c.quiz) }).toEqual({ id: c.id, errors: [] }));
    });
});

// じゅんびチェック（#2299）: コースの土台のチャレンジ 1 つに 1 問。形はふりかえりのクイズと同じ
describe('readiness check (#2299)', () => {
    const chat = () => findCourse('chat-wo-tsukurou');
    const check = () => courseReadinessCheck(chat());
    // 文言の長さの目安（ふりかえりのクイズと同じ・docs/lessons/README.md）: 問い 50 字・選択肢 20 字・解説 75 字
    const LIMITS = { question: 50, choice: 20, explanation: 75 };

    test('readinessQuestion makes the message ids under the check, keyed by the base challenge', () => {
        const q = readinessQuestion('chat-l0-x', 'blocks-l1-count', 2, 'say(1)\n');
        expect(q.baseChallengeId).toBe('blocks-l1-count');
        expect(q.blocks).toBe('say(1)\n');
        expect(q.question.id).toBe('gui.lessons.challenge.chat-l0-x.blocks-l1-count.question');
        expect(q.choices.map((c) => c.id)).toEqual([
            'gui.lessons.challenge.chat-l0-x.blocks-l1-count.choice1',
            'gui.lessons.challenge.chat-l0-x.blocks-l1-count.choice2',
            'gui.lessons.challenge.chat-l0-x.blocks-l1-count.choice3',
        ]);
        expect(q.answer).toBe(2);
        expect(q.explanation.id).toBe('gui.lessons.challenge.chat-l0-x.blocks-l1-count.explanation');
        expect(validateReadinessCheck({ questions: [q] })).toEqual([]);
    });

    test('validateReadinessCheck finds what is wrong', () => {
        const q = readinessQuestion('c', 'b', 0, 'say(1)\n');
        expect(validateReadinessCheck(null)).toEqual(['readinessCheck.questions must be a non-empty array']);
        expect(validateReadinessCheck({ questions: [] })).toEqual([
            'readinessCheck.questions must be a non-empty array',
        ]);
        expect(validateReadinessCheck({ questions: [{ ...q, answer: 3 }] })).toEqual([
            'readinessCheck.questions[0]: answer must be 0, 1 or 2 (the index of choices)',
        ]);
        expect(validateReadinessCheck({ questions: [{ ...q, blocks: null }] })).toEqual([
            'readinessCheck.questions[0]: blocks must be a Ruby program',
        ]);
        expect(validateReadinessCheck({ questions: [q, q] })).toEqual([
            'readinessCheck.questions must ask each base challenge once',
        ]);
    });

    test('chat course has the check in lesson 0 (warmup, not counted)', () => {
        const course = chat();
        expect(course.warmupLessons.map((l) => l.id)).toEqual(['chat-l0']);
        expect(courseLessons(course)[0].id).toBe('chat-l0');
        expect(ja[course.warmupLessons[0].name.id]).toBe('始める前に');
        expect(check().id).toBe('chat-l0-readiness');
        expect(ja[check().name.id]).toBe('じゅんびチェック');
        expect(check().goal).toEqual([{ type: 'readinessCheck', count: 4 }]);
        expect(validateGoal(check().goal)).toEqual([]);
        // コースの数（レッスン 5・チャレンジ 20）は変えない
        expect(courseSize(course)).toEqual({ lessonCount: 5, challengeCount: 20 });
        // きょうからプログラマーにはまだ無い（「どこでしょう？」がその役）
        expect(courseReadinessCheck(COURSES[0])).toBeNull();
        expect(COURSES[0].baseChallenges).toEqual([]);
    });

    test('chat course asks one question per base challenge, in the order of baseChallenges', () => {
        const course = chat();
        expect(course.baseChallenges).toEqual([
            'blocks-l0-where',
            'blocks-l1-ask-answer',
            'blocks-l1-count',
            'blocks-l1-broadcast',
        ]);
        course.baseChallenges.forEach((id) => expect(findChallenge(id)).not.toBeNull());
        expect(check().readinessCheck.questions.map((q) => q.baseChallengeId)).toEqual(course.baseChallenges);
        expect(validateReadinessCheck(check().readinessCheck)).toEqual([]);
        // 正解（ja）
        expect(check().readinessCheck.questions.map((q) => ja[q.choices[q.answer].id])).toEqual([
            '緑の旗',
            '「こんにちはたろう」と言う',
            '3 と言う',
            'ペンギンが「やあ！」と言う',
        ]);
    });

    test.each(['ja', 'ja-Hira', 'en'])('the question blocks (%s) convert to blocks', async (locale) => {
        for (const q of check().readinessCheck.questions) {
            const { xml, errors } = await rubyToBlocksXml(null, null, localizeCode(q.blocks, locale), null);
            expect({ id: q.baseChallengeId, errors }).toEqual({ id: q.baseChallengeId, errors: [] });
            expect(xml).toMatch(/<xml/);
        }
    });

    test('the words keep the length guide and ja-Hira has no kanji', () => {
        const c = check();
        const ids = [c.name, c.task, findLesson('chat-l0').name].map((m) => m.id);
        c.readinessCheck.questions.forEach((q) => {
            expect({ id: q.question.id, len: ja[q.question.id].length <= LIMITS.question }).toEqual({
                id: q.question.id,
                len: true,
            });
            q.choices.forEach((m) =>
                expect({ id: m.id, len: ja[m.id].length <= LIMITS.choice }).toEqual({ id: m.id, len: true }),
            );
            expect({ id: q.explanation.id, len: ja[q.explanation.id].length <= LIMITS.explanation }).toEqual({
                id: q.explanation.id,
                len: true,
            });
            ids.push(q.question.id, ...q.choices.map((m) => m.id), q.explanation.id);
        });
        ids.forEach((id) => {
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
            expect(typeof en[id]).toBe('string');
        });
        expect(localizeCode(c.readinessCheck.questions[2].blocks, 'ja-Hira')).not.toMatch(/\p{Script=Han}/u);
    });
});

describe('the pictures of the question and hint blocks (#5054)', () => {
    // 初めからブロックの定義があるもの（ブロックの opcode の頭。note・matrix は音符と LED の影のブロック）。ほかは拡張機能の id
    const CORE = new Set(
        'argument colour control data event looks math matrix motion note operator procedures sensing sound text'.split(
            ' ',
        ),
    );
    const extensionsIn = (xml) => [
        ...new Set(
            [...xml.matchAll(/<(?:block|shadow) [^>]*type="([A-Za-z0-9]+)/g)]
                .map((m) => m[1])
                .filter((id) => !CORE.has(id)),
        ),
    ];
    const missingIn = async (blocks, loaded) => {
        const { xml } = await rubyToBlocksXml(null, null, localizeCode(blocks, 'ja'), null);
        return extensionsIn(xml).filter((id) => !loaded.includes(id));
    };
    const loadedAtStart = (course, challenge) => {
        const { extensions = [], koshien } = setupForChallenge(course, challenge);
        // `koshien`（練習設定）の setup は甲子園の拡張機能も読み込む（apply-setup.js）
        return koshien ? [...extensions, 'koshien'] : extensions;
    };
    const all = COURSES.flatMap((course) =>
        courseLessons(course)
            .flatMap((lesson) => lesson.challenges)
            // 答えを書く問題には、ヒントのブロックも goal も無い
            .filter((challenge) => !challenge.answerProblem)
            .map((challenge) => ({ id: challenge.id, course, challenge })),
    );

    // 絵のブロックの拡張機能を読み込んでおかないと、ブロックの定義が無くて絵が出ない（LessonHintBlocks）
    test.each(all.filter(({ challenge }) => challenge.readinessCheck))(
        '$id loads the extensions of its question blocks at the start',
        async ({ course, challenge }) => {
            const loaded = loadedAtStart(course, challenge);
            for (const q of challenge.readinessCheck.questions) {
                const missing = await missingIn(q.blocks, loaded);
                expect({ question: q.baseChallengeId, missing }).toEqual({
                    question: q.baseChallengeId,
                    missing: [],
                });
            }
        },
    );

    test('the hints use only the extensions loaded at the start, or the ones the student adds', async () => {
        const found = [];
        for (const { id, course, challenge } of all) {
            // 生徒が自分で足す拡張機能は、goal の `extension` に書いてある
            const added = challenge.goal.filter((g) => g.type === 'extension').map((g) => g.id);
            const loaded = [...loadedAtStart(course, challenge), ...added];
            for (const [index, step] of challenge.steps.entries()) {
                const missing = step.blocks ? await missingIn(step.blocks, loaded) : [];
                if (missing.length > 0) found.push({ id, hint: index + 1, missing });
            }
        }
        expect(found).toEqual([]);
    });
});

describe('lesson courses', () => {
    test('the first course is the blocks course "きょうからプログラマー"', () => {
        const course = findCourse('kyou-kara-programmer');
        expect(course).toBeTruthy();
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(ja[course.name.id]).toBe('きょうからプログラマー');
        // クリアの印（「プログラマー デビュー！」）は無い。全部できたらレッスン表のコース名の前に ✓（#1530）
        expect(course.badge).toBeUndefined();
        expect(COURSES[0]).toBe(course);
    });

    test('every sprite a challenge starts with (setup.sprites, setup.spriteCodes) is in the sprite library', () => {
        // eslint-disable-next-line global-require
        const library = require('../../../../src/lib/libraries/sprites.json').map((s) => s.name);
        allChallenges().forEach((challenge) => {
            const setup = challenge.setup || {};
            const sprites = [...(setup.sprites || []), ...(setup.spriteCodes || []).map((s) => s.sprite)];
            sprites.forEach((name) =>
                expect({ challenge: challenge.id, name, known: library.includes(name) }).toEqual({
                    challenge: challenge.id,
                    name,
                    known: true,
                }),
            );
            if (setup.sprites) expect(Array.isArray(setup.sprites)).toBe(true);
        });
    });

    test('every challenge has a card with a color (category) and a main family, and no picture (#1543)', () => {
        const known = Object.values(CATEGORIES);
        allChallenges().forEach((challenge) => {
            expect(known).toContain(challenge.card.category);
            expect(known).toContain(challenge.card.main);
            // カードの絵はやめた（描き続けるのが難しい）。色の決め方は card-color.test.js
            expect(challenge.card).not.toHaveProperty('image');
            expect(challenge.card).not.toHaveProperty('symbol');
            expect(challenge).not.toHaveProperty('category');
        });
    });

    test('every course language is one of blocks / ruby / dncl', () => {
        COURSES.forEach((course) => {
            expect(Object.values(LANGUAGES)).toContain(course.language);
        });
    });

    test('the course has the 3 lessons with their challenges in order', () => {
        const course = findCourse('kyou-kara-programmer');
        expect(course.lessons.map((l) => l.id)).toEqual(LESSONS.map((l) => l.id));
        LESSONS.forEach(({ id, names, challenges }) => {
            const lesson = findLesson(id);
            Object.entries(names).forEach(([locale, name]) => expect(LOCALES[locale][lesson.name.id]).toBe(name));
            expect(lesson.challenges.map((c) => `${c.number} ${ja[c.name.id]}`)).toEqual(challenges);
        });
    });

    test('the lessons have no clear rule and the challenges no required / skills (removed in #1529)', () => {
        findCourse('kyou-kara-programmer').lessons.forEach((lesson) => {
            expect(lesson).not.toHaveProperty('clear');
            lesson.challenges.forEach((c) => {
                expect(c).not.toHaveProperty('required');
                expect(c).not.toHaveProperty('skills');
            });
        });
        ['en', 'ja', 'ja-Hira'].forEach((locale) => {
            expect(Object.keys(LOCALES[locale]).filter((id) => /^gui\.lessons\.skill\./.test(id))).toEqual([]);
            ['required', 'cleared', 'skillsTitle'].forEach((key) =>
                expect(LOCALES[locale]).not.toHaveProperty(`gui.lessonsLibrary.${key}`),
            );
            expect(LOCALES[locale]).not.toHaveProperty('gui.lessons.completed.skills');
        });
    });

    test('the main family of each challenge of the course (the color on a tie)', () => {
        const challenges = findCourse('kyou-kara-programmer').lessons.flatMap((l) => l.challenges);
        expect(challenges.map((c) => c.card.main)).toEqual([
            'sound',
            'motion',
            'looks',
            'control',
            'motion',
            'control',
            'sensing',
            'sensing',
            'variables',
            'events',
            'motion',
            'extensions',
            'lists',
        ]);
    });

    test('challenge numbers follow the order in the lesson', () => {
        COURSES.forEach((course) =>
            course.lessons.forEach((lesson) => {
                expect(lesson.challenges.map((c) => c.number)).toEqual(lesson.challenges.map((_, i) => i + 1));
            }),
        );
    });

    test('challenge ids are unique across all courses (they are the record keys)', () => {
        const ids = allChallenges().map((c) => c.id);
        expect(new Set(ids).size).toBe(ids.length);
        ids.forEach((id) => expect(id).toMatch(/^[a-z0-9-]+$/));
    });

    test('course and lesson ids are unique', () => {
        const courseIds = COURSES.map((c) => c.id);
        const lessonIds = COURSES.flatMap((c) => courseLessons(c).map((l) => l.id));
        expect(new Set(courseIds).size).toBe(courseIds.length);
        expect(new Set(lessonIds).size).toBe(lessonIds.length);
    });

    test('every challenge carries the normalized fields', () => {
        allChallenges().forEach((c) => {
            expect(c).toEqual(
                expect.objectContaining({
                    id: expect.any(String),
                    number: expect.any(Number),
                    steps: expect.any(Array),
                    debug: expect.any(Array),
                }),
            );
            expect(c).toHaveProperty('task');
            expect(c).toHaveProperty('goal');
            // A malformed goal would silently never be met (attachGoalMonitor does not validate)
            if (c.goal !== null) expect(validateGoal(c.goal)).toEqual([]);
            expect(c).toHaveProperty('allowedBlocks');
            expect(c).toHaveProperty('setup');
            expect(c).toHaveProperty('code');
            c.steps.forEach((step) => {
                expect(step).toHaveProperty('target');
                expect(step).toHaveProperty('blocks');
            });
        });
    });

    test('defineChallenge fills the defaults and keeps what the definition gives', () => {
        const challenge = defineChallenge({
            id: 'x-y',
            steps: [{ target: 'palette', spotlight: true }, { blocks: 'move(10)' }],
        });
        expect(challenge).toEqual({
            id: 'x-y',
            name: { id: 'gui.lessons.challenge.x-y.name', defaultMessage: undefined },
            task: null,
            image: null,
            card: null,
            goal: null,
            taskParts: null,
            notYetSeconds: null,
            spriteCodes: [],
            allowedBlocks: null,
            setup: null,
            code: null,
            codeTarget: null,
            debug: [],
            quiz: null,
            partQuiz: null,
            readinessCheck: null,
            answerProblem: null,
            activityDiagram: false,
            partner: null,
            roles: false,
            mode: null,
            explanation: null,
            wrongPlaceTip: null,
            advanced: false,
            hideAnswer: null,
            steps: [
                {
                    title: null,
                    target: 'palette',
                    focus: null,
                    alsoTarget: null,
                    noPalette: false,
                    blocks: null,
                    ruby: null,
                    spotlight: true,
                    advanceOn: null,
                },
                {
                    title: null,
                    target: null,
                    focus: null,
                    alsoTarget: null,
                    noPalette: false,
                    blocks: 'move(10)',
                    ruby: null,
                    spotlight: false,
                    advanceOn: null,
                },
            ],
        });
    });

    test('defineLesson numbers the challenges in order', () => {
        const lesson = defineLesson({ id: 'l', challenges: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] });
        expect(lesson.name.id).toBe('gui.lessons.lesson.l.name');
        expect(lesson.challenges.map((c) => c.number)).toEqual([1, 2, 3]);
    });

    test('defineLesson does not move the hint pages by itself unless the lesson says so', () => {
        expect(defineLesson({ id: 'l', challenges: [] }).autoAdvanceHints).toBe(false);
        expect(defineLesson({ id: 'l', challenges: [], autoAdvanceHints: true }).autoAdvanceHints).toBe(true);
    });

    // 日本語モードに切りかえてよいか（#1741）。書いていなければ切りかえ不可
    test('defineLesson does not allow the Japanese mode unless the lesson says so', () => {
        expect(defineLesson({ id: 'l', challenges: [] }).allowDnclMode).toBe(false);
        expect(defineLesson({ id: 'l', challenges: [], allowDnclMode: true }).allowDnclMode).toBe(true);
    });

    // 画面の部分の名前の札を最初から出すか（#2133）。書いていなければ出さない
    test('defineLesson shows the part names from the start only when the lesson says so', () => {
        expect(defineLesson({ id: 'l', challenges: [] }).showPartNames).toBe(false);
        expect(defineLesson({ id: 'l', challenges: [], showPartNames: true }).showPartNames).toBe(true);
    });

    test('every lesson that starts a challenge in the Japanese mode allows the Japanese mode', () => {
        for (const course of COURSES) {
            for (const lesson of course.lessons) {
                const startsInDncl = lesson.challenges.some(
                    (challenge) => setupForChallenge(course, challenge).rubyMode === 'dncl',
                );
                if (startsInDncl)
                    expect({ lesson: lesson.id, allowDnclMode: lesson.allowDnclMode }).toEqual({
                        lesson: lesson.id,
                        allowDnclMode: true,
                    });
            }
        }
    });

    test('findChallenge returns the course and lesson the challenge belongs to', () => {
        const found = findChallenge('blocks-l1-broadcast');
        expect(found.course.id).toBe('kyou-kara-programmer');
        expect(found.lesson.id).toBe('blocks-l3');
        expect(found.challenge.number).toBe(2);
        expect(findChallenge('no-such-challenge')).toBeNull();
        expect(findCourse('no-such-course')).toBeNull();
        expect(findLesson('no-such-lesson')).toBeNull();
    });

    // チャレンジ 5〜8（Issue #1474 の仕様）
    describe('lesson 1 challenges 5-8 (the spec of the sub-issue)', () => {
        const challenge = (id) => findChallenge(id).challenge;
        const hints = (c) => c.steps.map((s) => [s.target, localizeCode(s.blocks, 'ja'), s.spotlight]);
        const jaText = (descriptor) => ja[descriptor.id];

        test('5 もし〜なら: says one line when the mouse touches the cat and another when it does not', () => {
            const c = challenge('blocks-l1-if');
            expect([findChallenge(c.id).lesson.id, c.number]).toEqual(['blocks-l2', 2]);
            // 課題の全文では読みやすいところで改行する（課題バーの 1 行ではつなぐ）
            expect(jaText(c.task)).toBe(
                'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」と言うようにしよう',
            );
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if', 'control_if_else'],
                sensing: ['sensing_touchingobject'],
                looks: ['looks_say'],
            });
            // タブはコースの言語の既定（ブロックのコース = コードタブ。challenge-setup.js）
            expect(c.setup).toBeNull();
            // 帽子のブロックを置く手順から。絵は置いてほしいブロックを置いてほしい並びのまま（#1564）
            expect(hints(c)).toEqual([
                ['palette', 'when_flag_clicked do\nend\n', false],
                ['palette', 'when_flag_clicked do\n  loop do\n  end\nend\n', false],
                ['palette', 'loop do\n  if false\n  else\n  end\nend\n', false],
                ['palette', 'if touching?("_mouse_")\nelse\nend\n', false],
                ['palette', 'if touching?("_mouse_")\n  say("くすぐったい！")\nelse\nend\n', false],
                [
                    'palette',
                    'if touching?("_mouse_")\n  say("くすぐったい！")\nelse\n  say("くすぐったい！")\nend\n',
                    false,
                ],
                [
                    'code-area',
                    'if touching?("_mouse_")\n  say("くすぐったい！")\nelse\n  say("さわってみて")\nend\n',
                    false,
                ],
                ['stage', null, true],
            ]);
            expect(c.steps.map((s) => jaText(s.title))).toEqual([
                '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
                'その下に、オレンジの「制御」の「ずっと」をくっつけよう。',
                '「ずっと」の口の中に、オレンジの「制御」の「もし〜なら でなければ」を入れよう。\n口が 2 つあるほうだよ。',
                '「もし」と「なら」のあいだに、水色の「調べる」の六角形の「マウスのポインターに触れた」を入れよう。',
                '上の口の中に、紫の「見た目」の「くすぐったい！と言う」を入れよう。',
                '「でなければ」の下の口の中に、「くすぐったい！と言う」をもう 1 つ入れよう。',
                'いま入れた「言う」の「くすぐったい！」を、「さわってみて」に書きかえよう。',
                '緑の旗を押して、マウスをネコに重ねたり、はなしたりしよう。言うことがかわれば OK。\n止めるときは、赤い●の停止ボタンを押そう。',
            ]);
            expect(c.debug.map(jaText)).toEqual([
                'セリフがかわらないときは、「言う」が「もし」の中と「でなければ」の中に 1 つずつ入っているか見よう。',
                '1 回しか調べないときは、「ずっと」の中に入っているか見よう。',
                '日本語は、キーボードの「半角／全角」のキーで切りかえて入力しよう。ローマ字がむずかしければ、ちがう文字でもいいよ。',
            ]);
            expect(c.goal).toEqual([
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['sensing_touchingobject', { opcode: 'looks_say', distinct: 'MESSAGE', count: 2 }],
                },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_flag_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("くすぐったい！")\n' +
                    '    else\n      say("さわってみて")\n    end\n  end\nend\n',
            );
        });

        test('6 聞いて答えよう: asks the name and says the answer and the seconds it took', () => {
            const c = challenge('blocks-l1-ask-answer');
            expect([findChallenge(c.id).lesson.id, c.number]).toEqual(['blocks-l2', 3]);
            expect(jaText(c.task)).toBe(
                'ネコを押したら名前を聞いて、\n答えた名前と、答えるまでにかかった秒数を言うようにしよう',
            );
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenthisspriteclicked'],
                sensing: ['sensing_resettimer', 'sensing_askandwait', 'sensing_answer', 'sensing_timer'],
                operators: ['operator_join'],
                looks: ['looks_sayforsecs'],
            });
            expect(hints(c)).toEqual([
                ['palette', 'when_clicked do\nend\n', false],
                ['palette', 'when_clicked do\n  timer.reset\nend\n', false],
                ['palette', 'timer.reset\nask("なまえは？")\n', false],
                ['palette', 'ask("なまえは？")\nsay("こんにちは！", 2)\n', false],
                ['palette', 'say("" + "", 2)\n', false],
                ['palette', 'say(timer.value + "", 2)\n', false],
                ['code-area', 'say(timer.value + "秒でした", 2)\n', false],
                ['palette', 'say(timer.value + "秒でした", 2)\nsay("こんにちは！", 2)\n', false],
                ['palette', 'say(timer.value + "秒でした", 2)\nsay(answer, 2)\n', false],
                ['stage', null, false],
            ]);
            expect(c.steps.map((s) => jaText(s.title))).toEqual([
                '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
                '水色の「調べる」の「タイマーをリセット」を、下にくっつけよう。タイマーは 0 から数えはじめるよ。',
                'その下に、水色の「聞いて待つ」をくっつけよう。「なまえは？」と聞くよ。',
                'その下に、紫の「見た目」の「2 秒言う」をくっつけよう。',
                '緑の「演算」の「（ ）と（ ）」を、「2 秒言う」の言葉の白いところに入れよう。',
                '「と」の左に、水色の丸い「タイマー」を入れよう。',
                '「と」の右に、「秒でした」と書こう。',
                '「2 秒言う」をもう 1 つ、いちばん下にくっつけよう。',
                '水色の丸い「答え」を、いま置いた「2 秒言う」の言葉の白いところに入れよう。',
                'ネコを押して、出てきたらんに名前を書いて ✓ を押そう。ネコが秒数と名前を言えば OK。',
            ]);
            expect(c.debug.map(jaText)).toEqual([
                '「答え」という文字を言ってしまうときは、文字を書いたのではなく、丸い「答え」のブロックを入れたか見よう。',
                '秒数がとても大きいときは、「タイマーをリセット」が「聞いて待つ」の前にあるか見よう。',
                '日本語は、キーボードの「半角／全角」のキーで切りかえて入力しよう。ローマ字がむずかしければ、ちがう文字でもいいよ。',
            ]);
            expect(c.goal).toEqual([
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: [
                        'sensing_resettimer',
                        'sensing_askandwait',
                        'sensing_answer',
                        'sensing_timer',
                        { opcode: 'looks_sayforsecs', count: 2 },
                    ],
                    order: ['sensing_resettimer', 'sensing_askandwait'],
                },
                { type: 'said', equalsAnswer: true },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_clicked do\n  timer.reset\n  ask("なまえは？")\n  say(timer.value + "秒でした", 2)\n' +
                    '  say(answer, 2)\nend\n',
            );
        });

        test('7 クイズを作ろう: says 正解です for 7 and ちがいます for another number', () => {
            const c = challenge('blocks-l1-quiz');
            expect([findChallenge(c.id).lesson.id, c.number]).toEqual(['blocks-l2', 4]);
            expect(jaText(c.task)).toBe(
                'ネコを押したら「4＋3＝？」と聞いて、\n7 なら「正解です」、ちがえば「ちがいます」と言うようにしよう',
            );
            // 「もし〜なら」は 5 と同じできること（id で重ねる）
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenthisspriteclicked'],
                sensing: ['sensing_askandwait', 'sensing_answer'],
                control: ['control_if', 'control_if_else'],
                operators: ['operator_equals'],
                looks: ['looks_sayforsecs'],
            });
            expect(hints(c)).toEqual([
                ['palette', 'when_clicked do\nend\n', false],
                ['palette', 'when_clicked do\n  ask("4+3=?")\nend\n', false],
                ['palette', 'ask("4+3=?")\nif false\nelse\nend\n', false],
                ['palette', 'if false\n  say("正解です", 2)\nelse\nend\n', false],
                ['palette', 'if false\n  say("正解です", 2)\nelse\n  say("正解です", 2)\nend\n', false],
                ['code-area', 'if false\n  say("正解です", 2)\nelse\n  say("ちがいます", 2)\nend\n', false],
                ['palette', 'if "" == 7\n  say("正解です", 2)\nelse\n  say("ちがいます", 2)\nend\n', false],
                ['palette', 'if answer == 7\n  say("正解です", 2)\nelse\n  say("ちがいます", 2)\nend\n', false],
                ['stage', null, false],
            ]);
            expect(c.steps.map((s) => jaText(s.title))).toEqual([
                '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
                'その下に、水色の「調べる」の「4+3=? と聞いて待つ」をくっつけよう。',
                'その下に、オレンジの「制御」の「もし〜なら でなければ」をくっつけよう。\n口が 2 つあるほうだよ。',
                '上の口の中に、紫の「見た目」の「正解ですと 2 秒言う」を入れよう。',
                '「でなければ」の下の口の中に、「正解ですと 2 秒言う」をもう 1 つ入れよう。',
                'いま入れた「2 秒言う」の「正解です」を、「ちがいます」に書きかえよう。',
                '「もし」と「なら」のあいだに、緑の「演算」の六角形の「=」を入れよう。右は 7 のままでいいよ。',
                '「=」の左の白いところに、水色の丸い「答え」を入れよう。',
                'ネコを押して、出てきたらんに 7 と書いて ✓ を押そう。ネコが「正解です」と言えば OK。\nもう 1 回押して、7 じゃない数も試そう。「ちがいます」と言えば OK。',
            ]);
            expect(c.debug.map(jaText)).toEqual([
                'いつも「ちがいます」になるときは、「=」の左に「答え」、右に 7 が入っているか見よう。数は半角の 7 で入れよう。',
            ]);
            expect(c.goal).toEqual([
                { type: 'said', text: /^(正解です|せいかいです|correct)$/i, answer: { eq: 7 } },
                { type: 'said', text: /^(ちがいます|wrong)$/i, answer: { ne: 7 } },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_clicked do\n  ask("4+3=?")\n  if answer == 7\n    say("正解です", 2)\n  else\n' +
                    '    say("ちがいます", 2)\n  end\nend\n',
            );
        });

        test('8 数えよう: counts the clicks in the variable 回数 and says it', () => {
            const c = challenge('blocks-l1-count');
            expect([findChallenge(c.id).lesson.id, c.number]).toEqual(['blocks-l3', 1]);
            expect(jaText(c.task)).toBe('ネコを押した回数を数えて、その数を言うようにしよう。\n3 回押してみよう');
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenflagclicked', 'event_whenthisspriteclicked'],
                data: ['data_setvariableto', 'data_changevariableby', 'data_variable'],
                looks: ['looks_say'],
            });
            expect(hints(c)).toEqual([
                ['palette', null, false],
                ['palette', 'when_flag_clicked do\nend\n', false],
                ['palette', 'when_flag_clicked do\n  $回数 = 0\nend\n', false],
                ['palette', 'when_clicked do\nend\n', false],
                ['palette', 'when_clicked do\n  $回数 += 1\nend\n', false],
                ['palette', '$回数 += 1\nsay("こんにちは！")\n', false],
                ['palette', '$回数 += 1\nsay($回数)\n', false],
                ['stage', null, false],
            ]);
            expect(c.steps.map((s) => jaText(s.title))).toEqual([
                'オレンジの「変数」の「変数を作る」を押して、「回数」という名前で作ろう。ステージの左上に出たら OK。',
                '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
                'その下に、「変数」の「回数を 0 にする」をくっつけよう。旗を押すたびに、0 にもどるよ。',
                '2 つめのプログラムを作ろう。黄色い「このスプライトが押されたとき」を、はなれた場所に置こう。',
                'その下に、「変数」の「回数を 1 ずつ変える」をくっつけよう。',
                'その下に、紫の「見た目」の「言う」をくっつけよう。',
                'オレンジの丸い「回数」を、「言う」の白いところに入れよう。',
                '緑の旗を押してから、ネコを 3 回押そう。ネコが「3」と言えば OK。',
            ]);
            expect(c.debug.map(jaText)).toEqual([
                '押すたびに 1 にもどるときは、「0 にする」が「このスプライトが押されたとき」のほうに入っていないか見よう。',
            ]);
            expect(c.goal).toEqual([
                { type: 'variable', name: ['回数', 'かいすう', 'count'], value: { gte: 3 } },
                { type: 'said', equalsVariable: ['回数', 'かいすう', 'count'] },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_flag_clicked do\n  $回数 = 0\nend\n\nwhen_clicked do\n  $回数 += 1\n  say($回数)\nend\n',
            );
        });

        test('the goals of 5-8 pass validateGoal', () => {
            ['blocks-l1-if', 'blocks-l1-ask-answer', 'blocks-l1-quiz', 'blocks-l1-count'].forEach((id) => {
                expect({ id, errors: validateGoal(challenge(id).goal) }).toEqual({ id, errors: [] });
            });
        });
    });

    // チャレンジ 9〜11（Issue #1475 の仕様）
    describe('lesson 1 challenges 9-11 (the spec of the sub-issue)', () => {
        const challenge = (id) => findChallenge(id).challenge;
        const hints = (c) => c.steps.map((s) => [s.target, localizeCode(s.blocks, 'ja'), s.spotlight]);
        const jaText = (descriptor) => ja[descriptor.id];

        test('9 なかまに合図しよう: clicking the cat broadcasts and the penguin says', () => {
            const c = challenge('blocks-l1-broadcast');
            expect([findChallenge(c.id).lesson.id, c.number]).toEqual(['blocks-l3', 2]);
            // 課題は「ペンギン」だけにして短く保ち、『Penguin』という名前の説明はヒント 1 に書く（#2145）
            expect(jaText(c.task)).toBe('ペンギンを足して、\nネコを押したらペンギンが「やあ！」と言うようにしよう');
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenthisspriteclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
                looks: ['looks_sayforsecs'],
            });
            expect(c.setup).toBeNull();
            expect(hints(c)).toEqual([
                ['sprite-list', null, true],
                ['sprite-list', null, false],
                ['palette', 'when_clicked do\nend\n', false],
                ['palette', 'when_clicked do\n  broadcast("あいさつ")\nend\n', false],
                ['sprite-list', null, false],
                ['palette', 'when_receive("あいさつ") do\nend\n', false],
                ['palette', 'when_receive("あいさつ") do\n  say("やあ！", 2)\nend\n', false],
                ['stage', null, false],
            ]);
            expect(c.steps.map((s) => jaText(s.title))).toEqual([
                '右下のスプライトペインの「スプライトを選ぶ」を押して、「Penguin」という名前のペンギンをえらぼう。\nスプライトペインに、ペンギンがふえたら OK。',
                'スプライトペインで**ネコをえらぼう**。はじめに、ネコのプログラムを作るよ。',
                '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
                'その下に、黄色い「（ ）を送る」をくっつけよう。\n**▼ の「新しいメッセージ」**を押して、「あいさつ」を作ろう。',
                'スプライトペインで**ペンギンをえらぼう**。スクリプトエリアが空になるよ。\nプログラムは、スプライトごとにあるんだ。',
                '黄色い「（ ）を受け取ったとき」をスクリプトエリアへドラッグしよう。\n▼ が「あいさつ」になっていれば OK。ちがうときは、▼ でえらぼう。',
                'その下に、紫の「見た目」の「やあ！と 2 秒言う」をくっつけよう。',
                'ステージのネコを押そう。ペンギンが「やあ！」と言えば OK。\nネコがかくれているときは、ペンギンをドラッグして動かそう。',
            ]);
            expect(c.debug.map(jaText)).toEqual([
                'ペンギンが言わないときは、「送る」と「受け取ったとき」のメッセージの名前が同じか見よう。',
                'ペンギンのプログラムを、ネコに書いていないかも見よう。',
            ]);
            expect(c.goal).toEqual([
                { type: 'sprites', min: 2 },
                { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: ['event_broadcast'] },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                    blocks: ['looks_sayforsecs'],
                },
            ]);
            // code はネコ、ペンギンのプログラムは spriteCodes（ライブラリの「Penguin」）
            expect(localizeCode(c.code, 'ja')).toBe('when_clicked do\n  broadcast("あいさつ")\nend\n');
            expect(challengeCodeFor(c, 'ja').spriteCodes).toEqual([
                { sprite: 'Penguin', code: 'when_receive("あいさつ") do\n  say("やあ！", 2)\nend\n' },
            ]);
        });

        test('10 しゃべらせよう: the Text to Speech extension speaks when the cat is clicked', () => {
            const c = challenge('blocks-l1-speak');
            expect([findChallenge(c.id).lesson.id, c.number]).toEqual(['blocks-l3', 4]);
            expect(jaText(c.task)).toBe(
                '拡張機能「音声合成」を足して、\nネコを押したら「ボタンが押されました」としゃべるようにしよう',
            );
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenthisspriteclicked'],
                text2speech: ['text2speech_speakAndWait'],
            });
            // 拡張機能は子どもがヒント 1 で足す（setup では入れない）
            expect(c.setup).toBeNull();
            expect(hints(c)).toEqual([
                ['extension-button', null, true],
                ['palette', 'when_clicked do\nend\n', false],
                ['palette', 'when_clicked do\n  text2speech.speak("ボタンが押されました")\nend\n', false],
                ['stage', null, false],
            ]);
            expect(c.steps.map((s) => jaText(s.title))).toEqual([
                '左下の拡張機能のボタンを押して、「音声合成」をえらぼう。\nブロックパレットに「音声合成」のなかまがふえたら OK。',
                '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
                'その下に、緑の「音声合成」の「ボタンが押されましたとしゃべる」をくっつけよう。',
                'ステージのネコを押そう。「ボタンが押されました」と声が聞こえれば OK。',
            ]);
            expect(c.debug.map(jaText)).toEqual([
                '声が出ないときは、パソコンの音量を見よう。音声合成はインターネットにつながっていないと使えないよ。',
            ]);
            expect(c.goal).toEqual([
                { type: 'extension', id: 'text2speech' },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: ['text2speech_speakAndWait'],
                },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_clicked do\n  text2speech.speak("ボタンが押されました")\nend\n',
            );
        });

        test('11 メッセージをためよう: keeps the answers in the list トーク', () => {
            const c = challenge('blocks-l1-message-list');
            expect([findChallenge(c.id).lesson.id, c.number]).toEqual(['blocks-l3', 5]);
            expect(jaText(c.task)).toBe(
                'ネコを押したら「メッセージは？」と聞いて、\n答えをリスト「トーク」にためよう。\n3 つためてみよう',
            );
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenflagclicked', 'event_whenthisspriteclicked'],
                data: ['data_deletealloflist', 'data_addtolist'],
                sensing: ['sensing_askandwait', 'sensing_answer'],
            });
            expect(hints(c)).toEqual([
                ['palette', null, false],
                ['palette', 'when_flag_clicked do\nend\n', false],
                ['palette', 'when_flag_clicked do\n  $トーク.clear\nend\n', false],
                ['palette', 'when_clicked do\nend\n', false],
                ['palette', 'when_clicked do\n  ask("メッセージは？")\nend\n', false],
                ['palette', 'ask("メッセージは？")\n$トーク.push("なにか")\n', false],
                ['palette', 'ask("メッセージは？")\n$トーク.push(answer)\n', false],
                ['stage', null, false],
            ]);
            expect(c.steps.map((s) => jaText(s.title))).toEqual([
                'オレンジの「変数」の「リストを作る」を押して、「トーク」という名前で作ろう。ステージに空の箱が出たら OK。',
                '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
                'その下に、「変数」の「トークのすべてを削除する」をくっつけよう。旗を押すたびに、箱が空になるよ。',
                '2 つめのプログラムを作ろう。黄色い「このスプライトが押されたとき」を、はなれた場所に置こう。',
                'その下に、水色の「調べる」の「メッセージは？と聞いて待つ」をくっつけよう。',
                'その下に、「変数」の「（ ）をトークに追加する」をくっつけよう。',
                '水色の丸い「答え」を、いま置いたブロックの白いところに入れよう。',
                '緑の旗を 1 回押そう。\nネコを押して、出てきたらんにメッセージを書いて ✓ を押そう。\nネコを押すところから 3 回くり返して、ステージの箱に 3 つならべば OK。',
            ]);
            expect(c.debug.map(jaText)).toEqual([
                '1 つしかたまらないときは、メッセージを書いて ✓ を押してから、もう 1 回ネコを押そう。',
                'それでも 1 つのときは、「すべてを削除する」が「このスプライトが押されたとき」のほうに入っていないか見よう。',
                '「答え」という文字がたまるときは、丸い「答え」のブロックを入れたか見よう。',
            ]);
            expect(c.goal).toEqual([
                { type: 'list', name: ['トーク', 'talk'], length: { gte: 3 }, itemsFromAnswers: true },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_flag_clicked do\n  $トーク.clear\nend\n\nwhen_clicked do\n  ask("メッセージは？")\n' +
                    '  $トーク.push(answer)\nend\n',
            );
        });

        // 答える前にもう 1 回ネコを押すと、前の「聞いて待つ」がやり直しになり、答えが 1 つしか残らない
        test.each(Object.keys(LOCALES))('11 tells to answer each question before the next click (%s)', (locale) => {
            const c = challenge('blocks-l1-message-list');
            const lines = LOCALES[locale][c.steps[7].title.id].split('\n');
            expect(lines).toHaveLength(3);
            expect(lines.map((line) => line.includes('✓'))).toEqual([false, true, false]);
            expect(lines.map((line) => line.includes('3'))).toEqual([false, false, true]);
            expect(LOCALES[locale][c.debug[0].id]).toContain('✓');
        });

        // 「押されたとき」だけでは「旗が押されたとき」とも読める
        test.each([
            ['ja', '「押されたとき」'],
            ['ja-Hira', '「おされたとき」'],
        ])('the debug tips name the hat block in full (%s)', (locale, shortName) => {
            const vague = COURSES.flatMap((course) => [...course.warmupLessons, ...course.lessons])
                .flatMap((lesson) => lesson.challenges)
                .flatMap((c) => c.debug)
                .filter((tip) => LOCALES[locale][tip.id].includes(shortName))
                .map((tip) => tip.id);
            expect(vague).toEqual([]);
        });

        test('the goals of 9-11 pass validateGoal', () => {
            ['blocks-l1-broadcast', 'blocks-l1-speak', 'blocks-l1-message-list'].forEach((id) => {
                expect({ id, errors: validateGoal(challenge(id).goal) }).toEqual({ id, errors: [] });
            });
        });

        test('the ja-Hira strings of 9-11 have no kanji', () => {
            const ids = Object.keys(jaHira).filter((id) => /blocks-l1-(broadcast|speak|message-list)\./.test(id));
            expect(ids.length).toBeGreaterThan(20);
            ids.forEach((id) =>
                expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) }),
            );
        });
    });

    test.each(Object.keys(LOCALES))('every message id resolves in %s', (locale) => {
        collectMessages().forEach((message) => {
            expect(LOCALES[locale][message.id]).toEqual(expect.any(String));
        });
    });

    describe('lesson 1 challenges 1-4 (the spec of the sub-issue)', () => {
        const { PALETTE, CODE_AREA, STAGE, COSTUMES_TAB, CODE_TAB, BACKDROP, KEYBOARD } = HINT_TARGETS;
        const challenge = (id) => findChallenge(id).challenge;
        const hints = (c) => c.steps.map((s) => [s.target, localizeCode(s.blocks, 'ja'), s.spotlight]);

        // はじめての操作を少なくするため、音タブで音を足す手順は無い（EPIC #2129 の Q3）
        test('1 キーで音を鳴らそう: space key makes the cat meow (no sounds tab)', () => {
            const c = challenge('blocks-l1-key-sound');
            expect(ja[c.task.id]).toBe('スペースキーを押したら、\nネコが「ニャー」と鳴くようにしよう');
            expect(allowedOpcodes(c)).toEqual({ event: ['event_whenkeypressed'], sound: ['sound_playuntildone'] });
            // イベントのブロックを置く → 音のブロックをくっつける → キーを押す
            expect(hints(c)).toEqual([
                [PALETTE, 'when_key_pressed("space") do\nend\n', true],
                // つなげる相手（その上のブロック）とつないだ並び（#1582）
                [PALETTE, 'when_key_pressed("space") do\n  play_until_done("ニャー")\nend\n', true],
                [KEYBOARD, null, true],
            ]);
            expect(c.debug).toHaveLength(2);
            expect(c.goal).toEqual([
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'space' },
                    blocks: [{ opcode: ['sound_playuntildone', 'sound_play'] }],
                },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_key_pressed("space") do\n  play_until_done("ニャー")\nend\n',
            );
            expect(c.codeTarget).toBeNull();
        });

        test('2 矢印キーで動かそう: up and down arrow keys change y both ways', () => {
            const c = challenge('blocks-l1-arrow-move');
            expect(ja[c.task.id]).toBe('上向き矢印キーで上へ、下向き矢印キーで下へ、ネコを動かそう');
            // 課題の全文に出す画像の例（jest では画像の import は fileMock の文字列）
            expect(typeof c.image.src).toBe('string');
            expect(ja[c.image.alt.id]).toBe('上向き矢印キーでネコが上へ、下向き矢印キーで下へ動く');
            expect(allowedOpcodes(c)).toEqual({ event: ['event_whenkeypressed'], motion: ['motion_changeyby'] });
            expect(hints(c)).toEqual([
                [PALETTE, 'when_key_pressed("up arrow") do\nend\n', false],
                [PALETTE, 'when_key_pressed("up arrow") do\n  self.y += 10\nend\n', false],
                // 複製したかたまり → ▼ を変えたあと → 数を変えたあと
                [CODE_AREA, 'when_key_pressed("up arrow") do\n  self.y += 10\nend\n', false],
                [CODE_AREA, 'when_key_pressed("down arrow") do\n  self.y += 10\nend\n', false],
                [CODE_AREA, 'when_key_pressed("down arrow") do\n  self.y += -10\nend\n', false],
                [STAGE, null, false],
            ]);
            expect(c.debug).toHaveLength(2);
            expect(c.goal).toEqual([
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'up arrow' },
                    blocks: [{ opcode: 'motion_changeyby', args: { DY: { gt: 0 } } }],
                },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'down arrow' },
                    blocks: [{ opcode: 'motion_changeyby', args: { DY: { lt: 0 } } }],
                },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_key_pressed("up arrow") do\n  self.y += 10\nend\n\nwhen_key_pressed("down arrow") do\n  self.y += -10\nend\n',
            );
        });

        test('3 押したら話そう: add a costume, click the cat, say and next costume', () => {
            const c = challenge('blocks-l1-click-say');
            expect(ja[c.task.id]).toBe(
                'ネコに好きなコスチュームを足して、\n押したら「こんにちは！」と言って、見た目がかわるようにしよう',
            );
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenthisspriteclicked'],
                looks: ['looks_sayforsecs', 'looks_nextcostume'],
            });
            expect(hints(c)).toEqual([
                [COSTUMES_TAB, null, false],
                [COSTUMES_TAB, null, false],
                [CODE_TAB, null, false],
                [PALETTE, 'when_clicked do\nend\n', true],
                [PALETTE, 'when_clicked do\n  say("こんにちは！", 2)\nend\n', true],
                [PALETTE, 'say("こんにちは！", 2)\nnext_costume\n', false],
                [CODE_AREA, null, true],
                [STAGE, null, true],
            ]);
            // ヒント 2 は、押すボタン（コスチュームを選ぶ）を指す
            expect(c.steps.map((s) => s.focus && s.focus.kind)).toEqual([
                null,
                HINT_FOCUS.COSTUME_ADD,
                ...Array(6).fill(null),
            ]);
            expect(c.debug).toHaveLength(2);
            expect(c.goal).toEqual([
                { type: 'costumes', added: 1 },
                { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: [] },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: [{ opcode: ['looks_say', 'looks_sayforsecs'] }],
                },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: [{ opcode: ['looks_nextcostume', 'looks_switchcostumeto'] }],
                },
            ]);
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_clicked do\n  say("こんにちは！", 2)\n  next_costume\nend\n',
            );
        });

        test('4 くり返そう: the stage switches the backdrop 6 times on the 1 key', () => {
            const c = challenge('blocks-l1-repeat');
            expect(ja[c.task.id]).toBe(
                '1 のキーを押したら、\n「Canyon」という名前の背景と「Arctic」という名前の背景に、3 回かわるようにしよう',
            );
            expect(allowedOpcodes(c)).toEqual({
                event: ['event_whenkeypressed'],
                control: ['control_repeat', 'control_wait'],
                looks: ['looks_switchbackdropto'],
            });
            expect(hints(c)).toEqual([
                [BACKDROP, null, false],
                [BACKDROP, null, false],
                [BACKDROP, null, false],
                // 帽子のブロックを置く手順（#1564）
                [PALETTE, 'when_key_pressed("1") do\nend\n', false],
                [PALETTE, 'when_key_pressed("1") do\n  3.times\nend\n', false],
                // 「繰り返す」の中に入れるものを、「繰り返す」に入れた並びのまま描く（#1582）
                [PALETTE, '3.times do\n  switch_backdrop("Canyon")\n  sleep(1)\nend\n', false],
                [
                    PALETTE,
                    '3.times do\n  switch_backdrop("Canyon")\n  sleep(1)\n  switch_backdrop("Canyon")\n  sleep(1)\nend\n',
                    false,
                ],
                [
                    CODE_AREA,
                    '3.times do\n  switch_backdrop("Canyon")\n  sleep(1)\n  switch_backdrop("Arctic")\n  sleep(1)\nend\n',
                    false,
                ],
                [KEYBOARD, null, false],
            ]);
            // 背景を足す 2 ページは、押すボタン（背景を選ぶ）を指す。「ステージ」のページはステージの札の全体
            expect(c.steps.map((s) => s.focus && s.focus.kind)).toEqual([
                HINT_FOCUS.BACKDROP_ADD,
                HINT_FOCUS.BACKDROP_ADD,
                ...Array(7).fill(null),
            ]);
            expect(c.debug).toHaveLength(2);
            expect(c.goal).toEqual([
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: '1', target: 'stage' },
                    blocks: ['control_repeat', { opcode: 'looks_switchbackdropto', count: 6 }],
                },
            ]);
            // ステージのプログラムなので、「プログラムを入れる」はステージに入れる
            expect(c.codeTarget).toBe('stage');
            expect(localizeCode(c.code, 'ja')).toBe(
                'when_key_pressed("1") do\n  3.times do\n    switch_backdrop("Canyon")\n    sleep(1)\n' +
                    '    switch_backdrop("Arctic")\n    sleep(1)\n  end\nend\n',
            );
        });

        test('the hint texts of challenges 1-4 are the spec, and ja-Hira is all kana', () => {
            const expectJa = (id, texts) => {
                const c = challenge(id);
                expect(c.steps.map((s) => ja[s.title.id])).toEqual(texts.steps);
                expect(c.debug.map((d) => ja[d.id])).toEqual(texts.debug);
                [...c.steps.map((s) => s.title.id), ...c.debug.map((d) => d.id), c.task.id].forEach((messageId) => {
                    // 漢字を使わない（ひらがな・カタカナ・記号・英数字だけ）
                    expect({ messageId, text: jaHira[messageId] }).toEqual({
                        messageId,
                        text: expect.not.stringMatching(/[\u4e00-\u9fff]/),
                    });
                    expect(en[messageId]).toEqual(expect.any(String));
                });
            };
            expectJa('blocks-l1-key-sound', {
                steps: [
                    '黄色い「イベント」の「スペースキーが押されたとき」をスクリプトエリアへドラッグしよう。',
                    'その下に、ピンクの「音」の「終わるまでニャーの音を鳴らす」をくっつけよう。カチッとはまれば OK。',
                    'ステージを 1 回押してから、スペースキーを押そう。ネコが「ニャー」と鳴けば OK。',
                ],
                debug: [
                    '鳴らないときは、パソコンの音量を見よう。',
                    'ブロックがはなれていると、下のブロックは動かないよ。',
                ],
            });
            expectJa('blocks-l1-arrow-move', {
                steps: [
                    '黄色い「イベント」の「上向き矢印キーが押されたとき」をスクリプトエリアへドラッグしよう。\n▼ が「上向き矢印」になっていれば OK。',
                    'その下に、青い「動き」の「y座標を 10 ずつ変える」をくっつけよう。\ny は上下、x は左右のことだよ。',
                    '「上向き矢印キーが押されたとき」を右クリックして、「複製」をえらぼう。\n同じかたまりが 2 つになれば OK。',
                    '2 つめのかたまりの ▼ を押して、「下向き矢印」をえらぼう。',
                    '2 つめのかたまりの「10」を押して、「-10」に書きかえよう。\n「-」（マイナス）を付けると、下へ動くよ。',
                    'ステージを 1 回押してから、上向き矢印キーと下向き矢印キーを押そう。\nネコが上と下に動けば OK。',
                ],
                debug: [
                    '動かないときは、ステージを 1 回クリックしてからキーを押そう。',
                    '下に動かないときは、数が「-10」（マイナス）になっているか見よう。',
                ],
            });
            expectJa('blocks-l1-click-say', {
                steps: [
                    '左上の「コスチューム」タブを押そう。',
                    '左下のボタンを押して、好きなコスチュームを 1 つえらぼう。左の絵が 1 つふえたら OK。',
                    '左上の「コード」タブを押して、もどろう。',
                    '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
                    'その下に、紫の「見た目」の「こんにちは！と 2 秒言う」をくっつけよう。',
                    'その下に、紫の「見た目」の「次のコスチュームにする」をくっつけよう。',
                    'まちがえて置いたブロックは、ブロックパレットへドラッグしてもどすと消えるよ。',
                    'ステージのスプライトを押そう。話して、見た目がかわれば OK。',
                ],
                debug: [
                    '何も起きないときは、ステージのスプライトそのものを押しているか見よう。',
                    'プログラムを入れたスプライトと、押したスプライトが同じか、スプライトペインで確かめよう。',
                ],
            });
            expectJa('blocks-l1-repeat', {
                steps: [
                    'いちばん右下の、背景を選ぶボタンを押して、「Canyon」をえらぼう。',
                    '同じボタンで、「Arctic」も足そう。',
                    '右下の「背景」と書いてあるところ（ステージ）を押そう。\n背景を変えるプログラムは、ステージに書くよ。',
                    '黄色い「イベント」の「1 キーが押されたとき」を置こう。▼ が「1」になっていれば OK。',
                    'その下に、オレンジの「制御」の「繰り返す」をくっつけよう。数が 3 になっていれば OK。',
                    '「繰り返す」の口の中に、紫の「背景を Canyon にする」と、オレンジの「1 秒待つ」を入れよう。',
                    '同じ 2 つを、「繰り返す」の口の中の、いちばん下にもう 1 組入れよう。',
                    'いま入れた「背景を Canyon にする」の ▼ で、「Arctic」をえらぼう。',
                    'ステージを 1 回押してから、1 のキーを押そう。2 つの背景が、3 回くり返してかわれば OK。',
                ],
                debug: [
                    '1 回しかかわらないときは、ブロックが「繰り返す」の口の中に入っているか見よう。',
                    'すぐ終わるときは「1 秒待つ」が入っているか見よう。',
                ],
            });
        });

        // 「進める」を押すとフォーカスがボタンに残り、キーがステージに届かない（vm-listener-hoc.jsx）。先にステージを押させる
        test('the hints of lesson 1 to press a key say to click the stage first', () => {
            const pages = findLesson('blocks-l1')
                .challenges.flatMap((c) => c.steps)
                .filter((step) => /キー(と[^「」]*キー)?を押そう/.test(ja[step.title.id]));
            expect(pages).toHaveLength(3);
            pages.forEach(({ title: { id } }) => {
                expect(ja[id]).toContain('ステージを 1 回押してから');
                expect(jaHira[id]).toContain('ステージを 1 かいおしてから');
                expect(en[id]).toContain('Click the stage once, then');
            });
        });

        // 既定の中サイズのステージでは、右下のステージの列に見出し「ステージ」が出ない（docs/stage/README.md）。画面に無い字ではなく、
        // いつも出ている「背景」の字で場所を言う
        test('a hint to select the stage names the word on the screen ("背景"), not the hidden heading', () => {
            const ids = COURSES.flatMap(courseLessons)
                .flatMap((l) => l.challenges)
                .flatMap((c) => c.steps)
                // 答えを書く問題のヒントは、文言の id ではなく日本語のデータ（text）を持つ
                .filter((step) => step.title)
                .map((step) => step.title.id);
            const naming = (table, word) => ids.filter((id) => table[id].includes(word));
            expect(naming(ja, '「ステージ」')).toEqual([]);
            expect(naming(jaHira, '「ステージ」')).toEqual([]);
            expect(naming(en, '"Stage"')).toEqual([]);
            ['blocks-l1-repeat.step3', 'chat-l5-ng-word.step5'].forEach((page) => {
                const id = `gui.lessons.challenge.${page}`;
                expect(ja[id]).toContain('「背景」と書いてあるところ（ステージ）');
                expect(jaHira[id].replace(/ /g, '')).toContain('「はいけい」とかいてあるところ（ステージ）');
                expect(en[id]).toContain('the word "Backdrops" at the bottom right (the stage)');
            });
        });

        // 「はなして」は「（ボタンを）放して」とも読める。課題の文と同じ「といって」で書く
        test('the ja-Hira hint to click the sprite does not say "はなして"', () => {
            const text = jaHira['gui.lessons.challenge.blocks-l1-click-say.step8'];
            expect(text).toContain('「こんにちは！」といって、みためがかわれば OK');
            expect(text).not.toContain('はなして');
        });

        // 「できた」になる操作（キーを押す・ステージのスプライトを押す・旗を押す・答えを入れる）を促すヒントを
        // 最後にする（docs/lessons/design.md の「ヒント」・#1576）。できたら吹き出しが閉じるので、そのあとの
        // ヒントは見られない。試す操作のヒントは、ステージ・キーボード・旗を指すものだけ
        test('the hint that asks to try it out is the last one', () => {
            // 計測・制御のコースは、練習用の基板のパネルを指して試す（スライダーを動かす・#2170）
            const tryTargets = [
                HINT_TARGETS.STAGE,
                HINT_TARGETS.KEYBOARD,
                HINT_TARGETS.GREEN_FLAG,
                HINT_TARGETS.PRACTICE_BOARD,
                // Ruby のコースは、ツールバーの ▶ を指して試す（#3046）
                HINT_TARGETS.RUBY_TOOLBAR,
            ];
            // 甲子園の練習ゲームは、見方のページでも指す。手で 1 つずつ動かすレッスンでは、見ながら試す最後のページで指す
            // チャットは、最後に練習相手のパネルを押して試すものがある（5-1・5-3）
            const lastTargets = [...tryTargets, HINT_TARGETS.PRACTICE_GAME, HINT_TARGETS.PRACTICE_PARTNER];
            // 試すことが 2 つ以上あり、1 つずつページに分けたチャレンジ（#5661）。最後のページの前では「できた！」にならない
            const earlierTries = {
                // 何も書かない → メッセージを書く
                'chat-l1-branch': [HINT_TARGETS.GREEN_FLAG],
                // 自分の名前とメッセージ → ミミあて → 自分あてをもらう
                'chat-l4-dm': [HINT_TARGETS.GREEN_FLAG, HINT_TARGETS.STAGE],
                // 自分の気分を変える → シマネコを押す
                'chat-l3-mesh-variable': [HINT_TARGETS.STAGE],
                // シマネコを押す → 既読を受け取る
                'chat-l5-read-receipt': [HINT_TARGETS.STAGE],
                // NG ワード → ふつうの言葉
                'chat-l5-ng-word': [HINT_TARGETS.GREEN_FLAG],
                // ちがう合言葉 → 合言葉 → メッセージ
                'chat-l5-password': [HINT_TARGETS.GREEN_FLAG, HINT_TARGETS.GREEN_FLAG],
            };
            // 読んで作るチャレンジのヒントは決まった 3 ページ（どれもステージの左に出す・read-diagram.js）なので除く
            countedChallenges()
                .filter((c) => !isReadDiagram(c))
                .forEach((c) => {
                    // 「課題の説明と、アクティビティ図を理解しよう」の 1 ページ目は、図が読めるようステージの左に出す
                    // だけで、試す操作のページではない
                    const targets = c.steps.filter((s) => s.kind !== UNDERSTAND_STEP_KIND).map((s) => s.target);
                    expect({ id: c.id, last: lastTargets.includes(targets[targets.length - 1]) }).toEqual({
                        id: c.id,
                        last: true,
                    });
                    expect({ id: c.id, before: targets.slice(0, -1).filter((t) => tryTargets.includes(t)) }).toEqual({
                        id: c.id,
                        before: earlierTries[c.id] || [],
                    });
                });
        });

        // ヒントは帽子のブロックを置く手順を抜かさない（docs/lessons/design.md の「ヒント」・#1564）:
        // できあがりのプログラムの帽子のブロック（`when_...`）は、どれもいずれかのヒントの絵に描く。ただし、最初から
        // 入っていて書きかえないスプライトのプログラム（4-4 のシマネコ）は生徒が置かないので除く（2 つのスプライトの
        // プログラムは吹き出しに入りきらない・教員レビュー）
        test.each(['ja', 'ja-Hira', 'en'])('every hat block of the answer is drawn in a hint (%s)', (locale) => {
            countedChallenges().forEach((c) => {
                const { code, spriteCodes } = challengeCodeFor(c, locale);
                const setupCodes = ((c.setup && c.setup.spriteCodes) || []).map(
                    (s) => `${s.sprite}\u0000${localizeCode(s.code, locale)}`,
                );
                const built = spriteCodes.filter((s) => !setupCodes.includes(`${s.sprite}\u0000${s.code}`));
                const hats = [code, ...built.map((s) => s.code)]
                    .join('\n')
                    .split('\n')
                    // 拡張機能のハット（micro:bit More の `microbit.when("shake")` など・#2799）も帽子のブロック
                    .filter((line) => /^(when_\w+|\w+\.when\w*\()/.test(line))
                    .map((line) => line.replace(/ do$/, ''));
                expect(hats.length).toBeGreaterThan(0);
                const drawn = c.steps.map((s) => localizeCode(s.blocks, locale) || '');
                // 最初から入っているプログラムの帽子のブロックは、中を書きかえるときも生徒が置かないので、描かなくてよい
                // （2 つのスプライトの最初のプログラムを説明するページは、絵を描かずに文で書く）
                const hatsOf = (one) =>
                    (localizeCode(one, locale) || '')
                        .split('\n')
                        .filter((line) => /^when_\w+/.test(line))
                        .map((line) => line.replace(/ do$/, ''));
                const setup = c.setup || {};
                const given = [setup.code, setup.stageCode, ...(setup.spriteCodes || []).map((s) => s.code)].flatMap(
                    hatsOf,
                );
                hats.filter((hat) => !given.includes(hat)).forEach((hat) => {
                    expect({
                        id: c.id,
                        hat,
                        drawn: drawn.some((b) => b.split('\n').some((l) => l.startsWith(`${hat} do`))),
                    }).toEqual({ id: c.id, hat, drawn: true });
                });
            });
        });

        test('codeTarget is null or "stage" on every challenge', () => {
            allChallenges().forEach((c) => expect([null, 'stage']).toContain(c.codeTarget));
        });
    });

    // 「プログラムを入れる」の code は locale ごとに持てる（Issue #1488）。作品の中の名前（ネコの音
    // 「ニャー」/ "Meow"）は作品を作ったときの locale で変わるため
    describe('code per locale (ja / ja-Hira / en)', () => {
        const challenge = (id) => findChallenge(id).challenge;
        // 新しい作品のネコの音の名前（scratch-l10n の gui.defaultProject.meow。ja-Hira は訳が無く Meow）
        const CAT_SOUND = { ja: 'ニャー', 'ja-Hira': 'Meow', en: 'Meow' };
        // その locale の新しい作品に、チャレンジで足すもの（コスチューム・Canyon / Arctic）を足した状態
        const projectFor = (locale) => {
            const stage = {
                id: 'stage',
                isStage: true,
                getSounds: () => [{ name: 'pop' }],
                getCostumes: () => [{ name: 'backdrop1' }, { name: 'Canyon' }, { name: 'Arctic' }],
            };
            const cat = {
                id: 'cat',
                isStage: false,
                getSounds: () => [{ name: CAT_SOUND[locale] }],
                getCostumes: () => [{ name: 'costume1' }, { name: 'costume2' }],
            };
            return { vm: { runtime: { getTargetForStage: () => stage } }, stage, cat };
        };

        test('localizeCode: a string as is, the locale, else en, else ja', () => {
            expect(localizeCode('move(10)\n', 'en')).toBe('move(10)\n');
            expect(localizeCode(null, 'en')).toBeNull();
            const all = { ja: 'a', 'ja-Hira': 'b', en: 'c' };
            expect(localizeCode(all, 'ja')).toBe('a');
            expect(localizeCode(all, 'ja-Hira')).toBe('b');
            expect(localizeCode(all, 'en')).toBe('c');
            expect(localizeCode(all, 'zh-cn')).toBe('c');
            expect(localizeCode({ ja: 'a' }, 'en')).toBe('a');
            expect(localizeCode({ ja: 'a', en: 'c' }, 'ja-Hira')).toBe('c');
        });

        test('challengeCodeCandidates: the UI locale first, then the other locales, without duplicates', () => {
            const c = challenge('blocks-l1-key-sound');
            expect(challengeCodeCandidates(c, 'en').map((x) => x.code)).toEqual([
                localizeCode(c.code, 'en'),
                localizeCode(c.code, 'ja'),
            ]);
            expect(challengeCodeCandidates(c, 'ja').map((x) => x.code)).toEqual([
                localizeCode(c.code, 'ja'),
                localizeCode(c.code, 'en'),
            ]);
            // locale で分けないチャレンジ（2: 矢印キー）は 1 つ
            const arrow = challenge('blocks-l1-arrow-move');
            expect(challengeCodeCandidates(arrow, 'en')).toEqual([challengeCodeFor(arrow, 'ja')]);
        });

        test('challenge 1 plays the cat sound of the project of the locale', () => {
            const c = challenge('blocks-l1-key-sound');
            expect(localizeCode(c.code, 'ja')).toContain('play_until_done("ニャー")');
            expect(localizeCode(c.code, 'en')).toContain('play_until_done("Meow")');
            expect(localizeCode(c.steps[1].blocks, 'en')).toBe(
                'when_key_pressed("space") do\n  play_until_done("Meow")\nend\n',
            );
        });

        test('the en code says the lines the en task and hints write', () => {
            const en = (id) => localizeCode(challenge(id).code, 'en');
            expect(en('blocks-l1-click-say')).toContain('say("Hello!", 2)');
            expect(en('blocks-l1-if')).toContain('say("That tickles!")');
            expect(en('blocks-l1-if')).toContain('say("Touch me")');
            expect(en('blocks-l1-ask-answer')).toContain('ask("What\'s your name?")');
            expect(en('blocks-l1-ask-answer')).toContain('timer.value + " seconds"');
            expect(en('blocks-l1-quiz')).toContain('say("Correct", 2)');
            expect(en('blocks-l1-quiz')).toContain('say("Wrong", 2)');
        });

        // 8〜11 で子どもが作る名前は、en では英語（Ruby の変数名に使える小文字の英語・#1514）
        test('the en code and hints of 8-11 use the English names the en task and hints write', () => {
            const enCode = (id) => challengeCodeFor(challenge(id), 'en');
            const enHints = (id) => challenge(id).steps.map((s) => localizeCode(s.blocks, 'en'));
            const enText = (descriptor) => en[descriptor.id];
            expect(enCode('blocks-l1-count').code).toBe(
                'when_flag_clicked do\n  $count = 0\nend\n\nwhen_clicked do\n  $count += 1\n  say($count)\nend\n',
            );
            expect(enHints('blocks-l1-count')).toEqual([
                null,
                'when_flag_clicked do\nend\n',
                'when_flag_clicked do\n  $count = 0\nend\n',
                'when_clicked do\nend\n',
                'when_clicked do\n  $count += 1\nend\n',
                '$count += 1\nsay("Hello!")\n',
                '$count += 1\nsay($count)\n',
                null,
            ]);
            expect(enText(challenge('blocks-l1-count').steps[0].title)).toContain('"count"');

            expect(enCode('blocks-l1-broadcast')).toEqual({
                code: 'when_clicked do\n  broadcast("hello")\nend\n',
                spriteCodes: [{ sprite: 'Penguin', code: 'when_receive("hello") do\n  say("Hi!", 2)\nend\n' }],
            });
            expect(enHints('blocks-l1-broadcast')).toEqual([
                null,
                null,
                'when_clicked do\nend\n',
                'when_clicked do\n  broadcast("hello")\nend\n',
                null,
                'when_receive("hello") do\nend\n',
                'when_receive("hello") do\n  say("Hi!", 2)\nend\n',
                null,
            ]);
            expect(enText(challenge('blocks-l1-broadcast').task)).toContain('"Hi!"');
            expect(enText(challenge('blocks-l1-broadcast').steps[3].title)).toContain('"hello"');

            expect(enCode('blocks-l1-speak').code).toBe(
                'when_clicked do\n  text2speech.speak("The button was clicked")\nend\n',
            );
            expect(enHints('blocks-l1-speak')).toEqual([
                null,
                'when_clicked do\nend\n',
                'when_clicked do\n  text2speech.speak("The button was clicked")\nend\n',
                null,
            ]);
            expect(enText(challenge('blocks-l1-speak').task)).toContain('"The button was clicked"');

            expect(enCode('blocks-l1-message-list').code).toBe(
                'when_flag_clicked do\n  $talk.clear\nend\n\nwhen_clicked do\n  ask("Message?")\n' +
                    '  $talk.push(answer)\nend\n',
            );
            expect(enHints('blocks-l1-message-list')).toEqual([
                null,
                'when_flag_clicked do\nend\n',
                'when_flag_clicked do\n  $talk.clear\nend\n',
                'when_clicked do\nend\n',
                'when_clicked do\n  ask("Message?")\nend\n',
                'ask("Message?")\n$talk.push("thing")\n',
                'ask("Message?")\n$talk.push(answer)\n',
                null,
            ]);
            expect(enText(challenge('blocks-l1-message-list').task)).toContain('"talk"');
            expect(enText(challenge('blocks-l1-message-list').task)).toContain('"Message?"');
        });

        test('the en texts of 8-11 do not ask for Japanese names', () => {
            ['blocks-l1-count', 'blocks-l1-broadcast', 'blocks-l1-speak', 'blocks-l1-message-list'].forEach((id) => {
                const c = challenge(id);
                const ids = [c.name, c.task, ...c.steps.map((s) => s.title), ...c.debug].map((d) => d.id);
                ids.forEach((key) => {
                    // ▼ や ✓ などの記号はよい。かな・漢字が無いこと
                    expect({ key, text: en[key] }).toEqual({
                        key,
                        text: expect.not.stringMatching(/[\u3040-\u30ff\u4e00-\u9fff]/),
                    });
                });
            });
        });

        test('the ja-Hira code uses the kana names its hints write', () => {
            const hira = (id) => localizeCode(challenge(id).code, 'ja-Hira');
            expect(hira('blocks-l1-count')).toContain('$かいすう');
            expect(hira('blocks-l1-quiz')).toContain('say("せいかいです", 2)');
            expect(hira('blocks-l1-ask-answer')).toContain('"びょうでした"');
            expect(hira('blocks-l1-speak')).toContain('"ボタンがおされました"');
        });

        test('the goals accept what the code of every locale says (7: Correct / Wrong)', () => {
            const [correct, wrong] = challenge('blocks-l1-quiz').goal;
            ['正解です', 'せいかいです', 'Correct'].forEach((text) => expect(correct.text.test(text)).toBe(true));
            ['ちがいます', 'Wrong'].forEach((text) => expect(wrong.text.test(text)).toBe(true));
            const count = challenge('blocks-l1-count').goal;
            expect(count[0].name).toEqual(expect.arrayContaining(['回数', 'かいすう', 'count']));
            expect(count[1].equalsVariable).toEqual(expect.arrayContaining(['回数', 'かいすう', 'count']));
            const talk = challenge('blocks-l1-message-list').goal[0];
            expect(talk.name).toEqual(expect.arrayContaining(['トーク', 'talk']));
        });

        test.each(['ja', 'ja-Hira', 'en'])(
            'every challenge code (%s) converts to blocks in a new project of that locale',
            async (locale) => {
                const { vm, stage, cat } = projectFor(locale);
                const challenges = countedChallenges().filter((c) => c.code);
                // どのチャレンジにも「プログラムを入れる」（読んで作るは答え）の code がある
                expect(challenges).toHaveLength(countedChallenges().length);
                for (const c of challenges) {
                    const { code, spriteCodes } = challengeCodeFor(c, locale);
                    const target = c.codeTarget === 'stage' ? stage : cat;
                    // validateAssets: 「プログラムを入れる」の前と同じく、音・背景が作品にあるかも確かめる
                    const options = { version: '2', validateAssets: true };
                    const { errors } = await rubyToBlocksXml(vm, target, code, null, options);
                    expect({ id: c.id, locale, errors }).toEqual({ id: c.id, locale, errors: [] });
                    for (const entry of spriteCodes) {
                        // ペンギンはライブラリから足すので target なしで確かめる（lesson-hint.jsx と同じ）
                        const result = await rubyToBlocksXml(vm, null, entry.code, null, options);
                        expect({ id: c.id, locale, sprite: entry.sprite, errors: result.errors }).toEqual({
                            id: c.id,
                            locale,
                            sprite: entry.sprite,
                            errors: [],
                        });
                    }
                }
            },
        );

        test('the en code of challenge 1 does not fit a ja project (so it falls back to the ja code)', async () => {
            const { vm, cat } = projectFor('ja');
            const c = challenge('blocks-l1-key-sound');
            const options = { version: '2', validateAssets: true };
            const enResult = await rubyToBlocksXml(vm, cat, localizeCode(c.code, 'en'), null, options);
            expect(enResult.errors).toHaveLength(1);
            const jaResult = await rubyToBlocksXml(vm, cat, localizeCode(c.code, 'ja'), null, options);
            expect(jaResult.errors).toEqual([]);
        });
    });

    test('every read-and-build challenge (mode readDiagram) has an answer program (code or spriteCodes)', () => {
        // 答えが無いと、図も答えのページの絵も出ない（読んで作るチャレンジは図と答えだけで指示する）
        const missing = allChallenges()
            .filter(isReadDiagram)
            .filter((challenge) => !hasAnswerProgram(challenge))
            .map((challenge) => challenge.id);
        expect(missing).toEqual([]);
    });
});

// コース「チャットをつくろう」（中学 2 年・EPIC #1616）のレッスン 1（#1641）
describe('chat course lesson 1 "手順を図にしよう" (#1641)', () => {
    const CHAT_L1 = ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch', 'chat-l1-read-diagram'];
    const challenge = (id) => findChallenge(id).challenge;

    test('the course "チャットをつくろう" is the second blocks course and its lesson 1 has 4 challenges', () => {
        const course = findCourse('chat-wo-tsukurou');
        expect(COURSES[1]).toBe(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(ja[course.name.id]).toBe('チャットをつくろう');
        expect(course.lessons.map((l) => l.id)).toEqual(['chat-l1', 'chat-l2', 'chat-l3', 'chat-l4', 'chat-l5']);
        const lesson = findLesson('chat-l1');
        expect(ja[lesson.name.id]).toBe('手順を図にしよう');
        expect(lesson.allowDnclMode).toBe(false);
        expect(lesson.challenges.map((c) => `${c.number} ${c.id}`)).toEqual(CHAT_L1.map((id, i) => `${i + 1} ${id}`));
        expect(courseSize(course)).toEqual({ lessonCount: 5, challengeCount: 20 });
    });

    test('every challenge starts with Shimaraby instead of the cat, shows the diagram and has a quiz', () => {
        CHAT_L1.map(challenge).forEach((c) => {
            expect({ id: c.id, sprites: c.setup.sprites }).toEqual({ id: c.id, sprites: ['Shimaraby'] });
            expect({ id: c.id, diagram: c.activityDiagram }).toEqual({ id: c.id, diagram: true });
            expect({ id: c.id, errors: validateQuiz(c.quiz) }).toEqual({ id: c.id, errors: [] });
            expect(c.partner).toBeNull();
        });
        // 答え（クイズの正解）は教科書の用語: ②順次処理 ③反復処理 ①分岐処理 ②またね
        expect(CHAT_L1.map((id) => ja[challenge(id).quiz.choices[challenge(id).quiz.answer].id])).toEqual([
            '順次処理',
            '反復処理',
            '分岐処理',
            'またね',
        ]);
    });

    test('the palettes are the spec', () => {
        expect(allowedOpcodes(challenge('chat-l1-sequence'))).toEqual({
            event: ['event_whenflagclicked'],
            sensing: ['sensing_askandwait', 'sensing_answer'],
            data: ['data_setvariableto', 'data_variable'],
            looks: ['looks_sayforsecs'],
        });
        expect(allowedOpcodes(challenge('chat-l1-repeat'))).toEqual({
            event: ['event_whenflagclicked'],
            sensing: ['sensing_askandwait', 'sensing_answer'],
            control: ['control_forever'],
            data: ['data_setvariableto', 'data_variable'],
        });
        expect(allowedOpcodes(challenge('chat-l1-branch'))).toEqual({
            event: ['event_whenflagclicked'],
            sensing: ['sensing_askandwait', 'sensing_answer'],
            control: ['control_if_else'],
            operators: ['operator_equals'],
            data: ['data_setvariableto', 'data_variable'],
            looks: ['looks_sayforsecs'],
        });
        expect(allowedOpcodes(challenge('chat-l1-read-diagram'))).toEqual({
            event: ['event_whenflagclicked'],
            control: ['control_repeat_until'],
            operators: ['operator_equals'],
            sensing: ['sensing_askandwait', 'sensing_answer'],
            looks: ['looks_sayforsecs', 'looks_say'],
        });
    });

    test('1-4 is a read-and-build challenge with the 3 fixed hint pages and its own explanation', () => {
        const c = challenge('chat-l1-read-diagram');
        expect(isReadDiagram(c)).toBe(true);
        expect(c.steps.map((s) => s.kind)).toEqual(['read', 'try', 'answer']);
        expect(c.steps[0].title).toBe(c.explanation);
        expect(ja[c.explanation.id]).toMatch(/図だけを見て作ってみよう/);
    });

    test('the ja-Hira strings of the course have no kanji', () => {
        Object.keys(jaHira)
            .filter((id) => /^gui\.lessons\.(course\.chat-wo-tsukurou|lesson\.chat-l1|challenge\.chat-l1-)/.test(id))
            .forEach((id) =>
                expect({ id, text: jaHira[id] }).not.toEqual({ id, text: expect.stringMatching(/\p{Script=Han}/u) }),
            );
    });

    test.each(['ja', 'ja-Hira', 'en'])(
        'the code (%s) uses the names the task and hints of that locale write',
        (locale) => {
            const variable = locale === 'en' ? '$shimaraby_message' : '$シマラビのメッセージ';
            ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch'].forEach((id) => {
                expect(localizeCode(challenge(id).code, locale)).toContain(variable);
            });
            // ja-Hira の Ruby（言うこと・質問）にも漢字を使わない
            if (locale === 'ja-Hira') {
                CHAT_L1.forEach((id) =>
                    expect(localizeCode(challenge(id).code, locale)).not.toMatch(/\p{Script=Han}/u),
                );
            }
        },
    );

    test('the goals accept the words the code of every locale says', () => {
        const emptyText = challenge('chat-l1-branch').goal[1];
        ['何か書いてね', 'なにか かいてね', 'Write something'].forEach((text) =>
            expect(emptyText.text.test(text)).toBe(true),
        );
        const bye = challenge('chat-l1-read-diagram').goal[1];
        const byeBlock = challenge('chat-l1-read-diagram').goal[0].blocks[2].args.MESSAGE;
        ['またね', 'Bye!'].forEach((text) => expect(byeBlock.test(text)).toBe(true));
        ['またね', 'Bye!'].forEach((text) => expect(bye.text.test(text)).toBe(true));
        expect(challenge('chat-l1-repeat').goal[1].equalsVariable).toEqual([
            'シマラビのメッセージ',
            'shimaraby_message',
        ]);
    });
});

// コース「チャットをつくろう」のレッスン 2「データとイベント」（#1642）
describe('chat course lesson 2 "データとイベント" (#1642)', () => {
    const CHAT_L2 = ['chat-l2-omikuji', 'chat-l2-timer', 'chat-l2-janken'];
    const challenge = (id) => findChallenge(id).challenge;

    test('the lesson 2 has the 3 challenges in order', () => {
        const lesson = findLesson('chat-l2');
        expect(findCourse('chat-wo-tsukurou').lessons[1]).toBe(lesson);
        expect(ja[lesson.name.id]).toBe('データとイベント');
        expect(en[lesson.name.id]).toBe('Data and Events');
        expect(lesson.allowDnclMode).toBe(false);
        expect(lesson.challenges.map((c) => `${c.number} ${c.id}`)).toEqual(CHAT_L2.map((id, i) => `${i + 1} ${id}`));
    });

    test('every challenge starts with Shimaraby, shows the diagram and has a quiz', () => {
        CHAT_L2.map(challenge).forEach((c) => {
            expect({ id: c.id, sprites: c.setup.sprites }).toEqual({ id: c.id, sprites: ['Shimaraby'] });
            expect({ id: c.id, diagram: c.activityDiagram }).toEqual({ id: c.id, diagram: true });
            expect({ id: c.id, errors: validateQuiz(c.quiz) }).toEqual({ id: c.id, errors: [] });
            expect({ id: c.id, errors: validateGoal(c.goal) }).toEqual({ id: c.id, errors: [] });
            expect(c.partner).toBeNull();
            expect(isReadDiagram(c)).toBe(false);
        });
        expect(CHAT_L2.map((id) => ja[challenge(id).quiz.choices[challenge(id).quiz.answer].id])).toEqual([
            '3 回に 1 回',
            '使う時間を自分で制御できなくなる',
            '値を入れておき、あとで比べるのに使う',
        ]);
    });

    test('the palettes are the spec', () => {
        expect(allowedOpcodes(challenge('chat-l2-omikuji'))).toEqual({
            event: ['event_whenthisspriteclicked'],
            data: ['data_setvariableto', 'data_variable'],
            operators: ['operator_random', 'operator_equals'],
            control: ['control_if_else'],
            looks: ['looks_sayforsecs'],
        });
        expect(allowedOpcodes(challenge('chat-l2-timer'))).toEqual({
            event: ['event_whenflagclicked'],
            sensing: ['sensing_resettimer', 'sensing_timer'],
            control: ['control_wait_until'],
            operators: ['operator_gt'],
            looks: ['looks_say'],
        });
        expect(allowedOpcodes(challenge('chat-l2-janken'))).toEqual({
            event: ['event_whenthisspriteclicked'],
            sensing: ['sensing_askandwait', 'sensing_answer'],
            data: ['data_setvariableto', 'data_variable'],
            operators: ['operator_random', 'operator_equals'],
            control: ['control_if_else'],
            looks: ['looks_sayforsecs'],
        });
    });

    test('the ja-Hira strings and code of lesson 2 have no kanji', () => {
        Object.keys(jaHira)
            .filter((id) => /^gui\.lessons\.(lesson\.chat-l2|challenge\.chat-l2-)/.test(id))
            .forEach((id) =>
                expect({ id, text: jaHira[id] }).not.toEqual({ id, text: expect.stringMatching(/\p{Script=Han}/u) }),
            );
        CHAT_L2.forEach((id) => {
            const c = challenge(id);
            expect(localizeCode(c.code, 'ja-Hira')).not.toMatch(/\p{Script=Han}/u);
            c.steps.forEach((step) =>
                expect(localizeCode(step.blocks, 'ja-Hira') || '').not.toMatch(/\p{Script=Han}/u),
            );
        });
    });

    test('the task of the timer says 600 seconds for the real one and the code waits 10 seconds', () => {
        const c = challenge('chat-l2-timer');
        expect(ja[c.task.id]).toMatch(/600 秒/);
        expect(jaHira[c.task.id]).toMatch(/600 びょう/);
        expect(en[c.task.id]).toMatch(/600 seconds/);
        ['ja', 'ja-Hira', 'en'].forEach((locale) =>
            expect(localizeCode(c.code, locale)).toContain('wait until timer.value > 10'),
        );
    });

    test.each(['ja', 'ja-Hira', 'en'])(
        'the code (%s) uses the names the task and hints of that locale write',
        (locale) => {
            const names = {
                ja: { kuji: '$くじ', te: '$手' },
                'ja-Hira': { kuji: '$くじ', te: '$て' },
                en: { kuji: '$fortune', te: '$hand' },
            }[locale];
            expect(localizeCode(challenge('chat-l2-omikuji').code, locale)).toContain(`${names.kuji} = rand(1..3)`);
            expect(localizeCode(challenge('chat-l2-janken').code, locale)).toContain(`${names.te} = rand(0..2)`);
            const messages = LOCALES[locale];
            expect(messages[challenge('chat-l2-omikuji').task.id]).toContain(names.kuji.slice(1));
            expect(messages[challenge('chat-l2-janken').task.id]).toContain(names.te.slice(1));
        },
    );

    test('the goals accept the words and names the code of every locale uses', () => {
        const [, great, small] = challenge('chat-l2-omikuji').goal;
        ['大吉', 'だいきち', 'Great luck'].forEach((text) => expect(great.text.test(text)).toBe(true));
        ['小吉', 'しょうきち', 'Small luck'].forEach((text) => expect(small.text.test(text)).toBe(true));
        expect(great.variable.name).toEqual(['くじ', 'fortune']);
        const timeUp = challenge('chat-l2-timer').goal.find((c) => c.type === 'said');
        ['10秒たったよ', '10びょう たったよ', '10 seconds passed'].forEach((text) =>
            expect(timeUp.text.test(text)).toBe(true),
        );
        const [, tie, noTie] = challenge('chat-l2-janken').goal;
        ['あいこ', 'Tie'].forEach((text) => expect(tie.text.test(text)).toBe(true));
        ['勝負あり', 'しょうぶあり', 'No tie'].forEach((text) => expect(noTie.text.test(text)).toBe(true));
        // 「あいこ」と「勝負あり」は取りちがえない（en の "No tie" は "Tie" の条件に入らない）
        expect(tie.text.test('No tie')).toBe(false);
        expect(tie.variable.name).toEqual(['手', 'て', 'hand']);
    });
});

// コース「チャットをつくろう」のレッスン 3「メッシュでつながろう」（#1643）
describe('chat course lesson 3 "メッシュでつながろう" (#1643)', () => {
    const CHAT_L3 = ['chat-l3-local-message', 'chat-l3-mesh-signal', 'chat-l3-mesh-variable'];
    const challenge = (id) => findChallenge(id).challenge;

    test('the lesson 3 has the 3 challenges in order', () => {
        const lesson = findLesson('chat-l3');
        expect(findCourse('chat-wo-tsukurou').lessons[2]).toBe(lesson);
        expect(ja[lesson.name.id]).toBe('メッシュでつながろう');
        expect(en[lesson.name.id]).toBe('Connect with Mesh');
        expect(lesson.allowDnclMode).toBe(false);
        expect(lesson.challenges.map((c) => `${c.number} ${c.id}`)).toEqual(CHAT_L3.map((id, i) => `${i + 1} ${id}`));
    });

    test('3-1 starts with Shimaraby only, 3-2 with both, 3-3 also loads the mesh', () => {
        expect(challenge('chat-l3-local-message').setup).toEqual({ sprites: ['Shimaraby'] });
        // 3-2 は拡張機能「メッシュ」を生徒が足す
        expect(challenge('chat-l3-mesh-signal').setup).toEqual({ sprites: ['Shimaraby', 'Shimacat'] });
        expect(challenge('chat-l3-mesh-variable').setup).toEqual({
            sprites: ['Shimaraby', 'Shimacat'],
            extensions: ['meshV2'],
        });
        CHAT_L3.map(challenge).forEach((c) => {
            expect({ id: c.id, diagram: c.activityDiagram }).toEqual({ id: c.id, diagram: true });
            expect({ id: c.id, errors: validateQuiz(c.quiz) }).toEqual({ id: c.id, errors: [] });
            expect({ id: c.id, errors: validateGoal(c.goal) }).toEqual({ id: c.id, errors: [] });
            expect(c.spriteCodes.map((s) => s.sprite)).toEqual(['Shimacat']);
            expect(isReadDiagram(c)).toBe(false);
        });
        expect(challenge('chat-l3-local-message').partner).toBeNull();
        // クイズの正解は教科書の用語
        expect(CHAT_L3.map((id) => ja[challenge(id).quiz.choices[challenge(id).quiz.answer].id])).toEqual([
            '「送ったよ」という知らせだけ',
            'プロトコル',
            'IP アドレス',
        ]);
    });

    test('the palettes are the spec', () => {
        expect(allowedOpcodes(challenge('chat-l3-local-message'))).toEqual({
            event: ['event_whenflagclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
            sensing: ['sensing_askandwait', 'sensing_answer'],
            data: ['data_setvariableto', 'data_variable'],
            looks: ['looks_sayforsecs'],
        });
        expect(allowedOpcodes(challenge('chat-l3-mesh-signal'))).toEqual({
            event: ['event_whenkeypressed', 'event_broadcast', 'event_whenbroadcastreceived'],
            looks: ['looks_sayforsecs'],
        });
        expect(allowedOpcodes(challenge('chat-l3-mesh-variable'))).toEqual({
            event: ['event_whenkeypressed', 'event_whenthisspriteclicked'],
            data: ['data_setvariableto', 'data_variable'],
            looks: ['looks_sayforsecs'],
            meshV2: ['meshV2_getSensorValue'],
        });
    });

    test('the practice partners: 3-2 waves, 3-3 sets its mood and watches the mood of Shimaraby', () => {
        expect(challenge('chat-l3-mesh-signal').partner).toEqual({
            name: { ja: 'シマネコ', 'ja-Hira': 'シマネコ', en: 'Shimacat' },
            buttons: [
                {
                    label: { ja: 'てをふる', 'ja-Hira': 'てをふる', en: 'wave' },
                    broadcast: { ja: 'てをふる', 'ja-Hira': 'てをふる', en: 'wave' },
                },
            ],
            replies: [],
        });
        const partner = challenge('chat-l3-mesh-variable').partner;
        expect(partner.buttons.map((b) => [b.label.ja, b.set.variable.ja, b.set.value.ja])).toEqual([
            ['うれしい', 'シマネコのきぶん', 'うれしい'],
            ['ねむい', 'シマネコのきぶん', 'ねむい'],
        ]);
        expect(partner.watch).toEqual([
            { ja: 'シマラビのきぶん', 'ja-Hira': 'シマラビのきぶん', en: 'shimaraby_mood' },
        ]);
    });

    test('the names that reach the other side over the mesh are the same in ja and ja-Hira', () => {
        ['chat-l3-mesh-signal', 'chat-l3-mesh-variable'].forEach((id) => {
            const c = challenge(id);
            expect(localizeCode(c.code, 'ja')).toBe(localizeCode(c.code, 'ja-Hira'));
            c.spriteCodes.forEach((s) => expect(localizeCode(s.code, 'ja')).toBe(localizeCode(s.code, 'ja-Hira')));
            expect(JSON.stringify(normalizePartner(c.partner, 'ja'))).toBe(
                JSON.stringify(normalizePartner(c.partner, 'ja-Hira')),
            );
        });
    });

    test('the ja-Hira strings and code of lesson 3 have no kanji', () => {
        Object.keys(jaHira)
            .filter((id) => /^gui\.lessons\.(lesson\.chat-l3|challenge\.chat-l3-)/.test(id))
            .forEach((id) =>
                expect({ id, text: jaHira[id] }).not.toEqual({ id, text: expect.stringMatching(/\p{Script=Han}/u) }),
            );
        CHAT_L3.forEach((id) => {
            const c = challenge(id);
            expect(localizeCode(c.code, 'ja-Hira')).not.toMatch(/\p{Script=Han}/u);
            c.spriteCodes.forEach((s) => expect(localizeCode(s.code, 'ja-Hira')).not.toMatch(/\p{Script=Han}/u));
            c.steps.forEach((step) =>
                expect(localizeCode(step.blocks, 'ja-Hira') || '').not.toMatch(/\p{Script=Han}/u),
            );
        });
    });

    test.each(['ja', 'ja-Hira', 'en'])('the code (%s) uses the names the task of that locale writes', (locale) => {
        const names = {
            ja: { wave: 'てをふる', mood: 'シマラビのきぶん', partnerMood: 'シマネコのきぶん' },
            'ja-Hira': { wave: 'てをふる', mood: 'シマラビのきぶん', partnerMood: 'シマネコのきぶん' },
            en: { wave: 'wave', mood: 'shimaraby_mood', partnerMood: 'shimacat_mood' },
        }[locale];
        const messages = LOCALES[locale];
        const signal = challenge('chat-l3-mesh-signal');
        expect(localizeCode(signal.code, locale)).toContain(`broadcast("${names.wave}")`);
        expect(messages[signal.task.id]).toContain(names.wave);
        const variable = challenge('chat-l3-mesh-variable');
        expect(localizeCode(variable.code, locale)).toContain(`$${names.mood} = `);
        expect(localizeCode(variable.spriteCodes[0].code, locale)).toContain(
            `mesh.sensor_value("${names.partnerMood}")`,
        );
        expect(messages[variable.task.id]).toContain(names.mood);
        expect(messages[variable.task.id]).toContain(names.partnerMood);
    });
});

describe('chat course: how to connect over the mesh, in and outside a class', () => {
    const challenge = (id) => findChallenge(id).challenge;
    // 共通の文の「メッシュにつなごう」があるチャレンジ（#2060）。2 ページ目。3-2 だけは、拡張機能を足したあとの 3 ページ目
    const SHARED_CONNECT = [
        ['chat-l3-mesh-signal', 'pair', 3],
        ['chat-l3-mesh-variable', 'pair'],
        ['chat-l4-send-once', 'pair'],
        ['chat-l4-send-repeat', 'pair'],
        ['chat-l4-both-ways', 'pair'],
        ['chat-l4-group', 'group'],
        ['chat-l4-dm', 'group'],
        ['chat-l5-read-receipt', 'pair'],
        ['chat-l5-ng-word', 'pair'],
        ['chat-l5-auto-reply', 'pair'],
        ['chat-l5-password', 'pair'],
        ['chat-l5-stamp', 'pair'],
        // 計測・制御のコースのレッスン 4（IoT）も同じ文を使う（#2173）
        ['ctrl-l4-send', 'pair'],
        ['ctrl-l4-receive-led', 'pair'],
        ['ctrl-l4-signal-motor', 'pair'],
        ['ctrl-l5-doorbell', 'pair'],
    ];
    const ALL_CONNECT = SHARED_CONNECT.map(([id, , page = 2]) => [id, page]);

    test.each(SHARED_CONNECT)('%s has the shared page "connect to the mesh" (%s)', (id, kind, page = 2) => {
        const step = challenge(id).steps[page - 1];
        expect(step.title.id).toBe(`gui.lessons.chat.connect.${kind}`);
        expect(step.classroomTitle.id).toBe(`gui.lessons.chat.connect.${kind}.inClass`);
        expect(step.target).toBe('practice-partner');
    });

    // つながっていればこのページを出さない（lib/lessons/hint-pages.js）ので、「もうつながっていれば次へ」は書かない
    test.each(Object.keys(LOCALES))(
        'the shared pages have a line for one person and one for a pair (%s)',
        (locale) => {
            const [alone, pair, group] = {
                ja: ['ひとり: ', 'ペア: ', 'グループ: '],
                'ja-Hira': ['ひとり: ', 'ペア: ', 'グループ: '],
                en: ['On your own: ', 'In a pair: ', 'In a group: '],
            }[locale];
            [
                ['connect.pair', pair],
                ['connect.pair.inClass', pair],
                ['connect.group', group],
                ['connect.group.inClass', group],
                ['role', pair],
                ['role.asShimacat', pair],
            ].forEach(([key, together]) => {
                const lines = LOCALES[locale][`gui.lessons.chat.${key}`].split('\n');
                expect(lines).toHaveLength(3);
                expect(lines[1].startsWith(alone)).toBe(true);
                expect(lines[2].startsWith(together)).toBe(true);
            });
        },
    );

    test('every page that tells how to connect, and only those, can be passed over once connected', () => {
        const connectPages = allChallenges().flatMap((c) =>
            c.steps.map((s, i) => (s.kind === CONNECT_STEP_KIND ? `${c.id}:${i + 1}` : null)).filter(Boolean),
        );
        expect(connectPages.sort()).toEqual(ALL_CONNECT.map(([id, number]) => `${id}:${number}`).sort());
    });

    // 「メッシュの状態と履歴」の字は、ボタンにマウスを重ねたときだけ出る。タップで使う生徒には見えないので、
    // 名前ではなく、ボタンの場所と見た目で書く（#5747）
    const MESH_BUTTON = {
        ja: '相手の画面で、停止ボタンの右のメッシュのボタンを押そう。',
        'ja-Hira': 'あいての がめんで、ていしボタンの みぎの メッシュの ボタンを おそう。',
        en: "on your partner's screen, click the mesh button to the right of the Stop Button.",
    };

    test.each(Object.keys(LOCALES))('4-1 and 4-2 tell a pair where to see that it arrived (%s)', (locale) => {
        // 相手の画面の「受け取った」の行を見る（自分の「送った」では相手に届いたかわからない）
        const received = { ja: '「受け取った」', 'ja-Hira': '「うけとった」', en: '"Received"' }[locale];
        [
            ['chat-l4-send-once', 11],
            ['chat-l4-send-repeat', 8],
        ].forEach(([id, number]) => {
            const step = challenge(id).steps[number - 1];
            const pairStart = { ja: 'ペア: ', 'ja-Hira': 'ペア: ', en: 'In a pair: ' }[locale];
            const pairLine = LOCALES[locale][step.title.id].split('\n').find((line) => line.startsWith(pairStart));
            expect(step.target).toBe('green-flag');
            expect(pairLine).toContain(MESH_BUTTON[locale]);
            expect(pairLine).toContain(received);
            // 窓は「状態」のタブで開くので、行の出る「履歴」のタブも書く
            expect(pairLine).toContain({ ja: '「履歴」', 'ja-Hira': '「りれき」', en: '"History"' }[locale]);
        });
    });

    // 「履歴」は新しい 3 行だけを出す。2 人とも 2 回送ると 4 行になり、「受け取った」の行が隠れる（#5767）
    test.each([
        ['ja', 'ペアで「受け取った」が 2 つ見えないときは、', 'もっと見る'],
        ['ja-Hira', 'ペアで「うけとった」が 2 つ みえないときは、', 'もっとみる'],
        ['en', 'In a pair, if you cannot see 2 "Received" lines, ', 'Show more'],
    ])('4-2 tells a pair how to see the lines hidden in the history (%s)', (locale, start, button) => {
        const line = LOCALES[locale][challenge('chat-l4-send-repeat').steps.at(-1).title.id].split('\n').at(-1);
        expect(line.startsWith(start)).toBe(true);
        // 画面のボタンの字から、うしろのかっこ（50 件まで）を外したもの
        expect(LOCALES[locale]['gui.meshStatus.showMore'].replace(/\s*[（(].*$/, '')).toBe(button);
        expect(line).toContain(locale === 'en' ? `"${button}"` : `「${button}」`);
    });

    test.each(Object.keys(LOCALES))(
        'no lesson text names the button by the words shown only on hover (%s)',
        (locale) => {
            const hoverOnly = /状態と履歴|じょうたいと\s*りれき|status and history/i;
            const found = Object.entries(LOCALES[locale])
                .filter(([key, text]) => key.startsWith('gui.lessons.') && hoverOnly.test(text))
                .map(([key]) => key);
            expect(found).toEqual([]);
        },
    );

    // 自分が送ったものは、つながっていなくても自分の画面のシマネコが言う。相手の画面で届いたかを見る（#5747）
    test.each([
        ['ja', 'ペア: 相手の画面のシマネコも', 'グループ: ほかの人の画面のシマネコも', / OK。$/],
        ['ja-Hira', 'ペア: あいての がめんの シマネコも', 'グループ: ほかの ひとの がめんの シマネコも', / OK。$/],
        [
            'en',
            "In a pair: if Shimacat on your partner's screen also",
            "In a group: if Shimacat on the others' screens also",
            /it works\.$/,
        ],
    ])('3-2 and 4-4 end by looking at the screen of the others (%s)', (locale, pair, group, ok) => {
        [
            ['chat-l3-mesh-signal', pair],
            ['chat-l4-group', group],
        ].forEach(([id, start]) => {
            const line = LOCALES[locale][challenge(id).steps.at(-1).title.id].split('\n').at(-1);
            expect(line.startsWith(start)).toBe(true);
            expect(line).toMatch(ok);
        });
    });

    // 相手の画面のシマネコが言うのは、相手も受け取る側を作り終えたあと
    test.each([
        ['ja', 'ペア: 2 人ともここまで作ったら、次へ。'],
        ['ja-Hira', 'ペア: 2 にんとも ここまで つくったら、つぎへ。'],
        ['en', 'In a pair: go on when both of you have come this far.'],
    ])('3-2 page 9 tells a pair to wait for each other (%s)', (locale, line) =>
        expect(LOCALES[locale][challenge('chat-l3-mesh-signal').steps[8].title.id].split('\n').at(-1)).toBe(line),
    );

    test.each(Object.keys(LOCALES))('the shared connect page for a pair is short (%s)', (locale) => {
        // 役を決めるのは次のページ（roleStep）なので、ここには書かない
        const limit = { ja: 105, 'ja-Hira': 135, en: 240 }[locale];
        expect(LOCALES[locale]['gui.lessons.chat.connect.pair'].length).toBeLessThanOrEqual(limit);
        expect(LOCALES[locale]['gui.lessons.chat.connect.pair.inClass'].length).toBeLessThanOrEqual(limit);
    });

    test.each(Object.keys(LOCALES))(
        '3-3 tells a pair where to open the status window on the partner screen (%s)',
        (locale) => {
            const step = challenge('chat-l3-mesh-variable').steps[13];
            expect(LOCALES[locale][step.title.id].split('\n').at(-1)).toContain(MESH_BUTTON[locale]);
        },
    );

    test.each(Object.keys(LOCALES))(
        'in a class it says seat numbers, outside it says host and join (%s)',
        (locale) => {
            const words = {
                ja: { seat: '出席番号でつながる', host: 'ホスト' },
                'ja-Hira': { seat: 'しゅっせきばんごうで つながる', host: 'ホスト' },
                en: { seat: 'Connect by seat number', host: 'host' },
            }[locale];
            ALL_CONNECT.forEach(([id, number]) => {
                const step = challenge(id).steps[number - 1];
                expect(LOCALES[locale][step.classroomTitle.id]).toContain(words.seat);
                expect(LOCALES[locale][step.classroomTitle.id]).not.toContain(words.host);
                expect(LOCALES[locale][step.title.id].toLowerCase()).toContain(words.host.toLowerCase());
            });
        },
    );

    test('only the steps that tell how to connect have a classroom text', () => {
        const withClassroom = allChallenges().flatMap((c) =>
            c.steps.map((s, i) => (s.classroomTitle ? `${c.id}:${i + 1}` : null)).filter(Boolean),
        );
        expect(withClassroom.sort()).toEqual(ALL_CONNECT.map(([id, number]) => `${id}:${number}`).sort());
    });
});

describe('chat course: one thing to do on one hint page (#5661, #5662)', () => {
    const steps = (id) => findChallenge(id).challenge.steps;
    const PAGES = [
        ['chat-l1-sequence', 9],
        ['chat-l1-repeat', 10],
        ['chat-l1-branch', 14],
        ['chat-l2-omikuji', 11],
        ['chat-l2-timer', 8],
        ['chat-l2-janken', 13],
        ['chat-l3-local-message', 13],
        ['chat-l3-mesh-signal', 10],
        ['chat-l3-mesh-variable', 15],
        ['chat-l4-send-once', 11],
        ['chat-l4-send-repeat', 8],
        ['chat-l4-both-ways', 9],
        ['chat-l4-group', 14],
        ['chat-l4-dm', 15],
        ['chat-l5-read-receipt', 13],
        ['chat-l5-ng-word', 14],
        ['chat-l5-auto-reply', 13],
        ['chat-l5-password', 13],
        ['chat-l5-stamp', 11],
    ];

    test('every challenge of the course is listed (the read-and-build one has its 3 fixed pages)', () => {
        expect(
            findCourse('chat-wo-tsukurou').lessons.flatMap((l) =>
                l.challenges.filter((c) => !isReadDiagram(c)).map((c) => c.id),
            ),
        ).toEqual(PAGES.map(([id]) => id));
    });

    test.each(PAGES)('%s has %d pages', (id, count) => expect(steps(id)).toHaveLength(count));

    test.each(PAGES)('the last page of %s is to try it, and tells what is OK', (id) => {
        const { title, target, blocks } = steps(id).at(-1);
        expect(ja[title.id]).toMatch(/(ば|たら) OK。/);
        expect(jaHira[title.id]).toMatch(/(ば|たら) OK。/);
        expect(en[title.id]).toContain('it works.');
        expect([
            HINT_TARGETS.GREEN_FLAG,
            HINT_TARGETS.KEYBOARD,
            HINT_TARGETS.STAGE,
            HINT_TARGETS.PRACTICE_PARTNER,
        ]).toContain(target);
        expect(blocks).toBeNull();
    });

    // パレットに 1 種類しか無いブロックは、置いたあとに ▼ や文字を変えることを書く
    test.each([
        ['chat-l2-omikuji', 10, '「大吉」を「小吉」に書きかえよう'],
        ['chat-l2-janken', 5, '▼ が「手」になっていれば OK。ちがえば、▼ でえらぼう'],
        ['chat-l2-janken', 12, '「あいこ」を「勝負あり」に書きかえよう'],
        ['chat-l3-mesh-variable', 7, '▼ で「2」をえらぼう'],
        ['chat-l3-mesh-variable', 8, '「うれしい」を「ねむい」に書きかえよう'],
        ['chat-l5-auto-reply', 11, '▼ で、「シマラビのメッセージ」をえらぼう'],
        ['chat-l5-stamp', 10, '▼ で「shimacat-a」をえらぼう'],
    ])('%s page %d tells how to change the block taken from the palette', (id, page, text) =>
        expect(ja[steps(id)[page - 1].title.id]).toContain(text),
    );

    // パレットの変数・メッセージの名前は並び順で決まり、en では「my variable」「message1」が先に出る（ja は作った名前）
    test.each([
        ['chat-l1-sequence', 5, 'shimaraby_message'],
        ['chat-l1-repeat', 6, 'shimaraby_message'],
        ['chat-l1-branch', 9, 'shimaraby_message'],
        ['chat-l4-send-once', 7, 'shimaraby_message'],
        ['chat-l4-group', 7, 'name'],
        ['chat-l4-dm', 7, 'to'],
        ['chat-l3-local-message', 6, 'shimaraby_message'],
        ['chat-l3-mesh-signal', 7, 'wave'],
        ['chat-l3-mesh-variable', 6, 'shimaraby_mood'],
        ['chat-l3-mesh-variable', 8, 'shimaraby_mood'],
        ['chat-l5-auto-reply', 9, 'shimaraby_message'],
    ])('in English %s page %d tells to choose the name when the palette shows another', (id, page, name) =>
        expect(en[steps(id)[page - 1].title.id]).toMatch(
            new RegExp(`\\nIf it shows another (variable|message), choose "${name}" from its ▼\\.$`),
        ),
    );

    // ひらがなの表示では、はじめからある変数の名前が「my variable」で、作った変数より先に出る
    test.each([
        ['chat-l1-sequence', 5, 'シマラビのメッセージ'],
        ['chat-l1-repeat', 6, 'シマラビのメッセージ'],
        ['chat-l1-branch', 9, 'シマラビのメッセージ'],
        ['chat-l2-omikuji', 4, 'くじ'],
        ['chat-l3-local-message', 6, 'シマラビのメッセージ'],
        ['chat-l3-mesh-variable', 6, 'シマラビのきぶん'],
        ['chat-l3-mesh-variable', 8, 'シマラビのきぶん'],
        ['chat-l4-send-once', 7, 'シマラビのメッセージ'],
        ['chat-l4-group', 7, 'なまえ'],
        ['chat-l4-dm', 7, 'あてさき'],
        ['chat-l5-auto-reply', 9, 'シマラビのメッセージ'],
    ])('in ja-Hira %s page %d tells to choose the name when the palette shows another', (id, page, name) =>
        expect(jaHira[steps(id)[page - 1].title.id]).toMatch(
            new RegExp(`\\nちがう なまえが でていたら、▼ で「${name}」を えらぼう。$`),
        ),
    );

    // かたまりは左のはしが穴に近いときにつながる。つかんだ「と」を「答え」に重ねても入らないので、どこを重ねるかを書く。
    // つかむ所（左の「と」）も残す（ほかを持つと、中のブロックだけが外れる）
    test.each([
        [
            'ja',
            '左の「と」の字をつかんで',
            'かたまりの左のはしを、「メッセージを (答え) にする」の「答え」に重ねてはなそう。',
        ],
        [
            'ja-Hira',
            'ひだりの「と」の じを つかんで',
            'かたまりの ひだりの はしを、「メッセージを (こたえ) にする」の「こたえ」に かさねて はなそう。',
        ],
        [
            'en',
            'Hold the first word "join"',
            'Put its left edge on "answer" of "set message to (answer)" and let go.',
        ],
    ])(
        '4-4 page 12 tells to hold the left "join" and to put the left edge on "answer" (%s)',
        (locale, hold, edge) => {
            const lines = LOCALES[locale][steps('chat-l4-group')[11].title.id].split('\n');
            expect(lines).toHaveLength(3);
            expect(lines[0]).toContain(hold);
            expect(lines[1]).toBe(edge);
        },
    );

    // 「と」の入れ子は、ヒント（右の中に入れる）と答えのプログラム（左の中に入れる）で違うので、どちらで作っても合う書き方にする
    test.each([
        ['ja', '「：」の左に変数「なまえ」', '「なまえ」と「答え」のあいだに「：」'],
        ['ja-Hira', '「：」の ひだりに へんすう「なまえ」', '「なまえ」と「こたえ」の あいだに「：」'],
        ['en', 'the variable "name" is on the left of ": "', '": " is between "name" and "answer"'],
    ])('the debug tips of 4-4 fit the program made by the hints (%s)', (locale, name, colon) => {
        const [nameTip, colonTip] = findChallenge('chat-l4-group').challenge.debug.map((d) => LOCALES[locale][d.id]);
        expect(nameTip).toContain(name);
        expect(colonTip).toContain(colon);
    });

    // 最後のページで、グループの人にほかの人の画面を見てもらう。届いていなかったときに、次にすることを書く
    // （メッセージが変数より先に届いて、前の言葉を言うこともあるので、もう一度送るところまで書く）
    test.each([
        ['ja', 'グループでほかの人に届かないときは、', '同じグループ', 'もう一度送って'],
        ['ja-Hira', 'グループで ほかの ひとに とどかないときは、', 'おなじ グループ', 'もういちど おくって'],
        ['en', 'If it does not reach the others in a group, ', 'the same group', 'send again'],
    ])('4-4 tells a group what to do when it does not reach the others (%s)', (locale, start, group, again) => {
        const tip = LOCALES[locale][findChallenge('chat-l4-group').challenge.debug.at(-1).id];
        expect(tip.startsWith(start)).toBe(true);
        expect(tip).toContain(group);
        expect(tip).toContain(again);
    });

    // 同じことは「きょうからプログラマー」の「数えよう」でも起きる（変数のブロックを 2 種類置く）
    test.each([3, 5])('in ja-Hira blocks-l1-count page %d tells to choose the name too', (page) =>
        expect(jaHira[steps('blocks-l1-count')[page - 1].title.id]).toMatch(
            /\nちがうなまえがでていたら、▼ で「かいすう」をえらぼう。$/,
        ),
    );

    // スペースキーや旗で「できた！」が出ると、パネルが隠れる。パネルで試すページは、その前に置く
    test.each([
        [
            'chat-l3-mesh-signal',
            HINT_TARGETS.KEYBOARD,
            { ja: '「てをふる」', 'ja-Hira': '「てをふる」', en: '"wave"' },
        ],
        [
            'chat-l4-group',
            HINT_TARGETS.GREEN_FLAG,
            { ja: '「ミミとして送る」', 'ja-Hira': '「ミミとして おくる」', en: '"Send as Mimi"' },
        ],
    ])('%s tries the panel on the page before the last one', (id, lastTarget, button) => {
        const [panel, last] = steps(id).slice(-2);
        expect([panel.target, last.target]).toEqual([HINT_TARGETS.PRACTICE_PARTNER, lastTarget]);
        Object.entries({ ja: 'パネル', 'ja-Hira': 'パネル', en: 'panel' }).forEach(([locale, word]) => {
            const alone = LOCALES[locale][panel.title.id].split('\n')[1];
            expect(alone).toMatch(/^(ひとり|On your own): /);
            expect(alone).toContain(word);
            expect(alone).toContain(button[locale]);
            expect(LOCALES[locale][last.title.id]).not.toContain(word);
        });
    });

    // 「できた！」には、シマネコを押すこと（読んだことを知らせる）も要る
    test('5-1 has a page to click Shimacat before trying "Read"', () => {
        expect(
            steps('chat-l5-read-receipt')
                .map(({ target }) => target)
                .slice(-3),
        ).toEqual([HINT_TARGETS.PRACTICE_PARTNER, HINT_TARGETS.STAGE, HINT_TARGETS.PRACTICE_PARTNER]);
        expect(ja[steps('chat-l5-read-receipt')[11].title.id]).toMatch(/^シマネコを押して、/);
    });

    // 目印の「ねむい」は 2 のキーの気分。「状態」には今の値だけが出るので、前のページで 2 のキーを後に押す（#5733）
    test.each([
        [
            'ja',
            '1 のキー、2 のキーの順',
            ['「シマネコに届いた」', '「状態」の「シマラビのきぶん」'],
            '「ねむい」',
            /(ば|なら) OK。$/,
        ],
        [
            'ja-Hira',
            '1 の キー、2 の キーの じゅん',
            ['「シマネコに とどいた」', '「じょうたい」の「シマラビのきぶん」'],
            '「ねむい」',
            /(ば|なら) OK。$/,
        ],
        [
            'en',
            'the 1 key, then the 2 key',
            ['"Reached Shimacat"', '"shimaraby_mood" in "Status"'],
            '"sleepy"',
            /it works\.$/,
        ],
    ])('3-3 page 14 tells what is OK on your own and in a pair (%s)', (locale, order, places, value, ok) => {
        const text = (page) => LOCALES[locale][steps('chat-l3-mesh-variable')[page - 1].title.id];
        expect(text(13)).toContain(order);
        const lines = text(14).split('\n').slice(1);
        expect(lines).toHaveLength(2);
        lines.forEach((line, i) => {
            expect(line).toContain(places[i]);
            expect(line).toContain(value);
            expect(line).toMatch(ok);
        });
    });

    // ▼ のあるブロックは 3 ページ先（12 ページ目）で置くので、「つぎのブロック」では分からない（#5733）
    test.each([
        ['ja', '「センサーの値」の ▼', 'つぎのブロック'],
        ['ja-Hira', '「センサーのあたい」の ▼', 'つぎの ブロック'],
        ['en', 'the ▼ of "sensor value"', 'next block'],
    ])('3-3 page 9 names the block that is placed later (%s)', (locale, name, vague) => {
        const text = LOCALES[locale][steps('chat-l3-mesh-variable')[8].title.id];
        expect(text).toContain(name);
        expect(text).not.toContain(vague);
    });

    // 相手はもう 1 つの役で、名前を入れかえたプログラムを作る。相手の画面のスプライトは、自分の画面の同じ役目のスプライトと
    // 名前が逆になる（例: 自分の画面でスタンプを送るのはシマラビ、相手の画面ではシマネコ）
    test.each([
        ['chat-l5-read-receipt', 12, 'シマネコ', 'Shimacat'],
        ['chat-l5-read-receipt', 13, 'シマラビ', 'Shimaraby'],
        ['chat-l5-ng-word', 14, 'シマラビ', 'Shimaraby'],
        ['chat-l5-password', 13, 'シマラビ', 'Shimaraby'],
        ['chat-l5-stamp', 11, 'シマネコ', 'Shimacat'],
    ])('%s page %d names the sprite of the screen of the pair', (id, page, name, enName) => {
        const key = steps(id)[page - 1].title.id;
        const pairLine = (messages) => messages[key].split('\n').at(-1);
        expect(pairLine(ja)).toMatch(new RegExp(`^ペア: 相手の画面(で、|の)${name}[がを]`));
        expect(pairLine(jaHira)).toMatch(new RegExp(`^ペア: あいての がめん(で、|の )${name}[がを]`));
        expect(pairLine(en)).toMatch(new RegExp(`^In a pair: .*\\b${enName} on your partner's screen`));
    });

    // 21 のままの人は 2 人のどちらでもよいので、スプライトの名前では書かない
    test('5-3 tells where the reply of the pair appears without the name of a sprite', () => {
        const key = steps('chat-l5-auto-reply')[12].title.id;
        const pairLine = (messages) => messages[key].split('\n').at(-1);
        expect(pairLine(ja)).not.toMatch(/シマラビ|シマネコ/);
        expect(pairLine(jaHira)).not.toMatch(/シマラビ|シマネコ/);
        expect(pairLine(en)).not.toMatch(/Shimaraby|Shimacat/);
    });

    test('in the role of Shimacat the pages are as many, with the names swapped', () => {
        const intl = createIntl({ locale: 'ja', messages: ja });
        PAGES.filter(([id]) => findChallenge(id).challenge.roles).forEach(([id, count]) => {
            const swapped = challengeForRole(findChallenge(id).challenge, 'shimacat').steps;
            expect(swapped).toHaveLength(count);
            swapped.forEach((step, i) => {
                const original = ja[steps(id)[i].title.id];
                const text = formatRoleMessage(intl, step.title);
                expect(text).toBe(step.kind === ROLE_STEP_KIND ? original : swapRoleText(original));
            });
        });
    });
});

describe('chat course: deciding the roles on a page of its own', () => {
    const challenge = (id) => findChallenge(id).challenge;
    // 役のあるチャレンジと、「役を決めよう」のページの番号（つなぐページのすぐ次）
    const ROLE_PAGES = [
        ['chat-l3-mesh-variable', 3],
        ['chat-l4-send-once', 3],
        ['chat-l4-send-repeat', 3],
        ['chat-l4-both-ways', 3],
        ['chat-l5-read-receipt', 3],
        ['chat-l5-ng-word', 3],
        ['chat-l5-auto-reply', 3],
        ['chat-l5-password', 3],
        ['chat-l5-stamp', 3],
    ];

    test('every challenge with roles is listed', () => {
        expect(
            allChallenges()
                .filter((c) => c.roles)
                .map((c) => c.id)
                .sort(),
        ).toEqual(ROLE_PAGES.map(([id]) => id).sort());
    });

    test.each(ROLE_PAGES)('%s has the shared role page on page %d, right after connecting', (id, number) => {
        const steps = challenge(id).steps;
        const step = steps[number - 1];
        expect(step.kind).toBe(ROLE_STEP_KIND);
        expect(step.title.id).toBe('gui.lessons.chat.role');
        // 吹き出しのしっぽは課題バーの役のボタンを指す
        expect(step.target).toBe(HINT_TARGETS.ROLE_PICKER);
        expect(step.blocks || null).toBeNull();
        // すぐ前のページがつなぎ方（練習相手のパネルを指す・クラスの中の文がある）
        expect(steps[number - 2].target).toBe(HINT_TARGETS.PRACTICE_PARTNER);
        expect(steps[number - 2].classroomTitle).toBeTruthy();
        expect(steps.filter((s) => s.kind === ROLE_STEP_KIND)).toHaveLength(1);
    });

    test('challenges without roles have no role page', () => {
        allChallenges()
            .filter((c) => !c.roles)
            .forEach((c) =>
                expect({ id: c.id, role: c.steps.some((s) => s.kind === ROLE_STEP_KIND) }).toEqual({
                    id: c.id,
                    role: false,
                }),
            );
    });

    test.each(Object.keys(LOCALES))('the role page tells the buttons, and what to do alone (%s)', (locale) => {
        const words = {
            ja: ['課題バー', '「シマラビの役」', '「シマネコの役」', 'ひとり: '],
            'ja-Hira': ['かだいバー', '「シマラビの やく」', '「シマネコの やく」', 'ひとり: '],
            en: ['task bar', '"Shimaraby"', '"Shimacat"', 'On your own'],
        }[locale];
        const text = LOCALES[locale]['gui.lessons.chat.role'];
        words.forEach((word) => expect(text).toContain(word));
        // シマネコの役でも名前を入れかえない（ボタンの名前・ひとりのときの既定の役）
        expect(LOCALES[locale]['gui.lessons.chat.role.asShimacat']).toBe(text);
        expect(text.length).toBeLessThanOrEqual({ ja: 90, 'ja-Hira': 120, en: 200 }[locale]);
    });

    test.each(Object.keys(LOCALES))(
        'the connect pages and the 4-1 task no longer talk about the roles (%s)',
        (locale) => {
            const role = { ja: '役', 'ja-Hira': 'やく', en: 'role' }[locale];
            ['pair', 'pair.inClass', 'group', 'group.inClass'].forEach((kind) =>
                expect(LOCALES[locale][`gui.lessons.chat.connect.${kind}`]).not.toContain(role),
            );
            expect(LOCALES[locale][challenge('chat-l4-send-once').task.id]).not.toContain(role);
        },
    );
});

describe('chat course: hints that make a new message and get ready to receive', () => {
    // ▼ とメニューの項目の名前を、1 つの強調の中に入れる
    const NEW_MESSAGE = {
        ja: /\*\*▼ の「新しいメッセージ」(で)?\*\*/,
        'ja-Hira': /\*\*▼ の「あたらしいメッセージ」(で)?\*\*/,
        en: /\*\*(with )?"New message" in (its|the) ▼\*\*/,
    };
    const RAW_NEW_MESSAGE = {
        ja: '「新しいメッセージ」',
        'ja-Hira': '「あたらしいメッセージ」',
        en: '"New message"',
    };
    const chatHintIds = () =>
        findCourse('chat-wo-tsukurou').lessons.flatMap((lesson) =>
            lesson.challenges.flatMap((c) => c.steps.flatMap((s) => [s.title, s.classroomTitle]).filter(Boolean)),
        );

    test.each(Object.keys(LOCALES))('every hint that makes a new message emphasizes the ▼ menu (%s)', (locale) => {
        const ids = chatHintIds().map(({ id }) => id);
        const making = ids.filter((id) => LOCALES[locale][id].includes(RAW_NEW_MESSAGE[locale]));
        expect(making.length).toBe(8);
        making.forEach((id) =>
            expect({ id, text: LOCALES[locale][id] }).toEqual({
                id,
                text: expect.stringMatching(NEW_MESSAGE[locale]),
            }),
        );
    });

    test.each(Object.keys(LOCALES))(
        'the pages that only make the partner send say they are a preparation (%s)',
        (locale) => {
            const ready = { ja: '準備をしよう', 'ja-Hira': 'じゅんびを しよう', en: 'Get ready' }[locale];
            const step = findChallenge('chat-l4-both-ways').challenge.steps[6];
            expect(step.target).toBe(HINT_TARGETS.PRACTICE_PARTNER);
            expect(LOCALES[locale][step.title.id].startsWith(ready)).toBe(true);
            expect(LOCALES.ja[step.title.id]).toContain('▼ に「シマネコのメッセージ」が出るよ。');
        },
    );
});

describe('the emphasis marks (**) in the hints', () => {
    test.each(Object.keys(LOCALES))('are in pairs and are the same in number across locales (%s)', (locale) => {
        allChallenges().forEach((c) => {
            [...c.steps.flatMap((s) => [s.title, s.classroomTitle]), ...c.debug].filter(Boolean).forEach(({ id }) => {
                const text = LOCALES[locale][id];
                const marks = (text.match(/\*\*/g) || []).length;
                expect({ id, even: marks % 2 }).toEqual({ id, even: 0 });
                expect({ id, marks }).toEqual({ id, marks: (LOCALES.ja[id].match(/\*\*/g) || []).length });
            });
        });
    });

    test('the chat hints that make you select the other sprite are emphasized', () => {
        expect(ja['gui.lessons.challenge.chat-l3-local-message.step3']).toMatch(
            /^右下で\*\*シマラビをえらびなおそう\*\*。/,
        );
        expect(ja['gui.lessons.challenge.chat-l3-local-message.step10']).toMatch(
            /^右下で\*\*シマネコをえらぼう\*\*。/,
        );
    });

    test('the activity diagram hints describe the shapes, not pentagons or boxes', () => {
        Object.keys(LOCALES).forEach((locale) =>
            Object.entries(LOCALES[locale])
                // 正多角形のコース（#1635）と、その Ruby 版の R2（#3048）は算数の図形として正五角形を言う（アクティビティ図のヒントではない）
                .filter(([id]) => id.startsWith('gui.lessons.challenge.') && !/\.(polygon|ruby2)-/.test(id))
                .forEach(([id, text]) =>
                    expect({ id, text }).toEqual({
                        id,
                        text: expect.not.stringMatching(
                            /五角形|へこんだ箱|ごかくけい|へこんだ はこ|pentagon|notched box/,
                        ),
                    }),
                ),
        );
    });
});

describe('chat course lesson 4 "チャットを作ろう" (#1644)', () => {
    const CHAT_L4 = ['chat-l4-send-once', 'chat-l4-send-repeat', 'chat-l4-both-ways', 'chat-l4-group', 'chat-l4-dm'];
    const challenge = (id) => findChallenge(id).challenge;

    test('the lesson 4 has the 5 challenges in order', () => {
        const lesson = findLesson('chat-l4');
        expect(findCourse('chat-wo-tsukurou').lessons[3]).toBe(lesson);
        expect(ja[lesson.name.id]).toBe('チャットを作ろう');
        expect(jaHira[lesson.name.id]).toBe('チャットを つくろう');
        expect(en[lesson.name.id]).toBe('Make a Chat');
        expect(lesson.allowDnclMode).toBe(false);
        expect(lesson.challenges.map((c) => `${c.number} ${c.id}`)).toEqual(CHAT_L4.map((id, i) => `${i + 1} ${id}`));
    });

    test('every stage starts from the answer of the stage before, with both sprites and the mesh', () => {
        const ids = CHAT_L4.map(challenge);
        ids.forEach((c) => {
            expect({ id: c.id, sprites: c.setup.sprites, extensions: c.setup.extensions }).toEqual({
                id: c.id,
                sprites: ['Shimaraby', 'Shimacat'],
                extensions: ['meshV2'],
            });
            expect({ id: c.id, diagram: c.activityDiagram }).toEqual({ id: c.id, diagram: true });
            expect({ id: c.id, errors: validateQuiz(c.quiz) }).toEqual({ id: c.id, errors: [] });
            expect({ id: c.id, errors: validateGoal(c.goal) }).toEqual({ id: c.id, errors: [] });
            expect(isReadDiagram(c)).toBe(false);
            expect(c.partner).not.toBeNull();
        });
        const [once, repeat, both, group, dm] = ids;
        expect(once.setup.code).toBeUndefined();
        // 4-2・4-3 は前の段の答え（シマラビ）、4-5 は 4-4 の答え（シマラビとシマネコ）
        expect(repeat.setup.code).toBe(once.code);
        expect(both.setup.code).toBe(repeat.code);
        expect(dm.setup.code).toBe(group.code);
        expect(dm.setup.spriteCodes).toEqual(group.spriteCodes);
        // 4-4 は 4-3 を「みんなで 1 つ」の変数・メッセージに置きかえた形（シマネコはみんなの発言を言う）
        ['ja', 'ja-Hira', 'en'].forEach((locale) => {
            const name = locale === 'en' ? 'message' : 'メッセージ';
            const start = localizeCode(group.setup.code, locale);
            expect(start).toContain(`$${name} = answer`);
            expect(start).toContain(`broadcast("${name}")`);
            expect(localizeCode(group.setup.spriteCodes[0].code, locale)).toBe(
                `when_receive("${name}") do\n  say(mesh.sensor_value("${name}"))\nend\n`,
            );
        });
        expect(CHAT_L4.map((id) => challenge(id).spriteCodes.map((s) => s.sprite))).toEqual([
            [],
            [],
            ['Shimacat'],
            ['Shimacat'],
            ['Shimacat'],
        ]);
        // クイズの正解は教科書の用語
        expect(CHAT_L4.map((id) => ja[challenge(id).quiz.choices[challenge(id).quiz.answer].id])).toEqual([
            'パケット',
            'サーバ',
            '「(変数) を言う」を「(〜のセンサーの値) を言う」に変えた',
            '人が増えるたびに、変数と受け取るプログラムを足すことになる',
            '機密性',
        ]);
    });

    test('the palettes are the spec', () => {
        const send = {
            event: ['event_whenflagclicked', 'event_broadcast'],
            sensing: ['sensing_askandwait', 'sensing_answer'],
            data: ['data_setvariableto', 'data_variable'],
        };
        expect(allowedOpcodes(challenge('chat-l4-send-once'))).toEqual(send);
        expect(allowedOpcodes(challenge('chat-l4-send-repeat'))).toEqual({ ...send, control: ['control_forever'] });
        expect(allowedOpcodes(challenge('chat-l4-both-ways'))).toEqual({
            ...send,
            event: ['event_whenflagclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
            control: ['control_forever'],
            looks: ['looks_say'],
            meshV2: ['meshV2_getSensorValue'],
        });
        expect(allowedOpcodes(challenge('chat-l4-group')).operators).toEqual(['operator_join']);
        expect(allowedOpcodes(challenge('chat-l4-dm'))).toEqual({
            event: ['event_whenflagclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
            control: ['control_forever', 'control_if'],
            sensing: ['sensing_askandwait', 'sensing_answer'],
            data: ['data_setvariableto', 'data_variable'],
            operators: ['operator_join', 'operator_equals'],
            looks: ['looks_say'],
            meshV2: ['meshV2_getSensorValue'],
        });
    });

    test('the practice partners: 4-1〜4-3 talk with Shimacat, 4-4 sends as two people, 4-5 sends DMs', () => {
        const pair = normalizePartner(challenge('chat-l4-send-once').partner, 'ja');
        expect(pair.buttons.map((b) => [b.label, b.set, b.broadcast])).toEqual([
            ['こんにちは', [{ name: 'シマネコのメッセージ', value: 'こんにちは' }], 'シマネコのメッセージ'],
            ['元気？', [{ name: 'シマネコのメッセージ', value: '元気？' }], 'シマネコのメッセージ'],
        ]);
        expect(pair.replies.map((r) => [r.onBroadcast, r.set, r.broadcast])).toEqual([
            ['シマラビのメッセージ', [{ name: 'シマネコのメッセージ', value: 'とどいたよ' }], 'シマネコのメッセージ'],
        ]);
        ['chat-l4-send-repeat', 'chat-l4-both-ways'].forEach((id) =>
            expect(normalizePartner(challenge(id).partner, 'ja')).toEqual(pair),
        );
        const group = normalizePartner(challenge('chat-l4-group').partner, 'ja');
        expect(group.buttons.map((b) => [b.label, b.set, b.broadcast])).toEqual([
            ['シマネコとして送る', [{ name: 'メッセージ', value: 'シマネコ：こんにちは' }], 'メッセージ'],
            ['ミミとして送る', [{ name: 'メッセージ', value: 'ミミ：よろしくね' }], 'メッセージ'],
        ]);
        const dm = normalizePartner(challenge('chat-l4-dm').partner, 'ja');
        expect(dm.buttons.map((b) => [b.label, b.set, b.broadcast])).toEqual([
            [
                'あなたに DM',
                [
                    // あて先は押したときの生徒の名前。まだ入れていなければ送らない（教員レビュー）
                    { name: 'あてさき', fromVariable: 'なまえ', orVariables: ['名前', 'name'], required: true },
                    { name: 'メッセージ', value: 'シマネコ：ないしょだよ' },
                ],
                'メッセージ',
            ],
            [
                'ミミに DM',
                [
                    { name: 'あてさき', value: 'ミミ' },
                    { name: 'メッセージ', value: 'シマネコ：ミミにだけ' },
                ],
                'メッセージ',
            ],
        ]);
    });

    test('the names that reach the other side over the mesh are the same in ja and ja-Hira', () => {
        CHAT_L4.forEach((id) => {
            const c = challenge(id);
            const names = (code) =>
                [...code.matchAll(/(?:\$|broadcast\("|when_receive\("|sensor_value\(")([^\s"=)]+)/g)].map(
                    (m) => m[1],
                );
            expect(names(localizeCode(c.code, 'ja'))).toEqual(names(localizeCode(c.code, 'ja-Hira')));
            c.spriteCodes.forEach((s) =>
                expect(names(localizeCode(s.code, 'ja'))).toEqual(names(localizeCode(s.code, 'ja-Hira'))),
            );
            const partnerNamesOf = (locale) => {
                const p = normalizePartner(c.partner, locale);
                return [...p.buttons, ...p.replies].map((a) => [
                    a.broadcast,
                    a.onBroadcast,
                    a.set.map((x) => x.name),
                ]);
            };
            expect(partnerNamesOf('ja')).toEqual(partnerNamesOf('ja-Hira'));
        });
    });

    test('the ja-Hira strings and code of lesson 4 have no kanji', () => {
        Object.keys(jaHira)
            .filter((id) => /^gui\.lessons\.(lesson\.chat-l4|challenge\.chat-l4-)/.test(id))
            .forEach((id) =>
                expect({ id, text: jaHira[id] }).not.toEqual({ id, text: expect.stringMatching(/\p{Script=Han}/u) }),
            );
        CHAT_L4.forEach((id) => {
            const c = challenge(id);
            expect(localizeCode(c.code, 'ja-Hira')).not.toMatch(/\p{Script=Han}/u);
            c.spriteCodes.forEach((s) => expect(localizeCode(s.code, 'ja-Hira')).not.toMatch(/\p{Script=Han}/u));
            c.steps.forEach((step) =>
                expect(localizeCode(step.blocks, 'ja-Hira') || '').not.toMatch(/\p{Script=Han}/u),
            );
            expect(JSON.stringify(normalizePartner(c.partner, 'ja-Hira'))).not.toMatch(/\p{Script=Han}/u);
        });
    });

    test.each(['ja', 'ja-Hira', 'en'])('the code (%s) uses the names the task of that locale writes', (locale) => {
        const names = {
            ja: {
                mine: 'シマラビのメッセージ',
                theirs: 'シマネコのメッセージ',
                group: 'メッセージ',
                name: 'なまえ',
                to: 'あてさき',
            },
            'ja-Hira': {
                mine: 'シマラビのメッセージ',
                theirs: 'シマネコのメッセージ',
                group: 'メッセージ',
                name: 'なまえ',
                to: 'あてさき',
            },
            en: { mine: 'shimaraby_message', theirs: 'shimacat_message', group: 'message', name: 'name', to: 'to' },
        }[locale];
        const messages = LOCALES[locale];
        const code = (id) => localizeCode(challenge(id).code, locale);
        expect(code('chat-l4-send-once')).toContain(`broadcast("${names.mine}")`);
        expect(messages[challenge('chat-l4-send-once').task.id]).toContain(names.mine);
        expect(localizeCode(challenge('chat-l4-both-ways').spriteCodes[0].code, locale)).toContain(
            `mesh.sensor_value("${names.theirs}")`,
        );
        expect(messages[challenge('chat-l4-both-ways').task.id]).toContain(names.theirs);
        expect(code('chat-l4-group')).toContain(`$${names.group} = $${names.name} + `);
        expect(messages[challenge('chat-l4-group').task.id]).toContain(names.name);
        expect(code('chat-l4-dm')).toContain(`$${names.to} = answer`);
        expect(localizeCode(challenge('chat-l4-dm').spriteCodes[0].code, locale)).toContain(
            `if mesh.sensor_value("${names.to}") == $${names.name}`,
        );
        expect(messages[challenge('chat-l4-dm').task.id]).toContain(names.to);
    });
});

describe('chat course lesson 5 "チャットを改良しよう" (#1645)', () => {
    const CHAT_L5 = [
        'chat-l5-read-receipt',
        'chat-l5-ng-word',
        'chat-l5-auto-reply',
        'chat-l5-password',
        'chat-l5-stamp',
    ];
    const challenge = (id) => findChallenge(id).challenge;

    test('the lesson 5 has the 5 themes in order, and one theme is enough for its ✓', () => {
        const lesson = findLesson('chat-l5');
        expect(findCourse('chat-wo-tsukurou').lessons[4]).toBe(lesson);
        expect(ja[lesson.name.id]).toBe('チャットを改良しよう');
        expect(jaHira[lesson.name.id]).toBe('チャットを かいりょう しよう');
        expect(en[lesson.name.id]).toBe('Improve the Chat');
        expect(lesson.allowDnclMode).toBe(false);
        expect(lesson.checkCount).toBe(1);
        expect(lesson.challenges.map((c) => `${c.number} ${c.id}`)).toEqual(CHAT_L5.map((id, i) => `${i + 1} ${id}`));
        // ほかのレッスンは全部できたら ✓
        findCourse('chat-wo-tsukurou')
            .lessons.slice(0, 4)
            .forEach((l) =>
                expect({ id: l.id, required: l.checkCount }).toEqual({ id: l.id, required: l.challenges.length }),
            );
    });

    test('every theme starts from the answer of 4-3 (the chat of two), with both sprites and the mesh', () => {
        const both = challenge('chat-l4-both-ways');
        CHAT_L5.map(challenge).forEach((c) => {
            expect({ id: c.id, sprites: c.setup.sprites, extensions: c.setup.extensions }).toEqual({
                id: c.id,
                sprites: ['Shimaraby', 'Shimacat'],
                extensions: ['meshV2'],
            });
            expect({ id: c.id, code: c.setup.code, spriteCodes: c.setup.spriteCodes }).toEqual({
                id: c.id,
                code: both.code,
                spriteCodes: both.spriteCodes,
            });
            expect({ id: c.id, diagram: c.activityDiagram }).toEqual({ id: c.id, diagram: true });
            expect({ id: c.id, errors: validateQuiz(c.quiz) }).toEqual({ id: c.id, errors: [] });
            expect({ id: c.id, errors: validateGoal(c.goal) }).toEqual({ id: c.id, errors: [] });
            expect(isReadDiagram(c)).toBe(false);
            expect(c.partner).not.toBeNull();
            // どのテーマも、課題の全文の最後に「さらに工夫するなら」（判定しない）
            ['ja', 'ja-Hira', 'en'].forEach((locale) =>
                expect(LOCALES[locale][c.task.id]).toMatch(
                    /\n(さらに工夫するなら|さらに くふう するなら|To go further): [^\n]+$/,
                ),
            );
        });
        // 5-2 だけ、ステージにリスト「NGワード」を用意するプログラムを入れて始める
        expect(CHAT_L5.filter((id) => challenge(id).setup.stageCode)).toEqual(['chat-l5-ng-word']);
        expect(localizeCode(challenge('chat-l5-ng-word').setup.stageCode, 'ja')).toBe(
            'when_flag_clicked do\n  $NGワード.clear\n  $NGワード.push("ばか")\n  $NGワード.push("きらい")\nend\n',
        );
        // 答えは 4-3 の答えに足した形（シマラビの送る側はどのテーマにも入っている）
        CHAT_L5.forEach((id) =>
            ['ja', 'ja-Hira', 'en'].forEach((locale) =>
                expect(localizeCode(challenge(id).code, locale)).toContain(
                    locale === 'en' ? 'broadcast("shimaraby_message")' : 'broadcast("シマラビのメッセージ")',
                ),
            ),
        );
        // クイズの正解は教科書の用語
        expect(CHAT_L5.map((id) => ja[challenge(id).quiz.choices[challenge(id).quiz.answer].id])).toEqual([
            '双方向性',
            'フィルタリング',
            '一度も返信しない',
            '認証システム',
            '静止画',
        ]);
    });

    test('the sound and costumes of the answers are the real ones of the library Shimacat', () => {
        const spritesJson = require('../../../../src/lib/libraries/sprites.json');
        const shimacat = spritesJson.find((sprite) => sprite.name === 'Shimacat');
        ['ja', 'ja-Hira', 'en'].forEach((locale) => {
            const read = localizeCode(challenge('chat-l5-read-receipt').spriteCodes[0].code, locale);
            expect(read).toContain('play("Meow")');
            expect(shimacat.sounds.map((sound) => sound.name)).toContain('Meow');
            const stamp = localizeCode(challenge('chat-l5-stamp').spriteCodes[0].code, locale);
            ['shimacat-a', 'shimacat-b'].forEach((name) => {
                expect(stamp).toContain(`switch_costume("${name}")`);
                expect(shimacat.costumes.map((costume) => costume.name)).toContain(name);
            });
        });
    });

    test('the practice partners: 5-1 talks and reads, 5-3 has no automatic reply, 5-5 sends stamps and replies', () => {
        const pair = normalizePartner(challenge('chat-l4-both-ways').partner, 'ja');
        ['chat-l5-ng-word', 'chat-l5-password'].forEach((id) =>
            expect(normalizePartner(challenge(id).partner, 'ja')).toEqual(pair),
        );
        const read = normalizePartner(challenge('chat-l5-read-receipt').partner, 'ja');
        expect(read.buttons.map((b) => [b.label, b.set, b.broadcast])).toEqual([
            ['発言する', [{ name: 'シマネコのメッセージ', value: '明日の持ち物は？' }], 'シマネコのメッセージ'],
            ['既読にする', [], 'シマネコがよんだ'],
        ]);
        expect(read.replies).toEqual(pair.replies);
        // 自動返信どうしが行き来し続けないように、練習相手は自動の返事をしない
        const auto = normalizePartner(challenge('chat-l5-auto-reply').partner, 'ja');
        expect(auto.buttons).toEqual(pair.buttons);
        expect(auto.replies).toEqual([]);
        const stamp = normalizePartner(challenge('chat-l5-stamp').partner, 'ja');
        expect(stamp.buttons.map((b) => [b.label, b.broadcast])).toEqual([['スタンプを送る', 'シマネコのスタンプ']]);
        // 「とどいたよ」の返事も残す（最初から入っている、相手のメッセージを言うプログラムが動くように）
        expect(stamp.replies.map((r) => [r.onBroadcast, r.broadcast])).toEqual([
            ['シマラビのメッセージ', 'シマネコのメッセージ'],
            ['シマラビのスタンプ', 'シマネコのスタンプ'],
        ]);
        expect(stamp.replies[0]).toEqual(pair.replies[0]);
    });

    test('the names that reach the other side over the mesh are the same in ja and ja-Hira', () => {
        CHAT_L5.forEach((id) => {
            const c = challenge(id);
            const names = (code) =>
                [...code.matchAll(/(?:\$|broadcast\("|when_receive\("|sensor_value\(")([^\s"=)]+)/g)].map(
                    (m) => m[1],
                );
            expect(names(localizeCode(c.code, 'ja'))).toEqual(names(localizeCode(c.code, 'ja-Hira')));
            c.spriteCodes.forEach((s) =>
                expect(names(localizeCode(s.code, 'ja'))).toEqual(names(localizeCode(s.code, 'ja-Hira'))),
            );
            const partnerNamesOf = (locale) => {
                const p = normalizePartner(c.partner, locale);
                return [...p.buttons, ...p.replies].map((a) => [
                    a.broadcast,
                    a.onBroadcast,
                    a.set.map((x) => x.name),
                ]);
            };
            expect(partnerNamesOf('ja')).toEqual(partnerNamesOf('ja-Hira'));
        });
    });

    test('the ja-Hira strings and code of lesson 5 have no kanji', () => {
        Object.keys(jaHira)
            .filter((id) => /^gui\.lessons\.(lesson\.chat-l5|challenge\.chat-l5-)/.test(id))
            .forEach((id) =>
                expect({ id, text: jaHira[id] }).not.toEqual({ id, text: expect.stringMatching(/\p{Script=Han}/u) }),
            );
        CHAT_L5.forEach((id) => {
            const c = challenge(id);
            expect(localizeCode(c.code, 'ja-Hira')).not.toMatch(/\p{Script=Han}/u);
            c.spriteCodes.forEach((s) => expect(localizeCode(s.code, 'ja-Hira')).not.toMatch(/\p{Script=Han}/u));
            expect(localizeCode(c.setup.stageCode, 'ja-Hira') || '').not.toMatch(/\p{Script=Han}/u);
            c.steps.forEach((step) =>
                expect(localizeCode(step.blocks, 'ja-Hira') || '').not.toMatch(/\p{Script=Han}/u),
            );
            expect(JSON.stringify(normalizePartner(c.partner, 'ja-Hira'))).not.toMatch(/\p{Script=Han}/u);
        });
    });

    test('the hint pages that point at the practice partner panel target it', () => {
        // パネルを押すページは practice-partner を指す（ヒントの吹き出しがパネルにかからないように）
        CHAT_L5.forEach((id) => {
            const c = challenge(id);
            c.steps.forEach((step, i) => {
                const text = ja[step.title.id];
                if (/練習相手のパネル/.test(text) && step.target !== HINT_TARGETS.GREEN_FLAG) {
                    expect({ id, step: i + 1, target: step.target }).toEqual({
                        id,
                        step: i + 1,
                        target: HINT_TARGETS.PRACTICE_PARTNER,
                    });
                }
            });
        });
    });

    test.each(['ja', 'ja-Hira', 'en'])('the code (%s) uses the names the task of that locale writes', (locale) => {
        const names = {
            ja: { read: 'シマラビがよんだ', list: 'NGワード', password: 'もみじ', stamp: 'シマラビのスタンプ' },
            'ja-Hira': {
                read: 'シマラビがよんだ',
                list: 'NGワード',
                password: 'もみじ',
                stamp: 'シマラビのスタンプ',
            },
            en: { read: 'shimaraby_read', list: 'ng_words', password: 'maple', stamp: 'shimaraby_stamp' },
        }[locale];
        const messages = LOCALES[locale];
        const code = (id) => localizeCode(challenge(id).code, locale);
        expect(localizeCode(challenge('chat-l5-read-receipt').spriteCodes[0].code, locale)).toContain(
            `broadcast("${names.read}")`,
        );
        expect(messages[challenge('chat-l5-read-receipt').task.id]).toContain(names.read);
        expect(code('chat-l5-ng-word')).toContain(`$${names.list}.include?(answer)`);
        expect(messages[challenge('chat-l5-ng-word').task.id]).toContain(names.list);
        expect(code('chat-l5-auto-reply')).toContain('if Time.now.hour > 21');
        expect(messages[challenge('chat-l5-auto-reply').task.id]).toContain('21');
        expect(code('chat-l5-password')).toContain(`if answer == "${names.password}"`);
        expect(messages[challenge('chat-l5-password').task.id]).toContain(names.password);
        expect(code('chat-l5-stamp')).toContain(`broadcast("${names.stamp}")`);
        expect(messages[challenge('chat-l5-stamp').task.id]).toContain(names.stamp);
    });
});

// ヒントの形（コース「チャットをつくろう」全体）: 1 ページ目は図のページで、図はこのページだけに出す
// （lesson-hint.jsx は index 0 だけに図を描く）。手順は 2 ページ目から。
// つまずき・課題の文に色の言葉を書かない。ヒントの文は「書き方の決まり」（docs/lessons/design.md）で、ブロックを色・なかま・
// 名前で書き、図のページは「図を見よう。」と図の見どころを書く
// 「緑の旗」は画面の部分の名前（Scratch Wiki の名前・#2142）で、ブロックの色ではないので数えない
const PART_NAMES_WITH_COLOR = /緑の旗|みどりのはた|\bGreen Flag\b/g;
describe('chat course hints: the diagram page first, and where color words are not used', () => {
    const chatChallenges = () => findCourse('chat-wo-tsukurou').lessons.flatMap((l) => l.challenges);
    const FIRST = { ja: '図を見よう。', 'ja-Hira': 'ずを みよう。', en: 'Look at the diagram.' };
    // ブロックのなかまの色（ja / ja-Hira / en）
    const COLOR_WORDS =
        /黄色|オレンジ|紫|水色|緑|ピンク|青|きいろ|むらさき|みずいろ|みどり|あおい|\b(yellow|orange|purple|light blue|green|pink|blue)\b/i;

    test('every challenge shows the diagram and its first hint page is the diagram page', () => {
        chatChallenges()
            .filter((c) => !isReadDiagram(c))
            .forEach((c) => {
                expect({ id: c.id, diagram: c.activityDiagram }).toEqual({ id: c.id, diagram: true });
                const [first, ...rest] = c.steps;
                expect({ id: c.id, kind: first.kind, target: first.target, blocks: first.blocks }).toEqual({
                    id: c.id,
                    kind: UNDERSTAND_STEP_KIND,
                    target: HINT_TARGETS.STAGE,
                    blocks: null,
                });
                Object.entries(FIRST).forEach(([locale, text]) =>
                    expect({ id: c.id, locale, first: LOCALES[locale][first.title.id].startsWith(text) }).toEqual({
                        id: c.id,
                        locale,
                        first: true,
                    }),
                );
                // 2 ページ目からは手順だけ（図のページは 1 つ）
                expect({ id: c.id, more: rest.filter((s) => s.kind === UNDERSTAND_STEP_KIND).length }).toEqual({
                    id: c.id,
                    more: 0,
                });
                expect(rest.length).toBeGreaterThan(0);
            });
    });

    test('the read-and-build challenge keeps its own diagram page first', () => {
        chatChallenges()
            .filter(isReadDiagram)
            .forEach((c) => expect(c.steps[0].kind).toBe('read'));
    });

    test('the tasks and the debug tips have no color words (en / ja / ja-Hira)', () => {
        chatChallenges().forEach((c) => {
            const ids = [c.task, ...c.debug].filter(Boolean).map((d) => d.id);
            Object.entries(LOCALES).forEach(([locale, messages]) =>
                ids
                    .filter((id) => messages[id])
                    .forEach((id) =>
                        expect({ locale, id, text: messages[id].replace(PART_NAMES_WITH_COLOR, '') }).not.toEqual({
                            locale,
                            id,
                            text: expect.stringMatching(COLOR_WORDS),
                        }),
                    ),
            );
        });
    });
});

describe('courseSize (#1888)', () => {
    test('counts the lessons and the challenges of a course from its data', () => {
        const course = findCourse('kyou-kara-programmer');
        expect(courseSize(course)).toEqual({
            lessonCount: course.lessons.length,
            challengeCount: course.lessons.reduce((sum, lesson) => sum + lesson.challenges.length, 0),
        });
        expect(courseSize(course)).toEqual({ lessonCount: 3, challengeCount: 13 });
    });
});

describe('lesson 0 "スモウルビーをたんけんしよう" (#2134)', () => {
    const course = findCourse('kyou-kara-programmer');
    const lesson0 = findLesson('blocks-l0');

    // 試すページの「できた目印」の書き方（言語ごと）
    const LOCALES_OF_L0 = [
        [ja, /OK/],
        [jaHira, /OK/],
        [en, /it works/],
    ];

    test('is the warmup lesson at the start of the course, outside the 13 of the course', () => {
        expect(lesson0.warmup).toBe(true);
        expect(course.warmupLessons).toEqual([lesson0]);
        expect(courseLessons(course).map((l) => l.id)).toEqual(['blocks-l0', 'blocks-l1', 'blocks-l2', 'blocks-l3']);
        // コースの数（課題・進みぐあい・クラスの画面の n / 13）は変えない
        expect(course.lessons).not.toContain(lesson0);
        expect(courseSize(course)).toEqual({ lessonCount: 3, challengeCount: 13 });
        expect(lessonNumberOf(course, lesson0)).toBe(0);
        expect(lessonNumberOf(course, findLesson('blocks-l1'))).toBe(1);
        expect(findChallenge('blocks-l0-where')).toEqual({
            course,
            lesson: lesson0,
            challenge: lesson0.challenges[0],
        });
    });

    test('shows the part names and does not narrow the palette', () => {
        expect(lesson0.showPartNames).toBe(true);
        lesson0.challenges.forEach((c) => expect(c.allowedBlocks).toBeNull());
        expect(ja[lesson0.name.id]).toBe('スモウルビーをたんけんしよう');
    });

    test('has the 8 challenges of the spec, with 1 to 6 hint pages each', () => {
        expect(lesson0.challenges.map((c) => `0-${c.number} ${ja[c.name.id]}`)).toEqual([
            '0-1 どこでしょう？',
            '0-2 ネコをつかんで動かそう',
            '0-3 ブロックを押してみよう',
            '0-4 置いて、くっつけよう',
            '0-5 緑の旗で動かそう・止めよう',
            '0-6 数と ▼ を変えよう',
            '0-7 タブをめぐろう',
            '0-8 なかまと背景をふやそう',
        ]);
        lesson0.challenges.forEach((c) => {
            expect(c.steps.length).toBeGreaterThanOrEqual(1);
            expect(c.steps.length).toBeLessThanOrEqual(6);
            expect(validateGoal(c.goal)).toEqual([]);
        });
    });

    test('the goals look at the results (the spec of each challenge)', () => {
        const goals = Object.fromEntries(lesson0.challenges.map((c) => [c.id, c.goal]));
        expect(goals['blocks-l0-drag-cat']).toEqual([{ type: 'moved' }]);
        expect(goals['blocks-l0-click-block'][0].trigger).toEqual({ click: 'palette' });
        expect(goals['blocks-l0-snap'][0]).toEqual(
            expect.objectContaining({ trigger: { click: 'codeArea' }, together: true }),
        );
        expect(goals['blocks-l0-flag'][0].trigger).toEqual({ hat: 'event_whenflagclicked' });
        expect(goals['blocks-l0-change-number']).toEqual([
            {
                type: 'uses',
                trigger: { click: 'any' },
                blocks: [
                    { opcode: 'motion_turnright', args: { DEGREES: { ne: 15 } } },
                    { opcode: 'motion_goto', args: { TO: { ne: '_mouse_' } } },
                ],
            },
        ]);
        // さいごにルビータブを開く（プログラムの書き方が 2 つあることを見る・#2805）
        expect(goals['blocks-l0-tabs']).toEqual([
            { type: 'currentCostume', number: 2 },
            { type: 'tab', tab: 'ruby' },
        ]);
        expect(goals['blocks-l0-sprite-backdrop']).toEqual([
            { type: 'sprites', min: 2 },
            { type: 'currentCostume', target: 'stage', changed: true },
        ]);
        expect(goals['blocks-l0-where']).toEqual([{ type: 'partQuiz', count: 5 }]);
    });

    test('the first challenge is the 5-question "where is it?" quiz on the part names, which offers the skip', () => {
        const where = findChallenge('blocks-l0-where').challenge;
        expect(lesson0.challenges[0]).toBe(where);
        expect(validatePartQuiz(where.partQuiz)).toEqual([]);
        expect(where.partQuiz.questions).toHaveLength(5);
        expect(where.partQuiz.offerLessonSkip).toBe(true);
        // はじめに見る説明にする（ふりかえりではない）: 名前を覚えること・まちがえると答えが光ること
        expect(ja[where.task.id]).toContain('名前を覚えよう');
        expect(ja[where.task.id]).toContain('光る');
        expect(where.steps[0].target).toBe(HINT_TARGETS.PART_QUIZ);
        // ほかのチャレンジはクイズを持たない
        lesson0.challenges.filter((c) => c !== where).forEach((c) => expect(c.partQuiz).toBeNull());
    });

    test('the hints of the operations point at the one thing to press, with the spotlight', () => {
        const pages = lesson0.challenges.filter((c) => !c.partQuiz).flatMap((c) => c.steps);
        // 操作するページは照らす（2 ページ目以降の「見よう」だけは照らさない）
        expect(pages.filter((s) => !s.spotlight).map((s) => s.title.id)).toEqual([
            'gui.lessons.challenge.blocks-l0-click-block.step2',
        ]);
        const kinds = pages.filter((s) => s.focus).map((s) => s.focus.kind);
        // ルビータブの中のもの（行・▶・命令一覧のスイッチ）は Ruby のコースで使う
        const rubyKinds = [HINT_FOCUS.RUBY_LINE, HINT_FOCUS.RUBY_RUN, HINT_FOCUS.RUBY_COMMAND_LIST];
        // コスチュームを足すボタンはレッスン 1 の「押したら話そう」で使う
        const others = [...rubyKinds, HINT_FOCUS.COSTUME_ADD];
        expect(new Set(kinds)).toEqual(new Set(Object.values(HINT_FOCUS).filter((k) => !others.includes(k))));
        // ボタン 1 つの場所（タブ・旗・止める）と、ブロックの消し方（スクリプトエリア）は場所そのものを指す
        const buttons = pages.filter((s) => !s.focus).map((s) => s.target);
        expect(new Set(buttons)).toEqual(
            new Set([
                HINT_TARGETS.STOP_BUTTON,
                HINT_TARGETS.GREEN_FLAG,
                HINT_TARGETS.CODE_AREA,
                HINT_TARGETS.COSTUMES_TAB,
                HINT_TARGETS.SOUNDS_TAB,
                HINT_TARGETS.CODE_TAB,
                HINT_TARGETS.RUBY_TAB,
            ]),
        );
    });

    test('the hint goes on by itself when the page is done (lesson 0 only)', () => {
        expect(lesson0.autoAdvanceHints).toBe(true);
        courseLessons(course)
            .filter((l) => l !== lesson0)
            .forEach((l) => expect(l.autoAdvanceHints).toBe(false));
        const advance = (id) => findChallenge(id).challenge.steps.map((s) => s.advanceOn);
        expect(advance('blocks-l0-snap')).toEqual([
            { placed: 'motion_movesteps' },
            { together: ['motion_movesteps', 'motion_turnright'] },
            null,
        ]);
        expect(advance('blocks-l0-tabs')).toEqual([
            { tab: 'costumes' },
            { costume: 2 },
            { tab: 'sounds' },
            { focusClicked: true },
            { tab: 'code' },
            null,
        ]);
        // 止めるボタンのページは押さなくてもよいので「次へ」で進む
        expect(advance('blocks-l0-flag')[1]).toBeNull();
        // ブロックの消し方のページも、消さなくてよいので「次へ」で進む
        expect(advance('blocks-l0-change-number')).toEqual([
            { field: { opcode: 'motion_turnright', input: 'DEGREES', ne: 15 } },
            { field: { opcode: 'motion_goto', input: 'TO', ne: '_mouse_' } },
            null,
            null,
        ]);
    });

    test('a hint asks for one thing, and the page to try says what to see when it works', () => {
        const texts = (id) => findChallenge(id).challenge.steps.map((step) => ja[step.title.id]);
        // 旗の「見つからないときは」・消し方・ルビータブの説明を、行かページで分ける
        expect(texts('blocks-l0-flag')).toEqual([
            '黄色い「イベント」の「旗が押されたとき」を、「10 歩動かす」に重ねてはなそう。\nいちばん上にくっつけば OK。\n見つからないときは、左の黄色い「イベント」を押そう。',
            '動いているプログラムを止めるときは、停止ボタン（赤い ●）を押すよ。\nいまは、押さなくていいよ。',
            'ステージの上の緑の旗を押そう。ネコが動けば OK。',
        ]);
        expect(texts('blocks-l0-change-number')).toEqual([
            '「15 度回す」の白いところの「15」を押して、「90」に書きかえよう。',
            '「マウスのポインターへ行く」の ▼ を押して、「どこかの場所」をえらぼう。',
            'いらないブロックは、ブロックパレットへドラッグしてもどすと消えるよ。\nいまは、消さなくていいよ。',
            '緑の旗を押そう。ネコが大きく回って、ちがう場所へ動けば OK。',
        ]);
        // 「15 度回す」は右まわりと左まわりの 2 つがある（「できた！」になるのは右まわり）
        expect(texts('blocks-l0-snap')[1]).toContain('矢印が右まわりのほう');
        lesson0.challenges.forEach((c) => {
            LOCALES_OF_L0.forEach(([table, mark]) => {
                const last = table[c.steps[c.steps.length - 1].title.id];
                expect({ id: c.id, last }).toEqual({ id: c.id, last: expect.stringMatching(mark) });
            });
        });
    });

    test('clicking "move 10 steps" in the code area in 0-3 shows a tip at once', () => {
        const click = findChallenge('blocks-l0-click-block').challenge;
        expect(click.wrongPlaceTip).toEqual({
            click: 'codeArea',
            blocks: ['motion_movesteps'],
            message: expect.objectContaining({ id: 'gui.lessons.challenge.blocks-l0-click-block.wrongPlace' }),
        });
        expect(ja[click.wrongPlaceTip.message.id]).toBe(
            'それはスクリプトエリアのブロックだよ。ブロックパレットの中の「10 歩動かす」を押そう。',
        );
        expect(en[click.wrongPlaceTip.message.id]).toContain('Block Palette');
        expect(jaHira[click.wrongPlaceTip.message.id]).toContain('スクリプトエリアの ブロック');
        // ほかのチャレンジは持たない
        allChallenges()
            .filter((c) => c !== click)
            .forEach((c) => expect(c.wrongPlaceTip).toBeNull());
    });

    test('the words for the parts of the screen come with what is written there', () => {
        const tabs = findChallenge('blocks-l0-tabs').challenge;
        expect(ja[tabs.task.id]).toContain('コードタブ（左上の「コード」と書いてあるところ）');
        expect(ja[tabs.task.id]).toContain('コスチュームタブ（左上の「コスチューム」と書いてあるところ）');
        expect(ja[tabs.task.id]).toContain('音タブ（左上の「音」と書いてあるところ）');
        expect(jaHira[tabs.task.id]).toContain('コードタブ（ひだりうえの「コード」と かいてある ところ）');
        expect(en[tabs.task.id]).toContain('Code tab (the word "Code" at the top left)');
        const add = findChallenge('blocks-l0-sprite-backdrop').challenge;
        expect(ja[add.task.id]).toContain('スプライトを選ぶボタン（');
        expect(ja[add.task.id]).toContain('背景（ステージのうしろの絵）');
    });

    test('the ja-Hira strings of lesson 0 have no kanji', () => {
        Object.keys(jaHira)
            .filter((id) => /^gui\.lessons\.(lesson\.blocks-l0\.|challenge\.blocks-l0-)/.test(id))
            .forEach((id) =>
                expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{sc=Han}/u) }),
            );
    });

    test('0-5 starts with the blocks whose number and ▼ the hints change (#2146)', () => {
        const change = findChallenge('blocks-l0-change-number').challenge;
        expect(change.setup.code).toBe('when_flag_clicked do\n  turn_right(15)\n  go_to("_mouse_")\nend\n');
        // ヒント 1 は「15 度回す」の数、ヒント 2 は「マウスのポインターへ行く」の ▼（置いてあるブロックを指す）
        expect(change.steps[0].blocks).toBe('turn_right(90)\n');
        expect(change.steps[1].blocks).toBe('go_to("_random_")\n');
        expect(ja[change.steps[0].title.id]).toContain('「15 度回す」');
        expect(ja[change.steps[1].title.id]).toContain('「マウスのポインターへ行く」の ▼');
        expect(ja[change.steps[1].title.id]).toContain('「どこかの場所」');
        expect(change.code).toBe('when_flag_clicked do\n  turn_right(90)\n  go_to("_random_")\nend\n');
    });

    test('0-6 starts with Shimaraby, who has 2 costumes, and names its sound "Chirp" (#2146)', () => {
        const tabs = findChallenge('blocks-l0-tabs').challenge;
        expect(tabs.setup).toEqual(expect.objectContaining({ sprites: ['Shimaraby'] }));
        // ほかのレッスン 0 のチャレンジはネコのまま
        lesson0.challenges.filter((c) => c !== tabs).forEach((c) => expect((c.setup || {}).sprites).toBeUndefined());
        expect(ja['gui.lessons.challenge.blocks-l0-tabs.task']).toContain('「Chirp」という名前の音');
        expect(en['gui.lessons.challenge.blocks-l0-tabs.task']).toContain('"Chirp"');
        expect(jaHira['gui.lessons.challenge.blocks-l0-tabs.step4']).toContain('「Chirp」という なまえの おと');
    });

    test('0-6 starts with blocks that move Shimaraby, and opens the Ruby tab with furigana (#3288)', () => {
        const tabs = findChallenge('blocks-l0-tabs').challenge;
        // 旗で動くブロックを入れて始める（ルビータブで、そのブロックが Ruby の文で見える）
        expect(tabs.setup.code).toBe(
            'when_flag_clicked do\n  self.rotation_style = "left-right"\n  loop do\n    move(10)\n    bounce_if_on_edge\n  end\nend\n',
        );
        // 2 つめの絵をえらぶ判定とぶつからないよう、絵を変えるブロックは入れない
        expect(tabs.setup.code).not.toMatch(/costume/);
        expect(tabs.goal).toEqual([
            { type: 'currentCostume', number: 2 },
            { type: 'tab', tab: 'ruby' },
        ]);
        // タブはコードのまま、ルビータブのモードだけをふりがなにする
        expect(tabs.setup.rubyMode).toBe('furigana');
        expect(tabs.setup.tab).toBeUndefined();
        expect(setupForChallenge(course, tabs)).toEqual(
            expect.objectContaining({ tab: 'code', rubyMode: 'furigana', sprites: ['Shimaraby'] }),
        );
        // 課題とヒントで、コードタブのブロックがルビータブでは Ruby の文で書かれていることを言う
        expect(ja[tabs.task.id]).toContain('コードタブのブロック');
        expect(ja['gui.lessons.challenge.blocks-l0-tabs.step6']).toContain('コードタブのブロック');
        expect(jaHira[tabs.task.id]).toContain('コードタブの ブロック');
        expect(jaHira['gui.lessons.challenge.blocks-l0-tabs.step6']).toContain('コードタブの ブロック');
        expect(en[tabs.task.id]).toContain('blocks in the Code tab');
        expect(en['gui.lessons.challenge.blocks-l0-tabs.step6']).toContain('blocks in the Code tab');
    });
});

// 書籍の第 1 章「今日から君はプログラマー！」で抜けていたもの（#2805）
describe('kyou-kara-programmer: what chapter 1 of the book teaches (#2805)', () => {
    test('おいかけよう opens lesson 2: forever point towards the mouse pointer and move', () => {
        const { lesson, challenge: c } = findChallenge('blocks-l2-chase');
        expect([lesson.id, c.number]).toEqual(['blocks-l2', 1]);
        expect(c.allowedBlocks).toEqual({
            event: ['event_whenflagclicked'],
            control: ['control_forever'],
            motion: ['motion_pointtowards', 'motion_movesteps'],
        });
        expect(c.steps.map((s) => [s.target, localizeCode(s.blocks, 'ja'), s.spotlight])).toEqual([
            ['palette', 'when_flag_clicked do\nend\n', false],
            ['palette', 'when_flag_clicked do\n  loop do\n  end\nend\n', false],
            ['palette', 'loop do\n  point_towards("_mouse_")\nend\n', false],
            ['palette', 'loop do\n  point_towards("_mouse_")\n  move(10)\nend\n', false],
            ['stage', null, true],
        ]);
        expect(c.steps.map((s) => ja[s.title.id])).toEqual([
            '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
            'その下に、オレンジの「制御」の「ずっと」をくっつけよう。',
            '「ずっと」の口の中に、青い「動き」の「マウスのポインターへ向ける」を入れよう。\nネコがマウスのほうを向くよ。',
            '「マウスのポインターへ向ける」の下に、青い「10 歩動かす」をくっつけよう。\n向いて進むのをずっとくり返すから、追いかけるよ。',
            '緑の旗を押して、マウスをステージの上で動かそう。ネコがマウスを追いかければ OK。\n止めるときは、赤い●の停止ボタンを押そう。',
        ]);
        expect(c.goal).toEqual([
            {
                type: 'uses',
                trigger: { hat: 'event_whenflagclicked' },
                blocks: [{ opcode: 'motion_pointtowards', args: { TOWARDS: '_mouse_' } }, 'motion_movesteps'],
            },
            { type: 'moved' },
        ]);
        expect(validateGoal(c.goal)).toEqual([]);
        expect(c.code).toBe(
            'when_flag_clicked do\n  loop do\n    point_towards("_mouse_")\n    move(10)\n  end\nend\n',
        );
        // 1 回しか向かない・「へ行く」ととりちがえる
        expect(c.debug.map((tip) => ja[tip.id])).toEqual([
            expect.stringContaining('「ずっと」の中'),
            expect.stringContaining('「へ行く」ではなく「へ向ける」'),
        ]);
    });

    test('つかまえよう follows the message in lesson 3: the cat chases the mouse and says when it touches it', () => {
        const { lesson, challenge: c } = findChallenge('blocks-l3-catch');
        expect([lesson.id, c.number]).toEqual(['blocks-l3', 3]);
        expect(c.steps.map((s) => [s.target, localizeCode(s.blocks, 'ja'), s.spotlight])).toEqual([
            ['sprite-list', null, true],
            ['palette', 'when_flag_clicked do\nend\n', false],
            ['palette', 'when_flag_clicked do\n  loop do\n  end\nend\n', false],
            ['palette', 'loop do\n  go_to("_mouse_")\nend\n', false],
            ['sprite-list', null, false],
            ['palette', 'when_flag_clicked do\nend\n', false],
            ['palette', 'when_flag_clicked do\n  loop do\n  end\nend\n', false],
            ['palette', 'loop do\n  point_towards("Mouse1")\nend\n', false],
            ['palette', 'loop do\n  point_towards("Mouse1")\n  move(10)\nend\n', false],
            ['palette', 'loop do\n  point_towards("Mouse1")\n  move(10)\n  if false\n  end\nend\n', false],
            [
                'palette',
                'loop do\n  point_towards("Mouse1")\n  move(10)\n  if touching?("Mouse1")\n  end\nend\n',
                false,
            ],
            [
                'palette',
                'loop do\n  point_towards("Mouse1")\n  move(10)\n  if touching?("Mouse1")\n    say("つかまえた！")\n  end\nend\n',
                false,
            ],
            ['green-flag', null, true],
        ]);
        expect(c.steps.map((s) => ja[s.title.id])).toEqual([
            '右下のスプライトペインの「スプライトを選ぶ」を押して、「Mouse1」という名前のネズミをえらぼう。\nスプライトペインに、ネズミがふえたら OK。',
            'はじめに、ネズミのプログラムを作ろう。スプライトペインで「Mouse1」がえらばれていれば OK。\n黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
            'その下に、オレンジの「制御」の「ずっと」をくっつけよう。',
            '「ずっと」の口の中に、青い「動き」の「（ ）へ行く」を入れよう。\n▼ で「マウスのポインター」をえらぼう。',
            'スプライトペインで**ネコをえらぼう**。スクリプトエリアが空になるよ。\nネコのプログラムは、ネコをえらんでから作るよ。',
            '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
            'その下に、オレンジの「制御」の「ずっと」をくっつけよう。',
            '「ずっと」の口の中に、青い「動き」の「（ ）へ向ける」を入れよう。\n▼ で「Mouse1」をえらぼう。',
            '「Mouse1 へ向ける」の下に、青い「10 歩動かす」をくっつけよう。',
            '「10 歩動かす」の下に、オレンジの「制御」の「もし〜なら」をくっつけよう。\n「ずっと」の口の中に入っていれば OK。',
            '「もし」と「なら」のあいだに、水色の「調べる」の六角形の「（ ）に触れた」を入れよう。\n▼ で「Mouse1」をえらぼう。',
            '「もし」の口の中に、紫の「見た目」の「つかまえた！と言う」を入れよう。',
            '緑の旗を押して、マウスでネズミをにがそう。ネコがつかまえて「つかまえた！」と言えば OK。\nできたら、ファイルメニューの「コンピューターに保存する」で、名前を付けて保存しよう。',
        ]);
        // 「うまく動かないとき」のページも、ヒント 11 とブロックの表示と同じ書き方で言う
        expect(ja['gui.lessons.challenge.blocks-l3-catch.debug1']).toContain('「に触れた」');
        expect(c.goal).toEqual([
            { type: 'sprites', min: 2 },
            {
                type: 'uses',
                trigger: { hat: 'event_whenflagclicked' },
                blocks: [
                    { opcode: 'motion_pointtowards', args: { TOWARDS: { ne: '_mouse_' } } },
                    { opcode: 'sensing_touchingobject', args: { TOUCHINGOBJECTMENU: /^(?!_mouse_$|_edge_$)/ } },
                ],
            },
            { type: 'said', text: /\S/ },
        ]);
        expect(validateGoal(c.goal)).toEqual([]);
        // 「にふれた」の相手はスプライトだけ（マウスのポインター・端では通さない）
        const touching = c.goal[1].blocks[1].args.TOUCHINGOBJECTMENU;
        expect(['Mouse1', '_mouse_', '_edge_'].map((name) => touching.test(name))).toEqual([true, false, false]);
        // 言う文字は何でもよい（ローマ字をまだ習っていない子のため）
        expect(c.goal[2].text.test('ねこ')).toBe(true);
        expect(c.goal[2].text.test('')).toBe(false);
        expect(c.spriteCodes).toEqual([
            { sprite: 'Mouse1', code: 'when_flag_clicked do\n  loop do\n    go_to("_mouse_")\n  end\nend\n' },
        ]);
        expect(c.code.en).toContain('touching?("Mouse1")');
        expect(c.code.ja).toContain('say("つかまえた！")');
        // 最後のヒントで、名前を付けてコンピューターに保存する
        const last = c.steps[c.steps.length - 1];
        expect(ja[last.title.id]).toContain('コンピューターに保存する');
        expect(en[last.title.id]).toContain('Save to your computer');
    });

    test('the hints add how to take off and delete a block, and how to type Japanese', () => {
        // くっつけるページ（まちがえてくっつけたときは、自分では次へ進まないので、このページが出ている）
        expect(ja['gui.lessons.challenge.blocks-l0-snap.step2']).toContain('下のブロックをドラッグすると外れる');
        expect(findChallenge('blocks-l0-change-number').challenge.debug.map((tip) => ja[tip.id])[1]).toContain(
            '右クリックして「ブロックを削除」',
        );
        ['blocks-l1-if', 'blocks-l1-ask-answer'].forEach((id) => {
            const tips = findChallenge(id).challenge.debug.map((tip) => ja[tip.id]);
            expect(tips[tips.length - 1]).toContain('「半角／全角」');
        });
    });

    test('0-5 asks what a program is, and 0-7 ends at the Ruby tab', () => {
        const flag = findChallenge('blocks-l0-flag').challenge;
        expect(flag.quiz).toEqual(challengeQuiz('blocks-l0-flag', 0));
        expect(ja[flag.quiz.choices[0].id]).toContain('順番にならべた命令');
        const tabs = findChallenge('blocks-l0-tabs').challenge;
        expect(tabs.steps.map((s) => s.target).slice(-2)).toEqual([HINT_TARGETS.CODE_TAB, HINT_TARGETS.RUBY_TAB]);
    });

    test('the ja-Hira strings of the new challenges have no kanji', () => {
        Object.keys(jaHira)
            .filter((id) => /blocks-l2-chase|blocks-l3-catch|blocks-l0-flag\.quiz|blocks-l0-tabs\.step6/.test(id))
            .forEach((id) =>
                expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) }),
            );
    });
});

describe('course category and audience (#2792)', () => {
    const fakeIntl = (messages) => ({
        formatMessage: ({ id }, values = {}) => messages[id].replace(/\{(\w+)\}/g, (_, key) => String(values[key])),
    });

    test('the 4 categories in the order of the lessons library', () => {
        expect(COURSE_CATEGORY_ORDER).toEqual(['basics', 'sound-and-shapes', 'apps-and-games', 'hardware']);
        expect(Object.values(COURSE_CATEGORIES).sort()).toEqual([...COURSE_CATEGORY_ORDER].sort());
    });

    test('the courses are in the decided categories', () => {
        expect(findCourse('kyou-kara-programmer').category).toBe(COURSE_CATEGORIES.BASICS);
        expect(findCourse('chat-wo-tsukurou').category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(findCourse('jidou-sensor-motor').category).toBe(COURSE_CATEGORIES.HARDWARE);
        expect(findCourse('seitakakkei-wo-kakou').category).toBe(COURSE_CATEGORIES.SOUND_AND_SHAPES);
        expect(findCourse('manpokei-wo-tsukurou').category).toBe(COURSE_CATEGORIES.HARDWARE);
        expect(findCourse('rizumu-wo-tsukurou').category).toBe(COURSE_CATEGORIES.SOUND_AND_SHAPES);
        expect(findCourse('chihou-quiz-wo-tsukurou').category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
    });

    test('the courses have their audience (grades counted from 小 1 = 1, and a subject)', () => {
        expect(findCourse('kyou-kara-programmer').audience).toEqual({ grades: [3, 9], subject: SUBJECTS.GENERAL });
        expect(findCourse('chat-wo-tsukurou').audience).toEqual({ grades: [8, 8], subject: SUBJECTS.TECHNOLOGY });
        expect(findCourse('jidou-sensor-motor').audience).toEqual({ grades: [9, 9], subject: SUBJECTS.TECHNOLOGY });
        expect(findCourse('seitakakkei-wo-kakou').audience).toEqual({ grades: [5, 5], subject: SUBJECTS.MATH });
        expect(findCourse('manpokei-wo-tsukurou').audience).toEqual({ grades: [6, 6], subject: SUBJECTS.SCIENCE });
        expect(findCourse('rizumu-wo-tsukurou').audience).toEqual({ grades: [3, 3], subject: SUBJECTS.MUSIC });
        expect(findCourse('chihou-quiz-wo-tsukurou').audience).toEqual({
            grades: [4, 4],
            subject: SUBJECTS.SOCIAL_STUDIES,
        });
    });

    test('every course is valid', () => {
        COURSES.forEach((course) =>
            expect({ id: course.id, errors: validateCourse(course) }).toEqual({
                id: course.id,
                errors: [],
            }),
        );
    });

    test('defineCourse keeps the category and copies the audience; without them they are null', () => {
        const grades = [5, 5];
        const course = defineCourse({
            id: 'c',
            language: LANGUAGES.BLOCKS,
            lessons: [],
            category: COURSE_CATEGORIES.SOUND_AND_SHAPES,
            audience: { grades, subject: SUBJECTS.MATH },
        });
        expect(course.category).toBe('sound-and-shapes');
        expect(course.audience).toEqual({ grades: [5, 5], subject: 'math' });
        expect(course.audience.grades).not.toBe(grades);
        const bare = defineCourse({ id: 'd', language: LANGUAGES.BLOCKS, lessons: [] });
        expect(bare.category).toBeNull();
        expect(bare.audience).toBeNull();
    });

    test('validateCourse finds what is wrong with the category, the audience and the required ones', () => {
        const make = (category, audience) =>
            defineCourse({ id: 'x', language: LANGUAGES.BLOCKS, lessons: [], category, audience });
        const ok = { grades: [5, 6], subject: SUBJECTS.MATH };
        expect(validateCourse(make(COURSE_CATEGORIES.BASICS, ok))).toEqual([]);
        expect(validateCourse(make(undefined, ok))).toEqual(['category']);
        expect(validateCourse(make('kids', ok))).toEqual(['category']);
        expect(validateCourse(make(COURSE_CATEGORIES.BASICS, undefined))).toEqual(['audience']);
        expect(validateCourse(make(COURSE_CATEGORIES.BASICS, { grades: [5, 6], subject: 'art' }))).toEqual([
            'audience.subject',
        ]);
        // 発展だけのレッスン（#2793）
        const advancedOnly = defineCourse({
            id: 'y',
            language: LANGUAGES.BLOCKS,
            lessons: [
                defineLesson({ id: 'y-l1', challenges: [{ id: 'y1' }, { id: 'y2', advanced: true }] }),
                defineLesson({ id: 'y-l2', challenges: [{ id: 'y3', advanced: true }] }),
            ],
            category: COURSE_CATEGORIES.BASICS,
            audience: ok,
        });
        expect(validateCourse(advancedOnly)).toEqual(['lessons.required']);
        [[6, 5], [0, 3], [3, 13], [3], [3.5, 4], ['3', 4]].forEach((grades) =>
            expect({
                grades,
                errors: validateCourse(make(COURSE_CATEGORIES.BASICS, { grades, subject: SUBJECTS.MATH })),
            }).toEqual({ grades, errors: ['audience.grades'] }),
        );
    });

    test('every category and subject has its words in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = [
            ...COURSE_CATEGORY_ORDER.map((c) => courseCategoryMessage(c).id),
            ...Object.values(SUBJECTS).map((s) => `gui.lessons.subject.${s}`),
            ...['elementary', 'juniorHigh', 'highSchool', 'from', 'label'].map((k) => `gui.lessons.audience.${k}`),
        ];
        Object.entries(LOCALES).forEach(([locale, messages]) =>
            ids.forEach((id) =>
                expect({ locale, id, text: typeof messages[id] }).toEqual({ locale, id, text: 'string' }),
            ),
        );
        ids.forEach((id) =>
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) }),
        );
    });

    test('courseAudienceLabel says the subject and the grade like 算数・小学 5 年生', () => {
        const intl = fakeIntl(ja);
        const label = (grades, subject) => courseAudienceLabel({ audience: { grades, subject } }, intl);
        expect(label([5, 5], SUBJECTS.MATH)).toBe('算数・小学 5 年生');
        expect(label([3, 9], SUBJECTS.GENERAL)).toBe('各教科・小学 3 年生〜');
        expect(label([8, 8], SUBJECTS.TECHNOLOGY)).toBe('技術・中学 2 年生');
        expect(label([9, 9], SUBJECTS.TECHNOLOGY)).toBe('技術・中学 3 年生');
        expect(label([10, 12], SUBJECTS.INFORMATICS)).toBe('情報・高校 1 年生〜');
        expect(courseAudienceLabel({ audience: null }, intl)).toBeNull();
        expect(courseAudienceLabel({}, intl)).toBeNull();
    });

    test('courseAudienceLabel in en and ja-Hira', () => {
        const course = { audience: { grades: [5, 5], subject: SUBJECTS.MATH } };
        expect(courseAudienceLabel(course, fakeIntl(en))).toBe('Math · Grade 5');
        expect(courseAudienceLabel({ audience: { grades: [3, 9], subject: SUBJECTS.GENERAL } }, fakeIntl(en))).toBe(
            'All subjects · Grade 3+',
        );
        expect(courseAudienceLabel(course, fakeIntl(jaHira))).toBe('さんすう・しょうがく 5 ねんせい');
    });
});

describe('related materials (#2795)', () => {
    const materialsOf = (id) => findCourse(id).materials.map((m) => [m.id, m.kind, m.url]);

    test('the courses have their related materials', () => {
        expect(materialsOf('kyou-kara-programmer')).toEqual([
            ['kirakira-ruby-ch1', MATERIAL_KINDS.BOOK, 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/'],
        ]);
        expect(materialsOf('kyou-kara-programmer-ruby')).toEqual([
            ['kirakira-ruby-ch1', MATERIAL_KINDS.BOOK, 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/'],
        ]);
        expect(materialsOf('chat-wo-tsukurou')).toEqual([
            [
                'kairyudo-twoway-web',
                MATERIAL_KINDS.TEXTBOOK,
                'https://www.kairyudo.co.jp/contents/02_chu/gijutsu/r7/twowayweb/',
            ],
            ['worksheet-d2-chat', MATERIAL_KINDS.WORKSHEET, 'https://smalruby.app/assignments/chat/'],
        ]);
        expect(materialsOf('jidou-sensor-motor')).toEqual([
            ['worksheet-d3-control', MATERIAL_KINDS.WORKSHEET, 'https://smalruby.app/assignments/sensor-control/'],
        ]);
        expect(materialsOf('catch-game-wo-tsukurou')).toEqual([
            ['kirakira-ruby-ch4', MATERIAL_KINDS.BOOK, 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/'],
        ]);
    });

    // 教科書の該当箇所の教材（QR コードの先・教科書のリンクページ）は、その教科書を使う生徒だけのもの。
    // 教科書会社のページは、スモウルビーに特化した次の 1 つだけを載せてよい（.claude/rules/education-content.md）
    test('the only link to a textbook publisher is the page made for Smalruby', () => {
        const ALLOWED = 'https://www.kairyudo.co.jp/contents/02_chu/gijutsu/r7/twowayweb/';
        const materials = COURSES.flatMap((c) => c.materials);
        expect(materials.filter((m) => m.kind === MATERIAL_KINDS.TEXTBOOK).map((m) => m.url)).toEqual([ALLOWED]);
        const otherHosts = materials.filter((m) => m.url && m.url !== ALLOWED).map((m) => new URL(m.url).hostname);
        expect([...new Set(otherHosts)].sort()).toEqual(['bookplus.nikkei.com', 'smalruby.app']);
    });

    test('every material has its title and note in en / ja / ja-Hira', () => {
        COURSES.flatMap((c) => c.materials).forEach((m) => {
            [m.title.id, m.note.id].forEach((id) => {
                expect({ id, en: typeof en[id], ja: typeof ja[id], jaHira: typeof jaHira[id] }).toEqual({
                    id,
                    en: 'string',
                    ja: 'string',
                    jaHira: 'string',
                });
            });
        });
    });

    test('the chapters of the book have the short title and note in en / ja / ja-Hira (#3292)', () => {
        const chapters = COURSES.flatMap((c) => c.materials).filter((m) => m.id.startsWith('kirakira-ruby-ch'));
        // 同じ章を 2 つのコースが使っても落ちないように、id は重ねずに比べる
        expect([...new Set(chapters.map((m) => m.id))].sort()).toEqual(
            [1, 2, 3, 4, 5, 6].map((n) => `kirakira-ruby-ch${n}`),
        );
        chapters.forEach((m) => {
            [m.shortTitle.id, m.shortNote.id].forEach((id) => {
                expect({ id, en: typeof en[id], ja: typeof ja[id], jaHira: typeof jaHira[id] }).toEqual({
                    id,
                    en: 'string',
                    ja: 'string',
                    jaHira: 'string',
                });
                // ふりがなの短い文言にも漢字を使わない
                expect(jaHira[id]).not.toMatch(/\p{Script=Han}/u);
            });
        });
    });

    test('a material without the short wording has no short title and note (#3292)', () => {
        const course = defineCourse({
            id: 'c',
            language: LANGUAGES.BLOCKS,
            lessons: [],
            materials: [{ id: 'no-such-material', kind: MATERIAL_KINDS.BOOK }],
        });
        expect(course.materials[0].shortTitle).toBeNull();
        expect(course.materials[0].shortNote).toBeNull();
    });

    test('defineCourse makes the materials with message descriptors; without them it is empty', () => {
        const course = defineCourse({
            id: 'c',
            language: LANGUAGES.BLOCKS,
            lessons: [],
            materials: [{ id: 'kirakira-ruby-ch1', kind: MATERIAL_KINDS.BOOK }],
        });
        expect(course.materials).toEqual([
            {
                id: 'kirakira-ruby-ch1',
                kind: 'book',
                url: null,
                title: { id: 'gui.lessons.material.kirakira-ruby-ch1.title', defaultMessage: expect.any(String) },
                note: { id: 'gui.lessons.material.kirakira-ruby-ch1.note', defaultMessage: expect.any(String) },
                shortTitle: {
                    id: 'gui.lessons.material.kirakira-ruby-ch1.shortTitle',
                    defaultMessage: expect.any(String),
                },
                shortNote: {
                    id: 'gui.lessons.material.kirakira-ruby-ch1.shortNote',
                    defaultMessage: expect.any(String),
                },
            },
        ]);
        expect(defineCourse({ id: 'd', language: LANGUAGES.BLOCKS, lessons: [] }).materials).toEqual([]);
    });

    test('validateCourse finds a material with an unknown kind, a non-https url or a duplicated id', () => {
        const make = (materials) =>
            defineCourse({
                id: 'x',
                language: LANGUAGES.BLOCKS,
                lessons: [],
                category: COURSE_CATEGORIES.BASICS,
                audience: { grades: [5, 6], subject: SUBJECTS.MATH },
                materials,
            });
        expect(validateCourse(make([{ id: 'a', kind: 'book', url: 'https://example.com/' }]))).toEqual([]);
        expect(validateCourse(make([{ id: 'a', kind: 'video' }]))).toEqual(['materials']);
        // 年度版（editions）は、日付の形と https の URL。古い日から並べる
        const withEditions = (editions) =>
            validateCourse(make([{ id: 'a', kind: 'worksheet', url: 'https://example.com/', editions }]));
        const y2027 = { from: '2027-04-01', url: 'https://example.com/2027/' };
        const y2028 = { from: '2028-04-01', url: 'https://example.com/2028/' };
        expect(withEditions([y2027, y2028])).toEqual([]);
        expect(withEditions([y2028, y2027])).toEqual(['materials']);
        expect(withEditions([{ ...y2027, from: '2027-4-1' }])).toEqual(['materials']);
        expect(withEditions([{ ...y2027, url: 'http://example.com/' }])).toEqual(['materials']);
        expect(validateCourse(make([{ id: 'a', kind: 'book', url: 'http://example.com/' }]))).toEqual(['materials']);
        expect(
            validateCourse(
                make([
                    { id: 'a', kind: 'book' },
                    { id: 'a', kind: 'worksheet' },
                ]),
            ),
        ).toEqual(['materials']);
    });
});

describe('courses that do not show the answer (hideAnswer・#4437)', () => {
    const KOSHIEN_COURSES = ['koshien-ni-chousen', 'koshien-ni-chousen-ruby'];

    test('the koshien courses hide the answer in every challenge', () => {
        for (const id of KOSHIEN_COURSES) {
            const course = COURSES.find((c) => c.id === id);
            expect(course.hideAnswer).toBe(true);
            for (const lesson of courseLessons(course)) {
                for (const challenge of lesson.challenges) {
                    expect(isAnswerHidden({ course, lesson, challenge })).toBe(true);
                }
            }
        }
    });

    test('the other courses still show the answer', () => {
        for (const course of COURSES.filter((c) => !KOSHIEN_COURSES.includes(c.id))) {
            expect(course.hideAnswer).toBe(false);
            for (const lesson of courseLessons(course)) {
                for (const challenge of lesson.challenges) {
                    expect(isAnswerHidden({ course, lesson, challenge })).toBe(false);
                }
            }
        }
    });

    test('defaults: the course is false, the lesson and the challenge inherit (null)', () => {
        const lesson = defineLesson({ id: 'x-l1', challenges: [{ id: 'x-l1-a' }] });
        const course = defineCourse({ id: 'x', language: 'blocks', lessons: [lesson] });
        expect(course.hideAnswer).toBe(false);
        expect(lesson.hideAnswer).toBeNull();
        expect(lesson.challenges[0].hideAnswer).toBeNull();
        expect(defineChallenge({ id: 'y' }).hideAnswer).toBeNull();
        expect(defineChallenge({ id: 'y', hideAnswer: 1 }).hideAnswer).toBe(true);
        expect(defineChallenge({ id: 'y', hideAnswer: undefined }).hideAnswer).toBeNull();
    });

    test('the challenge overrides the lesson, and the lesson overrides the course', () => {
        const course = { hideAnswer: true };
        expect(isAnswerHidden({ course, lesson: { hideAnswer: null }, challenge: { hideAnswer: null } })).toBe(true);
        expect(isAnswerHidden({ course, lesson: { hideAnswer: false }, challenge: { hideAnswer: null } })).toBe(
            false,
        );
        expect(isAnswerHidden({ course, lesson: { hideAnswer: false }, challenge: { hideAnswer: true } })).toBe(true);
        expect(isAnswerHidden({ course: { hideAnswer: false }, lesson: {}, challenge: {} })).toBe(false);
        expect(isAnswerHidden(null)).toBe(false);
    });
});
