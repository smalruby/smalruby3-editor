/**
 * クラスの課題を選ぶ（EPIC #2704・#2987）の判断。
 *
 * 生徒が 1 つの課題に参加したあと、同じクラス（学級）のほかの課題を一覧から選んで移る。
 * 設計の正は docs/classroom/architecture.md の「クラスの課題を選ぶ」。
 *
 * I/O は handler.ts に置き、ここは判断だけを持つ。
 */

import { jstDate } from './ai-usage-lib';
import { latestCommittedSubmission } from './submission-lib';

/** 生徒の一覧に出す、自分の状態。 */
export type ClassAssignmentStatus = 'todo' | 'inProgress' | 'submitted' | 'returned';

/** ［いまの様子］で「いま開いている」とみなす時間（ミリ秒）。 */
export const PRESENCE_WINDOW_MS = 60 * 60 * 1000;

/**
 * 席を引き継げるまでの時間（#5375）。前の端末がこの時間使われていなければ、別の端末が同じ出席番号に
 * 待たずに入れる。夜寝る前まで使った Chromebook を、朝忘れた生徒が、1 時間目に借りた端末で入れる長さ。
 */
export const SEAT_TAKEOVER_MS = 8 * 60 * 60 * 1000;

/**
 * 引き継げる席の、最後に使った時刻の境目。席の行の `lastActiveAt` がこれ以前なら引き継げる。
 * `lastActiveAt` は ISO 8601（UTC）なので、文字のまま比べられる（条件付きの書きこみにもそのまま使う）。
 * @param nowMs - いまの時刻
 * @returns 境目の時刻（ISO 8601）
 */
export function seatTakeoverCutoff(nowMs: number): string {
  return new Date(nowMs - SEAT_TAKEOVER_MS).toISOString();
}

/**
 * その席を別の端末が引き継げるか。`lastActiveAt` の無い行は、いつ使ったか分からないので引き継げない。
 * @param row - 席の行（ClassroomMemberships）
 * @param nowMs - いまの時刻
 * @returns 引き継げるなら true
 */
