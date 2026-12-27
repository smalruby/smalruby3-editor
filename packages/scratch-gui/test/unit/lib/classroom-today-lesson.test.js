/* eslint-env jest */
import { todayAssignmentOf } from '../../../src/lib/classroom-class-assignments.js';
import { buildAssignmentSections } from '../../../src/lib/classroom-group-utils.js';
import { streamTodayAssignment } from '../../../src/lib/classroom-today-assignment.js';
import {
    TODAY_LESSON_REASON,
    isPostedToGoogle,
    isTodayLessonApplied,
    showsCurrentFullscreen,
    suggestTodayLesson,
    todayLessonDateChange,
    todayLessonTopicApplied,
    todayLessonTopicName,
} from '../../../src/lib/classroom-today-lesson.js';

// 2026-12-14（月）の 8:40（利用者の時間帯）。授業日は日付だけの文字列で書くので、時間帯によらない。
const NOW = new Date(2026, 11, 14, 8, 40).getTime();

const c = (id, over = {}) => ({
    classroomId: id,
    assignmentName: `第${id}時`,
    groupId: 'g1',
    status: 'active',
    taught: false,
    ...over,
});
const undecided = (id, over = {}) =>
    c(id, { lessonDateUndecided: true, sortDate: `2026-12-0${id}T00:00:00Z`, ...over });
const numberOf = { 1: 1, 2: 2, 3: 3, 4: 4 };
const suggest = (list, opts = {}) => suggestTodayLesson(list, { now: NOW, numberOf, ...opts });

