/* eslint-env jest */
/**
 * 参加直後に「どこから始めるか」を選べるようにする (#1201)。
 *
 * - 参加しただけでは何も読み込まない。生徒が選んだときだけ読み込む
 *   (自動で開いたうえで同じ選択肢を出すと、迷ううえに押すと 2 重に読み込む)。
 * - 選択肢はスターター / 前回 / この課題 / いまの作品のまま。
 * - 未保存の変更があれば上書き前に確認する。
 */
import { act, renderHook } from '@testing-library/react';
import useStudentAssignment from '../../../src/containers/use-student-assignment.js';
import { setProjectUnchanged } from '../../../src/reducers/project-changed.js';

const mockGetAssignment = jest.fn();
const mockGetContinuable = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getAssignment: (...args) => mockGetAssignment(...args),
        getContinuableSubmissions: (...args) => mockGetContinuable(...args),
    },
}));

const mockLoadProject = jest.fn();
jest.mock('../../../src/lib/project-loader-utils.js', () => ({
    loadProjectWithChecks: (...args) => mockLoadProject(...args),
}));

let mockProjectChanged = false;
let mockLessonMode = null;
const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
    useSelector: (fn) => fn({ scratchGui: { projectChanged: mockProjectChanged, lessonMode: mockLessonMode } }),
    useDispatch: () => mockDispatch,
}));

const mockAskStuduinoLoad = jest.fn();
jest.mock('../../../src/lib/studuino-load-guard', () => ({
    ...jest.requireActual('../../../src/lib/studuino-load-guard'),
    askStuduinoLoad: (...args) => mockAskStuduinoLoad(...args),
}));

const ASSIGNMENT = { pages: [{ text: 'p1' }], starterUrl: 'https://signed.example/starter.sb3' };
const PREVIOUS = {
    classroomId: 'c-prev',
    assignmentName: '第1回',
    projectName: '先週',
    submittedAt: '2026-10-01T10:00:00.000Z',
    projectUrl: 'https://signed.example/prev.sb3',
};

const setup = (vm = {}, initialProps = {}) => {
    const deps = {
        classroomState: { sessionToken: 'st', classroomId: 'c-now' },
        vm,
        intl: { formatMessage: (m) => m.defaultMessage },
        clearError: jest.fn(),
        showError: jest.fn(),
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        onStarted: jest.fn(),
    };
    const hook = renderHook((props) => useStudentAssignment({ ...deps, ...props }), { initialProps });
    return { deps, hook };
};

// 作品を読み込んだあとの「変更なし」は、次のタスク（setTimeout）で dispatch される（classroom-unsent-changes.js）。
// 待たずに終わるテストのぶんを流しきる。残すと、次のテストの「dispatch が呼ばれない」の確かめに混ざって、ときどき落ちる。
afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
});

