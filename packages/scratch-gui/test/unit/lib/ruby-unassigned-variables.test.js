import VM from '@smalruby/scratch-vm';
import { loadPrism } from '../../../src/lib/prism-parser';
import { targetCodeToBlocks } from '../../../src/lib/ruby-to-blocks-converter';
import { assignedOutsideCode, findUnassignedReads, isNewValue } from '../../../src/lib/ruby-unassigned-variables';

/* eslint-env jest */
// Reads of a variable that is never assigned, told in the Ruby tab (issue #2917).
require('./setup-prism');

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

describe('findUnassignedReads', () => {
    let prism;
    beforeAll(async () => {
        prism = await loadPrism();
    });

    const names = (code, options) => findUnassignedReads(prism, code, options).map((read) => read.name);

    test('tells a read of an instance variable that is never assigned', () => {
        const code = 'when_flag_clicked do\n  @score = 0\n  say(@sccore)\nend\n';
        expect(findUnassignedReads(prism, code)).toEqual([
            { name: '@sccore', line: 3, startColumn: 7, endColumn: 14 },
        ]);
    });

    test('tells a read of a global variable that is never assigned', () => {
        expect(names('$count = 1\nsay($cout)\n')).toEqual(['$cout']);
    });

    test('does not tell a variable assigned later in the code', () => {
        expect(names('when_key_pressed("space") do\n  say(@a)\nend\nwhen_flag_clicked do\n  @a = 1\nend\n')).toEqual(
            [],
        );
    });

    test('counts ||=, &&= and a multiple assignment as an assignment', () => {
        expect(names('@b ||= 2\n@c &&= 3\n@d, $e = 1, 2\nsay(@b + @c + @d + $e)\n')).toEqual([]);
    });

    test('counts += as an assignment when the name is assigned elsewhere in the code', () => {
        expect(names('@a = 0\n@a += 1\n@b ||= 0\n@b -= 1\n@l.push(1)\n@l += [2]\nsay(@a + @b)\n')).toEqual([]);
    });

    test('tells += on a name that is never assigned otherwise (issue #4051)', () => {
        const code = 'when_flag_clicked do\n  @score = 0\n  @sccore += 1\n  say(@sccore)\nend\n';
        expect(findUnassignedReads(prism, code)).toEqual([
            { name: '@sccore', operator: '+=', line: 3, startColumn: 3, endColumn: 10 },
        ]);
    });

    test('tells every operator assignment of a name that is never assigned otherwise', () => {
        const reads = findUnassignedReads(prism, '$cout -= 1\n$cout *= 2\n@x += 1\n');
        expect(reads.map((read) => [read.name, read.operator, read.line])).toEqual([
            ['$cout', '-=', 1],
            ['$cout', '*=', 2],
            ['@x', '+=', 3],
        ]);
    });

    // `@lst += [1]` cannot be a block: the error of the conversion tells how to add to a list, and the
    // words of a number (`calculates from 0`) do not fit a list (issue #4107).
    test('does not tell an operator assignment of an array, which the conversion tells', () => {
        expect(names('@lst += [1]\n$all -= [1, 2]\n@e += []\nsay(@lst)\nsay($all)\n')).toEqual([]);
    });

    test('still tells an operator assignment of a number next to one of an array', () => {
        const reads = findUnassignedReads(prism, '@lst += [1]\n@sccore += 1\n');
        expect(reads.map((read) => [read.name, read.operator, read.line])).toEqual([['@sccore', '+=', 2]]);
    });

    test('does not tell an operator assignment of a name given a value elsewhere', () => {
        expect(names('$a += 1\n$b += 1\n', { assignedElsewhere: (name) => name === '$a' })).toEqual(['$b']);
    });

    test('counts a change of a list in place as an assignment', () => {
        const code = '@list.push(1)\n$names << "a"\n@h["k"] = 1\n@q.insert(0, 1)\n@r.delete_at(0)\n@s.clear\n';
        expect(names(`${code}say(@list[0])\nsay($names.length)\nsay(@h["k"])\nsay(@q + @r + @s)\n`)).toEqual([]);
    });

    test('tells a list that is only read', () => {
        expect(names('say(@list.length)\nsay(@list[0])\n')).toEqual(['@list', '@list']);
    });

    test('counts an attribute of a class as an assignment', () => {
        const code =
            'class Cat\n  attr_accessor :life\n  def hit\n    say(@life)\n    self.age = 3\n    say(@age)\n  end\nend\n';
        expect(names(code)).toEqual([]);
    });

    test('counts the list an extension puts its result in as an assignment', () => {
        const code =
            'koshien.calc_route(result: $route)\n' +
            'koshien.locate_objects(result: @items, sq_size: 5, cent: "7:7", objects: "A")\n' +
            'say($route[0])\nsay(@items)\nkoshien.calc_route(result: $route, except_cells: $walls)\n';
        expect(names(code)).toEqual(['$walls']);
    });

    test('counts the columns in characters, not in bytes', () => {
        const code = 'say("こんにちは", @あ)\n@い = 1\n';
        expect(findUnassignedReads(prism, code)).toEqual([{ name: '@あ', line: 1, startColumn: 14, endColumn: 16 }]);
    });

    test('does not tell a name that is given a value elsewhere', () => {
        expect(names('say($a)\nsay($b)\n', { assignedElsewhere: (name) => name === '$a' })).toEqual(['$b']);
    });

    test('tells nothing when the code cannot be read', () => {
        expect(names('say(@a\n')).toEqual([]);
        expect(names('')).toEqual([]);
    });
});

