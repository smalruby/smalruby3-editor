// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * クラスの課題を選ぶ（EPIC #2704・#2987）の純粋な関数。
 * 設計の正は docs/classroom/architecture.md の「クラスの課題を選ぶ」。
 */

import {
  isValidClassSeatId,
  classAssignmentStatus,
  sortClassAssignments,
  resolveTodayAssignmentId,
  latestPresenceBySeat,
  todayLessonSortDate,
  seatStartedBefore,
} from '../class-assignments-lib';

describe('isValidClassSeatId', () => {
  test('UUID の形だけを受け付ける', () => {
    expect(isValidClassSeatId('0b6f9a4e-3c2d-4e1f-9a8b-7c6d5e4f3a2b')).toBe(true);
    expect(isValidClassSeatId('0B6F9A4E-3C2D-4E1F-9A8B-7C6D5E4F3A2B')).toBe(true);
    expect(isValidClassSeatId('not-a-uuid')).toBe(false);
    expect(isValidClassSeatId('')).toBe(false);
    expect(isValidClassSeatId(undefined)).toBe(false);
    expect(isValidClassSeatId(123)).toBe(false);
  });
});

describe('classAssignmentStatus', () => {
  const csid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  test('返却された確定の提出があれば returned', () => {
    expect(classAssignmentStatus({
      submissions: [{ status: 'returned', submittedAt: '2026-12-01T00:00:00Z' }],
      membership: undefined,
      classSeatId: csid,
    })).toBe('returned');
  });

  test('確定の提出があれば submitted（uploading は数えない）', () => {
    expect(classAssignmentStatus({
      submissions: [{ status: 'submitted', submittedAt: '2026-12-01T00:00:00Z' }],
      membership: undefined,
      classSeatId: csid,
    })).toBe('submitted');
    expect(classAssignmentStatus({
      submissions: [{ status: 'uploading', submittedAt: '2026-12-01T00:00:00Z' }],
      membership: undefined,
      classSeatId: csid,
    })).toBe('todo');
  });

  test('いちばん新しい確定の提出で決める', () => {
    expect(classAssignmentStatus({
      submissions: [
        { status: 'returned', submittedAt: '2026-12-01T00:00:00Z' },
        { status: 'submitted', submittedAt: '2026-12-02T00:00:00Z' },
      ],
      membership: undefined,
      classSeatId: csid,
    })).toBe('submitted');
  });

  test('同じ classSeatId の行があれば inProgress', () => {
    expect(classAssignmentStatus({
      submissions: [],
      membership: { classSeatId: csid },
      classSeatId: csid,
    })).toBe('inProgress');
  });

  test('ちがう classSeatId・classSeatId の無い行・kick の tombstone は todo', () => {
    expect(classAssignmentStatus({
      submissions: [], membership: { classSeatId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }, classSeatId: csid,
    })).toBe('todo');
    expect(classAssignmentStatus({ submissions: [], membership: {}, classSeatId: csid })).toBe('todo');
    expect(classAssignmentStatus({
      submissions: [], membership: { classSeatId: csid, kicked: true }, classSeatId: csid,
    })).toBe('todo');
    expect(classAssignmentStatus({ submissions: [], membership: { classSeatId: csid }, classSeatId: undefined }))
      .toBe('todo');
  });
});

