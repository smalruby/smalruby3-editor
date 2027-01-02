// === Smalruby: This file is Smalruby-specific (the parameters of a loop in a loop, issue #5164) ===
/**
 * `3.times do |i|` with `3.times do |j|` in it: the blocks of both parameters are `_1`, and only their
 * markers tell which loop they are of. `i` came back as `j`, and had the value of `j` when it ran.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import {
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

// uuid is an ES module, which jest does not transform; the VM needs it for the ids of a game or a device only
jest.mock('uuid', () => ({ v4: () => 'uuid' }), { virtual: true });

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const TIMES_IN_TIMES = dedent`
    3.times do |i|
      3.times do |j|
        move(i * j)
      end
    end
`;

describe('Ruby Roundtrip: the parameters of a loop in a loop (issue #5164)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: 2 });
    });

    const blockParams = () =>
        Object.values(target.blocks._blocks).filter((b) => b.opcode === 'smalrubyRuby_blockParam');

    test.each([
        ['times in times', TIMES_IN_TIMES],
        ['times in each', '@a = [1, 2]\n@a.each do |x|\n  2.times do |i|\n    move(x + i)\n  end\nend'],
        ['each in times', '@a = [1, 2]\n2.times do |i|\n  @a.each do |x|\n    move(x + i)\n  end\nend'],
        [
            'each in each of a hash',
            dedent`
                @h = {a: 1}
                @a = [1, 2]
                @h.each do |k, v|
                  @a.each do |x|
                    say(k)
                    move(v + x)
                  end
                end
            `,
        ],
        [
            'each of a hash in times',
            '@h = {a: 1}\n2.times do |i|\n  @h.each do |k, v|\n    say(k)\n    move(v + i)\n  end\nend',
        ],
        [
            'the outer one after the inner loop',
            '3.times do |i|\n  3.times do |j|\n    move(j)\n  end\n  move(i)\nend',
        ],
        [
            'the outer one as the receiver of the inner loop',
            '3.times do |i|\n  i.times do |j|\n    move(j)\n  end\nend',
        ],
        [
            'three loops',
            dedent`
                2.times do |i|
                  2.times do |j|
                    2.times do |k|
                      move(i + j * k)
                    end
                  end
                end
            `,
        ],
        [
            'in the body of begin ... end while',
            dedent`
                begin
                  3.times do |i|
                    3.times do |j|
                      move(i * j)
                    end
                  end
                  @a += 1
                end while @a < 3
            `,
        ],
        ['the same name', '3.times do |i|\n  3.times do |i|\n    move(i)\n  end\n  move(i)\nend'],
        [
            'in the if of the inner loop',
            '3.times do |i|\n  3.times do |j|\n    if i == j\n      move(1)\n    end\n  end\nend',
        ],
    ])('%s', async (_name, code) => {
        await expectRoundTrip(converter, target, code);
    });

    test('a parameter without its marker is of the nearest loop', async () => {
        await rubyToBlocksToRuby(converter, target, '3.times do |i|\n  move(i)\nend');
        blockParams().forEach((b) => delete b.comment);
        expect(RubyGenerator.targetToCode(target).trim()).toBe('3.times do |i|\n  move(i)\nend');
    });

    test('a parameter moved into a loop with another name is of the nearest loop', async () => {
        await rubyToBlocksToRuby(converter, target, TIMES_IN_TIMES);
        blockParams().forEach((b) => {
            target.comments[b.comment].text = '@ruby:lvar:x:1';
        });
        expect(RubyGenerator.targetToCode(target).trim()).toBe(TIMES_IN_TIMES.replace('i * j', 'j * j'));
    });

    test('case whose subject was changed to the parameter of the other loop', async () => {
        const code = dedent`
            3.times do |i|
              3.times do |j|
                case i
                when 1
                  move(1)
                end
              end
            end
        `;
        await rubyToBlocksToRuby(converter, target, code);
        const [param] = blockParams();
        target.comments[param.comment].text = '@ruby:lvar:j:2';
        expect(RubyGenerator.targetToCode(target).trim()).toBe(code.replace('case i', 'case j'));
    });

    test('a text that looks like the mark of a parameter is kept', async () => {
        await expectRoundTrip(converter, target, '3.times do |i|\n  say("_bp_1_")\nend');
    });
});

const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [
        {
            name: 'costume1',
            assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
            md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
            dataFormat: 'svg',
            rotationCenterX: 0,
            rotationCenterY: 0,
        },
    ],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

describe('the blocks of a loop in a loop run as the Ruby (issue #5164)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('each parameter has the value of its own loop', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        // `@r`: each of the values is a digit
        const code = dedent`
            when_flag_clicked do
              @r = ""
              @s = ""
              @t = ""
              @a = [7, 8]
              @h = {p: 5}
              2.times do |i|
                3.times do |j|
                  @r = "#{@r}#{i}#{j}"
                end
                @r = "#{@r}#{i}/"
              end
              @h.each do |k, v|
                @a.each do |x|
                  @s = "#{@s}#{v}#{x}"
                end
              end
              4.times do |i|
                i.times do |j|
                  @t = "#{@t}#{i}#{j} "
                end
              end
            end
        `;
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        vm.start();
        vm.greenFlag();
        for (let i = 0; i < 200 && vm.runtime.threads.length > 0; i++) {
            await new Promise((resolve) => setTimeout(resolve, 50));
        }

        const value = (name) => String(sprite.lookupVariableByNameAndType(name, '').value);
        expect(['r', 's', 't'].map(value)).toEqual(['0001020/1011121/', '5758', '10 20 21 30 31 32 ']);
    }, 20000);
});
