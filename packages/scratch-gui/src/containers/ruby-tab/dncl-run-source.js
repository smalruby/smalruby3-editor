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

/**
 * The map that puts the lines of the Japanese of the editor on the Ruby that is run. In a work with
 * the console extension, the Ruby generated from the blocks writes the console as `puts` / `gets`,
 * while the map of the editor is of `console.puts` / `console.gets` (issue #2378): the map is then
 * made again for the Ruby that is run, or the badges, the table and the warnings lose their lines.
 * @param {object} options - The options.
 * @param {string} options.japanese - The Japanese of the editor.
 * @param {?object} options.sourceMap - The `DnclSourceMap` of the editor.
 * @param {string} options.code - The Ruby that is run.
 * @returns {?object} The `DnclSourceMap` for `code`, or the one of the editor when there is none.
 */
const sourceMapOfRun = ({ japanese, sourceMap, code }) => {
    if (!sourceMap || sourceMap.isOfRuby(code)) return sourceMap;
    const bare = dnclToRuby(japanese, { bareConsole: true }).sourceMap;
    return bare && bare.isOfRuby(code) ? bare : sourceMap;
};

export { rewrittenJapaneseSource, sourceMapOfRun };
