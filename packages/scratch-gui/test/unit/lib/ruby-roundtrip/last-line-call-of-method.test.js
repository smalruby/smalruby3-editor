// === Smalruby: This file is Smalruby-specific (a call as the only line of a method, issue #5363) ===
/**
 * When the only line of a method is the call of a method that returns a value (`foo(n)`), the generator lost the call
 * and wrote the variable that keeps its value (`@_return_foo_`). A call before the value of the last line was lost too.
 */
import RubyGenerator from '../../../../src/lib/ruby-generator';
import {
    makeConverter,
    makeSpriteTarget,
    makeStageTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const FOO = 'def foo(n)\n  return n\nend';
const IMPLICIT_FOO = 'def foo(n)\n  n + 1\nend';
const VOID_FOO = 'def foo(n)\n  move(n)\nend';
const bar = (...lines) => `def bar(n)\n${lines.map((line) => `  ${line}\n`).join('')}end`;

const PROGRAMS = [
    ['only the call', [FOO, bar('foo(n)')]],
    ['a trailing comment', [FOO, bar('foo(n) # memo')]],
    ['a comment above', [FOO, bar('# above', 'foo(n)')]],
    ['a comment above and a trailing comment', [FOO, bar('# above', 'foo(n) # memo')]],
    ['a method that returns the value of its last line', [IMPLICIT_FOO, bar('foo(n)')]],
    ['a method whose name ends in ?', ['def ok?(n)\n  return n\nend', bar('ok?(n)')]],
    ['a method whose name ends in a number', ['def foo_1(n)\n  return n\nend', bar('foo_1(n)')]],
    ['a method with no argument', ['def foo\n  return 1\nend', 'def bar\n  foo # memo\nend']],
    ['a Boolean argument', ['def foo(n)\n  if n\n    return 1\n  end\n  2\nend', bar('foo(n > 1) # memo')]],
    ['a method in the argument', [FOO, bar('foo("ab".reverse)')]],
    ['a call in the argument', [FOO, bar('foo(foo(n))')]],
    [
        'the value is used',
        [FOO, bar('foo(n)'), 'def baz(n)\n  bar(n)\nend', 'def qux(n)\n  return baz(n) + bar(n)\nend'],
    ],
    ['a call before the value of the last line', [FOO, bar('foo(n)', '1')]],
    ['a call before the value of the last line, with comments', [FOO, bar('foo(n) # one', '1 # two')]],
    ['a call of a method with no value before the value of the last line', [VOID_FOO, bar('foo(n)', 'n + 1')]],
    ['a call before another call', [FOO, bar('foo(1)', 'foo(2)')]],
    ['a call before a call in the last line', [FOO, bar('foo(1)', 'foo(2) + 1')]],
];

describe('Ruby Roundtrip: a call as the only line of a method (#5363)', () => {
    beforeEach(() => setupRubyGenerator());

    describe.each(['1', '2'])('version %s', (version) => {
        const codeOf = (parts) => {
            const code = parts.join('\n\n');
            return version === '1' ? code.replace(/^def /gm, 'def self.') : code;
        };
        const convert = async (code, { target, runtime } = makeSpriteTarget()) => {
            const ruby = await rubyToBlocksToRuby(makeConverter(target, runtime, { version }), target, code);
            return { ruby, target };
        };

        test.each(PROGRAMS)('%s', async (_name, parts) => {
            const code = codeOf(parts);
            const { ruby } = await convert(code);
            expect(ruby).toBe(code);
            expect((await convert(ruby)).ruby).toBe(code);
        });

        test('on the stage', async () => {
            const code = codeOf([FOO, bar('foo(n) # memo')]);
            expect((await convert(code, makeStageTarget())).ruby).toBe(code);
        });

        describe('the blocks are changed on the code tab', () => {
            const isReturn = (b) =>
                b.opcode === 'data_setvariableto' && b.fields.VARIABLE.value === '_return_bar_' && b.inputs.VALUE;
            const changed = async (change) => {
                const { target } = await convert(codeOf([FOO, bar('foo(n) # memo')]));
                const blocks = target.blocks._blocks;
                const returnBlock = Object.values(blocks).filter(isReturn).pop();
                change({ blocks, returnBlock, call: blocks[returnBlock.parent] });
                return RubyGenerator.targetToCode(target, { version }).trim();
            };

            // A marker on the call made it wait for a block that reads its value, and it was lost
            test('the return is deleted', async () => {
                const code = await changed(({ blocks, returnBlock, call }) => {
                    call.next = null;
                    delete blocks[returnBlock.id];
                });
                expect(code).toBe(codeOf([FOO, bar('foo(n) # memo')]));
            });

            test('the return has another value', async () => {
                const code = await changed(({ blocks, returnBlock }) => {
                    Object.assign(blocks[returnBlock.inputs.VALUE.block], {
                        opcode: 'math_number',
                        fields: { NUM: { name: 'NUM', value: '5' } },
                    });
                });
                expect(code).toBe(codeOf([FOO, bar('foo(n) # memo', '5')]));
            });
        });
    });
});
