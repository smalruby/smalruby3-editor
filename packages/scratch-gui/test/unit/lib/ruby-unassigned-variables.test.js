import { loadPrism } from '../../../src/lib/prism-parser';
import { assignedOutsideCode, findUnassignedReads, isNewValue } from '../../../src/lib/ruby-unassigned-variables';

/* eslint-env jest */
// Reads of a variable that is never assigned, told in the Ruby tab (issue #2917).
require('./setup-prism');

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
});
