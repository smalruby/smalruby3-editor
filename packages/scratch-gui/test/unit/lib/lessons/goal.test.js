/**
 * Unit tests for the lesson goal evaluation (src/lib/lessons/goal.js).
 * VM events are replaced by recording facts directly.
 */
import {
    clearBoardSensors,
    compareValues,
    createFacts,
    evaluateGoal,
    forgetSenders,
    matchValue,
    recordAnswer,
    recordBoardEntry,
    recordCheck,
    recordExecution,
    recordRubyEdit,
    recordSay,
    recordStart,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';

const key = (k, extra = {}) => ({ hat: 'event_whenkeypressed', fields: { KEY_OPTION: k }, ...extra });
const clicked = { hat: 'event_whenthisspriteclicked', fields: {} };
const flag = { hat: 'event_whenflagclicked', fields: {} };
const received = (message) => ({ hat: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: message } });

/**
 * Record one script run.
 * @param {object} facts - facts.
 * @param {object} trigger - hat description.
 * @param {Array} ops - [opcode, args?][] in execution order.
 * @param {object} [target] - {targetId, isStage}.
 * @returns {object} the run.
 */
const run = (facts, trigger, ops, target = { targetId: 'cat', isStage: false }) => {
    const r = startRun(facts, { trigger, ...target });
    ops.forEach(([opcode, args]) => recordExecution(facts, r, opcode, args));
    return r;
};

const snapshot = (overrides = {}) => ({
    spriteCount: 1,
    costumes: { cat: { isStage: false, count: 2 }, stage: { isStage: true, count: 1 } },
    baselineCostumes: { cat: { isStage: false, count: 2 }, stage: { isStage: true, count: 1 } },
    variables: [],
    isExtensionLoaded: () => false,
    ...overrides,
});

const satisfied = (goal, facts, snap = snapshot()) => evaluateGoal(goal, facts, snap).satisfied;

describe('matchValue / compareValues', () => {
    test('compares numbers numerically even when given as strings', () => {
        expect(compareValues('10', 9)).toBeGreaterThan(0);
        expect(compareValues('7', 7)).toBe(0);
        expect(compareValues('abc', 'ABC')).toBe(0);
    });

    test('plain value means equality, object means operators', () => {
        expect(matchValue(7, '7')).toBe(true);
        expect(matchValue('７', 7)).toBe(false);
        expect(matchValue({ gte: 3 }, 3)).toBe(true);
        expect(matchValue({ gte: 3 }, 2)).toBe(false);
        expect(matchValue({ gt: 0 }, '10')).toBe(true);
        expect(matchValue({ lt: 0 }, '-10')).toBe(true);
        expect(matchValue({ ne: 7 }, 8)).toBe(true);
        expect(matchValue({ includes: '秒' }, '3.2秒でした')).toBe(true);
        expect(matchValue({ matches: '^\\d' }, '3秒')).toBe(true);
        expect(matchValue(/秒/, '3秒')).toBe(true);
        expect(matchValue(undefined, 'anything')).toBe(true);
        expect(matchValue({ unknown: 1 }, 1)).toBe(false);
    });
});

describe('uses', () => {
    test('is satisfied when every block ran in a script started by the trigger', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenkeypressed', key: 'space' },
                blocks: ['sound_playuntildone', 'sound_play'],
            },
        ];
        const facts = createFacts();
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, key('space'), [['sound_playuntildone', { SOUND_MENU: 'Meow' }]]);
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, key('space'), [['sound_play', { SOUND_MENU: 'Owl' }]]);
        // Entries may be satisfied by different runs of the same trigger (two scripts are fine).
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('ignores scripts started from another trigger or by clicking the script', () => {
        const goal = [
            { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: ['sound_play'] },
        ];
        const facts = createFacts();
        run(facts, key('a'), [['sound_play']]);
        run(facts, flag, [['sound_play']]);
        run(facts, key('space', { stackClick: true }), [['sound_play']]);
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, key('SPACE'), [['sound_play']]);
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('accepts "any key" scripts for a key trigger', () => {
        const goal = [
            { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: ['sound_play'] },
        ];
        const facts = createFacts();
        run(facts, key('any'), [['sound_play']]);
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('no trigger means any hat-started script', () => {
        const goal = [{ type: 'uses', blocks: ['sound_play'] }];
        const facts = createFacts();
        run(facts, key('a', { stackClick: true }), [['sound_play']]);
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, flag, [['sound_play']]);
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('count is per run of the script', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenkeypressed', key: '1', target: 'stage' },
                blocks: ['control_repeat', { opcode: 'looks_switchbackdropto', count: 6 }],
            },
        ];
        const facts = createFacts();
        const stage = { targetId: 'stage', isStage: true };
        const three = [['control_repeat'], ...Array(3).fill(['looks_switchbackdropto', { BACKDROP: 'Canyon' }])];
        run(facts, key('1'), three, stage);
        run(facts, key('1'), three, stage);
        expect(satisfied(goal, facts)).toBe(false);
        const six = [['control_repeat'], ...Array(6).fill(['looks_switchbackdropto', { BACKDROP: 'Arctic' }])];
        run(facts, key('1'), six, { targetId: 'cat', isStage: false });
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, key('1'), six, stage);
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('args matchers look at the values the block ran with', () => {
        const goal = [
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
        ];
        const facts = createFacts();
        run(facts, key('up arrow'), [['motion_changeyby', { DY: '10' }]]);
        run(facts, key('down arrow'), [['motion_changeyby', { DY: '10' }]]);
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, key('down arrow'), [['motion_changeyby', { DY: -10 }]]);
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('distinct counts different argument values in one run', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenflagclicked' },
                blocks: ['sensing_touchingobject', { opcode: 'looks_say', distinct: 'MESSAGE', count: 2 }],
            },
        ];
        const facts = createFacts();
        const r = run(facts, flag, [
            ['control_forever'],
            ['sensing_touchingobject', { TOUCHINGOBJECTMENU: '_mouse_' }],
            ['looks_say', { MESSAGE: 'さわってみて' }],
            ['sensing_touchingobject', { TOUCHINGOBJECTMENU: '_mouse_' }],
            ['looks_say', { MESSAGE: 'さわってみて' }],
        ]);
        expect(satisfied(goal, facts)).toBe(false);
        recordExecution(facts, r, 'looks_say', { MESSAGE: 'くすぐったい！' });
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('order requires the first executions to happen in that order within one run', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenthisspriteclicked' },
                blocks: ['sensing_resettimer', 'sensing_askandwait'],
                order: ['sensing_resettimer', 'sensing_askandwait'],
            },
        ];
        const facts = createFacts();
        run(facts, clicked, [['sensing_askandwait', { QUESTION: 'name?' }], ['sensing_resettimer']]);
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, clicked, [['sensing_resettimer'], ['sensing_askandwait', { QUESTION: 'name?' }]]);
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('sentBy other requires the message to come from another target', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                blocks: ['looks_sayforsecs'],
            },
        ];
        const facts = createFacts();
        run(facts, clicked, [['event_broadcast', { BROADCAST_OPTION: 'あいさつ' }]], {
            targetId: 'cat',
            isStage: false,
        });
        run(facts, received('あいさつ'), [['looks_sayforsecs', { MESSAGE: 'やあ！', SECS: 2 }]], {
            targetId: 'cat',
            isStage: false,
        });
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, received('あいさつ'), [['looks_sayforsecs', { MESSAGE: 'やあ！', SECS: 2 }]], {
            targetId: 'penguin',
            isStage: false,
        });
        expect(satisfied(goal, facts)).toBe(true);
    });

    // メッシュでほかのノード（練習相手）から届いた合図は「送る」のブロックを通らないので、送り手が記録されない（#1645）
    test('sentBy remote requires a message that no script of this project sent', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenbroadcastreceived', message: 'シマネコがよんだ', sentBy: 'remote' },
                blocks: ['looks_sayforsecs'],
            },
        ];
        const facts = createFacts();
        run(facts, clicked, [['event_broadcast', { BROADCAST_OPTION: 'シマネコがよんだ' }]], {
            targetId: 'shimacat',
            isStage: false,
        });
        run(facts, received('シマネコがよんだ'), [['looks_sayforsecs', { MESSAGE: '既読', SECS: 2 }]], {
            targetId: 'shimaraby',
            isStage: false,
        });
        expect(satisfied(goal, facts)).toBe(false);
        const fromPartner = createFacts();
        run(fromPartner, received('シマネコがよんだ'), [['looks_sayforsecs', { MESSAGE: '既読', SECS: 2 }]], {
            targetId: 'shimaraby',
            isStage: false,
        });
        expect(satisfied(goal, fromPartner)).toBe(true);
    });

    test('notEchoed fails while this project receives the message and nobody else has sent it (#5934)', () => {
        const goal = [{ type: 'notEchoed', message: ['Theirs'], from: ['Mine', 'Theirs'] }];
        const receiving = (...receivedMessages) => snapshot({ receivedMessages });
        const facts = createFacts();
        expect(satisfied(goal, facts, receiving('Mine'))).toBe(true);
        expect(satisfied(goal, facts, receiving('theirs'))).toBe(false);
        // 自分で送った合図・ハットを押して動かしたものは、相手からの合図ではない
        recordStart(facts, { trigger: { ...received('Theirs'), stackClick: true }, targetId: 'cat' });
        run(facts, clicked, [['event_broadcast', { BROADCAST_OPTION: 'Theirs' }]]);
        recordStart(facts, { trigger: received('Theirs'), targetId: 'cat' });
        expect(satisfied(goal, facts, receiving('Theirs'))).toBe(false);
        recordStart(facts, { trigger: received('Mine'), targetId: 'cat' });
        expect(satisfied(goal, facts, receiving('Theirs'))).toBe(true);
        expect(validateGoal(goal)).toEqual([]);
        expect(validateGoal([{ type: 'notEchoed' }])).toEqual([
            'goal[0]: notEchoed.message must be a message name or an array of names',
        ]);
    });

    test('notEchoed with sending fails only while this project both sends and receives the message (#5934)', () => {
        const goal = [
            { type: 'notEchoed', message: ['Theirs', 'theirs_en'], from: ['Mine', 'Theirs'], sending: true },
        ];
        const project = (sentMessages, receivedMessages) => snapshot({ sentMessages, receivedMessages });
        const facts = createFacts();
        expect(satisfied(goal, facts, project(['Mine'], ['Theirs']))).toBe(true);
        expect(satisfied(goal, facts, project(['theirs_en'], ['Theirs']))).toBe(true);
        expect(satisfied(goal, facts, project(['Mine', 'theirs'], ['Theirs']))).toBe(false);
        recordStart(facts, { trigger: received('Theirs'), targetId: 'cat' });
        expect(satisfied(goal, facts, project(['Theirs'], ['Theirs']))).toBe(true);
        expect(validateGoal(goal)).toEqual([]);
        expect(validateGoal([{ ...goal[0], sending: 'yes' }])).toEqual([
            'goal[0]: notEchoed.sending must be true or false',
        ]);
    });

    test('uses with not looks at the newest run of the trigger only (#1645)', () => {
        const goal = [
            {
                type: 'uses',
                not: true,
                trigger: { hat: 'event_whenflagclicked' },
                blocks: [{ opcode: 'data_setvariableto', args: { VALUE: /^ばか$/ } }],
            },
        ];
        const facts = createFacts();
        expect(satisfied(goal, facts)).toBe(true);
        run(facts, flag, [['data_setvariableto', { VARIABLE: 'シマラビのメッセージ', VALUE: 'こんにちは' }]]);
        expect(satisfied(goal, facts)).toBe(true);
        run(facts, flag, [['data_setvariableto', { VARIABLE: 'シマラビのメッセージ', VALUE: 'ばか' }]]);
        expect(satisfied(goal, facts)).toBe(false);
        // ほかのきっかけの実行は見ない
        run(facts, clicked, [['data_setvariableto', { VARIABLE: 'シマラビのメッセージ', VALUE: 'やあ' }]]);
        expect(satisfied(goal, facts)).toBe(false);
        // 直して旗を押し直した（新しい実行）
        run(facts, flag, [['data_setvariableto', { VARIABLE: 'シマラビのメッセージ', VALUE: 'またね' }]]);
        expect(satisfied(goal, facts)).toBe(true);
        expect(validateGoal([{ ...goal[0], not: 'yes' }])).toEqual(['goal[0]: uses.not must be true or false']);
        expect(validateGoal([{ type: 'said', text: 'a', not: true }])).toEqual(['goal[0]: not is only for uses']);
    });

    test('sentBy other also counts the mesh broadcast-with-value block as the sender', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                blocks: ['looks_sayforsecs'],
            },
        ];
        const facts = createFacts();
        run(facts, clicked, [['meshV2_broadcastWithValue', { BROADCAST_OPTION: 'あいさつ', VALUE: 'hi' }]], {
            targetId: 'cat',
            isStage: false,
        });
        run(facts, received('あいさつ'), [['looks_sayforsecs', { MESSAGE: 'やあ！', SECS: 2 }]], {
            targetId: 'penguin',
            isStage: false,
        });
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('message trigger matches the received message name case-insensitively', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenbroadcastreceived', message: 'hello' },
                blocks: ['looks_say'],
            },
        ];
        const facts = createFacts();
        run(facts, received('bye'), [['looks_say', { MESSAGE: 'x' }]]);
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, received('Hello'), [['looks_say', { MESSAGE: 'x' }]]);
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('message trigger can be a list of names (either role of a pair, any locale)', () => {
        const goal = [
            {
                type: 'uses',
                trigger: {
                    hat: 'event_whenbroadcastreceived',
                    message: ['シマネコのメッセージ', 'シマラビのメッセージ', 'shimacat_message'],
                },
                blocks: ['looks_say'],
            },
        ];
        const facts = createFacts();
        run(facts, received('ほかのメッセージ'), [['looks_say', { MESSAGE: 'x' }]]);
        expect(satisfied(goal, facts)).toBe(false);
        // シマネコの役の人は、名前を入れかえて「シマラビのメッセージ」を受け取る
        run(facts, received('シマラビのメッセージ'), [['looks_say', { MESSAGE: 'x' }]]);
        expect(satisfied(goal, facts)).toBe(true);

        const en = createFacts();
        run(en, received('Shimacat_Message'), [['looks_say', { MESSAGE: 'x' }]]);
        expect(satisfied(goal, en)).toBe(true);
    });

    test('validateGoal accepts a message name or a list of names and rejects anything else', () => {
        const uses = (message) => [
            { type: 'uses', trigger: { hat: 'event_whenbroadcastreceived', message }, blocks: ['looks_say'] },
        ];
        expect(validateGoal(uses('hello'))).toEqual([]);
        expect(validateGoal(uses(['hello', 'こんにちは']))).toEqual([]);
        expect(validateGoal(uses([]))).toEqual([
            'goal[0]: trigger.message must be a message name or an array of names',
        ]);
        expect(validateGoal(uses([1]))).toEqual([
            'goal[0]: trigger.message must be a message name or an array of names',
        ]);
    });

    test('keeps only the newest runs so a long session stays bounded', () => {
        const facts = createFacts();
        for (let i = 0; i < 250; i += 1) run(facts, flag, [['looks_say', { MESSAGE: String(i) }]]);
        expect(facts.runs.length).toBe(200);
        expect(facts.runs[0].ops.looks_say.argsSeen.values().next().value.args.MESSAGE).toBe('50');
    });
});

