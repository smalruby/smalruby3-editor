/* eslint-env jest */
/**
 * 作品の名前（EPIC #5545 の A1〜A4・A10・A11）。名前は、課題や席ではなく、開いている作品に付く。
 * 見た目の部品・API・画像・作品の読み込みはスタブにし、フック・redux・作品の差しかわり（save-target.js）は本物を使う。
 */
import { act, fireEvent, render } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ProjectTitleInput from '../../../src/components/menu-bar/project-title-input.jsx';
import ClassroomLeaveWatcher from '../../../src/containers/classroom-leave-watcher.jsx';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target.js';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';
import classroomReducer, { requestStudentSubmit, setClassroomSession } from '../../../src/reducers/classroom.js';
import googleDriveFile, { setGoogleDriveFile } from '../../../src/reducers/google-drive-file';
import projectChanged from '../../../src/reducers/project-changed.js';
import projectTitle, { setProjectTitle } from '../../../src/reducers/project-title.js';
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
let mockClassLeft = null;
jest.mock('../../../src/lib/classroom-leave-signal.js', () => ({
    announceClassLeft: () => {},
    listenClassLeft: (listener) => {
        mockClassLeft = listener;
        return () => {};
    },
}));
jest.mock('../../../src/lib/classroom-work-images.js', () => ({
    captureStage: () => Promise.resolve(null),
    captureWorkImages: () => Promise.resolve({}),
}));
jest.mock('../../../src/lib/project-loader-utils.js', () => ({
    loadProjectWithChecks: async (vm) => {
        vm.runtime.emit('PROJECT_LOADED');
    },
}));

const WRITTEN = 'だまされたくない人のためのチャット';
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
const httpError = (status, body = {}) => Object.assign(new Error('x'), { status, body });

let vm;
let store;
let unmount;
let submissions;
let sent;
const gui = () => store.getState().scratchGui;
const settle = (ms = 1000) => act(() => jest.advanceTimersByTimeAsync(ms));
const act1 = async (run) => {
    act(() => {
        run();
    });
    await settle();
};
const withStore = (node) =>
    render(
        <Provider store={store}>
            <IntlProvider locale="en" onError={() => {}}>
                {node}
            </IntlProvider>
        </Provider>,
    );
const open = (props = {}) => {
    unmount = withStore(<ClassroomModal {...props} />).unmount;
};
const close = () => act(() => unmount());
/** メニューの［提出する］から、提出の確認の画面を開く。 */
const openConfirm = async (props) => {
    await act1(() => {
        store.dispatch(requestStudentSubmit('menu_bar'));
        open(props);
    });
    expect(mockProps.phase).toBe('student-submit-confirm');
};
const type = (name) => act(() => mockProps.onChangeWorkName(name));
const leaveField = () => act(() => mockProps.onLeaveWorkName());
const write = (name) => {
    type(name);
    leaveField();
};
/** 上の帯の題名の欄で書く。 */
const writeInBar = (name) => {
    const bar = withStore(<ProjectTitleInput />);
    const input = bar.container.querySelector('input');
    fireEvent.change(input, { target: { value: name } });
    fireEvent.blur(input);
    bar.unmount();
};
const newProject = () => act(() => vm.runtime.emit('PROJECT_LOADED'));
const join = async (seatNumber) => {
    await act1(() => mockProps.onSelectSeat(seatNumber));
    await act1(() => mockProps.onConfirmJoin());
};
const lastSent = () => sent[sent.length - 1];

