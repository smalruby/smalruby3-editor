/**
 * After the practice game is over (the goal or the time-up), a "forever" AI keeps reading
 * the lists the koshien commands wrote, and the shortest route has only the cell it is on.
 * The runtime checks of the Japanese mode must not tell that as a mistake (#5162), and must
 * still tell the others. Proven on a REAL Runtime with the blocks of the AI.
 */
const test = require('tap').test;
const VirtualMachine = require('../../src/virtual-machine');
const Blocks = require('../../src/engine/blocks');
const Variable = require('../../src/engine/variable');
const Sprite = require('../../src/sprites/sprite');
const RuntimeChecks = require('../../src/smalruby/runtime-checks');

const ROUTE = '最短経路';
const ITEMS = 'アイテムの一覧';
const OWN = '自分の配列';

/**
 * Build [connect game] -> forever [the blocks of `body`, one after another].
 * @param {VirtualMachine} vm - The VM.
 * @param {Array<object>} body - `{opcode, args, fields}`; an arg is a text or a nested block.
 * @returns {object} The target.
 */
const buildForeverAi = (vm, body) => {
    const b = new Blocks(vm.runtime);
    let count = 0;
    const create = (spec, parent, extra = {}) => {
        const id = `b${++count}`;
        const inputs = {};
        for (const [name, arg] of Object.entries(spec.args || {})) {
            const shadow = typeof arg === 'string';
            const child = create(
                shadow ? { opcode: 'text', fields: { TEXT: { name: 'TEXT', value: arg } } } : arg,
                id,
                { shadow },
            );
            inputs[name] = { name, block: child, shadow: shadow ? child : null };
        }
        b.createBlock({
            id,
            opcode: spec.opcode,
            inputs,
            fields: spec.fields || {},
            next: null,
            parent,
            shadow: false,
            topLevel: false,
            ...extra,
        });
        return id;
    };
    const hat = create({ opcode: 'koshien_connectGame', args: { NAME: 'player1' } }, null, {
        topLevel: true,
        x: 0,
        y: 0,
    });
    const forever = create({ opcode: 'control_forever' }, hat);
    b.getBlock(hat).next = forever;
    const ids = body.map((spec) => create(spec, forever));
    ids.forEach((id, i) => {
        b.getBlock(id).next = ids[i + 1] || null;
    });
    b.getBlock(forever).inputs = { SUBSTACK: { name: 'SUBSTACK', block: ids[0], shadow: null } };

    const sprite = new Sprite(b, vm.runtime);
    sprite.name = 'AI';
    const target = sprite.createClone();
    [ROUTE, ITEMS, OWN].forEach((name) => target.createVariable(name, name, Variable.LIST_TYPE));
    vm.runtime.addTarget(target);
    return target;
};

const itemOf = (name, index) => ({
    opcode: 'data_itemoflist',
    args: { INDEX: index },
    fields: { LIST: { name: 'LIST', id: name, value: name, variableType: Variable.LIST_TYPE } },
});
const say = (message) => ({ opcode: 'koshien_setMessage', args: { MESSAGE: message } });
const player = { opcode: 'koshien_targetCoordinate', args: { TARGET: 'player', COORDINATE: 'position' } };
const lookAround = { opcode: 'koshien_getMapArea', args: { POSITION: player } };
const routeToGoal = { opcode: 'koshien_calcGoalRoute', args: { RESULT: ROUTE } };
const routeBetween = {
    opcode: 'koshien_calcRoute',
    args: { SRC: player, DST: player, EXCEPT_CELLS: ' ', RESULT: ROUTE },
};
const findItems = {
    opcode: 'koshien_locateObjects',
    args: { POSITION: player, SQ_SIZE: '3', OBJECTS: 'z', RESULT: ITEMS },
};
const turnOver = { opcode: 'koshien_turnOver' };

// The AI of the issue. `最短経路[1]` is the item 2 of the block.
const GOAL_AI = [lookAround, routeToGoal, { opcode: 'koshien_moveTo', args: { POSITION: itemOf(ROUTE, '2') } }];