describe('suggestTodayLesson', () => {
    test('returns null when the class has no assignment', () => {
        expect(suggest([])).toBeNull();
        expect(suggest(null)).toBeNull();
    });

    test('C1: the lesson date is today and it was posted to Google Classroom', () => {
        const today = c('2', { sortDate: '2026-12-14', googlePostedAt: '2026-12-14T08:00:00Z' });
        const got = suggest([c('1', { sortDate: '2026-12-07', taught: true }), today]);
        expect(got.classroom).toBe(today);
        expect(got.reason).toBe(TODAY_LESSON_REASON.TODAY_POSTED);
        expect(got.date).toBe('2026-12-14');
    });

    test('C2: the lesson date is today and it was not posted yet', () => {
        const today = c('2', { sortDate: '2026-12-14' });
        const got = suggest([
            c('1', { sortDate: '2026-12-07', taught: true }),
            today,
            c('3', { sortDate: '2026-12-21' }),
        ]);
        expect(got.classroom).toBe(today);
        expect(got.reason).toBe(TODAY_LESSON_REASON.TODAY);
    });

    test('C1/C2: of two lessons today, the pinned one comes first, then the unit order', () => {
        const a = c('3', { sortDate: '2026-12-14' });
        const b = c('2', { sortDate: '2026-12-14' });
        expect(suggest([a, b]).classroom).toBe(b);
        expect(suggest([a, b], { todayId: '3' }).classroom).toBe(a);
    });

    test('C3: no lesson today, a later one: the earliest untaught session, with the last taught one', () => {
        const first = c('1', { sortDate: '2026-12-07', taught: true });
        const second = c('2', { sortDate: '2026-12-15' });
        const third = c('3', { sortDate: '2026-12-16' });
        const got = suggest([third, first, second]);
        expect(got.classroom).toBe(second);
        expect(got.reason).toBe(TODAY_LESSON_REASON.NEXT_UNTAUGHT);
        expect(got.date).toBe('2026-12-15');
        expect(got.previous).toBe(first);
    });

    test('C3: the earliest session goes by the unit order, not by the date', () => {
        // 第3時の授業日を前の日に入れてしまっていても、第2時を出す。
        const second = c('2', { sortDate: '2026-12-21' });
        const third = c('3', { sortDate: '2026-12-15' });
        expect(suggest([third, second]).classroom).toBe(second);
    });

    test("C4: yesterday's assignment nobody joined (no lesson was held): that one", () => {
        const yesterday = c('2', { sortDate: '2026-12-13' });
        const got = suggest([
            c('1', { sortDate: '2026-12-06', taught: true }),
            yesterday,
            c('3', { sortDate: '2026-12-20' }),
        ]);
        expect(got.classroom).toBe(yesterday);
        expect(got.reason).toBe(TODAY_LESSON_REASON.YESTERDAY_UNTAUGHT);
    });

    test("C4: yesterday's assignment was taught: the next untaught session", () => {
        const yesterday = c('2', { sortDate: '2026-12-13', taught: true });
        const next = c('3', { sortDate: '2026-12-20' });
        const got = suggest([yesterday, next]);
        expect(got.classroom).toBe(next);
        expect(got.reason).toBe(TODAY_LESSON_REASON.NEXT_UNTAUGHT);
        expect(got.previous).toBe(yesterday);
    });

    test('C5: past and undecided assignments: the undecided one with the smallest session number', () => {
        const past = c('1', { sortDate: '2026-12-07', taught: true });
        const u3 = undecided('3');
        const u2 = undecided('2');
        const got = suggest([past, u3, u2]);
        expect(got.classroom).toBe(u2);
        expect(got.reason).toBe(TODAY_LESSON_REASON.UNDECIDED_FIRST);
        expect(got.date).toBeNull();
        expect(got.previous).toBe(past);
    });

    test('C5: only undecided assignments (the unit was just made): the first session', () => {
        const got = suggest([undecided('4'), undecided('1'), undecided('2')]);
        expect(got.classroom.classroomId).toBe('1');
        expect(got.reason).toBe(TODAY_LESSON_REASON.UNDECIDED_FIRST);
    });

    test('C6: only past assignments: the last taught one, as "the continuation"', () => {
        const first = c('1', { sortDate: '2026-12-01', taught: true });
        const second = c('2', { sortDate: '2026-12-08', taught: true });
        const extra = c('3', { sortDate: '2026-12-10' }); // 作ったが授業をしなかった
        const got = suggest([second, extra, first]);
        expect(got.classroom).toBe(second);
        expect(got.reason).toBe(TODAY_LESSON_REASON.CONTINUE_LAST);
    });

    test('C6: no taught data (old API): the newest past assignment', () => {
        const got = suggest([
            c('1', { sortDate: '2026-12-01', taught: undefined }),
            c('2', { sortDate: '2026-12-08', taught: undefined }),
        ]);
        expect(got.classroom.classroomId).toBe('2');
        expect(got.reason).toBe(TODAY_LESSON_REASON.CONTINUE_LAST);
    });

    test('C6: only future assignments students already joined: the first session, not the API order', () => {
        const got = suggest([
            c('3', { sortDate: '2026-12-21', taught: true }),
            c('2', { sortDate: '2026-12-15', taught: true }),
        ]);
        expect(got.classroom.classroomId).toBe('2');
        expect(got.reason).toBe(TODAY_LESSON_REASON.CONTINUE_LAST);
    });

    test('📌 (#4099): a pinned past assignment comes before the C3 suggestion, as the pinned reason', () => {
        const pinnedPast = c('3', { sortDate: '2026-12-10', taught: true });
        const list = [
            c('1', { sortDate: '2026-12-07', taught: true }),
            c('2', { sortDate: '2026-12-23' }),
            pinnedPast,
        ];
        expect(suggest(list).classroom.classroomId).toBe('2');
        const got = suggest(list, { todayId: '3' });
        expect(got.classroom).toBe(pinnedPast);
        expect(got.reason).toBe(TODAY_LESSON_REASON.PINNED);
        expect(got.date).toBe('2026-12-10');
        expect(got.previous).toBeNull();
    });

    test('📌 (#4099): a pinned assignment wins over another one dated today', () => {
        const pinnedLater = c('3', { sortDate: '2026-12-21' });
        const got = suggest([c('2', { sortDate: '2026-12-14' }), pinnedLater], { todayId: '3' });
        expect(got.classroom).toBe(pinnedLater);
        expect(got.reason).toBe(TODAY_LESSON_REASON.PINNED);
    });

    test('📌 (#4099): a pinned assignment dated today keeps the today reasons', () => {
        const pinnedToday = c('2', { sortDate: '2026-12-14', googlePostedAt: '2026-12-14T08:00:00Z' });
        const got = suggest([c('1', { sortDate: '2026-12-14' }), pinnedToday], { todayId: '2' });
        expect(got.classroom).toBe(pinnedToday);
        expect(got.reason).toBe(TODAY_LESSON_REASON.TODAY_POSTED);
    });

    test('📌 (#4099): a pinned id that is not a candidate (archived, expired) is ignored', () => {
        const list = [c('2', { sortDate: '2026-12-23' }), c('3', { sortDate: '2026-12-10', status: 'archived' })];
        expect(suggest(list, { todayId: '3' }).reason).toBe(TODAY_LESSON_REASON.NEXT_UNTAUGHT);
    });

    test('skips archived and expired assignments', () => {
        const archived = c('2', { sortDate: '2026-12-14', status: 'archived' });
        const expired = c('3', { sortDate: '2026-12-14', expiresAt: '2026-12-01T00:00:00Z' });
        const next = c('4', { sortDate: '2026-12-21' });
        expect(suggest([archived, expired, next]).classroom).toBe(next);
    });
});

