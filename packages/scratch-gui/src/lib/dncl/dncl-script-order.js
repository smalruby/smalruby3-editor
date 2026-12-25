// === Smalruby: This file is Smalruby-specific (the order of the scripts in the Japanese tab) ===
import RubyGenerator from '../ruby-generator';
import { isSmalrubyConsoleLoaded } from '../smalruby-console-loaded.js';

/**
 * The Ruby the Japanese tab shows for the blocks of a target (issue #2550).
 *
 * The Ruby of the Ruby tab puts the function definitions first, since Ruby calls a method only
 * after it is defined. The Japanese tab keeps the scripts in the order they were written, so a
 * function defined after the main program stays after it after a trip through the code tab.
 *
 * Only Ruby generated from the blocks of the target is put back in that order: other Ruby (text
 * the editor holds that the blocks do not have yet) is returned as it is.
 * @param {object} target - The target the Ruby was generated from (null when there is none).
 * @param {string} code - The Ruby of the Ruby tab.
 * @param {string|number} version - The Ruby version the code was generated for.
 * @param {?string} [blocksRuby] - The Ruby the blocks of the target give, when the caller has just
 *     generated it: it is not generated again (issue #1731, D59).
 * @returns {string} The Ruby to turn into Japanese.
 */
const rubyInScriptOrder = (target, code, version, blocksRuby = null) => {
    if (!target || !target.blocks) return code;
    const generated = typeof blocksRuby === 'string' ? blocksRuby : RubyGenerator.targetToCode(target, { version });
    // The console extension may have been loaded after the Ruby was generated: its `puts` is the say
    // block, and would be read as the console now (issue #2378).
    const isFromBlocks =
        generated === code ||
        (isSmalrubyConsoleLoaded(target.runtime) &&
            RubyGenerator.targetToCode(target, { version, consoleLoaded: false }) === code);
    if (!isFromBlocks) return code;
    return RubyGenerator.targetToCode(target, { version, keepScriptOrder: true });
};

/**
 * The Ruby to show in the editor after a run, which made the blocks from `code` and may have changed
 * them (a module brought in from another sprite). Null when the editor shows it already: setting the
 * text again would lose the undo history and the place of the cursor.
 *
 * The Ruby run in the Japanese tab has two forms in a work with the console extension (issue #2378):
 * `puts` when it was generated from the blocks (`rubyInScriptOrder`), and `console.puts` when it was
 * made from the Japanese the user wrote (`dnclToRuby`).
 * @param {object} target - The target that was run.
 * @param {string} code - The Ruby that was run.
 * @param {object} options - The options.
 * @param {string|number} options.version - The Ruby version.
 * @param {boolean} options.isJapanese - Whether the editor shows Japanese.
 * @returns {?string} The Ruby, or null.
 */
const rubyAfterRun = (target, code, { version, isJapanese }) => {
    const generate = (explicitConsole) =>
        RubyGenerator.targetToCode(target, { version, keepScriptOrder: isJapanese, explicitConsole });
    const ruby = generate(isJapanese);
    if (ruby === code) return null;
    if (isJapanese && isSmalrubyConsoleLoaded(target.runtime) && generate(false) === code) return null;
    return ruby;
};

export { rubyAfterRun, rubyInScriptOrder };
