// Issue #2550: a round trip through the blocks keeps the order the program was written in
// (a function defined after the main program stays after it).
import dedent from 'dedent';
import { rubyInScriptOrder } from '../../../../src/lib/dncl/dncl-script-order';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import rubyCodeReducer, { updateRubyCodeTarget } from '../../../../src/reducers/ruby-code';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());

describe('DNCL → blocks → DNCL keeps the order of the scripts', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    const dncl = dedent`
        表示する(合計(3))
        Data = [1, 2]
        Data に 3 を追加する
        関数 合計(n):
            s = 0
            i を 1 から n まで 1 ずつ増やしながら繰り返す:
                s = s + i
            s を返す
    `;

    // The Ruby of the Ruby tab, as the code tab gives it back (the reducer generates it).
    const rubyTabRuby = async (src = dncl) => {
        await rubyToBlocksToRuby(converter, target, dnclToRuby(src).ruby);
        return RubyGenerator.targetToCode(target, { version: '2' });
    };

    // The generated text ends with a new line, as all the text the blocks give back does.
    test('a function defined after the main program stays after it', async () => {
        const ruby = rubyInScriptOrder(target, await rubyTabRuby(), '2');
        expect(rubyToDncl(ruby).dncl).toBe(`${dncl}\n`);
    });

    test('the Ruby tab still puts the definitions first', async () => {
        expect(await rubyTabRuby()).toMatch(/^def 合計\(n\)[^]*end\n\nconsole\.puts\(合計\(3\)\)/);
    });

    test('Ruby that the blocks do not have is kept as it is', async () => {
        await rubyTabRuby();
        expect(rubyInScriptOrder(target, 'console.puts(1)\n', '2')).toBe('console.puts(1)\n');
        expect(rubyInScriptOrder(null, 'console.puts(1)\n', '2')).toBe('console.puts(1)\n');
    });

    // Nothing can be put below the "forever" block, so the lines after it are another script.
    test('the lines after an endless loop stay after it, with no blank line (#4982)', async () => {
        const endless = dedent`
            a = 0
            1 == 1 の間繰り返す:
                a = a + 1
            b = 2
            1 == 1 の間繰り返す:
                b = b + 1
            関数 二倍(n):
                n * 2 を返す
            表示する(二倍(3))
        `;
        const ruby = rubyInScriptOrder(target, await rubyTabRuby(endless), '2');
        expect(rubyToDncl(ruby).dncl).toBe(`${endless}\n`);
        const opcodes = Object.values(target.blocks._blocks).map((block) => block.opcode);
        expect(opcodes.filter((opcode) => opcode === 'control_forever')).toHaveLength(2);
    });

    test('a function defined first stays first', async () => {
        const first = dedent`
            関数 二倍(n):
                n * 2 を返す
            表示する(二倍(3))
        `;
        const ruby = rubyInScriptOrder(target, await rubyTabRuby(first), '2');
        expect(rubyToDncl(ruby).dncl).toBe(`${first}\n`);
    });
});

// Issue #1731 (D59): coming back from the code tab to the Japanese tab generated the Ruby of the
// blocks 4 times (the reducer, the Ruby given to the Japanese tab, and twice in rubyInScriptOrder).
describe('the number of times the Ruby is generated from the blocks', () => {
    let target, runtime, converter;

    beforeEach(async () => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
        await rubyToBlocksToRuby(
            converter,
            target,
            dnclToRuby(dedent`
                x = 合計(3)
                関数 合計(n):
                    n * 2 を返す
            `).ruby,
        );
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('rubyInScriptOrder generates the Ruby once when the Ruby of the blocks is given', () => {
        const ruby = RubyGenerator.targetToCode(target, { version: '2' });
        const expected = rubyInScriptOrder(target, ruby, '2');
        const spy = jest.spyOn(RubyGenerator, 'targetToCode');
        expect(rubyInScriptOrder(target, ruby, '2', ruby)).toBe(expected);
        expect(spy).toHaveBeenCalledTimes(1);
    });

    test('rubyInScriptOrder keeps other Ruby without generating when the Ruby of the blocks is given', () => {
        const ruby = RubyGenerator.targetToCode(target, { version: '2' });
        const spy = jest.spyOn(RubyGenerator, 'targetToCode');
        expect(rubyInScriptOrder(target, 'console.puts(1)\n', '2', ruby)).toBe('console.puts(1)\n');
        expect(spy).not.toHaveBeenCalled();
    });

    test('the way back from the code tab generates the Ruby twice', () => {
        const spy = jest.spyOn(RubyGenerator, 'targetToCode');
        // ruby-tab.jsx: generate the Ruby once, give it to the reducer and to the Japanese tab.
        const ruby = RubyGenerator.targetToCode(target, { version: '2' });
        const state = rubyCodeReducer(undefined, updateRubyCodeTarget(target, '2', ruby));
        const ordered = rubyInScriptOrder(state.target, ruby, '2', ruby);
        expect(spy).toHaveBeenCalledTimes(2);
        expect(state.code).toBe(ruby);
        expect(rubyToDncl(ordered).dncl).toMatch(/^x = 合計\(3\)\n関数 合計\(n\):/);
    });
});
