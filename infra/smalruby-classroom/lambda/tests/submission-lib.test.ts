import {
  MAX_REPLACED_SUBMISSION_IDS,
  SUBMISSION_STATUS_UPLOADING,
  carriedFeedbackOf,
  isCommittedSubmission,
  latestCommittedSubmission,
  unchangedSinceReadCondition,
} from '../submission-lib';

/**
 * 作品のアップロードが済む前の提出（status=uploading・issue #2854）を、
 * 一覧や「生徒ごとに 1 件」の読み取りから外すための判断。
 */
describe('isCommittedSubmission', () => {
  test('uploading は確定していない。submitted / returned / status の無い行は確定している', () => {
    expect(isCommittedSubmission({ status: SUBMISSION_STATUS_UPLOADING })).toBe(false);
    expect(isCommittedSubmission({ status: 'submitted' })).toBe(true);
    expect(isCommittedSubmission({ status: 'returned' })).toBe(true);
    expect(isCommittedSubmission({})).toBe(true);
  });

  test('行が無ければ確定していない', () => {
    expect(isCommittedSubmission(null)).toBe(false);
    expect(isCommittedSubmission(undefined)).toBe(false);
  });
});

describe('latestCommittedSubmission', () => {
  test('uploading を外し、いちばん新しい提出を返す', () => {
    const latest = latestCommittedSubmission([
      { submissionId: 'a', status: 'submitted', submittedAt: '2026-11-01T00:00:00Z' },
      { submissionId: 'b', status: 'uploading', submittedAt: '2026-11-03T00:00:00Z' },
      { submissionId: 'c', status: 'returned', submittedAt: '2026-11-02T00:00:00Z' },
    ]);
    expect(latest?.submissionId).toBe('c');
  });

  test('確定した提出が無ければ null', () => {
    expect(latestCommittedSubmission([{ submissionId: 'b', status: 'uploading' }])).toBeNull();
    expect(latestCommittedSubmission([])).toBeNull();
    expect(latestCommittedSubmission(undefined)).toBeNull();
  });
});

describe('carriedFeedbackOf (issue #5513)', () => {
  const row = (submissionId: string, submittedAt: string, over = {}) =>
    ({ submissionId, submittedAt, status: 'submitted', ...over });

  test('何も置きかえなければ、引き継ぐものは無い', () => {
    expect(carriedFeedbackOf([])).toEqual({
      previousTeacherComment: null, hiddenFromPeers: false, replacedSubmissionIds: [],
    });
  });

  test('並びによらず、いちばん新しい返却のコメントを採る。uploading と未返却のコメントは使わない', () => {
    const rows = [
      row('c', '3', { teacherComment: '書きかけ', hiddenFromPeers: true }),
      row('d', '4', { status: 'uploading', teacherComment: 'x' }),
      row('a', '1', { status: 'returned', teacherComment: '1 回目' }),
      row('b', '2', { status: 'returned', teacherComment: '2 回目' }),
    ];
    expect(carriedFeedbackOf(rows)).toEqual({
      previousTeacherComment: '2 回目', hiddenFromPeers: true, replacedSubmissionIds: ['a', 'b', 'c', 'd'],
    });
  });

  test('置きかえた id は前のものも引き継ぎ、上限を超えたら古いものから落とす', () => {
    const old = Array.from({ length: MAX_REPLACED_SUBMISSION_IDS }, (_, i) => `old-${i}`);
    const ids = carriedFeedbackOf([row('new', '1', { replacedSubmissionIds: old })]).replacedSubmissionIds;
    expect(ids).toHaveLength(MAX_REPLACED_SUBMISSION_IDS);
    expect(ids[0]).toBe('old-1');
    expect(ids[ids.length - 1]).toBe('new');
  });
});

describe('unchangedSinceReadCondition (issue #5513)', () => {
  test('無い属性は「無いまま」、ある属性は「同じ値のまま」を条件にする', () => {
    const condition = unchangedSinceReadCondition({ status: 'submitted', teacherComment: '' });
    expect(condition.ConditionExpression).toBe('#f0 = :f0 AND #f1 = :f1 AND attribute_not_exists(#f2)'
      + ' AND attribute_not_exists(#f3) AND attribute_not_exists(#f4)');
    expect(condition.ExpressionAttributeNames['#f1']).toBe('teacherComment');
    expect(condition.ExpressionAttributeValues).toEqual({ ':f0': 'submitted', ':f1': '' });
  });
});
