// === Smalruby: This file is Smalruby-specific (keep non-ASCII argument names of a method, issue #2611) ===
/**
 * A method with an argument named in Japanese (`def あいさつ(名前)`) came back as `def あいさつ(_)`:
 * the generator replaced every non-ASCII character of an argument name with `_` (issue #2611).
 */
import dedent from 'dedent';
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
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