describe('useStudentAssignment — 続きから始める (#1201)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockGetContinuable.mockReset();
        mockLoadProject.mockReset();
        mockProjectChanged = false;
        global.fetch = jest.fn(async (url) => ({ ok: true, arrayBuffer: async () => `data:${url}` }));
    });

    test('続きに使える提出物が無くても、スターターは自動で開かず選択肢に出す', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: null });
        const { hook } = setup();
        let next;
        await act(async () => {
            next = await hook.result.current.handleJoined('st', 'c-now', true);
        });
        expect(next).toBe('student-assignment');
        expect(global.fetch).not.toHaveBeenCalled();
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(hook.result.current.continueOptions).toBeNull();
        expect(hook.result.current.loadedChoice).toBeNull();
        expect(hook.result.current.startMethod).toEqual({ main: 'starter', others: ['keep'] });
    });

    test('スターターも提出物も無ければ、選択肢は無い (「はじめる」だけ)', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p1' }], starterUrl: null } });
        mockGetContinuable.mockResolvedValue({ current: null, previous: null });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        expect(hook.result.current.startMethod).toEqual({ main: 'keep', others: [] });
        expect(hook.result.current.continueOptions).toBeNull();
    });

    test('前回の提出物があれば、勝手に開かず選択肢を出す', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        const { hook } = setup();
        let next;
        await act(async () => {
            next = await hook.result.current.handleJoined('st', 'c-now', true);
        });
        expect(next).toBe('student-assignment');
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(hook.result.current.continueOptions).toEqual({ current: null, previous: PREVIOUS });
        expect(hook.result.current.loadedChoice).toBeNull();
    });

    test('課題の中身が無くても、前回の提出物の選択肢は出す', async () => {
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        // レッスンの課題かどうかは課題の取得でしかわからないので、中身が無くても取得する (#1599)
        mockGetAssignment.mockResolvedValue({ assignment: null, lesson: null });
        const { hook } = setup();
        let next;
        await act(async () => {
            next = await hook.result.current.handleJoined('st', 'c-now', false);
        });
        expect(next).toBeNull();
        expect(mockGetAssignment).toHaveBeenCalledWith('st', 'c-now');
        expect(hook.result.current.startMethod.main).toBe('previous');
        expect(hook.result.current.hasAssignment).toBe(false);
        expect(hook.result.current.continueOptions.previous).toEqual(PREVIOUS);
    });

    test('スターターの無いレッスンの課題は、どこから始めるかを出さずにレッスンで始める (#1599)', async () => {
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        mockGetAssignment.mockResolvedValue({
            assignment: null,
            lesson: { courseId: 'kyou-kara-programmer', challengeIds: ['blocks-l1-key-sound'] },
        });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', false);
        });
        expect(hook.result.current.startMethod).toEqual({ main: 'lesson', others: [] });
    });

    test('スターターのあるレッスンの課題は「はじめる」のまま、ほかの始め方にスターターなどを入れる (#1793)', async () => {
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        mockGetAssignment.mockResolvedValue({
            assignment: ASSIGNMENT,
            lesson: { courseId: 'kyou-kara-programmer', challengeIds: ['blocks-l1-key-sound'] },
        });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        expect(hook.result.current.startMethod).toEqual({
            main: 'lesson',
            others: ['previous', 'starter'],
        });
    });

    test('提出物の取得に失敗しても参加は止めず、スターターを選択肢に出す', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        mockGetContinuable.mockRejectedValue(new Error('network'));
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(hook.result.current.continueOptions).toBeNull();
        expect(hook.result.current.startMethod.main).toBe('starter');
    });

    test('「前回の提出物から続ける」は URL を取り直してから読み込む', async () => {
        mockGetContinuable.mockResolvedValue({
            current: null,
            previous: { ...PREVIOUS, projectUrl: 'https://signed.example/fresh.sb3' },
        });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(mockGetContinuable).toHaveBeenCalledWith('st', 'c-now');
        expect(global.fetch).toHaveBeenCalledWith('https://signed.example/fresh.sb3');
        expect(mockLoadProject).toHaveBeenCalledWith({}, expect.anything(), 'data:https://signed.example/fresh.sb3');
        expect(hook.result.current.loadedChoice).toBe('previous');
    });

    test('選んだ提出物を読み込めたら、そのまま始める (モーダルを閉じる)', async () => {
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        const { hook, deps } = setup();
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(deps.onStarted).toHaveBeenCalledTimes(1);
    });

    describe('読み込んだだけの作品は「変更なし」にする (#5301)', () => {
        const nextTask = () => new Promise((resolve) => setTimeout(resolve));
        beforeEach(() => {
            mockDispatch.mockClear();
            mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
            mockGetContinuable.mockResolvedValue({ current: PREVIOUS, previous: PREVIOUS });
        });

        test.each([
            ['スターター', (hook) => hook.handleChooseStarter()],
            ['前回の作品', (hook) => hook.handleLoadSubmission('previous')],
            ['この課題で出した作品', (hook) => hook.handleLoadSubmission('current')],
        ])('%s', async (_name, start) => {
            const { hook } = setup();
            await act(async () => {
                await start(hook.result.current);
                await nextTask();
            });
            expect(mockDispatch).toHaveBeenCalledWith(setProjectUnchanged());
        });

        test('読み込めなかったときは変えない', async () => {
            mockLoadProject.mockRejectedValue(new Error('broken'));
            const { hook } = setup();
            await act(async () => {
                await hook.result.current.handleChooseStarter();
                await nextTask();
            });
            expect(mockDispatch).not.toHaveBeenCalledWith(setProjectUnchanged());
        });
    });

    describe('未保存の変更があるときの確認 (#4659)', () => {
        beforeEach(() => {
            mockProjectChanged = true;
            mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
            mockGetContinuable.mockResolvedValue({ current: PREVIOUS, previous: PREVIOUS });
        });

        const press = async (hook, kind) => {
            await act(async () => {
                if (kind === 'starter') await hook.result.current.handleChooseStarter();
                else await hook.result.current.handleLoadSubmission(kind);
            });
        };

        test.each(['starter', 'previous', 'current'])(
            '%s: 押しただけでは読み込まず、開くものを名指しして聞く',
            async (kind) => {
                const windowConfirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
                const { hook, deps } = setup();
                await press(hook, kind);
                expect(hook.result.current.replaceQuestion).toBe(kind);
                expect(windowConfirm).not.toHaveBeenCalled();
                windowConfirm.mockRestore();
                expect(global.fetch).not.toHaveBeenCalled();
                expect(mockLoadProject).not.toHaveBeenCalled();
                // 待つあいだ、画面を「読み込み中」のままにしない
                expect(deps.setIsLoading).not.toHaveBeenCalledWith(true);
            },
        );

        test.each(['starter', 'previous', 'current'])('%s: 決めたら 1 回だけ読み込んで始める', async (kind) => {
            const { hook, deps } = setup();
            await press(hook, kind);
            await act(async () => {
                await hook.result.current.handleConfirmReplace();
            });
            expect(hook.result.current.replaceQuestion).toBeNull();
            expect(mockLoadProject).toHaveBeenCalledTimes(1);
            expect(hook.result.current.loadedChoice).toBe(kind);
            expect(deps.onStarted).toHaveBeenCalledTimes(1);
        });

        test('やめたら読み込まず、始めない', async () => {
            const { hook, deps } = setup();
            await press(hook, 'current');
            act(() => hook.result.current.handleCancelReplace());
            expect(hook.result.current.replaceQuestion).toBeNull();
            expect(mockLoadProject).not.toHaveBeenCalled();
            expect(hook.result.current.loadedChoice).toBeNull();
            expect(deps.onStarted).not.toHaveBeenCalled();
        });

        test('聞いているあいだに課題のページをめくったら、問いを取り下げる', async () => {
            const pages = [{ text: 'a' }, { text: 'b' }];
            mockGetAssignment.mockResolvedValue({ assignment: { ...ASSIGNMENT, pages } });
            const { hook } = setup({}, { phase: 'student-assignment' });
            await act(async () => {
                await hook.result.current.handleJoined('st', 'c-now', true);
            });
            act(() => hook.result.current.handleAssignmentNextPage());
            await press(hook, 'starter');
            expect(hook.result.current.replaceQuestion).toBe('starter');
            act(() => hook.result.current.handleAssignmentPrevPage());
            expect(hook.result.current.replaceQuestion).toBeNull();
            expect(mockLoadProject).not.toHaveBeenCalled();
        });

        test.each([
            ['画面が移った', { phase: 'student-join' }],
            ['別の課題に移った', { classroomState: { sessionToken: 'st', classroomId: 'c-other' } }],
            ['セッションが切れた', { classroomState: { sessionToken: null, classroomId: null } }],
        ])('聞いているあいだに%sら、問いを取り下げる', async (_label, change) => {
            const { hook } = setup({}, { phase: 'student-status' });
            await press(hook, 'previous');
            expect(hook.result.current.replaceQuestion).toBe('previous');
            hook.rerender({ phase: 'student-status', ...change });
            expect(hook.result.current.replaceQuestion).toBeNull();
            await act(async () => {
                await hook.result.current.handleConfirmReplace();
            });
            expect(mockLoadProject).not.toHaveBeenCalled();
        });
    });

    test('取り直したら無くなっていた (期限切れ) ときはエラーを出す', async () => {
        mockGetContinuable.mockResolvedValue({ current: null, previous: null });
        const { hook, deps } = setup();
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(deps.showError).toHaveBeenCalled();
        expect(hook.result.current.continueOptions).toBeNull();
    });

    test('「スターターから始める」も URL を取り直してから読み込む', async () => {
        mockGetAssignment.mockResolvedValueOnce({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        mockGetAssignment.mockResolvedValueOnce({
            assignment: { ...ASSIGNMENT, starterUrl: 'https://signed.example/fresh-starter.sb3' },
        });
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(mockGetAssignment).toHaveBeenLastCalledWith('st', 'c-now');
        expect(global.fetch).toHaveBeenCalledWith('https://signed.example/fresh-starter.sb3');
        expect(global.fetch).not.toHaveBeenCalledWith(ASSIGNMENT.starterUrl);
        expect(hook.result.current.loadedChoice).toBe('starter');
    });

    test('おかえりなさい（課題をまだ読んでいない）でも、スターターを取り直して読み込み、始める (#1794)', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        const { hook, deps } = setup();
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(mockGetAssignment).toHaveBeenCalledWith('st', 'c-now');
        expect(global.fetch).toHaveBeenCalledWith(ASSIGNMENT.starterUrl);
        expect(deps.onStarted).toHaveBeenCalledTimes(1);
    });

    test('スターターがあるかは、読んだ課題の応答から覚える（通信は増やさない・#1794）', async () => {
        mockGetAssignment.mockResolvedValueOnce({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: null });
        const { hook } = setup();
        expect(hook.result.current.hasStarter).toBe(false);
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        expect(hook.result.current.hasStarter).toBe(true);
        mockGetAssignment.mockResolvedValueOnce({ assignment: { ...ASSIGNMENT, starterUrl: null } });
        await act(async () => {
            await hook.result.current.refreshLesson();
        });
        expect(hook.result.current.hasStarter).toBe(false);
    });

    test('取り直したらスターターが無くなっていたときはエラーを出す', async () => {
        mockGetAssignment.mockResolvedValueOnce({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        const { hook, deps } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        mockGetAssignment.mockResolvedValueOnce({ assignment: null });
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(deps.showError).toHaveBeenCalled();
    });

    test('ステータス画面用に選択肢を取り直せる', async () => {
        mockGetContinuable.mockResolvedValue({ current: PREVIOUS, previous: null });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.refreshContinueOptions();
        });
        expect(hook.result.current.continueOptions).toEqual({ current: PREVIOUS, previous: null });
    });
});