describe('said', () => {
    test('text can be an exact string or a RegExp', () => {
        const facts = createFacts();
        recordSay(facts, { targetId: 'cat', text: 'こんにちは！' });
        expect(satisfied([{ type: 'said', text: 'こんにちは！' }], facts)).toBe(true);
        expect(satisfied([{ type: 'said', text: 'こんにちは' }], facts)).toBe(false);
        expect(satisfied([{ type: 'said', text: /こんにちは/ }], facts)).toBe(true);
    });

    test('empty text (clearing the bubble) is not recorded', () => {
        const facts = createFacts();
        recordSay(facts, { targetId: 'cat', text: '' });
        expect(facts.says).toEqual([]);
    });

    test('equalsAnswer compares the text with the latest answer', () => {
        const facts = createFacts();
        recordSay(facts, { targetId: 'cat', text: 'たろう' });
        expect(satisfied([{ type: 'said', equalsAnswer: true }], facts)).toBe(false);
        recordAnswer(facts, 'たろう');
        recordSay(facts, { targetId: 'cat', text: 'たろう' });
        expect(satisfied([{ type: 'said', equalsAnswer: true }], facts)).toBe(true);
    });

    test('answer matcher looks at the answer given before the say', () => {
        const goal = [
            { type: 'said', text: '正解です', answer: { eq: 7 } },
            { type: 'said', text: 'ちがいます', answer: { ne: 7 } },
        ];
        const facts = createFacts();
        recordSay(facts, { targetId: 'cat', text: 'ちがいます' }); // no answer yet
        recordAnswer(facts, '7');
        recordSay(facts, { targetId: 'cat', text: '正解です' });
        expect(satisfied(goal, facts)).toBe(false);
        recordAnswer(facts, '8');
        recordSay(facts, { targetId: 'cat', text: 'ちがいます' });
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('equalsVariable compares the text with the variable value at that time', () => {
        const facts = createFacts();
        recordSay(facts, { targetId: 'cat', text: 2, variables: { 回数: 3 } });
        expect(satisfied([{ type: 'said', equalsVariable: '回数' }], facts)).toBe(false);
        recordSay(facts, { targetId: 'cat', text: 3, variables: { 回数: 3 } });
        expect(satisfied([{ type: 'said', equalsVariable: '回数' }], facts)).toBe(true);
    });

    // 言った時点の変数の値（「くじが 1 のとき大吉」）と、変数と答えが同じか（「同じならあいこ」）を見る（#1642）
    test('variable checks the variable value at the time it was said', () => {
        const facts = createFacts();
        const big = [{ type: 'said', text: '大吉', variable: { name: ['くじ', 'fortune'], value: 1 } }];
        recordSay(facts, { targetId: 'cat', text: '大吉', variables: { くじ: 2 } });
        expect(satisfied(big, facts)).toBe(false);
        recordSay(facts, { targetId: 'cat', text: '小吉', variables: { くじ: 1 } });
        expect(satisfied(big, facts)).toBe(false);
        recordSay(facts, { targetId: 'cat', text: '大吉', variables: { fortune: 1 } });
        expect(satisfied(big, facts)).toBe(true);
        // 変数が無ければ合わない
        expect(satisfied([{ type: 'said', text: '大吉', variable: { name: 'ない', value: 1 } }], facts)).toBe(false);
    });

    test('variable.equalsAnswer compares the variable with the last answer (true: same, false: different)', () => {
        const same = [{ type: 'said', text: 'あいこ', variable: { name: '手', equalsAnswer: true } }];
        const differ = [{ type: 'said', text: '勝負あり', variable: { name: '手', equalsAnswer: false } }];
        const facts = createFacts();
        // まだ答えていなければどちらも合わない
        recordSay(facts, { targetId: 'cat', text: 'あいこ', variables: { 手: 0 } });
        recordSay(facts, { targetId: 'cat', text: '勝負あり', variables: { 手: 0 } });
        expect(satisfied(same, facts)).toBe(false);
        expect(satisfied(differ, facts)).toBe(false);
        recordAnswer(facts, '1');
        recordSay(facts, { targetId: 'cat', text: 'あいこ', variables: { 手: 0 } });
        recordSay(facts, { targetId: 'cat', text: '勝負あり', variables: { 手: 1 } });
        expect(satisfied(same, facts)).toBe(false);
        expect(satisfied(differ, facts)).toBe(false);
        recordSay(facts, { targetId: 'cat', text: 'あいこ', variables: { 手: 1 } });
        recordSay(facts, { targetId: 'cat', text: '勝負あり', variables: { 手: 2 } });
        expect(satisfied(same, facts)).toBe(true);
        expect(satisfied(differ, facts)).toBe(true);
    });

    test('validateGoal checks said.variable', () => {
        expect(validateGoal([{ type: 'said', variable: { name: ['くじ', 'fortune'], value: { ne: 1 } } }])).toEqual(
            [],
        );
        expect(validateGoal([{ type: 'said', variable: { name: '手', equalsAnswer: false } }])).toEqual([]);
        expect(validateGoal([{ type: 'said', variable: { name: '手' } }])).toEqual([
            'goal[0]: said.variable needs value or equalsAnswer',
        ]);
        // 名前を書かなければ、言ったスクリプトが値を入れた変数を見る
        expect(validateGoal([{ type: 'said', variable: { value: 1 } }])).toEqual([]);
        expect(validateGoal([{ type: 'said', variable: { name: 3, value: 1 } }])).toEqual([
            'goal[0]: said.variable.name must be a variable name or an array of names',
        ]);
        expect(validateGoal([{ type: 'said', variable: { name: '手', value: [1], equalsAnswer: 'yes' } }])).toEqual([
            'goal[0]: said.variable.value must be a matcher',
            'goal[0]: said.variable.equalsAnswer must be true or false',
        ]);
    });

    test('target restricts who said it', () => {
        const facts = createFacts();
        recordSay(facts, { targetId: 'stage', isStage: true, text: 'hi' });
        expect(satisfied([{ type: 'said', text: 'hi', target: 'sprite' }], facts)).toBe(false);
        expect(satisfied([{ type: 'said', text: 'hi', target: 'stage' }], facts)).toBe(true);
    });
});

describe('result conditions on the snapshot', () => {
    test('variable prefers the stage variable and uses a matcher', () => {
        const goal = [{ type: 'variable', name: '回数', value: { gte: 3 } }];
        const facts = createFacts();
        expect(satisfied(goal, facts, snapshot({ variables: [] }))).toBe(false);
        expect(
            satisfied(goal, facts, snapshot({ variables: [{ name: '回数', type: '', value: 2, isStage: true }] })),
        ).toBe(false);
        expect(
            satisfied(
                goal,
                facts,
                snapshot({
                    variables: [
                        { name: '回数', type: '', value: 1, isStage: false },
                        { name: '回数', type: '', value: 3, isStage: true },
                    ],
                }),
            ),
        ).toBe(true);
    });

    test('list checks length and that items came from answers', () => {
        const goal = [{ type: 'list', name: 'トーク', length: { gte: 3 }, itemsFromAnswers: true }];
        const facts = createFacts();
        ['a', 'b', 'c'].forEach((answer) => recordAnswer(facts, answer));
        const list = (value) => snapshot({ variables: [{ name: 'トーク', type: 'list', value, isStage: true }] });
        expect(satisfied(goal, facts, list(['a', 'b']))).toBe(false);
        expect(satisfied(goal, facts, list(['a', 'b', 'typed']))).toBe(false);
        expect(satisfied(goal, facts, list(['a', 'b', 'c']))).toBe(true);
    });

    describe('list wrongAnswers (#2849)', () => {
        const goal = [
            {
                type: 'list',
                name: 'にがて',
                length: { gte: 1 },
                wrongAnswers: { questions: ['県名', 'prefectures'], answers: ['地方', 'regions'] },
            },
        ];
        const lists = (weak) =>
            snapshot({
                variables: [
                    { name: '県名', type: 'list', value: ['鳥取', '宮城', '香川'], isStage: false },
                    { name: '地方', type: 'list', value: ['中国', '東北', '四国'], isStage: false },
                    { name: 'にがて', type: 'list', value: weak, isStage: false },
                ],
            });
        const ask = (facts, question, answer) => {
            const run = startRun(facts, { trigger: flag, targetId: 'cat' });
            recordExecution(facts, run, 'sensing_askandwait', { QUESTION: question });
            recordAnswer(facts, answer);
        };
        const quiz = (answers) => {
            const facts = createFacts();
            ['鳥取', '宮城', '香川'].forEach((name, i) => ask(facts, `${name}県は何地方？`, answers[i]));
            return facts;
        };

        test('passes when the list holds only the prefectures answered wrong', () => {
            const facts = quiz(['中国', '中国', '四国']);
            expect(satisfied(goal, facts, lists(['宮城']))).toBe(true);
        });

        test('fails when the list also holds a prefecture answered right', () => {
            const facts = quiz(['中国', '中国', '四国']);
            expect(satisfied(goal, facts, lists(['鳥取', '宮城', '香川']))).toBe(false);
            expect(satisfied(goal, facts, lists(['鳥取']))).toBe(false);
        });

        test('looks at the latest answer to each question', () => {
            const facts = quiz(['四国', '中国', '中国']);
            // answered all of them right next time: nothing is weak any more
            ['鳥取', '宮城', '香川'].forEach((name, i) =>
                ask(facts, `${name}県は何地方？`, ['中国', '東北', '四国'][i]),
            );
            expect(satisfied(goal, facts, lists(['鳥取', '宮城', '香川']))).toBe(false);
        });

        test('compares answers like Scratch (case does not matter)', () => {
            const facts = createFacts();
            const en = snapshot({
                variables: [
                    { name: 'prefectures', type: 'list', value: ['Tottori', 'Miyagi'], isStage: false },
                    { name: 'regions', type: 'list', value: ['Chugoku', 'Tohoku'], isStage: false },
                    { name: 'にがて', type: 'list', value: ['Miyagi'], isStage: false },
                ],
            });
            ask(facts, 'Which region is Tottori in?', 'chugoku');
            ask(facts, 'Which region is Miyagi in?', 'Chugoku');
            expect(satisfied(goal, facts, en)).toBe(true);
            const enAll = snapshot({
                ...en,
                variables: en.variables.map((v) =>
                    v.name === 'にがて' ? { ...v, value: ['Tottori', 'Miyagi'] } : v,
                ),
            });
            expect(satisfied(goal, facts, enAll)).toBe(false);
        });

        test('fails for an item that is not a question or was never asked', () => {
            const facts = createFacts();
            ask(facts, '鳥取県は何地方？', '四国');
            expect(satisfied(goal, facts, lists(['鳥取']))).toBe(true);
            expect(satisfied(goal, facts, lists(['鳥取', '宮城']))).toBe(false);
            expect(satisfied(goal, facts, lists(['北海道']))).toBe(false);
        });

        test('does not take a question about a longer name for a name inside it', () => {
            const facts = createFacts();
            const kyoto = (weak) =>
                snapshot({
                    variables: [
                        { name: '県名', type: 'list', value: ['京都', '東京都'], isStage: false },
                        { name: '地方', type: 'list', value: ['近畿', '関東'], isStage: false },
                        { name: 'にがて', type: 'list', value: weak, isStage: false },
                    ],
                });
            ask(facts, '京都府は何地方？', '関東');
            // the question about 東京都 contains 京都 too, and its answer 近畿 is right for 京都
            ask(facts, '東京都は何地方？', '近畿');
            expect(satisfied(goal, facts, kyoto(['京都']))).toBe(true);
            expect(satisfied(goal, facts, kyoto(['京都', '東京都']))).toBe(true);
            ask(facts, '東京都は何地方？', '関東');
            expect(satisfied(goal, facts, kyoto(['東京都']))).toBe(false);
            expect(satisfied(goal, facts, kyoto(['京都']))).toBe(true);
        });

        test('validateGoal checks the shape of wrongAnswers', () => {
            expect(validateGoal(goal)).toEqual([]);
            expect(validateGoal([{ type: 'list', name: 'a', wrongAnswers: { questions: 'q' } }])).toEqual([
                'goal[0]: list.wrongAnswers needs questions and answers (list names)',
            ]);
        });
    });

    test('sprites counts original sprites', () => {
        const goal = [{ type: 'sprites', min: 2 }];
        expect(satisfied(goal, createFacts(), snapshot({ spriteCount: 1 }))).toBe(false);
        expect(satisfied(goal, createFacts(), snapshot({ spriteCount: 2 }))).toBe(true);
    });

    test('costumes compares with the counts when the monitor started', () => {
        const base = { cat: { isStage: false, count: 2 }, stage: { isStage: true, count: 1 } };
        const snap = (costumes) => snapshot({ baselineCostumes: base, costumes });
        expect(satisfied([{ type: 'costumes' }], createFacts(), snap(base))).toBe(false);
        expect(
            satisfied([{ type: 'costumes' }], createFacts(), snap({ ...base, cat: { isStage: false, count: 3 } })),
        ).toBe(true);
        // a sprite added later does not count as "added a costume"
        expect(
            satisfied(
                [{ type: 'costumes' }],
                createFacts(),
                snap({ ...base, penguin: { isStage: false, count: 5 } }),
            ),
        ).toBe(false);
        // backdrops are the stage's costumes
        const twoBackdrops = { ...base, stage: { isStage: true, count: 3 } };
        expect(satisfied([{ type: 'costumes', target: 'stage', added: 2 }], createFacts(), snap(twoBackdrops))).toBe(
            true,
        );
        expect(satisfied([{ type: 'costumes', added: 2 }], createFacts(), snap(twoBackdrops))).toBe(false);
    });

    test('extension asks the snapshot', () => {
        const goal = [{ type: 'extension', id: 'text2speech' }];
        expect(satisfied(goal, createFacts(), snapshot())).toBe(false);
        expect(satisfied(goal, createFacts(), snapshot({ isExtensionLoaded: (id) => id === 'text2speech' }))).toBe(
            true,
        );
    });

    test('an empty goal or unknown condition is never satisfied', () => {
        expect(satisfied([], createFacts())).toBe(false);
        expect(satisfied([{ type: 'nope' }], createFacts())).toBe(false);
    });
});

describe('variable names given as a list (ja-Hira writes 「かいすう」)', () => {
    test('variable matches any of the names', () => {
        const goal = [{ type: 'variable', name: ['回数', 'かいすう'], value: { gte: 3 } }];
        const facts = createFacts();
        expect(
            satisfied(
                goal,
                facts,
                snapshot({ variables: [{ name: 'かいすう', type: '', value: 3, isStage: true }] }),
            ),
        ).toBe(true);
        expect(
            satisfied(goal, facts, snapshot({ variables: [{ name: 'かず', type: '', value: 3, isStage: true }] })),
        ).toBe(false);
    });

    // ja で作った作品を en で開いて「プログラムを入れる」と、「回数」と「count」の両方がある（#1514）
    test('variable passes when any of the names that exist matches, not only the first one', () => {
        const goal = [{ type: 'variable', name: ['回数', 'かいすう', 'count'], value: { gte: 3 } }];
        const both = (a, b) =>
            snapshot({
                variables: [
                    { name: '回数', type: '', value: a, isStage: true },
                    { name: 'count', type: '', value: b, isStage: true },
                ],
            });
        expect(satisfied(goal, createFacts(), both(0, 3))).toBe(true);
        expect(satisfied(goal, createFacts(), both(3, 0))).toBe(true);
        expect(satisfied(goal, createFacts(), both(1, 2))).toBe(false);
    });

    test('list passes when any of the names that exist matches', () => {
        const goal = [{ type: 'list', name: ['トーク', 'talk'], length: { gte: 3 }, itemsFromAnswers: true }];
        const facts = createFacts();
        ['a', 'b', 'c'].forEach((answer) => recordAnswer(facts, answer));
        const lists = snapshot({
            variables: [
                { name: 'トーク', type: 'list', value: [], isStage: true },
                { name: 'talk', type: 'list', value: ['a', 'b', 'c'], isStage: true },
            ],
        });
        expect(satisfied(goal, facts, lists)).toBe(true);
    });

    test('equalsVariable matches any of the names', () => {
        const goal = [{ type: 'said', equalsVariable: ['回数', 'かいすう'] }];
        const facts = createFacts();
        recordSay(facts, { targetId: 'cat', text: 2, variables: { かいすう: 3 } });
        expect(satisfied(goal, facts)).toBe(false);
        recordSay(facts, { targetId: 'cat', text: 3, variables: { かいすう: 3 } });
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('validateGoal accepts a list of names and rejects an empty one', () => {
        expect(validateGoal([{ type: 'variable', name: ['回数', 'かいすう'], value: 1 }])).toEqual([]);
        expect(validateGoal([{ type: 'said', equalsVariable: ['回数', 'かいすう'] }])).toEqual([]);
        expect(validateGoal([{ type: 'variable', name: [], value: 1 }])).toEqual([
            'goal[0]: variable.name is required',
        ]);
        expect(validateGoal([{ type: 'said', equalsVariable: [1] }])).toEqual([
            'goal[0]: said.equalsVariable must be a variable name or an array of names',
        ]);
    });
});

describe('said.trigger and variable.target (#1643)', () => {
    test('said.trigger needs the line to be said by a script started by that trigger', () => {
        const facts = createFacts();
        const send = run(facts, flag, [['event_broadcast', { BROADCAST_OPTION: 'm' }]], { targetId: 'rabbit' });
        const got = run(facts, received('m'), [['looks_sayforsecs']], { targetId: 'cat' });
        const goal = [
            { type: 'said', text: 'hello', trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' } },
        ];
        // 送った側が自分で言っても通らない
        recordSay(facts, { targetId: 'rabbit', text: 'hello', run: send });
        expect(satisfied(goal, facts)).toBe(false);
        // 言ったスクリプトが分からない（run が無い）ときも通らない
        recordSay(facts, { targetId: 'cat', text: 'hello' });
        expect(satisfied(goal, facts)).toBe(false);
        recordSay(facts, { targetId: 'cat', text: 'hello', run: got });
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('variable.target "stage" looks only at the variables for all sprites', () => {
        const goal = [{ type: 'variable', name: ['気分', 'mood'], target: 'stage', value: /^うれしい$/ }];
        const local = { name: '気分', type: '', value: 'うれしい', isStage: false };
        const global = { name: 'mood', type: '', value: 'うれしい', isStage: true };
        expect(satisfied(goal, createFacts(), snapshot({ variables: [local] }))).toBe(false);
        expect(satisfied(goal, createFacts(), snapshot({ variables: [local, global] }))).toBe(true);
        const spriteGoal = [{ ...goal[0], target: 'sprite' }];
        expect(satisfied(spriteGoal, createFacts(), snapshot({ variables: [local] }))).toBe(true);
    });

    test('validateGoal checks said.trigger and variable.target', () => {
        expect(validateGoal([{ type: 'said', text: 'a', trigger: { sentBy: 'me' } }])).toEqual([
            "goal[0]: trigger.sentBy must be 'other' or 'remote'",
        ]);
        expect(validateGoal([{ type: 'variable', name: 'a', target: 'all' }])).toEqual([
            "goal[0]: variable.target must be 'stage' or 'sprite'",
        ]);
        expect(
            validateGoal([
                { type: 'said', text: 'a', trigger: { hat: 'event_whenbroadcastreceived', message: ['x'] } },
                { type: 'variable', name: 'a', target: 'stage' },
            ]),
        ).toEqual([]);
    });
});

describe('an opcode list and said.remoteValue (#1643)', () => {
    test('a block entry may be any of a list of opcodes', () => {
        const facts = createFacts();
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenkeypressed', key: 'space' },
                blocks: [
                    { opcode: ['event_broadcast', 'meshV2_broadcastWithValue'], args: { BROADCAST_OPTION: 'a' } },
                ],
            },
        ];
        run(facts, key('space'), [['event_broadcast', { BROADCAST_OPTION: 'b' }]]);
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, key('space'), [['meshV2_broadcastWithValue', { BROADCAST_OPTION: 'a', VALUE: 'x' }]]);
        expect(satisfied(goal, facts)).toBe(true);
        expect(validateGoal(goal)).toEqual([]);
        expect(validateGoal([{ type: 'uses', blocks: [{ opcode: [] }] }])).toEqual([
            'goal[0].blocks[0]: opcode is required',
        ]);
    });

    test('said.remoteValue needs the line to be a value that came from another node', () => {
        const facts = createFacts();
        const goal = [{ type: 'said', text: /^(うれしい|ねむい)$/, remoteValue: true }];
        recordSay(facts, { targetId: 'cat', text: 'ねむい', remoteValues: ['うれしい'] });
        expect(satisfied(goal, facts)).toBe(false);
        recordSay(facts, { targetId: 'cat', text: 'うれしい' });
        expect(satisfied(goal, facts)).toBe(false);
        recordSay(facts, { targetId: 'cat', text: 'うれしい', remoteValues: ['ねむい', 'うれしい'] });
        expect(satisfied(goal, facts)).toBe(true);
        expect(validateGoal([{ type: 'said', text: 'a', remoteValue: 'yes' }])).toEqual([
            'goal[0]: said.remoteValue must be true or false',
        ]);
    });
});

describe('validateGoal', () => {
    test('accepts well-formed goals', () => {
        expect(
            validateGoal([
                { type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['looks_say'] },
                { type: 'said', text: 'hi' },
            ]),
        ).toEqual([]);
    });

    test('reports problems with their position', () => {
        expect(validateGoal(null)).toEqual(['goal must be a non-empty array of conditions']);
        const errors = validateGoal([
            { type: 'nope' },
            { type: 'uses', blocks: [] },
            { type: 'uses', blocks: [{ count: 0 }], trigger: { target: 'clone' } },
            { type: 'said' },
            { type: 'variable' },
            { type: 'sprites', min: 0 },
            { type: 'costumes', added: 0, target: 'clone' },
            { type: 'extension' },
        ]);
        expect(errors).toEqual([
            'goal[0]: type must be one of uses, said, splitSaid, answered, variable, list, sprites, costumes, extension, moved, currentCostume, tab, partQuiz, readinessCheck, boardCommand, sensorRead, rubyEdited, koshien, notEchoed, anyOf',
            'goal[1]: uses.blocks must be a non-empty array',
            'goal[2].blocks[0]: opcode is required',
            "goal[2]: trigger.target must be 'stage' or 'sprite'",
            'goal[3]: said needs text, equalsAnswer, includesAnswer, equalsVariable, equalsAnyVariable, answer or variable',
            'goal[4]: variable.name is required',
            'goal[5]: sprites.min must be a positive integer',
            'goal[6]: costumes.added must be a positive integer',
            "goal[6]: costumes.target must be 'stage' or 'sprite'",
            'goal[7]: extension.id is required',
        ]);
    });
});

describe('the trigger alone, and order with alternatives (#5856)', () => {
    const triggerOnly = { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: [] };

    test('a script that stopped at its hat meets a uses without blocks', () => {
        const facts = createFacts();
        expect(evaluateGoal([triggerOnly], facts, snapshot()).satisfied).toBe(false);
        recordStart(facts, { trigger: key('a'), targetId: 'cat' });
        expect(evaluateGoal([triggerOnly], facts, snapshot()).satisfied).toBe(false);
        recordStart(facts, { trigger: key('space', { stackClick: true }), targetId: 'cat' });
        expect(evaluateGoal([triggerOnly], facts, snapshot()).satisfied).toBe(false);
        recordStart(facts, { trigger: key('space'), targetId: 'cat' });
        expect(evaluateGoal([triggerOnly], facts, snapshot()).satisfied).toBe(true);
    });

    test('a start knows who sent the message', () => {
        const facts = createFacts();
        const fromOther = {
            type: 'uses',
            trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
            blocks: [],
        };
        run(facts, flag, [['event_broadcast', { BROADCAST_OPTION: 'm' }]]);
        recordStart(facts, { trigger: received('m'), targetId: 'cat' });
        expect(evaluateGoal([fromOther], facts, snapshot()).satisfied).toBe(false);
        recordStart(facts, { trigger: received('m'), targetId: 'dog' });
        expect(evaluateGoal([fromOther], facts, snapshot()).satisfied).toBe(true);
    });

    test('starts do not push out the runs, are capped, and do not count as a run after a Ruby edit', () => {
        const facts = createFacts();
        run(facts, flag, [['looks_say']]);
        recordRubyEdit(facts);
        for (let i = 0; i < 300; i += 1) recordStart(facts, { trigger: flag, targetId: 'cat' });
        expect(facts.runs).toHaveLength(1);
        expect(facts.starts).toHaveLength(200);
        expect(evaluateGoal([{ type: 'rubyEdited' }], facts, snapshot()).satisfied).toBe(false);
    });

    test('order takes any of the opcodes of an entry, by the one that ran first', () => {
        const goal = [
            {
                type: 'uses',
                trigger: flag,
                blocks: ['control_wait_until'],
                order: ['control_wait_until', ['looks_say', 'looks_sayforsecs']],
            },
        ];
        const satisfied = (...ops) => {
            const facts = createFacts();
            run(
                facts,
                flag,
                ops.map((op) => [op]),
            );
            return evaluateGoal(goal, facts, snapshot()).satisfied;
        };
        expect(satisfied('control_wait_until', 'looks_say')).toBe(true);
        expect(satisfied('control_wait_until', 'looks_sayforsecs')).toBe(true);
        expect(satisfied('looks_say', 'control_wait_until', 'looks_sayforsecs')).toBe(false);
        expect(satisfied('control_wait_until')).toBe(false);
    });

    test('variable with fromAnswer and no name looks at every variable', () => {
        const goal = [{ type: 'variable', fromAnswer: true }];
        const facts = createFacts();
        const withValue = (value) => snapshot({ variables: [{ name: 'メモ', type: '', value, isStage: true }] });
        expect(evaluateGoal(goal, facts, withValue('hello')).satisfied).toBe(false);
        recordAnswer(facts, 'hello');
        expect(evaluateGoal(goal, facts, withValue('hello')).satisfied).toBe(true);
        expect(evaluateGoal(goal, facts, withValue(0)).satisfied).toBe(false);
    });

    test('validateGoal', () => {
        expect(validateGoal([triggerOnly])).toEqual([]);
        expect(validateGoal([{ type: 'variable', fromAnswer: true }])).toEqual([]);
        expect(validateGoal([{ ...triggerOnly, trigger: {} }])).toEqual([
            'goal[0]: uses.blocks must be a non-empty array',
        ]);
        expect(validateGoal([{ ...triggerOnly, not: true }])).toEqual([
            'goal[0]: uses without blocks cannot have not, together or order',
        ]);
    });
});

describe('conditions that do not ask for a name (#5860)', () => {
    const says = (text, { answer, variables = {} } = {}) => {
        const facts = createFacts();
        if (typeof answer !== 'undefined') recordAnswer(facts, answer);
        recordSay(facts, { targetId: 'cat', text, variables });
        return facts;
    };

    test('said.includesAnswer: the last answer is in the words, and it is not empty', () => {
        const goal = [{ type: 'said', includesAnswer: true }];
        expect(satisfied(goal, says('たろうは3秒', { answer: 'たろう' }))).toBe(true);
        expect(satisfied(goal, says('答え', { answer: 'たろう' }))).toBe(false);
        expect(satisfied(goal, says('たろう'))).toBe(false);
        expect(satisfied(goal, says('3秒', { answer: '' }))).toBe(false);
    });

    test('said.equalsAnyVariable: the words are the value of some variable', () => {
        const goal = [{ type: 'said', equalsAnyVariable: true }];
        expect(satisfied(goal, says('3', { variables: { a: 0, b: 3 } }))).toBe(true);
        expect(satisfied(goal, says('4', { variables: { a: 0, b: 3 } }))).toBe(false);
        expect(satisfied(goal, says('4'))).toBe(false);
    });

    test('a list without a name is any list whose items are the answers', () => {
        const goal = [{ type: 'list', length: { gte: 1 }, itemsFromAnswers: true }];
        const list = (value, type = 'list') => snapshot({ variables: [{ name: 'x', type, value, isStage: true }] });
        expect(satisfied(goal, says('a', { answer: 'a' }), list(['a']))).toBe(true);
        expect(satisfied(goal, says('a', { answer: 'a' }), list(['b']))).toBe(false);
        expect(satisfied(goal, says('a', { answer: 'a' }), list('a', ''))).toBe(false);
        expect(validateGoal(goal)).toEqual([]);
        expect(validateGoal([{ type: 'list', length: 3 }])).toEqual(['goal[0]: list.name is required']);
    });

    test('a list counts only the items that are the answers (old items may stay)', () => {
        const goal = [{ type: 'list', length: { gte: 2 }, itemsFromAnswers: true }];
        const facts = says('a', { answer: 'a' });
        recordAnswer(facts, 'b');
        const list = (value) => snapshot({ variables: [{ name: 'x', type: 'list', value, isStage: true }] });
        expect(satisfied(goal, facts, list(['old', 'a']))).toBe(false);
        expect(satisfied(goal, facts, list(['old', 'a', 'b']))).toBe(true);
    });

    test('uses.sameTarget: the blocks ran in the scripts of one sprite', () => {
        const goal = [{ type: 'uses', blocks: ['motion_pointtowards', 'motion_movesteps'], sameTarget: true }];
        const facts = createFacts();
        run(facts, flag, [['motion_pointtowards']]);
        run(facts, flag, [['motion_movesteps']], { targetId: 'mouse' });
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, flag, [['motion_movesteps']]);
        expect(satisfied(goal, facts)).toBe(true);
        expect(validateGoal(goal)).toEqual([]);
        expect(validateGoal([{ ...goal[0], sameTarget: 'cat' }])).toEqual([
            'goal[0]: uses.sameTarget must be true or false',
        ]);
    });

    test('blocks.after: the words were said for the first time after the other block', () => {
        const goal = [{ type: 'uses', blocks: [{ opcode: 'looks_say', args: { MESSAGE: /./ }, after: 'touched' }] }];
        const says2 = (...ops) => {
            const facts = createFacts();
            run(facts, flag, ops);
            return facts;
        };
        const say = (MESSAGE) => ['looks_say', { MESSAGE }];
        expect(satisfied(goal, says2(say('a')))).toBe(false);
        expect(satisfied(goal, says2(say('a'), ['touched'], say('a')))).toBe(false);
        expect(satisfied(goal, says2(say('a'), ['touched'], say('b')))).toBe(true);
        expect(validateGoal(goal)).toEqual([]);
        expect(validateGoal([{ type: 'uses', blocks: [{ opcode: 'looks_say', after: 'touched' }] }])).toEqual([
            'goal[0].blocks[0]: after must be an opcode, with args',
        ]);
    });

    test('trigger.addedSprite: only a sprite that was added after the start', () => {
        const goal = [{ type: 'uses', trigger: { addedSprite: true }, blocks: ['motion_goto'] }];
        const facts = createFacts();
        run(facts, flag, [['motion_goto']]);
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, flag, [['motion_goto']], { targetId: 'mouse', isAdded: true });
        expect(satisfied(goal, facts)).toBe(true);
        expect(validateGoal(goal)).toEqual([]);
        expect(validateGoal([{ type: 'uses', trigger: { addedSprite: 'cat' }, blocks: ['motion_goto'] }])).toEqual([
            'goal[0]: trigger.addedSprite must be true or false',
        ]);
    });
});

// The 11 challenges of lesson 1 ("ブロックのなかま"). The goals themselves go into
// courses.js with the challenge contents; here we make sure every condition can be
// written in this shape and is met by the intended program.
describe('lesson 1 goals can be written in this shape', () => {
    const cat = { targetId: 'cat', isStage: false };
    const stage = { targetId: 'stage', isStage: true };

    const cases = [
        {
            id: 'blocks-l1-key-sound',
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'space' },
                    blocks: [{ opcode: ['sound_playuntildone', 'sound_play'] }],
                },
            ],
            play: (facts) => run(facts, key('space'), [['sound_playuntildone', { SOUND_MENU: 'ニャー' }]]),
        },
        {
            id: 'blocks-l1-arrow-move',
            goal: [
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
            ],
            play: (facts) => {
                run(facts, key('up arrow'), [['motion_changeyby', { DY: 10 }]]);
                run(facts, key('down arrow'), [['motion_changeyby', { DY: -10 }]]);
            },
        },
        {
            id: 'blocks-l1-click-say',
            goal: [
                { type: 'costumes', added: 1 },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: ['looks_sayforsecs', 'looks_nextcostume'],
                },
            ],
            snapshot: snapshot({
                costumes: { cat: { isStage: false, count: 3 }, stage: { isStage: true, count: 1 } },
            }),
            play: (facts) =>
                run(facts, clicked, [
                    ['looks_sayforsecs', { MESSAGE: 'こんにちは！', SECS: 2 }],
                    ['looks_nextcostume'],
                ]),
        },
        {
            id: 'blocks-l1-repeat',
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: '1', target: 'stage' },
                    blocks: ['control_repeat', { opcode: 'looks_switchbackdropto', count: 6 }],
                },
            ],
            play: (facts) => {
                const ops = [['control_repeat', { TIMES: 3 }]];
                for (let i = 0; i < 3; i += 1) {
                    ops.push(['looks_switchbackdropto', { BACKDROP: 'Canyon' }], ['control_wait', { DURATION: 1 }]);
                    ops.push(['looks_switchbackdropto', { BACKDROP: 'Arctic' }], ['control_wait', { DURATION: 1 }]);
                }
                run(facts, key('1'), ops, stage);
            },
        },
        {
            id: 'blocks-l1-if',
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['sensing_touchingobject', { opcode: 'looks_say', distinct: 'MESSAGE', count: 2 }],
                },
            ],
            play: (facts) =>
                run(facts, flag, [
                    ['control_forever'],
                    ['sensing_touchingobject', { TOUCHINGOBJECTMENU: '_mouse_' }],
                    ['control_if_else'],
                    ['looks_say', { MESSAGE: 'さわってみて' }],
                    ['sensing_touchingobject', { TOUCHINGOBJECTMENU: '_mouse_' }],
                    ['control_if_else'],
                    ['looks_say', { MESSAGE: 'くすぐったい！' }],
                ]),
        },
        {
            id: 'blocks-l1-ask-answer',
            goal: [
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
            ],
            play: (facts) => {
                const r = run(facts, clicked, [
                    ['sensing_resettimer'],
                    ['sensing_askandwait', { QUESTION: 'なまえは？' }],
                ]);
                recordAnswer(facts, 'たろう');
                recordExecution(facts, r, 'sensing_answer');
                recordExecution(facts, r, 'looks_sayforsecs', { MESSAGE: 'たろう', SECS: 2 });
                recordSay(facts, { ...cat, text: 'たろう' });
                recordExecution(facts, r, 'sensing_timer');
                recordExecution(facts, r, 'operator_join', { STRING1: '3.21', STRING2: '秒でした' });
                recordExecution(facts, r, 'looks_sayforsecs', { MESSAGE: '3.21秒でした', SECS: 2 });
                recordSay(facts, { ...cat, text: '3.21秒でした' });
            },
        },
        {
            id: 'blocks-l1-quiz',
            goal: [
                { type: 'said', text: '正解です', answer: { eq: 7 } },
                { type: 'said', text: 'ちがいます', answer: { ne: 7 } },
            ],
            play: (facts) => {
                recordAnswer(facts, '7');
                recordSay(facts, { ...cat, text: '正解です' });
                recordAnswer(facts, '8');
                recordSay(facts, { ...cat, text: 'ちがいます' });
            },
        },
        {
            id: 'blocks-l1-count',
            goal: [
                { type: 'variable', name: '回数', value: { gte: 3 } },
                { type: 'said', equalsVariable: '回数' },
            ],
            snapshot: snapshot({ variables: [{ name: '回数', type: '', value: 3, isStage: true }] }),
            play: (facts) => {
                for (let i = 1; i <= 3; i += 1) {
                    run(facts, clicked, [['data_changevariableby', { VARIABLE: '回数', VALUE: 1 }], ['looks_say']]);
                    recordSay(facts, { ...cat, text: i, variables: { 回数: i } });
                }
            },
        },
        {
            id: 'blocks-l1-broadcast',
            goal: [
                { type: 'sprites', min: 2 },
                { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: ['event_broadcast'] },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                    blocks: ['looks_sayforsecs'],
                },
            ],
            snapshot: snapshot({ spriteCount: 2 }),
            play: (facts) => {
                run(facts, clicked, [['event_broadcast', { BROADCAST_OPTION: 'あいさつ' }]], cat);
                run(facts, received('あいさつ'), [['looks_sayforsecs', { MESSAGE: 'やあ！', SECS: 2 }]], {
                    targetId: 'penguin',
                    isStage: false,
                });
            },
        },
        {
            id: 'blocks-l1-speak',
            goal: [
                { type: 'extension', id: 'text2speech' },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: ['text2speech_speakAndWait'],
                },
            ],
            snapshot: snapshot({ isExtensionLoaded: (id) => id === 'text2speech' }),
            play: (facts) => run(facts, clicked, [['text2speech_speakAndWait', { WORDS: 'ボタンが押されました' }]]),
        },
        {
            id: 'blocks-l1-message-list',
            goal: [{ type: 'list', name: 'トーク', length: { gte: 3 }, itemsFromAnswers: true }],
            snapshot: snapshot({
                variables: [
                    { name: 'トーク', type: 'list', value: ['おはよう', 'こんにちは', 'ばいばい'], isStage: true },
                ],
            }),
            play: (facts) => {
                ['おはよう', 'こんにちは', 'ばいばい'].forEach((answer) => {
                    run(facts, clicked, [['sensing_askandwait', { QUESTION: 'メッセージは？' }]]);
                    recordAnswer(facts, answer);
                });
            },
        },
    ];

    test('covers all 11 challenges', () => {
        expect(cases.map((c) => c.id)).toHaveLength(11);
    });

    test.each(cases)(
        '$id: valid shape, unmet before, met after the intended program',
        ({ goal, play, snapshot: snap }) => {
            expect(validateGoal(goal)).toEqual([]);
            const facts = createFacts();
            expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(false);
            play(facts);
            expect(evaluateGoal(goal, facts, snap || snapshot()).satisfied).toBe(true);
        },
    );
});

