/**
 * 課題の保存期限（TTL）を延ばすデータの直しの判断（issue #3237）。
 *
 * 課題は作った日から CLASSROOM_TTL_DAYS で消える。年度の途中で消えると困るので、
 * 期限を 1 年に延ばした。すでにある課題のうち、まだ消えていないものを
 * 「作った日 + 新しい日数」まで延ばし、課題にぶら下がる行（席・提出・レッスンの進み・
 * 共同の先生の索引）も、課題と同じ期限まで延ばす。
 *
 * どの判断も「延ばすだけ・縮めない・消えたものは生き返らせない」。
 * 書くのは bin/extend-classroom-ttl.ts。
 */

const DAY_SECONDS = 24 * 60 * 60;

/**
 * 課題の行（Classrooms）の新しい期限。延ばさないときは null。
 * - 課題の行だけ（参加コードと作った日を持つ。予約したキーの数の行は対象外）。
 * - まだ消えていない（ttl が今より後）。
 * - 作った日 + days が、いまの期限より後のときだけ。
 * @param item - Classrooms の 1 行
 * @param days - 新しい保存日数（作った日から）
 * @param nowSec - いまの epoch 秒
 * @returns 新しい ttl（epoch 秒）か null
 */
export function extendedClassroomTtl(
  item: Record<string, unknown>,
  days: number,
  nowSec: number,
): number | null {
  if (typeof item.joinCode !== 'string' || typeof item.createdAt !== 'string') return null;
  if (typeof item.ttl !== 'number' || item.ttl <= nowSec) return null;
  const created = Date.parse(item.createdAt);
  if (Number.isNaN(created)) return null;
  const target = Math.floor(created / 1000) + days * DAY_SECONDS;
  return target > item.ttl ? target : null;
}

/**
 * 課題にぶら下がる行（席・提出・レッスンの進み・共同の先生の索引）の新しい期限。
 * 延ばさないときは null。
 * - 退室させた席（kicked）は、短い期限の印なので延ばさない。
 * - 期限を持たない行・もう期限が過ぎた行は触らない。
 * - 課題の新しい期限より短いときだけ、課題の期限にそろえる。
 * @param row - 子の表の 1 行
 * @param classroomTtl - 課題の新しい ttl（epoch 秒）
 * @param nowSec - いまの epoch 秒
 * @returns 新しい ttl（epoch 秒）か null
 */
export function extendedChildTtl(
  row: Record<string, unknown>,
  classroomTtl: number,
  nowSec: number,
): number | null {
  if (row.kicked === true) return null;
  if (typeof row.ttl !== 'number' || row.ttl <= nowSec) return null;
  return classroomTtl > row.ttl ? classroomTtl : null;
}

/**
 * コマンドの引数。既定は dry-run・365 日。
 * @param argv - process.argv.slice(2)
 * @returns apply と days
 */
export function parseExtendTtlArgs(argv: string[]): { apply: boolean; days: number } {
  let apply = false;
  let days = 365;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--apply') {
      apply = true;
    } else if (arg === '--days') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 1) throw new Error('--days needs a positive integer');
      days = value;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return { apply, days };
}
