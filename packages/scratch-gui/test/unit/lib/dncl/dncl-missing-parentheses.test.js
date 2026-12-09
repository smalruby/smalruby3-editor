/**
 * A function of the Japanese mode written without `()` (`乱数` for `乱数()`)
 * was read as a variable (`@乱数`), so the program silently did not do what
 * is written. It is an error that asks for the `()` (issue #2729, decision R4
 * of #2716). A variable the program gives a value keeps the name, and a
 * function the program defines is still called without `()`.
 */
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';

beforeAll(() => loadPrism());

const lines = (...ls) => ls.join('\n');

const errorsOf = (code) => dnclToRuby(code).errors.map(({ line, column, message }) => ({ line, column, message }));

describe('a function without () (issue #2729)', () => {
    test('in an assignment', () => {
        expect(dnclToRuby('x = 乱数').ruby).toBeNull();
        expect(errorsOf('x = 乱数')).toEqual([
            { line: 1, column: 5, message: '「乱数()」のように「()」を付けてください' },
        ]);
    });

    test('in an argument and in a condition', () => {
        expect(errorsOf(lines('表示する(乱数)', 'もし 乱数 > 0.5 ならば:', '⎿表示する(1)'))).toEqual([
            { line: 1, column: 6, message: '「乱数()」のように「()」を付けてください' },
            { line: 2, column: 4, message: '「乱数()」のように「()」を付けてください' },
        ]);
    });

    test('alone on a line', () => {
        expect(errorsOf('表示する')).toEqual([
            { line: 1, column: 1, message: '「表示する()」のように「()」を付けてください' },
        ]);
    });

    test('with () it is the call', () => {
        expect(dnclToRuby('x = 乱数()')).toMatchObject({ ruby: '@x = rand()', errors: [] });
    });

    test('a variable the program gives a value is a variable', () => {
        expect(dnclToRuby(lines('乱数 = 3', 'x = 乱数')).ruby).toBe(lines('@乱数 = 3', '@x = @乱数'));
    });

    test('a function the program defines is called without ()', () => {
        expect(dnclToRuby(lines('関数 さいころ():', '⎿x = 乱数(1, 6)', 'y = さいころ')).errors).toEqual([]);
    });

    test('a function that needs its argument is not asked for () (平方根)', () => {
        expect(dnclToRuby('x = 平方根').errors).toEqual([]);
        expect(dnclToRuby('x = 平方根()').ruby).toBeNull();
    });

    test('Ruby → Japanese writes the () of a function without arguments', () => {
        expect(rubyToDncl('@x = rand').dncl).toContain('x = 乱数()');
    });
});