describe('variable.fromAnswer and variable.includesVariable (#1644)', () => {
    const v = (name, value, isStage = true) => ({ name, type: '', value, isStage });

    test('fromAnswer needs the value to be one of the answers (not a made variable or a fixed text)', () => {
        const goal = [{ type: 'variable', name: ['メッセージ', 'message'], target: 'stage', fromAnswer: true }];
        const facts = createFacts();
        // 作っただけの変数（0）
        expect(satisfied(goal, facts, snapshot({ variables: [v('メッセージ', 0)] }))).toBe(false);
        // 入力していない文字
        recordAnswer(facts, 'hello');
        expect(satisfied(goal, facts, snapshot({ variables: [v('メッセージ', 'こんにちは')] }))).toBe(false);
        expect(satisfied(goal, facts, snapshot({ variables: [v('message', 'hello')] }))).toBe(true);
        // 空の答えは入れたことにしない
        recordAnswer(facts, '');
        expect(satisfied(goal, facts, snapshot({ variables: [v('メッセージ', '')] }))).toBe(false);
    });

    test('includesVariable needs the value to contain the (non-empty) value of the other variable', () => {
        const goal = [{ type: 'variable', name: 'メッセージ', value: /：/, includesVariable: ['なまえ', 'name'] }];
        const facts = createFacts();
        const message = v('メッセージ', 'たろう：やあ');
        expect(satisfied(goal, facts, snapshot({ variables: [message] }))).toBe(false);
        expect(satisfied(goal, facts, snapshot({ variables: [message, v('なまえ', 'じろう')] }))).toBe(false);
        expect(satisfied(goal, facts, snapshot({ variables: [message, v('なまえ', '')] }))).toBe(false);
        expect(satisfied(goal, facts, snapshot({ variables: [message, v('name', 'たろう', false)] }))).toBe(true);
    });

    test('validateGoal checks fromAnswer and includesVariable', () => {
        expect(
            validateGoal([
                { type: 'variable', name: 'a', fromAnswer: 'yes' },
                { type: 'variable', name: 'a', includesVariable: 3 },
            ]),
        ).toEqual([
            'goal[0]: variable.fromAnswer must be true or false',
            'goal[1]: variable.includesVariable must be a variable name or an array of names, or true',
        ]);
        expect(validateGoal([{ type: 'variable', name: 'a', fromAnswer: true, includesVariable: ['b'] }])).toEqual(
            [],
        );
    });
});

