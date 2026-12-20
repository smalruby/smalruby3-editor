import {
    executionTraceLines,
    runCountsByLine,
    traceRowsWithLines,
} from '../../../../src/lib/dncl/dncl-execution-trace';
import { DnclSourceMap } from '../../../../src/lib/dncl/dncl-source-map';

// Japanese          Ruby
// (1) goukei ← 0    1: @goukei = 0
// (2) a ← 1, b ← 2  2: @a = 1
//                   3: @b = 2
// (3) 3 回繰り返す:  4: 3.times do
// (4) ｜goukei ← 1  5:   @goukei = 1
//                   6: end
const ja = ['goukei ← 0', 'a ← 1, b ← 2', '3 回繰り返す:', '｜goukei ← 1'].join('\n');
const ruby = ['@goukei = 0', '@a = 1', '@b = 2', '3.times do', '  @goukei = 1', 'end'].join('\n');
const sourceMap = new DnclSourceMap([1, 2, 2, 3, 4, 3], 4, { ja, ruby });

const RUBY_LINES = { set: 1, setA: 2, setB: 3, repeat: 4, change: 5 };
const PARENTS = { reporter: 'change', shadow: 'reporter' };
const blocks = { getBlock: (id) => (id in PARENTS ? { id, parent: PARENTS[id] } : { id, parent: null }) };
const rubyLineOfBlock = (id) => RUBY_LINES[id] || null;

const record = (blockId, extra = {}) => ({ blockId, branch: null, loop: false, changes: [], ...extra });

describe('executionTraceLines', () => {
    const lines = executionTraceLines({ rubyLineOfBlock, sourceMap, blocks });

    test('gives the Ruby line and the Japanese line of a block', () => {
        expect(lines.rubyLineOf('setB')).toBe(3);
        expect(lines.jaLineOf('setB')).toBe(2);
        expect(lines.jaLineOf('change')).toBe(4);
    });

    test('a block without a line of its own takes the line of the block around it', () => {
        expect(lines.rubyLineOf('shadow')).toBe(5);
        expect(lines.jaLineOf('shadow')).toBe(4);
    });

    test('an unknown block, or no source map, has no line', () => {
        expect(lines.rubyLineOf('nothing')).toBeNull();
        expect(lines.jaLineOf('nothing')).toBeNull();
        const noMap = executionTraceLines({ rubyLineOfBlock, sourceMap: null, blocks });
        expect(noMap.rubyLineOf('set')).toBe(1);
        expect(noMap.jaLineOf('set')).toBeNull();
    });
});

describe('traceRowsWithLines', () => {
    test('adds the Ruby line and the Japanese line to each record, keeping it', () => {
        const lines = executionTraceLines({ rubyLineOfBlock, sourceMap, blocks });
        const records = [record('set', { step: 0 }), record('repeat', { step: 1, branch: 1, loop: true })];
        expect(traceRowsWithLines(records, lines)).toEqual([
            { ...records[0], rubyLine: 1, jaLine: 1 },
            { ...records[1], rubyLine: 4, jaLine: 3 },
        ]);
        expect(records[0]).not.toHaveProperty('jaLine');
    });
});

describe('runCountsByLine', () => {
    const lines = executionTraceLines({ rubyLineOfBlock, sourceMap, blocks });

    test('a line run with several blocks counts the times the line ran', () => {
        const counts = new Map([
            ['set', 1],
            ['setA', 1],
            ['setB', 1],
            ['repeat', 3],
            ['change', 3],
        ]);
        expect(runCountsByLine(counts, lines.jaLineOf)).toEqual(
            new Map([
                [1, 1],
                [2, 1],
                [3, 3],
                [4, 3],
            ]),
        );
    });

    test('a block without a line is left out', () => {
        expect(runCountsByLine(new Map([['nothing', 2]]), lines.jaLineOf)).toEqual(new Map());
    });

    test('takes the counts as a plain object too', () => {
        expect(runCountsByLine({ change: 2 }, lines.jaLineOf)).toEqual(new Map([[4, 2]]));
    });
});
