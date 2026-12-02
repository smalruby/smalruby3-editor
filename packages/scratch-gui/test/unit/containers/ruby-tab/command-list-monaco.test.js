/* eslint-env jest */
// Putting a command of the command list into Monaco (#2777): the edit and the
// selection of insertCommand applied to the editor, and Tab to the next blank.
import {
    BLANK_TAB_CONTEXT_KEY,
    insertCommandInEditor,
    registerBlankTab,
    selectNextBlankInEditor,
} from '../../../../src/containers/ruby-tab/command-list-monaco';
import { JA_COMMAND_LANGUAGE } from '../../../../src/lib/command-list/ja-commands';
import { findBlanks } from '../../../../src/lib/dncl/dncl-validator';

/**
 * A small editor that keeps a text and a selection by offsets, with the parts
 * of the API of Monaco the module uses.
 * @param {string} initial - The text.
 * @param {number} start - The start of the selection.
 * @param {number} end - The end of the selection.
 * @returns {object} The editor.
 */
const fakeEditor = (initial, start = initial.length, end = start) => {
    let text = initial;
    let selection = { start, end };
    const listeners = [];
    const positionAt = (offset) => {
        const before = text.slice(0, offset).split('\n');
        return { lineNumber: before.length, column: before[before.length - 1].length + 1 };
    };
    const offsetAt = ({ lineNumber, column }) => {
        const lines = text.split('\n');
        let offset = 0;
        for (let i = 0; i < lineNumber - 1; i++) offset += lines[i].length + 1;
        return offset + column - 1;
    };
    const model = {
        getValue: () => text,
        getPositionAt: positionAt,
        getOffsetAt: offsetAt,
    };
    const editor = {
        commands: [],
        contextKeys: {},
        focused: false,
        getModel: () => model,
        getSelection: () => {
            const s = positionAt(selection.start);
            const e = positionAt(selection.end);
            return {
                getStartPosition: () => s,
                getEndPosition: () => e,
            };
        },
        executeEdits: (source, edits) => {
            for (const { range, text: newText } of edits) {
                const s = offsetAt({ lineNumber: range.startLineNumber, column: range.startColumn });
                const e = offsetAt({ lineNumber: range.endLineNumber, column: range.endColumn });
                text = text.slice(0, s) + newText + text.slice(e);
            }
            listeners.forEach((l) => l());
            return true;
        },
        setSelection: (range) => {
            selection = {
                start: offsetAt({ lineNumber: range.startLineNumber, column: range.startColumn }),
                end: offsetAt({ lineNumber: range.endLineNumber, column: range.endColumn }),
            };
        },
        revealRangeInCenterIfOutsideViewport: jest.fn(),
        focus() {
            this.focused = true;
        },
        pushUndoStop: jest.fn(),
        onDidChangeModelContent: (l) => {
            listeners.push(l);
            return { dispose: () => listeners.splice(listeners.indexOf(l), 1) };
        },
        createContextKey(key, value) {
            const box = { value, set: (v) => (box.value = v) };
            this.contextKeys[key] = box;
            return box;
        },
        addCommand(keybinding, handler, context) {
            this.commands.push({ keybinding, handler, context });
            return 'cmd';
        },
        text: () => text,
        selected: () => text.slice(selection.start, selection.end),
        selection: () => selection,
    };
    return editor;
};

class Range {
    constructor(startLineNumber, startColumn, endLineNumber, endColumn) {
        Object.assign(this, { startLineNumber, startColumn, endLineNumber, endColumn });
    }
}
const monaco = { Range, KeyCode: { Tab: 2 } };
const command = (id) => JA_COMMAND_LANGUAGE.commands.find((c) => c.id === id);

/**
 * Every □ of a text as a blank (1-based lines and columns).
 * @param {string} text - The text.
 * @returns {Array<{line: number, column: number}>} The blanks.
 */
const everyBlank = (text) =>
    text
        .split('\n')
        .flatMap((line, i) => [...line.matchAll(/□/g)].map((m) => ({ line: i + 1, column: m.index + 1 })));

