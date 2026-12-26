/**
 * The practice game stops the AI where the real game (Ruby) would stop it:
 * joining text and a number, and adding text to a number.
 *
 * The types are the ones the Ruby the "try the AI" / "save the AI" buttons
 * make (ruby-generator): text is a String, a number field of "+ - * /" is a
 * number even when it holds text that looks like a number. The check must never
 * stop what the real game runs fine.
 */
const test = require('tap').test;
const VirtualMachine = require('../../src/virtual-machine');
const Blocks = require('../../src/engine/blocks');
const Sprite = require('../../src/sprites/sprite');
const { rubyKindOf, checkJoin, checkArithmetic } = require('../../src/extensions/koshien/ruby-type-check.js');

// --- the type a value has in the generated Ruby ---

test('rubyKindOf: a number is a Ruby number', (t) => {
    t.equal(rubyKindOf(3, 'text'), 'number');
    t.equal(rubyKindOf(-1.5, 'number'), 'number');
    t.end();
});

test('rubyKindOf: text in a text slot (join) is a Ruby String', (t) => {
    t.equal(rubyKindOf('x:', 'text'), 'string');
    t.equal(rubyKindOf('3:4', 'text'), 'string');
    t.end();
});

test('rubyKindOf: text that looks like a number in a text slot is unknown', (t) => {
    // Typed in the field it is quoted ("3"), but a variable set to 3 is written
    // `@x = 3` (nosToCode): the value alone cannot tell them apart.
    t.equal(rubyKindOf('3', 'text'), 'unknown');
    t.equal(rubyKindOf(' -2.5 ', 'text'), 'unknown');
    t.end();
});

test('rubyKindOf: text that looks like a number in a number slot is a Ruby number', (t) => {
    t.equal(rubyKindOf('3', 'number'), 'number');
    t.equal(rubyKindOf(' -2.5 ', 'number'), 'number');
    t.equal(rubyKindOf('abc', 'number'), 'string');
    t.equal(rubyKindOf('3:4', 'number'), 'string');
    t.end();
});

test('rubyKindOf: values it cannot tell are unknown (never stopped)', (t) => {
    // A blank number field is written 0; a blank variable is "".
    t.equal(rubyKindOf('', 'number'), 'unknown');
    t.equal(rubyKindOf('  ', 'number'), 'unknown');
    // Half-typed number fields ("-", ".") are written 0.
    t.equal(rubyKindOf('-', 'number'), 'unknown');
    t.equal(rubyKindOf('.', 'number'), 'unknown');
    t.equal(rubyKindOf(true, 'number'), 'unknown');
    // nil (a position not seen yet) is left to its own check.
    t.equal(rubyKindOf(null, 'text'), 'unknown');
    t.equal(rubyKindOf(undefined, 'number'), 'unknown');
    t.end();
});

// --- join: STRING1 + STRING2 ---

test('checkJoin: text and a number stop (TypeError)', (t) => {
    const message = checkJoin({ STRING1: 'x:', STRING2: 3 });
    t.ok(message, 'stopped');
    t.match(message, /つなぐ/);
    t.match(message, /"x:"/);
    t.match(message, /3/);
    t.match(message, /TypeError/);
    t.end();
});

test('checkJoin: a number and text stop (TypeError)', (t) => {
    const message = checkJoin({ STRING1: 3, STRING2: ':' });
    t.ok(message, 'stopped');
    t.match(message, /TypeError/);
    t.end();
});

test('checkJoin: what Ruby runs is not stopped', (t) => {
    t.equal(checkJoin({ STRING1: 'x:', STRING2: '3' }), null, 'text and text');
    t.equal(checkJoin({ STRING1: 3, STRING2: 4 }), null, 'number + number is an addition in Ruby');
    // `x.to_s` is made into "join (x) ()" with a marker: never stop it.
    t.equal(checkJoin({ STRING1: 3, STRING2: '' }), null, 'x.to_s');
    t.equal(checkJoin({ STRING1: '', STRING2: 3 }), null, 'blank text');
    t.equal(checkJoin({ STRING1: 'x:', STRING2: null }), null, 'nil is left to its own check');
    // A variable set to 3 is 3 in Ruby: `@x + koshien.player_x` is an addition.
    t.equal(checkJoin({ STRING1: '3', STRING2: 5 }), null, 'a variable holding "3"');
    t.end();
});

// --- + - * / : NUM1 op NUM2 ---

