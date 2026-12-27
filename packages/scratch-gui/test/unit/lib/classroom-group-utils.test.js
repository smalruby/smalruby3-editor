import {
    buildAssignmentSections,
    buildSidebarSections,
    compareLessonOrder,
} from '../../../src/lib/classroom-group-utils';

describe('buildSidebarSections', () => {
    const groups = [
        { groupId: 'g1', name: '2年1組', year: 2026, status: 'active' },
        { groupId: 'g2', name: '2年2組', year: 2026, status: 'active' },
        { groupId: 'g-old', name: '1年1組', year: 2025, status: 'active' },
        { groupId: 'g-arch', name: '旧クラス', year: 2024, status: 'archived' },
    ];
    const classrooms = [
        { classroomId: 'c1', className: '2年1組', assignmentName: '第2回', groupId: 'g1', createdAt: '2026-05-01' },
        { classroomId: 'c2', className: '2年1組', assignmentName: '第1回', groupId: 'g1', createdAt: '2026-04-01' },
        { classroomId: 'c3', className: 'ばら', assignmentName: 'x', groupId: null, createdAt: '2026-04-01' },
        { classroomId: 'c4', className: 'あか', assignmentName: 'y', createdAt: '2026-04-01' },
        { classroomId: 'c5', className: '旧', assignmentName: 'z', groupId: 'g-arch', createdAt: '2026-04-01' },
    ];

    test('groups come first (year desc, name asc), then className sections', () => {
        const sections = buildSidebarSections(classrooms, groups);
        expect(sections.map((s) => s.kind)).toEqual([
            'group',
            'group',
            'group',
            'className',
            'className',
            'className',
        ]);
        expect(sections[0].groupId).toBe('g1');
        expect(sections[1].groupId).toBe('g2');
        expect(sections[2].groupId).toBe('g-old');
    });

    test('classes inside a group are sorted by assignment name', () => {
        const sections = buildSidebarSections(classrooms, groups);
        expect(sections[0].classrooms.map((c) => c.classroomId)).toEqual(['c2', 'c1']);
    });

    test('empty active groups are still shown', () => {
        const sections = buildSidebarSections(classrooms, groups);
        const g2 = sections.find((s) => s.groupId === 'g2');
        expect(g2.classrooms).toEqual([]);
    });

    test('classes of an archived group fall back to className sections', () => {
        const sections = buildSidebarSections(classrooms, groups);
        expect(sections.some((s) => s.kind === 'group' && s.groupId === 'g-arch')).toBe(false);
        const fallback = sections.find((s) => s.kind === 'className' && s.className === '旧');
        expect(fallback.classrooms.map((c) => c.classroomId)).toEqual(['c5']);
    });

    test('className sections are sorted by Japanese collation', () => {
        const sections = buildSidebarSections(classrooms, groups).filter((s) => s.kind === 'className');
        expect(sections.map((s) => s.className)).toEqual(['あか', 'ばら', '旧']);
    });

    test('handles empty inputs', () => {
        expect(buildSidebarSections([], [])).toEqual([]);
        expect(buildSidebarSections(null, null)).toEqual([]);
    });
});

describe('compareLessonOrder (#4140)', () => {
    const key = (over) => ({ date: '2026-12-10', number: Infinity, name: '', made: 0, id: '', ...over });
    const sorted = (kind, list) =>
        list
            .slice()
            .sort((a, b) => compareLessonOrder(kind, a, b))
            .map((k) => k.id);

    test('upcoming: date, session number, name, then the id, all ascending', () => {
        const list = [
            key({ id: 'z', name: 'あ', date: '2026-12-11' }),
            key({ id: 'b', name: 'い', made: 1 }),
            key({ id: 'a', name: 'い', made: 1 }),
            key({ id: 'c', name: 'う', number: 1 }),
            key({ id: 'd', name: 'あ', made: 9 }),
        ];
        expect(sorted('upcoming', list)).toEqual(['c', 'd', 'a', 'b', 'z']);
    });

    test('past: the same keys, all the other way', () => {
        const list = [
            key({ id: 'z', name: 'あ', date: '2026-12-11' }),
            key({ id: 'b', name: 'い', made: 1 }),
            key({ id: 'a', name: 'い', made: 1 }),
            key({ id: 'c', name: 'う', number: 1 }),
            key({ id: 'd', name: 'あ', made: 9 }),
        ];
        expect(sorted('past', list)).toEqual(['z', 'b', 'a', 'd', 'c']);
    });

    test('undecided: session number, the time made, then the id (not the name)', () => {
        const list = [
            key({ id: 'b', name: 'あ', made: 2 }),
            key({ id: 'y', name: 'い', made: 1 }),
            key({ id: 'x', name: 'う', made: 1 }),
            key({ id: 'n', name: 'え', number: 3, made: 5 }),
        ];
        expect(sorted('undecided', list)).toEqual(['n', 'x', 'y', 'b']);
    });
});