describe('lesson 0 conditions: clicks, moved, currentCostume, tab, partQuiz (#2134)', () => {
    const paletteClick = { hat: 'motion_movesteps', fields: {}, stackClick: true, palette: true };
    const areaClick = { hat: 'motion_movesteps', fields: {}, stackClick: true };
    const move = ['motion_movesteps', { STEPS: 10 }];
    const turn = ['motion_turnright', { DEGREES: 15 }];

    test('trigger.click: palette counts only the blocks clicked in the palette', () => {
        const goal = [{ type: 'uses', trigger: { click: 'palette' }, blocks: ['motion_movesteps'] }];
        const facts = createFacts();
        run(facts, areaClick, [move]);
        run(facts, flag, [move]);
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(false);
        run(facts, paletteClick, [move]);
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(true);
    });

    test('trigger.click: codeArea counts only the scripts clicked in the code area', () => {
        const goal = [{ type: 'uses', trigger: { click: 'codeArea' }, blocks: ['motion_movesteps'] }];
        const facts = createFacts();
        run(facts, paletteClick, [move]);
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(false);
        run(facts, areaClick, [move]);
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(true);
    });

    test('trigger.click: any counts clicks and hat scripts; without click, clicks do not count', () => {
        const any = [{ type: 'uses', trigger: { click: 'any' }, blocks: ['motion_movesteps'] }];
        const none = [{ type: 'uses', blocks: ['motion_movesteps'] }];
        const clicks = createFacts();
        run(clicks, paletteClick, [move]);
        expect(evaluateGoal(any, clicks, snapshot()).satisfied).toBe(true);
        expect(evaluateGoal(none, clicks, snapshot()).satisfied).toBe(false);
        const hats = createFacts();
        run(hats, flag, [move]);
        expect(evaluateGoal(any, hats, snapshot()).satisfied).toBe(true);
    });

    test('together: all the blocks ran in one run (they are snapped)', () => {
        const goal = [
            {
                type: 'uses',
                trigger: { click: 'codeArea' },
                blocks: ['motion_movesteps', 'motion_turnright'],
                together: true,
            },
        ];
        const apart = createFacts();
        run(apart, areaClick, [move]);
        run(apart, { ...areaClick, hat: 'motion_turnright' }, [turn]);
        expect(evaluateGoal(goal, apart, snapshot()).satisfied).toBe(false);
        // together が無ければ、別々の実行でもよい（いまの決まり）
        expect(evaluateGoal([{ ...goal[0], together: false }], apart, snapshot()).satisfied).toBe(true);
        const snapped = createFacts();
        run(snapped, areaClick, [move, turn]);
        expect(evaluateGoal(goal, snapped, snapshot()).satisfied).toBe(true);
    });

    test('moved: a sprite is away from where it was when the watch began', () => {
        const goal = [{ type: 'moved' }];
        const base = { baselinePositions: { cat: { x: 0, y: 0 } } };
        expect(
            evaluateGoal(goal, createFacts(), snapshot({ ...base, positions: { cat: { x: 0, y: 0 } } })).satisfied,
        ).toBe(false);
        expect(
            evaluateGoal(goal, createFacts(), snapshot({ ...base, positions: { cat: { x: 30, y: -40 } } })).satisfied,
        ).toBe(true);
        // 後から足したスプライトは見ない
        expect(
            evaluateGoal(
                goal,
                createFacts(),
                snapshot({ ...base, positions: { cat: { x: 0, y: 0 }, dog: { x: 9, y: 9 } } }),
            ).satisfied,
        ).toBe(false);
        expect(
            evaluateGoal(
                [{ type: 'moved', min: 60 }],
                createFacts(),
                snapshot({ ...base, positions: { cat: { x: 30, y: 40 } } }),
            ).satisfied,
        ).toBe(false);
    });

    test('currentCostume: number (1 from the first) and changed', () => {
        const at = (cat, stage) =>
            snapshot({
                baselineCostumes: {
                    cat: { isStage: false, count: 2, current: 0 },
                    stage: { isStage: true, count: 1, current: 0 },
                },
                costumes: {
                    cat: { isStage: false, count: 2, current: cat },
                    stage: { isStage: true, count: 2, current: stage },
                },
            });
        const second = [{ type: 'currentCostume', number: 2 }];
        expect(evaluateGoal(second, createFacts(), at(0, 0)).satisfied).toBe(false);
        expect(evaluateGoal(second, createFacts(), at(1, 0)).satisfied).toBe(true);
        const backdrop = [{ type: 'currentCostume', target: 'stage', changed: true }];
        expect(evaluateGoal(backdrop, createFacts(), at(1, 0)).satisfied).toBe(false);
        expect(evaluateGoal(backdrop, createFacts(), at(0, 1)).satisfied).toBe(true);
    });

    test('tab and partQuiz look at the editor screen (snapshot.ui)', () => {
        expect(evaluateGoal([{ type: 'tab', tab: 'code' }], createFacts(), snapshot()).satisfied).toBe(false);
        expect(
            evaluateGoal([{ type: 'tab', tab: 'code' }], createFacts(), snapshot({ ui: { activeTab: 'code' } }))
                .satisfied,
        ).toBe(true);
        const quiz = [{ type: 'partQuiz', count: 5 }];
        expect(evaluateGoal(quiz, createFacts(), snapshot({ ui: { partQuizSolved: 4 } })).satisfied).toBe(false);
        expect(evaluateGoal(quiz, createFacts(), snapshot({ ui: { partQuizSolved: 5 } })).satisfied).toBe(true);
    });

    // じゅんびチェック（#2299）: 答えた数だけを見る（正しかったかは「できた」に関係しない）
    test('readinessCheck counts the answered questions (snapshot.ui)', () => {
        const check = [{ type: 'readinessCheck', count: 4 }];
        expect(evaluateGoal(check, createFacts(), snapshot()).satisfied).toBe(false);
        expect(evaluateGoal(check, createFacts(), snapshot({ ui: { readinessAnswered: 3 } })).satisfied).toBe(false);
        expect(evaluateGoal(check, createFacts(), snapshot({ ui: { readinessAnswered: 4 } })).satisfied).toBe(true);
        expect(validateGoal(check)).toEqual([]);
        expect(validateGoal([{ type: 'readinessCheck', count: 0 }])).toEqual([
            'goal[0]: readinessCheck.count must be a positive integer',
        ]);
    });

    test('validateGoal checks the new conditions', () => {
        expect(
            validateGoal([
                { type: 'uses', trigger: { click: 'menu' }, blocks: ['motion_movesteps'] },
                { type: 'uses', blocks: ['motion_movesteps'], together: 'yes' },
                { type: 'moved', min: 0 },
                { type: 'currentCostume' },
                { type: 'currentCostume', number: 0, changed: true },
                { type: 'tab', tab: 'japanese' },
                { type: 'partQuiz' },
            ]),
        ).toEqual([
            'goal[0]: trigger.click must be one of palette, codeArea, any',
            'goal[1]: uses.together must be true or false',
            'goal[2]: moved.min must be a positive number',
            'goal[3]: currentCostume needs number or changed',
            'goal[4]: currentCostume.number must be a positive integer',
            'goal[5]: tab.tab must be one of code, costumes, sounds, ruby',
            'goal[6]: partQuiz.count must be a positive integer',
        ]);
        expect(
            validateGoal([
                { type: 'moved' },
                { type: 'currentCostume', target: 'stage', changed: true },
                { type: 'tab', tab: 'code' },
                // ルビータブ（0-7 で、ブロックのプログラムの Ruby の書き方を見る・#2805）
                { type: 'tab', tab: 'ruby' },
                { type: 'partQuiz', count: 5 },
            ]),
        ).toEqual([]);
    });
});

