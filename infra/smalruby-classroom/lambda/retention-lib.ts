/**
 * 課題にぶら下がるデータの保存期間（issue #3280）。
 *
 * - 席と提出の行は、課題の行より長く残さない。新しく書く ttl は、課題の ttl を上限にする
 *   （いまある行は書きかえない。人間の判断）。
 * - 行が消えたあとに運用者が戻せるよう、控え（ddb-archive/）と作品のファイルを
 *   「期限のあと約 AFTER_EXPIRY_RETENTION_DAYS 日」残す。S3 のライフサイクルは置いた日から数えるので、
 *   作品のファイルは行が消えたときに archiver が置き直して印（タグ）を付け、タグで絞った規則で消す。
 *
 * スタック（lib/classroom-stack.ts）と archiver（lambda/archiver.ts）の両方が読むので、
 * AWS の SDK に依存しない。
 */

/** 行が消えてから、控えと作品のファイルを残す日数の既定。 */
export const AFTER_EXPIRY_RETENTION_DAYS_DEFAULT = 90;

/** 期限切れの作品のファイルに付けるタグ（ライフサイクルの規則が絞る）。 */
export const EXPIRED_TAG_KEY = 'classroom-retention';
export const EXPIRED_TAG_VALUE = 'expired';

/** 印を付けた日時を残すメタデータ（x-amz-meta-expired-at）。あれば印が付いている。 */
export const EXPIRED_AT_METADATA = 'expired-at';

/**
 * 課題にぶら下がる行（席・提出）に書く ttl。いまから maxSeconds 後と、課題の ttl の早いほう。
 * 課題に ttl が無いときは、いまから maxSeconds 後（これまでどおり）。
 * @param classroom - 課題の行（読めなかったときは undefined）
 * @param nowSec - いまの epoch 秒
 * @param maxSeconds - いまから数えた上限（秒）
 * @returns 書く ttl（epoch 秒）
 */
export function ttlWithinClassroom(
  classroom: Record<string, unknown> | undefined,
  nowSec: number,
  maxSeconds: number,
): number {
  const fromNow = nowSec + maxSeconds;
  const classroomTtl = classroom?.ttl;
  return typeof classroomTtl === 'number' ? Math.min(fromNow, classroomTtl) : fromNow;
}

/**
 * 環境変数 AFTER_EXPIRY_RETENTION_DAYS を読む。空なら既定（90 日）。
 * @param value - 環境変数の値
 * @returns 日数（正の整数）
 */
export function parseAfterExpiryRetentionDays(value: string | undefined): number {
  if (value === undefined || value === '') return AFTER_EXPIRY_RETENTION_DAYS_DEFAULT;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1) {
    throw new Error(`AFTER_EXPIRY_RETENTION_DAYS must be a positive integer (got ${value}).`);
  }
  return days;
}