describe('useStudentAssignment — 廃止した「前回の提出物から始めさせる」(#1825)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockGetContinuable.mockReset();
        mockLoadProject.mockReset();
        mockProjectChanged = false;
        global.fetch = jest.fn(async (url) => ({ ok: true, arrayBuffer: async () => `data:${url}` }));
    });

    const join = async (hook) => {
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
    };

    test('保存済みの設定 (ON) は読まない: 前回の提出物は自動で開かず主ボタンにし、お知らせは無い', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT, startFromPrevious: true });
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS, startFromPrevious: true });
        const { hook, deps } = setup();
        await join(hook);
        expect(global.fetch).not.toHaveBeenCalled();
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(hook.result.current.loadedChoice).toBeNull();
        expect(hook.result.current.startMethod).toEqual({ main: 'previous', others: ['starter', 'keep'] });
        expect(deps.onStarted).not.toHaveBeenCalled();
    });

    test('前回の提出物を押したときだけ 1 回読み込み、始める', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        const { hook, deps } = setup();
        await join(hook);
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(mockLoadProject).toHaveBeenCalledTimes(1);
        expect(hook.result.current.replaceQuestion).toBeNull();
        expect(hook.result.current.loadedChoice).toBe('previous');
        expect(deps.onStarted).toHaveBeenCalledTimes(1);
    });

    test('保存済みの設定 (ON) で前回の提出物が無ければ、スターターを主ボタンにする（お知らせは無い）', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT, startFromPrevious: true });
        mockGetContinuable.mockResolvedValue({ current: null, previous: null, startFromPrevious: true });
        const { hook } = setup();
        await join(hook);
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(hook.result.current.startMethod).toEqual({ main: 'starter', others: ['keep'] });
    });
});

