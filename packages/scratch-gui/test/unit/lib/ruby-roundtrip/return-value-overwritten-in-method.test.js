// === Smalruby: This file is Smalruby-specific (a return value overwritten in another method, issue #5278) ===
/**
 * `g(1) + h(2)` gave a value that differs from Ruby without an error when `h` calls `g`: the value of `g(1)` is
 * kept in `@_return_g_` (or `@_return_g_1_`) until the line reads it, and the call of `g` in `h` sets the same
 * variable. The value is kept in a variable that no other statement uses. When the methods call each other, the
 * same line runs again and overwrites that one too, so it is an error, as a call of the method itself (#5270).
 */
import VM from '@smalruby/scratch-vm';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
} from '../../helpers/ruby-roundtrip-helper';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const def = (name, ...lines) => [`def ${name}`, ...lines.map((line) => `  ${line}`), 'end'].join('\n');
const start = (...lines) => ['when_flag_clicked do', ...lines.map((line) => `  ${line}`), 'end'].join('\n');
const program = (...parts) => parts.join('\n\n');
const G = def('g(n)', 'return n * 10');
const H = def('h(n)', 'return g(n) + 1');
const FACT = def('fact(n)', 'if n < 2', '  return 1', 'end', 'return fact(n - 1) * n');

// name, the program, and the value of `@r` in Ruby
const PROGRAMS = [
    ['a method called in the next one', program(G, H, start('@r = g(1) + h(2)')), 31],
    [
        'the method called twice in the next one',
        program(G, def('h(n)', '@k = g(n) + g(n)', 'return @k'), start('@r = g(1) + h(2)')),
        50,
    ],
    ['through one more method', program(G, H, def('k(n)', 'return h(n) + 1'), start('@r = g(1) + k(2)')), 32],
    ['in two lines', program(G, H, start('@a = g(1) + h(2)', '@r = g(3) + h(@a)')), 341],
    ['three values', program(G, H, start('@r = g(1) + g(2) + h(3) + g(4)')), 101],
    [
        'a line with its own saved value in the method',
        program(G, def('h(n)', 'return g(n) + k(n)'), def('k(n)', 'return g(n) + 1'), start('@r = g(1) + h(2)')),
        51,
    ],
    ['a method that calls itself, twice', program(FACT, start('@r = fact(4) - fact(6)')), -696],
    ['a call as a command in the method', program(G, def('h(n)', 'g(n)', 'return n'), start('@r = g(1) + h(2)')), 12],
    ['two arguments', program(G, H, def('add(a, b)', 'return a + b'), start('@r = add(g(1), h(2))')), 31],
    [
        'a condition',
        program(G, H, start('@r = 0', 'if g(3) > h(2)', '  @r = 1', 'elsif g(2) > h(1)', '  @r = 2', 'end')),
        1,
    ],
    [
        'the condition of an elsif',
        program(G, H, start('@r = 0', 'if g(1) > h(2)', '  @r = 1', 'elsif g(3) > h(2)', '  @r = 2', 'end')),
        2,
    ],
    [
        'the condition of a loop',
        program(G, H, start('@i = 0', '@r = 0', 'until g(@i) > h(2)', '  @i += 1', '  @r += 1', 'end')),
        3,
    ],
    [
        'the subject of a case',
        program(G, H, start('@r = 0', 'case g(3)', 'when h(2)', '  @r = 1', 'when 30', '  @r = 2', 'end')),
        2,
    ],
    [
        'an if in parentheses',
        program(G, start('@a = 2', '@r = g(1) + (if @a > 1', '  @z = g(2)', 'end; 1)', '@q = g(3)')),
        11,
    ],
    [
        'an if in parentheses, two values in it',
        program(G, start('@a = 2', '@r = g(1) + (if @a > 1', '  @z = g(2) + g(4)', 'end; 1)')),
        11,
    ],
    [
        'a call as a command in an if in parentheses',
        program(G, start('@a = 2', '@r = g(1) + (if @a > 1', '  g(2)', 'end; 1)')),
        11,
    ],
    [
        'an if in parentheses in a method that calls itself in the argument',
        program(
            G,
            def('f(n)', 'if n < 1', '  return 0', 'end', 'return g(f(n - 1)) + (if n > 1', '  @z = g(n)', 'end; 1)'),
            start('@r = f(3)'),
        ),
        111,
    ],
    [
        'a call after an if in parentheses',
        program(G, start('@a = 2', '@r = g(1) + (if @a > 1', '  @z = 2', 'end; g(3))')),
        40,
    ],
    [
        'a call after a loop in parentheses',
        program(G, start('@i = 0', '@r = g(1) + (until @i > 2', '  @i += 1', 'end; g(3))')),
        40,
    ],
    [
        'a call after an if in parentheses, in another one',
        program(
            G,
            start(
                ...['@a = 2', '@r = g(1) + (if @a > 1', '  @y = g(5) + (if @a > 1', '    @z = g(2)', '  end; g(6))'],
                'end; g(3)) + g(4)',
            ),
        ),
        80,
    ],
    [
        'a method named as a number of another one',
        program(G, def('g_2(n)', 'return n'), start('@r = g_2(5) + g(g(g(1)))')),
        1005,
    ],
];

