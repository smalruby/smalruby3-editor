// === Smalruby: This file is Smalruby-specific (Infinity in the Ruby tab, in a real VM) ===
/**
 * `@q = 1e400` in a real VM (issue #4718): the value is Infinity also when the Ruby is written again as
 * `Float::INFINITY`, and a saved project still tells the number from the string "Infinity".
 */
import VM from '@smalruby/scratch-vm';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

describe('Infinity in a real VM (issue #4718)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const load = async (project) => {
        if (vm) vm.runtime.quit();
        vm = new VM();
        await vm.loadProject(project);
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        return sprite;
    };

    const convert = async (sprite, code) => {
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };

    const rubyOf = (sprite) => {
        RubyGenerator.currentTarget = sprite;
        return RubyGenerator.targetToCode(sprite, { version: '2' }).trim();
    };

    const valueOf = (sprite, name) => sprite.lookupVariableByNameAndType(name, '').value;

    test('runs twice with the same value, and is the same Ruby after it is saved and opened', async () => {
        let sprite = await load({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const program = (big) =>
            `when_flag_clicked do\n  @q = ${big}\n  @m = -${big}\n  @s = "Infinity"\n  @big = @q > 1e308\n  move(-${big})\nend`;
        await convert(sprite, program('1e400'));
        for (let run = 0; run < 2; run++) {
            const code = rubyOf(sprite);
            expect(code).toContain('  @q = Float::INFINITY\n  @m = -Float::INFINITY\n  @s = "Infinity"\n');
            expect(code).toContain('move(-Float::INFINITY)');
            await convert(sprite, code);
            if (run === 0) vm.start();
            vm.greenFlag();
            await sleep(300);
            expect(Number(valueOf(sprite, 'q'))).toBe(Infinity);
            expect(Number(valueOf(sprite, 'm'))).toBe(-Infinity);
            expect(String(valueOf(sprite, 'big'))).toBe('true');
        }

        const code = rubyOf(sprite);
        sprite = await load(JSON.parse(vm.toJSON()));
        expect(rubyOf(sprite)).toBe(code);
    }, 20000);
});
