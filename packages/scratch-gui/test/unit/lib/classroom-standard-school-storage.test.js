/* eslint-env jest */
/**
 * 標準課題の「学校の種類」を、この端末に覚えておく（#3431）。
 */
import {
    STANDARD_SCHOOL_STORAGE_KEY,
    loadStandardSchool,
    saveStandardSchool,
} from '../../../src/lib/classroom-standard-school-storage.js';

describe('classroom-standard-school-storage', () => {
    beforeEach(() => window.localStorage.clear());

    test('nothing is remembered at first', () => {
        expect(loadStandardSchool()).toBeNull();
    });

    test('remembers the chosen school type', () => {
        saveStandardSchool('jhs');
        expect(window.localStorage.getItem(STANDARD_SCHOOL_STORAGE_KEY)).toBe('jhs');
        expect(loadStandardSchool()).toBe('jhs');
        saveStandardSchool('all');
        expect(loadStandardSchool()).toBe('all');
    });

    test('ignores blocked storage', () => {
        const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        expect(loadStandardSchool()).toBeNull();
        spy.mockRestore();
        const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('quota');
        });
        expect(() => saveStandardSchool('es')).not.toThrow();
        setSpy.mockRestore();
    });
});