test('checkArithmetic: text + number and number + text stop (TypeError)', (t) => {
    t.match(checkArithmetic('+', { NUM1: 'abc', NUM2: 1 }), /TypeError/);
    t.match(checkArithmetic('+', { NUM1: 1, NUM2: 'abc' }), /TypeError/);
    t.match(checkArithmetic('+', { NUM1: 'abc', NUM2: '1' }), /＋/);
    t.end();
});

test('checkArithmetic: text that looks like a number is a number (not stopped)', (t) => {
    t.equal(checkArithmetic('+', { NUM1: '5', NUM2: 1 }), null);
    t.equal(checkArithmetic('-', { NUM1: 3, NUM2: '2' }), null);
    t.equal(checkArithmetic('*', { NUM1: '2', NUM2: '3' }), null);
    t.equal(checkArithmetic('/', { NUM1: 6, NUM2: 3 }), null);
    t.end();
});

test('checkArithmetic: text + text is a concatenation in Ruby (not stopped)', (t) => {
    t.equal(checkArithmetic('+', { NUM1: 'ab', NUM2: 'cd' }), null);
    t.end();
});

test('checkArithmetic: subtracting from or dividing text stops (NoMethodError)', (t) => {
    t.match(checkArithmetic('-', { NUM1: 'abc', NUM2: 1 }), /NoMethodError/);
    t.match(checkArithmetic('/', { NUM1: 'abc', NUM2: 2 }), /NoMethodError/);
    t.match(checkArithmetic('-', { NUM1: 'abc', NUM2: 'd' }), /NoMethodError/);
    t.end();
});

test('checkArithmetic: a number with text on the right stops (TypeError)', (t) => {
    t.match(checkArithmetic('-', { NUM1: 1, NUM2: 'abc' }), /TypeError/);
    t.match(checkArithmetic('*', { NUM1: 2, NUM2: 'abc' }), /TypeError/);
    t.match(checkArithmetic('/', { NUM1: 2, NUM2: 'abc' }), /TypeError/);
    t.end();
});

test('checkArithmetic: text * number repeats the text in Ruby (not stopped)', (t) => {
    t.equal(checkArithmetic('*', { NUM1: 'ab', NUM2: 3 }), null);
    t.match(checkArithmetic('*', { NUM1: 'ab', NUM2: 'cd' }), /TypeError/);
    t.end();
});

test('checkArithmetic: unknown values are never stopped', (t) => {
    t.equal(checkArithmetic('+', { NUM1: '', NUM2: 'abc' }), null);
    t.equal(checkArithmetic('-', { NUM1: null, NUM2: 1 }), null);
    t.equal(checkArithmetic('/', { NUM1: 'abc', NUM2: true }), null);
    t.end();
});

// --- on a real Runtime: the practice game stops the AI ---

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

const numberShadow = (id, value, parent) => ({
    id,
    opcode: 'math_number',
    fields: { NUM: { name: 'NUM', value } },
    inputs: {},
    next: null,
    parent,
    shadow: true,
    topLevel: false,
});

// [connect-game "player1"] -> [say (VALUE)] -> [turn over]
// where VALUE is the reporter `makeValue` builds into the blocks.
const buildAiTarget = (vm, makeValue, { withHat = true, opcode = 'looks_say' } = {}) => {
    const b = new Blocks(vm.runtime);
    if (withHat) {
        b.createBlock(textShadow('shName', 'player1', 'hat'));
        b.createBlock({
            id: 'hat',
            opcode: 'koshien_connectGame',
            inputs: { NAME: { name: 'NAME', block: 'shName', shadow: 'shName' } },
            fields: {},
            next: 'say',
            parent: null,
            shadow: false,
            topLevel: true,
            x: 0,
            y: 0,
        });
    }
    const valueId = makeValue(b, 'say');
    b.createBlock(textShadow('shSay', '', 'say'));
    b.createBlock({
        id: 'say',
        opcode,
        inputs: { MESSAGE: { name: 'MESSAGE', block: valueId, shadow: 'shSay' } },
        fields: {},
        next: 'turn',
        parent: withHat ? 'hat' : null,
        shadow: false,
        topLevel: !withHat,
    });
    b.createBlock({
        id: 'turn',
        opcode: 'koshien_turnOver',
        inputs: {},
        fields: {},
        next: null,
        parent: 'say',
        shadow: false,
        topLevel: false,
    });
    const sprite = new Sprite(b, vm.runtime);
    sprite.name = 'AI';
    const target = sprite.createClone();
    vm.runtime.addTarget(target);
    return target;
};

