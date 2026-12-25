// Assigning to an argument of a method (a function in DNCL) cannot become blocks: the
// argument reporter of a definition cannot be changed. The error says so, with the way
// out, instead of the general "wrong instruction" (the generative AI misread that as a
// matter of `=` and `←`).
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

const errorsOf = async (code) => {
    const converter = new RubyToBlocksConverter(null, { version: '2' });
    const ok = await converter.targetCodeToBlocks(null, code);
    const opcodes = Object.values(converter.blocks).map(({ opcode }) => opcode);
    return { ok, errors: converter.errors, opcodes };
};

describe('RubyToBlocksConverter/assign to an argument', () => {
    test.each([
        ['a = b', 'def gcd(a, b)\n  while b != 0\n    t = a % b\n    a = b\n    b = t\n  end\n  a\nend\n', 4],
        ['a += 1', 'def up(a)\n  a += 1\n  say(a)\nend\n', 2],
    ])('%s says the argument cannot be changed', async (_name, code, row) => {
        const { ok, errors } = await errorsOf(code);
        expect(ok).toBe(false);
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(row - 1);
        expect(errors[0].text).toMatch(/"a" is an argument/);
        expect(errors[0].text).toMatch(/z = a/);
    });

    // The variable of the example is one the method does not use, so that writing the example gets
    // out of the error (`x = x` is the same error again) and does not change another variable. It is
    // not `x` or `y`: `x = a` is the block "set x to a", which moves the sprite (issue #4907).
    test.each([
        ['def f(x)\n  x = x + 1\n  say(x)\nend\n', 'z = x'],
        ['def f(x)\n  x += 1\n  say(x)\nend\n', 'z = x'],
        ['def f(y)\n  y = 1\n  say(y)\nend\n', 'z = y'],
        ['def f(x, y, z)\n  y = 1\n  say(x)\nend\n', 'x2 = y'],
        ['def f(a)\n  z = 2\n  a = 1\n  say(z)\nend\n', 'x2 = a'],
        ['def f(a)\n  a = 1\n  z = 2\n  say(z)\nend\n', 'x2 = a'],
        ['def self.f(x)\n  x = 1\n  say(x)\nend\n', 'z = x'],
        // The name of the argument is the one written.
        ['def f(kouKa)\n  kouKa = 1\n  say(kouKa)\nend\n', 'z = kouKa'],
        // The names of the other methods are other variables.
        ['def g(z)\n  say(z)\nend\ndef f(a)\n  a = 1\n  say(a)\nend\n', 'z = a'],
    ])('%j: the example is `%s`, and becomes the block of a variable', async (code, example) => {
        const { errors } = await errorsOf(code);
        expect(errors).toHaveLength(1);
        expect(errors[0].text).toContain(`(e.g. ${example})`);
        const lines = code.split('\n');
        lines[errors[0].row] = `  ${example}`;
        const fixed = await errorsOf(lines.join('\n'));
        expect(fixed.errors).toEqual([]);
        expect(fixed.opcodes).toContain('data_setvariableto');
        expect(fixed.opcodes.filter((opcode) => opcode.startsWith('motion_'))).toEqual([]);
    });

    test('a local variable copied from the argument can be changed', async () => {
        const { ok, errors } = await errorsOf('def up(a)\n  z = a\n  z += 1\n  say(z)\nend\n');
        expect(errors).toEqual([]);
        expect(ok).toBe(true);
    });
});
