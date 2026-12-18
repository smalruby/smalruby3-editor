// === Smalruby: This file is Smalruby-specific (ask to report a paste the Japanese tab cannot read) ===

// When a program pasted into the Japanese tab cannot be read (a shift of the
// spaces, a command the tab does not know), the student is asked whether the
// example may be reported to make Smalruby better (Issue #2379). The answer
// "yes" opens the bug report with the pasted text, the errors, the settings of
// the Japanese mode and the browser written in its description, so that the
// student only reads it and presses "send". Nothing is sent without that.

// The description of a bug report is up to 2000 characters (the API and the
// text area of the bug report).
const MAX_DESCRIPTION_LENGTH = 2000;

// The room left in the description for what the student writes before sending.
const ROOM_FOR_NOTE = 200;

// At most this many errors are written in the report.
const MAX_REPORTED_ERRORS = 5;

/**
 * The errors of the Japanese that are on the pasted lines.
 * @param {Array<object>} errors - The errors of `dnclToRuby` (`line` from 1).
 * @param {object} range - The pasted range (`startLineNumber`, `endLineNumber`).
 * @returns {Array<object>} The errors on the pasted lines.
 */
const errorsInPaste = (errors, range) => {
    if (!Array.isArray(errors) || !range) return [];
    return errors.filter(
        (err) => typeof err.line === 'number' && err.line >= range.startLineNumber && err.line <= range.endLineNumber,
    );
};

/**
 * Whether a range has no text.
 * @param {object} range - A range (`startLineNumber`, `startColumn`, `endLineNumber`, `endColumn`).
 * @returns {boolean} True when it is empty.
 */
const isEmptyRange = (range) =>
    range.startLineNumber === range.endLineNumber && range.startColumn === range.endColumn;

/**
 * The pasted range after lines were added above it: the setting of indices
 * from 1 is written at the top of the program right after the paste
 * (`offerDnclIndexSetting`), which moves the pasted lines down.
 * @param {?object} range - The pasted range (`onDidPaste`).
 * @param {number} lines - The lines added above it (0: none).
 * @returns {?object} The range where the pasted text is now.
 */
const shiftRangeLines = (range, lines) => {
    if (!range || !lines) return range;
    return {
        startLineNumber: range.startLineNumber + lines,
        startColumn: range.startColumn,
        endLineNumber: range.endLineNumber + lines,
        endColumn: range.endColumn,
    };
};

/**
 * Whether the editor is used in a class: a student joined to a classroom, or a
 * teacher logged in to the classroom. Then Smalruby does not ask (it must not
 * get in the way of the lesson); the link to report stays.
 * @param {?object} classroom - `state.scratchGui.classroom`.
 * @returns {boolean} True in a class.
 */
const isInClass = (classroom) =>
    !!classroom &&
    (!!classroom.teacherLoggedIn ||
        (classroom.role === 'student' && !!classroom.classroomId && !!classroom.sessionToken));

/**
 * How the paste is offered to be reported.
 * @param {object} options - Options.
 * @param {boolean} options.inClass - Whether the editor is used in a class.
 * @param {boolean} options.asked - Whether the student was asked already for this project.
 * @returns {string} `ask` (the band asks) or `link` (only the link to report).
 */
const pasteReportMode = ({ inClass, asked }) => (inClass || asked ? 'link' : 'ask');

/**
 * A short name of the browser and the OS (`Chrome 131 / Windows`).
 * @param {string} userAgent - `navigator.userAgent`.
 * @returns {string} The name, or the user agent itself when it is not known.
 */
const browserLabel = (userAgent) => {
    const ua = userAgent || '';
    const browsers = [
        ['Edge', /Edg(?:e|A|iOS)?\/(\d+)/],
        ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
        ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
        ['Safari', /Version\/(\d+)[.\d]* (?:Mobile\/\S+ )?Safari\//],
    ];
    const systems = [
        ['iPadOS / iOS', /iPad|iPhone|iPod/],
        ['Android', /Android/],
        ['ChromeOS', /CrOS/],
        ['Windows', /Windows/],
        ['macOS', /Mac OS X|Macintosh/],
        ['Linux', /Linux/],
    ];
    const browser = browsers.find(([, re]) => re.test(ua));
    const system = systems.find(([, re]) => re.test(ua));
    if (!browser && !system) return ua;
    const parts = [];
    if (browser) parts.push(`${browser[0]} ${ua.match(browser[1])[1]}`);
    if (system) parts.push(system[0]);
    return parts.join(' / ');
};

/**
 * The description of the bug report for a paste the Japanese tab cannot read.
 * The pasted text is cut so that the description leaves room for what the
 * student writes (`ROOM_FOR_NOTE`) within what the report takes.
 * @param {object} options - Options.
 * @param {object} options.labels - The words: `intro`, `pasted`, `errors`,
 *   `settings`, `browser`, `omitted` and `line` (a function of the line number).
 * @param {string} options.pastedText - The pasted text.
 * @param {Array<object>} options.errors - The errors (`line`, `text`).
 * @param {string} options.settings - The settings of the Japanese mode.
 * @param {string} options.browser - The browser.
 * @param {number} [options.maxLength] - The longest description (room for a note left).
 * @returns {string} The description.
 */
const pasteReportDescription = ({
    labels,
    pastedText,
    errors,
    settings,
    browser,
    maxLength = MAX_DESCRIPTION_LENGTH - ROOM_FOR_NOTE,
}) => {
    const errorLines = errors.slice(0, MAX_REPORTED_ERRORS).map((err) => `${labels.line(err.line)}: ${err.text}`);
    if (errors.length > MAX_REPORTED_ERRORS) errorLines.push(labels.omitted);
    const head = `${labels.intro}\n\n【${labels.pasted}】\n`;
    const tail = [
        '',
        `【${labels.errors}】`,
        ...errorLines,
        '',
        `【${labels.settings}】${settings}`,
        `【${labels.browser}】${browser}`,
    ].join('\n');
    const text = (pastedText || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    const room = maxLength - head.length - tail.length - 1;
    let pasted = text;
    if (text.length > room) {
        const marker = `\n${labels.omitted}`;
        pasted = text.slice(0, Math.max(0, room - marker.length)) + marker;
    }
    return `${head}${pasted}\n${tail}`.slice(0, maxLength);
};

export {
    MAX_DESCRIPTION_LENGTH,
    MAX_REPORTED_ERRORS,
    ROOM_FOR_NOTE,
    browserLabel,
    errorsInPaste,
    isEmptyRange,
    isInClass,
    pasteReportDescription,
    pasteReportMode,
    shiftRangeLines,
};
