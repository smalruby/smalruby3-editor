// Issue #2654: going from the code tab to the Japanese tab, the blocks that the Japanese cannot
// write keep the student in the code tab, which tells which block it is and how to fix it.
import {
    codeTabProblems,
    findCulprit,
    isValueOpcode,
    problemWords,
    remainingProblems,
    scriptIndexOfLine,
    scriptLines,
} from '../../../../src/lib/dncl/dncl-code-tab-problems';
import { rubyInScriptOrder } from '../../../../src/lib/dncl/dncl-script-order';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import SmalrubyConsoleBlocks from '../../../../src/lib/ruby-generator/smalruby-console';
import { makeConverter, makeSpriteTarget, setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());

/**
 * A getBlock over plain block objects.
 * @param {Array<object>} blocks - The blocks.
 * @returns {function(string): ?object} The block of an id.
 */
const getterOf = (blocks) => {
    const byId = {};
    blocks.forEach((block) => {
        byId[block.id] = { inputs: {}, next: null, parent: null, shadow: false, ...block };
    });
    return (id) => byId[id] || null;
};

describe('findCulprit', () => {
    test('a value block alone is the block itself', () => {
        const getBlock = getterOf([{ id: 'in', opcode: 'smalrubyConsole_input', topLevel: true }]);
        expect(findCulprit(getBlock, 'in')).toEqual({
            blockId: 'in',
            kind: 'alone',
            opcode: 'smalrubyConsole_input',
        });
    });

    test('an input that is not kept in a variable is the input block', () => {
        const getBlock = getterOf([
            { id: 'p', opcode: 'smalrubyConsole_print', inputs: { TEXT: { block: 'in', shadow: 's' } } },
            { id: 's', opcode: 'text', shadow: true, parent: 'p' },
            { id: 'in', opcode: 'smalrubyConsole_input', parent: 'p' },
        ]);
        expect(findCulprit(getBlock, 'p')).toEqual({
            blockId: 'in',
            kind: 'inputNotKept',
            opcode: 'smalrubyConsole_input',
        });
    });

    test('an input kept in a variable or in an element of a list is not the reason', () => {
        const getBlock = getterOf([
            { id: 'set', opcode: 'data_setvariableto', inputs: { VALUE: { block: 'in' } }, next: 'rep' },
            { id: 'in', opcode: 'smalrubyConsole_inputInteger', parent: 'set' },
            { id: 'rep', opcode: 'data_replaceitemoflist', inputs: { ITEM: { block: 'in2' } }, next: 'mv' },
            { id: 'in2', opcode: 'smalrubyConsole_input', parent: 'rep' },
            { id: 'mv', opcode: 'motion_movesteps' },
        ]);
        expect(findCulprit(getBlock, 'set')).toEqual({
            blockId: 'mv',
            kind: 'notJapanese',
            opcode: 'motion_movesteps',
        });
    });

    test('a block made in another tab is found in the inputs and the stacks', () => {
        const getBlock = getterOf([
            { id: 'if', opcode: 'control_if', inputs: { SUBSTACK: { block: 'say' } } },
            { id: 'say', opcode: 'looks_say', parent: 'if' },
        ]);
        expect(findCulprit(getBlock, 'if')).toEqual({ blockId: 'say', kind: 'notJapanese', opcode: 'looks_say' });
    });

    test('nothing found: the first block of the script', () => {
        const getBlock = getterOf([{ id: 'set', opcode: 'data_setvariableto' }]);
        expect(findCulprit(getBlock, 'set')).toEqual({ blockId: 'set', kind: 'other', opcode: 'data_setvariableto' });
    });
});

describe('scriptIndexOfLine', () => {
    test('finds the script of a line', () => {
        expect(scriptIndexOfLine([2, 3, 6], 1)).toBe(0);
        expect(scriptIndexOfLine([2, 3, 6], 3)).toBe(1);
        expect(scriptIndexOfLine([2, 3, 6], 4)).toBe(2);
        expect(scriptIndexOfLine([2, 3, 6], 7)).toBe(-1);
        expect(scriptIndexOfLine([2, 3, 6], 0)).toBe(-1);
    });
});

