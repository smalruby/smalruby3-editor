/* eslint-env jest */
import {
    ANNOUNCEMENT_LABELS,
    ANNOUNCEMENT_OPENS,
    ANNOUNCEMENTS,
    MAX_ANNOUNCEMENTS,
    MAX_BODY_LENGTH,
    validateAnnouncement,
    visibleAnnouncements,
} from '../../../../src/lib/lessons/announcements';
import {
    ANNOUNCEMENTS_SEEN_STORAGE_KEY,
    loadSeenAnnouncements,
    markAnnouncementSeen,
} from '../../../../src/lib/lessons/announcements-seen';

const text = (id, defaultMessage) => ({ id, defaultMessage });

const site = (props = {}) => ({
    id: 'site',
    kind: 'worksheet',
    label: ANNOUNCEMENT_LABELS.MATERIAL,
    opens: ANNOUNCEMENT_OPENS.SITE,
    url: 'https://example.com/',
    image: null,
    period: null,
    audience: null,
    date: null,
    title: text('site.title', '仮の題'),
    note: text('site.note', '仮の一言'),
    body: null,
    from: null,
    ...props,
});

const letter = (props = {}) =>
    site({
        id: 'letter',
        kind: 'message',
        label: ANNOUNCEMENT_LABELS.MESSAGE,
        opens: ANNOUNCEMENT_OPENS.WINDOW,
        url: null,
        date: '2026-12-01',
        body: text('letter.body', '仮の本文'),
        from: text('letter.from', '仮の名前'),
        ...props,
    });

const NOON = new Date('2026-12-26T12:00:00+09:00');
const idsOf = (list, options = {}) =>
    visibleAnnouncements(list, { now: NOON, locale: 'ja', inClass: false, ...options }).map((a) => a.id);

describe('the announcements in the data (#5150)', () => {
    test('has no more than 4 cards', () => {
        expect(MAX_ANNOUNCEMENTS).toBe(4);
        expect(ANNOUNCEMENTS.length).toBeLessThanOrEqual(MAX_ANNOUNCEMENTS);
    });

    test('the book opens its page with the cover, the worksheets open another site (#5151)', () => {
        const byId = Object.fromEntries(ANNOUNCEMENTS.map((a) => [a.id, a]));
        expect(byId['kirakira-ruby']).toMatchObject({
            label: 'author-book',
            opens: 'page',
            url: 'https://smalruby.app/guide/kirakira-ruby/',
        });
        expect(byId['kirakira-ruby'].image).toEqual(expect.any(String));
        expect(byId['standard-assignments']).toMatchObject({ label: 'material', opens: 'site' });
    });
});

describe('visibleAnnouncements (#5150)', () => {
    test('shows a card without a period or an audience to everyone', () => {
        expect(idsOf([site()])).toEqual(['site']);
        expect(idsOf([site()], { locale: 'en', inClass: true })).toEqual(['site']);
    });

    test('shows a card from the first day to the end of the last day in Japan time', () => {
        const list = [site({ period: { start: '2026-12-24', end: '2026-12-27' } })];
        const at = (now) => idsOf(list, { now: new Date(now) });
        expect(at('2026-12-23T23:59:59+09:00')).toEqual([]);
        expect(at('2026-12-24T00:00:00+09:00')).toEqual(['site']);
        expect(at('2026-12-27T23:59:59+09:00')).toEqual(['site']);
        expect(at('2026-12-28T00:00:00+09:00')).toEqual([]);
    });

    test('the period can have only the start or only the end', () => {
        expect(idsOf([site({ period: { start: '2026-12-27', end: null } })])).toEqual([]);
        expect(idsOf([site({ period: { start: '2026-12-26', end: null } })])).toEqual(['site']);
        expect(idsOf([site({ period: { start: null, end: '2026-12-25' } })])).toEqual([]);
        expect(idsOf([site({ period: { start: null, end: '2026-12-26' } })])).toEqual(['site']);
    });

    test('can be limited to some languages', () => {
        const list = [site({ audience: { locales: ['ja', 'ja-Hira'], inClass: null } })];
        expect(idsOf(list, { locale: 'ja-Hira' })).toEqual(['site']);
        expect(idsOf(list, { locale: 'en' })).toEqual([]);
    });

    test('can be limited to those in a class, or to those not in a class', () => {
        const inClass = [site({ audience: { locales: null, inClass: true } })];
        const outOfClass = [site({ audience: { locales: null, inClass: false } })];
        expect(idsOf(inClass, { inClass: true })).toEqual(['site']);
        expect(idsOf(inClass, { inClass: false })).toEqual([]);
        expect(idsOf(outOfClass, { inClass: true })).toEqual([]);
        expect(idsOf(outOfClass, { inClass: false })).toEqual(['site']);
    });
});

