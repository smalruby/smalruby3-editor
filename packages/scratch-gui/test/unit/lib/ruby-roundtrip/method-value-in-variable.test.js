// === Smalruby: This file is Smalruby-specific (a text joined to a variable set to the value of a method, issue #5357) ===
/**
 * `foo("q") + "-"` joins, but `@w = foo("q")` and `@w + "-"` was the wrong instruction: the variable was
 * counted as set to something else than a String. Nothing tells what a method of the program returns, so a
 * text literal decides that `+` joins, and every other `+` stays the number `+`.
 */
import VM from '@smalruby/scratch-vm';
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import { setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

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
const indent = (text) => text.replace(/^(?=.)/gm, '  ');

// The lines, and the values that Ruby gives
const JOINED = [
    ['an instance variable', '@w = foo("q")\n@r = @w + "-"', { r: 'q-' }],
    ['a global variable', '$w = foo("q")\n@r = $w + "!"', { r: 'q!' }],
    ['a local variable', 'w = foo("q")\n@r = w + "-"', { r: 'q-' }],
    ['a method that returns a text', '@w = bar("q")\n@r = @w + "-"', { r: 'aq-' }],
    ['self.foo', '@w = self.foo("q")\n@r = @w + "-"', { r: 'q-' }, '@w = foo("q")\n@r = @w + "-"'],
    ['+= of an instance variable', '@w = foo("q")\n@w += "-"', { w: 'q-' }],
    ['+= of a global variable', '$w = foo("q")\n$w += "-"\n@r = $w', { r: 'q-' }],
    ['+= of a local variable', 'w = foo("q")\nw += "-"\n@r = w', { r: 'q-' }],
    ['+= of a text that reads as a number', '@w = foo("q")\n@w += "12"', { w: 'q12' }],
    ['+= of the value of a method after a text', '@w = foo("q")\n@w += "-"\n@w += foo("r")', { w: 'q-r' }],
    ['a copy of the variable', '@w = foo("q")\n@v = @w\n@r = @v + "-"', { r: 'q-' }],
    ['a copy of a local variable', 'w = foo("q")\nv = w\nv += "-"\n@r = v', { r: 'q-' }],
    ['three values', '@w = foo("q")\n@r = @w + "-" + @w', { r: 'q-q' }],
    ['a variable set to a number before', '@w = 0\n@w = foo("q")\n@r = @w + "-"', { r: 'q-' }],
    ['+= of a variable set to a number before', '@w = 0\n@w = foo("q")\n@w += "-"', { w: 'q-' }],
    ['reverse of the variable', '@w = foo("qa")\n@v = @w.reverse\n@r = @v + "-"', { r: 'aq-' }],
    [
        'reverse of the variable and of a text',
        '@w = foo("qa")\n@v = @w.reverse\n@r = @v + "cd".reverse',
        { r: 'aqdc' },
    ],
    [
        'the value set in each branch',
        'if foo(1) == 1\n  @w = foo("q")\nelse\n  @w = bar("q")\nend\n@r = @w + "-"',
        { r: 'q-' },
    ],
];
// A string with `#{...}` is a string literal too, although it is made into blocks (issue #5366)
const JOINED_WITH_INTERPOLATION = [
    ['the value of a method', '@x = 1\n@r = foo("q") + "#{@x}x"', { r: 'q1x' }],
    ['a variable set to the value of a method', '@x = 1\n@w = foo("q")\n@r = @w + "#{@x}x"', { r: 'q1x' }],
    ['a global variable', '@x = 1\n$w = foo("q")\n@r = $w + "#{@x}x"', { r: 'q1x' }],
    ['a local variable', '@x = 1\nw = foo("q")\n@r = w + "#{@x}x"', { r: 'q1x' }],
    ['+= of an instance variable', '@x = 1\n@w = foo("q")\n@w += "#{@x}x"', { w: 'q1x' }],
    ['+= of a local variable', '@x = 1\nw = foo("q")\nw += "#{@x}x"\n@r = w', { r: 'q1x' }],
    ['a variable that the code never sets', '@x = 1\n@r = @u + "#{@x}x"', { r: '01x' }],
    ['a value alone', '@x = 1\n@w = foo("q")\n@r = @w + "#{@x}"', { r: 'q1' }],
    ['a text first', '@x = 1\n@w = foo("q")\n@r = @w + "a#{@x}"', { r: 'qa1' }],
    ['three values', '@x = 1\n@w = foo("q")\n@r = @w + "#{@x}x" + @w', { r: 'q1xq' }],
];
const ADDED = [
    ['a number', '@w = foo(1)\n@r = @w + 1', { r: 2 }],
    ['the value of a method', '@w = foo(1)\n@r = @w + foo(2)', { r: 3 }],
    ['two variables', '@w = foo(1)\n@v = foo(2)\n@r = @w + @v', { r: 3 }],
    ['+= of a number', '@w = foo(1)\n@w += 1', { w: 2 }],
    ['+= of the value of a method', '@w = foo(1)\n@w += foo(2)', { w: 3 }],
    ['+= of a local variable', 'w = foo(1)\nw += 1\n@r = w', { r: 2 }],
    ['a copy', '@w = foo(1)\n@v = @w\n@r = @v + 1', { r: 2 }],
];
// Only a string written on the right tells that `+` joins
const ADDED_WITH_TEXT = [
    ['to_s', '@x = 1\n@w = foo(2)\n@r = @w + @x.to_s'],
    ['a variable set to a string with #{...}', '@x = 1\n@s = "#{@x}"\n@w = foo(2)\n@r = @w + @s'],
];
const WRONG = [
    ['a number', '@w = 5\n@r = @w + "-"'],
    ['+= of a number', '@w = 5\n@w += "-"'],
    ['a number after the value of a method', '@w = foo("q")\n@w = 5\n@r = @w + "-"'],
    ['the value of a method, then a number is added', '@w = foo(1)\n@w += 1\n@r = @w + "-"'],
    ['a sum of the values of methods', '@w = foo(1) + foo(2)\n@r = @w + "-"'],
    ['a number, and #{...}', '@x = 1\n@w = 5\n@r = @w + "#{@x}x"'],
    ['+= of a number, and #{...}', '@x = 1\n@w = 5\n@w += "#{@x}x"'],
    ['+= of a local variable set to a number, and #{...}', '@x = 1\nw = 5\nw += "#{@x}x"'],
    ['a number literal, and #{...}', '@x = 1\n@r = 5 + "#{@x}x"'],
];

describe('Ruby Roundtrip: a text joined to a variable set to the value of a method (#5357)', () => {
    let vm;

    beforeEach(() => setupRubyGenerator());

    const quit = () => {
        if (!vm) return;
        vm.stopAll();
        vm.runtime.quit();
        vm = null;
    };
    afterEach(quit);

    const convert = async (code, version) => {
        quit();
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        return { sprite, converter: await targetCodeToBlocks(vm, sprite, code, null, { version }) };
    };

    /**
     * Convert a Ruby program, make the Ruby from its blocks and run it.
     * @param {string} code - The Ruby.
     * @param {string} version - The version of Ruby.
     * @returns {Promise<object>} `ruby`, `opcodes` of the blocks and `values` of the variables.
     */
    const run = async (code, version) => {
        const { sprite, converter } = await convert(code, version);
        expect(converter.errors).toEqual([]);
        await converter.apply();
        RubyGenerator.currentTarget = sprite;
        const ruby = RubyGenerator.targetToCode(sprite, { version }).trim();
        const opcodes = Object.values(sprite.blocks._blocks).map((b) => b.opcode);
        vm.start();
        vm.greenFlag();
        for (let i = 0; i < 40 && vm.runtime.threads.length > 0; i++) await sleep(20);
        const values = Object.fromEntries(
            Object.values(sprite.variables)
                .filter((v) => v.type === '')
                .map((v) => [v.name, String(v.value)]),
        );
        return { ruby, opcodes, values };
    };
    const texts = (values) =>
        Object.fromEntries(Object.entries(values).map(([name, value]) => [name, String(value)]));

    describe.each(['1', '2'])('version %s', (version) => {
        const self = version === '1' ? 'self.' : '';
        const hat = version === '1' ? 'self.when(:flag_clicked) do' : 'when_flag_clicked do';
        const foo = `def ${self}foo(n)\n  return n\nend`;
        const bar = `def ${self}bar(n)\n  return "a" + n\nend`;
        const programOf = (body, methods = [foo, bar]) => `${methods.join('\n\n')}\n\n${hat}\n${indent(body)}\nend`;

        const expectSame = async (code, values, ruby = code) => {
            const first = await run(code, version);
            expect(first.values).toMatchObject(texts(values));
            expect(first.ruby).toBe(ruby);
            const second = await run(first.ruby, version);
            expect(second.values).toMatchObject(texts(values));
            expect(second.ruby).toBe(ruby);
            return first;
        };

        test.each([
            ...JOINED,
            ...JOINED_WITH_INTERPOLATION.map(([name, ...rest]) => [`#{...} after ${name}`, ...rest]),
        ])(
            'joined: %s',
            async (_name, code, values, ruby = code) => {
                const { opcodes } = await expectSame(programOf(code), values, programOf(ruby));
                expect(opcodes).not.toContain('operator_add');
                expect(opcodes).not.toContain('data_changevariableby');
            },
            20000,
        );

        test.each(ADDED)(
            'added as before: %s',
            async (_name, code, values) => {
                // Without `bar`, which joins
                const { opcodes } = await expectSame(programOf(code, [foo]), values);
                expect(opcodes).not.toContain('operator_join');
            },
            20000,
        );

        test.each(ADDED_WITH_TEXT)(
            'added as before: %s',
            async (_name, code) => {
                const { opcodes } = await expectSame(programOf(code, [foo]), { r: 3 });
                expect(opcodes).toContain('operator_add');
            },
            20000,
        );

        test.each(WRONG)('an error as before: %s', async (_name, code) => {
            const { converter } = await convert(programOf(code), version);
            expect(converter.errors).toHaveLength(1);
        });

        test('read in a method written before the variable is set', async () => {
            const baz = `def ${self}baz(n)\n  @r = @w + n\n  @r = @w + "-"\nend`;
            await expectSame(programOf('@w = foo("q")\nbaz(1)', [foo, baz]), { r: 'q-' });
        }, 20000);

        test('#{...} after a parameter', async () => {
            const baz = `def ${self}baz(n)\n  @r = n + "#{@x}x"\nend`;
            await expectSame(programOf('@x = 1\nbaz("q")', [baz]), { r: 'q1x' });
        }, 20000);

        test('a method whose last line is the value', async () => {
            const last = `def ${self}foo(n)\n  n\nend`;
            const { converter } = await convert(programOf('@w = foo("q")\n@r = @w + "-"', [last]), version);
            expect(converter.errors).toEqual([]);
        });
    });

    test('#{...} after an item of a list', async () => {
        const code = 'when_flag_clicked do\n  @x = 1\n  @a = ["q"]\n  @r = @a[0] + "#{@x}x"\nend';
        const { ruby, values } = await run(code, '2');
        expect(values.r).toBe('q1x');
        expect(ruby).toBe(code);
    });

    test.each([
        ['in the script', ['@w = foo("q")', '@r = @w + "-"'], ''],
        ['a copy', ['@w = foo("q")', '@v = @w', '@r = @v + "-"'], ''],
        ['in a method', ['@w = foo("q")', 'baz(1)'], 'def baz(n)\n  @r = @w + "-"\nend'],
        ['+= in a method', ['@w = foo("q")', 'baz(1)'], 'def baz(n)\n  @w += "-"\n  @r = @w\nend'],
        ['an attribute', ['self.w = foo("q")', '@r = self.w + "-"'], '', 'attr_accessor :w'],
        // The 0 of `initialize` does not hide the texts that the code sets the variable to
        ['a text, read in a method', ['@w = "q"', 'baz(1)'], 'def baz(n)\n  @r = @w + "-"\nend'],
    ])(
        'a class: %s',
        async (_name, lines, method, attr = '') => {
            const parts = [
                attr,
                'def foo(n)\n  return n\nend',
                method,
                `when_flag_clicked do\n${indent(lines.join('\n'))}\nend`,
            ].filter(Boolean);
            // The Ruby made from the blocks sets the variables to 0 in `initialize`
            const first = await run(`class Sprite1\n${indent(parts.join('\n\n'))}\nend`, '2');
            expect(first.values.r).toBe('q-');
            const second = await run(first.ruby, '2');
            expect(second.values.r).toBe('q-');
            const third = await run(second.ruby, '2');
            expect(third.ruby).toBe(second.ruby);
        },
        20000,
    );

    test('a class: two texts, read in a method', async () => {
        const program = (initialize) =>
            [
                'class Sprite1',
                ...initialize,
                '  def baz(n)\n    @r = @w + @v\n  end\n',
                '  when_flag_clicked do\n    @w = "q"\n    @v = "-"\n    baz(1)\n  end\nend',
            ].join('\n');
        // As without `initialize`, and as in Ruby
        for (const initialize of [[], ['  def initialize\n    @w = 0\n    @v = 0\n  end\n']]) {
            const { values } = await run(program(initialize), '2');
            expect(values.r).toBe('q-');
        }
    });

    test('a class: an attribute set only to numbers is a number', async () => {
        const program = (line) =>
            [
                'class Sprite1\n  attr_accessor :w\n',
                '  def initialize\n    @w = 0\n  end\n',
                `  def baz(n)\n    ${line}\n  end\n`,
                '  when_flag_clicked do\n    self.w = 5\n    baz(1)\n  end\nend',
            ].join('\n');
        const { converter } = await convert(program('@r = @w + "-"'), '2');
        expect(converter.errors).toHaveLength(1);
        const { values } = await run(program('@r = @w + 1'), '2');
        expect(values.r).toBe('6');
    });

    test('a class: a variable that only initialize sets to a number is a number', async () => {
        const program = (line) =>
            `class Sprite1\n  def initialize\n    @w = 5\n  end\n\n  when_flag_clicked do\n    ${line}\n  end\nend`;
        const { converter } = await convert(program('@r = @w + "-"'), '2');
        expect(converter.errors).toHaveLength(1);
        const { values } = await run(program('@r = @w + 1'), '2');
        expect(values.r).toBe('6');
    });

    test('a class: the value of super', async () => {
        const code = dedent`
            module Counter
              def count(n)
                return n
              end
            end

            class Sprite1
              include Counter

              def count(n)
                w = super(n)
                return w + "-"
              end

              when_flag_clicked do
                @r = count("q")
              end
            end
        `;
        const first = await run(code, '2');
        expect(first.values.r).toBe('q-');
        const second = await run(first.ruby, '2');
        expect(second.values.r).toBe('q-');
    }, 20000);
});
