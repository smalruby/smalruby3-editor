import { buildAssignmentSections, buildSidebarSections } from '../../../src/lib/classroom-group-utils';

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

describe('buildAssignmentSections', () => {
    const local = (y, m, d, s = 0) => new Date(y, m - 1, d, 9, 0, s).toISOString();
    const ids = (section) => section.classrooms.map((c) => c.classroomId);

    test('a topic of ordinary assignments: newest first (unchanged)', () => {
        const sections = buildAssignmentSections(
            [
                { classroomId: 'old', topic: 't', sortDate: local(2026, 12, 1) },
                { classroomId: 'new', topic: 't', sortDate: local(2026, 12, 8) },
                { classroomId: 'none', sortDate: local(2026, 12, 2) },
            ],
            ['t'],
        );
        expect(sections.map((s) => s.topic)).toEqual([null, 't']);
        expect(ids(sections[1])).toEqual(['new', 'old']);
    });

    describe('a unit topic made from the standard assignments (#3470)', () => {
        const std = (classroomId, sortDate, over = {}) => ({
            classroomId,
            topic: '単元',
            sortDate,
            standardSource: { id: classroomId, version: '1.0.0' },
            ...over,
        });
        const numberOf = { s1: 1, s2: 2, s3: 3, s4: 4 };

        test('lesson dates oldest first, undecided ones at the bottom in the order of the sessions', () => {
            const sections = buildAssignmentSections(
                [
                    std('s4', local(2026, 12, 12, 3), { lessonDateUndecided: true }),
                    std('s2', local(2026, 12, 19)),
                    std('s3', local(2026, 12, 12, 2), { lessonDateUndecided: true }),
                    std('s1', local(2026, 12, 12)),
                ],
                ['単元'],
                { numberOf },
            );
            expect(ids(sections[0])).toEqual(['s1', 's2', 's3', 's4']);
        });

        test('sessions on the same day go by their number (units made before #3470: newest first)', () => {
            const sections = buildAssignmentSections(
                [
                    std('s1', local(2026, 12, 12, 9)),
                    std('s2', local(2026, 12, 12, 8)),
                    std('s3', local(2026, 12, 12, 7)),
                ],
                ['単元'],
                { numberOf },
            );
            expect(ids(sections[0])).toEqual(['s1', 's2', 's3']);
        });

        test('without the catalog, units made before #3470 on the same day keep the order of the sessions', () => {
            // Before #3470 the sortDate was stepped back from session 1 (the list was newest first).
            const sections = buildAssignmentSections(
                [
                    std('s3', local(2026, 12, 12, 7)),
                    std('s1', local(2026, 12, 12, 9)),
                    std('s2', local(2026, 12, 12, 8)),
                ],
                ['単元'],
            );
            expect(ids(sections[0])).toEqual(['s1', 's2', 's3']);
        });

        test('without the catalog, undecided ones go by the time they were made', () => {
            const sections = buildAssignmentSections(
                [
                    std('b', local(2026, 12, 12, 2), { lessonDateUndecided: true }),
                    std('a', local(2026, 12, 12, 1), { lessonDateUndecided: true }),
                ],
                ['単元'],
            );
            expect(ids(sections[0])).toEqual(['a', 'b']);
        });
    });

    test('an undecided assignment without a topic goes below the dated ones', () => {
        const sections = buildAssignmentSections(
            [
                { classroomId: 'u', sortDate: local(2026, 12, 12), lessonDateUndecided: true, standardSource: {} },
                { classroomId: 'old', sortDate: local(2026, 12, 1) },
                { classroomId: 'new', sortDate: local(2026, 12, 5) },
            ],
            [],
        );
        expect(ids(sections[0])).toEqual(['new', 'old', 'u']);
    });
});
