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
const dispatch = require('../../src/dispatch/central-dispatch');
const KoshienBlocks = require('../../src/extensions/koshien/index.js');
const {
    rubyKindOf,
    checkJoin,
    checkArithmetic,
    checkCompare,
    checkChangeVariable,
    checkNilCoordinate,
    describePosition,
    isNilListItem,
    isItemLetter,
    CHECKED_OPERATORS,
    NO_NILS,
} = require('../../src/extensions/koshien/ruby-type-check.js');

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
    t.equal(checkArithmetic('/', { NUM1: 'abc', NUM2: true }), null);
    t.end();
});

// --- nil: a position not seen yet (koshien.other_player / enemy and their x / y) ---

test('checkJoin: text and nil stop (TypeError)', (t) => {
    const message = checkJoin({ STRING1: '相手は ', STRING2: null });
    t.ok(message, 'stopped');
    t.match(message, /つなぐ/);
    t.match(message, /"相手は "/);
    t.match(message, /nil/);
    t.match(message, /まだ見ていない/);
    t.match(message, /TypeError/);
    t.end();
});

test('checkJoin: a number or text that looks like a number and nil stop (TypeError)', (t) => {
    t.match(checkJoin({ STRING1: 3, STRING2: null }), /TypeError/);
    t.match(checkJoin({ STRING1: '3', STRING2: null }), /TypeError/);
    t.end();
});

test('checkJoin: nil on the left stops (NoMethodError)', (t) => {
    t.match(checkJoin({ STRING1: null, STRING2: ' です' }), /NoMethodError/);
    t.match(checkJoin({ STRING1: null, STRING2: 3 }), /NoMethodError/);
    t.match(checkJoin({ STRING1: null, STRING2: null }), /NoMethodError/);
    t.match(checkJoin({ STRING1: true, STRING2: null }), /NoMethodError/);
    t.end();
});

test('checkJoin: nil with a blank side is not stopped (nil.to_s is "")', (t) => {
    t.equal(checkJoin({ STRING1: null, STRING2: '' }), null);
    t.equal(checkJoin({ STRING1: '', STRING2: null }), null);
    t.end();
});

test('checkArithmetic: nil on the left stops (NoMethodError)', (t) => {
    t.match(checkArithmetic('+', { NUM1: null, NUM2: 1 }), /NoMethodError/);
    t.match(checkArithmetic('-', { NUM1: null, NUM2: 1 }), /NoMethodError/);
    t.match(checkArithmetic('*', { NUM1: null, NUM2: '2' }), /NoMethodError/);
    t.match(checkArithmetic('/', { NUM1: null, NUM2: null }), /NoMethodError/);
    t.match(checkArithmetic('+', { NUM1: null, NUM2: '' }), /nil/);
    t.end();
});

test('checkArithmetic: a number with nil on the right stops (TypeError)', (t) => {
    const message = checkArithmetic('+', { NUM1: 1, NUM2: null });
    t.match(message, /＋/);
    t.match(message, /nil/);
    t.match(message, /まだ見ていない/);
    t.match(message, /TypeError/);
    t.match(checkArithmetic('-', { NUM1: '3', NUM2: null }), /TypeError/);
    t.end();
});

