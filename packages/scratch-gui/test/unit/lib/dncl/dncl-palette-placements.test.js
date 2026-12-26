// Issue #2654: every block of the palette of the Japanese mode, put in the script area as a student
// tries it (alone, with its default values, with empty inputs, an empty C block, a function defined
// and not called, a call of a function not defined). Each one is either written in the Japanese
// (the code tab opens the Japanese tab), or keeps the code tab with a row that tells the block and
// how to fix it (docs/dncl/README.md, "コードタブから日本語タブへ"). No trial gives an error.
import adapter from '@smalruby/scratch-vm/src/engine/adapter';
import { DNCL_ALLOWED_BLOCKS } from '../../../../src/lib/dncl/dncl-block-filter';
import {
    callsWithoutDefinition,
    codeTabProblems,
    failingScriptProblems,
    problemWords,
    scriptLines,
} from '../../../../src/lib/dncl/dncl-code-tab-problems';
import { rubyInScriptOrder } from '../../../../src/lib/dncl/dncl-script-order';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import makeToolboxXML from '../../../../src/lib/make-toolbox-xml';
import { loadPrism } from '../../../../src/lib/prism-parser';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import SmalrubyConsoleBlocks from '../../../../src/lib/ruby-generator/smalruby-console';
import { makeConverter, makeSpriteTarget, setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());

const variable = '<field name="VARIABLE" id="va" variabletype="">a</field>';
const list = '<field name="LIST" id="vl" variabletype="list">L</field>';
const text = (value) => `<shadow type="text"><field name="TEXT">${value}</field></shadow>`;
const num = (value, type = 'math_number') => `<shadow type="${type}"><field name="NUM">${value}</field></shadow>`;
const prototype = `<shadow type="procedures_prototype"><mutation proccode="f %s" argumentids='["arg1"]'
    argumentnames='["x"]' argumentdefaults='[""]' warp="false"></mutation><value name="arg1">
    <shadow type="argument_reporter_string_number"><field name="VALUE">x</field></shadow></value></shadow>`;
const definition = `<block type="procedures_definition"><statement name="custom_block">${prototype}</statement></block>`;
const call = `<block type="procedures_call"><mutation proccode="f %s" argumentids='["arg1"]' warp="false"></mutation>
    <value name="arg1">${text('')}</value></block>`;

/** The blocks of the static categories of the palette of the Japanese mode, as the palette has them. */
const staticPaletteBlocks = () => {
    const xml = makeToolboxXML(
        false,
        false,
        'sprite',
        [],
        'costume1',
        'backdrop1',
        '',
        undefined,
        DNCL_ALLOWED_BLOCKS.join(','),
        true,
        true,
    );
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    return [...doc.querySelectorAll('category > block')].map((block) => {
        // The workspace fills a menu field of the block with its first choice (operator_mathop: abs).
        if (block.getAttribute('type') === 'operator_mathop' && !block.querySelector('field[name="OPERATOR"]')) {
            const field = doc.createElement('field');
            field.setAttribute('name', 'OPERATOR');
            field.textContent = 'abs';
            block.insertBefore(field, block.firstChild);
        }
        return { name: `${block.getAttribute('type')} (palette default)`, xml: [block.outerHTML] };
    });
};

