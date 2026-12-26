// The symbols in the values of a runtime warning (issue #4906). A symbol is the place of its name in the list
// `_symbols_` of the stage when the blocks run, so the values must tell `:ok` from the number 1.
// The programs are converted, applied and run in the VM.
import VM from '@smalruby/scratch-vm';
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { takeSnapshot } from '@smalruby/scratch-vm/src/smalruby/runtime-checks/snapshot';
import { runtimeWarningDetails } from '../../../src/lib/ruby-runtime-warning-details';
import { describeRubyViolation } from '../../../src/lib/ruby-runtime-warnings';
import { targetCodeToBlocks } from '../../../src/lib/ruby-to-blocks-converter';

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

describe('a symbol in the values of a runtime warning', () => {
    let vm;
    let sprite;
    let other;

    beforeEach(async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1'), targetJson(false, 'Sprite2')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        [sprite, other] = vm.runtime.targets.filter((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const apply = async (code, target = sprite) => {
        const converter = await targetCodeToBlocks(vm, target, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };

    // The values at the block in the input of the only `think` of the program, when it runs.
    const valuesAtThink = () => {
        const blocks = sprite.blocks;
        const think = Object.values(blocks._blocks).find((block) => block.opcode === 'looks_think');
        const blockId = think.inputs.MESSAGE.block;
        let details;
        vm.runtime._primitives.looks_think = (args, util) => {
            const snapshot = takeSnapshot({ blockId, target: util.target, thread: util.thread });
            details = runtimeWarningDetails(snapshot, {
                lineOf: () => 1,
                runLines: ['when_flag_clicked do'],
                targets: { target: util.target, stage: vm.runtime.getTargetForStage(), all: vm.runtime.targets },
            });
        };
        const isCalled = new Set(['procedures_definition']);
        const hat = blocks.getScripts().find((id) => !isCalled.has(blocks.getBlock(id).opcode));
        vm.runtime.currentStepTime = 33; // the runtime is stepped by hand
        vm.runtime._pushThread(hat, sprite);
        for (let i = 0; i < 20 && !details; i++) vm.runtime._step();
        expect(details).toBeDefined();
        return details.values.map(({ name, value, length }) =>
            length === null ? `${name} ${value}` : `${name} ${value} (${length})`,
        );
    };

    test.each([
        ['an instance variable', '@s = :ok\nthink(10 / @s)', ['@s :ok']],
        ['a variable of the stage', '$s = :ok\nthink(10 / $s)', ['$s :ok']],
        ['a local variable', 's = :ok\nthink(10 / s)', ['s :ok']],
        ['a symbol in quotes', '@s = :"a b"\nthink(10 / @s)', ['@s :"a b"']],
        ['the second symbol', '@s = :ok\n@s = :ng\nthink(10 / @s)', ['@s :ng']],
        ['a hash', '@h = {a: :ok, b: 5, c: "x"}\nthink(@h[:zz])', ['@h {a: :ok, b: 5, c: "x"} (3)']],
        ['a hash of the stage', '$h = {a: :ok}\nthink($h[:zz])', ['$h {a: :ok} (1)']],
        ['a hash in a local variable', 'h = {a: :ok}\nthink(h[:zz])', ['h {a: :ok} (1)']],
        ['a hash with a key put later', '@h = {}\n@h[:a] = :ok\nthink(@h[:zz])', ['@h {a: :ok} (1)']],
        ['a variable copied to another', '@s = :ok\n@t = @s\nthink(10 / @t)', ['@t :ok']],
        ['a value of a hash', '@h = {a: :ok}\n@t = @h[:a]\nthink(10 / @t)', ['@t :ok']],
        ['an item of an array', '@s = :ok\n@a = [7, 8]\n@a.push(@s)\nthink(@a[9])', ['@a [7, 8, :ok] (3)']],
        ['two variables copied to each other', '@s = :ok\n@t = @s\n@s = @t\nthink(10 / @s)', ['@s :ok']],
        ['an argument', 'def foo(n)\n  think(10 / n)\nend\n@s = :ok\nfoo(@s)', ['n :ok']],
        [
            'an argument passed to another method',
            'def foo(n)\n  think(10 / n)\nend\ndef bar(m)\n  foo(m)\nend\n@s = :ok\nbar(@s)',
            ['n :ok'],
        ],
        ['a symbol returned by a method', 'def bar\n  return :ok\nend\n@s = bar\nthink(10 / @s)', ['@s :ok']],
        ['the last value of a method', 'def bar\n  :ok\nend\n@s = bar\nthink(10 / @s)', ['@s :ok']],
        ['an index', '@s = :ok\n@a = [5]\nthink(@a[@s])', ['@a [5] (1)', '@s :ok']],
        // The variable gets a number as well, but not the one it has.
        ['a variable that was 0 first', '@s = 0\n@s = :ok\nthink(10 / @s)', ['@s :ok']],
    ])('writes %s as the student did', async (_name, code, expected) => {
        await apply(code);
        expect(valuesAtThink()).toEqual(expected);
    });

    test.each([
        ['a number of a variable that also gets the symbol of it', '@s = :ok\n@s = 1\nthink(10 / @s)', ['@s 1']],
        ['a number that is no symbol', '@s = :ok\n@s = 0\nthink(10 / @s)', ['@s 0']],
        ['a calculation', '@s = :ok\n@s = 3 - 2\nthink(10 / @s)', ['@s 1']],
        ['a variable that is changed', '@s = :ok\n@s = 0\n@s += 1\nthink(10 / @s)', ['@s 1']],
        ['a variable next to a symbol', '@t = :ok\n@s = 1\nthink(@t / @s)', ['@t :ok', '@s 1']],
        ['a hash with the number and the symbol', '@h = {a: :ok, b: 1}\nthink(@h[:zz])', ['@h {a: 1, b: 1} (2)']],
        ['an argument given both', 'def foo(n)\n  think(10 / n)\nend\n@s = :ok\nfoo(1)\nfoo(@s)', ['n 1']],
        ['a string of the name', '@t = :ok\n@s = "ok"\nthink(10 / @s)', ['@s "ok"']],
        ['an array', '@t = :ok\n@a = [1, "ok"]\nthink(@a[9])', ['@a [1, "ok"] (2)']],
    ])('keeps %s', async (_name, code, expected) => {
        await apply(code);
        expect(valuesAtThink()).toEqual(expected);
    });

    test('keeps the number of a variable of the stage that another sprite sets to it', async () => {
        await apply('$s = 1', other);
        await apply('$s = :ok\nthink(10 / $s)');
        expect(valuesAtThink()).toEqual(['$s 1']);
    });

    // The methods of the two sprites have the same name: the call of each must be looked at.
    test('keeps the number of a variable of the stage that the same method of another sprite puts', async () => {
        const method = 'def foo(n)\n  $s = n\nend\n';
        await apply(`${method}foo(1)`, other);
        await apply(`${method}@q = :ok\nfoo(@q)\nthink(10 / $s)`);
        expect(valuesAtThink()).toEqual(['$s 1']);
    });

    test('keeps the number a variable has from the start (no block puts it), also when it is copied', async () => {
        await apply('@s = :ok\n@s = @t\nthink(10 / @s)');
        sprite.lookupVariableByNameAndType('t', '').value = 1;
        expect(valuesAtThink()).toEqual(['@s 1']);
    });

    test.each([
        ['@s = :ok\nthink(@s.to_s.to_i)', ['@s :ok']],
        ['think(:ok.to_s)', []],
    ])('leaves out the list of the names of the symbols: %j', async (code, expected) => {
        await apply(code);
        expect(valuesAtThink()).toEqual(expected);
    });

    // `nil.to_s` of Ruby is "": it is not a mistake, and `$_symbols_[-1]` is not what the student wrote.
    test.each([
        ['the name of a symbol before it is put', 'think(@s.to_s)\n@s = :ok', [null]],
        ['an item of an array', '@s = :ok\n@a = [5]\nthink(@a[9])', ['@a']],
    ])('tells the violation of %s with the names the student wrote only', async (_name, code, expected) => {
        await apply(code);
        const told = [];
        vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (event) => {
            const stage = vm.runtime.getTargetForStage();
            const described = describeRubyViolation(event, { target: sprite, stage, version: '2' });
            told.push(described && described.name);
        });
        RuntimeChecks.of(vm.runtime).enable();
        valuesAtThink();
        expect(told).toEqual(expected);
    });

    // A clone has the blocks of its sprite, but the comments (the markers) are on the sprite only.
    describe('on a clone', () => {
        const runOnClone = () => {
            const original = sprite;
            sprite = original.makeClone();
            vm.runtime.addTarget(sprite);
            const told = [];
            vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (event) => {
                const stage = vm.runtime.getTargetForStage();
                const described = describeRubyViolation(event, { target: sprite, stage, version: '2' });
                told.push(described && described.message.id.split('.').pop());
            });
            RuntimeChecks.of(vm.runtime).enable();
            return { values: valuesAtThink(), told };
        };

        test.each([
            ['a symbol', '@s = :ok\nthink(10 / @s)', { values: ['@s :ok'], told: [] }],
            ['a hash', '@h = {a: :ok}\nthink(@h[:zz])', { values: ['@h {a: :ok} (1)'], told: ['hashKeyNotFound'] }],
            ['a local variable', 's = 0\nthink(10 / s)', { values: ['s 0'], told: ['divisionByZero'] }],
            ['the name of a symbol before it is put', 'think(@s.to_s)\n@s = :ok', { values: ['@s 0'], told: [null] }],
            [
                'the value a method returned',
                'def bar(n)\n  return n\nend\nthink(bar(5) / bar(0))',
                { values: ['bar 5', 'bar 0'], told: ['divisionByZero'] },
            ],
        ])('tells %s as on its sprite', async (_name, code, expected) => {
            await apply(code);
            expect(runOnClone()).toEqual(expected);
        });
    });

    // `return` puts the value in a variable that the conversion makes (`_return_bar_`), and an earlier call of
    // the line is kept in another one (`_return_bar_1_`): the student wrote only `bar` (issue #4919).
    describe('of a method that returns a value', () => {
        const RETURNS = 'def bar\n  return 0\nend\n';

        test.each([
            ['`return`', `${RETURNS}think(10 / bar)`, ['bar 0']],
            ['the last value', 'def bar\n  0\nend\nthink(10 / bar)', ['bar 0']],
            ['a string', 'def bar\n  return "abc"\nend\nthink(10 / bar)', ['bar "abc"']],
            ['a symbol', 'def bar\n  return :ok\nend\nthink(10 / bar)', ['bar :ok']],
            ['a symbol of a variable', 'def bar\n  return @s\nend\n@s = :ok\nthink(10 / bar)', ['bar :ok']],
            [
                'two calls in a line, in the order of the line',
                'def bar(n)\n  return n\nend\nthink(bar(5) / bar(0))',
                ['bar 5', 'bar 0'],
            ],
            [
                'two methods',
                'def bar\n  return 0\nend\ndef foo\n  return 7\nend\nthink(foo / bar)',
                ['foo 7', 'bar 0'],
            ],
            [
                'a method that returns the value of another one',
                `${RETURNS}def foo\n  bar\nend\nthink(10 / foo)`,
                ['foo 0'],
            ],
            [
                'two calls in a line and a method of the name that would keep the first (issue #4973)',
                'def bar(n)\n  return n\nend\ndef bar_1\n  return 7\nend\nthink((bar(5) + bar_1) / bar(0))',
                ['bar 5', 'bar_1 7', 'bar 0'],
            ],
            ['a name that ends in a number', 'def bar_1\n  return 0\nend\nthink(10 / bar_1)', ['bar_1 0']],
            ['a name with `?`', 'def zero?\n  return 0\nend\nthink(10 / zero?)', ['zero? 0']],
            ['a name with `_` in front', 'def _end\n  return 0\nend\nthink(10 / _end)', ['_end 0']],
            ['a Japanese name', 'def わる数\n  return 0\nend\nthink(10 / わる数)', ['わる数 0']],
        ])('writes the method of %s', async (_name, code, expected) => {
            await apply(code);
            expect(valuesAtThink()).toEqual(expected);
        });

        test('writes `super` for the value of the method of a module', async () => {
            await apply(
                [
                    'module Zero',
                    '  def bar',
                    '    return 0',
                    '  end',
                    'end',
                    'class Sprite1',
                    '  include Zero',
                    '  def bar',
                    '    think(10 / super)',
                    '    return 1',
                    '  end',
                    '  when_flag_clicked do',
                    '    bar',
                    '  end',
                    'end',
                ].join('\n'),
            );
            expect(valuesAtThink()).toEqual(['super 0']);
        });

        test('writes the method when the project is saved and opened again', async () => {
            await apply('def bar(n)\n  return n\nend\nthink(bar(5) / bar(0))');
            await vm.loadProject(vm.toJSON());
            sprite = vm.runtime.targets.find((t) => t.getName() === 'Sprite1');
            expect(valuesAtThink()).toEqual(['bar 5', 'bar 0']);
        });

        test('keeps a variable that the student named like one', async () => {
            await apply('@_return_bar_ = 0\nthink(10 / @_return_bar_)');
            expect(valuesAtThink()).toEqual(['@_return_bar_ 0']);
        });
    });

    test('keeps a list of a sprite that the student named `_symbols_`', async () => {
        await apply('@_symbols_ = [1, 2]\nthink(@_symbols_[9])');
        expect(valuesAtThink()).toEqual(['@_symbols_ [1, 2] (2)']);
    });
});
