// === Smalruby: This file is Smalruby-specific (the values of methods in `>=` and `<=`, issue #5355) ===
/**
 * `a >= b` is made of two blocks, `a > b` and `a = b`, and the second one has a copy of `a` and `b`. The values of
 * two methods are saved in variables (`@_ret1`), but the copy still read "return value", the value of the last
 * method: the condition was wrong, and became right when the Ruby made from the blocks was converted again.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import { blockTrees, setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

// uuid is an ES module, which jest does not transform; the VM needs it for the ids of a game or a device only
jest.mock('uuid', () => ({ v4: () => 'uuid' }), { virtual: true });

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

// `foo` runs a method, so "return value" is another one after it, and changes `@x`.
const fooOf = (version) => dedent`
    def ${version === '1' ? 'self.' : ''}foo(n)
      @x = @x + "a"
      @y = "wxyz".upcase
      return n + 1
    end
`;

const ifOf = (condition) => `@x = "ab"\n@r = 0\nif ${condition}\n  @r = 1\nend`;

// The condition of an `if`, and the value of Ruby
const CONDITIONS = [
    ['"ab".reverse.length + "abc".upcase.length >= 5', true],
    ['"ab".reverse.length + "abc".upcase.length <= 5', true],
    ['"a".reverse.length + "abc".upcase.length >= 6', false],
    ['5 >= "ab".reverse.length + "abc".upcase.length', true],
    ['"9:10".split(":")[0].to_i >= "9:10".split(":")[1].to_i', false],
    ['"a".reverse.length >= "cd".upcase.length', false],
    ['"a".reverse.length + "ab".upcase.length + "abc".downcase.length >= 6', true],
    ['!("ab".reverse.length + "abc".upcase.length >= 5)', false],
    ['"ab".reverse.length >= 2 && "abc".upcase.length <= 3', true],
    ['"abc".reverse.length <= 3 || "a".upcase == "x"', true],
    // The value of one method, with a method of the program that runs another one before it is read
    ['"abc".reverse.length >= foo(2)', true],
    ['foo("ab".reverse.length) + "a".upcase.length >= 4', true],
];

// Forms that were right: the blocks are those of before (the "=" of one method reads "return value").
// `left` is the number of the "return value" blocks
const RIGHT_CONDITIONS = [
    { condition: '"ab".reverse.length >= 2', lines: '@_ret1 = "ab".reverse\nif @_ret1.length >= 2', left: 2 },
    { condition: '2 <= "ab".reverse.length', lines: '@_ret1 = "ab".reverse\nif 2 <= @_ret1.length', left: 2 },
    {
        condition: '"ab".reverse.length + "abc".upcase.length == 5',
        lines: '@_ret1 = "ab".reverse\n@_ret2 = "abc".upcase\nif @_ret1.length + @_ret2.length == 5',
        left: 2,
    },
    // The one of `@y = "wxyz".upcase` in `foo`
    { condition: 'foo(1) + foo(2) >= 5', lines: 'if foo(1) + foo(2) >= 5', left: 1 },
];

const LOOPS = [
    {
        name: 'until with a method that changes the variable',
        code: `
            @x = "a"
            @n = 0
            until @x.reverse.length + foo(0) + @x.upcase.length >= 7
              @n += 1
            end
            @done = 1
        `,
        // The variable has 1 and 2 letters, then 2 and 3, then 3 and 4: 4, 6, 8
        values: { n: 2, done: '1' },
    },
    {
        name: 'until',
        code: `
            @x = "a"
            @n = 0
            until @x.reverse.length + (@x + "a").upcase.length >= 7
              @x = @x + "a"
              @n += 1
            end
            @done = 1
        `,
        values: { n: 2, done: '1' },
    },
    {
        name: 'until with one method',
        code: `
            @x = "a"
            @n = 0
            until @x.reverse.length >= 3
              @x = @x + "a"
              @n += 1
            end
            @done = 1
        `,
        values: { n: 2, done: '1' },
    },
    {
        name: 'while',
        code: `
            @x = "a"
            @n = 0
            while @x.reverse.length + (@x + "a").upcase.length <= 5
              @x = @x + "a"
              @n += 1
            end
            @done = 1
        `,
        values: { n: 2, done: '1' },
    },
    {
        name: 'begin ... end while',
        code: `
            @x = "a"
            @n = 0
            begin
              @x = @x + "a"
              @n += 1
            end while @x.reverse.length + (@x + "a").upcase.length <= 7
            @done = 1
        `,
        values: { n: 3, done: '1' },
    },
    {
        name: 'elsif',
        code: `
            @x = "ab"
            @y = "abc"
            @r = 0
            if @x == "z"
              @r = 1
            elsif @x.reverse.length + @y.upcase.length >= 5
              @r = 2
            end
        `,
        values: { r: '2' },
    },
    {
        name: 'the subject of case',
        code: `
            @r = 0
            case "ab".reverse.length + "abc".upcase.length >= 5
            when false
              @r = 1
            when true
              @r = 2
            end
        `,
        values: { r: '2' },
    },
    {
        name: 'the subject of case with a method in when',
        code: `
            @r = 0
            case "ab".reverse.length >= 2
            when "x".upcase == "Y"
              @r = 1
            when true
              @r = 2
            end
        `,
        values: { r: '2' },
    },
];

describe('Ruby Roundtrip: the values of two methods in >= and <= (#5355)', () => {
    let vm = null;

    const quit = () => {
        if (!vm) return;
        vm.stopAll();
        vm.runtime.quit();
        vm = null;
    };

    beforeEach(() => setupRubyGenerator());

    afterEach(quit);

    /**
     * Convert a Ruby program, run it and make the Ruby from its blocks.
     * @param {string} code - The Ruby.
     * @param {string} version - The version of Ruby.
     * @returns {Promise<object>} `ruby`, `trees` of the blocks and `values` of the variables.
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
        const trees = JSON.stringify(blockTrees(sprite));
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
        return { ruby, trees, values };
    };

    describe.each(['1', '2'])('version %s', (version) => {
        const programOf = (body) => {
            const hat = version === '1' ? 'self.when(:flag_clicked) do' : 'when_flag_clicked do';
            const code = dedent(body);
            return `${/foo\(/.test(code) ? `${fooOf(version)}\n\n` : ''}${hat}\n${indent(code)}\nend`;
        };

        const expectSameValues = async (code, values) => {
            const first = await run(programOf(code), version);
            expect(first.values).toMatchObject(values);
            const second = await run(first.ruby, version);
            expect(second.values).toMatchObject(values);
            const third = await run(second.ruby, version);
            expect(third.values).toMatchObject(values);
            expect(second.ruby).toBe(first.ruby);
            return first;
        };

        test.each(CONDITIONS)(
            'if %s is %s',
            async (condition, value) => {
                await expectSameValues(ifOf(condition), { r: value ? '1' : '0' });
            },
            20000,
        );

        test.each(LOOPS.map((one) => [one.name, one]))(
            '%s',
            async (_name, { code, values }) => {
                await expectSameValues(code, values);
            },
            20000,
        );

        test.each(RIGHT_CONDITIONS.map((one) => [one.condition, one]))(
            'if %s is written as before',
            async (condition, { lines, left }) => {
                const { ruby, trees } = await expectSameValues(ifOf(condition), { r: '1' });
                expect(ruby).toContain(indent(lines));
                expect(trees.split('smalrubyRuby_returnValue').length - 1).toBe(left);
            },
            20000,
        );
    });
});
