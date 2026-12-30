/* eslint-env jest */
import fs from 'fs';
import path from 'path';
import {
    ANNOUNCEMENT_KINDS,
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

// 画像の import は、テストでは決まった文字に置きかわる。webpack が返す形（同じサイトの相対の URL）にそろえる
jest.mock('../../../../src/lib/lessons/images/announcement-takao.png', () => '/static/assets/announcement-takao.png');

const text = (id, defaultMessage) => ({ id, defaultMessage });

const site = (props = {}) => ({
    id: 'site',
    kind: 'worksheet',
    label: ANNOUNCEMENT_LABELS.MATERIAL,
    opens: ANNOUNCEMENT_OPENS.SITE,
    url: 'https://example.com/',
    image: null,
    imageFocus: null,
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

// PNG に入っている塊の名前（撮影の情報などが残っていないかを見る）
const pngChunks = (file) => {
    const chunks = [];
    for (let at = 8; at < file.length; at += file.readUInt32BE(at) + 12) {
        chunks.push(file.toString('latin1', at + 4, at + 8));
    }
    return chunks;
};

describe('the announcements in the data (#5150)', () => {
    test('has no more than 4 cards', () => {
        expect(MAX_ANNOUNCEMENTS).toBe(4);
        expect(ANNOUNCEMENTS.length).toBeLessThanOrEqual(MAX_ANNOUNCEMENTS);
    });

    test('the book opens its page with the cover, the worksheets open the worksheets (#5151, #5703)', () => {
        const byId = Object.fromEntries(ANNOUNCEMENTS.map((a) => [a.id, a]));
        expect(byId['kirakira-ruby']).toMatchObject({
            label: 'author-book',
            opens: 'page',
            url: 'https://smalruby.app/guide/kirakira-ruby/',
        });
        expect(byId['kirakira-ruby'].image).toEqual(expect.any(String));
        expect(byId['standard-assignments']).toMatchObject({ label: 'material', opens: 'worksheet' });
    });

    test('the programming site of Kairyudo is introduced with its picture and the name of the company (#5166)', () => {
        const site = ANNOUNCEMENTS.find((a) => a.id === 'kairyudo-twoway-web');
        expect(site).toMatchObject({
            label: 'intro',
            opens: 'site',
            url: 'https://www.kairyudo.co.jp/contents/02_chu/gijutsu/r7/twowayweb/',
            image: expect.any(String),
            period: null,
            audience: null,
        });
        expect(site.title.defaultMessage).toBe('やってみよう！プログラミング');
        expect(site.note.defaultMessage).toBe('チャットアプリづくりを、ブラウザでためせるよ');
        expect(site.from.defaultMessage).toBe('開隆堂出版');
        expect(validateAnnouncement(site)).toEqual([]);
    });

    // 教科書会社のページは、スモウルビーに特化した次の 1 つだけを載せてよい（.claude/rules/education-content.md）
    test('the only card that goes to a textbook publisher is the page made for Smalruby (#5166)', () => {
        const ALLOWED = 'https://www.kairyudo.co.jp/contents/02_chu/gijutsu/r7/twowayweb/';
        const textbooks = ANNOUNCEMENTS.filter((a) => a.kind === ANNOUNCEMENT_KINDS.TEXTBOOK);
        expect(textbooks.map((a) => a.url)).toEqual([ALLOWED]);
        const otherHosts = ANNOUNCEMENTS.filter((a) => a.url && a.url !== ALLOWED).map(
            (a) => new URL(a.url).hostname,
        );
        expect([...new Set(otherHosts)]).toEqual(['smalruby.app']);
    });

    test('only the wide picture of the site fills its frame, around the blocks (#5703)', () => {
        const focused = ANNOUNCEMENTS.filter((a) => a.imageFocus !== null);
        expect(focused.map((a) => [a.id, a.imageFocus])).toEqual([['kairyudo-twoway-web', '38% 50%']]);
    });

    test('the picture of the site is small and has no metadata (#5166)', () => {
        const file = fs.readFileSync(
            path.resolve(__dirname, '../../../../src/lib/lessons/images/kairyudo-twoway-web.png'),
        );
        expect([...new Set(pngChunks(file))]).toEqual(['IHDR', 'IDAT', 'IEND']);
        expect(file.readUInt32BE(16)).toBe(360);
    });

    test('the message from the developer opens in a window, with no end and for everyone (#5152)', () => {
        const message = ANNOUNCEMENTS.find((a) => a.id === 'takao');
        expect(message).toMatchObject({
            kind: 'message',
            label: 'message',
            opens: 'window',
            url: null,
            image: '/static/assets/announcement-takao.png',
            period: null,
            audience: null,
            date: '2026',
        });
        expect(validateAnnouncement(message)).toEqual([]);
    });

    test('the picture of the developer is a small circle without metadata (#5152)', () => {
        const file = fs.readFileSync(
            path.resolve(__dirname, '../../../../src/lib/lessons/images/announcement-takao.png'),
        );
        expect([...new Set(pngChunks(file))]).toEqual(['IHDR', 'IDAT', 'IEND']);
        // 窓での幅 90px の 2 倍。円の外を透明にするので、透明度を持つ色の形（6 = RGBA）にする
        expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([180, 180]);
        expect(file[25]).toBe(6);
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

    test('the focus of an image is two percentages, and needs an image (#5703)', () => {
        const image = 'https://example.com/a.png';
        expect(validateAnnouncement(site({ image, imageFocus: '38% 50%' }))).toEqual([]);
        expect(validateAnnouncement(site({ image, imageFocus: '101% 50%' }))).toEqual(['imageFocus']);
        expect(validateAnnouncement(site({ image, imageFocus: 'left' }))).toEqual(['imageFocus']);
        expect(validateAnnouncement(site({ imageFocus: '38% 50%' }))).toEqual(['imageFocus']);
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

    test('the date of a message can be only the year, but the period needs the days (#5152)', () => {
        expect(validateAnnouncement(letter({ date: '2026' }))).toEqual([]);
        expect(validateAnnouncement(letter({ date: '26' }))).toEqual(['date']);
        expect(validateAnnouncement(letter({ date: '2026-12' }))).toEqual(['date']);
        expect(validateAnnouncement(site({ period: { start: '2026', end: null } }))).toEqual(['period']);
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
