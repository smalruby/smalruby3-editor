// A string with `#{...}` as an operand of a comparison (`@b == "a#{@x}"`) was put in an input as nothing and
// the conversion stopped with a JavaScript error (`Cannot set properties of undefined (setting 'parent')`)
// instead of telling the line (issue #1885); it was then the error of a wrong instruction on the line.
// A string with `#{...}` is now "join" blocks (issue #4461), so it is a value of the operand, of an argument
// and of the end of a range, as `"a" + @x.to_s` is. A symbol, a regular expression and a command with
// `#{...}`, and a range without an end, stay the error of a wrong instruction on the line.
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

const convert = async (code) => {
    const converter = new RubyToBlocksConverter(null, { version: '2' });
    const ok = await converter.targetCodeToBlocks(null, code);
    return { ok, errors: converter.errors };
};

const wrongInstruction = (source) => `"${source}" is the wrong instruction.`;

const S = '"a#{@x}"';

describe('RubyToBlocksConverter/a string with #{} as an operand', () => {
    test.each([
        [`say(@b == ${S})`],
        [`say(@b != ${S})`],
        [`say(@b < ${S})`],
        [`say(@b > ${S})`],
        [`say(@b <= ${S})`],
        [`say(@b >= ${S})`],
        [`say(@b =~ ${S})`],
        [`say(@b.to_s == ${S})`],
        [`@b = (@c == ${S})`],
        [`@b = @c < ${S}`],
        [`think(@b == ${S}, 1)`],
        [`say(@b + ${S})`],
        [`say(${S} + @b)`],
        [`say(1 - ${S})`],
        [`say(${S}.length)`],
        [`say(${S} == @b)`],
        [`say(rand(${S}..2))`],
        [`say(rand(1..${S}))`],
        [`if @b == ${S}\n  say(1)\nend`],
        [`if !(@b == ${S})\n  say(1)\nend`],
        [`until @b == ${S}\n  say(1)\nend`],
        [`while @b == ${S}\n  say(1)\nend`],
        [`if @a\n  say(@b == ${S})\nend`],
        [`def foo(a)\n  say(a)\nend\n\nfoo(${S})\n`],
        [
            'module M\n  def foo(a)\n    say(a)\n  end\nend\nclass S < ::Smalruby3::Sprite\n  include M\n  def foo(a)\n' +
                `    super(${S})\n  end\nend\n`,
        ],
        ['say(@b == "a")'],
        ['say(@b < "a" + @x.to_s)'],
        ['say(rand(1..6))'],
        ['say(rand(@a..@b))'],
    ])('%s is converted', async (code) => {
        const { ok, errors } = await convert(code);
        expect(errors).toEqual([]);
        expect(ok).toBe(true);
    });

    // The statement is on one line: the error quotes the line.
    test.each([
        [`say(@b == ${S} ? 1 : 2)`],
        ['say(@b == :"a#{@x}")'],
        ['say(@b == /a#{@x}/)'],
        ['say(@b == `a#{@x}`)'],
        ['say(@b =~ /a#{@x}/)'],
        // A range without an end.
        ['say(rand(1..))'],
        ['say(rand(..2))'],
    ])('%s is the wrong instruction', async (code) => {
        const { ok, errors } = await convert(code);
        expect(ok).toBe(false);
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(0);
        expect(errors[0].text).toContain(wrongInstruction(code));
    });

    // The statement goes on over more lines: the error quotes the expression, on its line.
    test.each([
        ['if @b == :"a#{@x}"\n  say(1)\nend', '@b == :"a#{@x}"'],
        ['until @b =~ /a#{@x}/\n  say(1)\nend', '@b =~ /a#{@x}/'],
    ])('%s is the wrong instruction', async (code, source) => {
        const { ok, errors } = await convert(code);
        expect(ok).toBe(false);
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(0);
        expect(errors[0].text).toContain(wrongInstruction(source));
    });

    // `when 1..` at the end of a line: Ruby takes the next line as the end of the range (`1..say(1)`).
    // A range is no value of `==`; the message quotes the head on one line, not the range cut as `1.....`.
    test('when 1.. is the wrong instruction', async () => {
        const { ok, errors } = await convert('case @a\nwhen 1..\n  say(1)\nend');
        expect(ok).toBe(false);
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(1);
        expect(errors[0].text).toContain(wrongInstruction('when 1.. say(1)'));
    });
});