describe('useStudentAssignment — 他者参照の設定を覚える (#1210)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockGetContinuable.mockReset();
        mockDispatch.mockReset();
    });

    test('参加時の課題の応答にある他者参照の設定を Redux に入れる', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT, peerView: 'afterSubmit' });
        mockGetContinuable.mockResolvedValue({ current: null, previous: null });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ peerView: 'afterSubmit' }));
    });

    test('「課題を見る」で取り直したときも設定を入れ直す', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT, peerView: 'none' });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleOpenAssignment();
        });
        expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ peerView: 'none' }));
    });

    test('設定の無い古い応答では何もしない', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: null });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        expect(mockDispatch).not.toHaveBeenCalled();
    });
});

describe('useStudentAssignment — メッシュの接続モーダルを出す (#1251)', () => {
    const REQUEST = { type: 'scratch-gui/classroom/REQUEST_MESH_CONNECT' };
    const CLEAR = { type: 'scratch-gui/classroom/CLEAR_MESH_CONNECT_REQUEST' };
    const meshVm = ({ loaded = true, connected = false } = {}) => ({
        extensionManager: { isExtensionLoaded: (id) => loaded && id === 'meshV2' },
        getPeripheralIsConnected: () => connected,
    });
    const joinWithPrevious = async (hook) => {
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        mockDispatch.mockReset();
    };

    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockGetContinuable.mockReset();
        mockLoadProject.mockReset();
        mockDispatch.mockReset();
        mockProjectChanged = false;
        global.fetch = jest.fn(async (url) => ({ ok: true, arrayBuffer: async () => `data:${url}` }));
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: PREVIOUS, previous: PREVIOUS });
    });

    test.each([
        ['スターターから始める', 'handleChooseStarter', []],
        ['前回の提出物から続ける', 'handleLoadSubmission', ['previous']],
        ['この課題の提出物から続ける', 'handleLoadSubmission', ['current']],
    ])('%s でメッシュの作品を読み込んだら 1 回だけ依頼する', async (_label, handler, args) => {
        const { hook } = setup(meshVm());
        await joinWithPrevious(hook);
        await act(async () => {
            await hook.result.current[handler](...args);
        });
        expect(mockDispatch).toHaveBeenCalledWith(REQUEST);
        expect(mockDispatch.mock.calls.filter(([a]) => a.type === REQUEST.type)).toHaveLength(1);
    });

    test('メッシュを使わない作品では依頼せず、前の依頼も取り消す', async () => {
        const { hook } = setup(meshVm({ loaded: false }));
        await joinWithPrevious(hook);
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(mockDispatch).not.toHaveBeenCalledWith(REQUEST);
        expect(mockDispatch).toHaveBeenCalledWith(CLEAR);
    });

    test('接続済みなら依頼しない', async () => {
        const { hook } = setup(meshVm({ connected: true }));
        await joinWithPrevious(hook);
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(mockDispatch).not.toHaveBeenCalledWith(REQUEST);
    });

    test('上書き確認をキャンセルしたら依頼しない', async () => {
        mockProjectChanged = true;
        const { hook } = setup(meshVm());
        await joinWithPrevious(hook);
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        act(() => hook.result.current.handleCancelReplace());
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
    });

    test('読み込みに失敗したら依頼しない', async () => {
        mockLoadProject.mockRejectedValue(new Error('broken'));
        const { hook, deps } = setup(meshVm());
        await joinWithPrevious(hook);
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(deps.showError).toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalledWith(REQUEST);
    });
});

