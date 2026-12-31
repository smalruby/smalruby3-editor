// Issue #2629: the palette of the code tab in the Japanese mode has only the blocks the
// Japanese can write (docs/dncl/policy.md, "誤りの出ない作り"). Each block of the palette is
// put alone, written in the Japanese and turned back: no error, and the same Ruby comes back.
// The list of the blocks is the table of docs/dncl/README.md ("関連ブロック").
import SmalrubyConsoleExtension from '@smalruby/scratch-vm/src/extensions/smalruby_console/index.js';
import { DNCL_ALLOWED_BLOCKS, isDnclAllowedBlock } from '../../../../src/lib/dncl/dncl-block-filter';
import { DNCL_MATHOP_OPERATORS } from '../../../../src/lib/dncl/dncl-mathop-menu';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import {
    LIST_OPCODES,
    PROCEDURE_OPCODES,
    VARIABLE_OPCODES,
    filterDynamicCategoryXmlList,
} from '../../../../src/lib/lesson-dynamic-categories';
import makeToolboxXML from '../../../../src/lib/make-toolbox-xml';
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

// The Ruby each block of the palette writes (Ruby v2, variables and lists of the sprite).
// `@L = [1, 2]` before a list block makes `@L` a list.
const PALETTE = {
    control_repeat: '3.times do\n  @a += 1\nend',
    control_forever: 'loop do\n  @a += 1\nend',
    control_repeat_until: 'until @a > 1\n  @a += 1\nend',
    control_if: 'if @a > 1\n  @a = 0\nend',
    control_if_else: 'if @a > 1\n  @a = 0\nelse\n  @a = 1\nend',
    operator_add: '@a = @a + 1',
    operator_subtract: '@a = @a - 1',
    operator_multiply: '@a = @a * 2',
    operator_divide: '@a = @a / 2',
    operator_random: '@a = rand(1..10)',
    operator_gt: '@a = @a > 1',
    operator_lt: '@a = @a < 1',
    operator_equals: '@a = @a == 1',
    operator_and: '@a = @a > 1 && @a < 5',
    operator_or: '@a = @a < 1 || @a > 5',
    operator_not: '@a = !(@a > 1)',
    operator_join: '@a = "x" + "y"',
    operator_letter_of: '@a = "abc"[0]',
    operator_length: '@a = "abc".length',
    operator_contains: '@a = "abc".include?("a")',
    operator_mod: '@a = @a % 2',
    operator_round: '@a = @a.round',
    // The default of the menu is "abs". The other choices that the Japanese has are below.
    operator_mathop: '@a = @a.abs',
    smalrubyConsole_print: 'console.puts(@a)',
    smalrubyConsole_input: '@a = console.gets',
    smalrubyConsole_inputInteger: '@a = console.gets.to_i',
    // The table blocks (#3675): the Japanese writes the array of arrays as it is (`L[0][1]`).
    smalrubyConsole_makeTable: '@L = [[0, 0, 0]]',
    smalrubyConsole_tableItem: '@L = [[0, 0, 0]]\n@a = @L[1][2]',
    smalrubyConsole_setTableItem: '@L = [[0, 0, 0]]\n@L[1][2] = 5',
    smalrubyConsole_tableColumns: '@L = [[0, 0, 0]]\n@a = @L[0].length',
    // The chart blocks name the list (a menu of the list names) (#3694).
    smalrubyConsole_histogram: '@L = [1, 2]\nconsole.histogram(@L, 1)',
    smalrubyConsole_chart: '@L = [1, 2]\nconsole.line_chart(@L)',
    data_variable: 'console.puts(@a)',
    data_setvariableto: '@a = 1',
    data_changevariableby: '@a += 1',
    data_listcontents: '@L = [1, 2]\n@a = @L',
    data_addtolist: '@L = [1, 2]\n@L.push(3)',
    data_replaceitemoflist: '@L = [1, 2]\n@L[0] = 3',
    data_itemoflist: '@L = [1, 2]\n@a = @L[0]',
    data_lengthoflist: '@L = [1, 2]\n@a = @L.length',
    data_listcontainsitem: '@L = [1, 2]\n@a = @L.include?(1)',
    procedures_definition: 'def f(x)\n  console.puts(x)\nend',
    procedures_call: 'def f(x)\n  console.puts(x)\nend\nf(1)',
};

// The blocks that the Japanese writes in its own words and that come back as other blocks:
// `3.times` is `i を 1 から 3 まで 1 ずつ増やしながら繰り返す` (docs/dncl/README.md), which is
// the counting variable and "repeat until". The Japanese stays the same through the blocks.
const BACK_AS_OTHER_BLOCKS = ['control_repeat'];

// Every choice of the menu of operator_mathop, with the Ruby it writes. In the Japanese mode the
// menu has only the choices the Japanese writes (DNCL_MATHOP_OPERATORS, #2640).
const MATHOP_CHOICES = {
    abs: '@a = @a.abs',
    floor: '@a = @a.floor',
    ceiling: '@a = @a.ceil',
    sqrt: '@a = Math.sqrt(@a)',
    sin: '@a = Math.sin(@a)',
    cos: '@a = Math.cos(@a)',
    tan: '@a = Math.tan(@a)',
    asin: '@a = Math.asin(@a)',
    acos: '@a = Math.acos(@a)',
    atan: '@a = Math.atan(@a)',
    ln: '@a = Math.log(@a)',
    log: '@a = Math.log10(@a)',
    'e ^': '@a = Math::E ** @a',
    '10 ^': '@a = 10 ** @a',
};

