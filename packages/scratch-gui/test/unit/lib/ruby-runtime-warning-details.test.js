// The values at the time of a runtime warning of the Ruby tab and the methods it was called from
// (Issue #2919).
import { takeSnapshot } from '@smalruby/scratch-vm/src/smalruby/runtime-checks/snapshot';
import { runtimeWarningDetails } from '../../../src/lib/ruby-runtime-warning-details';
import RubyToBlocksConverter from '../../../src/lib/ruby-to-blocks-converter';

const CODE = [
    'def accuracy(hits, shots)',
    '  say(hits * 100 / shots)',
    'end',
    '',
    'when_flag_clicked do',
    '  @shots = 0',
    '  accuracy(1, @shots)',
    'end',
].join('\n');

const convert = async (code) => {
    const converter = new RubyToBlocksConverter(null, { version: '2' });
    const result = await converter.targetCodeToBlocks(null, code);
    expect(converter.errors).toEqual([]);
    expect(result).toBe(true);
    return converter;
};

const idOf = (converter, opcode) =>
    Object.keys(converter.blocks).find((id) => converter.blocks[id].opcode === opcode);

const sprite = {
    id: 'cat',
    isStage: false,
    comments: {},
    variables: {
        shotsId: { id: 'shotsId', name: 'shots', type: '' },
        listId: { id: 'listId', name: 'enemies', type: 'list' },
    },
};
const stage = {
    id: 'stage',
    isStage: true,
    comments: {},
    variables: { scoreId: { id: 'scoreId', name: 'score', type: '' } },
};

describe('runtimeWarningDetails', () => {
    test('gives the callers, the innermost first, with the code and the line', async () => {
        const converter = await convert(CODE);
        const snapshot = {
            values: [],
            calls: [
                {
                    blockId: idOf(converter, 'procedures_call'),
                    proccode: 'accuracy %s %s',
                    definitionId: idOf(converter, 'procedures_definition'),
                },
            ],
            topBlockId: idOf(converter, 'event_whenflagclicked'),
        };
        const details = runtimeWarningDetails(snapshot, {
            lineOf: (id) => converter.getLineForBlockId(id),
            runLines: CODE.split('\n'),
            targets: { target: sprite, stage },
        });
        expect(details.callers).toEqual([
            { code: 'def accuracy(hits, shots)', line: 1 },
            { code: 'accuracy(1, @shots)', line: 7 },
            { code: 'when_flag_clicked do', line: 5 },
        ]);
    });

    test('gives the values with their names as the Ruby tab writes them', () => {
        const snapshot = {
            values: [
                { kind: 'argument', name: 'hitCount', value: '5', truncated: false },
                { kind: 'variable', id: 'shotsId', name: 'shots', value: '0', truncated: false },
                { kind: 'variable', id: 'scoreId', name: 'score', value: 'abc', truncated: false },
                { kind: 'variable', id: 'textId', name: 'text', value: 'x'.repeat(40), truncated: true },
                {
                    kind: 'list',
                    id: 'listId',
                    name: 'enemies',
                    items: ['1', 'a', ''],
                    length: 3,
                    truncated: false,
                },
            ],
            calls: [],
            topBlockId: null,
        };
        const details = runtimeWarningDetails(snapshot, {
            lineOf: () => null,
            runLines: [],
            targets: { target: sprite, stage },
        });
        expect(details.values).toEqual([
            { name: 'hit_count', value: '5', length: null },
            { name: '@shots', value: '0', length: null },
            { name: '$score', value: '"abc"', length: null },
            { name: '@text', value: `"${'x'.repeat(40)}"…`, length: null },
            { name: '@enemies', value: '[1, "a", ""]', length: 3 },
        ]);
        expect(details.callers).toEqual([]);
    });

    // The stage has no `think` / `say`, so the program is not run here (the sprites: symbol-values.test.js).
    test('names the value a method of the stage returned with the method (Issue #4919)', async () => {
        const { blocks, _context } = await convert('def bar\n  return 0\nend\n$a = 10 / bar');
        const { id, name } = Object.values(_context.variables).find((v) => v.name === '_return_bar_');
        const owner = {
            id: 'stage',
            isStage: true,
            comments: _context.comments,
            variables: { [id]: { id, name, type: '' } },
            blocks: { _blocks: blocks, getBlock: (blockId) => blocks[blockId] },
        };
        const details = runtimeWarningDetails(
            { values: [{ kind: 'variable', id, name, value: '0', truncated: false }], calls: [], topBlockId: null },
            { lineOf: () => null, runLines: [], targets: { target: owner, stage: owner } },
        );
        expect(details.values).toEqual([{ name: 'bar', value: '0', length: null }]);
    });

    test('shows the first items of a long list', () => {
        const snapshot = {
            values: [
                {
                    kind: 'list',
                    id: 'listId',
                    name: 'enemies',
                    items: ['1', '2'],
                    length: 15,
                    truncated: false,
                },
            ],
            calls: [],
            topBlockId: null,
        };
        const details = runtimeWarningDetails(snapshot, {
            lineOf: () => null,
            runLines: [],
            targets: { target: sprite, stage },
        });
        expect(details.values).toEqual([{ name: '@enemies', value: '[1, 2, …]', length: 15 }]);
    });

    test('gives null when there is nothing to show', () => {
        const empty = { values: [], calls: [], topBlockId: null };
        const options = { lineOf: () => null, runLines: [], targets: { target: sprite, stage } };
        expect(runtimeWarningDetails(empty, options)).toBeNull();
        expect(runtimeWarningDetails(null, options)).toBeNull();
    });

    test('puts the calls the VM left out between the kept ones and the script', () => {
        const runLines = [
            'def count_down(n)',
            '  count_down(n - 1)',
            'end',
            'when_flag_clicked do',
            '  count_down(20)',
            'end',
        ];
        const lines = { top: 4, def: 1, inner: 2 };
        const snapshot = {
            values: [],
            calls: [
                { blockId: 'inner', proccode: 'count_down %s', definitionId: 'def' },
                { blockId: 'inner', proccode: 'count_down %s', definitionId: 'def' },
            ],
            callsOmitted: 9,
            topBlockId: 'top',
        };
        const details = runtimeWarningDetails(snapshot, {
            lineOf: (id) => lines[id] || null,
            runLines,
            targets: { target: sprite, stage },
        });
        expect(details.callers).toEqual([
            { code: 'def count_down(n)', line: 1 },
            { code: 'count_down(n - 1)', line: 2 },
            { code: 'def count_down(n)', line: 1 },
            { code: 'count_down(n - 1)', line: 2 },
            { omitted: 9 },
            { code: 'when_flag_clicked do', line: 4 },
        ]);
    });

    test('leaves out a caller without a line, and a line told twice in a row', () => {
        const runLines = ['when_flag_clicked do', '  foo', 'end'];
        const lines = { top: 1, call: 2, def: null };
        const snapshot = {
            values: [],
            calls: [
                { blockId: 'call', proccode: 'foo', definitionId: 'def' },
                { blockId: 'call', proccode: 'foo', definitionId: 'def' },
            ],
            topBlockId: 'top',
        };
        const details = runtimeWarningDetails(snapshot, {
            lineOf: (id) => lines[id] || null,
            runLines,
            targets: { target: sprite, stage },
        });
        expect(details.callers).toEqual([
            { code: 'foo', line: 2 },
            { code: 'when_flag_clicked do', line: 1 },
        ]);
    });
});

