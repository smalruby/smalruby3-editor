/**
 * A variable set to a string literal that reads as a number (issue #5229). The input of the block does not
 * tell the text 12 from the number 12, so `@a = "12"` keeps `@ruby:argument:1:type:String` on the block and
 * comes back as written. A block without the marker (made in the blocks) stays `@a = 12`.
 * `@a += "12"` keeps the same marker after `@ruby:syntax:+=` (issue #5251): when the code does not tell what
 * is in the variable, `@a += 12` would be converted to an addition.
 */
import { defineBlockRubyTable } from '../../helpers/block-ruby-table';
import {
    blockTrees,
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const set = (variable, value, comment) =>
    `data_setvariableto(VARIABLE = ${variable}, VALUE: "${value}")${comment ? ` #"${comment}"` : ''}`;
const STRING = '@ruby:argument:1:type:String';
const PLUS = '@ruby:syntax:+=';
const join = (variable, value, comment) =>
    `data_setvariableto(VARIABLE = ${variable}, VALUE: ` +
    `operator_join(STRING1: ${variable}, STRING2: ${value})) #"${comment}"`;

defineBlockRubyTable(
    'A variable set to a text of a number ⇔ Ruby (#5229)',
    [
        { blocks: set('@a', '12', STRING), ruby: '@a = "12"' },
        { blocks: set('$a', '12', STRING), ruby: '$a = "12"' },
        { blocks: set('@_a_1_', '12', `@ruby:lvar:a:1,${STRING}`), ruby: 'a = "12"' },
        { blocks: set('@a', '-1.5', STRING), ruby: '@a = "-1.5"' },
        { blocks: set('@a', '007', STRING), ruby: '@a = "007"' },
        { blocks: set('@a', '1e3', STRING), ruby: '@a = "1e3"' },
        { blocks: set('@a', '0', STRING), ruby: '@a = "0"' },
        // A number, and a text that does not read as a number, have no marker.
        { blocks: set('@a', '12'), ruby: '@a = 12' },
        { blocks: set('@_a_1_', '12', '@ruby:lvar:a:1'), ruby: 'a = 12' },
        { blocks: set('@a', 'abc'), ruby: '@a = "abc"' },
        { blocks: set('@a', ''), ruby: '@a = ""' },
        // The user's comment comes before the marker; the generator still finds it.
        { blocks: set('@a', '12', `メモ\\n${STRING}`), ruby: '# メモ\n@a = "12"' },
        { blocks: set('@_a_1_', '12', `メモ\\n@ruby:lvar:a:1,${STRING}`), ruby: '# メモ\na = "12"' },
        // The value changed in the blocks: a text stays a string, and a block is written as it is.
        { blocks: set('@a', '34', STRING), ruby: '@a = "34"', only: 'toRuby' },
        { blocks: `data_setvariableto(VARIABLE = @a, VALUE: @b) #"${STRING}"`, ruby: '@a = @b', only: 'toRuby' },
    ],
    { versions: ['1', '2'] },
);

defineBlockRubyTable('A variable set to a text of a number ⇔ Japanese (#5229, #5251)', [
    { ja: 'x = "12"', ruby: '@x = "12"', blocks: set('@x', '12', STRING) },
    { ja: 'x = 12', ruby: '@x = 12', blocks: set('@x', '12') },
    { ja: 'x += "12"', ruby: '@x += "12"', blocks: join('@x', '"12"', `${PLUS},${STRING}`) },
]);

defineBlockRubyTable(
    'A text of a number joined to a variable with += ⇔ Ruby (#5251)',
    [
        { blocks: join('@a', '"12"', `${PLUS},${STRING}`), ruby: '@a += "12"' },
        { blocks: join('$a', '"12"', `${PLUS},${STRING}`), ruby: '$a += "12"' },
        { blocks: join('@a', '"-1.5"', `${PLUS},${STRING}`), ruby: '@a += "-1.5"' },
        { blocks: join('@a', '"007"', `${PLUS},${STRING}`), ruby: '@a += "007"' },
        // A text that does not read as a number has no marker.
        { blocks: join('@a', '"abc"', PLUS), ruby: '@a += "abc"' },
        // The user's comment comes before the markers.
        { blocks: join('@a', '"12"', `メモ\\n${PLUS},${STRING}`), ruby: '# メモ\n@a += "12"' },
        // A block saved before the marker was kept is written as before.
        { blocks: join('@a', '"12"', PLUS), ruby: '@a += 12', only: 'toRuby' },
        // The value changed in the blocks: a text stays a string, and a block is written as it is.
        { blocks: join('@a', '"34"', `${PLUS},${STRING}`), ruby: '@a += "34"', only: 'toRuby' },
        { blocks: join('@a', '@b', `${PLUS},${STRING}`), ruby: '@a += @b', only: 'toRuby' },
        // The join changed to an addition in the blocks: a number is added.
        {
            blocks: `data_setvariableto(VARIABLE = @a, VALUE: operator_add(NUM1: @a, NUM2: 12)) #"${PLUS},${STRING}"`,
            ruby: '@a += 12',
            only: 'toRuby',
        },
    ],
    { versions: ['1', '2'] },
);

describe('Ruby roundtrip: + of variables set to a text of a number (#5229)', () => {
    test.each([
        ['letters', '@a = "12"\nsay(@a[0] + @a[1])'],
        ['two variables', '@a = "12"\n@b = "34"\nsay(@a + @b)'],
        ['a string literal', '@a = "12"\nsay(@a + "c")'],
        ['the letters of a method', '@a = "12"\n@_ret1 = @a.reverse\n@_ret2 = @a.reverse\nsay(@_ret1 + @_ret2)'],
        ['locals', 'a = "12"\nb = "34"\nsay(a + b)'],
        ['+=', '@a = "12"\n@a += "c"'],
        ['+= to a variable of an unknown kind', '@a += "12"'],
        ['+= to the letters of a method', '@a = "ab".reverse\n@a += "12"'],
        ['+= to the answer', 'a = answer\na += "12"'],
        ['+= to a string', '@a = "x"\n@a += "12"'],
        ['+= to a local string', 'a = "x"\na += "12"'],
        ['+= twice', '@a += "12"\n@a += "34"'],
        ['+= of a string and of a number', '@a = "x"\n@a += "12"\n@a += 12'],
        ['+= in a method', 'def foo\n  a = answer\n  a += "12"\n  say(a)\nend'],
        ['+= of a number', '@a += 12'],
        ['in a method', 'def foo\n  a = "12"\n  say(a + "c")\nend'],
        [
            'an attribute',
            'class Sprite1 < ::Smalruby3::Sprite\n  attr_accessor :hp\n\n  def foo\n    self.hp = "12"\n  end\n\nend',
        ],
    ])('%s: the same Ruby and the same blocks after converting again', async (name, code) => {
        setupRubyGenerator();
        const convert = async (ruby) => {
            const { target, runtime } = makeSpriteTarget();
            target.sprite = { name: 'Sprite1' };
            runtime.targets = [target];
            const converter = makeConverter(target, runtime, { version: '2' });
            return { target, ruby: await rubyToBlocksToRuby(converter, target, ruby) };
        };
        const first = await convert(code);
        expect(first.ruby).toBe(code);
        const second = await convert(first.ruby);
        expect(second.ruby).toBe(code);
        expect(blockTrees(second.target)).toEqual(blockTrees(first.target));
    });

    test('a multiple assignment', async () => {
        setupRubyGenerator();
        const { target, runtime } = makeSpriteTarget();
        const converter = makeConverter(target, runtime, { version: '2' });
        await expectRoundTrip(converter, target, '@a, @b = "12", 34', '@a = "12"\n@b = 34');
    });
});
