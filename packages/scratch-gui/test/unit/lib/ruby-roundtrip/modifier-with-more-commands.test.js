// === Smalruby: This file is Smalruby-specific (a modifier whose body is more than one command, issue #5362) ===
/**
 * `move(1) if x` is one command. When the body had more of them, only the last one was under the condition, and
 * the others always ran.
 */
import RubyGenerator from '../../../../src/lib/ruby-generator';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const indent = (text) => text.replace(/^(?=.)/gm, '  ');

// The lines, and the lines made from their blocks when they are not the same. KEYWORD is `if` and `unless`
const LINES = [
    [
        'two commands',
        'begin\n  move(1)\n  move(2)\nend KEYWORD @x == "ab"',
        'KEYWORD @x == "ab"\n  move(1)\n  move(2)\nend',
    ],
    [
        'two commands with comments',
        'begin\n  move(1) # one\n  move(2) # two\nend KEYWORD @x == "ab"',
        'KEYWORD @x == "ab"\n  move(1) # one\n  move(2) # two\nend',
    ],
    [
        'a loop and a command',
        'begin\n  3.times do\n    move(1)\n  end\n  move(2)\nend KEYWORD @x == "ab"',
        'KEYWORD @x == "ab"\n  3.times do\n    move(1)\n  end\n  move(2)\nend',
    ],
    [
        'two commands with methods, and a method in the condition',
        'begin\n  @r = @x.reverse\n  move(2)\nend KEYWORD @x.upcase == "AB"',
        'KEYWORD @x.upcase == "AB"\n  @r = @x.reverse\n  move(2)\nend',
    ],
    ['a method in the command and in the condition', '@r = @x.reverse KEYWORD @x.upcase == "AB"'],
    ['the same with a comment', '@r = @x.reverse KEYWORD @x.upcase == "AB" # memo'],
    ['the same method in both', '@r = @x.upcase KEYWORD @x.upcase == "AB"'],
    ['a chain in both', '@r = @x.reverse.upcase KEYWORD @x.upcase.reverse == "BA"'],
    ['a method only in the command', '@r = @x.reverse KEYWORD @x == "ab"'],
    ['a method only in the condition', 'move(1) KEYWORD @x.reverse == "ba"'],
    ['only the call, and a method in the condition', '@x.reverse KEYWORD @x.upcase == "AB"'],
    ['a loop', '3.times do\n  move(1)\n  move(2)\nend KEYWORD @x == "ab"'],
    // The call of the condition was left in a line before the loop
    [
        'a loop, and a method in the condition',
        '3.times do\n  move(1)\n  move(2)\nend KEYWORD @x.reverse == "ba"',
        'KEYWORD @x.reverse == "ba"\n  3.times do\n    move(1)\n    move(2)\n  end\nend',
    ],
    ['a method in the command and empty? in the condition', '@r = @x.reverse KEYWORD @x.empty?'],
    ['a comment above, and a method in both', '# above\n@r = @x.reverse KEYWORD @x.upcase == "AB"'],
    ['two modifiers and three methods', '@r = @x.reverse KEYWORD @x.upcase == "AB" KEYWORD @x.downcase == "ab"'],
    ['if ... else', 'if @x == "a"\n  move(1)\nelse\n  move(2)\nend KEYWORD @x == "ab"'],
    ['if ... elsif', 'if @x == "a"\n  move(1)\nelsif @x == "b"\n  move(2)\nend KEYWORD @x == "ab"'],
    ['case', 'case @x\nwhen "a"\n  move(1)\nwhen "b"\n  move(2)\nelse\n  move(3)\nend KEYWORD @x == "ab"'],
    ['begin ... end while', 'begin\n  move(1)\nend while @x == "a" KEYWORD @x == "ab"'],
    ['an array', '@a = [1, 2] KEYWORD @x == "ab"'],
    ['a method that gives an array', '@a = @x.split("a") KEYWORD @x.reverse == "ba"'],
    ['a hash', '@h = {"a" => 1, "b" => 2} KEYWORD @x == "ab"'],
    ['a value of a method of the program', '@r = foo(1) KEYWORD foo(2) == 2'],
    // `\b` of a regular expression is also between a letter and a Japanese character
    ['a name that starts with end', 'end時刻 = 1 KEYWORD @x == "ab"'],
    [
        'two commands, and names that start with end and when',
        'begin\n  end時刻 = 1\n  when数 = 2\n  move(2)\nend KEYWORD @x == "ab"',
        'KEYWORD @x == "ab"\n  end時刻 = 1\n  when数 = 2\n  move(2)\nend',
    ],
    ['a method of a name that starts with if', 'if番号 = "ab"\nsay(if番号.reverse) KEYWORD @x.upcase == "AB"'],
];

