// === Smalruby: This file is Smalruby-specific (a call of the method itself before its first return, issue #5230) ===
/**
 * A method that uses its own value before its first `return` (`x = f(n - 1)` and then `return 2`) was the
 * wrong instruction: the converter knew that the method returns a value only when it came to the `return`.
 * The analysis before converting tells it (`procedures.definitions`).
 */
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
} from '../../helpers/ruby-roundtrip-helper';

describe.each(['1', '2'])(
    'Ruby Roundtrip: a method that calls itself before its first return (version %s)',
    (version) => {
        let target, runtime, converter;

        beforeEach(() => {
            ({ target, runtime } = makeSpriteTarget());
            setupRubyGenerator();
            converter = makeConverter(target, runtime, { version });
        });

        // Ruby version 1 writes the methods of a sprite with `self.`
        const self = version === '1' ? 'self.' : '';
        const def = (...lines) => [`def ${self}f(n)`, ...lines.map((line) => `  ${line}`), 'end'].join('\n');

        test.each([
            ['set to a variable', def('@x = f(n - 1)', 'if @x == 1', '  return 3', 'end', 'return 2')],
            ['set to a local variable', def('x = f(n - 1)', 'if x == 1', '  return 3', 'end', 'return 2')],
            ['the condition of an if', def('if f(n - 1) == 1', '  return 3', 'end', 'return 2')],
            [
                'the subject of a case',
                def('case f(n - 1)', 'when 1', '  return 3', 'else', '  move(10)', 'end', 'return 2'),
            ],
            ['the condition of a while', def('while f(n - 1) < 3', '  move(10)', 'end', 'return 2')],
            ['an argument of a command', def('say(f(n - 1))', 'return 2')],
            ['the only return is in an if', def('@x = f(n - 1)', 'if @x == 1', '  return 3', 'end')],
        ])('return: %s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
        });

        test.each([
            ['a sum', def('@x = f(n - 1)', '@x + 1')],
            ['a variable', def('@x = f(n - 1)', '@x')],
            ['an argument', def('say(f(n - 1))', 'n')],
            ['a number after an if', def('if f(n - 1) == 1', '  move(10)', 'end', '2')],
            ['a string after a case', def('case f(n - 1)', 'when 1', '  move(10)', 'end', '"a"')],
            ['a comparison', def('@x = f(n - 1)', '@x == 1')],
            ['true', def('@x = f(n - 1)', 'true')],
            ['a length', def('@x = f(n - 1)', '"abc".length')],
            ['a sine', def('@x = f(n - 1)', 'Math.sin(@x)')],
            ['whether a string is empty', def('@x = f(n - 1)', '@x.empty?')],
            ['a sum with a call of the method itself', def('move(10)', 'f(n - 1) + 1')],
        ])('the last value: %s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
        });

        test('a call before the def of a method that calls itself first', async () => {
            const code = `@a = f(3)\n${def('@x = f(n - 1)', 'return 2')}`;
            expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
        });

        // The errors of a method that returns no value are as before.
        test.each([
            ['set to a variable', def('@x = f(n - 1)', 'say(@x)'), 2, '"@x = f(n - 1)" is the wrong instruction.'],
            [
                'the condition of an if',
                def('if f(n - 1) == 1', '  move(10)', 'end'),
                2,
                'condition is not boolean: f(n - 1) == 1',
            ],
            [
                'the subject of a case',
                def('case f(n - 1)', 'when 1', '  move(10)', 'end'),
                2,
                '"case f(n - 1)" is the wrong instruction.',
            ],
            [
                'a return without a value',
                def('@x = f(n - 1)', 'return'),
                2,
                '"@x = f(n - 1)" is the wrong instruction.',
            ],
            [
                'the last line calls a method that returns no value',
                `def ${self}g(a)\n  say(a)\nend\n${def('@x = f(n - 1)', 'g(2)')}`,
                5,
                '"@x = f(n - 1)" is the wrong instruction.',
            ],
            [
                // A last line that only calls a method, after other lines, does not make a value to return.
                'the last line calls a method that returns a value',
                `def ${self}g(a)\n  return a\nend\n${def('@x = f(n - 1)', 'g(2)')}`,
                5,
                '"@x = f(n - 1)" is the wrong instruction.',
            ],
            [
                'the return is of another method',
                `def ${self}g(a)\n  return a\nend\n${def('@x = f(n - 1)', 'say(@x)')}`,
                5,
                '"@x = f(n - 1)" is the wrong instruction.',
            ],
        ])('an error without a value to return: %s', async (_name, code, line, message) => {
            expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
            expect(converter.errors[0].row).toBe(line - 1);
            expect(converter.errors[0].text).toContain(message);
        });
    },
);
