// === Smalruby: This file is Smalruby-specific (the blocks of the subject of case changed, issue #5133) ===
/**
 * The line of a `case` was written from the text the converter kept in its marker
 * (`@ruby`:syntax:case:<subject>:<number>), so a subject changed on the blocks screen came back as it
 * was before, and the change was lost when that Ruby was converted again (issue #5133).
 */
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import {
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    makeStageTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const FOO = dedent`
    def self.foo(a)
      return a * 2
    end
`;
const caseOf = (subject, whens = ['1', '2']) =>
    `case ${subject}\n${whens.map((when, i) => `when ${when}\n  move(${i + 1})\n`).join('')}end`;

describe('Ruby Roundtrip: the blocks of the subject of case changed (issue #5133)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime);
    });

    const allBlocks = () => Object.values(target.blocks._blocks);
    const blocksOf = (opcode) => allBlocks().filter((b) => b.opcode === opcode);
    const inputOf = (block, name) => target.blocks.getBlock(block.inputs[name].block);

    // The blocks on the left of the `==` of each `when`, in order
    const subjects = () => {
        const found = [];
        let block = allBlocks().find(
            (b) =>
                /^control_if/.test(b.opcode) && !/^control_if/.test(target.blocks.getBlock(b.parent)?.opcode || ''),
        );
        while (block && /^control_if/.test(block.opcode)) {
            found.push(inputOf(inputOf(block, 'CONDITION'), 'OPERAND1'));
            block = block.inputs.SUBSTACK2 ? inputOf(block, 'SUBSTACK2') : null;
        }
        return found;
    };

    const createVariable = (name) => target.createVariable(`id-${name}`, name, '');
    // The menu of a variable block: another variable
    const chooseVariable = (block, name) => Object.assign(block.fields.VARIABLE, { id: `id-${name}`, value: name });

    const generate = () => RubyGenerator.targetToCode(target, { version: converter.version }).trim();
    // The Ruby of the changed blocks, that comes back the same when it is converted again
    const expectChanged = async (expected) => {
        expect(generate()).toBe(expected);
        ({ target, runtime } = makeSpriteTarget());
        await expectRoundTrip(makeConverter(target, runtime), target, expected);
    };

    describe('the same subject in every when is a case', () => {
        test('a variable', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('@a'));
            createVariable('b');
            subjects().forEach((b) => chooseVariable(b, 'b'));
            await expectChanged(caseOf('@b'));
        });

        test('a variable with a new name', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('@a'));
            const variable = Object.values(target.variables).find((v) => v.name === 'a');
            variable.name = 'b';
            subjects().forEach((b) => {
                b.fields.VARIABLE.value = 'b';
            });
            await expectChanged(caseOf('@b'));
        });

        test('a number', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('3'));
            subjects().forEach((b) => {
                b.fields.TEXT.value = '4';
            });
            await expectChanged(caseOf('4'));
        });

        test('a string', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('"a b"'));
            subjects().forEach((b) => {
                b.fields.TEXT.value = 'ab';
            });
            await expectChanged(caseOf('"ab"'));
        });

        test('a number in an expression', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('(@a + 1) * 2'));
            subjects().forEach((b) => {
                inputOf(b, 'NUM2').fields.NUM.value = '3';
            });
            await expectChanged(caseOf('(@a + 1) * 3'));
        });

        test('the order of the calculation', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('(@a + @b) * @c', ['1']));
            const multiply = subjects()[0];
            const add = inputOf(multiply, 'NUM1');
            const [a, b, c] = [inputOf(add, 'NUM1'), inputOf(add, 'NUM2'), inputOf(multiply, 'NUM2')];
            const connect = (parent, name, child) => {
                parent.inputs[name].block = child.id;
                child.parent = parent.id;
            };
            const equals = target.blocks.getBlock(multiply.parent);
            connect(equals, 'OPERAND1', add);
            connect(add, 'NUM1', a);
            connect(add, 'NUM2', multiply);
            connect(multiply, 'NUM1', b);
            connect(multiply, 'NUM2', c);
            await expectChanged(caseOf('@a + @b * @c', ['1']));
        });

        test('the string of a method', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('"ab".reverse', ['"ba"', '"x"']));
            inputOf(blocksOf('smalrubyRuby_stringMethod')[0], 'RECEIVER').fields.TEXT.value = 'cd';
            await expectChanged(caseOf('"cd".reverse', ['"ba"', '"x"']));
        });

        test.each([
            ['a chain of methods', '"ab".reverse.upcase', '"cd".reverse.upcase'],
            ['two methods', '"ab".reverse + "x".upcase', '"cd".reverse + "x".upcase'],
            ['a method that needs parentheses', '("ab" * 3).length', '("cd" * 3).length'],
        ])('the string of %s', async (_name, before, after) => {
            await rubyToBlocksToRuby(converter, target, caseOf(before));
            blocksOf('text')
                .filter((b) => b.fields.TEXT.value === 'ab')
                .forEach((b) => {
                    b.fields.TEXT.value = 'cd';
                });
            await expectChanged(caseOf(after));
        });

        test('the string of a method whose value is saved, with a method in when', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('"ab".reverse', ['"x".upcase', '"y".upcase']));
            blocksOf('text').find((b) => b.fields.TEXT.value === 'ab').fields.TEXT.value = 'cd';
            await expectChanged(
                `@_ret2 = "x".upcase\n@_ret3 = "y".upcase\n${caseOf('"cd".reverse', ['@_ret2', '@_ret3'])}`,
            );
        });

        // The number of both strings is the same, but the strings are not
        test.each([
            ['"01".length', '01', '"1".length', '1'],
            ['"x" + "1.0"', '1.0', '"x" + "1"', '1'],
            ['- 5.abs', '5', '-(7.abs)', '7'],
        ])('%s, whose %s was changed', async (before, from, after, to) => {
            await rubyToBlocksToRuby(converter, target, caseOf(before));
            allBlocks()
                .flatMap((b) => Object.values(b.fields))
                .filter((field) => String(field.value) === from)
                .forEach((field) => {
                    field.value = to;
                });
            await expectChanged(caseOf(after));
        });

        test('the argument of a method of the program', async () => {
            await rubyToBlocksToRuby(converter, target, `${FOO}\n\n${caseOf('foo(3)')}`);
            const call = blocksOf('procedures_call')[0];
            Object.values(inputOf(call, Object.keys(call.inputs)[0]).fields)[0].value = '4';
            await expectChanged(`${FOO}\n\n${caseOf('foo(4)')}`);
        });

        test('a method in the argument of a method of the program', async () => {
            await rubyToBlocksToRuby(converter, target, `${FOO}\n\n${caseOf('foo("ab".reverse)')}`);
            blocksOf('text').find((b) => b.fields.TEXT.value === 'ab').fields.TEXT.value = 'cd';
            await expectChanged(`${FOO}\n\n${caseOf('foo("cd".reverse)')}`);
        });

        test('with else and comments', async () => {
            const code = (subject) =>
                `# memo\ncase ${subject}\nwhen 1 # one\n  move(1)\n# two\nwhen 2\n  move(2)\nelse\n  move(3)\nend`;
            await rubyToBlocksToRuby(converter, target, code('@a'));
            createVariable('b');
            subjects().forEach((b) => chooseVariable(b, 'b'));
            await expectChanged(code('@b'));
        });
    });

    describe('another subject in some of the whens is an if', () => {
        test('the first when', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('@a'));
            createVariable('b');
            chooseVariable(subjects()[0], 'b');
            await expectChanged('if @b == 1\n  move(1)\nelsif @a == 2\n  move(2)\nend');
        });

        test('a later when, with else and comments', async () => {
            const code = '# memo\ncase @a\nwhen 1 # one\n  move(1)\n# two\nwhen 2\n  move(2)\nelse\n  move(3)\nend';
            await rubyToBlocksToRuby(converter, target, code);
            createVariable('b');
            chooseVariable(subjects()[1], 'b');
            expect(generate()).toBe(
                '# memo\nif @a == 1 # one\n  move(1)\n# two\nelsif @b == 2\n  move(2)\nelse\n  move(3)\nend',
            );
        });

        test('an expression', async () => {
            await rubyToBlocksToRuby(converter, target, caseOf('@a > 1', ['@b', '@c']));
            chooseVariable(inputOf(subjects()[1], 'OPERAND1'), 'b');
            const id = Object.values(target.variables).find((v) => v.name === 'b').id;
            inputOf(subjects()[1], 'OPERAND1').fields.VARIABLE.id = id;
            expect(generate()).toBe('if @a > 1 == @b\n  move(1)\nelsif @b > 1 == @c\n  move(2)\nend');
        });

        // The method is called once, before the if, as the blocks do (issue #5219)
        describe('a method is called once in the line before', () => {
            const setVariable = (block, name) => {
                createVariable(name);
                Object.assign(block, {
                    opcode: 'data_variable',
                    fields: { VARIABLE: { name: 'VARIABLE', id: `id-${name}`, value: name, variableType: '' } },
                    inputs: {},
                });
                delete target.comments[block.comment];
                delete block.comment;
            };

            test('a method of a string', async () => {
                await rubyToBlocksToRuby(converter, target, caseOf('"ab".reverse', ['"x"', '"y"', '"z"']));
                const [first] = subjects();
                Object.assign(first, { opcode: 'text', fields: { TEXT: { name: 'TEXT', value: 'c' } }, inputs: {} });
                await expectChanged(
                    '@_ret1 = "ab".reverse\n' +
                        'if "c" == "x"\n  move(1)\nelsif @_ret1 == "y"\n  move(2)\nelsif @_ret1 == "z"\n  move(3)\nend',
                );
            });

            test.each(['1', '2'])('a method of the program, in version %s', async (version) => {
                const foo = version === '1' ? FOO : FOO.replace('self.', '');
                converter = makeConverter(target, runtime, { version });
                await rubyToBlocksToRuby(converter, target, `${foo}\n\n${caseOf('foo(1)', ['2', '3', 'foo(4)'])}`);
                setVariable(subjects()[0], 'b');
                const expected =
                    `${foo}\n\n@_ret1 = foo(1)\n` +
                    'if @b == 2\n  move(1)\nelsif @_ret1 == 3\n  move(2)\nelsif @_ret1 == foo(4)\n  move(3)\nend';
                expect(generate()).toBe(expected);
                ({ target, runtime } = makeSpriteTarget());
                await expectRoundTrip(makeConverter(target, runtime, { version }), target, expected);
            });

            test.each([
                ['a chain of methods', '"ab".reverse.upcase', '@_ret1 = "ab".reverse.upcase', '@_ret1'],
                ['a method in an argument', 'foo("ab".reverse)', '@_ret1 = foo("ab".reverse)', '@_ret1'],
                ['a method in an argument of itself', 'foo(foo(1))', '@_ret1 = foo(foo(1))', '@_ret1'],
                ['a method in an expression', '"n" + "ab".reverse', '@_ret1 = "ab".reverse', '"n" + @_ret1'],
                ['a product', '("ab" * 3).length', '@_ret1 = "ab" * 3', '@_ret1.length'],
                [
                    'two methods',
                    '"ab".reverse + "x".upcase',
                    '@_ret1 = "ab".reverse\n@_ret2 = "x".upcase',
                    '@_ret1 + @_ret2',
                ],
                [
                    'the same method two times',
                    'foo(1) + foo(2)',
                    '@_ret1 = foo(1)\n@_ret2 = foo(2)',
                    '@_ret1 + @_ret2',
                ],
            ])('%s', async (_name, subject, saved, value) => {
                await rubyToBlocksToRuby(converter, target, `${FOO}\n\n${caseOf(subject, ['1', '2', '3'])}`);
                setVariable(subjects()[1], 'b');
                await expectChanged(
                    `${FOO}\n\n${saved}\nif ${value} == 1\n  move(1)\nelsif @b == 2\n  move(2)\n` +
                        `elsif ${value} == 3\n  move(3)\nend`,
                );
            });

            test('the calls are in the order of the blocks', async () => {
                await rubyToBlocksToRuby(converter, target, `${FOO}\n\n${caseOf('@s.reverse + foo(1)')}`);
                setVariable(subjects()[1], 'b');
                expect(generate()).toContain('@_ret1 = @s.reverse\n@_ret2 = foo(1)\nif @_ret1 + @_ret2 == 1\n');
            });

            test('a name that is there is not used', async () => {
                await rubyToBlocksToRuby(converter, target, `@_ret1 = 5\n${caseOf('"ab".reverse')}\nsay(@_ret1)`);
                target.runtime.getTargetForStage().createVariable('id-stage', '_ret2', '');
                setVariable(subjects()[1], 'b');
                expect(generate()).toBe(
                    '@_ret1 = 5\n@_ret3 = "ab".reverse\nif @_ret3 == 1\n  move(1)\nelsif @b == 2\n  move(2)\nend\nsay(@_ret1)',
                );
            });

            test('two cases have names of their own', async () => {
                await rubyToBlocksToRuby(
                    converter,
                    target,
                    `${FOO}\n\ncase foo(1)\nwhen 1\n  case foo(2)\n  when 3\n    move(3)\n  when 4\n    move(4)\n  end\n` +
                        'when 2\n  move(2)\nend',
                );
                const reads = blocksOf('operator_equals');
                [2, 4].forEach((n) => {
                    const equals = reads.find((b) => inputOf(b, 'OPERAND2').fields.TEXT.value === String(n));
                    setVariable(inputOf(equals, 'OPERAND1'), 'b');
                });
                await expectChanged(
                    `${FOO}\n\n@_ret1 = foo(1)\nif @_ret1 == 1\n  @_ret2 = foo(2)\n  if @_ret2 == 3\n    move(3)\n` +
                        '  elsif @b == 4\n    move(4)\n  end\nelsif @b == 2\n  move(2)\nend',
                );
            });

            test('comments stay with the if', async () => {
                const code = `# memo\n${caseOf('"ab".reverse').replace('when 1', 'when 1 # one')}`;
                await rubyToBlocksToRuby(converter, target, code);
                setVariable(subjects()[1], 'b');
                await expectChanged(
                    '@_ret1 = "ab".reverse\n# memo\nif @_ret1 == 1 # one\n  move(1)\nelsif @b == 2\n  move(2)\nend',
                );
            });

            test.each([
                ['a method of a string', '"ab".reverse', '@_ret1 = "ab".reverse', '@_ret1'],
                // Not `@_return_foo_`, the variable of the value that the method returned last
                ['a method of the program', 'foo(1)', '@_ret1 = foo(1)', '@_ret1'],
                [
                    'the same method two times',
                    'foo(1) + foo(2)',
                    '@_ret1 = foo(1)\n@_ret2 = foo(2)',
                    '@_ret1 + @_ret2',
                ],
            ])('the later when left in else reads the same value: %s', async (_name, subject, saved, value) => {
                await rubyToBlocksToRuby(converter, target, `${FOO}\n\n${caseOf(subject, ['1', '2', '3'])}\nmove(9)`);
                setVariable(subjects()[1], 'b');
                const first = blocksOf('control_if_else').find((b) => b.next);
                const second = inputOf(first, 'SUBSTACK2');
                const third = inputOf(second, 'SUBSTACK2');
                const added = target.blocks.getBlock(first.next);
                Object.assign(first, { next: null });
                Object.assign(third, { next: added.id });
                Object.assign(added, { parent: third.id });
                await expectChanged(
                    `${FOO}\n\n${saved}\nif ${value} == 1\n  move(1)\nelsif @b == 2\n  move(2)\nelse\n` +
                        `  case ${value}\n  when 3\n    move(3)\n  end\n  move(9)\nend`,
                );
            });

            // A line in one body does not run for the other body
            test.each([
                ['a method of a string', '"ab".reverse'],
                ['a method of the program', 'foo(1)'],
            ])('copies of a case in two whens have lines of their own: %s', async (_name, subject) => {
                await rubyToBlocksToRuby(converter, target, `${FOO}\n\n${caseOf(subject)}`);
                const first = blocksOf('control_if_else')[0];
                const second = inputOf(first, 'SUBSTACK2');
                const copy = (id, parent, prefix) => {
                    const block = JSON.parse(JSON.stringify(target.blocks.getBlock(id)));
                    Object.assign(block, { id: `${prefix}${id}`, parent });
                    if (block.comment) {
                        const comment = target.comments[block.comment];
                        block.comment = `${prefix}${block.comment}`;
                        target.comments[block.comment] = { ...comment, id: block.comment, blockId: block.id };
                    }
                    target.blocks._blocks[block.id] = block;
                    Object.values(block.inputs).forEach((input) => {
                        const isShadow = input.shadow === input.block;
                        input.block = copy(input.block, block.id, prefix);
                        input.shadow = isShadow ? input.block : null;
                    });
                    return block.id;
                };
                const copies = ['x', 'y'].map((prefix) => copy(first.id, null, prefix));
                [first, second].forEach((when, i) => {
                    const move = inputOf(when, 'SUBSTACK');
                    move.next = copies[i];
                    target.blocks.getBlock(copies[i]).parent = move.id;
                    setVariable(inputOf(inputOf(when, 'CONDITION'), 'OPERAND1'), 'b');
                    setVariable(inputOf(inputOf(target.blocks.getBlock(copies[i]), 'CONDITION'), 'OPERAND1'), 'c');
                });
                const body = (n) =>
                    `  @_ret${n} = ${subject}\n  if @c == 1\n    move(1)\n  elsif @_ret${n} == 2\n    move(2)\n  end\n`;
                await expectChanged(
                    `${FOO}\n\ncase @b\nwhen 1\n  move(1)\n${body(1)}when 2\n  move(2)\n${body(2)}end`,
                );
            });

            test('a case with if after its end has the lines in the body of the if', async () => {
                await rubyToBlocksToRuby(converter, target, `${caseOf('"ab".reverse')} if @c`);
                const equals = blocksOf('operator_equals').find(
                    (b) => inputOf(b, 'OPERAND2').fields.TEXT?.value === '1',
                );
                setVariable(inputOf(equals, 'OPERAND1'), 'b');
                await expectChanged(
                    'if @c\n  @_ret1 = "ab".reverse\n  if @b == 1\n    move(1)\n  elsif @_ret1 == 2\n    move(2)\n  end\nend',
                );
            });

            test('a method that no condition reads is not written', async () => {
                await rubyToBlocksToRuby(converter, target, `${FOO}\n\n${caseOf('foo(1)')}`);
                const [first, second] = subjects();
                setVariable(first, 'b');
                setVariable(second, 'c');
                expect(generate()).toBe(`${FOO}\n\nif @b == 1\n  move(1)\nelsif @c == 2\n  move(2)\nend`);
            });

            // The call that was not written came back as the last value of the method, in the place of `2`
            test('a method that no condition reads is not the last value of the method', async () => {
                const code = (subject) =>
                    `def f(n)\n  if n < 2\n    return n\n  end\n  case ${subject}\n  when 1\n    move(1)\n  when 5\n    move(2)\n  end\n  2\nend`;
                converter = makeConverter(target, runtime, { version: '2' });
                await rubyToBlocksToRuby(converter, target, code('f(n - 1)'));
                blocksOf('operator_equals').forEach((b) => setVariable(inputOf(b, 'OPERAND1'), 'b'));
                expect(generate()).toBe(code('@b'));
            });

            test('a method that calls itself', async () => {
                const code = (head, second, third) =>
                    `def f(n)\n  if n < 2\n    return n\n  end\n  ${head}\n    return f(n - 2)\n  ${second}\n    return 5\n  ${third}\n    return 6\n  end\n  return 2\nend`;
                converter = makeConverter(target, runtime, { version: '2' });
                await rubyToBlocksToRuby(converter, target, code('case f(n - 1)\n  when 1', 'when 2', 'when 3'));
                const equals = blocksOf('operator_equals').find(
                    (b) => inputOf(b, 'OPERAND2').fields.TEXT?.value === '2',
                );
                setVariable(inputOf(equals, 'OPERAND1'), 'b');
                const expected = code('@_ret1 = f(n - 1)\n  if @_ret1 == 1', 'elsif @b == 2', 'elsif @_ret1 == 3');
                expect(generate()).toBe(expected);
                ({ target, runtime } = makeSpriteTarget());
                await expectRoundTrip(makeConverter(target, runtime, { version: '2' }), target, expected);
            });

            test('on the stage', async () => {
                const { target: stage, runtime: stageRuntime } = makeStageTarget();
                target = stage;
                converter = makeConverter(target, stageRuntime);
                await rubyToBlocksToRuby(converter, target, caseOf('"ab".reverse').replace(/move/g, 'sleep'));
                setVariable(subjects()[0], 'b');
                expect(generate()).toBe(
                    '$_ret1 = "ab".reverse\nif $b == 1\n  sleep(1)\nelsif $_ret1 == 2\n  sleep(2)\nend',
                );
            });
        });
    });

    test('the change comes back in a second case only', async () => {
        await rubyToBlocksToRuby(converter, target, `${caseOf('"ab".reverse')}\n${caseOf('"cd".reverse')}`);
        inputOf(blocksOf('smalrubyRuby_stringMethod')[1], 'RECEIVER').fields.TEXT.value = 'x';
        await expectChanged(`${caseOf('"ab".reverse')}\n${caseOf('"x".reverse')}`);
    });

    test('a block put after the if of a later when is not lost', async () => {
        await rubyToBlocksToRuby(converter, target, `${caseOf('@a')}\nmove(9)`);
        const [first] = blocksOf('control_if_else');
        const second = inputOf(first, 'SUBSTACK2');
        const added = target.blocks.getBlock(first.next);
        Object.assign(first, { next: null });
        Object.assign(second, { next: added.id });
        Object.assign(added, { parent: second.id });
        await expectChanged(
            'case @a\nwhen 1\n  move(1)\nelse\n  case @a\n  when 2\n    move(2)\n  end\n  move(9)\nend',
        );
    });

    // Not changed: the text of the marker is written, not the one the generator makes
    describe('a subject written in another way than the generator does comes back as it is', () => {
        test.each([
            '@a+1',
            '(@a)',
            '((@a))',
            '@a + (1 * 2)',
            '(@a - 1) - 2',
            '1 + (2 + @a)',
            '2*(@a+1)',
            '- @a',
            "'ab'",
            "'a\"b'",
            '"a" "b"',
            '"a#{ @a }b"',
            '1',
            '-1',
            '+1',
            '1.0',
            '1.50',
            '0x10',
            '0b11',
            '1_000',
            '1e3',
            '"1"',
            '"01"',
            '"1.0"',
            '"Infinity"',
            '"\\u3042"',
            '-5.abs',
            '- 5.abs',
            '"01".length',
            "'ab'.reverse",
            '"ab".reverse()',
            '("ab".reverse)',
            '"n"+"ab".reverse',
            '"ab".gsub("a","b")',
            '"ab".length()',
            '"ab"&.length',
            '@a.-(1)',
            'self.x',
            'not @a > 1',
            '@a > 1 and @b > 2',
            '@a > 1 or (@b > 2 and @c > 3)',
            '@a>=1',
            '@a!=1',
            '(@a > 1) == true',
            'Keyboard.pressed?("a")',
            'Mouse.x',
            'rand( 1..6 )',
        ])('%s', async (subject) => {
            await expectRoundTrip(converter, target, caseOf(subject));
        });

        test.each(['foo 1', 'foo( 1 )', 'self.foo(1)', 'foo(1)+foo(2)', 'foo("ab".reverse())'])(
            '%s',
            async (subject) => {
                await expectRoundTrip(converter, target, `${FOO}\n\n${caseOf(subject)}`);
            },
        );

        test('a block parameter', async () => {
            const code = '3.times do |i|\n  case i\n  when 1\n    move(1)\n  when 2\n    move(2)\n  end\nend';
            await expectRoundTrip(converter, target, code);
        });

        // Both parameters are `_1` in the blocks: their markers tell which loop they are of (issue #5164)
        test.each(['i', 'j', 'i*j'])('%s, a block parameter in two loops', async (subject) => {
            const code = dedent`
                3.times do |i|
                  3.times do |j|
                    case ${subject}
                    when 1
                      move(1)
                    end
                  end
                end
            `;
            await expectRoundTrip(converter, target, code);
        });

        test.each(['@x', 'self.x', 'x'])('%s of attr_accessor', async (subject) => {
            const code = dedent`
                class Sprite1 < ::Smalruby3::Sprite
                  attr_accessor :x_pos

                  when_flag_clicked do
                    case ${subject.replace('x', 'x_pos')}
                    when 1
                      move(1)
                    end
                  end
                end
            `;
            Object.assign(target, { sprite: { name: 'Sprite1' } });
            runtime.targets = [target];
            await expectRoundTrip(makeConverter(target, runtime, { version: '2' }), target, code);
        });
    });
});
