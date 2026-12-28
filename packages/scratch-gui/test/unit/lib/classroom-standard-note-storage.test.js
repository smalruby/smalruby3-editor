/* eslint-env jest */
import {
    changeStandardNotes,
    loadStandardNotes,
    STANDARD_NOTE_STORAGE_KEY,
} from '../../../src/lib/classroom-standard-note-storage.js';

const token = (claims) => `h.${btoa(JSON.stringify(claims))}.s`;
const A = token({ sub: 'teacher-a', email: 'a@example.com' });
const B = token({ sub: 'teacher-b' });

describe('classroom-standard-note-storage', () => {
    beforeEach(() => window.localStorage.clear());

    test('changes only what is given, for each class and each teacher', () => {
        changeStandardNotes(A, { g1: { seats: 'over' }, g2: { nothing: true } });
        changeStandardNotes(A, { g1: { nothing: true } });
        expect(loadStandardNotes(A)).toEqual({ g1: { seats: 'over', nothing: true }, g2: { nothing: true } });
        expect(loadStandardNotes(B)).toEqual({});
    });

    test('leaves nothing when all is taken back, and never the address of the teacher', () => {
        changeStandardNotes(A, { g1: { seats: 'unknown', nothing: true } });
        expect(window.localStorage.getItem(STANDARD_NOTE_STORAGE_KEY)).not.toContain('example.com');
        changeStandardNotes(A, { g1: { seats: null, nothing: false } });
        expect(window.localStorage.getItem(STANDARD_NOTE_STORAGE_KEY)).toBeNull();
    });

    test.each(['{', '{"teacher-a":3}', '{"teacher-a":{"g1":3,"g2":{"seats":"x","nothing":"y"}}}'])(
        'a broken value (%s) is read as nothing, and can be written over',
        (value) => {
            window.localStorage.setItem(STANDARD_NOTE_STORAGE_KEY, value);
            expect(loadStandardNotes(A)).toEqual({});
            changeStandardNotes(A, { g1: { nothing: true } });
            expect(loadStandardNotes(A)).toEqual({ g1: { nothing: true } });
        },
    );
});
