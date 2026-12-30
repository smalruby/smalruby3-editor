/* eslint-env jest */
/**
 * メンバー詳細の返却: 「見ました」と「もう一度」の選択・前のコメント・出し直しと重なったとき
 * （EPIC #5514 S3・#5554。T30〜T33・T38・T42・T43・O8a・O9a・O12a・O12b・H17）。
 */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherEvaluationDetail from '../../../src/components/classroom-modal/teacher-evaluation-detail.jsx';
import TeacherMemberDetail from '../../../src/components/classroom-modal/teacher-member-detail.jsx';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';

const member = (over = {}) => ({
    memberId: 'seat-3',
    hasSubmission: true,
    submissionId: 'sub-1',
    submissionStatus: 'submitted',
    screenshotUrls: [],
    teacherComment: '',
    ...over,
});

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
const seen = () => byTestId('classroom-member-detail-return-seen');
const again = () => byTestId('classroom-member-detail-return-resubmit');
const button = () => byTestId('classroom-member-detail-return');
const notice = () => byTestId('classroom-member-detail-new-submission');

const renderDetail = (m, props = {}) => {
    const handlers = {
        onReturnSubmission: jest.fn(),
        onChangeCommentDraft: jest.fn(),
        onChangeResubmit: jest.fn(),
        onShowNewSubmission: jest.fn(),
    };
    const ui = (mm, more) => (
        <IntlProvider locale="en">
            <TeacherMemberDetail
                isLoading={false}
                memberMap={{ [mm.memberId]: mm }}
                members={[mm]}
                selectedMember={mm.memberId}
                onDeleteMember={jest.fn()}
                onOpenSubmission={jest.fn()}
                {...handlers}
                {...more}
            />
        </IntlProvider>
    );
    const view = render(ui(m, props));
    return { ...handlers, update: (mm, more = {}) => view.rerender(ui(mm, more)) };
};

describe('返すときの選択', () => {
    test('はじめは「見ました」で、そのまま返すと印は付かない', () => {
        const { onReturnSubmission } = renderDetail(member());
        expect(seen()).toBeChecked();
        expect(again()).not.toBeChecked();
        fireEvent.click(button());
        expect(onReturnSubmission).toHaveBeenCalledWith('sub-1', '', false);
    });

    test('「もう一度」を選ぶと container に伝え、選んだまま返す', () => {
        const { onChangeResubmit, onReturnSubmission, update } = renderDetail(member());
        fireEvent.click(again());
        expect(onChangeResubmit).toHaveBeenCalledWith('seat-3', true);
        update(member(), {
            commentDrafts: { 'seat-3': '直そう' },
            returnDrafts: { 'seat-3': { submissionId: 'sub-1', resubmit: true } },
        });
        expect(again()).toBeChecked();
        fireEvent.click(button());
        expect(onReturnSubmission).toHaveBeenCalledWith('sub-1', '直そう', true);
    });

    test('返したあとは、変えるまで押せない。選択かコメントを変えると返し直せる', () => {
        const returned = member({ submissionStatus: 'returned', teacherComment: 'よい', resubmitRequested: true });
        const { onReturnSubmission, update } = renderDetail(returned);
        expect(again()).toBeChecked();
        expect(button()).toBeDisabled();
        expect(button()).toHaveTextContent('Returned');

        update(returned, { returnDrafts: { 'seat-3': { submissionId: 'sub-1', resubmit: false } } });
        expect(seen()).toBeChecked();
        expect(button()).toBeEnabled();
        fireEvent.click(button());
        expect(onReturnSubmission).toHaveBeenLastCalledWith('sub-1', 'よい', false);

        update(returned, { commentDrafts: { 'seat-3': 'とてもよい' } });
        expect(button()).toBeEnabled();
        fireEvent.click(button());
        expect(onReturnSubmission).toHaveBeenLastCalledWith('sub-1', 'とてもよい', true);
    });
});

describe('前のコメント', () => {
    test('いまのコメントと分けて出す。欄には入れない', () => {
        renderDetail(member({ previousTeacherComment: '色を足そう' }));
        expect(byTestId('classroom-member-detail-previous-comment')).toHaveTextContent('色を足そう');
        expect(byTestId('classroom-member-detail-comment')).toHaveValue('');
        expect(button()).toBeEnabled();
    });

    test('新しく返却しても残る。無ければ枠ごと出さない', () => {
        const { update } = renderDetail(
            member({ submissionStatus: 'returned', teacherComment: '良くなった', previousTeacherComment: '色を足そう' }),
        );
        expect(byTestId('classroom-member-detail-previous-comment')).toHaveTextContent('色を足そう');
        expect(byTestId('classroom-member-detail-comment')).toHaveValue('良くなった');
        update(member({ previousTeacherComment: null }));
        expect(byTestId('classroom-member-detail-previous-comment')).toBeNull();
    });
});

