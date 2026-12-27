const { test } = require('tap');
const Blocks = require('../../src/engine/blocks');
const Runtime = require('../../src/engine/runtime');

const text = { type: 'string', defaultValue: 'hello' };
const menu = (value) => ({ type: 'string', menu: 'names', defaultValue: value });

/**
 * The value of a change event of the mutation of a block whose arguments depend on its method.
 * @param {object} args - The arguments of the chosen method.
 * @param {object} [info] - More of the blockInfo.
 * @returns {string} The mutation.
 */
const mutation = (args, info = { argumentsByMethod: {} }) => {
    const blockInfo = JSON.stringify({ arguments: args, ...info });
    return `<mutation blockinfo="${blockInfo.replace(/"/g, '&quot;')}"></mutation>`;
};

const shadow = (id, value) => ({
    id,
    opcode: 'text',
    inputs: {},
    fields: { TEXT: { name: 'TEXT', value } },
    next: null,
    parent: 'method',
    shadow: true,
    topLevel: false,
});

const makeBlocks = () => {
    const blocks = new Blocks(new Runtime());
    blocks.createBlock({
        id: 'method',
        opcode: 'smalrubyRuby_stringMethod',
        inputs: {
            RECEIVER: { name: 'RECEIVER', block: 'receiver', shadow: 'receiver' },
            // What the move event of the shadow leaves when its input goes away
            ARG1: { name: 'ARG1', block: null, shadow: 'arg1' },
        },
        fields: { METHOD: { name: 'METHOD', value: 'split' } },
        next: null,
        parent: null,
        shadow: false,
        topLevel: true,
    });
    blocks.createBlock(shadow('receiver', 'hello'));
    blocks.createBlock(shadow('arg1', ':'));
    return blocks;
};

const change = (blocks, value) => blocks.changeBlock({ id: 'method', element: 'mutation', value });

test('an input that the chosen method does not have goes away with its shadow', (t) => {
    const blocks = makeBlocks();
    change(blocks, mutation({ RECEIVER: text, METHOD: menu('reverse') }));

    const block = blocks.getBlock('method');
    t.same(Object.keys(block.inputs), ['RECEIVER']);
    t.equal(block.fields.METHOD.value, 'reverse');
    t.equal(typeof blocks.getBlock('arg1'), 'undefined');
    t.ok(blocks.getBlock('receiver'));
    t.end();
});

test('an argument changes between an input and a field', (t) => {
    const blocks = makeBlocks();
    change(blocks, mutation({ RECEIVER: menu('r'), METHOD: menu('reverse!') }));
    let block = blocks.getBlock('method');
    t.same(Object.keys(block.inputs), []);
    t.equal(block.fields.RECEIVER.value, 'r');
    t.equal(typeof blocks.getBlock('receiver'), 'undefined');

    change(blocks, mutation({ RECEIVER: text, METHOD: menu('upcase') }));
    block = blocks.getBlock('method');
    t.same(Object.keys(block.fields), ['METHOD']);
    t.end();
});

test('a shadow that another one took the place of is deleted', (t) => {
    const blocks = makeBlocks();
    blocks.createBlock({
        ...shadow('number', ''),
        opcode: 'math_number',
        fields: { NUM: { name: 'NUM', value: '3' } },
    });
    blocks.getBlock('method').inputs.ARG1 = { name: 'ARG1', block: 'number', shadow: 'number' };
    change(blocks, mutation({ RECEIVER: text, METHOD: menu('*'), ARG1: { type: 'number', defaultValue: 3 } }));

    t.ok(blocks.getBlock('number'));
    t.ok(blocks.getBlock('receiver'));
    t.equal(typeof blocks.getBlock('arg1'), 'undefined');
    t.end();
});

test('a block that is still in the input is not deleted', (t) => {
    const blocks = makeBlocks();
    blocks.createBlock({ ...shadow('real', ''), opcode: 'operator_length', shadow: false });
    blocks.getBlock('method').inputs.ARG1.block = 'real';
    change(blocks, mutation({ RECEIVER: text, METHOD: menu('reverse') }));

    t.ok(blocks.getBlock('real'));
    t.end();
});

test('the mutation of any other block leaves its inputs and fields', (t) => {
    const blocks = makeBlocks();
    change(blocks, mutation({}, {}));
    change(blocks, '<mutation proccode="a" argumentids="[]"></mutation>');

    const block = blocks.getBlock('method');
    t.same(Object.keys(block.inputs), ['RECEIVER', 'ARG1']);
    t.equal(block.fields.METHOD.value, 'split');
    t.end();
});
