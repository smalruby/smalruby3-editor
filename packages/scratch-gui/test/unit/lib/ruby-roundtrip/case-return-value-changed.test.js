// === Smalruby: This file is Smalruby-specific (the value of a method of a case read after it changes, issue #5358) ===
/**
 * The value of a method of the subject of a `case` (`case @x.reverse`), read with the "return value" block after
 * `@x` is changed. The Ruby called the method again there, and gave another value without an error. The blocks are
 * run on the VM as they are, then their Ruby is converted and run, two times: the values must be the same.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import { setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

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

const indent = (text) => text.replace(/^(?=.)/gm, '  ');
// `dedent` takes the lines in a `case` for the ones that are indented
const textOf = (body) => (body.startsWith('\n') ? dedent(body) : body);

let vm;
const quit = () => {
    if (!vm) return;
    vm.stopAll();
    vm.runtime.quit();
    vm = null;
};

const convert = async (code, version) => {
    quit();
    vm = new VM();
    await vm.loadProject({
        targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const target = vm.runtime.targets.find((t) => t.getName() === 'Sprite1');
    vm.setEditingTarget(target.id);
    setupRubyGenerator();
    const converter = await targetCodeToBlocks(vm, target, code, null, { version });
    expect(converter.errors).toEqual([]);
    await converter.apply();
    return target;
};

/**
 * Put the "return value" block where the program has the text "READ", and "set [a] to return value" in the place of
 * `@c = "LIST"`, as on the blocks screen.
 * @param {object} target - The sprite.
 */
const putReturnValues = (target) => {
    const blocks = target.blocks._blocks;
    Object.values(blocks).forEach((block) => {
        Object.values(block.inputs).forEach((input) => {
            const text = blocks[input.block]?.fields.TEXT?.value;
            if (text === 'READ') {
                const id = `read-${input.block}`;
                blocks[id] = {
                    id,
                    opcode: 'smalrubyRuby_returnValue',
                    fields: {},
                    inputs: {},
                    next: null,
                    parent: block.id,
                    shadow: false,
                    topLevel: false,
                };
                input.block = id;
            } else if (text === 'LIST') {
                block.opcode = 'smalrubyRuby_setListToReturnValue';
                delete target.variables[block.fields.VARIABLE.id];
                block.fields = { LIST_NAME: { name: 'LIST_NAME', value: 'a' } };
                block.inputs = {};
            }
        });
    });
    target.blocks.resetCache();
};

const toRuby = (target, version) => {
    RubyGenerator.currentTarget = target;
    return RubyGenerator.targetToCode(target, { version }).trim();
};

/** The values after the green flag, but not of the `@_ret1` that the Ruby adds. */
const runValues = (target) => {
    vm.runtime.currentStepTime = 1000 / 30;
    vm.greenFlag();
    for (let i = 0; i < 20; i++) vm.runtime._step();
    return Object.fromEntries(
        Object.values(target.variables)
            .filter((v) => !v.name.startsWith('_ret'))
            .map((v) => [v.name, Array.isArray(v.value) ? v.value.map(String) : String(v.value)]),
    );
};

const whens = (then, otherwise) => `when "ba"\n  ${then}\nelse\n  ${otherwise}\nend`;

