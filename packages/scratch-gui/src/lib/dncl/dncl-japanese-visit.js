/**
 * A visit of the Japanese tab: whether the student made a program there
 * (docs/design-system/textbook-layout.md の「何もせずに戻ったら日本語モードを抜ける」).
 *
 * A student who came to the Japanese tab by following the textbook, and goes back to the
 * Ruby tab or the Code tab without making anything, gets the usual mode back. "Without making
 * anything" is: the text of the opening was never rewritten and nothing was run.
 */

/**
 * Start a visit when the Japanese tab is opened from another tab.
 * @param {object} options - The visit.
 * @param {string} options.text - The Japanese the tab opened with.
 * @param {boolean} [options.keepJapanese] - The Japanese mode stays whatever the student does
 *   (a lesson that writes in Japanese, a project made in Japanese).
 * @param {boolean} [options.keptRun] - The run counts and the trace table of a run of a visit
 *   before are shown again: the student goes on with that run, so the visit is touched from the
 *   start (leaving the Japanese mode would take them away, issue #4802).
 * @returns {{text: string, touched: boolean, keepJapanese: boolean}} The visit.
 */
const startJapaneseVisit = ({ text, keepJapanese = false, keptRun = false }) => ({
    text: typeof text === 'string' ? text : '',
    touched: Boolean(keptRun),
    keepJapanese: Boolean(keepJapanese),
});

/**
 * The text of the Japanese tab changed. Once rewritten the visit stays touched, also when the
 * text is put back as it was.
 * @param {?object} visit - The visit, or null when there is none.
 * @param {string} text - The text now.
 * @returns {?object} The visit.
 */
const noteJapaneseEdit = (visit, text) => {
    if (!visit || visit.touched || text === visit.text) return visit;
    return { ...visit, touched: true };
};

/**
 * Something was run while the Japanese tab was open.
 * @param {?object} visit - The visit, or null when there is none.
 * @returns {?object} The visit.
 */
const noteJapaneseRun = (visit) => (visit && !visit.touched ? { ...visit, touched: true } : visit);

/**
 * The student left the Japanese mode (the "use all blocks" of the band, the Ruby tab): a project made
 * in Japanese no longer keeps it, and the visits from now on follow the usual rule
 * (docs/design-system/textbook-layout.md). A lesson that writes in Japanese still keeps it.
 * @param {?object} visit - The visit, or null when there is none.
 * @param {object} [options] - The options.
 * @param {boolean} [options.lesson] - A lesson that writes in Japanese is open.
 * @returns {?object} The visit.
 */
const noteJapaneseModeLeft = (visit, { lesson = false } = {}) =>
    visit && visit.keepJapanese && !lesson ? { ...visit, keepJapanese: false } : visit;

/**
 * A project was opened during the visit (a file, a new project, the project of a lesson): the
 * exception of a project made in Japanese follows the project now open, not the one before
 * (docs/design-system/textbook-layout.md, issue #4521). A lesson that writes in Japanese still keeps it.
 * @param {?object} visit - The visit, or null when there is none.
 * @param {object} options - The project.
 * @param {boolean} options.madeInJapanese - The project opened was made in the Japanese mode.
 * @param {boolean} [options.lesson] - A lesson that writes in Japanese is open.
 * @returns {?object} The visit.
 */
const noteJapaneseProjectOpened = (visit, { madeInJapanese, lesson = false }) => {
    if (!visit) return visit;
    const keepJapanese = Boolean(madeInJapanese || lesson);
    return visit.keepJapanese === keepJapanese ? visit : { ...visit, keepJapanese };
};

/**
 * Whether leaving the Japanese tab gives the usual mode back. With no visit (the page opened in
 * the Japanese tab) the Japanese mode stays.
 * @param {?object} visit - The visit, or null when there is none.
 * @returns {boolean} True to leave the Japanese mode.
 */
const leavesJapaneseMode = (visit) => Boolean(visit && !visit.touched && !visit.keepJapanese);

export {
    leavesJapaneseMode,
    noteJapaneseEdit,
    noteJapaneseModeLeft,
    noteJapaneseProjectOpened,
    noteJapaneseRun,
    startJapaneseVisit,
};
