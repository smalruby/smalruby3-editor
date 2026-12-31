/* eslint-env jest */
/**
 * 先生の［メンバー］の右に出す、出した作品の名前の一覧（EPIC #5545 の A5・A6）。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import TeacherClassDetail from '../../../src/components/classroom-modal/teacher-class-detail.jsx';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';

const work = (seat, over = {}) => ({
    memberId: `seat-${String(seat).padStart(2, '0')}`,
    displayName: '',
    hasSubmission: true,
    submissionId: `s${seat}`,
    submissionStatus: 'submitted',
    projectName: `作品${seat}`,
    projectNameWritten: true,
    screenshotUrls: [],
    thumbnailUrl: 'https://example.com/t.png',
    ...over,
});
const joined = (seat) => ({ memberId: `seat-${String(seat).padStart(2, '0')}`, displayName: '' });

/* eslint-disable react/prop-types */
const Detail = ({ members, classroom, ...rest }) => {
    const [selectedMember, setSelectedMember] = useState(null);
    return (
        <TeacherClassDetail
            isLoading={false}
            members={members}
            selectedClassroom={{
                classroomId: 'c1',
                className: '技術',
                assignmentName: '05 チャット',
                joinCode: 'abc234',
                studentCount: 40,
                ...classroom,
            }}
            selectedMember={selectedMember}
            onBack={jest.fn()}
            onCopyInviteLink={jest.fn()}
            onDeleteClassroom={jest.fn()}
            onDeleteMember={jest.fn()}
            onDownloadAll={jest.fn()}
            onOpenSubmission={jest.fn()}
            onRefresh={jest.fn()}
            onReturnSubmission={jest.fn()}
            onSelectMember={setSelectedMember}
            onShowPostAssignment={jest.fn()}
            onUpdateAssignmentName={jest.fn()}
            {...rest}
        />
    );
};
/* eslint-enable react/prop-types */
const show = (members, props = {}) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <Detail members={members} {...props} />
        </IntlProvider>,
    );
const PROMPT = '出席番号をクリックして生徒の詳細を見る';
const rows = () => screen.queryAllByTestId(/^classroom-work-list-seat-/);
const nameIn = (row) => row.querySelector('[data-testid="classroom-work-list-name"]').textContent;
const lesson = (submitWork) => ({
    courseId: 'kyou-kara-programmer',
    challengeIds: ['blocks-l1-key-sound'],
    requiredChallengeIds: [],
    completion: { type: 'all' },
    submitWork,
    scoring: null,
});

