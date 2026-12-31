/**
 * Unit tests for the lesson goal monitor (src/lib/lessons/goal-monitor.js) and the
 * VM execution hook. The VM is replaced by a small fake runtime: an EventEmitter with
 * `getOpcodeFunction`, targets and threads shaped like scratch-vm's.
 */
import EventEmitter from 'events';
import {
    attachGoalMonitor,
    emitRubyEditApplied,
    RUBY_EDIT_APPLIED_EVENT,
    KOSHIEN_MOCK_STATE_EVENT,
    readKoshienPlayer,
    takeCostumeCounts,
    takeSnapshot,
} from '../../../../src/lib/lessons/goal-monitor';
import { hookOpcodeExecution, isExecutionHooked } from '../../../../src/lib/lessons/vm-execution-hook';

const makeTarget = ({ id, isStage = false, blocks = {}, variables = {}, costumes = 1 }) => ({
    id,
    isStage,
    isOriginal: true,
    variables,
    blocks: {
        resetCache: jest.fn(),
        getBlock: (blockId) => blocks[blockId] || null,
    },
    getCostumes: () => Array(costumes).fill({}),
});

const makeRuntime = (targets) => {
    const runtime = new EventEmitter();
    runtime.targets = targets;
    runtime.flyoutBlocks = { resetCache: jest.fn() };
    runtime.getTargetForStage = () => targets.find((t) => t.isStage) || null;
    runtime._primitives = {};
    runtime.getOpcodeFunction = function (opcode) {
        return this._primitives[opcode];
    };
    runtime.getIsHat = (opcode) => String(opcode).startsWith('event_when');
    return runtime;
};

const makeVm = (targets, loaded = []) => {
    const runtime = makeRuntime(targets);
    return {
        runtime,
        extensionManager: { isExtensionLoaded: (id) => loaded.includes(id) },
    };
};

// Run `opcode` the way execute.js does: fetch the (wrapped) primitive and call it with
// the shared block utility whose `thread` points at the running thread.
const exec = (runtime, thread, opcode, args = {}) =>
    runtime.getOpcodeFunction(opcode)(args, { thread, target: thread.target });

const hatThread = (target, topBlock, extra = {}) => ({ topBlock, target, blockContainer: target.blocks, ...extra });

describe('hookOpcodeExecution', () => {
    test('wraps primitives once per runtime and notifies listeners with the thread', () => {
        const runtime = makeRuntime([]);
        const say = jest.fn(() => 'said');
        runtime._primitives.looks_say = say;
        const listener = jest.fn();
        const unhook = hookOpcodeExecution(runtime, listener);
        expect(isExecutionHooked(runtime)).toBe(true);

        const thread = { topBlock: 'b1' };
        const result = runtime.getOpcodeFunction('looks_say')({ MESSAGE: 'hi' }, { thread });
        expect(result).toBe('said');
        expect(say).toHaveBeenCalledWith({ MESSAGE: 'hi' }, { thread });
        expect(listener).toHaveBeenCalledWith('looks_say', { MESSAGE: 'hi' }, { thread });

        // the same wrapper is returned for the same primitive (execute.js caches it)
        expect(runtime.getOpcodeFunction('looks_say')).toBe(runtime.getOpcodeFunction('looks_say'));
        // hats without a primitive stay undefined
        expect(runtime.getOpcodeFunction('event_whenflagclicked')).toBeUndefined();

        unhook();
        runtime.getOpcodeFunction('looks_say')({ MESSAGE: 'again' }, { thread });
        expect(listener).toHaveBeenCalledTimes(1);
        expect(say).toHaveBeenCalledTimes(2);
    });

    test('records only the outer primitive when one primitive calls another', () => {
        const runtime = makeRuntime([]);
        runtime._primitives.inner = jest.fn();
        runtime._primitives.outer = (args, util) => runtime.getOpcodeFunction('inner')(args, util);
        const listener = jest.fn();
        hookOpcodeExecution(runtime, listener);
        runtime.getOpcodeFunction('outer')({}, { thread: {} });
        expect(listener.mock.calls.map((c) => c[0])).toEqual(['outer']);
        expect(runtime._primitives.inner).toHaveBeenCalledTimes(1);
    });

    test('re-wraps when the primitive is replaced (extension load / mesh override)', () => {
        const runtime = makeRuntime([]);
        runtime._primitives.event_broadcast = jest.fn();
        const listener = jest.fn();
        hookOpcodeExecution(runtime, listener);
        const first = runtime.getOpcodeFunction('event_broadcast');
        runtime._primitives.event_broadcast = jest.fn();
        const second = runtime.getOpcodeFunction('event_broadcast');
        expect(second).not.toBe(first);
        second({}, { thread: {} });
        expect(runtime._primitives.event_broadcast).toHaveBeenCalledTimes(1);
    });

    test('a failing listener does not break the block', () => {
        const runtime = makeRuntime([]);
        runtime._primitives.looks_say = () => 'ok';
        const error = jest.spyOn(console, 'error').mockImplementation(() => {});
        hookOpcodeExecution(runtime, () => {
            throw new Error('boom');
        });
        expect(runtime.getOpcodeFunction('looks_say')({}, { thread: {} })).toBe('ok');
        expect(error).toHaveBeenCalled();
        error.mockRestore();
    });
});