export function isSeatTakeoverable(row: Record<string, unknown>, nowMs: number): boolean {
  return typeof row.lastActiveAt === 'string' && row.lastActiveAt <= seatTakeoverCutoff(nowMs);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `classSeatId`（同じ生徒が同じクラスの課題を移ったことを結ぶ印）の形が正しいか。
 * @param value - GUI が送ってきた値
 * @returns UUID の形の文字列なら true
 */
export function isValidClassSeatId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/**
 * 1 つの課題での、自分の状態。席番号は匿名なので、同じ席番号の記録を「自分の」として読む。
 * 1. 確定した提出が返却されている → returned
 * 2. 確定した提出がある → submitted
 * 3. 同じ classSeatId の参加の行がある（kick の tombstone を除く） → inProgress
 * 4. どれも無い → todo
 * @param args - 判断の材料
 * @param args.submissions - その課題の同じ席番号の提出（GSI で読んだもの）
 * @param args.membership - その課題の同じ席番号の参加の行（無ければ undefined）
 * @param args.classSeatId - 自分の classSeatId（無ければ undefined）
 * @returns 自分の状態
 */
export function classAssignmentStatus(args: {
  submissions: Record<string, unknown>[] | null | undefined;
  membership: Record<string, unknown> | null | undefined;
  classSeatId: string | null | undefined;
}): ClassAssignmentStatus {
  const latest = latestCommittedSubmission(args.submissions);
  if (latest) {
    return latest.status === 'returned' ? 'returned' : 'submitted';
  }
  const m = args.membership;
  if (m && m.kicked !== true && args.classSeatId && m.classSeatId === args.classSeatId) {
    return 'inProgress';
  }
  return 'todo';
}

/**
 * 参加（または移る）前から、その席でこの課題に取り組んでいたか（#3844）。
 * GUI はこれをセッションの `startedBefore` に入れ、ストリームの札を「前回のつづき」にする。
 * 1. 参加で上書きした前の行が同じ classSeatId を持っていた（kick の tombstone も含む。
 *    kick されても、その生徒が前に取り組んでいたことは変わらない） → true
 * 2. その席に確定した提出があり、TTL が切れていない → true
 *    （提出は席番号で結ぶ。課題の一覧の状態 `classAssignmentStatus` と同じ読み方）
 * 3. どれも無い → false
 * @param args - 判断の材料
 * @param args.previousRow - 参加の put が上書きした前の行（無ければ undefined）
 * @param args.classSeatId - この参加の classSeatId（クラスに属さなければ undefined）
 * @param args.submissions - その課題の同じ席番号の提出（GSI で読んだもの）
 * @param args.nowSec - いまの時刻（秒）
 * @returns 前から取り組んでいたなら true
 */
export function seatStartedBefore(args: {
  previousRow: Record<string, unknown> | null | undefined;
  classSeatId: string | null | undefined;
  submissions: Record<string, unknown>[] | null | undefined;
  nowSec: number;
}): boolean {
  const prev = args.previousRow;
  if (prev && args.classSeatId && prev.classSeatId === args.classSeatId) return true;
  const live = (args.submissions || [])
    .filter(sub => !(typeof sub.ttl === 'number' && sub.ttl < args.nowSec));
  return latestCommittedSubmission(live) !== null;
}

/**
 * 課題の授業日が未定か（#3481）。属性の無い古い課題は false。
 * 未定の課題も `sortDate` には作った時刻が入っている（並べる鍵として残す）。
 * @param item - Classrooms の item（または応答の行）
 * @returns `lessonDateUndecided` が true のときだけ true
 */
export function lessonDateUndecidedOf(item: Record<string, unknown> | null | undefined): boolean {
  return !!item && item.lessonDateUndecided === true;
}

/**
 * 生徒の一覧の並び。トピックなしが先頭、トピックはクラスの `topics` の順
 * （`topics` に無いトピックは最後）、トピックの中は授業日（`sortDate`）の古い順。
 * 授業日が未定の課題（`lessonDateUndecided: true`）はトピックの中のいちばん下で、
 * 未定どうしは `sortDate`（作った時刻 = 何時間目の順）で並べる（#3481）。
 * 標準課題から作った単元を上から順に進めるため。
 * @param rows - 課題（`topic` / `sortDate` / `classroomId` / `lessonDateUndecided` を持つ）
 * @param topics - クラスのトピックの順
 * @returns 並べた新しい配列
 */
export function sortClassAssignments<T extends {
  classroomId?: unknown; topic?: unknown; sortDate?: unknown; lessonDateUndecided?: unknown;
}>(
  rows: T[],
  topics: string[],
): T[] {
  const rank = (topic: unknown): number => {
    if (typeof topic !== 'string' || topic === '') return -1;
    const i = topics.indexOf(topic);
    return i === -1 ? topics.length : i;
  };
  return [...rows].sort((a, b) => {
    const ra = rank(a.topic);
    const rb = rank(b.topic);
    if (ra !== rb) return ra - rb;
    const ua = lessonDateUndecidedOf(a) ? 1 : 0;
    const ub = lessonDateUndecidedOf(b) ? 1 : 0;
    if (ua !== ub) return ua - ub;
    const da = String(a.sortDate || '');
    const db = String(b.sortDate || '');
    if (da !== db) return da < db ? -1 : 1;
    const ia = String(a.classroomId || '');
    const ib = String(b.classroomId || '');
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  });
}

/**
 * クラスの「今日の課題」。アーカイブ・別のクラスへの移動・TTL で消えた課題は、
 * 書き直さずに読むときに無いものとして扱う。
 * @param group - クラスの項目
 * @param activeAssignmentIds - そのクラスのアクティブな課題の classroomId
 * @returns 有効な todayAssignmentId。無ければ null
 */
export function resolveTodayAssignmentId(
  group: Record<string, unknown> | null | undefined,
  activeAssignmentIds: string[],
): string | null {
  const id = group && group.todayAssignmentId;
  if (typeof id !== 'string' || !id) return null;
  return activeAssignmentIds.includes(id) ? id : null;
}

/**
 * ［今日の授業にする］（#3812）で書く授業日（`sortDate`）。
 * 授業日は日本時間の日付の 0 時（GUI が `new Date('YYYY-MM-DDT00:00:00')` で作るのと同じ形）にする。
 * もう今日（日本時間）の授業日で未定でなければ、いまの値を残す（同じ日の課題の並びを崩さないため）。
 * @param nowMs - いまの時刻（ミリ秒）
 * @param item - 課題（`sortDate` / `lessonDateUndecided`）
 * @returns 書く sortDate（ISO 8601）
 */
export function todayLessonSortDate(
  nowMs: number,
  item: Record<string, unknown> | null | undefined,
): string {
  const today = jstDate(nowMs);
  const current = item && typeof item.sortDate === 'string' ? Date.parse(item.sortDate) : NaN;
  if (!isNaN(current) && !lessonDateUndecidedOf(item) && jstDate(current) === today) {
    return item!.sortDate as string;
  }
  return new Date(`${today}T00:00:00+09:00`).toISOString();
}

/**
 * ［いまの様子］: 参加の行を席番号ごとにまとめ、1 時間以内でいちばん新しい課題を返す。
 * ニックネームは返さない（出席番号だけ）。
 * 別の課題へ移った前の課題の行（`movedAt` あり。一覧から移った #4030・参加コードで入った #4044）は数えない。前の課題のトークンは生きているので、
 * 別のブラウザの前の画面が verify-session を呼ぶと、その行の `lastActiveAt` が新しくなるため。
 * @param rows - クラスの課題の参加の行（classroomId / memberId / lastActiveAt / kicked / movedAt）
 * @param nowMs - いまの時刻（ミリ秒）
 * @returns 席番号の順の `{seatNumber, classroomId, lastActiveAt}`
 */
export function latestPresenceBySeat(
  rows: Record<string, unknown>[],
  nowMs: number,
): { seatNumber: number; classroomId: string; lastActiveAt: string }[] {
  const bySeat = new Map<number, { seatNumber: number; classroomId: string; lastActiveAt: string }>();
  for (const row of rows) {
    if (row.kicked === true) continue;
    if (row.movedAt !== undefined && row.movedAt !== null) continue;
    const m = /^seat-(\d+)$/.exec(String(row.memberId || ''));
    if (!m) continue;
    const lastActiveAt = typeof row.lastActiveAt === 'string' ? row.lastActiveAt : '';
    const at = Date.parse(lastActiveAt);
    if (isNaN(at) || nowMs - at > PRESENCE_WINDOW_MS) continue;
    const seatNumber = parseInt(m[1], 10);
    const prev = bySeat.get(seatNumber);
    if (!prev || Date.parse(prev.lastActiveAt) < at) {
      bySeat.set(seatNumber, { seatNumber, classroomId: String(row.classroomId), lastActiveAt });
    }
  }
  return [...bySeat.values()].sort((a, b) => a.seatNumber - b.seatNumber);
}
