/* eslint-env jest */
import { buildStreamEvents, classCheckSummary, retentionSummary } from '../../../src/lib/classroom-stream.js';

const NOW = Date.parse('2026-10-25T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

const assignment = (over = {}) => ({
    classroomId: 'c1',
    assignmentName: '課題1',
    createdAt: '2026-10-01T00:00:00.000Z',
    expiresAt: iso(NOW + 60 * DAY),
    ...over,
});

const summarize = (events) => events.map((e) => `${e.type}:${e.classroom.classroomId}`);

describe('buildStreamEvents (B5)', () => {
    test('an active assignment gives one "created" event dated by createdAt', () => {
        const events = buildStreamEvents([assignment()], [], NOW);
        expect(events).toEqual([
            expect.objectContaining({ type: 'created', date: '2026-10-01T00:00:00.000Z', archived: false }),
        ]);
    });

    test('an archived assignment gives "created" and "archived" (archivedAt)', () => {
        const events = buildStreamEvents(
            [],
            [assignment({ status: 'archived', archivedAt: '2026-10-10T00:00:00.000Z' })],
            NOW,
        );
        expect(events.map((e) => [e.type, e.date, e.archived])).toEqual([
            ['archived', '2026-10-10T00:00:00.000Z', true],
            ['created', '2026-10-01T00:00:00.000Z', true],
        ]);
    });

    test('archived data without archivedAt falls back to updatedAt, and is skipped without either', () => {
        const withUpdated = buildStreamEvents(
            [],
            [assignment({ status: 'archived', updatedAt: '2026-10-12T00:00:00.000Z' })],
            NOW,
        );
        expect(withUpdated.find((e) => e.type === 'archived').date).toBe('2026-10-12T00:00:00.000Z');

        const withNeither = buildStreamEvents([], [assignment({ status: 'archived' })], NOW);
        expect(summarize(withNeither)).toEqual(['created:c1']);
    });

    test('created and archived events are newest first', () => {
        const events = buildStreamEvents(
            [
                assignment({ classroomId: 'a', createdAt: '2026-10-05T00:00:00.000Z' }),
                assignment({ classroomId: 'b', createdAt: '2026-10-20T00:00:00.000Z' }),
            ],
            [
                assignment({
                    classroomId: 'x',
                    createdAt: '2026-09-01T00:00:00.000Z',
                    archivedAt: '2026-10-15T00:00:00.000Z',
                }),
            ],
            NOW,
        );
        expect(summarize(events)).toEqual(['created:b', 'archived:x', 'created:a', 'created:x']);
    });

    test('"expiring" appears only within 7 days, pinned on top, soonest first', () => {
        const events = buildStreamEvents(
            [
                assignment({ classroomId: 'far', expiresAt: iso(NOW + 8 * DAY) }),
                assignment({ classroomId: 'soon', expiresAt: iso(NOW + 2 * DAY) }),
                assignment({ classroomId: 'week', expiresAt: iso(NOW + 7 * DAY) }),
            ],
            [assignment({ classroomId: 'arch', archivedAt: '2026-10-02T00:00:00.000Z', expiresAt: iso(NOW + DAY) })],
            NOW,
        );
        const expiring = events.filter((e) => e.type === 'expiring');
        expect(summarize(expiring)).toEqual(['expiring:arch', 'expiring:soon', 'expiring:week']);
        expect(summarize(events.slice(0, 3))).toEqual(summarize(expiring));
        expect(expiring[0]).toEqual(expect.objectContaining({ archived: true, date: iso(NOW + DAY) }));
    });

    test('an assignment whose deadline already passed shows no "expiring" event', () => {
        const events = buildStreamEvents([assignment({ expiresAt: iso(NOW - DAY) })], [], NOW);
        expect(summarize(events)).toEqual(['created:c1']);
    });

    test('missing lists and dates are tolerated', () => {
        expect(buildStreamEvents(undefined, undefined, NOW)).toEqual([]);
        // An assignment whose dates cannot be read is still listed as created (#4363).
        expect(
            buildStreamEvents([assignment({ createdAt: undefined, expiresAt: undefined })], [], NOW).map((e) => ({
                key: e.key,
                date: e.date,
            })),
        ).toEqual([{ key: 'created-c1', date: null }]);
    });

    test('an assignment with an unreadable createdAt is listed as created after the dated ones (#4363)', () => {
        const events = buildStreamEvents(
            [
                assignment({ classroomId: 'n', createdAt: 'not a date' }),
                assignment({ classroomId: 'a', createdAt: '2026-10-05T00:00:00.000Z' }),
            ],
            [assignment({ classroomId: 'x', createdAt: undefined, archivedAt: '2026-10-10T00:00:00.000Z' })],
            NOW,
        );
        expect(summarize(events)).toEqual(['archived:x', 'created:a', 'created:n', 'created:x']);
        expect(events.find((e) => e.key === 'created-n').date).toBeNull();
    });

    test('each event has a stable unique key', () => {
        const events = buildStreamEvents(
            [assignment({ expiresAt: iso(NOW + DAY) })],
            [assignment({ classroomId: 'c2', archivedAt: '2026-10-02T00:00:00.000Z' })],
            NOW,
        );
        const keys = events.map((e) => e.key);
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys).toContain('expiring-c1');
    });
});

