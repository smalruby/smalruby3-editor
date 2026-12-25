/* eslint-env jest */
// The state of the command list beside the editor (#2777): whether it is open,
// which the browser remembers, and when it is a drawer over the editor.
import {
    commandShownLines,
    COMMAND_LIST_OPEN_KEY,
    COMMAND_LIST_OVERLAY_WIDTH,
    isCommandListOverlay,
    isCommandListShown,
    isNarrowEditor,
    loadCommandListOpen,
    saveCommandListOpen,
} from '../../../../src/lib/command-list/command-list-view';

describe('command-list-view: open or closed', () => {
    beforeEach(() => window.localStorage.clear());

    test('is open the first time', () => {
        expect(loadCommandListOpen()).toBe(true);
    });

    test('remembers that it is closed', () => {
        saveCommandListOpen(false);
        expect(window.localStorage.getItem(COMMAND_LIST_OPEN_KEY)).toBe('false');
        expect(loadCommandListOpen()).toBe(false);
    });

    test('remembers that it is open again', () => {
        saveCommandListOpen(false);
        saveCommandListOpen(true);
        expect(loadCommandListOpen()).toBe(true);
    });

    test('is open when the browser keeps nothing', () => {
        const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        expect(loadCommandListOpen()).toBe(true);
        expect(() => saveCommandListOpen(false)).not.toThrow();
        getItem.mockRestore();
    });
});

describe('command-list-view: a drawer over the editor', () => {
    test('on a phone', () => {
        expect(isCommandListOverlay({ narrowScreen: true, narrowEditor: false })).toBe(true);
    });

    test('when the editor is narrow', () => {
        expect(isCommandListOverlay({ narrowScreen: false, narrowEditor: true })).toBe(true);
    });

    test('not beside a wide editor', () => {
        expect(isCommandListOverlay({ narrowScreen: false, narrowEditor: false })).toBe(false);
    });
});

describe('command-list-view: shown or hidden for a question on the lines (#4944, #4949)', () => {
    test('a drawer over the editor is hidden while a lesson asks a line, also on a tablet held upright', () => {
        const phone = isCommandListOverlay({ narrowScreen: true, narrowEditor: false });
        const uprightTablet = isCommandListOverlay({ narrowScreen: false, narrowEditor: true });
        for (const overlay of [phone, uprightTablet]) {
            expect(isCommandListShown({ open: true, overlay, askingLine: true })).toBe(false);
            expect(isCommandListShown({ open: true, overlay, askingLine: false })).toBe(true);
        }
    });

    test('a list beside the editor stays', () => {
        expect(isCommandListShown({ open: true, overlay: false, askingLine: true })).toBe(true);
    });

    test('a closed list stays closed', () => {
        expect(isCommandListShown({ open: false, overlay: false, askingLine: false })).toBe(false);
        expect(isCommandListShown({ open: false, overlay: true, askingLine: true })).toBe(false);
    });
});

describe('command-list-view: a narrow editor', () => {
    test('under the width', () => {
        expect(isNarrowEditor(COMMAND_LIST_OVERLAY_WIDTH - 1)).toBe(true);
    });

    test('not at the width', () => {
        expect(isNarrowEditor(COMMAND_LIST_OVERLAY_WIDTH)).toBe(false);
    });

    test('not before the editor is measured', () => {
        expect(isNarrowEditor(0)).toBe(false);
    });
});

describe('command-list-view: the lines a command shows', () => {
    test('a line as it is', () => {
        expect(commandShownLines('平方根(□)')).toEqual(['平方根(□)']);
    });

    test('not the lines of the body that are only a blank', () => {
        expect(commandShownLines('もし □ ならば:\n    □')).toEqual(['もし □ ならば:']);
        expect(commandShownLines('もし □ ならば:\n    □\nそうでなければ:\n    □')).toEqual([
            'もし □ ならば:',
            'そうでなければ:',
        ]);
    });

    test('the first line even when it is only a blank', () => {
        expect(commandShownLines('□')).toEqual(['□']);
    });
});