describe('codeTabProblems', () => {
    const getBlock = getterOf([
        { id: 'set', opcode: 'data_setvariableto' },
        { id: 'in', opcode: 'smalrubyConsole_input' },
        { id: 'in2', opcode: 'smalrubyConsole_inputInteger' },
    ]);

    test('one block for each script with errors, in the order of the scripts', () => {
        const errors = [
            { line: 3, id: 'unsupportedCommand', name: 'console' },
            { line: 3, id: 'unsupportedCommand', name: 'gets' },
            { line: 2, id: 'unsupportedCommand', name: 'console' },
        ];
        const problems = codeTabProblems({ scripts: ['set', 'in', 'in2'], lineEnds: [1, 2, 3], errors, getBlock });
        expect(problems.map((p) => [p.blockId, p.kind])).toEqual([
            ['in', 'alone'],
            ['in2', 'alone'],
        ]);
        expect(problems[0].error).toBe(errors[2]);
    });

    test('no block for errors off the scripts', () => {
        expect(codeTabProblems({ scripts: ['set'], lineEnds: [1], errors: [{ line: 5 }], getBlock })).toEqual([]);
    });
});

describe('problemWords', () => {
    test('a lone input tells to keep it in a variable', () => {
        expect(problemWords({ kind: 'alone', opcode: 'smalrubyConsole_input' })).toEqual({
            what: 'alone',
            how: 'keepInput',
            name: 'input',
        });
        expect(problemWords({ kind: 'alone', opcode: 'smalrubyConsole_inputInteger' }).name).toBe('inputInteger');
    });

    test('another lone value tells to use the value', () => {
        expect(problemWords({ kind: 'alone', opcode: 'operator_add' })).toEqual({
            what: 'aloneValue',
            how: 'useValue',
            name: null,
        });
    });

    test('an input in an expression tells to keep it first', () => {
        expect(problemWords({ kind: 'inputNotKept', opcode: 'smalrubyConsole_input' })).toEqual({
            what: 'inputNotKept',
            how: 'keepInput',
            name: 'input',
        });
    });

    test('the other reasons are told by the error of the Japanese', () => {
        expect(problemWords({ kind: 'notJapanese', opcode: 'motion_movesteps' })).toEqual({
            what: null,
            how: null,
            name: null,
        });
    });
});

describe('remainingProblems', () => {
    const problems = [
        { blockId: 'a', targetId: 't1' },
        { blockId: 'b', targetId: 't1' },
    ];

    test('keeps the same array when nothing is gone', () => {
        expect(remainingProblems(problems, 't1', () => true)).toBe(problems);
    });

    test('drops a deleted block', () => {
        expect(remainingProblems(problems, 't1', (id) => id === 'b')).toEqual([problems[1]]);
    });

    test('drops all of them for another sprite', () => {
        expect(remainingProblems(problems, 't2', () => true)).toEqual([]);
    });
});

describe('isValueOpcode', () => {
    test('the value blocks of the palette', () => {
        expect(isValueOpcode('operator_add')).toBe(true);
        expect(isValueOpcode('smalrubyConsole_input')).toBe(true);
        expect(isValueOpcode('data_variable')).toBe(true);
        expect(isValueOpcode('smalrubyConsole_print')).toBe(false);
        expect(isValueOpcode('data_setvariableto')).toBe(false);
    });
});

describe('scriptLines and the errors of the blocks (with the generator)', () => {
    /**
     * A sprite with the blocks of a Ruby.
     * @param {string} ruby - The Ruby.
     * @returns {Promise<object>} The target.
     */
    const spriteOf = async (ruby) => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        SmalrubyConsoleBlocks(RubyGenerator);
        const converter = makeConverter(target, runtime, { version: 2 });
        await converter.targetCodeToBlocks(target, ruby);
        await converter.applyTargetBlocks(target);
        return target;
    };

    test('finds the lone input among the scripts, as the code tab gives them', async () => {
        const target = await spriteOf('@a = 1\nconsole.puts(@a)\n\nconsole.gets\n\n@b = 2\n');
        const blocksRuby = RubyGenerator.targetToCode(target, { version: 2 });
        const ruby = rubyInScriptOrder(target, blocksRuby, 2, blocksRuby);
        const lines = scriptLines(target, 2, ruby);
        expect(lines).not.toBeNull();
        expect(lines.lineEnds[lines.lineEnds.length - 1]).toBe(ruby.replace(/\n$/, '').split('\n').length);

        const { errors } = rubyToDncl(ruby);
        const problems = codeTabProblems({
            ...lines,
            errors,
            getBlock: (id) => target.blocks.getBlock(id),
        });
        expect(problems).toHaveLength(1);
        expect(problems[0].kind).toBe('alone');
        expect(target.blocks.getBlock(problems[0].blockId).opcode).toBe('smalrubyConsole_input');
    });

    test('is null for a Ruby that is not the one of the blocks', async () => {
        const target = await spriteOf('@a = 1\n');
        expect(scriptLines(target, 2, '@a = 2\n')).toBeNull();
    });
});
