/**
 * 提出の状態の判断 (issue #2854)。
 *
 * 新しい GUI は提出を 2 段で行う: 作成（`confirm: true`）で `status: 'uploading'` の行を
 * 書いて presigned URL を受け取り、作品のアップロードが済んでから確定の API で
 * `submitted` にする。確定するまでは、同じ席の前の提出が残っている。
 * そのため、同じ席に `uploading` と前の提出が並ぶことがある。`uploading` の行は
 * 先生の一覧・ほかの生徒の一覧・続きから・未返却の数などの対象にしない。
 *
 * I/O は handler.ts に置き、ここは判断だけを持つ。
 */

/** 作品のアップロードが済む前の提出の status。 */
export const SUBMISSION_STATUS_UPLOADING = 'uploading';

/**
 * 確定した提出か（アップロードが済む前の行ではないか）。
 * `confirm` を送らない古い GUI の提出は、作った時点で `submitted` なので確定している。
 * @param item - Submissions の行
 * @returns 確定していれば true
 */
export function isCommittedSubmission(item: Record<string, unknown> | null | undefined): boolean {
  return !!item && item.status !== SUBMISSION_STATUS_UPLOADING;
}

/**
 * 1 つの席の提出のうち、確定したもので、いちばん新しいもの。
 * @param items - 1 つの席の提出（GSI `classroomId-memberId-index` で読んだもの）
 * @returns いちばん新しい確定した提出。無ければ null
 */
export function latestCommittedSubmission(
  items: Record<string, unknown>[] | null | undefined,
): Record<string, unknown> | null {
  let latest: Record<string, unknown> | null = null;
  for (const item of items || []) {
    if (!isCommittedSubmission(item)) continue;
    if (!latest || String(item.submittedAt || '') > String(latest.submittedAt || '')) {
      latest = item;
    }
  }
  return latest;
}
