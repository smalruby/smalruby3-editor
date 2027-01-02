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
import { setSaveStopped } from '../../../src/lib/lessons/answer-problems/lesson-save-stop';
import ja from '../../../src/locales/ja.js';
import alerts from '../../../src/reducers/alerts.js';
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
            scratchGui: combineReducers({ alerts, classroom: classroomReducer, vm: (state = vm) => state }),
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
// 窓の右上の ×
const pressX = () => act(async () => fireEvent.click(screen.getByLabelText('Close')));
// 押して決着を付けるまで終わらない返事
const pending = (mock) => {
    const answer = {};
    mock.mockReturnValueOnce(new Promise((resolve, reject) => Object.assign(answer, { resolve, reject })));
    return answer;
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

    test('確定で断られたら（ほかの画面で出しなおした・やめた）、課題が終わったとは言わず、もう一度出せる', async () => {
        mockApi.completePlayShare.mockRejectedValueOnce(failure({ status: 404 }));
        const { send } = setup();
        send(openPlayShareModal());
        await press('play-share-issue');
        expect(screen.getByRole('alert')).toHaveTextContent(/ほかの画面で出しなおしていないか/);
        expect(screen.getByRole('alert')).not.toHaveTextContent(/終わって/);
        await press('play-share-issue');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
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
        await pressX();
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
        await pressX();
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
        await pressX();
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

describe('預けている途中に［やめて、作品を直す］を押したとき', () => {
    const start = async (options) => {
        const made = setup(options);
        made.send(openPlayShareModal());
        await press('play-share-issue');
        return made;
    };
    const expectFreshConfirm = () => {
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.queryByTestId('play-share-code')).toBeNull();
        expect(mockTrack).not.toHaveBeenCalled();
    };

    test('作品をファイルに直している途中なら、サーバーに頼まない', async () => {
        const { send, vm } = setup();
        const saving = pending(vm.saveProjectSb3);
        send(openPlayShareModal());
        await press('play-share-issue');
        await press('play-share-cancel');
        await act(async () => saving.resolve({ size: 100 }));
        send(openPlayShareModal());
        expect(mockApi.createPlayShare).not.toHaveBeenCalled();
        expectFreshConfirm();
    });

    test('ルビーをブロックに直している途中なら、作品を変えず、開きなおした窓も閉じない', async () => {
        const apply = jest.fn();
        const converting = {};
        const convert = () => new Promise((resolve) => (converting.resolve = resolve));
        const { send, state } = await start({ convert });
        await press('play-share-cancel');
        send(openPlayShareModal());
        await act(async () => converting.resolve({ result: true, apply }));
        expect(apply).not.toHaveBeenCalled();
        expect(state().playShareModalOpen).toBe(true);
        expectFreshConfirm();
    });

    test('置き場所をもらっている途中なら、作品を置かない', async () => {
        const creating = pending(mockApi.createPlayShare);
        const { send } = await start();
        await press('play-share-cancel');
        await act(async () => creating.resolve({ shareId: 's1', uploadUrl: 'https://up.invalid/' }));
        send(openPlayShareModal());
        expect(mockApi.uploadToPresignedUrl).not.toHaveBeenCalled();
        expectFreshConfirm();
    });

    test('作品を置いている途中なら、送るのを止めて、確定しない。もう一度出せる', async () => {
        mockApi.uploadToPresignedUrl.mockImplementationOnce(
            (_url, _data, _type, signal) =>
                new Promise((_resolve, reject) => {
                    if (signal) signal.addEventListener('abort', () => reject(failure({ name: 'AbortError' })));
                }),
        );
        const { send, state } = await start();
        await press('play-share-cancel');
        expect(state().playShareModalOpen).toBe(false);
        send(openPlayShareModal());
        expect(mockApi.completePlayShare).not.toHaveBeenCalled();
        expectFreshConfirm();
        await press('play-share-issue');
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
        expect(mockTrack.mock.calls).toEqual([['issued']]);
    });

    test('確定を待っている途中なら、返事を待たずに取り消す', async () => {
        const completing = pending(mockApi.completePlayShare);
        const { send, state } = await start();
        await press('play-share-cancel');
        expect(mockApi.stopPlayShare).toHaveBeenCalledWith('tok1', 'c1');
        send(openPlayShareModal());
        expectFreshConfirm();
        await act(async () => completing.resolve(share()));
        expect(state().studentPlayShare).toBeNull();
        expectFreshConfirm();
    });

    test('× で閉じて開きなおしたあとでも、やめられる', async () => {
        pending(mockApi.completePlayShare);
        const { send } = await start();
        await pressX();
        expect(mockApi.stopPlayShare).not.toHaveBeenCalled();
        send(openPlayShareModal());
        await press('play-share-cancel');
        expect(mockApi.stopPlayShare).toHaveBeenCalledTimes(1);
    });

    test('取り消しの返事が来るまでは、出しなおせない（あとの取り消しで、新しいものを消さない）', async () => {
        pending(mockApi.completePlayShare);
        const stopping = pending(mockApi.stopPlayShare);
        const { send } = await start();
        await press('play-share-cancel');
        send(openPlayShareModal());
        expect(screen.getByTestId('play-share-issue')).toBeDisabled();
        await act(async () => stopping.resolve(null));
        expectFreshConfirm();
    });

    test('取り消しに失敗したら、開きなおしたときに、まだ開ける QR コードとわけが見える', async () => {
        const completing = pending(mockApi.completePlayShare);
        mockApi.stopPlayShare.mockRejectedValueOnce(failure({ isNetworkError: true }));
        const { send, state } = await start();
        await press('play-share-cancel');
        await act(async () => completing.resolve(share()));
        await act(async () => send(openPlayShareModal()));
        expect(screen.getByRole('alert')).toHaveTextContent(/まだ開けます。下の［見せるのをやめる］を押して/);
        expect(screen.getByTestId('play-share-reopened')).toHaveTextContent('迷路');
        expect(mockTrack.mock.calls).toEqual([['issued']]);
        await press('play-share-stop');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(state().studentPlayShare).toBeNull();
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
    });

    test('取り消しの返事だけが届かなかったら、開きなおしたときに、もう使えないことだけを知らせる', async () => {
        const completing = pending(mockApi.completePlayShare);
        mockApi.stopPlayShare.mockRejectedValueOnce(failure({ isNetworkError: true }));
        const { send, state } = await start();
        await press('play-share-cancel');
        await act(async () => completing.resolve(share()));
        mockOpenShare.mockRejectedValueOnce(failure({ reason: 'unavailable' }));
        await act(async () => send(openPlayShareModal()));
        expect(state().studentPlayShare).toBeNull();
        expect(screen.getByRole('status')).toHaveTextContent(/使えなくなりました/);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
    });

    test('開きなおした窓を見ているあいだに、取り消しの返事だけが届かなかったと分かっても、もう使えないことを知らせる', async () => {
        const completing = pending(mockApi.completePlayShare);
        const stopping = pending(mockApi.stopPlayShare);
        const { send, state } = await start();
        await press('play-share-cancel');
        await act(async () => send(openPlayShareModal()));
        mockOpenShare.mockRejectedValueOnce(failure({ reason: 'unavailable' }));
        await act(async () => {
            stopping.reject(failure({ isNetworkError: true }));
            completing.resolve(share());
        });
        expect(mockOpenShare).toHaveBeenCalledWith({ id: 's1' });
        expect(state().studentPlayShare).toBeNull();
        expect(screen.getByRole('status')).toHaveTextContent(/使えなくなりました/);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
    });

    test('取り消しも確定も返事が無ければ、わけだけを見せて、出しなおせる', async () => {
        const completing = pending(mockApi.completePlayShare);
        mockApi.stopPlayShare.mockRejectedValueOnce(failure({ isNetworkError: true }));
        const { send } = await start();
        await press('play-share-cancel');
        await act(async () => completing.reject(failure({ isNetworkError: true })));
        expect(mockApi.stopPlayShare).toHaveBeenCalledTimes(1);
        send(openPlayShareModal());
        expect(screen.getByRole('alert')).toHaveTextContent(/つながりませんでした/);
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
        expect(mockTrack).not.toHaveBeenCalled();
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

    test.each([
        ['つながらない', { isNetworkError: true }],
        ['サーバーの不具合', { status: 500 }],
        ['混みあっている', { status: 429 }],
    ])('やめられなかったら（%s）、QR コードを残して、まだ開けることを知らせる', async (_name, error) => {
        mockApi.stopPlayShare.mockRejectedValueOnce(failure(error));
        const { send, state } = setup();
        await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
        await press('play-share-stop');
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent(/まだ開けます。下の［見せるのをやめる］を押して/);
        expect(mockTrack).not.toHaveBeenCalled();
        await press('play-share-stop');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(state().studentPlayShare).toBeNull();
    });

    test('［見せるのをやめる］でセッションが無くなっていたら、参加しなおすように言う', async () => {
        mockApi.stopPlayShare.mockRejectedValue(failure({ status: 401 }));
        const { send } = setup();
        await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
        await press('play-share-stop');
        expect(screen.getByRole('alert')).toHaveTextContent(/参加しなおして/);
    });

    test('やめた返事だけが届かなかったら、まだ開けるとは言わず、もう使えないことを知らせる', async () => {
        mockApi.stopPlayShare.mockRejectedValue(failure({ isNetworkError: true }));
        const { send, state } = setup();
        await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
        mockOpenShare.mockRejectedValueOnce(failure({ reason: 'unavailable' }));
        await press('play-share-stop');
        expect(state().studentPlayShare).toBeNull();
        expect(screen.getByRole('status')).toHaveTextContent(/使えなくなりました/);
        expect(screen.queryByRole('alert')).toBeNull();
    });

    test('やめる返事を待つあいだに時間がすぎたら、失敗しても、まだ開けるとは言わない', async () => {
        jest.useFakeTimers();
        try {
            const stopping = pending(mockApi.stopPlayShare);
            const { send } = setup();
            await act(async () => send(setPlayShare('student', share()), openPlayShareModal()));
            await press('play-share-stop');
            act(() => jest.advanceTimersByTime(60 * 60 * 1000));
            await act(async () => stopping.reject(failure({ isNetworkError: true })));
            expect(screen.getByRole('status')).toHaveTextContent(/使えなくなりました/);
            expect(screen.queryByRole('alert')).toBeNull();
        } finally {
            jest.useRealTimers();
        }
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

    test('確定を待っている途中に［やめて、作品を直す］を押したら、取り消す', async () => {
        pending(mockApi.completePlayShare);
        const { send, state } = setup({ joined: false });
        send(...openWork('evaluation'));
        await press('play-share-issue');
        await press('play-share-cancel');
        expect(mockApi.stopPlayShare).toHaveBeenCalledWith('teacher-token', 'c9');
        send(openPlayShareModal());
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
        expect(state().teacherPlayShare).toBeNull();
    });

    test('取り消しのときにログインが切れていたら、入り直して取り消す', async () => {
        pending(mockApi.completePlayShare);
        mockApi.stopPlayShare.mockRejectedValueOnce(failure({ status: 401 }));
        mockReauth.mockResolvedValue('new-token');
        const { send } = setup({ joined: false });
        send(...openWork('evaluation'));
        await press('play-share-issue');
        await press('play-share-cancel');
        expect(mockApi.stopPlayShare).toHaveBeenLastCalledWith('new-token', 'c9');
        send(openPlayShareModal());
        expect(screen.queryByRole('alert')).toBeNull();
        expect(mockApi.createPlayShare).toHaveBeenCalledTimes(1);
    });

    test('取り消しに失敗したものは、その生徒の作品のものとして残す', async () => {
        const completing = pending(mockApi.completePlayShare);
        mockApi.stopPlayShare.mockRejectedValueOnce(failure({ status: 500 }));
        const { send } = setup({ joined: false });
        send(...openWork('evaluation'));
        await press('play-share-issue');
        await press('play-share-cancel');
        await act(async () => completing.resolve(share()));
        expect(mockApi.stopPlayShare).toHaveBeenCalledTimes(1);
        await act(async () => send(...openWork('evaluation', 5)));
        expect(screen.queryByTestId('play-share-code')).toBeNull();
        await pressX();
        await act(async () => send(...openWork('evaluation')));
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
    });

    test('別の生徒の作品を開いてから取り消しに失敗しても、その作品の確かめには、わけを出さない', async () => {
        const completing = pending(mockApi.completePlayShare);
        const stopping = pending(mockApi.stopPlayShare);
        const { send } = setup({ joined: false });
        send(...openWork('evaluation'));
        await press('play-share-issue');
        await press('play-share-cancel');
        await act(async () => send(...openWork('evaluation', 5)));
        await act(async () => {
            stopping.reject(failure({ isNetworkError: true }));
            completing.resolve(share());
        });
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
        expect(screen.queryByRole('alert')).toBeNull();
        await pressX();
        await act(async () => send(...openWork('evaluation')));
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
    });

    test('やめる返事を待つあいだに別の生徒の作品を開いたら、その作品の確かめには「やめました」を出さない', async () => {
        const stopping = pending(mockApi.stopPlayShare);
        const { send, state } = setup({ joined: false });
        send(...openWork('evaluation'));
        await press('play-share-issue');
        await press('play-share-stop');
        await pressX();
        await act(async () => send(...openWork('evaluation', 5)));
        await act(async () => stopping.resolve(null));
        expect(state().teacherPlayShare).toBeNull();
        expect(screen.getByTestId('play-share-issue')).toBeEnabled();
        expect(screen.queryByRole('status')).toBeNull();
    });

    test('［見せるのをやめる］でログインが切れていたら、「出してください」とは言わない', async () => {
        const { send } = setup({ joined: false });
        send(...openWork('evaluation'));
        await press('play-share-issue');
        mockApi.stopPlayShare.mockRejectedValue(failure({ status: 401 }));
        mockReauth.mockResolvedValue(null);
        await press('play-share-stop');
        expect(screen.getByRole('alert')).toHaveTextContent(/ログインし直してから、もう一度ためして/);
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

// 通し練習で時間を計っているあいだ（見せた作品に、選んでいない空欄の正しい答えが入る）
test('保存と提出を止めているあいだは、出さずに、わけを知らせて窓を閉じる', async () => {
    const { send, state, store, vm } = setup();
    send(openPlayShareModal());
    setSaveStopped(true);
    try {
        await press('play-share-issue');
    } finally {
        setSaveStopped(false);
    }
    expect(vm.saveProjectSb3).not.toHaveBeenCalled();
    expect(mockApi.createPlayShare).not.toHaveBeenCalled();
    expect(state().playShareModalOpen).toBe(false);
    expect(store.getState().scratchGui.alerts.alertsList.map(({ alertId }) => alertId)).toEqual([
        'lessonSaveStopped',
    ]);
});
