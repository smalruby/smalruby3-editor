// 標準課題の年度版の決まり（#5548）。決まりの正は docs/standard-assignments/README.md の「年度版」。
import fs from 'fs';
import path from 'path';
import { standardTopicName } from '../../../src/lib/classroom-standard-assignments.js';
import {
    arrangeUnits,
    assignmentsDate,
    assignmentsDateParam,
    catalogProblems,
    currentUnitName,
    editionLinks,
    jstDate,
    resolveUnitName,
    unitAlias,
} from '../../../src/lib/standard-assignment-editions.js';

const unit = (name, schoolYear, extra = {}) => ({
    name,
    title: `題 ${name}`,
    schoolType: 'jhs',
    schoolYear,
    ...extra,
});
const CHAT = unit('chat', 2026);
const SENSOR = unit('sensor-control', 2026);
const KOSHIEN = unit('koshien', 2026, { schoolType: 'hs' });
const CHAT_2027 = unit('chat-2027', 2027, { replaces: { unit: 'chat', from: '2027-04-01' } });
const CHAT_2028 = unit('chat-2028', 2028, { replaces: { unit: 'chat-2027', from: '2028-04-01' } });

const catalog = (...units) => ({ schemaVersion: 2, units, upcoming: [], moved: [] });
const TWO = catalog(CHAT, SENSOR, KOSHIEN, CHAT_2027);
const THREE = catalog(CHAT, CHAT_2028, SENSOR, KOSHIEN, CHAT_2027);
const names = ({ front, previous }) => [front.map((u) => u.name), previous.map((u) => u.name)];

