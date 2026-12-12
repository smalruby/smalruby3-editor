/**
 * 席と提出の行の保存期限を、課題の期限にそろえる（issue #3280）。
 */
import {
  AFTER_EXPIRY_RETENTION_DAYS_DEFAULT,
  EXPIRED_TAG_KEY,
  EXPIRED_TAG_VALUE,
  parseAfterExpiryRetentionDays,
  ttlWithinClassroom,
} from '../retention-lib';

const DAY = 24 * 60 * 60;
const now = 1_800_000_000;

describe('ttlWithinClassroom', () => {
  test('課題の期限が先にくるなら、課題の期限にそろえる', () => {
    expect(ttlWithinClassroom({ ttl: now + 30 * DAY }, now, 365 * DAY)).toBe(now + 30 * DAY);
  });

  test('いまから数えた期限のほうが先なら、そちらを使う（延ばしすぎない）', () => {
    expect(ttlWithinClassroom({ ttl: now + 400 * DAY }, now, 365 * DAY)).toBe(now + 365 * DAY);
  });

  test('課題に期限が無いときは、いまから数える（これまでどおり）', () => {
    expect(ttlWithinClassroom({}, now, 365 * DAY)).toBe(now + 365 * DAY);
    expect(ttlWithinClassroom({ ttl: 'x' }, now, 365 * DAY)).toBe(now + 365 * DAY);
    expect(ttlWithinClassroom(undefined, now, 365 * DAY)).toBe(now + 365 * DAY);
  });
});

describe('parseAfterExpiryRetentionDays', () => {
  test('既定は 90 日', () => {
    expect(AFTER_EXPIRY_RETENTION_DAYS_DEFAULT).toBe(90);
    expect(parseAfterExpiryRetentionDays(undefined)).toBe(90);
    expect(parseAfterExpiryRetentionDays('')).toBe(90);
  });

  test('正の整数を読む', () => {
    expect(parseAfterExpiryRetentionDays('30')).toBe(30);
  });

  test('正の整数でなければ落とす', () => {
    expect(() => parseAfterExpiryRetentionDays('0')).toThrow();
    expect(() => parseAfterExpiryRetentionDays('abc')).toThrow();
    expect(() => parseAfterExpiryRetentionDays('1.5')).toThrow();
  });
});

test('期限切れの印のタグ', () => {
  expect(EXPIRED_TAG_KEY).toBe('classroom-retention');
  expect(EXPIRED_TAG_VALUE).toBe('expired');
});
