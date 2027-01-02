// === Smalruby: This file is Smalruby-specific (return value blocks put on the blocks screen, issue #5314) ===
/**
 * The "return value" blocks are put on the blocks screen by themselves, or away from the method block. The
 * Ruby had `_rv_`, a name of the generator, and could not be converted back. The blocks here are made by
 * hand, as the converter always puts the method block just before the block that reads its value.
 */
import RubyGenerator from '../../../../src/lib/ruby-generator';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

/**
 * Put a script on the target: each statement is `{opcode, fields, inputs, substack}`. An input is a block, or
 * `[block, shadow]` with the block under it.
 */
const putScript = (target, statements) => {
    let count = 0;
    const put = (spec, parent, more = {}) => {
        count += 1;
        const id = `block${count}`;
        const block = {
            id,
            opcode: spec.opcode,
            fields: {},
            inputs: {},
            next: null,
            parent,
            topLevel: parent === null,
            shadow: false,
            x: 0,
            y: 0,
            ...more,
        };
        Object.entries(spec.fields || {}).forEach(([name, value]) => {
            block.fields[name] = typeof value === 'object' ? { name, ...value } : { name, value };
        });
        target.blocks._blocks[id] = block;
        Object.entries(spec.inputs || {}).forEach(([name, input]) => {
            const [value, shadow] = Array.isArray(input) ? input : [input, null];
            const shadowId = shadow ? put(shadow, id, { shadow: true }) : null;
            block.inputs[name] = { name, block: value ? put(value, id) : shadowId, shadow: shadowId };
        });
        if (spec.substack) {
            block.inputs.SUBSTACK = { name: 'SUBSTACK', block: putAll(spec.substack, id), shadow: null };
        }
        return id;
    };
    const putAll = (specs, parent) => {
        const ids = [];
        specs.forEach((spec) => {
            const previous = ids[ids.length - 1];
            const id = put(spec, previous || parent);
            if (previous) target.blocks._blocks[previous].next = id;
            ids.push(id);
        });
        return ids[0];
    };
    target.blocks._scripts.push(putAll(statements, null));
};

const text = (value) => ({ opcode: 'text', fields: { TEXT: value } });
const number = (value) => ({ opcode: 'math_number', fields: { NUM: value } });
const RETURN_VALUE = { opcode: 'smalrubyRuby_returnValue' };
const TRUTHY = { opcode: 'smalrubyRuby_returnValueTruthy' };
const method = (name, receiver = text('ab'), more = {}) => ({
    opcode: 'smalrubyRuby_stringMethod',
    fields: { METHOD: name },
    inputs: { RECEIVER: receiver, ...more },
});
const setList = (name) => ({ opcode: 'smalrubyRuby_setListToReturnValue', fields: { LIST_NAME: name } });
const say = (value) => ({ opcode: 'looks_say', inputs: { MESSAGE: [value, text('Hello!')] } });
const move = (value) => ({ opcode: 'motion_movesteps', inputs: { STEPS: [value, number('10')] } });
const repeat = (value, substack) => ({
    opcode: 'control_repeat',
    inputs: { TIMES: [value, { opcode: 'math_whole_number', fields: { NUM: '10' } }] },
    substack,
});
const ifTrue = (condition, substack) => ({ opcode: 'control_if', inputs: { CONDITION: condition }, substack });
const setX = (value) => ({
    opcode: 'data_setvariableto',
    fields: { VARIABLE: { value: 'x', id: 'x' } },
    inputs: { VALUE: [value, text('0')] },
});
const moveOne = move(null);
const playNote = (note) => ({
    opcode: 'music_playNoteForBeats',
    inputs: { NOTE: [note, { opcode: 'note', fields: { NOTE: '60' } }], BEATS: [null, number('1')] },
});
const touchingColor = (color) => ({
    opcode: 'sensing_touchingcolor',
    inputs: { COLOR: [color, { opcode: 'colour_picker', fields: { COLOUR: '#ff0000' } }] },
});

const generate = (statements, version) => {
    const { target, stage, runtime } = makeSpriteTarget();
    setupRubyGenerator();
    target.createVariable('a', 'a', 'list');
    target.createVariable('x', 'x', '');
    stage.createVariable('g', 'g', 'list');
    putScript(target, statements);
    RubyGenerator.currentTarget = target;
    return { target, runtime, ruby: RubyGenerator.targetToCode(target, { version }).trim() };
};

/**
 * The Ruby is converted without an error, and gives the same Ruby. The blank lines are not compared: the
 * converter ends a script at a line of only `"ab".reverse` at the top level.
 */
const expectConvertsBack = async (ruby, version) => {
    const { target, runtime } = makeSpriteTarget();
    setupRubyGenerator();
    const converter = makeConverter(target, runtime, { version });
    const again = await rubyToBlocksToRuby(converter, target, ruby);
    expect(again.replace(/\n+/g, '\n')).toBe(ruby);
    expect(converter.errors).toEqual([]);
};