describe('retentionSummary (the deadline card, #1960)', () => {
    test('lists only assignments deleted within 7 days, soonest first, active and archived', () => {
        const summary = retentionSummary(
            [
                assignment({ classroomId: 'far', expiresAt: iso(NOW + 30 * DAY) }),
                assignment({ classroomId: 'soon', expiresAt: iso(NOW + 6 * DAY) }),
                assignment({ classroomId: 'gone', expiresAt: iso(NOW - DAY) }),
            ],
            [assignment({ classroomId: 'arch', status: 'archived', expiresAt: iso(NOW + 2 * DAY) })],
            NOW,
        );
        expect(summary.expiring.map((e) => e.classroom.classroomId)).toEqual(['arch', 'soon']);
        expect(summary.expiring[0].archived).toBe(true);
        expect(summary.next.classroom.classroomId).toBe('arch');
    });

    test('nothing within 7 days: no expiring entries, and the next deadline for the grey line', () => {
        const summary = retentionSummary(
            [assignment({ classroomId: 'far', expiresAt: iso(NOW + 8 * DAY) })],
            [],
            NOW,
        );
        expect(summary.expiring).toEqual([]);
        expect(summary.next.classroom.classroomId).toBe('far');
        expect(retentionSummary([assignment({ expiresAt: null })], [], NOW)).toEqual({ expiring: [], next: null });
    });
});

describe('classCheckSummary (「確かめること」・#6001)', () => {
    const NOW = Date.parse('2026-12-10T03:00:00.000Z');
    const DAY = 24 * 60 * 60 * 1000;
    const group = { groupId: 'g1', name: '技術' };
    const days = (n) => new Date(NOW + n * DAY).toISOString();
    const assignment = (classroomId, over = {}) => ({
        classroomId,
        groupId: 'g1',
        status: 'active',
        sortDate: days(-1),
        expiresAt: days(60),
        unreturnedCount: 0,
        ...over,
    });
    const check = (classrooms, archived = []) => classCheckSummary(group, classrooms, archived, NOW);
    const ids = (entries) => entries.map((e) => e.classroom.classroomId);

    test('deadlines within 7 days, the soonest first, the archived ones too', () => {
        const summary = check(
            [assignment('six', { expiresAt: days(6) }), assignment('eight', { expiresAt: days(8) })],
            [assignment('old', { status: 'archived', expiresAt: days(2), unreturnedCount: 5 })],
        );
        expect(ids(summary.expiring)).toEqual(['old', 'six']);
        expect(summary.expiring.map((e) => e.archived)).toEqual([true, false]);
        expect(summary.unreturned).toEqual([]);
    });

    test('not returned: the newest lesson first, the undecided ones last', () => {
        const summary = check([
            assignment('undecided', { unreturnedCount: 1, lessonDateUndecided: true, sortDate: days(0) }),
            assignment('older', { unreturnedCount: 2, sortDate: days(-9) }),
            assignment('newer', { unreturnedCount: 3, sortDate: days(-2) }),
            assignment('done'),
        ]);
        expect(ids(summary.unreturned)).toEqual(['newer', 'older', 'undecided']);
        expect(summary.unreturned.map((e) => e.count)).toEqual([3, 2, 1]);
        expect(summary.hasUnknown).toBe(false);
    });

    test('an assignment with both is in both', () => {
        const summary = check([assignment('both', { unreturnedCount: 4, expiresAt: days(3) })]);
        expect(ids(summary.expiring)).toEqual(['both']);
        expect(ids(summary.unreturned)).toEqual(['both']);
    });

    test('an expired assignment is in neither, and its unknown count does not matter', () => {
        const summary = check([
            assignment('expired', { unreturnedCount: 4, expiresAt: days(-1) }),
            assignment('expired-unknown', { unreturnedCount: undefined, expiresAt: days(-1) }),
        ]);
        expect(summary.expiring).toEqual([]);
        expect(summary.unreturned).toEqual([]);
        expect(summary.hasUnknown).toBe(false);
    });

    test('an unknown count is told, alone or next to the others', () => {
        const unknown = assignment('unknown', { unreturnedCount: undefined });
        expect(check([unknown])).toMatchObject({ unreturned: [], hasUnknown: true });
        expect(check([unknown, assignment('zero')])).toMatchObject({ unreturned: [], hasUnknown: true });
        const mixed = check([unknown, assignment('some', { unreturnedCount: 2 })]);
        expect(ids(mixed.unreturned)).toEqual(['some']);
        expect(mixed.hasUnknown).toBe(true);
    });

    test('archived assignments and lessons (nothing to return) are not unknown', () => {
        const summary = check(
            [assignment('lesson', { unreturnedCount: undefined, hasLesson: true })],
            [assignment('old', { status: 'archived', unreturnedCount: undefined })],
        );
        expect(summary.hasUnknown).toBe(false);
    });

    test('no assignment: nothing at all', () => {
        expect(check([])).toEqual({ expiring: [], next: null, unreturned: [], hasUnknown: false });
    });
});