// The Ruby in the hat block, the Ruby made from its blocks, the Ruby after converting that (the same when it is left
// out), and the values that the blocks give
const CASES = [
    {
        name: 'changed after the case',
        code: `@x = "ab"\ncase @x.reverse\n${whens('@r = 1', '@r = 2')}\n@x = "zz"\n@got = "READ"`,
        ruby: `@x = "ab"\n@_ret1 = @x.reverse\ncase @_ret1\n${whens('@r = 1', '@r = 2')}\n@x = "zz"\n@got = @_ret1`,
        values: { r: '1', got: 'ba' },
    },
    {
        name: 'changed in the when',
        code: `@x = "ab"\ncase @x.reverse\n${whens('@x = "zz"', '@r = 2')}\n@got = "READ"`,
        ruby: `@x = "ab"\n@_ret1 = @x.reverse\ncase @_ret1\n${whens('@x = "zz"', '@r = 2')}\n@got = @_ret1`,
        values: { got: 'ba' },
    },
    {
        name: 'changed in the else',
        code: `@x = "abc"\ncase @x.reverse\n${whens('@r = 1', '@x = "zz"')}\n@got = "READ"`,
        ruby: `@x = "abc"\n@_ret1 = @x.reverse\ncase @_ret1\n${whens('@r = 1', '@x = "zz"')}\n@got = @_ret1`,
        values: { got: 'cba' },
    },
    {
        name: 'changed and read in the when',
        code: `@x = "ab"\ncase @x.reverse\n${whens('@x = "zz"\n  @got = "READ"', '@r = 2')}`,
        ruby: `@x = "ab"\n@_ret1 = @x.reverse\ncase @_ret1\n${whens('@x = "zz"\n  @got = @_ret1', '@r = 2')}`,
        values: { got: 'ba' },
    },
    {
        name: 'changed and read in the second when',
        code: `@x = "ab"\ncase @x.reverse\nwhen "q"\n  @r = 1\n${whens('@x = "zz"\n  @got = "READ"', '@r = 2')}`,
        ruby: `@x = "ab"\n@_ret1 = @x.reverse\ncase @_ret1\nwhen "q"\n  @r = 1\n${whens('@x = "zz"\n  @got = @_ret1', '@r = 2')}`,
        values: { got: 'ba' },
    },
    {
        name: 'a case in a loop',
        code: `
            @x = "ab"
            @got = ""
            2.times do
              case @x.reverse
              when "ba"
                @x = "cd"
              else
                @x = "zz"
              end
              @y = "READ"
              @got = @got + @y
            end
        `,
        ruby: `
            @x = "ab"
            @got = ""
            2.times do
              @_ret1 = @x.reverse
              case @_ret1
              when "ba"
                @x = "cd"
              else
                @x = "zz"
              end
              @y = @_ret1
              @got = @got + @y
            end
        `,
        values: { got: 'badc' },
    },
    {
        name: 'read in a loop in the when',
        code: `@x = "ab"\n@got = ""\ncase @x.reverse\n${whens('2.times do\n    @y = "READ"\n    @got = @got + @y\n    @x = "zz"\n  end', '@r = 2')}`,
        ruby: `@x = "ab"\n@got = ""\n@_ret1 = @x.reverse\ncase @_ret1\n${whens('2.times do\n    @y = @_ret1\n    @got = @got + @y\n    @x = "zz"\n  end', '@r = 2')}`,
        values: { got: 'baba' },
    },
    {
        name: 'read by "set [a] to return value"',
        code: `@x = "ab"\n@a = [1]\ncase @x.reverse\n${whens('@r = 1', '@r = 2')}\n@x = "zz"\n@c = "LIST"`,
        ruby: `@x = "ab"\n@a = [1]\n@_ret1 = @x.reverse\ncase @_ret1\n${whens('@r = 1', '@r = 2')}\n@x = "zz"\n@a = [@_ret1]`,
        versions: ['2'],
        values: { r: '1', a: ['ba'] },
    },
    {
        name: 'read by "set [a] to return value" (version 1)',
        code: `@x = "ab"\nlist("@a").push(1)\ncase @x.reverse\n${whens('@r = 1', '@r = 2')}\n@x = "zz"\n@c = "LIST"`,
        ruby: `@x = "ab"\nlist("@a").push(1)\n@_ret1 = @x.reverse\ncase @_ret1\n${whens('@r = 1', '@r = 2')}\n@x = "zz"\nlist("@a").clear\nlist("@a").push(@_ret1)`,
        versions: ['1'],
        values: { r: '1', a: ['ba'] },
    },
    {
        name: 'methods in a chain',
        code: `@x = "ab"\ncase @x.reverse.upcase\n${whens('@r = 1', '@r = 2')}\n@x = "zz"\n@got = "READ"`,
        ruby: `@x = "ab"\n@_ret1 = @x.reverse.upcase\ncase @_ret1\n${whens('@r = 1', '@r = 2')}\n@x = "zz"\n@got = @_ret1`,
        values: { r: '1', got: 'BA' },
    },
    {
        name: 'the second of two methods',
        code: `@x = "ab"\ncase @x.reverse + @x.upcase\nwhen "baAB"\n  @r = 1\nwhen "q"\n  @r = 2\nend\n@x = "zz"\n@got = "READ"`,
        values: { r: '1', got: 'AB' },
    },
    {
        // The converter keeps the values of the first two methods in variables, as in any line with such a method
        name: 'a method whose receiver and argument are methods',
        code: `@x = "abc"\n@y = "a"\ncase @x.reverse.delete(@y.upcase.downcase)\nwhen "cb"\n  @r = 1\nend\n@x = "zz"\n@got = "READ"`,
        converted: `
            @x = "abc"
            @y = "a"
            @_ret1 = @x.reverse
            @_ret2 = @y.upcase.downcase
            @_ret3 = @_ret1.delete(@_ret2)
            case @_ret3
            when "cb"
              @r = 1
            end
            @x = "zz"
            @got = @_ret3
        `,
        values: { r: '1', got: 'cb' },
    },
    {
        name: 'a call of a method of the program in the argument',
        code: `@x = "ab"\ncase @x.delete(foo("a"))\nwhen "bz"\n  @r = 1\nwhen "b"\n  @r = 2\nend\n@x = "zz"\n@got = "READ"`,
        values: { r: '1', got: 'bz' },
    },
    {
        name: 'the value of a when',
        code: `@x = "ab"\ncase "BA"\nwhen @x.reverse.upcase\n  @r = 1\nend\n@x = "zz"\n@got = "READ"`,
        values: { r: '1', got: 'BA' },
    },
    {
        name: 'the value of a when after a method in the subject',
        code: `@x = "ab"\ncase @x.reverse\nwhen @x.upcase\n  @r = 1\nwhen "ba"\n  @x = "zz"\nend\n@got = "READ"`,
        values: { got: 'AB' },
    },
    {
        name: 'the subject read by a when too, and then changed',
        code: `@x = "ab"\ncase @x.reverse\nwhen "READ"\n  @x = "zz"\nend\n@got = "READ"`,
        ruby: `@x = "ab"\n@_ret1 = @x.reverse\ncase @_ret1\nwhen @_ret1\n  @x = "zz"\nend\n@got = @_ret1`,
        values: { got: 'ba' },
    },
    // The body of `begin ... end while` is there two times, and is written in the loop only
    {
        name: 'a case in begin ... end while, read after the loop',
        code: `@x = "ab"\nbegin\n  case @x.reverse\n  when "ba"\n    @x = "cd"\n    @r = 1\n  else\n    @r = 2\n  end\nend while @r == 1\n@x = "zz"\n@got = "READ"`,
        ruby: `@x = "ab"\nbegin\n  @_ret1 = @x.reverse\n  case @_ret1\n  when "ba"\n    @x = "cd"\n    @r = 1\n  else\n    @r = 2\n  end\nend while @r == 1\n@x = "zz"\n@got = @_ret1`,
        values: { r: '2', got: 'dc' },
    },
    {
        name: 'a case in begin ... end while, read in the condition',
        code: `@x = "ab"\nbegin\n  case @x.reverse\n  when "ba"\n    @x = "cd"\n  when "dc"\n    @x = "ef"\n  end\n  @r = @r + 1\nend while "READ" == "ba"`,
        ruby: `@x = "ab"\nbegin\n  @_ret1 = @x.reverse\n  case @_ret1\n  when "ba"\n    @x = "cd"\n  when "dc"\n    @x = "ef"\n  end\n  @r = @r + 1\nend while @_ret1 == "ba"`,
        values: { r: '2', x: 'ef' },
    },
    {
        name: 'a method in begin ... end while, read after the loop',
        code: `@x = "ab"\nbegin\n  @q = @x.reverse\n  @x = "cd"\nend while @q == "ba"\n@x = "zz"\n@got = "READ"`,
        ruby: `@x = "ab"\nbegin\n  @_ret1 = @x.reverse\n  @q = @_ret1\n  @x = "cd"\nend while @q == "ba"\n@x = "zz"\n@got = @_ret1`,
        values: { q: 'dc', got: 'dc' },
    },
    {
        name: 'a case in begin ... end while in another one, read after the inner loop',
        code: `
            @x = "ab"
            @n = 0
            begin
              begin
                case @x.reverse
                when "ba"
                  @x = "cd"
                  @r = 1
                else
                  @r = 2
                end
              end while @r == 1
              @x = "ab"
              @got = "READ"
              @n = @n + 1
            end while @n < 2
        `,
        ruby: `
            @x = "ab"
            @n = 0
            begin
              begin
                @_ret1 = @x.reverse
                case @_ret1
                when "ba"
                  @x = "cd"
                  @r = 1
                else
                  @r = 2
                end
              end while @r == 1
              @x = "ab"
              @got = @_ret1
              @n = @n + 1
            end while @n < 2
        `,
        values: { r: '2', got: 'dc', n: '2' },
    },
    // Nothing that the method reads is changed: the Ruby stays as it was
    {
        name: 'nothing is changed',
        code: `@x = "ab"\ncase @x.reverse\n${whens('@r = 1', '@r = 2')}\n@got = "READ"`,
        ruby: `@x = "ab"\ncase @x.reverse\n${whens('@r = 1', '@r = 2')}\n@got = @x.reverse`,
        values: { r: '1', got: 'ba' },
    },
    ...[
        ['a variable changed in a when, with no return value', `case @x.reverse\n${whens('@x = "zz"', '@r = 2')}`],
        [
            'the methods of a string in the subject',
            `case @x.reverse.upcase\nwhen "q"\n  @r = 1\n${whens('@r = 2', '@x = "q"')}`,
        ],
        [
            'a value that changes by itself in the subject',
            `case rand(1..1).to_s.reverse\nwhen "q"\n  @r = 1\nwhen 1\n  @r = 2\nend`,
        ],
    ].map(([name, code]) => ({ name, code: `@x = "ab"\n${code}`, ruby: `@x = "ab"\n${code}`, values: {} })),
];