describe('boardCommand and sensorRead: the Studuino commands and sensor reads (#2193)', () => {
    const read = (port, sensor, value) => ({ kind: 'sensorRead', port, sensor, value });
    const led = (port, value) => ({ kind: 'led', port, value });
    const record = (entries, board = 'practice') => {
        const facts = createFacts();
        entries.forEach((entry) => recordBoardEntry(facts, { board, ...entry }));
        return facts;
    };

    // 「暗いとき（光センサー < 50）に LED をオンにした」
    const darkLedOn = [
        {
            type: 'boardCommand',
            kind: 'led',
            value: 'on',
            whenSensor: { sensor: 'light', value: { lt: 50 } },
        },
    ];

    test('the command is met with the sensor value read before it', () => {
        expect(satisfied(darkLedOn, record([read('A6', 'light', 30), led('A0', 'on')]))).toBe(true);
    });

    test('the same facts on the real board and the practice board', () => {
        const entries = [read('A6', 'light', 30), led('A1', 'on')];
        expect(satisfied(darkLedOn, record(entries, 'device'))).toBe(true);
        expect(satisfied(darkLedOn, record(entries, 'practice'))).toBe(true);
    });

    test('not met when it was bright, when the LED was turned off, or when the sensor was read only after', () => {
        expect(satisfied(darkLedOn, record([read('A6', 'light', 80), led('A0', 'on')]))).toBe(false);
        expect(satisfied(darkLedOn, record([read('A6', 'light', 30), led('A0', 'off')]))).toBe(false);
        expect(satisfied(darkLedOn, record([led('A0', 'on'), read('A6', 'light', 30)]))).toBe(false);
    });

    test('the latest read of the port is used at the time of the command', () => {
        const facts = record([read('A6', 'light', 30), read('A6', 'light', 80), led('A0', 'on')]);
        expect(satisfied(darkLedOn, facts)).toBe(false);
    });

    test('without port and sensor, any sensor will do (another sensor in place of a missing one)', () => {
        const anySensor = [{ type: 'boardCommand', kind: 'led', value: 'on', whenSensor: { value: { lt: 50 } } }];
        expect(satisfied(anySensor, record([read('A4', 'irPhotoreflector', 10), led('A0', 'on')]))).toBe(true);
        const lightOrIr = [{ ...anySensor[0], whenSensor: { port: ['A6', 'A4'], value: { lt: 50 } } }];
        expect(satisfied(lightOrIr, record([read('A4', 'irPhotoreflector', 10), led('A0', 'on')]))).toBe(true);
        expect(satisfied(lightOrIr, record([read('A7', 'sound', 10), led('A0', 'on')]))).toBe(false);
    });

    // 明るさを赤外線センサーではかると暗い＝大きい、光センサーでは暗い＝小さい。向きの違うセンサーを両方通す（#2674）
    test('whenSensor can be an array: any one of the specs will do', () => {
        const dark = [
            {
                type: 'boardCommand',
                kind: 'led',
                value: 'on',
                whenSensor: [
                    { port: 'A4', value: { gt: 250 } },
                    { port: 'A6', value: { lt: 250 } },
                ],
            },
        ];
        expect(validateGoal(dark)).toEqual([]);
        expect(satisfied(dark, record([read('A4', 'irPhotoreflector', 300), led('A0', 'on')]))).toBe(true);
        expect(satisfied(dark, record([read('A6', 'light', 30), led('A0', 'on')]))).toBe(true);
        expect(satisfied(dark, record([read('A4', 'irPhotoreflector', 30), led('A0', 'on')]))).toBe(false);
        expect(satisfied(dark, record([read('A6', 'light', 300), led('A0', 'on')]))).toBe(false);
        expect(validateGoal([{ ...dark[0], whenSensor: [] }])).toHaveLength(1);
        expect(validateGoal([{ ...dark[0], whenSensor: ['light'] }])).toHaveLength(1);
    });

    test('a new run (the record cleared) does not use the sensor values of the run before', () => {
        const facts = record([read('A6', 'light', 30)]);
        clearBoardSensors(facts);
        recordBoardEntry(facts, led('A0', 'on'));
        expect(satisfied(darkLedOn, facts)).toBe(false);
    });

    test('motors and servos by port, value and speed', () => {
        const facts = record([
            { kind: 'motor', port: 'M1', value: 'normal', speed: 80 },
            { kind: 'motor', port: 'M2', value: 'reverse', speed: 80 },
            { kind: 'servo', port: 'D10', value: 120 },
        ]);
        expect(satisfied([{ type: 'boardCommand', kind: 'motor', port: 'M1', value: 'normal' }], facts)).toBe(true);
        expect(satisfied([{ type: 'boardCommand', kind: 'motor', value: 'normal', speed: { gt: 50 } }], facts)).toBe(
            true,
        );
        expect(satisfied([{ type: 'boardCommand', kind: 'motor', port: 'M2', value: 'normal' }], facts)).toBe(false);
        expect(satisfied([{ type: 'boardCommand', kind: 'servo', value: { gte: 90 } }], facts)).toBe(true);
        expect(satisfied([{ type: 'boardCommand', kind: 'led' }], facts)).toBe(false);
    });

    test('sensorRead: a sensor was read, with its value', () => {
        const facts = record([read('A6', 'light', 30), read('A2', 'touch', 1)]);
        expect(satisfied([{ type: 'sensorRead', sensor: 'light' }], facts)).toBe(true);
        expect(satisfied([{ type: 'sensorRead', port: 'A6', value: { lt: 50 } }], facts)).toBe(true);
        expect(satisfied([{ type: 'sensorRead', sensor: 'light', value: { gt: 50 } }], facts)).toBe(false);
        expect(satisfied([{ type: 'sensorRead', sensor: 'sound' }], facts)).toBe(false);
        expect(satisfied([{ type: 'sensorRead' }], createFacts())).toBe(false);
    });

    test('validateGoal checks the shape', () => {
        expect(validateGoal(darkLedOn)).toEqual([]);
        expect(validateGoal([{ type: 'sensorRead', sensor: ['light', 'sound'], value: { lt: 3 } }])).toEqual([]);
        expect(validateGoal([{ type: 'boardCommand', kind: 'buzzer' }])).toHaveLength(1);
        expect(validateGoal([{ type: 'boardCommand', kind: 'led', whenSensor: 'light' }])).toHaveLength(1);
        expect(validateGoal([{ type: 'sensorRead', value: { between: 1 } }])).toHaveLength(1);
    });
});