describe('validateAnnouncement (#5150)', () => {
    test('accepts a link and a message', () => {
        expect(validateAnnouncement(site())).toEqual([]);
        expect(validateAnnouncement(site({ opens: ANNOUNCEMENT_OPENS.PAGE }))).toEqual([]);
        expect(validateAnnouncement(letter())).toEqual([]);
    });

    test('an image is an imported file (a path on this site) or an https URL (#5151)', () => {
        ['static/assets/cover.jpg', '/static/assets/cover.jpg', 'https://example.com/a.png'].forEach((image) =>
            expect({ image, errors: validateAnnouncement(site({ image })) }).toEqual({ image, errors: [] }),
        );
        ['', 'http://example.com/a.png', '//example.com/a.png', 'javascript:alert(1)'].forEach((image) =>
            expect({ image, errors: validateAnnouncement(site({ image })) }).toEqual({ image, errors: ['image'] }),
        );
    });

    test('a link needs a URL, and a message needs the text, the name and the date', () => {
        expect(validateAnnouncement(site({ url: null }))).toEqual(['url']);
        expect(validateAnnouncement(letter({ url: 'https://example.com/' }))).toEqual(['url']);
        expect(validateAnnouncement(letter({ body: null, from: null, date: null }))).toEqual([
            'body',
            'from',
            'date',
        ]);
        expect(validateAnnouncement(letter({ date: '2026-13-01' }))).toEqual(['date']);
        expect(validateAnnouncement(letter({ date: '2026-02-30' }))).toEqual(['date']);
    });

    test('the text of a message is up to 200 characters', () => {
        expect(MAX_BODY_LENGTH).toBe(200);
        const body = (length) => letter({ body: text('letter.body', 'あ'.repeat(length)) });
        expect(validateAnnouncement(body(200))).toEqual([]);
        expect(validateAnnouncement(body(201))).toEqual(['body']);
    });

    test('rejects an unknown label, destination, period or audience', () => {
        expect(validateAnnouncement(site({ label: 'other' }))).toEqual(['label']);
        expect(validateAnnouncement(site({ opens: 'other' }))).toEqual(['opens']);
        expect(validateAnnouncement(site({ period: { start: '2026/12/24', end: null } }))).toEqual(['period']);
        expect(validateAnnouncement(site({ period: { start: '2026-12-27', end: '2026-12-24' } }))).toEqual([
            'period',
        ]);
        expect(validateAnnouncement(site({ audience: { locales: ['jp'], inClass: null } }))).toEqual(['audience']);
        expect(validateAnnouncement(site({ audience: { locales: null, inClass: 'yes' } }))).toEqual(['audience']);
        // 何も絞らない相手は、項目の名前の書き誤りとみなす
        expect(validateAnnouncement(site({ audience: { locale: ['ja'] } }))).toEqual(['audience']);
    });
});

describe('the cards already pressed (#5150)', () => {
    beforeEach(() => window.localStorage.clear());

    test('remembers a pressed card on the device', () => {
        expect(loadSeenAnnouncements()).toEqual([]);
        expect(markAnnouncementSeen('a')).toBe(true);
        expect(markAnnouncementSeen('b')).toBe(true);
        expect(markAnnouncementSeen('a')).toBe(true);
        expect(loadSeenAnnouncements()).toEqual(['a', 'b']);
    });

    test('does not fail when the record is broken or the device keeps nothing', () => {
        window.localStorage.setItem(ANNOUNCEMENTS_SEEN_STORAGE_KEY, '{broken');
        expect(loadSeenAnnouncements()).toEqual([]);
        window.localStorage.setItem(ANNOUNCEMENTS_SEEN_STORAGE_KEY, '{"a":1}');
        expect(loadSeenAnnouncements()).toEqual([]);
        expect(loadSeenAnnouncements(null)).toEqual([]);
        expect(markAnnouncementSeen('a', null)).toBe(false);
        const full = {
            getItem: () => null,
            setItem: () => {
                throw new Error('QuotaExceededError');
            },
        };
        expect(markAnnouncementSeen('a', full)).toBe(false);
    });
});
