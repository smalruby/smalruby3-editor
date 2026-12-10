// === Smalruby: This file is Smalruby-specific (the command list, language-independent) ===
//
// The parts of the command list beside the editor (#2730): the categories,
// the search and how a command goes into the text. Nothing here knows a
// language: a language gives its commands and its indent rule
// (`defineCommandLanguage`), so the Japanese tab and the Ruby tab share them.
// They work on the text and offsets only, so the editor (Monaco) applies the
// returned edit and selection.

/** The mark of a blank the student fills in. */
const BLANK = '□';

/**
 * The categories, in the order and colors of the block palette, so a teacher
 * can point to a command by its color too.
 */
const COMMAND_CATEGORIES = [
    { id: 'control', color: '#FFAB19' },
    { id: 'operators', color: '#59C059' },
    { id: 'variables', color: '#FF8C1A' },
    { id: 'lists', color: '#FF661A' },
    { id: 'functions', color: '#FF6680' },
    { id: 'console', color: '#5C6B73' },
    // The koshien extension, in the default color of an extension (the Japanese mode, #2716).
    { id: 'koshien', color: '#0FBD8C' },
];

/** A command that is a value (goes in an expression) or a statement (a line). */
const COMMAND_KINDS = ['value', 'statement'];

/**
 * Check and freeze a language of the command list.
 * @param {object} language - The language.
 * @param {string} language.id - Its id (`ja`, `ruby`).
 * @param {string} language.indentUnit - One level of indent.
 * @param {function(string): boolean} language.opensBlock - Whether a line opens a block, so the next line is one level deeper.
 * @param {Array<object>} language.commands - The commands: `{id, name, category, kind, text, reading}`,
 *     and `opcodes` (the blocks a command is) when a lesson narrows the list by its palette.
 * @param {Array<{id: string, color: string}>} [language.categories] - Its categories in order, when they
 *     are not COMMAND_CATEGORIES (the Ruby tab has the categories of the block palette).
 * @returns {object} The language.
 */
const defineCommandLanguage = (language) => {
    const categories = language.categories || COMMAND_CATEGORIES;
    const seen = new Set();
    for (const command of language.commands) {
        if (!categories.some((c) => c.id === command.category)) {
            throw new Error(`command-list: unknown category ${command.category} of ${command.id}`);
        }
        if (!COMMAND_KINDS.includes(command.kind)) {
            throw new Error(`command-list: unknown kind ${command.kind} of ${command.id}`);
        }
        if (seen.has(command.id)) throw new Error(`command-list: the id ${command.id} is used twice`);
        seen.add(command.id);
    }
    return Object.freeze({
        ...language,
        categories: Object.freeze(categories.map((c) => Object.freeze({ ...c }))),
        commands: Object.freeze(language.commands.map((c) => Object.freeze({ ...c }))),
    });
};

/**
 * The language with only the commands of some blocks, as a lesson narrows the
 * block palette to the blocks of a challenge (its `allowedBlocks`). A command
 * stays when one of its `opcodes` is allowed; a command without opcodes goes.
 * @param {object} language - The language.
 * @param {?Array<string>} allowedOpcodes - The opcodes allowed, or null when nothing is narrowed.
 * @returns {object} The language, the same one when nothing is narrowed.
 */
const narrowCommandLanguage = (language, allowedOpcodes) => {
    if (!allowedOpcodes) return language;
    const allowed = new Set(allowedOpcodes);
    return Object.freeze({
        ...language,
        narrowed: true,
        commands: Object.freeze(
            language.commands.filter((c) => (c.opcodes || []).some((opcode) => allowed.has(opcode))),
        ),
    });
};

/**
 * The form of a text the search compares: full-width letters and digits made
 * half-width, lowercase, and katakana made hiragana (so `ループ` finds `るーぷ`).
 * @param {string} text - The text.
 * @returns {string} The form.
 */
const normalizeForSearch = (text) =>
    text
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
        .trim();

/**
 * The commands that match a query, grouped by category in the order of the
 * categories. A command matches when every word of the query is in its name,
 * its written form or its reading. The category name is not searched, so a
 * query does not bring a whole category. An empty list means no command matches.
 * @param {object} language - The language.
 * @param {string} query - What the student typed.
 * @returns {Array<{category: object, commands: Array<object>}>} The groups that have a command.
 */
const filterCommands = (language, query) => {
    const words = normalizeForSearch(query || '')
        .split(/\s+/)
        .filter(Boolean);
    const matches = (command) => {
        const haystack = normalizeForSearch(`${command.name}\n${command.text}\n${command.reading}`);
        return words.every((word) => haystack.includes(word));
    };
    return (language.categories || COMMAND_CATEGORIES)
        .map((category) => ({
            category,
            commands: language.commands.filter((c) => c.category === category.id && matches(c)),
        }))
        .filter((group) => group.commands.length > 0);
};

