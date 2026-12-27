/* eslint-env jest */
/**
 * 取り込みの画面の「クラスを探す」の言葉を、この端末に覚えておく（EPIC #5413 の P2）。
 */
import { loadGoogleImportSearch, saveGoogleImportSearch } from '../../../src/lib/classroom-google-import-storage.js';

describe('classroom-google-import-storage', () => {
    beforeEach(() => window.localStorage.clear());

    test('nothing is remembered at first', () => {
        expect(loadGoogleImportSearch()).toBeNull();
    });

    test('remembers the word, and an emptied box too', () => {
        saveGoogleImportSearch('情報');
        expect(loadGoogleImportSearch()).toBe('情報');
        saveGoogleImportSearch('');
        expect(loadGoogleImportSearch()).toBe('');
    });

    test('ignores blocked storage', () => {
        const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('quota');
        });
        expect(loadGoogleImportSearch()).toBeNull();
        expect(() => saveGoogleImportSearch('技術')).not.toThrow();
        get.mockRestore();
        set.mockRestore();
    });
});