test('checkArithmetic: text with nil on the right stops', (t) => {
    t.match(checkArithmetic('+', { NUM1: 'abc', NUM2: null }), /TypeError/);
    t.match(checkArithmetic('*', { NUM1: 'abc', NUM2: null }), /TypeError/);
    t.match(checkArithmetic('-', { NUM1: 'abc', NUM2: null }), /NoMethodError/);
    t.match(checkArithmetic('/', { NUM1: 'abc', NUM2: null }), /NoMethodError/);
    t.match(checkArithmetic('+', { NUM1: true, NUM2: null }), /NoMethodError/);
    // A blank number field is 0 (TypeError), a blank variable "" (TypeError or
    // NoMethodError): Ruby stops either way.
    t.ok(checkArithmetic('-', { NUM1: '', NUM2: null }), 'a blank value and nil');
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

// join ("相手は ") (other player's position): not seen yet at the start.
const joinTextAndOtherPlayer = (b, parent) => {
    b.createBlock(textShadow('shS1', '相手は ', 'join'));
    b.createBlock(textShadow('shS2', '', 'join'));
    b.createBlock({
        id: 'op',
        opcode: 'koshien_targetCoordinate',
        inputs: {},
        fields: {
            TARGET: { name: 'TARGET', value: 'other_player' },
            COORDINATE: { name: 'COORDINATE', value: 'position' },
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
            STRING2: { name: 'STRING2', block: 'op', shadow: 'shS2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'join';
};

// join ("相手は ") (variable p), or join (variable p) (variable p) with `both`.
const joinTextAndVariable = (b, parent, { both = false } = {}) => {
    const variable = (id) =>
        b.createBlock({
            id,
            opcode: 'data_variable',
            inputs: {},
            fields: { VARIABLE: { name: 'VARIABLE', id: 'varP', value: 'p' } },
            next: null,
            parent: 'join',
            shadow: false,
            topLevel: false,
        });
    b.createBlock(textShadow('shS1', '相手は ', 'join'));
    b.createBlock(textShadow('shS2', '', 'join'));
    if (both) {
        variable('var1');
    }
    variable('var2');
    b.createBlock({
        id: 'join',
        opcode: 'operator_join',
        inputs: {
            STRING1: { name: 'STRING1', block: both ? 'var1' : 'shS1', shadow: 'shS1' },
            STRING2: { name: 'STRING2', block: 'var2', shadow: 'shS2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'join';
};

// join (other player's position) (""): not seen yet at the start.
const joinOtherPlayerAndBlank = (b, parent) => {
    joinTextAndOtherPlayer(b, parent);
    b.getBlock('join').inputs = {
        STRING1: { name: 'STRING1', block: 'op', shadow: 'shS1' },
        STRING2: { name: 'STRING2', block: 'shS2', shadow: 'shS2' },
    };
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

// The lines of the messages the AI sent.
const messagesOf = (vm) =>
    journalOf(vm)
        .filter((e) => e.kind === 'action' && /Message/.test(e.text))
        .map((e) => e.text);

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
    t.equal(vm.runtime.koshienMockState.halted, true, 'the panel is told the AI was stopped by an error');
    t.end();
});

test('practice game: a new game after the error stop is not marked stopped until it stops again', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, joinTextAndPlayerX);

    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.equal(vm.runtime.koshienMockState.halted, true, 'stopped by the error');

    const states = [];
    const onState = (snapshot) => states.push(snapshot);
    vm.runtime.on('KOSHIEN_MOCK_STATE', onState);
    vm.runtime.greenFlag();
    await drainThreads(vm);
    vm.runtime.removeListener('KOSHIEN_MOCK_STATE', onState);

    t.ok(
        states.some((snapshot) => snapshot.connected && snapshot.halted === false),
        'the new game was shown as playing before the error',
    );
    t.equal(vm.runtime.koshienMockState.halted, true, 'and stopped by the same error again');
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

test('practice game: join (text) (other player not seen yet) stops the AI', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, joinTextAndOtherPlayer, { opcode: 'koshien_setMessage' });

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const journal = journalOf(vm);
    const errors = journal.filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /nil/);
    t.match(errors[0].text, /TypeError/);
    t.notOk(
        journal.some((e) => e.kind === 'action' && /Message/.test(e.text)),
        'the message "相手は null" was not sent',
    );
    t.end();
});

test('practice game: a string interpolation of a position not seen yet is not stopped', async (t) => {
    // `"相手は #{koshien.other_player}"` runs in Ruby: #{ } makes "" of nil.
    const vm = await makeVm();
    const target = buildAiTarget(vm, joinTextAndOtherPlayer, { opcode: 'koshien_setMessage' });
    markJoins(target, { join: INTERPOLATION });

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'the script ended');

    const journal = journalOf(vm);
    t.same(
        journal.filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.same(messagesOf(vm), ['Message "相手は "'], 'nil is "" in the text, not "null"');
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

test('practice game: nil in a variable is "" in a string interpolation', async (t) => {
    // `@p = koshien.other_player` then `"相手は #{@p}"`.
    const vm = await makeVm();
    const target = buildAiTarget(vm, joinTextAndVariable, { opcode: 'koshien_setMessage' });
    target.createVariable('varP', 'p', '');
    target.variables.varP.value = null;
    markJoins(target, { join: INTERPOLATION });

    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.same(messagesOf(vm), ['Message "相手は "']);

    // The same block shows the value again once the variable holds one.
    target.variables.varP.value = '3:4';
    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.same(messagesOf(vm), ['Message "相手は 3:4"']);
    t.equal(target.variables.varP.value, '3:4', 'the variable is not changed');
    t.end();
});

test('practice game: nil on both sides of a string interpolation is ""', async (t) => {
    // `"#{@p}#{@p}"`
    const vm = await makeVm();
    const target = buildAiTarget(vm, (b, parent) => joinTextAndVariable(b, parent, { both: true }), {
        opcode: 'koshien_setMessage',
    });
    target.createVariable('varP', 'p', '');
    target.variables.varP.value = null;
    markJoins(target, { join: INTERPOLATION });

    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.same(messagesOf(vm), ['Message ""']);
    t.end();
});

test('practice game: nil alone in a string interpolation, and nil.to_s, are ""', async (t) => {
    // `"#{koshien.other_player}"` and `koshien.other_player.to_s` are both join (x) ("").
    for (const marker of [INTERPOLATION, '@ruby:method:to_s']) {
        const vm = await makeVm();
        const target = buildAiTarget(vm, joinOtherPlayerAndBlank, { opcode: 'koshien_setMessage' });
        markJoins(target, { join: marker });

        vm.runtime.greenFlag();
        await drainThreads(vm);
        t.same(messagesOf(vm), ['Message ""'], marker);
    }
    t.end();
});

test('outside the practice game, a string interpolation of nil behaves as Scratch', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, joinTextAndVariable, { withHat: false });
    target.createVariable('varP', 'p', '');
    target.variables.varP.value = null;
    markJoins(target, { join: INTERPOLATION });
    const said = [];
    vm.runtime.on('SAY', (_target, _type, text) => said.push(text));

    vm.runtime._pushThread('say', target);
    await drainThreads(vm);
    t.ok(said.includes('相手は null'), 'the Scratch text');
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

// --- map values (#6) and list items out of range (#11) ---

test('checkArithmetic: an item letter of the map + a number stops (TypeError)', (t) => {
    // koshien.map("3:4") gives "a" (tea) etc.: `"a" + 1` is a TypeError.
    t.match(checkArithmetic('+', { NUM1: 'a', NUM2: 1 }), /TypeError/);
    t.match(checkArithmetic('-', { NUM1: 'D', NUM2: 1 }), /NoMethodError/);
    t.end();
});

test('rubyKindOf: in a slot of "<" ">", text that looks like a number is a number', (t) => {
    // The generator writes a compared value with nosToCode: "5" is 5.
    t.equal(rubyKindOf('5', 'compare'), 'number');
    t.equal(rubyKindOf(5, 'compare'), 'number');
    t.equal(rubyKindOf('a', 'compare'), 'string');
    t.equal(rubyKindOf('3:4', 'compare'), 'string');
    // A blank value is left alone.
    t.equal(rubyKindOf('', 'compare'), 'unknown');
    t.equal(rubyKindOf(' ', 'compare'), 'unknown');
    t.equal(rubyKindOf(null, 'compare'), 'unknown');
    t.end();
});

test('checkCompare: text and a number stop (ArgumentError)', (t) => {
    const lt = checkCompare('<', { OPERAND1: 'a', OPERAND2: 5 });
    t.match(lt, /＜/);
    t.match(lt, /"a"/);
    t.match(lt, /ArgumentError/);
    t.match(checkCompare('>', { OPERAND1: 3, OPERAND2: '3:4' }), /ArgumentError/);
    t.match(checkCompare('>', { OPERAND1: 'b', OPERAND2: '5' }), /＞/);
    t.end();
});

test('checkCompare: what Ruby runs is not stopped', (t) => {
    // A terrain value of the map is a number: compared with a number, fine.
    t.equal(checkCompare('<', { OPERAND1: 3, OPERAND2: 5 }), null);
    t.equal(checkCompare('<', { OPERAND1: '3', OPERAND2: 5 }), null);
    // String with String compares in Ruby.
    t.equal(checkCompare('>', { OPERAND1: 'b', OPERAND2: 'a' }), null);
    // Blank values are never stopped.
    t.equal(checkCompare('<', { OPERAND1: '', OPERAND2: 5 }), null);
    t.equal(checkCompare('<', { OPERAND1: 'a', OPERAND2: '' }), null);
    t.end();
});

test('only join, + - * /, < > and "change by" are checked ("=" runs in Ruby)', (t) => {
    // `"a" == 5` is false in Ruby, not an error.
    t.same(CHECKED_OPERATORS.map((o) => o.opcode).sort(), [
        'data_changevariableby',
        'operator_add',
        'operator_divide',
        'operator_gt',
        'operator_join',
        'operator_lt',
        'operator_multiply',
        'operator_subtract',
    ]);
    t.end();
});

test('isNilListItem: an item past the end is nil in Ruby', (t) => {
    t.equal(isNilListItem(4, 3), true);
    t.equal(isNilListItem('10', 3), true);
    t.equal(isNilListItem(4.2, 3), true);
    // Any number on an empty list.
    t.equal(isNilListItem(1, 0), true);
    t.equal(isNilListItem(0, 0), true);
    t.end();
});

test('isNilListItem: items in range, and indexes Ruby reads otherwise, are not nil', (t) => {
    t.equal(isNilListItem(1, 3), false);
    t.equal(isNilListItem(3, 3), false);
    t.equal(isNilListItem(3.5, 3), false);
    // (0) is `list[0]` or `list[x - 1]` = `list[-1]` in Ruby: an item.
    t.equal(isNilListItem(0, 3), false);
    t.equal(isNilListItem(-1, 3), false);
    // "last" / "random" / text: left alone.
    t.equal(isNilListItem('last', 3), false);
    t.equal(isNilListItem('random', 0), false);
    t.equal(isNilListItem('', 0), false);
    t.end();
});

const NIL = (...names) => new Set(names);

test('checkArithmetic: nil (an item out of range) in a calculation stops', (t) => {
    // `nil + 1`: nil has no "+".
    const left = checkArithmetic('+', { NUM1: '', NUM2: 1 }, NIL('NUM1'));
    t.match(left, /リストの範囲の外/);
    t.match(left, /nil/);
    t.match(left, /NoMethodError/);
    // `1 + nil`: nil can't be coerced into Integer.
    t.match(checkArithmetic('+', { NUM1: 1, NUM2: '' }, NIL('NUM2')), /TypeError/);
    t.match(checkArithmetic('*', { NUM1: '', NUM2: '' }, NIL('NUM2')), /TypeError|NoMethodError/);
    // `"abc" - nil`: String has no "-".
    t.match(checkArithmetic('-', { NUM1: 'abc', NUM2: '' }, NIL('NUM2')), /NoMethodError/);
    t.end();
});

test('checkJoin: nil (an item out of range) joined to text stops', (t) => {
    t.match(checkJoin({ STRING1: 'x:', STRING2: '' }, NIL('STRING2')), /TypeError/);
    t.match(checkJoin({ STRING1: '', STRING2: ':' }, NIL('STRING1')), /NoMethodError/);
    // `x.to_s` is "join (x) ()": nil.to_s is "", fine.
    t.equal(checkJoin({ STRING1: '', STRING2: '' }, NIL('STRING1')), null);
    t.end();
});

test('checkCompare: nil (an item out of range) compared stops', (t) => {
    t.match(checkCompare('<', { OPERAND1: '', OPERAND2: 5 }, NIL('OPERAND1')), /NoMethodError/);
    t.match(checkCompare('>', { OPERAND1: 5, OPERAND2: '' }, NIL('OPERAND2')), /ArgumentError/);
    t.end();
});

test('an empty item in range is not nil (not stopped)', (t) => {
    // Without the mark, a blank value is left alone as before.
    t.equal(checkArithmetic('+', { NUM1: '', NUM2: 1 }), null);
    t.equal(checkJoin({ STRING1: 'x:', STRING2: '' }), null);
    t.end();
});

// --- on a real Runtime: map values and list items ---

// (object VALUE) OP (NUM)
const compareObject = (opcode, object, number) => (b, parent) => {
    b.createBlock({
        id: 'obj',
        opcode: 'koshien_object',
        inputs: {},
        fields: { OBJECT: { name: 'OBJECT', value: object } },
        next: null,
        parent: 'cmp',
        shadow: false,
        topLevel: false,
    });
    b.createBlock(textShadow('shO1', '', 'cmp'));
    b.createBlock(textShadow('shO2', number, 'cmp'));
    b.createBlock({
        id: 'cmp',
        opcode,
        inputs: {
            OPERAND1: { name: 'OPERAND1', block: 'obj', shadow: 'shO1' },
            OPERAND2: { name: 'OPERAND2', block: 'shO2', shadow: 'shO2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'cmp';
};

// (item (INDEX) of [list]) + (1), with the list holding `items`.
const LIST_ID = 'listId';
const addListItem = (index) => (b, parent) => {
    b.createBlock(numberShadow('shIdx', index, 'item'));
    b.createBlock({
        id: 'item',
        opcode: 'data_itemoflist',
        inputs: { INDEX: { name: 'INDEX', block: 'shIdx', shadow: 'shIdx' } },
        fields: { LIST: { name: 'LIST', id: LIST_ID, value: 'items', variableType: 'list' } },
        next: null,
        parent: 'add',
        shadow: false,
        topLevel: false,
    });
    b.createBlock(numberShadow('shA1', '', 'add'));
    b.createBlock(numberShadow('shA2', '1', 'add'));
    b.createBlock({
        id: 'add',
        opcode: 'operator_add',
        inputs: {
            NUM1: { name: 'NUM1', block: 'item', shadow: 'shA1' },
            NUM2: { name: 'NUM2', block: 'shA2', shadow: 'shA2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'add';
};

const withList = (target, items) => {
    target.createVariable(LIST_ID, 'items', 'list');
    target.lookupOrCreateList(LIST_ID, 'items').value = items;
};

test('practice game: (item letter) < 5 stops the AI (ArgumentError)', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, compareObject('operator_lt', 'tea', '5'));

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /ArgumentError/);
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('practice game: (terrain number) > 2 is not stopped', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, compareObject('operator_gt', 'wall', '2'));

    vm.runtime.greenFlag();
    await drainThreads(vm);

    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

test('practice game: (item past the end of the list) + 1 stops the AI (NoMethodError)', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, addListItem('3'));
    withList(target, [5, 6]);

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /リストの範囲の外/);
    t.match(errors[0].text, /NoMethodError/);
    t.end();
});

test('practice game: (item in range) + 1 and an empty item in range are not stopped', async (t) => {
    for (const items of [
        [5, 6],
        ['', 6],
    ]) {
        const vm = await makeVm();
        const target = buildAiTarget(vm, addListItem('1'));
        withList(target, items);

        vm.runtime.greenFlag();
        await drainThreads(vm);

        t.same(
            journalOf(vm).filter((e) => e.kind === 'error'),
            [],
            `no error with ${JSON.stringify(items)}`,
        );
        t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    }
    t.end();
});

test('outside the practice game, an item past the end is "" as in Scratch', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, addListItem('3'));
    withList(target, [5, 6]);
    const prims = vm.runtime._primitives;
    const util = { target, thread: null };

    t.equal(prims.data_itemoflist({ LIST: { id: LIST_ID, name: 'items' }, INDEX: 3 }, util), '');
    t.equal(prims.data_itemoflist({ LIST: { id: LIST_ID, name: 'items' }, INDEX: 1 }, util), 5);
    t.same(journalOf(vm), [], 'nothing journaled');
    t.end();
});

test('practice game: once the list is long enough, the same block is not stopped any more', async (t) => {
    // The mark is kept on the block's arguments, which the runtime reuses:
    // reading an item in range must take the mark off again.
    const vm = await makeVm();
    const target = buildAiTarget(vm, addListItem('3'));
    withList(target, [5, 6]);

    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.equal(journalOf(vm).filter((e) => e.kind === 'error').length, 1, 'stopped once');

    target.lookupOrCreateList(LIST_ID, 'items').value = [5, 6, 7];
    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error in the new game',
    );
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

// --- comparing with nil (#3141) ---

// <(position of TARGET) = ("")>, with `@ruby:nil` on the "=" block when `marked`
// (the converter makes it from `koshien.other_player == nil`, `相手の座標() == 不定`).
const equalsNil =
    (target, { marked = true, right = '' } = {}) =>
    (b, parent) => {
        b.createBlock(textShadow('shE1', '', 'eq'));
        b.createBlock(textShadow('shE2', right, 'eq'));
        b.createBlock({
            id: 'pos',
            opcode: 'koshien_targetCoordinate',
            inputs: {},
            fields: {
                TARGET: { name: 'TARGET', value: target },
                COORDINATE: { name: 'COORDINATE', value: 'position' },
            },
            next: null,
            parent: 'eq',
            shadow: false,
            topLevel: false,
        });
        b.createBlock({
            id: 'eq',
            opcode: 'operator_equals',
            inputs: {
                OPERAND1: { name: 'OPERAND1', block: 'pos', shadow: 'shE1' },
                OPERAND2: { name: 'OPERAND2', block: 'shE2', shadow: 'shE2' },
            },
            fields: {},
            next: null,
            parent,
            shadow: false,
            topLevel: false,
            comment: marked ? 'cEq' : undefined,
        });
        return 'eq';
    };

const runMessageOf = async (makeValue, { marked = true } = {}) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, makeValue, { opcode: 'koshien_setMessage' });
    if (marked) {
        target.createComment('cEq', 'eq', '@ruby:nil', 0, 0, 200, 200, false);
    }
    vm.runtime.greenFlag();
    await drainThreads(vm);
    const message = journalOf(vm).find((e) => e.kind === 'action' && /Message/.test(e.text));
    return message && message.text;
};

test('practice game: (other player) = () with @ruby:nil is true while it is not seen yet', async (t) => {
    t.equal(await runMessageOf(equalsNil('other_player')), 'Message "true"', 'nil == nil');
    t.end();
});

test('practice game: (player) = () with @ruby:nil is false (a position is not nil)', async (t) => {
    t.equal(await runMessageOf(equalsNil('player')), 'Message "false"', '"0:0" == nil');
    t.end();
});

test('practice game: (other player) = () without the marker is "" as in Scratch (nil == "" is false)', async (t) => {
    t.equal(await runMessageOf(equalsNil('other_player', { marked: false }), { marked: false }), 'Message "false"');
    t.end();
});

test('practice game: the marker is not used when the right side is not empty', async (t) => {
    t.equal(await runMessageOf(equalsNil('player', { right: 'x' })), 'Message "false"');
    t.end();
});

// Run operator_equals the way execute() does for the "=" block `eq` of a
// script whose top is `hat`, on the given target.
const runEquals = (vm, target, args) => {
    const thread = {
        blockContainer: { _cache: { _executeCached: { hat: { _ops: [{ id: 'eq', _argValues: args }] } } } },
        peekStack: () => 'hat',
    };
    return vm.runtime._primitives.operator_equals(args, { target, thread });
};

test('practice game: a clone reads @ruby:nil from the comment of its original', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, equalsNil('other_player'), { opcode: 'koshien_setMessage' });
    target.createComment('cEq', 'eq', '@ruby:nil', 0, 0, 200, 200, false);
    const clone = target.makeClone();
    t.ok(clone, 'a clone was made');
    t.same(clone.comments, {}, 'the clone has no comments of its own');
    t.equal(runEquals(vm, clone, { OPERAND1: null, OPERAND2: '' }), true, 'nil == nil in the clone');
    t.end();
});

test('practice game: @ruby:nil after the comment of the user is read', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, equalsNil('other_player'), { opcode: 'koshien_setMessage' });
    target.createComment('cEq', 'eq', 'メモ @ruby:nil\n@ruby:operator:!=:1 @ruby:nil', 0, 0, 200, 200, false);
    t.equal(runEquals(vm, target, { OPERAND1: null, OPERAND2: '' }), true, 'the marker line is read');
    t.end();
});

test('practice game: @ruby:nil inside the text of the user is not a marker', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, equalsNil('other_player'), { opcode: 'koshien_setMessage' });
    target.createComment('cEq', 'eq', 'メモ @ruby:nil', 0, 0, 200, 200, false);
    t.equal(runEquals(vm, target, { OPERAND1: null, OPERAND2: '' }), false, 'the Scratch "=" (null is not "")');
    t.end();
});

test('practice game: a comment changed after the "=" ran is read again (#3141)', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, equalsNil('other_player'), { opcode: 'koshien_setMessage' });
    target.createComment('cEq', 'eq', '@ruby:nil', 0, 0, 200, 200, false);
    // The same arguments object, as execute() reuses it until the blocks change.
    const args = { OPERAND1: null, OPERAND2: '' };
    t.equal(runEquals(vm, target, args), true, 'with the marker: nil == nil');
    // Changing or deleting a comment does not reset the execute cache.
    target.comments.cEq.text = 'メモ';
    t.equal(runEquals(vm, target, args), false, 'without the marker: the Scratch "=" (null is not "")');
    target.comments.cEq.text = '@ruby:nil';
    t.equal(runEquals(vm, target, args), true, 'with the marker again');
    t.end();
});

// --- the advice follows the mode the run was started from (blocks / Ruby / Japanese) ---

test('messages: a number is shown without quotes, text with quotes', (t) => {
    // "1" in a number slot is 1 in Ruby: no quotes around it.
    const add = checkArithmetic('+', { NUM1: 'abc', NUM2: '1' });
    t.match(add, /文字（"abc"）/);
    t.match(add, /数（1）/);
    t.notMatch(add, /"1"/);
    const lt = checkCompare('<', { OPERAND1: 'a', OPERAND2: '5' });
    t.match(lt, /数（5）/);
    t.notMatch(lt, /"5"/);
    t.end();
});

test('messages: the advice is for blocks by default and in the blocks mode', (t) => {
    const join = checkJoin({ STRING1: 'x:', STRING2: 3 });
    t.equal(checkJoin({ STRING1: 'x:', STRING2: 3 }, NO_NILS, 'blocks'), join);
    t.match(join, /（ ）と（ ）/, 'names the join block');
    t.notMatch(join, /\.to_s/);
    t.match(join, /TypeError/, 'the Ruby error is still told');
    t.end();
});

test('messages: each check gives the advice of the mode', (t) => {
    const cases = [
        (mode) => checkJoin({ STRING1: 'x:', STRING2: 3 }, NO_NILS, mode),
        (mode) => checkArithmetic('+', { NUM1: 'abc', NUM2: 1 }, NO_NILS, mode),
        (mode) => checkCompare('<', { OPERAND1: 'a', OPERAND2: 5 }, NO_NILS, mode),
        (mode) => checkArithmetic('+', { NUM1: 1, NUM2: '' }, new Set(['NUM2']), mode),
        (mode) => checkJoin({ STRING1: 'x:', STRING2: '' }, new Set(['STRING2']), mode),
        (mode) => checkCompare('<', { OPERAND1: '', OPERAND2: 1 }, new Set(['OPERAND1']), mode),
        (mode) => checkJoin({ STRING1: '相手は ', STRING2: null }, NO_NILS, mode),
        (mode) => checkArithmetic('-', { NUM1: null, NUM2: 1 }, NO_NILS, mode),
    ];
    cases.forEach((check, i) => {
        const blocks = check('blocks');
        const ruby = check('ruby');
        const japanese = check('japanese');
        t.ok(blocks && ruby && japanese, `case ${i} stops`);
        t.not(blocks, ruby, `case ${i}: blocks and Ruby differ`);
        t.not(ruby, japanese, `case ${i}: Ruby and Japanese differ`);
        t.not(blocks, japanese, `case ${i}: blocks and Japanese differ`);
        [blocks, ruby, japanese].forEach((m) => t.match(m, /本番の Ruby では \S+/, `case ${i}: the Ruby error`));
    });
    t.end();
});

test('messages: the Ruby and Japanese advice use their own words', (t) => {
    t.match(checkJoin({ STRING1: 'x:', STRING2: 3 }, NO_NILS, 'ruby'), /\.to_s/);
    t.match(checkJoin({ STRING1: 'x:', STRING2: 3 }, NO_NILS, 'japanese'), /文字列\(/);
    t.match(checkArithmetic('+', { NUM1: 1, NUM2: '' }, new Set(['NUM2']), 'ruby'), /\.length/);
    t.match(checkArithmetic('+', { NUM1: 1, NUM2: '' }, new Set(['NUM2']), 'japanese'), /要素数\(/);
    t.match(checkArithmetic('+', { NUM1: 1, NUM2: '' }, new Set(['NUM2']), 'blocks'), /の長さ/);
    t.match(checkJoin({ STRING1: '相手は ', STRING2: null }, NO_NILS, 'ruby'), /nil/);
    t.match(checkJoin({ STRING1: '相手は ', STRING2: null }, NO_NILS, 'japanese'), /不定/);
    t.end();
});

test('messages: the examples use the names and indexes of the mode', (t) => {
    // The Japanese of koshien is 相手の座標(), and the indexes start at 0 in the
    // Ruby and (by default) in the Japanese: an item i is there when i < length.
    t.match(checkJoin({ STRING1: '相手は ', STRING2: null }, NO_NILS, 'japanese'), /相手の座標\(\) != 不定/);
    t.match(checkArithmetic('+', { NUM1: 1, NUM2: '' }, new Set(['NUM2']), 'ruby'), /i < @list\.length/);
    t.match(checkArithmetic('+', { NUM1: 1, NUM2: '' }, new Set(['NUM2']), 'japanese'), /i < 要素数\(リスト\)/);
    t.notMatch(checkJoin({ STRING1: 'x:', STRING2: 3 }, NO_NILS, 'blocks'), /本番では止まります/);
    t.end();
});

test('messages: an unknown mode is the blocks mode', (t) => {
    t.equal(
        checkJoin({ STRING1: 'x:', STRING2: 3 }, NO_NILS, 'sounds'),
        checkJoin({ STRING1: 'x:', STRING2: 3 }, NO_NILS, 'blocks'),
    );
    t.end();
});

test('practice game: the advice follows the mode the run was started from', async (t) => {
    const vm = await makeVm();
    let mode = 'ruby';
    vm.runtime.getKoshienEditorMode = () => mode;
    buildAiTarget(vm, joinTextAndPlayerX);

    vm.runtime.greenFlag();
    // Moving to another tab while it runs does not change the advice.
    mode = 'blocks';
    t.equal(await drainThreads(vm), 0, 'every thread stopped');
    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /\.to_s/, 'the Ruby advice');
    t.end();
});

test('practice game: without the mode from the GUI, the advice is for blocks', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, joinTextAndPlayerX);

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');
    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.match(errors[0].text, /（ ）と（ ）/, 'the blocks advice');
    t.end();
});