/**
 * The start of the line that has the offset.
 * @param {string} text - The text.
 * @param {number} offset - The offset.
 * @returns {number} The start.
 */
const lineStartOf = (text, offset) => (offset <= 0 ? 0 : text.lastIndexOf('\n', offset - 1) + 1);

/**
 * The end of the line that has the offset, before its line end (`\n` or `\r\n`).
 * @param {string} text - The text.
 * @param {number} offset - The offset.
 * @returns {number} The end.
 */
const lineEndOf = (text, offset) => {
    const newline = text.indexOf('\n', offset);
    if (newline < 0) return text.length;
    return text[newline - 1] === '\r' ? newline - 1 : newline;
};

/**
 * The indent at the start of a text (spaces, tabs and the full-width space,
 * which the Japanese mode reads as an indent too).
 * @param {string} text - The text.
 * @returns {string} The indent.
 */
const leadingIndent = (text) => text.match(/^[ \t\u3000]*/)[0];

/**
 * The blank at or after an offset, going round to the first one, for Tab.
 * @param {string} text - The text.
 * @param {number} offset - Where to start.
 * @returns {?{start: number, end: number}} The blank, or null when there is none.
 */
const findNextBlank = (text, offset) => {
    let start = text.indexOf(BLANK, offset);
    if (start < 0) start = text.indexOf(BLANK);
    return start < 0 ? null : { start, end: start + BLANK.length };
};

/**
 * How a command goes into the text.
 *
 * - A value goes at the cursor, in place of the selection (a selected blank).
 * - A statement goes at the cursor when only spaces are before it on the line
 *   (and the rest of the line goes to its own line); in the indent of a line,
 *   it goes at the indent of the line. With text before it, it
 *   goes on a new line after the line, at its indent, one level deeper when the
 *   line opens a block. So a statement never breaks a line in two.
 *
 * The lines of the command after the first get the indent where it goes.
 * @param {{text: string, selectionStart: number, selectionEnd: number}} state - The text and selection.
 * @param {object} command - The command.
 * @param {object} language - The language.
 * @returns {{edit: {start: number, end: number, text: string}, text: string,
 *     selection: {start: number, end: number}}} The edit, the text after it, and
 *     what to select: the first blank it put, or the cursor after the command.
 */
const insertCommand = ({ text, selectionStart, selectionEnd }, command, language) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const commandLines = command.text.split('\n');
    const withIndent = (indent, first) => commandLines.map((line, i) => (i === 0 ? first : indent) + line).join(eol);

    let edit;
    let commandStart;
    let commandText;
    if (command.kind === 'value') {
        commandText = withIndent('', '');
        edit = { start: selectionStart, end: selectionEnd, text: commandText };
        commandStart = selectionStart;
    } else {
        const lineStart = lineStartOf(text, selectionStart);
        const before = text.slice(lineStart, selectionStart);
        if (before.trim() === '') {
            const lineEnd = lineEndOf(text, selectionEnd);
            const rest = text.slice(selectionEnd, lineEnd);
            // The cursor in the indent of a line (a click at its left) puts the
            // command at the indent of the line, not in the middle of it, so the
            // command and the rest of the line keep a right indent.
            const restIndent = leadingIndent(rest);
            const indent = before + restIndent;
            commandText = withIndent(indent, restIndent);
            edit = {
                start: selectionStart,
                end: selectionEnd + restIndent.length,
                text: rest.trim() === '' ? commandText : commandText + eol + indent,
            };
            commandStart = selectionStart;
        } else {
            const lineEnd = lineEndOf(text, selectionEnd);
            const line = text.slice(lineStartOf(text, selectionEnd), lineEnd);
            let indent = leadingIndent(line);
            if (language.opensBlock(line)) indent += language.indentUnit;
            commandText = withIndent(indent, indent);
            edit = { start: lineEnd, end: lineEnd, text: eol + commandText };
            commandStart = lineEnd + eol.length;
        }
    }

    const newText = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    const blank = commandText.indexOf(BLANK);
    const selection =
        blank < 0
            ? { start: commandStart + commandText.length, end: commandStart + commandText.length }
            : { start: commandStart + blank, end: commandStart + blank + BLANK.length };
    return { edit, text: newText, selection };
};

export {
    BLANK,
    COMMAND_CATEGORIES,
    COMMAND_KINDS,
    defineCommandLanguage,
    filterCommands,
    findNextBlank,
    insertCommand,
    narrowCommandLanguage,
    normalizeForSearch,
};