const makeVm = async (body) => {
    const vm = new VirtualMachine();
    await vm.extensionManager.loadExtensionURL('koshien');
    vm.runtime.getKoshienMockConfig = () => ({ mapId: 'meadow', rival: 'stop', turnInterval: 0, seed: 1 });
    vm.runtime.currentStepTime = 1000 / 30;
    const target = buildForeverAi(vm, body);
    const events = [];
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => {
        events.push({ checkId: e.checkId, name: e.values.name, finished: vm.runtime.koshienMockState.finished });
    });
    RuntimeChecks.of(vm.runtime).enable();
    return { vm, target, events };
};

const steps = async (vm, n) => {
    for (let i = 0; i < n; i++) {
        vm.runtime._step();
        await Promise.resolve();
        await Promise.resolve();
    }
};

// Run from the green flag to the end of the game, and then some more turns of the loop.
const play = async (vm) => {
    vm.runtime.greenFlag();
    for (let i = 0; i < 300 && !vm.runtime.koshienMockState.finished; i++) await steps(vm, 1);
    await steps(vm, 3);
    return vm.runtime.koshienMockState;
};

const hasLine = (state, re) => state.journal.some((e) => re.test(e.text));
const count = (events, name, finished) => events.filter((e) => e.name === name && e.finished === finished).length;

test('after the goal, reading the route out of range is not told', async (t) => {
    const { vm, target, events } = await makeVm([...GOAL_AI, turnOver]);
    const state = await play(vm);
    t.ok(hasLine(state, /Reached the goal!/), 'the AI reached the goal');
    t.ok(vm.runtime.threads.length > 0, 'the forever loop still runs');
    t.equal(target.lookupVariableByNameAndType(ROUTE, 'list').value.length, 1, 'the route is only the goal');
    t.same(events, []);
    vm.quit();
});

test('after the time-up, no list the commands wrote is told; during the games it is', async (t) => {
    const body = [routeBetween, findItems, say(itemOf(ROUTE, '2')), say(itemOf(ITEMS, '1')), turnOver];
    const { vm, events } = await makeVm(body);
    for (const game of ['first', 'second']) {
        events.length = 0;
        const state = await play(vm);
        t.ok(hasLine(state, /time ?up|50 turns/i), `${game} game: the time is up`);
        t.equal(count(events, ROUTE, false), 50, `${game} game: the route is told on each turn`);
        t.equal(count(events, ITEMS, false), 50, `${game} game: the items are told on each turn`);
        t.equal(count(events, ROUTE, true), 0, `${game} game: the route is not told after the end`);
        t.equal(count(events, ITEMS, true), 0, `${game} game: the items are not told after the end`);
    }
    vm.quit();
});

test('after the goal, a list of the student is still told', async (t) => {
    const { vm, events } = await makeVm([...GOAL_AI, say(itemOf(OWN, '1')), turnOver]);
    await play(vm);
    t.ok(count(events, OWN, true) > 0, 'told after the end');
    t.equal(count(events, ROUTE, true), 0);
    vm.quit();
});

test('after the goal, a list the student emptied after a command is still told', async (t) => {
    const { vm, target, events } = await makeVm([...GOAL_AI, turnOver]);
    await play(vm);
    const p = vm.runtime._primitives;
    const util = { target, thread: null };
    const LIST = { id: ROUTE, name: ROUTE };
    p.data_itemoflist({ LIST, INDEX: 2 }, util);
    t.equal(events.length, 0, 'the list as the command wrote it');
    p.data_deletealloflist({ LIST }, util);
    p.data_itemoflist({ LIST, INDEX: 1 }, util);
    t.equal(events.length, 1, 'the list the student made');
    vm.quit();
});

test('after the goal, an index that is not an integer is still told', async (t) => {
    const { vm, target, events } = await makeVm([...GOAL_AI, turnOver]);
    await play(vm);
    const LIST = { id: ROUTE, name: ROUTE };
    vm.runtime._primitives.data_itemoflist({ LIST, INDEX: 1.5 }, { target, thread: null });
    t.same(
        events.map((e) => e.checkId),
        ['C2'],
    );
    vm.quit();
});
