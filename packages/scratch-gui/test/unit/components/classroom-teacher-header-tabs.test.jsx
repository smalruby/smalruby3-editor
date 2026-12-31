/* eslint-env jest */
/**
 * クラスのタブを紫の帯に入れる (#5832 / EPIC #5785 S1):
 * - どの画面でも、タブは帯の中に 1 つだけ。課題の画面・Google Classroom への共有でも出る。
 * - 開いている画面（クラスの設定・標準課題から作成など）を閉じて移る。
 * - 1023px 以下では、いまと同じ本文の上の行に、1 つだけ出す。
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomTeacherModal from '../../../src/components/classroom-teacher-modal/classroom-teacher-modal.jsx';
import useClassWork from '../../../src/containers/use-class-work.js';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div data-testid="mock-modal">{children}</div>,
}));

jest.mock('../../../src/components/classroom-modal/teacher-class-detail.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="mock-detail" />,
}));

jest.mock('../../../src/components/classroom-modal/teacher-post-assignment.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="mock-post" />,
}));

jest.mock('../../../src/components/classroom-modal/teacher-evaluation.jsx', () => ({
    __esModule: true,
    default: ({ tabs }) => <div data-testid="mock-evaluation">{tabs}</div>,
}));

jest.mock('../../../src/components/classroom-modal/shared-assignment-catalog.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="mock-catalog" />,
}));

jest.mock('../../../src/components/classroom-teacher-modal/teacher-login-phase.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="mock-login" />,
}));

let mockStandardProps = null;
jest.mock('../../../src/components/classroom-modal/teacher-standard-assignments.jsx', () => ({
    __esModule: true,
    ...jest.requireActual('../../../src/components/classroom-modal/teacher-standard-assignments.jsx'),
    default: (props) => {
        mockStandardProps = props;
        return <div data-testid="mock-standard" />;
    },
}));

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
const allByTestId = (id) => document.querySelectorAll(`[data-testid="${id}"]`);
const tab = (name) => byTestId(`classroom-board-tab-${name}`);
const header = () => byTestId('classroom-teacher-header');

const group = { groupId: 'g1', name: '技術', year: 2026, section: '2年1組', topics: [] };
const classroom = {
    classroomId: 'c2',
    className: '技術',
    groupId: 'g1',
    assignmentName: '課題2',
    joinCode: 'abc234',
    createdAt: '2026-07-01T00:00:00.000Z',
};

const makeEvaluation = (over) => ({
    evalGroup: null,
    view: 'book',
    handleRequestLeave: jest.fn((action) => action()),
    handleBackFromEvaluation: jest.fn(),
    handleShowEvaluation: jest.fn(),
    handleShowGradebook: jest.fn(),
    ...over,
});

// The container keeps the work of the class (use-class-work.js).
const ModalWithClassWork = ({ containerProps }) => (
    <ClassroomTeacherModal
        containerProps={{ ...containerProps, classWork: useClassWork(group.groupId) }}
        onClose={jest.fn()}
    />
);

const renderModal = (initial) => {
    const props = {
        phase: 'teacher-dashboard',
        classrooms: [classroom],
        groups: [group],
        members: [],
        selectedGroup: group,
        selectedClassroom: null,
        evaluation: makeEvaluation(),
        today: { authProvider: 'google', posts: {}, onMakeToday: jest.fn() },
        onSelectGroup: jest.fn(),
        onShowClassList: jest.fn(),
        onBackToDashboard: jest.fn(),
        onBackToDetail: jest.fn(),
        onCreateAssignmentInClass: jest.fn(),
        onCreateFromStandard: jest.fn(),
        onLoadAssignmentSummary: jest.fn(() => Promise.resolve({ memberCount: 0 })),
        onLoadGroupPresence: jest.fn(() => Promise.resolve([])),
        onReuseAssignment: jest.fn(),
        onSelectClassroom: jest.fn(),
        onUpdateAssignmentMeta: jest.fn(),
        onUpdateGroup: jest.fn(() => Promise.resolve(true)),
        onUpdateGroupTopics: jest.fn(),
        ...initial,
    };
    const view = (over) => (
        <IntlProvider locale="en">
            <ModalWithClassWork containerProps={{ ...props, ...over }} />
        </IntlProvider>
    );
    const result = render(view({}));
    return { props, setProps: (over) => result.rerender(view(over)) };
};
const detail = { phase: 'teacher-class-detail', selectedClassroom: classroom };

describe('the class tabs in the purple header (#5832)', () => {
    test.each([
        ['the class', {}, 'stream'],
        ['an assignment', detail, 'classwork'],
        ['sharing to Google Classroom', { ...detail, phase: 'teacher-post-assignment' }, 'classwork'],
        ['grading', { phase: 'teacher-evaluation', evaluation: makeEvaluation({ evalGroup: group }) }, 'grading'],
    ])('one row of tabs in the header: %s', (_name, props, selected) => {
        renderModal(props);
        expect(allByTestId('classroom-class-tabs')).toHaveLength(1);
        expect(header()).toContainElement(byTestId('classroom-class-tabs'));
        expect(tab(selected)).toHaveAttribute('aria-selected', 'true');
        expect(document.querySelectorAll('[role="tab"][aria-selected="true"]')).toHaveLength(1);
    });

    test.each([['teacher-login'], ['teacher-class-list'], ['teacher-notifications']])(
        'no tabs outside a class: %s',
        (phase) => {
            renderModal({
                phase,
                selectedGroup: phase === 'teacher-class-list' ? null : group,
                notificationsCenter: { notifications: [], unreadCount: 0, isOpen: false },
            });
            expect(byTestId('classroom-class-tabs')).not.toBeInTheDocument();
        },
    );

    test('the settings opened from a class card have no tabs', () => {
        renderModal({ phase: 'teacher-class-list', selectedGroup: null });
        fireEvent.click(byTestId('classroom-class-settings-open-g1'));
        expect(byTestId('classroom-class-settings-g1')).toBeInTheDocument();
        expect(byTestId('classroom-class-tabs')).not.toBeInTheDocument();
    });

    test('［授業］from an assignment goes back to the list with that assignment open', () => {
        const { props, setProps } = renderModal(detail);
        fireEvent.click(tab('classwork'));
        expect(props.onBackToDashboard).toHaveBeenCalledTimes(1);
        setProps({ phase: 'teacher-dashboard', selectedClassroom: null });
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-board-row-toggle-c2')).toHaveAttribute('aria-expanded', 'true');
    });

    test('［授業］goes to the list also when the assignment was opened from［いまの様子］', () => {
        const { setProps } = renderModal();
        fireEvent.click(tab('now'));
        setProps(detail);
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
        fireEvent.click(tab('classwork'));
        setProps({ phase: 'teacher-dashboard', selectedClassroom: null });
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
    });

    test('［採点］from an assignment opens the gradebook of the class', () => {
        const { props } = renderModal(detail);
        fireEvent.click(tab('grading'));
        expect(props.onBackToDashboard).toHaveBeenCalledTimes(1);
        expect(props.evaluation.handleShowEvaluation).toHaveBeenCalledWith(group);
    });

    test.each([['stream'], ['classwork'], ['now'], ['grading']])(
        'changes not saved: ［%s］asks before it leaves the assignment',
        (name) => {
            const onRequestLeave = jest.fn();
            const { props } = renderModal({ ...detail, onRequestLeave });
            fireEvent.click(tab(name));
            expect(onRequestLeave).toHaveBeenCalledTimes(1);
            expect(props.onBackToDashboard).not.toHaveBeenCalled();
            expect(props.evaluation.handleShowEvaluation).not.toHaveBeenCalled();
            act(() => onRequestLeave.mock.calls[0][0]());
            expect(props.onBackToDashboard).toHaveBeenCalledTimes(1);
        },
    );

    test('［採点］from the grading of an assignment goes back to the gradebook', () => {
        const evaluation = makeEvaluation({ evalGroup: group, view: 'assignment' });
        renderModal({ phase: 'teacher-evaluation', evaluation });
        fireEvent.click(tab('grading'));
        expect(evaluation.handleShowGradebook).toHaveBeenCalledTimes(1);
    });

    test('the selected tab does nothing on its first screen', () => {
        const evaluation = makeEvaluation({ evalGroup: group });
        renderModal({ phase: 'teacher-evaluation', evaluation });
        fireEvent.click(tab('grading'));
        expect(evaluation.handleShowGradebook).not.toHaveBeenCalled();
    });

    test('the class settings: no tab is selected, the first takes the focus, and a tab closes them', () => {
        renderModal();
        fireEvent.click(byTestId('classroom-board-class-settings'));
        expect(byTestId('classroom-board-settings-view')).toBeInTheDocument();
        expect(document.querySelectorAll('[role="tab"][aria-selected="true"]')).toHaveLength(0);
        expect(tab('stream')).toHaveAttribute('tabindex', '0');
        expect(tab('classwork')).toHaveAttribute('tabindex', '-1');
        expect(byTestId('classroom-board-class-settings')).not.toBeInTheDocument();
        fireEvent.click(tab('stream'));
        expect(byTestId('classroom-board-settings-view')).not.toBeInTheDocument();
        expect(tab('stream')).toHaveAttribute('aria-selected', 'true');
    });

    const openFromMenu = (id) => {
        fireEvent.click(tab('classwork'));
        fireEvent.click(byTestId('classroom-board-create-menu'));
        fireEvent.click(byTestId(id));
    };

    test.each([['classwork'], ['stream'], ['now']])(
        'creating from the standard assignments: ［%s］closes it and moves',
        (name) => {
            renderModal();
            openFromMenu('classroom-board-create-standard');
            expect(byTestId('mock-standard')).toBeInTheDocument();
            fireEvent.click(tab(name));
            expect(byTestId('mock-standard')).not.toBeInTheDocument();
            expect(tab(name)).toHaveAttribute('aria-selected', 'true');
        },
    );

    test('［採点］closes the open screen of the class too', () => {
        const { props } = renderModal();
        openFromMenu('classroom-board-create');
        fireEvent.click(tab('grading'));
        expect(props.evaluation.handleShowEvaluation).toHaveBeenCalledWith(group);
        expect(byTestId('classroom-board-create-submit')).not.toBeInTheDocument();
    });

    test('a tab closes the shared catalog', () => {
        const handleCloseCatalog = jest.fn();
        renderModal({
            shared: {
                showCatalog: true,
                shareTarget: null,
                catalogEntries: [],
                handleCloseCatalog,
                handleCloseShareForm: jest.fn(),
                handleClosePasscodeImport: jest.fn(),
                handleOpenShareFor: jest.fn(),
            },
        });
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
        fireEvent.click(tab('classwork'));
        expect(handleCloseCatalog).toHaveBeenCalledTimes(1);
    });

    test('while the standard assignments are being made the tabs cannot be pressed', async () => {
        let finish;
        const onCreateFromStandard = jest.fn(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        renderModal({ onCreateFromStandard });
        openFromMenu('classroom-board-create-standard');
        act(() => {
            mockStandardProps.onRun(() => mockStandardProps.onCreate([]));
        });
        expect(tab('stream')).toBeDisabled();
        expect(tab('grading')).toBeDisabled();
        await act(async () => finish({ made: 1, found: 0 }));
        expect(tab('stream')).not.toBeDisabled();
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
    });

    test('the header names the class with its section, and the year in the tooltip', () => {
        renderModal(detail);
        const crumb = byTestId('classroom-breadcrumb-assignments');
        expect(crumb).toHaveTextContent('技術 2年1組');
        expect(crumb.textContent).not.toContain('2026');
        expect(crumb).toHaveAttribute('title', '技術 2026 school year / 2年1組');
        // The assignment is still read out (its name is not drawn: the tabs stay in place).
        expect(byTestId('classroom-breadcrumb-assignment-name')).toHaveAttribute('aria-current', 'page');
    });

    test('a class without a section keeps the year', () => {
        renderModal({ selectedGroup: { ...group, section: '' } });
        expect(byTestId('classroom-breadcrumbs')).toHaveTextContent('技術 2026 school year');
    });

    test('the link back to the assignment stays in the header, after the tabs', () => {
        const { props } = renderModal({ ...detail, phase: 'teacher-post-assignment' });
        const link = byTestId('classroom-breadcrumb-assignment-detail');
        expect(header()).toContainElement(link);
        expect(
            byTestId('classroom-class-tabs').compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        fireEvent.click(link);
        expect(props.onBackToDetail).toHaveBeenCalled();
    });

    test('the arrows move between the tabs and Enter is the button', () => {
        renderModal();
        tab('stream').focus();
        fireEvent.keyDown(tab('stream'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(tab('classwork'));
        fireEvent.keyDown(tab('classwork'), { key: 'End' });
        expect(document.activeElement).toBe(tab('grading'));
        fireEvent.keyDown(tab('grading'), { key: 'Home' });
        expect(document.activeElement).toBe(tab('stream'));
    });
});

describe('a window narrower than 1024px (#5832 A9)', () => {
    const original = window.matchMedia;
    let listeners;
    let matches;
    beforeEach(() => {
        listeners = [];
        matches = true;
        window.matchMedia = jest.fn((query) => ({
            get matches() {
                return query === '(max-width: 1023px)' && matches;
            },
            addEventListener: (_type, listener) => listeners.push(listener),
            removeEventListener: (_type, listener) => {
                listeners = listeners.filter((l) => l !== listener);
            },
        }));
    });
    afterEach(() => {
        window.matchMedia = original;
    });

    test.each([
        ['the class', {}],
        ['an assignment', detail],
        ['sharing to Google Classroom', { ...detail, phase: 'teacher-post-assignment' }],
        ['grading', { phase: 'teacher-evaluation', evaluation: makeEvaluation({ evalGroup: group }) }],
    ])('one row of tabs above the screen, not in the header: %s', (_name, props) => {
        renderModal(props);
        expect(allByTestId('classroom-class-tabs')).toHaveLength(1);
        expect(document.querySelector('main')).toContainElement(byTestId('classroom-class-tabs'));
        expect(header()).not.toContainElement(byTestId('classroom-class-tabs'));
    });

    test('［⚙ クラスの設定］stays in the row, and the tabs stay with the settings open', () => {
        renderModal();
        expect(document.querySelector('main')).toContainElement(byTestId('classroom-board-class-settings'));
        fireEvent.click(byTestId('classroom-board-class-settings'));
        expect(allByTestId('classroom-class-tabs')).toHaveLength(1);
        fireEvent.click(tab('classwork'));
        expect(byTestId('classroom-board-settings-view')).not.toBeInTheDocument();
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
    });

    test('widening the window moves the tabs to the header', () => {
        renderModal();
        matches = false;
        act(() => listeners.forEach((listener) => listener({ matches: false })));
        expect(allByTestId('classroom-class-tabs')).toHaveLength(1);
        expect(header()).toContainElement(byTestId('classroom-class-tabs'));
    });
});