// 第何時が分からない（標準課題でない）課題は、応答の順に左右されず、先生の［授業］と同じ順で選ぶ。
describe('suggestTodayLesson: same-day assignments without a session number (#4917)', () => {
    const named = (id, assignmentName, over = {}) => c(id, { assignmentName, sortDate: '2026-12-14', ...over });
    // 応答の順を入れかえても、同じ課題の id になることを確かめる。
    const idsInBothOrders = (list, opts) =>
        [list, [...list].reverse()].map((l) => suggest(l, { numberOf: {}, ...opts }).classroom.classroomId);

    test("the card, the current assignment, the student's banner and the top of the list agree", () => {
        const a = named('x2', 'A の課題');
        const b = named('x1', 'B の課題');
        for (const list of [
            [a, b],
            [b, a],
        ]) {
            const student = {
                assignments: list.map((x) => ({
                    classroomId: x.classroomId,
                    name: x.assignmentName,
                    sortDate: x.sortDate,
                })),
            };
            expect({
                card: suggest(list, { numberOf: {} }).classroom.classroomId,
                current: streamTodayAssignment(null, list, NOW).classroom.classroomId,
                banner: todayAssignmentOf(student, NOW).assignment.classroomId,
                top: buildAssignmentSections(list, [], { now: NOW })[0].classrooms[0].classroomId,
            }).toEqual({ card: 'x2', current: 'x2', banner: 'x2', top: 'x2' });
        }
    });

    test('the name comes before the time it was made', () => {
        const a = named('x2', 'A の課題', { sortDate: new Date(2026, 11, 14, 9).toISOString() });
        const b = named('x1', 'B の課題', { sortDate: new Date(2026, 11, 14, 8).toISOString() });
        expect(idsInBothOrders([a, b])).toEqual(['x2', 'x2']);
    });

    test('the same session number goes by the name', () => {
        const list = [named('x2', 'A の課題'), named('x1', 'B の課題')];
        expect(idsInBothOrders(list, { numberOf: { x1: 2, x2: 2 } })).toEqual(['x2', 'x2']);
    });

    test('the same name goes by the classroomId', () => {
        expect(idsInBothOrders([named('x2', '同じ課題'), named('x1', '同じ課題')])).toEqual(['x1', 'x1']);
    });

    test("the current assignment and the student's banner agree with the card on the same name too", () => {
        const early = named('x2', '同じ課題', { sortDate: new Date(2026, 11, 14, 8).toISOString() });
        const late = named('x1', '同じ課題', { sortDate: new Date(2026, 11, 14, 9).toISOString() });
        const same = [named('x2', '同じ課題'), named('x1', '同じ課題')];
        for (const [list, id] of [
            [[early, late], 'x2'],
            [[late, early], 'x2'],
            [same, 'x1'],
            [[...same].reverse(), 'x1'],
        ]) {
            const assignments = list.map((x) => ({
                classroomId: x.classroomId,
                name: x.assignmentName,
                sortDate: x.sortDate,
            }));
            expect({
                card: suggest(list, { numberOf: {} }).classroom.classroomId,
                current: streamTodayAssignment(null, list, NOW).classroom.classroomId,
                banner: todayAssignmentOf({ assignments }, NOW).assignment.classroomId,
            }).toEqual({ card: id, current: id, banner: id });
        }
    });

    test('the pinned one still wins', () => {
        const list = [named('x2', 'A の課題'), named('x1', 'B の課題')];
        expect(idsInBothOrders(list, { todayId: 'x1' })).toEqual(['x1', 'x1']);
    });

    test('C6: the last taught one is the top of the past list', () => {
        const past = { sortDate: '2026-12-10', taught: true };
        const list = [named('x2', 'A の課題', past), named('x1', 'B の課題', past)];
        expect(idsInBothOrders(list)).toEqual(['x1', 'x1']);
        expect(buildAssignmentSections(list, [], { now: NOW })[0].classrooms[0].classroomId).toBe('x1');
    });

    test('C5: undecided ones go by the time they were made (not the name), then the classroomId', () => {
        const at = (id, name, sortDate) => named(id, name, { lessonDateUndecided: true, sortDate });
        expect(
            idsInBothOrders([
                at('x2', 'A の課題', '2026-12-02T00:00:00Z'),
                at('x1', 'B の課題', '2026-12-01T00:00:00Z'),
            ]),
        ).toEqual(['x1', 'x1']);
        expect(
            idsInBothOrders([
                at('x2', 'A の課題', '2026-12-01T00:00:00Z'),
                at('x1', 'B の課題', '2026-12-01T00:00:00Z'),
            ]),
        ).toEqual(['x1', 'x1']);
    });
});