// The blocks of the dynamic categories (variables, lists, my blocks) and of the console, with the
// values of the palette, and the other ways to put them.
const OTHER_PLACEMENTS = [
    { name: 'data_variable alone', xml: [`<block type="data_variable">${variable}</block>`] },
    {
        name: 'data_setvariableto alone',
        xml: [`<block type="data_setvariableto">${variable}<value name="VALUE">${text('0')}</value></block>`],
    },
    {
        name: 'data_changevariableby alone',
        xml: [`<block type="data_changevariableby">${variable}<value name="VALUE">${num('1')}</value></block>`],
    },
    { name: 'data_listcontents alone', xml: [`<block type="data_listcontents">${list}</block>`] },
    {
        name: 'data_addtolist alone',
        xml: [`<block type="data_addtolist">${list}<value name="ITEM">${text('thing')}</value></block>`],
    },
    {
        name: 'data_replaceitemoflist alone',
        xml: [
            `<block type="data_replaceitemoflist">${list}<value name="INDEX">${num('1', 'math_integer')}</value>
            <value name="ITEM">${text('thing')}</value></block>`,
        ],
    },
    {
        name: 'data_itemoflist alone',
        xml: [`<block type="data_itemoflist">${list}<value name="INDEX">${num('1', 'math_integer')}</value></block>`],
    },
    { name: 'data_lengthoflist alone', xml: [`<block type="data_lengthoflist">${list}</block>`] },
    {
        name: 'data_listcontainsitem alone',
        xml: [`<block type="data_listcontainsitem">${list}<value name="ITEM">${text('thing')}</value></block>`],
    },
    { name: 'procedures_definition without a call', xml: [definition] },
    { name: 'procedures_call without a definition', xml: [call] },
    { name: 'procedures_definition and procedures_call', xml: [definition, call] },
    {
        name: 'argument_reporter_string_number alone',
        xml: ['<block type="argument_reporter_string_number"><field name="VALUE">x</field></block>'],
    },
    {
        name: 'smalrubyConsole_print alone',
        xml: [`<block type="smalrubyConsole_print"><value name="TEXT">${text('こんにちは')}</value></block>`],
    },
    {
        name: 'smalrubyConsole_print with an empty input',
        xml: [`<block type="smalrubyConsole_print"><value name="TEXT">${text('')}</value></block>`],
    },
    { name: 'smalrubyConsole_input alone', xml: ['<block type="smalrubyConsole_input"></block>'] },
    { name: 'smalrubyConsole_inputInteger alone', xml: ['<block type="smalrubyConsole_inputInteger"></block>'] },
    {
        name: 'smalrubyConsole_input in smalrubyConsole_print',
        xml: [
            `<block type="smalrubyConsole_print"><value name="TEXT">${text('')}
            <block type="smalrubyConsole_input"></block></value></block>`,
        ],
    },
    {
        name: 'control_repeat with an empty count',
        xml: [`<block type="control_repeat"><value name="TIMES">${num('', 'math_whole_number')}</value></block>`],
    },
    {
        name: 'control_forever with a block in it',
        xml: [
            `<block type="control_forever"><statement name="SUBSTACK"><block type="smalrubyConsole_print">
            <value name="TEXT">${text('a')}</value></block></statement></block>`,
        ],
    },
    {
        name: 'control_forever with another script after it',
        xml: ['<block type="control_forever"/>', '<block type="control_if"/>'],
    },
    {
        name: 'control_if with a block in it',
        xml: [
            `<block type="control_if"><statement name="SUBSTACK"><block type="smalrubyConsole_print">
            <value name="TEXT">${text('a')}</value></block></statement></block>`,
        ],
    },
    {
        name: 'data_setvariableto with an empty value',
        xml: [`<block type="data_setvariableto">${variable}<value name="VALUE">${text('')}</value></block>`],
    },
    {
        name: 'data_itemoflist with an empty index',
        xml: [`<block type="data_itemoflist">${list}<value name="INDEX">${num('', 'math_integer')}</value></block>`],
    },
    {
        name: 'data_variable alone after it is set',
        xml: [
            `<block type="data_setvariableto">${variable}<value name="VALUE">${text('0')}</value></block>`,
            `<block type="data_variable">${variable}</block>`,
        ],
    },
    {
        name: 'smalrubyConsole_input in data_setvariableto',
        xml: [
            `<block type="data_setvariableto">${variable}<value name="VALUE">${text('0')}
            <block type="smalrubyConsole_input"></block></value></block>`,
        ],
    },
];

/**
 * Put the blocks of the XML in a sprite with the variable `a` and the list `L`.
 * @param {Array<string>} xmls - The scripts.
 * @returns {object} The target and its runtime.
 */
const spriteWith = (xmls) => {
    const { target, runtime } = makeSpriteTarget();
    target.createVariable('va', 'a', '');
    target.createVariable('vl', 'L', 'list');
    xmls.forEach((xml, index) => {
        const blocks = adapter({ xml: { outerHTML: xml.replace(/>\s+</g, '><') } });
        blocks.forEach((block) => {
            if (block.topLevel) {
                block.x = 0;
                block.y = index * 100;
            }
            target.blocks.createBlock(block);
        });
    });
    return { target, runtime };
};

