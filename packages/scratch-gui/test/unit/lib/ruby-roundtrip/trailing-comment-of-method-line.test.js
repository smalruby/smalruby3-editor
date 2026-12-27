// === Smalruby: This file is Smalruby-specific (a trailing comment on a line with a method block, issue #5356) ===
/**
 * `@r = @x.reverse # memo` is a method block and the block that reads its value. The comment was put on the method
 * block, and the generator wrote that block in a line of its own with the comment, then the call again.
 */
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import {
    blockTrees,
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const indent = (text) => text.replace(/^(?=.)/gm, '  ');

// The lines, and the lines made from their blocks when they are not the same
const LINES = [
    ['an assignment', '@r = @x.reverse # memo'],
    ['an argument', 'say(@x.reverse) # memo'],
    ['if', 'if @x.reverse == "ba" # memo\n  move(1)\nend'],
    ['if with no commands in it', 'if @x.reverse == "ba" # memo\nend'],
    ['unless', 'unless @x.reverse == "ba" # memo\n  move(1)\nend'],
    ['until', 'until @x.reverse == "aaa" # memo\n  move(1)\nend'],
    ['while', 'while @x.reverse == "aaa" # memo\n  move(1)\nend'],
    ['wait until', 'wait until @x.reverse == "aaa" # memo'],
    ['begin ... end while', 'begin\n  move(1)\nend while @x.reverse == "aaa" # memo'],
    ['the subject of a case', 'case @x.reverse # memo\nwhen "ba" # one\n  move(1)\nend'],
    ['a local variable', 'a = "ab"\nr = a.reverse # memo'],
    ['a list', '@a = [1, 2]\n@r = @a.first # memo'],
    ['a value made into an array', '@a = [@x.reverse, 1] # memo'],
    ['a compound assignment', '@y = 1\n@y += @x.reverse.length # memo'],
    ['times', '@x.reverse.length.times do # memo\n  move(1)\nend'],
    ['each', '@a = [3, 1]\n@a.sort.each do |i| # memo\n  move(1)\nend'],
    ['a chain', '@r = @x.reverse.upcase # memo'],
    ['split, an item and to_i', '@r = @x.split(":")[0].to_i # memo'],
    ['an if after the command', 'move(1) if @x.reverse == "ba" # memo'],
    ['a method in the command before an if', '@r = @x.reverse if @x == "ab" # memo'],
    ['a method in the command before an unless', '@r = @x.reverse unless @x == "ab" # memo'],
    // The comment is on the command, which ends on the line: the condition was written in the comment
    ['an if after a loop', '3.times do\n  move(1)\nend if @x == "ab" # memo'],
    ['an if after a loop with a comment on its first line', '3.times do # one\n  move(1)\nend if @x == "ab"'],
    ['an if after an if', 'if @x == "a"\n  move(1)\nend if @x == "ab" # memo'],
    [
        'an if after a command over more lines',
        'say(\n  "a",\n  2\n) if @x == "ab" # memo',
        'say("a", 2) if @x == "ab" # memo',
    ],
    [
        'an if after an array over more lines',
        '@a = [\n  1,\n  2\n] if @x == "ab" # memo',
        '@a = [1, 2] if @x == "ab" # memo',
    ],
    ['two ifs after a loop', '3.times do\n  move(1)\nend if @x == "ab" if @x == "c" # memo'],
    ['an unless after a loop', '3.times do\n  move(1)\nend unless @x == "ab" # memo'],
    ['comments on two lines', '@r = @x.reverse # one\n@s = @x.upcase # two'],
    ['a comment above too', '# above\n@r = @x.reverse # memo'],
    ['a comment above only', '# above\n@r = @x.reverse'],
    ['a comment at the end of the if too', 'if @x.reverse == "ba"\n  @r = @x.reverse # memo\nend # last'],
    ['an elsif', 'if @x == "a"\n  move(1)\nelse\n  if @x.reverse == "b" # memo\n    move(2)\n  end\nend'],
    [
        'two values',
        '@y = @x.reverse.length + @x.upcase.length # memo',
        '@_ret1 = @x.reverse\n@_ret2 = @x.upcase\n@y = @_ret1.length + @_ret2.length # memo',
    ],
    [
        'two values and a comment above',
        '# above\n@y = @x.reverse.length + @x.upcase.length # memo',
        '# above\n@_ret1 = @x.reverse\n@_ret2 = @x.upcase\n@y = @_ret1.length + @_ret2.length # memo',
    ],
    [
        'comments on the lines that keep the values',
        '@_ret1 = @x.reverse # one\n@_ret2 = @x.upcase # two\n@y = @_ret1.length + @_ret2.length # three',
    ],
    [
        'two values in the condition of an if',
        'if @x.reverse.length + @x.upcase.length > 3 # memo\n  move(1)\nend',
        '@_ret1 = @x.reverse\n@_ret2 = @x.upcase\nif @_ret1.length + @_ret2.length > 3 # memo\n  move(1)\nend',
    ],
    ...['until', 'while'].map((loop) => [
        `two values in the condition of ${loop}`,
        `${loop} @x.reverse.length + @x.upcase.length > 4 # memo\n  move(1)\nend`,
        dedent`
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            ${loop} @_ret1.length + @_ret2.length > 4 # memo
              move(1)
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end
        `,
    ]),
    [
        'two values in the condition of begin ... end while',
        'begin\n  move(1)\nend while @x.reverse.length + @x.upcase.length < 2 # memo',
        dedent`
            begin
              move(1)
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end while @_ret1.length + @_ret2.length < 2 # memo
        `,
    ],
    ['a method of the program', 'foo(1) # memo'],
    ['a method in the argument of a method of the program', 'foo(@x.reverse) # one\n@y = foo(@x.reverse) # two'],
    // The comment was lost: the block of the call is not written in a line
    ['the value of a method of the program', '@y = foo(@x) # memo'],
    ['the value of a method of the program in an if', 'if foo(@x) == 1 # memo\n  move(1)\nend'],
    ['only the call', '@x.reverse # memo'],
    ['only the call, and another line', '@x.reverse # memo\nsay("a")'],
    ['only the call, and a line that calls it again', '@x.reverse # memo\nsay(@x.reverse)'],
    ['a method that changes the variable', '@x.reverse! # memo\nsay(@x)'],
];

describe('Ruby Roundtrip: a trailing comment on a line with a method block (#5356)', () => {
    beforeEach(() => setupRubyGenerator());

    describe.each(['1', '2'])('version %s', (version) => {
        const self = version === '1' ? 'self.' : '';
        const hat = version === '1' ? 'self.when(:flag_clicked) do' : 'when_flag_clicked do';
        const inScript = (lines) =>
            `${lines.includes('foo(') ? `def ${self}foo(n)\n  return n\nend\n\n` : ''}` +
            `${hat}\n  @x = "ab"\n${indent(lines)}\nend`;
        const convert = async (code) => {
            const { target, runtime } = makeSpriteTarget();
            const ruby = await rubyToBlocksToRuby(makeConverter(target, runtime, { version }), target, code);
            return { ruby, target };
        };
        // Version 1 has no array
        const rows = LINES.filter(([, lines]) => version === '2' || !lines.includes('@a'));

        test.each(rows.map(([name, lines, written = lines]) => [name, lines, written]))(
            '%s',
            async (_name, lines, written) => {
                const first = await convert(inScript(lines));
                expect(first.ruby).toBe(inScript(written));
                expect((await convert(first.ruby)).ruby).toBe(first.ruby);
            },
        );

        test.each([
            ['return', 'return @x.reverse # memo'],
            ['the last line', '@x.reverse # memo'],
        ])('the value of a method: %s', async (_name, line) => {
            const code = `def ${self}foo(n)\n  ${line}\nend`;
            const { ruby } = await convert(code);
            expect(ruby).toBe(code);
        });

        test('an if after a return over more lines', async () => {
            const code = (value) => `def ${self}foo(n)\n  return ${value} if n == 1 # memo\n  2\nend`;
            const { ruby } = await convert(code('(\n    n + 1\n  )'));
            expect(ruby).toBe(code('(n + 1)'));
        });

        test('a line at the top level', async () => {
            const { ruby } = await convert('@r = @x.reverse # memo');
            expect(ruby).toBe('@r = @x.reverse # memo');
            expect((await convert('@x.reverse # memo')).ruby).toBe('@x.reverse # memo');
        });

        test('the comment goes to the block of the statement', async () => {
            const { target } = await convert(inScript('@r = @x.reverse # memo'));
            const [hatTree] = blockTrees(target);
            const method = hatTree.next.next;
            expect(method.opcode).toBe('smalrubyRuby_stringMethod');
            expect(method.comment).toBeUndefined();
            expect(method.next.comment).toBe('memo\n@ruby:comment_position:inline');
        });

        // The comment of the command goes after the condition, also in a project saved before
        test.each(['if', 'unless'])('a trailing comment on the command before %s', async (keyword) => {
            const line = `@x.reverse ${keyword} @x == "ab"`;
            const { target } = await convert(inScript(line));
            const method = Object.values(target.blocks._blocks).find((b) => b.opcode === 'smalrubyRuby_stringMethod');
            target.createComment('c', method.id, 'memo\n@ruby:comment_position:inline', 0, 0, 200, 200, false);
            method.comment = 'c';
            const ruby = RubyGenerator.targetToCode(target, { version }).trim();
            expect(ruby).toBe(inScript(`${line} # memo`));
        });

        // The projects saved before have the comment on the method block
        describe.each([
            ['a trailing comment', 'memo\n@ruby:comment_position:inline', (line) => `${line} # memo`],
            ['a comment put on the blocks screen', 'memo', (line) => `# memo\n${line}`],
        ])('%s on the method block', (_kind, comment, withComment) => {
            test.each([
                ['an assignment', '@r = @x.reverse'],
                ['a chain', '@r = @x.split(":")[0].to_i'],
                ['until', 'until @x.reverse == "aaa"\n  move(1)\nend'],
                ['only the call', '@x.reverse'],
            ])('%s', async (_name, lines) => {
                const { target } = await convert(inScript(lines));
                const method = Object.values(target.blocks._blocks).find(
                    (b) =>
                        b.opcode === 'smalrubyRuby_stringMethod' &&
                        target.blocks._blocks[b.parent].opcode === 'data_setvariableto',
                );
                target.createComment('c', method.id, comment, 0, 0, 200, 200, false);
                method.comment = 'c';
                const ruby = RubyGenerator.targetToCode(target, { version }).trim();
                const [first, ...rest] = lines.split('\n');
                expect(ruby).toBe(inScript([withComment(first), ...rest].join('\n')));
            });
        });
    });
});