describe('出した作品の一覧（A5）', () => {
    test('提出した席だけを、番号の順に、名前と一緒に出す', () => {
        show([work(10), joined(4), work(9, { projectName: '転校生のためのチャット' })]);
        expect(screen.getByTestId('classroom-work-list-title')).toHaveTextContent('出した作品（2）');
        expect(rows().map((row) => row.dataset.memberId)).toEqual(['seat-09', 'seat-10']);
        expect(nameIn(rows()[0])).toBe('転校生のためのチャット');
        expect(screen.queryByText(PROMPT)).not.toBeInTheDocument();
    });

    test('名前を書いていない作品は「名前はそのまま」', () => {
        show([work(5, { projectName: '前の課題名', projectNameWritten: false })]);
        expect(nameIn(rows()[0])).toBe('名前はそのまま');
    });

    test('印の無い古い提出の、はじめの題名は、先生の画面がほかの言語でも名前とみなさない', () => {
        render(
            <IntlProvider locale="en" messages={en}>
                <Detail
                    members={[work(5, { projectName: 'スモウルビーのプロジェクト', projectNameWritten: null })]}
                    messagesByLocale={{ en, ja }}
                />
            </IntlProvider>,
        );
        expect(nameIn(rows()[0])).toBe('Name not changed');
    });

    test('退室した生徒の提出も出し、返却した作品は印で分かる', () => {
        show([work(3, { left: true }), work(4, { submissionStatus: 'returned' })]);
        expect(rows()).toHaveLength(2);
        expect(rows()[0].querySelector('[data-seat-color]').dataset.seatColor).toBe('submitted');
        expect(rows()[1].querySelector('[data-seat-color]').dataset.seatColor).toBe('returned');
        expect(rows()[1]).toHaveTextContent('↩');
    });

    test('0 件なら、まだ無いと出す', () => {
        show([joined(4)]);
        expect(screen.getByTestId('classroom-work-list-title')).toHaveTextContent('出した作品（0）');
        expect(screen.getByTestId('classroom-work-list-empty')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-work-list-hint')).not.toBeInTheDocument();
    });

    test('押すとその生徒の詳細に替わり、［◀ 一覧］で同じ行に戻る', () => {
        show([work(3), work(7)]);
        fireEvent.click(rows()[1]);
        expect(screen.getByTestId('classroom-member-detail-seat')).toHaveTextContent('07');
        expect(rows()).toHaveLength(0);
        const back = screen.getByTestId('classroom-member-detail-back');
        expect(back).toHaveTextContent('◀ 一覧');
        expect(back).toHaveFocus();
        fireEvent.click(back);
        expect(rows()).toHaveLength(2);
        expect(rows()[1]).toHaveFocus();
    });

    test('座席を押したときは、フォーカスを座席から動かさない。空席からも一覧に戻れる', () => {
        show([work(3)]);
        const seat = screen.getByTestId('classroom-member-seat-20');
        seat.focus();
        fireEvent.click(seat);
        expect(seat).toHaveFocus();
        fireEvent.click(screen.getByTestId('classroom-member-detail-back'));
        expect(screen.getByTestId('classroom-work-list-title')).toHaveFocus();
    });

    test('はじめに開いたときは、一覧がフォーカスを取らない', () => {
        show([work(3)]);
        expect(document.body).toHaveFocus();
    });

    test('作品を出さないレッスンの課題では、一覧も［◀ 一覧］も出さない', () => {
        show([joined(3)], { lessonProgress: { classroomId: 'c1', lesson: lesson(false), progress: [] } });
        expect(screen.queryByTestId('classroom-work-list')).not.toBeInTheDocument();
        expect(screen.getByText(PROMPT)).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('classroom-member-seat-03'));
        expect(screen.queryByTestId('classroom-member-detail-back')).not.toBeInTheDocument();
    });

    test('作品も出すレッスンの課題では、［メンバー］だけに出す', () => {
        show([work(3)], { lessonProgress: { classroomId: 'c1', lesson: lesson(true), progress: [] } });
        expect(rows()).toHaveLength(1);
        fireEvent.click(screen.getByTestId('classroom-tab-progress'));
        expect(rows()).toHaveLength(0);
        expect(screen.getByText(PROMPT)).toBeInTheDocument();
    });

    test('一覧に戻ったあとでタブを切りかえても、一覧がフォーカスを取り直さない', () => {
        show([work(3)], { lessonProgress: { classroomId: 'c1', lesson: lesson(true), progress: [] } });
        fireEvent.click(rows()[0]);
        fireEvent.click(screen.getByTestId('classroom-member-detail-back'));
        fireEvent.click(screen.getByTestId('classroom-tab-progress'));
        const tab = screen.getByTestId('classroom-tab-members');
        tab.focus();
        fireEvent.click(tab);
        expect(rows()).toHaveLength(1);
        expect(tab).toHaveFocus();
    });

    test('レッスンの設定が届くまでは、一覧を出さない', () => {
        show([joined(3)], { classroom: { hasLesson: true } });
        expect(screen.queryByTestId('classroom-work-list')).not.toBeInTheDocument();
    });
});

describe('開いた作品の名前（A6）', () => {
    test('画像より前に、見出しで出す', () => {
        show([work(7, { projectName: 'だまされたくない人のためのチャット' })]);
        fireEvent.click(rows()[0]);
        const name = screen.getByTestId('classroom-member-detail-project-name');
        expect(name).toHaveTextContent('だまされたくない人のためのチャット');
        expect(name.tagName).toBe('H4');
        const image = screen.getByTestId('classroom-member-detail-thumbnail');
        expect(name.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
});
