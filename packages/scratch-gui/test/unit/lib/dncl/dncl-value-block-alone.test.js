// Issue #2654: each value block of the palette of the Japanese mode, put alone in the script area.
// The ones that the Japanese cannot write keep the code tab from opening the Japanese tab, and the
// code tab tells them as a block put alone (`findCulprit` → `alone`). The others are written in
// the Japanese and come back as the same block, as they are.
import { findCulprit, INPUT_OPCODES, isValueOpcode } from '../../../../src/lib/dncl/dncl-code-tab-problems';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import SmalrubyConsoleBlocks from '../../../../src/lib/ruby-generator/smalruby-console';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());

// The Ruby of each value block of the palette alone (after `@a = 1` and `@L = [1, 2]`).
const ALONE = {
    operator_add: '@a + 1',
    operator_subtract: '@a - 1',
    operator_multiply: '@a * 2',
    operator_divide: '@a / 2',
    operator_random: 'rand(1..10)',
    operator_gt: '@a > 1',
    operator_lt: '@a < 1',
    operator_equals: '@a == 1',
    operator_and: '@a > 1 && @a < 5',
    operator_or: '@a < 1 || @a > 5',
    operator_not: '!(@a > 1)',
    operator_join: '"x" + "y"',
    operator_letter_of: '"abc"[0]',
    operator_length: '"abc".length',
    operator_contains: '"abc".include?("a")',
    operator_mod: '@a % 2',
    operator_round: '@a.round',
    operator_mathop: '@a.abs',
    smalrubyConsole_input: 'console.gets',
    smalrubyConsole_inputInteger: 'console.gets.to_i',
    data_variable: '@a',
    data_listcontents: '@L',
    data_itemoflist: '@L[0]',
    data_lengthoflist: '@L.length',
    data_listcontainsitem: '@L.include?(1)',
};

// The value blocks that the Japanese cannot write alone: an input is written only as a value to keep
// (`x = 【外部からの入力】`).
const NOT_ALONE = INPUT_OPCODES;

/**
 * Ruby → blocks → Ruby, as the code tab does.
 * @param {string} ruby - The Ruby.
 * @returns {Promise<{ruby: string, target: object}>} The Ruby of the blocks and the target.
 */
const throughBlocks = async (ruby) => {
    const { target, runtime } = makeSpriteTarget();
    setupRubyGenerator();
    SmalrubyConsoleBlocks(RubyGenerator);
    const converter = makeConverter(target, runtime, { version: 2 });
    return { ruby: await rubyToBlocksToRuby(converter, target, ruby), target };
};

describe('a value block of the palette of the Japanese mode put alone (#2654)', () => {
    test.each(Object.entries(ALONE))('%s', async (opcode, alone) => {
        expect(isValueOpcode(opcode)).toBe(true);
        const { ruby, target } = await throughBlocks(`@a = 1\n@L = [1, 2]\n\n${alone}`);
        const lone = Object.values(target.blocks._blocks).find((block) => block.topLevel && block.opcode === opcode);
        expect(lone).toBeDefined();

        const japanese = rubyToDncl(ruby);
        if (NOT_ALONE.includes(opcode)) {
            expect(japanese.errors).not.toEqual([]);
            const getBlock = (id) => target.blocks.getBlock(id);
            expect(findCulprit(getBlock, lone.id)).toMatchObject({ blockId: lone.id, kind: 'alone', opcode });
            return;
        }
        expect(japanese.errors).toEqual([]);
        const back = await throughBlocks(dnclToRuby(japanese.dncl).ruby);
        const opcodes = Object.values(back.target.blocks._blocks)
            .filter((block) => block.topLevel)
            .map((block) => block.opcode);
        expect(opcodes).toContain(opcode);
    });
});