// --- comparing nil and changing a variable holding nil (#3630) ---

test('checkCompare: nil (a position not seen yet) on the left stops (NoMethodError)', (t) => {
    // `koshien.other_player_x < 3`: nil has no "<".
    const message = checkCompare('<', { OPERAND1: null, OPERAND2: 3 });
    t.match(message, /＜/);
    t.match(message, /nil/);
    t.match(message, /NoMethodError/);
    t.match(message, /見つけたあと/, 'the advice tells to use it after it was seen');
    t.match(checkCompare('>', { OPERAND1: null, OPERAND2: 'a' }), /NoMethodError/);
    t.end();
});

test('checkCompare: nil (a position not seen yet) on the right stops (ArgumentError)', (t) => {
    // `3 < koshien.other_player_x`: comparison of Integer with nil failed.
    const message = checkCompare('<', { OPERAND1: 3, OPERAND2: null });
    t.match(message, /nil/);
    t.match(message, /ArgumentError/);
    t.match(checkCompare('>', { OPERAND1: 'a', OPERAND2: null }), /ArgumentError/);
    t.end();
});

test('checkCompare: a position seen (not nil) is not stopped', (t) => {
    t.equal(checkCompare('<', { OPERAND1: 5, OPERAND2: 3 }), null);
    t.equal(checkCompare('>', { OPERAND1: 3, OPERAND2: 5 }), null);
    t.end();
});

