/* eslint-env jest */
/**
 * メニューの［提出する］と［前回の作品を出す］で、前の時間の提出が気づかないまま置きかわらない（#6019）。
 * 見た目の部品・API・作品の読み込みはスタブにし、フック・redux・変更の数え方（save-target.js）は本物を使う。
 * API のスタブは、提出を覚える小さなサーバー。今日の課題は l5、開いているのは先週の l4。
 */
import { act, render } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target.js';
import classroomReducer, {
    openClassroomModal,
    requestStudentSubmit,
    setClassroomSession,
} from '../../../src/reducers/classroom.js';
import googleDriveFile from '../../../src/reducers/google-drive-file';
import projectChanged, { setProjectChanged } from '../../../src/reducers/project-changed.js';
import saveTarget from '../../../src/reducers/save-target';

const mockApi = {};
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: new Proxy(
        {},
        {
            get:
                (_t, name) =>
                (...args) =>
                    mockApi[name] ? mockApi[name](...args) : Promise.resolve({}),
        },
    ),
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
let mockLoadProject = null;
jest.mock('../../../src/lib/project-loader-utils.js', () => ({
    loadProjectWithChecks: (...args) => mockLoadProject(...args),
}));

const T0 = Date.parse('2026-12-24T05:00:00Z');
const session = {
    role: 'student',
    classroomId: 'l4',
    groupId: 'g1',
    className: '2年1組',
    assignmentName: '第4時',
    joinCode: 'ABC123',
    seatNumber: 3,
    memberId: 'seat-03',
    sessionToken: 'tok-l4',
};
const CAT = '7499cf6ec438d0c7af6f896bc6adc294';
const target = (id, blocks) => ({
    id,
    isOriginal: true,
    blocks: { _blocks: blocks },
    sprite: { name: id, costumes: [{ assetId: CAT }] },
});
const blank = () => [target('stage', {}), target('cat', {})];
const made = () => [target('stage', {}), target('cat', { b: {} })];
const httpError = (status, body = {}) => Object.assign(new Error('x'), { status, body });

let vm;
let store;
let server;
let unmount;
const classroom = () => store.getState().scratchGui.classroom;
const settle = (ms = 1000) => act(() => jest.advanceTimersByTimeAsync(ms));
const act1 = async (run) => {
    act(() => {
        run();
    });
    await settle();
};
const edit = () =>
    act(() => {
        window.dispatchEvent(new Event('pointerdown'));
        vm.runtime.targets = made();
        vm.emit('PROJECT_CHANGED');
    });

const DAY = { l3: '2026-12-10', l4: '2026-12-17', l5: '2026-12-24', l6: '2026-12-31' };
const makeServer = () => {
    const rounds = Object.entries(DAY).map(([classroomId, sortDate]) => ({
        classroomId,
        name: `第${classroomId[1]}時`,
        topic: null,
        sortDate,
        status: 'todo',
        submitWork: true,
        hasLesson: false,
        submission: null,
    }));
    const find = (id) => rounds.find((r) => r.classroomId === id);
    const s = { find, posts: [], today: 'l5', switchFails: null, listFails: false, kick: null, previous: null };
    s.submitted = (id, over = {}, status = 'submitted') =>
        Object.assign(find(id), {
            status,
            submission: { submittedAt: '2026-12-17T01:00:00.000Z', thumbnailUrl: `${id}.png`, ...over },
        });
    Object.assign(mockApi, {
        verifySession: async (token) => {
            const { submission, status } = find(token.replace('tok-', ''));
            return { valid: true, submission: submission && { ...submission, status } };
        },
        // 課題の一覧の応答には、作品を出す課題か（submitWork）が無い
        listClassAssignments: async () => ({
            groupId: 'g1',
            topics: [],
            todayAssignmentId: s.today,
            assignments: rounds.map(({ submitWork: _w, submission: _s, ...r }) => r),
        }),
        listMyClassSubmissions: jest.fn(async () => {
            if (s.listFails) throw new TypeError('offline');
            return { topics: [], todayAssignmentId: s.today, assignments: rounds.map((r) => ({ ...r })) };
        }),
        getAssignment: async () => ({ assignment: null, lesson: null }),
        getContinuableSubmissions: async (_token, id) => {
            const of = (from) => {
                const { submission } = (from && find(from)) || {};
                // この応答には、絵（thumbnailUrl）が無い
                return submission
                    ? { classroomId: from, projectUrl: `${from}.sb3`, submittedAt: submission.submittedAt }
                    : null;
            };
            return { current: of(id), previous: of(s.previous) };
        },
        switchClassroom: jest.fn(async (_token, _from, to) => {
            if (s.switchFails) throw s.switchFails;
            return { classroomId: to, assignmentName: find(to).name, seatNumber: 3, sessionToken: `tok-${to}` };
        }),
        createSwitchKickRequest: jest.fn(async () => ({ requestId: 'k1' })),
        cancelSwitchKickRequest: async () => null,
        getSwitchKickRequest: async () => s.kick || { seatFree: false, requestActive: true },
        createSubmission: async (_token, id) => ({
            submissionId: id,
            uploadUrl: 'u',
            submittedAt: new Date().toISOString(),
        }),
        uploadToPresignedUrl: async () => null,
        completeSubmission: async (_token, id) => {
            const submittedAt = new Date().toISOString();
            s.posts.push(id);
            s.submitted(id, { submittedAt });
            return { submittedAt };
        },
    });
    return s;
};

