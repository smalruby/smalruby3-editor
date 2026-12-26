// === Smalruby: This file is Smalruby-specific (a call of the method itself after another call, issue #5270) ===
/**
 * `return g(n) + f(n - 1)` in `f` gave a value that differs from Ruby without an error: the value of `g(n)` is
 * kept in `@_return_g_` until the line reads it, and `f(n - 1)` calls `g` again in between. A call of the
 * method itself between another call and the line that reads its value is an error. A value read before the
 * call of the method itself runs (`f(g(n))`) is right, so it is not an error.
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
const G = def('g(n)', 'return n * 10');
const f = (...lines) => def('f(n)', 'if n < 1', '  return 0', 'end', ...lines);
const program = (...parts) => parts.join('\n\n');

describe('Ruby Roundtrip: a call of the method itself after another call in the same line (#5270)', () => {
    let target, converter;

    beforeEach(() => {
        const made = makeSpriteTarget();
        target = made.target;
        setupRubyGenerator();
        converter = makeConverter(target, made.runtime, { version: '2' });
    });

    test.each([
        ['a return', ['return g(n) + f(n - 1)']],
        ['the value of the last line', ['g(n) + f(n - 1)']],
        ['an assignment', ['@x = g(n) + f(n - 1)', 'return @x']],
        ['the condition of an if', ['if g(n) > f(n - 1)', '  return n', 'end', 'return 1']],
        [
            'the condition of an elsif',
            ['if n > 9', '  return 1', 'elsif g(n) > f(n - 1)', '  return n', 'end', 'return 2'],
            10,
        ],
        ['the condition of a while', ['while g(n) < f(n - 1)', '  move(1)', 'end', 'return n']],
        ['the subject of a case', ['case g(n)', 'when f(n - 1)', '  move(1)', 'end', 'return n'], 9],
        ['parentheses', ['return g(n) + (f(n - 1) + 1)']],
        ['a line in parentheses', ['return g(n) + (@z = f(n - 1); @z)']],
        ['an if in parentheses', ['return g(n) + (if n > 1', '  @z = f(n - 1)', 'end; 1)'], 9],
        ['two arguments of a command', ['say(g(n), f(n - 1))', 'return n']],
        ['a method with a method of a string in its argument', ['return g("ab".reverse.length) + f(n - 1)']],
        ['methods of strings in both arguments', ['return g("ab".reverse.length + n) + f("abc".reverse.length + n)']],
        ['a call of the method itself in the argument too', ['return g(f(n - 1)) + f(n - 2)']],
    ])('an error: %s', async (_name, lines, row = 8) => {
        expect(await converter.targetCodeToBlocks(target, program(G, f(...lines)))).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(row);
        expect(converter.errors[0].text).toContain('calls "f" in "f" after another method call');
    });

    test('super before the call of the method itself is an error, and after it is not', async () => {
        const withSuper = (line) =>
            [
                ...['module M', '  def f(n)', '    return n * 10', '  end', 'end', ''],
                ...['class Sprite1', '  include M', '', '  def f(n)', '    if n < 1', '      return 0', '    end'],
                ...[`    return ${line}`, '  end', 'end'],
            ].join('\n');
        expect(await converter.targetCodeToBlocks(target, withSuper('super(n) + f(n - 1)'))).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(13);
        expect(converter.errors[0].text).toContain('calls "f" in "f" after another method call');
        expect(await converter.targetCodeToBlocks(target, withSuper('f(n - 1) + super(n)'))).toBe(true);
    });

    test.each([
        ['the call of the method itself first', ['return f(n - 1) + g(n)']],
        ['a value in the argument', ['return f(g(n)) + 1']],
        ['two values in the argument', ['return f(g(n) + g(1))']],
        ['a value in the argument and one after the call', ['return f(g(n)) + g(1)']],
        ['a value in the argument of a method in the argument', ['return f(g(g(n)))']],
        ['the value of the method itself in its argument', ['return f(f(n - 1))']],
        ['a call in the line before', ['@x = g(n)', 'return @x + f(n - 1)']],
    ])('not an error: %s', async (_name, lines) => {
        // `g` is used in another place too, so its value is kept in a variable of the line.
        const code = program(G, f(...lines), '@a = g(3)');
        await expectRoundTrip(converter, target, code, null, { version: '2' });
        const alone = makeSpriteTarget();
        await expectRoundTrip(
            makeConverter(alone.target, alone.runtime, { version: '2' }),
            alone.target,
            program(G, f(...lines)),
            null,
            { version: '2' },
        );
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

describe('A call of the method itself and other calls in one line when the blocks run (#5270)', () => {
    test('the values are those of Ruby', async () => {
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
            const recursive = (name, line) => def(`${name}(n)`, 'if n < 1', '  return 0', 'end', line);
            const code = program(
                G,
                recursive('first', 'return first(n - 1) + g(n)'),
                recursive('argument', 'return argument(g(n) - n * 9 - 1) + 1'),
                recursive('arguments', 'return arguments(g(n) + g(1) - n * 9 - 11) + 1'),
                recursive('both', 'return both(g(n) - n * 9 - 1) + g(n)'),
                def('nested(n)', 'if n > 100', '  return n - 10', 'end', 'return nested(nested(n + 11))'),
                [
                    'when_flag_clicked do',
                    '  @first = first(3)',
                    '  @argument = argument(3)',
                    '  @arguments = arguments(3)',
                    '  @both = both(3)',
                    '  @nested = nested(95)',
                    'end',
                ].join('\n'),
            );
            const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
            expect(converter.errors).toEqual([]);
            await converter.apply();
            vm.start();
            vm.greenFlag();
            await new Promise((resolve) => setTimeout(resolve, 300));

            const value = (name) => sprite.lookupVariableByNameAndType(name, '').value;
            expect(value('first')).toBe(60);
            expect(value('argument')).toBe(3);
            expect(value('arguments')).toBe(3);
            expect(value('both')).toBe(60);
            expect(value('nested')).toBe(91);
        } finally {
            vm.stopAll();
            vm.runtime.quit();
        }
    }, 20000);
});
