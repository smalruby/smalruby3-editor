// === Smalruby: This file is Smalruby-specific (a method of the program between two kept values, issue #5353) ===
/**
 * The call of a method of the program is written where its value is read. When a line of the same statement
 * (`@_ret2 = @x.upcase`) runs after the call, the line was written before it, and the Ruby made from the blocks,
 * when converted again, called the method later than the first blocks did. The value of such a call is written in
 * a line of its own now (`@_ret3 = foo(0)`).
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

// `foo` and `bar` change the variable that the methods around their calls read
const methodsOf = (version) => {
    const self = version === '1' ? 'self.' : '';
    return dedent`
        def ${self}foo(n)
          @x = @x + "z"
          return n
        end

        def ${self}bar(n)
          @x = @x + "yy"
          return n + 1
        end
    `;
};

// The Ruby, the Ruby made from its blocks (the same when it is left out), and the values that Ruby gives
const CASES = [
    {
        name: 'the example of the issue',
        code: `
            @x = "a"
            @y = @x.reverse.length + foo(0) + @x.upcase.length
        `,
        ruby: `
            @x = "a"
            @_ret1 = @x.reverse
            @_ret3 = foo(0)
            @_ret2 = @x.upcase
            @y = @_ret1.length + @_ret3 + @_ret2.length
        `,
        values: { y: 3 },
    },
    {
        name: 'a call before both of the values',
        code: `
            @x = "a"
            @y = foo(0) + @x.reverse.length + @x.upcase.length
        `,
        ruby: `
            @x = "a"
            @_ret3 = foo(0)
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            @y = @_ret3 + @_ret1.length + @_ret2.length
        `,
        values: { y: 4 },
    },
    {
        name: 'two calls of a method: the one after the lines stays in its place',
        code: `
            @x = "a"
            @y = @x.reverse.length + foo(10) + @x.upcase.length + foo(100)
        `,
        ruby: `
            @x = "a"
            @_ret1 = @x.reverse
            @_ret3 = foo(10)
            @_ret2 = @x.upcase
            @y = @_ret1.length + @_ret3 + @_ret2.length + foo(100)
        `,
        values: { x: 'azz', y: 113 },
    },
    {
        name: 'a call in the argument of a call',
        code: `
            @x = "a"
            @y = @x.reverse.length + bar(foo(10)) + @x.upcase.length
        `,
        ruby: `
            @x = "a"
            @_ret1 = @x.reverse
            @_ret3 = bar(foo(10))
            @_ret2 = @x.upcase
            @y = @_ret1.length + @_ret3 + @_ret2.length
        `,
        values: { y: 16 },
    },
    {
        name: 'the lines in the argument of a call',
        code: `
            @x = "a"
            @y = bar(foo(10) + @x.reverse.length + @x.upcase.length)
        `,
        ruby: `
            @x = "a"
            @_ret3 = foo(10)
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            @y = bar(@_ret3 + @_ret1.length + @_ret2.length)
        `,
        values: { x: 'azyy', y: 15 },
    },
    {
        name: 'a line in parentheses after a call',
        code: `
            @x = "a"
            @y = foo(10) + (@z = @x; 5)
        `,
        ruby: `
            @x = "a"
            @_ret1 = foo(10)
            @z = @x
            @y = @_ret1 + 5
        `,
        values: { y: 15, z: 'az' },
    },
    {
        name: 'the condition of an if',
        code: `
            @x = "a"
            if foo(5) == 5 && @x.reverse.length + @x.upcase.length == 4
              @y = 1
            else
              @y = 2
            end
        `,
        ruby: `
            @x = "a"
            @_ret3 = foo(5)
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            if @_ret3 == 5 && @_ret1.length + @_ret2.length == 4
              @y = 1
            else
              @y = 2
            end
        `,
        values: { y: 1 },
    },
    {
        name: 'the subject of a case',
        code: `
            @x = "a"
            case foo(4)
            when @x.reverse.length + @x.upcase.length
              @y = 1
            else
              @y = 2
            end
        `,
        ruby: `
            @x = "a"
            @_ret3 = foo(4)
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            case @_ret3
            when @_ret1.length + @_ret2.length
              @y = 1
            else
              @y = 2
            end
        `,
        values: { y: 1 },
    },
    ...['while', 'begin'].map((keyword) => {
        const isBegin = keyword === 'begin';
        const loop = (before, condition, inBody) => `
            @x = "a"
            @n = 0${isBegin ? '' : before}
            ${isBegin ? 'begin' : `while ${condition}`}
              @n += 1${inBody}
            end${isBegin ? ` while ${condition}` : ''}
            @done = 1
        `;
        const lines = (space) =>
            ['@_ret1 = @x.reverse', '@_ret3 = foo(0)', '@_ret2 = @x.upcase']
                .map((line) => `\n${' '.repeat(space)}${line}`)
                .join('');
        return {
            name: `the condition of ${isBegin ? 'begin ... end while' : 'while'}`,
            code: loop('', '@x.reverse.length + foo(0) + @x.upcase.length < 8', ''),
            ruby: loop(lines(12), '@_ret1.length + @_ret3 + @_ret2.length < 8', lines(14)),
            values: { n: isBegin ? 4 : 3, x: 'azzzz', done: '1' },
        };
    }),
    {
        name: 'a call in the argument of a call in the condition of a loop',
        code: `
            @x = "a"
            @n = 0
            until bar(foo(0) + @x.reverse.length + @x.upcase.length) > 9
              @n += 1
            end
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            @_ret3 = foo(0)
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            until bar(@_ret3 + @_ret1.length + @_ret2.length) > 9
              @n += 1
              @_ret3 = foo(0)
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        values: { n: 1, x: 'azyyzyy', done: '1' },
    },
    {
        name: 'a call whose argument is a call in the condition of a loop',
        code: `
            @x = "a"
            @n = 0
            while bar(foo(0)) + @x.reverse.length + @x.upcase.length < 20
              @n += 1
            end
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            @_ret3 = bar(foo(0))
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            while @_ret3 + @_ret1.length + @_ret2.length < 20
              @n += 1
              @_ret3 = bar(foo(0))
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        values: { n: 2, done: '1' },
    },
    {
        name: 'the condition of an elsif',
        code: `
            @x = "a"
            if @x == "b"
              @y = 1
            elsif foo(5) + @x.reverse.length + @x.upcase.length == 9
              @y = 2
            end
        `,
        ruby: `
            @x = "a"
            if @x == "b"
              @y = 1
            else
              @_ret3 = foo(5)
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
              if @_ret3 + @_ret1.length + @_ret2.length == 9
                @y = 2
              end
            end
        `,
        values: { y: 2 },
    },
    {
        name: 'the value of a return',
        code: `
            @x = "a"
            @y = both(0)
        `,
        methods: ['return @x.reverse.length + foo(n) + @x.upcase.length'],
        rubyMethods: [
            '@_ret1 = @x.reverse',
            '@_ret3 = foo(n)',
            '@_ret2 = @x.upcase',
            'return @_ret1.length + @_ret3 + @_ret2.length',
        ],
        values: { y: 3 },
    },
    {
        name: 'the last line of a method',
        code: `
            @x = "a"
            @y = both(0)
        `,
        methods: ['@x.reverse.length + foo(n) + @x.upcase.length'],
        rubyMethods: [
            '@_ret1 = @x.reverse',
            '@_ret3 = foo(n)',
            '@_ret2 = @x.upcase',
            '@_ret1.length + @_ret3 + @_ret2.length',
        ],
        values: { y: 3 },
    },
    {
        name: 'the items of an array',
        code: `
            @x = "a"
            @a = [@x.reverse, foo(0), @x.upcase]
            @y = @a.join("")
        `,
        ruby: `
            @x = "a"
            @_ret1 = @x.reverse
            @_ret3 = foo(0)
            @_ret2 = @x.upcase
            @a = [@_ret1, @_ret3, @_ret2]
            @y = @a.join("")
        `,
        versions: ['2'],
        values: { y: 'a0AZ' },
    },
    {
        name: 'the items of an array without a line after the call',
        code: `
            @x = "a"
            @a = [1, foo(0), 2]
            @y = @a.join("")
        `,
        versions: ['2'],
        values: { y: '102' },
    },
    {
        name: 'an array given to a call in the condition of a loop',
        code: `
            @x = "a"
            @n = 0
            @a = [1, 2]
            while count(@a) + @x.reverse.length + @x.upcase.length < 9
              @n += 1
            end
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            @a = [1, 2]
            @_ret3 = count(@a)
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            while @_ret3 + @_ret1.length + @_ret2.length < 9
              @n += 1
              @_ret3 = count(@a)
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        extra: 'def count(data)\n  @x = @x + "z"\n  return data.length\nend',
        versions: ['2'],
        values: { n: 2, done: '1' },
    },
    // The subject of a `case` is calculated before the values of the `when`s
    {
        name: 'a method of a string in the subject of a case before a call in a when',
        code: `
            @x = "a"
            case @x.reverse
            when foo("q") + @x.upcase.reverse + @x.reverse
              @y = 2
            when "a"
              @y = 1
            else
              @y = 3
            end
        `,
        ruby: `
            @x = "a"
            @_ret1 = @x.reverse
            @_ret4 = foo("q")
            @_ret2 = @x.upcase.reverse
            @_ret3 = @x.reverse
            case @_ret1
            when @_ret4 + @_ret2 + @_ret3
              @y = 2
            when "a"
              @y = 1
            else
              @y = 3
            end
        `,
        values: { x: 'az', y: 1 },
    },
    {
        name: 'a call and a method in the subject of a case before a call in a when',
        code: `
            @x = "a"
            case foo(1) + @x.reverse.length
            when bar(1) + @x.upcase.length + @x.reverse.length
              @y = 2
            when 3
              @y = 1
            else
              @y = 3
            end
        `,
        ruby: `
            @x = "a"
            @_ret4 = foo(1)
            @_ret1 = @x.reverse
            @_ret5 = bar(1)
            @_ret2 = @x.upcase
            @_ret3 = @x.reverse
            case @_ret4 + @_ret1.length
            when @_ret5 + @_ret2.length + @_ret3.length
              @y = 2
            when 3
              @y = 1
            else
              @y = 3
            end
        `,
        values: { x: 'azyy', y: 1 },
    },
    {
        name: 'a method in the subject of a case before a line in parentheses in a when',
        code: `
            @x = "a"
            case @x.upcase.reverse
            when (@x = "b"; "q")
              @y = 2
            when "A"
              @y = 1
            else
              @y = 3
            end
        `,
        ruby: `
            @x = "a"
            @_ret1 = @x.upcase.reverse
            @x = "b"
            case @_ret1
            when "q"
              @y = 2
            when "A"
              @y = 1
            else
              @y = 3
            end
        `,
        values: { x: 'b', y: 1 },
    },
    {
        name: 'a call in the argument of a method in the subject of a case before the lines of a when',
        code: `
            @x = "aq"
            case @x.delete(foo("q"))
            when @x.upcase + @x.reverse
              @y = 2
            when "az"
              @y = 1
            else
              @y = 3
            end
        `,
        ruby: `
            @x = "aq"
            @_ret4 = foo("q")
            @_ret2 = @x.upcase
            @_ret3 = @x.reverse
            case @x.delete(@_ret4)
            when @_ret2 + @_ret3
              @y = 2
            when "az"
              @y = 1
            else
              @y = 3
            end
        `,
        values: { x: 'aqz', y: 1 },
    },
    {
        name: 'a call in the argument of a method in the subject of a case',
        code: `
            @x = "aq"
            case @x.delete(foo("q"))
            when "az"
              @y = 1
            else
              @y = 3
            end
        `,
        values: { x: 'aqz', y: 1 },
    },
    // The Ruby with the line of the call can be converted
    {
        name: 'a call joined with a text after a line',
        code: `
            @x = "a"
            @y = foo("q") + "-" + @x.reverse + @x.upcase
        `,
        ruby: `
            @x = "a"
            @_ret3 = foo("q")
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            @y = @_ret3 + "-" + @_ret1 + @_ret2
        `,
        values: { y: 'q-zaAZ' },
    },
    // No line is written after the calls: they stay where they were
    ...[
        ['a number after a call', '@y = foo(0) + 1', 1],
        ['one method after a call', '@y = foo(0) + @x.upcase.length', 2],
        ['two calls', '@y = foo(1) + bar(foo(2))', 4],
        ['a call after the only line', '@y = (@z = 1; 5) + foo(0)', 5, '@z = 1\n@y = 5 + foo(0)'],
    ].map(([name, line, y, ruby = line]) => ({
        name,
        code: `@x = "a"\n${line}`,
        ruby: `@x = "a"\n${ruby}`,
        values: { y },
    })),
];

describe('Ruby Roundtrip: a method of the program between two kept values (#5353)', () => {
    let vm;

    beforeEach(() => setupRubyGenerator());

    const quit = () => {
        if (!vm) return;
        vm.stopAll();
        vm.runtime.quit();
        vm = null;
    };
    afterEach(quit);

    /**
     * Convert a Ruby program, make the Ruby from its blocks and run it.
     * @param {string} code - The Ruby.
     * @param {string} version - The version of Ruby.
     * @returns {Promise<object>} `ruby` and `values` of the variables.
     */
    const run = async (code, version) => {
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
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        RubyGenerator.currentTarget = sprite;
        const ruby = RubyGenerator.targetToCode(sprite, { version }).trim();
        vm.start();
        vm.greenFlag();
        // A loop that never ends is stopped after a while
        for (let i = 0; i < 40 && vm.runtime.threads.length > 0; i++) await sleep(20);
        const values = Object.fromEntries(
            Object.values(sprite.variables)
                .filter((v) => v.type === '')
                .map((v) => [v.name, v.value]),
        );
        return { ruby, values };
    };

    describe.each(['1', '2'])('version %s', (version) => {
        const programOf = (body, { extra, methods }) => {
            const self = version === '1' ? 'self.' : '';
            const both = methods && `def ${self}both(n)\n${indent(methods.join('\n'))}\nend`;
            const hat = version === '1' ? 'self.when(:flag_clicked) do' : 'when_flag_clicked do';
            return `${[methodsOf(version), extra, both].filter(Boolean).join('\n\n')}\n\n${hat}\n${indent(dedent(body))}\nend`;
        };
        const numbers = (values) =>
            Object.fromEntries(Object.entries(values).map(([name, value]) => [name, String(value)]));

        const cases = CASES.filter(({ versions = ['1', '2'] }) => versions.includes(version));
        test.each(cases.map((one) => [one.name, one]))(
            '%s',
            async (_name, { code, ruby = code, extra, methods, rubyMethods, values }) => {
                const first = await run(programOf(code, { extra, methods }), version);
                expect(numbers(first.values)).toMatchObject(numbers(values));
                const second = await run(first.ruby, version);
                expect(numbers(second.values)).toMatchObject(numbers(values));

                expect(first.ruby).toBe(programOf(ruby, { extra, methods: rubyMethods }));
                expect(second.ruby).toBe(first.ruby);
            },
            20000,
        );

        test('a saved project is written in the same way', async () => {
            const { code, ruby } = CASES[0];
            await run(programOf(code, {}), version);
            const project = vm.toJSON();
            quit();
            vm = new VM();
            await vm.loadProject(project);
            const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
            RubyGenerator.currentTarget = sprite;
            expect(RubyGenerator.targetToCode(sprite, { version }).trim()).toBe(programOf(ruby, {}));
        });

        test('a loop whose call at the end of the body was removed on the blocks screen calls the method once, as the blocks do', async () => {
            const { code } = CASES.find(({ name }) => name === 'the condition of while');
            await run(programOf(code, {}), version);
            const sprite = vm.editingTarget;
            const { _blocks: blocks } = sprite.blocks;
            const loop = Object.values(blocks).find((b) => b.opcode === 'control_repeat_until');
            let call = blocks[loop.inputs.SUBSTACK.block];
            while (call.opcode !== 'procedures_call') call = blocks[call.next];
            blocks[call.parent].next = call.next;
            blocks[call.next].parent = call.parent;
            delete blocks[call.id];
            sprite.blocks.resetCache();
            const changed = RubyGenerator.targetToCode(sprite, { version }).trim();
            expect(changed).toContain('while @_ret1.length + @_ret3 + @_ret2.length < 8');
            expect(changed.match(/@_ret3 = foo\(0\)/g)).toHaveLength(1);
        });
    });

    test('super between two kept values', async () => {
        const code = dedent`
            module Counter
              def count(n)
                self.x += 10
                return n
              end
            end

            class Sprite1
              include Counter

              def count(n)
                return @a.reverse.length + super(n) + @a.upcase.length
              end

              when_flag_clicked do
                @a = "ab"
                @y = count(10)
              end
            end
        `;
        const first = await run(code, '2');
        expect(Number(first.values.y)).toBe(14);
        expect(first.ruby).toContain('@_ret3 = super(n)');
        const second = await run(first.ruby, '2');
        expect(Number(second.values.y)).toBe(14);
        // `initialize` sets the variables of the sprite, and `@_ret3` is one of them from the second time
        const withoutInitialValues = (ruby) => ruby.replace(/^ *@\w+ = 0\n/gm, '');
        expect(withoutInitialValues(second.ruby)).toBe(withoutInitialValues(first.ruby));
    });
});
