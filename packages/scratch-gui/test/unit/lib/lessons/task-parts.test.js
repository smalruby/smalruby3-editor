/**
 * 課題の文の言葉と条件の組（taskParts）の unit テスト（src/lib/lessons/task-parts.js・#5856）。
 * COURSES の全部のチャレンジを回すので、組を足せば自動で対象が増える。
 */
import { COURSES, courseLessons, defineChallenge, findChallenge } from '../../../../src/lib/lessons/courses';
import {
    createFacts,
    evaluateGoal,
    recordAnswer,
    recordExecution,
    recordSay,
    recordStart,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';
import { en, ja, jaHira } from '../../../../src/lib/lessons/lessons.locale';
import { ROLES, challengeForRole, formatRoleMessage } from '../../../../src/lib/lessons/role-swap';
import {
    createTaskPartsTracker,
    firstUnfinishedPart,
    goalFromTaskParts,
    locateTaskParts,
    splitTaskText,
    validateTaskParts,
} from '../../../../src/lib/lessons/task-parts';

const MESSAGES = { ja, 'ja-Hira': jaHira, en };
const LOCALES = Object.keys(MESSAGES);

const withParts = COURSES.flatMap((course) => courseLessons(course))
    .flatMap((lesson) => lesson.challenges)
    .filter((challenge) => challenge.taskParts);

const rolesOf = (challenge) => (challenge.roles ? [ROLES.SHIMARABY, ROLES.SHIMACAT] : [ROLES.SHIMARABY]);

const taskTextOf = (challenge, locale) =>
    formatRoleMessage(
        { messages: MESSAGES[locale], formatMessage: ({ id }) => MESSAGES[locale][id] },
        challenge.task,
    );

const FLAG = { hat: 'event_whenflagclicked' };
const CLICKED = { hat: 'event_whenthisspriteclicked' };

const emptySnapshot = (extra = {}) => ({
    spriteCount: 1,
    costumes: {},
    baselineCostumes: {},
    positions: {},
    baselinePositions: {},
    ui: {},
    koshien: null,
    variables: [],
    isExtensionLoaded: () => false,
    ...extra,
});

describe('the challenges with task parts', () => {
    test('the samples have them', () => {
        expect(withParts.map((c) => c.id)).toEqual(
            expect.arrayContaining([
                'blocks-l1-click-say',
                'chat-l2-timer',
                'chat-l3-local-message',
                'chat-l4-send-once',
                'chat-l5-stamp',
            ]),
        );
    });

    test.each(withParts.map((c) => [c.id, c]))('%s: the parts are well formed and make the goal', (id, challenge) => {
        expect(validateTaskParts(challenge.taskParts)).toEqual([]);
        expect(validateGoal(challenge.goal)).toEqual([]);
        expect(challenge.goal).toEqual(goalFromTaskParts(challenge.taskParts));
    });

    // A6: 言葉は、その言語・その役の課題の文にちょうど 1 回あり、ほかの言葉と重ならない
    test.each(
        withParts.flatMap((c) => rolesOf(c).flatMap((role) => LOCALES.map((locale) => [c.id, role, locale, c]))),
    )('%s (%s, %s): every phrase is in the task text just once', (id, role, locale, original) => {
        const challenge = challengeForRole(original, role);
        const text = taskTextOf(challenge, locale);
        challenge.taskParts.forEach((part) => {
            expect({ words: part.words[locale], count: text.split(part.words[locale]).length - 1 }).toEqual({
                words: part.words[locale],
                count: 1,
            });
        });
        const places = locateTaskParts(challenge.taskParts, text, locale);
        expect(places).toHaveLength(challenge.taskParts.length);
        places.slice(1).forEach((place, i) => {
            expect(place.start).toBeGreaterThanOrEqual(places[i].start + places[i].words.length);
        });
    });

    // A4: どの条件がそろっているかを全部の組み合わせで変えて、「できた！」と印がいつも食い違わない
    test.each(withParts.map((c) => [c.id, c]))(
        '%s: one phrase is marked exactly while the goal is not satisfied',
        (id, challenge) => {
            // anyOf は、中の条件を 1 つずつ変える
            const leavesOf = (condition) =>
                condition.type === 'anyOf' ? condition.options.flat().flatMap(leavesOf) : [condition];
            const conditions = challenge.goal.flatMap(leavesOf);
            expect(conditions.length).toBeLessThanOrEqual(12);
            const text = taskTextOf(challenge, 'ja');
            // 組み合わせは 4000 を超えることがあるので、食い違ったものだけを集めて、最後に 1 回確かめる
            const wrong = [];
            for (let mask = 0; mask < 2 ** conditions.length; mask += 1) {
                const isMet = (condition) => Math.floor(mask / 2 ** conditions.indexOf(condition)) % 2 === 1;
                const isSatisfied = (condition) =>
                    condition.type === 'anyOf'
                        ? condition.options.some((option) => option.every(isSatisfied))
                        : isMet(condition);
                const done = createTaskPartsTracker(challenge.taskParts, isMet).update(null, null);
                const marked = firstUnfinishedPart(challenge.taskParts, done, text, 'ja');
                if ((marked === null) !== challenge.goal.every(isSatisfied)) wrong.push({ mask, marked });
                if (marked !== null && done[marked] !== false) wrong.push({ mask, marked, done });
            }
            expect(wrong).toEqual([]);
        },
    );

    test.each(withParts.map((c) => [c.id, c]))('%s: nothing is done before the student starts', (id, challenge) => {
        const done = createTaskPartsTracker(challenge.taskParts).update(createFacts(), emptySnapshot());
        expect(done).toEqual(challenge.taskParts.map(() => false));
    });
});

describe('the order of the task parts', () => {
    // GA の not_yet_view の page は、この順の番号
    test.each(withParts.map((challenge) => [challenge.id, challenge]))(
        '%s: the parts are in the order of the Japanese text',
        (_id, challenge) => {
            const places = locateTaskParts(challenge.taskParts, taskTextOf(challenge, 'ja'), 'ja');
            expect(places.map(({ index }) => index)).toEqual(challenge.taskParts.map((_, index) => index));
        },
    );
});

describe('splitTaskText', () => {
    const word = (text) => ({ words: { ja: text, 'ja-Hira': text, en: text }, goal: [] });

    test('cuts the text at the phrases without losing a letter', () => {
        const text = 'ネコを足して、\n押したら言おう';
        const pieces = splitTaskText([word('押したら'), word('足して')], text, 'ja');
        expect(pieces).toEqual([
            { text: 'ネコを', index: null },
            { text: '足して', index: 1 },
            { text: '、\n', index: null },
            { text: '押したら', index: 0 },
            { text: '言おう', index: null },
        ]);
        expect(pieces.map((piece) => piece.text).join('')).toBe(text);
    });

    test('leaves out a phrase that is not in the text or overlaps another', () => {
        const text = '足して言おう';
        const pieces = splitTaskText([word('足して'), word('して言'), word('無い')], text, 'ja');
        expect(pieces.map((piece) => piece.text).join('')).toBe(text);
        expect(pieces.map((piece) => piece.index)).toEqual([0, null]);
    });
});

describe('firstUnfinishedPart', () => {
    const clickSay = () => findChallenge('blocks-l1-click-say').challenge;

    test('goes by the place in the text of the language, not by the order of the array', () => {
        const { taskParts } = clickSay();
        const none = taskParts.map(() => false);
        const words = (locale, done) => {
            const index = firstUnfinishedPart(taskParts, done, MESSAGES[locale][clickSay().task.id], locale);
            return index === null ? null : taskParts[index].words[locale];
        };
        expect(words('ja', none)).toBe('好きなコスチュームを足して');
        const costumeDone = taskParts.map((p) => p.words.ja === '好きなコスチュームを足して');
        // 英語の文では「押したら」がいちばん後ろ
        expect(words('ja', costumeDone)).toBe('押したら');
        expect(words('en', costumeDone)).toBe('say "Hello!"');
        expect(
            words(
                'ja',
                taskParts.map(() => true),
            ),
        ).toBeNull();
    });

    test('finds the phrases of the language the text is written in, and never loses an unfinished one', () => {
        const { taskParts, task } = clickSay();
        const none = taskParts.map(() => false);
        // 訳の無い言語では、課題の文は別の言語で出る
        expect(firstUnfinishedPart(taskParts, none, ja[task.id], 'fr')).toBe(0);
        // 文の中に見つからなくても、まだの言葉があれば null にしない
        expect(firstUnfinishedPart(taskParts, none, 'nothing here', 'ja')).not.toBeNull();
    });

    test('marks the same phrase for the swapped role', () => {
        const original = findChallenge('chat-l4-send-once').challenge;
        const swapped = challengeForRole(original, ROLES.SHIMACAT);
        const text = taskTextOf(swapped, 'ja');
        const done = swapped.taskParts.map((_, i) => i === 0);
        expect(swapped.taskParts[firstUnfinishedPart(swapped.taskParts, done, text, 'ja')].words.ja).toBe(
            'シマネコが「メッセージを入力」と聞き',
        );
        // 条件は両方の役の名前をもう通すので、入れかえない
        swapped.taskParts.forEach((part, i) => expect(part.goal).toBe(original.taskParts[i].goal));
        expect(swapped.goal).toBe(original.goal);
    });
});

describe('createTaskPartsTracker', () => {
    const say = { type: 'uses', trigger: FLAG, blocks: ['looks_say'] };
    const words = (text) => ({ ja: text, 'ja-Hira': text, en: text });

    test('remembers what was done once, even after the record of the run is gone', () => {
        const tracker = createTaskPartsTracker([{ words: words('a'), goal: [say] }]);
        const facts = createFacts();
        recordExecution(facts, startRun(facts, { trigger: FLAG }), 'looks_say');
        expect(tracker.update(facts, emptySnapshot())).toEqual([true]);
        for (let i = 0; i < 205; i += 1) {
            recordExecution(facts, startRun(facts, { trigger: FLAG }), 'motion_movesteps');
        }
        expect(evaluateGoal([say], facts, emptySnapshot()).satisfied).toBe(false);
        expect(tracker.update(facts, emptySnapshot())).toEqual([true]);
    });

    test('looks at the project as it is now for variables, costumes and `not`', () => {
        const variable = { type: 'variable', name: 'x', value: 1 };
        const never = { type: 'uses', not: true, trigger: FLAG, blocks: ['looks_hide'] };
        const tracker = createTaskPartsTracker([
            { words: words('a'), goal: [variable] },
            { words: words('b'), goal: [never] },
        ]);
        const facts = createFacts();
        const x = (value) => emptySnapshot({ variables: [{ name: 'x', type: '', value, isStage: true }] });
        expect(tracker.update(facts, x(1))).toEqual([true, true]);
        recordExecution(facts, startRun(facts, { trigger: FLAG }), 'looks_hide');
        expect(tracker.update(facts, x(0))).toEqual([false, false]);
    });

    test('remembers each condition inside anyOf by the same rule', () => {
        const anyOf = {
            type: 'anyOf',
            options: [[say, { type: 'sprites', min: 2 }], [{ type: 'sprites', min: 9 }]],
        };
        const tracker = createTaskPartsTracker([{ words: words('a'), goal: [anyOf] }]);
        const facts = createFacts();
        recordExecution(facts, startRun(facts, { trigger: FLAG }), 'looks_say');
        expect(tracker.update(facts, emptySnapshot())).toEqual([false]);
        facts.runs.length = 0;
        expect(tracker.update(facts, emptySnapshot({ spriteCount: 2 }))).toEqual([true]);
        expect(tracker.update(facts, emptySnapshot({ spriteCount: 1 }))).toEqual([false]);
    });
});

describe('what the four samples ask for', () => {
    const doneWords = (id, facts, snapshot) => {
        const { taskParts } = findChallenge(id).challenge;
        const done = createTaskPartsTracker(taskParts).update(facts, snapshot);
        return taskParts.filter((_, i) => done[i]).map((p) => p.words.ja);
    };
    const satisfied = (id, facts, snapshot) =>
        evaluateGoal(findChallenge(id).challenge.goal, facts, snapshot).satisfied;
    const costumes = (count) =>
        emptySnapshot({
            baselineCostumes: { cat: { isStage: false, count: 2, current: 0 } },
            costumes: { cat: { isStage: false, count, current: 1 } },
        });

    test.each([
        ['looks_sayforsecs', 'looks_nextcostume'],
        ['looks_say', 'looks_nextcostume'],
        ['looks_sayforsecs', 'looks_switchcostumeto'],
    ])('1-3 passes with %s and %s', (sayOpcode, costumeOpcode) => {
        const facts = createFacts();
        recordStart(facts, { trigger: CLICKED, targetId: 'cat' });
        const run = startRun(facts, { trigger: CLICKED, targetId: 'cat' });
        recordExecution(facts, run, sayOpcode, { MESSAGE: 'x' });
        recordExecution(facts, run, costumeOpcode);
        expect(satisfied('blocks-l1-click-say', facts, costumes(3))).toBe(true);
        expect(satisfied('blocks-l1-click-say', facts, costumes(2))).toBe(false);
    });

    test('1-3 tells the trigger from the actions', () => {
        const facts = createFacts();
        recordStart(facts, { trigger: CLICKED, targetId: 'cat' });
        // ハットだけ
        expect(doneWords('blocks-l1-click-say', facts, costumes(3))).toEqual([
            '好きなコスチュームを足して',
            '押したら',
        ]);
    });

    test.each(['looks_say', 'looks_sayforsecs'])('2-2 needs %s after the wait', (sayOpcode) => {
        const play = (order) => {
            const facts = createFacts();
            const run = startRun(facts, { trigger: FLAG, targetId: 'cat' });
            const args = {
                operator_gt: { OPERAND1: 11, OPERAND2: 10 },
                [sayOpcode]: { MESSAGE: '10秒たったよ' },
            };
            order.forEach((opcode) => recordExecution(facts, run, opcode, args[opcode]));
            recordSay(facts, { targetId: 'cat', text: '10秒たったよ', run });
            return satisfied('chat-l2-timer', facts, emptySnapshot());
        };
        const wait = ['control_wait_until', 'sensing_timer', 'operator_gt'];
        expect(play(['sensing_resettimer', ...wait, sayOpcode])).toBe(true);
        expect(play(['sensing_resettimer', sayOpcode, ...wait])).toBe(false);
        expect(play([...wait, 'sensing_resettimer', sayOpcode])).toBe(false);
    });

    // 3-1 は 1 台の中で送るので、変数の名前・秒の有無・送るブロックがちがっても正しく動く
    const localMessage = ({ value = 'hello', name = 'メモ', sayOpcode = 'looks_say', reads = true } = {}) => {
        const facts = createFacts();
        const flagRun = startRun(facts, { trigger: FLAG, targetId: 'rabbit' });
        recordExecution(facts, flagRun, 'sensing_askandwait', { QUESTION: 'q' });
        recordAnswer(facts, 'hello');
        recordExecution(facts, flagRun, 'data_setvariableto', { VARIABLE: name, VALUE: value });
        recordExecution(facts, flagRun, 'event_broadcastandwait', { BROADCAST_OPTION: 'm' });
        const received = {
            trigger: { hat: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: 'm' } },
            targetId: 'cat',
        };
        recordStart(facts, received);
        const run = startRun(facts, received);
        if (reads) recordExecution(facts, run, 'data_variable', { VARIABLE: name });
        recordExecution(facts, run, sayOpcode, { MESSAGE: value });
        recordSay(facts, { targetId: 'cat', text: value, variables: { [name]: value }, run });
        const snapshot = emptySnapshot({
            spriteCount: 2,
            variables: [{ name, type: '', value, isStage: true }],
        });
        return [facts, snapshot];
    };

    test('3-1 passes with another variable name, without seconds, and with "broadcast and wait"', () => {
        expect(satisfied('chat-l3-local-message', ...localMessage())).toBe(true);
        expect(satisfied('chat-l3-local-message', ...localMessage({ sayOpcode: 'looks_sayforsecs' }))).toBe(true);
        expect(satisfied('chat-l3-local-message', ...localMessage({ reads: false }))).toBe(false);
    });

    test('3-1 points at the variable when the answer was not put into it', () => {
        expect(doneWords('chat-l3-local-message', ...localMessage({ value: '0' }))).toEqual([
            'ライブラリからシマネコを足そう',
            'シマラビが「メッセージを入力」と聞き',
            'メッセージ「シマラビのメッセージ」を送る',
            'シマネコは、そのメッセージを受け取ったら',
        ]);
    });
});