describe('attachGoalMonitor', () => {
    let cat;
    let stage;
    let vm;
    let runtime;

    beforeEach(() => {
        cat = makeTarget({
            id: 'cat',
            blocks: {
                spaceHat: {
                    opcode: 'event_whenkeypressed',
                    fields: { KEY_OPTION: { name: 'KEY_OPTION', value: 'space' } },
                },
                clickHat: { opcode: 'event_whenthisspriteclicked', fields: {} },
            },
            costumes: 2,
        });
        stage = makeTarget({
            id: 'stage',
            isStage: true,
            variables: { v1: { name: '回数', type: '', value: 0 } },
        });
        vm = makeVm([stage, cat]);
        runtime = vm.runtime;
        runtime._primitives.sound_play = jest.fn();
        runtime._primitives.sound_playuntildone = jest.fn();
        runtime._primitives.looks_say = jest.fn();
    });

    test('calls onSatisfied once at the next step after a uses goal is met, then detaches', () => {
        const onSatisfied = jest.fn();
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenkeypressed', key: 'space' },
                blocks: ['sound_playuntildone', 'sound_play'],
            },
        ];
        attachGoalMonitor(vm, goal, onSatisfied);
        // caches are reset so blocks cached before the hook pick up the wrapped primitive
        expect(cat.blocks.resetCache).toHaveBeenCalled();
        expect(runtime.flyoutBlocks.resetCache).toHaveBeenCalled();

        const thread = hatThread(cat, 'spaceHat');
        exec(runtime, thread, 'sound_playuntildone', { SOUND_MENU: 'ニャー' });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();

        exec(runtime, thread, 'sound_play', { SOUND_MENU: 'Owl' });
        expect(onSatisfied).not.toHaveBeenCalled(); // evaluated on the next step, not inline
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);

        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
        expect(runtime.listenerCount('BEFORE_STEP')).toBe(0);
        expect(runtime.listenerCount('SAY')).toBe(0);
    });

    test('ignores scripts run by clicking them and monitor threads', () => {
        const onSatisfied = jest.fn();
        const goal = [
            { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: ['sound_play'] },
        ];
        attachGoalMonitor(vm, goal, onSatisfied);
        exec(runtime, hatThread(cat, 'spaceHat', { stackClick: true }), 'sound_play');
        exec(runtime, hatThread(cat, 'spaceHat', { updateMonitor: true }), 'sound_play');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        exec(runtime, hatThread(cat, 'spaceHat'), 'sound_play');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('detach stops watching', () => {
        const onSatisfied = jest.fn();
        const goal = [
            { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: ['sound_play'] },
        ];
        const detach = attachGoalMonitor(vm, goal, onSatisfied);
        detach();
        exec(runtime, hatThread(cat, 'spaceHat'), 'sound_play');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        expect(runtime.listenerCount('BEFORE_STEP')).toBe(0);
    });

    test('said: SAY and ANSWER events feed the facts, with the variables at that time', () => {
        const onSatisfied = jest.fn();
        const goal = [
            { type: 'said', text: '正解です', answer: { eq: 7 } },
            { type: 'said', equalsVariable: '回数' },
        ];
        attachGoalMonitor(vm, goal, onSatisfied);
        runtime.emit('SAY', cat, 'say', '正解です'); // before any answer
        runtime.emit('ANSWER', '7');
        runtime.emit('SAY', cat, 'say', '正解です');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        stage.variables.v1.value = 3;
        runtime.emit('SAY', cat, 'say', 3);
        runtime.emit('SAY', cat, 'say', ''); // bubble cleared: ignored
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('said: a line said inside a block remembers the script that said it (said.trigger, #1643)', () => {
        const onSatisfied = jest.fn();
        const goal = [{ type: 'said', text: 'やあ', trigger: { hat: 'event_whenthisspriteclicked' } }];
        // 「言う」は見張りのすぐあとに、同じブロックの中で SAY を出す
        runtime._primitives.looks_say = (args, util) => runtime.emit('SAY', util.target, 'say', args.MESSAGE);
        attachGoalMonitor(vm, goal, onSatisfied);
        exec(runtime, hatThread(cat, 'spaceHat'), 'looks_say', { MESSAGE: 'やあ' });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        // ほかのスプライトの SAY（ブロックの外から出たもの）は、最後に動いたスクリプトのものにしない
        runtime.emit('SAY', stage, 'say', 'やあ');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        exec(runtime, hatThread(cat, 'clickHat'), 'looks_say', { MESSAGE: 'やあ' });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('said: the script is used for one SAY only, and the values from other mesh nodes are kept (#1643)', () => {
        const onSatisfied = jest.fn();
        const goal = [{ type: 'said', text: 'うれしい', trigger: { hat: 'event_whenthisspriteclicked' } }];
        runtime._primitives.looks_say = (args, util) => runtime.emit('SAY', util.target, 'say', args.MESSAGE);
        attachGoalMonitor(vm, goal, onSatisfied);
        exec(runtime, hatThread(cat, 'clickHat'), 'looks_say', { MESSAGE: '' });
        // 同じスプライトから、ブロックの外で出た 2 回目の SAY は、押したスクリプトのものにしない
        runtime.emit('SAY', cat, 'say', 'うれしい');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();

        const remote = jest.fn();
        const goal2 = [{ type: 'said', text: 'うれしい', remoteValue: true }];
        runtime.peripheralExtensions = {
            meshV2: {
                meshService: {
                    meshId: 'me',
                    remoteData: { me: { 気分: { value: 'うれしい' } }, other: { 気分: { value: 'ねむい' } } },
                },
            },
        };
        attachGoalMonitor(vm, goal2, remote);
        runtime.emit('SAY', cat, 'say', 'うれしい');
        runtime.emit('BEFORE_STEP');
        // 自分のノードの値（自分の変数のセンサーの値）は入れない
        expect(remote).not.toHaveBeenCalled();
        runtime.peripheralExtensions.meshV2.meshService.remoteData.other.気分.value = 'うれしい';
        runtime.emit('SAY', cat, 'say', 'うれしい');
        runtime.emit('BEFORE_STEP');
        expect(remote).toHaveBeenCalledTimes(1);
    });

    test('result goals re-evaluate when the project changes (costumes, sprites, extensions)', () => {
        const onSatisfied = jest.fn();
        const goal = [
            { type: 'costumes', added: 1 },
            { type: 'sprites', min: 2 },
        ];
        attachGoalMonitor(vm, goal, onSatisfied);
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();

        cat.getCostumes = () => [{}, {}, {}];
        runtime.emit('PROJECT_CHANGED');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();

        runtime.targets.push(makeTarget({ id: 'penguin', costumes: 4 }));
        runtime.emit('targetWasCreated');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('variable goal reads the stage variable at the next step', () => {
        const onSatisfied = jest.fn();
        attachGoalMonitor(vm, [{ type: 'variable', name: '回数', value: { gte: 3 } }], onSatisfied);
        runtime._primitives.data_changevariableby = () => {
            stage.variables.v1.value += 1;
        };
        const thread = hatThread(cat, 'clickHat');
        for (let i = 0; i < 3; i += 1) {
            exec(runtime, thread, 'data_changevariableby', { VARIABLE: '回数', VALUE: 1 });
            runtime.emit('BEFORE_STEP');
        }
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('broadcast args ({id, name}) are recorded as the message name', () => {
        const onSatisfied = jest.fn();
        const penguin = makeTarget({
            id: 'penguin',
            blocks: {
                recv: {
                    opcode: 'event_whenbroadcastreceived',
                    fields: { BROADCAST_OPTION: { name: 'BROADCAST_OPTION', value: 'あいさつ', id: 'm1' } },
                },
            },
        });
        runtime.targets.push(penguin);
        runtime._primitives.event_broadcast = jest.fn();
        runtime._primitives.looks_sayforsecs = jest.fn();
        const goal = [
            {
                type: 'uses',
                trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                blocks: ['looks_sayforsecs'],
            },
        ];
        attachGoalMonitor(vm, goal, onSatisfied);
        exec(runtime, hatThread(cat, 'clickHat'), 'event_broadcast', {
            BROADCAST_OPTION: { id: 'm1', name: 'あいさつ' },
        });
        exec(runtime, hatThread(penguin, 'recv'), 'looks_sayforsecs', { MESSAGE: 'やあ！', SECS: 2 });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });
});

// メッシュの拡張は、ほかのノードから届いた合図を「送る」の関数で流す。そのときのスレッドは「送る」を動かして
// いないので、送ったことにしない（`sentBy: 'remote'` が通るように・#1645）
describe('attachGoalMonitor and the broadcasts the mesh delivers', () => {
    test('a broadcast is recorded only while the thread is at a broadcast block', () => {
        const blocks = {
            flagHat: { opcode: 'event_whenflagclicked', fields: {} },
            ask: { opcode: 'sensing_askandwait', fields: {} },
            send: { opcode: 'event_broadcast', fields: {} },
            recv: {
                opcode: 'event_whenbroadcastreceived',
                fields: { BROADCAST_OPTION: { name: 'BROADCAST_OPTION', value: 'シマネコがよんだ', id: 'm1' } },
            },
        };
        const shimaraby = makeTarget({ id: 'shimaraby', blocks });
        const vm = makeVm([shimaraby]);
        const runtime = vm.runtime;
        runtime._primitives.event_broadcast = jest.fn();
        runtime._primitives.looks_sayforsecs = jest.fn();
        const onSatisfied = jest.fn();
        attachGoalMonitor(
            vm,
            [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'remote' },
                    blocks: ['looks_sayforsecs'],
                },
            ],
            onSatisfied,
        );
        const thread = (topBlock, at) => ({ ...hatThread(shimaraby, topBlock), peekStack: () => at });
        // 届いた合図: 聞いて待つにいるスレッドの util で「送る」の関数が呼ばれる
        exec(runtime, thread('flagHat', 'ask'), 'event_broadcast', {
            BROADCAST_OPTION: { id: null, name: 'シマネコがよんだ' },
        });
        exec(runtime, thread('recv', 'recv'), 'looks_sayforsecs', { MESSAGE: '既読', SECS: 2 });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    // 「送って待つ」などで別のメッセージの「送る」に止まっているスレッドの util で、届いた合図が流れたとき
    test('a delivered message is not recorded on a thread waiting at a broadcast of another message', () => {
        const blocks = {
            flagHat: { opcode: 'event_whenflagclicked', fields: {} },
            wait: {
                opcode: 'event_broadcastandwait',
                inputs: { BROADCAST_INPUT: { block: 'menu', shadow: 'menu' } },
            },
            menu: {
                opcode: 'event_broadcast_menu',
                fields: { BROADCAST_OPTION: { name: 'BROADCAST_OPTION', value: 'シマラビのメッセージ', id: 'm2' } },
            },
            recv: {
                opcode: 'event_whenbroadcastreceived',
                fields: { BROADCAST_OPTION: { name: 'BROADCAST_OPTION', value: 'シマネコがよんだ', id: 'm1' } },
            },
        };
        const shimaraby = makeTarget({ id: 'shimaraby', blocks });
        const vm = makeVm([shimaraby]);
        const runtime = vm.runtime;
        runtime._primitives.event_broadcast = jest.fn();
        runtime._primitives.event_broadcastandwait = jest.fn();
        runtime._primitives.looks_sayforsecs = jest.fn();
        const onSatisfied = jest.fn();
        attachGoalMonitor(
            vm,
            [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'remote' },
                    blocks: ['looks_sayforsecs'],
                },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        { opcode: 'event_broadcastandwait', args: { BROADCAST_OPTION: 'シマラビのメッセージ' } },
                    ],
                },
            ],
            onSatisfied,
        );
        const thread = (topBlock, at) => ({ ...hatThread(shimaraby, topBlock), peekStack: () => at });
        const waiting = thread('flagHat', 'wait');
        // 自分で送った（止まっているブロックのメッセージと同じ）は記録する
        exec(runtime, waiting, 'event_broadcastandwait', {
            BROADCAST_OPTION: { id: 'm2', name: 'シマラビのメッセージ' },
        });
        // 届いた合図（別の名前）は記録しない
        exec(runtime, waiting, 'event_broadcast', { BROADCAST_OPTION: { id: null, name: 'シマネコがよんだ' } });
        exec(runtime, thread('recv', 'recv'), 'looks_sayforsecs', { MESSAGE: '既読', SECS: 2 });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('a broadcast from a broadcast block is recorded as sent by this project', () => {
        const blocks = {
            clickHat: { opcode: 'event_whenthisspriteclicked', fields: {} },
            send: { opcode: 'event_broadcast', fields: {} },
            recv: {
                opcode: 'event_whenbroadcastreceived',
                fields: { BROADCAST_OPTION: { name: 'BROADCAST_OPTION', value: 'シマネコがよんだ', id: 'm1' } },
            },
        };
        const shimaraby = makeTarget({ id: 'shimaraby', blocks });
        const vm = makeVm([shimaraby]);
        const runtime = vm.runtime;
        runtime._primitives.event_broadcast = jest.fn();
        runtime._primitives.looks_sayforsecs = jest.fn();
        const onSatisfied = jest.fn();
        attachGoalMonitor(
            vm,
            [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'remote' },
                    blocks: ['looks_sayforsecs'],
                },
            ],
            onSatisfied,
        );
        const thread = (topBlock, at) => ({ ...hatThread(shimaraby, topBlock), peekStack: () => at });
        exec(runtime, thread('clickHat', 'send'), 'event_broadcast', {
            BROADCAST_OPTION: { id: 'm1', name: 'シマネコがよんだ' },
        });
        exec(runtime, thread('recv', 'recv'), 'looks_sayforsecs', { MESSAGE: '既読', SECS: 2 });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
    });
});

describe('takeSnapshot / takeCostumeCounts', () => {
    test('collects sprites, costumes, variables and extension state', () => {
        const cat = makeTarget({ id: 'cat', costumes: 2, variables: { a: { name: 'x', type: '', value: 1 } } });
        const stage = makeTarget({
            id: 'stage',
            isStage: true,
            costumes: 1,
            variables: { l: { name: 'トーク', type: 'list', value: ['a'] } },
        });
        const clone = { ...makeTarget({ id: 'clone' }), isOriginal: false };
        const vm = makeVm([stage, cat, clone], ['text2speech']);
        const baseline = takeCostumeCounts(vm.runtime);
        expect(baseline).toEqual({
            stage: { isStage: true, count: 1, current: null },
            cat: { isStage: false, count: 2, current: null },
        });
        const snap = takeSnapshot(vm, baseline);
        expect(snap.spriteCount).toBe(1);
        expect(snap.baselineCostumes).toBe(baseline);
        expect(snap.variables).toEqual([
            { name: 'トーク', type: 'list', value: ['a'], isStage: true },
            { name: 'x', type: '', value: 1, isStage: false },
        ]);
        expect(snap.isExtensionLoaded('text2speech')).toBe(true);
        expect(snap.isExtensionLoaded('music')).toBe(false);
    });
});

describe('attachGoalMonitor for lesson 0 (#2134)', () => {
    let runtime;
    let vm;
    let cat;
    beforeEach(() => {
        cat = makeTarget({
            id: 'cat',
            blocks: { areaBlock: { opcode: 'motion_movesteps', fields: {} } },
            costumes: 2,
        });
        cat.x = 0;
        cat.y = 0;
        cat.currentCostume = 0;
        const stage = makeTarget({ id: 'stage', isStage: true });
        vm = makeVm([stage, cat]);
        runtime = vm.runtime;
        runtime._primitives.motion_movesteps = jest.fn();
        // パレットのブロックはスプライトのブロックに無く、flyoutBlocks にある
        const flyout = { paletteBlock: { opcode: 'motion_movesteps', fields: {} } };
        runtime.flyoutBlocks.getBlock = (id) => flyout[id] || null;
    });

    test('tells a block clicked in the palette from one clicked in the code area', () => {
        const onSatisfied = jest.fn();
        attachGoalMonitor(
            vm,
            [{ type: 'uses', trigger: { click: 'palette' }, blocks: ['motion_movesteps'] }],
            onSatisfied,
        );
        exec(runtime, hatThread(cat, 'areaBlock', { stackClick: true }), 'motion_movesteps');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        exec(runtime, hatThread(cat, 'paletteBlock', { stackClick: true }), 'motion_movesteps');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('moved: the sprite dragged away from the start', () => {
        const onSatisfied = jest.fn();
        attachGoalMonitor(vm, [{ type: 'moved' }], onSatisfied);
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        cat.x = 50;
        runtime.emit('PROJECT_CHANGED');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('currentCostume is checked again on TARGETS_UPDATE (the costumes tab does not change the project)', () => {
        const onSatisfied = jest.fn();
        attachGoalMonitor(vm, [{ type: 'currentCostume', number: 2 }], onSatisfied);
        runtime.emit('BEFORE_STEP');
        cat.currentCostume = 1;
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        runtime.emit('TARGETS_UPDATE');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('reads the editor screen with getUi, and refresh() books a check', () => {
        const onSatisfied = jest.fn();
        const ui = { activeTab: 'costumes', partQuizSolved: 0 };
        const detach = attachGoalMonitor(
            vm,
            [
                { type: 'tab', tab: 'code' },
                { type: 'partQuiz', count: 2 },
            ],
            onSatisfied,
            { getUi: () => ui },
        );
        runtime.emit('BEFORE_STEP');
        ui.activeTab = 'code';
        ui.partQuizSolved = 2;
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        detach.refresh();
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });
});

describe('attachGoalMonitor and the Studuino command record (#2193)', () => {
    test('the record events of the extension meet a boardCommand goal', () => {
        const vm = makeVm([makeTarget({ id: 'stage', isStage: true })]);
        const runtime = vm.runtime;
        const onSatisfied = jest.fn();
        const goal = [
            { type: 'boardCommand', kind: 'led', value: 'on', whenSensor: { sensor: 'light', value: { lt: 50 } } },
        ];
        const detach = attachGoalMonitor(vm, goal, onSatisfied);
        runtime.emit('STUDUINO_COMMAND_LOG', {
            board: 'device',
            kind: 'sensorRead',
            port: 'A6',
            sensor: 'light',
            value: 20,
        });
        runtime.emit('STUDUINO_COMMAND_LOG_CLEAR');
        runtime.emit('STUDUINO_COMMAND_LOG', { board: 'device', kind: 'led', port: 'A0', value: 'on' });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        runtime.emit('STUDUINO_COMMAND_LOG', {
            board: 'device',
            kind: 'sensorRead',
            port: 'A6',
            sensor: 'light',
            value: 20,
        });
        runtime.emit('STUDUINO_COMMAND_LOG', { board: 'device', kind: 'led', port: 'A0', value: 'on' });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
        expect(runtime.listenerCount('STUDUINO_COMMAND_LOG')).toBe(0);
        detach();
    });
});

// ルビーのコース（#3042）: ルビータブで書きかえた Ruby がブロックになったら、エディタが runtime に知らせる
describe('attachGoalMonitor and the Ruby edited in the Ruby tab (#3042)', () => {
    let runtime;
    let vm;
    let cat;
    beforeEach(() => {
        cat = makeTarget({ id: 'cat', blocks: { flag: { opcode: 'event_whenflagclicked', fields: {} } } });
        vm = makeVm([makeTarget({ id: 'stage', isStage: true }), cat]);
        runtime = vm.runtime;
        runtime._primitives.looks_say = jest.fn();
    });

    test('a script run after the Ruby edit was applied satisfies rubyEdited', () => {
        const onSatisfied = jest.fn();
        const detach = attachGoalMonitor(vm, [{ type: 'rubyEdited' }], onSatisfied);
        exec(runtime, hatThread(cat, 'flag'), 'looks_say', { MESSAGE: 'a' });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        emitRubyEditApplied(vm);
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();
        exec(runtime, hatThread(cat, 'flag'), 'looks_say', { MESSAGE: 'a' });
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
        expect(runtime.listenerCount(RUBY_EDIT_APPLIED_EVENT)).toBe(0);
        detach();
    });

    test('emitRubyEditApplied does nothing without a VM', () => {
        expect(() => emitRubyEditApplied(null)).not.toThrow();
        expect(() => emitRubyEditApplied({})).not.toThrow();
    });
});

describe('練習ゲームの状態（甲子園）', () => {
    const mockState = (pawn = {}, game = {}) => ({
        connected: true,
        side: 1,
        game: {
            turn: 3,
            over: false,
            ...game,
            pawns: [
                { side: 1, isUser: true, score: 0, status: 'playing', items: {}, goalTurn: null, ...pawn },
                { side: 2, isUser: false, score: 99, status: 'completed', items: { e: 1 }, goalTurn: 2 },
            ],
        },
    });

    test('readKoshienPlayer は、自分のプレイヤーの状態だけを取り出す', () => {
        expect(readKoshienPlayer(null)).toBeNull();
        expect(readKoshienPlayer({ connected: false, game: null })).toBeNull();
        expect(readKoshienPlayer(mockState({ score: 12, items: { a: 1 } }))).toEqual({
            status: 'playing',
            score: 12,
            goalTurn: null,
            items: { a: 1 },
            turn: 3,
            over: false,
        });
    });

    test('見張りを始めたあとに始まったゲームで判定する（前のゲームの状態は見ない）', () => {
        const runtime = makeRuntime([makeTarget({ id: 'stage', isStage: true })]);
        const vm = { runtime, extensionManager: { isExtensionLoaded: () => true } };
        // 見張りを始める前に、もうゴールしたゲームがあった
        runtime.koshienMockState = mockState({ status: 'completed', goalTurn: 5 });
        const onSatisfied = jest.fn();
        const detach = attachGoalMonitor(vm, [{ type: 'koshien', goal: true }], onSatisfied);
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();

        // 前のゲームのプログラムが動いたままで、「ターン終了」のたびにゴールした状態が届く
        runtime.emit(KOSHIEN_MOCK_STATE_EVENT, mockState({ status: 'completed', goalTurn: 5 }, { turn: 9 }));
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();

        // 緑の旗などで新しいゲームが始まる（拡張機能はまず game の無い状態を出す）
        runtime.emit(KOSHIEN_MOCK_STATE_EVENT, { connected: false, game: null });
        runtime.emit(KOSHIEN_MOCK_STATE_EVENT, mockState());
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).not.toHaveBeenCalled();

        runtime.emit(KOSHIEN_MOCK_STATE_EVENT, mockState({ status: 'completed', goalTurn: 8 }));
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
        expect(runtime.listenerCount(KOSHIEN_MOCK_STATE_EVENT)).toBe(0);
        detach();
    });

    test('見張りを始めたときにゲームが無ければ、次に届くゲームで判定する', () => {
        const runtime = makeRuntime([makeTarget({ id: 'stage', isStage: true })]);
        const vm = { runtime, extensionManager: { isExtensionLoaded: () => true } };
        const onSatisfied = jest.fn();
        const detach = attachGoalMonitor(vm, [{ type: 'koshien', goal: true }], onSatisfied);
        runtime.emit(KOSHIEN_MOCK_STATE_EVENT, mockState({ status: 'completed', goalTurn: 4 }));
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
        detach();
    });

    test('takeSnapshot は、渡した練習ゲームの状態を koshien に載せる', () => {
        const vm = makeVm([makeTarget({ id: 'stage', isStage: true })]);
        expect(takeSnapshot(vm, {}, {}, {}).koshien).toBeNull();
        expect(takeSnapshot(vm, {}, {}, {}, mockState({ score: 7 })).koshien.score).toBe(7);
    });
});

describe('attachGoalMonitor with task parts (#5856)', () => {
    const FLAG = { hat: 'event_whenflagclicked' };
    const words = (text) => ({ ja: text, 'ja-Hira': text, en: text });
    const blocks = { hat: { opcode: 'event_whenflagclicked', fields: {} } };
    let cat;
    let vm;
    let runtime;

    // scratch-vm の _pushThread / _restartThread と同じ形（スレッドを作って返す）
    const makeCat = (id, name, costumes) => ({
        ...makeTarget({ id, blocks, costumes }),
        getName: () => name,
        x: 0,
        y: 0,
    });

    beforeEach(() => {
        cat = makeCat('cat', 'ネコ', 2);
        vm = makeVm([makeTarget({ id: 'stage', isStage: true }), cat]);
        runtime = vm.runtime;
        runtime._primitives.looks_say = jest.fn();
        runtime._pushThread = (topBlock, target, opts = {}) => hatThread(target, topBlock, opts);
        runtime._restartThread = (thread) => ({ ...thread });
    });

    const attach = (parts, onSatisfied = jest.fn()) => {
        const seen = [];
        const goal = parts.flatMap((part) => part.goal);
        const detach = attachGoalMonitor(vm, goal, onSatisfied, { parts, onPartsChange: (done) => seen.push(done) });
        return { detach, onSatisfied, seen };
    };
    const startAndSay = [
        { words: words('start'), goal: [{ type: 'uses', trigger: FLAG, blocks: [] }] },
        { words: words('say'), goal: [{ type: 'uses', trigger: FLAG, blocks: ['looks_say'] }] },
    ];

    test('tells which phrases are done, only when that changes', () => {
        const { seen, onSatisfied } = attach(startAndSay);
        runtime.emit('BEFORE_STEP');
        expect(seen).toEqual([[false, false]]);
        // ハットだけで、ブロックは 1 つも動かない
        const thread = runtime._pushThread('hat', cat);
        runtime.emit('BEFORE_STEP');
        runtime.emit('PROJECT_CHANGED');
        runtime.emit('BEFORE_STEP');
        expect(seen).toEqual([
            [false, false],
            [true, false],
        ]);
        exec(runtime, thread, 'looks_say');
        runtime.emit('BEFORE_STEP');
        expect(seen[2]).toEqual([true, true]);
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('knows a sprite that was added after the start, its clones too (addedSprite)', () => {
        const added = { type: 'uses', trigger: { addedSprite: true }, blocks: ['looks_say'] };
        const { seen } = attach([{ words: words('added'), goal: [added] }]);
        const says = (target) => {
            exec(runtime, runtime._pushThread('hat', target), 'looks_say');
            runtime.emit('BEFORE_STEP');
        };
        says(cat);
        // ネコのクローンは、id が新しくても足したスプライトではない
        says({ ...makeCat('clone', 'ネコ', 2), isOriginal: false, sprite: { clones: [cat] } });
        expect(seen).toEqual([[false]]);
        const mouse = makeCat('mouse', 'ネズミ', 1);
        runtime.targets.push(mouse);
        says(mouse);
        expect(seen).toEqual([[false], [true]]);
    });

    test('a restarted script is a start too; monitors and hats that decide by themselves are not', () => {
        const { seen } = attach(startAndSay);
        runtime._pushThread('hat', cat, { updateMonitor: true });
        runtime._primitives.event_whenflagclicked = () => false;
        runtime._pushThread('hat', cat);
        runtime.emit('BEFORE_STEP');
        expect(seen).toEqual([[false, false]]);
        delete runtime._primitives.event_whenflagclicked;
        runtime._restartThread(hatThread(cat, 'hat'));
        runtime.emit('BEFORE_STEP');
        expect(seen[1]).toEqual([true, false]);
    });

    test('a block without a hat clicked directly is not recorded as a start', () => {
        blocks.say = { opcode: 'looks_say', fields: {} };
        const { seen } = attach([
            { words: words('any'), goal: [{ type: 'uses', trigger: { click: 'any' }, blocks: [] }] },
        ]);
        runtime._pushThread('say', cat, { stackClick: true });
        runtime.emit('PROJECT_CHANGED');
        runtime.emit('BEFORE_STEP');
        expect(seen).toEqual([[false]]);
        delete blocks.say;
    });

    // 「音量 > 10 のとき」などは、動かないときもハットの関数が毎回呼ばれる
    test('a hat that decides by itself is the trigger only when a block under it has run', () => {
        const { seen } = attach([startAndSay[0]]);
        runtime._primitives.event_whenflagclicked = () => false;
        const thread = runtime._pushThread('hat', cat);
        exec(runtime, thread, 'event_whenflagclicked');
        runtime.emit('BEFORE_STEP');
        expect(seen).toEqual([[false]]);
        exec(runtime, thread, 'looks_say');
        runtime.emit('BEFORE_STEP');
        expect(seen[1]).toEqual([true]);
    });

    test('a phrase done once stays done after 200 more runs', () => {
        const parts = [
            startAndSay[1],
            { words: words('hide'), goal: [{ type: 'uses', trigger: FLAG, blocks: ['looks_hide'] }] },
        ];
        runtime._primitives.looks_hide = jest.fn();
        runtime._primitives.motion_movesteps = jest.fn();
        const { seen, onSatisfied } = attach(parts);
        exec(runtime, runtime._pushThread('hat', cat), 'looks_say');
        runtime.emit('BEFORE_STEP');
        for (let i = 0; i < 205; i += 1) {
            exec(runtime, runtime._pushThread('hat', cat), 'motion_movesteps');
            runtime.emit('BEFORE_STEP');
        }
        expect(seen[seen.length - 1]).toEqual([true, false]);
        exec(runtime, runtime._pushThread('hat', cat), 'looks_hide');
        runtime.emit('BEFORE_STEP');
        expect(onSatisfied).toHaveBeenCalledTimes(1);
    });

    test('stops listening to the starts when detached', () => {
        const { detach, seen } = attach(startAndSay);
        detach();
        runtime._pushThread('hat', cat);
        runtime.emit('BEFORE_STEP');
        expect(seen).toEqual([]);
    });

    describe('the baselines after another project is loaded', () => {
        const added = { words: words('costume'), goal: [{ type: 'costumes', added: 1 }] };
        const moved = { words: words('move'), goal: [{ type: 'moved' }] };
        const load = (target) => {
            runtime.targets = [];
            runtime.emit('RUNTIME_DISPOSED');
            runtime.emit('BEFORE_STEP');
            runtime.targets = [makeTarget({ id: 'stage2', isStage: true }), target];
            runtime.emit('BEFORE_STEP');
        };

        test('go to the sprite of the same name, whose id has changed', () => {
            const { seen } = attach([added, moved]);
            runtime.emit('BEFORE_STEP');
            load(makeCat('cat2', 'ネコ', 3));
            expect(seen[seen.length - 1]).toEqual([true, false]);
            runtime.targets[1].x = 30;
            runtime.emit('PROJECT_CHANGED');
            runtime.emit('BEFORE_STEP');
            expect(seen[seen.length - 1]).toEqual([true, true]);
        });

        test('follow the name the sprite was given, also over two loads', () => {
            const { seen } = attach([added, moved]);
            cat.getName = () => 'タマ';
            runtime.emit('PROJECT_CHANGED');
            runtime.emit('BEFORE_STEP');
            load(makeCat('cat2', 'タマ', 2));
            expect(seen[seen.length - 1]).toEqual([false, false]);
            load(makeCat('cat3', 'タマ', 3));
            expect(seen[seen.length - 1]).toEqual([true, false]);
        });

        test('do not go to a sprite added with the same name without loading', () => {
            const { seen } = attach([added, moved]);
            runtime.targets = [runtime.targets[0], { ...makeCat('new', 'ネコ', 9), x: 100 }];
            runtime.emit('PROJECT_CHANGED');
            runtime.emit('BEFORE_STEP');
            expect(seen[seen.length - 1]).toEqual([false, false]);
        });
    });
});