describe('command-list-monaco: insertCommandInEditor', () => {
    test('puts a statement on a new line and selects its first blank', () => {
        const editor = fakeEditor('x = 1');
        insertCommandInEditor(editor, monaco, command('if'), JA_COMMAND_LANGUAGE);
        expect(editor.text()).toBe(`x = 1\nもし □ ならば:\n    □`);
        expect(editor.selected()).toBe('□');
        expect(editor.selection().start).toBe('x = 1\nもし '.length);
        expect(editor.focused).toBe(true);
    });

    test('puts a value in place of the selected blank', () => {
        const editor = fakeEditor('表示する(□)', 5, 6);
        insertCommandInEditor(editor, monaco, command('sqrt'), JA_COMMAND_LANGUAGE);
        expect(editor.text()).toBe('表示する(平方根(□))');
        expect(editor.selection().start).toBe('表示する(平方根('.length);
    });

    test('does nothing without a model', () => {
        const editor = fakeEditor('');
        editor.getModel = () => null;
        expect(() => insertCommandInEditor(editor, monaco, command('if'), JA_COMMAND_LANGUAGE)).not.toThrow();
    });
});

describe('command-list-monaco: selectNextBlankInEditor', () => {
    test('selects the blank after the cursor', () => {
        const editor = fakeEditor('a(□, □)', 3, 3);
        expect(selectNextBlankInEditor(editor, monaco, everyBlank)).toBe(true);
        expect(editor.selection()).toEqual({ start: 5, end: 6 });
    });

    test('goes round to the first blank', () => {
        const editor = fakeEditor('a(□, b)', 6, 6);
        expect(selectNextBlankInEditor(editor, monaco, everyBlank)).toBe(true);
        expect(editor.selection()).toEqual({ start: 2, end: 3 });
    });

    test('goes on from a selected blank to the next one', () => {
        const editor = fakeEditor('a(□, □)', 2, 3);
        selectNextBlankInEditor(editor, monaco, everyBlank);
        expect(editor.selection()).toEqual({ start: 5, end: 6 });
    });

    test('selects a blank on a later line', () => {
        const editor = fakeEditor('x = 1\nもし □ ならば:\n    □', 0, 0);
        selectNextBlankInEditor(editor, monaco, everyBlank);
        expect(editor.selection().start).toBe('x = 1\nもし '.length);
    });

    test('says there is none', () => {
        expect(selectNextBlankInEditor(fakeEditor('a(1)'), monaco, everyBlank)).toBe(false);
    });
});

describe('command-list-monaco: registerBlankTab', () => {
    test('binds Tab only while the text has a blank and the list is in use', () => {
        const editor = fakeEditor('x = 1');
        let enabled = true;
        const disposable = registerBlankTab(editor, monaco, (text) => (enabled ? findBlanks(text) : []));
        const [tab] = editor.commands;
        expect(tab.keybinding).toBe(monaco.KeyCode.Tab);
        expect(tab.context).toContain(BLANK_TAB_CONTEXT_KEY);
        expect(tab.context).toContain('!inSnippetMode');
        expect(tab.context).toContain('!suggestWidgetVisible');
        expect(editor.contextKeys[BLANK_TAB_CONTEXT_KEY].value).toBe(false);

        insertCommandInEditor(editor, monaco, command('if'), JA_COMMAND_LANGUAGE);
        expect(editor.contextKeys[BLANK_TAB_CONTEXT_KEY].value).toBe(true);

        enabled = false;
        disposable.refresh();
        expect(editor.contextKeys[BLANK_TAB_CONTEXT_KEY].value).toBe(false);
        disposable.dispose();
    });

    test('Tab selects the next blank', () => {
        const editor = fakeEditor('a(□, □)', 2, 3);
        registerBlankTab(editor, monaco, findBlanks);
        editor.commands[0].handler();
        expect(editor.selection()).toEqual({ start: 5, end: 6 });
    });

    test('keeps Tab as the indent when the only □ is in a string or a comment', () => {
        const editor = fakeEditor('表示する("□")\n# □ を書く', 0, 0);
        registerBlankTab(editor, monaco, findBlanks);
        expect(editor.contextKeys[BLANK_TAB_CONTEXT_KEY].value).toBe(false);
    });

    test('Tab skips a □ in a string', () => {
        const editor = fakeEditor('表示する("□")\nx = □', 0, 0);
        registerBlankTab(editor, monaco, findBlanks);
        expect(editor.contextKeys[BLANK_TAB_CONTEXT_KEY].value).toBe(true);
        editor.commands[0].handler();
        expect(editor.selection().start).toBe('表示する("□")\nx = '.length);
    });
});
