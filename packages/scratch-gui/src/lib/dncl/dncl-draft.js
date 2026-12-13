// === Smalruby: This file is Smalruby-specific (keeping the Japanese text with errors while the tab is made anew) ===

// The Japanese text that makes no Ruby is only in the editor and the state of the Ruby tab. When
// the window changes between the PC and the phone layouts, the tab is made anew and that state is
// lost, while the blocks still hold the Ruby from before the text (issue #2774). The text is kept
// here, out of the tab, so that the tab made anew shows it again.
let draft = null;

/**
 * Keep the Japanese text with errors of the editing target.
 * @param {object} params - The parameters.
 * @param {?string} params.targetId - The id of the editing target.
 * @param {string} params.ruby - The Ruby of the target (the blocks) when the text was written.
 * @param {string} params.text - The Japanese text in the editor.
 */
const keepJapaneseDraft = ({ targetId, ruby, text }) => {
    draft = { targetId, ruby, text };
};

/** Forget the kept text: the text makes Ruby again, or it was given up. */
const dropJapaneseDraft = () => {
    draft = null;
};

/**
 * The kept text for the target, when the target and its Ruby are still the same.
 * @param {object} params - The parameters.
 * @param {?string} params.targetId - The id of the editing target.
 * @param {string} params.ruby - The Ruby of the target now.
 * @returns {?string} The kept text, or null.
 */
const japaneseDraftFor = ({ targetId, ruby }) => {
    if (!draft || draft.targetId !== targetId || draft.ruby !== ruby) return null;
    return draft.text;
};

export { dropJapaneseDraft, japaneseDraftFor, keepJapaneseDraft };