describe('buildAssignmentSections', () => {
    const local = (y, m, d, s = 0) => new Date(y, m - 1, d, 9, 0, s).toISOString();
    // 今日 = 2026-12-14（利用者の時間帯）。
    const now = new Date(2026, 11, 14, 8, 45).getTime();
    const ids = (list) => list.map((c) => c.classroomId);

    test('the order of the student list: today, past newest first, then the upcoming ones (#3809)', () => {
        const sections = buildAssignmentSections(
            [
                { classroomId: 'd7', topic: 't', sortDate: local(2026, 12, 7) },
                { classroomId: 'd21', topic: 't', sortDate: local(2026, 12, 21) },
                { classroomId: 'd14', topic: 't', sortDate: local(2026, 12, 14) },
                { classroomId: 'und', topic: 't', sortDate: local(2026, 12, 1), lessonDateUndecided: true },
                { classroomId: 'd1', topic: 't', sortDate: local(2026, 12, 1) },
            ],
            ['t'],
            { now },
        );
        expect(sections.map((s) => s.topic)).toEqual(['t']);
        expect(ids(sections[0].current)).toEqual(['d14', 'd7', 'd1']);
        expect(ids(sections[0].later)).toEqual(['d21', 'und']);
        // classrooms は上から全部（今日・過ぎた課題・これからの課題）。
        expect(ids(sections[0].classrooms)).toEqual(['d14', 'd7', 'd1', 'd21', 'und']);
    });

    test('the pinned assignment comes first even when its lesson date is another day', () => {
        const sections = buildAssignmentSections(
            [
                { classroomId: 'd7', sortDate: local(2026, 12, 7) },
                { classroomId: 'd14', sortDate: local(2026, 12, 14) },
                { classroomId: 'd21', sortDate: local(2026, 12, 21) },
            ],
            [],
            { now, todayId: 'd21' },
        );
        expect(ids(sections[0].current)).toEqual(['d21', 'd14', 'd7']);
        expect(sections[0].later).toEqual([]);
    });

    describe('no 📌 and no lesson today: the current assignment comes first like the student band (#4364)', () => {
        // 生徒の一覧は、いまの課題（いちばん近い授業日の課題）を帯（いちばん上）に出す。先生の［授業］も
        // いまの課題をいちばん上に置き、同じ日のほかの課題の上下を生徒の一覧とそろえる。
        const numberOf = { s1: 1, s2: 2, s3: 3 };

        test('a past day: the current one (the smallest session) first, the rest of the day newest first', () => {
            const sections = buildAssignmentSections(
                [
                    { classroomId: 's1', sortDate: local(2026, 12, 10) },
                    { classroomId: 's2', sortDate: local(2026, 12, 10) },
                    { classroomId: 's3', sortDate: local(2026, 12, 10) },
                    { classroomId: 'd7', sortDate: local(2026, 12, 7) },
                    { classroomId: 'd21', sortDate: local(2026, 12, 21) },
                ],
                [],
                { now, numberOf, currentId: 's1' },
            );
            expect(ids(sections[0].current)).toEqual(['s1', 's3', 's2', 'd7']);
            expect(ids(sections[0].later)).toEqual(['d21']);
        });

        test('a later day: the current one goes up from「これからの課題」, the rest of the day stays there', () => {
            const sections = buildAssignmentSections(
                [
                    { classroomId: 'd7', sortDate: local(2026, 12, 7) },
                    { classroomId: 's2', sortDate: local(2026, 12, 15) },
                    { classroomId: 's1', sortDate: local(2026, 12, 15) },
                ],
                [],
                { now, numberOf, currentId: 's1' },
            );
            expect(ids(sections[0].current)).toEqual(['s1', 'd7']);
            expect(ids(sections[0].later)).toEqual(['s2']);
        });

        test('a lesson today keeps the order of today (the current one is already first)', () => {
            const sections = buildAssignmentSections(
                [
                    { classroomId: 's2', sortDate: local(2026, 12, 14) },
                    { classroomId: 's1', sortDate: local(2026, 12, 14) },
                    { classroomId: 'd7', sortDate: local(2026, 12, 7) },
                ],
                [],
                { now, numberOf, currentId: 's1' },
            );
            expect(ids(sections[0].current)).toEqual(['s1', 's2', 'd7']);
        });

        test('📌 wins over the current one', () => {
            const sections = buildAssignmentSections(
                [
                    { classroomId: 's1', sortDate: local(2026, 12, 10) },
                    { classroomId: 's2', sortDate: local(2026, 12, 10) },
                    { classroomId: 'd7', sortDate: local(2026, 12, 7) },
                ],
                [],
                { now, numberOf, todayId: 'd7', currentId: 's1' },
            );
            expect(ids(sections[0].current)).toEqual(['d7', 's2', 's1']);
        });
    });

    test('an expired assignment of today is not in the today group (#3875)', () => {
        const expiresAt = new Date(2026, 11, 14, 0, 0).toISOString();
        const sections = buildAssignmentSections(
            [
                { classroomId: 'd7', sortDate: local(2026, 12, 7) },
                { classroomId: 'cat', sortDate: local(2026, 12, 14), expiresAt },
                { classroomId: 'live', sortDate: local(2026, 12, 14, 1) },
            ],
            [],
            { now, numberOf: { cat: 1, live: 2 } },
        );
        // 期限の切れたねこは今日のまとまりから外れ、過ぎた課題の先頭（同じ日なので）に並ぶ。行には残る。
        expect(ids(sections[0].current)).toEqual(['live', 'cat', 'd7']);
    });

    test('assignments without a topic come first, then the topics in the class order', () => {
        const sections = buildAssignmentSections(
            [
                { classroomId: 'a', topic: 'b-topic', sortDate: local(2026, 12, 7) },
                { classroomId: 'b', topic: 'a-topic', sortDate: local(2026, 12, 7) },
                { classroomId: 'c', sortDate: local(2026, 12, 7) },
                { classroomId: 'd', topic: 'stray', sortDate: local(2026, 12, 7) },
            ],
            ['a-topic', 'b-topic'],
            { now },
        );
        expect(sections.map((s) => s.topic)).toEqual([null, 'a-topic', 'b-topic', 'stray']);
    });

    test('a topic without assignments is still a section', () => {
        const sections = buildAssignmentSections([], ['t'], { now });
        expect(sections).toEqual([{ topic: 't', classrooms: [], current: [], later: [] }]);
    });

    describe('a unit topic made from the standard assignments', () => {
        const std = (classroomId, sortDate, over = {}) => ({
            classroomId,
            topic: '単元',
            sortDate,
            standardSource: { id: classroomId, version: '1.0.0' },
            ...over,
        });
        const numberOf = { s1: 1, s2: 2, s3: 3, s4: 4 };

        test('right after making the unit, every session is upcoming, in the order of the sessions', () => {
            const sections = buildAssignmentSections(
                [
                    std('s4', local(2026, 12, 14, 3), { lessonDateUndecided: true }),
                    std('s2', local(2026, 12, 14, 1), { lessonDateUndecided: true }),
                    std('s3', local(2026, 12, 14, 2), { lessonDateUndecided: true }),
                    std('s1', local(2026, 12, 14, 0), { lessonDateUndecided: true }),
                ],
                ['単元'],
                { numberOf, now },
            );
            expect(sections[0].current).toEqual([]);
            expect(ids(sections[0].later)).toEqual(['s1', 's2', 's3', 's4']);
        });

        test('with lesson dates, the same order as the student list', () => {
            const sections = buildAssignmentSections(
                [
                    std('s4', local(2026, 12, 14, 3), { lessonDateUndecided: true }),
                    std('s3', local(2026, 12, 21)),
                    std('s2', local(2026, 12, 14)),
                    std('s1', local(2026, 12, 7)),
                ],
                ['単元'],
                { numberOf, now },
            );
            expect(ids(sections[0].current)).toEqual(['s2', 's1']);
            expect(ids(sections[0].later)).toEqual(['s3', 's4']);
        });

        test('sessions on the same day: today and upcoming by number, past ones newest first', () => {
            const sections = buildAssignmentSections(
                [
                    std('s1', local(2026, 12, 7, 9)),
                    std('s2', local(2026, 12, 7, 8)),
                    std('s4', local(2026, 12, 14, 1)),
                    std('s3', local(2026, 12, 14, 2)),
                ],
                ['単元'],
                { numberOf, now },
            );
            expect(ids(sections[0].current)).toEqual(['s3', 's4', 's2', 's1']);
        });

        test('without the catalog, undecided ones go by the time they were made', () => {
            const sections = buildAssignmentSections(
                [
                    std('b', local(2026, 12, 12, 2), { lessonDateUndecided: true }),
                    std('a', local(2026, 12, 12, 1), { lessonDateUndecided: true }),
                ],
                ['単元'],
                { now },
            );
            expect(ids(sections[0].later)).toEqual(['a', 'b']);
        });
    });
});
