/* eslint-env jest */
// Running writes the Japanese again from the blocks (`a = 1, b = 2` becomes 2 lines). The badges,
// the trace table and the light of the line that ran take the lines written again (#4551, #4807).
import { rewrittenJapaneseSource } from '../../../../src/containers/ruby-tab/dncl-run-source';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { runJapanese, stopJapanese } from '../../helpers/run-japanese';

beforeAll(() => loadPrism());
afterEach(stopJapanese);

const PROGRAM = ['a = 1, b = 2', 'c = a + b', '表示する(c)'].join('\n');
const REWRITTEN = ['a = 1', 'b = 2', 'c = a + b', '表示する(c)'].join('\n');

describe('the Japanese written again by a run', () => {
    test('the badges and the rows of the table are on the lines written again', async () => {
        const { badges, table, japanese } = await runJapanese(PROGRAM);
        expect(japanese.trimEnd()).toBe(REWRITTEN);
        expect(badges).toEqual([1, 2, 3, 4].map((line) => ({ line, count: 1 })));
        expect(table.rows.map((row) => row.line).filter(Boolean)).toEqual([1, 2, 3, 4]);
    }, 20000);

    test('stepping lights the lines written again', async () => {
        const { stops } = await runJapanese(PROGRAM, { stepping: true });
        // The run does not wait after its last line.
        expect(stops).toEqual([1, 2, 3]);
    }, 20000);

    // The Ruby of the blocks has `puts` in a work with the console extension, and the map of the
    // Japanese has `console.puts` (#2378).
    test('the badges are shown when the Ruby of the blocks is run, before the Japanese is edited', async () => {
        const program = `${REWRITTEN}\n`;
        const { badges, table, japanese } = await runJapanese(program, { fromBlocks: true });
        expect(japanese).toBe(program);
        expect(badges).toEqual([1, 2, 3, 4].map((line) => ({ line, count: 1 })));
        expect(table.rows.map((row) => row.line).filter(Boolean)).toEqual([1, 2, 3, 4]);
    }, 20000);

    test('the map is of the Ruby that was run, with the Japanese the editor shows', () => {
        const code = dnclToRuby(PROGRAM).ruby;
        // What the blocks give back: other text than the Ruby that was run.
        const regenerated = `${dnclToRuby(REWRITTEN).ruby}\n`;
        const { japanese, sourceMap } = rewrittenJapaneseSource({ regenerated, code, target: null });
        expect(japanese.trimEnd()).toBe(REWRITTEN);
        expect(sourceMap.isOfRuby(code)).toBe(true);
        expect(sourceMap.jaLines).toEqual(japanese.split('\n'));
    });
});
