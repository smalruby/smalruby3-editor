/* eslint-env jest */
/**
 * 自動で出した「おかえりなさい」（#4531）は、出す前に確かめた答えを使う。同じことをもう一度問い合わせず、
 * 出たらすぐ主ボタンを押せる。↻ を押したときは、これまでどおり問い合わせる。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';

const mockApi = {
    verifySession: jest.fn(),
    getContinuableSubmissions: jest.fn(),
    getAssignment: jest.fn(),
    listClassAssignments: jest.fn(),
};
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        verifySession: (...args) => mockApi.verifySession(...args),
        getContinuableSubmissions: (...args) => mockApi.getContinuableSubmissions(...args),
        getAssignment: (...args) => mockApi.getAssignment(...args),
        listClassAssignments: (...args) => mockApi.listClassAssignments(...args),
    },
}));
let mockProps = null;
jest.mock('../../../src/components/classroom-modal/classroom-modal.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockProps = props;
        return null;
    },
}));
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => ({
    __esModule: true,
    default: (Component) => Component,
}));
jest.mock('../../../src/lib/url-params.js', () => ({ getUrlParams: () => ({}), clearClasscode: () => {} }));
jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: () => {} } }));
jest.mock('../../../src/lib/lessons/open-lessons-library.js', () => ({ openAssignmentLessonsLibrary: () => {} }));
jest.mock('../../../src/containers/use-student-submit.js', () => ({ __esModule: true, default: () => ({}) }));

const CONTINUABLE = {
    current: { classroomId: 'c1', projectUrl: 'https://example.com/a.sb3', submittedAt: '2026-12-23T01:00:00Z' },
    previous: null,
};
const SESSION_ANSWER = { valid: true, hasAssignment: true, submission: { status: 'submitted' } };
const ASSIGNMENT = { assignment: { pages: [], starterUrl: 'https://example.com/s.sb3' }, lesson: null };
const CLASS_ASSIGNMENTS = {
    groupId: 'g1',
    todayAssignmentId: 'c1',
    assignments: [{ classroomId: 'c1', name: 'a', status: 'submitted', sortDate: null }],
};
const precheck = (extra = {}) => ({
    sessionToken: 'tok',
    session: SESSION_ANSWER,
    continuable: CONTINUABLE,
    assignment: ASSIGNMENT,
    classAssignments: CLASS_ASSIGNMENTS,
    ...extra,
});

const mockStore = configureStore();
const renderModal = (welcomeBackPrecheck) => {
    const store = mockStore({
        scratchGui: {
            classroom: {
                role: 'student',
                sessionToken: 'tok',
                classroomId: 'c1',
                groupId: 'g1',
                joinCode: 'ABC123',
                seatNumber: 3,
                className: '1年1組',
                welcomeBackPrecheck,
            },
            vm: { runtime: { targets: [{ blocks: { _blocks: {} } }] } },
            projectChanged: false,
            projectTitle: '',
            lessonMode: { progress: {} },
        },
    });
    render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomModal />
            </IntlProvider>
        </Provider>,
    );
    return store;
};
const settle = () =>
    act(async () => {
        for (let i = 0; i < 12; i++) await Promise.resolve();
    });
const calls = () => Object.values(mockApi).map((m) => m.mock.calls.length);

describe('ClassroomModal: opened with the checks already done (#4531)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        mockApi.verifySession.mockReset().mockResolvedValue(SESSION_ANSWER);
        mockApi.getContinuableSubmissions.mockReset().mockResolvedValue(CONTINUABLE);
        mockApi.getAssignment.mockReset().mockResolvedValue(ASSIGNMENT);
        mockApi.listClassAssignments.mockReset().mockResolvedValue(CLASS_ASSIGNMENTS);
    });

    test('uses the answers handed over without asking again', async () => {
        const store = renderModal(precheck());
        await settle();
        expect(calls()).toEqual([0, 0, 0, 0]);
        expect(mockProps).toMatchObject({
            phase: 'student-status',
            isLoading: false,
            offerCurrentSubmission: true,
            hasStarter: true,
            statusCheckedSeq: 1,
        });
        expect(mockProps.classStream.today.isCurrent).toBe(true);
        // Used once: a remount (PC <-> mobile) must not take the old answers.
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_WELCOME_BACK_PRECHECK');
    });

    test('asks the server again on ↻', async () => {
        renderModal(precheck());
        await settle();
        await act(async () => {
            await mockProps.onRefreshStudentStatus();
        });
        expect(calls()).toEqual([1, 1, 1, 1]);
    });

    test.each([
        ['there are none (opened from the menu)', null],
        ['they are of another session', precheck({ sessionToken: 'old' })],
    ])('asks the server when %s', async (_label, given) => {
        renderModal(given);
        await settle();
        expect(calls()).toEqual([1, 1, 1, 1]);
    });
});