describe.each(['1', '2'])('return value blocks without a method block just before them (Ruby v%s)', (version) => {
    const emptyList = version === '1' ? 'list("@a").clear' : '@a = []';
    const emptyGlobalList = version === '1' ? 'list("$g").clear' : '$g = []';
    test.each([
        ['set list, with no list chosen', [setList(' ')], ''],
        ['set list', [setList('a')], emptyList],
        ['set list for all sprites', [setList('g')], emptyGlobalList],
        ['return value alone', [RETURN_VALUE], ''],
        ['return value truthy? alone', [TRUTHY], ''],
        ['return value in a text', [say(RETURN_VALUE)], 'say("")'],
        // Scratch reads an empty text as 0 where a number goes, and `move("")` is an error
        ['return value in a number', [move(RETURN_VALUE)], 'move(0)'],
        ['return value in the times', [repeat(RETURN_VALUE, [moveOne])], '0.times do\n  move(10)\nend'],
        // An empty text is not a note or a color in Ruby. Scratch reads it as 0 and as black.
        [
            'return value in a note',
            [playNote(RETURN_VALUE)],
            `${version === '1' ? '' : 'music.'}play_note(note: 0, beats: 1)`,
        ],
        [
            'return value in a color',
            [ifTrue(touchingColor(RETURN_VALUE), [moveOne])],
            'if touching_color?("#000000")\n  move(10)\nend',
        ],
        ['return value truthy? in an if', [ifTrue(TRUTHY, [moveOne])], 'if false\n  move(10)\nend'],
        ['return value as the receiver of a method', [method('reverse', RETURN_VALUE)], '"".reverse'],
        ['a method after it', [say(RETURN_VALUE), method('reverse')], 'say("")\n"ab".reverse'],
        // Away from the method block: the value is still what the method returned
        [
            'a block between',
            [method('reverse'), moveOne, say(RETURN_VALUE)],
            '"ab".reverse\nmove(10)\nsay("ab".reverse)',
        ],
        ['read by two blocks', [method('reverse'), say(RETURN_VALUE), say(RETURN_VALUE)], twice('"ab".reverse')],
        [
            'read by two blocks after a chain',
            [method('reverse'), method('upcase', RETURN_VALUE), say(RETURN_VALUE), say(RETURN_VALUE)],
            twice('"ab".reverse.upcase'),
        ],
        [
            'read after it is saved in a variable',
            [method('reverse'), setX(RETURN_VALUE), say(RETURN_VALUE)],
            '@x = "ab".reverse\nsay("ab".reverse)',
        ],
        [
            'inside a C block after the method',
            [method('empty?'), moveOne, ifTrue(TRUTHY, [say(RETURN_VALUE)])],
            '"ab".empty?\nmove(10)\nif "ab".empty?\n  say("ab".empty?)\nend',
        ],
        // Calling `reverse!` again would reverse it again. Its value is the variable itself.
        [
            'after a method that changes the variable',
            [
                { opcode: 'smalrubyRuby_stringMethod', fields: { METHOD: 'reverse!', RECEIVER: 'x' } },
                moveOne,
                say(RETURN_VALUE),
            ],
            '@x.reverse!\nmove(10)\nsay(@x)',
        ],
        // As before
        ['set list with no list chosen, after a method', [method('reverse'), setList(' ')], '"ab".reverse'],
        ['just after a method', [method('reverse'), say(RETURN_VALUE)], 'say("ab".reverse)'],
        ['truthy? just after a method', [method('empty?'), ifTrue(TRUTHY, [moveOne])], ifEmpty()],
    ])('%s', async (_name, statements, expected) => {
        const { ruby } = generate(statements, version);
        expect(ruby).toBe(expected);
        await expectConvertsBack(ruby, version);
    });

    // A line of `false` for the block became "0 < 0" on the blocks screen (issue #5337)
    test.each([
        ['return value', RETURN_VALUE],
        ['return value truthy?', TRUTHY],
    ])('%s alone adds no line and no block to the program next to it', async (_name, alone) => {
        const program = `${version === '1' ? 'self.when(:flag_clicked)' : 'when_flag_clicked'} do\n  move(10)\nend`;
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const convert = (code) => rubyToBlocksToRuby(makeConverter(target, runtime, { version }), target, code);
        const opcodes = () =>
            Object.values(target.blocks._blocks)
                .map((block) => block.opcode)
                .sort();
        const before = await convert(program);
        const blocksBefore = opcodes();
        putScript(target, [alone]);
        RubyGenerator.currentTarget = target;
        const ruby = RubyGenerator.targetToCode(target, { version }).trim();
        expect(ruby).toBe(before);
        await convert(ruby);
        expect(opcodes()).toEqual(blocksBefore);
    });

    test('a line of only a method call comes back as written', async () => {
        await expectConvertsBack('"ab".reverse', version);
        await expectConvertsBack('"ab".reverse\nsay("a")', version);
    });

    // The line of the method is moved into the line after it, and is not left: only an assignment is left
    test.each([
        ['the receiver', 'say("a = b".reverse)'],
        ['an argument', 'say("ab".gsub("a = b", "c"))'],
        ['the receiver of `*`', '@a = "x = " * 3'],
        ['an argument of split', '@a = "x = 1".split(" = ")[0]'],
    ])('a text with ` = ` in %s of a method comes back as written', async (_name, code) => {
        await expectConvertsBack(code, version);
    });

    test('a text that looks like the numbered name of the generator is kept', async () => {
        await expectConvertsBack('say("_rv_1_".reverse)', version);
        await expectConvertsBack('say("ab".reverse)\nsay("_rv_1_")', version);
    });

    test('a text of the program that looks like the name of the generator is kept', async () => {
        const { ruby } = generate([say(text('_rv_')), say(RETURN_VALUE)], version);
        expect(ruby).toBe('say("_rv_")\nsay("")');
    });
});

/** `say(call)` two times. */
function twice(call) {
    return `say(${call})\nsay(${call})`;
}

/** An `if` that reads the value of `empty?` just before it. */
function ifEmpty() {
    return 'if "ab".empty?\n  move(10)\nend';
}