// join ("x:") (player x)
const joinTextAndPlayerX = (b, parent) => {
    b.createBlock(textShadow('shS1', 'x:', 'join'));
    b.createBlock(textShadow('shS2', '', 'join'));
    b.createBlock({
        id: 'px',
        opcode: 'koshien_targetCoordinate',
        inputs: {},
        fields: {
            TARGET: { name: 'TARGET', value: 'player' },
            COORDINATE: { name: 'COORDINATE', value: 'x' },
        },
        next: null,
        parent: 'join',
        shadow: false,
        topLevel: false,
    });
    b.createBlock({
        id: 'join',
        opcode: 'operator_join',
        inputs: {
            STRING1: { name: 'STRING1', block: 'shS1', shadow: 'shS1' },
            STRING2: { name: 'STRING2', block: 'px', shadow: 'shS2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'join';
};

const INTERPOLATION = '@ruby:interpolation';

// A koshien coordinate reporter of the player.
const playerCoordinate = (b, id, coordinate, parent) => {
    b.createBlock({
        id,
        opcode: 'koshien_targetCoordinate',
        inputs: {},
        fields: {
            TARGET: { name: 'TARGET', value: 'player' },
            COORDINATE: { name: 'COORDINATE', value: coordinate },
        },
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return id;
};

// join (player x) (join (":") (player y)): `"#{koshien.player_x}:#{koshien.player_y}"` when both
// joins have the mark of the conversion.
const joinPosition = (b, parent) => {
    const join = (id, left, right, owner) => {
        b.createBlock(textShadow(`${id}S1`, ':', id));
        b.createBlock(textShadow(`${id}S2`, '', id));
        b.createBlock({
            id,
            opcode: 'operator_join',
            inputs: {
                STRING1: { name: 'STRING1', block: left || `${id}S1`, shadow: `${id}S1` },
                STRING2: { name: 'STRING2', block: right, shadow: `${id}S2` },
            },
            fields: {},
            next: null,
            parent: owner,
            shadow: false,
            topLevel: false,
        });
    };
    playerCoordinate(b, 'px', 'x', 'outer');
    playerCoordinate(b, 'py', 'y', 'inner');
    join('inner', null, 'py', 'outer');
    join('outer', 'px', 'inner', parent);
    return 'outer';
};

// ("5") + (1): a number field holding text that looks like a number.
const addNumberFields = (b, parent) => {
    b.createBlock(numberShadow('shN1', '5', 'add'));
    b.createBlock(numberShadow('shN2', '1', 'add'));
    b.createBlock({
        id: 'add',
        opcode: 'operator_add',
        inputs: {
            NUM1: { name: 'NUM1', block: 'shN1', shadow: 'shN1' },
            NUM2: { name: 'NUM2', block: 'shN2', shadow: 'shN2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'add';
};

const makeVm = async () => {
    const vm = new VirtualMachine();
    await vm.extensionManager.loadExtensionURL('koshien');
    vm.runtime.getKoshienMockConfig = () => ({ rival: 'stop' });
    vm.runtime.currentStepTime = 1000 / 30;
    return vm;
};

const drainThreads = async (vm) => {
    for (let i = 0; i < 100 && vm.runtime.threads.length > 0; i++) {
        vm.runtime._step();
        await Promise.resolve();
        await Promise.resolve();
    }
    return vm.runtime.threads.length;
};

const journalOf = (vm) => (vm.runtime.koshienMockState && vm.runtime.koshienMockState.journal) || [];

test('practice game: join (text) (player x) stops the AI and keeps the error in the journal', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, joinTextAndPlayerX);

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const journal = journalOf(vm);
    const errors = journal.filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /つなぐ/);
    t.match(errors[0].text, /TypeError/);
    t.notOk(
        journal.some((e) => e.kind === 'action' && /turn/.test(e.text)),
        'the blocks after the error did not run',
    );
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('practice game: the command holding the error does not run either', async (t) => {
    // message (join ("x:") (player x)): the real game stops before the message is sent.
    const vm = await makeVm();
    buildAiTarget(vm, joinTextAndPlayerX, { opcode: 'koshien_setMessage' });

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const journal = journalOf(vm);
    t.ok(
        journal.some((e) => e.kind === 'error' && /つなぐ/.test(e.text)),
        'stopped at the join',
    );
    t.notOk(
        journal.some((e) => e.kind === 'action' && /Message/.test(e.text)),
        'the message was not sent',
    );
    t.match(journal[journal.length - 1].text, /Stopped the AI because of an error/, 'nothing after the stop');

    // A block clicked after the stop is not sent either, until the next game.
    vm.runtime._primitives.koshien_setMessage({ MESSAGE: 'hello' });
    t.notOk(
        journalOf(vm).some((e) => e.kind === 'action' && /Message/.test(e.text)),
        'still nothing sent',
    );
    t.match(journalOf(vm)[journalOf(vm).length - 1].text, /not accepted/, 'it says the command is not accepted');
    t.end();
});

const markJoins = (target, texts) => {
    Object.entries(texts).forEach(([blockId, text]) => {
        target.createComment(`${blockId}_comment`, blockId, text, 0, 0, 200, 200, true);
    });
};

test('practice game: a string interpolation of numbers is not stopped (#4724)', async (t) => {
    // `"#{koshien.player_x}:#{koshien.player_y}"` runs in Ruby: #{ } makes text of a number.
    const vm = await makeVm();
    const target = buildAiTarget(vm, joinPosition, { opcode: 'koshien_setMessage' });
    markJoins(target, { outer: INTERPOLATION, inner: INTERPOLATION });

    vm.runtime.greenFlag();
    await drainThreads(vm);

    const journal = journalOf(vm);
    t.same(
        journal.filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.ok(
        journal.some((e) => e.kind === 'action' && /3:2/.test(e.text)),
        'the position is made of the numbers',
    );
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

test('practice game: the mark is found next to a comment of the student and other marks (#4724)', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, joinPosition);
    markJoins(target, { outer: `next cell\n${INTERPOLATION}`, inner: `${INTERPOLATION},@ruby:syntax:return` });

    vm.runtime.greenFlag();
    await drainThreads(vm);

    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.end();
});

test('practice game: a clone runs the interpolation of its sprite (#4724)', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, joinPosition);
    markJoins(target, { outer: INTERPOLATION, inner: INTERPOLATION });
    // The comments are kept by the original only.
    const clone = target.sprite.createClone();
    vm.runtime._primitives.koshien_connectGame({ NAME: 'p1' });
    vm.runtime._pushThread('say', clone);
    await drainThreads(vm);

    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.end();
});

test('practice game: only the join with the mark is let through (#4724)', async (t) => {
    // `koshien.player_x + ":#{koshien.player_y}"`: the outer join is a `+`, which Ruby stops.
    const vm = await makeVm();
    const target = buildAiTarget(vm, joinPosition);
    markJoins(target, { inner: INTERPOLATION });

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'stopped at the outer join');
    t.match(errors[0].text, /つなぐ/);
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('practice game: a comment of the student that is not the mark still stops (#4724)', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, joinPosition);
    markJoins(target, { outer: `see ${INTERPOLATION}`, inner: 'position' });

    vm.runtime.greenFlag();
    await drainThreads(vm);

    t.equal(journalOf(vm).filter((e) => e.kind === 'error').length, 1, 'stopped');
    t.end();
});

test('practice game: a number field holding "5" is a number (not stopped)', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, addNumberFields);

    vm.runtime.greenFlag();
    await drainThreads(vm);

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.same(errors, [], 'no error');
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

test('outside the practice game, join and + behave as Scratch', async (t) => {
    const vm = await makeVm();
    const prims = vm.runtime._primitives;

    // Not connected: no check, the Scratch result.
    t.equal(prims.operator_join({ STRING1: 'x:', STRING2: 3 }), 'x:3');
    t.equal(prims.operator_add({ NUM1: 'abc', NUM2: 1 }), 1);
    t.same(journalOf(vm), [], 'nothing journaled');

    // Connected: the same join is stopped.
    prims.koshien_connectGame({ NAME: 'p1' });
    prims.operator_join({ STRING1: 'x:', STRING2: 3 });
    t.ok(
        journalOf(vm).some((e) => e.kind === 'error' && /つなぐ/.test(e.text)),
        'stopped while the practice game runs',
    );
    t.end();
});

test('green flag after a stop starts a clean game', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, joinTextAndPlayerX);

    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.ok(
        journalOf(vm).some((e) => e.kind === 'error'),
        'stopped once',
    );

    // The stop button (after the error) keeps the journal for the student to read.
    vm.runtime.stopAll();
    t.ok(
        journalOf(vm).some((e) => e.kind === 'error'),
        'the error is still shown after stop',
    );

    vm.runtime.greenFlag();
    const first = journalOf(vm)[0];
    t.match(first.text, /Game start/, 'a new game started from a clean journal');
    t.end();
});
