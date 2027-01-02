import { createIntl } from 'react-intl';
import {
    classAssignmentsClassNameOf,
    classAssignmentsYearOf,
    formatClassLabel,
    headerClassLabelParts,
    formatStudentClassName,
    studentClassYearOf,
} from '../../../src/lib/classroom-class-label.js';
import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

const intlOf = (locale, messages) => createIntl({ locale, messages, onError: () => {} });
const jaIntl = intlOf('ja', ja);
const jaHiraIntl = intlOf('ja-Hira', jaHira);
const enIntl = intlOf('en', en);

describe('formatClassLabel', () => {
    test('should format name + year, appending the section only when set', () => {
        expect(formatClassLabel({ name: '技術', year: 2026 }, jaIntl)).toBe('技術 2026年度');
        expect(formatClassLabel({ name: '技術', year: 2026, section: '2年1組' }, jaIntl)).toBe(
            '技術 2026年度 / 2年1組',
        );
        expect(formatClassLabel(null, jaIntl)).toBe('');
    });

    test('should translate the school year in hiragana and English', () => {
        expect(formatClassLabel({ name: '技術', year: 2026, section: '2年1組' }, jaHiraIntl)).toBe(
            '技術 2026ねんど / 2年1組',
        );
        expect(formatClassLabel({ name: 'Tech', year: 2026, section: 'A' }, enIntl)).toBe(
            'Tech 2026 school year / A',
        );
        expect(formatClassLabel({ name: 'Tech', year: 2026 }, enIntl)).not.toMatch(/年度/);
    });
});

describe('formatStudentClassName', () => {
    test('should append the year for v2 sessions and stay unchanged for develop data', () => {
        expect(formatStudentClassName('技術', 2026, jaIntl)).toBe('技術 2026年度');
        expect(formatStudentClassName('2年1組', null, jaIntl)).toBe('2年1組');
        expect(formatStudentClassName('2年1組', undefined, jaIntl)).toBe('2年1組');
    });

    test('should translate the school year in hiragana and English', () => {
        expect(formatStudentClassName('技術', 2026, jaHiraIntl)).toBe('技術 2026ねんど');
        expect(formatStudentClassName('Tech', 2026, enIntl)).toBe('Tech 2026 school year');
    });
});

describe('studentClassYearOf', () => {
    test('passes a numeric school year through, including 0', () => {
        expect(studentClassYearOf({ classYear: 2026 })).toBe(2026);
        expect(studentClassYearOf({ classYear: 0 })).toBe(0);
    });

    test('is null when the session has no numeric school year (pre-v2 sessions, no session)', () => {
        expect(studentClassYearOf({ classYear: '2026' })).toBeNull();
        expect(studentClassYearOf({ classYear: null })).toBeNull();
        expect(studentClassYearOf({})).toBeNull();
        expect(studentClassYearOf(null)).toBeNull();
        expect(studentClassYearOf(undefined)).toBeNull();
    });
});

describe('classAssignmentsYearOf (#3915)', () => {
    test('uses the school year the class assignment list returns over the one from joining', () => {
        expect(classAssignmentsYearOf({ classYear: 2027 }, 2026)).toBe(2027);
    });

    test('a list that says the class has no school year shows the bare class name', () => {
        expect(classAssignmentsYearOf({ classYear: null }, 2026)).toBeNull();
        expect(classAssignmentsYearOf({ classYear: '2027' }, 2026)).toBeNull();
    });

    test('falls back to the year from joining when the list has no classYear (older API) or is not loaded', () => {
        expect(classAssignmentsYearOf({ className: '技術' }, 2026)).toBe(2026);
        expect(classAssignmentsYearOf(null, 2026)).toBe(2026);
        expect(classAssignmentsYearOf(undefined, null)).toBeNull();
    });
});

describe('classAssignmentsClassNameOf (#4142)', () => {
    test('uses the class name the class assignment list returns over the one from joining', () => {
        expect(classAssignmentsClassNameOf({ className: '6年1組 改' }, '6年1組')).toBe('6年1組 改');
    });

    test('falls back to the name from joining when the list has no name (older API, broken value) or is not loaded', () => {
        expect(classAssignmentsClassNameOf({ classYear: 2027 }, '6年1組')).toBe('6年1組');
        expect(classAssignmentsClassNameOf({ className: '' }, '6年1組')).toBe('6年1組');
        expect(classAssignmentsClassNameOf({ className: null }, '6年1組')).toBe('6年1組');
        expect(classAssignmentsClassNameOf({ className: 3 }, '6年1組')).toBe('6年1組');
        expect(classAssignmentsClassNameOf(null, '6年1組')).toBe('6年1組');
        expect(classAssignmentsClassNameOf(undefined, undefined)).toBe('');
    });
});

describe('headerClassLabelParts (#5832)', () => {
    const intl = { formatMessage: (_message, { year }) => `${year}年度` };

    test('the section tells the classes apart', () => {
        expect(headerClassLabelParts({ name: '技術', year: 2026, section: '2年1組' }, intl)).toEqual({
            name: '技術',
            detail: '2年1組',
        });
    });

    test('without a section, the school year', () => {
        expect(headerClassLabelParts({ name: '技術', year: 2026 }, intl)).toEqual({
            name: '技術',
            detail: '2026年度',
        });
    });
});
