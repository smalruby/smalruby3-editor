/**
 * 先生の受信箱（個別のお知らせ）を、届いた所をまたいで 1 つに見せる（issue #5144）。
 *
 * 共同の先生はメールでしか登録されておらず、sub が分からない。admin のスタックは
 * co-teacher#<メール> に書き、この API が確かめたメールの分だけを読む。
 * 同じお知らせは、どの宛先にも同じ notificationId で書かれている。
 */

type Row = Record<string, unknown>;

/**
 * その先生の受信箱のパーティション。
 * @param sub - 先生の sub
 * @param email - 確かめ・正規化の済んだメール（無ければ null）
 */
export const inboxPartitions = (sub: string, email: string | null): string[] =>
  email ? [sub, `co-teacher#${email}`] : [sub];

/** 受信箱を合わせて新しい順に並べる。同じお知らせは 1 件にし、どちらかが既読なら既読とみなす。 */
export const mergeInboxes = (inboxes: Row[][], limit: number): Row[] => {
  const byId = new Map<string, Row>();
  for (const item of inboxes.flat()) {
    const id = String(item.notificationId);
    const seen = byId.get(id);
    byId.set(id, seen ? { ...seen, readAt: seen.readAt || item.readAt } : item);
  }
  return [...byId.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, limit)
    .map(([, item]) => item);
};
