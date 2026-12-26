// === Smalruby: This file is Smalruby-specific (a method call on the right of `+=`, issue #5271) ===
/**
 * `@r += foo(1)` was the error of a wrong instruction: the call on the right was not converted as a value,
 * unlike `@r = foo(1)` and `@r += foo(1) + 1`.
 */
import VM from '@smalruby/scratch-vm';
import dedent from 'dedent';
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

const indent = (code) => code.replace(/^(?=.)/gm, '  ');
const program = (body) => `def self.foo(n)\n  return n + 1\nend\n\nself.when(:flag_clicked) do\n${indent(body)}\nend`;

describe('Ruby Roundtrip: a method call on the right of a compound assignment (#5271)', () => {
    let target, converter;

    beforeEach(() => {
        const made = makeSpriteTarget();
        target = made.target;
        setupRubyGenerator();
        converter = makeConverter(target, made.runtime);
    });

    test.each([
        '@r += foo(1)',
        '@r *= foo(1)',
        '@r /= foo(1)',
        '@r %= foo(1)',
        '$r += foo(1)',
        '$r *= foo(1)',
        'count = 1\ncount += foo(1)',
        'count = 1\ncount -= foo(1)',
        'count = 1\ncount *= foo(1)',
        '@s = "a"\n@s += foo(1)',
        '@r += foo(foo(1))',
        '@r += foo("ab".reverse.length)',
        '@r += foo(1)\n@r += foo(2)\nsay(foo(1) + foo(2))',
        'self.x += foo(1)',
        'self.y += foo(1)',
        'self.direction += foo(1)',
        'self.direction -= foo(1)',
        'self.size += foo(1)',
        'self.volume += foo(1)',
        '@r -= foo(1)',
        '$r -= foo(1)',
        'loop do\n  @r += foo(1)\nend',
    ])('%s', async (body) => {
        await expectRoundTrip(converter, target, program(body));
    });

    test.each(['pen.size += foo(1)', 'pen.color += foo(1)', 'music.tempo += foo(1)'])(
        'Ruby version 2: %s',
        async (body) => {
            const made = makeSpriteTarget();
            await expectRoundTrip(
                makeConverter(made.target, made.runtime, { version: '2' }),
                made.target,
                `def foo(n)\n  return n + 1\nend\n\n${body}`,
            );
        },
    );

    // These have no block for `-=`: the same Ruby as for any other block on the right.
    test.each([
        ['self.x -= foo(1)', 'self.x += 0 - foo(1)'],
        ['self.size -= foo(1)', 'self.size += 0 - foo(1)'],
        ['self.volume -= foo(1)', 'self.volume += 0 - foo(1)'],
    ])('%s', async (body, written) => {
        await expectRoundTrip(converter, target, program(body), program(written));
    });

    test.each(['@r += bar(1)', 'count = 1\ncount += bar(1)', 'self.size += bar(1)', '@r += move(1)'])(
        'a call that returns no value is still an error: %s',
        async (body) => {
            const code = `def self.bar(n)\n  move(n)\nend\n\n${program(body)}`;
            expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
            expect(converter.errors).toHaveLength(1);
        },
    );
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

describe('A method call on the right of a compound assignment when the blocks run (#5271)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('the variables get the values of the calls', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        const code = dedent`
            def foo(n)
              return n + 1
            end

            def total(n)
              if n < 1
                return 0
              end
              t = total(n - 1)
              t += n
              return t
            end

            def total_after_set(n)
              if n < 1
                return 0
              end
              t = n
              t += total_after_set(n - 1)
              return t
            end

            def bump(n)
              @changed = 100
              return n
            end

            when_flag_clicked do
              @add = 1
              @add += foo(1)
              @sub = 10
              @sub -= foo(1)
              @mul = 3
              @mul *= foo(foo(1))
              $global = 5
              $global += foo(1)
              count = 7
              count += foo(1)
              count -= foo(2)
              @local = count
              @twice = 0
              @twice += foo(1) + foo(10)
              @twice += foo(100)
              @text = "a"
              @text += foo(1)
              self.x += foo(29)
              self.y -= foo(9)
              @total = 1
              @total += total(3)
              @total_after_set = total_after_set(3)
              @changed = 1
              @changed += bump(1)
            end
        `;
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();

        vm.start();
        vm.greenFlag();
        await new Promise((resolve) => setTimeout(resolve, 300));

        const value = (name) => sprite.lookupVariableByNameAndType(name, '').value;
        expect(value('add')).toBe(3);
        expect(value('sub')).toBe(8);
        expect(value('mul')).toBe(9);
        expect(value('global')).toBe(7);
        expect(value('local')).toBe(6);
        expect(value('twice')).toBe(114);
        expect(value('text')).toBe('a2');
        expect(sprite.x).toBe(30);
        expect(sprite.y).toBe(-10);
        expect(value('total')).toBe(7);
        // Not the values of Ruby (6 and 2): the call runs before the variable is read, as in
        // `t = t + total(n - 1)`. The language spec tells about both (the differences from Ruby).
        expect(value('total_after_set')).toBe(4);
        expect(value('changed')).toBe(101);
    }, 20000);
});
