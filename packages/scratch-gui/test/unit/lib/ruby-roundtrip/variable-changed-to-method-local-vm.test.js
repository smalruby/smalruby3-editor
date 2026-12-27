// === Smalruby: This file is Smalruby-specific (an assignment changed to the local of a method, issue #5338) ===
/**
 * The menu of an assignment also has the locals of the methods (`_t_2_`). Written as `t`, the change was lost: the
 * `t` of an event and the `t` of a method are two variables in Ruby (issue #5338). The blocks are run before and
 * after the conversions, as the values tell whether it is still one variable. They run on the VM of this repository
 * (`src`), not on a built one.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import { setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

// uuid is an ES module, which jest does not transform; the VM needs it for the ids of a game or a device only
jest.mock('uuid', () => ({ v4: () => 'uuid' }), { virtual: true });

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

describe.each(['1', '2'])('An assignment changed to the local of a method (issue #5338), version %s', (version) => {
    const vms = [];

    afterEach(() => {
        vms.splice(0).forEach((vm) => {
            vm.stopAll();
            vm.runtime.quit();
        });
    });

    // The cases are written in version 2
    const inVersion = (code) =>
        version === '1'
            ? code.replace(/^def /gm, 'def self.').replace(/^when_flag_clicked/gm, 'self.when(:flag_clicked)')
            : code;

    const load = async (project) => {
        const vm = new VM();
        vms.push(vm);
        await vm.loadProject(project);
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        return { vm, sprite };
    };

    const open = async (code) => {
        const { vm, sprite } = await load({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        return { vm, sprite };
    };

    const generate = (sprite) => {
        setupRubyGenerator();
        RubyGenerator.currentTarget = sprite;
        return RubyGenerator.targetToCode(sprite, { version }).trim();
    };

    const run = async ({ vm, sprite }) => {
        vm.start();
        vm.greenFlag();
        const finished = () => vm.runtime.threads.length === 0;
        // The blocks of an extension (`split`) give a promise
        for (let i = 0; i < 100 && !finished(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
        expect(finished()).toBe(true);
        return ['r', 's'].map((name) => Number(sprite.lookupVariableByNameAndType(name, '')?.value));
    };

    // What the menu does: the name and the id in the field of each block of the variable. The comments stay.
    const choose = (sprite, [opcode, from, to, indexes]) => {
        const blocks = Object.values(sprite.blocks._blocks).filter(
            (b) => b.opcode === opcode && Object.values(b.fields).some((f) => f.value === from),
        );
        const chosen = indexes ? indexes.map((i) => blocks[i]) : blocks;
        expect(chosen.length).toBeGreaterThan(0);
        chosen.forEach((block) => {
            const field = Object.values(block.fields).find((f) => f.value === from);
            const variable = sprite.lookupVariableByNameAndType(to, field.name === 'VARIABLE' ? '' : 'list');
            field.value = variable.name;
            if (field.name !== 'LIST_NAME') field.id = variable.id;
        });
    };

    // The changed blocks, the Ruby and the blocks of the Ruby, two times: all are the same program
    const expectSameProgram = async (changed, expected, values) => {
        const ruby = generate(changed.sprite);
        expect(ruby).toBe(expected);
        expect(await run(changed)).toEqual(values);
        const first = await open(ruby);
        expect(generate(first.sprite)).toBe(expected);
        expect(await run(first)).toEqual(values);
        const second = await open(generate(first.sprite));
        expect(generate(second.sprite)).toBe(expected);
        expect(await run(second)).toEqual(values);
    };

    const SET = 'data_setvariableto';
    const READ = 'data_variable';
    const FOO = 'def foo\n  t = 2\n  @s = t\nend';
    const FOO_WRITTEN = 'def foo\n  @_t_2_ = 2\n  @s = @_t_2_\nend';
    const event = (...lines) => `when_flag_clicked do\n${lines.map((line) => `  ${line}`).join('\n')}\nend`;
    const PLAIN = `${FOO}\n\n${event('t = 5', 'foo', '@r = t + 1')}`;

    const CASES = [
        [
            'an assignment',
            PLAIN,
            [[SET, '_t_1_', '_t_2_']],
            `${FOO_WRITTEN}\n\n${event('@_t_2_ = 5', 'foo', '@r = @_t_1_ + 1')}`,
            [1, 2],
        ],
        [
            'an assignment and the read',
            PLAIN,
            [
                [SET, '_t_1_', '_t_2_'],
                [READ, '_t_1_', '_t_2_'],
            ],
            `${FOO_WRITTEN}\n\n${event('@_t_2_ = 5', 'foo', '@r = @_t_2_ + 1')}`,
            [3, 2],
        ],
        [
            'the assignment of +=',
            `${FOO}\n\n${event('t = 5', 't += 1', 'foo', '@r = t + 1')}`,
            [[SET, '_t_1_', '_t_2_', [1]]],
            `${FOO_WRITTEN}\n\n${event('t = 5', '@_t_2_ = t + 1', 'foo', '@r = t + 1')}`,
            [6, 2],
        ],
        [
            'both variables of +=',
            `${FOO}\n\n${event('t = 5', 't += 1', 'foo', '@r = t + 1')}`,
            [
                [SET, '_t_1_', '_t_2_', [1]],
                [READ, '_t_1_', '_t_2_', [0]],
            ],
            `${FOO_WRITTEN}\n\n${event('t = 5', '@_t_2_ += 1', 'foo', '@r = t + 1')}`,
            [6, 2],
        ],
        [
            'the assignment in the method to the local of the event',
            PLAIN,
            [[SET, '_t_2_', '_t_1_']],
            `def foo\n  @_t_1_ = 2\n  @s = @_t_2_\nend\n\n${event('@_t_1_ = 5', 'foo', '@r = @_t_1_ + 1')}`,
            [3, 0],
        ],
        [
            'the only assignment in the method',
            PLAIN,
            [[SET, '_t_2_', 'r']],
            `def foo\n  @r = 2\n  @s = @_t_2_\nend\n\n${event('t = 5', 'foo', '@r = t + 1')}`,
            [6, 0],
        ],
        [
            'an assignment to the local of another method',
            `${FOO}\n\ndef bar\n  t = 7\n  foo\n  @r = t + 1\nend\n\n${event('bar')}`,
            [[SET, '_t_3_', '_t_2_']],
            `${FOO_WRITTEN}\n\ndef bar\n  @_t_2_ = 7\n  foo\n  @r = @_t_3_ + 1\nend\n\n${event('bar')}`,
            [1, 2],
        ],
        [
            'an assignment of an instance variable',
            `${FOO}\n\n${event('@b = 5', 'foo', '@r = @b + 1')}`,
            [
                [SET, 'b', '_t_2_'],
                [READ, 'b', '_t_2_'],
            ],
            `${FOO_WRITTEN}\n\n${event('@_t_2_ = 5', 'foo', '@r = @_t_2_ + 1')}`,
            [3, 2],
        ],
        [
            'a list set by split (version 2)',
            `def foo\n  t = "2:3".split(":")\n  @s = t[0]\nend\n\n${event('t = "5:6".split(":")', 'foo', '@r = t[0]')}`,
            [
                ['smalrubyRuby_setListToReturnValue', '_t_1_', '_t_2_'],
                ['data_itemoflist', '_t_1_', '_t_2_'],
            ],
            'def foo\n  @_t_2_ = "2:3".split(":")\n  @s = @_t_2_[0]\nend\n\n' +
                event('@_t_2_ = "5:6".split(":")', 'foo', '@r = @_t_2_[0]'),
            [2, 2],
        ],
        [
            'an array literal (version 2)',
            `def foo\n  t = [2]\n  @s = t[0]\nend\n\n${event('t = [5]', 'foo', '@r = t[0]')}`,
            [
                ['data_deletealloflist', '_t_1_', '_t_2_'],
                ['data_addtolist', '_t_1_', '_t_2_'],
                ['data_itemoflist', '_t_1_', '_t_2_'],
            ],
            `def foo\n  @_t_2_ = [2]\n  @s = @_t_2_[0]\nend\n\n${event('@_t_2_ = [5]', 'foo', '@r = @_t_2_[0]')}`,
            [2, 2],
        ],
        [
            'a hash literal (version 2)',
            `def foo\n  h = {a: 2}\n  @s = h[:a]\nend\n\n${event('h = {a: 5}', 'foo', '@r = h[:a]')}`,
            ['data_deletealloflist', 'data_addtolist', 'data_itemoflist', 'data_itemnumoflist'].flatMap((opcode) =>
                ['keys', 'values']
                    .filter((list) => !opcode.startsWith('data_item') || opcode.includes('num') === (list === 'keys'))
                    .map((list) => [opcode, `__hash_h_${list}__1_`, `__hash_h_${list}__2_`]),
            ),
            null,
            [2, 2],
        ],
    ];

    // Version 1 has no array and no hash
    const inThisVersion = ([name]) => version === '2' || !name.endsWith('(version 2)');

    test.each(CASES.filter(inThisVersion))('%s', async (_name, code, changes, expected, values) => {
        const changed = await open(inVersion(code));
        expect(generate(changed.sprite)).toBe(inVersion(code));
        changes.forEach((change) => choose(changed.sprite, change));
        // The two lists of a hash without a name are written one by one
        const ruby = expected === null ? generate(changed.sprite) : inVersion(expected);
        expect(ruby).not.toMatch(/\bh(?: =|\[)/);
        await expectSameProgram(changed, ruby, values);
    });

    test('a project that was changed, saved and opened again', async () => {
        const { vm, sprite } = await open(inVersion(PLAIN));
        choose(sprite, [SET, '_t_1_', '_t_2_']);
        choose(sprite, [READ, '_t_1_', '_t_2_']);
        const opened = await load(JSON.parse(JSON.stringify(vm.toJSON())));
        await expectSameProgram(
            opened,
            inVersion(`${FOO_WRITTEN}\n\n${event('@_t_2_ = 5', 'foo', '@r = @_t_2_ + 1')}`),
            [3, 2],
        );
    });

    // Events that use a name as different things have a local each (`_t_2_`, `_t_3_`, `_t_4_`)
    (version === '1' ? test.skip : test)(
        'an assignment to the local of another event that is not shared',
        async () => {
            const code = inVersion(
                [event('t = 5', '@s = t'), event('t = [1]', 'say(t[0])'), event('t = 7', '@r = t')].join('\n\n'),
            );
            const changed = await open(code);
            choose(changed.sprite, [SET, '_t_4_', '_t_2_']);
            await expectSameProgram(
                changed,
                inVersion(
                    [
                        event('@_t_2_ = 5', '@s = @_t_2_'),
                        event('t = [1]', 'say(t[0])'),
                        event('@_t_2_ = 7', '@r = @_t_4_'),
                    ].join('\n\n'),
                ),
                [0, 5],
            );
        },
    );

    test('an assignment to the local that events share', async () => {
        const hats = (name) => [event('t = 5', '@s = t'), event('@b = 6', `${name} = 7`, '@r = 1')].join('\n\n');
        const changed = await open(inVersion(hats('@a')));
        choose(changed.sprite, [SET, 'a', '_t_1_']);
        await expectSameProgram(changed, inVersion(hats('t')), [1, 5]);
    });

    // A list without a marker of a local (`@b = [3]`) was changed to the local of an event that is not shared
    const LIST_EVENTS = [
        [
            'an array literal (version 2)',
            '[3]',
            [
                ['data_deletealloflist', 'b', '_t_2_'],
                ['data_addtolist', 'b', '_t_2_'],
            ],
        ],
        [
            'a list set by split (version 2)',
            '"3:4".split(":")',
            [['smalrubyRuby_setListToReturnValue', 'b', '_t_2_']],
        ],
    ];
    (version === '1' ? describe.skip : describe)('an instance list to the local of an event', () => {
        test.each(LIST_EVENTS)('%s', async (_name, value, changes) => {
            // The first event reads `t` after the last one set it
            const hats = (name, last) =>
                [
                    event(`${name} = [1]`, 'sleep(0.1)', `@s = ${name}[0]`),
                    event('t = 5', '@a = t'),
                    event(`${last} = ${value}`, '@r = @b[0]'),
                ].join('\n\n');
            const changed = await open(hats('t', '@b'));
            changes.forEach((change) => choose(changed.sprite, change));
            await expectSameProgram(changed, hats('@_t_2_', '@_t_2_'), [0, 3]);
        });
    });

    // Only the block that reads was changed: an event can't read the local of another event in Ruby
    test('a read to the local of another event', async () => {
        const hats = (name, read) =>
            [event(`${name} = 5`, `@s = ${name}`), event('@b = 3', `@r = ${read}`)].join('\n\n');
        const changed = await open(inVersion(hats('t', '@b')));
        choose(changed.sprite, [READ, 'b', '_t_1_']);
        await expectSameProgram(changed, inVersion(hats('@_t_1_', '@_t_1_')), [5, 5]);
    });

    test('a read to the local of the script, which events read', async () => {
        const hats = (read) => ['t = 5', event('@b = 3', '@s = 1', `@r = ${read}`)].join('\n\n');
        const changed = await open(inVersion(hats('@b')));
        choose(changed.sprite, [READ, 'b', '_t_1_']);
        await expectSameProgram(changed, inVersion(hats('t')), [0, 1]);
    });

    // `@_t_2_` is there already: a local `t` gets another number, or both would be one variable
    const WITH_NAME_OF_LOCAL = [
        ['a method', `def foo\n  t = 2\n  @s = t\nend\n\n${event('@_t_2_ = 5', 'foo', '@r = @_t_2_ + 1')}`, [6, 2]],
        ['a script', event('@_t_1_ = 5', 't = 2', '@s = t', '@r = @_t_1_ + 1'), [6, 2]],
        [
            'a hash (version 2)',
            event(
                '@__hash_h_keys__1_ = ["x"]',
                '@__hash_h_values__1_ = [5]',
                'h = {a: 2}',
                '@s = h[:a]',
                '@r = @__hash_h_values__1_[0]',
            ),
            [5, 2],
        ],
    ];
    test.each(WITH_NAME_OF_LOCAL.filter(inThisVersion))(
        'a local of %s and an instance variable that has the name of a local',
        async (_name, code, values) => {
            await expectSameProgram(await open(inVersion(code)), inVersion(code), values);
        },
    );
});
