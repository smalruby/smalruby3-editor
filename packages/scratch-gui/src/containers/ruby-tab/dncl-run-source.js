// The Japanese program written again by a run (docs/dncl/README.md, 「実行回数とトレース」).
import { dnclToRuby } from '../../lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../lib/dncl/ruby-to-dncl';

/**
 * The Japanese the editor shows after a run made the blocks, and the map that puts its lines on the
 * Ruby that was run. The blocks write the program again (`a ← 1, b ← 2` is 2 lines) while they keep
 * the lines of the Ruby that was run, so the badges, the table, the light of the line that ran and
 * the runtime warnings need this map, not the one of the Japanese before the run (Issue #4551).
 * @param {object} options - The options.
 * @param {string} options.regenerated - The Ruby made again from the blocks.
 * @param {string} options.code - The Ruby that was run (the blocks were made from it).
 * @param {?object} options.target - The sprite of the program.
 * @returns {{japanese: string, sourceMap: ?object}} The Japanese to show, and its `DnclSourceMap`
 *     for `code` (null when the Japanese cannot be read back).
 */
const rewrittenJapaneseSource = ({ regenerated, code, target }) => {
    const japanese = rubyToDncl(regenerated, target).dncl;
    const shown = dnclToRuby(japanese).sourceMap;
    return { japanese, sourceMap: shown ? shown.forRuby(code) : null };
};

export { rewrittenJapaneseSource };
