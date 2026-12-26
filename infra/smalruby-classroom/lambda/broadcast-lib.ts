/**
 * 全員へのお知らせ（EPIC #3859・issue #5143）の行の形と、出すかどうかの判断。
 *
 * 表 ClassroomNotifications に、先生の受信箱（teacherSub = 先生の sub）と分けて置く:
 * - お知らせの本体: teacherSub = BROADCAST_PARTITION。書くのは admin のスタックだけ。
 * - 先生ごとの印: teacherSub = broadcastReadPartition(sub)。この API だけが書く。
 *   受信箱の Query は件数の上限つきなので、印を混ぜると本物のお知らせが押し出される。
 */

export const BROADCAST_PARTITION = 'broadcast#all';

export const broadcastReadPartition = (sub: string): string => `broadcast-read#${sub}`;

type Row = Record<string, unknown>;

export interface TeacherBroadcast {
  notificationId: unknown;
  category: 'important' | 'news';
  title: unknown;
  body: unknown;
  link: unknown;
  startsAt: unknown;
  endsAt: unknown;
  readAt: unknown;
  dismissedAt: unknown;
  createdAt: unknown;
}

/**
 * いま先生に出すお知らせか。startsAt は含み、endsAt は含まない。
 * 日時が無い・読めないものは出さない（NaN との比較は false。終わりの無いお知らせを全員に出し続けない）。
 */
export const isBroadcastActive = (item: Row, nowMs: number): boolean =>
  !item.canceledAt &&
  Date.parse(String(item.startsAt)) <= nowMs &&
  nowMs < Date.parse(String(item.endsAt));

/** お知らせの本体に、その先生の印を重ねる。createdBy・ttl などの内部の項目は出さない。 */
export const toTeacherBroadcast = (item: Row, mark: Row | undefined): TeacherBroadcast => ({
  notificationId: item.notificationId,
  category: item.category === 'important' ? 'important' : 'news',
  title: item.title,
  body: item.body || null,
  link: item.link || null,
  startsAt: item.startsAt,
  endsAt: item.endsAt,
  readAt: mark?.readAt || null,
  dismissedAt: mark?.dismissedAt || null,
  createdAt: item.createdAt,
});

/** 印の ttl。お知らせと同じ値にする。無ければ endsAt（印の行を残し続けないため）。 */
export const broadcastMarkTtl = (item: Row): number =>
  typeof item.ttl === 'number' ? item.ttl : Math.ceil(Date.parse(String(item.endsAt)) / 1000);
