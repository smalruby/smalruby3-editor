// === Smalruby: This file is Smalruby-specific (a String method on the value of a method, issue #5367) ===
/**
 * `foo("qa").length` and `foo("qa")[0]` made a list named after the variable that keeps the value
 * (`@_return_foo_`), and the error told to rename a name that is not in the program. The value of a method
 * is a number or a text in blocks, so a method of both String and Array is that of a String, and a use as a
 * list or a hash is an error that shows what is written.
 */
import VM from '@smalruby/scratch-vm';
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
const CONVERTED = [
    ['length', '@r = foo("qa").length', { r: 2 }],
    ['the first letter', '@r = foo("qa")[0]', { r: 'q' }],
    ['another letter', '@r = foo("qa")[1]', { r: 'a' }],
    ['a letter of an index in a variable', '@i = 1\n@r = foo("qa")[@i]', { r: 'a' }],
    ['a letter of an index of a method', '@r = foo("qa")[foo(1)]', { r: 'a' }],
    ['include? of a letter that it has', 'if foo("qa").include?("q")\n  @r = 1\nend', { r: 1 }],
    ['include? of a letter that it does not have', '@r = 5\nif foo("qa").include?("z")\n  @r = 1\nend', { r: 5 }],
    ['empty? of a text', '@r = 5\nif foo("qa").empty?\n  @r = 1\nend', { r: 5 }],
    ['empty? of an empty text', 'if foo("").empty?\n  @r = 1\nend', { r: 1 }],
    ['two lengths', '@r = foo("qa").length + foo("b").length', { r: 3 }],
    ['the length of a letter', '@r = foo(foo("qa")[0]).length', { r: 1 }],
    ['the length and the method of a text', '@r = foo("qa").length.to_s + "-"', { r: '2-' }],
    ['two letters are joined', '@r = foo("qa")[0] + foo("b")[0]', { r: 'qb' }],
    ['a letter and a text', '@r = foo("qa")[1] + "-"', { r: 'a-' }],
    ['a letter in a variable', '@w = foo("qa")[0]\n@r = @w + "-"', { r: 'q-' }],
    ['a letter in a local variable', 'w = foo("qa")[0]\n@r = w + "-"', { r: 'q-' }],
    ['the length is a number', '@r = foo("qa").length + 1', { r: 3 }],
    ['>= of the length', 'if foo("qa").length >= 2\n  @r = 1\nend', { r: 1 }],
    ['the condition of a loop', '@r = "q"\nuntil foo(@r).length > 2\n  @r += "a"\nend', { r: 'qaa' }],
    ['case', 'case foo("qa")[0]\nwhen "q"\n  @r = 1\nend', { r: 1 }],
    ['a variable set to the value', '@w = foo("qa")\n@r = @w.length', { r: 2 }],
    ['self.foo', '@r = self.foo("qa").length', { r: 2 }, '@r = foo("qa").length'],
    ['parentheses', '@r = (foo("qa")).length', { r: 2 }, '@r = foo("qa").length'],
];
// The lines that use the value as a list or a hash
const AS_LIST = [
    'foo("qa").push("b")',
    'foo("qa") << "b"',
    'foo("qa").clear',
    'foo("qa").insert(0, "b")',
    'foo("qa").delete_at(0)',
    'foo("qa")[0] = "b"',
    'foo("qa").first',
    'foo("qa").sort',
    'foo("qa")["q"]',
    'foo("qa")[:q]',
    'foo("qa")["q"] = "b"',
    'foo("qa").key?("q")',
    'foo("qa").keys',
    'foo("qa").values',
];
// Methods that return an array, which is a text in blocks: a letter is not an item
const ARRAY_METHODS = [
    ['return', '  return n.split(" ")'],
    ['the last line', '  n.split(" ")'],
    ['parentheses', '  return (n.split(" "))'],
];
const ARRAY_USES = ['bar("qa b")[0]', 'bar("qa b").length', 'bar("qa b").include?("q")', 'bar("qa b").index("b")'];

