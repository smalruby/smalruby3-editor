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

// --- 出し直しで引き継ぐもの (issue #5513) ---

/** 新しい提出が覚えておく、置きかえた提出の id の数の上限（新しいものから）。 */
export const MAX_REPLACED_SUBMISSION_IDS = 20;

/** 出し直した新しい提出の行に、前の提出から引き継ぐもの。 */
export interface CarriedFeedback {
  /** 返却済みの提出の、いちばん新しい先生のコメント。無ければ null。 */
  previousTeacherComment: string | null;
  /** 先生が「ほかの生徒に見せない」にしていたか。 */
  hiddenFromPeers: boolean;
  /** 置きかえた提出の id（古い順）。古い画面からの返却に「出し直された」と答えるため。 */
  replacedSubmissionIds: string[];
}

const commentOrNull = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/**
 * 出し直す前のコメント（`previousTeacherComment`）。無ければ null。
 * 返却のコメントではないので、`teacherComment` の代わりに使わない。
 * @param item - Submissions の行
 */
export function previousTeacherCommentOf(item: Record<string, unknown>): string | null {
  return commentOrNull(item.previousTeacherComment);
}

/**
 * 「直して、もう一度出してもらう」の印。返却済みの提出のときだけ true になりうる。
 * 印の無い返却（前からある返却・印を送らない画面）は「見ました」と同じ false。
 * @param item - Submissions の行
 */
export function resubmitRequestedOf(item: Record<string, unknown>): boolean {
  return item.status === 'returned' && item.resubmitRequested === true;
}

/**
 * 置きかえる提出から、新しい提出に引き継ぐものを決める。
 * コメントは、新しい提出から順に見て、返却済みならそのコメントを、コメントなしの返却・未返却なら、
 * その行が持っていた前のコメントを採る。返却していない提出の `teacherComment` は使わない。
 * @param replaced - 置きかえる、同じ席の提出の行
 */
export function carriedFeedbackOf(replaced: Record<string, unknown>[]): CarriedFeedback {
  const oldestFirst = [...replaced].sort((a, b) =>
    (String(a.submittedAt || '') < String(b.submittedAt || '') ? -1 : 1));
  const committed = oldestFirst.filter(isCommittedSubmission).reverse();
  let comment: string | null = null;
  for (const item of committed) {
    comment = (item.status === 'returned' ? commentOrNull(item.teacherComment) : null) || previousTeacherCommentOf(item);
    if (comment) break;
  }
  const ids = oldestFirst.flatMap(item => [
    ...(Array.isArray(item.replacedSubmissionIds) ? item.replacedSubmissionIds as string[] : []),
    item.submissionId as string,
  ]);
  return {
    previousTeacherComment: comment,
    hiddenFromPeers: committed[0]?.hiddenFromPeers === true,
    replacedSubmissionIds: [...new Set(ids)].slice(-MAX_REPLACED_SUBMISSION_IDS),
  };
}

/**
 * 引き継ぐもののうち、行に書く属性（無いものは書かない）。
 * @param carried - 引き継ぐもの
 */
export function carriedFeedbackAttributes(carried: CarriedFeedback): Record<string, unknown> {
  return {
    ...(carried.previousTeacherComment ? { previousTeacherComment: carried.previousTeacherComment } : {}),
    ...(carried.hiddenFromPeers ? { hiddenFromPeers: true } : {}),
    ...(carried.replacedSubmissionIds.length > 0 ? { replacedSubmissionIds: carried.replacedSubmissionIds } : {}),
  };
}

/** 引き継ぐものを決めるときに読む属性。どれかが変わっていたら、読み直して決め直す。 */
const CARRY_SOURCE_FIELDS = [
  'status', 'teacherComment', 'previousTeacherComment', 'hiddenFromPeers', 'replacedSubmissionIds',
];

/**
 * 「引き継ぐものを決めたときの内容のままの行だけ」を消すための条件。
 * @param item - 引き継ぐものを決めるのに使った行
 */
export function unchangedSinceReadCondition(item: Record<string, unknown>): {
  ConditionExpression: string;
  ExpressionAttributeNames: Record<string, string>;
  ExpressionAttributeValues: Record<string, unknown>;
} {
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  const parts = CARRY_SOURCE_FIELDS.map((field, i) => {
    names[`#f${i}`] = field;
    if (item[field] === undefined) return `attribute_not_exists(#f${i})`;
    values[`:f${i}`] = item[field];
    return `#f${i} = :f${i}`;
  });
  return {
    ConditionExpression: parts.join(' AND '), ExpressionAttributeNames: names, ExpressionAttributeValues: values,
  };
}
