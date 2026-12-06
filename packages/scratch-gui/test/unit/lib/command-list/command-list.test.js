import {
    COMMAND_CATEGORIES,
    BLANK,
    defineCommandLanguage,
    filterCommands,
    findNextBlank,
    insertCommand,
    normalizeForSearch,
} from '../../../../src/lib/command-list/command-list';

// A small language for the tests, so the core does not depend on the Japanese
// table: Ruby-like blocks that open with `do` and indent by 2.
const TINY = defineCommandLanguage({
    id: 'tiny',
    indentUnit: '  ',
    opensBlock: (line) => /\bdo\s*$/.test(line),
    commands: [
        {
            id: 'times',
            name: '回数繰り返す',
            category: 'control',
            kind: 'statement',
            text: '10.times do\n  □\nend',
            reading: 'くりかえす ループ',
        },
        { id: 'add', name: '足す', category: 'operators', kind: 'value', text: '□ + □', reading: 'たす たしざん' },
        {
            id: 'puts',
            name: '表示する',
            category: 'console',
            kind: 'statement',
            text: 'puts(□)',
            reading: 'ひょうじ',
        },
        { id: 'one', name: '一', category: 'operators', kind: 'value', text: '1', reading: 'いち' },
    ],
});

/**
 * Apply an insertion to the text, as the editor would.
 * @param {string} text - The text.
 * @param {number} start - The selection start.
 * @param {number} end - The selection end.
 * @param {string} id - The command id.
 * @returns {object} The result of insertCommand.
 */
const insert = (text, start, end, id) =>
    insertCommand(
        { text, selectionStart: start, selectionEnd: end },
        TINY.commands.find((c) => c.id === id),
        TINY,
    );

describe('command-list: categories', () => {
    test('has the colors of the block palette', () => {
        expect(COMMAND_CATEGORIES.map((c) => [c.id, c.color])).toEqual([
            ['control', '#FFAB19'],
            ['operators', '#59C059'],
            ['variables', '#FF8C1A'],
            ['lists', '#FF661A'],
            ['functions', '#FF6680'],
            ['console', '#5C6B73'],
            ['koshien', '#0FBD8C'],
        ]);
    });

    test('the blank mark is □', () => {
        expect(BLANK).toBe('□');
    });
});

describe('command-list: defineCommandLanguage', () => {
    test('rejects an unknown category', () => {
        expect(() =>
            defineCommandLanguage({
                id: 'x',
                indentUnit: '  ',
                opensBlock: () => false,
                commands: [{ id: 'a', name: 'a', category: 'looks', kind: 'value', text: 'a', reading: '' }],
            }),
        ).toThrow(/category/);
    });

    test('rejects an unknown kind and a duplicated id', () => {
        const base = { id: 'x', indentUnit: '  ', opensBlock: () => false };
        expect(() =>
            defineCommandLanguage({
                ...base,
                commands: [{ id: 'a', name: 'a', category: 'control', kind: 'expr', text: 'a', reading: '' }],
            }),
        ).toThrow(/kind/);
        const cmd = { id: 'a', name: 'a', category: 'control', kind: 'value', text: 'a', reading: '' };
        expect(() => defineCommandLanguage({ ...base, commands: [cmd, cmd] })).toThrow(/a/);
    });
});

describe('command-list: filterCommands', () => {
    test('groups every command by category, in the order of the categories, with no query', () => {
        const groups = filterCommands(TINY, '');
        expect(groups.map((g) => g.category.id)).toEqual(['control', 'operators', 'console']);
        expect(groups[1].commands.map((c) => c.id)).toEqual(['add', 'one']);
    });

    test('finds by the name, the written form and the reading', () => {
        expect(filterCommands(TINY, '表示').flatMap((g) => g.commands.map((c) => c.id))).toEqual(['puts']);
        expect(filterCommands(TINY, 'times').flatMap((g) => g.commands.map((c) => c.id))).toEqual(['times']);
        expect(filterCommands(TINY, 'くりかえ').flatMap((g) => g.commands.map((c) => c.id))).toEqual(['times']);
    });

    test('reads katakana as hiragana and full-width as half-width', () => {
        expect(filterCommands(TINY, 'クリカエス').flatMap((g) => g.commands.map((c) => c.id))).toEqual(['times']);
        expect(filterCommands(TINY, 'るーぷ').flatMap((g) => g.commands.map((c) => c.id))).toEqual(['times']);
        expect(filterCommands(TINY, 'ＴＩＭＥＳ').flatMap((g) => g.commands.map((c) => c.id))).toEqual(['times']);
    });

    test('needs every word of the query', () => {
        expect(filterCommands(TINY, 'たす 足す').flatMap((g) => g.commands.map((c) => c.id))).toEqual(['add']);
        expect(filterCommands(TINY, 'たす ひょうじ')).toEqual([]);
    });

    test('does not find by the category name', () => {
        expect(filterCommands(TINY, '制御')).toEqual([]);
        expect(filterCommands(TINY, '演算')).toEqual([]);
    });

    test('returns an empty list when no command matches', () => {
        expect(filterCommands(TINY, 'ありえない')).toEqual([]);
    });

    test('normalizeForSearch folds the forms', () => {
        expect(normalizeForSearch(' ＡＢｃ カタカナ ')).toBe('abc かたかな');
    });
});

