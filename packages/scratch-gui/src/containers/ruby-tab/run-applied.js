// === Smalruby: This file is Smalruby-specific (the run of the Ruby tab ends the edit) ===

/**
 * Whether the editor shows the program whose blocks the run button (or 「1 行ずつ」) has just made
 * (Issue #4056). The run makes the blocks without the conversion of the tab switch, so the Ruby
 * stays "edited": leaving the tab made all the blocks again, and the scripts the run had started
 * stopped without a word. When the editor shows the program of the blocks, the edit is made into
 * blocks already, and the tab switch need not make them again.
 * @param {object} options - What the editor and the blocks show.
 * @param {?string} options.editorText - The text of the editor now.
 * @param {string} options.ruby - The Ruby made from the blocks after the run made them.
 * @param {boolean} options.dnclMode - Whether the editor is written in Japanese.
 * @param {?string} [options.runText] - The Japanese in the editor when the run started.
 * @param {function(string): string} options.toJapanese - Writes the Ruby in Japanese.
 * @returns {boolean} True when the edit of the editor is the blocks now.
 */
const isRunProgramShown = ({ editorText, ruby, dnclMode, runText, toJapanese }) => {
    if (typeof editorText !== 'string') return false;
    if (!dnclMode) return editorText === ruby;
    // The Japanese the run made into blocks, as the student wrote it: when the blocks make the
    // same Ruby, the editor is not written again and keeps the ways of writing that read the
    // same (such as `=` for `←` or 全角 digits), which the Japanese of the blocks writes in one way.
    if (typeof runText === 'string' && editorText === runText) return true;
    try {
        return editorText === toJapanese(ruby);
    } catch (_e) {
        return false;
    }
};

export { isRunProgramShown };
