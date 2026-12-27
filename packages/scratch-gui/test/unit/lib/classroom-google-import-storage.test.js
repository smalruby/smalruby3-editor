/* eslint-env jest */
/**
 * 取り込みの画面の「クラスを探す」の言葉を、この端末に覚えておく（EPIC #5413 の P2）。
 */
import { loadGoogleImportSearch, saveGoogleImportSearch } from '../../../src/lib/classroom-google-import-storage.js';

const token = (claims) => `h.${btoa(JSON.stringify(claims))}.s`;
const A = token({ sub: 'teacher-a', email: 'a@example.com' });
const B = token({ sub: 'teacher-b' });
const KEY = 'smalruby:classroom:googleImportSearch';

describe('classroom-google-import-storage', () => {
    beforeEach(() => window.localStorage.clear());

    test('nothing is remembered at first', () => {
        expect(loadGoogleImportSearch(A)).toBeNull();
    });

    test('remembers the word, and an emptied box too', () => {
        saveGoogleImportSearch(A, '情報');
        expect(loadGoogleImportSearch(A)).toBe('情報');
        saveGoogleImportSearch(A, '');
        expect(loadGoogleImportSearch(A)).toBe('');
    });

    test('keeps the word of each teacher apart, and never the address', () => {
        saveGoogleImportSearch(B, '3年');
        expect(loadGoogleImportSearch(A)).toBeNull();
        saveGoogleImportSearch(A, '情報');
        expect(loadGoogleImportSearch(B)).toBe('3年');
        expect(window.localStorage.getItem(KEY)).not.toContain('example.com');
    });

    test.each(['3年', '2026', '{"teacher-a":3}'])('reads %s, not a word of a teacher, as nothing', (raw) => {
        window.localStorage.setItem(KEY, raw);
        expect(loadGoogleImportSearch(A)).toBeNull();
        saveGoogleImportSearch(A, '技術');
        expect(loadGoogleImportSearch(A)).toBe('技術');
    });

    test('ignores blocked storage', () => {
        const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('quota');
        });
        expect(loadGoogleImportSearch(A)).toBeNull();
        expect(() => saveGoogleImportSearch(A, '技術')).not.toThrow();
        get.mockRestore();
        set.mockRestore();
    });
});
