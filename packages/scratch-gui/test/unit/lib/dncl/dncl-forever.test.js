// Issue #4982: the "forever" block (`loop do ... end`) is `1 == 1 の間繰り返す` in the Japanese,
// with no new command, and comes back as the same block.
import dedent from 'dedent';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());

const toRuby = (dncl) => dnclToRuby(dncl).ruby;

// Ruby → blocks → Ruby with a fresh converter, so the opcodes are only from this code
const throughBlocks = async (ruby) => {
    const { target, runtime } = makeSpriteTarget();
    setupRubyGenerator();
    const converter = makeConverter(target, runtime, { version: 2 });
    const back = await rubyToBlocksToRuby(converter, target, ruby);
    return { ruby: back, opcodes: Object.values(target.blocks._blocks).map((b) => b.opcode) };
};

const count = (opcodes, opcode) => opcodes.filter((o) => o === opcode).length;

describe('the "forever" block → Japanese → the "forever" block', () => {
    test.each([
        ['with a command', 'loop do\n  @a += 1\nend', '1 == 1 の間繰り返す:\n    a += 1'],
        ['with nothing in it', 'loop do\nend', '1 == 1 の間繰り返す:\nを繰り返す'],
        [
            'in "forever"',
            'loop do\n  @a = 0\n  loop do\n    @a += 1\n  end\nend',
            '1 == 1 の間繰り返す:\n    a = 0\n    1 == 1 の間繰り返す:\n        a += 1',
        ],
        [
            'in "if", with a line after the "if"',
            'if @a == 1\n  loop do\n    @a += 1\n  end\nend\n@b = 1',
            'もし a == 1 ならば:\n    1 == 1 の間繰り返す:\n        a += 1\nb = 1',
        ],
        [
            'with another script after it',
            'loop do\n  @a += 1\nend\n\n@b = 1',
            '1 == 1 の間繰り返す:\n    a += 1\n\nb = 1',
        ],
        [
            'in a function',
            'def f\n  loop do\n    @a += 1\n  end\nend',
            '関数 f():\n    1 == 1 の間繰り返す:\n        a += 1',
        ],
        [
            'in a function that returns from it',
            'def f(x)\n  loop do\n    if @a > x\n      return @a\n    end\n    @a += 1\n  end\nend\n\n@b = f(3)',
            '関数 f(x):\n    1 == 1 の間繰り返す:\n        もし a > x ならば:\n            a を返す\n        a += 1\n\nb = f(3)',
        ],
        [
            'with comments',
            'loop do # いつまでも\n  # 1 を足す\n  @a += 1\nend',
            '1 == 1 の間繰り返す: # いつまでも\n    # 1 を足す\n    a += 1',
        ],
    ])('%s', async (_name, ruby, japanese) => {
        const blocks = await throughBlocks(ruby);
        expect(rubyToDncl(blocks.ruby)).toEqual({ dncl: japanese, errors: [] });
        const back = await throughBlocks(toRuby(japanese));
        expect(back.ruby).toBe(blocks.ruby);
        expect(back.opcodes.sort()).toEqual(blocks.opcodes.sort());
        expect(back.opcodes).toContain('control_forever');
    });
});

