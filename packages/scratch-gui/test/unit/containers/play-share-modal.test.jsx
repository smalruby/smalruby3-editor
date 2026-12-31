/* eslint-env jest */
// 「作品をスマホで見せる」の窓（EPIC #5707 A2・A12）
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import { PlayShareModal } from '../../../src/containers/play-share-modal.jsx';
import ja from '../../../src/locales/ja.js';
import classroomReducer, {
    clearClassroomSession,
    openPlayShareModal,
    setClassroomSession,
    setPlayShare,
    setTeacherLoggedIn,
    setTeacherOpenedWork,
    setTeacherPlayShareEnabled,
} from '../../../src/reducers/classroom.js';

const mockApi = {
    createPlayShare: jest.fn(),
    uploadToPresignedUrl: jest.fn(),
    completePlayShare: jest.fn(),
    stopPlayShare: jest.fn(),
};
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        createPlayShare: (...args) => mockApi.createPlayShare(...args),
        uploadToPresignedUrl: (...args) => mockApi.uploadToPresignedUrl(...args),
        completePlayShare: (...args) => mockApi.completePlayShare(...args),
        stopPlayShare: (...args) => mockApi.stopPlayShare(...args),
    },
}));
const mockOpenShare = jest.fn();
jest.mock('../../../src/play/play-api.js', () => ({
    __esModule: true,
    openPlayShare: (...args) => mockOpenShare(...args),
}));
const mockTrack = jest.fn();
jest.mock('../../../src/lib/play-share-analytics.js', () => ({
    __esModule: true,
    trackPlayShare: (...args) => mockTrack(...args),
}));
let mockTeacherToken = 'teacher-token';
jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    __esModule: true,
    getCachedTeacherIdToken: () => mockTeacherToken,
    getCachedTeacherAuthProvider: () => 'google',
    setCachedTeacherIdToken: (token) => {
        mockTeacherToken = token;
    },
}));
const mockReauth = jest.fn();
jest.mock('../../../src/lib/teacher-auth.js', () => ({
    __esModule: true,
    attemptSilentReauth: (...args) => mockReauth(...args),
}));

const soon = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();
const share = (over = {}) => ({ shareId: 's1', code: '7hkm3wpx', projectName: '迷路', expiresAt: soon(), ...over });
const failure = (fields) => Object.assign(new Error('x'), fields);

const setup = ({ joined = true, project = { size: 100 }, convert = null } = {}) => {
    const runtime = new EventEmitter();
    const vm = { runtime, saveProjectSb3: jest.fn(() => Promise.resolve(project)) };
    const store = createStore(
        combineReducers({
            locales: (state = { isRtl: false, locale: 'ja', messagesByLocale: { ja } }) => state,
            scratchGui: combineReducers({ classroom: classroomReducer, vm: (state = vm) => state }),
        }),
    );
    if (joined) {
        store.dispatch(
            setClassroomSession({
                role: 'student',
                classroomId: 'c1',
                className: '2年1組',
                groupId: 'g1',
                assignmentName: '迷路',
                seatNumber: 7,
                memberId: 'seat-07',
                sessionToken: 'tok1',
                playShareEnabled: true,
            }),
        );
    }
    render(
        <Provider store={store}>
            <IntlProvider locale="ja" messages={ja}>
                <PlayShareModal targetCodeToBlocks={convert} />
            </IntlProvider>
        </Provider>,
    );
    const send = (...actions) => act(() => actions.forEach((action) => store.dispatch(action)));
    return { send, store, vm, state: () => store.getState().scratchGui.classroom };
};
const press = async (testId) => {
    await act(async () => {
        fireEvent.click(screen.getByTestId(testId));
    });
};

beforeEach(() => {
    window.localStorage.clear();
    mockTeacherToken = 'teacher-token';
    Object.values(mockApi).forEach((fn) => fn.mockReset());
    mockReauth.mockReset();
    mockTrack.mockReset();
    mockApi.createPlayShare.mockResolvedValue({ shareId: 's1', uploadUrl: 'https://up.invalid/' });
    mockApi.uploadToPresignedUrl.mockResolvedValue();
    mockApi.completePlayShare.mockImplementation(() => Promise.resolve(share()));
    mockApi.stopPlayShare.mockResolvedValue(null);
    mockOpenShare.mockReset().mockResolvedValue({});
});