describe('isNewValue', () => {
    test('is true for the value of a new variable or list', () => {
        expect([0, '0', '', []].map(isNewValue)).toEqual([true, true, true, true]);
    });

    test('is false for a value someone gave', () => {
        expect([1, 'a', [0]].map(isNewValue)).toEqual([false, false, false]);
    });
});

describe('assignedOutsideCode', () => {
    const block = (opcode, field, value) => ({ opcode, fields: { [field]: { name: field, value } } });
    const target = ({ id, isStage = false, variables = {}, blocks = {} }) => ({
        id,
        isStage,
        isOriginal: true,
        variables,
        blocks: { _blocks: blocks },
    });
    const vmOf = (targets, blockInfo = []) => ({
        runtime: {
            targets,
            _blockInfo: blockInfo,
            getTargetForStage: () => targets.find((t) => t.isStage),
        },
    });

    test('is true for a variable of the sprite that already has a value', () => {
        const sprite = target({
            id: 's',
            variables: { v1: { name: 'best', value: 10 }, v2: { name: 'new', value: 0 } },
        });
        const assigned = assignedOutsideCode(vmOf([target({ id: 'stage', isStage: true }), sprite]), sprite);
        expect(assigned('@best')).toBe(true);
        expect(assigned('@new')).toBe(false);
    });

    test('is true for a variable of the stage another sprite sets', () => {
        const stage = target({ id: 'stage', isStage: true });
        const sprite = target({ id: 's' });
        const other = target({
            id: 'o',
            blocks: {
                b1: block('data_setvariableto', 'VARIABLE', 'score'),
                b2: block('data_addtolist', 'LIST', 'items'),
            },
        });
        const assigned = assignedOutsideCode(vmOf([stage, sprite, other]), sprite);
        expect(assigned('$score')).toBe(true);
        expect(assigned('$items')).toBe(true);
        expect(assigned('$other')).toBe(false);
        expect(assigned('@score')).toBe(false);
    });

    // "score を 1 ずつ変える" reads the variable before it gives a value, as `$score += 1` does: alone,
    // it does not count as an assignment (Issue #4106).
    test('is false for a variable of the stage another sprite only changes by', () => {
        const stage = target({ id: 'stage', isStage: true });
        const sprite = target({ id: 's' });
        const other = target({ id: 'o', blocks: { b1: block('data_changevariableby', 'VARIABLE', 'score') } });
        const both = target({
            id: 'b',
            blocks: {
                b1: block('data_changevariableby', 'VARIABLE', 'hits'),
                b2: block('data_setvariableto', 'VARIABLE', 'hits'),
            },
        });
        const assigned = assignedOutsideCode(vmOf([stage, sprite, other, both]), sprite);
        expect(assigned('$score')).toBe(false);
        expect(assigned('$hits')).toBe(true);
    });

    test('reads `_a_list_` as the list `a` too', () => {
        const stage = target({ id: 'stage', isStage: true, variables: { l1: { name: 'a', value: [1] } } });
        const sprite = target({ id: 's' });
        const other = target({ id: 'o', blocks: { b1: block('data_addtolist', 'LIST', 'b') } });
        const assigned = assignedOutsideCode(vmOf([stage, sprite, other]), sprite);
        expect(assigned('$_a_list_')).toBe(true);
        expect(assigned('$_b_list2_')).toBe(true);
        expect(assigned('$_c_list_')).toBe(false);
    });

    test('is true for every variable of the stage with the mesh', () => {
        const stage = target({ id: 'stage', isStage: true });
        const sprite = target({ id: 's' });
        const assigned = assignedOutsideCode(vmOf([stage, sprite], [{ id: 'meshV2' }]), sprite);
        expect(assigned('$any')).toBe(true);
        expect(assigned('@any')).toBe(false);
    });

    // A hash is kept in two lists, `_hash_h_keys_` and `_hash_h_values_` (issue #4905).
    test('reads `$h` as the hash of the stage too', () => {
        const stage = target({
            id: 'stage',
            isStage: true,
            variables: {
                k: { name: '_hash_h_keys_', value: [':a'] },
                v: { name: '_hash_h_values_', value: [1] },
                ek: { name: '_hash_e_keys_', value: [] },
                ev: { name: '_hash_e_values_', value: [] },
            },
        });
        const sprite = target({ id: 's' });
        const other = target({ id: 'o', blocks: { b1: block('data_deletealloflist', 'LIST', '_hash_g_keys_') } });
        const assigned = assignedOutsideCode(vmOf([stage, sprite, other]), sprite);
        expect(assigned('$h')).toBe(true);
        expect(assigned('$g')).toBe(true);
        expect(assigned('$e')).toBe(false);
        expect(assigned('$hh')).toBe(false);
        expect(assigned('@g')).toBe(false);
    });

    // Only the code of the sprite makes its `@h`: without `@h = {}` in it, the wave stays, as the words
    // of the run ("@h にはハッシュが入っていません") do, though the lists keep the values of a run before.
    test('does not read the values a hash of the sprite keeps from a run before', () => {
        const sprite = target({
            id: 's',
            variables: { k: { name: '_hash_h_keys_', value: [':a'] }, v: { name: '_hash_h_values_', value: [1] } },
        });
        const assigned = assignedOutsideCode(vmOf([target({ id: 'stage', isStage: true }), sprite]), sprite);
        expect(assigned('@h')).toBe(false);
    });
});

