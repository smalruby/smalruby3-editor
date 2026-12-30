/* eslint-env jest */
/**
 * 生徒のホーム「クラスのストリーム」（#3810）: いちばん上に今日の課題、その下に「前回」。
 */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomModal from '../../../src/components/classroom-modal/classroom-modal.jsx';
import {
    StudentStreamCurrent,
    StudentStreamPrevious,
    StudentStreamToday,
    StudentStreamTodayBadge,
} from '../../../src/components/classroom-modal/student-class-stream.jsx';
import StudentSubmitDone from '../../../src/components/classroom-modal/student-submit-done.jsx';
import { resetClassroomStudentViews } from '../../../src/lib/classroom-student-analytics.js';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div>{children}</div>, // eslint-disable-line react/prop-types
}));
// The screens put the stream's badge, the previous line and 「課題の一覧」 in their own places (#3864).
/* eslint-disable react/prop-types */
// おかえりなさい（StudentStatusView）は、前回の行と「課題の一覧」を、計測の関数を受け取って要素を返す関数で受け取る（#3933）。
// 受け取った関数は stubWelcomeTrack を渡して描く。
const stubWelcomeTrack = jest.fn();
const slotNode = (slot) => (typeof slot === 'function' ? slot(stubWelcomeTrack) : slot);
const slots = (testId) =>
    function Stub({ todayBadge, otherAssignments, classLinks, classYear, classDisplayName }) {
        return (
            <div data-class-name={String(classDisplayName)} data-class-year={String(classYear)} data-testid={testId}>
                {todayBadge}
                {slotNode(otherAssignments)}
                {slotNode(classLinks)}
            </div>
        );
    };
/* eslint-enable react/prop-types */
jest.mock('../../../src/components/classroom-modal/student-status-view.jsx', () => ({
    __esModule: true,
    default: slots('stub-status-view'),
}));
jest.mock('../../../src/components/classroom-modal/student-joined-confirmation.jsx', () => ({
    __esModule: true,
    default: slots('stub-joined'),
}));
// The panel puts 「課題の一覧」 in the link row under its main button (#3864): the stub shows it when given the handler.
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

const current = (over = {}) => ({
    assignment: { classroomId: 'c1', name: '第1時 はじめに', status: 'inProgress' },
    isCurrent: true,
    dateLabel: '10/13',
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

    test('when today is the open assignment, only the badge for the screen’s heading', () => {
        inIntl(<StudentStreamTodayBadge kind="continue" />);
        expect(screen.getByTestId('classroom-stream-today-head')).toHaveTextContent('Continued from last time');
        expect(screen.queryByTestId('classroom-stream-today-start')).toBeNull();
    });
});

describe('StudentStreamPrevious (#3864: one line, a small link)', () => {
    test('not submitted: the same badge as the list (取り組み中) and the link 「前回の作品を出す」 (#4195)', () => {
        const onSubmit = jest.fn();
        inIntl(<StudentStreamPrevious previous={previous()} onSubmit={onSubmit} />);
        expect(screen.getByTestId('classroom-stream-previous')).toHaveTextContent('Last time 10/20');
        expect(screen.getByTestId('class-assignment-status')).toHaveTextContent('Working');
        expect(screen.getByTestId('class-assignment-status')).toHaveAttribute('data-status', 'inProgress');
        const link = screen.getByTestId('classroom-stream-previous-submit');
        expect(link).toHaveTextContent('Submit the last work');
        fireEvent.click(link);
        expect(onSubmit).toHaveBeenCalledWith(previous());
    });

    test('submitted: the badge, without the link', () => {
        const p = previous({ assignment: { classroomId: 'c2', name: 'x', status: 'returned' }, needsSubmit: false });
        inIntl(<StudentStreamPrevious previous={p} onSubmit={jest.fn()} />);
        expect(screen.getByTestId('class-assignment-status')).toHaveTextContent('Returned');
        expect(screen.queryByTestId('classroom-stream-previous-submit')).toBeNull();
    });
});

