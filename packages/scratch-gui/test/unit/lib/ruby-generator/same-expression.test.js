import { isSameExpression } from '../../../../src/lib/ruby-generator/same-expression';

describe('isSameExpression', () => {
    test.each([
        ['@a+1', '@a + 1'],
        ['((@a))', '@a'],
        ['(@a - 1) - 2', '@a - 1 - 2'],
        ['1 + (2 + @a)', '1 + 2 + @a'],
        ["'a\"b'", '"a\\"b"'],
        ["'a\\nb'", '"a\\\\nb"'],
        ['"a" \'b\' "#{@c}"', '"ab#{@c}"'],
        ['"a#{ "}" + @a }"', '"a#{"}"+@a}"'],
        ['"1"', '1'],
        ['0x10', '16'],
        ['1_000.50', '1000.5'],
        ['-1', '- 1'],
        ['@a.-(1)', '@a - 1'],
        ['foo 1, "a"', 'foo(1, "a")'],
        ['foo -1', 'foo(-1)'],
        ['x()', 'x'],
        ['self.x', 'x'],
        ['@a&.length()', '@a.length'],
        ['not @a > 1 and @b', '!(@a > 1) && @b'],
        ['Keyboard.pressed?("a")', 'keyboard.pressed?("a")'],
        ['"a:b".split( ":" )[ 0 ]', '"a:b".split(":")[0]'],
        ['?', ' ? '],
    ])('%s and %s are the same', (a, b) => {
        expect(isSameExpression(a, b)).toBe(true);
    });

    test.each([
        ['@a', '@b'],
        ['@a', '$a'],
        ['@a', '"@a"'],
        ['x', '"x"'],
        ['1', '-1'],
        ['"a b"', '"ab"'],
        ['"(a)"', '"a"'],
        ['"a\\nb"', '"anb"'],
        ["'a\\nb'", '"a\\nb"'],
        ["'#{@a}'", '"#{@a}"'],
        ['"a#{@a}"', '"a#{@b}"'],
        ['(@a + 1) * 2', '@a + 1 * 2'],
        ['@a - (1 - 2)', '@a - 1 - 2'],
        ['@a + 1', '1 + @a'],
        ['@a > 1', '@a >= 1'],
        ['@a && @b', '@a || @b'],
        ['!(@a > 1)', '@a > 1'],
        ['"ab".reverse', '"ab".upcase'],
        ['"ab".reverse.upcase', '"ab".upcase.reverse'],
        ['foo(1)', 'foo(2)'],
        ['foo(1, 2)', 'foo(1)'],
        ['foo(1 + 2)', 'foo(1) + 2'],
        ['x - 1', 'x(-1)'],
        ['@a[0]', '@a[1]'],
        ['@a ? 1 : 2', '@a ? 1 : 3'],
        ['', '""'],
    ])('%s and %s are not the same', (a, b) => {
        expect(isSameExpression(a, b)).toBe(false);
    });

    test('a name written in another way', () => {
        expect(isSameExpression('_bp_1_ + @x', 'i + self.x', { _bp_1_: 'i', '@x': 'x' })).toBe(true);
        expect(isSameExpression('_bp_1_', 'j', { _bp_1_: 'i' })).toBe(false);
    });
});
