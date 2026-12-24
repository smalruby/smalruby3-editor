// === Smalruby: This file is Smalruby-specific (DNCL to Ruby transpiler) ===
import { jaToRuby } from '@smalruby/ja-notation';
import { isSmalrubyConsoleLoaded } from '../smalruby-console-loaded.js';
import { misplacedNils } from './dncl-nil-placement';
import { DnclSourceMap } from './dncl-source-map';
import { findBlanks } from './dncl-validator';
import { jaNotationErrors } from './ja-notation-errors';
import { SMALRUBY_JA_NOTATION, SMALRUBY_JA_NOTATION_BARE_CONSOLE } from './ja-notation-table';
import { wrapConnectGame } from './koshien-connect-game';

/**
 * Transpile the Japanese of the Japanese mode (the standard form, the
 * DNCL-like form or both mixed) to Ruby.
 *
 * The Japanese is read into a syntax tree and written as Ruby by ja-notation
 * (packages/ja-notation/, with the Smalruby table of ./ja-notation-table.js),
 * which also gives the Japanese line of each Ruby line. The errors are said
 * in the words of the Japanese mode (./ja-notation-errors.js). A program that
 * cannot be read makes no Ruby, so a missing or extra closing line is told
 * here, on its Japanese line, and never as a missing `end` of the converter.
 * @param {string} source - The Japanese source code.
 * @param {object} [options] - The options.
 * @param {boolean} [options.bareConsole] - Write the console as `puts` / `gets`, as the Ruby tab shows
 *   it in a work with the console extension (issue #2378). By default it is `console.puts` /
 *   `console.gets`, which make the console blocks even before the extension is loaded.
 * @returns {object} An object with `ruby` (the Ruby code, or `null` on
 *   errors), `errors` (`{line, column, message}`, and `id` / `name` for the
 *   errors the UI translates, on Japanese lines) and `sourceMap` (a
 *   `DnclSourceMap` between `source` and `ruby`, or `null` on errors).
 */
const dnclToRuby = (source, { bareConsole = false } = {}) => {
    // A blank `□` left from the list of commands is told before anything
    // else, at the `□` (issue #2776): the line around it is not finished, so
    // the other errors of the line would only mislead.
    const blanks = findBlanks(source);
    if (blanks.length > 0) return { ruby: null, errors: blanks, sourceMap: null };
    let result;
    try {
        result = jaToRuby(source, bareConsole ? SMALRUBY_JA_NOTATION_BARE_CONSOLE : SMALRUBY_JA_NOTATION);
    } catch (e) {
        // ja-notation walks its syntax trees with a stack of its own, so a deep
        // program is read; one too large to hold (a RangeError of the memory of
        // JavaScript) must still not stop the editor.
        if (!(e instanceof RangeError)) throw e;
        return {
            ruby: null,
            errors: [{ line: 1, column: 1, message: 'プログラムが長すぎて読めません' }],
            sourceMap: null,
        };
    }
    if (result.ruby === null) {
        return { ruby: null, errors: jaNotationErrors(source, result.errors), sourceMap: null };
    }
    // `不定` written where the blocks cannot have it (`x = 不定`) is told at the `不定` (issue #3371).
    const nils = misplacedNils(result.program);
    if (nils.length > 0) return { ruby: null, errors: nils, sourceMap: null };
    // A koshien program starts at the connect HAT (`ゲームに接続する`, issue #2728).
    const { ruby, jaLines, errors } = wrapConnectGame(result.program, result.ruby, result.jaLines) || result;
    if (ruby === null) return { ruby: null, errors, sourceMap: null };
    return {
        ruby,
        errors: [],
        sourceMap: new DnclSourceMap(jaLines, source.split('\n').length, { ja: source, ruby }),
    };
};

/**
 * The Ruby to show when leaving the Japanese mode. DNCL that cannot become
 * Ruby (the post-test loop of issue #1626 shown from blocks, `@` / `$`)
 * makes no Ruby, so the last Ruby made from the editor (or from the blocks)
 * is kept: the switch to the Ruby mode, where such code can be written, must
 * not fail.
 * @param {string} dncl - The DNCL in the editor.
 * @param {?string} lastRuby - The last Ruby of the editor.
 * @param {?object} [target] - The target of the editor: its work tells how the console is written.
 * @returns {string} The Ruby to show.
 */
const rubyForLeavingDncl = (dncl, lastRuby, target = null) => {
    const { ruby } = dnclToRuby(dncl, { bareConsole: isSmalrubyConsoleLoaded(target && target.runtime) });
    return ruby === null ? lastRuby || '' : ruby;
};

export { dnclToRuby, rubyForLeavingDncl };
