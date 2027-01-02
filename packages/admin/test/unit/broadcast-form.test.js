import {
    broadcastPeriodLabel,
    buildBroadcast,
    findSameBroadcast,
    jstDate,
    parseGuidePath
} from '../../src/lib/broadcast-form.js';

const NOW = Date.parse('2026-12-24T03:00:00.000Z'); // 日本時間 12/24 12:00
const form = {
    category: 'important',
    title: ' クラス管理が止まります ',
    message: ' 22:00 から 1 時間です。 ',
    startDate: '2026-12-24',
    endDate: '2026-12-27',
    guide: ''
};

describe('buildBroadcast', () => {
    test('日本時間の始まりの日の 0 時から、終わりの日の終わりまでにする', () => {
        const {errors, payload} = buildBroadcast(form, NOW);
        expect(errors).toEqual({});
        expect(payload).toEqual({
            category: 'important',
            title: 'クラス管理が止まります',
            message: '22:00 から 1 時間です。',
            startsAt: '2026-12-23T15:00:00.000Z',
            endsAt: '2026-12-27T15:00:00.000Z'
        });
    });

    test('1 日だけのお知らせを送れる', () => {
        const {payload} = buildBroadcast({...form, endDate: '2026-12-24'}, NOW);
        expect(payload.endsAt).toBe('2026-12-24T15:00:00.000Z');
    });

    test.each([
        ['種類が無い', {category: ''}, 'category'],
        ['題が空白だけ', {title: '  '}, 'title'],
        ['題が 40 文字を超える', {title: 'あ'.repeat(41)}, 'title'],
        ['本文が空', {message: ''}, 'message'],
        ['本文が 1000 文字を超える', {message: 'あ'.repeat(1001)}, 'message'],
        ['始まりの日が無い', {startDate: ''}, 'startDate'],
        ['終わりの日が無い', {endDate: ''}, 'endDate'],
        ['終わりが始まりより前', {startDate: '2026-12-28'}, 'endDate'],
        ['終わりの日が過ぎている', {startDate: '2026-12-20', endDate: '2026-12-23'}, 'endDate'],
        ['使い方のページでない', {guide: 'https://example.com/guide/a/'}, 'guide']
    ])('%s と送れない', (_name, change, field) => {
        const {errors, payload} = buildBroadcast({...form, ...change}, NOW);
        expect(Object.keys(errors)).toEqual([field]);
        expect(payload).toBeNull();
    });

    test('使い方のページを行き先にできる', () => {
        const {payload} = buildBroadcast({...form, guide: '/guide/first-screen/'}, NOW);
        expect(payload.link).toEqual({kind: 'guide', path: '/guide/first-screen/'});
    });
});

describe('parseGuidePath', () => {
    test.each([
        ['/guide/first-screen/', '/guide/first-screen/'],
        ['/guide/first-screen', '/guide/first-screen/'],
        [' https://smalruby.app/guide/first-screen/ ', '/guide/first-screen/'],
        ['/guide/', null],
        ['/guide/../admin/', null],
        ['//example.com/guide/a/', null],
        ['https://smalruby.app.example.com/guide/a/', null],
        ['/guide/a/?x=1', null]
    ])('%s → %s', (input, expected) => {
        expect(parseGuidePath(input)).toBe(expected);
    });
});

test('jstDate は端末の時差によらず日本の日付を返す', () => {
    expect(jstDate(Date.parse('2026-12-24T14:59:59.999Z'))).toBe('2026-12-24');
    expect(jstDate(Date.parse('2026-12-24T15:00:00.000Z'))).toBe('2026-12-25');
});

test('broadcastPeriodLabel は、終わりの日を含めた期間を出す', () => {
    expect(broadcastPeriodLabel({
        startsAt: '2026-12-23T15:00:00.000Z', endsAt: '2026-12-27T15:00:00.000Z'
    })).toBe('2026/12/24〜2026/12/27');
});

describe('findSameBroadcast', () => {
    const {payload} = buildBroadcast(form, NOW);
    const row = {...payload, body: payload.message, notificationId: 'a', state: 'active'};

    test('出ている同じ題と本文を見つける', () => {
        expect(findSameBroadcast([row], payload)).toBe(row);
        expect(findSameBroadcast([{...row, body: 'ほか'}], payload)).toBeUndefined();
    });

    test('終わった・取り消したものは数えない', () => {
        expect(findSameBroadcast([{...row, state: 'canceled'}, {...row, state: 'ended'}], payload)).toBeUndefined();
    });
});
