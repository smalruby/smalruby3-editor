// === Smalruby: This file is Smalruby-specific (error of a Boolean argument of a My Block, issue #5286) ===
/**
 * `foo(5)` for a Boolean argument (`if n`) told to use "a number, string, or boolean value", though a number
 * is what was wrong. A Boolean argument has its own message; the other arguments keep the old one.
 */
import en from '../../../../../src/locales/en';
import ja from '../../../../../src/locales/ja';
import jaHira from '../../../../../src/locales/ja-Hira';
import { makeConverter, makeSpriteTarget } from '../../../helpers/ruby-roundtrip-helper';

const booleanMessage = (name, index) =>
    `My Block "${name}" argument #${index} must be an expression that is true or false (e.g. x > 3).`;
const otherMessage = (name, index) =>
    `invalid type of My Block "${name}" argument #${index}.\nUse a number, string, or boolean value.`;

const FOO = 'def foo(n)\n  if n\n    move(1)\n  end\nend';
const SECOND_IS_BOOLEAN = 'def foo(a, n)\n  say(a)\n  if n\n    move(1)\n  end\nend';
const NOT_BOOLEAN = 'def foo(n)\n  say(n)\nend';

const superProgram = (condition, line) =>
    [
        'module Utils',
        '  def bar(n)',
        `    ${condition}`,
        '  end',
        'end',
        '',
        'class Sprite1 < ::Smalruby3::Sprite',
        '  include Utils',
        '',
        '  def bar(n)',
        `    ${line}`,
        '  end',
        'end',
    ].join('\n');

describe('the error of an argument of a My Block that cannot be put in (#5286)', () => {
    let target, runtime;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        const stage = runtime.getTargetForStage();
        stage.sprite = { name: 'Stage' };
        target.sprite = { name: 'Sprite1' };
        runtime.targets = [stage, target];
    });

    const errorOf = async (code) => {
        const converter = makeConverter(target, runtime, { version: '2' });
        expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        expect(converter.errors).toHaveLength(1);
        return converter.errors[0].text;
    };

    test.each([
        ['a number', `${FOO}\nfoo(5)`, 1],
        ['a string', `${FOO}\nfoo("a")`, 1],
        ['nil', `${FOO}\nfoo(nil)`, 1],
        ['the second argument', `${SECOND_IS_BOOLEAN}\nfoo(1, 2)`, 2],
        ['a call before the if of the method itself', 'def foo(n)\n  foo(5)\n  if n\n    move(1)\n  end\nend', 1],
        ['a call before the def', `foo(5)\n${FOO}`, 1],
    ])('a Boolean argument asks for a Boolean only: %s', async (_name, code, index) => {
        expect(await errorOf(code)).toContain(booleanMessage('foo', index));
    });

    test('a Boolean argument of super asks for a Boolean only', async () => {
        const text = await errorOf(superProgram('move(1) if n', 'super(5)'));
        expect(text).toContain(booleanMessage('bar', 1));
    });

    test.each([
        ['an array', 'foo([1, 2])'],
        ['nil', 'foo(nil)'],
    ])('an argument that is not a Boolean keeps its message: %s', async (_name, line) => {
        expect(await errorOf(`${NOT_BOOLEAN}\n${line}`)).toContain(otherMessage('foo', 1));
    });

    test('an argument of super that is not a Boolean keeps its message', async () => {
        expect(await errorOf(superProgram('say(n)', 'super(nil)'))).toContain(otherMessage('bar', 1));
    });

    test('the message is in the three locales', () => {
        const id = 'gui.smalruby3.rubyToBlocksConverter.invalidMyBlockBooleanArgument';
        expect(en[id]).toBe(booleanMessage('{NAME}', '{INDEX}'));
        expect(ja[id]).toBe(
            'ブロック定義「{NAME}」の引数#{INDEX}は、「はい」か「いいえ」で答えられる式（例: x > 3）を使ってください。',
        );
        expect(jaHira[id]).toBe(
            'ブロックていぎ「{NAME}」のひきすう#{INDEX}は、「はい」か「いいえ」でこたえられるしき（れい: x > 3）をつかってください。',
        );
    });
});