// The blocks not in the palette, with the Ruby they write: the Japanese has no words for them.
const NOT_IN_PALETTE = {
    data_showvariable: 'show_variable("@a")',
    data_hidevariable: 'hide_variable("@a")',
    data_showlist: 'show_list("@L")',
    data_hidelist: 'hide_list("@L")',
    data_deleteoflist: '@L = [1, 2]\n@L.delete_at(0)',
    data_deletealloflist: '@L = [1, 2]\n@L.clear',
    data_insertatlist: '@L = [1, 2]\n@L.insert(0, 3)',
    data_itemnumoflist: '@L = [1, 2]\n@a = @L.index(1)',
};

/** The blocks of the static categories of the toolbox in the Japanese mode. */
const staticPaletteOpcodes = () => {
    const xml = makeToolboxXML(
        false,
        false,
        'sprite',
        [{ id: 'smalrubyConsole', xml: '<category id="smalrubyConsole"></category>' }],
        'costume1',
        'backdrop1',
        '',
        undefined,
        DNCL_ALLOWED_BLOCKS.join(','),
        true,
        true,
    );
    return [...xml.matchAll(/<block [^>]*type="([^"]+)"/g)].map((m) => m[1]);
};

/** The blocks of the Variables / My Blocks flyouts in the Japanese mode (blocks.jsx). */
const dynamicPaletteOpcodes = () => {
    const element = (type) => ({ tagName: 'block', getAttribute: (name) => (name === 'type' ? type : null) });
    const flyout = [...VARIABLE_OPCODES, ...LIST_OPCODES, ...PROCEDURE_OPCODES]
        .filter((opcode) => opcode !== 'procedures_prototype')
        .map(element);
    return filterDynamicCategoryXmlList(flyout, DNCL_ALLOWED_BLOCKS).map((e) => e.getAttribute('type'));
};

// The console category is shown whole in the Japanese mode (make-toolbox-xml), so its blocks are
// the ones of the extension: a new console block has to be added to the table too. The separators
// of the blocks ('---') are not blocks.
const CONSOLE_OPCODES = new SmalrubyConsoleExtension()
    .getInfo()
    .blocks.filter((block) => typeof block === 'object')
    .map((block) => `smalrubyConsole_${block.opcode}`);

/**
 * Ruby → blocks → Ruby, as the code tab does.
 * @param {string} ruby - The Ruby.
 * @returns {Promise<{ruby: string, opcodes: Array<string>}>} The Ruby of the blocks and their opcodes.
 */
const throughBlocks = async (ruby) => {
    const { target, runtime } = makeSpriteTarget();
    setupRubyGenerator();
    SmalrubyConsoleBlocks(RubyGenerator);
    const converter = makeConverter(target, runtime, { version: 2 });
    const back = await rubyToBlocksToRuby(converter, target, ruby);
    return { ruby: back, opcodes: Object.values(target.blocks._blocks).map((block) => block.opcode) };
};

describe('the palette of the Japanese mode (#2629)', () => {
    test('has the blocks of the table, and no other', () => {
        const palette = [...staticPaletteOpcodes(), ...dynamicPaletteOpcodes(), ...CONSOLE_OPCODES];
        expect([...new Set(palette)].sort()).toEqual(Object.keys(PALETTE).sort());
    });

    test('the control blocks keep the order of the palette (#4982)', () => {
        expect(staticPaletteOpcodes().filter((opcode) => opcode.startsWith('control_'))).toEqual([
            'control_repeat',
            'control_forever',
            'control_if',
            'control_if_else',
            'control_repeat_until',
        ]);
    });

    test('has none of the blocks the Japanese cannot write', () => {
        const dynamic = dynamicPaletteOpcodes();
        Object.keys(NOT_IN_PALETTE).forEach((opcode) => {
            expect(isDnclAllowedBlock(opcode)).toBe(false);
            expect(dynamic).not.toContain(opcode);
        });
    });

    test.each(Object.entries(PALETTE))('%s is written in the Japanese and comes back', async (opcode, ruby) => {
        const blocks = await throughBlocks(ruby);
        expect(blocks.opcodes).toContain(opcode);
        const japanese = rubyToDncl(blocks.ruby);
        expect(japanese.errors).toEqual([]);
        const back = await throughBlocks(dnclToRuby(japanese.dncl).ruby);
        if (!BACK_AS_OTHER_BLOCKS.includes(opcode)) expect(back.opcodes).toContain(opcode);
        expect(rubyToDncl(back.ruby)).toEqual(japanese);
    });

    test.each(Object.entries(MATHOP_CHOICES))(
        'the menu of operator_mathop in the Japanese mode has %s only if the Japanese writes it',
        async (operator, ruby) => {
            const blocks = await throughBlocks(ruby);
            expect(blocks.opcodes).toContain('operator_mathop');
            const written = rubyToDncl(blocks.ruby).errors.length === 0;
            expect(written).toBe(DNCL_MATHOP_OPERATORS.includes(operator));
        },
    );

    test.each(Object.entries(NOT_IN_PALETTE))('%s is not written in the Japanese', async (opcode, ruby) => {
        const blocks = await throughBlocks(ruby);
        expect(blocks.opcodes).toContain(opcode);
        expect(rubyToDncl(blocks.ruby).errors).not.toEqual([]);
    });
});
