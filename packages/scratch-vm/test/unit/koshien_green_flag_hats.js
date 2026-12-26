/**
 * Green flag → koshien connect-game hat, proven on a REAL Runtime.
 *
 * These tests exercise the actual hat machinery (extension registration via
 * the extension manager, runtime.greenFlag, startHats, the sequencer) instead
 * of mocks, to pin down the side effects of starting an extension hat from
 * PROJECT_START:
 *   - runtime.startHats executes the started hat block immediately, so the
 *     mock connection is made synchronously inside greenFlag()
 *   - the blocks under the hat run on subsequent runtime steps
 *   - plain when-flag-clicked hats keep starting
 *   - extra connect-game hats report false (already connected) and retire
 *   - a project without any connect-game hat is unaffected
 *   - the "stop all" block stops the game without blaming the stop button
 *   - after the stop button, clicking the connect-game hat starts over
 *   - clicking the turn-over block shows no value bubble
 */
const test = require('tap').test;
const VirtualMachine = require('../../src/virtual-machine');
const Blocks = require('../../src/engine/blocks');
const Sprite = require('../../src/sprites/sprite');

const textShadow = (id, value, parent) => ({
    id,
    opcode: 'text',
    fields: { TEXT: { name: 'TEXT', value } },
    inputs: {},
    next: null,
    parent,
    shadow: true,
    topLevel: false,
});

// Builds a target holding:
//   [connect-game "player1"] -> [get map area "3:2"] -> [turn over]
//   (optionally a second, childless connect-game hat "player2")
//   [when flag clicked]  (no children; proves flag hats still start)
const buildAiTarget = (vm, { hatCount = 1 } = {}) => {
    const b = new Blocks(vm.runtime);
    for (let i = 1; i <= hatCount; i++) {
        b.createBlock(textShadow(`shName${i}`, `player${i}`, `hat${i}`));
        b.createBlock({
            id: `hat${i}`,
            opcode: 'koshien_connectGame',
            inputs: { NAME: { name: 'NAME', block: `shName${i}`, shadow: `shName${i}` } },
            fields: {},
            next: i === 1 ? 'scan1' : null,
            parent: null,
            shadow: false,
            topLevel: true,
            x: 0,
            y: i * 100,
        });
    }
    b.createBlock(textShadow('shPos', '3:2', 'scan1'));
    b.createBlock({
        id: 'scan1',
        opcode: 'koshien_getMapArea',
        inputs: { POSITION: { name: 'POSITION', block: 'shPos', shadow: 'shPos' } },
        fields: {},
        next: 'turn1',
        parent: 'hat1',
        shadow: false,
        topLevel: false,
    });
    b.createBlock({
        id: 'turn1',
        opcode: 'koshien_turnOver',
        inputs: {},
        fields: {},
        next: null,
        parent: 'scan1',
        shadow: false,
        topLevel: false,
    });
    b.createBlock({
        id: 'flag1',
        opcode: 'event_whenflagclicked',
        inputs: {},
        fields: {},
        next: null,
        parent: null,
        shadow: false,
        topLevel: true,
        x: 200,
        y: 0,
    });
    const sprite = new Sprite(b, vm.runtime);
    sprite.name = 'AI';
    const target = sprite.createClone();
    vm.runtime.addTarget(target);
    return target;
};

const makeVm = async () => {
    const vm = new VirtualMachine();
    await vm.extensionManager.loadExtensionURL('koshien');
    vm.runtime.getKoshienMockConfig = () => ({ rival: 'stop' });
    // The runtime is stepped by hand below; without runtime.start() the
    // sequencer's work-time budget would be 0 and no thread would advance.
    vm.runtime.currentStepTime = 1000 / 30;
    return vm;
};

// Step the runtime (flushing promises in between) until every thread retired.
const drainThreads = async (vm) => {
    for (let i = 0; i < 100 && vm.runtime.threads.length > 0; i++) {
        vm.runtime._step();
        await Promise.resolve();
        await Promise.resolve();
    }
    return vm.runtime.threads.length;
};

test('green flag runs the connect-game hat and the script under it', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm);

    vm.runtime.greenFlag();

    // Threads for both our hat and the plain flag hat were created.
    const topBlocks = vm.runtime.threads.map((th) => th.topBlock);
    t.ok(topBlocks.includes('hat1'), 'connect-game hat thread started');
    t.ok(topBlocks.includes('flag1'), 'when-flag-clicked hats still start');

    // startHats executed the hat immediately: already connected.
    const s1 = vm.runtime.koshienMockState;
    t.equal(s1.connected, true, 'connected synchronously by the hat');
    t.equal(s1.playerName, 'player1', 'the hat argument was used');
    t.equal(s1.game.turn, 1, 'fresh game');

    const leftover = await drainThreads(vm);
    t.equal(leftover, 0, 'all threads retired');
    const s2 = vm.runtime.koshienMockState;
    t.ok(s2.myMap[2][3] !== -1, 'get-map-area under the hat revealed cells');
    t.equal(s2.game.turn, 2, 'turn-over under the hat resolved the turn');
    t.ok(
        s2.journal.some((e) => e.kind === 'action' && e.text.includes('get map')),
        'the script was journaled',
    );

    // Pressing the flag again starts a fresh game and replays the script.
    vm.runtime.greenFlag();
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'world restarted');
    await drainThreads(vm);
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'script replayed');
    t.end();
});

test('an extra connect-game hat retires without a second connection', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, { hatCount: 2 });

    vm.runtime.greenFlag();
    t.equal(vm.runtime.koshienMockState.playerName, 'player1', 'first hat won');

    const leftover = await drainThreads(vm);
    t.equal(leftover, 0, 'the false-reporting hat thread retired cleanly');
    t.equal(vm.runtime.koshienMockState.connected, true, 'still connected');
    t.equal(vm.runtime.koshienMockState.playerName, 'player1', 'no takeover');
    t.end();
});

