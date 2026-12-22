import {
    BACKPACK_CHANGED_EVENT,
    BACKPACK_STORAGE_KEY,
    hasBackpackContents,
    notifyBackpackChanged,
    readBackpackHasContents,
} from '../../../src/lib/backpack-local-storage.js';

describe('backpack-local-storage', () => {
    beforeEach(() => window.localStorage.clear());

    test('tells whether the stored value has at least one item', () => {
        expect(hasBackpackContents(null)).toBe(false);
        expect(hasBackpackContents('[]')).toBe(false);
        expect(hasBackpackContents('{not json')).toBe(false);
        expect(hasBackpackContents('[{"id":"x"}]')).toBe(true);
    });

    test('reads the backpack of this browser', () => {
        expect(readBackpackHasContents()).toBe(false);
        window.localStorage.setItem(BACKPACK_STORAGE_KEY, '[{"id":"x"}]');
        expect(readBackpackHasContents()).toBe(true);
        window.localStorage.setItem(BACKPACK_STORAGE_KEY, '[]');
        expect(readBackpackHasContents()).toBe(false);
    });

    test('tells the screen that the backpack changed', () => {
        const listener = jest.fn();
        window.addEventListener(BACKPACK_CHANGED_EVENT, listener);
        notifyBackpackChanged();
        window.removeEventListener(BACKPACK_CHANGED_EVENT, listener);
        expect(listener).toHaveBeenCalledTimes(1);
    });
});
