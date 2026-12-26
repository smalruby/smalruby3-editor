// The scripts started by a block clicked on the Code tab do not stop the run of the Ruby tab or the
// Japanese tab at a violation (Issue #4706), nor do the scripts they start (messages, clones).
const test = require('tap').test;

const VirtualMachine = require('../../src/virtual-machine');
const sb3 = require('../../src/serialization/sb3');
const RuntimeChecks = require('../../src/smalruby/runtime-checks');

const block = (opcode, { next = null, parent = null, inputs = {}, fields = {} } = {}) => ({
    opcode,
    next,
    parent,
    inputs,
    fields,
    shadow: false,
    topLevel: parent === null,
    ...(parent === null ? { x: 0, y: 0 } : {}),
});

// "set (name) to (7 / 0)": a violation of C3.
const setToDivision = (id, name, links) => ({
    [id]: block('data_setvariableto', {
        ...links,
        inputs: { VALUE: [3, `${id}Divide`, [10, '']] },
        fields: { VARIABLE: [name, name] },
    }),
    [`${id}Divide`]: block('operator_divide', { parent: id, inputs: { NUM1: [1, [4, '7']], NUM2: [1, [4, '0']] } }),
});

const target = (isStage, name, extra) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    currentCostume: 0,
    costumes: [],
    sounds: [],
    volume: 100,
    ...extra,
});

const makeProject = () => ({
    targets: [
        target(true, 'Stage', {
            variables: {
                clicked: ['clicked', 'no'],
                received: ['received', 'no'],
                cloned: ['cloned', 'no'],
                key: ['key', 'no'],
            },
            broadcasts: { go: 'go' },
        }),
        target(false, 'Sprite1', {
            blocks: {
                // The run: forever.
                flag: block('event_whenflagclicked', { next: 'forever' }),
                forever: block('control_forever', { parent: 'flag' }),
                // A script of blocks to click.
                ...setToDivision('click', 'clicked'),
                // A message sent by a block clicked.
                send: block('event_broadcast', { inputs: { BROADCAST_INPUT: [1, [11, 'go', 'go']] } }),
                receive: block('event_whenbroadcastreceived', {
                    next: 'received',
                    fields: { BROADCAST_OPTION: ['go', 'go'] },
                }),
                ...setToDivision('received', 'received', { parent: 'receive' }),
                // A clone made by a block clicked.
                clone: block('control_create_clone_of', { inputs: { CLONE_OPTION: [1, 'menu'] } }),
                menu: {
                    ...block('control_create_clone_of_menu', {
                        parent: 'clone',
                        fields: { CLONE_OPTION: ['_myself_', null] },
                    }),
                    shadow: true,
                },
                cloneHat: block('control_start_as_clone', { next: 'cloned' }),
                ...setToDivision('cloned', 'cloned', { parent: 'cloneHat' }),
                // A key.
                keyHat: block('event_whenkeypressed', { next: 'key', fields: { KEY_OPTION: ['space', null] } }),
                ...setToDivision('key', 'key', { parent: 'keyHat' }),
            },
        }),
    ],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0', vm: '0.2.0', agent: '' },
});

// The project while its run, which stops at every violation, goes on in a forever loop.
const startRun = async () => {
    const vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(makeProject(), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.runtime.currentStepTime = 1000 / 30;
    const events = [];
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    const sprite = vm.runtime.targets.find((each) => !each.isStage);
    vm.setEditingTarget(sprite.id);
    const checks = RuntimeChecks.of(vm.runtime);
    checks.enable();
    checks.setStopOnViolation(() => true);
    vm.greenFlag();
    const step = () => {
        for (let i = 0; i < 3; i++) vm.runtime._step();
    };
    step();
    return {
        vm,
        events,
        sprite,
        step,
        click: (blockId) => {
            sprite.blocks.blocklyListen({ type: 'click', targetType: 'block', blockId });
            step();
        },
        isRunning: () => vm.runtime.threads.some((thread) => thread.topBlock === 'flag'),
        value: (name) => vm.runtime.getTargetForStage().lookupVariableById(name).value,
    };
};

test('a block clicked goes on at its violation, and the run goes on too', async (t) => {
    const { vm, events, click, isRunning, value } = await startRun();
    click('click');
    t.same(
        events.map((e) => [e.blockId, e.stopped, e.startedByBlockClick]),
        [['clickDivide', false, true]],
    );
    t.equal(value('clicked'), Infinity);
    t.ok(isRunning());
    vm.quit();
    t.end();
});

test('the scripts a message of a block clicked starts go on, also when they are started again', async (t) => {
    const { vm, events, click, isRunning, value } = await startRun();
    click('send');
    click('send');
    t.same(
        events.map((e) => [e.blockId, e.stopped]),
        [
            ['receivedDivide', false],
            ['receivedDivide', false],
        ],
    );
    t.equal(value('received'), Infinity);
    t.ok(isRunning());
    vm.quit();
    t.end();
});

test('a script restarted by a message belongs to the script that sent the message', async (t) => {
    const { vm, sprite } = await startRun();
    const runtime = vm.runtime;
    const [first] = runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: 'go' });
    t.equal(first.startedByBlockClick, false, 'nothing clicked sent it');
    runtime.sequencer.activeThread = runtime._pushThread('send', sprite, { stackClick: true, blockClick: true });
    const [second] = runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: 'go' });
    t.not(second, first);
    t.equal(second.startedByBlockClick, true, 'restarted by a block clicked');
    runtime.sequencer.activeThread = null;
    const [third] = runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: 'go' });
    t.equal(third.startedByBlockClick, false, 'restarted by the run');
    vm.quit();
    t.end();
});

test('the clone a block clicked makes goes on', async (t) => {
    const { vm, events, click, isRunning, value } = await startRun();
    click('clone');
    t.same(
        events.map((e) => [e.blockId, e.stopped]),
        [['clonedDivide', false]],
    );
    t.equal(value('cloned'), Infinity);
    t.ok(isRunning());
    vm.quit();
    t.end();
});

test('the run still stops at the violation of a script it starts by a key', async (t) => {
    const { vm, events, step, isRunning, value } = await startRun();
    vm.runtime.startHats('event_whenkeypressed', { KEY_OPTION: 'space' });
    step();
    t.same(
        events.map((e) => [e.blockId, e.stopped, e.startedByBlockClick]),
        [['keyDivide', true, false]],
    );
    t.equal(value('key'), 'no');
    t.notOk(isRunning());
    vm.quit();
    t.end();
});

test('a script started by the run button of the Ruby tab still stops', async (t) => {
    const { vm, sprite, events, step, isRunning } = await startRun();
    vm.runtime.toggleScript('click', { target: sprite, stackClick: true });
    step();
    t.same(
        events.map((e) => [e.blockId, e.stopped]),
        [['clickDivide', true]],
    );
    t.notOk(isRunning());
    vm.quit();
    t.end();
});