describe('Ruby Roundtrip: a method called again before its value is read (#5278)', () => {
    let target, converter;

    beforeEach(() => {
        const made = makeSpriteTarget();
        target = made.target;
        setupRubyGenerator();
        converter = makeConverter(target, made.runtime, { version: '2' });
    });

    // Those with a line in parentheses are written in more lines by the generator before this issue too
    test.each(PROGRAMS.filter(([, code]) => !code.includes('end; ')))(
        'comes back as written: %s',
        async (_name, code) => {
            await expectRoundTrip(converter, target, code, null, { version: '2' });
        },
    );

    const f = (...lines) => def('f(n)', 'if n < 1', '  return 0', 'end', ...lines);
    const callsF = def('h(n)', 'return f(n) + 1');

    test.each([
        ['directly', [G, callsF, f('return g(n) + h(n - 1)')], 12],
        ['through one more method', [G, callsF, def('k(n)', 'return h(n)'), f('return g(n) + k(n - 1)')], 16],
        ['the `def` after', [G, f('return g(n) + h(n - 1)'), callsF], 8],
        ['a value of a string', [callsF, f('return "ab".reverse.length + "abc".reverse.length + h(n - 1)')], 8],
    ])('methods that call each other are an error: %s', async (_name, parts, row) => {
        expect(await converter.targetCodeToBlocks(target, program(...parts))).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(row);
        expect(converter.errors[0].text).toContain('calls "f" in "f" after another method call');
    });

    test('a call before an if in parentheses is written before the if (#5353)', async () => {
        const code = program(G, start('@a = 2', '@r = g(1) + (if @a > 1', '  @z = 2', 'end; g(3))'));
        const written = program(
            G,
            start('@a = 2', '@_ret1 = g(1)', 'if @a > 1', '  @z = 2', 'end', '@r = @_ret1 + g(3)'),
        );
        await expectRoundTrip(converter, target, code, written, { version: '2' });
    });

    test('methods that call each other are not an error when the call comes first', async () => {
        const code = program(G, f('return h(n - 1) + g(n)'), callsF);
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
    });

    const withSuper = (...lines) =>
        [
            ...['module M', '  def f(n)', '    return n * 10', '  end', 'end', ''],
            ...['class Sprite1', '  include M', '', '  def h(n)', '    return n + 1', '  end', ''],
            ...['  def f(n)', ...lines.map((line) => `    ${line}`), '  end', 'end'],
        ].join('\n');

    test('super is not a call of the method itself', async () => {
        const code = withSuper('return h(n) + super(n)');
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
    });

    test('super again in parentheses does not overwrite the value of the first one', async () => {
        const code = withSuper('return super(n) + (if n > 1', '  @z = super(1)', 'end; 1)');
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
        const names = Object.keys(converter.variables);
        expect(names).toContain('_return__super_f_1__');
        expect(names).toContain('_return__super_f_1__1_');
    });

    test('a value that nothing overwrites is kept as before', async () => {
        const code = program(G, def('k(n)', 'return n'), start('@r = g(1) + k(2)', '@s = g(1) + g(2)'));
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
        const names = Object.keys(converter.variables).filter((name) => name.startsWith('_return_'));
        expect(names.sort()).toEqual(['_return_g_', '_return_g_1_', '_return_g_2_', '_return_k_']);
    });

    test('a variable that is not used any more is not left in the project', async () => {
        const code = program(G, H, start('@r = g(1) + h(2)'));
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
        const used = new Set();
        Object.values(converter.blocks).forEach((b) => b.fields.VARIABLE && used.add(b.fields.VARIABLE.value));
        const names = Object.keys(converter.variables).filter((name) => name.startsWith('_return_'));
        expect(names.filter((name) => !used.has(name))).toEqual([]);
    });

    test('the number of another method is not used', async () => {
        const code = program(G, H, def('g_2(n)', 'return n'), start('@r = g(1) + h(2) + g_2(5)'));
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
        const kept = Object.values(converter._context.comments).map(({ text }) => text);
        expect(kept).not.toContain('@ruby:return:g:2');
        expect(kept).toContain('@ruby:return:g:3');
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

describe('A method called again before its value is read when the blocks run (#5278)', () => {
    test.each(PROGRAMS)('the value is that of Ruby: %s', async (_name, code, expected) => {
        const vm = new VM();
        try {
            await vm.loadProject({
                targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
                monitors: [],
                extensions: [],
                meta: { semver: '3.0.0' },
            });
            const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
            vm.setEditingTarget(sprite.id);
            const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
            expect(converter.errors).toEqual([]);
            await converter.apply();
            vm.greenFlag();
            // Without the timer of `vm.start()`: loops take one step each
            vm.runtime.currentStepTime = 1000 / 30;
            for (let i = 0; i < 20; i++) vm.runtime._step();
            // `@r = 1` sets the text "1"
            expect(Number(sprite.lookupVariableByNameAndType('r', '').value)).toBe(expected);
        } finally {
            vm.stopAll();
            vm.runtime.quit();
        }
    });
});