// A hash is kept in two lists of blocks (`_hash_h_keys_` / `_hash_h_values_`): the student wrote neither.
describe('runtimeWarningDetails of a hash (Issue #4702)', () => {
    const KEYS = { id: 'k', name: '_hash_h_keys_' };
    const VALUES = { id: 'v', name: '_hash_h_values_' };
    const list = ({ id, name }, items, more = {}) => ({
        kind: 'list',
        id,
        name,
        items,
        length: items.length,
        truncated: false,
        ...more,
    });
    const ownerOf = (lists, { made = lists[0].id, ...more } = {}) => ({
        id: 'cat',
        isStage: false,
        comments: {},
        variables: Object.fromEntries(lists.map(({ id, name }) => [id, { id, name, type: 'list' }])),
        blocks: { _blocks: { clear: { opcode: 'data_deletealloflist', fields: { LIST: { id: made } } } } },
        ...more,
    });
    const valuesOf = (values, targets = { target: ownerOf([KEYS, VALUES]), stage }) => {
        const details = runtimeWarningDetails(
            { values, calls: [], topBlockId: 'top' },
            { lineOf: () => 1, runLines: ['when_flag_clicked do'], targets },
        );
        return details.values;
    };

    test('shows the two lists as one hash, with the name and the keys the student wrote', () => {
        // The block reads the values list first, then the keys list in its index.
        expect(valuesOf([list(VALUES, ['1', 'two']), list(KEYS, [':a', ':b'])])).toEqual([
            { name: '@h', value: '{a: 1, b: "two"}', length: 2 },
        ]);
    });

    test('writes a string key, a symbol key in quotes and a key with `?` as Ruby does', () => {
        expect(valuesOf([list(VALUES, ['1', '2', '3', '4']), list(KEYS, ['a', ':b c', ':ok?', '1'])])).toEqual([
            { name: '@h', value: '{"a" => 1, "b c": 2, ok?: 3, "1" => 4}', length: 4 },
        ]);
    });

    test('shows an empty hash', () => {
        expect(valuesOf([list(VALUES, []), list(KEYS, [])])).toEqual([{ name: '@h', value: '{}', length: 0 }]);
    });

    test('shows the first keys of a hash with many keys, and a text cut by the VM', () => {
        const values = [
            list(VALUES, ['1', 'x'], { length: 15, truncated: true }),
            list(KEYS, [':a', ':b'], { length: 15 }),
        ];
        expect(valuesOf(values)).toEqual([{ name: '@h', value: '{a: 1, b: "x", …}…', length: 15 }]);
    });

    test('names a hash of the stage `$h` and a local one `h`', () => {
        const stageOwner = ownerOf([KEYS, VALUES], { id: 'stage', isStage: true });
        const values = [list(VALUES, ['1']), list(KEYS, [':a'])];
        expect(valuesOf(values, { target: sprite, stage: stageOwner })).toEqual([
            { name: '$h', value: '{a: 1}', length: 1 },
        ]);

        const keys = { id: 'lk', name: '__hash_h_keys__1_' };
        const localValues = { id: 'lv', name: '__hash_h_values__1_' };
        const target = ownerOf([keys, localValues]);
        expect(valuesOf([list(localValues, ['1']), list(keys, [':a'])], { target, stage })).toEqual([
            { name: 'h', value: '{a: 1}', length: 1 },
        ]);
    });

    test('keeps the order of the values and does not mix two hashes', () => {
        const gKeys = { id: 'gk', name: '_hash_g_keys_' };
        const gValues = { id: 'gv', name: '_hash_g_values_' };
        const target = ownerOf([KEYS, VALUES, gKeys, gValues]);
        target.blocks._blocks.clearG = { opcode: 'data_deletealloflist', fields: { LIST: { id: 'gk' } } };
        const values = [
            { kind: 'argument', name: 'count', value: '0', truncated: false },
            list(gValues, ['9']),
            list(gKeys, [':z']),
            list(VALUES, ['1']),
            list(KEYS, [':a']),
        ];
        expect(valuesOf(values, { target, stage })).toEqual([
            { name: 'count', value: '0', length: null },
            { name: '@g', value: '{z: 9}', length: 1 },
            { name: '@h', value: '{a: 1}', length: 1 },
        ]);
    });

    test('shows the keys as `@h.keys` when the block read only the keys (`@h.length`)', () => {
        expect(valuesOf([list(KEYS, [':a', 'b', ':c d'], { length: 12 })])).toEqual([
            { name: '@h.keys', value: '[:a, "b", :"c d", …]', length: 12 },
        ]);
        expect(valuesOf([list(VALUES, ['1', 'two'])])).toEqual([
            { name: '@h.values', value: '[1, "two"]', length: 2 },
        ]);
    });

    test('leaves out a variable that is never made a hash (`@h = 5` then `@h[:x]`): it is not `{}`', () => {
        const target = ownerOf([KEYS, VALUES], { made: 'other' });
        expect(valuesOf([list(VALUES, []), list(KEYS, [])], { target, stage })).toEqual([]);
    });

    test('keeps the name of a list the student named like one of a hash', () => {
        expect(valuesOf([list(KEYS, ['1'])], { target: ownerOf([KEYS]), stage })).toEqual([
            { name: '@_hash_h_keys_', value: '[1]', length: 1 },
        ]);
    });

    // The names of the lists come from the conversion and the order of the values from the VM.
    test.each([
        ['@h', '@h = {a: 1, "b" => "two"}\nsay(@h[:x])'],
        ['$h', '$h = {a: 1, "b" => "two"}\nsay($h[:x])'],
        ['h', 'h = {a: 1, "b" => "two"}\nsay(h[:x])'],
        ['h', 'def tell(n)\n  h = {a: 1, "b" => "two"}\n  say(h[:x])\nend'],
    ])('shows `%s` of a converted program as one hash: %j', async (name, code) => {
        const { blocks, _context } = await convert(code);
        const variables = {};
        for (const { id, name: listName } of Object.values(_context.lists)) {
            const items = /_keys_/.test(listName) ? [':a', 'b'] : ['1', 'two'];
            variables[id] = { id, name: listName, type: 'list', value: items };
        }
        const isStage = name.startsWith('$');
        const owner = {
            isStage,
            comments: {},
            variables,
            blocks: { _blocks: blocks, getBlock: (id) => blocks[id] },
            lookupVariableById: (id) => variables[id],
        };
        const blockId = Object.keys(blocks).find((id) => blocks[id].opcode === 'data_itemoflist');
        const { values } = takeSnapshot({ blockId, target: owner, thread: null });
        expect(valuesOf(values, isStage ? { target: sprite, stage: owner } : { target: owner, stage })).toEqual([
            { name, value: '{a: 1, "b" => "two"}', length: 2 },
        ]);
    });
});
