import {
    decideSaveShortcut,
    isSaveShortcut,
    SAVE_TO_COMPUTER,
    SAVE_TO_GOOGLE_DRIVE,
    SAVE_TO_SERVER,
} from '../../../src/lib/save-shortcut';

describe('save shortcut: keys', () => {
    test('E1: Ctrl+S on Windows and Chromebook', () => {
        expect(isSaveShortcut({ ctrlKey: true, key: 's', code: 'KeyS' }, false)).toBe(true);
    });

    test('E3: Cmd+S on Mac, not Ctrl+S', () => {
        expect(isSaveShortcut({ metaKey: true, key: 's', code: 'KeyS' }, true)).toBe(true);
        expect(isSaveShortcut({ ctrlKey: true, key: 's', code: 'KeyS' }, true)).toBe(false);
    });

    test('with Caps Lock or a Japanese input method', () => {
        expect(isSaveShortcut({ ctrlKey: true, key: 'S', code: 'KeyS' }, false)).toBe(true);
        expect(isSaveShortcut({ ctrlKey: true, key: 'Process', code: 'KeyS' }, false)).toBe(true);
    });

    test('not other keys or S without the modifier', () => {
        expect(isSaveShortcut({ key: 's', code: 'KeyS' }, false)).toBe(false);
        expect(isSaveShortcut({ ctrlKey: true, key: 'a', code: 'KeyA' }, false)).toBe(false);
        expect(isSaveShortcut({ ctrlKey: true, altKey: true, key: 's', code: 'KeyS' }, false)).toBe(false);
    });
});

describe('save shortcut: where to save', () => {
    test('overwrites the connected computer file', () => {
        expect(decideSaveShortcut({ hasComputerFile: true, isGoogleDriveFile: false, canSave: false })).toBe(
            SAVE_TO_COMPUTER,
        );
    });

    test('saves directly to the connected Google Drive file', () => {
        expect(decideSaveShortcut({ hasComputerFile: false, isGoogleDriveFile: true, canSave: false })).toBe(
            SAVE_TO_GOOGLE_DRIVE,
        );
    });

    test('keeps the upstream server save when it is available', () => {
        expect(decideSaveShortcut({ hasComputerFile: false, isGoogleDriveFile: false, canSave: true })).toBe(
            SAVE_TO_SERVER,
        );
    });

    test('E4: without a connection, saves like "Save to your computer"', () => {
        expect(decideSaveShortcut({ hasComputerFile: false, isGoogleDriveFile: false, canSave: false })).toBe(
            SAVE_TO_COMPUTER,
        );
    });
});
