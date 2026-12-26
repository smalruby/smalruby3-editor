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
const setReturnValue = (util, value, items = null) => {
    util.thread._smalrubyReturnValue = value;
    util.thread._smalrubyReturnItems = items;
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
    return util.thread._smalrubyReturnItems;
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