test('checkCompare: the nil advice follows the mode', (t) => {
    t.match(checkCompare('<', { OPERAND1: null, OPERAND2: 3 }, NO_NILS, 'ruby'), /!= nil/);
    t.match(checkCompare('<', { OPERAND1: null, OPERAND2: 3 }, NO_NILS, 'japanese'), /不定/);
    t.end();
});

test('checkChangeVariable: changing a variable holding nil stops (NoMethodError)', (t) => {
    // `@x += 1` with @x nil: nil has no "+".
    const message = checkChangeVariable(null, { VALUE: 1, VARIABLE: { name: 'x' } });
    t.match(message, /ずつ変える/);
    t.match(message, /「x」/);
    t.match(message, /nil/);
    t.match(message, /NoMethodError/);
    t.match(message, /見つけたあと/, 'the advice tells to use it after it was seen');
    t.match(checkChangeVariable(null, { VALUE: 1, VARIABLE: { name: 'x' } }, NO_NILS, 'ruby'), /!= nil/);
    t.end();
});

test('checkChangeVariable: changing by nil stops (TypeError)', (t) => {
    // `@x += koshien.other_player_x` with @x 0: nil can't be coerced into Integer.
    t.match(checkChangeVariable(0, { VALUE: null, VARIABLE: { name: 'x' } }), /TypeError/);
    // `@x += @list[2]`: an item past the end of a list.
    const item = checkChangeVariable(0, { VALUE: '', VARIABLE: { name: 'x' } }, NIL('VALUE'));
    t.match(item, /リストの範囲の外/);
    t.match(item, /TypeError/);
    t.end();
});

test('checkChangeVariable: a variable holding a number is not stopped', (t) => {
    t.equal(checkChangeVariable(0, { VALUE: 1, VARIABLE: { name: 'x' } }), null);
    t.equal(checkChangeVariable('3', { VALUE: '1', VARIABLE: { name: 'x' } }), null);
    t.equal(checkChangeVariable(5, { VALUE: -1, VARIABLE: { name: 'x' } }), null);
    t.end();
});

// (other player's x) OP (NUM), or (NUM) OP (other player's x) when `right`.
const compareOtherPlayerX =
    (opcode, number, { right = false, target = 'other_player' } = {}) =>
    (b, parent) => {
        b.createBlock({
            id: 'opx',
            opcode: 'koshien_targetCoordinate',
            inputs: {},
            fields: {
                TARGET: { name: 'TARGET', value: target },
                COORDINATE: { name: 'COORDINATE', value: 'x' },
            },
            next: null,
            parent: 'cmp',
            shadow: false,
            topLevel: false,
        });
        b.createBlock(textShadow('shC1', right ? number : '', 'cmp'));
        b.createBlock(textShadow('shC2', right ? '' : number, 'cmp'));
        b.createBlock({
            id: 'cmp',
            opcode,
            inputs: {
                OPERAND1: { name: 'OPERAND1', block: right ? 'shC1' : 'opx', shadow: 'shC1' },
                OPERAND2: { name: 'OPERAND2', block: right ? 'opx' : 'shC2', shadow: 'shC2' },
            },
            fields: {},
            next: null,
            parent,
            shadow: false,
            topLevel: false,
        });
        return 'cmp';
    };

