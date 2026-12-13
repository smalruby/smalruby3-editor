// === Smalruby: This file is Smalruby-specific (keep non-ASCII argument names of a method, issue #2611) ===
/**
 * A method with an argument named in Japanese (`def あいさつ(名前)`) came back as `def あいさつ(_)`:
 * the generator replaced every non-ASCII character of an argument name with `_` (issue #2611).
 */
import dedent from 'dedent';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
    rubyToBlocksToRuby,
} from '../../helpers/ruby-roundtrip-helper';

describe('Ruby Roundtrip: Japanese argument names of a method (issue #2611)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime);
    });

    test('an argument named in Japanese', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
                def self.あいさつ(名前)
                  say("やあ " + 名前)
                end

                self.when(:flag_clicked) do
                  あいさつ("たろう")
                end
            `,
        );
    });

    test('two arguments with Japanese and ASCII names', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
                def self.たす(数1, b_value)
                  say(数1 + b_value)
                end

                self.when(:flag_clicked) do
                  たす(1, 2)
                end
            `,
        );
    });
});

// The Japanese tab may name a parameter in capitals (`関数 goukei(Data):`), as the common test
// notation names arrays. Ruby writes it `_Data` (ja-notation), and the converter and the generator
// keep a name that starts with `_` and a capital as it is, so it comes back as `Data` (issue #2663).
describe('Ruby Roundtrip: an argument that starts with _ and a capital (issue #2663)', () => {
    let target, runtime, converter;

    beforeAll(() => loadPrism());

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime);
    });

    test('keeps the case of the argument', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
                def self.goukei(_Data, n)
                  say(_Data + n)
                end

                self.when(:flag_clicked) do
                  goukei(1, 2)
                end
            `,
        );
    });

    test('an argument in capitals comes back from the Japanese tab through the blocks', async () => {
        const ja = ['関数 goukei(Data, n):', '｜ s = Data + n', '⎿ s を返す', 'X = goukei(1, 2)'].join('\n');
        const { ruby, errors } = dnclToRuby(ja);
        expect(errors || []).toEqual([]);
        expect(ruby).toContain('def goukei(_Data, n)');
        // The Japanese tab writes Ruby version 2 (`def goukei`, not `def self.goukei`).
        const v2 = makeConverter(target, runtime, { version: 2 });
        const back = rubyToDncl(await rubyToBlocksToRuby(v2, target, ruby));
        expect(back.errors).toEqual([]);
        // The blocks put a blank line between the scripts.
        expect(back.dncl).toBe(
            ['関数 goukei(Data, n):', '    s = Data + n', '    s を返す', '', 'X = goukei(1, 2)'].join('\n'),
        );
    });
});
