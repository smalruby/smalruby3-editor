// === Smalruby: This file is Smalruby-specific (a call in the arguments of super, issue #5267) ===
/**
 * An argument of `super(...)` that calls a method (`super("ab".reverse.length)`, `super(foo(1))`) becomes
 * the blocks of the call and then its value. They were put in the input as they were, so the argument was
 * lost without an error and the Ruby came back as `super()`. The calls now go before the call of `super`,
 * as for any other call.
 */
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    rubyToBlocksToRuby,
} from '../../helpers/ruby-roundtrip-helper';

describe('Ruby Roundtrip: a call in the arguments of super (#5267)', () => {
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

    // `bar` of the class calls `bar` of the module with `super`
    const program = (...lines) =>
        [
            'module Utils',
            '  def bar(n)',
            '    return n + 1',
            '  end',
            'end',
            '',
            'class Sprite1 < ::Smalruby3::Sprite',
            '  include Utils',
            '',
            '  def foo(a)',
            '    return a',
            '  end',
            '',
            '  def bar(n)',
            ...lines.map((line) => `    ${line}`),
            '  end',
            'end',
        ].join('\n');
    const FIRST_LINE_OF_BAR = 15;

    // Blank lines are left out of the comparison: the generator puts its own between methods.
    const withoutBlankLines = (code) => code.replace(/\n\s*\n/g, '\n').trim();

    const expectBody = async (lines) => {
        const output = await rubyToBlocksToRuby(converter, target, program(...lines));
        expect(withoutBlankLines(output)).toBe(withoutBlankLines(program(...lines)));
    };

    test.each([
        ['returned', ['return super("ab".reverse.length)']],
        ['in a sum', ['return super("ab".reverse.length) + 1']],
        ['the last line', ['super("ab".reverse.length)']],
        ['a sum on the last line', ['super("ab".reverse.length) + 1']],
        ['a command', ['super("ab".reverse.length)', 'move(1)']],
        ['the value of the method itself', ['super("ab".reverse)', 'move(1)']],
        ['a command in an if', ['if n > 0', '  super("ab".reverse.length)', 'end', 'return 0']],
        ['set to a variable', ['x = super("ab".reverse.length)', 'return x']],
    ])('a method of a string: %s', async (_name, lines) => {
        await expectBody(lines);
    });

    test('two methods of strings are saved in variables, as for any other call', async () => {
        const output = await rubyToBlocksToRuby(
            converter,
            target,
            program('return super("ab".reverse + "cd".reverse)'),
        );
        expect(output).toContain(
            ['    @_ret1 = "ab".reverse', '    @_ret2 = "cd".reverse', '    return super(@_ret1 + @_ret2)'].join(
                '\n',
            ),
        );
    });

    test('the argument is kept when another method of a string comes after super', async () => {
        const code = program('return super("ab".reverse.length) + "abc".reverse.length');
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
        const { blocks, comments } = converter._context;
        const superCall = Object.values(blocks).find(
            (b) => b.opcode === 'procedures_call' && comments[b.comment].text.startsWith('@ruby:super'),
        );
        const [argumentId] = JSON.parse(superCall.mutation.argumentids);
        expect(blocks[superCall.inputs[argumentId].block].opcode).toBe('operator_length');
    });

    test.each([
        ['returned', ['return super(foo(1))']],
        ['the last line', ['super(foo(1))']],
        ['a command', ['super(foo(1))', 'move(1)']],
        ['a command after another line', ['move(1)', 'super(foo(1))']],
        ['the same method after super', ['return super(foo(1)) + foo(2)']],
        ['the same method twice in the argument', ['return super(foo(1) + foo(2))']],
        ['a method of a string in its argument', ['return super(foo("ab".reverse.length))']],
        ['an argument of a command', ['say(super(foo(1)))']],
        ['the condition of an if', ['if super(foo(1)) == 1', '  move(1)', 'end', 'return 0']],
        [
            'the condition of an elsif',
            ['if n > 0', '  move(1)', 'elsif super(foo(1)) == 2', '  move(2)', 'end', 'return 0'],
        ],
        ['the condition of a while', ['while super(foo(1)) < 3', '  move(1)', 'end', 'return 0']],
        ['the value of super', ['super(super(1))', 'move(1)']],
    ])('a method of the program: %s', async (_name, lines) => {
        await expectBody(lines);
    });

    // The value of the first call is saved before the second one, which was not done for a `super` that is a
    // command: both arguments read the value of the last call, and came back as `super(foo(2), @_return_foo_)`.
    test.each([
        ['returned', ['return super(foo(1), foo(2))']],
        ['the last line', ['super(foo(1), foo(2))']],
        ['a command', ['super(foo(1), foo(2))', 'move(1)']],
        ['a command in an if', ['if n > 0', '  super(foo(1), foo(2) + 1)', 'end', 'return 0']],
        ['a call in the argument of a call', ['super(foo(1), foo(foo(2)))', 'move(1)']],
    ])('the same method in two arguments: %s', async (_name, lines) => {
        const code = program(...lines).replace(/bar\(n\)/g, 'bar(n, m)');
        const output = await rubyToBlocksToRuby(converter, target, code);
        expect(withoutBlankLines(output)).toBe(withoutBlankLines(code));
    });

    test('the call of the argument runs before super, and super reads its value', async () => {
        expect(await converter.targetCodeToBlocks(target, program('return super(foo(5)) + 1'))).toBe(true);
        const { blocks, comments } = converter._context;
        const superCall = Object.values(blocks).find(
            (b) => b.opcode === 'procedures_call' && comments[b.comment].text.startsWith('@ruby:super'),
        );
        const argumentCall = blocks[superCall.parent];
        expect(argumentCall.opcode).toBe('procedures_call');
        expect(argumentCall.mutation.proccode).toBe('foo %s');
        const [argumentId] = JSON.parse(superCall.mutation.argumentids);
        const value = blocks[superCall.inputs[argumentId].block];
        expect(value.opcode).toBe('data_variable');
        expect(value.fields.VARIABLE.value).toBe('_return_foo_');
    });

    // A command has no value to pass: it was lost, or became a letter of its opcode, without an error.
    test.each([
        ['an assignment', 'super(@x = 1)'],
        ['a command', 'super(move(1))'],
        ['a value before the value in parentheses', 'super((n; 2))'],
    ])('an argument that is not a value is an error: %s', async (_name, line) => {
        expect(await converter.targetCodeToBlocks(target, program(line, 'move(1)'))).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(FIRST_LINE_OF_BAR - 1);
        expect(converter.errors[0].text).toContain(`"${line}" is the wrong instruction.`);
    });

    test.each([
        ['a number', 'super(5)'],
        ['a string', 'super("a")'],
        ['true', 'super(true)'],
        ['false', 'super(false)'],
        ['a comparison', 'super(n > 1)'],
        ['a symbol as a string', 'super(:a.to_s)'],
    ])('an argument that fits in an input is kept: %s', async (_name, line) => {
        await expectBody([line, 'move(1)']);
    });

    // `foo(:a)` was an error, but `super(:a)` came back as `super()` without one (issue #5274).
    test.each([
        ['an array', '([1, 2])'],
        ['an empty array', '([])'],
        ['a symbol', '(:a)'],
        ['nil', '(nil)'],
        ['self', '(self)'],
        ['keywords', '(a: 1)'],
        ['a hash', '({ a: 1 })'],
        ['a regular expression', '(/a/)'],
    ])('an argument that has no block is the error of any other call: %s', async (_name, args) => {
        const errorOf = async (code) => {
            const newConverter = makeConverter(target, runtime, { version: '2' });
            expect(await newConverter.targetCodeToBlocks(target, code)).toBe(false);
            expect(newConverter.errors).toHaveLength(1);
            return newConverter.errors[0];
        };
        const superError = await errorOf(program(`super${args}`, 'move(1)'));
        expect(superError.row).toBe(FIRST_LINE_OF_BAR - 1);
        expect(superError.text).toContain('invalid type of My Block "bar" argument #1.');
        // Without `super`, `bar` of the class cannot have the name of the method of the module.
        const code = program(`foo${args}`, 'move(1)').replace('module Utils\n  def bar', 'module Utils\n  def baz');
        const callError = await errorOf(code);
        expect(superError.text).toBe(callError.text.replace('"foo"', '"bar"'));
    });

    test('the error tells which argument has no block', async () => {
        const code = program('super(1, nil)', 'move(1)').replace(/bar\(n\)/g, 'bar(n, m)');
        expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].text).toContain('invalid type of My Block "bar" argument #2.');
    });

    test.each([
        ['more arguments than the method of the module', 'super(1, 2)'],
        ['a call in the argument that is too many', 'super(1, foo(2))'],
        ['a block argument', 'super(1, &n)'],
        ['a block', 'super(1) { move(1) }'],
        ['a block without arguments', 'super { move(1) }'],
    ])('what the call has no place for is an error, as for any other call: %s', async (_name, line) => {
        expect(await converter.targetCodeToBlocks(target, program(line, 'move(1)'))).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(FIRST_LINE_OF_BAR - 1);
        expect(converter.errors[0].text).toContain(`"${line}" is the wrong instruction.`);
    });

    test('fewer arguments than the method of the module are filled with the defaults', async () => {
        const output = await rubyToBlocksToRuby(converter, target, program('super()', 'move(1)'));
        expect(output).toContain('    super("")\n');
    });
});