/**
 * What the code tab does going to the Japanese tab (ruby-tab.jsx `enterJapaneseTab` and
 * `switchLanguage`): it writes the Japanese, or finds the blocks to tell.
 * @param {Array<string>} xmls - The scripts.
 * @returns {Promise<object>} `{japanese: true, dncl}` or `{japanese: false, problems}`.
 */
const tryJapanese = async (xmls) => {
    const { target, runtime } = spriteWith(xmls);
    setupRubyGenerator();
    SmalrubyConsoleBlocks(RubyGenerator);
    const calls = callsWithoutDefinition(target);
    if (calls.length > 0) return { japanese: false, problems: calls };
    const toBlocks = async (ruby) => {
        const converter = makeConverter(target, runtime, { version: 2 });
        return converter.targetCodeToBlocks(target, ruby);
    };
    const check = async (ruby) => {
        const japanese = rubyToDncl(ruby, target);
        if (japanese.errors.length > 0) return japanese.errors[0];
        const back = dnclToRuby(japanese.dncl);
        if (back.errors && back.errors.length > 0) return back.errors[0];
        return (await toBlocks(back.ruby)) ? null : { text: 'no blocks' };
    };
    const blocksRuby = RubyGenerator.targetToCode(target, { version: 2 });
    const ruby = rubyInScriptOrder(target, blocksRuby, 2, blocksRuby);
    if (!(await check(ruby))) return { japanese: true, ruby, dncl: rubyToDncl(ruby, target).dncl };
    const japanese = rubyToDncl(ruby, target);
    const lines = japanese.errors.length > 0 ? scriptLines(target, 2, ruby) : null;
    let problems = lines
        ? codeTabProblems({ ...lines, errors: japanese.errors, getBlock: (id) => target.blocks.getBlock(id) })
        : [];
    if (problems.length === 0) problems = await failingScriptProblems({ target, version: 2, check });
    return { japanese: false, ruby, problems };
};

// The placements that the Japanese cannot write: the block the code tab tells, and the words.
// The others are written in the Japanese.
const NOT_JAPANESE = {
    'data_variable alone': { kind: 'alone', opcode: 'data_variable', what: 'aloneVariable' },
    'procedures_call without a definition': {
        kind: 'callWithoutDefinition',
        opcode: 'procedures_call',
        what: 'callWithoutDefinition',
    },
    'argument_reporter_string_number alone': {
        kind: 'alone',
        opcode: 'argument_reporter_string_number',
        what: 'argumentOutside',
    },
    'smalrubyConsole_input alone': { kind: 'alone', opcode: 'smalrubyConsole_input', what: 'alone' },
    'smalrubyConsole_inputInteger alone': { kind: 'alone', opcode: 'smalrubyConsole_inputInteger', what: 'alone' },
    'smalrubyConsole_input in smalrubyConsole_print': {
        kind: 'inputNotKept',
        opcode: 'smalrubyConsole_input',
        what: 'inputNotKept',
    },
};

const PLACEMENTS = [...staticPaletteBlocks(), ...OTHER_PLACEMENTS];

describe('every block of the palette of the Japanese mode, as a student tries it (#2654)', () => {
    test('has all the blocks of the palette', () => {
        const names = PLACEMENTS.map((p) => p.name.split(' ')[0]);
        [
            'control_repeat',
            'control_forever',
            'control_if',
            'operator_add',
            'operator_mathop',
            'data_variable',
            'procedures_call',
        ].forEach((opcode) => expect(names).toContain(opcode));
    });

    test.each(PLACEMENTS.map((p) => [p.name, p]))('%s', async (name, placement) => {
        const result = await tryJapanese(placement.xml);
        const expected = NOT_JAPANESE[name];
        if (!expected) {
            expect(result.problems).toBeUndefined();
            expect(result.japanese).toBe(true);
            return;
        }
        expect(result.japanese).toBe(false);
        expect(result.problems).toHaveLength(1);
        const [problem] = result.problems;
        expect({ kind: problem.kind, opcode: problem.opcode, what: problemWords(problem).what }).toEqual(expected);
        // The code tab tells the block that is there, by its name, with how to fix it
        expect(problem.blockId).toEqual(expect.any(String));
        expect(problemWords(problem).how).toEqual(expect.any(String));
    });
});
