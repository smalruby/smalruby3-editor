/**
 * お知らせ（EPIC #1111 / #3859）の行き先・宛先・全員へのお知らせの判断。
 *
 * 行の形の正は docs/classroom/architecture.md の「ClassroomNotifications テーブル」。
 * パーティションの名前は、読む側の infra/smalruby-classroom/lambda/broadcast-lib.ts・
 * inbox-lib.ts とそろえる（プロジェクトをまたいで import できないため、それぞれが持つ）。
 */

import { isDeepStrictEqual } from 'util';

type Row = Record<string, unknown>;

/** 全員へのお知らせの本体を置くパーティション。 */
export const BROADCAST_PARTITION = 'broadcast#all';

/** メールでしか分からない共同の先生の受信箱。email は正規化したもの。 */
export const coTeacherInboxPartition = (email: string): string => `co-teacher#${email}`;

/** 送信の番号を使ったことを残す行のパーティション。先生の受信箱とは重ならない。 */
export const broadcastSendPartition = (sendId: string): string => `broadcast-send#${sendId}`;

/** 送信の番号の形（画面が作る UUID など）。 */
export const isSendId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(value);

/** 先生に届く中身が同じか（作った日時や、作った人は見ない）。 */
export const isSameBroadcast = (a: Row, b: Row): boolean => {
  const content = ({ category, title, body, startsAt, endsAt, link }: Row) =>
    ({ category, title, body, startsAt, endsAt, link: link || null });
  return isDeepStrictEqual(content(a), content(b));
};

/**
 * 使い方のページ（/guide/<ページ>/）のパス。`.`・`%`・`?`・`//` を通さないので、
 * /guide/ の外にも、ほかのサイトにも出られない。
 */
const GUIDE_PATH = /^\/guide\/(?:[a-z0-9-]+\/)+$/;
const MAX_GUIDE_PATH_LENGTH = 200;

/**
 * 行き先を、先生の画面が開ける決まった種類だけにする。知らない項目は落とす。
 * - classroom: その課題の詳細
 * - shared-mine: みんなの課題の「自分の投稿」
 * - guide: スモウルビーの使い方のページ
 * @param link - 受け取った行き先
 * @returns 保存する行き先。通せないものは null
 */
export const normalizeLink = (link: unknown): Row | null => {
  if (!link || typeof link !== 'object') return null;
  const { kind, classroomId, sharedId, path } = link as Row;
  if (kind === 'classroom') {
    return typeof classroomId === 'string' && classroomId ? { kind, classroomId } : null;
  }
  if (kind === 'shared-mine') {
    return typeof sharedId === 'string' && sharedId ? { kind, sharedId } : { kind };
  }
  if (kind === 'guide') {
    return typeof path === 'string' && path.length <= MAX_GUIDE_PATH_LENGTH && GUIDE_PATH.test(path)
      ? { kind, path }
      : null;
  }
  return null;
};

/**
 * 課題を管理する先生の受信箱（重なりなし）。classroom の canManageViaGroup と同じ範囲:
 * 課題の持ち主・共同の先生と、その課題が入っているクラスの持ち主・共同の先生。
 * @param classroom - 課題の行
 * @param group - 課題が入っているクラスの行（無ければ null）
 * @returns 書き込み先のパーティション
 */
export const managerInboxPartitions = (classroom: Row, group: Row | null): string[] => {
  const partitions = new Set<string>();
  for (const item of [classroom, group]) {
    if (!item) continue;
    if (typeof item.teacherSub === 'string' && item.teacherSub) partitions.add(item.teacherSub);
    for (const entry of Array.isArray(item.coTeacherEmails) ? item.coTeacherEmails : []) {
      const email = typeof entry === 'string' ? entry.trim().toLowerCase() : '';
      if (email) partitions.add(coTeacherInboxPartition(email));
    }
  }
  return [...partitions];
};

/** `Date#toISOString` の形（UTC・ミリ秒つき）の日時だけを通す。無い日付（2 月 30 日）も落とす。 */
export const isUtcTimestamp = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  const ms = Date.parse(value);
  return !Number.isNaN(ms) && new Date(ms).toISOString() === value;
};

export type BroadcastState = 'scheduled' | 'active' | 'ended' | 'canceled';

/** いまの様子。startsAt は含み、endsAt は含まない（classroom の isBroadcastActive と同じ）。 */
export const broadcastState = (item: Row, nowMs: number): BroadcastState => {
  if (item.canceledAt) return 'canceled';
  if (nowMs < Date.parse(String(item.startsAt))) return 'scheduled';
  return nowMs < Date.parse(String(item.endsAt)) ? 'active' : 'ended';
};

/** 運営の画面に返す形。 */
export const mapBroadcastForAdmin = (item: Row, nowMs: number) => ({
  notificationId: item.notificationId,
  category: item.category,
  title: item.title,
  body: item.body,
  link: item.link || null,
  startsAt: item.startsAt,
  endsAt: item.endsAt,
  createdBy: item.createdBy,
  createdAt: item.createdAt,
  canceledAt: item.canceledAt || null,
  canceledBy: item.canceledBy || null,
  state: broadcastState(item, nowMs),
});
