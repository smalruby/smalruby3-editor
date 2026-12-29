/* eslint-env jest */
import {
    keepReflectionImages,
    reflectionOf,
    reflectionProgramImages,
    reflectionProgramWidth,
} from '../../../src/lib/classroom-reflection.js';

const NOW = Date.parse('2026-12-24T05:00:00Z');
const submission = (over = {}) => ({
    submittedAt: '2026-12-17T03:00:00Z',
    thumbnailUrl: 'stage.png',
    screenshotUrls: ['cat.png'],
    screenshotLabels: ['ねこ'],
    teacherComment: null,
    resubmitRequested: false,
    previousTeacherComment: null,
    ...over,
});
const item = (classroomId, date, over = {}) => ({
    classroomId,
    name: classroomId,
    topic: null,
    sortDate: date || '2026-10-01',
    lessonDateUndecided: !date,
    status: over.submission ? 'submitted' : 'todo',
    submitWork: true,
    archived: false,
    submission: null,
    ...over,
});
const read = (assignments, { topics = [], todayAssignmentId = null, open = null, numberOf = {} } = {}) =>
    reflectionOf({ topics, todayAssignmentId, assignments }, { now: NOW, currentClassroomId: open, numberOf });
const ids = (r) => r.slides.map((s) => s.classroomId);
const slideOf = (r, id) => r.slides.find((s) => s.classroomId === id);

const five = ['2026-12-01', '2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24'].map((d, i) =>
    item(`l${i + 1}`, d),
);

describe('the round shown first (R1)', () => {
    test('T01 T05 T06: the assignment the teacher decided', () => {
        expect(read(five, { todayAssignmentId: 'l5', open: 'l5' }).todayId).toBe('l5');
        const r = read([item('a', '2026-12-24'), item('b', '2026-12-24')], { todayAssignmentId: 'b', open: 'b' });
        expect(r.firstId).toBe('b');
        expect(ids(r)).toEqual(['a', 'b']);
        expect(read(five, { todayAssignmentId: 'l4', open: 'l3' }).firstId).toBe('l4');
    });

    test('T02 O15b: without a decision, the nearest lesson date, also a later one', () => {
        expect(read(five, { open: 'l1' }).firstId).toBe('l5');
        const r = read([item('a', '2026-12-10'), item('b', '2026-12-28')]);
        expect(r.firstId).toBe('b');
        expect(ids(r)).toEqual(['a', 'b']);
    });

    test('T20: today can be a later lesson the teacher brought forward', () => {
        const r = read([...five, item('l6', '2026-12-31')], { todayAssignmentId: 'l6' });
        expect(r.firstId).toBe('l6');
        expect(slideOf(r, 'l6').kind).toBe('notYet');
    });

    test('O15a: without any lesson date, the open assignment', () => {
        const r = read([item('a', null, { submission: submission() }), item('b', null)], { open: 'b' });
        expect(r.firstId).toBe('b');
        expect(ids(r)).toEqual(['a', 'b']);
    });

    test('O17b: without any lesson date and with the open one expired, a round is still shown', () => {
        const r = read([item('a', null, { submission: submission() })], { open: 'gone' });
        expect(r.todayId).toBeNull();
        expect(r.firstId).toBe('a');
    });

    test('H13: an archived assignment is not today although its date is the nearest', () => {
        const r = read([item('a', '2026-12-17'), item('b', '2026-12-24', { archived: true })], { open: 'b' });
        expect(r.firstId).toBe('a');
        expect(slideOf(r, 'b').closed).toBe(true);
    });

    test('nothing to show', () => {
        expect(read([])).toEqual({ slides: [], todayId: null, firstId: null });
        expect(reflectionOf(null, { now: NOW }).slides).toEqual([]);
    });
});

