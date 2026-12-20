/**
 * Where `不定` (Ruby's `nil`) can be written in the Japanese (issue #3371).
 *
 * The blocks have `nil` only as the right side of "=" (`== 不定` / `!= 不定`) and as the value a
 * function returns (`不定 を返す`). Anywhere else (`x = 不定`, `表示する(不定)`) the Japanese
 * makes no Ruby, and the error says where `不定` can be written, at the `不定`.
 *
 * The Ruby tab turns `@a = nil` into no blocks either (Scratch has no nil), so the Ruby is not written
 * as `a = 不定` without a word (issue #4463): the `nil` the blocks cannot have is told on the Ruby line.
 */
import {
    NIL_PLACEMENT_ERROR_ID,
    NIL_PLACEMENT_MESSAGE,
    NIL_PLACEMENT_RUBY_MESSAGE,
} from '../../../../src/lib/dncl/dncl-nil-placement';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';

beforeAll(() => loadPrism());

const nilError = (line, column) => ({
    line,
    column,
    id: NIL_PLACEMENT_ERROR_ID,
    name: '不定',
    message: NIL_PLACEMENT_MESSAGE,
});

const rubyNilError = (line, column) => ({
    line,
    column,
    id: NIL_PLACEMENT_ERROR_ID,
    name: 'nil',
    message: NIL_PLACEMENT_RUBY_MESSAGE,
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

describe('Ruby → DNCL: where nil can be written (issue #4463)', () => {
    test('the message says where nil can be written in the Japanese tab', () => {
        expect(NIL_PLACEMENT_RUBY_MESSAGE).toBe(
            '「nil」は日本語タブでは「==」か「!=」で比べるときと「return nil」（不定 を返す）だけに書けます',
        );
    });

    test('an assignment of nil is told at the nil of the Ruby', () => {
        const { dncl, errors } = rubyToDncl('@a = nil');
        expect(dncl).toBe('a = 不定');
        expect(errors).toEqual([rubyNilError(1, 6)]);
    });

    test('nil in an array, an argument or a calculation is told', () => {
        expect(rubyToDncl('@x = [1, nil]').errors).toEqual([rubyNilError(1, 10)]);
        expect(rubyToDncl('@x = 1\n@x = @x + nil').errors).toEqual([rubyNilError(2, 11)]);
    });

    test('each misplaced nil is told, also inside a block', () => {
        const ruby = ['@x = 1', 'if @x == nil', '  @y = nil', 'end'].join('\n');
        expect(rubyToDncl(ruby).errors).toEqual([rubyNilError(3, 8)]);
    });

    test('comparing with nil is written as 不定 without an error', () => {
        const ruby = ['@x = 1', 'if @x == nil', '  @x = 2', 'end', '@b = nil != @x'].join('\n');
        const { dncl, errors } = rubyToDncl(ruby);
        expect(errors).toEqual([]);
        expect(dncl).toContain('x == 不定');
        expect(dncl).toContain('不定 != x');
    });

    test('returning nil is written as 不定 を返す without an error', () => {
        const ruby = ['def check(x)', '  return nil', 'end', 'check(1)'].join('\n');
        const { dncl, errors } = rubyToDncl(ruby);
        expect(errors).toEqual([]);
        expect(dncl).toContain('不定 を返す');
    });
});