const open = () => {
    const rendered = render(
        <Provider store={store}>
            <IntlProvider locale="en" onError={() => {}}>
                <ClassroomModal />
            </IntlProvider>
        </Provider>,
    );
    unmount = rendered.unmount;
};
const close = () => act(() => unmount());
/** メニューの［提出する］を押す。 */
const pressSubmit = async () => {
    await act1(() => {
        store.dispatch(requestStudentSubmit('menu_bar'));
        open();
    });
    expect(mockProps.phase).toBe('student-submit-confirm');
};
/** クラスの画面を開く。 */
const openClass = () =>
    act1(() => {
        store.dispatch(openClassroomModal());
        open();
    });

describe('submitting from the menu does not replace last week without the student knowing', () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: T0 });
        window.localStorage.clear();
        global.fetch = jest.fn(async () => ({ ok: true, blob: async () => ({}), arrayBuffer: async () => 'sb3' }));
        server = makeServer();
        vm = new EventEmitter();
        vm.runtime = new EventEmitter();
        vm.runtime.targets = blank();
        vm.saveProjectSb3 = async () => ({ byteLength: 10 });
        store = createStore(
            combineReducers({
                scratchGui: combineReducers({
                    classroom: classroomReducer,
                    vm: () => vm,
                    projectTitle: () => '',
                    projectChanged,
                    saveTarget,
                    googleDriveFile,
                    lessonMode: () => ({ progress: { challenges: {} } }),
                    rubyCode: () => ({ code: '', modified: false }),
                    alerts: () => ({}),
                }),
            }),
        );
        attachSaveTarget(vm, store);
        vm.on('PROJECT_CHANGED', () => store.dispatch(setProjectChanged()));
        mockLoadProject = jest.fn(async () => {
            vm.runtime.targets = made();
            vm.runtime.emit('PROJECT_LOADED');
        });
        store.dispatch(setClassroomSession(session));
    });
    afterEach(() => {
        unmount();
        detachSaveTarget(vm);
        jest.useRealTimers();
    });

    test('A1 D3: the work of today goes to today, and last week stays', async () => {
        server.submitted('l4');
        edit();
        await pressSubmit();
        expect(mockProps).toMatchObject({ submitView: 'today', submitToday: { classroomId: 'l5', name: '第5時' } });
        await act1(() => mockProps.onSubmitToToday());
        expect(mockProps.switchConfirm).toBeNull();
        expect(classroom().classroomId).toBe('l5');
        expect(mockProps).toMatchObject({ phase: 'student-submit-confirm', submitView: 'submit', submitBusy: false });
        expect(server.posts).toEqual([]);
        await act1(() => mockProps.onConfirmSubmit());
        expect(server.posts).toEqual(['l5']);
        expect(server.find('l4').submission.submittedAt).toBe('2026-12-17T01:00:00.000Z');
        expect(mockProps).toMatchObject({ phase: 'student-submit-done', backToToday: null });
    });

    test('A1: today was submitted too: what it replaces is shown after moving', async () => {
        server.submitted('l4');
        server.submitted('l5', { teacherComment: 'よい' }, 'returned');
        edit();
        await pressSubmit();
        await act1(() => mockProps.onSubmitToToday());
        expect(mockProps).toMatchObject({
            submitView: 'replace',
            submitPreviousThumbnailUrl: 'l5.png',
            teacherComment: 'よい',
        });
    });

    test('A1: submitting to last week after all', async () => {
        server.submitted('l4');
        edit();
        await pressSubmit();
        expect(mockProps.submitPreviousThumbnailUrl).toBe('l4.png');
        await act1(() => mockProps.onConfirmSubmit());
        expect(server.posts).toEqual(['l4']);
        expect(mockProps.phase).toBe('student-submit-done');
    });

    test('A1: the move failed: stays, says why, and can be tried again', async () => {
        server.submitted('l4');
        edit();
        await pressSubmit();
        server.switchFails = httpError(500);
        await act1(() => mockProps.onSubmitToToday());
        expect(mockProps).toMatchObject({ phase: 'student-submit-confirm', submitView: 'today', submitBusy: false });
        expect(mockProps.error).toBeTruthy();
        server.switchFails = null;
        await act1(() => mockProps.onSubmitToToday());
        expect(mockProps).toMatchObject({ submitView: 'submit', error: null });
    });

    test('D3: the seat of today is in use: waits as usual, then goes on to submit without asking to move', async () => {
        server.submitted('l4');
        edit();
        await pressSubmit();
        server.switchFails = httpError(409, { seatNumber: 3 });
        await act1(() => mockProps.onSubmitToToday());
        expect(mockProps).toMatchObject({
            phase: 'student-class-assignments',
            switchKickPending: { toClassroomId: 'l5' },
        });
        // 画面を閉じて、開き直しても続きから
        close();
        await openClass();
        server.switchFails = null;
        server.kick = { seatFree: true, requestActive: false };
        await settle(10000);
        expect(mockProps.switchConfirm).toBeNull();
        expect(classroom().classroomId).toBe('l5');
        expect(mockProps).toMatchObject({ phase: 'student-submit-confirm', submitView: 'submit' });
    });

    test('D3: already waiting for the same seat from the list: still goes on to submit', async () => {
        server.submitted('l4');
        edit();
        server.switchFails = httpError(409, { seatNumber: 3 });
        await openClass();
        await act1(() => mockProps.onSelectClassAssignment({ classroomId: 'l5', name: '第5時' }));
        await act1(() => mockProps.onSwitchWithoutSubmit());
        expect(mockProps.switchKickPending).toMatchObject({ toClassroomId: 'l5' });
        close();
        await pressSubmit();
        await act1(() => mockProps.onSubmitToToday());
        expect(mockApi.createSwitchKickRequest).toHaveBeenCalledTimes(1);
        close();
        await openClass();
        server.switchFails = null;
        server.kick = { seatFree: true, requestActive: false };
        await settle(10000);
        expect(mockProps.switchConfirm).toBeNull();
        expect(mockProps).toMatchObject({ phase: 'student-submit-confirm', submitView: 'submit' });
    });

    test('D3: the seat is free but the move fails: says why on the list', async () => {
        server.submitted('l4');
        edit();
        await pressSubmit();
        server.switchFails = httpError(409, { seatNumber: 3 });
        await act1(() => mockProps.onSubmitToToday());
        close();
        await openClass();
        expect(mockProps.phase).toBe('student-status');
        server.switchFails = httpError(500);
        server.kick = { seatFree: true, requestActive: false };
        await settle(10000);
        expect(mockProps.phase).toBe('student-class-assignments');
        expect(mockProps.error).toBeTruthy();
    });

    test('D3: the seat becomes free while the work is sent to last week: moves after it is sent', async () => {
        server.submitted('l4');
        edit();
        await pressSubmit();
        server.switchFails = httpError(409, { seatNumber: 3 });
        await act1(() => mockProps.onSubmitToToday());
        close();
        await pressSubmit();
        server.switchFails = null;
        server.kick = { seatFree: true, requestActive: false };
        const { completeSubmission } = mockApi;
        let complete;
        mockApi.completeSubmission = (...args) =>
            new Promise((resolve) => (complete = () => resolve(completeSubmission(...args))));
        await act1(() => mockProps.onConfirmSubmit());
        await settle(10000);
        expect(mockProps.isSubmitting).toBe(true);
        expect(classroom().classroomId).toBe('l4');
        await act1(() => complete());
        expect(server.posts).toEqual(['l4']);
        expect(classroom()).toMatchObject({ classroomId: 'l5', submissionStatus: null });
        expect(mockProps).toMatchObject({ phase: 'student-submit-confirm', submitView: 'submit' });
    });

    test('A1: today has fewer seats: the list says so', async () => {
        server.submitted('l4');
        edit();
        await pressSubmit();
        server.switchFails = httpError(400);
        await act1(() => mockProps.onSubmitToToday());
        expect(mockProps.phase).toBe('student-class-assignments');
        expect(mockProps.classAssignmentsNotice).toBeTruthy();
    });

    test('A1: also from 「前回の作品を出す」', async () => {
        server.submitted('l4');
        edit();
        await openClass();
        await act1(() => mockProps.onSubmitPrevious({ isCurrent: true, assignment: server.find('l4') }));
        expect(mockProps.submitView).toBe('today');
        await act1(() => mockProps.onSubmitToToday());
        expect(mockProps.submitView).toBe('submit');
        await act1(() => mockProps.onConfirmSubmit());
        expect(mockProps).toMatchObject({ phase: 'student-submit-done', backToToday: null });
    });

    test.each([
        ['today is this assignment', (s) => Object.assign(s, { today: 'l4' })],
        ['today takes no work (only a lesson)', (s) => Object.assign(s.find('l5'), { submitWork: false })],
        ['the lesson of today has to be cleared first', (s) => Object.assign(s.find('l5'), { hasLesson: true })],
        ['the lesson open now comes after today', (s) => Object.assign(s, { today: 'l3' })],
        ['today cannot be read', (s) => Object.assign(s, { listFails: true }), null],
    ])('A2: asks before replacing when %s', async (_name, arrange, image = 'l4.png') => {
        server.submitted('l4');
        arrange(server);
        edit();
        await pressSubmit();
        expect(mockProps).toMatchObject({ submitView: 'replace', submitPreviousThumbnailUrl: image });
        expect(mockApi.listMyClassSubmissions).toHaveBeenCalledTimes(1);
    });

    test('A2: the image of the work submitted before comes later, and the screen does not wait for it', async () => {
        server.submitted('l4');
        server.today = 'l4';
        let answer;
        mockApi.listMyClassSubmissions.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
        edit();
        await pressSubmit();
        expect(mockProps.submitView).toBe('replace');
        expect(mockProps.submitPreviousThumbnailUrl).toBeUndefined();
        await act1(() => answer({ assignments: [server.find('l4')] }));
        expect(mockProps.submitPreviousThumbnailUrl).toBe('l4.png');
    });

    test('A3: the blank project is not submitted; the one before opens', async () => {
        server.submitted('l4');
        await openClass();
        await act1(() => mockProps.onSubmitPrevious({ isCurrent: true, assignment: server.find('l4') }));
        expect(mockProps).toMatchObject({ submitView: 'empty', submitOpenKind: 'current' });
        await act1(() => mockProps.onOpenSubmitted('current'));
        expect(global.fetch).toHaveBeenCalledWith('l4.sb3');
        expect(mockLoadProject).toHaveBeenCalledTimes(1);
        expect(server.posts).toEqual([]);
    });

    test('A3: the screen does not change while the one before is opened', async () => {
        server.submitted('l4');
        await pressSubmit();
        let loaded;
        mockLoadProject = () => new Promise((resolve) => (loaded = resolve));
        await act1(() => mockProps.onOpenSubmitted('current'));
        await act1(() => {
            vm.runtime.targets = made();
            vm.runtime.emit('PROJECT_LOADED');
            store.dispatch(setProjectChanged());
        });
        expect(mockProps).toMatchObject({ submitView: 'empty', submitBusy: true });
        await act1(() => loaded());
        expect(mockProps.submitView).toBe('resubmit');
    });

    test('A3: nothing submitted here, but the time before: that one opens', async () => {
        server.submitted('l3');
        server.previous = 'l3';
        await pressSubmit();
        expect(mockProps).toMatchObject({ submitView: 'empty', submitOpenKind: 'previous' });
    });

    test('A3 D2: nothing submitted before: 「つくる」 closes the window', async () => {
        await pressSubmit();
        expect(mockProps).toMatchObject({ submitView: 'empty', submitOpenKind: null });
        act(() => store.dispatch(openClassroomModal()));
        act(() => mockProps.onMakeWork());
        expect(classroom().modalVisible).toBe(false);
    });

    test('A4: the first submission and fixing what was submitted are as before, and ask the server nothing more', async () => {
        edit();
        await pressSubmit();
        expect(mockProps.submitView).toBe('submit');
        await act1(() => mockProps.onConfirmSubmit());
        expect(server.posts).toEqual(['l4']);
        close();
        edit();
        await pressSubmit();
        expect(mockProps.submitView).toBe('resubmit');
        await act1(() => mockProps.onConfirmSubmit());
        expect(server.posts).toEqual(['l4', 'l4']);
        expect(mockApi.listMyClassSubmissions).not.toHaveBeenCalled();
    });

    test('A4: the submitted work opened again and fixed', async () => {
        server.submitted('l4');
        await openClass();
        await act1(() => mockProps.onLoadSubmission('current'));
        close();
        edit();
        await pressSubmit();
        expect(mockProps.submitView).toBe('resubmit');
    });

    test('the screen does not change while the work is sent', async () => {
        edit();
        await pressSubmit();
        const views = new Set();
        const { createSubmission, completeSubmission } = mockApi;
        const noting =
            (run) =>
            async (...args) => {
                views.add(mockProps.submitView);
                const answer = await run(...args);
                setTimeout(() => views.add(mockProps.submitView), 0);
                return answer;
            };
        Object.assign(mockApi, {
            createSubmission: noting(createSubmission),
            completeSubmission: noting(completeSubmission),
        });
        await act1(() => mockProps.onConfirmSubmit());
        expect([...views]).toEqual(['submit']);
    });
});
