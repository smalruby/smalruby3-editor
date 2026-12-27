/* eslint-env jest */
/**
 * Hiding the teacher's class management (「← エディタに戻る」・#3220; Escape no
 * longer hides it, #3484) closes what is open
 * over the screen and kept in the container (the notifications panel, the
 * logout / open-a-work confirmations, the grading screen's leave question),
 * keeps the screen, and remembers the focus for「クラス管理に戻る」.
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomTeacherModalHost from '../../../src/containers/classroom-teacher-modal-host.jsx';
import ClassroomTeacherModal from '../../../src/containers/classroom-teacher-modal.jsx';
import classroomReducer, {
    openTeacherModal,
    requestTeacherNavigation,
    setTeacherLastSelection,
} from '../../../src/reducers/classroom.js';

let mockSetPhase = null;
let mockCachedToken = 'cached-token';
let mockTeacher = null;
let mockComponentProps = null;

jest.mock('../../../src/containers/use-teacher-classroom.js', () => ({
    __esModule: true,
    default: (args) => {
        mockSetPhase = args.setPhase;
        return mockTeacher;
    },
    getCachedTeacherIdToken: () => mockCachedToken,
    setCachedTeacherIdToken: () => {},
}));

jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    getCachedTeacherAuthProvider: () => 'google',
}));

jest.mock('../../../src/lib/url-params.js', () => ({
    getUrlParams: () => ({ noBeforeUnload: true }),
}));

jest.mock('../../../src/components/classroom-teacher-modal/classroom-teacher-modal.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockComponentProps = props;
        return null;
    },
}));

const makeTeacher = () => ({
    idToken: 'cached-token',
    authProvider: 'google',
    setIdToken: jest.fn(),
    setAuthProvider: jest.fn(),
    groups: [{ groupId: 'g1', name: '技術' }],
    groupsLoaded: true,
    selectedClassroom: null,
    selectedGroup: null,
    notificationsCenter: {
        unreadCount: 0,
        handleShowAll: jest.fn(),
        handleOpenLink: jest.fn(),
        handleCloseNotifications: jest.fn(),
    },
    evaluation: { hasUnsavedWork: false, handleRequestLeave: jest.fn(), handleCancelLeave: jest.fn() },
    handleCancelOpenWork: jest.fn(),
    handleSelectGroup: jest.fn(),
    handleSelectClassroom: jest.fn(() => Promise.resolve()),
    handleSelectMember: jest.fn(),
    handleShowClassList: jest.fn(),
    handleTeacherLogout: jest.fn(),
    setClassrooms: jest.fn(),
    setSelectedClassroom: jest.fn(),
    clearGoogleImport: jest.fn(),
    clearStandardAssign: jest.fn(),
    resetGoogle: jest.fn(),
    resetGroups: jest.fn(),
    setMembers: jest.fn(),
});

const renderModal = () => {
    const store = createStore(
        combineReducers({ scratchGui: combineReducers({ classroom: classroomReducer, vm: (s = null) => s }) }),
    );
    render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomTeacherModal />
            </IntlProvider>
        </Provider>,
    );
    return store;
};

describe('ClassroomTeacherModal — hiding (#3220)', () => {
    beforeEach(() => {
        mockTeacher = makeTeacher();
        mockComponentProps = null;
    });

    test('hiding closes the panels and confirmations kept here, and the modal', () => {
        const store = renderModal();
        act(() => {
            store.dispatch(openTeacherModal());
        });
        act(() => {
            mockComponentProps.onClose();
        });
        expect(mockTeacher.notificationsCenter.handleCloseNotifications).toHaveBeenCalled();
        expect(mockTeacher.handleCancelOpenWork).toHaveBeenCalled();
        expect(mockTeacher.evaluation.handleCancelLeave).toHaveBeenCalled();
        expect(store.getState().scratchGui.classroom.teacherModalVisible).toBe(false);
        // The screen stays: the class list was not reset.
        expect(mockTeacher.setClassrooms).not.toHaveBeenCalled();
    });

    test('marks the open row memory hidden while hidden, and shown again with the same memory (#3254)', () => {
        // Through the host, which passes `visible` (the container stays mounted while hidden).
        const store = createStore(
            combineReducers({ scratchGui: combineReducers({ classroom: classroomReducer, vm: (s = null) => s }) }),
        );
        render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <ClassroomTeacherModalHost />
                </IntlProvider>
            </Provider>,
        );
        act(() => {
            store.dispatch(openTeacherModal());
        });
        const memory = mockComponentProps.boardRowMemory;
        memory.rows = { groupId: 'g1', openId: 'c1', summaries: {} };
        // The open screen and its fields (#3243) are marked the same way.
        const screenMemory = mockComponentProps.screenMemory;
        const kept = new Map([['showSettings', true]]);
        screenMemory.stores.set('board:g1', kept);
        act(() => {
            mockComponentProps.onClose();
        });
        expect(memory.hidden).toBe(true);
        expect(screenMemory.hidden).toBe(true);
        mockComponentProps = null;
        act(() => {
            store.dispatch(openTeacherModal());
        });
        expect(mockComponentProps.boardRowMemory).toBe(memory);
        expect(memory.hidden).toBe(false);
        expect(mockComponentProps.screenMemory).toBe(screenMemory);
        expect(screenMemory.hidden).toBe(false);
        expect(screenMemory.stores.get('board:g1')).toBe(kept);
        expect(memory.rows).toEqual({ groupId: 'g1', openId: 'c1', summaries: {} });
    });

    test('gives the component a place to remember the focus, and whether a jump is pending', () => {
        const store = renderModal();
        expect(mockComponentProps.focusMemoryRef).toEqual({ current: null });
        // The class's tab (［ストリーム］［授業］) is kept here too (#3232).
        expect(mockComponentProps.boardTabMemoryRef).toEqual({ current: null });
        // And the open row of［授業］(#3254), marked hidden when the screen is hidden.
        expect(mockComponentProps.boardRowMemory).toEqual({ hidden: false, rows: null });
        expect(mockComponentProps.navPending).toBe(false);
        // A jump from the teacher menu is pending until the container handles it.
        mockTeacher.groupsLoaded = false;
        mockTeacher.groups = [];
        act(() => {
            store.dispatch(setTeacherLastSelection({ classroomId: 'c1', groupId: 'g1' }));
            store.dispatch(requestTeacherNavigation('current-assignment'));
        });
        expect(store.getState().scratchGui.classroom.teacherNavTarget).toBe('current-assignment');
        expect(mockComponentProps.navPending).toBe(true);
    });
});
