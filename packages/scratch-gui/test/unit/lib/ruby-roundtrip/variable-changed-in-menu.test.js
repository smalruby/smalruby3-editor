// === Smalruby: This file is Smalruby-specific (a variable changed in the menu of a block, issue #5315) ===
/**
 * The menu of a variable block changes only its field: the marker that the converter put
 * (`@ruby`:lvar:t:1, `@ruby`:return:foo) stays. The Ruby had the variable of the marker, so the change was lost
 * when that Ruby was converted again (issue #5315).
 */
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import {
    blockTrees,
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
} from '../../helpers/ruby-roundtrip-helper';

describe('Ruby Roundtrip: a variable changed in the menu of a block (issue #5315)', () => {
    let target, runtime, version;

    const open = async (code, rubyVersion = '2') => {
        version = rubyVersion;
        ({ target, runtime } = makeSpriteTarget());
        const converter = makeConverter(target, runtime, { version });
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(code);
    };

    const allBlocks = () => Object.values(target.blocks._blocks);
    const nameOf = (block) => Object.values(block.fields).find((f) => /^(?:VARIABLE|LIST|LIST_NAME)$/.test(f.name));
    const blocksOf = (opcode, name) => allBlocks().filter((b) => b.opcode === opcode && nameOf(b).value === name);

    // What the menu does: the name and the id in the field. The comment of the block stays.
    const choose = (block, name) => {
        const field = nameOf(block);
        const type = field.name === 'VARIABLE' ? '' : 'list';
        let variable = target.lookupVariableByNameAndType(name, type);
        if (!variable) {
            target.createVariable(`id-${name}`, name, type);
            variable = target.lookupVariableByNameAndType(name, type);
        }
        field.value = variable.name;
        if (field.name !== 'LIST_NAME') field.id = variable.id;
    };

    const generate = () => RubyGenerator.targetToCode(target, { version }).trim();
    // The Ruby of the changed blocks, that comes back the same when it is converted again
    const expectChanged = async (expected) => {
        expect(generate()).toBe(expected);
        ({ target, runtime } = makeSpriteTarget());
        await expectRoundTrip(makeConverter(target, runtime, { version }), target, expected);
    };

    describe.each(['1', '2'])('version %s', (v) => {
        const FOO = dedent`
            def ${v === '1' ? 'self.' : ''}foo(n)
              @c += 1
              return n + 1
            end
        `;
        const caseOf = (subject) => `case ${subject}\nwhen 2\n  @r = 1\nwhen 3\n  @r = 2\nelse\n  @r = 9\nend`;

        test('the value of a method in one when of a case', async () => {
            await open(`${FOO}\n\n@b = 3\n${caseOf('foo(5)')}`, v);
            choose(blocksOf('data_variable', '_return_foo_')[1], 'b');
            await expectChanged(
                `${FOO}\n\n@b = 3\n@_ret1 = foo(5)\n` +
                    'if @_ret1 == 2\n  @r = 1\nelsif @b == 3\n  @r = 2\nelse\n  @r = 9\nend',
            );
        });

        test('the value of a method in every when of a case', async () => {
            await open(`${FOO}\n\n@b = 3\n${caseOf('foo(5)')}`, v);
            blocksOf('data_variable', '_return_foo_').forEach((b) => choose(b, 'b'));
            await expectChanged(`${FOO}\n\n@b = 3\n${caseOf('@b')}`);
        });

        test('the value of a method in an expression', async () => {
            await open(`${FOO}\n\n@b = 3\n@r = foo(5) + 1`, v);
            choose(blocksOf('data_variable', '_return_foo_')[0], 'b');
            await expectChanged(`${FOO}\n\n@b = 3\n@r = @b + 1`);
        });

        test('a read of a local variable', async () => {
            await open('t = 5\n@b = 3\n@r = t + 1', v);
            choose(blocksOf('data_variable', '_t_1_')[0], 'b');
            await expectChanged('t = 5\n@b = 3\n@r = @b + 1');
        });

        test('an assignment of a local variable', async () => {
            await open('t = 5\nt = 6\nsay(t)', v);
            choose(blocksOf('data_setvariableto', '_t_1_')[1], 'b');
            await expectChanged('t = 5\n@b = 6\nsay(t)');
        });

        test('a string in an assignment of a local variable', async () => {
            await open('t = "5"', v);
            choose(blocksOf('data_setvariableto', '_t_1_')[0], 'b');
            await expectChanged('@b = "5"');
        });

        test('another local variable', async () => {
            await open('t = 5\nu = 6\nt = 7\nsay(t)', v);
            choose(blocksOf('data_setvariableto', '_t_1_')[1], '_u_1_');
            choose(blocksOf('data_variable', '_t_1_')[0], '_u_1_');
            await expectChanged('t = 5\nu = 6\nu = 7\nsay(u)');
        });

        // `t` is not a local variable in Ruby when nothing sets it
        test('the only assignment of a local variable', async () => {
            await open('t = 5\n@r = t + 1', v);
            choose(blocksOf('data_setvariableto', '_t_1_')[0], 'b');
            await expectChanged('@b = 5\n@r = @_t_1_ + 1');
        });

        // The menu has the locals of the methods and of the other scripts too. Ruby can't read them here, and the
        // converter makes `t` and `@_t_2_` two variables: every block of the variable is written as `@_t_2_`.
        test('a local variable of the same name in a method', async () => {
            const method = (name) => `def ${v === '1' ? 'self.' : ''}bar(n)\n  ${name} = n\n  say(${name})\nend`;
            await open(`${method('t')}\n\nt = 5\nsay(t + 1)\nbar(1)`, v);
            choose(blocksOf('data_variable', '_t_1_')[0], '_t_2_');
            await expectChanged(`${method('@_t_2_')}\n\nt = 5\nsay(@_t_2_ + 1)\nbar(1)`);
        });

        // A read has no marker when it was of an instance variable, or when the project was saved and opened again
        test('a read without a marker to a local variable of a method', async () => {
            const method = (name) => `def ${v === '1' ? 'self.' : ''}bar(n)\n  ${name} = n\n  say(${name})\nend`;
            await open(`${method('t')}\n\nt = 5\n@b = 3\nsay(@b + t)\nbar(1)`, v);
            choose(blocksOf('data_variable', 'b')[0], '_t_2_');
            await expectChanged(`${method('@_t_2_')}\n\nt = 5\n@b = 3\nsay(@_t_2_ + t)\nbar(1)`);
        });

        test('a local variable of another script', async () => {
            const hat = (code) => `${v === '1' ? 'self.when(:flag_clicked)' : 'when_flag_clicked'} do\n${code}\nend`;
            await open(`${hat('  t = 5\n  say(t)')}\n\n${hat('  u = 6\n  say(u)')}`, v);
            choose(blocksOf('data_variable', '_t_1_')[0], '_u_1_');
            await expectChanged(`${hat('  t = 5\n  say(@_u_1_)')}\n\n${hat('  @_u_1_ = 6\n  say(@_u_1_)')}`);
        });

        test('the first assignment of a local variable that is read before the next one', async () => {
            await open('t = 5\nsay(t)\nt = 6', v);
            choose(blocksOf('data_setvariableto', '_t_1_')[0], 'b');
            await expectChanged('@b = 5\nsay(@_t_1_)\n@_t_1_ = 6');
        });

        // A local variable that is set in `do ... end` is not there after it
        test('the assignment before a loop that sets the local variable too', async () => {
            const code = (name, first) => `${first} = 1\n3.times do\n  ${name} = 5\nend\nsay(${name})`;
            await open(code('t', 't'), v);
            choose(blocksOf('data_setvariableto', '_t_1_')[0], 'b');
            await expectChanged(code('@_t_1_', '@b'));
        });

        test('an instance variable to a local variable', async () => {
            await open('t = 1\n@b = 5\n@b += 2\nsay(t)', v);
            choose(blocksOf('data_setvariableto', 'b')[0], '_t_1_');
            choose(blocksOf('data_changevariableby', 'b')[0], '_t_1_');
            await expectChanged('t = 1\nt = 5\nt += 2\nsay(t)');
        });

        test('the variable that += sets', async () => {
            await open('t = 5\nt += 1\n@a = 1\n@a *= 2', v);
            choose(blocksOf('data_setvariableto', '_t_1_')[1], 'b');
            choose(blocksOf('data_setvariableto', 'a')[1], 'b');
            await expectChanged('t = 5\n@b = t + 1\n@a = 1\n@b = @a * 2');
        });

        test('the variable that += reads', async () => {
            await open('t = 5\nt += 1', v);
            choose(blocksOf('data_variable', '_t_1_')[0], 'b');
            await expectChanged('t = 5\nt = @b + 1');
        });

        test('both variables of +=', async () => {
            await open('t = 5\nt += 1', v);
            choose(blocksOf('data_setvariableto', '_t_1_')[1], 'b');
            choose(blocksOf('data_variable', '_t_1_')[0], 'b');
            expect(generate()).toBe('t = 5\n@b += 1');
        });

        test('the variable that return sets', async () => {
            await open(`${FOO}\n\nfoo(1)`, v);
            choose(blocksOf('data_setvariableto', '_return_foo_')[0], 'b');
            expect(generate()).toBe(`${FOO.replace('return n + 1', '@b = n + 1\n  stop("this script")')}\n\nfoo(1)`);
        });

        test('the variable that keeps the value of the first of two calls', async () => {
            await open(`${FOO}\n\nsay(foo(1) + foo(2))`, v);
            choose(blocksOf('data_setvariableto', '_return_foo_1_')[0], 'b');
            expect(generate()).toBe(`${FOO}\n\n@b = foo(1)\nsay(@_return_foo_1_ + foo(2))`);
        });

        test('the variable that a method sets to an empty value first', async () => {
            await open(`${FOO}\n\nfoo(1)`, v);
            choose(blocksOf('data_setvariableto', '_return_foo_')[1], 'b');
            await expectChanged(`${FOO.replace('  @c', '  @b = ""\n  @c')}\n\nfoo(1)`);
        });

        test('the variable of a line with only a string', async () => {
            await open('"a"', v);
            choose(blocksOf('data_setvariableto', '__lit_1__1_')[0], 'b');
            await expectChanged('@b = "a"');
        });

        test('the value of the first of two calls', async () => {
            await open(`${FOO}\n\nsay(foo(1) + foo(2))`, v);
            choose(blocksOf('data_variable', '_return_foo_1_')[0], 'b');
            await expectChanged(`${FOO}\n\nsay(@b + foo(2))`);
        });
    });

    describe('lists', () => {
        test.each([
            ['push', 'data_addtolist', 't.push(1)', '@b.push(1)'],
            ['delete_at', 'data_deleteoflist', 't.delete_at(0)', '@b.delete_at(0)'],
            ['clear', 'data_deletealloflist', 't.clear', '@b.clear'],
            ['insert', 'data_insertatlist', 't.insert(0, 1)', '@b.insert(0, 1)'],
            ['[]=', 'data_replaceitemoflist', 't[0] = 1', '@b[0] = 1'],
            ['[]', 'data_itemoflist', 'say(t[0])', 'say(@b[0])'],
            ['index', 'data_itemnumoflist', 'say((t.index(3) || -1) + 1)', null],
            ['length', 'data_lengthoflist', 'say(t.length)', 'say(@b.length)'],
            ['include?', 'data_listcontainsitem', 'say(t.include?(3))', 'say(@b.include?(3))'],
            ['the whole list', 'data_listcontents', 'say(t)', 'say(@b)'],
        ])('%s', async (_name, opcode, before, after) => {
            await open(`t = [3]\n@b = [4]\n${before}`);
            const blocks = blocksOf(opcode, '_t_1_');
            choose(blocks[blocks.length - 1], 'b');
            await expectChanged(`t = [3]\n@b = [4]\n${after || before.replace('t.index', '@b.index')}`);
        });

        test('set list to return value', async () => {
            await open('t = "1:2".split(":")\nt = "3:4".split(":")\nsay(t[0])');
            choose(blocksOf('smalrubyRuby_setListToReturnValue', '_t_1_')[1], 'b');
            await expectChanged('t = "1:2".split(":")\n@b = "3:4".split(":")\nsay(t[0])');
        });

        test('every block of an array literal', async () => {
            await open('t = [3, 4]');
            [...blocksOf('data_deletealloflist', '_t_1_'), ...blocksOf('data_addtolist', '_t_1_')].forEach((b) =>
                choose(b, 'b'),
            );
            await expectChanged('@b = [3, 4]');
        });

        test('one block of an array literal', async () => {
            await open('t = [1]\nt = [3, 4]\n@b = [5]');
            choose(blocksOf('data_addtolist', '_t_1_')[2], 'b');
            await expectChanged('t = [1]\nt.clear\nt.push(3)\n@b.push(4)\n@b = [5]');
        });

        test('one block of an array literal of an instance variable', async () => {
            await open('@a = [3, 4]\n@b = [5]');
            choose(blocksOf('data_deletealloflist', 'a')[0], 'b');
            await expectChanged('@b.clear\n@a.push(3)\n@a.push(4)\n@b = [5]');
        });

        const hashBlocks = (opcode) => allBlocks().filter((b) => b.opcode === opcode);

        test('the value of a key of a hash', async () => {
            await open('h = {a: 1}\n@b = [5]\nsay(h[:a])');
            choose(hashBlocks('data_itemoflist')[0], 'b');
            expect(generate()).toBe('h = {a: 1}\n@b = [5]\nsay(@b[(@__hash_h_keys__1_.index(":a") || -1) + 1 - 1])');
        });

        test('the two lists of a key of a hash', async () => {
            await open('h = {a: 1}\ng = {a: 2}\nsay(h[:a])');
            choose(hashBlocks('data_itemoflist')[0], '__hash_g_values__1_');
            choose(hashBlocks('data_itemnumoflist')[0], '__hash_g_keys__1_');
            await expectChanged('h = {a: 1}\ng = {a: 2}\nsay(g[:a])');
        });

        test('the two lists of the hash of the same name in a method', async () => {
            await open('def foo(n)\n  h = {a: n}\nend\n\nh = {a: 2}\nsay(h[:a])\nfoo(1)');
            choose(hashBlocks('data_itemoflist')[0], '__hash_h_values__2_');
            choose(hashBlocks('data_itemnumoflist')[0], '__hash_h_keys__2_');
            const lists = ['@__hash_h_keys__2_', '@__hash_h_values__2_'];
            await expectChanged(
                `def foo(n)\n  ${lists[0]}.clear\n  ${lists[1]}.clear\n  ${lists[0]}.push(":a")\n  ${lists[1]}.push(n)\n` +
                    `end\n\nh = {a: 2}\nsay(${lists[1]}[(${lists[0]}.index(":a") || -1) + 1 - 1])\nfoo(1)`,
            );
        });

        // The hash is not a local in Ruby without its literal, and its two lists have no name of a hash
        test('one block of the only literal of a local hash', async () => {
            await open('h = {a: 1}\nsay(h[:a])');
            choose(hashBlocks('data_deletealloflist')[0], 'b');
            expect(generate()).toBe(
                '@b.clear\n@__hash_h_values__1_.clear\n@__hash_h_keys__1_.push(":a")\n@__hash_h_values__1_.push(1)\n' +
                    'say(@__hash_h_values__1_[(@__hash_h_keys__1_.index(":a") || -1) + 1 - 1])',
            );
        });

        test('one block of a hash literal', async () => {
            await open('@h = {a: 1}\n@b = [5]');
            choose(hashBlocks('data_addtolist')[1], 'b');
            expect(generate()).toBe(
                '@_hash_h_keys_.clear\n@_hash_h_values_.clear\n@_hash_h_keys_.push(":a")\n@b.push(1)\n@b = [5]',
            );
        });

        test('one block of an assignment of a key of a hash', async () => {
            await open('@b = [5]\n@h[:a] = 1');
            const pushes = hashBlocks('data_addtolist');
            choose(pushes[pushes.length - 1], 'b');
            const ruby = generate();
            expect(ruby).toContain('@_hash_h_keys_.push(":a")\n@b.push(1)');
            expect(ruby).not.toContain('[:a]');
        });
    });

    test('a changed project after saving and opening it', async () => {
        await open('t = 5\nt = 6\n@r = t + 1');
        choose(blocksOf('data_setvariableto', '_t_1_')[1], 'b');
        // The read in the input loses its marker
        const read = blocksOf('data_variable', '_t_1_')[0];
        delete target.comments[read.comment];
        delete read.comment;
        expect(generate()).toBe('t = 5\n@b = 6\n@r = t + 1');
    });

    test('a project that was not changed after saving and opening it', async () => {
        const code =
            'def foo(n)\n  t = n\n  l = [n]\n  say(t + l[0])\n  say(l)\nend\n\n' +
            't = 5\n\nwhen_flag_clicked do\n  say(t + 1)\n  l = [1]\n  say(l)\n  foo(t)\nend';
        await open(code);
        // The reads in the inputs lose their markers
        allBlocks()
            .filter((b) => /^data_(?:variable|listcontents)$/.test(b.opcode) && b.comment)
            .forEach((b) => {
                delete target.comments[b.comment];
                delete b.comment;
            });
        expect(generate()).toBe(code);
    });

    test('the blocks that were not changed are the same after another conversion', async () => {
        const code = 't = 5\nh = {a: 1}\nl = [1, 2]\nt += 1\nsay(t + h[:a] + l[0] + l.length)\nl.push(3)\nh[:a] = 2';
        await open(code);
        const before = blockTrees(target);
        await open(generate());
        expect(blockTrees(target)).toEqual(before);
    });
});