describe('useStudentAssignment — レッスンの設定を読み直す (#1599)', () => {
    const LESSON = { courseId: 'kyou-kara-programmer', challengeIds: ['blocks-l1-key-sound'] };

    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockDispatch.mockReset();
    });

    test('クラスの画面で読み直したレッスンを Redux に入れる', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: null, lesson: LESSON });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.refreshLesson();
        });
        expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ lesson: LESSON }));
    });

    test('答えが届く前に別の課題に参加したら、前の課題のレッスンを入れない', async () => {
        let resolve;
        mockGetAssignment.mockReturnValue(
            new Promise((r) => {
                resolve = r;
            }),
        );
        const { deps, hook } = setup();
        let pending;
        act(() => {
            pending = hook.result.current.refreshLesson();
        });
        deps.classroomState = { sessionToken: 'st-other', classroomId: 'c-other' };
        hook.rerender();
        await act(async () => {
            resolve({ assignment: null, lesson: LESSON, peerView: 'always' });
            await pending;
        });
        expect(mockDispatch).not.toHaveBeenCalled();
    });
});

// #1795 Q2: 別の PC で出した課題に入り直したら、メニューバーを「提出済み ✓」にする。
// 参加のときに取る続きの提出物の答えを使うので、通信は増えない。
describe('useStudentAssignment — 参加したときの提出状況 (#1795)', () => {
    const submissionActions = () =>
        mockDispatch.mock.calls
            .map(([a]) => a)
            .filter((a) => a.type === 'scratch-gui/classroom/SET_SUBMISSION_STATUS');

    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockGetContinuable.mockReset();
        mockDispatch.mockReset();
    });

    test('この課題に自分の席の提出物があれば、提出済みにする', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: null });
        mockGetContinuable.mockResolvedValue({
            current: { ...PREVIOUS, classroomId: 'c-now', submittedAt: '2026-10-08T10:00:00.000Z' },
            previous: null,
        });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', false);
        });
        expect(submissionActions()).toEqual([
            expect.objectContaining({ submissionStatus: 'submitted', lastSubmittedAt: '2026-10-08T10:00:00.000Z' }),
        ]);
        expect(mockGetContinuable).toHaveBeenCalledTimes(1);
    });

    test('この課題の提出物が無ければ、提出状況は変えない', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: null });
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', false);
        });
        expect(submissionActions()).toEqual([]);
    });
});