test('green flag without a connect-game hat leaves the mock untouched', async (t) => {
    const vm = await makeVm();
    const b = new Blocks(vm.runtime);
    b.createBlock({
        id: 'flagOnly',
        opcode: 'event_whenflagclicked',
        inputs: {},
        fields: {},
        next: null,
        parent: null,
        shadow: false,
        topLevel: true,
        x: 0,
        y: 0,
    });
    const sprite = new Sprite(b, vm.runtime);
    sprite.name = 'FlagOnly';
    vm.runtime.addTarget(sprite.createClone());

    t.doesNotThrow(() => vm.runtime.greenFlag());
    t.equal(vm.runtime.koshienMockState.connected, false, 'no connection');
    await drainThreads(vm);
    t.equal(vm.runtime.koshienMockState.connected, false, 'still none');
    t.end();
});

test('the stop button keeps the game; the next green flag starts over (#4042)', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm);

    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'played a turn');

    vm.runtime.stopAll();
    const stopped = vm.runtime.koshienMockState;
    t.ok(stopped.game, 'the board is kept after the stop');
    t.equal(stopped.game.turn, 2, 'the turn is kept');
    t.equal(stopped.stopped, true, 'marked stopped');
    t.ok(
        stopped.journal.some((e) => e.text.includes('get map')),
        'the journal is kept',
    );

    vm.runtime.greenFlag();
    const restarted = vm.runtime.koshienMockState;
    t.equal(restarted.stopped, false, 'running again');
    t.equal(restarted.game.turn, 1, 'a new game from turn 1');
    t.match(restarted.journal[0].text, /Game start/, 'from a clean journal');

    // Another project drops the old game.
    vm.runtime.stopAll();
    vm.runtime.dispose();
    t.equal(vm.runtime.koshienMockState.game, null, 'gone with the old project');
    t.end();
});

test('the "stop all" block stops the game; the journal does not say a button was pressed (#4079)', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm);
    // [connect-game] -> [get map area] -> [turn over] -> [stop all]
    target.blocks.createBlock({
        id: 'stopAll1',
        opcode: 'control_stop',
        inputs: {},
        fields: { STOP_OPTION: { name: 'STOP_OPTION', value: 'all' } },
        next: null,
        parent: 'turn1',
        shadow: false,
        topLevel: false,
    });
    target.blocks.getBlock('turn1').next = 'stopAll1';

    vm.runtime.greenFlag();
    await drainThreads(vm);

    const state = vm.runtime.koshienMockState;
    t.equal(state.stopped, true, 'marked stopped by the block');
    t.equal(state.game.turn, 2, 'the board and the turn are kept');
    const last = state.journal[state.journal.length - 1].text;
    t.match(last, /^Stopped the AI because the project was stopped \(/, 'says it was stopped');
    t.notMatch(last, /button|pressed/, 'nobody pressed the stop button');
    t.end();
});

test('after the stop button, clicking the connect-game hat starts over (#4475)', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm);

    vm.runtime.greenFlag();
    await drainThreads(vm);
    vm.runtime.stopAll();
    t.equal(vm.runtime.koshienMockState.stopped, true, 'stopped at turn 2');

    // A block clicked in the script area runs through toggleScript: the hat
    // and the blocks under it run on the next steps.
    vm.runtime.toggleScript('hat1', { target });
    await drainThreads(vm);
    const restarted = vm.runtime.koshienMockState;
    t.equal(restarted.stopped, false, 'running again');
    t.match(restarted.journal[0].text, /Game start/, 'a new game from a clean journal');
    t.notOk(
        restarted.journal.some((e) => /Stopped the AI|not accepted/.test(e.text)),
        'nothing of the old game is left',
    );
    t.equal(restarted.game.turn, 2, 'the script under the hat played turn 1 of the new game');
    t.end();
});

test('clicking the turn-over block shows no value bubble (#4733)', async (t) => {
    const vm = await makeVm();
    const b = new Blocks(vm.runtime);
    b.createBlock({
        id: 'turnAlone',
        opcode: 'koshien_turnOver',
        inputs: {},
        fields: {},
        next: null,
        parent: null,
        shadow: false,
        topLevel: true,
        x: 0,
        y: 0,
    });
    b.createBlock({
        id: 'mapAlone',
        opcode: 'koshien_mapAll',
        inputs: {},
        fields: {},
        next: null,
        parent: null,
        shadow: false,
        topLevel: true,
        x: 0,
        y: 100,
    });
    const sprite = new Sprite(b, vm.runtime);
    const clicked = sprite.createClone();
    vm.runtime.addTarget(clicked);
    const hatTarget = buildAiTarget(vm);
    const bubbles = [];
    vm.runtime.on('VISUAL_REPORT', (report) => bubbles.push(report));
    const click = async (id, target) => {
        vm.runtime.toggleScript(id, { target, stackClick: true });
        await drainThreads(vm);
    };

    await click('hat1', hatTarget);
    const turn = vm.runtime.koshienMockState.game.turn;
    await click('turnAlone', clicked);
    t.equal(vm.runtime.koshienMockState.game.turn, turn + 1, 'the click ended the turn');
    t.same(bubbles, [], 'no bubble during the game');

    vm.runtime.stopAll();
    await click('turnAlone', clicked);
    t.match(vm.runtime.koshienMockState.journal.pop().text, /not accepted/, 'the click was refused');
    t.same(bubbles, [], 'no bubble after the stop');

    await click('mapAlone', clicked);
    t.equal(bubbles.length, 1, 'a value block still shows its value');
    t.end();
});
