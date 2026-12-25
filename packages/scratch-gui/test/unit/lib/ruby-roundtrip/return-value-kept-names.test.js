// === Smalruby: This file is Smalruby-specific (the variables that keep return values, issue #4973) ===
/**
 * An earlier call of a line keeps its return value in `_return_foo_<N>_`. That is also the return variable
 * of a method named `foo_<N>`, so `foo(5) + foo_1 + foo(0)` read 100 for `foo(5)`: the number of a method
 * is not used to keep a value.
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
});

const FOO = 'def foo(n)\n  return n\nend\n\n';
const method = (name, value) => `def ${name}\n  return ${value}\nend\n\n`;
const main = (...lines) => `when_flag_clicked do\n${lines.map((line) => `  ${line}`).join('\n')}\nend`;

describe('Ruby Roundtrip: the variables that keep the return values of a line (#4973)', () => {
    let vm;

    const spriteNamed = (name) => vm.runtime.targets.find((t) => t.isOriginal && t.getName() === name);

    beforeEach(async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1'), targetJson(false, 'Sprite2')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        vm.setEditingTarget(spriteNamed('Sprite1').id);
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const apply = async (code, spriteName = 'Sprite1') => {
        const converter = await targetCodeToBlocks(vm, spriteNamed(spriteName), code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };

    const saveAndOpen = () => vm.loadProject(JSON.parse(JSON.stringify(vm.toJSON())));

    const toRuby = () => {
        const sprite = spriteNamed('Sprite1');
        setupRubyGenerator();
        RubyGenerator.currentTarget = sprite;
        return RubyGenerator.targetToCode(sprite, { version: '2' }).trim();
    };

    // The value of `@x` after the scripts of the green flag end.
    const xAfterRun = () => {
        const sprite = spriteNamed('Sprite1');
        vm.runtime.currentStepTime = 33; // the runtime is stepped by hand
        const threads = vm.runtime.startHats('event_whenflagclicked', null, sprite);
        expect(threads).toHaveLength(1);
        for (let i = 0; i < 50 && vm.runtime.threads.length > 0; i++) vm.runtime._step();
        expect(vm.runtime.threads).toHaveLength(0);
        return Number(sprite.lookupVariableByNameAndType('x', '').value);
    };

    // The names of the variables that keep a value (`foo_2`), without the ones the methods return in.
    const keptNames = (...methods) =>
        Object.values(spriteNamed('Sprite1').variables)
            .map(({ name }) => (name.match(/^_return_(.+)_$/) || [])[1])
            .filter((name) => name && !methods.includes(name))
            .sort();

    test.each([
        ['a method of the same name', FOO + method('foo_1', 100) + main('@x = foo(5) + foo_1 + foo(0)'), 105],
        ['a `def` before the method', method('foo_1', 100) + FOO + main('@x = foo(5) + foo_1 + foo(0)'), 105],
        [
            'methods of the next numbers',
            FOO +
                method('foo_1', 100) +
                method('foo_2', 1000) +
                main('@x = foo(5) + foo_1 + foo_2 + foo(7) + foo(0)'),
            1112,
        ],
        [
            'a method that keeps a value too',
            `${FOO}def foo_1(n)\n  return n\nend\n\n${main('@x = foo(5) + foo_1(10) + foo_1(20) + foo(0)')}`,
            35,
        ],
        [
            'a method that returns its last value',
            `${FOO}def foo_1\n  100\nend\n\n${main('@x = foo(5) + foo_1 + foo(0)')}`,
            105,
        ],
        [
            'the calls in the condition of a loop',
            FOO + method('foo_1', 100) + main('@x = 0', 'while foo(@x) + foo_1 + foo(0) < 103', '  @x += 1', 'end'),
            3,
        ],
    ])('runs as Ruby and comes back as it was: %s', async (_name, code, expected) => {
        await apply(code);
        expect(toRuby()).toBe(code);
        expect(xAfterRun()).toBe(expected);

        await saveAndOpen();
        expect(toRuby()).toBe(code);
        expect(xAfterRun()).toBe(expected);
    });

    test('a method of a module of another sprite counts', async () => {
        await apply(
            dedent`
                module M
                  def foo_1
                    return 100
                  end
                end

                class Sprite2
                  include M
                end
            `,
            'Sprite2',
        );
        await apply(dedent`
            class Sprite1
              include M

              def foo(n)
                return n
              end

              when_flag_clicked do
                @x = foo(5) + foo_1 + foo(0)
              end
            end
        `);
        expect(xAfterRun()).toBe(105);
    });

    test('the calls in a method of a module of another sprite keep their values', async () => {
        await apply(
            dedent`
                module M
                  def foo(n)
                    return n
                  end

                  def total
                    return foo(5) + foo(1)
                  end
                end

                class Sprite2
                  include M
                end
            `,
            'Sprite2',
        );
        await apply(dedent`
            class Sprite1
              include M

              when_flag_clicked do
                @x = total
              end
            end
        `);
        expect(toRuby()).toContain('return foo(5) + foo(1)');
        expect(xAfterRun()).toBe(6);
    });

    test('skips only the numbers of the methods', async () => {
        await apply(FOO + method('foo_2', 100) + main('@x = foo(1) + foo(2) + foo_2 + foo(3)'));
        expect(keptNames('foo', 'foo_2')).toEqual(['foo_1', 'foo_3']);
        expect(xAfterRun()).toBe(106);
    });

    test('keeps the names when no method has the number', async () => {
        await apply(FOO + method('foo_10', 100) + main('@x = foo(1) + foo(2) + foo_10 + foo(3)'));
        expect(keptNames('foo', 'foo_10')).toEqual(['foo_1', 'foo_2']);
        expect(xAfterRun()).toBe(106);
    });
});