describe('the rounds and their order (R4)', () => {
    test('T07 T15 T19: later lessons not touched are not shown', () => {
        const later = [item('n1', '2027-01-07'), item('n2', '2027-01-14')];
        expect(ids(read([item('l1', '2026-12-24'), ...later]))).toEqual(['l1']);
        expect(ids(read([...later, ...[...five].reverse()]))).toEqual(['l1', 'l2', 'l3', 'l4', 'l5']);
    });

    test('T18 H3: a later lesson is shown when submitted or open, not when only opened before', () => {
        const base = [item('l1', '2026-12-24')];
        expect(ids(read([...base, item('n', '2027-01-07', { submission: submission() })]))).toEqual(['l1', 'n']);
        const opened = item('n', '2027-01-07', { status: 'inProgress' });
        expect(ids(read([...base, opened], { open: 'n' }))).toEqual(['l1', 'n']);
        expect(ids(read([...base, opened], { open: 'l1' }))).toEqual(['l1']);
    });

    test('T16 O16b: by topic, then by lesson date; no topic first and undecided last in the topic', () => {
        const r = read(
            [
                item('b1', '2026-12-02', { topic: 'B' }),
                item('a0', null, { topic: 'A', submission: submission() }),
                item('a2', '2026-12-17', { topic: 'A' }),
                item('a1', '2026-12-01', { topic: 'A' }),
                item('none', '2026-12-24'),
            ],
            { topics: ['A', 'B'] },
        );
        expect(ids(r)).toEqual(['none', 'a1', 'a2', 'a0', 'b1']);
    });

    test('topics taken off the class list do not mix', () => {
        const r = read([
            item('x1', '2026-12-01', { topic: 'X' }),
            item('y1', '2026-12-02', { topic: 'Y' }),
            item('x2', '2026-12-03', { topic: 'X' }),
        ]);
        expect(ids(r)).toEqual(['x1', 'x2', 'y1']);
    });

    test('the same day goes by the session number', () => {
        const same = [item('あ', '2026-12-24'), item('い', '2026-12-24')];
        expect(ids(read(same, { numberOf: { あ: 2, い: 1 } }))).toEqual(['い', 'あ']);
    });

    test('O16a H18a: the start is the first round of the topic of the round shown first', () => {
        const a = [item('a1', '2026-12-01', { topic: 'A' }), item('a2', '2026-12-03', { topic: 'A' })];
        const b = [item('b1', '2026-12-10', { topic: 'B' }), item('b2', '2026-12-24', { topic: 'B' })];
        const r = read([...a, ...b], { topics: ['A', 'B'] });
        expect(slideOf(r, 'b2').startId).toBe('b1');
        expect(slideOf(r, 'a2').startId).toBe('a1');
        const none = read([item('n1', '2026-12-10'), item('n2', '2026-12-24'), ...a], { topics: ['A'] });
        expect(slideOf(none, none.firstId).startId).toBe('n1');
    });

    test('O17a H9: an archived assignment is shown only while open, even when submitted', () => {
        const archived = item('x', '2026-12-10', { archived: true, submission: submission() });
        expect(ids(read([item('l1', '2026-12-24'), archived], { open: 'l1' }))).toEqual(['l1']);
        expect(ids(read([item('l1', '2026-12-24'), archived], { open: 'x' }))).toEqual(['x', 'l1']);
    });
});

