// === Smalruby: This file is Smalruby-specific (the value of a method that returns no value, issue #5316) ===
/**
 * The value of a method that returns no value (`@r = foo` of `def foo` with only `move(1)`) was the wrong
 * instruction, which tells to check the spelling, though `foo` is spelled right. The error now tells which
 * method needs a `return`.
 */
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import { makeSpriteTarget, makeConverter } from '../../helpers/ruby-roundtrip-helper';

const messageOf = (name) => `"${name}" is a method that does not return a value.`;

describe.each(['1', '2'])('The value of a method that returns no value (version %s)', (version) => {
    let target, converter;

    beforeEach(() => {
        let runtime;
        ({ target, runtime } = makeSpriteTarget());
        converter = makeConverter(target, runtime, { version });
    });

    // Ruby version 1 writes the methods of a sprite with `self.`
    const self = version === '1' ? 'self.' : '';
    const FOO = `def ${self}foo\n  move(1)\nend`;
    const BAR = `def ${self}bar(a)\n  return a\nend`;

    /**
     * Expect one error with the text on the line that has the marker `# here`.
     * @param {string} code - The Ruby code.
     * @param {string} text - A part of the text of the error.
     */
    const expectErrorHere = async (code, text) => {
        expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].text).toContain(text);
        expect(converter.errors[0].row).toBe(code.split('\n').findIndex((line) => line.includes('# here')));
    };

    const USES = [
        ['set to a variable', '@r = foo # here'],
        ['set to a local variable', 'x = foo # here'],
        ['added to a variable', '@r += foo # here'],
        ['an argument of a command', 'say(foo) # here'],
        ['an argument of another method', '@r = bar(foo) # here'],
        ['in a calculation', 'say(1 + foo) # here'],
        ['in parentheses', '@r = (foo) # here'],
        ['the last line in parentheses', '@r = (move(1); foo) # here'],
        ['in begin', '@r = begin\n  foo # here\nend'],
        ['the receiver of a method', 'say(foo.to_s) # here'],
        ['compared in an if', 'if foo == 1 # here\n  move(1)\nend'],
        ['compared in a modifier if', 'move(2) if foo > 1 # here'],
        ['compared in a while', 'while foo < 1 # here\n  move(1)\nend'],
        ['compared with &&', 'if @a == 1 && foo == 1 # here\n  move(1)\nend'],
        ['the subject of a case', 'case foo # here\nwhen 1\n  move(1)\nend'],
        ['the value of a when', 'case 1\nwhen foo # here\n  move(1)\nend'],
        ['the times of a loop', 'repeat(foo) do # here\n  move(1)\nend'],
        ['in the body of a block', 'repeat(3) do\n  @r = foo # here\nend'],
        ['on the second line of an expression', '@r = 1 +\n  foo # here'],
    ];

    test.each(USES)('after the def: %s', async (_name, use) => {
        await expectErrorHere(`${FOO}\n${BAR}\n${use}`, messageOf('foo'));
    });

    test.each(USES)('before the def: %s', async (_name, use) => {
        await expectErrorHere(`${use}\n${FOO}\n${BAR}`, messageOf('foo'));
    });

    // What the error tells to do makes the line convert.
    test.each(USES)('no error with a return: %s', async (_name, use) => {
        const code = `${FOO.replace('move(1)', 'return 1')}\n${BAR}\n${use}`;
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
    });

    test.each([
        ['set to a variable', ['x = f(n - 1) # here', 'move(x)']],
        ['compared in an if', ['if f(n - 1) == 1 # here', '  move(1)', 'end']],
        ['the subject of a case', ['case f(n - 1) # here', 'when 1', '  move(1)', 'end']],
        ['the last line is a random number', ['x = f(n - 1) # here', 'rand(1..6)']],
        ['a return without a value', ['x = f(n - 1) # here', 'return']],
    ])('in the method itself: %s', async (_name, lines) => {
        await expectErrorHere(`def ${self}f(n)\n${lines.join('\n')}\nend`, messageOf('f'));
    });

    // `return foo` is what the error tells to write in a method with only `foo`.
    const RETURNS = [
        ['returned', 'return foo # here'],
        ['returned in parentheses', 'return (foo) # here'],
        ['returned in a calculation', 'return foo + 1 # here'],
        ['returned as a comparison', 'return foo == 1 # here'],
        ['the value of the last line', 'foo + 1 # here'],
    ];

    test.each(RETURNS)('in another method, after the def: %s', async (_name, line) => {
        await expectErrorHere(`${FOO}\ndef ${self}q\n  ${line}\nend\nsay(q)`, messageOf('foo'));
    });

    test.each(RETURNS)('in another method, before the def: %s', async (_name, line) => {
        await expectErrorHere(`def ${self}q\n  ${line}\nend\nsay(q)\n${FOO}`, messageOf('foo'));
    });

    test('a method with a Japanese name', async () => {
        await expectErrorHere(`def ${self}すすむ\n  move(1)\nend\n@r = すすむ # here`, messageOf('すすむ'));
    });

    test('the first of two methods that return no value', async () => {
        const code = `${FOO}\ndef ${self}baz\n  move(1)\nend\n@r = baz + foo # here`;
        await expectErrorHere(code, messageOf('baz'));
    });

    // The other errors are as before.
    test.each([
        ['a wrong spelling', '@r = fooo # here', '"@r = fooo" is the wrong instruction.'],
        ['a wrong spelling in an argument', 'say(fooo) # here', '"say(fooo)" is the wrong instruction.'],
        ['a wrong number of arguments', '@r = foo(1) # here', '"@r = foo(1)" is the wrong instruction.'],
        ['a command', '@r = move(1) # here', '"@r = move(1)" is the wrong instruction.'],
        [
            'a wrong spelling next to a call as a command',
            'foo\n@r = fooo # here\nfoo',
            '"@r = fooo" is the wrong instruction.',
        ],
        // A `return` would not help: the value of a method is not a condition by itself.
        ['only the method in a condition', 'if foo # here\n  move(1)\nend', 'condition is not boolean: foo.'],
        ['in a string', 'say("a#{foo}") # here', '"say("a#{foo}")" is the wrong instruction.'],
        ['the end of a range', '@r = rand(1..foo) # here', '"@r = rand(1..foo)" is the wrong instruction.'],
        ['in parentheses', 'if (foo) # here\n  move(1)\nend', 'condition is not boolean: (foo).'],
        [
            'returned in a string',
            `def ${self}q\n  return "a#{foo}" # here\nend`,
            '"return "a#{foo}"" is the wrong instruction.',
        ],
        [
            'returned in an array',
            `def ${self}q\n  return [foo] # here\nend`,
            '"[foo]" cannot be returned from a method',
        ],
        [
            'a command returned',
            `def ${self}q\n  return move(1) # here\nend`,
            '"move(1)" cannot be returned from a method',
        ],
        // Nothing uses the value of `foo`, a command in the branch.
        ['a line before the value in parentheses', '@r = (foo; fooo) # here', 'is the wrong instruction.'],
        [
            'a command in an if used as a value',
            '@r = if 1 == 1 # here\n  foo\nend',
            '"@r = if 1 == 1 # here..." is the wrong instruction.',
        ],
    ])('as before: %s', async (_name, use, text) => {
        await expectErrorHere(`${FOO}\n${use}`, text);
    });

    test.each([
        ['a method called as a command', `${FOO}\nfoo`],
        ['a method that returns a value', `${BAR}\n@r = bar(1)\n@r += bar(1)\nsay(bar(1))`],
        ['a method that calls itself on its last line', `def ${self}f(n)\n  move(1)\n  f(n - 1)\nend`],
    ])('no error: %s', async (_name, code) => {
        expect(await converter.targetCodeToBlocks(target, code)).toBe(true);
    });

    test.each([
        [
            'en',
            en,
            '"foo" is a method that does not return a value.\n' +
                'To use its value, write return with a value in "foo" (e.g. return 1).',
        ],
        [
            'ja',
            ja,
            '「foo」は値を返さないメソッドです。\n' +
                '値を使うときは、「foo」の中に、値を返す return を書いてください（例: return 1）。',
        ],
        [
            'ja-Hira',
            jaHira,
            '「foo」はあたいをかえさないメソッドです。\n' +
                'あたいをつかうときは、「foo」のなかに、あたいをかえす return をかいてください（れい: return 1）。',
        ],
    ])('the text in %s', async (_name, locale, text) => {
        converter.setTranslatorFunction((message, values = {}) =>
            Object.entries(values).reduce(
                (result, [key, value]) => result.replace(new RegExp(`\\{ *${key} *\\}`, 'g'), () => value),
                locale[message.id] || `no text for ${message.id}`,
            ),
        );
        await expectErrorHere(`${FOO}\n@r = foo # here`, text);
    });
});