describe('useStudentAssignment — このタブで読み込んだ提出物を覚える (#1825)', () => {
    const CURRENT = {
        classroomId: 'c-now',
        submittedAt: '2026-11-10T01:00:00.000Z',
        projectUrl: 'https://signed.example/cur.sb3',
    };

    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockGetContinuable.mockReset();
        mockLoadProject.mockReset();
        mockDispatch.mockReset();
        mockProjectChanged = false;
        global.fetch = jest.fn(async (url) => ({ ok: true, arrayBuffer: async () => `data:${url}` }));
    });

    const loaded = () =>
        mockDispatch.mock.calls
            .map(([a]) => a)
            .filter((a) => a.type === 'scratch-gui/classroom/MARK_STUDENT_PROJECT_LOADED');

    test('この課題の提出物を読み込むと、そのキーを覚える（作品が空なので確認は出さない）', async () => {
        mockGetContinuable.mockResolvedValue({ current: CURRENT, previous: PREVIOUS });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleLoadSubmission('current');
        });
        expect(hook.result.current.replaceQuestion).toBeNull();
        expect(loaded()).toEqual([
            {
                type: 'scratch-gui/classroom/MARK_STUDENT_PROJECT_LOADED',
                submissionKey: 'c-now:2026-11-10T01:00:00.000Z',
            },
        ]);
    });

    test('前回の提出物を読み込んだときは、外から開いた作品として扱うだけ（キーは覚えない）', async () => {
        mockGetContinuable.mockResolvedValue({ current: CURRENT, previous: PREVIOUS });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(loaded()).toEqual([
            { type: 'scratch-gui/classroom/MARK_STUDENT_PROJECT_LOADED', submissionKey: null },
        ]);
    });

    test('提出物を調べられなかったら、前の答えを残さない（主ボタンは「つづける」に戻る）', async () => {
        mockGetContinuable.mockResolvedValueOnce({ current: CURRENT, previous: null });
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.refreshContinueOptions();
        });
        expect(hook.result.current.continueOptions.current).toEqual(CURRENT);
        mockGetContinuable.mockRejectedValueOnce(new Error('network'));
        await act(async () => {
            await hook.result.current.refreshContinueOptions();
        });
        expect(hook.result.current.continueOptions).toBeNull();
    });
});

