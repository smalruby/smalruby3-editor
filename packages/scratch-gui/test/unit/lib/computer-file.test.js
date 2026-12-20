import {
    canUseFileSystemAccess,
    checkWritePermission,
    computerFileAlertMessage,
    computerFileMessages,
    isSb3FileName,
    isWriteBlocked,
    markWriteBlocked,
    pickFileToOpen,
    pickFileToSave,
    requestWritePermission,
    WRITE_BLOCKED_KEY,
} from '../../../src/lib/computer-file';

/**
 * localStorage のまね。
 * @returns {object} localStorage のまね。
 */
const makeStorage = () => {
    const data = {};
    return {
        getItem: (key) => (key in data ? data[key] : null),
        setItem: (key, value) => {
            data[key] = String(value);
        },
    };
};

/**
 * File System Access API を持つ窓のまね。
 * @param {object} [overrides] - 差しかえるもの。
 * @returns {object} 窓のまね。
 */
const makeWin = (overrides = {}) => {
    const win = {
        showOpenFilePicker: jest.fn(),
        showSaveFilePicker: jest.fn(),
        navigator: { webdriver: false, userActivation: { isActive: true } },
        localStorage: makeStorage(),
        ...overrides,
    };
    win.self = win;
    if (!('top' in overrides)) win.top = win;
    return win;
};

const domError = (name) => {
    const error = new Error(name);
    error.name = name;
    return error;
};

describe('computer file: where File System Access is used', () => {
    test('used in the top window of a browser that has both pickers', () => {
        expect(canUseFileSystemAccess(makeWin())).toBe(true);
    });

    test('C6: not used when the browser does not have the pickers (Safari, Firefox, iPad, Android)', () => {
        expect(
            canUseFileSystemAccess(makeWin({ showOpenFilePicker: undefined, showSaveFilePicker: undefined })),
        ).toBe(false);
        expect(canUseFileSystemAccess(makeWin({ showSaveFilePicker: undefined }))).toBe(false);
    });

    test('C5: not used inside an iframe', () => {
        expect(canUseFileSystemAccess(makeWin({ top: {} }))).toBe(false);
    });

    test('C5: not used when the parent of the iframe cannot be read', () => {
        const win = makeWin();
        Object.defineProperty(win, 'top', {
            get: () => {
                throw domError('SecurityError');
            },
        });
        expect(canUseFileSystemAccess(win)).toBe(false);
    });

    test('not used in an automated browser, which cannot drive the native pickers', () => {
        expect(canUseFileSystemAccess(makeWin({ navigator: { webdriver: true } }))).toBe(false);
    });

    test('C4: not used once writing was blocked in this browser', () => {
        const win = makeWin();
        expect(isWriteBlocked(win)).toBe(false);
        markWriteBlocked(win);
        expect(win.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe('1');
        expect(isWriteBlocked(win)).toBe(true);
        expect(canUseFileSystemAccess(win)).toBe(false);
    });

    test('A9: only .sb3 files are connected', () => {
        expect(isSb3FileName('a.sb3')).toBe(true);
        expect(isSb3FileName('A.SB3')).toBe(true);
        expect(isSb3FileName('a.sb2')).toBe(false);
        expect(isSb3FileName('a.sb')).toBe(false);
        expect(isSb3FileName('a.sb3.zip')).toBe(false);
        expect(isSb3FileName(null)).toBe(false);
    });
});

describe('computer file: pickers', () => {
    test('pickFileToOpen returns the picked file', async () => {
        const file = { name: 'a.sb3' };
        const handle = { name: 'a.sb3', getFile: jest.fn(async () => file) };
        const win = makeWin({ showOpenFilePicker: jest.fn(async () => [handle]) });
        expect(await pickFileToOpen(win)).toEqual({ status: 'picked', handle, file, error: null });
        expect(win.showOpenFilePicker.mock.calls[0][0].multiple).toBe(false);
    });

    test('A5: pickFileToOpen tells a cancel', async () => {
        const win = makeWin({ showOpenFilePicker: jest.fn(async () => Promise.reject(domError('AbortError'))) });
        expect((await pickFileToOpen(win)).status).toBe('cancelled');
    });

    test('C4: pickFileToOpen tells a blocked picker', async () => {
        const win = makeWin({ showOpenFilePicker: jest.fn(async () => Promise.reject(domError('SecurityError'))) });
        expect((await pickFileToOpen(win)).status).toBe('blocked');
    });

    test('pickFileToOpen tells other failures', async () => {
        const win = makeWin({ showOpenFilePicker: jest.fn(async () => Promise.reject(new TypeError('x'))) });
        expect((await pickFileToOpen(win)).status).toBe('failed');
    });

    test('F4: pickFileToSave suggests the project title as the name', async () => {
        const handle = { name: 'Project.sb3' };
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => handle) });
        expect(await pickFileToSave('Project.sb3', win)).toEqual({ status: 'picked', handle, error: null });
        const options = win.showSaveFilePicker.mock.calls[0][0];
        expect(options.suggestedName).toBe('Project.sb3');
        expect(options.types[0].accept).toEqual({ 'application/x.scratch.sb3': ['.sb3'] });
    });

    test('C8: pickFileToSave tells a cancel', async () => {
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => Promise.reject(domError('AbortError'))) });
        expect((await pickFileToSave('a.sb3', win)).status).toBe('cancelled');
    });

    test('C4: pickFileToSave tells a blocked picker', async () => {
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => Promise.reject(domError('NotAllowedError'))) });
        expect((await pickFileToSave('a.sb3', win)).status).toBe('blocked');
    });

    test('pickFileToSave does not open the picker when it is not the continuation of a user action', async () => {
        const win = makeWin({ navigator: { userActivation: { isActive: false } } });
        expect((await pickFileToSave('a.sb3', win)).status).toBe('no-activation');
        expect(win.showSaveFilePicker).not.toHaveBeenCalled();
    });
});