describe('what a round says', () => {
    const one = (over, options = {}) =>
        read([item('l', '2026-12-17', over), item('t', '2026-12-24')], options).slides[0];
    const returned = (over) => one({ status: 'returned', submission: submission(over) });

    test('T17 T22 T56 H4: not submitted; today is told apart', () => {
        expect(one({}).kind).toBe('missed');
        expect(one({ status: 'inProgress' }).kind).toBe('missed');
        expect(slideOf(read(five, { open: 'l5' }), 'l5').kind).toBe('notYet');
    });

    test('a later lesson that is only open is not counted as missed', () => {
        const r = read([item('t', '2026-12-24'), item('n', '2027-01-07')], { open: 'n' });
        expect(slideOf(r, 'n').kind).toBe('notYet');
    });

    test('O4a: a lesson without a work has nothing to submit', () => {
        expect(one({ submitWork: false }).kind).toBe('noWork');
    });

    test('T03 O7 R14: waiting for the return only when submitted before today', () => {
        expect(one({ submission: submission() })).toMatchObject({ kind: 'submitted', waiting: true });
        expect(one({ submission: submission({ submittedAt: '2026-12-24T01:00:00Z' }) })).toMatchObject({
            kind: 'submitted',
            waiting: false,
        });
        expect(returned().waiting).toBe(false);
        const today = item('t', '2026-12-17', { submission: submission() });
        expect(read([today], { todayAssignmentId: 't', open: 't' }).slides[0].waiting).toBe(true);
    });

    test('T04 T30 T31 T32 T33 T35 T42 T43: seen, or once more only when the teacher asked for it', () => {
        expect(returned({ teacherComment: 'よい' })).toMatchObject({ kind: 'seen', teacherComment: 'よい' });
        expect(returned({ resubmitRequested: undefined }).kind).toBe('seen');
        expect(returned({ resubmitRequested: true })).toMatchObject({ kind: 'again', teacherComment: null });
    });

    test('T37 T39 O9a: the previous comment is kept apart from the comment', () => {
        expect(one({ submission: submission({ previousTeacherComment: '色を足そう' }) })).toMatchObject({
            kind: 'submitted',
            teacherComment: null,
            previousTeacherComment: '色を足そう',
        });
        expect(returned({ teacherComment: '新', previousTeacherComment: '前' })).toMatchObject({
            teacherComment: '新',
            previousTeacherComment: '前',
        });
    });

    test('T34: a comment of a work not returned is never shown', () => {
        expect(one({ submission: submission({ teacherComment: '下書き' }) }).teacherComment).toBeNull();
    });

    test('labels: the lesson date, numbered when two rounds share it, or undecided', () => {
        const r = read([
            item('a', '2026-12-14'),
            item('b', '2026-12-14'),
            item('c', '2026-12-17'),
            item('d', null, { submission: submission() }),
        ]);
        expect(r.slides.map((s) => [s.dateLabel, s.ordinal])).toEqual([
            ['12/14', 1],
            ['12/14', 2],
            ['12/17', null],
            [null, null],
        ]);
    });
});

describe('the images', () => {
    const data = (url, over = {}) => ({
        assignments: [item('l', '2026-12-17', { submission: submission({ thumbnailUrl: url, ...over }) })],
    });
    const urlOf = (d) => d.assignments[0].submission.thumbnailUrl;

    test('the same submission keeps its addresses, so that checking again does not load the images again', () => {
        const first = keepReflectionImages(null, data('1'), NOW);
        const second = keepReflectionImages(first, data('2', { teacherComment: 'よい' }), NOW + 60000);
        expect(urlOf(second)).toBe('1');
        expect(second.assignments[0].submission.teacherComment).toBe('よい');
    });

    test('new addresses for a new submission, and before the old ones expire', () => {
        const first = keepReflectionImages(null, data('1'), NOW);
        expect(urlOf(keepReflectionImages(first, data('2', { submittedAt: '2026-12-24T01:00:00Z' }), NOW))).toBe('2');
        const later = keepReflectionImages(first, data('2'), NOW + 20 * 60000);
        expect(urlOf(later)).toBe('1');
        // Counted from when the addresses were made, not from the last check
        expect(urlOf(keepReflectionImages(later, data('3'), NOW + 40 * 60000))).toBe('3');
    });

    test('program images keep the names of their sprites', () => {
        expect(
            reflectionProgramImages(submission({ screenshotUrls: ['a', null, 'c'], screenshotLabels: ['ねこ'] })),
        ).toEqual([
            { key: '0', name: 'ねこ', number: 1, src: 'a' },
            { key: '2', name: null, number: 3, src: 'c' },
        ]);
        expect(reflectionProgramImages(submission({ screenshotUrls: null }))).toEqual([]);
    });

    test('a program is shrunk to fit the frame, but not until its text cannot be read', () => {
        const width = (naturalWidth, naturalHeight, submittedAt) =>
            reflectionProgramWidth({ naturalWidth, naturalHeight, frameWidth: 442, frameHeight: 190, submittedAt });
        expect(width(240, 300)).toBe(120);
        expect(width(700, 560)).toBe(237);
        expect(width(700, 4000)).toBe(197);
        expect(width(200, 150, '2026-06-01T01:00:00Z')).toBe(200);
        expect(width(0, 0)).toBeNull();
    });
});