describe('a line after an endless loop at the same depth is not lost', () => {
    test.each([
        ['in "if"', 'もし a == 1 ならば:\n    1 == 1 の間繰り返す:\n        a += 1\n    b = 2'],
        ['in a function', '関数 f():\n    1 == 1 の間繰り返す:\n        a += 1\n    b = 2'],
        ['in an endless loop', '1 == 1 の間繰り返す:\n    1 == 1 の間繰り返す:\n        a += 1\n    b = 2'],
        [
            'in a counting loop, before the counter goes on',
            'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:\n    1 == 1 の間繰り返す:\n        a += i',
        ],
    ])('%s: the loop stays "repeat until"', async (_name, japanese) => {
        const { ruby, opcodes } = await throughBlocks(toRuby(japanese));
        expect(opcodes).toContain('control_repeat_until');
        expect(rubyToDncl(ruby)).toEqual({ dncl: japanese, errors: [] });
    });

    test('at the top level: the lines after it are another script', async () => {
        const { ruby, opcodes } = await throughBlocks(toRuby('1 == 1 の間繰り返す:\n    a += 1\nb = 2'));
        expect(count(opcodes, 'control_forever')).toBe(1);
        expect(rubyToDncl(ruby)).toEqual({ dncl: '1 == 1 の間繰り返す:\n    a += 1\n\nb = 2', errors: [] });
    });

    test('a comment after it in "if" is kept', async () => {
        const japanese = 'もし a == 1 ならば:\n    1 == 1 の間繰り返す:\n        a += 1\n    # おわり';
        const { ruby, opcodes } = await throughBlocks(toRuby(japanese));
        expect(opcodes).toContain('control_forever');
        expect(ruby).toContain('# おわり');
    });
});

describe('what the Japanese does not write is told, and nothing is dropped', () => {
    test.each([
        ['with_screen_refresh', 'loop.with_screen_refresh do\n  @a += 1\nend'],
        ['wait', 'loop do\n  @a += 1\n  wait\nend'],
        // As the "repeat" block
        ['with_screen_refresh', '3.times.with_screen_refresh do\n  @a += 1\nend'],
        ['wait', '3.times do\n  @a += 1\n  wait\nend'],
    ])('%s of %j', async (name, ruby) => {
        const blocks = await throughBlocks(ruby);
        expect(blocks.ruby.trim()).toBe(ruby);
        expect(rubyToDncl(blocks.ruby).errors.map((e) => e.name)).toContain(name);
    });

    // Issue #5019: the Japanese writes the loop itself, so the loop is not told as the reason.
    test.each([
        ['with_screen_refresh', 1, 'loop.with_screen_refresh do\n  @a += 1\nend'],
        ['with_screen_refresh', 1, '3.times.with_screen_refresh do\n  @a += 1\nend'],
        ['with_screen_refresh', 1, '@n.times.with_screen_refresh do\n  @a += 1\nend'],
        ['wait', 3, 'loop do\n  @a += 1\n  wait\nend'],
        ['wait', 3, '3.times do\n  @a += 1\n  wait\nend'],
    ])('only %s is told on line %i of %j', async (name, line, ruby) => {
        const told = [{ id: 'unsupportedCommand', line, name }];
        const errorsOf = (code) => rubyToDncl(code).errors.map((e) => ({ id: e.id, line: e.line, name: e.name }));
        // From the Ruby tab
        expect(errorsOf(ruby)).toEqual(told);
        // From the code tab
        expect(errorsOf((await throughBlocks(ruby)).ruby)).toEqual(told);
    });

    test('the line with with_screen_refresh is kept', () => {
        const ruby = 'loop.with_screen_refresh do\n  @a += 1\nend';
        expect(rubyToDncl(ruby).dncl).toBe(ruby);
    });

    test('a receiver that is not a loop is still told', () => {
        expect(rubyToDncl('foo.with_screen_refresh do\n  @a += 1\nend').errors.map((e) => e.name)).toEqual([
            'foo',
            'with_screen_refresh',
        ]);
    });
});

describe('the Ruby tab does not change', () => {
    test.each(['loop do\n  @a += 1\nend', 'while 1 == 1\n  @a += 1\nend', 'until 1 == 0\n  @a += 1\nend'])(
        '%j',
        async (ruby) => {
            expect((await throughBlocks(ruby)).ruby.trim()).toBe(ruby);
        },
    );
});

test('each Ruby line has its Japanese line', () => {
    const { ruby, sourceMap } = dnclToRuby(dedent`
        a = 0
        1 == 1 の間繰り返す:
            a = "x" + 1
    `);
    expect(ruby).toBe('@a = 0\nloop do\n  @a = "x" + 1\nend');
    expect(sourceMap.rubyErrorsToDncl([{ row: 2, column: 2, text: 'e' }])[0].row).toBe(2);
});
