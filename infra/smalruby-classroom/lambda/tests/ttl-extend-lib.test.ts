import { extendedChildTtl, extendedClassroomTtl, parseExtendTtlArgs } from '../ttl-extend-lib';

const DAY = 24 * 60 * 60;
const createdAt = '2026-10-01T00:00:00.000Z';
const createdSec = Date.parse(createdAt) / 1000;
const now = createdSec + 30 * DAY;
const classroom = { classroomId: 'c1', joinCode: 'abc234', createdAt, ttl: createdSec + 90 * DAY };

describe('extendedClassroomTtl', () => {
  test('まだ消えていない課題を、作った日から 365 日まで延ばす', () => {
    expect(extendedClassroomTtl(classroom, 365, now)).toBe(createdSec + 365 * DAY);
  });

  test('もう期限が過ぎた課題は延ばさない', () => {
    expect(extendedClassroomTtl(classroom, 365, createdSec + 91 * DAY)).toBeNull();
  });

  test('すでに長い期限は縮めない', () => {
    expect(extendedClassroomTtl({ ...classroom, ttl: createdSec + 400 * DAY }, 365, now)).toBeNull();
  });

  test('課題でない行（数の行）は触らない', () => {
    expect(extendedClassroomTtl({ classroomId: '#quota#x', ttl: now + DAY }, 365, now)).toBeNull();
  });

  test('期限を持たない行・作った日が読めない行は触らない', () => {
    expect(extendedClassroomTtl({ ...classroom, ttl: undefined }, 365, now)).toBeNull();
    expect(extendedClassroomTtl({ ...classroom, createdAt: 'x' }, 365, now)).toBeNull();
  });
});

describe('extendedChildTtl', () => {
  const target = createdSec + 365 * DAY;

  test('課題の新しい期限にそろえる', () => {
    expect(extendedChildTtl({ ttl: now + 60 * DAY }, target, now)).toBe(target);
  });

  test('退室させた席は延ばさない', () => {
    expect(extendedChildTtl({ ttl: now + 3600, kicked: true }, target, now)).toBeNull();
  });

  test('期限が過ぎた行・期限の無い行・すでに長い行は触らない', () => {
    expect(extendedChildTtl({ ttl: now - 1 }, target, now)).toBeNull();
    expect(extendedChildTtl({}, target, now)).toBeNull();
    expect(extendedChildTtl({ ttl: target + 1 }, target, now)).toBeNull();
  });
});

describe('parseExtendTtlArgs', () => {
  test('既定は dry-run・365 日', () => {
    expect(parseExtendTtlArgs([])).toEqual({ apply: false, days: 365 });
  });

  test('--apply と --days', () => {
    expect(parseExtendTtlArgs(['--apply', '--days', '400'])).toEqual({ apply: true, days: 400 });
  });

  test('知らない引数・正しくない日数は止める', () => {
    expect(() => parseExtendTtlArgs(['--force'])).toThrow(/unknown/);
    expect(() => parseExtendTtlArgs(['--days', '0'])).toThrow(/positive/);
  });
});
