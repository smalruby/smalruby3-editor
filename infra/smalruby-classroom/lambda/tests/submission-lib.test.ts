import {
  SUBMISSION_STATUS_UPLOADING,
  isCommittedSubmission,
  latestCommittedSubmission,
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
