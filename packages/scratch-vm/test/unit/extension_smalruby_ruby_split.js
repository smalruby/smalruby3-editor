const test = require('tap').test;

const { executeStringMethod, executeArrayMethod } = require('../../src/extensions/smalruby_ruby/method-executors');

// `"8:9".split(":")` gives the items joined with a space (the form the array methods read), and keeps the
// items on the thread, so `[n]` of it takes the n-th item even when an item has a space (issue #4461).
const makeUtil = (receiverOpcode) => {
    const blocks = {
        method: { id: 'method', inputs: { RECEIVER: { block: 'receiver' } } },
        receiver: { id: 'receiver', opcode: receiverOpcode },
    };
    return {
        thread: { peekStack: () => 'method' },
        target: { blocks: { getBlock: (id) => blocks[id] } },
    };
};
const setReturnValue = (util, value) => {
    util.thread._smalrubyReturnValue = value;
};

test('split gives the items joined with a space', (t) => {
    const util = makeUtil('text');
    executeStringMethod({ METHOD: 'split', RECEIVER: '10:3', ARG1: ':' }, util, setReturnValue);
    t.equal(util.thread._smalrubyReturnValue, '10 3');
    t.end();
});

test('[] of what split gives takes the item, not the letter', (t) => {
    const util = makeUtil('smalrubyRuby_returnValue');
    executeStringMethod({ METHOD: 'split', RECEIVER: '10:3', ARG1: ':' }, util, setReturnValue);
    const rv = util.thread._smalrubyReturnValue;
    executeArrayMethod({ METHOD: '[]', RECEIVER: rv, ARG1: 0 }, util, setReturnValue);
    t.equal(util.thread._smalrubyReturnValue, '10');
    executeStringMethod({ METHOD: 'split', RECEIVER: '10:3', ARG1: ':' }, util, setReturnValue);
    executeArrayMethod({ METHOD: '[]', RECEIVER: util.thread._smalrubyReturnValue, ARG1: -1 }, util, setReturnValue);
    t.equal(util.thread._smalrubyReturnValue, '3');
    t.end();
});

test('an item with a space stays one item', (t) => {
    const util = makeUtil('smalrubyRuby_returnValue');
    executeStringMethod({ METHOD: 'split', RECEIVER: 'a b,c', ARG1: ',' }, util, setReturnValue);
    executeArrayMethod({ METHOD: '[]', RECEIVER: util.thread._smalrubyReturnValue, ARG1: 0 }, util, setReturnValue);
    t.equal(util.thread._smalrubyReturnValue, 'a b');
    t.end();
});

test('[] out of the items is empty', (t) => {
    const util = makeUtil('smalrubyRuby_returnValue');
    executeStringMethod({ METHOD: 'split', RECEIVER: '8:9', ARG1: ':' }, util, setReturnValue);
    executeArrayMethod({ METHOD: '[]', RECEIVER: util.thread._smalrubyReturnValue, ARG1: 5 }, util, setReturnValue);
    t.equal(util.thread._smalrubyReturnValue, '');
    t.end();
});

// Ruby の split に合わせる: 後ろの空の項目は捨てる・区切りが " " なら空白の並びで分けて前後の空白を無視する
const itemsOf = (receiver, separator) => {
    const util = makeUtil('smalrubyRuby_returnValue');
    executeStringMethod({ METHOD: 'split', RECEIVER: receiver, ARG1: separator }, util, setReturnValue);
    return util.thread._smalrubyReturnItems.items;
};

test('split drops the empty items at the end, as Ruby does', (t) => {
    t.same(itemsOf('a:b::', ':'), ['a', 'b']);
    t.same(itemsOf('a::b', ':'), ['a', '', 'b']);
    t.same(itemsOf(':a', ':'), ['', 'a']);
    t.same(itemsOf(':::', ':'), []);
    t.end();
});

test('split with " " splits at the runs of white space and skips them at both ends, as Ruby does', (t) => {
    t.same(itemsOf('  a  b c ', ' '), ['a', 'b', 'c']);
    t.same(itemsOf('   ', ' '), []);
    t.end();
});

// 「リスト [a] を戻り値にする」: すぐ前のメソッドが返した項目で、リストの中身をまるごと入れかえる (#5039)
const SmalrubyRubyBlocks = require('../../src/extensions/smalruby_ruby/index');
const { executeHashMethod } = require('../../src/extensions/smalruby_ruby/method-executors');

const makeListUtil = (receiverOpcode, listValue = ['old']) => {
    const util = makeUtil(receiverOpcode);
    const list = { type: 'list', value: listValue, _monitorUpToDate: true };
    util.target.lookupVariableByNameAndType = (name, type) => (name === 'a' && type === 'list' ? list : null);
    return { util, list };
};
const extension = () => new SmalrubyRubyBlocks({ getEditingTarget: () => null });
const setList = (util, name = 'a') => extension().setListToReturnValue({ LIST_NAME: name }, util);

test('setListToReturnValue replaces the whole list with the items of split', (t) => {
    const { util, list } = makeListUtil('text');
    executeStringMethod({ METHOD: 'split', RECEIVER: '10:a b', ARG1: ':' }, util, setReturnValue);
    setList(util);
    t.same(list.value, ['10', 'a b']);
    t.equal(list._monitorUpToDate, false);
    // もう一度動かしても、前の中身は残らない
    executeStringMethod({ METHOD: 'split', RECEIVER: '7', ARG1: ':' }, util, setReturnValue);
    setList(util);
    t.same(list.value, ['7']);
    executeStringMethod({ METHOD: 'split', RECEIVER: '', ARG1: ':' }, util, setReturnValue);
    setList(util);
    t.same(list.value, []);
    t.end();
});