describe('生徒が出す', () => {
    test('確かめてから、QR コード・合言葉・使える時刻を出す', async () => {
        const { send, state } = setup();
        expect(screen.queryByTestId('play-share-confirm')).toBeNull();
        send(openPlayShareModal());
        expect(screen.getByText(/名前や顔の写真/)).toBeInTheDocument();
        expect(mockApi.createPlayShare).not.toHaveBeenCalled();
        await press('play-share-issue');
        expect(mockApi.createPlayShare).toHaveBeenCalledWith('tok1', 'c1', { projectName: '迷路', size: 100 });
        expect(screen.getByTestId('play-share-code')).toHaveTextContent('7hkm 3wpx');
        expect(screen.getByTestId('play-share-qr')).toHaveAttribute('src', expect.stringMatching(/^data:image/));
        expect(screen.getByTestId('play-share-until')).toHaveTextContent(/^\d\d:\d\d まで使えます$/);
        expect(screen.queryByTestId('play-share-reopened')).toBeNull();
        expect(state().studentPlayShare.shareId).toBe('s1');
        expect(mockOpenShare).not.toHaveBeenCalled();
    });

    test('出せたら 1 回だけ数え、出せなかったら数えない', async () => {
        mockApi.completePlayShare.mockRejectedValueOnce(failure({ status: 500 }));
        const { send } = setup();
        send(openPlayShareModal());
        await press('play-share-issue');
        expect(mockTrack).not.toHaveBeenCalled();
        await press('play-share-issue');
        expect(mockTrack.mock.calls).toEqual([['issued']]);
    });

    test('続けて 2 回押しても、1 回だけ出す', async () => {
        const { send } = setup();
        send(openPlayShareModal());
        await act(async () => {
            const button = screen.getByTestId('play-share-issue');
            fireEvent.click(button);
            fireEvent.click(button);
        });
        expect(mockApi.createPlayShare).toHaveBeenCalledTimes(1);
    });

    test('ルビーのタブで書いた所を、ブロックに直してから預ける', async () => {
        const apply = jest.fn(() => Promise.resolve());
        const { send, vm } = setup({ convert: () => Promise.resolve({ result: true, apply }) });
        send(openPlayShareModal());
        await press('play-share-issue');
        expect(apply.mock.invocationCallOrder[0]).toBeLessThan(vm.saveProjectSb3.mock.invocationCallOrder[0]);
    });

    test('ルビーに誤りがあれば、預けずに窓を閉じる（誤りはルビーのタブに出る）', async () => {
        const { send, state } = setup({ convert: () => Promise.resolve({ result: false }) });
        send(openPlayShareModal());
        await press('play-share-issue');
        expect(mockApi.createPlayShare).not.toHaveBeenCalled();
        expect(state().playShareModalOpen).toBe(false);
    });

    test.each([
        ['大きすぎる', { project: { size: 11 * 1024 * 1024 } }, null, /10MB/],
        ['つながらない', {}, { isNetworkError: true }, /つながりませんでした/],
        ['先生が切にした', {}, { status: 403, body: { reason: 'playShareDisabled' } }, /切/],
        ['課題が終わった', {}, { status: 404 }, /終わって/],
        ['セッションが無い', {}, { status: 401 }, /参加しなおして/],
        ['サーバーの不具合', {}, { status: 500 }, /うまくいきませんでした/],
    ])('%sときは、わけを出して、もう一度押せる', async (_name, options, error, text) => {
        if (error) mockApi.createPlayShare.mockRejectedValue(failure(error));
        const { send } = setup(options);
        send(openPlayShareModal());
        await press('play-share-issue');
        expect(screen.getByRole('alert')).toHaveTextContent(text);
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
    });

    test('切にされたと分かったら、窓を閉じたときにメニューからも消す', async () => {
        mockApi.createPlayShare.mockRejectedValue(failure({ status: 403, body: { reason: 'playShareDisabled' } }));
        const { send, state } = setup();
        send(openPlayShareModal());
        await press('play-share-issue');
        expect(state().playShareEnabled).toBe(true);
        await press('play-share-cancel');
        expect(state().playShareEnabled).toBe(false);
    });

    test('預けている途中にクラスから出たら、QR コードを残さない', async () => {
        let finish;
        mockApi.completePlayShare.mockReturnValue(new Promise((resolve) => (finish = resolve)));
        const { send, state } = setup();
        send(openPlayShareModal());
        await press('play-share-issue');
        send(clearClassroomSession());
        await act(async () => finish(share()));
        expect(state().studentPlayShare).toBeNull();
        expect(screen.queryByTestId('play-share-code')).toBeNull();
    });

    test('途中で窓を閉じても、開きなおすと QR コードが見える', async () => {
        let finish;
        mockApi.completePlayShare.mockReturnValue(new Promise((resolve) => (finish = resolve)));
        const { send } = setup();
        send(openPlayShareModal());
        await press('play-share-issue');
        await press('play-share-cancel');
        send(openPlayShareModal());
        expect(screen.getByTestId('play-share-issue')).toBeDisabled();
        await act(async () => finish(share()));
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
    });

    test('窓を閉じているあいだに失敗したら、開きなおしたときにわけが見える。もう一度閉じると消える', async () => {
        let fail;
        mockApi.completePlayShare.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
        const { send } = setup();
        send(openPlayShareModal());
        await press('play-share-issue');
        await press('play-share-cancel');
        await act(async () => fail(failure({ isNetworkError: true })));
        send(openPlayShareModal());
        expect(screen.getByRole('alert')).toHaveTextContent(/つながりませんでした/);
        await press('play-share-cancel');
        send(openPlayShareModal());
        expect(screen.queryByRole('alert')).toBeNull();
    });

    test('閉じているあいだの失敗を、次に参加した生徒には出さない', async () => {
        let fail;
        mockApi.completePlayShare.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
        const { send } = setup();
        send(openPlayShareModal());
        await press('play-share-issue');
        await press('play-share-cancel');
        await act(async () => fail(failure({ isNetworkError: true })));
        send(clearClassroomSession());
        send(
            setClassroomSession({
                role: 'student',
                classroomId: 'c1',
                assignmentName: '迷路',
                seatNumber: 8,
                memberId: 'seat-08',
                sessionToken: 'tok2',
                playShareEnabled: true,
            }),
        );
        send(openPlayShareModal());
        expect(screen.getByTestId('play-share-confirm')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
    });
});

describe('見せているものがあるとき', () => {
    test('開きなおすと、同じ QR コードと、どの作品かが出る', async () => {
        const { send } = setup();
        await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
        expect(screen.getByTestId('play-share-code')).toHaveTextContent('7hkm 3wpx');
        expect(screen.getByTestId('play-share-reopened')).toHaveTextContent('迷路');
        expect(mockOpenShare).toHaveBeenCalledWith({ id: 's1' });
    });

    test('サーバーで開けなくなっていたら、出しなおせる', async () => {
        mockOpenShare.mockRejectedValue(Object.assign(new Error('x'), { reason: 'unavailable' }));
        const { send, state } = setup();
        await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
        expect(state().studentPlayShare).toBeNull();
        expect(screen.getByTestId('play-share-issue')).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent(/使えなくなりました/);
    });

    test('確かめられなかっただけなら、そのまま見せる', async () => {
        mockOpenShare.mockRejectedValue(Object.assign(new Error('x'), { reason: 'network' }));
        const { send } = setup();
        await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
    });

    test('時間がすぎたら、QR コードを消す', async () => {
        jest.useFakeTimers();
        try {
            const { send, state } = setup();
            await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
            act(() => jest.advanceTimersByTime(59 * 60 * 1000));
            expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
            act(() => jest.advanceTimersByTime(60 * 1000));
            expect(screen.queryByTestId('play-share-code')).toBeNull();
            expect(state().studentPlayShare).toBeNull();
            expect(screen.getByRole('status')).toHaveTextContent(/使えなくなりました/);
        } finally {
            jest.useRealTimers();
        }
    });

    test('［見せるのをやめる］で消え、その場で出しなおせる', async () => {
        const { send, state } = setup();
        await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
        await press('play-share-stop');
        expect(mockApi.stopPlayShare).toHaveBeenCalledWith('tok1', 'c1');
        expect(state().studentPlayShare).toBeNull();
        expect(screen.getByRole('status')).toHaveTextContent(/やめました/);
        await press('play-share-issue');
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
    });

    test('やめられなかったら、QR コードを残して知らせる', async () => {
        mockApi.stopPlayShare.mockRejectedValue(failure({ isNetworkError: true }));
        const { send } = setup();
        await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
        await press('play-share-stop');
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent(/つながりませんでした/);
    });
});

describe('先生が、開いた生徒の作品で出す', () => {
    const openWork = (from, seatNumber = 3) => [
        setTeacherLoggedIn(true),
        setTeacherOpenedWork({
            from,
            seatNumber,
            assignmentName: '迷路',
            playSource: { classroomId: 'c9', groupId: 'g9', projectName: 'ゲーム' },
        }),
        setTeacherPlayShareEnabled(true),
        openPlayShareModal(),
    ];

    test.each(['evaluation', 'assignment'])('先生のログインで、その課題から出す（%s）', async (from) => {
        const { send, state } = setup({ joined: false });
        send(...openWork(from));
        await press('play-share-issue');
        expect(mockApi.createPlayShare).toHaveBeenCalledWith('teacher-token', 'c9', {
            projectName: 'ゲーム',
            size: 100,
        });
        expect(state().teacherPlayShare.shareId).toBe('s1');
    });

    test('別の生徒の作品を開いたら、前の生徒の QR コードではなく、その作品の確かめを出す', async () => {
        const { send } = setup({ joined: false });
        send(...openWork('evaluation'));
        await press('play-share-issue');
        await press('play-share-close');
        send(...openWork('evaluation', 5));
        expect(screen.queryByTestId('play-share-code')).toBeNull();
        expect(screen.getByTestId('play-share-confirm')).toBeInTheDocument();
        await press('play-share-cancel');
        // 同じ生徒の作品は、どちらから開いても、見せているものが出る
        await act(async () => send(...openWork('assignment')));
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
    });

    test('ログインが切れていたら、入り直してから続ける', async () => {
        mockApi.createPlayShare.mockRejectedValueOnce(failure({ status: 401 }));
        mockReauth.mockResolvedValue('new-token');
        const { send } = setup({ joined: false });
        send(...openWork('evaluation'));
        await press('play-share-issue');
        expect(mockApi.completePlayShare).toHaveBeenCalledWith('new-token', 'c9', 's1');
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
    });

    test('別の作品を読みこむと、出せなくなって窓も閉じる', () => {
        const { send, state, vm } = setup({ joined: false });
        send(...openWork('evaluation'));
        act(() => {
            vm.runtime.emit('PROJECT_LOADED');
        });
        expect(state().teacherPlaySource).toBeNull();
        expect(state().playShareModalOpen).toBe(false);
    });
});
