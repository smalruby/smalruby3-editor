/**
 * Where `不定` (Ruby's `nil`) can be written in the Japanese (issue #3371).
 *
 * The blocks have `nil` only as the right side of "=" (`== 不定` / `!= 不定`) and as the value a
 * function returns (`不定 を返す`). Anywhere else (`x = 不定`, `表示する(不定)`) the Japanese
 * makes no Ruby, and the error says where `不定` can be written, at the `不定`.
 */
import { NIL_PLACEMENT_ERROR_ID, NIL_PLACEMENT_MESSAGE } from '../../../../src/lib/dncl/dncl-nil-placement';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { loadPrism } from '../../../../src/lib/prism-parser';

beforeAll(() => loadPrism());

const nilError = (line, column) => ({
    line,
    column,
    id: NIL_PLACEMENT_ERROR_ID,
    name: '不定',
    message: NIL_PLACEMENT_MESSAGE,
});

describe('DNCL: where 不定 can be written (issue #3371)', () => {
    test('the message says where 不定 can be written', () => {
        expect(NIL_PLACEMENT_MESSAGE).toBe('「不定」は「==」か「!=」で比べるときと「不定 を返す」だけに書けます');
    });

    test('an assignment of 不定 makes no Ruby and is told at the 不定', () => {
        const { ruby, errors } = dnclToRuby('x = 不定');
        expect(ruby).toBeNull();
        expect(errors).toEqual([nilError(1, 5)]);
    });

    test('an assignment of the DNCL-like form is told too', () => {
        expect(dnclToRuby('x ← 不定').errors).toEqual([nilError(1, 5)]);
    });

    test('不定 as an argument is told', () => {
        expect(dnclToRuby('表示する(不定)').errors).toEqual([nilError(1, 6)]);
    });

    test('不定 in a calculation or an array is told', () => {
        expect(dnclToRuby('x = 1 + 不定').errors).toEqual([nilError(1, 9)]);
        expect(dnclToRuby('A = [1, 不定]').errors).toEqual([nilError(1, 9)]);
    });

    test('each misplaced 不定 is told, also inside a block', () => {
        const source = ['もし x == 不定 ならば:', '    y = 不定', '    表示する(不定)'].join('\n');
        expect(dnclToRuby(source).errors).toEqual([nilError(2, 9), nilError(3, 10)]);
    });

    test('comparing with 不定 makes Ruby', () => {
        const source = [
            'x = 1',
            'もし x == 不定 ならば:',
            '    表示する(1)',
            'もし 不定 != x ならば:',
            '    表示する(2)',
        ].join('\n');
        const { ruby, errors } = dnclToRuby(source);
        expect(errors).toEqual([]);
        expect(ruby).toContain('x == nil');
    });

    test('a comparison with 不定 inside not / and is fine', () => {
        const { errors } = dnclToRuby(
            ['x = 1', 'もし not (x == 不定) and x != 不定 ならば:', '    表示する(x)'].join('\n'),
        );
        expect(errors).toEqual([]);
    });

    test('returning 不定 makes Ruby', () => {
        const source = [
            '関数 調べる(x):',
            '    もし x > 0 ならば:',
            '        x を返す',
            '    不定 を返す',
            '調べる(1)',
        ].join('\n');
        const { ruby, errors } = dnclToRuby(source);
        expect(errors).toEqual([]);
        expect(ruby).toContain('return nil');
    });

    test('不定 inside the value returned is told', () => {
        const source = ['関数 調べる(x):', '    [不定] を返す', '調べる(1)'].join('\n');
        expect(dnclToRuby(source).errors).toEqual([nilError(2, 6)]);
    });
});