describe('StudentStreamCurrent (#3854)', () => {
    test('the open assignment with the links 「このまま つづける」 and 「この作品を出す」 (#3864)', () => {
        const onContinue = jest.fn();
        const onSubmit = jest.fn();
        inIntl(
            <StudentStreamCurrent
                canSubmit
                current={current()}
                status="todo"
                onContinue={onContinue}
                onStartLesson={jest.fn()}
                onSubmit={onSubmit}
            />,
        );
        expect(screen.getByTestId('classroom-stream-current')).toHaveTextContent('Current assignment 10/13');
        expect(screen.getByTestId('classroom-stream-current-name')).toHaveTextContent('第1時 はじめに');
        expect(screen.getByTestId('class-assignment-status')).toHaveTextContent('Not yet');
        expect(screen.getByTestId('classroom-stream-current-continue')).toHaveTextContent('Keep working as is');
        expect(screen.getByTestId('classroom-stream-current-submit')).toHaveTextContent('Submit this work');
        fireEvent.click(screen.getByTestId('classroom-stream-current-continue'));
        expect(onContinue).toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('classroom-stream-current-submit'));
        expect(onSubmit).toHaveBeenCalledWith(current());
    });

    test('a submitted one has no ［提出する］; the name falls back to the session’s', () => {
        inIntl(
            <StudentStreamCurrent
                current={current({ assignment: { classroomId: 'c1' }, dateLabel: null })}
                fallbackName="第1時（セッション）"
                status="submitted"
                onContinue={jest.fn()}
                onStartLesson={jest.fn()}
                onSubmit={jest.fn()}
            />,
        );
        expect(screen.getByTestId('classroom-stream-current-name')).toHaveTextContent('第1時（セッション）');
        expect(screen.getByTestId('class-assignment-status')).toHaveTextContent('Submitted');
        expect(screen.queryByTestId('classroom-stream-current-submit')).toBeNull();
    });

    test('no status badge when showStatus is false (a lesson that asks for no work)', () => {
        inIntl(
            <StudentStreamCurrent
                current={current()}
                showStatus={false}
                status="todo"
                onContinue={jest.fn()}
                onStartLesson={jest.fn()}
                onSubmit={jest.fn()}
            />,
        );
        expect(screen.getByTestId('classroom-stream-current-name')).toHaveTextContent('第1時 はじめに');
        expect(screen.queryByTestId('class-assignment-status')).toBeNull();
    });

    test('a lesson not cleared yet: ［レッスンを続ける］', () => {
        const onStartLesson = jest.fn();
        const onContinue = jest.fn();
        inIntl(
            <StudentStreamCurrent
                lessonMain
                current={current()}
                status="todo"
                onContinue={onContinue}
                onStartLesson={onStartLesson}
                onSubmit={jest.fn()}
            />,
        );
        fireEvent.click(screen.getByTestId('classroom-stream-current-continue'));
        expect(onStartLesson).toHaveBeenCalled();
        expect(onContinue).not.toHaveBeenCalled();
        expect(screen.getByTestId('classroom-stream-current-continue')).toHaveTextContent('Continue the lesson');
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

    // 一覧から移った先が返却済み（#5302）。札は課題の行にあるので、コメントだけを足す
    test.each([
        ['いまの課題の行', { previous: previous(), current: current() }],
        ['前回の行', { previous: previous({ isCurrent: true }), current: null }],
    ])('a returned work: the teacher’s comment once, under the line (%s)', (_name, lines) => {
        const props = {
            phase: 'student-joined',
            classStream: { today: today(), ...lines },
            teacherComment: 'よい',
        };
        const classroomState = { classroomId: 'c1', groupId: 'g1', className: '6年1組', seatNumber: 12 };
        renderModal({ ...props, classroomState: { ...classroomState, submissionStatus: 'returned' } });
        expect(screen.getAllByTestId('classroom-returned-note')).toHaveLength(1);
        expect(screen.getByTestId('classroom-returned-note')).toHaveTextContent('よい');
        expect(screen.getByTestId('classroom-returned-note')).not.toHaveTextContent('Returned');
        cleanup();
        renderModal({ ...props, classroomState: { ...classroomState, submissionStatus: 'submitted' } });
        expect(screen.queryByTestId('classroom-returned-note')).toBeNull();
    });

    describe('the school year follows the class assignment list (#3915)', () => {
        const classroomState = {
            classroomId: 'c1',
            groupId: 'g1',
            className: '6年1組',
            classYear: 2026,
            seatNumber: 12,
        };

        test('the stream heading shows the year the list returns, not the one from joining', () => {
            renderModal({
                classroomState,
                classAssignments: { groupId: 'g1', classYear: 2027, assignments: [] },
                classStream: { today: today(), previous: previous() },
            });
            const meta = screen.getByTestId('classroom-stream-meta');
            expect(meta).toHaveTextContent('6年1組 2027 school year');
            expect(meta).not.toHaveTextContent('2026');
        });

        test('welcome back gets the same year; the one from joining until the list is read', () => {
            renderModal({ classroomState, classAssignments: { groupId: 'g1', classYear: 2027, assignments: [] } });
            expect(screen.getByTestId('stub-status-view')).toHaveAttribute('data-class-year', '2027');
            cleanup();
            renderModal({ classroomState });
            expect(screen.getByTestId('stub-status-view')).toHaveAttribute('data-class-year', '2026');
        });

        test('a list left over from another class (before the new one is read) does not give its year', () => {
            renderModal({ classroomState, classAssignments: { groupId: 'g0', classYear: 2030, assignments: [] } });
            expect(screen.getByTestId('stub-status-view')).toHaveAttribute('data-class-year', '2026');
        });
    });

    describe('the class name follows the class assignment list (#4142)', () => {
        const classroomState = {
            classroomId: 'c1',
            groupId: 'g1',
            className: '6年1組',
            classYear: 2026,
            seatNumber: 12,
        };
        const renamed = { groupId: 'g1', className: '6年1組 改', classYear: 2027, assignments: [] };

        test('the stream heading shows the name and year the list returns, not the ones from joining', () => {
            renderModal({
                classroomState,
                classAssignments: renamed,
                classStream: { today: today(), previous: previous() },
            });
            const meta = screen.getByTestId('classroom-stream-meta');
            expect(meta).toHaveTextContent('6年1組 改 2027 school year');
            expect(meta).not.toHaveTextContent('2026');
        });

        test('welcome back gets the same name; the one from joining until the list is read', () => {
            renderModal({ classroomState, classAssignments: renamed });
            const view = screen.getByTestId('stub-status-view');
            expect(view).toHaveAttribute('data-class-name', '6年1組 改');
            expect(view).toHaveAttribute('data-class-year', '2027');
            cleanup();
            renderModal({ classroomState });
            expect(screen.getByTestId('stub-status-view')).toHaveAttribute('data-class-name', '6年1組');
        });

        test('the class assignment list heading reads the same name and year as the stream and welcome back', () => {
            renderModal({
                classroomState,
                classAssignments: renamed,
                phase: 'student-class-assignments',
                onBackFromClassAssignments: noop,
                onCancelSwitch: noop,
                onCancelSwitchKick: noop,
                onConfirmSwitchKick: noop,
                onSelectClassAssignment: noop,
                onSubmitThenSwitch: noop,
                onSwitchWithoutSubmit: noop,
            });
            expect(screen.getByTestId('student-class-assignments')).toHaveTextContent('6年1組 改 2027 school year');
        });

        test('the class assignment list heading keeps the name from joining when the list returns none (#4196)', () => {
            renderModal({
                classroomState,
                classAssignments: { groupId: 'g1', classYear: 2027, assignments: [] },
                phase: 'student-class-assignments',
                onBackFromClassAssignments: noop,
                onCancelSwitch: noop,
                onCancelSwitchKick: noop,
                onConfirmSwitchKick: noop,
                onSelectClassAssignment: noop,
                onSubmitThenSwitch: noop,
                onSwitchWithoutSubmit: noop,
            });
            expect(screen.getByTestId('student-class-assignments')).toHaveTextContent('6年1組 2027 school year');
        });

        test('a list from an older API without a name keeps the name from joining', () => {
            renderModal({ classroomState, classAssignments: { groupId: 'g1', classYear: 2026, assignments: [] } });
            expect(screen.getByTestId('stub-status-view')).toHaveAttribute('data-class-name', '6年1組');
        });

        test('a list left over from another class (before the new one is read) does not give its name', () => {
            renderModal({
                classroomState,
                classAssignments: { groupId: 'g0', className: '別のクラス', classYear: 2030, assignments: [] },
            });
            expect(screen.getByTestId('stub-status-view')).toHaveAttribute('data-class-name', '6年1組');
        });
    });

    // The stream replaces the welcome back screen, which shows the errors (#4145): a `?classcode=`
    // lookup that failed must be seen on the stream too.
    test.each(['student-status', 'student-joined'])('%s: the stream shows the error with its title', (phase) => {
        renderModal({
            phase,
            classStream: { today: today(), previous: previous() },
            error: 'You are still in the current assignment.',
            errorTitle: 'Could not join',
        });
        expect(screen.getByTestId('classroom-error')).toHaveTextContent('Could not join');
        expect(screen.getByTestId('classroom-error')).toHaveTextContent('You are still in the current assignment.');
    });

    // On a phone held sideways (844×390) the error box below the stream was out of sight, so the
    // student saw only the title (#4197): it comes above the today card, right below the class line.
    test('the stream shows the error above the today card (#4197)', () => {
        renderModal({
            phase: 'student-status',
            classStream: { today: today(), previous: previous(), current: current() },
            error: 'You are still in the current assignment.',
            errorTitle: 'Could not join',
        });
        const order = ['classroom-stream-meta', 'classroom-error', 'classroom-stream-today'].map((id) =>
            screen.getByTestId(id),
        );
        for (let i = 1; i < order.length; i++) {
            // eslint-disable-next-line no-bitwise
            expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
    });

    test('the stream shows no error box without an error', () => {
        renderModal({ classStream: { today: today(), previous: previous() } });
        expect(screen.queryByTestId('classroom-error')).toBeNull();
    });

    test('the welcome back stream keeps 「出席番号がちがう」', () => {
        renderModal({ classStream: { today: today(), previous: null } });
        expect(screen.getByTestId('classroom-stream-wrong-seat')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-stream-previous')).toBeNull();
    });

    test.each([
        ['student-status', 'stub-status-view'],
        ['student-joined', 'stub-joined'],
    ])(
        '%s with today open: the screen gets the badge, the previous line and the list link in its places (#3864)',
        (phase, stub) => {
            renderModal({ phase, classStream: { today: today({ isCurrent: true }), previous: previous() } });
            const screenEl = screen.getByTestId(stub);
            expect(screenEl).toContainElement(screen.getByTestId('classroom-stream-today-head'));
            expect(screenEl).toContainElement(screen.getByTestId('classroom-stream-previous'));
            expect(screenEl).toContainElement(screen.getByTestId('classroom-open-class-assignments'));
            expect(screen.queryByTestId('classroom-stream-wrong-seat')).toBeNull();
        },
    );

    describe('「クラスから出る」 on the stream (#3866)', () => {
        test.each(['student-status', 'student-joined', 'student-assignment'])(
            '%s: at the right end of the link row',
            (phase) => {
                renderModal({ phase, classStream: { today: today(), previous: previous() } });
                const leave = screen.getByTestId('classroom-leave');
                const listLink = screen.getByTestId('classroom-open-class-assignments');
                // eslint-disable-next-line no-bitwise
                expect(listLink.compareDocumentPosition(leave) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
                expect(listLink.parentElement).toContainElement(leave);
            },
        );

        test('pressing it replaces the card and the link row with the confirm; ［出る］ leaves', () => {
            const onLeaveClassroom = jest.fn();
            const onTrack = jest.fn();
            renderModal({
                classStream: { today: today(), previous: previous(), current: current() },
                onLeaveClassroom,
                onTrack,
            });
            fireEvent.click(screen.getByTestId('classroom-leave'));
            expect(screen.getByTestId('classroom-leave-dialog')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-leave-confirm')).toHaveFocus();
            expect(screen.queryByTestId('classroom-stream-today')).toBeNull();
            expect(screen.queryByTestId('classroom-stream-current')).toBeNull();
            expect(screen.queryByTestId('classroom-stream-previous')).toBeNull();
            expect(screen.queryByTestId('classroom-open-class-assignments')).toBeNull();
            expect(screen.queryByTestId('classroom-leave')).toBeNull();
            // The class and the seat stay on top: which class the student leaves.
            expect(screen.getByTestId('classroom-stream-meta')).toBeInTheDocument();
            fireEvent.click(screen.getByTestId('classroom-leave-confirm'));
            expect(onLeaveClassroom).toHaveBeenCalledTimes(1);
            expect(onTrack).toHaveBeenCalledWith('leave_class', { result: 'confirm' });
        });

        test('［やめる］ brings the screen back and the focus to 「クラスから出る」', () => {
            const onLeaveClassroom = jest.fn();
            const onTrack = jest.fn();
            renderModal({ classStream: { today: today(), previous: previous() }, onLeaveClassroom, onTrack });
            fireEvent.click(screen.getByTestId('classroom-leave'));
            fireEvent.click(screen.getByTestId('classroom-leave-cancel'));
            expect(screen.queryByTestId('classroom-leave-dialog')).toBeNull();
            expect(screen.getByTestId('classroom-stream-today-start')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-stream-previous')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-leave')).toHaveFocus();
            expect(onLeaveClassroom).not.toHaveBeenCalled();
            expect(onTrack).toHaveBeenCalledWith('leave_class', { result: 'cancel' });
        });

        test('Esc closes only the confirm', () => {
            renderModal({ classStream: { today: today(), previous: null } });
            fireEvent.click(screen.getByTestId('classroom-leave'));
            fireEvent.keyDown(screen.getByTestId('classroom-leave-dialog'), { key: 'Escape' });
            expect(screen.queryByTestId('classroom-leave-dialog')).toBeNull();
            expect(screen.getByTestId('classroom-stream-today-start')).toBeInTheDocument();
        });

        test('no leave link of its own when today is the open assignment (the screen has its own)', () => {
            renderModal({ classStream: { today: today({ isCurrent: true }), previous: previous() } });
            expect(screen.queryByTestId('classroom-leave')).toBeNull();
        });
    });

    test('no previous line when the seat has no record of it (classStreamOf gives null)', () => {
        renderModal({ classStream: { today: today(), previous: null } });
        expect(screen.queryByTestId('classroom-stream-previous')).toBeNull();
        expect(screen.queryByTestId('classroom-stream-previous-submit')).toBeNull();
    });

    test('the today card comes first, then the lines, then the link row (#3864)', () => {
        renderModal({ classStream: { today: today(), previous: previous(), current: current() } });
        const order = [
            'classroom-stream-today',
            'classroom-stream-current',
            'classroom-stream-previous',
            'classroom-open-class-assignments',
        ].map((id) => screen.getByTestId(id));
        for (let i = 1; i < order.length; i++) {
            // eslint-disable-next-line no-bitwise
            expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
    });

    describe('after submitting the previous work (#3864)', () => {
        test('the submit done screen offers 「今日の課題にもどる」 and moves to today', () => {
            const onBackToToday = jest.fn();
            const onClose = jest.fn();
            renderModal({
                phase: 'student-submit-done',
                backToToday: today().assignment,
                onBackToToday,
                onClose,
            });
            expect(screen.queryByTestId('classroom-submit-done-continue')).toBeNull();
            const back = screen.getByTestId('classroom-submit-done-back-to-today');
            expect(back).toHaveTextContent("Back to today's assignment");
            expect(back).toHaveTextContent('第3時 もしものとき');
            // The name's quotes come from the locale (「『』」 in Japanese), not from the code.
            expect(screen.getByTestId('classroom-submit-done-back-to-today-note')).toHaveTextContent(
                '"第3時 もしものとき"',
            );
            fireEvent.click(back);
            expect(onBackToToday).toHaveBeenCalledWith(today().assignment);
            expect(onClose).not.toHaveBeenCalled();
        });

        test('other submissions keep 「つづける」', () => {
            const onContinue = jest.fn();
            inIntl(<StudentSubmitDone onContinue={onContinue} />);
            expect(screen.queryByTestId('classroom-submit-done-back-to-today')).toBeNull();
            fireEvent.click(screen.getByTestId('classroom-submit-done-continue'));
            expect(onContinue).toHaveBeenCalled();
        });
    });

    test('welcome back: the open assignment that is neither today nor previous gets its card (#3854)', () => {
        const onClose = jest.fn();
        const onSubmitPrevious = jest.fn();
        renderModal({
            classStream: { today: today(), previous: previous(), current: current() },
            classroomState: {
                classroomId: 'c1',
                groupId: 'g1',
                className: '6年1組',
                seatNumber: 12,
                submissionStatus: null,
            },
            onClose,
            onSubmitPrevious,
        });
        expect(screen.getByTestId('classroom-stream-today-start')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-stream-current')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-stream-previous')).toBeInTheDocument();
        // Not submitted in the session: the open assignment is 取り組み中, as in the list (#4195).
        expect(
            screen.getByTestId('classroom-stream-current').querySelector('[data-testid="class-assignment-status"]'),
        ).toHaveAttribute('data-status', 'inProgress');
        fireEvent.click(screen.getByTestId('classroom-stream-current-continue'));
        expect(onClose).toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('classroom-stream-current-submit'));
        expect(onSubmitPrevious).toHaveBeenCalledWith(current());
    });

    test('the current card follows the session’s submission status (#3854)', () => {
        renderModal({
            classStream: { today: today(), previous: null, current: current() },
            classroomState: {
                classroomId: 'c1',
                groupId: 'g1',
                className: '6年1組',
                seatNumber: 12,
                submissionStatus: 'submitted',
            },
        });
        expect(screen.queryByTestId('classroom-stream-current-submit')).toBeNull();
    });

    // 一覧から今日でも前回でもない課題へ移った直後（#3898）: 移った先を「いまの課題」の行で出す（開き直さなくてよい）。
    // 移った直後の画面は参加の完了か課題パネル（課題のページがある課題）で、どちらもストリームに置きかわる。
    test.each(['student-joined', 'student-assignment'])(
        '%s right after a move: the assignment moved to gets the current line (#3898)',
        (phase) => {
            const onClose = jest.fn();
            const onSubmitPrevious = jest.fn();
            renderModal({
                phase,
                classStream: { today: today(), previous: previous(), current: current() },
                classroomState: {
                    classroomId: 'c1',
                    groupId: 'g1',
                    className: '6年1組',
                    seatNumber: 12,
                    submissionStatus: null,
                },
                onClose,
                onSubmitPrevious,
            });
            expect(screen.getByTestId('classroom-stream-today-start')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-stream-current')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-stream-previous')).toBeInTheDocument();
            fireEvent.click(screen.getByTestId('classroom-stream-current-continue'));
            expect(onClose).toHaveBeenCalled();
            fireEvent.click(screen.getByTestId('classroom-stream-current-submit'));
            expect(onSubmitPrevious).toHaveBeenCalledWith(current());
        },
    );

    // 今日の課題・前回の課題へ移ったとき（#3898）は、これまでどおり「いまの課題」の行を出さない
    // （classStreamOf が current を null にする。今日へ移ったらストリームではなく移った先の画面）。
    test.each(['student-status', 'student-joined', 'student-assignment'])(
        '%s: no current card when the open assignment is today or the previous one (#3854, #3898)',
        (phase) => {
            renderModal({
                phase,
                classStream: { today: today(), previous: previous({ isCurrent: true }), current: null },
            });
            expect(screen.queryByTestId('classroom-stream-current')).toBeNull();
            expect(screen.getByTestId('classroom-stream-previous')).toBeInTheDocument();
            cleanup();
            renderModal({ phase, classStream: { today: today({ isCurrent: true }), previous: null, current: null } });
            expect(screen.queryByTestId('classroom-stream-current')).toBeNull();
            expect(screen.queryByTestId('classroom-stream-today-start')).toBeNull();
        },
    );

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

        test('today is the open assignment: the panel stays with the list link (no badge, no previous line)', () => {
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

    describe('GA on the welcome back stream (#3917)', () => {
        beforeEach(() => resetClassroomStudentViews());

        const welcomeCalls = (onTrack, action) => onTrack.mock.calls.filter(([a]) => a === action);
        // The welcome back stream, its status check answered once (statusCheckedSeq 0 → 1).
        const renderChecked = (props = {}) => {
            const onTrack = jest.fn();
            const clock = { t: 1000 };
            const now = () => clock.t;
            const base = {
                classStream: { today: today(), previous: previous(), current: current() },
                classroomState: { classroomId: 'c1', groupId: 'g1', className: '6年1組', seatNumber: 12 },
                now,
                onTrack,
                ...props,
            };
            const modal = (over = {}) => (
                <IntlProvider locale="en">
                    <ClassroomModal
                        joinedInfo={null}
                        phase="student-status"
                        statusCheckedSeq={0}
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
                        {...base}
                        {...over}
                    />
                </IntlProvider>
            );
            const view = render(modal());
            const rerender = (over) => view.rerender(modal(over));
            return { onTrack, clock, rerender };
        };

        test('welcome_view once the status check made after it came up has succeeded (main=today)', () => {
            const { onTrack, rerender } = renderChecked({ isLoading: true });
            expect(welcomeCalls(onTrack, 'welcome_view')).toHaveLength(0);
            rerender({ isLoading: false, statusCheckedSeq: 1 });
            expect(welcomeCalls(onTrack, 'welcome_view')).toEqual([['welcome_view', { main: 'today', via: 'menu' }]]);
            // Another check on the same screen does not send it again.
            rerender({ isLoading: false, statusCheckedSeq: 2 });
            expect(welcomeCalls(onTrack, 'welcome_view')).toHaveLength(1);
        });

        test('no welcome_view before the check answers (a dead session never saw this screen)', () => {
            const { onTrack, rerender } = renderChecked();
            rerender({ isLoading: false });
            expect(welcomeCalls(onTrack, 'welcome_view')).toHaveLength(0);
        });

        test('the stream that replaces the join complete screen is not the welcome back', () => {
            const { onTrack, rerender } = renderChecked({
                phase: 'student-joined',
                joinedInfo: { className: '6年1組', seatNumber: 12, assignmentName: '第1時' },
            });
            rerender({
                phase: 'student-joined',
                joinedInfo: { className: '6年1組', seatNumber: 12, assignmentName: '第1時' },
                statusCheckedSeq: 1,
            });
            fireEvent.click(screen.getByTestId('classroom-stream-today-start'));
            expect(welcomeCalls(onTrack, 'welcome_view')).toHaveLength(0);
            expect(welcomeCalls(onTrack, 'welcome_action')).toHaveLength(0);
        });

        test.each([
            ['classroom-stream-today-start', 'today'],
            ['classroom-stream-current-continue', 'continue_as_is'],
            ['classroom-stream-current-submit', 'submit_current'],
            ['classroom-stream-previous-submit', 'submit_previous'],
            ['classroom-open-class-assignments', 'class_list'],
            ['classroom-stream-wrong-seat', 'wrong_seat'],
            ['classroom-leave', 'leave'],
        ])('%s sends welcome_action button=%s with the seconds since it came up', (testId, button) => {
            const { onTrack, clock, rerender } = renderChecked();
            rerender({ statusCheckedSeq: 1 });
            clock.t = 6000;
            fireEvent.click(screen.getByTestId(testId));
            expect(welcomeCalls(onTrack, 'welcome_action')).toEqual([
                ['welcome_action', { button, main: 'today', seconds: 5 }],
            ]);
        });

        test('a lesson not cleared yet: 「レッスンを続ける」 is button=lesson', () => {
            const { onTrack, rerender } = renderChecked({
                lessonStatus: { cleared: false },
                studentLesson: { submitWork: true, challenges: [{ id: 'x' }] },
                onStartLesson: noop,
            });
            rerender({ statusCheckedSeq: 1 });
            fireEvent.click(screen.getByTestId('classroom-stream-current-continue'));
            expect(welcomeCalls(onTrack, 'welcome_action')[0][1]).toMatchObject({ button: 'lesson', main: 'today' });
        });

        // 今日の課題がいまの課題のおかえりなさい（ストリームに置きかわらない）でも、前回の行と「課題の一覧」は
        // おかえりなさいの welcome_action で数える（#3933）。送るのはおかえりなさい（StudentStatusView）の計測の関数で、
        // ストリームの計測では送らない（二重に数えない）。
        test.each([
            ['classroom-stream-previous-submit', 'submit_previous'],
            ['classroom-open-class-assignments', 'class_list'],
        ])('today open: %s goes through the welcome back’s track as %s', (testId, button) => {
            stubWelcomeTrack.mockClear();
            const onSubmitPrevious = jest.fn();
            const onOpenClassAssignments = jest.fn();
            const { onTrack, rerender } = renderChecked({
                classStream: { today: today({ isCurrent: true }), previous: previous() },
                onSubmitPrevious,
                onOpenClassAssignments,
            });
            rerender({
                classStream: { today: today({ isCurrent: true }), previous: previous() },
                onSubmitPrevious,
                onOpenClassAssignments,
                statusCheckedSeq: 1,
            });
            fireEvent.click(screen.getByTestId(testId));
            expect(stubWelcomeTrack.mock.calls).toEqual([[button]]);
            expect(welcomeCalls(onTrack, 'welcome_action')).toHaveLength(0);
            if (button === 'submit_previous') expect(onSubmitPrevious).toHaveBeenCalledWith(previous());
            else expect(onOpenClassAssignments).toHaveBeenCalled();
        });

        test('the join complete screen with today open does not count them as the welcome back', () => {
            stubWelcomeTrack.mockClear();
            renderChecked({
                phase: 'student-joined',
                joinedInfo: { className: '6年1組', seatNumber: 12, assignmentName: '第1時' },
                classStream: { today: today({ isCurrent: true }), previous: previous() },
            });
            fireEvent.click(screen.getByTestId('classroom-stream-previous-submit'));
            fireEvent.click(screen.getByTestId('classroom-open-class-assignments'));
            expect(stubWelcomeTrack).not.toHaveBeenCalled();
        });

        test('the handlers still run', () => {
            const onSelectClassAssignment = jest.fn();
            const onSubmitPrevious = jest.fn();
            const onOpenClassAssignments = jest.fn();
            renderChecked({ onSelectClassAssignment, onSubmitPrevious, onOpenClassAssignments });
            fireEvent.click(screen.getByTestId('classroom-stream-today-start'));
            fireEvent.click(screen.getByTestId('classroom-stream-previous-submit'));
            fireEvent.click(screen.getByTestId('classroom-open-class-assignments'));
            expect(onSelectClassAssignment).toHaveBeenCalledWith(today().assignment);
            expect(onSubmitPrevious).toHaveBeenCalledWith(previous());
            expect(onOpenClassAssignments).toHaveBeenCalled();
        });
    });
});