// ルビーのコース（#3042）: ルビータブで書きかえた Ruby をブロックに変えてから動かした
describe('tab ruby and rubyEdited: edited in the Ruby tab and run (#3042)', () => {
    test('tab accepts the Ruby tab', () => {
        expect(validateGoal([{ type: 'tab', tab: 'ruby' }])).toEqual([]);
        expect(
            evaluateGoal([{ type: 'tab', tab: 'ruby' }], createFacts(), snapshot({ ui: { activeTab: 'ruby' } }))
                .satisfied,
        ).toBe(true);
    });

    test('rubyEdited needs a script run after the edited Ruby became blocks', () => {
        const goal = [{ type: 'rubyEdited' }];
        const facts = createFacts();
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(false);
        // 書きかえる前に動かしたものは数えない
        run(facts, flag, [['looks_say', { MESSAGE: 'こんにちは' }]]);
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(false);
        // 書きかえてブロックに変えただけでは、まだ動いていない
        recordRubyEdit(facts);
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(false);
        run(facts, flag, [['looks_say', { MESSAGE: 'こんにちは' }]]);
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(true);
    });

    test('rubyEdited reuses the block course conditions as they are', () => {
        const goal = [
            { type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['looks_say'] },
            { type: 'said', text: 'こんにちは' },
            { type: 'rubyEdited' },
        ];
        expect(validateGoal(goal)).toEqual([]);
        const facts = createFacts();
        recordRubyEdit(facts);
        run(facts, flag, [['looks_say', { MESSAGE: 'こんにちは' }]]);
        recordSay(facts, { text: 'こんにちは' });
        expect(evaluateGoal(goal, facts, snapshot()).satisfied).toBe(true);
    });

    test('the run after the edit is remembered even when old runs are dropped', () => {
        const facts = createFacts();
        recordRubyEdit(facts);
        run(facts, flag, [['looks_say', { MESSAGE: 'a' }]]);
        for (let i = 0; i < 300; i++) facts.runs.shift();
        expect(evaluateGoal([{ type: 'rubyEdited' }], facts, snapshot()).satisfied).toBe(true);
    });
});

