// === Smalruby: This file is Smalruby-specific (a call before the def of the method, issue #2167) ===
/**
 * A call of a method written before its `def` (`myfunc(3)` and then `def myfunc(x)`) was the wrong
 * instruction: the converter knew the procedure only after it had come to the `def`. The analysis
 * collects the `def`s first (`procedures.definitions`), so the call is a call of the My Block
 * wherever the `def` is (issue #2167).
 */
import dedent from 'dedent';
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    rubyToBlocksToRuby,
} from '../../helpers/ruby-roundtrip-helper';

describe('Ruby to blocks: a call before the def of the method (issue #2167)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    const opcodesOf = () => Object.values(converter._context.blocks).map((b) => b.opcode);

    /**
     * Convert the code with the call before the `def` and the code with the `def` first: both give
     * the same Ruby (the generator writes the scripts in the order of the blocks).
     * @param {string} callFirst - The code with the call before the `def`.
     * @param {string} defFirst - The same code with the `def` first.
     */
    const expectSameAsDefFirst = async (callFirst, defFirst) => {
        const fromCallFirst = await rubyToBlocksToRuby(converter, target, callFirst);
        expect(opcodesOf()).toContain('procedures_call');
        ({ target, runtime } = makeSpriteTarget());
        converter = makeConverter(target, runtime, { version: '2' });
        const fromDefFirst = await rubyToBlocksToRuby(converter, target, defFirst);
        const lines = (ruby) =>
            ruby
                .split('\n')
                .filter((l) => l.trim() !== '')
                .sort();
        expect(lines(fromCallFirst)).toEqual(lines(fromDefFirst));
    };

    test.each([
        ['a call as a statement', 'myfunc(3)', 'def myfunc(x)\n  return 5\nend'],
        ['a call as a value, explicit return', '@答え = たしざん(3, 4)', 'def たしざん(a, b)\n  return a + b\nend'],
        ['a call as a value, implicit return', '@a = f(3)', 'def f(x)\n  x * 2\nend'],
        ['two calls in a line', 'say(f(1) + f(2))', 'def f(x)\n  return x\nend'],
        ['a call without arguments', 'f', 'def f\n  say("hi")\nend'],
        ['a boolean argument', 'f(1 == 1)', 'def f(x)\n  if x\n    say(1)\n  end\nend'],
        ['def self.', 'f(1)', 'def self.f(x)\n  say(x)\nend'],
    ])('%s', async (_name, call, def) => {
        await expectSameAsDefFirst(`${call}\n${def}`, `${def}\n${call}`);
    });

    test('a call in a method before the def of the method it calls', async () => {
        const code = dedent`
            def a
              b(1)
            end

            def b(x)
              say(x)
            end

            a
        `;
        await rubyToBlocksToRuby(converter, target, code);
        expect(opcodesOf().filter((o) => o === 'procedures_call')).toHaveLength(2);
    });

    test('a call in a script before the def', async () => {
        const code = dedent`
            self.when(:flag_clicked) do
              f(1)
            end

            def f(x)
              say(x)
            end
        `;
        await rubyToBlocksToRuby(converter, target, code);
        expect(opcodesOf()).toContain('procedures_call');
    });

    test('a call that another block takes stays that block', async () => {
        await rubyToBlocksToRuby(converter, target, 'move(10)\ndef move(x)\n  say(x)\nend');
        expect(opcodesOf()).toContain('motion_movesteps');
        expect(opcodesOf()).not.toContain('procedures_call');
    });

    test.each([
        ['a value of a method that returns nothing', '@a = f\ndef f\n  puts(1)\nend', 1],
        ['a different number of arguments', 'f(1, 2)\ndef f(x)\n  say(x)\nend', 1],
        // The errors of the `def` come first, as when the call was not converted (issue #2167).
        ['a method defined twice', 'f(1)\ndef f(x)\n  say(x)\nend\ndef f(x)\n  say(x)\nend', 5],
        ['an optional argument', 'f(1)\ndef f(x = 1)\n  say(x)\nend', 2],
        // A text block in a Boolean input breaks the code tab (issue #5282).
        ['a number to a boolean argument', 'f(5)\ndef f(x)\n  if x\n    say(1)\n  end\nend', 1],
        ['a variable to a boolean argument', 'f(@a)\ndef f(x)\n  if x\n    say(1)\n  end\nend', 1],
    ])('%s is an error', async (_name, code, line) => {
        expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        expect(converter.errors[0].row).toBe(line - 1);
    });

    // `x` of the caller becomes a Boolean argument as when the `def` of `f` comes first (issue #5282).
    describe('an argument of the caller passed on to a Boolean argument', () => {
        const F = 'def f(n)\n  if n\n    say(1)\n  end\nend';
        const G = 'def g(x)\n  f(x)\nend';

        // The calls and the prototypes have the same proccode, and a Boolean input has only a Boolean block.
        const expectBooleanCalls = (proccodes) => {
            const blocks = converter._context.blocks;
            const all = Object.values(blocks);
            const mutations = (opcode) => all.filter((b) => b.opcode === opcode).map((b) => b.mutation);
            const prototypes = mutations('procedures_prototype');
            expect(prototypes.map((m) => m.proccode).sort()).toEqual(proccodes);
            prototypes.forEach((m) => {
                const types = m.proccode.split(' ').slice(1);
                const defaults = types.map((type) => (type === '%b' ? 'false' : ''));
                expect(JSON.parse(m.argumentdefaults)).toEqual(defaults);
            });
            all.filter((b) => b.opcode === 'procedures_call').forEach((call) => {
                expect(proccodes).toContain(call.mutation.proccode);
                const types = call.mutation.proccode.split(' ').slice(1);
                JSON.parse(call.mutation.argumentids).forEach((id, i) => {
                    const input = call.inputs[id];
                    if (types[i] !== '%b' || !input) return;
                    expect(converter._getBlockType(blocks[input.block])).toBe('value_boolean');
                    expect(input.shadow).toBeNull();
                });
            });
            // No shadow of a changed input is left behind
            expect(all.filter((b) => b.parent && !blocks[b.parent])).toEqual([]);
        };

        test.each([
            ['a method before the def', [G], [F], ['f %b', 'g %b']],
            ['a method of a method', ['def h(y)\n  g(y)\nend', G], [F], ['f %b', 'g %b', 'h %b']],
            ['a call of the caller with a Boolean', [G, 'g(1 == 1)'], [F], ['f %b', 'g %b']],
            [
                'only the argument passed on',
                ['def g(x, y)\n  say(y)\n  f(x)\nend', 'g(1 == 1, 2)'],
                [F],
                ['f %b', 'g %b %s'],
            ],
        ])('%s', async (_name, before, after, proccodes) => {
            await expectSameAsDefFirst([...before, ...after].join('\n'), [...after, ...before].join('\n'));
            expectBooleanCalls(proccodes);
            const callFirst = [...before, ...after].join('\n');
            converter = makeConverter(target, runtime, { version: '2' });
            await rubyToBlocksToRuby(converter, target, callFirst);
            expectBooleanCalls(proccodes);
        });

        test('another argument of the method itself before the if', async () => {
            const code = 'def f(a, b)\n  f(b, a)\n  if a\n    move(1)\n  end\nend';
            const output = await rubyToBlocksToRuby(converter, target, code);
            expect(output.trim()).toBe(code);
            expectBooleanCalls(['f %b %b']);
        });

        test('a call of the caller with a number is an error at that call', async () => {
            expect(await converter.targetCodeToBlocks(target, `${G}\ng(5)\n${F}`)).toBe(false);
            expect(converter.errors).toHaveLength(1);
            expect(converter.errors[0].row).toBe(3);
            expect(converter.errors[0].text).toContain(
                'My Block "g" argument #1 must be an expression that is true or false (e.g. x > 3).',
            );
        });
    });

    test('a declared procedure whose def the converter never came to is the wrong instruction', async () => {
        expect(await converter.targetCodeToBlocks(target, 'f(1)\ndef f(x)\n  say(x)\nend')).toBe(true);
        const callNode = converter._context.procedures.f.callNodesBeforeDefinition[0];
        converter._context.procedures.f.declaredBeforeDefinition = true;
        expect(() => converter._rejectProceduresNotDefined()).toThrow(/f\(1\)" is the wrong instruction/);
        expect(callNode).toBeDefined();
    });
});
