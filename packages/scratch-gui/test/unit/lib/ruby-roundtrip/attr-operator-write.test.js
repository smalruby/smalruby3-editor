// === Smalruby: This file is Smalruby-specific (`self.w += 1` of attr_accessor, issue #5368) ===
/**
 * With `attr_accessor :w`, `self.w = 1` set the variable `@w`, but `self.w += 1` was the wrong instruction.
 * It makes the same blocks as `@w += 1`, and the generator writes it back as `self.w += 1`.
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
const indent = (text, width = 2) => text.replace(/^(?=.)/gm, ' '.repeat(width));
const FOO = 'def foo(n)\n  return n\nend';
const programOf = (lines, attr = 'attr_accessor :w', method = '') =>
    [
        `class Sprite1\n${indent(attr)}`,
        method && indent(method),
        `  when_flag_clicked do\n${indent(lines.join('\n'), 4)}\n  end\nend`,
    ]
        .filter(Boolean)
        .join('\n\n');

describe('Ruby Roundtrip: self.w += 1 of attr_accessor (#5368)', () => {
    let vm;

    beforeEach(() => setupRubyGenerator());

    const quit = () => {
        if (!vm) return;
        vm.stopAll();
        vm.runtime.quit();
        vm = null;
    };
    afterEach(quit);

    const convert = async (code) => {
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
        return { sprite, converter: await targetCodeToBlocks(vm, sprite, code, null, { version: '2' }) };
    };

    /**
     * Convert a Ruby program and make the Ruby from its blocks.
     * @param {string} code - The Ruby.
     * @returns {Promise<object>} `ruby`, the `sprite` and the `opcodes` of its blocks.
     */
    const roundTrip = async (code) => {
        const { sprite, converter } = await convert(code);
        expect(converter.errors).toEqual([]);
        await converter.apply();
        RubyGenerator.currentTarget = sprite;
        const ruby = RubyGenerator.targetToCode(sprite, { version: '2' }).trim();
        const opcodes = Object.values(sprite.blocks._blocks)
            .map((b) => b.opcode)
            .sort();
        return { ruby, sprite, opcodes };
    };

    const run = async (code) => {
        const result = await roundTrip(code);
        vm.start();
        vm.greenFlag();
        for (let i = 0; i < 40 && vm.runtime.threads.length > 0; i++) await sleep(20);
        const values = Object.fromEntries(
            Object.values(result.sprite.variables)
                .filter((v) => v.type === '')
                .map((v) => [v.name, String(v.value)]),
        );
        return { ...result, values };
    };

    test.each([
        ['+= of a number', ['self.w = 1', 'self.w += 2'], '3'],
        ['-=', ['self.w = 5', 'self.w -= 2'], '3'],
        ['*=', ['self.w = 5', 'self.w *= 2'], '10'],
        ['/=', ['self.w = 6', 'self.w /= 2'], '3'],
        ['%=', ['self.w = 5', 'self.w %= 3'], '2'],
        ['+= of a text', ['self.w = "a"', 'self.w += "b"'], 'ab'],
        ['+= of a text that reads as a number', ['self.w = "a"', 'self.w += "12"'], 'a12'],
        ['+= of an expression with itself', ['self.w = 2', 'self.w += w * 3'], '8'],
        ['+= of two texts', ['self.w = "a"', 'self.w += "cd".reverse'], 'adc', null],
        ['+= of a number to the value of a method', ['self.w = foo(1)', 'self.w += 1'], '2', FOO],
        ['+= of a text to the value of a method', ['self.w = foo("q")', 'self.w += "-"'], 'q-', FOO],
        ['+= of the value of a method', ['self.w = 1', 'self.w += foo(2)'], '3', FOO],
    ])(
        '%s',
        async (_name, lines, value, method = '') => {
            const code = programOf(lines, 'attr_accessor :w', method || '');
            const first = await run(code);
            expect(first.values.w).toBe(value);
            // The same blocks as `@w += 1`
            const same = await roundTrip(code.replace(/self\.w/g, '@w'));
            expect(first.opcodes).toEqual(same.opcodes);
            expect(first.ruby).toBe(same.ruby);
            // A method with a receiver becomes a statement of its own (`@_ret1 = ...`)
            if (method !== null) expect(first.ruby).toBe(code);
            const second = await run(first.ruby);
            expect(second.values.w).toBe(value);
            expect(second.ruby).toBe(first.ruby);
        },
        20000,
    );

    // Two values that the user types are added, as `@w = answer` and `@w += answer` are (P15)
    test.each([
        ['attr_accessor', 'answer', 'self.w += answer'],
        ['attr_accessor', 'gets', 'self.w += gets'],
        ['attr_writer', 'answer', '@w += answer'],
    ])('%s: a value from %s and another are added', async (attr, input, line) => {
        const code = programOf([`self.w = ${input}`, line], `${attr} :w`);
        const first = await roundTrip(code);
        expect(first.opcodes).toContain('data_changevariableby');
        expect(first.opcodes).toEqual((await roundTrip(code.replace(/self\.w/g, '@w'))).opcodes);
        expect(first.ruby).toBe(code);
    });

    test('a value from answer that a command of the sprite takes says nothing about the variable', async () => {
        const lines = ['self.x = answer', '@x = "a".upcase', '@x += answer'];
        const { opcodes } = await roundTrip(programOf(lines));
        expect(opcodes).toContain('operator_join');
    });

    test('in a method', async () => {
        const code = programOf(['self.w = 1', 'up(2)'], 'attr_accessor :w', 'def up(n)\n  self.w += n\nend');
        const first = await run(code);
        expect(first.values.w).toBe('3');
        expect(first.ruby).toBe(code);
    }, 20000);

    test('an attribute named as a command of the sprite', async () => {
        const code = programOf(['self.x = 1', 'self.x += 2'], 'attr_accessor :x');
        const { ruby, sprite, values } = await run(code);
        expect(values.x).toBe('3');
        expect(sprite.x).toBe(0);
        expect(ruby).toBe(code);
    }, 20000);

    test('the commands of the sprite are as before', async () => {
        const code = programOf(['self.x += 10', 'self.size += 5', 'self.w += 1']);
        const { ruby, sprite, opcodes } = await run(code);
        expect(opcodes).toEqual(expect.arrayContaining(['motion_changexby', 'looks_changesizeby']));
        expect(sprite.x).toBe(10);
        expect(ruby).toBe(code);
    }, 20000);

    test('a list named as a command of the sprite is as before', async () => {
        const { ruby, sprite } = await roundTrip(programOf(['@x = "1:2".split(":")', 'self.x += 10']));
        expect(Object.values(sprite.variables).find((v) => v.name === 'x').type).toBe('list');
        expect(ruby).toContain('self.x += 10');
    });

    test('attr_reader and attr_writer of the same name are an attr_accessor', async () => {
        const lines = ['self.w = 1', 'self.w += 2', 'say(w)'];
        const { ruby, values } = await run(programOf(lines, 'attr_reader :w\nattr_writer :w'));
        expect(values.w).toBe('3');
        expect(ruby).toBe(programOf(lines));
    }, 20000);

    test.each(['attr_reader', 'attr_writer', 'attr_accessor :v\nattr_reader'])(
        '%s only: an error as before',
        async (attr) => {
            const { converter } = await convert(programOf(['self.w += 1'], `${attr} :w`));
            expect(converter.errors).toHaveLength(1);
            expect(converter.errors[0].source).toBe('self.w += 1');
        },
    );

    test('no attribute: an error as before', async () => {
        const { converter } = await convert(programOf(['self.w += 1'], 'attr_accessor :v'));
        expect(converter.errors).toHaveLength(1);
    });

    test('a text joined to an attribute that a number is added to is an error, as @w is', async () => {
        for (const name of ['@w', 'self.w']) {
            const { converter } = await convert(programOf([`${name} += 1`, '@r = @w + "-"']));
            expect(converter.errors.map((error) => error.source)).toEqual(['@r = @w + "-"']);
        }
    });

    // The generator wrote `self.w = 1` / `w` for these, which cannot be converted
    test.each([
        ['attr_reader', ['@w = 1', '@w += 2', 'say(w)']],
        ['attr_writer', ['self.w = 1', '@w += 2', 'say(@w)']],
    ])('%s: only what the attribute has is written with it', async (attr, lines) => {
        const code = programOf(lines, `${attr} :w`);
        const { ruby } = await roundTrip(code);
        expect(ruby).toBe(code);
    });
});