describe.each(['1', '2'])('the value of a method of a case read after it changes (Ruby v%s)', (version) => {
    afterEach(quit);

    const hat = version === '1' ? 'self.when(:flag_clicked)' : 'when_flag_clicked';
    const foo = `def ${version === '1' ? 'self.' : ''}foo(n)\n  @x = @x + "z"\n  return n\nend`;
    const programOf = (body) => `${/\bfoo\(/.test(body) ? `${foo}\n\n` : ''}${hat} do\n${indent(textOf(body))}\nend`;

    test.each(CASES.filter(({ versions = ['1', '2'] }) => versions.includes(version)).map((one) => [one.name, one]))(
        '%s',
        async (_name, { code, ruby, converted, values }) => {
            const target = await convert(programOf(code), version);
            putReturnValues(target);
            const first = toRuby(target, version);
            const expected = runValues(target);
            expect(expected).toMatchObject(values);
            if (ruby) expect(first).toBe(programOf(ruby));
            expect(first).not.toContain('_rv_');

            let again = first;
            for (let i = 0; i < 2; i++) {
                const sprite = await convert(again, version);
                again = toRuby(sprite, version);
                expect(again).toBe(converted ? programOf(converted) : first);
                expect(runValues(sprite)).toEqual(expected);
            }
        },
    );

    // The value of `rand` is another one when it is called again
    test('a value that changes by itself is kept', async () => {
        const target = await convert(
            programOf(`case rand(1..9).to_s.reverse\nwhen "1"\n  @r = 1\nwhen "2"\n  @r = 2\nend\n@got = "READ"`),
            version,
        );
        putReturnValues(target);
        const ruby = toRuby(target, version);
        expect(ruby.match(/rand/g)).toHaveLength(1);
        expect(ruby).toContain('case @_ret1\n');
        expect(ruby).toContain('@got = @_ret1\n');
    });

    // The `when`s were changed to have other subjects: the `case` is written as an `if`
    test('a case that is written as an if', async () => {
        const target = await convert(programOf(CASES[0].code.replace('else', 'when "q"\n  @r = 3\nelse')), version);
        putReturnValues(target);
        const blocks = target.blocks._blocks;
        const x = Object.values(target.variables).find((v) => v.name === 'x');
        const second = Object.values(blocks).find(
            (b) => blocks[b.inputs.OPERAND2?.block]?.fields.TEXT?.value === 'q',
        );
        Object.assign(blocks[second.inputs.OPERAND1.block], {
            opcode: 'data_variable',
            fields: { VARIABLE: { name: 'VARIABLE', id: x.id, value: 'x' } },
        });
        target.blocks.resetCache();
        const ruby = toRuby(target, version);
        const expected = runValues(target);
        expect(expected.got).toBe('ba');
        expect(ruby).toContain('@_ret1 = @x.reverse\n  if @_ret1 == "ba"\n');
        expect(ruby).toContain('elsif @x == "q"\n');
        expect(ruby).toContain('@got = @_ret1\n');
        const converted = await convert(ruby, version);
        expect(toRuby(converted, version)).toBe(ruby);
        expect(runValues(converted)).toEqual(expected);
    });

    // A block put in the `else` before the next `when` makes that `when` another `case`
    test('changed between two whens', async () => {
        const target = await convert(
            programOf(
                `@x = "ab"\ncase @x.reverse\nwhen "q"\n  @x = "zz"\nwhen "ba"\n  @got = 1\nelse\n  @got = 2\nend`,
            ),
            version,
        );
        const blocks = target.blocks._blocks;
        const change = Object.values(blocks).find(
            (b) => b.opcode === 'data_setvariableto' && blocks[b.inputs.VALUE.block].fields.TEXT?.value === 'zz',
        );
        const next = Object.values(blocks).find(
            (b) => b.opcode === 'control_if_else' && blocks[b.parent].inputs.SUBSTACK2?.block === b.id,
        );
        const outer = blocks[next.parent];
        delete outer.inputs.SUBSTACK;
        outer.inputs.SUBSTACK2.block = change.id;
        Object.assign(change, { parent: outer.id, next: next.id });
        next.parent = change.id;
        target.blocks.resetCache();
        const ruby = toRuby(target, version);
        const expected = runValues(target);
        expect(expected.got).toBe('1');
        expect(ruby).toContain('@_ret1 = @x.reverse\n  case @_ret1\n');
        const converted = await convert(ruby, version);
        expect(toRuby(converted, version)).toBe(ruby);
        expect(runValues(converted)).toEqual(expected);
    });
});
