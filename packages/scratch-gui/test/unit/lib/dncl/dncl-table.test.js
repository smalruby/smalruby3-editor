// The tables (2-dimensional arrays) of the Japanese mode (Issue #3676): `Tokuten[i,j]` becomes the
// table blocks of the console (Issue #3675), and the blocks become the same Japanese again.
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { TABLE_COLUMNS_ERROR_ID } from '../../../../src/lib/dncl/dncl-validator';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { makeConverter, makeSpriteTarget, setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());
beforeEach(() => setupRubyGenerator());

/**
 * Convert Ruby to blocks and generate the Ruby of the blocks.
 * @param {string} ruby - The Ruby.
 * @returns {Promise<{errors: Array<object>, opcodes: Array<string>, generated: string}>} The result.
 */
const convertAndGenerate = async (ruby) => {
    const { target, runtime } = makeSpriteTarget();
    const converter = makeConverter(target, runtime, { version: '2' });
    const ok = await converter.targetCodeToBlocks(target, ruby);
    if (!ok) return { errors: converter.errors, opcodes: [], generated: '' };
    await converter.applyTargetBlocks(target);
    const opcodes = Object.values(target.blocks._blocks).map((block) => block.opcode);
    RubyGenerator.currentTarget = target;
    const generated = RubyGenerator.targetToCode(target, { version: '2' }).trim();
    return { errors: converter.errors, opcodes, generated };
};

const PROGRAM = [
    'Tokuten = [[0, 0, 0]]',
    'Tokuten[0,0] = 80',
    'Tokuten[0,1] = 【整数を入力】',
    'goukei = 0',
    'j を 0 から 要素数(Tokuten[0]) - 1 まで 1 ずつ増やしながら繰り返す:',
    '    goukei = goukei + Tokuten[0,j]',
    '表示する(goukei)',
].join('\n');

const FROM_ONE = [
    '# すべての配列の添字は 1 から始まる。',
    'Tokuten = [[0, 0, 0]]',
    'Tokuten[1,1] = 80',
    'j を 1 から 要素数(Tokuten[1]) まで 1 ずつ増やしながら繰り返す:',
    '    表示する(Tokuten[1,j])',
].join('\n');

// The Ruby of a table of more than 10 columns is `[Array.new(12, 0)]`.
const WIDE = ['Kion = [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]]', 'Kion[0,11] = 8', '表示する(Kion[0,11])'].join('\n');

describe('tables of the Japanese mode', () => {
    test.each([
        ['indexes from 0', PROGRAM],
        ['indexes from 1', FROM_ONE],
        ['more than 10 columns', WIDE],
    ])('comes back the same through the Ruby and the blocks: %s', async (_name, program) => {
        const { ruby, errors } = dnclToRuby(program);
        expect(errors).toEqual([]);
        const { generated, errors: blockErrors } = await convertAndGenerate(ruby);
        expect(blockErrors).toEqual([]);
        expect(rubyToDncl(generated).dncl).toBe(program);
    });

    test('becomes the table blocks', async () => {
        const { opcodes } = await convertAndGenerate(dnclToRuby(PROGRAM).ruby);
        for (const name of ['makeTable', 'setTableItem', 'tableItem', 'tableColumns']) {
            expect(opcodes).toContain(`smalrubyConsole_${name}`);
        }
        expect(opcodes).not.toContain('operator_letter_of');
    });

    test.each([['T[1, 2]'], ['T[1，2]'], ['T［1,2］'], ['T[1][2]']])('reads %s and writes T[1,2]', (written) => {
        const { ruby, errors } = dnclToRuby(`T = [[0, 0, 0]]\nx = ${written}`);
        expect(errors).toEqual([]);
        expect(rubyToDncl(ruby).dncl).toBe('T = [[0, 0, 0]]\nx = T[1,2]');
    });

    test('tells the line of three indexes and of an array that is not a table', () => {
        expect(dnclToRuby('T = [[0, 0]]\nx = T[1,2,0]').errors).toEqual([
            { line: 2, column: 10, message: '添字は 2 つまで（行と列）です。3 つ以上の添字は書けません' },
        ]);
        expect(dnclToRuby('Ten = [1, 2]\nx = Ten[1,2]').errors).toEqual([
            {
                line: 2,
                column: 5,
                message:
                    '「Ten」は表にしていない配列なので、添字は 1 つです。表にするには、先に「Ten = [[0, 0, 0]]」のように書いてください',
            },
        ]);
    });

    // The block "make a table of (n) columns" with a block in it (or more columns than the Japanese
    // writes) has no Japanese: the words are of the table, not of the Ruby (`new`; Issue #4774).
    test.each([['@n'], ['@n + 1'], ['1001']])('tells to write the number of columns: %s', async (columns) => {
        const { opcodes, generated } = await convertAndGenerate(`@n = 3\n@Tokuten = [Array.new(${columns}, 0)]`);
        expect(opcodes).toContain('smalrubyConsole_makeTable');
        expect(rubyToDncl(generated).errors).toEqual([
            {
                line: 2,
                column: 23,
                id: TABLE_COLUMNS_ERROR_ID,
                message: '表の列の数は、変数や計算ではなく、1 から 1000 までの数で書いてください。',
            },
        ]);
    });

    // The words of the error say "1 to 1000": the last of them has its Japanese.
    test('writes a table of 1000 columns', () => {
        const { dncl, errors } = rubyToDncl('@Tokuten = [Array.new(1000, 0)]');
        expect(errors).toEqual([]);
        expect(dncl.match(/0/g)).toHaveLength(1000);
    });
});
