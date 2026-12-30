/* eslint-env jest */
/**
 * 生徒の「ふりかえり」から、いまの作品を出し、出していない回・もう一度出す回を取り戻す（EPIC #5514）。
 * 見た目の部品・API・画像・作品の読み込みはスタブにし、フック・redux・変更の数え方（save-target.js）は本物を使う。
 * API のスタブは、提出を覚える小さなサーバー。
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
    setSubmissionStatus,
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
jest.mock('../../../src/lib/classroom-work-images.js', () => ({
    captureStage: () => Promise.resolve(null),
    captureWorkImages: () =>
        Promise.resolve({ thumbnailUrl: 'now.png', screenshotUrls: ['cat.png'], screenshotLabels: ['ねこ'] }),
}));
let mockLoadProject = null;
jest.mock('../../../src/lib/project-loader-utils.js', () => ({
    loadProjectWithChecks: (...args) => mockLoadProject(...args),
}));

const T0 = Date.parse('2026-12-24T05:00:00Z');
const session = {
    role: 'student',
    classroomId: 'l5',
    groupId: 'g1',
    className: '2年1組',
    assignmentName: '第5時',
    joinCode: 'ABC123',
    seatNumber: 3,
    memberId: 'seat-03',
    sessionToken: 'tok-l5',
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
const view = () => mockProps.reflection;
const roundOf = (id) => view().slides.find((s) => s.classroomId === id);
const actionOf = (id) => roundOf(id).action?.kind ?? null;

const makeServer = () => {
    const rounds = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6'].map((classroomId, i) => ({
        classroomId,
        name: `第${i + 1}時`,
        topic: null,
        sortDate: `2026-12-${String(19 + i + (i === 5 ? 7 : 0)).padStart(2, '0')}`,
        status: 'todo',
        submitWork: true,
        hasLesson: false,
        archived: false,
        submission: null,
    }));
    const find = (id) => rounds.find((r) => r.classroomId === id);
    let count = 0;
    const s = { rounds, find, posts: [], completeFails: null, listFails: null, switchFails: null, lesson: null };
    s.today = 'l5';
    s.submitted = (id, over = {}, status = 'submitted') =>
        Object.assign(find(id), { status, submission: { submittedAt: '2026-12-23T01:00:00.000Z', ...over } });
    const commit = (id) => {
        const { submission } = find(id);
        const submittedAt = new Date().toISOString();
        s.posts.push(id);
        Object.assign(find(id), {
            status: 'submitted',
            submission: {
                submittedAt,
                thumbnailUrl: 'server.png',
                previousTeacherComment: submission?.teacherComment || null,
            },
        });
        return { submittedAt };
    };
    Object.assign(mockApi, {
        verifySession: async (token) => {
            const { submission, status } = find(token.replace('tok-', ''));
            return { valid: true, submission: submission && { ...submission, status } };
        },
        listClassAssignments: async () => ({
            groupId: 'g1',
            topics: [],
            todayAssignmentId: 'l5',
            assignments: rounds,
        }),
        listMyClassSubmissions: async () => {
            if (s.listFails) throw s.listFails;
            return { topics: [], todayAssignmentId: s.today, assignments: rounds.map((r) => ({ ...r })) };
        },
        getAssignment: async () => ({ assignment: null, lesson: s.lesson }),
        getContinuableSubmissions: async (_token, id) => {
            const { submission } = find(id);
            return {
                current: submission && {
                    classroomId: id,
                    submittedAt: submission.submittedAt,
                    projectUrl: `${id}.sb3`,
                },
                previous: null,
            };
        },
        switchClassroom: jest.fn(async (_token, _from, to) => {
            if (s.switchFails) throw s.switchFails;
            return { classroomId: to, assignmentName: find(to).name, seatNumber: 3, sessionToken: `tok-${to}` };
        }),
        createSubmission: jest.fn(async (_token, id) => {
            count++;
            return { submissionId: `${id}#${count}`, uploadUrl: 'u', submittedAt: new Date().toISOString() };
        }),
        uploadToPresignedUrl: jest.fn(async () => null),
        completeSubmission: async (_token, id) => {
            if (s.completeFails === 'lost') {
                commit(id);
                throw new TypeError('the answer was lost');
            }
            if (s.completeFails) throw s.completeFails;
            return commit(id);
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
/** クラスの画面を閉じて、作業に戻る。 */
const close = () => act(() => unmount());
/** クラスの画面を開き直して、課題の一覧からふりかえりを開く。 */
const openReflection = async () => {
    await act1(() => {
        store.dispatch(openClassroomModal());
        open();
    });
    await act1(() => mockProps.onOpenClassAssignments());
    await act1(() => mockProps.onOpenReflection());
};
/** メニューの［提出する］から提出する。 */
const submitFromMenu = async () => {
    await act1(() => {
        store.dispatch(requestStudentSubmit('menu_bar'));
        open();
    });
    expect(mockProps.phase).toBe('student-submit-confirm');
    await act1(() => mockProps.onConfirmSubmit());
};
const submitHere = () => act1(() => mockProps.onReflectionSubmit());
const work = (id) => act1(() => mockProps.onReflectionWork(roundOf(id)));

