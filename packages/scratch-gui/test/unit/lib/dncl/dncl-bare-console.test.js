// Issue #2378: in a work with the console extension, the Ruby tab writes `puts` / `gets` for the console.
import { rubyAfterRun, rubyInScriptOrder } from '../../../../src/lib/dncl/dncl-script-order';
import { dnclToRuby, rubyForLeavingDncl } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());

const loadConsole = (runtime) => {
    runtime._blockInfo = [{ id: 'smalrubyConsole' }];
};

describe('the console of the Japanese in the Ruby tab', () => {
    const dncl = '表示する(a, "は", b)\nx = 【外部からの入力】\nn = 【整数を入力】';
    let target, runtime;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
    });

    test('the Ruby shown when leaving the Japanese is puts / gets', () => {
        loadConsole(runtime);
        expect(rubyForLeavingDncl(dncl, '', target)).toBe(
            'puts(@a.to_s + "は" + @b.to_s)\n@x = gets\n@n = gets.to_i',
        );
    });

    test('it is console.puts / console.gets until the extension is loaded', () => {
        expect(rubyForLeavingDncl(dncl, '', target)).toBe(dnclToRuby(dncl).ruby);
        expect(dnclToRuby(dncl).ruby).toContain('console.puts(');
    });

    test('puts / gets come back to the Japanese', () => {
        loadConsole(runtime);
        const result = rubyToDncl(rubyForLeavingDncl(dncl, '', target), target);
        expect(result).toEqual({ dncl, errors: [] });
    });

    test('console.puts / console.gets are still read', () => {
        loadConsole(runtime);
        expect(rubyToDncl(dnclToRuby(dncl).ruby, target)).toEqual({ dncl, errors: [] });
    });

    test('without the extension puts is the say block, which the Japanese does not have', () => {
        expect(rubyToDncl('puts(@a)', target).errors).toHaveLength(1);
    });

    test('print and p are the say block with the extension too', () => {
        loadConsole(runtime);
        expect(rubyToDncl('print(@a)', target).errors).toHaveLength(1);
        expect(rubyToDncl('p(@a)', target).errors).toHaveLength(1);
    });

    test('gets in an expression is told as console.gets is', () => {
        loadConsole(runtime);
        // `console.gets` has an error for `console` and one for `gets`, on the same line.
        const lines = (code) => [...new Set(rubyToDncl(code, target).errors.map((e) => e.line))];
        expect(lines('puts("a" + gets)')).toEqual(lines('console.puts("a" + console.gets)'));
        expect(lines('puts("a" + gets)')).toEqual([1]);
    });

    test('the Ruby of a say block made before the extension was loaded does not become the console', async () => {
        const converter = makeConverter(target, runtime, { version: '2' });
        await rubyToBlocksToRuby(converter, target, 'puts("やあ")');
        const before = RubyGenerator.targetToCode(target, { version: '2' });
        expect(before).toBe('puts("やあ")\n');
        loadConsole(runtime);
        const ruby = rubyInScriptOrder(target, before, '2');
        expect(ruby).toBe('say("やあ", 1)\n');
        expect(rubyToDncl(ruby, target).errors).toHaveLength(1);
    });

    test('explicitConsole writes the Ruby the Japanese tab makes', async () => {
        loadConsole(runtime);
        const converter = makeConverter(target, runtime, { version: '2' });
        const code = dnclToRuby('表示する(1)\nx = 【外部からの入力】').ruby;
        await rubyToBlocksToRuby(converter, target, code);
        const options = { version: '2', keepScriptOrder: true };
        expect(RubyGenerator.targetToCode(target, { ...options, explicitConsole: true }).trim()).toBe(code);
        expect(RubyGenerator.targetToCode(target, options).trim()).toBe('puts(1)\n@x = gets');
    });

    describe('the text of the editor after a run', () => {
        const options = { version: '2', isJapanese: true };
        const convert = async (code) => {
            loadConsole(runtime);
            await rubyToBlocksToRuby(makeConverter(target, runtime, { version: '2' }), target, code);
        };

        test('stays when the Japanese tab runs the Ruby of the blocks (puts)', async () => {
            await convert('puts(1)\n@x = gets');
            const code = rubyInScriptOrder(target, RubyGenerator.targetToCode(target, { version: '2' }), '2');
            expect(code).toContain('puts(1)');
            expect(rubyAfterRun(target, code, options)).toBeNull();
        });

        test('stays when the Japanese tab runs the Ruby of the Japanese (console.puts)', async () => {
            await convert('puts(1)\n@x = gets');
            const code = RubyGenerator.targetToCode(target, {
                version: '2',
                keepScriptOrder: true,
                explicitConsole: true,
            });
            expect(code).toContain('console.puts(1)');
            expect(rubyAfterRun(target, code, options)).toBeNull();
        });

        test('is the Ruby of the blocks when they give another Ruby', async () => {
            await convert('puts(1)');
            expect(rubyAfterRun(target, 'console.puts( 1 )', options)).toBe('console.puts(1)\n');
            expect(rubyAfterRun(target, 'console.puts(1)\n', { version: '2', isJapanese: false })).toBe('puts(1)\n');
            expect(rubyAfterRun(target, 'puts(1)\n', { version: '2', isJapanese: false })).toBeNull();
        });
    });
});