// The blocks, the variables and the lists are the ones the converter makes (issues #4905, #4913).
describe('a variable, an array or a hash of the stage read in another sprite', () => {
    const targetJson = (name, isStage = false) => ({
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
    });
    const flag = (code) => `when_flag_clicked do\n  ${code}\nend\n`;
    const targetOf = (vm, name) => vm.runtime.targets.find((t) => t.sprite.name === name);
    const apply = async (vm, name, code) => {
        vm.setEditingTarget(targetOf(vm, name).id);
        const converter = await targetCodeToBlocks(vm, targetOf(vm, name), code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };

    let prism;
    let vm;
    beforeAll(async () => {
        prism = await loadPrism();
    });
    beforeEach(async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson('Stage', true), targetJson('Reader'), targetJson('Writer')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
    });
    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const toldIn = (code) =>
        findUnassignedReads(prism, code, {
            assignedElsewhere: assignedOutsideCode(vm, targetOf(vm, 'Reader')),
        }).map((read) => read.name);

    const READS = [
        '@x = $h[:a]',
        '$h.each do |k, v|\n    say(v)\n  end',
        '@x = $h.key?(:a)',
        '@x = $h.length',
        '@x = $h.empty?',
    ];

    test.each(
        ['Stage', 'Writer'].flatMap((writer) =>
            ['$h = {a: 1}', '$h = {}', '$h = {}\n  $h[:a] = 1'].map((write) => [writer, write]),
        ),
    )('is not told when %s has `%s`, before and after a run', async (writer, write) => {
        await apply(vm, writer, flag(write));
        READS.forEach((read) => expect([read, toldIn(flag(read))]).toEqual([read, []]));
        expect(toldIn(flag('@x = $hh[:a]'))).toEqual(['$hh']);

        await apply(vm, 'Reader', flag(READS.join('\n  ')));
        vm.start();
        vm.greenFlag();
        await new Promise((resolve) => setTimeout(resolve, 200));
        READS.forEach((read) => expect([read, toldIn(flag(read))]).toEqual([read, []]));
        expect(toldIn(flag('@x = $hh[:a]'))).toEqual(['$hh']);
    });

    // `$h.key?(:a)` is left out: it is an error of the conversion when no one makes the hash.
    test.each(READS.filter((read) => !read.includes('key?')))(
        'is told when no one makes the hash and others only read it: `%s`',
        async (read) => {
            await apply(vm, 'Writer', flag(read));
            await apply(vm, 'Reader', flag(read));
            expect(toldIn(flag(read))).toEqual(['$h']);
        },
    );

    // The lists of `@h` of a sprite have the same names as the ones of `$h`: they are not the hash of the stage.
    test.each(['@h = {a: 1}', '@h = {}\n  @h[:a] = 1'])(
        'is told when another sprite makes only its own hash: `%s`',
        async (write) => {
            await apply(vm, 'Writer', flag(write));
            expect(toldIn(flag('@x = $h[:a]'))).toEqual(['$h']);

            await apply(vm, 'Stage', flag('$h = {a: 1}'));
            expect(toldIn(flag('@x = $h[:a]'))).toEqual([]);
        },
    );

    // `@score` of another sprite is not `$score`: the wave tells that `@` and `$` are mixed up (issue #4913).
    test.each([
        ['@score = 1', '$score = 1', 'say($score)', '$score'],
        ['@l = [1]', '$l = [1]', 'say($l[0])', '$l'],
        ['@l.push(1)', '$l.push(1)', 'say($l[0])', '$l'],
        ['@l = [1]', '$l = [1]', 'say($_l_list_[0])', '$_l_list_'],
    ])(
        'is told when another sprite has only `%s`, not when the stage has `%s` too: `%s`',
        async (own, shared, read, name) => {
            await apply(vm, 'Writer', flag(own));
            expect(toldIn(flag(read))).toEqual([name]);

            await apply(vm, 'Stage', flag(shared));
            expect(toldIn(flag(read))).toEqual([]);
        },
    );

    test.each([
        ['$score = 1', 'say($score)'],
        ['$l = [1]', 'say($l[0])'],
        ['$l = [1]', 'say($_l_list_[0])'],
    ])('is not told when another sprite has `%s`: `%s`', async (write, read) => {
        await apply(vm, 'Writer', flag(write));
        expect(toldIn(flag(read))).toEqual([]);
    });

    test('a variable and an array of the stage are read as before', async () => {
        await apply(vm, 'Stage', flag('$l = [1, 2]\n  $m = 5\n  $n += 1'));
        expect(toldIn(flag('say($l[0] + $m)'))).toEqual([]);
        expect(toldIn(flag('say($n)'))).toEqual(['$n']);
    });
});
