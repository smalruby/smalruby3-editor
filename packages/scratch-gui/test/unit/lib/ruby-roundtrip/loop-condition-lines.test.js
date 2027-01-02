// === Smalruby: This file is Smalruby-specific (the lines of the condition of a loop, issue #5351) ===
/**
 * Some commands of the condition of a loop are written in Ruby as lines before the loop: the values of two
 * methods (`@_ret1 = @x.reverse`) and the lines in `(...)`. They run before every check of the condition, so they
 * are written at the end of the body too. They were left out there, and the Ruby made from the blocks, when
 * converted again, checked the values from before the loop for ever.
 */
import VM from '@smalruby/scratch-vm';
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import { blockTrees, makeConverter, makeSpriteTarget, setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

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

const fooOf = (version) => `def ${version === '1' ? 'self.' : ''}foo(n)\n  return n + 1\nend\n\n`;

// The input of an argument has the id of the argument as its name, which is new in each conversion.
const withoutArgumentIds = (tree) => {
    if (!tree) return tree;
    const isCall = /^procedures_(?:call|prototype)$/.test(tree.opcode);
    const inputs = Object.entries(tree.inputs).map(([name, input], i) => [
        isCall ? `argument${i}` : name,
        withoutArgumentIds(input),
    ]);
    return { ...tree, inputs: Object.fromEntries(inputs), next: withoutArgumentIds(tree.next) };
};

// The Ruby, and the Ruby made from its blocks. `sameBlocks: false` when the calls of the first Ruby run in another
// order than its lines.
const CASES = [
    {
        name: 'until (the example of the issue)',
        code: `
            @x = "ab"
            @n = 0
            until @x.reverse.length + @x.upcase.length > 4
              @x = "abc"
              @n += 1
            end
            @done = 1
        `,
        ruby: `
            @x = "ab"
            @n = 0
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            until @_ret1.length + @_ret2.length > 4
              @x = "abc"
              @n += 1
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        values: { n: 1, done: '1' },
    },
    {
        name: 'while',
        code: `
            @x = "a"
            @n = 0
            while @x.reverse.length + @x.upcase.length < 7
              @x = @x + "a"
              @n += 1
            end
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            while @_ret1.length + @_ret2.length < 7
              @x = @x + "a"
              @n += 1
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        values: { n: 3, done: '1' },
    },
    ...['while', 'until'].map((keyword) => ({
        name: `begin ... end ${keyword}`,
        code: `
            @x = "a"
            @n = 0
            begin
              @x = @x + "a"
              @n += 1
            end ${keyword} @x.reverse.length + @x.upcase.length ${keyword === 'while' ? '<' : '>'} 7
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            begin
              @x = @x + "a"
              @n += 1
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end ${keyword} @_ret1.length + @_ret2.length ${keyword === 'while' ? '<' : '>'} 7
            @done = 1
        `,
        values: { n: 3, done: '1' },
    })),
    {
        name: 'a chain of methods',
        code: `
            @x = "a"
            until @x.reverse.upcase == @x.downcase.upcase + "A"
              @x = "b"
              @x = "b"
              stop("this script")
            end
        `,
        ruby: `
            @x = "a"
            @_ret1 = @x.reverse.upcase
            @_ret2 = @x.downcase.upcase
            until @_ret1 == @_ret2 + "A"
              @x = "b"
              @x = "b"
              stop("this script")
            end
        `,
        values: { x: 'b' },
    },
    {
        name: 'only the call that is not in the line of the condition is written',
        code: `
            @x = "a"
            @n = 0
            while foo(@x.reverse.length) + @x.upcase.length < 8
              @x = @x + "a"
              @n += 1
            end
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            @_ret1 = @x.reverse
            while foo(@_ret1.length) + @x.upcase.length < 8
              @x = @x + "a"
              @n += 1
              @_ret1 = @x.reverse
            end
            @done = 1
        `,
        usesFoo: true,
        values: { n: 3, done: '1' },
    },
    {
        name: 'the same in begin ... end while',
        code: `
            @x = "a"
            @n = 0
            begin
              @x = @x + "a"
              @n += 1
            end while foo(@x.reverse.length) + @x.upcase.length < 8
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            begin
              @x = @x + "a"
              @n += 1
              @_ret1 = @x.reverse
            end while foo(@_ret1.length) + @x.upcase.length < 8
            @done = 1
        `,
        usesFoo: true,
        values: { n: 3, done: '1' },
    },
    ...[false, true].map((isBegin) => ({
        name: `a call between two kept values${isBegin ? ' in begin ... end while' : ''}`,
        code: `
            @x = "a"
            @n = 0
            ${isBegin ? 'begin' : 'while @x.reverse.length + foo(0) + @x.upcase.length < 8'}
              @x = @x + "a"
              @n += 1
            end${isBegin ? ' while @x.reverse.length + foo(0) + @x.upcase.length < 8' : ''}
            @done = 1
        `,
        ruby: isBegin
            ? `
            @x = "a"
            @n = 0
            begin
              @x = @x + "a"
              @n += 1
              @_ret1 = @x.reverse
              @_ret3 = foo(0)
              @_ret2 = @x.upcase
            end while @_ret1.length + @_ret3 + @_ret2.length < 8
            @done = 1
        `
            : `
            @x = "a"
            @n = 0
            @_ret1 = @x.reverse
            @_ret3 = foo(0)
            @_ret2 = @x.upcase
            while @_ret1.length + @_ret3 + @_ret2.length < 8
              @x = @x + "a"
              @n += 1
              @_ret1 = @x.reverse
              @_ret3 = foo(0)
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        usesFoo: true,
        sameBlocks: false,
        values: { n: 3, done: '1' },
    })),
    ...[
        ['the condition', '@x.reverse.length + @x.upcase.length', '@_ret3.length + @_ret4.length', '', '@_ret5'],
        [
            'the condition with a call',
            '@x.reverse.length + foo(0) + @x.upcase.length',
            '@_ret3.length + @_ret5 + @_ret4.length',
            '\n              @_ret5 = foo(0)',
            '@_ret6',
        ],
    ].map(([name, condition, ruby, call, inBody]) => ({
        // The body is converted twice, before the loop and in it: both save the values in the same variables
        name: `begin ... end while with a call between two kept values in the body, and ${name}`,
        code: `
            @x = "a"
            @n = 0
            begin
              @x = @x + "a"
              @y = @x.reverse.length + foo(0) + @x.upcase.length
              @n += 1
            end while ${condition} < 8
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            begin
              @x = @x + "a"
              @_ret1 = @x.reverse
              ${inBody} = foo(0)
              @_ret2 = @x.upcase
              @y = @_ret1.length + ${inBody} + @_ret2.length
              @n += 1
              @_ret3 = @x.reverse${call}
              @_ret4 = @x.upcase
            end while ${ruby} < 8
            @done = 1
        `,
        usesFoo: true,
        sameBlocks: false,
        values: { n: 3, done: '1' },
    })),
    {
        name: 'the comments of begin ... end while are kept',
        code: `
            @x = "a"
            # before
            begin
              # in the body
              @x = @x + "a" # inline in the body
              # last
            end while @x.reverse.length + @x.upcase.length < 7 # inline
            # after
            @done = 1
        `,
        ruby: `
            @x = "a"
            # last
            # before
            begin
              # in the body
              @x = @x + "a" # inline in the body
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end while @_ret1.length + @_ret2.length < 7 # inline
            # after
            @done = 1
        `,
        // The comment before `end` goes to the first block of the condition, then to the loop
        sameBlocks: false,
        values: { x: 'aaaa', done: '1' },
    },
    {
        name: 'a method of the program in the argument of a kept value',
        code: `
            @x = "a"
            @n = 0
            until @x.delete(foo(0)).length + @x.upcase.length > 4
              @x = @x + "a"
              @n += 1
            end
            @done = 1
        `,
        ruby: `
            @x = "a"
            @n = 0
            @_ret1 = @x.delete(foo(0))
            @_ret2 = @x.upcase
            until @_ret1.length + @_ret2.length > 4
              @x = @x + "a"
              @n += 1
              @_ret1 = @x.delete(foo(0))
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        usesFoo: true,
        // The converter numbers the call of `foo` in `@_ret1 = ...` in another way (`@ruby`:return:foo:1).
        sameBlocks: false,
        values: { n: 2, done: '1' },
    },
    {
        name: 'a line in parentheses',
        code: `
            @c = 0
            @n = 0
            while (@c += 1; @c) < 4
              @n += 1
            end
            @done = 1
        `,
        ruby: `
            @c = 0
            @n = 0
            @c += 1
            while @c < 4
              @n += 1
              @c += 1
            end
            @done = 1
        `,
        values: { c: 4, n: 3, done: '1' },
    },
    {
        name: 'wait until',
        code: `
            @x = "ab"
            wait until @x.reverse.length + @x.upcase.length > 3
            @done = 1
        `,
        ruby: `
            @x = "ab"
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            until @_ret1.length + @_ret2.length > 3
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        values: { done: '1' },
    },
    {
        name: 'a loop in a loop',
        code: `
            @n = 0
            @x = "a"
            while @x.reverse.length + @x.upcase.length < 5
              @y = "a"
              until @y.reverse.length + @y.upcase.length > 3
                @y = @y + "a"
                @n += 1
              end
              @x = @x + "a"
            end
            @done = 1
        `,
        ruby: `
            @n = 0
            @x = "a"
            @_ret1 = @x.reverse
            @_ret2 = @x.upcase
            while @_ret1.length + @_ret2.length < 5
              @y = "a"
              @_ret1 = @y.reverse
              @_ret2 = @y.upcase
              until @_ret1.length + @_ret2.length > 3
                @y = @y + "a"
                @n += 1
                @_ret1 = @y.reverse
                @_ret2 = @y.upcase
              end
              @x = @x + "a"
              @_ret1 = @x.reverse
              @_ret2 = @x.upcase
            end
            @done = 1
        `,
        values: { n: 2, done: '1' },
    },
    ...['with_screen_refresh', 'wait'].map((name) => {
        const isWait = name === 'wait';
        const program = (before, condition, inBody) => `
            @x = "a"
            @n = 0${before}
            while ${condition} < 7${isWait ? '' : '\n              with_screen_refresh do'}
            ${isWait ? '' : '  '}  @x = @x + "a"
            ${isWait ? '' : '  '}  @n += 1${inBody}
              ${isWait ? 'wait' : 'end'}
            end
            @done = 1
        `;
        const lines = (space) =>
            ['@_ret1 = @x.reverse', '@_ret2 = @x.upcase'].map((line) => `\n${' '.repeat(space)}${line}`).join('');
        return {
            name: `a body with ${name}`,
            code: program('', '@x.reverse.length + @x.upcase.length', ''),
            ruby: program(lines(12), '@_ret1.length + @_ret2.length', lines(isWait ? 14 : 16)),
            values: { n: 3, done: '1' },
        };
    }),
    {
        name: 'one method stays as it was',
        code: `
            @x = "a"
            until @x.reverse == "ab"
              @x = "ba"
            end
            @done = 1
        `,
        values: { done: '1' },
    },
    {
        name: 'one method in begin ... end until is written only in the condition',
        code: `
            begin
              @x = "ba"
            end until @x.reverse == "ab"
            @done = 1
        `,
        values: { done: '1' },
    },
];

// The marker of the projects saved before the lines were written (all the calls of the condition had it)
const OLD_MARKER = '@ruby:loop_condition_call';

const indent = (text) => text.replace(/^(?=.)/gm, '  ');

describe('Ruby Roundtrip: the lines of the condition of a loop (#5351)', () => {
    let vm;

    beforeEach(() => setupRubyGenerator());

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const newSprite = async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        return sprite;
    };

    const rubyOf = (sprite, version) => {
        RubyGenerator.currentTarget = sprite;
        return RubyGenerator.targetToCode(sprite, { version }).trim();
    };

    /**
     * Convert a Ruby program, run it and make the Ruby from its blocks.
     * @param {string} code - The Ruby.
     * @param {string} version - The version of Ruby.
     * @returns {Promise<object>} `ruby`, `blocks` and `values` of the variables.
     */
    const run = async (code, version) => {
        if (vm) {
            vm.stopAll();
            vm.runtime.quit();
        }
        const sprite = await newSprite();
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        const blocks = blockTrees(sprite).map(withoutArgumentIds);
        const ruby = rubyOf(sprite, version);
        vm.start();
        vm.greenFlag();
        // A loop that never ends is stopped after a while
        for (let i = 0; i < 40 && vm.runtime.threads.length > 0; i++) await sleep(20);
        const values = Object.fromEntries(
            Object.values(sprite.variables)
                .filter((v) => v.type === '')
                .map((v) => [v.name, v.value]),
        );
        return { ruby, blocks, values };
    };

    describe.each(['1', '2'])('version %s', (version) => {
        const programOf = (body, usesFoo) => {
            const hat = version === '1' ? 'self.when(:flag_clicked) do' : 'when_flag_clicked do';
            return `${usesFoo ? fooOf(version) : ''}${hat}\n${indent(dedent(body))}\nend`;
        };

        test.each(CASES.map((one) => [one.name, one]))(
            '%s',
            async (_name, { code, ruby = code, usesFoo, sameBlocks = true, values }) => {
                const first = await run(programOf(code, usesFoo), version);
                expect(first.values).toMatchObject(values);
                const second = await run(first.ruby, version);
                expect(second.values).toMatchObject(values);

                expect(first.ruby).toBe(programOf(ruby, usesFoo));
                expect(second.ruby).toBe(first.ruby);
                if (sameBlocks) expect(second.blocks).toEqual(first.blocks);
            },
            20000,
        );

        test('a project saved with a marker on the lines is written with them', async () => {
            const { code, ruby } = CASES[0];
            await run(programOf(code), version);
            const sprite = vm.editingTarget;
            const blocks = sprite.blocks._blocks;
            const loop = Object.values(blocks).find((b) => b.opcode === 'control_repeat_until');
            const body = [];
            for (let b = blocks[loop.inputs.SUBSTACK.block]; b; b = blocks[b.next]) body.push(b);
            // `@_ret1 = ...` and `@_ret2 = ...` are two blocks each
            body.slice(-4).forEach((b) => {
                b.comment = `old-${b.id}`;
                sprite.createComment(b.comment, b.id, OLD_MARKER, 0, 0, 100, 100, true);
            });
            expect(rubyOf(sprite, version)).toBe(programOf(ruby));
        });

        // No array in version 1
        (version === '1' ? test.skip : test)('a list made in parentheses is made again', async () => {
            // A line that is a chain of blocks: all of them are put at the end of the body
            const body = `
                @n = 0
                while (@a = [@n, 5]; @a[0]) < 3
                  @n += 1
                end
                @done = 1
            `;
            const first = await run(programOf(body), version);
            expect(first.values).toMatchObject({ n: 3, done: '1' });
            expect(first.ruby).toContain('    @n += 1\n    @a = [@n, 5]\n  end');
            const second = await run(first.ruby, version);
            expect(second.values).toMatchObject({ n: 3, done: '1' });
            expect(second.ruby).toBe(first.ruby);
        });
    });
});