describe('computer file: one picker at a time', () => {
    test('pickFileToOpen does not open a second picker while one is open', async () => {
        let resolvePicker;
        const win = makeWin({
            showOpenFilePicker: jest.fn(
                () =>
                    new Promise((resolve) => {
                        resolvePicker = resolve;
                    }),
            ),
        });
        const first = pickFileToOpen(win);
        const second = await pickFileToSave('Project.sb3', win);
        expect(second.status).toBe('busy');
        const third = await pickFileToOpen(win);
        expect(third.status).toBe('busy');
        expect(win.showSaveFilePicker).not.toHaveBeenCalled();
        expect(win.showOpenFilePicker).toHaveBeenCalledTimes(1);
        const file = { name: 'A.sb3' };
        resolvePicker([{ getFile: async () => file }]);
        expect((await first).status).toBe('picked');
        // 閉じたら、また開ける
        win.showSaveFilePicker.mockImplementation(async () => ({ name: 'B.sb3' }));
        expect((await pickFileToSave('Project.sb3', win)).status).toBe('picked');
    });
});

describe('computer file: write permission', () => {
    test('asks for readwrite when it is not decided yet', async () => {
        const handle = {
            queryPermission: jest.fn(async () => 'prompt'),
            requestPermission: jest.fn(async () => 'granted'),
        };
        expect(await requestWritePermission(handle)).toBe('granted');
        expect(handle.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
    });

    test('does not ask again when already granted', async () => {
        const handle = { queryPermission: jest.fn(async () => 'granted'), requestPermission: jest.fn() };
        expect(await requestWritePermission(handle)).toBe('granted');
        expect(handle.requestPermission).not.toHaveBeenCalled();
    });

    test('C2: tells a denied permission', async () => {
        const handle = {
            queryPermission: jest.fn(async () => 'prompt'),
            requestPermission: jest.fn(async () => 'denied'),
        };
        expect(await requestWritePermission(handle)).toBe('denied');
    });

    test('C1: tells prompt when the permission dialog could not be shown', async () => {
        const handle = {
            queryPermission: jest.fn(async () => 'prompt'),
            requestPermission: jest.fn(async () => Promise.reject(domError('SecurityError'))),
        };
        expect(await requestWritePermission(handle)).toBe('prompt');
    });
});

describe('computer file: checking the write permission without asking (#3657)', () => {
    test('tells the current permission and never shows the permission dialog', async () => {
        const handle = {
            queryPermission: jest.fn(async () => 'prompt'),
            requestPermission: jest.fn(async () => 'granted'),
        };
        expect(await checkWritePermission(handle)).toBe('prompt');
        expect(handle.queryPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
        expect(handle.requestPermission).not.toHaveBeenCalled();
    });

    test('tells granted and denied as they are', async () => {
        expect(await checkWritePermission({ queryPermission: async () => 'granted' })).toBe('granted');
        expect(await checkWritePermission({ queryPermission: async () => 'denied' })).toBe('denied');
    });

    test('tells prompt when the browser cannot tell', async () => {
        expect(await checkWritePermission({})).toBe('prompt');
        expect(
            await checkWritePermission({ queryPermission: async () => Promise.reject(domError('SecurityError')) }),
        ).toBe('prompt');
    });
});

describe('computer file: the alert text names the menu the screen has (#4387)', () => {
    const POINTED = ['autoSaveConflict', 'autoSaveMissing', 'autoSaveFailed', 'openRetry', 'writeBlocked'];

    test.each(POINTED)('%s points at the drawer items on the small screen', (name) => {
        expect(computerFileAlertMessage(name, true)).toBe(computerFileMessages[`${name}Mobile`]);
        expect(computerFileMessages[`${name}Mobile`].id).toBe(`gui.computerFile.${name}Mobile`);
    });

    test.each(POINTED)('%s keeps the PC menu names on the PC screen', (name) => {
        expect(computerFileAlertMessage(name, false)).toBe(computerFileMessages[name]);
    });

    test('the small screen texts name the drawer items, not the PC menu', () => {
        for (const name of POINTED) {
            const text = computerFileMessages[`${name}Mobile`].defaultMessage;
            expect(text).not.toMatch(/Save directly|Save to your computer|Load from your computer/);
        }
        expect(computerFileMessages.autoSaveConflictMobile.defaultMessage).toMatch(/"Save"/);
        expect(computerFileMessages.autoSaveConflictMobile.defaultMessage).toMatch(/"Save As\.\.\."/);
        expect(computerFileMessages.openRetryMobile.defaultMessage).toMatch(/"Device"/);
        expect(computerFileMessages.writeBlockedMobile.defaultMessage).toMatch(/"Save As\.\.\."/);
    });

    test('alerts without menu names are the same on both screens', () => {
        expect(computerFileAlertMessage('saveFailed', true)).toBe(computerFileMessages.saveFailed);
        expect(computerFileAlertMessage('saveFailed', false)).toBe(computerFileMessages.saveFailed);
    });
});
