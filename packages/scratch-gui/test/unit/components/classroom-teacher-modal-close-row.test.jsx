/* eslint-env jest */
/**
 * 課題詳細の ✕ (#2089): ［授業］へ戻り、開いていた課題の行を開いたままにする。
 * パンくずの「クラス名」で戻るときは、これまでどおり行を開かない。
 */
import '@testing-library/jest-dom';
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomTeacherModal from '../../../src/components/classroom-teacher-modal/classroom-teacher-modal.jsx';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div data-testid="mock-modal">{children}</div>,
}));

let mockDetailProps = null;
jest.mock('../../../src/components/classroom-modal/teacher-class-detail.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockDetailProps = props;
        return <div data-testid="mock-detail" />;
    },
}));

let mockBoardProps = null;
jest.mock('../../../src/components/classroom-modal/teacher-assignment-board.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockBoardProps = props;
        return <div data-testid="mock-board" />;
    },
}));

// The class list and the grading screen are only passed through here (#4268).
jest.mock('../../../src/components/classroom-modal/teacher-class-list.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="mock-class-list" />,
}));

let mockEvaluationProps = null;
jest.mock('../../../src/components/classroom-modal/teacher-evaluation.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockEvaluationProps = props;
        return <div data-testid="mock-evaluation" />;
    },
}));

const group = { groupId: 'g1', name: '技術', year: 2026, topics: [] };
const classroom = { classroomId: 'c2', groupId: 'g1', assignmentName: '課題2', joinCode: 'abc234' };

const renderModal = (containerProps, boardTabMemoryRef) => {
    const props = {
        classrooms: [classroom],
        groups: [group],
        members: [],
        selectedGroup: group,
        onSelectGroup: jest.fn(),
        onShowClassList: jest.fn(),
        onBackToDashboard: jest.fn(),
        onTeacherLogout: jest.fn(),
        ...containerProps,
    };
    const result = render(
        <IntlProvider locale="en">
            <ClassroomTeacherModal boardTabMemoryRef={boardTabMemoryRef} containerProps={props} onClose={jest.fn()} />
        </IntlProvider>,
    );
    const rerender = (over) =>
        result.rerender(
            <IntlProvider locale="en">
                <ClassroomTeacherModal
                    boardTabMemoryRef={boardTabMemoryRef}
                    containerProps={{ ...props, ...over }}
                    onClose={jest.fn()}
                />
            </IntlProvider>,
        );
    return { props, rerender, unmount: result.unmount };
};

describe('ClassroomTeacherModal — ✕ of the assignment detail (#2089)', () => {
    beforeEach(() => {
        mockDetailProps = null;
        mockBoardProps = null;
    });

    test('passes the unsaved state to the detail', () => {
        renderModal({
            phase: 'teacher-class-detail',
            selectedClassroom: classroom,
            assignmentHasUnsavedChanges: true,
        });
        expect(mockDetailProps.hasUnsavedChanges).toBe(true);
    });

    test('✕ goes back to［授業］with the row of the assignment open (once)', () => {
        const { props, rerender } = renderModal({ phase: 'teacher-class-detail', selectedClassroom: classroom });
        act(() => mockDetailProps.onClose());
        expect(props.onBackToDashboard).toHaveBeenCalled();
        rerender({ phase: 'teacher-dashboard', selectedClassroom: null });
        expect(mockBoardProps.initialTab).toBe('classwork');
        expect(mockBoardProps.initialOpenId).toBe('c2');
        // The board opened the row: the next visit does not open it again.
        act(() => mockBoardProps.onInitialOpenUsed());
        expect(mockBoardProps.initialOpenId).toBe(null);
        expect(mockBoardProps.initialTab).toBe('classwork');
    });

    test('✕ of a detail opened from a seat of［いまの様子］goes back to［いまの様子］(#2989)', () => {
        const { props, rerender } = renderModal({ phase: 'teacher-dashboard', onLoadGroupPresence: jest.fn() });
        act(() => mockBoardProps.onTabChange('now'));
        rerender({ phase: 'teacher-class-detail', selectedClassroom: classroom });
        act(() => mockDetailProps.onClose());
        expect(props.onBackToDashboard).toHaveBeenCalled();
        rerender({ phase: 'teacher-dashboard', selectedClassroom: null });
        expect(mockBoardProps.initialTab).toBe('now');
        expect(mockBoardProps.initialOpenId).toBe(null);
    });

    test('the path link to the class goes back without opening a row', () => {
        const { props, rerender } = renderModal({ phase: 'teacher-class-detail', selectedClassroom: classroom });
        document.querySelector('[data-testid="classroom-breadcrumb-assignments"]').click();
        expect(props.onBackToDashboard).toHaveBeenCalled();
        rerender({ phase: 'teacher-dashboard', selectedClassroom: null });
        expect(mockBoardProps.initialOpenId).toBe(null);
    });
});