describe('sortClassAssignments', () => {
  test('トピックなしが先頭、トピックはクラスの順、トピックの中は授業日の古い順', () => {
    const rows = [
      { classroomId: 'b2', topic: 'B', sortDate: '2026-12-05' },
      { classroomId: 'a1', topic: 'A', sortDate: '2026-12-01' },
      { classroomId: 'n1', topic: null, sortDate: '2026-12-09' },
      { classroomId: 'b1', topic: 'B', sortDate: '2026-12-02' },
      { classroomId: 'x1', topic: 'X（消えたトピック）', sortDate: '2026-11-01' },
    ];
    const sorted = sortClassAssignments(rows, ['A', 'B']).map(r => r.classroomId);
    expect(sorted).toEqual(['n1', 'a1', 'b1', 'b2', 'x1']);
  });

  test('授業日が同じなら classroomId で決める（並びがぶれない）', () => {
    const rows = [
      { classroomId: 'c2', topic: null, sortDate: '2026-12-01' },
      { classroomId: 'c1', topic: null, sortDate: '2026-12-01' },
    ];
    expect(sortClassAssignments(rows, []).map(r => r.classroomId)).toEqual(['c1', 'c2']);
  });

  test('授業日が未定の課題はトピックの中のいちばん下、未定どうしは sortDate（作った時刻）の順（#3481）', () => {
    const rows = [
      { classroomId: 'u2', topic: 'A', sortDate: '2026-12-01T02:00:00.000Z', lessonDateUndecided: true },
      { classroomId: 'a2', topic: 'A', sortDate: '2027-01-10' },
      { classroomId: 'u1', topic: 'A', sortDate: '2026-12-01T01:00:00.000Z', lessonDateUndecided: true },
      { classroomId: 'a1', topic: 'A', sortDate: '2026-11-01' },
      { classroomId: 'b1', topic: 'B', sortDate: '2026-10-01' },
      { classroomId: 'n1', topic: null, sortDate: '2026-12-31', lessonDateUndecided: true },
      { classroomId: 'n2', topic: null, sortDate: '2027-02-01' },
    ];
    const sorted = sortClassAssignments(rows, ['A', 'B']).map(r => r.classroomId);
    expect(sorted).toEqual(['n2', 'n1', 'a1', 'a2', 'u1', 'u2', 'b1']);
  });

  test('lessonDateUndecided が false の課題は今までどおりの並び', () => {
    const rows = [
      { classroomId: 'c2', topic: 'A', sortDate: '2026-12-02', lessonDateUndecided: false },
      { classroomId: 'c1', topic: 'A', sortDate: '2026-12-01' },
    ];
    expect(sortClassAssignments(rows, ['A']).map(r => r.classroomId)).toEqual(['c1', 'c2']);
  });
});

describe('resolveTodayAssignmentId', () => {
  test('アクティブな課題に無ければ null', () => {
    expect(resolveTodayAssignmentId({ todayAssignmentId: 'c1' }, ['c1', 'c2'])).toBe('c1');
    expect(resolveTodayAssignmentId({ todayAssignmentId: 'gone' }, ['c1'])).toBeNull();
    expect(resolveTodayAssignmentId({}, ['c1'])).toBeNull();
    expect(resolveTodayAssignmentId(undefined, ['c1'])).toBeNull();
  });
});

describe('latestPresenceBySeat', () => {
  const now = Date.parse('2026-12-10T10:00:00.000Z');

  test('1 時間以内の行を席番号ごとにまとめ、いちばん新しい課題を返す', () => {
    const seats = latestPresenceBySeat([
      { classroomId: 'c1', memberId: 'seat-03', lastActiveAt: '2026-12-10T09:30:00.000Z' },
      { classroomId: 'c2', memberId: 'seat-03', lastActiveAt: '2026-12-10T09:50:00.000Z' },
      { classroomId: 'c1', memberId: 'seat-01', lastActiveAt: '2026-12-10T09:10:00.000Z' },
      // 1 時間より前
      { classroomId: 'c1', memberId: 'seat-02', lastActiveAt: '2026-12-10T08:59:00.000Z' },
      // kick の tombstone
      { classroomId: 'c2', memberId: 'seat-04', lastActiveAt: '2026-12-10T09:59:00.000Z', kicked: true },
      // 席の形でない
      { classroomId: 'c2', memberId: 'teacher', lastActiveAt: '2026-12-10T09:59:00.000Z' },
    ], now);
    expect(seats).toEqual([
      { seatNumber: 1, classroomId: 'c1', lastActiveAt: '2026-12-10T09:10:00.000Z' },
      { seatNumber: 3, classroomId: 'c2', lastActiveAt: '2026-12-10T09:50:00.000Z' },
    ]);
  });
});

