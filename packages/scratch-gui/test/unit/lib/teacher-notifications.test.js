/* eslint-env jest */
/**
 * お知らせセンターの計算（#5981）: 2 種類のお知らせを 1 つの並びにする・見出しに分ける・5 件の枠・ページ・
 * 未読の数・帯に出すもの・行き先。
 */
import {
    bannerNotifications,
    classroomTargetState,
    mergeNotifications,
    notificationPage,
    notificationTarget,
    panelSections,
    unreadCountOf,
} from '../../../src/lib/teacher-notifications.js';

const personal = (id, over = {}) => ({
    notificationId: id,
    type: 'admin_message',
    title: id,
    body: '',
    link: null,
    readAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    ...over,
});
const broadcast = (id, over = {}) => ({
    notificationId: id,
    category: 'news',
    title: id,
    body: '',
    link: null,
    startsAt: '2027-01-01T00:00:00.000Z',
    endsAt: '2027-02-01T00:00:00.000Z',
    readAt: null,
    dismissedAt: null,
    createdAt: '2026-12-20T00:00:00.000Z',
    ...over,
});
const NOW = Date.parse('2027-01-10T00:00:00.000Z');
const merge = (personals, broadcasts, now = NOW) => mergeNotifications({ personal: personals, broadcasts, now });
const ids = (items) => items.map((n) => n.notificationId);
const shape = (sections) => sections.map((s) => [s.category, ids(s.items)]);
const day = (n) => `2027-01-${String(n).padStart(2, '0')}T00:00:00.000Z`;

describe('mergeNotifications', () => {
    test('見出しの順は、大事なお知らせ → 新しいこと → あなたへ。未読を先にしない', () => {
        const items = merge(
            [personal('p1')],
            [
                broadcast('n1'),
                broadcast('i1', { category: 'important', readAt: day(2) }),
                broadcast('i2', { category: 'important', startsAt: '2026-12-31T00:00:00.000Z' }),
            ],
        );
        expect(ids(items)).toEqual(['i1', 'i2', 'n1', 'p1']);
    });

    test('全員へは出し始めた日、個別は作った日の新しい順。同じなら作った日、次に id の大きい順', () => {
        const items = merge(
            [personal('p-old'), personal('p-new', { createdAt: day(5) })],
            [
                broadcast('a', { startsAt: day(1), createdAt: day(9) }),
                broadcast('b', { startsAt: day(3) }),
                broadcast('c', { startsAt: day(1), createdAt: day(1) }),
                broadcast('d', { startsAt: day(1), createdAt: day(1) }),
            ],
        );
        expect(ids(items)).toEqual(['b', 'a', 'd', 'c', 'p-new', 'p-old']);
    });

    test('終わりの日を過ぎたものは外す（終わりの時刻ちょうどは、もう出さない）。無ければ出す', () => {
        const items = merge(null, [
            broadcast('ended', { endsAt: day(9) }),
            broadcast('now', { endsAt: day(10) }),
            broadcast('later', { endsAt: '2027-01-10T00:00:00.001Z' }),
        ]);
        expect(ids(items)).toEqual(['later']);
    });

    test('知らない種類の全員へのお知らせは出さない。読めていない分は無いものとして数える', () => {
        expect(ids(merge([personal('p')], [broadcast('x', { category: 'later-kind' })]))).toEqual(['p']);
        expect(merge(null, null)).toEqual([]);
    });
});

describe('panelSections', () => {
    const many = (n, prefix, category) =>
        Array.from({ length: n }, (_, i) =>
            category === 'personal'
                ? personal(`${prefix}${9 - i}`, { createdAt: day(20 - i) })
                : broadcast(`${prefix}${9 - i}`, { category, startsAt: day(9 - i) }),
        );

    test('中身の無い見出しは出さない', () => {
        expect(shape(panelSections(merge([personal('p1')], [])))).toEqual([['personal', ['p1']]]);
        expect(panelSections([])).toEqual([]);
    });

    test('5 件まで。中身のある見出しに 1 件ずつ取ってから、上の見出しから詰める', () => {
        const items = merge(many(3, 'p', 'personal'), [...many(6, 'i', 'important'), ...many(2, 'n', 'news')]);
        expect(shape(panelSections(items))).toEqual([
            ['important', ['i9', 'i8', 'i7']],
            ['news', ['n9']],
            ['personal', ['p9']],
        ]);
    });

    test('上の見出しが少なければ、下の見出しに回る', () => {
        const items = merge(many(6, 'p', 'personal'), [...many(1, 'i', 'important'), ...many(2, 'n', 'news')]);
        expect(shape(panelSections(items))).toEqual([
            ['important', ['i9']],
            ['news', ['n9', 'n8']],
            ['personal', ['p9', 'p8']],
        ]);
    });
});

