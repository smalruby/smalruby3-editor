import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { CLASS_HOURS_OVERRIDE_KEY, isClassHours, parseClassHours } from '../../../src/lib/class-hours.js';

// 端末のローカルの時刻（壁の時計）で Date を作る。テストを流す時間帯によらず、同じ壁の時計の時刻になる。
const local = (iso) => {
    const [date, time] = iso.split('T');
    const [y, mo, d] = date.split('-').map(Number);
    const [h, mi] = time.split(':').map(Number);
    return new Date(y, mo - 1, d, h, mi);
};

// jest の中では TZ を変えても Date に効かないので、TZ を変えた子の node で判定を流す。
const SOURCE = path.resolve(__dirname, '../../../src/lib/class-hours.js');
const isClassHoursInTimeZone = (timeZone, isoTimes) => {
    const code = `${fs
        .readFileSync(SOURCE, 'utf8')
        .replace(/^export\s*\{[^}]*\};?$/m, '')
        .replace(/^import\s[^;]*;$/gm, '')}
const times = ${JSON.stringify(isoTimes)}.map((iso) => {
    const [date, time] = iso.split('T');
    const [y, mo, d] = date.split('-').map(Number);
    const [h, mi] = time.split(':').map(Number);
    return new Date(y, mo - 1, d, h, mi);
});
process.stdout.write(JSON.stringify({
    offset: times[0].getTimezoneOffset(),
    results: times.map((t) => isClassHours(t, 'mon-fri 08:00-17:00')),
}));
`;
    const out = execFileSync(process.execPath, ['-e', code], { env: { PATH: process.env.PATH, TZ: timeZone } });
    return JSON.parse(out.toString());
};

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

    test('is class hours on a weekday between 8:00 and 17:00 on the local clock by default', () => {
        expect(isClassHours(local('2026-12-18T08:00:00'))).toBe(true); // 金曜
        expect(isClassHours(local('2026-12-18T16:59:00'))).toBe(true);
    });

    test('is not class hours before 8:00, from 17:00, or on the weekend', () => {
        expect(isClassHours(local('2026-12-18T07:59:00'))).toBe(false);
        expect(isClassHours(local('2026-12-18T17:00:00'))).toBe(false);
        expect(isClassHours(local('2026-12-19T10:00:00'))).toBe(false); // 土曜
    });

    test('reads the hours from the given value, falling back to the default when unreadable', () => {
        expect(isClassHours(local('2026-12-19T10:00:00'), 'sat 09:00-12:00')).toBe(true);
        expect(isClassHours(local('2026-12-18T10:00:00'), 'broken')).toBe(true);
    });

    test('reads the hours on the local clock of the device, outside Japan too', () => {
        // 金曜の 8:00・16:59 は授業の時間、7:59・17:00・土曜の 10:00 は授業の外（その土地の時刻で）
        const times = [
            '2026-12-18T08:00',
            '2026-12-18T16:59',
            '2026-12-18T07:59',
            '2026-12-18T17:00',
            '2026-12-19T10:00',
        ];
        const results = [true, true, false, false, false];
        // offset は子の node の時間帯が本当に変わったことの確かめ（12 月なので夏時間ではない）
        expect(isClassHoursInTimeZone('America/New_York', times)).toEqual({ offset: 300, results });
        expect(isClassHoursInTimeZone('Europe/London', times)).toEqual({ offset: 0, results });
        expect(isClassHoursInTimeZone('Asia/Tokyo', times)).toEqual({ offset: -540, results });
    });

    describe('the override on the device', () => {
        afterEach(() => {
            window.localStorage.clear();
            window.history.replaceState(null, '', '/');
        });

        test('turns class hours off with "off"', () => {
            window.localStorage.setItem(CLASS_HOURS_OVERRIDE_KEY, 'off');
            expect(isClassHours(local('2026-12-18T10:00:00'))).toBe(false);
        });

        test('uses the hours written on the device', () => {
            window.localStorage.setItem(CLASS_HOURS_OVERRIDE_KEY, 'sat 09:00-12:00');
            expect(isClassHours(local('2026-12-19T10:00:00'))).toBe(true);
            expect(isClassHours(local('2026-12-18T10:00:00'))).toBe(false);
        });

        test('turns class hours off with ?class_hours=off, without writing it on the device', () => {
            window.history.replaceState(null, '', '/?class_hours=off');
            expect(isClassHours(local('2026-12-18T10:00:00'))).toBe(false);
            expect(window.localStorage.getItem(CLASS_HOURS_OVERRIDE_KEY)).toBeNull();
        });

        test('uses the hours in the URL before the hours written on the device', () => {
            window.localStorage.setItem(CLASS_HOURS_OVERRIDE_KEY, 'off');
            window.history.replaceState(null, '', '/?class_hours=sat%2009:00-12:00');
            expect(isClassHours(local('2026-12-19T10:00:00'))).toBe(true);
            expect(isClassHours(local('2026-12-18T10:00:00'))).toBe(false);
        });

        test('ignores a class_hours value it cannot read, and uses the hours written on the device', () => {
            window.localStorage.setItem(CLASS_HOURS_OVERRIDE_KEY, 'off');
            window.history.replaceState(null, '', '/?class_hours=broken');
            expect(isClassHours(local('2026-12-18T10:00:00'))).toBe(false);
        });
    });
});
