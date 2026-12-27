// === Smalruby: This file is Smalruby-specific (super to a method of a Boolean argument, issue #5282) ===
/**
 * `super` to a method of the module whose argument is a Boolean (`if n`) put a text block in the Boolean
 * input. The Ruby came back as it was, but the code tab could not show the blocks, so these tests look at
 * the block and the shadow in the input too. They are the same as for a call without `super` (`baz(n)`).
 */
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    rubyToBlocksToRuby,
} from '../../helpers/ruby-roundtrip-helper';

describe('Ruby Roundtrip: super to a method of a Boolean argument (#5282)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        const stage = runtime.getTargetForStage();
        stage.sprite = { name: 'Stage' };
        target.sprite = { name: 'Sprite1' };
        runtime.targets = [stage, target];
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    // `moduleMethod` has a Boolean argument. With the name `bar`, `bar` of the class can call it with `super`.
    const program = (moduleMethod, lines, { params = 'n', moduleParams = 'n', after = [] } = {}) =>
        [
            'module Utils',
            `  def ${moduleMethod}(${moduleParams})`,
            '    if n',
            '      move(1)',
            '    end',
            '  end',
            'end',
            '',
            'class Sprite1 < ::Smalruby3::Sprite',
            '  include Utils',
            '',
            `  def bar${params ? `(${params})` : ''}`,
            ...lines.map((line) => `    ${line}`),
            '  end',
            ...after.map((line) => `  ${line}`),
            'end',
        ].join('\n');
    const FIRST_LINE_OF_BAR = 13;
    const BOOLEAN_ARGUMENT_OF_BAR =
        'My Block "bar" argument #1 must be an expression that is true or false (e.g. x > 3).';

    // Blank lines are left out of the comparison: the generator puts its own between methods.
    const withoutBlankLines = (code) => code.replace(/\n\s*\n/g, '\n').trim();

    const convert = async (code) => {
        const newConverter = makeConverter(target, runtime, { version: '2' });
        const result = await newConverter.targetCodeToBlocks(target, code);
        expect(newConverter.errors).toEqual([]);
        expect(result).toBe(true);
        return newConverter._context.blocks;
    };

    const errorOf = async (code) => {
        const newConverter = makeConverter(target, runtime, { version: '2' });
        expect(await newConverter.targetCodeToBlocks(target, code)).toBe(false);
        expect(newConverter.errors).toHaveLength(1);
        return newConverter.errors[0];
    };

    /**
     * The arguments of the only call of the method of the module, and the argument of `bar`.
     * @param {object} blocks - The converted blocks.
     * @param {RegExp} name - The start of the proccode of the method of the module.
     * @returns {object} The proccode after the name, and the opcodes of the block and the shadow of each input.
     */
    const callOf = (blocks, name) => {
        const calls = Object.values(blocks).filter(
            (b) => b.opcode === 'procedures_call' && name.test(b.mutation.proccode),
        );
        expect(calls).toHaveLength(1);
        const [call] = calls;
        const opcodeOf = (id) => (id ? blocks[id].opcode : null);
        const bar = Object.values(blocks).find(
            (b) => b.opcode === 'procedures_prototype' && b.mutation.proccode.startsWith('bar'),
        );
        return {
            params: call.mutation.proccode.replace(/^\S+ /, ''),
            inputs: JSON.parse(call.mutation.argumentids).map((id) => {
                const input = call.inputs[id];
                return input ? { block: opcodeOf(input.block), shadow: opcodeOf(input.shadow) } : null;
            }),
            bar: bar.mutation.proccode,
        };
    };
    const superCallOf = async (lines, options) =>
        callOf(await convert(program('bar', lines, options)), /^_super_bar_1_ /);
    const plainCallOf = async (lines, options) => callOf(await convert(program('baz', lines, options)), /^baz /);

    test.each([
        ['super', 'super', 'baz(n)', 'argument_reporter_boolean', 'bar %b'],
        ['the argument of the caller', 'super(n)', 'baz(n)', 'argument_reporter_boolean', 'bar %b'],
        ['true', 'super(true)', 'baz(true)', 'operator_equals', 'bar %s'],
        ['a comparison', 'super(n > 1)', 'baz(n > 1)', 'operator_gt', 'bar %s'],
        ['not', 'super(!n)', 'baz(!n)', 'operator_not', 'bar %b'],
    ])('the input has the Boolean block without a shadow: %s', async (_name, line, plainLine, opcode, bar) => {
        const call = await superCallOf([line, 'move(1)']);
        expect(call).toEqual({ params: '%b', inputs: [{ block: opcode, shadow: null }], bar });
        expect(call).toEqual(await plainCallOf([plainLine, 'move(1)']));
    });

    test('false leaves the input empty, as for any other call', async () => {
        const call = await superCallOf(['super(false)', 'move(1)']);
        expect(call.inputs).toEqual([null]);
        expect(call).toEqual(await plainCallOf(['baz(false)', 'move(1)']));
    });

    test('a missing argument leaves the input empty', async () => {
        expect((await superCallOf(['super()', 'move(1)'])).inputs).toEqual([null]);
        expect((await superCallOf(['super', 'move(1)'], { params: '' })).inputs).toEqual([null]);
    });

    test('no block is left out of the scripts', async () => {
        for (const line of ['super', 'super(n)', 'super(true)', 'super(false)', 'super()']) {
            const blocks = await convert(program('bar', [line, 'move(1)']));
            const orphans = Object.values(blocks).filter((b) => !b.parent && b.opcode !== 'procedures_definition');
            expect(orphans).toEqual([]);
        }
    });

    test('only the Boolean argument changes when there are other arguments', async () => {
        const params = { params: 'n, m', moduleParams: 'n, m' };
        const textInput = { block: 'argument_reporter_string_number', shadow: 'text' };
        const booleanInput = { block: 'argument_reporter_boolean', shadow: null };
        const forwarded = { params: '%b %s', inputs: [booleanInput, textInput], bar: 'bar %b %s' };
        expect(await superCallOf(['super', 'move(1)'], params)).toEqual(forwarded);
        expect(await superCallOf(['super(n, m)', 'move(1)'], params)).toEqual(forwarded);
        expect((await superCallOf(['super()', 'move(1)'], params)).inputs).toEqual([
            null,
            { block: 'text', shadow: 'text' },
        ]);
    });

    test.each([
        ['super', 'super'],
        ['the argument of the caller', 'super(n)'],
        ['true', 'super(true)'],
        ['false', 'super(false)'],
        ['a comparison', 'super(n > 1)'],
        ['not', 'super(!n)'],
    ])('the Ruby comes back as it was: %s', async (_name, line) => {
        const code = program('bar', [line, 'move(1)']);
        const output = await rubyToBlocksToRuby(converter, target, code);
        expect(withoutBlankLines(output)).toBe(withoutBlankLines(code));
    });

    test('a missing argument comes back as false, not as the string "false"', async () => {
        const output = await rubyToBlocksToRuby(converter, target, program('bar', ['super()', 'move(1)']));
        expect(output).toContain('    super(false)\n');
    });

    test.each([
        ['a number', '(5)'],
        ['a string', '("a")'],
        ['a variable', '(@x)'],
        ['a calculation', '(n + 1)'],
    ])('an argument that is not a Boolean is the error of any other call: %s', async (_name, args) => {
        const superError = await errorOf(program('bar', [`super${args}`, 'move(1)']));
        expect(superError.row).toBe(FIRST_LINE_OF_BAR - 1);
        expect(superError.text).toContain(BOOLEAN_ARGUMENT_OF_BAR);
        const plainError = await errorOf(program('baz', [`baz${args}`, 'move(1)']));
        expect(superError.text).toBe(plainError.text.replace('"baz"', '"bar"'));
    });

    // The argument of `bar` of the class became a Boolean, as with `baz(n)` in it.
    test.each([
        ['true', 'bar(true)', [{ block: 'operator_equals', shadow: null }]],
        ['false', 'bar(false)', [null]],
    ])('a call of the method of the class takes a Boolean: %s', async (_name, line, inputs) => {
        const code = program('bar', ['super', 'move(1)'], {
            after: ['', 'when_flag_clicked do', `  ${line}`, 'end'],
        });
        expect(callOf(await convert(code), /^bar /).inputs).toEqual(inputs);
        const output = await rubyToBlocksToRuby(converter, target, code);
        expect(withoutBlankLines(output)).toBe(withoutBlankLines(code));
    });

    test('a call of the method of the class with a number is the error of any other call', async () => {
        const after = ['', 'when_flag_clicked do', '  bar(5)', 'end'];
        const superError = await errorOf(program('bar', ['super', 'move(1)'], { after }));
        const plainError = await errorOf(program('baz', ['baz(n)', 'move(1)'], { after }));
        expect(superError.text).toContain(BOOLEAN_ARGUMENT_OF_BAR);
        expect(superError.text).toBe(plainError.text);
    });

    // Without `super`, `bar` of the class cannot have the name of the method of the module.
    const methodOfModuleFor = (lines) => (lines.includes('super') ? 'bar' : 'baz');

    // The argument of `bar` becomes a Boolean at `super`, after or before a call of `bar` in itself.
    test.each([
        ['false after super', ['super', 'bar(false)']],
        ['true before super', ['bar(true)', 'super']],
        ['false before super', ['bar(false)', 'super']],
        ['the argument before super', ['bar(n)', 'super']],
        ['false after an if', ['if n', '  bar(false)', 'end', 'move(1)']],
    ])('a method that calls itself takes a Boolean: %s', async (_name, lines) => {
        const code = program(methodOfModuleFor(lines), lines);
        const call = callOf(await convert(code), /^bar /);
        expect(call.params).toBe('%b');
        call.inputs.filter(Boolean).forEach((input) => expect(input.shadow).toBeNull());
        const output = await rubyToBlocksToRuby(converter, target, code);
        expect(withoutBlankLines(output)).toBe(withoutBlankLines(code));
    });

    test.each([
        ['before super', ['bar(5)', 'super', 'move(1)'], 0],
        ['after super', ['super', 'bar(5)', 'move(1)'], 1],
        ['before an if', ['bar(5)', 'if n', '  move(1)', 'end'], 0],
    ])('a method that calls itself with a number is an error at the call: %s', async (_name, lines, line) => {
        const error = await errorOf(program(methodOfModuleFor(lines), lines));
        expect(error.row).toBe(FIRST_LINE_OF_BAR - 1 + line);
        expect(error.text).toContain(BOOLEAN_ARGUMENT_OF_BAR);
    });
});