describe('todayLessonDateChange', () => {
    test('a later date changes to today', () => {
        expect(todayLessonDateChange(c('2', { sortDate: '2026-12-15' }), NOW)).toEqual({
            from: '2026-12-15',
            to: '2026-12-14',
            changes: true,
        });
    });

    test('an undecided date changes to today', () => {
        expect(todayLessonDateChange(undecided('2'), NOW)).toEqual({ from: null, to: '2026-12-14', changes: true });
    });

    test('today stays', () => {
        expect(todayLessonDateChange(c('2', { sortDate: '2026-12-14' }), NOW).changes).toBe(false);
    });
});

describe('isTodayLessonApplied', () => {
    test('pinned and dated today', () => {
        const today = c('2', { sortDate: '2026-12-14' });
        expect(isTodayLessonApplied(today, '2', NOW)).toBe(true);
        expect(isTodayLessonApplied(today, null, NOW)).toBe(false);
        expect(isTodayLessonApplied(c('2', { sortDate: '2026-12-15' }), '2', NOW)).toBe(false);
    });
});

describe('isPostedToGoogle', () => {
    test('the posted time, or the course work id / link of older posts', () => {
        expect(isPostedToGoogle(c('1', { googlePostedAt: '2026-12-14T00:00:00Z' }))).toBe(true);
        expect(isPostedToGoogle(c('1', { googleClassroomCourseWorkId: 'cw1' }))).toBe(true);
        expect(isPostedToGoogle(c('1', { googleClassroomAlternateLink: 'https://classroom.google.com/x' }))).toBe(
            true,
        );
        expect(isPostedToGoogle(c('1'))).toBe(false);
        expect(isPostedToGoogle(null)).toBe(false);
    });
});

describe('todayLessonTopicName (#3824)', () => {
    test('is the topic of the assignment, trimmed', () => {
        expect(todayLessonTopicName(c('1', { topic: ' 第1回 アニメーション ' }))).toBe('第1回 アニメーション');
    });

    test('is null when the assignment has no topic', () => {
        expect(todayLessonTopicName(c('1'))).toBeNull();
        expect(todayLessonTopicName(c('1', { topic: '  ' }))).toBeNull();
        expect(todayLessonTopicName(null)).toBeNull();
    });
});

describe('todayLessonTopicApplied (#3824)', () => {
    test('is null when no topic was asked for', () => {
        expect(todayLessonTopicApplied(null, { topicApplied: false })).toBeNull();
    });

    test('is false only when the server says the topic was not set', () => {
        expect(todayLessonTopicApplied('第1回', { topicApplied: false })).toBe(false);
        expect(todayLessonTopicApplied('第1回', { topicApplied: true })).toBe(true);
    });

    test('is true for a server that does not tell (older answer)', () => {
        expect(todayLessonTopicApplied('第1回', { alternateLink: 'https://classroom.google.com/x' })).toBe(true);
        expect(todayLessonTopicApplied('第1回', null)).toBe(true);
    });
});

describe('showsCurrentFullscreen (#4099)', () => {
    const a = c('2');
    const b = c('3');
    test("shows it when there is no today's lesson card", () => {
        expect(showsCurrentFullscreen(null, { classroom: a })).toBe(true);
    });
    test('shows it when both cards show the same assignment', () => {
        expect(showsCurrentFullscreen({ classroom: a }, { classroom: a })).toBe(true);
    });
    test('hides it while the two cards show different assignments', () => {
        expect(showsCurrentFullscreen({ classroom: a }, { classroom: b })).toBe(false);
    });
    test('has nothing to show without the current assignment', () => {
        expect(showsCurrentFullscreen({ classroom: a }, null)).toBe(false);
    });
});