// 計測と制御のコース（通常モード専用）の途中に、課題から Studuino モードの作品を開く入口（#3123）
describe('useStudentAssignment — コースの途中の Studuino モードの作品（#3123）', () => {
    const CONTROL_COURSE = 'jidou-sensor-motor';
    // TextEncoder（Node）の ArrayBuffer は jsdom の ArrayBuffer と別物なので、バイト列のまま渡す
    const projectBytes = (mode) =>
        new TextEncoder().encode(
            JSON.stringify({ targets: [], extensionStorage: { smalrubotS1: { version: 1, mode, ports: {} } } }),
        );

    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockGetContinuable.mockReset();
        mockLoadProject.mockReset();
        mockAskStuduinoLoad.mockReset();
        mockDispatch.mockReset();
        mockProjectChanged = false;
        mockLessonMode = { courseId: CONTROL_COURSE, challengeId: 'ctrl-l1-blink', pendingChallengeId: null };
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: PREVIOUS });
    });

    afterEach(() => {
        mockLessonMode = null;
    });

    const fetchMode = (mode) => {
        global.fetch = jest.fn(async () => ({ ok: true, arrayBuffer: async () => projectBytes(mode) }));
    };

    test('［やめる］なら、スターターを読みこまず、始めない（いまの作品とレッスンはそのまま）', async () => {
        fetchMode('studuino');
        mockAskStuduinoLoad.mockResolvedValue(false);
        const { hook, deps } = setup();
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(mockAskStuduinoLoad).toHaveBeenCalledWith(mockDispatch, { kind: 'load', courseId: CONTROL_COURSE });
        expect(mockLoadProject).not.toHaveBeenCalled();
        expect(deps.onStarted).not.toHaveBeenCalled();
        expect(deps.showError).not.toHaveBeenCalled();
        expect(hook.result.current.loadedChoice).toBeNull();
    });

    test('［レッスンをおえて開く］なら、提出物を読みこんで始める', async () => {
        fetchMode('studuino');
        mockAskStuduinoLoad.mockResolvedValue(true);
        const { hook, deps } = setup();
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(mockAskStuduinoLoad).toHaveBeenCalledTimes(1);
        expect(mockLoadProject).toHaveBeenCalledTimes(1);
        expect(deps.onStarted).toHaveBeenCalledTimes(1);
        expect(hook.result.current.loadedChoice).toBe('previous');
    });

    test('通常モードの作品は聞かずに読みこむ', async () => {
        fetchMode('normal');
        const { hook, deps } = setup();
        await act(async () => {
            await hook.result.current.handleLoadSubmission('previous');
        });
        expect(mockAskStuduinoLoad).not.toHaveBeenCalled();
        expect(mockLoadProject).toHaveBeenCalledTimes(1);
        expect(deps.onStarted).toHaveBeenCalledTimes(1);
    });

    test('コースの外なら聞かずに読みこむ', async () => {
        mockLessonMode = null;
        fetchMode('studuino');
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(mockAskStuduinoLoad).not.toHaveBeenCalled();
        expect(mockLoadProject).toHaveBeenCalledTimes(1);
    });
});

describe('useStudentAssignment — クラスの課題を移ったあと (EPIC #2704)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockGetContinuable.mockReset();
        mockLoadProject.mockReset();
        mockProjectChanged = true;
        mockGetAssignment.mockResolvedValue({ assignment: ASSIGNMENT });
        mockGetContinuable.mockResolvedValue({ current: null, previous: null });
        global.fetch = jest.fn(async (url) => ({ ok: true, arrayBuffer: async () => `data:${url}` }));
    });

    afterEach(() => {
        mockProjectChanged = false;
    });

    test('移る前の確認で済ませたので、移った先の最初の読み込みでは上書きの確認を 2 度出さない', async () => {
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true, { overwriteConfirmed: true });
        });
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(hook.result.current.replaceQuestion).toBeNull();
        expect(mockLoadProject).toHaveBeenCalledTimes(1);
        // 一度読み込んだら、そのあとの読み込みはいまどおり確かめる
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(hook.result.current.replaceQuestion).toBe('starter');
        expect(mockLoadProject).toHaveBeenCalledTimes(1);
    });

    test('ふつうに参加したときは、作品を変えていれば上書きの前に確かめる', async () => {
        const { hook } = setup();
        await act(async () => {
            await hook.result.current.handleJoined('st', 'c-now', true);
        });
        await act(async () => {
            await hook.result.current.handleChooseStarter();
        });
        expect(hook.result.current.replaceQuestion).toBe('starter');
        expect(mockLoadProject).not.toHaveBeenCalled();
    });
});
