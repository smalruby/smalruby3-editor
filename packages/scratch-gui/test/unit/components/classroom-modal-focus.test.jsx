/* eslint-env jest */
/**
 * 生徒のクラスの画面で、押したボタンが中身と一緒に消えたあとも、フォーカスが画面の中に残るか（#4847）。
 * 土台の react-modal は、フォーカスが中にあるときだけ Esc を受けるので、本物の土台で Esc まで確かめる。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ClassroomModal from '../../../src/components/classroom-modal/classroom-modal.jsx';

const noop = () => {};
const store = configureStore()({ locales: { isRtl: false } });
const slide = (n) => ({
    classroomId: `l${n}`,
    name: `課題${n}`,
    topic: null,
    number: n,
    dateLabel: null,
    status: 'todo',
    submitted: false,
    submission: null,
    description: null,
});
const reflection = { slides: [slide(1), slide(2), slide(3)], isLoading: false, error: null };
const session = {
    groupId: 'g1',
    classroomId: 'c1',
    className: '6年1組',
    assignmentName: 'はじめに',
    seatNumber: 3,
    sessionToken: 'tok',
};
const listScreen = {
    phase: 'student-class-assignments',
    classAssignments: { className: '6年1組', topics: [], todayAssignmentId: null, assignments: [] },
};
const stream = {
    today: {
        assignment: { classroomId: 'c2', name: 'めいろ', status: 'todo' },
        pinned: true,
        kind: 'new',
        isCurrent: false,
        dateLabel: null,
    },
    previous: null,
    current: null,
};

const modal = (props) => (
    <Provider store={store}>
        <IntlProvider locale="en" onError={noop}>
            <ClassroomModal
                classroomState={session}
                onBackFromClassAssignments={noop}
                onCancelSubmit={noop}
                onClose={noop}
                onCloseReflection={noop}
                onConfirmJoin={noop}
                onConfirmSubmit={noop}
                onJoinWithCode={noop}
                onLeaveClassroom={noop}
                onOpenClassAssignments={noop}
                onOpenReflection={noop}
                onRefreshStudentStatus={noop}
                onRetryReflection={noop}
                onSelectClassAssignment={noop}
                onSelectSeat={noop}
                onSubmitPrevious={noop}
                {...props}
            />
        </IntlProvider>
    </Provider>
);

/**
 * `from` の画面で `testId` のボタンにフォーカスを置いて `to` の画面へ移り、Esc で閉じるかを見る。
 * @param {object} from - 移る前の props
 * @param {string} testId - 押すボタン（移ると消える）
 * @param {...object} to - 移ったあとの props（途中の読みこみ中も順に渡せる）
 */
const pressAndMove = (from, testId, ...to) => {
    const onDismiss = jest.fn();
    const { rerender } = render(modal({ ...from, onDismiss }));
    const button = screen.getByTestId(testId);
    button.focus();
    expect(button).toHaveFocus();
    to.forEach((props) => rerender(modal({ ...props, onDismiss })));
    expect(button).not.toBeInTheDocument();
    const content = screen.getByTestId('classroom-modal').closest('.ReactModal__Content');
    expect(content).toContainElement(document.activeElement);
    fireEvent.keyDown(document.activeElement, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(onDismiss).toHaveBeenCalledTimes(1);
};

describe('the student class screen keeps the focus inside after the pressed button is gone (#4847)', () => {
    test('back from the reflection to the list', () => {
        pressAndMove({ ...listScreen, reflection }, 'reflection-back', { ...listScreen, reflection: null });
    });

    test('from the welcome back screen to the list', () => {
        pressAndMove(
            { phase: 'student-status', classStream: stream },
            'classroom-open-class-assignments',
            { ...listScreen, classAssignments: null, isLoading: true },
            listScreen,
        );
    });

    test('［Start］ of today’s card to the assignment moved to', () => {
        pressAndMove(
            { phase: 'student-status', classStream: stream },
            'classroom-stream-today-start',
            { phase: 'student-status', classStream: stream, isLoading: true },
            { phase: 'student-submit-done', isLoading: false },
        );
    });

    test('the retry of the reflection, while it loads and after it is read', () => {
        const failed = { slides: [], isLoading: false, error: 'failed' };
        const loading = { slides: [], isLoading: true, error: null };
        pressAndMove(
            { ...listScreen, reflection: failed },
            'reflection-retry',
            { ...listScreen, reflection: loading },
            { ...listScreen, reflection },
        );
        expect(screen.getByTestId('student-reflection')).toHaveFocus();
    });

    test('a focus already inside is not moved when the screen is drawn again', () => {
        const { rerender } = render(modal({ phase: 'student-join' }));
        const input = screen.getByTestId('classroom-modal').querySelector('input');
        input.focus();
        rerender(modal({ phase: 'student-join', joinCodeHistory: [] }));
        expect(input).toHaveFocus();
    });

    test('a button which takes the focus when it appears keeps it', () => {
        const { rerender } = render(modal({ ...listScreen, reflection }));
        screen.getByTestId('reflection-back').focus();
        rerender(modal({ phase: 'student-status', classStream: stream }));
        expect(screen.getByTestId('classroom-stream-today-start')).toHaveFocus();
    });
});
