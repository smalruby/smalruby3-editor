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