describe('notificationPage', () => {
    const items = merge(
        Array.from({ length: 12 }, (_, i) => personal(`p${String(i).padStart(2, '0')}`)),
        [broadcast('i', { category: 'important' })],
    );

    test('見出しの順に並べてから 10 件ずつ分け、ページごとに見出しを付ける', () => {
        const first = notificationPage(items, 0);
        expect([first.page, first.totalPages]).toEqual([0, 2]);
        expect(first.sections.map((s) => [s.category, s.items.length])).toEqual([
            ['important', 1],
            ['personal', 9],
        ]);
        expect(notificationPage(items, 1).sections.map((s) => [s.category, s.items.length])).toEqual([
            ['personal', 3],
        ]);
    });

    test('0 件でも 1 ページ。見ていたページが無くなったら最後のページ', () => {
        expect(notificationPage([], 0)).toEqual({ page: 0, totalPages: 1, sections: [] });
        expect(notificationPage(items, 7).page).toBe(1);
    });
});

describe('unreadCountOf / bannerNotifications', () => {
    test('未読の数は、全員へと個別を合わせて数える', () => {
        expect(unreadCountOf(merge([personal('a'), personal('b', { readAt: day(1) })], [broadcast('c')]))).toBe(2);
    });

    test('帯に出すのは、閉じていない大事なお知らせのいちばん新しいもの。読んでいても出す。残りの数も返す', () => {
        const items = merge(
            [personal('p')],
            [
                broadcast('n'),
                broadcast('closed', { category: 'important', startsAt: day(8), dismissedAt: day(8) }),
                broadcast('new', { category: 'important', startsAt: day(7), readAt: day(8) }),
                broadcast('old', { category: 'important', startsAt: day(2) }),
            ],
        );
        const banner = bannerNotifications(items);
        expect([banner.notification.notificationId, banner.others]).toEqual(['new', 1]);
        expect(bannerNotifications(merge([personal('p')], [broadcast('n')]))).toEqual({
            notification: null,
            others: 0,
        });
    });
});

describe('notificationTarget', () => {
    test.each([
        ['課題', { type: 'admin_message', link: { kind: 'classroom', classroomId: 'c1' } }, 'classroom'],
        ['共有のすすめ', { type: 'share_suggestion', link: { kind: 'classroom', classroomId: 'c1' } }, 'share'],
        ['推薦', { link: { kind: 'shared-mine', sharedId: 's1' } }, 'post'],
        ['行き先なし', { link: null }, null],
        ['知らない行き先', { link: { kind: 'later-kind' } }, null],
        ['id の無い課題', { link: { kind: 'classroom' } }, null],
    ])('%s', (_name, item, kind) => {
        const target = notificationTarget(item);
        expect(target ? target.kind : null).toBe(kind);
    });

    test('使い方のページは /guide/ の中だけ。ほかの所へは行かせない', () => {
        const href = (path) => {
            const target = notificationTarget({ link: { kind: 'guide', path } });
            return target && target.href;
        };
        expect(href('/guide/classroom/')).toBe('https://smalruby.app/guide/classroom/');
        for (const path of [
            'https://example.com/guide/',
            '//example.com/guide/',
            '/guide/../admin/',
            '/guide//example.com/',
            '/other/',
            undefined,
        ]) {
            expect(href(path)).toBeNull();
        }
    });
});

describe('classroomTargetState', () => {
    const lists = (over = {}) => ({
        classrooms: [
            { classroomId: 'c1', groupId: 'g1' },
            { classroomId: 'c2', groupId: 'g2' },
            { classroomId: 'c3', groupId: 'notMine' },
            { classroomId: 'legacy' },
        ],
        archivedClassrooms: [{ classroomId: 'old', groupId: 'g1' }],
        classroomsListed: true,
        groups: [{ groupId: 'g1' }, { groupId: 'g2', status: 'archived' }],
        groupsKnown: true,
        ...over,
    });

    test.each([
        ['c1', 'ok'],
        ['legacy', 'ok'],
        ['gone', 'notFound'],
        ['old', 'archived'],
        ['c2', 'classArchived'],
        // 課題だけの共同の先生: 課題は一覧に出るが、そのクラスは出ない。
        ['c3', 'ok'],
    ])('%s → %s', (id, state) => {
        expect(classroomTargetState(id, lists())).toBe(state);
    });

    test('課題の一覧か、その課題のクラスの一覧を読めていなければ、分からない', () => {
        expect(classroomTargetState('c1', lists({ classroomsListed: false }))).toBe('unknown');
        expect(classroomTargetState('c1', lists({ groupsKnown: false }))).toBe('unknown');
        expect(classroomTargetState('legacy', lists({ groupsKnown: false }))).toBe('ok');
    });
});
