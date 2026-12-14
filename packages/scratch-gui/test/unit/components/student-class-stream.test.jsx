/* eslint-env jest */
/**
 * 生徒のホーム「クラスのストリーム」（#3810）: いちばん上に今日の課題、その下に「前回」。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomModal from '../../../src/components/classroom-modal/classroom-modal.jsx';
import {
    StudentStreamPrevious,
    StudentStreamToday,
} from '../../../src/components/classroom-modal/student-class-stream.jsx';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div>{children}</div>, // eslint-disable-line react/prop-types
}));
jest.mock('../../../src/components/classroom-modal/student-status-view.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="stub-status-view" />,
}));
jest.mock('../../../src/components/classroom-modal/student-joined-confirmation.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="stub-joined" />,
}));
// The panel puts 「課題の一覧」 in its header row (#3846): the stub shows it when given the handler.
jest.mock('../../../src/components/classroom-modal/student-assignment-panel.jsx', () => ({
    __esModule: true,
    default: ({ onOpenClassAssignments }) => (
        <div data-testid="stub-assignment-panel">
            {onOpenClassAssignments && <button data-testid="classroom-open-class-assignments" />}
        </div>
    ),
}));

const today = (over = {}) => ({
    assignment: { classroomId: 'c3', name: '第3時 もしものとき', status: 'todo' },
    pinned: false,
    kind: 'new',
    isCurrent: false,
    dateLabel: '10/27',
    ...over,
});
const previous = (over = {}) => ({
    assignment: { classroomId: 'c2', name: '第2時 くりかえし', status: 'inProgress' },
    isCurrent: false,
    dateLabel: '10/20',
    needsSubmit: true,
    ...over,
});

const inIntl = (node) => render(<IntlProvider locale="en">{node}</IntlProvider>);

describe('StudentStreamToday', () => {
    test('a big card with the badge and the main button that starts today’s assignment', () => {
        const onStart = jest.fn();
        inIntl(<StudentStreamToday today={today()} onStart={onStart} />);
        expect(screen.getByTestId('classroom-stream-today-name')).toHaveTextContent('第3時 もしものとき');
        expect(screen.getByTestId('classroom-stream-today-kind')).toHaveTextContent('New assignment');
        fireEvent.click(screen.getByTestId('classroom-stream-today-start'));
        expect(onStart).toHaveBeenCalledWith(today().assignment);
    });

    test('a continued assignment reads 「前回のつづき」', () => {
        inIntl(<StudentStreamToday today={today({ kind: 'continue' })} onStart={jest.fn()} />);
        expect(screen.getByTestId('classroom-stream-today-kind')).toHaveTextContent('Continued from last time');
    });

    test('when today is the open assignment, only the label line (the screen keeps its own main button)', () => {
        inIntl(<StudentStreamToday today={today({ isCurrent: true })} onStart={jest.fn()} />);
        expect(screen.getByTestId('classroom-stream-today-head')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-stream-today-start')).toBeNull();
    });
});

describe('StudentStreamPrevious', () => {
    test('not submitted: 「まだ」 and ［提出する］', () => {
        const onSubmit = jest.fn();
        inIntl(<StudentStreamPrevious previous={previous()} onSubmit={onSubmit} />);
        expect(screen.getByTestId('classroom-stream-previous')).toHaveTextContent('Last time 10/20');
        expect(screen.getByTestId('class-assignment-status')).toHaveTextContent('Not yet');
        fireEvent.click(screen.getByTestId('classroom-stream-previous-submit'));
        expect(onSubmit).toHaveBeenCalledWith(previous());
    });

    test('submitted: the badge, without ［提出する］', () => {
        const p = previous({ assignment: { classroomId: 'c2', name: 'x', status: 'returned' }, needsSubmit: false });
        inIntl(<StudentStreamPrevious previous={p} onSubmit={jest.fn()} />);
        expect(screen.getByTestId('class-assignment-status')).toHaveTextContent('Returned');
        expect(screen.queryByTestId('classroom-stream-previous-submit')).toBeNull();
    });
});

describe('ClassroomModal with the class stream', () => {
    const noop = () => {};
    const renderModal = (props) =>
        inIntl(
            <ClassroomModal
                classroomState={{ classroomId: 'c1', groupId: 'g1', className: '6年1組', seatNumber: 12 }}
                joinedInfo={{ className: '6年1組', seatNumber: 12, assignmentName: '第1時' }}
                phase="student-status"
                onCancelSubmit={noop}
                onClose={noop}
                onConfirmJoin={noop}
                onConfirmSubmit={noop}
                onJoinWithCode={noop}
                onLeaveClassroom={noop}
                onOpenClassAssignments={noop}
                onRefreshStudentStatus={noop}
                onSelectClassAssignment={noop}
                onSelectSeat={noop}
                onSubmitPrevious={noop}
                onWrongSeat={noop}
                {...props}
            />,
        );

    test.each(['student-status', 'student-joined'])(
        '%s: today’s card replaces the screen when today is another assignment',
        (phase) => {
            renderModal({ phase, classStream: { today: today(), previous: previous() } });
            expect(screen.getByTestId('classroom-stream-today-start')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-stream-previous')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-stream-meta')).toHaveTextContent('Seat 12');
            expect(screen.queryByTestId('stub-status-view')).toBeNull();
            expect(screen.queryByTestId('stub-joined')).toBeNull();
            expect(screen.getByTestId('classroom-open-class-assignments')).toBeInTheDocument();
        },
    );

    test('the welcome back stream keeps 「出席番号がちがう」', () => {
        renderModal({ classStream: { today: today(), previous: null } });
        expect(screen.getByTestId('classroom-stream-wrong-seat')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-stream-previous')).toBeNull();
    });

    test('today is the open assignment: the screen stays, with the label line above and the previous card below', () => {
        renderModal({ classStream: { today: today({ isCurrent: true }), previous: previous() } });
        expect(screen.getByTestId('stub-status-view')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-stream-today-head')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-stream-previous')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-stream-wrong-seat')).toBeNull();
    });

    test('without a stream the screen is as before', () => {
        renderModal({ classStream: null });
        expect(screen.getByTestId('stub-status-view')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-stream-today')).toBeNull();
    });

    // 課題のページがある課題（標準課題）で参加した直後・移った直後の課題パネル（#3846）
    describe('the assignment panel right after joining or moving (#3846)', () => {
        test('today is another assignment: today’s card replaces the panel, with the previous card and the list link', () => {
            renderModal({ phase: 'student-assignment', classStream: { today: today(), previous: previous() } });
            expect(screen.getByTestId('classroom-stream-today-start')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-stream-previous')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-stream-meta')).toHaveTextContent('Seat 12');
            expect(screen.queryByTestId('stub-assignment-panel')).toBeNull();
            expect(screen.getByTestId('classroom-open-class-assignments')).toBeInTheDocument();
            expect(screen.queryByTestId('classroom-stream-wrong-seat')).toBeNull();
        });

        test('today is the open assignment: the panel stays with the list link (nothing above its main button)', () => {
            renderModal({
                phase: 'student-assignment',
                classStream: { today: today({ isCurrent: true }), previous: previous() },
            });
            expect(screen.getByTestId('stub-assignment-panel')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-open-class-assignments')).toBeInTheDocument();
            expect(screen.queryByTestId('classroom-stream-today-head')).toBeNull();
            expect(screen.queryByTestId('classroom-stream-previous')).toBeNull();
        });

        test('without a stream the panel gets the list link', () => {
            renderModal({ phase: 'student-assignment', classStream: null });
            expect(screen.getByTestId('stub-assignment-panel')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-open-class-assignments')).toBeInTheDocument();
        });

        test('reopened from 「課題を見る」 (working): the panel as before, no stream and no link', () => {
            renderModal({
                phase: 'student-assignment',
                assignmentReopened: true,
                classStream: { today: today(), previous: previous() },
            });
            expect(screen.getByTestId('stub-assignment-panel')).toBeInTheDocument();
            expect(screen.queryByTestId('classroom-stream-today')).toBeNull();
            expect(screen.queryByTestId('classroom-open-class-assignments')).toBeNull();
        });

        test('an assignment not in a class: the panel as before', () => {
            renderModal({
                phase: 'student-assignment',
                classroomState: { classroomId: 'c1', className: '6年1組', seatNumber: 12 },
                classStream: { today: today(), previous: previous() },
            });
            expect(screen.getByTestId('stub-assignment-panel')).toBeInTheDocument();
            expect(screen.queryByTestId('classroom-stream-today')).toBeNull();
            expect(screen.queryByTestId('classroom-open-class-assignments')).toBeNull();
        });
    });
});