describe('standard assignment editions', () => {
    describe('the date in Japan', () => {
        test('changes at midnight in Japan', () => {
            expect(jstDate(Date.parse('2027-03-31T23:59:59.999+09:00'))).toBe('2027-03-31');
            expect(jstDate(Date.parse('2027-04-01T00:00:00+09:00'))).toBe('2027-04-01');
        });

        test('does not depend on the time zone of the device', () => {
            // 同じ瞬間を、別の時間帯の書き方で渡す。端末の時間帯で読む関数（getDate など）を使っていないことも見る
            expect(jstDate(new Date('2027-03-31T08:00:00-07:00'))).toBe('2027-04-01');
            expect(jstDate(new Date('2027-04-01T01:59:59+11:00'))).toBe('2027-03-31');
            const local = ['getFullYear', 'getMonth', 'getDate', 'getHours', 'getTimezoneOffset'].map((name) =>
                jest.spyOn(Date.prototype, name).mockImplementation(() => {
                    throw new Error(`${name} reads the time zone of the device`);
                }),
            );
            try {
                expect(jstDate(Date.parse('2027-04-01T00:00:00+09:00'))).toBe('2027-04-01');
            } finally {
                local.forEach((spy) => spy.mockRestore());
            }
        });

        test('?assignments_date shows another day without waiting for it', () => {
            const now = Date.parse('2026-12-29T12:00:00+09:00');
            expect(assignmentsDate('', now)).toBe('2026-12-29');
            expect(assignmentsDate('?tab=ruby&assignments_date=2027-04-01', now)).toBe('2027-04-01');
            expect(assignmentsDate('?assignments_date=tomorrow', now)).toBe('2026-12-29');
        });

        test.each(['', '2027-4-1', '2027-02-30', '2027-13-01', '2027-04-01T00:00', 'x'])(
            'ignores a date it cannot read (%s)',
            (value) => expect(assignmentsDateParam(`?assignments_date=${value}`)).toBeNull(),
        );
    });

    describe('arrangeUnits', () => {
        test('until March 31 the new edition is just below the unit it replaces', () => {
            expect(names(arrangeUnits(TWO, '2027-03-31'))).toEqual([
                ['chat', 'chat-2027', 'sensor-control', 'koshien'],
                [],
            ]);
        });

        test('from April 1 the new edition comes to the front', () => {
            expect(names(arrangeUnits(TWO, '2027-04-01'))).toEqual([
                ['chat-2027', 'sensor-control', 'koshien'],
                ['chat'],
            ]);
        });

        test('the previous editions are listed from the newest', () => {
            expect(names(arrangeUnits(THREE, '2028-03-31'))).toEqual([
                ['chat-2027', 'chat-2028', 'sensor-control', 'koshien'],
                ['chat'],
            ]);
            expect(names(arrangeUnits(THREE, '2028-04-01'))).toEqual([
                ['chat-2028', 'sensor-control', 'koshien'],
                ['chat-2027', 'chat'],
            ]);
        });

        test('keeps every unit and does not change the catalog', () => {
            const before = JSON.stringify(THREE);
            const { front, previous } = arrangeUnits(THREE, '2028-04-01');
            expect([...front, ...previous].map((u) => u.name).sort()).toEqual(THREE.units.map((u) => u.name).sort());
            expect(JSON.stringify(THREE)).toBe(before);
        });

        test('an old catalog without the new keys stays in its order', () => {
            const old = catalog({ name: 'b' }, { name: 'a' });
            expect(names(arrangeUnits(old, '2030-01-01'))).toEqual([['b', 'a'], []]);
            expect(arrangeUnits(null, '2030-01-01')).toEqual({ front: [], previous: [] });
        });

        test('does not lose a unit when the catalog is wrong', () => {
            const loop = catalog(
                unit('a', 2027, { replaces: { unit: 'b', from: '2027-04-01' } }),
                unit('b', 2027, { replaces: { unit: 'a', from: '2027-04-01' } }),
                unit('c', 2027, { replaces: { unit: 'gone', from: '2027-04-01' } }),
                unit('d', 2027, { replaces: { unit: 'c', from: '2027-04-01' } }),
                unit('e', 2028, { replaces: { unit: 'c', from: '2027-04-01' } }),
            );
            ['2027-03-31', '2027-04-01'].forEach((date) => {
                const { front, previous } = arrangeUnits(loop, date);
                expect([...front, ...previous].map((u) => u.name).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
            });
        });
    });

    describe('the links between the editions', () => {
        test('currentUnitName follows to the newest edition whose day has come', () => {
            expect(currentUnitName(THREE, 'chat', '2027-03-31')).toBe('chat');
            expect(currentUnitName(THREE, 'chat', '2027-04-01')).toBe('chat-2027');
            expect(currentUnitName(THREE, 'chat', '2028-04-01')).toBe('chat-2028');
            expect(currentUnitName(THREE, 'koshien', '2028-04-01')).toBe('koshien');
        });

        test('the new edition always tells the previous one, and the previous one tells the newest from its day', () => {
            expect(editionLinks(TWO, 'chat-2027', '2027-03-31')).toEqual({ newer: null, older: 'chat' });
            expect(editionLinks(TWO, 'chat', '2027-03-31')).toEqual({ newer: null, older: null });
            expect(editionLinks(TWO, 'chat', '2027-04-01')).toEqual({ newer: 'chat-2027', older: null });
            expect(editionLinks(THREE, 'chat', '2028-04-01')).toEqual({ newer: 'chat-2028', older: null });
            expect(editionLinks(THREE, 'chat-2027', '2028-04-01')).toEqual({ newer: 'chat-2028', older: 'chat' });
            expect(editionLinks(TWO, 'sensor-control', '2027-04-01')).toEqual({ newer: null, older: null });
        });
    });

    describe('the alias with the school year', () => {
        test('chat-2026 is chat', () => {
            expect(unitAlias(CHAT)).toBe('chat-2026');
            expect(resolveUnitName(TWO, 'chat-2026')).toBe('chat');
            expect(resolveUnitName(TWO, 'chat')).toBe('chat');
        });

        test('a name that ends with its year has no other alias', () => {
            expect(unitAlias(CHAT_2027)).toBeNull();
            expect(resolveUnitName(TWO, 'chat-2027')).toBe('chat-2027');
        });

        test('unknown names and units without a year have none', () => {
            expect(unitAlias({ name: 'old' })).toBeNull();
            expect(resolveUnitName(TWO, 'chat-2025')).toBeNull();
            expect(resolveUnitName(null, 'chat')).toBeNull();
        });
    });

    describe('catalogProblems', () => {
        test('finds nothing in a right catalog', () => {
            expect(catalogProblems(TWO)).toEqual([]);
            expect(catalogProblems(THREE)).toEqual([]);
        });

        const LONG = 'あ'.repeat(50);
        test.each([
            ['no school year', [{ ...CHAT, schoolYear: undefined }], 'chat: 年度が無い'],
            ['a school year as text', [{ ...CHAT, schoolYear: '2026' }], 'chat: 年度が無い'],
            ['the same title', [CHAT, { ...SENSOR, title: CHAT.title }], 'sensor-control: 題がほかの単元と同じ'],
            [
                'titles that are the same as a topic name',
                [
                    { ...CHAT, title: `${LONG}一` },
                    { ...SENSOR, title: `${LONG}二` },
                ],
                'chat: 題がほかの単元と同じ',
            ],
            [
                'a wrong date form',
                [CHAT, { ...CHAT_2027, replaces: { unit: 'chat', from: '2027/04/01' } }],
                '日付の形',
            ],
            [
                'a day that does not exist',
                [CHAT, { ...CHAT_2027, replaces: { unit: 'chat', from: '2027-02-30' } }],
                '日付の形',
            ],
            ['no date', [CHAT, { ...CHAT_2027, replaces: { unit: 'chat' } }], 'chat-2027: 前に出る日付の形が違う'],
            ['no unit to replace', [SENSOR, CHAT_2027], 'chat-2027: 代わりの相手が目録に無い'],
            [
                'itself',
                [{ ...CHAT_2027, replaces: { unit: 'chat-2027', from: '2027-04-01' } }],
                '代わりの相手が目録に無い',
            ],
            [
                'two units for one',
                [CHAT, CHAT_2027, unit('talk-2027', 2027, { replaces: { unit: 'chat', from: '2027-04-01' } })],
                'talk-2027: 同じ単元（chat）を 2 つが置きかえる',
            ],
            [
                'a name without the year',
                [CHAT, { ...CHAT_2027, name: 'chat-new' }],
                'chat-new: 名前の終わりが年度でない',
            ],
            [
                'a year that is not newer',
                [{ ...CHAT, schoolYear: 2027 }, CHAT_2027],
                'chat-2027: 年度が代わりの相手より新しくない',
            ],
            [
                'the day copied from the edition before',
                [CHAT, CHAT_2027, { ...CHAT_2028, replaces: { unit: 'chat-2027', from: '2027-04-01' } }],
                'chat-2028: 前に出る日が、代わりの相手の前に出る日より後でない',
            ],
            [
                'another school type',
                [CHAT, { ...CHAT_2027, schoolType: 'hs' }],
                'chat-2027: 学校の種類が代わりの相手と違う',
            ],
            [
                'a new edition without the day it comes to the front',
                [CHAT, unit('chat-2027', 2027)],
                'chat-2027: 前の年度版（chat）があるのに replaces が無い',
            ],
            ['an alias used as a name', [CHAT, unit('chat-2026', 2026)], 'chat: 別名（chat-2026）がほかの単元の名前'],
        ])('finds %s', (_label, units, message) => {
            expect(catalogProblems(catalog(...units)).join('\n')).toContain(message);
        });

        // 決まりのファイルは何も import しないので、トピックの名前の長さを写して持っている。ずれたらここで落ちる
        test('titles are the same exactly when their topic names are the same', () => {
            const long = 'あ'.repeat(200);
            const { length } = standardTopicName({ title: long });
            const found = (at) => {
                const other = `${long.slice(0, at)}い${long.slice(at + 1)}`;
                return catalogProblems(catalog({ ...CHAT, title: long }, { ...SENSOR, title: other })).length > 0;
            };
            expect([found(length - 1), found(length)]).toEqual([false, true]);
        });
    });

    // 静的なページ（assignments/src/pages/build.mjs）が、この決まりをページの中にそのまま入れられるように
    test('has no import, so that a page can embed it', () => {
        const source = fs.readFileSync(
            path.resolve(__dirname, '../../../src/lib/standard-assignment-editions.js'),
            'utf8',
        );
        expect(source).not.toMatch(/^\s*import\b|\brequire\(|\bimport\(/m);
        const embedded = new Function(`${source.replace(/^export /gm, '')}\nreturn arrangeUnits;`)();
        expect(names(embedded(TWO, '2027-04-01'))).toEqual(names(arrangeUnits(TWO, '2027-04-01')));
    });
});
