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

describe('ClassroomTeacherModal — every way out of an assignment asks (#5831)', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
    const detail = (over) =>
        renderModal({
            phase: 'teacher-class-detail',
            selectedClassroom: classroom,
            authProvider: 'google',
            onRequestLeave: jest.fn(),
            onShowPostAssignment: jest.fn(),
            shared: { handleOpenShareFor: jest.fn() },
            ...over,
        }).props;

    test.each([
        ['✕', () => mockDetailProps.onClose(), 'onBackToDashboard'],
        ['the class name', () => byTestId('classroom-breadcrumb-assignments').click(), 'onBackToDashboard'],
        ['「クラス管理」', () => byTestId('classroom-breadcrumb-class-list').click(), 'onShowClassList'],
        ['sharing to Google Classroom', () => mockDetailProps.onShowPostAssignment(), 'onShowPostAssignment'],
        ['the invitation to share', () => mockDetailProps.onOpenShareSuggestion(), 'onSelectGroup'],
    ])('%s goes through the guard', (_name, press, handler) => {
        const props = detail();
        act(() => press());
        expect(props.onRequestLeave).toHaveBeenCalledTimes(1);
        expect(props[handler]).not.toHaveBeenCalled();
        act(() => props.onRequestLeave.mock.calls[0][0]());
        expect(props[handler]).toHaveBeenCalledTimes(1);
    });

    test('the question of the container is drawn by the assignment screen', () => {
        const props = detail({ leaveQuestionId: 3, onCancelLeave: jest.fn(), onConfirmLeave: jest.fn() });
        expect(mockDetailProps.discardQuestion).toEqual({
            id: 3,
            onCancel: props.onCancelLeave,
            onDiscard: props.onConfirmLeave,
        });
    });

    test('no question: nothing to draw', () => {
        detail({ leaveQuestionId: null });
        expect(mockDetailProps.discardQuestion).toBeNull();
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