describe('anyOf and a trigger with hat fields or a list of triggers (#2852)', () => {
    const tilted = (direction) => ({ hat: 'microbitMore_whenTilted', fields: { DIRECTION: direction } });
    const gesture = (name) => ({ hat: 'microbitMore_whenGesture', fields: { GESTURE: name } });
    const left = [
        { hat: 'microbitMore_whenTilted', fields: { DIRECTION: 'LEFT' } },
        { hat: 'microbitMore_whenGesture', fields: { GESTURE: 'TILT_LEFT' } },
    ];
    const movesLeft = {
        type: 'uses',
        trigger: left,
        blocks: [{ opcode: 'motion_changexby', args: { DX: { lt: 0 } } }],
    };

    test('trigger.fields: the hat field must match', () => {
        const facts = createFacts();
        run(facts, tilted('RIGHT'), [['motion_changexby', { DX: -10 }]]);
        const goal = [{ type: 'uses', trigger: left[0], blocks: ['motion_changexby'] }];
        expect(satisfied(goal, facts)).toBe(false);
        run(facts, tilted('LEFT'), [['motion_changexby', { DX: -10 }]]);
        expect(satisfied(goal, facts)).toBe(true);
    });

    test('trigger.fields: a run without the field does not match', () => {
        const facts = createFacts();
        run(facts, { hat: 'microbitMore_whenTilted' }, [['motion_changexby', { DX: -10 }]]);
        expect(satisfied([{ type: 'uses', trigger: left[0], blocks: ['motion_changexby'] }], facts)).toBe(false);
    });

    test('a list of triggers: any of them may start the script', () => {
        const byGesture = createFacts();
        run(byGesture, gesture('TILT_LEFT'), [['motion_changexby', { DX: -10 }]]);
        expect(satisfied([movesLeft], byGesture)).toBe(true);
        const byTilt = createFacts();
        run(byTilt, tilted('LEFT'), [['motion_changexby', { DX: -10 }]]);
        expect(satisfied([movesLeft], byTilt)).toBe(true);
        const other = createFacts();
        run(other, gesture('SHAKE'), [['motion_changexby', { DX: -10 }]]);
        run(other, flag, [['motion_changexby', { DX: -10 }]]);
        expect(satisfied([movesLeft], other)).toBe(false);
    });

    test('anyOf: satisfied when every condition of one option is satisfied', () => {
        const goal = [
            {
                type: 'anyOf',
                options: [
                    [{ type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['control_forever'] }],
                    [movesLeft, { type: 'sprites', min: 2 }],
                ],
            },
        ];
        const facts = createFacts();
        run(facts, tilted('LEFT'), [['motion_changexby', { DX: -10 }]]);
        // 2 つめの案は、スプライトが 2 つ要る
        expect(satisfied(goal, facts)).toBe(false);
        expect(satisfied(goal, facts, snapshot({ spriteCount: 2 }))).toBe(true);
        const byFlag = createFacts();
        run(byFlag, flag, [['control_forever', {}]]);
        expect(satisfied(goal, byFlag)).toBe(true);
        expect(satisfied(goal, createFacts())).toBe(false);
    });

    test('anyOf is combined with the other conditions of the goal (all of them)', () => {
        const goal = [
            { type: 'anyOf', options: [[movesLeft]] },
            { type: 'sprites', min: 2 },
        ];
        const facts = createFacts();
        run(facts, tilted('LEFT'), [['motion_changexby', { DX: -10 }]]);
        expect(satisfied(goal, facts)).toBe(false);
        expect(satisfied(goal, facts, snapshot({ spriteCount: 2 }))).toBe(true);
    });

    test('validateGoal checks anyOf, trigger lists and trigger.fields', () => {
        expect(validateGoal([{ type: 'anyOf', options: [[movesLeft], [{ type: 'sprites', min: 2 }]] }])).toEqual([]);
        expect(validateGoal([{ type: 'anyOf', options: [] }])).toEqual([
            'goal[0]: anyOf.options must be a non-empty array of goals',
        ]);
        expect(validateGoal([{ type: 'anyOf', options: [[]] }])).toEqual([
            'goal[0].options[0]: goal must be a non-empty array of conditions',
        ]);
        expect(validateGoal([{ type: 'anyOf', options: [[{ type: 'sprites', min: 0 }]] }])).toEqual([
            'goal[0].options[0][0]: sprites.min must be a positive integer',
        ]);
        expect(validateGoal([{ type: 'anyOf', options: [[movesLeft]], not: true }])).toEqual([
            'goal[0]: not is only for uses',
        ]);
        const uses = (trigger) => [{ type: 'uses', trigger, blocks: ['motion_changexby'] }];
        expect(validateGoal(uses([]))).toEqual([
            'goal[0]: trigger must be an object or a non-empty array of objects',
        ]);
        expect(validateGoal(uses([null, { hat: 'h' }]))).toEqual(['goal[0].trigger[0]: trigger must be an object']);
        expect(validateGoal(uses([{ target: 'x' }]))).toEqual([
            "goal[0].trigger[0]: trigger.target must be 'stage' or 'sprite'",
        ]);
        expect(validateGoal(uses({ hat: 'h', fields: 'LEFT' }))).toEqual([
            'goal[0]: trigger.fields must be an object of matchers',
        ]);
        expect(validateGoal(uses({ hat: 'h', fields: { DIRECTION: { between: 1 } } }))).toEqual([
            'goal[0]: trigger.fields.DIRECTION: invalid matcher',
        ]);
        expect(
            validateGoal([{ type: 'said', text: 'a', trigger: [{ hat: 'h', fields: { DIRECTION: 'LEFT' } }] }]),
        ).toEqual([]);
    });
});

describe('koshien（練習ゲームの状態）', () => {
    const koshien = (overrides = {}) =>
        snapshot({
            koshien: {
                status: 'playing',
                score: 0,
                goalTurn: null,
                items: {},
                turn: 1,
                over: false,
                ...overrides,
            },
        });

    test('goal: true は、自分のプレイヤーがゴールしたら満たす', () => {
        const goal = [{ type: 'koshien', goal: true }];
        expect(satisfied(goal, createFacts(), snapshot())).toBe(false);
        expect(satisfied(goal, createFacts(), koshien())).toBe(false);
        expect(satisfied(goal, createFacts(), koshien({ status: 'timeup' }))).toBe(false);
        expect(satisfied(goal, createFacts(), koshien({ status: 'completed', goalTurn: 12 }))).toBe(true);
    });

    test('goalTurn は、ゴールしたターンを見る（ゴールしていなければ合わない）', () => {
        const goal = [{ type: 'koshien', goalTurn: { lte: 20 } }];
        expect(satisfied(goal, createFacts(), koshien({ turn: 5 }))).toBe(false);
        expect(satisfied(goal, createFacts(), koshien({ status: 'completed', goalTurn: 21 }))).toBe(false);
        expect(satisfied(goal, createFacts(), koshien({ status: 'completed', goalTurn: 20 }))).toBe(true);
    });

    test('score は、いまのスコアを見る', () => {
        const goal = [{ type: 'koshien', score: { gte: 30 } }];
        expect(satisfied(goal, createFacts(), koshien({ score: 29 }))).toBe(false);
        expect(satisfied(goal, createFacts(), koshien({ score: 30 }))).toBe(true);
    });

    test('items は、記号ごとに取った数を見る（取っていない記号は 0）', () => {
        const goal = [{ type: 'koshien', items: { a: { gte: 1 }, e: 1 } }];
        expect(satisfied(goal, createFacts(), koshien({ items: { a: 2 } }))).toBe(false);
        expect(satisfied(goal, createFacts(), koshien({ items: { a: 2, e: 1 } }))).toBe(true);
        expect(satisfied([{ type: 'koshien', items: { D: 0 } }], createFacts(), koshien())).toBe(true);
    });

    test('itemCount は、加点アイテム（a〜e）の数の合計を見る', () => {
        const goal = [{ type: 'koshien', itemCount: { gte: 3 } }];
        expect(satisfied(goal, createFacts(), koshien({ items: { a: 1, b: 1, A: 5 } }))).toBe(false);
        expect(satisfied(goal, createFacts(), koshien({ items: { a: 1, b: 1, c: 1 } }))).toBe(true);
    });

    test('noPenaltyItems は、減点アイテム（A〜D）を 1 つも取っていない', () => {
        const goal = [{ type: 'koshien', goal: true, noPenaltyItems: true }];
        expect(satisfied(goal, createFacts(), koshien({ status: 'completed', goalTurn: 9, items: { a: 1 } }))).toBe(
            true,
        );
        expect(satisfied(goal, createFacts(), koshien({ status: 'completed', goalTurn: 9, items: { B: 1 } }))).toBe(
            false,
        );
    });

    test('finished は、自分のプレイヤーのゲームが終わった（ゴールか 50 ターン）', () => {
        const goal = [{ type: 'koshien', finished: true, score: { gte: 0 } }];
        expect(satisfied(goal, createFacts(), koshien())).toBe(false);
        expect(satisfied(goal, createFacts(), koshien({ status: 'timeup', score: 10 }))).toBe(true);
    });

    test('validateGoal は koshien の形を確かめる', () => {
        expect(
            validateGoal([
                {
                    type: 'koshien',
                    goal: true,
                    goalTurn: { lte: 30 },
                    score: { gte: 50 },
                    items: { a: 1, D: 0 },
                    itemCount: { gte: 2 },
                    noPenaltyItems: true,
                    finished: true,
                },
            ]),
        ).toEqual([]);
        expect(validateGoal([{ type: 'koshien' }])).toEqual([
            'goal[0]: koshien needs goal: true, goalTurn, score, items, itemCount or finished',
        ]);
        expect(validateGoal([{ type: 'koshien', noPenaltyItems: true }])).toEqual([
            'goal[0]: koshien needs goal: true, goalTurn, score, items, itemCount or finished',
        ]);
        expect(validateGoal([{ type: 'koshien', goal: false, noPenaltyItems: true }])).toEqual([
            'goal[0]: koshien needs goal: true, goalTurn, score, items, itemCount or finished',
        ]);
        expect(validateGoal([{ type: 'koshien', goal: false, finished: true }])).toEqual([]);
        expect(validateGoal([{ type: 'koshien', goal: 'yes' }])).toEqual([
            'goal[0]: koshien.goal must be true or false',
        ]);
        expect(validateGoal([{ type: 'koshien', score: { between: 1 } }])).toEqual([
            'goal[0]: koshien.score must be a matcher',
        ]);
        expect(validateGoal([{ type: 'koshien', items: { z: 1 } }])).toEqual([
            'goal[0]: koshien.items.z: item must be one of a, b, c, d, e, A, B, C, D',
        ]);
        expect(validateGoal([{ type: 'koshien', items: [] }])).toEqual([
            'goal[0]: koshien.items must be an object of item marks to matchers',
        ]);
    });
});