describe('latestPresenceBySeat の movedAt（#4030）', () => {
  const now = Date.parse('2026-12-10T10:00:00.000Z');

  test('movedAt のある行（一覧から別の課題へ移った前の課題の行）は数えない', () => {
    expect(latestPresenceBySeat([
      { classroomId: 'c1', memberId: 'seat-03', lastActiveAt: '2026-12-10T09:30:00.000Z', movedAt: '2026-12-10T09:20:00.000Z' },
    ], now)).toEqual([]);
  });

  test('移ったあとに前の行の lastActiveAt が新しくなっても、移った先を返す', () => {
    expect(latestPresenceBySeat([
      // 移った先
      { classroomId: 'c2', memberId: 'seat-03', lastActiveAt: '2026-12-10T09:20:00.000Z' },
      // 前の課題の画面が verify-session を呼んで lastActiveAt が新しくなった
      { classroomId: 'c1', memberId: 'seat-03', lastActiveAt: '2026-12-10T09:55:00.000Z', movedAt: '2026-12-10T09:20:00.000Z' },
    ], now)).toEqual([
      { seatNumber: 3, classroomId: 'c2', lastActiveAt: '2026-12-10T09:20:00.000Z' },
    ]);
  });
});

describe('todayLessonSortDate（今日の授業にする・#3812）', () => {
  // 2026-12-15 09:00 JST = 2026-12-15T00:00:00Z
  const now = Date.parse('2026-12-15T00:00:00.000Z');

  test('授業日を日本時間の今日の 0 時（GUI が日付から作る値と同じ形）にする', () => {
    expect(todayLessonSortDate(now, { sortDate: '2026-12-10T15:00:00.000Z' }))
      .toBe('2026-12-14T15:00:00.000Z');
  });

  test('日本時間の日付の境目: UTC の 14:59 はまだ前の日、15:00 から次の日', () => {
    expect(todayLessonSortDate(Date.parse('2026-12-15T14:59:59.999Z'), {}))
      .toBe('2026-12-14T15:00:00.000Z');
    expect(todayLessonSortDate(Date.parse('2026-12-15T15:00:00.000Z'), {}))
      .toBe('2026-12-15T15:00:00.000Z');
  });

  test('もう今日（日本時間）の授業日なら、いまの値を残す（同じ日の並びを崩さない）', () => {
    expect(todayLessonSortDate(now, { sortDate: '2026-12-15T02:30:00.000Z' }))
      .toBe('2026-12-15T02:30:00.000Z');
  });

  test('授業日が未定なら、sortDate が今日でも今日の 0 時にする', () => {
    expect(todayLessonSortDate(now, { sortDate: '2026-12-15T02:30:00.000Z', lessonDateUndecided: true }))
      .toBe('2026-12-14T15:00:00.000Z');
  });

  test('sortDate が無い・読めないときは今日の 0 時', () => {
    expect(todayLessonSortDate(now, { sortDate: 'bad' })).toBe('2026-12-14T15:00:00.000Z');
    expect(todayLessonSortDate(now, undefined)).toBe('2026-12-14T15:00:00.000Z');
  });
});

describe('seatStartedBefore（#3844）', () => {
  const CSID = '0b6f9a4e-3c2d-4e1f-9a8b-7c6d5e4f3a2b';
  const nowSec = 1_800_000_000;

  test('前の行も提出も無ければ false', () => {
    expect(seatStartedBefore({ previousRow: undefined, classSeatId: CSID, submissions: [], nowSec })).toBe(false);
  });

  test('前の行が同じ classSeatId なら true（kick の tombstone も含む）', () => {
    expect(seatStartedBefore({
      previousRow: { classSeatId: CSID, kicked: true }, classSeatId: CSID, submissions: [], nowSec,
    })).toBe(true);
  });

  test('前の行の classSeatId がちがう・自分の印が無いときは、行では true にしない', () => {
    expect(seatStartedBefore({
      previousRow: { classSeatId: 'other', kicked: true }, classSeatId: CSID, submissions: [], nowSec,
    })).toBe(false);
    expect(seatStartedBefore({
      previousRow: { kicked: true }, classSeatId: null, submissions: [], nowSec,
    })).toBe(false);
  });

  test('確定した提出があれば true。アップロード中・TTL が切れたものは数えない', () => {
    const base = { previousRow: undefined, classSeatId: CSID, nowSec };
    expect(seatStartedBefore({ ...base, submissions: [{ status: 'submitted', submittedAt: 'a' }] })).toBe(true);
    expect(seatStartedBefore({ ...base, submissions: [{ status: 'uploading', submittedAt: 'a' }] })).toBe(false);
    expect(seatStartedBefore({
      ...base, submissions: [{ status: 'returned', submittedAt: 'a', ttl: nowSec - 1 }],
    })).toBe(false);
  });
});
