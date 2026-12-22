/* eslint-env jest */
// 先生の［授業］の行の札の CSS のクラス（#4627）。「いまの課題」の札は 📘 の札（.board-row-standard-mark）と
// 別のクラスにし、📘 の札の見た目を直しても「いまの課題」の札が知らないうちに変わらないようにする。
// CSS モジュールの名前をそのまま返すように差しかえ、どのクラスが付くかを確かめる。
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherAssignmentBoard from '../../../src/components/classroom-modal/teacher-assignment-board.jsx';

jest.mock(
    '../../../src/components/classroom-modal/classroom-modal.css',
    () => new Proxy({}, { get: (_, key) => (key === '__esModule' ? false : key) }),
);

const daysAgo = (n) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - n);
    return d.toISOString();
};

const classroom = (over = {}) => ({
    classroomId: 'c1',
    className: '技術',
    assignmentName: '課題1',
    joinCode: 'abc234',
    groupId: 'g1',
    createdAt: '2026-07-01T00:00:00.000Z',
    ...over,
});

const renderBoard = (classrooms) =>
    render(
        <IntlProvider locale="en">
            <TeacherAssignmentBoard
                allClassrooms={[]}
                allGroups={[]}
                archivedClassrooms={[]}
                classrooms={classrooms}
                group={{ groupId: 'g1', name: '技術', year: 2026, topics: [] }}
                initialTab="classwork"
                isLoading={false}
                onCreateAssignmentInClass={jest.fn()}
                onDownloadClassAll={jest.fn()}
                onRestoreClassroom={jest.fn()}
                onReuseAssignment={jest.fn()}
                onSelectClassroom={jest.fn()}
                onShowClassList={jest.fn()}
                onUpdateAssignmentMeta={jest.fn()}
                onUpdateGroupTopics={jest.fn()}
            />
        </IntlProvider>,
    );

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

describe('TeacherAssignmentBoard — the classes of the row marks (#4627)', () => {
    test('the「Current assignment」mark has its own class, not the 📘 mark one', () => {
        renderBoard([
            classroom({ classroomId: 'c1', assignmentName: 'あ', sortDate: daysAgo(3) }),
            classroom({ classroomId: 'c2', assignmentName: 'い', sortDate: daysAgo(7) }),
        ]);
        const mark = byTestId('classroom-board-current-mark-c1');
        expect(mark).toHaveClass('boardRowCurrentMark');
        expect(mark).not.toHaveClass('boardRowStandardMark');
    });
});
