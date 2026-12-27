/* eslint-env jest */
/**
 * 隠している間に画面が切りかわったら、隠した画面の置き場を捨てる (#3258)。
 *
 * 隠した画面（クラス A のボードで開いた「課題を作成」など）は、隠している間はアンマウントしても
 * 置き場（`screenMemory.stores`・`boardRowMemory.rows`）を残す。隠している間にログインが切れて
 * 別の画面になると、その画面は見えている間にアンマウントされないので、置き場が残り続け、
 * ずっとあとでクラス A を開いたときに打ちかけの名前が出てしまう。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomTeacherModal from '../../../src/containers/classroom-teacher-modal.jsx';
import classroomReducer from '../../../src/reducers/classroom.js';

let mockSetPhase = null;
let mockTeacher = null;
let mockComponentProps = null;

jest.mock('../../../src/containers/use-teacher-classroom.js', () => ({
    __esModule: true,
    default: (args) => {
        mockSetPhase = args.setPhase;
        return mockTeacher;
    },
    getCachedTeacherIdToken: () => 'cached-token',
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
    groups: [{ groupId: 'gA', name: 'A' }],
    groupsLoaded: true,
    selectedClassroom: null,
    selectedGroup: { groupId: 'gA', name: 'A' },
    notificationsCenter: { unreadCount: 0, handleShowAll: jest.fn(), handleOpenLink: jest.fn() },
    evaluation: null,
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
    const tree = (visible) => (
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomTeacherModal visible={visible} />
            </IntlProvider>
        </Provider>
    );
    const view = render(tree(true));
    return { setVisible: (visible) => view.rerender(tree(visible)) };
};

describe('ClassroomTeacherModal — the kept screens after a hide (#3258)', () => {
    beforeEach(() => {
        mockTeacher = makeTeacher();
        mockComponentProps = null;
    });

    // What the board of class A kept through the hide (the create screen, the open row).
    const keepBoardOfA = () => {
        const { screenMemory, boardRowMemory } = mockComponentProps;
        screenMemory.stores.set('board:gA', new Map([['name', 'ねこ']]));
        boardRowMemory.rows = { groupId: 'gA', openId: 'c1', summaries: {} };
        return { screenMemory, boardRowMemory };
    };

    test('shown again on the same screen, what was kept stays', () => {
        const { setVisible } = renderModal();
        act(() => mockSetPhase('teacher-dashboard'));
        const { screenMemory, boardRowMemory } = keepBoardOfA();
        setVisible(false);
        setVisible(true);
        expect(screenMemory.stores.get('board:gA').get('name')).toBe('ねこ');
        expect(boardRowMemory.rows).not.toBeNull();
    });

    test('the screen changed while hidden (logged out): what was kept is forgotten', () => {
        const { setVisible } = renderModal();
        act(() => mockSetPhase('teacher-dashboard'));
        const { screenMemory, boardRowMemory } = keepBoardOfA();
        setVisible(false);
        act(() => mockSetPhase('teacher-login'));
        // Still kept while hidden: nothing is decided until it is shown.
        expect(screenMemory.stores.has('board:gA')).toBe(true);
        setVisible(true);
        expect(screenMemory.stores.size).toBe(0);
        expect(boardRowMemory.rows).toBeNull();
    });

    test('another class chosen while hidden: what was kept for class A is forgotten', () => {
        const { setVisible } = renderModal();
        act(() => mockSetPhase('teacher-dashboard'));
        const { screenMemory } = keepBoardOfA();
        setVisible(false);
        mockTeacher = { ...mockTeacher, selectedGroup: { groupId: 'gB', name: 'B' } };
        setVisible(true);
        expect(screenMemory.stores.has('board:gA')).toBe(false);
    });

    // A login that looks like Google's: the container tells teachers apart by its email.
    const tokenFor = (email) => `h.${btoa(JSON.stringify({ email }))}.s`;

    // The login expired while hidden; shown again, the login screen comes up (#1990).
    const expireWhileHidden = () => {
        mockTeacher = { ...makeTeacher(), idToken: tokenFor('a@example.com') };
        const { setVisible } = renderModal();
        act(() => mockSetPhase('teacher-dashboard'));
        const kept = { ...keepBoardOfA(), setVisible };
        setVisible(false);
        mockTeacher = { ...mockTeacher, idToken: null };
        setVisible(false);
        setVisible(true);
        // Nothing is decided on the login screen: the same teacher may come back.
        expect(kept.screenMemory.stores.has('board:gA')).toBe(true);
        return kept;
    };

    // Logging in moves to the class list first; the login effect then decides (#1990).
    const logInAs = (email) => {
        mockTeacher = { ...mockTeacher, idToken: tokenFor(email) };
        act(() => mockSetPhase('teacher-class-list'));
    };

    test('the login expired while hidden and the same teacher logs in again: what was kept comes back', () => {
        const { screenMemory, boardRowMemory } = expireWhileHidden();
        logInAs('a@example.com');
        expect(screenMemory.stores.get('board:gA').get('name')).toBe('ねこ');
        expect(boardRowMemory.rows).not.toBeNull();
    });

    test('the login expired while hidden and another teacher logs in: what was kept is forgotten', () => {
        const { screenMemory, boardRowMemory, setVisible } = expireWhileHidden();
        logInAs('b@example.com');
        // The reset for another teacher re-renders (its setters are mocks here): the decision
        // is made at that render, before any screen could read what was kept.
        setVisible(true);
        expect(screenMemory.stores.size).toBe(0);
        expect(boardRowMemory.rows).toBeNull();
    });
});