describe('the conditions added for the chat course (#5862)', () => {
    const projectOf = (variables) => ({
        variables: Object.entries(variables).map(([name, value]) => ({ name, type: '', value, isStage: true })),
    });
    const passes = (condition, facts, snapshot = {}) => {
        expect(validateGoal([condition])).toEqual([]);
        return evaluateGoal([condition], facts, snapshot).satisfied;
    };

    test('answered: one of the answers typed so far matches', () => {
        const condition = { type: 'answered', value: /^(おわり|end)$/i };
        const facts = createFacts();
        expect(passes(condition, facts)).toBe(false);
        recordAnswer(facts, 'またね');
        expect(passes(condition, facts)).toBe(false);
        recordAnswer(facts, 'おわり');
        recordAnswer(facts, 'やあ');
        expect(passes(condition, facts)).toBe(true);
        expect(validateGoal([{ type: 'answered' }])).toEqual(['goal[0]: answered.value must be a matcher']);
    });

    test('said.variable without a name looks only at the variables the script itself has set', () => {
        const condition = { type: 'said', text: '大吉', variable: { value: 1 } };
        const say = (setName) => {
            const facts = createFacts();
            const run = startRun(facts, { trigger: clicked, targetId: 'cat' });
            recordExecution(facts, run, 'data_setvariableto', { VARIABLE: setName, VALUE: 1 });
            recordSay(facts, { targetId: 'cat', text: '大吉', variables: { 変数: 1, うらない: 2, くじ: 1 }, run });
            return facts;
        };
        expect(passes(condition, say('くじ'))).toBe(true);
        expect(passes(condition, say('うらない'))).toBe(false);
        const noRun = createFacts();
        recordSay(noRun, { targetId: 'cat', text: '大吉', variables: { 変数: 1 } });
        expect(passes(condition, noRun)).toBe(false);
    });

    test('variable.except leaves out the shared variable, and includesVariable: true takes any other answer', () => {
        const facts = createFacts();
        recordAnswer(facts, 'たろう');
        recordAnswer(facts, 'やあ');
        const name = { type: 'variable', fromAnswer: true, except: ['メッセージ', 'message'] };
        expect(passes(name, facts, projectOf({ メッセージ: 'やあ' }))).toBe(false);
        expect(passes(name, facts, projectOf({ メッセージ: 'やあ', あだな: 'たろう' }))).toBe(true);
        const joined = { type: 'variable', name: 'メッセージ', value: /[：:]/, includesVariable: true };
        expect(passes(joined, facts, projectOf({ メッセージ: 'たろう：やあ', あだな: 'たろう' }))).toBe(true);
        // 作っただけの変数（0）や、決まった名前では通さない
        expect(passes(joined, facts, projectOf({ メッセージ: 'シマラビ：10', 変数: 0 }))).toBe(false);
        expect(passes(joined, facts, projectOf({ メッセージ: 'シマラビ：やあ', あだな: 'たろう' }))).toBe(false);
        expect(validateGoal([{ ...name, except: 1 }])).toEqual([
            'goal[0]: variable.except must be a variable name or an array of names',
        ]);
    });

    test('uses.lastAfter: the block ran again after the other one', () => {
        const condition = {
            type: 'uses',
            blocks: [{ opcode: 'sensing_askandwait', lastAfter: ['looks_say', 'looks_sayforsecs'] }],
        };
        const facts = createFacts();
        const run = startRun(facts, { trigger: flag, targetId: 'cat' });
        recordExecution(facts, run, 'sensing_askandwait', { QUESTION: 'a' });
        expect(passes(condition, facts)).toBe(false);
        recordExecution(facts, run, 'looks_sayforsecs', { MESSAGE: 'no' });
        expect(passes(condition, facts)).toBe(false);
        recordExecution(facts, run, 'sensing_askandwait', { QUESTION: 'a' });
        expect(passes(condition, facts)).toBe(true);
        expect(validateGoal([{ type: 'uses', blocks: [{ opcode: 'a', lastAfter: 1 }] }])).toEqual([
            'goal[0].blocks[0]: lastAfter must be an opcode or an array of opcodes',
        ]);
    });

    test('said.after: said after the other block ran in the same script', () => {
        const condition = { type: 'said', equalsAnswer: true, after: ['control_repeat_until', 'control_forever'] };
        const facts = createFacts();
        const run = startRun(facts, { trigger: flag, targetId: 'cat' });
        const say = (text) => {
            recordExecution(facts, run, 'looks_say', { MESSAGE: text });
            recordSay(facts, { targetId: 'cat', text, run });
        };
        recordAnswer(facts, 'a');
        say('a');
        recordExecution(facts, run, 'control_repeat_until', {});
        expect(passes(condition, facts)).toBe(false);
        // 言ったスクリプトが分からないとき
        recordSay(facts, { targetId: 'cat', text: 'a' });
        expect(passes(condition, facts)).toBe(false);
        say('a');
        expect(passes(condition, facts)).toBe(true);
        expect(validateGoal([{ type: 'said', text: 'a', after: 1 }])).toEqual([
            'goal[0]: said.after must be an opcode or an array of opcodes',
        ]);
    });

    test('forgetSenders: a name sent by mistake can come from the other side after the program is changed', () => {
        const condition = {
            type: 'uses',
            trigger: { hat: 'event_whenbroadcastreceived', message: 'm', sentBy: 'remote' },
            blocks: [],
        };
        const facts = createFacts();
        recordExecution(facts, startRun(facts, { trigger: clicked, targetId: 'cat' }), 'event_broadcast', {
            BROADCAST_OPTION: 'm',
        });
        recordStart(facts, { trigger: received('m'), targetId: 'cat' });
        expect(passes(condition, facts)).toBe(false);
        // まだ送るプログラムなら、記録を残す
        forgetSenders(facts, ['M']);
        recordStart(facts, { trigger: received('m'), targetId: 'cat' });
        expect(passes(condition, facts)).toBe(false);
        forgetSenders(facts, ['other']);
        expect(passes(condition, facts)).toBe(false);
        recordStart(facts, { trigger: received('m'), targetId: 'cat' });
        expect(passes(condition, facts)).toBe(true);
    });
});

describe('sequence and the items about one whole run (#5922)', () => {
    const FLAG = { hat: 'event_whenflagclicked' };
    const start = (facts) => startRun(facts, { trigger: { ...FLAG, fields: {} }, targetId: 'cat' });
    const met = (condition, facts) =>
        evaluateGoal([{ type: 'uses', trigger: FLAG, ...condition }], facts, {}).satisfied;
    const play = (facts, ...ops) => {
        const run = start(facts);
        ops.forEach(([opcode, args]) => recordExecution(facts, run, opcode, args));
        return run;
    };

    test('sequence ignores what ran before; order looks at the first executions only', () => {
        const facts = createFacts();
        play(facts, ['set', { VALUE: 0 }], ['ask'], ['set', { VALUE: 'a' }], ['send']);
        expect(met({ blocks: ['set'], order: ['ask', 'set'] }, facts)).toBe(false);
        expect(met({ blocks: ['set'], sequence: ['ask', 'set', ['send', 'sendAndWait']] }, facts)).toBe(true);
        expect(met({ blocks: ['set'], sequence: ['ask', { opcode: 'set', args: { VALUE: 0 } }] }, facts)).toBe(false);
        expect(met({ blocks: ['set'], sequence: ['send', 'set'] }, facts)).toBe(false);
    });

    test('sequence still sees the newest execution of a block that ran many times', () => {
        const facts = createFacts();
        play(facts, ...Array.from({ length: 500 }, () => ['set', { VALUE: 0 }]), ['ask'], ['set', { VALUE: 'a' }]);
        expect(met({ blocks: ['set'], sequence: ['ask', { opcode: 'set', args: { VALUE: 'a' } }] }, facts)).toBe(
            true,
        );
    });

    test('firstAnswer, without and ended look at the run as a whole', () => {
        const facts = createFacts();
        const run = play(facts, ['sensing_askandwait', { QUESTION: '?' }]);
        recordAnswer(facts, 'a');
        recordExecution(facts, run, 'sensing_askandwait', { QUESTION: '?' });
        recordAnswer(facts, 'b');
        const blocks = ['sensing_askandwait'];
        expect(met({ blocks, firstAnswer: 'a' }, facts)).toBe(true);
        expect(met({ blocks, firstAnswer: 'b' }, facts)).toBe(false);
        expect(met({ blocks, without: ['looks_say'] }, facts)).toBe(true);
        recordExecution(facts, run, 'looks_say', { MESSAGE: 'x' });
        expect(met({ blocks, without: [{ opcode: 'looks_say', args: { MESSAGE: 'y' } }] }, facts)).toBe(true);
        expect(met({ blocks, without: ['looks_say'] }, facts)).toBe(false);
        expect(met({ blocks, ended: true }, facts)).toBe(false);
        run.ended = true;
        expect(met({ blocks, ended: true }, facts)).toBe(true);
    });

    test('said.sequence takes only what was said after it', () => {
        const facts = createFacts();
        const said = (text) => evaluateGoal([{ type: 'said', text, sequence: ['ask', 'set'] }], facts, {}).satisfied;
        const run = play(facts, ['set'], ['ask'], ['looks_say']);
        recordSay(facts, { targetId: 'cat', text: 'early', run });
        ['set', 'looks_say'].forEach((opcode) => recordExecution(facts, run, opcode));
        recordSay(facts, { targetId: 'cat', text: 'late', run });
        expect(said('early')).toBe(false);
        expect(said('late')).toBe(true);
    });

    test('sequenceFrom looks at each round, so what an earlier round did is not counted', () => {
        const facts = createFacts();
        const round = { sequence: ['set', 'send'], sequenceFrom: 'ask' };
        // 入れる前に送る: 2 回めの「送る」の前に入れたのは、1 回めの分
        play(facts, ['ask'], ['send'], ['set'], ['ask'], ['send'], ['set']);
        expect(met({ blocks: ['set'], sequence: round.sequence }, facts)).toBe(true);
        expect(met({ blocks: ['set'], ...round }, facts)).toBe(false);
        play(facts, ['ask'], ['set'], ['send'], ['ask']);
        expect(met({ blocks: ['set'], ...round }, facts)).toBe(true);

        const said = (text) =>
            evaluateGoal([{ type: 'said', text, sequence: ['set'], sequenceFrom: 'ask' }], facts, {}).satisfied;
        const run = play(facts, ['ask'], ['set'], ['ask'], ['looks_say']);
        recordSay(facts, { targetId: 'cat', text: 'early', run });
        ['set', 'looks_say'].forEach((opcode) => recordExecution(facts, run, opcode));
        recordSay(facts, { targetId: 'cat', text: 'late', run });
        expect(said('early')).toBe(false);
        expect(said('late')).toBe(true);
    });

    test('splitSaid: two scripts that started together, one for each result', () => {
        const CHECK = 'sensing_touchingobject';
        const speak = (facts, script, results) => {
            const run = start(facts);
            results.forEach((result) => {
                recordCheck(run, CHECK, result);
                if (script[result]) recordSay(facts, { targetId: 'cat', text: script[result], run });
            });
        };
        const split = (one, other, { results = [false, true, false], later = false } = {}) => {
            const facts = createFacts();
            speak(facts, one, results);
            if (later) facts.step += 1;
            speak(facts, other, results);
            return evaluateGoal([{ type: 'splitSaid', check: CHECK }], facts, {}).satisfied;
        };
        const yes = { true: 'a' };
        const no = { false: 'b' };
        expect(split(yes, no)).toBe(true);
        expect(split(no, yes)).toBe(true);
        // 片方だけを作り、言葉を書きかえてもう一度動かした
        expect(split(yes, no, { later: true })).toBe(false);
        expect(split(yes, { true: 'b' })).toBe(false);
        expect(split(yes, { false: 'a' })).toBe(false);
        expect(split(yes, { true: 'b', false: 'b' })).toBe(false);
        expect(split(yes, no, { results: [false] })).toBe(false);
        // 「はい」のときを、まだ見終わっていない（このあと言うかもしれない）
        expect(split(yes, no, { results: [false, true] })).toBe(false);
    });

    test('validateGoal checks the new items', () => {
        const uses = (extra) => validateGoal([{ type: 'uses', blocks: ['a'], ...extra }]);
        expect(
            uses({ sequence: ['a', ['b', 'c'], { opcode: 'd', args: { X: 1 } }], without: ['b'], ended: true }),
        ).toEqual([]);
        expect(uses({ sequence: [] })).toEqual(['goal[0]: sequence must be an array of blocks']);
        expect(uses({ sequenceFrom: 'a' })).toEqual(['goal[0]: sequenceFrom must be an opcode, with sequence']);
        expect(uses({ without: [{}] })).toEqual(['goal[0]: uses.without must be an array of blocks']);
        expect(uses({ ended: false })).toEqual(['goal[0]: uses.ended must be true']);
        expect(validateGoal([{ type: 'splitSaid' }])).toEqual(['goal[0]: splitSaid.check must be an opcode']);
        expect(validateGoal([{ type: 'uses', trigger: { hat: 'h' }, blocks: [], sequence: ['a'] }])).toEqual([
            'goal[0]: uses without blocks cannot have sequence, firstAnswer, without or ended',
        ]);
    });
});