describe('submitting and catching up from the reflection', () => {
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

    test('T01 T08 T09: the work is shown in the round of the open assignment, and submitted there', async () => {
        edit();
        await openReflection();
        expect(actionOf('l5')).toBe('submit');
        expect(view().openWorkImages).toMatchObject({ thumbnailUrl: 'now.png' });
        await submitHere();
        expect(server.posts).toEqual(['l5']);
        expect(view()).toMatchObject({ currentId: 'l5' });
        expect(roundOf('l5')).toMatchObject({ kind: 'submitted', action: null });
        expect(roundOf('l5').submission.thumbnailUrl).toBe('server.png');
        expect(classroom().submissionStatus).toBe('submitted');
        expect(mockProps.isSubmitting).toBe(false);
    });

    test('T09: submitted, but the state cannot be read: the round still says submitted', async () => {
        edit();
        await openReflection();
        server.listFails = new TypeError('offline');
        await submitHere();
        expect(roundOf('l5').kind).toBe('submitted');
        expect(view().failed).toBe(true);
    });

    test('O2a X4: the blank project cannot be submitted, also after a submission', async () => {
        await openReflection();
        expect(actionOf('l5')).toBe('notMade');
        close();
        server.submitted('l5');
        await openReflection();
        expect(actionOf('l5')).toBeNull();
    });

    test('O1a O1b: with another assignment open, its round has the work, and today only the way in', async () => {
        store.dispatch(setClassroomSession({ ...session, classroomId: 'l3', sessionToken: 'tok-l3' }));
        server.submitted('l5');
        edit();
        await openReflection();
        expect(view().currentId).toBe('l5');
        expect(actionOf('l5')).toBeNull();
        expect(actionOf('l3')).toBe('submit');
        await submitHere();
        expect(server.posts).toEqual(['l3']);
        expect(roundOf('l5').submission.submittedAt).toBe('2026-12-23T01:00:00.000Z');
    });

    test('O3a H16b: changed after submitting, it can be submitted again', async () => {
        edit();
        await submitFromMenu();
        expect(mockProps.phase).toBe('student-submit-done');
        close();
        await openReflection();
        expect(actionOf('l5')).toBeNull();
        close();
        edit();
        await openReflection();
        expect(actionOf('l5')).toBe('resubmit');
        await submitHere();
        expect(server.posts).toEqual(['l5', 'l5']);
        expect(actionOf('l5')).toBeNull();
    });

    test('H16a: a work started here while another device submitted asks before it replaces that', async () => {
        server.submitted('l5');
        edit();
        await openReflection();
        expect(actionOf('l5')).toBe('replace');
    });

    test('T10: the submission did not arrive: the work stays and can be submitted again', async () => {
        edit();
        await openReflection();
        server.completeFails = new TypeError('offline');
        await submitHere();
        expect(mockProps.error).toBeTruthy();
        expect(actionOf('l5')).toBe('submit');
        expect(server.posts).toEqual([]);
        server.completeFails = null;
        await submitHere();
        expect(server.posts).toEqual(['l5']);
        expect(mockProps.error).toBeNull();
    });

    describe('R18: the teacher changes the assignment of today before the student, who did not move, submits', () => {
        beforeEach(async () => {
            edit();
            await openReflection();
            expect(view().currentId).toBe('l5');
        });

        test('submitted: stays at the round, which says submitted', async () => {
            server.today = 'l4';
            await submitHere();
            expect(server.posts).toEqual(['l5']);
            expect(view().currentId).toBe('l5');
            expect(roundOf('l5')).toMatchObject({ kind: 'submitted', action: null });
        });

        test('did not arrive: stays at the round with the reason, and can be submitted again', async () => {
            server.today = 'l4';
            server.completeFails = new TypeError('offline');
            await submitHere();
            expect(view().currentId).toBe('l5');
            expect(mockProps.error).toBeTruthy();
            expect(actionOf('l5')).toBe('submit');
        });

        test('did not arrive and could not be read: the retry stays at the round', async () => {
            server.today = 'l4';
            server.completeFails = new TypeError('offline');
            server.listFails = new TypeError('offline');
            await submitHere();
            expect(view()).toMatchObject({ failed: true, currentId: 'l5' });
            server.listFails = null;
            await act1(() => mockProps.onRetryReflection());
            expect(view()).toMatchObject({ failed: false, currentId: 'l5' });
            expect(actionOf('l5')).toBe('submit');
        });

        test('archived: stays at the round, which says that it cannot be submitted now', async () => {
            server.find('l5').archived = true;
            server.completeFails = httpError(403);
            await submitHere();
            expect(view().currentId).toBe('l5');
            expect(roundOf('l5')).toMatchObject({ closed: true, action: null });
        });
    });

    test('T13 X5: it arrived but the answer did not: the round says submitted, not changed', async () => {
        edit();
        await openReflection();
        server.completeFails = 'lost';
        await submitHere();
        expect(roundOf('l5')).toMatchObject({ kind: 'submitted', action: null });
        expect(mockProps.error).toBeNull();
        expect(classroom().submissionStatus).toBe('submitted');
        // 出した作品のままなので、移るときも確かめない
        await work('l3');
        expect(mockProps.switchConfirm).toBeNull();
        expect(classroom().classroomId).toBe('l3');
    });

    test('T13 X5 H16b: the same from the menu, and the continuation is not asked about', async () => {
        edit();
        server.completeFails = 'lost';
        await submitFromMenu();
        expect(mockProps.phase).toBe('student-submit-confirm');
        close();
        await settle(60000);
        await openReflection();
        expect(actionOf('l5')).toBeNull();
        close();
        edit();
        await openReflection();
        expect(actionOf('l5')).toBe('resubmit');
    });

    test('T11 T12: submitting again did not arrive: the round stays as it was', async () => {
        server.submitted('l5', { teacherComment: '色を足そう', resubmitRequested: true }, 'returned');
        await openReflection();
        expect(actionOf('l5')).toBe('fix');
        await act1(() => mockProps.onReflectionWork(roundOf('l5')));
        expect(mockLoadProject).toHaveBeenCalledTimes(1);
        close();
        await openReflection();
        expect(actionOf('l5')).toBe('fixHint');
        close();
        edit();
        await openReflection();
        expect(actionOf('l5')).toBe('resubmit');
        server.completeFails = new TypeError('offline');
        await submitHere();
        expect(roundOf('l5')).toMatchObject({ kind: 'again', teacherComment: '色を足そう' });
        expect(actionOf('l5')).toBe('resubmit');
        // T37: 直して出し直すと「もう一度出そう」が消え、前のコメントとして残る
        server.completeFails = null;
        await submitHere();
        expect(roundOf('l5')).toMatchObject({ kind: 'submitted', previousTeacherComment: '色を足そう' });
    });

    test('T23 T27 O6a: catches up a missed round: the way to start at once, then back to that round', async () => {
        await openReflection();
        expect(actionOf('l3')).toBe('start');
        await work('l3');
        expect(classroom().classroomId).toBe('l3');
        expect(mockProps.phase).toBe('student-joined');
        expect(mockProps.classStream).toBeNull();
        expect(mockProps.switchConfirm).toBeNull();
        close();
        edit();
        await submitFromMenu();
        expect(server.posts).toEqual(['l3']);
        expect(mockProps.phase).toBe('student-class-assignments');
        expect(view().currentId).toBe('l3');
        expect(roundOf('l3').kind).toBe('submitted');
        // 1 回だけ。次に出したときは、いつもの画面
        close();
        edit();
        await submitFromMenu();
        expect(mockProps.phase).toBe('student-submit-done');
    });

    test('O6a: only for the move: joining again on the same screen shows the card of today', async () => {
        await openReflection();
        await work('l3');
        expect(mockProps.classStream).toBeNull();
        Object.assign(mockApi, {
            lookupClassroom: async () => ({ groupId: 'g1', seatCount: 40, activeSeats: [] }),
            joinClassroom: async () => ({ ...session, classroomId: 'l3', sessionToken: 'tok-l3' }),
        });
        await act1(() => mockProps.onLeaveClassroom());
        await act1(() => mockProps.onJoinWithCode('ABC123'));
        await act1(() => mockProps.onSelectSeat(3));
        await act1(() => mockProps.onConfirmJoin());
        expect(mockProps.phase).toBe('student-joined');
        expect(mockProps.classStream).not.toBeNull();
        delete mockApi.lookupClassroom;
        delete mockApi.joinClassroom;
    });

    test('O6b: moving from the list keeps the card of today, and does not come back', async () => {
        await act1(() => {
            store.dispatch(openClassroomModal());
            open();
        });
        await act1(() => mockProps.onOpenClassAssignments());
        await act1(() => mockProps.onSelectClassAssignment(server.find('l3')));
        expect(mockProps.classStream.today.isCurrent).toBe(false);
        close();
        edit();
        await submitFromMenu();
        expect(mockProps.phase).toBe('student-submit-done');
    });

    // Two answers tell about the submission there; 'submitted' of the one never hides the return the other tells (#5302).
    test.each([
        ['first', 0, 50],
        ['last', 50, 0],
    ])(
        'R11 T48: the return is shown after moving, when the submission to continue from comes %s',
        async (_o, a, b) => {
            server.submitted('l3', { teacherComment: 'よい' }, 'returned');
            const late =
                (run, ms) =>
                (...args) =>
                    new Promise((resolve) => {
                        setTimeout(() => resolve(run(...args)), ms);
                    });
            mockApi.getContinuableSubmissions = late(mockApi.getContinuableSubmissions, a);
            mockApi.verifySession = late(mockApi.verifySession, b);
            await act1(() => {
                store.dispatch(openClassroomModal());
                open();
            });
            await act1(() => mockProps.onOpenClassAssignments());
            await act1(() => mockProps.onSelectClassAssignment(server.find('l3')));
            expect(classroom().classroomId).toBe('l3');
            expect(classroom().submissionStatus).toBe('returned');
            expect(mockProps.teacherComment).toBe('よい');
        },
    );

    describe('joining with the seat number an assignment already returned (#5593)', () => {
        const joinSeat = async (onJoin = () => {}) => {
            mockApi.lookupClassroom = async () => ({ groupId: 'g1', studentCount: 40, takenSeats: [] });
            mockApi.joinClassroom = async () => {
                onJoin();
                return { ...session, sessionToken: 'tok-l5' };
            };
            mockApi.leaveClassroom = async () => null;
            await act1(() => {
                store.dispatch(openClassroomModal());
                open();
            });
            await act1(() => mockProps.onWrongSeat());
            expect(classroom().sessionToken).toBeNull();
            await act1(() => mockProps.onSelectSeat(3));
            await act1(() => mockProps.onConfirmJoin());
            expect(mockProps.phase).toBe('student-joined');
        };
        afterEach(() => {
            delete mockApi.lookupClassroom;
            delete mockApi.joinClassroom;
            delete mockApi.leaveClassroom;
        });

        test.each([
            ['with a comment', 'よい'],
            ['without a comment', null],
        ])('shows the return %s right after joining', async (_name, teacherComment) => {
            server.submitted('l5', { teacherComment }, 'returned');
            await joinSeat();
            expect(classroom().submissionStatus).toBe('returned');
            expect(mockProps.teacherComment).toBe(teacherComment);
        });

        test('a submission not returned stays submitted', async () => {
            server.submitted('l5');
            await joinSeat();
            expect(classroom().submissionStatus).toBe('submitted');
            expect(mockProps.teacherComment).toBeNull();
        });

        test('joins although the state cannot be read', async () => {
            server.submitted('l5', { teacherComment: 'よい' }, 'returned');
            mockApi.verifySession = async () => {
                throw new TypeError('offline');
            };
            await joinSeat();
            expect(classroom().submissionStatus).toBe('submitted');
        });

        test('a slow answer from before the student submitted does not take the submission back', async () => {
            server.submitted('l5', { teacherComment: 'よい' }, 'returned');
            const { verifySession } = mockApi;
            const slowly = async (token) => {
                const answer = await verifySession(token);
                await new Promise((resolve) => {
                    setTimeout(resolve, 5000);
                });
                return answer;
            };
            await joinSeat(() => {
                mockApi.verifySession = slowly;
            });
            expect(classroom().submissionStatus).toBe('submitted');
            act(() => {
                store.dispatch(setSubmissionStatus('submitted', '2026-12-24T06:00:00.000Z'));
            });
            await settle(6000);
            expect(classroom().submissionStatus).toBe('submitted');
            expect(classroom().lastSubmittedAt).toBe('2026-12-24T06:00:00.000Z');
        });
    });

    test('R11: a return read in the reflection is not undone by a slow answer from before it', async () => {
        server.submitted('l3');
        await act1(() => {
            store.dispatch(openClassroomModal());
            open();
        });
        await act1(() => mockProps.onOpenClassAssignments());
        const { verifySession } = mockApi;
        // What the server knew when it was asked, arriving 5 seconds later.
        mockApi.verifySession = async (token) => {
            const answer = await verifySession(token);
            await new Promise((resolve) => {
                setTimeout(resolve, 5000);
            });
            return answer;
        };
        await act1(() => mockProps.onSelectClassAssignment(server.find('l3')));
        expect(classroom().submissionStatus).toBe('submitted');
        server.submitted('l3', { teacherComment: 'よい' }, 'returned');
        await act1(() => mockProps.onOpenClassAssignments());
        await act1(() => mockProps.onOpenReflection());
        expect(classroom().submissionStatus).toBe('returned');
        await settle(5000);
        expect(classroom().submissionStatus).toBe('returned');
    });

    test('O6c: the submission failed after moving: stays, and comes back once it is submitted', async () => {
        await openReflection();
        await work('l3');
        close();
        edit();
        server.completeFails = httpError(500);
        await submitFromMenu();
        expect(mockProps.phase).toBe('student-submit-confirm');
        expect(mockProps.error).toBeTruthy();
        server.completeFails = null;
        await act1(() => mockProps.onConfirmSubmit());
        expect(view().currentId).toBe('l3');
    });

    test('opening the reflection by oneself is the way back: it is not shown again later', async () => {
        await openReflection();
        await work('l3');
        close();
        await openReflection();
        close();
        edit();
        await submitFromMenu();
        expect(mockProps.phase).toBe('student-submit-done');
    });

    test('T24 O5a: with an unsent work, asks first; the work of before is not offered to the next round', async () => {
        edit();
        await openReflection();
        await work('l3');
        expect(mockProps.switchConfirm).toMatchObject({ to: { classroomId: 'l3' }, cannotSubmit: false });
        act(() => mockProps.onCancelSwitch());
        expect(classroom().classroomId).toBe('l5');
        expect(actionOf('l5')).toBe('submit');
        await work('l3');
        await act1(() => mockProps.onSwitchWithoutSubmit());
        expect(classroom().classroomId).toBe('l3');
        expect(server.posts).toEqual([]);
        close();
        await openReflection();
        expect(actionOf('l3')).toBe('notMade');
    });

    test('R2: moved without submitting and came back with the same work: it can still be submitted there', async () => {
        edit();
        await openReflection();
        await work('l3');
        await act1(() => mockProps.onSwitchWithoutSubmit());
        // 途中でもう 1 つ移っても、だれのために作ったかは変わらない
        for (const next of ['l2', 'l5']) {
            close();
            await openReflection();
            expect(actionOf(classroom().classroomId)).toBe('notMade');
            await work(next);
            if (mockProps.switchConfirm) await act1(() => mockProps.onSwitchWithoutSubmit());
        }
        expect(classroom().classroomId).toBe('l5');
        close();
        await openReflection();
        expect(actionOf('l5')).toBe('submit');
    });

    test('T25: asks when the work was changed after submitting', async () => {
        edit();
        await openReflection();
        await submitHere();
        close();
        edit();
        await openReflection();
        await work('l3');
        expect(mockProps.switchConfirm).toMatchObject({ fromSubmitted: true });
    });

    test('O5b: submit, then move: moves after it arrived', async () => {
        edit();
        await openReflection();
        await work('l3');
        await act1(() => mockProps.onSubmitThenSwitch());
        expect(mockProps.phase).toBe('student-submit-confirm');
        expect(classroom().classroomId).toBe('l5');
        await act1(() => mockProps.onConfirmSubmit());
        expect(server.posts).toEqual(['l5']);
        expect(classroom().classroomId).toBe('l3');
        expect(mockProps.phase).toBe('student-joined');
        expect(mockProps.classStream).toBeNull();
    });

    test('T26: submit, then move, but it did not arrive: does not move', async () => {
        edit();
        await openReflection();
        await work('l3');
        await act1(() => mockProps.onSubmitThenSwitch());
        server.completeFails = new TypeError('offline');
        await act1(() => mockProps.onConfirmSubmit());
        expect(classroom().classroomId).toBe('l5');
        expect(vm.runtime.targets).toHaveLength(2);
        expect(mockLoadProject).not.toHaveBeenCalled();
        // やめると、見ていた回へもどる
        await act1(() => mockProps.onCancelSubmit());
        expect(view().currentId).toBe('l3');
        expect(mockApi.switchClassroom).not.toHaveBeenCalled();
    });

    test.each([
        ['without submitting', () => mockProps.onSwitchWithoutSubmit()],
        ['after submitting', () => mockProps.onSubmitThenSwitch()],
    ])('X3: the move failed %s: stays at the round, and the work stays', async (_name, choose) => {
        edit();
        await openReflection();
        await work('l3');
        server.switchFails = new TypeError('offline');
        await act1(choose);
        if (mockProps.phase === 'student-submit-confirm') await act1(() => mockProps.onConfirmSubmit());
        expect(classroom().classroomId).toBe('l5');
        expect(mockProps.phase).toBe('student-class-assignments');
        expect(mockProps.error).toBeTruthy();
        expect(view()).not.toBeNull();
        expect(mockLoadProject).not.toHaveBeenCalled();
    });

    test('the seat is in use there: the list says that the student waits, and the way in is kept', async () => {
        await openReflection();
        server.switchFails = httpError(409, { seatNumber: 3 });
        mockApi.createSwitchKickRequest = async () => ({ requestId: 'r1' });
        await work('l3');
        expect(view()).toBeNull();
        expect(mockProps.switchKickPending).toMatchObject({ toClassroomId: 'l3', reflection: 'start' });
        delete mockApi.createSwitchKickRequest;
    });

    describe('「もう一度出そう」', () => {
        beforeEach(() => {
            server.submitted('l3', { teacherComment: '色を足そう', resubmitRequested: true }, 'returned');
        });

        test('H1a: opens the submitted work there, and comes back after submitting again', async () => {
            await openReflection();
            expect(actionOf('l3')).toBe('fix');
            await work('l3');
            expect(classroom().classroomId).toBe('l3');
            expect(global.fetch).toHaveBeenCalledWith('l3.sb3');
            expect(mockLoadProject).toHaveBeenCalledTimes(1);
            expect(classroom().modalVisible).toBe(false);
            close();
            edit();
            await submitFromMenu();
            expect(view().currentId).toBe('l3');
            expect(roundOf('l3')).toMatchObject({ kind: 'submitted', previousTeacherComment: '色を足そう' });
        });

        test('H1b: asks first with an unsent work; after submitting it, the work to fix opens', async () => {
            edit();
            await openReflection();
            await work('l3');
            expect(mockProps.switchConfirm).not.toBeNull();
            expect(mockLoadProject).not.toHaveBeenCalled();
            await act1(() => mockProps.onSubmitThenSwitch());
            await act1(() => mockProps.onConfirmSubmit());
            expect(server.posts).toEqual(['l5']);
            expect(global.fetch).toHaveBeenCalledWith('l3.sb3');
            expect(classroom().modalVisible).toBe(false);
        });

        test('the work could not be opened: the way to start, with the reason', async () => {
            await openReflection();
            mockLoadProject.mockRejectedValueOnce(new Error('broken'));
            await work('l3');
            expect(classroom().classroomId).toBe('l3');
            expect(mockProps.phase).toBe('student-joined');
            expect(mockProps.error).toBeTruthy();
            expect(mockProps.classStream).toBeNull();
        });

        test('the assignment is open but its work is not: asks before replacing an unsent work', async () => {
            store.dispatch(setClassroomSession({ ...session, classroomId: 'l3', sessionToken: 'tok-l3' }));
            edit();
            await openReflection();
            expect(actionOf('l3')).toBe('fix');
            await work('l3');
            expect(mockProps.replaceQuestion).toBe('current');
            expect(mockLoadProject).not.toHaveBeenCalled();
            await act1(() => mockProps.onCancelReplace());
            expect(mockProps.replaceQuestion).toBeNull();
            expect(classroom().reflectionReturnId).toBeNull();
            await work('l3');
            await act1(() => mockProps.onConfirmReplace());
            expect(mockLoadProject).toHaveBeenCalledTimes(1);
            expect(mockApi.switchClassroom).not.toHaveBeenCalled();
            close();
            edit();
            await submitFromMenu();
            expect(view().currentId).toBe('l3');
        });
    });

    describe('a lesson', () => {
        beforeEach(() => {
            server.find('l5').hasLesson = true;
            server.lesson = { courseId: 'c', challengeIds: ['gone'], submitWork: true };
        });

        test('H8: does not offer to submit before moving while the lesson cannot be submitted', async () => {
            server.lesson = { ...server.lesson, submitWork: false };
            server.find('l5').submitWork = false;
            edit();
            await openReflection();
            await work('l3');
            expect(mockProps.switchConfirm).toMatchObject({ cannotSubmit: true });
            await act1(() => mockProps.onSubmitThenSwitch());
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.switchConfirm).not.toBeNull();
        });

        test('H8: offers it when it can be submitted', async () => {
            edit();
            await openReflection();
            expect(actionOf('l5')).toBe('submit');
            await work('l3');
            expect(mockProps.switchConfirm).toMatchObject({ cannotSubmit: false });
        });
    });

    test('an archived assignment is not offered to be submitted before moving', async () => {
        server.find('l5').archived = true;
        edit();
        await openReflection();
        expect(roundOf('l5')).toMatchObject({ closed: true, action: null });
        await work('l3');
        expect(mockProps.switchConfirm).toMatchObject({ cannotSubmit: true });
    });

    test('T28: only looking changes nothing', async () => {
        edit();
        await openReflection();
        await act1(() => mockProps.onSelectReflection('l1'));
        await act1(() => mockProps.onCloseReflection());
        expect(classroom().classroomId).toBe('l5');
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(server.posts).toEqual([]);
    });

    test('R10: the work left by the student before is not offered to the next one', async () => {
        edit();
        await openReflection();
        await act1(() => mockProps.onLeaveClassroom());
        close();
        store.dispatch(setClassroomSession({ ...session, seatNumber: 4 }));
        await openReflection();
        expect(actionOf('l5')).toBe('notMade');
        expect(view().openWorkImages).toBeNull();
    });
});