describe('the name of the work', () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: Date.parse('2026-12-24T05:00:00Z') });
        window.localStorage.clear();
        global.fetch = jest.fn(async () => ({ ok: true, blob: async () => ({}), arrayBuffer: async () => 'sb3' }));
        submissions = { current: null, previous: null };
        sent = [];
        Object.keys(mockApi).forEach((key) => delete mockApi[key]);
        Object.assign(mockApi, {
            verifySession: async () => ({ valid: true, submission: null }),
            listClassAssignments: async () => ({ groupId: 'g1', topics: [], assignments: [] }),
            getAssignment: async () => ({ assignment: { pages: [], starterUrl: 'starter.sb3' }, lesson: null }),
            getContinuableSubmissions: async () => submissions,
            lookupClassroom: async () => ({
                groupId: 'g1',
                studentCount: 40,
                takenSeats: [],
                assignmentName: '第5時',
            }),
            joinClassroom: async (_code, seatNumber) => ({
                ...session,
                seatNumber,
                sessionToken: `tok-${seatNumber}`,
            }),
            switchClassroom: async (_token, _from, to) => ({
                classroomId: to,
                assignmentName: '第6時',
                seatNumber: 3,
                sessionToken: `tok-${to}`,
            }),
            createSubmission: async (_token, classroomId, name, _count, _labels, options) => {
                sent.push({ classroomId, name, written: options.projectNameWritten });
                return { submissionId: 's1', uploadUrl: 'u', submittedAt: new Date().toISOString() };
            },
            completeSubmission: async () => ({ submittedAt: new Date().toISOString() }),
        });
        vm = new EventEmitter();
        vm.runtime = new EventEmitter();
        vm.runtime.targets = [];
        vm.saveProjectSb3 = async () => ({ byteLength: 10 });
        store = createStore(
            combineReducers({
                locales: () => ({ locale: 'en', messagesByLocale: { en, ja } }),
                scratchGui: combineReducers({
                    classroom: classroomReducer,
                    vm: () => vm,
                    projectTitle,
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
        store.dispatch(setClassroomSession(session));
        store.dispatch(setProjectTitle('第5時'));
    });
    afterEach(() => {
        unmount();
        detachSaveTarget(vm);
        jest.useRealTimers();
    });

    describe('A1: 提出の確認の画面', () => {
        test('変えなければ、課題名のまま 1 回の操作で出せる', async () => {
            await openConfirm();
            expect(mockProps.workName).toBe('第5時');
            await act1(() => mockProps.onConfirmSubmit());
            expect(sent).toEqual([{ classroomId: 'l5', name: '第5時', written: false }]);
            expect(mockProps.phase).toBe('student-submit-done');
        });

        test('書いた名前で出し、欄を離れたら上の帯の題名にも入る', async () => {
            await openConfirm();
            type(WRITTEN);
            expect(gui().projectTitle).toBe('第5時');
            leaveField();
            expect(gui().projectTitle).toBe(WRITTEN);
            await act1(() => mockProps.onConfirmSubmit());
            expect(lastSent()).toEqual({ classroomId: 'l5', name: WRITTEN, written: true });
        });

        test('触らずに欄を離れても、上の帯の題名は変えない', async () => {
            store.dispatch(setProjectTitle('chat-v2'));
            await openConfirm();
            leaveField();
            expect(gui().projectTitle).toBe('chat-v2');
        });

        test('空にしているあいだは空のまま見せ、欄を離れたら課題名に戻す', async () => {
            await openConfirm();
            write(WRITTEN);
            type('');
            expect(mockProps.workName).toBe('');
            leaveField();
            expect(mockProps.workName).toBe('第5時');
            expect(gui().projectTitle).toBe('第5時');
        });

        test('［やめる］でも残る', async () => {
            await openConfirm();
            write(WRITTEN);
            await act1(() => mockProps.onCancelSubmit());
            close();
            await openConfirm();
            expect(mockProps.workName).toBe(WRITTEN);
        });

        test('Ruby のエラーで閉じても残る', async () => {
            await openConfirm({ targetCodeToBlocks: async () => ({ result: false }) });
            write(WRITTEN);
            await act1(() => mockProps.onConfirmSubmit());
            expect(gui().classroom.modalVisible).toBe(false);
            expect(sent).toEqual([]);
            close();
            await openConfirm();
            expect(mockProps.workName).toBe(WRITTEN);
        });

        test('通信に失敗しても残り、もう一度出せる', async () => {
            await openConfirm();
            write(WRITTEN);
            const { completeSubmission } = mockApi;
            mockApi.completeSubmission = async () => {
                throw new TypeError('offline');
            };
            await act1(() => mockProps.onConfirmSubmit());
            expect(mockProps.error).toBeTruthy();
            expect(mockProps.workName).toBe(WRITTEN);
            mockApi.completeSubmission = completeSubmission;
            await act1(() => mockProps.onConfirmSubmit());
            expect(lastSent()).toMatchObject({ name: WRITTEN, written: true });
        });

        test('Google ドライブの作品では、ドライブのファイルの名前を変えない', async () => {
            store.dispatch(setGoogleDriveFile('f1', 'chat.sb3', null));
            await openConfirm();
            write(WRITTEN);
            expect(gui().googleDriveFile.fileName).toBe('chat.sb3');
            expect(gui().projectTitle).toBe(WRITTEN);
        });
    });

    describe('A2 A3 A4: 名前は、開いている作品に付く', () => {
        test('上の帯で書いた名前も「書いた」とみなす', async () => {
            writeInBar(WRITTEN);
            await openConfirm();
            expect(mockProps.workName).toBe(WRITTEN);
        });

        test('開いたファイルの名前は「書いていない」とみなす。開いてから書けば、書いた名前になる', async () => {
            newProject();
            store.dispatch(setProjectTitle('chat-v2'));
            await openConfirm();
            expect(mockProps.workName).toBe('第5時');
            close();
            writeInBar(WRITTEN);
            await openConfirm();
            expect(mockProps.workName).toBe(WRITTEN);
        });

        test('書いた名前のファイルに保存しても、「書いた」のまま', async () => {
            writeInBar(WRITTEN);
            store.dispatch(setGoogleDriveFile('f1', `${WRITTEN}.sb3`, null));
            store.dispatch(setProjectTitle(WRITTEN));
            await openConfirm();
            await act1(() => mockProps.onConfirmSubmit());
            expect(lastSent()).toMatchObject({ name: WRITTEN, written: true });
        });

        test('出し直すときも、書いた名前が入っている', async () => {
            await openConfirm();
            write(WRITTEN);
            await act1(() => mockProps.onConfirmSubmit());
            close();
            await openConfirm();
            expect(mockProps.workName).toBe(WRITTEN);
        });

        test('別の作品を新しく作ったら、課題名から始める', async () => {
            await openConfirm();
            write(WRITTEN);
            close();
            newProject();
            await openConfirm();
            expect(mockProps.workName).toBe('第5時');
        });

        // 読み込みに失敗すると、前の作品を読み直して PROJECT_LOADED が出る（作品は差しかわっていない）
        test('別のファイルを開くのに失敗して前の作品に戻ったら、書いた名前を残す', async () => {
            writeInBar(WRITTEN);
            const { loadProjectWithChecks } = jest.requireActual('../../../src/lib/project-loader-utils.js');
            vm.toJSON = () => '{}';
            vm.hasMeshV1Project = async () => false;
            vm.loadProject = jest
                .fn(async () => vm.runtime.emit('PROJECT_LOADED'))
                .mockImplementationOnce(() => Promise.reject(new Error('broken')));
            await act(async () => {
                await expect(loadProjectWithChecks(vm, () => {}, 'broken')).rejects.toBeTruthy();
            });
            expect(vm.loadProject).toHaveBeenCalledTimes(2);
            expect(gui().projectTitle).toBe(WRITTEN);
            await openConfirm();
            expect(mockProps.workName).toBe(WRITTEN);
            // そのあとで別の作品を開いたら、いつもどおり消える
            close();
            newProject();
            await openConfirm();
            expect(mockProps.workName).toBe('第5時');
        });

        const load = async (kind) => {
            await act1(() => {
                open();
            });
            await act1(() => mockProps.onLoadSubmission(kind));
            close();
            await openConfirm();
        };
        const submission = (projectName, projectNameWritten) => ({
            classroomId: 'x',
            submittedAt: '2026-12-23T01:00:00.000Z',
            projectUrl: 'x.sb3',
            projectName,
            projectNameWritten,
        });

        test('前に出した作品を開くと、書いた名前が入る（別の端末で出したものも）', async () => {
            submissions.current = submission(WRITTEN, true);
            await load('current');
            expect(mockProps.workName).toBe(WRITTEN);
            expect(gui().projectTitle).toBe(WRITTEN);
        });

        test('前の時間の作品は、自分で書いた名前だけを引きつぐ', async () => {
            submissions.previous = submission(WRITTEN, true);
            await load('previous');
            expect(mockProps.workName).toBe(WRITTEN);
        });

        test.each([false, null])('前の課題名（印が %s）は引きつがない', async (written) => {
            submissions.previous = submission('第4時', written);
            writeInBar('前の作品の名前');
            await load('previous');
            expect(mockProps.workName).toBe('第5時');
            expect(gui().projectTitle).toBe('第5時');
        });

        test('スターターを開いたら、課題名から始める', async () => {
            writeInBar(WRITTEN);
            await act1(() => {
                open();
            });
            await act1(() => mockProps.onChooseStarter());
            close();
            await openConfirm();
            expect(mockProps.workName).toBe('第5時');
            expect(gui().projectTitle).toBe('第5時');
        });

        test('課題を移っても、開いている作品が同じなら、書いた名前を残す', async () => {
            await openConfirm();
            write(WRITTEN);
            await act1(() => mockProps.onSelectClassAssignment({ classroomId: 'l6', name: '第6時' }));
            expect(gui().classroom.classroomId).toBe('l6');
            expect(gui().projectTitle).toBe(WRITTEN);
            close();
            await openConfirm();
            expect(mockProps.workName).toBe(WRITTEN);
        });

        test('前の課題名を書いた名前と取りちがえない', async () => {
            await openConfirm();
            write('第5時');
            await act1(() => mockProps.onSelectClassAssignment({ classroomId: 'l6', name: '第6時' }));
            expect(gui().projectTitle).toBe('第6時');
            close();
            await openConfirm();
            expect(mockProps.workName).toBe('第6時');
        });
    });

    describe('A10: ふりかえりから出す（確認の画面を通らない）', () => {
        test('確認の画面と同じ名前で出し、その回にすぐ出す', async () => {
            const round = {
                classroomId: 'l5',
                name: '第5時',
                sortDate: '2026-12-24',
                status: 'todo',
                submitWork: true,
                submission: null,
            };
            let reads = 0;
            mockApi.listMyClassSubmissions = async () => {
                if (++reads > 1) throw new TypeError('offline');
                return { topics: [], todayAssignmentId: 'l5', assignments: [round] };
            };
            store.dispatch(setProjectTitle('chat-v2'));
            await act1(() => {
                open();
            });
            await act1(() => mockProps.onOpenClassAssignments());
            await act1(() => mockProps.onOpenReflection());
            await act1(() => mockProps.onReflectionSubmit());
            expect(lastSent()).toEqual({ classroomId: 'l5', name: '第5時', written: false });
            writeInBar(WRITTEN);
            await act1(() => mockProps.onReflectionSubmit());
            expect(lastSent()).toEqual({ classroomId: 'l5', name: WRITTEN, written: true });
            expect(mockProps.reflection.slides[0].submission).toMatchObject({
                projectName: WRITTEN,
                projectNameWritten: true,
            });
        });
    });

    describe('A11: 共用のパソコン', () => {
        const expectStartsFromAssignment = async () => {
            expect(gui().projectTitle).toBe('第5時');
            close();
            await openConfirm();
            expect(mockProps.workName).toBe('第5時');
        };

        test('ブラウザに保存しない', async () => {
            await openConfirm();
            write(WRITTEN);
            await act1(() => mockProps.onConfirmSubmit());
            expect(JSON.stringify({ ...window.localStorage })).not.toContain(WRITTEN);
        });

        test('クラスから出たら、同じ席でも次の生徒には出さない', async () => {
            await openConfirm();
            write(WRITTEN);
            await act1(() => mockProps.onLeaveClassroom());
            expect(gui().classroom.studentWorkName).toBeNull();
            await act1(() => mockProps.onJoinWithCode('ABC123'));
            await join(3);
            await expectStartsFromAssignment();
        });

        test('番号を選びまちがえて選び直したら、課題名から始める', async () => {
            await openConfirm();
            write(WRITTEN);
            await act1(() => mockProps.onWrongSeat());
            await join(4);
            await expectStartsFromAssignment();
        });

        test('ほかのタブでクラスから出たら消す', () => {
            withStore(<ClassroomLeaveWatcher />);
            open();
            writeInBar(WRITTEN);
            act(() => mockClassLeft());
            expect(gui().classroom.studentWorkName).toBeNull();
        });

        test('書いている途中に、ほかのタブでクラスから出ても、上の帯の題名は変えない', async () => {
            withStore(<ClassroomLeaveWatcher />);
            store.dispatch(setProjectTitle('chat-v2'));
            await openConfirm();
            type(WRITTEN);
            await act1(() => mockClassLeft());
            leaveField();
            expect(gui().classroom.studentWorkName).toBeNull();
            expect(gui().projectTitle).toBe('chat-v2');
            expect(mockProps.workName).not.toBe(WRITTEN);
        });

        describe('提出の途中で席を失ったとき', () => {
            beforeEach(async () => {
                await openConfirm();
                write(WRITTEN);
                mockApi.completeSubmission = async () => {
                    throw httpError(401);
                };
                await act1(() => mockProps.onConfirmSubmit());
                expect(mockProps.phase).toBe('student-seat');
            });

            test('同じ席に入り直せば、名前が残る', async () => {
                await join(3);
                expect(gui().projectTitle).toBe(WRITTEN);
                close();
                await openConfirm();
                expect(mockProps.workName).toBe(WRITTEN);
            });

            test('別の席に入れば、課題名から始める', async () => {
                await join(4);
                await expectStartsFromAssignment();
            });

            test('別の作品を開いてから同じ席に入れば、課題名から始める', async () => {
                newProject();
                await join(3);
                await expectStartsFromAssignment();
            });
        });
    });
});