test('practice game: (other player x not seen yet) < 3 stops the AI (NoMethodError)', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, compareOtherPlayerX('operator_lt', '3'));

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /nil/);
    t.match(errors[0].text, /NoMethodError/);
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('practice game: 3 < (other player x not seen yet) stops the AI (ArgumentError)', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, compareOtherPlayerX('operator_lt', '3', { right: true }));

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /ArgumentError/);
    t.end();
});

// ((position of other player) of (x)) < (NUM): `X座標(相手の座標()) ＜ 3` (#3653).
const compareXOfOtherPlayerPosition = (opcode, number) => (b, parent) => {
    b.createBlock({
        id: 'opp',
        opcode: 'koshien_targetCoordinate',
        inputs: {},
        fields: {
            TARGET: { name: 'TARGET', value: 'other_player' },
            COORDINATE: { name: 'COORDINATE', value: 'position' },
        },
        next: null,
        parent: 'pof',
        shadow: false,
        topLevel: false,
    });
    b.createBlock(textShadow('shPos', '0:0', 'pof'));
    b.createBlock({
        id: 'pof',
        opcode: 'koshien_positionOf',
        inputs: { POSITION: { name: 'POSITION', block: 'opp', shadow: 'shPos' } },
        fields: { COORDINATE: { name: 'COORDINATE', value: 'x' } },
        next: null,
        parent: 'cmp',
        shadow: false,
        topLevel: false,
    });
    b.createBlock(textShadow('shC1', '', 'cmp'));
    b.createBlock(textShadow('shC2', number, 'cmp'));
    b.createBlock({
        id: 'cmp',
        opcode,
        inputs: {
            OPERAND1: { name: 'OPERAND1', block: 'pof', shadow: 'shC1' },
            OPERAND2: { name: 'OPERAND2', block: 'shC2', shadow: 'shC2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'cmp';
};

test('practice game: (x of (other player not seen yet)) < 3 stops the AI instead of hanging (#3653)', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, compareXOfOtherPlayerPosition('operator_lt', '3'));

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /nil/);
    t.match(errors[0].text, /NoMethodError/);
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.equal(vm.runtime.koshienMockState.halted, true, 'the panel is told the AI was stopped by an error');
    t.end();
});

test('practice game: (player x) < 3 is not stopped (a position seen is not nil)', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, compareOtherPlayerX('operator_lt', '3', { target: 'player' }));

    vm.runtime.greenFlag();
    await drainThreads(vm);

    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

// [connect-game] -> [set [x] to (TARGET's x)] -> [change [x] by (1)] -> [turn over]
const VAR_ID = 'varX';
const buildChangeByTarget = (vm, target) => {
    const b = new Blocks(vm.runtime);
    b.createBlock(textShadow('shName', 'player1', 'hat'));
    b.createBlock({
        id: 'hat',
        opcode: 'koshien_connectGame',
        inputs: { NAME: { name: 'NAME', block: 'shName', shadow: 'shName' } },
        fields: {},
        next: 'set',
        parent: null,
        shadow: false,
        topLevel: true,
        x: 0,
        y: 0,
    });
    b.createBlock({
        id: 'tx',
        opcode: 'koshien_targetCoordinate',
        inputs: {},
        fields: {
            TARGET: { name: 'TARGET', value: target },
            COORDINATE: { name: 'COORDINATE', value: 'x' },
        },
        next: null,
        parent: 'set',
        shadow: false,
        topLevel: false,
    });
    b.createBlock(textShadow('shSet', '0', 'set'));
    b.createBlock({
        id: 'set',
        opcode: 'data_setvariableto',
        inputs: { VALUE: { name: 'VALUE', block: 'tx', shadow: 'shSet' } },
        fields: { VARIABLE: { name: 'VARIABLE', id: VAR_ID, value: 'x', variableType: '' } },
        next: 'change',
        parent: 'hat',
        shadow: false,
        topLevel: false,
    });
    b.createBlock(numberShadow('shChange', '1', 'change'));
    b.createBlock({
        id: 'change',
        opcode: 'data_changevariableby',
        inputs: { VALUE: { name: 'VALUE', block: 'shChange', shadow: 'shChange' } },
        fields: { VARIABLE: { name: 'VARIABLE', id: VAR_ID, value: 'x', variableType: '' } },
        next: 'turn',
        parent: 'set',
        shadow: false,
        topLevel: false,
    });
    b.createBlock({
        id: 'turn',
        opcode: 'koshien_turnOver',
        inputs: {},
        fields: {},
        next: null,
        parent: 'change',
        shadow: false,
        topLevel: false,
    });
    const sprite = new Sprite(b, vm.runtime);
    sprite.name = 'AI';
    const clone = sprite.createClone();
    vm.runtime.addTarget(clone);
    clone.createVariable(VAR_ID, 'x', '');
    return clone;
};

test('practice game: change [x] by (1) with x holding nil stops the AI (NoMethodError)', async (t) => {
    const vm = await makeVm();
    const target = buildChangeByTarget(vm, 'other_player');

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /ずつ変える/);
    t.match(errors[0].text, /NoMethodError/);
    t.equal(target.lookupVariableById(VAR_ID).value, null, 'the variable was not changed');
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('practice game: change [x] by (1) with x holding a position seen is not stopped', async (t) => {
    const vm = await makeVm();
    buildChangeByTarget(vm, 'player');

    vm.runtime.greenFlag();
    await drainThreads(vm);

    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

test('outside the practice game, change [x] by (1) with x null is Scratch (0 + 1)', async (t) => {
    const vm = await makeVm();
    const target = buildChangeByTarget(vm, 'other_player');
    target.lookupVariableById(VAR_ID).value = null;
    vm.runtime._primitives.data_changevariableby(
        { VARIABLE: { id: VAR_ID, name: 'x' }, VALUE: 1 },
        { target, thread: null },
    );
    t.equal(target.lookupVariableById(VAR_ID).value, 1);
    t.same(journalOf(vm), [], 'nothing journaled');
    t.end();
});

// --- a map value that is an item (#3624) ---

test('isItemLetter: the letters of the items are a-e and A-D', (t) => {
    ['a', 'b', 'c', 'd', 'e', 'A', 'B', 'C', 'D'].forEach((v) => t.ok(isItemLetter(v), v));
    ['f', 'E', 'ab', '', ' a', 1, null, '3'].forEach((v) => t.notOk(isItemLetter(v), String(v)));
    t.end();
});

test('checkArithmetic: a map value that is an item says it cannot be used as a number', (t) => {
    const mapItems = new Set(['NUM1']);
    const message = checkArithmetic('+', { NUM1: 'a', NUM2: 1 }, NO_NILS, 'blocks', mapItems);
    t.match(message, /TypeError/);
    t.match(message, /マップの値のアイテム（"a"）と数（1）は足せません/);
    t.match(message, /マップの値がアイテムのときは、数として使えません/);
    t.match(message, /アイテムかどうか/);
    t.match(message, /（ ）＝（ ）/, 'the blocks advice');
    t.end();
});

test('checkArithmetic: a map item on the right is told too', (t) => {
    const mapItems = new Set(['NUM2']);
    const message = checkArithmetic('-', { NUM1: 3, NUM2: 'D' }, NO_NILS, 'ruby', mapItems);
    t.match(message, /数（3）とマップの値のアイテム（"D"）は引けません/);
    t.match(message, /マップの値がアイテムのときは、数として使えません/);
    t.match(message, /koshien\.map\("2:5"\) == "a"/, 'the Ruby advice');
    t.end();
});

test('checkCompare: a map value that is an item says it cannot be used as a number', (t) => {
    const mapItems = new Set(['OPERAND1']);
    const message = checkCompare('<', { OPERAND1: 'e', OPERAND2: '5' }, NO_NILS, 'japanese', mapItems);
    t.match(message, /ArgumentError/);
    t.match(message, /マップの値のアイテム（"e"）と数（5）は比べられません/);
    t.match(message, /マップの値がアイテムのときは、数として使えません/);
    t.match(message, /マップ情報\("2:5"\) == "a"/, 'the Japanese advice');
    t.end();
});

test('an item letter not known to be a map value is told as a map value only maybe', (t) => {
    // Through a variable, where the value came from is not known.
    const message = checkArithmetic('+', { NUM1: 'a', NUM2: 1 });
    t.match(message, /文字（"a"）と数（1）は足せません/);
    t.match(message, /マップの値なら、アイテムのときは数として使えません/);
    t.match(message, /アイテムかどうか/);
    t.match(checkCompare('>', { OPERAND1: 'b', OPERAND2: 2 }), /マップの値なら/);
    t.end();
});

test('text that is not an item letter keeps the advice for text', (t) => {
    const message = checkArithmetic('+', { NUM1: 'abc', NUM2: 1 });
    t.notMatch(message, /マップの値/);
    t.match(message, /数だけを入れてください/);
    t.notMatch(checkCompare('<', { OPERAND1: 'abc', OPERAND2: 5 }), /マップの値/);
    t.end();
});

test('what Ruby runs with a map item is not stopped', (t) => {
    const mapItems = new Set(['NUM1']);
    // "a" * 2 is "aa" in Ruby.
    t.equal(checkArithmetic('*', { NUM1: 'a', NUM2: 2 }, NO_NILS, 'blocks', mapItems), null);
    t.equal(checkCompare('<', { OPERAND1: 'a', OPERAND2: 'b' }, NO_NILS, 'blocks', new Set(['OPERAND1'])), null);
    t.end();
});

// (map at (POSITION) from [m]) OP (NUM), with the variable m holding a map string.
const MAP_VAR_ID = 'mapVarId';
const mapFromOp = (opcode, position, number) => (b, parent) => {
    const [in1, in2] = opcode === 'operator_add' ? ['NUM1', 'NUM2'] : ['OPERAND1', 'OPERAND2'];
    const shadow = opcode === 'operator_add' ? numberShadow : textShadow;
    b.createBlock(textShadow('shPos', position, 'mapFrom'));
    b.createBlock({
        id: 'mapFrom',
        opcode: 'koshien_mapFrom',
        inputs: { POSITION: { name: 'POSITION', block: 'shPos', shadow: 'shPos' } },
        fields: { MAP: { name: 'MAP', value: 'm' } },
        next: null,
        parent: 'op',
        shadow: false,
        topLevel: false,
    });
    b.createBlock(shadow('shM1', '', 'op'));
    b.createBlock(shadow('shM2', number, 'op'));
    b.createBlock({
        id: 'op',
        opcode,
        inputs: {
            [in1]: { name: in1, block: 'mapFrom', shadow: 'shM1' },
            [in2]: { name: in2, block: 'shM2', shadow: 'shM2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'op';
};

const withMapVariable = (target, mapString) => {
    target.createVariable(MAP_VAR_ID, 'm', '');
    target.lookupOrCreateVariable(MAP_VAR_ID, 'm').value = mapString;
};

test('practice game: (map value that is an item) + 1 tells the item', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, mapFromOp('operator_add', '1:0', '1'));
    withMapVariable(target, '0a,00');

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');
    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /TypeError/);
    t.match(errors[0].text, /マップの値のアイテム（"a"）/);
    t.match(errors[0].text, /マップの値がアイテムのときは、数として使えません/);
    t.end();
});

test('practice game: (map value that is an item) < 5 tells the item', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, mapFromOp('operator_lt', '1:0', '5'));
    withMapVariable(target, '0a,00');

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');
    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /ArgumentError/);
    t.match(errors[0].text, /マップの値がアイテムのときは、数として使えません/);
    t.end();
});

test('practice game: (map value that is a number) + 1 is not stopped', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, mapFromOp('operator_add', '0:0', '1'));
    withMapVariable(target, '0a,00');

    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.end();
});

