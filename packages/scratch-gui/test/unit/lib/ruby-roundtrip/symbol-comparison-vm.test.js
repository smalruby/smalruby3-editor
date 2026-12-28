// === Smalruby: This file is Smalruby-specific (a symbol in a comparison keeps its meaning) ===
/**
 * `@s == :a` lost the symbol and came back as `@s == 0` (issue #4721). A symbol is the place of its
 * name in the list `_symbols_` of the stage, so the list must have the names when the blocks run:
 * it was empty, and every symbol was 0 (`@s = :a` made `@s == :b` true).
 * `@s.to_s` is the name of the symbol as well (issue #4740).
 */
import VM from '@smalruby/scratch-vm';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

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

describe('a symbol in a comparison (#4721)', () => {
    let vm;
    let sprite;

    beforeEach(async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1'), targetJson(false, 'Sprite2')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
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
    const symbols = () => vm.runtime.getTargetForStage().lookupVariableByNameAndType('_symbols_', 'list').value;

    test.each([
        ['say(@s == :a)'],
        ['say(:a == @s)'],
        ['say(@s == :"a b")'],
        ['say(1 == :a)'],
        ['say(:a.to_s == "a")'],
        ['say(:a.to_s > "b")'],
        ['say(:a.to_s >= "b")'],
        // `:a.to_s` is a text: it was taken as a symbol, which has no such methods (issue #4908)
        ['say(:a.to_s + "b")'],
        ['say(:a.to_s.length)'],
        ['say(:a.to_s[0])'],
        ['say(:a.to_s.include?("a"))'],
        ['say(:a.to_s.to_s)'],
        ['say(:a.to_s =~ /a/)'],
        ['say("a" == :a)'],
        ['say(1 + 2 == :a)'],
        ['say(true == :a)'],
        ['say(@s != :a)'],
        ['say(:a != @s)'],
        ['say(:a != :b)'],
        ['say(:a != 1)'],
        ['say(:a != "a")'],
        ['say(!(@s == :a))'],
        ['say(:a != nil)'],
        ['if @s == :+\n  move(10)\nend'],
        ['until @s != :a\n  move(10)\nend'],
    ])('%s comes back as it was written', async (code) => {
        await apply(code);
        expect(RubyGenerator.targetToCode(sprite, { version: '2' }).trim()).toBe(code);
    });

    // They used to lose the symbol as well: `@s >= 0`, `@s =~ ""`
    test.each([
        ['say(@s >= :a)', '@s >= :a'],
        ['say(@s <= :a)', '@s <= :a'],
        ['say(@s =~ :a)', '@s =~ :a'],
        ['say(@s !~ :a)', '@s !~ :a'],
        ['say(/a/ =~ :a)', '/a/ =~ :a'],
        ['say(:a != [1])', ':a != [1]'],
    ])('%s is an error, not another program', async (code, source) => {
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].text).toContain(source);
    });

    test('the comparisons give the values of Ruby when the blocks run', async () => {
        await apply(
            [
                'when_flag_clicked do',
                '  @other = :z',
                '  @s = :a',
                '  @same = @s == :a',
                '  @different = @s == :b',
                '  @not_same = @s != :a',
                '  @not_different = :b != @s',
                '  @string = "a" == :a',
                '  @text_of_symbol = :b.to_s == "b"',
                '  @h = {k: :a}',
                '  @in_hash = @h[:k] == :a',
                '  @in_hash_different = @h[:k] == :z',
                'end',
            ].join('\n'),
        );
        vm.start();
        vm.greenFlag();
        await sleep(300);

        const value = (name) => sprite.lookupVariableByNameAndType(name, '').value;
        expect({
            same: value('same'),
            different: value('different'),
            notSame: value('not_same'),
            notDifferent: value('not_different'),
            string: value('string'),
            textOfSymbol: value('text_of_symbol'),
            inHash: value('in_hash'),
            inHashDifferent: value('in_hash_different'),
        }).toEqual({
            same: true,
            different: false,
            notSame: false,
            notDifferent: true,
            string: false,
            textOfSymbol: true,
            inHash: true,
            inHashDifferent: false,
        });
    }, 20000);

    // The variable was taken as one with a symbol, and the name of the symbol at the place "a" is empty
    test('a variable with the text of a symbol is said as the text (#4908)', async () => {
        await apply(
            [
                'when_flag_clicked do',
                '  @s = :a.to_s',
                '  say(@s)',
                '  $g = :b.to_s',
                '  say($g)',
                '  local = :c.to_s',
                '  say(local)',
                '  @s = :d',
                '  say(@s)',
                'end',
            ].join('\n'),
        );
        const said = [];
        vm.runtime.on('SAY', (target, type, text) => said.push(text));
        vm.start();
        vm.greenFlag();
        await sleep(300);
        expect(said).toEqual(['a', 'b', 'c', 'd']);
    }, 20000);

    // `when :a` was "The instruction is wrong. Check the spelling" (issue #4908)
    describe('a symbol in case / when (#4908)', () => {
        const start = async () => {
            vm.start();
            vm.greenFlag();
            await sleep(300);
        };
        const value = (name) => sprite.lookupVariableByNameAndType(name, '').value;

        test.each([
            ['case @s\nwhen :a\n  move(1)\nwhen :b\n  move(2)\nelse\n  move(3)\nend'],
            ['case $s\nwhen :a\n  move(1)\nend'],
            ['s = :a\ncase s\nwhen :"a b"\n  move(1)\nend'],
            ['case :a\nwhen @s\n  move(1)\nwhen :b\n  move(2)\nend'],
            ['case @s\nwhen 5\n  move(1)\nwhen :a\n  move(2)\nwhen "b"\n  move(3)\nend'],
            ['def foo(s)\n  case s\n  when :a\n    move(1)\n  end\nend'],
        ])('%s comes back as it was written', async (code) => {
            await apply(code);
            expect(RubyGenerator.targetToCode(sprite, { version: '2' }).trim()).toBe(code);
        });

        const lines = [
            '@log = ""',
            '@s = :b',
            'case @s',
            'when :a',
            '  @log = @log + "1"',
            'when :b',
            '  @log = @log + "2"',
            'else',
            '  @log = @log + "3"',
            'end',
            '@s = :c',
            'case @s',
            'when :a',
            '  @log = @log + "1"',
            'else',
            '  @log = @log + "3"',
            'end',
            '$g = :a',
            'case $g',
            'when :b',
            '  @log = @log + "1"',
            'when :a',
            '  @log = @log + "4"',
            'end',
            'local = :a',
            'case local',
            'when :a',
            '  @log = @log + "5"',
            'end',
            '@n = :a',
            '@n = 5',
            'case @n',
            'when :a',
            '  @log = @log + "1"',
            'when 5',
            '  @log = @log + "6"',
            'end',
            'case :a',
            'when :b',
            '  @log = @log + "1"',
            'when :a',
            '  @log = @log + "7"',
            'end',
        ];

        test('it takes the branch of Ruby, twice and after the code is shown and converted again', async () => {
            const shown = () => RubyGenerator.targetToCode(sprite, { version: '2', withClass: true });
            await apply(
                [
                    'class Sprite1 < ::Smalruby3::Sprite',
                    '  when_flag_clicked do',
                    ...lines.map((line) => `    ${line}`),
                    '  end',
                    'end',
                ].join('\n'),
            );
            await start();
            expect(value('log')).toBe('234567');
            await start();
            expect(value('log')).toBe('234567');

            const code = shown();
            await apply(code);
            expect(shown()).toBe(code);
            await start();
            expect(value('log')).toBe('234567');
        }, 20000);

        test('it takes the branch of Ruby in def', async () => {
            await apply(
                [
                    'def foo(s)',
                    '  case s',
                    '  when :a',
                    '    @log = "a"',
                    '  when :b',
                    '    @log = "b"',
                    '  end',
                    'end',
                    '',
                    'when_flag_clicked do',
                    '  @t = :b',
                    '  foo(@t)',
                    'end',
                ].join('\n'),
            );
            await start();
            expect(value('log')).toBe('b');
        }, 20000);

        test('when :a, :b is still an error, as when 1, 2', async () => {
            const code = 'case @s\nwhen :a, :b\n  move(1)\nend';
            const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
            expect(converter.errors).toHaveLength(1);
            expect(converter.errors[0].text).toContain('when :a, :b');
        });
    });

    test('the names stay in their places when more code is converted', async () => {
        await apply('@s = :b');
        expect(symbols()).toEqual(['b']);
        await apply('@s = :a\n@t = :b');
        expect(symbols()).toEqual(['b', 'a']);
        await apply('$u = :c', vm.runtime.getTargetForStage());
        expect(symbols()).toEqual(['b', 'a', 'c']);
    });

    test('old code of the stage does not take the names of the sprites away', async () => {
        await apply('@s = :a');
        await apply(
            'class Stage < ::Smalruby3::Stage\n  def initialize\n    $_symbols_ = []\n  end\nend',
            vm.runtime.getTargetForStage(),
        );
        expect(symbols()).toEqual(['a']);
    });

    test('say(@s) says the name of the symbol', async () => {
        await apply('when_flag_clicked do\n  @s = :a\n  say(@s)\nend');
        const said = [];
        vm.runtime.on('SAY', (target, type, text) => said.push(text));
        vm.start();
        vm.greenFlag();
        await sleep(300);
        expect(said).toContain('a');
    }, 20000);

    test('the code of the stage comes back the same with the names in the list', async () => {
        const stage = vm.runtime.getTargetForStage();
        await apply('class Stage < ::Smalruby3::Stage\n  when_flag_clicked do\n    $s = :a\n  end\nend', stage);
        const code = RubyGenerator.targetToCode(stage, { version: '2', withClass: true });
        expect(code).toContain('$_symbols_ = ["a"]');
        await apply(code, stage);
        expect(symbols()).toEqual(['a']);
        expect(RubyGenerator.targetToCode(stage, { version: '2', withClass: true })).toBe(code);
    });

    // `@s.to_s` was the place of the name in the list (`2`), not the name
    describe('to_s of a variable with a symbol (#4740)', () => {
        const run = async (lines) => {
            await apply(['when_flag_clicked do', ...lines.map((line) => `  ${line}`), 'end'].join('\n'));
            vm.start();
            vm.greenFlag();
            await sleep(300);
        };
        const value = (name) => sprite.lookupVariableByNameAndType(name, '').value;

        test.each([
            ['@s = :a\nsay(@s.to_s)'],
            ['$s = :a\nsay($s.to_s)'],
            ['s = :a\nsay(s.to_s)'],
            ['@s = :a\nsay(@s.to_s == "a")'],
            ['@s = :a\nsay(@s.to_s + "b")'],
            ['@s = :"a b"\nsay(@s.to_s)'],
            ['if true\n  @s = :a\nelse\n  @s = 5\nend\nsay(@s.to_s)'],
        ])('%s comes back as it was written', async (code) => {
            await apply(code);
            expect(RubyGenerator.targetToCode(sprite, { version: '2' }).trim()).toBe(code);
        });

        test('it is the name when the blocks run', async () => {
            await run([
                '@z = :z',
                '@s = :a',
                'local = :b',
                '$g = :c',
                '@name = @s.to_s',
                '@same = @s.to_s == "a"',
                '@joined = @s.to_s + "!"',
                '@of_local = local.to_s',
                '@of_global = $g.to_s',
                '@s = :z',
                '@changed = @s.to_s',
                '@fooBar = :a',
                '@camel = @fooBar.to_s',
                '@名前 = :a',
                '@japanese = @名前.to_s',
            ]);
            expect({
                name: value('name'),
                same: value('same'),
                joined: value('joined'),
                ofLocal: value('of_local'),
                ofGlobal: value('of_global'),
                changed: value('changed'),
                camel: value('camel'),
                japanese: value('japanese'),
            }).toEqual({
                name: 'a',
                same: true,
                joined: 'a!',
                ofLocal: 'b',
                ofGlobal: 'c',
                changed: 'z',
                camel: 'a',
                japanese: 'a',
            });
        }, 20000);

        test('it is the name where the variable is read before the line that sets it', async () => {
            await run(['2.times do', '  @name = @s.to_s', '  @s = :a', 'end']);
            expect(value('name')).toBe('a');
        }, 20000);

        // The place of a symbol is a number as well, so the blocks cannot tell `5` from a symbol
        test.each([
            ['if', ['@x = 1', 'if @x == 2', '  @s = 5', 'else', '  @s = :a', 'end', '@s = 5 if @x == 1']],
            ['the last line that sets it has a symbol', ['@s = 5', 'if @s == 1', '  @s = :a', 'end']],
            ['a calculation', ['@s = 2', '@s += 3', 'if @s == 1', '  @s = :a', 'end']],
        ])(
            'a number stays when the variable also gets a symbol: %s',
            async (_name, lines) => {
                await run([...lines, '@text = @s.to_s']);
                expect(value('text')).toBe('5');
            },
            20000,
        );

        // `|s|` is another `s`, but the converter reads both as one name
        test.each([
            ['times', ['3.times do |s|'], '0,1,2,'],
            ['each', ['@l = [7, 8]', '@l.each do |s|'], '7,8,'],
        ])(
            'a block parameter of the same name as a variable with a symbol stays: %s',
            async (_name, lines, expected) => {
                await run(['s = :a', '@log = ""', ...lines, '  @log = @log + s.to_s + ","', 'end']);
                expect(value('log')).toBe(expected);
            },
            20000,
        );

        // The editor writes the values of the variables in `def initialize` when it shows the code again:
        // `@s = 0`, and the place of the symbol after the blocks ran
        describe('with def initialize', () => {
            const spriteClass = (initialize, lines) =>
                [
                    'class Sprite1 < ::Smalruby3::Sprite',
                    '  def initialize',
                    ...initialize.map((line) => `    ${line}`),
                    '  end',
                    '',
                    '  when_flag_clicked do',
                    ...lines.map((line) => `    ${line}`),
                    '  end',
                    'end',
                ].join('\n');
            const start = async () => {
                vm.start();
                vm.greenFlag();
                await sleep(300);
            };

            test('it stays the name when the code is shown and converted again', async () => {
                const shown = () => RubyGenerator.targetToCode(sprite, { version: '2', withClass: true });
                await apply(spriteClass(['@s = 0', '@text = ""'], ['say(:z)', '@s = :a', '@text = @s.to_s']));
                expect(shown()).toContain('@s = 0');
                await apply(shown());
                await start();
                expect(value('text')).toBe('a');

                expect(shown()).toContain('@s = 2');
                await apply(shown());
                await start();
                expect(value('text')).toBe('a');
                expect(shown()).toContain('@text = @s.to_s');
            }, 20000);

            test('a variable of the stage stays the name as well', async () => {
                const stage = vm.runtime.getTargetForStage();
                const shown = () => RubyGenerator.targetToCode(stage, { version: '2', withClass: true });
                await apply('@z = :z');
                await apply(
                    [
                        'class Stage < ::Smalruby3::Stage',
                        '  when_flag_clicked do',
                        '    $s = :a',
                        '    $text = $s.to_s',
                        '  end',
                        'end',
                    ].join('\n'),
                    stage,
                );
                await start();
                expect(shown()).toContain('$s = 2');
                await apply(shown(), stage);
                await start();
                expect(stage.lookupVariableByNameAndType('text', '').value).toBe('a');
            }, 20000);

            test.each([
                ['a number larger than the number of the symbols stays', ['@s = 5'], [], '5'],
                [
                    'the symbols that have no place are not counted',
                    ['@s = 5'],
                    ['@h = {a: 1, b: 2, c: 3, d: 4}', '@h[:e] = 5', '@x = @h[:f]'],
                    '5',
                ],
                ['a number that can be a place is the name', ['@s = 1'], [], 'a'],
                ['a string stays', ['@s = "1"'], [], '1'],
                ['a number that a block sets stays', ['@s = 0'], ['@s = 1'], '1'],
            ])(
                '%s',
                async (_name, initialize, lines, expected) => {
                    const setSymbol = ['if @never == 1', '  @s = :a', 'end'];
                    await apply(spriteClass(initialize, [...lines, ...setSymbol, '@text = @s.to_s']));
                    await start();
                    expect(value('text')).toBe(expected);
                },
                20000,
            );
        });

        test('a number that the setter of attr_accessor sets stays', async () => {
            await apply(
                [
                    'class Sprite1 < ::Smalruby3::Sprite',
                    '  attr_accessor :s',
                    '',
                    '  when_flag_clicked do',
                    '    self.s = 5',
                    '    if @s == 1',
                    '      @s = :a',
                    '    end',
                    '    @text = @s.to_s',
                    '  end',
                    'end',
                ].join('\n'),
            );
            vm.start();
            vm.greenFlag();
            await sleep(300);
            expect(value('text')).toBe('5');
        }, 20000);

        test('the setter of attr_accessor sets a symbol', async () => {
            await apply(
                [
                    'class Sprite1 < ::Smalruby3::Sprite',
                    '  attr_accessor :s',
                    '',
                    '  when_flag_clicked do',
                    '    self.s = :a',
                    '    @text = s.to_s',
                    '  end',
                    'end',
                ].join('\n'),
            );
            vm.start();
            vm.greenFlag();
            await sleep(300);
            expect(value('text')).toBe('a');
        }, 20000);

        // `self.direction = 90` is the block of the sprite, not `@direction`
        test('a block of the sprite with the name of the variable does not change it', async () => {
            await run(['@z = :z', '@direction = :left', 'self.direction = 90', '@text = @direction.to_s']);
            expect(value('text')).toBe('left');
        }, 20000);

        // The methods of a module of another sprite are converted with this code, but are not in it
        test.each([
            ['a number that it sets stays', ['@s = 5'], ['foo', 'if @never == 1', '  @s = :a', 'end'], '@s', '5'],
            ['a symbol that it sets is the name', ['@s = :b'], ['@z = :z', 'foo'], '@s', 'b'],
            [
                'a number that it sets with the setter of attr_accessor stays',
                ['self.s = 5'],
                ['foo', 'if @never == 1', '  @s = :a', 'end'],
                '@s',
                '5',
            ],
            ['its local is not the local of this code', ['s = 5', '@s = s.to_s'], ['s = :a', 'foo'], '@s', '5'],
        ])(
            'with a module of another sprite: %s',
            async (_name, moduleLines, lines, read, expected) => {
                const sprite2 = vm.runtime.targets.find((t) => t.getName() === 'Sprite2');
                await apply(
                    [
                        'module Foo',
                        '  def foo',
                        ...moduleLines.map((line) => `    ${line}`),
                        '  end',
                        'end',
                        '',
                        'class Sprite2 < ::Smalruby3::Sprite',
                        '  attr_accessor :s',
                        '  include Foo',
                        'end',
                    ].join('\n'),
                    sprite2,
                );
                await apply(
                    [
                        'class Sprite1 < ::Smalruby3::Sprite',
                        '  attr_accessor :s',
                        '  include Foo',
                        '',
                        '  when_flag_clicked do',
                        ...lines.map((line) => `    ${line}`),
                        `    @text = ${read}.to_s`,
                        '  end',
                        'end',
                    ].join('\n'),
                );
                vm.start();
                vm.greenFlag();
                await sleep(300);
                expect(value('text')).toBe(expected);
            },
            20000,
        );
    });
});
