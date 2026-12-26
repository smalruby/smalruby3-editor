const test = require('tap').test;

const SmalrubyRubyBlocks = require('../../src/extensions/smalruby_ruby/index');

/**
 * Run method blocks one after another, each with the return value of the one before as its receiver
 * (`@h.keys.sort.first`). The first one reads a list, as the blocks of `@h.keys` do.
 * @param {Array} items - The items of the list.
 * @param {Array<object>} calls - `{block, METHOD, ARG1}` of each call.
 * @returns {{value: *, params: Array}} The last return value, and the block parameters of `each`.
 */
const runChain = (items, calls) => {
    const extension = new SmalrubyRubyBlocks({});
    const list = { id: 'list', name: '_hash_h_keys_', value: items };
    const params = [];
    const thread = {};
    const target = {
        blocks: {
            getBlock: (id) =>
                ({
                    first: { inputs: { RECEIVER: { block: 'contents' } } },
                    next: { inputs: { RECEIVER: { block: 'returnValue' } } },
                    contents: { opcode: 'data_listcontents', fields: { LIST: { id: list.id, value: list.name } } },
                    returnValue: { opcode: 'smalrubyRuby_returnValue', fields: {} },
                })[id],
        },
        lookupVariableById: (id) => (id === list.id ? list : null),
        lookupVariableByNameAndType: () => null,
        lookupOrCreateList: () => list,
    };
    calls.forEach(({ block, ...args }, i) => {
        const util = {
            thread,
            target,
            stackFrame: {},
            startBranch: () => params.push(thread._smalrubyBlockParams._1),
        };
        thread.peekStack = () => (i === 0 ? 'first' : 'next');
        // As data_listcontents does: no separator when every item is one letter
        const contents = items.join(items.every((item) => String(item).length === 1) ? '' : ' ');
        const RECEIVER = i === 0 ? contents : extension.returnValue({}, util);
        const times = block === 'arrayMethodWithBlock' ? items.length + 1 : 1;
        for (let n = 0; n < times; n++) extension[block]({ RECEIVER, ...args }, util);
    });
    return { value: extension.returnValue({}, { thread }), params };
};

const KEYS = { block: 'hashMethod', METHOD: 'keys' };
const array = (METHOD, ARG1) => ({ block: 'arrayMethod', METHOD, ARG1 });

test('the items of keys / values are kept when every one is one letter', (t) => {
    t.equal(runChain(['b', 'a'], [KEYS, array('first')]).value, 'b');
    t.equal(runChain(['b', 'a'], [KEYS, array('last')]).value, 'a');
    t.equal(runChain(['b', 'a'], [KEYS, array('join', ',')]).value, 'b,a');
    t.equal(runChain(['b', 'a'], [KEYS, array('sort')]).value, 'a b');
    t.equal(runChain(['b', 'a'], [KEYS, array('reverse')]).value, 'a b');
    t.equal(runChain(['b', 'a'], [KEYS, array('reverse'), array('first')]).value, 'a');
    t.equal(runChain([1, 2, 3], [{ block: 'hashMethod', METHOD: 'values' }, array('max')]).value, '3');
    t.end();
});

test('an item with a space is one item', (t) => {
    t.equal(runChain(['p q', 'r'], [KEYS, array('first')]).value, 'p q');
    t.end();
});

test('the items of split are kept when one has a space', (t) => {
    const split = { block: 'stringMethod', METHOD: 'split', ARG1: ',' };
    t.equal(runChain(['a b,c'], [split, array('[]', 0)]).value, 'a b');
    t.equal(runChain(['a b,c'], [split, array('last')]).value, 'c');
    t.end();
});

test('each of keys goes through the items', (t) => {
    const { params } = runChain(['b', 'a'], [KEYS, { block: 'arrayMethodWithBlock', METHOD: 'each' }]);
    t.same(params, ['b', 'a']);
    t.end();
});

test('the value of keys itself does not change', (t) => {
    t.equal(runChain(['b', 'a'], [KEYS]).value, 'ba');
    t.equal(runChain(['ab', 'c'], [KEYS]).value, 'ab c');
    t.end();
});

test('the items are not used for the return value of a later method', (t) => {
    const upcase = { block: 'stringMethod', METHOD: 'upcase' };
    t.equal(runChain(['b', 'a'], [KEYS, upcase, array('first')]).value, 'BA');
    t.end();
});
