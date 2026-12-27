// === Smalruby: This file is Smalruby-specific (two return values in one statement, issue #1725) ===
/**
 * A statement that uses the return values of two method calls (`say(("ab" * 3).length + "cd".reverse.length)`)
 * used to read both from the "return value" reporter, which gives the value of the call that ran last: the
 * blocks gave another value, and the Ruby made from them kept `_rv_`. Each of those calls now saves its
 * return value in an instance variable of its own (`@_ret1`, `@_ret2`), and the statement reads them.
 * A return value used once, just after its call, stays as it was.
 */
import VM from '@smalruby/scratch-vm';
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
    rubyToBlocksToRuby,
    blockTrees,
} from '../../helpers/ruby-roundtrip-helper';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

describe('Ruby Roundtrip: two return values in one statement (#1725)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime);
    });

    test.each([
        [
            'the example of the issue',
            'say(("ab" * 3).length + "cd".reverse.length)',
            dedent`
                @_ret1 = "ab" * 3
                @_ret2 = "cd".reverse
                say(@_ret1.length + @_ret2.length)
            `,
        ],
        [
            'two methods joined',
            'say("ab".reverse + "cd".reverse)',
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                say(@_ret1 + @_ret2)
            `,
        ],
        [
            'a chain and another method',
            'say(("ab" * 3).length + "cd".reverse.upcase.length)',
            dedent`
                @_ret1 = "ab" * 3
                @_ret2 = "cd".reverse.upcase
                say(@_ret1.length + @_ret2.length)
            `,
        ],
        [
            'an assignment in an event',
            dedent`
                when_flag_clicked do
                  @x = "ab".reverse + "cd".upcase
                end
            `,
            dedent`
                self.when(:flag_clicked) do
                  @_ret1 = "ab".reverse
                  @_ret2 = "cd".upcase
                  @x = @_ret1 + @_ret2
                end
            `,
        ],
        [
            'the condition of an if',
            dedent`
                if "ab".reverse == "cd".reverse
                  move(10)
                end
            `,
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                if @_ret1 == @_ret2
                  move(10)
                end
            `,
        ],
        [
            'the condition of a while',
            dedent`
                while "ab".reverse == "cd".reverse
                  move(10)
                end
            `,
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                while @_ret1 == @_ret2
                  move(10)
                  @_ret1 = "ab".reverse
                  @_ret2 = "cd".reverse
                end
            `,
        ],
        [
            'the condition of an until',
            dedent`
                until "ab".reverse == "cd".reverse
                  move(10)
                end
            `,
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                until @_ret1 == @_ret2
                  move(10)
                  @_ret1 = "ab".reverse
                  @_ret2 = "cd".reverse
                end
            `,
        ],
        [
            'the last line of a method',
            dedent`
                def self.f
                  "ab".reverse + "cd".reverse
                end
            `,
            dedent`
                def self.f
                  @_ret1 = "ab".reverse
                  @_ret2 = "cd".reverse
                  @_ret1 + @_ret2
                end
            `,
        ],
        [
            'the condition of an elsif',
            dedent`
                if @a == 1
                  move(1)
                elsif "ab".reverse == "cd".reverse
                  move(2)
                end
            `,
            dedent`
                if @a == 1
                  move(1)
                else
                  @_ret1 = "ab".reverse
                  @_ret2 = "cd".reverse
                  if @_ret1 == @_ret2
                    move(2)
                  end
                end
            `,
        ],
        [
            // foo saves its values in @_ret1 and @_ret2 while the statement still has to read its own.
            'a method of the program called after a saved value',
            dedent`
                def self.foo
                  say("x".reverse + "y".reverse)
                  return 1
                end
                say(("ab" * 3).length + "cd".reverse.length + foo)
            `,
            dedent`
                def self.foo
                  @_ret1 = "x".reverse
                  @_ret2 = "y".reverse
                  say(@_ret1 + @_ret2)
                  return 1
                end

                @_ret3 = "ab" * 3
                @_ret4 = "cd".reverse
                say(@_ret3.length + @_ret4.length + foo)
            `,
        ],
        [
            'a method of the program called in the condition of a while',
            dedent`
                def self.foo
                  return 1
                end
                while "ab".reverse.length + foo < "cd".reverse.length
                  say("x".reverse + "y".reverse)
                end
            `,
            dedent`
                def self.foo
                  return 1
                end

                @_ret3 = "ab".reverse
                @_ret5 = foo
                @_ret4 = "cd".reverse
                while @_ret3.length + @_ret5 < @_ret4.length
                  @_ret1 = "x".reverse
                  @_ret2 = "y".reverse
                  say(@_ret1 + @_ret2)
                  @_ret3 = "ab".reverse
                  @_ret5 = foo
                  @_ret4 = "cd".reverse
                end
            `,
        ],
        [
            'a name the code already uses is skipped',
            dedent`
                @_ret1 = 5
                say("ab".reverse + "cd".reverse)
            `,
            dedent`
                @_ret1 = 5
                @_ret2 = "ab".reverse
                @_ret3 = "cd".reverse
                say(@_ret2 + @_ret3)
            `,
        ],
        [
            'inside and outside parentheses (#5228)',
            'say("ab".reverse + ("cd".reverse + "ef".reverse))',
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                @_ret3 = "ef".reverse
                say(@_ret1 + (@_ret2 + @_ret3))
            `,
        ],
        [
            'numbers inside and outside parentheses (#5228)',
            'say("ab".reverse.length + ("abc".reverse.length + "abcd".reverse.length))',
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "abc".reverse
                @_ret3 = "abcd".reverse
                say(@_ret1.length + (@_ret2.length + @_ret3.length))
            `,
        ],
        [
            'two pairs of parentheses, and the next line starts from @_ret1 again (#5228)',
            dedent`
                say(("ab".reverse + "cd".reverse) + ("ef".reverse + "gh".reverse))
                say("ij".reverse + ("kl".reverse + "mn".reverse))
            `,
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                @_ret3 = "ef".reverse
                @_ret4 = "gh".reverse
                say(@_ret1 + @_ret2 + (@_ret3 + @_ret4))
                @_ret1 = "ij".reverse
                @_ret2 = "kl".reverse
                @_ret3 = "mn".reverse
                say(@_ret1 + (@_ret2 + @_ret3))
            `,
        ],
        [
            'a chain in parentheses (#5228)',
            'say(("ab".reverse.upcase) + "cd".reverse)',
            dedent`
                @_ret1 = "ab".reverse.upcase
                @_ret2 = "cd".reverse
                say(@_ret1 + @_ret2)
            `,
        ],
        [
            // foo saves its values in @_ret1 and @_ret2 after those in the parentheses are saved.
            'a method of the program called after parentheses (#5228)',
            dedent`
                def self.foo
                  say("x".reverse + "y".reverse)
                  return 1
                end
                say(("ab".reverse.length + "cd".reverse.length) + foo)
            `,
            dedent`
                def self.foo
                  @_ret1 = "x".reverse
                  @_ret2 = "y".reverse
                  say(@_ret1 + @_ret2)
                  return 1
                end

                @_ret3 = "ab".reverse
                @_ret4 = "cd".reverse
                say(@_ret3.length + @_ret4.length + foo)
            `,
        ],
        [
            // The line before the last one in the parentheses saves values of its own, while "ab".reverse
            // still has to be read.
            'two lines in parentheses (#5228)',
            'say("ab".reverse + (@x = "gh".reverse + "ij".reverse; "cd".reverse + "ef".reverse))',
            dedent`
                @_ret3 = "ab".reverse
                @_ret1 = "gh".reverse
                @_ret2 = "ij".reverse
                @x = @_ret1 + @_ret2
                @_ret4 = "cd".reverse
                @_ret5 = "ef".reverse
                say(@_ret3 + (@_ret4 + @_ret5))
            `,
        ],
        [
            'begin and end in an expression (#5228)',
            dedent`
                say("ab".reverse + begin
                  "cd".reverse + "ef".reverse
                end)
            `,
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                @_ret3 = "ef".reverse
                say(@_ret1 + (@_ret2 + @_ret3))
            `,
        ],
        [
            'the lines of begin and end as a statement each start from @_ret1 (#5228)',
            dedent`
                begin
                  say("ab".reverse + "cd".reverse)
                  say("ef".reverse + ("gh".reverse + "ij".reverse))
                end
            `,
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                say(@_ret1 + @_ret2)
                @_ret1 = "ef".reverse
                @_ret2 = "gh".reverse
                @_ret3 = "ij".reverse
                say(@_ret1 + (@_ret2 + @_ret3))
            `,
        ],
        [
            // The lines that save the values are written at the end of the body too (#5351).
            'parentheses in the condition of a while (#5228)',
            dedent`
                while ("ab".reverse + "cd".reverse) == ("ef".reverse + "gh".reverse)
                  move(10)
                end
            `,
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = "cd".reverse
                @_ret3 = "ef".reverse
                @_ret4 = "gh".reverse
                while @_ret1 + @_ret2 == @_ret3 + @_ret4
                  move(10)
                  @_ret1 = "ab".reverse
                  @_ret2 = "cd".reverse
                  @_ret3 = "ef".reverse
                  @_ret4 = "gh".reverse
                end
            `,
        ],
        [
            // The generator writes the calls of the subject (@_ret1 to @_ret3) in the line of the `case`.
            'parentheses in the subject and a when of a case (#5228)',
            dedent`
                case "ab".reverse + ("cd".reverse + "ef".reverse)
                when "x"
                  move(1)
                when "g".reverse + ("h".reverse + "i".reverse)
                  move(2)
                end
            `,
            dedent`
                @_ret4 = "g".reverse
                @_ret5 = "h".reverse
                @_ret6 = "i".reverse
                case "ab".reverse + ("cd".reverse + "ef".reverse)
                when "x"
                  move(1)
                when @_ret4 + (@_ret5 + @_ret6)
                  move(2)
                end
            `,
        ],
    ])('%s', async (_name, code, expected) => {
        await expectRoundTrip(converter, target, code, expected);
        expect(expected).not.toContain('_rv_');
    });

    test.each([
        'say("ab".reverse)',
        'say("ab".reverse.upcase)',
        'say(("ab" * 3).length)',
        dedent`
            if "hello".reverse
              move(10)
            end
        `,
    ])('a return value used once stays: %s', async (code) => {
        await expectRoundTrip(converter, target, code);
    });

    test('a call of the method itself after a saved value is an error', async () => {
        // The call would run the statement again and overwrite `@_ret1` before the statement reads it.
        const code = dedent`
            def self.f(n)
              return "ab".reverse.length + f(n - 1)
            end
        `;
        expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].text).toContain('calls "f" in "f" after another method call');
    });

    test('a call of the method itself after parentheses with saved values is an error (#5228)', async () => {
        const code = dedent`
            def self.f(n)
              return ("ab".reverse.length + "cd".reverse.length) + f(n - 1)
            end
        `;
        expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].text).toContain('calls "f" in "f" after another method call');
    });

    // Methods of the program: the value of an earlier call is saved in `@_return_foo_1_`. The calls in
    // parentheses were counted from 1 again, so the value of the call outside was overwritten.
    test.each([
        ['a call outside and one in parentheses', '@r = foo(1) + (foo(20) + foo(300))'],
        ['two pairs of parentheses', '@r = foo(1) + foo(20) - (foo(300) + foo(4000))'],
        [
            'begin and end',
            '@r = foo(1) + (foo(20) + foo(300)) + foo(4000)',
            '@r = foo(1) + begin foo(20) + foo(300) end + foo(4000)',
        ],
    ])('calls of a method of the program: %s (#5228)', async (_name, line, written = line) => {
        const withDef = (statement) => `def self.foo(n)\n  return n + 1\nend\n\n${statement}`;
        await expectRoundTrip(converter, target, withDef(written), withDef(line));
    });

    // The call of a method of the program is written where its value is read, so the value of a method in its
    // argument cannot be written there when another line comes between: it is saved (#5239).
    const withFoo = (statement) => `def self.foo(n)\n  return n + 1\nend\n\n${statement}`;
    test.each([
        [
            'another method after the call',
            '@r = foo("ab".reverse.length) + "abc".reverse.length',
            dedent`
                @_ret1 = "ab".reverse
                @r = foo(@_ret1.length) + "abc".reverse.length
            `,
        ],
        [
            'a method in the argument of each call',
            '@r = foo("ab".reverse.length) + foo("abc".reverse.length)',
            dedent`
                @_ret1 = "ab".reverse
                @r = foo(@_ret1.length) + foo("abc".reverse.length)
            `,
        ],
        [
            'two methods after the call',
            '@r = foo("ab".reverse.length) + "abc".reverse.length + "abcde".reverse.length',
            dedent`
                @_ret1 = "ab".reverse
                @_ret4 = foo(@_ret1.length)
                @_ret2 = "abc".reverse
                @_ret3 = "abcde".reverse
                @r = @_ret4 + @_ret2.length + @_ret3.length
            `,
        ],
        [
            'parentheses',
            '@r = foo("ab".reverse.length) + ("abc".reverse.length + 1)',
            dedent`
                @_ret1 = "ab".reverse
                @r = foo(@_ret1.length) + ("abc".reverse.length + 1)
            `,
        ],
        [
            'a call in the argument of a call',
            '@r = foo(foo("ab".reverse.length) + "abc".reverse.length)',
            dedent`
                @_ret1 = "ab".reverse
                @r = foo(foo(@_ret1.length) + "abc".reverse.length)
            `,
        ],
        [
            'a line in parentheses after the call',
            '@r = foo("ab".reverse.length) + (@x = 1; 5)',
            dedent`
                @_ret1 = "ab".reverse
                @_ret2 = foo(@_ret1.length)
                @x = 1
                @r = @_ret2 + 5
            `,
        ],
        [
            'the condition of a while',
            dedent`
                while foo("ab".reverse.length) < "abc".reverse.length
                  move(10)
                end
            `,
            dedent`
                @_ret1 = "ab".reverse
                while foo(@_ret1.length) < "abc".reverse.length
                  move(10)
                  @_ret1 = "ab".reverse
                end
            `,
        ],
    ])('a method in the argument of a call: %s (#5239)', async (_name, line, written) => {
        await expectRoundTrip(converter, target, withFoo(line), withFoo(written));
        // The Ruby made from the blocks comes back as it is.
        const again = makeSpriteTarget();
        await expectRoundTrip(makeConverter(again.target, again.runtime), again.target, withFoo(written));
    });

    test.each([
        '@r = foo("ab".reverse.length)',
        '@r = foo("ab".reverse.length) + 1',
        '@r = foo("ab".reverse.length) + foo(5)',
        '@r = foo(5) + foo("ab".reverse.length)',
        '@r = foo(foo("ab".reverse.length))',
        '@r = "abc".delete(foo("ab".reverse.length))',
        dedent`
            case foo("ab".reverse.length) + "abc".reverse.length
            when 5
              move(1)
            when 6
              move(2)
            end
        `,
    ])('a method in the argument of a call stays when no line comes between: %s (#5239)', async (line) => {
        await expectRoundTrip(converter, target, withFoo(line));
    });

    test('a method in the argument of a call in the subject of a case is written with the call (#5239)', async () => {
        // The call runs before the line that saves the value of the `when`, so it is a line too (#5353)
        await expectRoundTrip(
            converter,
            target,
            withFoo(dedent`
                case foo("ab".reverse.length)
                when "abc".reverse.length
                  move(1)
                end
            `),
            withFoo(dedent`
                @_ret2 = foo("ab".reverse.length)
                @_ret1 = "abc".reverse
                case @_ret2
                when @_ret1.length
                  move(1)
                end
            `),
        );
    });

    test('the copy of an array into a parameter is not a line between (#5239)', async () => {
        const again = makeSpriteTarget();
        await expectRoundTrip(
            makeConverter(again.target, again.runtime, { version: '2' }),
            again.target,
            dedent`
                def foo(n)
                  return n + 1
                end

                def goukei(data)
                  return data[0] + data[1]
                end

                @a = [1, 2]
                @r = foo("ab".reverse.length) + goukei(@a)
            `,
            null,
            { version: '2' },
        );
    });

    test('a call of the method itself that reads the saved value in its argument is not an error (#5239)', async () => {
        // The argument is read before the call runs the statement again.
        await expectRoundTrip(
            converter,
            target,
            dedent`
                def self.f(n)
                  return f("ab".reverse.length) + "abc".reverse.length
                end
            `,
            dedent`
                def self.f(n)
                  @_ret1 = "ab".reverse
                  return f(@_ret1.length) + "abc".reverse.length
                end
            `,
        );
    });

    test('a call of the method itself with two methods in its argument is not an error (#5239)', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
                def self.f(n)
                  return f("ab".reverse.length + "abc".reverse.length)
                end
            `,
            dedent`
                def self.f(n)
                  @_ret1 = "ab".reverse
                  @_ret2 = "abc".reverse
                  return f(@_ret1.length + @_ret2.length)
                end
            `,
        );
    });

    test('a call of the method itself in parentheses after another call of it is an error (#5228)', async () => {
        const code = dedent`
            def self.fib(n)
              return fib(n - 1) + (fib(n - 2))
            end
        `;
        expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].text).toContain('calls "fib" in "fib" after another method call');
    });

    test('a call of the method itself after a line in parentheses that has read its values is not an error (#5228)', async () => {
        const code = dedent`
            def self.foo(n)
              return n + 1
            end

            def self.f(n)
              return 1 + (@x = foo(1) + foo(2); f(n - 1))
            end
        `;
        await converter.targetCodeToBlocks(target, code);
        expect(converter.errors).toEqual([]);
    });

    test('a line with two return values takes only the method just before it', () => {
        // Blocks made on the screen: both reporters give the value of "cd".reverse, so the Ruby must not
        // read as `"cd".reverse + "ab".reverse`.
        RubyGenerator.requires_ = {};
        RubyGenerator.prepares_ = {};
        const code = RubyGenerator.finishTargets('"ab".reverse\n"cd".reverse\nsay(_rv_ + _rv_)\n', {});
        expect(code).toBe('"ab".reverse\nsay("cd".reverse + _rv_)\n');
    });

    test('the Ruby made from the blocks gives the same blocks', async () => {
        const code = 'say(("ab" * 3).length + "cd".reverse.length)';
        const ruby = await rubyToBlocksToRuby(converter, target, code);
        const first = blockTrees(target);

        const again = makeSpriteTarget();
        const converter2 = makeConverter(again.target, again.runtime);
        expect(await rubyToBlocksToRuby(converter2, again.target, ruby)).toBe(ruby);
        expect(blockTrees(again.target)).toEqual(first);
    });
});

const costume = {
    name: 'costume1',
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};
const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Two return values in one statement when the blocks run (#1725)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('each call gives its own value', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        const code = [
            'def self.foo(n)',
            '  return n + 1',
            'end',
            '',
            // The method calls itself after it read the values saved in its argument (#5239).
            'def self.f(n)',
            '  if n > 5',
            '    return 1',
            '  end',
            '  return n + f("ab".reverse.length + "abc".reverse.length + n)',
            'end',
            '',
            'def self.g(n)',
            '  if n > 5',
            '    return 1',
            '  end',
            '  return g(("ab" * (n + 1)).length) + ("abc" * (n + 1)).length',
            'end',
            '',
            'when_flag_clicked do',
            '  @length = ("ab" * 3).length + "cd".reverse.length',
            '  @chain = ("ab" * 2).length + "cd".reverse.upcase.length',
            '  @s = "a"',
            // The loop checks the condition with the values of each check (the calls are made again
            // at the end of the body, and saved again).
            '  while @s.reverse.length + @s.upcase.length < 7',
            '    @s = @s + "a"',
            '  end',
            '  @loop_length = @s.length',
            '  @nested = "ab".reverse + ("cd".reverse + "ef".reverse)',
            '  @nested_length = "ab".reverse.length + ("abc".reverse.length + "abcd".reverse.length)',
            '  @pairs = ("ab".reverse + "cd".reverse) + ("ef".reverse + "gh".reverse)',
            '  @t = "a"',
            '  while (@t.reverse.length + @t.upcase.length) + (@t.reverse.length + @t.upcase.length) < 13',
            '    @t = @t + "a"',
            '  end',
            '  @t_length = @t.length',
            '  case "ab".reverse + ("cd".reverse + "ef".reverse)',
            '  when "x"',
            '    @case = 1',
            '  when "badcfe"',
            '    @case = 2',
            '  end',
            '  @calls = foo(1) + (foo(20) + foo(300))',
            '  @call_pairs = (foo(1) + foo(20)) + (foo(300) + foo(4000))',
            '  @call_lines = foo(1) + (@u = foo(20) + foo(300); foo(4000))',
            '  @arg = foo("ab".reverse.length) + "abc".reverse.length',
            '  @args = foo("ab".reverse.length) + foo("abc".reverse.length)',
            '  @arg_and_two = foo("ab".reverse.length) + "abc".reverse.length + "abcde".reverse.length',
            '  @recursive_two = f(0)',
            '  @recursive_arg = g(0)',
            'end',
        ].join('\n');
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();

        vm.start();
        vm.greenFlag();
        await sleep(300);

        const value = (name) => sprite.lookupVariableByNameAndType(name, '').value;
        expect(value('length')).toBe(8);
        expect(value('chain')).toBe(6);
        expect(value('loop_length')).toBe(4);
        // Values inside and outside parentheses (#5228).
        expect(value('nested')).toBe('badcfe');
        expect(value('nested_length')).toBe(9);
        expect(value('pairs')).toBe('badcfehg');
        expect(value('t_length')).toBe(4);
        expect(value('case')).toBe('2');
        expect(value('calls')).toBe(324);
        expect(value('call_pairs')).toBe(4325);
        expect(value('call_lines')).toBe(4003);
        // A method in the argument of a call (#5239).
        expect(value('arg')).toBe(6);
        expect(value('args')).toBe(7);
        expect(value('arg_and_two')).toBe(11);
        expect(value('recursive_two')).toBe(6);
        expect(value('recursive_arg')).toBe(13);
    }, 20000);

    test('a line in parentheses in the condition of a loop saves in the same variables at each check (#5228)', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        // The value of the condition is 7 + @i. `foo` in the line before makes its variable used by no other line.
        const code = [
            'def self.foo(n)',
            '  return n + 1',
            'end',
            '',
            'when_flag_clicked do',
            '  @i = 0',
            '  while @i + (@v = "abc".reverse.length + foo(1); "ab".reverse.length + "abcde".reverse.length) < 9',
            '    @i += 1',
            '  end',
            'end',
        ].join('\n');
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();

        vm.start();
        vm.greenFlag();
        await sleep(300);

        expect(sprite.lookupVariableByNameAndType('i', '').value).toBe(2);
    }, 20000);
});

describe('Saved return values of the stage and of a method (#1725)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('a sprite skips the names of the stage, and a method does not overwrite the values', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        const stage = vm.runtime.getTargetForStage();
        vm.setEditingTarget(stage.id);
        // `@_ret1` of the stage is a variable for all sprites.
        const stageCode = ['when_flag_clicked do', '  @s = ("ab" * 2).length + "c".reverse.length', 'end'].join('\n');
        const stageConverter = await targetCodeToBlocks(vm, stage, stageCode, null, { version: '2' });
        expect(stageConverter.errors).toEqual([]);
        await stageConverter.apply();

        vm.setEditingTarget(sprite.id);
        const code = [
            'def self.foo',
            '  @y = ("x" * 5).length + "y".reverse.length',
            '  return 1',
            'end',
            'when_flag_clicked do',
            '  @v = ("ab" * 3).length + "cd".reverse.length + foo',
            // The calls of the condition made again at the end of the body save in the same variables.
            '  @w = "a"',
            '  while @w.reverse.length + foo < "abcd".reverse.length',
            '    @w = @w + "a"',
            '  end',
            '  @w_length = @w.length',
            'end',
        ].join('\n');
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();

        vm.start();
        vm.greenFlag();
        await sleep(300);

        expect(stage.lookupVariableByNameAndType('s', '').value).toBe(5);
        expect(sprite.lookupVariableByNameAndType('y', '').value).toBe(6);
        expect(sprite.lookupVariableByNameAndType('v', '').value).toBe(9);
        expect(sprite.lookupVariableByNameAndType('w_length', '').value).toBe(3);
    }, 20000);
});