describe('command-list: insertCommand (a value)', () => {
    test('goes at the cursor and selects the first blank', () => {
        const r = insert('x = ', 4, 4, 'add');
        expect(r.text).toBe('x = □ + □');
        expect(r.edit).toEqual({ start: 4, end: 4, text: '□ + □' });
        expect(r.selection).toEqual({ start: 4, end: 5 });
    });

    test('replaces the selected blank', () => {
        const r = insert('puts(□)', 5, 6, 'add');
        expect(r.text).toBe('puts(□ + □)');
        expect(r.selection).toEqual({ start: 5, end: 6 });
    });

    test('puts the cursor after it when it has no blank', () => {
        const r = insert('x = ', 4, 4, 'one');
        expect(r.text).toBe('x = 1');
        expect(r.selection).toEqual({ start: 5, end: 5 });
    });
});

describe('command-list: insertCommand (a statement)', () => {
    test('goes at the cursor when only spaces are before it, indenting the next lines', () => {
        const text = '3.times do\n  \nend';
        const r = insert(text, 13, 13, 'times');
        expect(r.text).toBe('3.times do\n  10.times do\n    □\n  end\nend');
        expect(r.selection).toEqual({ start: 29, end: 30 });
    });

    test('goes at the start of an empty text', () => {
        const r = insert('', 0, 0, 'puts');
        expect(r.text).toBe('puts(□)');
        expect(r.selection).toEqual({ start: 5, end: 6 });
    });

    test('keeps the rest of the line on its own line when the cursor is at the start of it', () => {
        const r = insert('  x = 1', 2, 2, 'puts');
        expect(r.text).toBe('  puts(□)\n  x = 1');
        expect(r.selection).toEqual({ start: 7, end: 8 });
    });

    test('goes on a new line at the indent of the line when text is before the cursor', () => {
        const r = insert('  x = 1\ny', 4, 4, 'puts');
        expect(r.text).toBe('  x = 1\n  puts(□)\ny');
        expect(r.edit).toEqual({ start: 7, end: 7, text: '\n  puts(□)' });
        expect(r.selection).toEqual({ start: 15, end: 16 });
    });

    test('goes one level deeper after a line that opens a block', () => {
        const r = insert('3.times do', 10, 10, 'puts');
        expect(r.text).toBe('3.times do\n  puts(□)');
    });

    test('does not drop the selected text when text is before it', () => {
        const r = insert('x = 12', 4, 6, 'puts');
        expect(r.text).toBe('x = 12\nputs(□)');
    });

    test('goes at the indent of the line when the cursor is in the indent', () => {
        const r = insert('3.times do\n  x = 1', 11, 11, 'puts');
        expect(r.text).toBe('3.times do\n  puts(□)\n  x = 1');
        expect(r.selection).toEqual({ start: 18, end: 19 });
    });

    test('goes after the spaces of a line of spaces when the cursor is in them', () => {
        const r = insert('  ', 0, 0, 'puts');
        expect(r.text).toBe('  puts(□)');
    });

    test('copies a full-width space indent', () => {
        const r = insert('\u3000\u3000x = 1', 6, 6, 'puts');
        expect(r.text).toBe('\u3000\u3000x = 1\n\u3000\u3000puts(□)');
    });

    test('goes at the start of a text that starts with a line end', () => {
        const r = insert('\nx = 1', 0, 0, 'puts');
        expect(r.text).toBe('puts(□)\nx = 1');
    });

    test('keeps the CRLF line ends of the text', () => {
        const r = insert('a\r\nb', 1, 1, 'puts');
        expect(r.text).toBe('a\r\nputs(□)\r\nb');
    });
});

describe('command-list: findNextBlank', () => {
    test('finds the blank after the offset', () => {
        expect(findNextBlank('□ + □', 1)).toEqual({ start: 4, end: 5 });
    });

    test('goes round to the first blank', () => {
        expect(findNextBlank('□ + □', 5)).toEqual({ start: 0, end: 1 });
    });

    test('returns null when there is no blank', () => {
        expect(findNextBlank('x = 1', 0)).toBeNull();
    });
});