// (map at (POSITION)) + (1): the cell comes from the game's own map.
const mapAdd = (b, parent) => {
    b.createBlock(textShadow('shPos', '2:5', 'map'));
    b.createBlock({
        id: 'map',
        opcode: 'koshien_map',
        inputs: { POSITION: { name: 'POSITION', block: 'shPos', shadow: 'shPos' } },
        fields: {},
        next: null,
        parent: 'op',
        shadow: false,
        topLevel: false,
    });
    b.createBlock(numberShadow('shM1', '', 'op'));
    b.createBlock(numberShadow('shM2', '1', 'op'));
    b.createBlock({
        id: 'op',
        opcode: 'operator_add',
        inputs: {
            NUM1: { name: 'NUM1', block: 'map', shadow: 'shM1' },
            NUM2: { name: 'NUM2', block: 'shM2', shadow: 'shM2' },
        },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'op';
};

test('practice game: (map at (2:5) that is an item) + 1 tells the item', async (t) => {
    const vm = await makeVm();
    const koshien = Object.values(dispatch.services).find(
        (s) => s instanceof KoshienBlocks && s.runtime === vm.runtime,
    );
    t.ok(koshien, 'the extension');
    // The cell 2:5 holds the item "a" (the map is not revealed in this test).
    koshien._client.map = () => 'a';
    buildAiTarget(vm, mapAdd);

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');
    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /マップの値のアイテム（"a"）と数（1）は足せません/);
    t.match(errors[0].text, /マップの値がアイテムのときは、数として使えません/);
    t.end();
});

// --- a coordinate the real game stops on when it is nil (#3643) ---

test('checkNilCoordinate: the end of "shortest path" being nil stops (NoMethodError)', (t) => {
    const message = checkNilCoordinate('calcRoute', { SRC: '0:0', DST: null, EXCEPT_CELLS: ' ', RESULT: ' ' });
    t.match(message, /最短経路: 終点の座標にnil（まだ見ていない座標など、値の無いもの）は使えません/);
    t.match(message, /NoMethodError/);
    t.match(message, /まだ見ていない座標には値がありません/, 'the advice for the blocks');
    t.end();
});

test('checkNilCoordinate: "map at" nil and the center of "objects within range" nil stop (TypeError)', (t) => {
    const map = checkNilCoordinate('map', { POSITION: null });
    t.match(map, /マップ情報: 座標にnil/);
    t.match(map, /TypeError/);
    const locate = checkNilCoordinate('locateObjects', { POSITION: null, SQ_SIZE: 5, OBJECTS: 'ABCD', RESULT: ' ' });
    t.match(locate, /範囲内の地形・アイテム: 中心の座標にnil/);
    t.match(locate, /TypeError/);
    t.end();
});

test('checkNilCoordinate: "map at ... from [map]" nil stops (TypeError) (#3645)', (t) => {
    const mapFrom = checkNilCoordinate('mapFrom', { POSITION: null, MAP: 'm' });
    t.match(mapFrom, /保存したマップ情報: 座標にnil/);
    t.match(mapFrom, /TypeError/);
    t.match(
        checkNilCoordinate('mapFrom', { POSITION: '', MAP: 'm' }, new Set(['POSITION'])),
        /リストの範囲の外の項目/,
    );
    t.equal(checkNilCoordinate('mapFrom', { POSITION: '2:5', MAP: 'm' }), null, 'a position');
    t.equal(checkNilCoordinate('mapFrom', { POSITION: '', MAP: 'm' }), null, 'empty');
    t.end();
});

test('checkNilCoordinate: the advice is for the mode the run was started from', (t) => {
    t.match(checkNilCoordinate('map', { POSITION: null }, NO_NILS, 'ruby'), /if koshien.other_player != nil/);
    t.match(checkNilCoordinate('map', { POSITION: null }, NO_NILS, 'japanese'), /不定 かを確かめて/);
    t.end();
});

test('checkNilCoordinate: an item past the end of a list is nil, too', (t) => {
    const message = checkNilCoordinate('calcRoute', { SRC: '0:0', DST: '' }, new Set(['DST']));
    t.match(message, /リストの範囲の外の項目（Ruby では nil）/);
    t.match(message, /NoMethodError/);
    t.match(message, /「（リスト）の長さ」/);
    t.end();
});

test('checkNilCoordinate: an input left empty (the player or the goal) and positions are not stopped', (t) => {
    t.equal(checkNilCoordinate('calcRoute', { SRC: '', DST: '' }), null, 'empty end');
    t.equal(checkNilCoordinate('calcRoute', { SRC: ' ', DST: '3:4' }), null, 'a position');
    t.equal(checkNilCoordinate('map', { POSITION: '2:5' }), null, 'map at a position');
    t.equal(checkNilCoordinate('locateObjects', { POSITION: '' }), null, 'empty center');
    t.end();
});

test('checkNilCoordinate: the start of "shortest path" and the other blocks do not stop on nil', (t) => {
    // The real game does not stop on these (the start gives another route: #3632).
    t.equal(checkNilCoordinate('calcRoute', { SRC: null, DST: '3:4' }), null, 'the start');
    ['moveTo', 'getMapArea', 'setItem', 'positionOf'].forEach((opcode) => {
        t.equal(checkNilCoordinate(opcode, { POSITION: null }), null, opcode);
    });
    t.end();
});

// (other player's position): not seen yet at the start, so null (nil in the real game).
const otherPlayer = (b, id, parent) => {
    b.createBlock({
        id,
        opcode: 'koshien_targetCoordinate',
        inputs: {},
        fields: {
            TARGET: { name: 'TARGET', value: 'other_player' },
            COORDINATE: { name: 'COORDINATE', value: 'position' },
        },
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return id;
};

const ROUTE_ID = 'routeId';

// [connect-game "player1"] -> [COMMAND] -> [turn over], with a list "route".
const buildCommandTarget = (vm, makeCommand) => {
    const b = new Blocks(vm.runtime);
    b.createBlock(textShadow('shName', 'player1', 'hat'));
    b.createBlock({
        id: 'hat',
        opcode: 'koshien_connectGame',
        inputs: { NAME: { name: 'NAME', block: 'shName', shadow: 'shName' } },
        fields: {},
        next: 'cmd',
        parent: null,
        shadow: false,
        topLevel: true,
        x: 0,
        y: 0,
    });
    makeCommand(b, 'cmd', 'hat');
    b.createBlock({
        id: 'turn',
        opcode: 'koshien_turnOver',
        inputs: {},
        fields: {},
        next: null,
        parent: 'cmd',
        shadow: false,
        topLevel: false,
    });
    const sprite = new Sprite(b, vm.runtime);
    sprite.name = 'AI';
    const target = sprite.createClone();
    vm.runtime.addTarget(target);
    target.createVariable(ROUTE_ID, 'route', 'list');
    target.lookupOrCreateList(ROUTE_ID, 'route').value = ['untouched'];
    return target;
};

// shortest path (start SRC, end DST) into the list "route"; `nilSide` is
// the input given the other player's position (not seen yet).
const calcRouteWithNil = (nilSide) => (b, id, parent) => {
    b.createBlock(textShadow('shSrc', '', id));
    b.createBlock(textShadow('shDst', '', id));
    const value = (key, shadow) =>
        nilSide === key
            ? { name: key, block: otherPlayer(b, `nil${key}`, id), shadow }
            : { name: key, block: shadow, shadow };
    b.createBlock({
        id,
        opcode: 'koshien_calcRoute',
        inputs: { SRC: value('SRC', 'shSrc'), DST: value('DST', 'shDst') },
        fields: {
            EXCEPT_CELLS: { name: 'EXCEPT_CELLS', value: ' ' },
            RESULT: { name: 'RESULT', value: 'route' },
        },
        next: 'turn',
        parent,
        shadow: false,
        topLevel: false,
    });
};

// objects within range (center = the other player's position) into the list "route".
const locateObjectsAroundNil = (b, id, parent) => {
    b.createBlock(textShadow('shPos', '', id));
    b.createBlock(numberShadow('shSize', '5', id));
    b.createBlock(textShadow('shObj', 'ABCD', id));
    b.createBlock({
        id,
        opcode: 'koshien_locateObjects',
        inputs: {
            POSITION: { name: 'POSITION', block: otherPlayer(b, 'nilPos', id), shadow: 'shPos' },
            SQ_SIZE: { name: 'SQ_SIZE', block: 'shSize', shadow: 'shSize' },
            OBJECTS: { name: 'OBJECTS', block: 'shObj', shadow: 'shObj' },
        },
        fields: { RESULT: { name: 'RESULT', value: 'route' } },
        next: 'turn',
        parent,
        shadow: false,
        topLevel: false,
    });
};

// (map at (other player's position))
const mapAtNil = (b, parent) => {
    b.createBlock(textShadow('shPos', '', 'map'));
    b.createBlock({
        id: 'map',
        opcode: 'koshien_map',
        inputs: { POSITION: { name: 'POSITION', block: otherPlayer(b, 'nilPos', 'map'), shadow: 'shPos' } },
        fields: {},
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'map';
};

// (map at (other player's position) from [m])
const mapFromNil = (b, parent) => {
    b.createBlock(textShadow('shPos', '', 'mapFrom'));
    b.createBlock({
        id: 'mapFrom',
        opcode: 'koshien_mapFrom',
        inputs: { POSITION: { name: 'POSITION', block: otherPlayer(b, 'nilPos', 'mapFrom'), shadow: 'shPos' } },
        fields: { MAP: { name: 'MAP', value: 'm' } },
        next: null,
        parent,
        shadow: false,
        topLevel: false,
    });
    return 'mapFrom';
};

const routeOf = (target) => target.lookupOrCreateList(ROUTE_ID, 'route').value;

test('practice game: shortest path to a position not seen yet stops the AI (NoMethodError)', async (t) => {
    const vm = await makeVm();
    const target = buildCommandTarget(vm, calcRouteWithNil('DST'));

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const journal = journalOf(vm);
    const errors = journal.filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /最短経路: 終点の座標にnil/);
    t.match(errors[0].text, /NoMethodError/);
    t.match(journal[journal.length - 1].text, /Stopped the AI because of an error/);
    t.same(routeOf(target), ['untouched'], 'the route was not calculated');
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.equal(vm.runtime.koshienMockState.halted, true, 'the panel shows the error stop');
    t.end();
});

test('practice game: shortest path from a position not seen yet is not stopped', async (t) => {
    const vm = await makeVm();
    const target = buildCommandTarget(vm, calcRouteWithNil('SRC'));

    vm.runtime.greenFlag();
    await drainThreads(vm);

    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.notSame(routeOf(target), ['untouched'], 'the route was calculated');
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

test('practice game: shortest path with the inputs left empty is not stopped (the player to the goal)', async (t) => {
    const vm = await makeVm();
    const target = buildCommandTarget(vm, calcRouteWithNil(null));

    vm.runtime.greenFlag();
    await drainThreads(vm);

    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.ok(routeOf(target).length > 1, 'a route to the goal');
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

test('practice game: objects around a position not seen yet stop the AI (TypeError)', async (t) => {
    const vm = await makeVm();
    const target = buildCommandTarget(vm, locateObjectsAroundNil);

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /範囲内の地形・アイテム: 中心の座標にnil/);
    t.match(errors[0].text, /TypeError/);
    t.same(routeOf(target), ['untouched'], 'nothing was looked for');
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('practice game: map at a position not seen yet stops the AI (TypeError)', async (t) => {
    const vm = await makeVm();
    buildAiTarget(vm, mapAtNil);

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /マップ情報: 座標にnil/);
    t.match(errors[0].text, /TypeError/);
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('practice game: map at a position not seen yet from a saved map stops the AI (TypeError) (#3645)', async (t) => {
    const vm = await makeVm();
    const target = buildAiTarget(vm, mapFromNil);
    withMapVariable(target, '0a,00');

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /保存したマップ情報: 座標にnil/);
    t.match(errors[0].text, /TypeError/);
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('nil to moving, looking around and the items does not stop the AI; outside the game nothing stops', async (t) => {
    const vm = await makeVm();
    const prims = vm.runtime._primitives;

    // Not connected: the blocks run as before.
    t.equal(prims.koshien_map({ POSITION: null }), -1, 'map at nil outside the game');
    t.same(journalOf(vm), [], 'nothing journaled');

    prims.koshien_connectGame({ NAME: 'p1' });
    prims.koshien_getMapArea({ POSITION: null });
    prims.koshien_setItem({ ITEM: 'dynamite', POSITION: null });
    prims.koshien_setItem({ ITEM: 'bomb', POSITION: null });
    prims.koshien_moveTo({ POSITION: null });
    t.notOk(
        journalOf(vm).some((e) => /Stopped the AI because of an error/.test(e.text)),
        'not stopped by an error',
    );
    t.notOk(vm.runtime.koshienMockState.halted, 'still playing');
    t.end();
});

// shortest path (end = item (INDEX) of [items]) into the list "route".
const calcRouteToListItem = (index) => (b, id, parent) => {
    b.createBlock(textShadow('shSrc', '', id));
    b.createBlock(textShadow('shDst', '', id));
    b.createBlock(numberShadow('shIdx', index, 'item'));
    b.createBlock({
        id: 'item',
        opcode: 'data_itemoflist',
        inputs: { INDEX: { name: 'INDEX', block: 'shIdx', shadow: 'shIdx' } },
        fields: { LIST: { name: 'LIST', id: LIST_ID, value: 'items', variableType: 'list' } },
        next: null,
        parent: id,
        shadow: false,
        topLevel: false,
    });
    b.createBlock({
        id,
        opcode: 'koshien_calcRoute',
        inputs: {
            SRC: { name: 'SRC', block: 'shSrc', shadow: 'shSrc' },
            DST: { name: 'DST', block: 'item', shadow: 'shDst' },
        },
        fields: {
            EXCEPT_CELLS: { name: 'EXCEPT_CELLS', value: ' ' },
            RESULT: { name: 'RESULT', value: 'route' },
        },
        next: 'turn',
        parent,
        shadow: false,
        topLevel: false,
    });
};

test('practice game: shortest path to an item past the end of a list stops the AI (NoMethodError)', async (t) => {
    const vm = await makeVm();
    const target = buildCommandTarget(vm, calcRouteToListItem('3'));
    withList(target, ['3:4', '5:6']);

    vm.runtime.greenFlag();
    t.equal(await drainThreads(vm), 0, 'every thread stopped');

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.equal(errors.length, 1, 'one error in the journal');
    t.match(errors[0].text, /最短経路: 終点の座標にリストの範囲の外の項目（Ruby では nil）は使えません/);
    t.match(errors[0].text, /NoMethodError/);
    t.same(routeOf(target), ['untouched'], 'the route was not calculated');
    t.equal(vm.runtime.koshienMockState.game.turn, 1, 'the turn did not advance');
    t.end();
});

test('practice game: shortest path to an item of a list is not stopped', async (t) => {
    const vm = await makeVm();
    const target = buildCommandTarget(vm, calcRouteToListItem('2'));
    withList(target, ['3:4', '5:6']);

    vm.runtime.greenFlag();
    await drainThreads(vm);

    t.same(
        journalOf(vm).filter((e) => e.kind === 'error'),
        [],
        'no error',
    );
    t.notSame(routeOf(target), ['untouched'], 'the route was calculated');
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

// --- the words for nil in the refusal lines and the error lines (#4069) ---

test('describePosition: an item past the end of a list and an empty position are named', (t) => {
    t.equal(describePosition(null), 'まだ見ていない座標（nil）');
    t.equal(describePosition(null, { mode: 'ruby' }), 'まだ見ていない座標（nil）');
    t.equal(describePosition(null, { mode: 'japanese' }), 'まだ見ていない座標（不定）');
    t.equal(describePosition('', { nilItem: true }), 'リストの範囲の外の項目（Ruby では nil）');
    t.equal(describePosition('', { nilItem: true, mode: 'japanese' }), 'リストの範囲の外の項目（不定）');
    t.equal(describePosition(''), '空の座標');
    t.equal(describePosition(' '), '空の座標');
    t.equal(describePosition(undefined), '空の座標');
    t.equal(describePosition('20:20', { mode: 'japanese' }), '20:20', 'a position is shown as it is');
    t.equal(describePosition('-1:0'), '-1:0');
    t.equal(describePosition('a:b'), 'a:b');
    t.end();
});

test('messages: the Japanese mode calls nil 不定 (#4069)', (t) => {
    const ja = 'japanese';
    const messages = [
        checkNilCoordinate('calcRoute', { SRC: '0:0', DST: null }, NO_NILS, ja),
        checkNilCoordinate('map', { POSITION: '' }, new Set(['POSITION']), ja),
        checkJoin({ STRING1: 'x:', STRING2: null }, NO_NILS, ja),
        checkJoin({ STRING1: '', STRING2: 'x:' }, new Set(['STRING1']), ja),
        checkArithmetic('+', { NUM1: null, NUM2: 1 }, NO_NILS, ja),
        checkArithmetic('+', { NUM1: 1, NUM2: '' }, new Set(['NUM2']), ja),
        checkCompare('<', { OPERAND1: null, OPERAND2: 3 }, NO_NILS, ja),
        checkCompare('<', { OPERAND1: '', OPERAND2: 3 }, new Set(['OPERAND1']), ja),
        checkChangeVariable(null, { VALUE: 1, VARIABLE: { name: 'v' } }, NO_NILS, ja),
        checkChangeVariable(1, { VALUE: null, VARIABLE: { name: 'v' } }, NO_NILS, ja),
    ];
    messages.forEach((message) => {
        t.ok(message, 'stops');
        t.notMatch(message, /nil/, `no nil: ${message}`);
        t.match(message, /不定/);
    });
    t.match(messages[0], /最短経路: 終点の座標に不定（まだ見ていない座標など、値の無いもの）は使えません/);
    t.match(messages[1], /マップ情報: 座標にリストの範囲の外の項目（不定）は使えません/);
    t.end();
});

test('messages: the blocks and the Ruby tab still call it nil (#4069)', (t) => {
    ['blocks', 'ruby'].forEach((mode) => {
        t.match(
            checkNilCoordinate('calcRoute', { SRC: '0:0', DST: null }, NO_NILS, mode),
            /終点の座標にnil（まだ見ていない座標など、値の無いもの）は使えません/,
        );
        t.match(
            checkArithmetic('+', { NUM1: 1, NUM2: '' }, new Set(['NUM2']), mode),
            /リストの範囲の外の項目（Ruby では nil）/,
        );
    });
    t.end();
});

// COMMAND (POSITION = item (3) of [items]); `fields` are the other fields.
const commandWithListItem =
    (opcode, index, fields = {}) =>
    (b, id, parent) => {
        b.createBlock(textShadow('shPos', '', id));
        b.createBlock(numberShadow('shIdx', index, 'item'));
        b.createBlock({
            id: 'item',
            opcode: 'data_itemoflist',
            inputs: { INDEX: { name: 'INDEX', block: 'shIdx', shadow: 'shIdx' } },
            fields: { LIST: { name: 'LIST', id: LIST_ID, value: 'items', variableType: 'list' } },
            next: null,
            parent: id,
            shadow: false,
            topLevel: false,
        });
        b.createBlock({
            id,
            opcode,
            inputs: { POSITION: { name: 'POSITION', block: 'item', shadow: 'shPos' } },
            fields,
            next: 'turn',
            parent,
            shadow: false,
            topLevel: false,
        });
    };

const LIST_ITEM_COMMANDS = [
    { opcode: 'koshien_moveTo', fields: {}, line: 'move ({}): 移動できない座標です' },
    { opcode: 'koshien_getMapArea', fields: {}, line: 'get map ({}): 指定された座標はマップ上に存在しません' },
    {
        opcode: 'koshien_setItem',
        fields: { ITEM: { name: 'ITEM', value: 'dynamite' } },
        line: 'place dynamite ({}): ダイナマイトを設置できない座標です',
    },
    {
        opcode: 'koshien_setItem',
        fields: { ITEM: { name: 'ITEM', value: 'bomb' } },
        line: 'place bomb ({}): 爆弾を設置できない座標です',
    },
];

[
    { mode: null, words: 'an item out of the range of the list (nil in Ruby)' },
    { mode: 'ruby', words: 'an item out of the range of the list (nil in Ruby)' },
    { mode: 'japanese', words: 'an item out of the range of the list (不定)' },
].forEach(({ mode, words }) => {
    LIST_ITEM_COMMANDS.forEach(({ opcode, fields, line }) => {
        test(`practice game: ${opcode} ${fields.ITEM ? fields.ITEM.value : ''} given an item past the end of a list names it (${mode || 'blocks'}, #4069)`, async (t) => {
            const vm = await makeVm();
            if (mode) {
                vm.runtime.getKoshienEditorMode = () => mode;
            }
            const target = buildCommandTarget(vm, commandWithListItem(opcode, '3', fields));
            withList(target, ['3:4', '5:6']);

            vm.runtime.greenFlag();
            await drainThreads(vm);

            const errors = journalOf(vm).filter((e) => e.kind === 'error');
            t.same(
                errors.map((e) => e.text),
                [line.replace('{}', words)],
                'one refusal line naming the item',
            );
            t.notOk(vm.runtime.koshienMockState.halted, 'the AI is not stopped');
            t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
            t.end();
        });
    });
});

test('practice game: an item of a list given to move is shown as it is (#4069)', async (t) => {
    const vm = await makeVm();
    const target = buildCommandTarget(vm, commandWithListItem('koshien_moveTo', '1'));
    withList(target, ['20:20', '5:6']);

    vm.runtime.greenFlag();
    await drainThreads(vm);

    const errors = journalOf(vm).filter((e) => e.kind === 'error');
    t.same(
        errors.map((e) => e.text),
        ['move (20:20): 移動できない座標です'],
    );
    t.end();
});

// get map area (join (VALUE x) (join (":") (VALUE y))) with VALUE = the other player:
// `koshien.get_map_area("#{koshien.other_player_x}:#{koshien.other_player_y}")`.
const mapAreaAtOtherPlayer = (b, id, parent) => {
    const position = joinPosition(b, id);
    b.getBlock('px').fields.TARGET.value = 'other_player';
    b.getBlock('py').fields.TARGET.value = 'other_player';
    b.createBlock(textShadow('shPos', '', id));
    b.createBlock({
        id,
        opcode: 'koshien_getMapArea',
        inputs: { POSITION: { name: 'POSITION', block: position, shadow: 'shPos' } },
        fields: {},
        next: 'turn',
        parent,
        shadow: false,
        topLevel: false,
    });
};

test('practice game: a position made of nil by a string interpolation is refused, not (0, 0)', async (t) => {
    const vm = await makeVm();
    const target = buildCommandTarget(vm, mapAreaAtOtherPlayer);
    markJoins(target, { outer: INTERPOLATION, inner: INTERPOLATION });

    vm.runtime.greenFlag();
    await drainThreads(vm);
    t.same(
        journalOf(vm)
            .filter((e) => e.kind === 'error')
            .map((e) => e.text),
        ['get map (:): 指定された座標はマップ上に存在しません'],
    );
    t.equal(vm.runtime._primitives.koshien_map({ POSITION: '0:0' }), -1, 'the corner is not revealed');
    t.equal(vm.runtime.koshienMockState.game.turn, 2, 'the turn went on');
    t.end();
});

test('practice game: the Japanese mode calls a position not seen yet 不定 in the refusal lines (#4069)', async (t) => {
    const vm = await makeVm();
    vm.runtime.getKoshienEditorMode = () => 'japanese';
    const prims = vm.runtime._primitives;
    prims.koshien_connectGame({ NAME: 'p1' });
    prims.koshien_moveTo({ POSITION: null });
    const last = journalOf(vm)[journalOf(vm).length - 1];
    t.equal(last.text, 'move (a position not seen yet (不定)): 移動できない座標です');
    t.end();
});
