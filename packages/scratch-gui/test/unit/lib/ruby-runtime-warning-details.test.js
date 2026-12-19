// The values at the time of a runtime warning of the Ruby tab and the methods it was called from
// (Issue #2919).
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