describe.each(['1', '2'])('Ruby Roundtrip: a modifier with more commands (#5362), version %s', (version) => {
    beforeEach(() => setupRubyGenerator());

    const inScript = (lines) => {
        const def = lines.includes('foo(') ? `def ${version === '1' ? 'self.' : ''}foo(n)\n  return n\nend\n\n` : '';
        const hat = version === '1' ? 'self.when(:flag_clicked) do' : 'when_flag_clicked do';
        return `${def}${hat}\n  @x = "ab"\n${indent(lines)}\nend`;
    };
    const convert = async (code) => {
        const { target, runtime } = makeSpriteTarget();
        const ruby = await rubyToBlocksToRuby(makeConverter(target, runtime, { version }), target, code);
        return { ruby, target };
    };
    const toRuby = (target) => RubyGenerator.targetToCode(target, { version }).trim();
    const findIf = (target) => Object.values(target.blocks._blocks).find((b) => b.opcode === 'control_if');

    describe.each(['if', 'unless'])('%s', (keyword) => {
        // Version 1 has no array and no hash
        const rows = LINES.filter(([, lines]) => version === '2' || !/@[ah]\b/.test(lines));

        test.each(rows.map(([name, lines, written = lines]) => [name, lines, written]))(
            '%s',
            async (_name, lines, written) => {
                const of = (text) => inScript(text.replaceAll('KEYWORD', keyword));
                const { ruby } = await convert(of(lines));
                expect(ruby).toBe(of(written));
                expect((await convert(ruby)).ruby).toBe(ruby);
            },
        );

        test('return of a method, and a method in the condition', async () => {
            const code =
                `def ${version === '1' ? 'self.' : ''}foo(n)\n` +
                `  return @x.reverse ${keyword} @x.upcase == "AB"\n  2\nend`;
            const { ruby } = await convert(code);
            expect(ruby).toBe(code);
        });

        test('a command put in it on the blocks screen', async () => {
            const { target } = await convert(inScript(`move(1) ${keyword} @x == "ab"`));
            const blocks = target.blocks._blocks;
            const first = blocks[findIf(target).inputs.SUBSTACK.block];
            blocks.added = { ...first, id: 'added', parent: first.id, next: null };
            first.next = 'added';
            const ruby = toRuby(target);
            expect(ruby).toBe(inScript(`${keyword} @x == "ab"\n  move(1)\n  move(1)\nend`));
            expect((await convert(ruby)).ruby).toBe(ruby);
        });

        test('its only command taken out on the blocks screen', async () => {
            const { target } = await convert(inScript(`move(1) ${keyword} @x == "ab"`));
            const block = findIf(target);
            delete target.blocks._blocks[block.inputs.SUBSTACK.block];
            delete block.inputs.SUBSTACK;
            expect(toRuby(target)).toBe(inScript(`${keyword} @x == "ab"\nend`));
        });

        test('a list set to one item, two lines in version 1', async () => {
            const { target } = await convert(inScript(`@x.upcase ${keyword} @x == "ab"`));
            const blocks = target.blocks._blocks;
            const method = blocks[findIf(target).inputs.SUBSTACK.block];
            target.variables.list = { id: 'list', name: 'a', type: 'list', value: [] };
            Object.values(blocks)
                .filter((b) => b.parent === method.id && b.id === method.next)
                .forEach((b) => delete blocks[b.id]);
            method.next = 'set';
            blocks.set = {
                id: 'set',
                opcode: 'smalrubyRuby_setListToReturnValue',
                parent: method.id,
                next: null,
                inputs: {},
                fields: { LIST_NAME: { name: 'LIST_NAME', value: 'a' } },
                topLevel: false,
                shadow: false,
            };
            expect(toRuby(target)).toBe(
                inScript(
                    version === '1'
                        ? `${keyword} @x == "ab"\n  list("@a").clear\n  list("@a").push(@x.upcase)\nend`
                        : `@a = [@x.upcase] ${keyword} @x == "ab"`,
                ),
            );
        });
    });
});