describe('validateTaskParts / defineChallenge', () => {
    const goal = [{ type: 'sprites', min: 2 }];

    test('reports the phrases that are missing and the conditions that are wrong', () => {
        expect(validateTaskParts([])).toEqual(['taskParts must be a non-empty array']);
        expect(
            validateTaskParts([
                { words: { ja: 'あ', en: 'a' }, goal },
                { words: { ja: 'い', 'ja-Hira': 'い', en: 'b' }, goal: [] },
            ]),
        ).toEqual([
            'taskParts[0]: words.ja-Hira is required',
            'taskParts[1]: goal must be a non-empty array of conditions',
        ]);
    });

    test('a challenge has only one judgement: taskParts or goal', () => {
        const taskParts = [{ words: { ja: 'あ', 'ja-Hira': 'あ', en: 'a' }, goal }];
        expect(defineChallenge({ id: 'x', taskParts }).goal).toEqual(goal);
        expect(defineChallenge({ id: 'x', goal }).taskParts).toBeNull();
        expect(() => defineChallenge({ id: 'x', taskParts, goal })).toThrow('taskParts');
    });

    test('a condition shared by two phrases is in the goal once', () => {
        const words = { ja: 'あ', 'ja-Hira': 'あ', en: 'a' };
        expect(
            goalFromTaskParts([
                { words, goal },
                { words, goal },
            ]),
        ).toEqual(goal);
    });
});