describe('Ruby Roundtrip: a String method on the value of a method (#5367)', () => {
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

    const errorTextOf = async (code, version) => {
        const { converter } = await convert(code, version);
        expect(converter.errors).toHaveLength(1);
        return String(converter.errors[0].text);
    };

    describe.each(['1', '2'])('version %s', (version) => {
        const self = version === '1' ? 'self.' : '';
        const hat = version === '1' ? 'self.when(:flag_clicked) do' : 'when_flag_clicked do';
        const foo = `def ${self}foo(n)\n  return n\nend`;
        const programOf = (body, method = foo) => `${method}\n\n${hat}\n${indent(body)}\nend`;

        test.each(CONVERTED)(
            '%s',
            async (_name, code, values, ruby = code) => {
                const first = await run(programOf(code), version);
                expect(first.values).toMatchObject(texts(values));
                expect(first.ruby).toBe(programOf(ruby));
                const second = await run(first.ruby, version);
                expect(second.values).toMatchObject(texts(values));
                expect(second.ruby).toBe(first.ruby);
            },
            20000,
        );

        test('a method written after the call', async () => {
            const { values } = await run(`${hat}\n  @r = foo("qa").length\nend\n\n${foo}`, version);
            expect(values.r).toBe('2');
        });

        test('a method whose last line is the value', async () => {
            const last = `def ${self}foo(n)\n  n\nend`;
            const { values } = await run(programOf('@r = foo("qa")[1]', last), version);
            expect(values.r).toBe('a');
        });

        test.each(AS_LIST)('an error that shows what is written: %s', async (code) => {
            const text = await errorTextOf(programOf(code), version);
            expect(text).toContain(`"${code}" uses the value of a method as a list or a hash.`);
            expect(text).not.toContain('_return_');
        });

        test.each(['foo("qa").each do |x|\n  @r = x\nend', 'foo("qa").each do |k, v|\n  @r = v\nend'])(
            'an error that shows the line: %s',
            async (code) => {
                const text = await errorTextOf(programOf(code), version);
                expect(text).toContain(`"${code.split('\n')[0]}" uses the value of a method as a list or a hash.`);
            },
        );

        test.each(['reverse!', 'sort!'])('%s is only for a variable or a list', async (method) => {
            const text = await errorTextOf(programOf(`foo("qa").${method}`), version);
            expect(text).toContain(method);
            expect(text).not.toContain('_return_');
        });

        test('index is an error of a text', async () => {
            const text = await errorTextOf(programOf('@r = foo("qa").index("a")'), version);
            expect(text).toContain('A string (text) has no block for "index".');
        });

        // The call was left alone and the line was gone from the Ruby
        test.each([
            'foo("qa").length',
            'foo("qa")[0]',
            'foo("qa").include?("q")',
            'foo("qa").empty?',
            'foo("qa").upcase.length',
            'foo(1) + 1',
        ])('a value alone on a line is an error: %s', async (code) => {
            for (const program of [programOf(`${code}\nmove(10)`), programOf(`move(10)\n${code}`)]) {
                const text = await errorTextOf(program, version);
                expect(text).toContain(`"${code}" is a value, so it cannot be written as a command by itself.`);
            }
        });

        test.each([
            'foo("qa")',
            'foo("qa").upcase',
            'foo(foo("qa").length)',
            'foo("qa").length.times do\n  move(1)\nend',
        ])(
            'a line that is written back is not an error: %s',
            async (code) => {
                const program = programOf(`${code}\nmove(10)`);
                expect((await run(program, version)).ruby).toBe(program);
            },
            20000,
        );

        describe.each(ARRAY_METHODS)('a method that returns an array: %s', (_name, line) => {
            const bar = `def ${self}bar(n)\n${line}\nend`;

            test.each(ARRAY_USES)('%s', async (code) => {
                for (const program of [programOf(`@r = ${code}`, bar), `${hat}\n  @r = ${code}\nend\n\n${bar}`]) {
                    const text = await errorTextOf(program, version);
                    expect(text).toContain(`"${code}" uses the value of a method as a list or a hash.`);
                }
            });
        });
    });

    describe('a method that returns `reverse` of a list', () => {
        test.each([
            ['an instance variable', '@a = [1, 2]\n@r = bar(1).length', '  return @a.reverse'],
            ['the last line', '@a = [1, 2]\n@r = bar(1).length', '  @a.reverse'],
            ['a global variable', '$a = [1, 2]\n@r = bar(1).length', '  return $a.reverse'],
            ['a local variable', '@r = bar("a b").length', '  a = n.split(" ")\n  return a.reverse'],
            ['a local variable on the last line', '@r = bar("a b").length', '  a = n.split(" ")\n  a.reverse'],
        ])('%s', async (_name, body, lines) => {
            const program = `def bar(n)\n${lines}\nend\n\nwhen_flag_clicked do\n${indent(body)}\nend`;
            expect(await errorTextOf(program, '2')).toContain(
                '.length" uses the value of a method as a list or a hash.',
            );
        });

        test('`reverse` of a text is a text', async () => {
            const program =
                'def bar(n)\n  a = n + "c"\n  return a.reverse\nend\n\nwhen_flag_clicked do\n  @r = bar("ab")[0]\nend';
            expect((await run(program, '2')).values.r).toBe('c');
        }, 20000);
    });

    test('the value of super that is an array', async () => {
        const code = [
            'module Counter\n  def count(n)\n    return n.split(" ")\n  end\nend\n',
            'class Sprite1\n  include Counter\n',
            '  def count(n)\n    return super(n).length\n  end\n',
            '  when_flag_clicked do\n    @r = count("a b")\n  end\nend',
        ].join('\n');
        expect(await errorTextOf(code, '2')).toContain('"super(n).length" uses the value of a method as a list');
    });

    test('the value of super', async () => {
        const code = [
            'module Counter\n  def count(n)\n    return n\n  end\nend\n',
            'class Sprite1\n  include Counter\n',
            '  def count(n)\n    return super(n).length\n  end\n',
            '  when_flag_clicked do\n    @r = count("qa")\n  end\nend',
        ].join('\n');
        const first = await run(code, '2');
        expect(first.values.r).toBe('2');
        expect((await run(first.ruby, '2')).values.r).toBe('2');
    }, 20000);
});
