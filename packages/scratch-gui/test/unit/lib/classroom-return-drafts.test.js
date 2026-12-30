/* eslint-env jest */
/**
 * 返却の下書き（コメントと「もう一度」の選択）と、出し直された提出の読み方（#5554）。
 */
import { enrichMembers } from '../../../src/containers/use-teacher-classrooms.js';
import { describeEvalResult } from '../../../src/lib/classroom-evaluation/eval-status.js';
import {
    isSubmissionReplaced,
    memberDraftsForClassroom,
    memberReturnDraftsForClassroom,
    nextMemberDraft,
    unsavedMemberCommentDrafts,
} from '../../../src/lib/classroom-teacher-work.js';

const member = { memberId: 'seat-03', submissionId: 'sub-1', teacherComment: 'いいね' };

describe('nextMemberDraft', () => {
    test('同じ提出なら、コメントと選択の両方が残る', () => {
        const typed = nextMemberDraft(null, member, { text: '直そう' });
        expect(typed).toEqual({ text: '直そう', base: 'いいね', submissionId: 'sub-1' });
        expect(nextMemberDraft(typed, member, { resubmit: true })).toEqual({ ...typed, resubmit: true });
    });

    test('新しい提出で書き足すと、コメントは続きから、「もう一度」は外れる', () => {
        const old = { text: '直そう', base: 'いいね', submissionId: 'sub-1', resubmit: true };
        const resubmitted = { memberId: 'seat-03', submissionId: 'sub-2', teacherComment: '' };
        expect(nextMemberDraft(old, resubmitted, { text: '直そう！' })).toEqual({
            text: '直そう！',
            base: '',
            submissionId: 'sub-2',
        });
        expect(nextMemberDraft(old, resubmitted, { resubmit: true })).toMatchObject({
            text: '直そう',
            submissionId: 'sub-2',
            resubmit: true,
        });
    });
});

test('選択だけの下書きは、コメントの下書きに数えない', () => {
    const drafts = { 'c1\nseat-03': { base: '', submissionId: 'sub-1', resubmit: true } };
    expect(memberDraftsForClassroom(drafts, 'c1')).toEqual({});
    expect(memberReturnDraftsForClassroom(drafts, 'c1')).toEqual({
        'seat-03': { submissionId: 'sub-1', resubmit: true },
    });
    expect(memberReturnDraftsForClassroom(drafts, 'c2')).toEqual({});
    expect(unsavedMemberCommentDrafts(drafts, 'c1', [member])).toBe(false);
});

test('出し直しと重なった失敗は、reason で見分ける（error の文では見分けない）', () => {
    expect(isSubmissionReplaced({ status: 409, body: { reason: 'submissionReplaced' } })).toBe(true);
    expect(isSubmissionReplaced({ status: 409, message: 'Submission not found', body: {} })).toBe(false);
    expect(isSubmissionReplaced(null)).toBe(false);
});

test('提出の印と前のコメントが、着席している席と退出した席の両方に入る', () => {
    const sub = (memberId) => ({
        memberId,
        submissionId: 's',
        submittedAt: '2026-12-01',
        status: 'returned',
        resubmitRequested: true,
        previousTeacherComment: '前の',
    });
    const rows = enrichMembers(
        { members: [{ memberId: 'seat-01' }] },
        { submissions: [sub('seat-01'), sub('seat-02')] },
    );
    expect(rows).toHaveLength(2);
    rows.forEach((row) => expect(row).toMatchObject({ resubmitRequested: true, previousTeacherComment: '前の' }));
});

describe('describeEvalResult — 返せなかった席', () => {
    test('返した件数と、返せなかった席を出す', () => {
        const result = describeEvalResult({ kind: 'return', count: 2, replacedSeats: [2, 7] });
        expect(result).toMatchObject({ values: { count: 2 }, failed: false });
        expect(result.note.values).toEqual({ seats: '2, 7' });
    });

    test('途中で止まったときも出す。無ければ出さない', () => {
        expect(describeEvalResult({ kind: 'return', failed: true, replacedSeats: [1] }).note.values.seats).toBe('1');
        expect(describeEvalResult({ kind: 'return', count: 2 }).note).toBeUndefined();
    });
});