test('the list does not share its items with the return value', (t) => {
    const { util, list } = makeListUtil('text');
    executeStringMethod({ METHOD: 'split', RECEIVER: '1:2', ARG1: ':' }, util, setReturnValue);
    setList(util);
    list.value.push('3');
    t.same(util.thread._smalrubyReturnArray.items, ['1', '2']);
    t.end();
});

test('setListToReturnValue takes the items of sort, reverse, lines, keys and values', (t) => {
    const items = (execute, args, opcode = 'smalrubyRuby_returnValue') => {
        const { util, list } = makeListUtil(opcode);
        // 前の split の項目が、受け手（戻り値）になる
        executeStringMethod({ METHOD: 'split', RECEIVER: 'b c:a b', ARG1: ':' }, util, setReturnValue);
        execute({ RECEIVER: util.thread._smalrubyReturnValue, ...args }, util, setReturnValue);
        setList(util);
        return list.value;
    };
    t.same(items(executeArrayMethod, { METHOD: 'sort' }), ['a b', 'b c']);
    t.same(items(executeArrayMethod, { METHOD: 'reverse' }), ['a b', 'b c']);
    t.same(items(executeStringMethod, { METHOD: 'lines', RECEIVER: 'x\ny z' }), ['x\n', 'y z']);
    t.same(items(executeHashMethod, { METHOD: 'keys' }), ['b c', 'a b']);
    t.same(items(executeHashMethod, { METHOD: 'values' }), ['b c', 'a b']);
    t.end();
});

// もうある作品のブロックの値は変えない: 分けた項目をそのまま読むのは、`split` のすぐあとのメソッドだけ (#5039)
test('the value of a method after sort, reverse or lines is as before', (t) => {
    const valueOf = (...steps) => {
        const { util } = makeListUtil('smalrubyRuby_returnValue');
        steps.forEach(([execute, METHOD, args]) =>
            execute({ METHOD, RECEIVER: util.thread._smalrubyReturnValue, ...args }, util, setReturnValue),
        );
        return util.thread._smalrubyReturnValue;
    };
    const split = (RECEIVER) => [executeStringMethod, 'split', { RECEIVER, ARG1: ':' }];
    t.equal(valueOf(split('10:03'), [executeArrayMethod, 'sort'], [executeArrayMethod, 'first']), '3');
    t.equal(valueOf(split('b c:a b'), [executeArrayMethod, 'reverse'], [executeArrayMethod, 'first']), 'a');
    t.equal(valueOf([executeStringMethod, 'lines', { RECEIVER: 'x y\nz' }], [executeArrayMethod, 'last']), 'z\n');
    t.equal(valueOf([executeHashMethod, 'keys', { RECEIVER: 'a b' }], [executeArrayMethod, 'first']), 'a');
    // リストに入れるときは、メソッドを続けても項目のまま
    const { util, list } = makeListUtil('smalrubyRuby_returnValue');
    executeStringMethod({ METHOD: 'split', RECEIVER: 'b c:a b', ARG1: ':' }, util, setReturnValue);
    ['sort', 'reverse'].forEach((METHOD) =>
        executeArrayMethod({ METHOD, RECEIVER: util.thread._smalrubyReturnValue }, util, setReturnValue),
    );
    setList(util);
    t.same(list.value, ['b c', 'a b']);
    t.end();
});

test('sort keeps the items as they are written, in the order of the numbers', (t) => {
    const { util, list } = makeListUtil('text');
    executeArrayMethod({ METHOD: 'sort', RECEIVER: '10 03 9' }, util, setReturnValue);
    t.equal(util.thread._smalrubyReturnValue, '3 9 10');
    setList(util);
    t.same(list.value, ['03', '9', '10']);
    t.end();
});

test('a return value that is not an array is one item, and the items of an earlier method are not taken', (t) => {
    const { util, list } = makeListUtil('text');
    executeStringMethod({ METHOD: 'split', RECEIVER: 'a:b', ARG1: ':' }, util, setReturnValue);
    // split の値と同じ文字列でも、いまの戻り値は 1 つの文字列
    executeStringMethod({ METHOD: 'downcase', RECEIVER: 'A B' }, util, setReturnValue);
    setList(util);
    t.same(list.value, ['a b']);
    // 空の文字も 1 つの項目（Ruby の `["".upcase]`・#5339）
    executeStringMethod({ METHOD: 'upcase', RECEIVER: '' }, util, setReturnValue);
    setList(util);
    t.same(list.value, ['']);
    t.end();
});

test('setListToReturnValue with no return value empties the list, and no such list changes nothing', (t) => {
    const { util, list } = makeListUtil('text');
    setList(util, 'nothing');
    setList(util, ' ');
    t.same(list.value, ['old']);
    setList(util);
    t.same(list.value, []);
    t.end();
});

test('the block of the list is the last one of the palette, and the other blocks keep their places', (t) => {
    const { blocks, menus } = extension().getInfo();
    t.same(
        blocks.map((b) => b.opcode),
        [
            'stringMethod',
            'arrayMethod',
            'hashMethod',
            'arrayMethodWithBlock',
            'hashMethodWithBlock',
            'numberMethodWithBlock',
            'blockParam',
            'returnValue',
            'returnValueTruthy',
            'setListToReturnValue',
        ],
    );
    const block = blocks[blocks.length - 1];
    t.equal(block.text, 'set list [LIST_NAME] to return value');
    t.equal(menus[block.arguments.LIST_NAME.menu].items, 'getListNamesMenuItems');
    t.end();
});