describe('出し直しと重なったとき', () => {
    const drafts = {
        commentDrafts: { 'seat-3': '上手です' },
        returnDrafts: { 'seat-3': { submissionId: 'sub-1', resubmit: true } },
    };

    test('新しい提出を表示するまで返せない。書いたコメントは残る', () => {
        const { onShowNewSubmission } = renderDetail(member(), { ...drafts, replacedSubmissionIds: ['sub-1'] });
        expect(notice()).toBeInTheDocument();
        expect(button()).toBeDisabled();
        expect(again()).toBeNull();
        expect(byTestId('classroom-member-detail-comment')).toHaveValue('上手です');
        fireEvent.click(byTestId('classroom-member-detail-show-new'));
        expect(onShowNewSubmission).toHaveBeenCalledTimes(1);
    });

    test('新しい提出が表示されたら（自動の読み直しでも）、下書きは残り、「もう一度」は外れ、返せる', () => {
        const { onReturnSubmission, update } = renderDetail(member(), drafts);
        expect(notice()).toBeNull();
        update(member({ submissionId: 'sub-2' }), { ...drafts, replacedSubmissionIds: ['sub-1'] });
        expect(notice()).toBeInTheDocument();
        expect(byTestId('classroom-member-detail-show-new')).toBeNull();
        expect(byTestId('classroom-member-detail-comment')).toHaveValue('上手です');
        expect(seen()).toBeChecked();
        fireEvent.click(button());
        expect(onReturnSubmission).toHaveBeenCalledWith('sub-2', '上手です', false);
    });

    test('新しい提出で選び直したら、知らせは消える', () => {
        renderDetail(member({ submissionId: 'sub-2' }), {
            ...drafts,
            returnDrafts: { 'seat-3': { submissionId: 'sub-2', resubmit: true } },
        });
        expect(notice()).toBeNull();
        expect(again()).toBeChecked();
    });

    test('何も書いていなければ、新しい提出に替わっても知らせない', () => {
        renderDetail(member({ submissionId: 'sub-2' }), {
            commentDrafts: { 'seat-3': ' ' },
            returnDrafts: { 'seat-3': { submissionId: 'sub-1' } },
        });
        expect(notice()).toBeNull();
    });

    test('新しい提出の画像は 1 枚めから出す', () => {
        const images = (n) => ({ thumbnailUrl: `https://x.invalid/${n}.png`, screenshotUrls: [`https://x.invalid/${n}b.png`] });
        const { update } = renderDetail(member(images(1)));
        fireEvent.click(byTestId('classroom-member-detail-next'));
        expect(byTestId('classroom-member-detail-image-index')).toHaveTextContent('2 / 2');
        update(member({ submissionId: 'sub-2', ...images(2) }));
        expect(byTestId('classroom-member-detail-image-index')).toHaveTextContent('1 / 2');
    });
});

// 先生の説明が、生徒の［ふりかえり］に出る言葉と食い違わないようにする（R7・R8・#5602）。
describe('生徒の画面と同じ言葉', () => {
    const NOTE = 'gui.classroom.teacherDetail.returnResubmitNote';
    const CHIP = 'gui.classroom.reflection.chip.again';
    const TEACHER_LABEL = 'gui.classroom.teacherDetail.previousComment';
    const STUDENT_LABEL = 'gui.classroom.reflection.previousComment';

    test.each([
        ['en', `"${en[CHIP]}"`, en],
        ['ja', `「${ja[CHIP]}」`, ja],
    ])('%s: 「もう一度」の説明は、生徒に出る札をそのまま引用する', (_locale, quoted, messages) => {
        expect(messages[NOTE]).toContain(quoted);
    });

    test('en: 前のコメントの見出しは、生徒の画面と同じ言い方で始まる', () => {
        expect(en[STUDENT_LABEL]).toMatch(/^Previous comment \(/);
        expect(en[TEACHER_LABEL]).toMatch(/^Previous comment \(/);
    });

    // renderDetail は messages を渡さないので、出るのは defaultMessage。
    test('メンバーの詳細の defaultMessage は en.js と同じ', () => {
        renderDetail(member({ previousTeacherComment: '色を足そう' }));
        expect(again().closest('label')).toHaveTextContent(en[NOTE]);
        expect(byTestId('classroom-member-detail-previous-comment')).toHaveTextContent(en[TEACHER_LABEL]);
    });

    test('採点の画面の defaultMessage は en.js と同じ', () => {
        render(
            <IntlProvider locale="en">
                <TeacherEvaluationDetail
                    cell={{ submissionId: 'sub-1', previousTeacherComment: '色を足そう' }}
                    classroomId="c1"
                    seatNumber={3}
                    onSelectSeat={jest.fn()}
                    onSetCellGrade={jest.fn()}
                    onSetCellReason={jest.fn()}
                    onSetComment={jest.fn()}
                />
            </IntlProvider>,
        );
        expect(byTestId('classroom-eval-detail-previous-comment')).toHaveTextContent(en[TEACHER_LABEL]);
    });
});
