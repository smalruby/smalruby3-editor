// === Smalruby: This file is Smalruby-specific (a symbol in a comparison keeps its meaning) ===
/**
 * `@s == :a` lost the symbol and came back as `@s == 0` (issue #4721). A symbol is the place of its
 * name in the list `_symbols_` of the stage, so the list must have the names when the blocks run:
 * it was empty, and every symbol was 0 (`@s = :a` made `@s == :b` true).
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
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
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
        ['say("a" == :a)'],
        ['say(1 + 2 == :a)'],
        ['say(true == :a)'],
        ['say(@s != :a)'],
        ['say(:a != @s)'],
        ['say(:a != :b)'],
        ['say(:a != 1)'],
        ['say(:a != "a")'],
        ['say(!(@s == :a))'],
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
        ['say(:a != nil)', ':a != nil'],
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
            inHash: value('in_hash'),
            inHashDifferent: value('in_hash_different'),
        }).toEqual({
            same: true,
            different: false,
            notSame: false,
            notDifferent: true,
            string: false,
            inHash: true,
            inHashDifferent: false,
        });
    }, 20000);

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
});
