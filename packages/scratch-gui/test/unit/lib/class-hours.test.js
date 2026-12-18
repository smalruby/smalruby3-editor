import { CLASS_HOURS_OVERRIDE_KEY, isClassHours, parseClassHours } from '../../../src/lib/class-hours.js';

// JST の時刻を UTC の Date にする（JST = UTC+9）
const jst = (iso) => new Date(`${iso}+09:00`);

describe('class-hours', () => {
    test('parses a weekday range and a time range', () => {
        expect(parseClassHours('mon-fri 08:00-17:00')).toEqual({
            days: [1, 2, 3, 4, 5],
            start: 8 * 60,
            end: 17 * 60,
        });
    });

    test('returns null for a value it cannot read', () => {
        expect(parseClassHours('')).toBeNull();
        expect(parseClassHours('weekdays 8-17')).toBeNull();
        expect(parseClassHours('mon-fri 17:00-08:00')).toBeNull();
    });

    test('is class hours on a weekday between 8:00 and 17:00 JST by default', () => {
        expect(isClassHours(jst('2026-12-18T08:00:00'))).toBe(true); // 金曜
        expect(isClassHours(jst('2026-12-18T16:59:00'))).toBe(true);
    });

    test('is not class hours before 8:00, from 17:00, or on the weekend', () => {
        expect(isClassHours(jst('2026-12-18T07:59:00'))).toBe(false);
        expect(isClassHours(jst('2026-12-18T17:00:00'))).toBe(false);
        expect(isClassHours(jst('2026-12-19T10:00:00'))).toBe(false); // 土曜
    });

    test('reads the hours from the given value, falling back to the default when unreadable', () => {
        expect(isClassHours(jst('2026-12-19T10:00:00'), 'sat 09:00-12:00')).toBe(true);
        expect(isClassHours(jst('2026-12-18T10:00:00'), 'broken')).toBe(true);
    });

    describe('the override on the device', () => {
        afterEach(() => window.localStorage.clear());

        test('turns class hours off with "off"', () => {
            window.localStorage.setItem(CLASS_HOURS_OVERRIDE_KEY, 'off');
            expect(isClassHours(jst('2026-12-18T10:00:00'))).toBe(false);
        });

        test('uses the hours written on the device', () => {
            window.localStorage.setItem(CLASS_HOURS_OVERRIDE_KEY, 'sat 09:00-12:00');
            expect(isClassHours(jst('2026-12-19T10:00:00'))).toBe(true);
            expect(isClassHours(jst('2026-12-18T10:00:00'))).toBe(false);
        });
    });
});