describe('ClassroomTeacherModal — the class tab is kept while hidden (#3232)', () => {
    beforeEach(() => {
        mockBoardProps = null;
    });

    const mount = (boardTabMemoryRef) => renderModal({ phase: 'teacher-dashboard' }, boardTabMemoryRef);

    test('［授業］stays［授業］after hiding and showing the screen again', () => {
        const boardTabMemoryRef = { current: null };
        const first = mount(boardTabMemoryRef);
        expect(mockBoardProps.initialTab).toBe('stream');
        act(() => mockBoardProps.onTabChange('classwork'));
        // Hiding unmounts the screen; the container keeps the ref.
        first.unmount();
        mount(boardTabMemoryRef);
        expect(mockBoardProps.initialTab).toBe('classwork');
    });

    test('［ストリーム］stays［ストリーム］', () => {
        const boardTabMemoryRef = { current: null };
        const first = mount(boardTabMemoryRef);
        act(() => mockBoardProps.onTabChange('classwork'));
        act(() => mockBoardProps.onTabChange('stream'));
        first.unmount();
        mount(boardTabMemoryRef);
        expect(mockBoardProps.initialTab).toBe('stream');
    });
});

describe('ClassroomTeacherModal — the assignment chosen for today is kept in the class (#4268)', () => {
    beforeEach(() => {
        mockBoardProps = null;
        mockDetailProps = null;
    });

    test('projecting the chosen assignment and coming back keeps it', () => {
        const { rerender } = renderModal({ phase: 'teacher-dashboard' });
        expect(mockBoardProps.initialChosenTodayId).toBe(null);
        act(() => mockBoardProps.onChosenTodayChange('c2'));
        // ［⛶ 全画面で映す］opens the assignment's screen; Esc / the close button comes back.
        rerender({ phase: 'teacher-class-detail', selectedClassroom: classroom });
        act(() => mockDetailProps.onClose());
        rerender({ phase: 'teacher-dashboard', selectedClassroom: null });
        expect(mockBoardProps.initialChosenTodayId).toBe('c2');
    });

    test('changing the tab keeps it', () => {
        renderModal({ phase: 'teacher-dashboard' });
        act(() => mockBoardProps.onChosenTodayChange('c2'));
        act(() => mockBoardProps.onTabChange('classwork'));
        act(() => mockBoardProps.onTabChange('stream'));
        expect(mockBoardProps.initialChosenTodayId).toBe('c2');
    });

    test('going back to the suggestion forgets it', () => {
        renderModal({ phase: 'teacher-dashboard' });
        act(() => mockBoardProps.onChosenTodayChange('c2'));
        act(() => mockBoardProps.onChosenTodayChange(null));
        expect(mockBoardProps.initialChosenTodayId).toBe(null);
    });

    test('leaving the class forgets it', () => {
        const { rerender } = renderModal({ phase: 'teacher-dashboard' });
        act(() => mockBoardProps.onChosenTodayChange('c2'));
        rerender({ phase: 'teacher-class-list', selectedGroup: null });
        rerender({ phase: 'teacher-dashboard', selectedGroup: group });
        expect(mockBoardProps.initialChosenTodayId).toBe(null);
    });

    test('hiding class management and showing it again keeps it', () => {
        const boardTabMemoryRef = { current: null };
        const first = renderModal({ phase: 'teacher-dashboard' }, boardTabMemoryRef);
        act(() => mockBoardProps.onChosenTodayChange('c2'));
        first.unmount();
        renderModal({ phase: 'teacher-dashboard' }, boardTabMemoryRef);
        expect(mockBoardProps.initialChosenTodayId).toBe('c2');
    });

    test('coming back from the grading screen of the same class keeps it', () => {
        mockEvaluationProps = null;
        const evaluation = {
            evalGroup: group,
            handleBackFromEvaluation: jest.fn(),
            handleRequestLeave: jest.fn((action) => action()),
        };
        const { props, rerender } = renderModal({ phase: 'teacher-dashboard', evaluation });
        act(() => mockBoardProps.onChosenTodayChange('c2'));
        rerender({ phase: 'teacher-evaluation' });
        // ［ストリーム］of the class tabs on the grading screen.
        act(() => mockEvaluationProps.tabs.props.onSelect('stream'));
        expect(props.onSelectGroup).toHaveBeenCalledWith(group);
        rerender({ phase: 'teacher-dashboard' });
        expect(mockBoardProps.initialTab).toBe('stream');
        expect(mockBoardProps.initialChosenTodayId).toBe('c2');
    });

    test('another class does not get it', () => {
        const other = { groupId: 'g2', name: '情報', year: 2026, topics: [] };
        const { rerender } = renderModal({ phase: 'teacher-dashboard', groups: [group, other] });
        act(() => mockBoardProps.onChosenTodayChange('c2'));
        rerender({ phase: 'teacher-dashboard', selectedGroup: other });
        expect(mockBoardProps.initialChosenTodayId).toBe(null);
        // Coming back to the first class does not bring it back either.
        rerender({ phase: 'teacher-dashboard', selectedGroup: group });
        expect(mockBoardProps.initialChosenTodayId).toBe(null);
    });
});
