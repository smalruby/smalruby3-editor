/* eslint-env jest */
// QR コードの窓の［スマホとメッシュでつなぐ］（EPIC #5772 B1・B3・B4）
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import { PlayShareModal } from '../../../src/containers/play-share-modal.jsx';
import ja from '../../../src/locales/ja.js';
import alertsReducer, { showExtensionAlert } from '../../../src/reducers/alerts.js';
import classroomReducer, {
    clearClassroomSession,
    closePlayShareModal,
    openPlayShareModal,
    setClassroomSession,
    setPlayShare,
    setPlayShareEnabled,
    setTeacherLoggedIn,
    setTeacherOpenedWork,
    setTeacherPlayShareEnabled,
    teacherLoggedOut,
} from '../../../src/reducers/classroom.js';

const mockApi = { complete: jest.fn(), stop: jest.fn() };
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        createPlayShare: () => Promise.resolve({ shareId: 's2', uploadUrl: 'https://up.invalid/' }),
        uploadToPresignedUrl: () => Promise.resolve(),
        completePlayShare: (...args) => mockApi.complete(...args),
        stopPlayShare: (...args) => mockApi.stop(...args),
    },
}));
jest.mock('../../../src/play/play-api.js', () => ({ __esModule: true, openPlayShare: () => Promise.resolve({}) }));
jest.mock('../../../src/lib/play-share-analytics.js', () => ({ __esModule: true, trackPlayShare: () => {} }));
jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    __esModule: true,
    getCachedTeacherIdToken: () => 'teacher-token',
    getCachedTeacherAuthProvider: () => 'google',
    setCachedTeacherIdToken: () => {},
}));

const MINUTE = 60 * 1000;
const later = (minutes) => new Date(Date.now() + minutes * MINUTE).toISOString();
const share = (over = {}) => ({
    shareId: 's1',
    code: '7hkm3wpx',
    projectName: 'チャット',
    expiresAt: later(60),
    meshDomain: 'domain-1',
    ...over,
});

const IDLE = { state: 'idle', isHost: false, deviceCount: 0, expiresAt: null, endReason: null };

// 拡張のうち、窓が使うところだけ（scratch3_mesh_v2/one-time-connection.js と同じ順に知らせる）
class FakeMesh {
    constructor(runtime) {
        this.runtime = runtime;
        this.connectionState = 'disconnected';
        this.host = false;
        this.status = IDLE;
        this.calls = [];
    }
    change(status) {
        this.status = { ...this.status, ...status };
        this.runtime.emit('MESH_V2_ONE_TIME_CHANGED');
    }
    joinNormal(host) {
        this.connectionState = 'connected';
        this.host = host;
    }
    isConnected() {
        return this.connectionState === 'connected';
    }
    isConnectedAsHost() {
        return this.isConnected() && this.host;
    }
    getOneTimeStatus() {
        return this.status;
    }
    createOneTimeGroup(domain) {
        this.calls.push(`create ${domain}`);
        if (this.connectionState === 'connected') return Promise.resolve({ result: 'busy', errorType: null });
        this.connectionState = 'connecting';
        this.change({ ...IDLE, state: 'connecting', isHost: true });
        return new Promise((resolve) => (this.settle = resolve));
    }
    connected() {
        this.connectionState = 'connected';
        this.change({ state: 'connected', deviceCount: 1, expiresAt: later(35) });
        this.settle({ result: 'connected', errorType: null });
    }
    failed() {
        this.connectionState = 'error';
        this.change(IDLE);
        this.settle({ result: 'failed', errorType: null });
    }
    end(endReason) {
        this.connectionState = 'disconnected';
        this.change({ ...IDLE, endReason });
    }
    disconnect() {
        this.calls.push('disconnect');
        if (this.status.state === 'idle') this.connectionState = 'disconnected';
        else {
            this.end('user');
            this.settle({ result: 'cancelled', errorType: null });
        }
    }
}

const studentSession = (over = {}) =>
    setClassroomSession({
        role: 'student',
        classroomId: 'c1',
        assignmentName: 'チャット',
        seatNumber: 7,
        memberId: 'seat-07',
        sessionToken: 'tok1',
        playShareEnabled: true,
        ...over,
    });
const openWork = (seatNumber = 3) => [
    setTeacherLoggedIn(true),
    setTeacherOpenedWork({
        from: 'evaluation',
        seatNumber,
        assignmentName: 'チャット',
        playSource: { classroomId: 'c9', groupId: 'g9', projectName: 'チャット' },
    }),
    setTeacherPlayShareEnabled(true),
    openPlayShareModal(),
];

const setup = async ({ opcode = 'meshV2_broadcastWithValue', shown = share(), teacher = false } = {}) => {
    const runtime = new EventEmitter();
    const mesh = new FakeMesh(runtime);
    runtime.peripheralExtensions = { meshV2: mesh };
    runtime.targets = [{ blocks: { _blocks: { a: { opcode: 'event_whenflagclicked' }, b: { opcode } } } }];
    const vm = { runtime, saveProjectSb3: () => Promise.resolve({ size: 100 }) };
    const store = createStore(
        combineReducers({
            locales: (state = { isRtl: false, locale: 'ja', messagesByLocale: { ja } }) => state,
            scratchGui: combineReducers({
                alerts: alertsReducer,
                classroom: classroomReducer,
                vm: (state = vm) => state,
            }),
        }),
    );
    const mount = () =>
        render(
            <Provider store={store}>
                <IntlProvider locale="ja" messages={ja}>
                    <PlayShareModal />
                </IntlProvider>
            </Provider>,
        );
    mount();
    const send = (...actions) => act(async () => actions.forEach((action) => store.dispatch(action)));
    if (teacher) await send(...openWork(), setPlayShare('teacher', { ...shown, work: 'c9#3' }));
    else await send(studentSession(), setPlayShare('student', shown), openPlayShareModal());
    const on = (work) => act(async () => work(mesh));
    const alerts = () => store.getState().scratchGui.alerts.alertsList.map((a) => a.alertId || a.extensionId);
    return { alerts, mesh, mount, on, runtime, send, store };
};
const press = (testId) => act(async () => fireEvent.click(screen.getByTestId(testId)));
const frame = () => screen.queryByTestId('play-share-mesh');
const leaving = () => screen.queryByTestId('play-share-mesh-leave');
const dialog = () => screen.getByRole('dialog');
const connect = async (made, phones = 0) => {
    await press('play-share-mesh-connect');
    await made.on((mesh) => mesh.connected());
    if (phones) await made.on((mesh) => mesh.change({ deviceCount: phones + 1 }));
};

beforeEach(() => {
    window.localStorage.clear();
    mockApi.complete.mockReset().mockResolvedValue(share({ shareId: 's2', meshDomain: 'domain-2' }));
    mockApi.stop.mockReset().mockResolvedValue(null);
});
afterEach(() => jest.useRealTimers());

describe('出すとき（D5・D20）', () => {
    test('メッシュのブロックを使う作品で、QR コードの窓に出す', async () => {
        await setup();
        expect(screen.getByTestId('play-share-mesh-connect')).toHaveTextContent('スマホとメッシュでつなぐ');
    });

    test('メッシュのブロックを使わない作品では出さない', async () => {
        await setup({ opcode: 'event_broadcast' });
        expect(screen.getByTestId('play-share-code')).toBeInTheDocument();
        expect(frame()).toBeNull();
    });

    test('ドメインの無い、前に出した QR コードでは出さない', async () => {
        await setup({ shown: share({ meshDomain: undefined }) });
        expect(frame()).toBeNull();
    });

    test('QR コードを出していない・期限が切れたときは、押すものが無い', async () => {
        await setup({ shown: null });
        expect(frame()).toBeNull();
        cleanup();
        await setup({ shown: share({ expiresAt: later(-1) }) });
        expect(screen.queryByTestId('play-share-mesh-connect')).toBeNull();
    });
});

describe('つなぐ（B1）', () => {
    test('サーバーが返したドメインで待ち、台数とあと何分かを出す', async () => {
        const made = await setup();
        await press('play-share-mesh-connect');
        expect(made.mesh.calls).toEqual(['create domain-1']);
        expect(screen.queryByTestId('play-share-mesh-connect')).toBeNull();
        await made.on((mesh) => mesh.connected());
        expect(frame()).toHaveTextContent('スマホを待っています');
        expect(frame()).toHaveTextContent('あと 35 分');
        await made.on((mesh) => mesh.change({ deviceCount: 3 }));
        expect(frame()).toHaveTextContent('スマホ 2 台とつながっています');
        expect(made.alerts()).toEqual([]);
        await made.on((mesh) => mesh.change({ deviceCount: 1 }));
        expect(frame()).toHaveTextContent('スマホを待っています');
    });

    test('あと何分かは、見ているあいだに減る', async () => {
        jest.useFakeTimers();
        const made = await setup();
        await connect(made);
        await act(async () => jest.advanceTimersByTime(3 * MINUTE));
        expect(frame()).toHaveTextContent('あと 32 分');
    });

    test('窓を閉じてもつながったまま。スマホが来たら、お知らせを 1 度だけ出す（D3・D9）', async () => {
        const made = await setup();
        await connect(made);
        await press('play-share-close');
        expect(made.mesh.calls).toEqual(['create domain-1']);
        await made.on((mesh) => mesh.change({ deviceCount: 2 }));
        expect(made.alerts()).toEqual(['playMeshJoined']);
        await made.send({ type: 'scratch-gui/alerts/CLOSE_ALERTS_WITH_ID', alertId: 'playMeshJoined' });
        await made.on((mesh) => mesh.change({ deviceCount: 3 }));
        expect(made.alerts()).toEqual([]);
        await made.send(openPlayShareModal());
        expect(frame()).toHaveTextContent('スマホ 2 台とつながっています');
    });

    test('つながらなかったら知らせ、もう一度押せる', async () => {
        const made = await setup();
        await press('play-share-mesh-connect');
        await made.on((mesh) => mesh.failed());
        expect(frame()).toHaveTextContent('つながりませんでした');
        expect(made.alerts()).toEqual([]);
        await press('play-share-mesh-connect');
        expect(frame()).not.toHaveTextContent('つながりませんでした');
        await press('play-share-close');
        await made.on((mesh) => mesh.failed());
        expect(made.alerts()).toEqual(['playMeshFailed']);
    });

    test('通信が全部止まって返事が来なければ、15 秒であきらめて知らせる（D13）', async () => {
        jest.useFakeTimers();
        const made = await setup();
        await press('play-share-mesh-connect');
        await act(async () => jest.advanceTimersByTime(14000));
        expect(made.mesh.calls).toEqual(['create domain-1']);
        await act(async () => jest.advanceTimersByTime(1000));
        expect(made.mesh.calls).toEqual(['create domain-1', 'disconnect']);
        expect(frame()).toHaveTextContent('つながりませんでした');
        await press('play-share-mesh-connect');
        await made.on((mesh) => mesh.connected());
        await act(async () => jest.advanceTimersByTime(MINUTE));
        expect(made.mesh.status.state).toBe('connected');
    });

    test('押したボタンが消えても、フォーカスは窓の中に残る（Esc で閉じられる）', async () => {
        const made = await setup();
        const pressFocused = async (testId) => {
            screen.getByTestId(testId).focus();
            await press(testId);
        };
        await pressFocused('play-share-mesh-connect');
        expect(dialog()).toHaveFocus();
        await made.on((mesh) => mesh.connected());
        await pressFocused('play-share-mesh-stop');
        expect(dialog()).toHaveFocus();
    });

    test('つなぐ途中で自分でやめたら、つながらなかったとは言わない', async () => {
        await setup();
        await press('play-share-mesh-connect');
        await press('play-share-mesh-stop');
        expect(frame()).not.toHaveTextContent('つながりませんでした');
    });
});

describe('抜ける確かめ（B3・D7・D19）', () => {
    test('メンバーには、抜けることだけを先に出す。進むと、抜けてからつなぐ', async () => {
        const made = await setup();
        made.mesh.joinNormal(false);
        await press('play-share-mesh-connect');
        expect(made.mesh.calls).toEqual([]);
        expect(leaving()).toHaveTextContent('いまのグループから抜けます');
        expect(leaving()).not.toHaveTextContent('はんの人のメッシュも切れます');
        await press('play-share-mesh-leave-confirm');
        expect(made.mesh.calls).toEqual(['disconnect', 'create domain-1']);
        await made.on((mesh) => mesh.connected());
        expect(frame()).toHaveTextContent('スマホを待っています');
    });

    test('グループを作った生徒には、2 つの文を出す。やめると何も変わらない', async () => {
        const made = await setup();
        made.mesh.joinNormal(true);
        await press('play-share-mesh-connect');
        expect(leaving()).toHaveTextContent('いまのグループから抜けます');
        expect(leaving()).toHaveTextContent('はんの人のメッシュも切れます');
        await press('play-share-mesh-leave-cancel');
        expect(made.mesh.calls).toEqual([]);
        expect(made.mesh.connectionState).toBe('connected');
        expect(screen.getByTestId('play-share-mesh-connect')).toBeInTheDocument();
    });

    test('ボタンは一度に 1 組。Esc は［やめる］と同じで、窓は閉じない', async () => {
        const made = await setup();
        made.mesh.joinNormal(true);
        await press('play-share-mesh-connect');
        expect(frame()).toBeNull();
        expect(screen.queryByTestId('play-share-stop')).toBeNull();
        expect(screen.getByTestId('play-share-mesh-leave-cancel')).toHaveFocus();
        await act(async () => fireEvent.keyDown(document.activeElement, { key: 'Escape', keyCode: 27 }));
        expect(leaving()).toBeNull();
        expect(made.mesh.calls).toEqual([]);
        expect(screen.getByTestId('play-share-stop')).toBeInTheDocument();
        expect(dialog()).toContainElement(document.activeElement);
    });

    test.each([
        ['窓を閉じる', closePlayShareModal()],
        ['ログアウト', clearClassroomSession()],
    ])('確かめている途中の「%s」は、やめるのと同じ', async (_what, action) => {
        const made = await setup();
        made.mesh.joinNormal(true);
        await press('play-share-mesh-connect');
        await made.send(action);
        await made.send(studentSession(), setPlayShare('student', share()), openPlayShareModal());
        expect(made.mesh.calls).toEqual([]);
        expect(screen.getByTestId('play-share-mesh-connect')).toBeInTheDocument();
    });

    test('確かめているあいだに前のグループが終わっても、確かめは残り、進めばつながる', async () => {
        const made = await setup();
        made.mesh.joinNormal(false);
        await press('play-share-mesh-connect');
        await made.on((mesh) => (mesh.connectionState = 'disconnected'));
        expect(leaving()).toHaveTextContent('いまのグループから抜けます');
        await press('play-share-mesh-leave-confirm');
        expect(made.mesh.calls).toEqual(['create domain-1']);
    });
});

describe('切れる所（B4・D8〜D11・D18・D22・D23）', () => {
    const expectCut = (made) => expect(made.mesh.calls).toEqual(['create domain-1', 'disconnect']);
    const expectKept = (made) => expect(made.mesh.calls).toEqual(['create domain-1']);

    test('［つなぐのをやめる］で切れ、もう一度押せる', async () => {
        const made = await setup();
        await connect(made, 1);
        await press('play-share-mesh-stop');
        expectCut(made);
        expect(screen.getByTestId('play-share-mesh-connect')).toBeInTheDocument();
        expect(made.alerts()).toEqual([]);
    });

    test('見せるのをやめると切れる。やめられなかったら、つながったまま', async () => {
        const made = await setup();
        await connect(made, 1);
        mockApi.stop.mockRejectedValueOnce(Object.assign(new Error('x'), { isNetworkError: true }));
        await press('play-share-stop');
        expectKept(made);
        await press('play-share-stop');
        expectCut(made);
    });

    test('QR コードの期限が来ても続き、確かめの画面からやめられる。出し直すと切れる（D10・D11）', async () => {
        const made = await setup();
        await connect(made, 1);
        await made.send(setPlayShare('student', null));
        expect(screen.getByTestId('play-share-confirm')).toBeInTheDocument();
        expect(frame()).toHaveTextContent('スマホ 1 台とつながっています');
        expect(screen.getByTestId('play-share-mesh-stop')).toBeInTheDocument();
        expectKept(made);
        await press('play-share-issue');
        expectCut(made);
        await press('play-share-mesh-connect');
        expect(made.mesh.calls[2]).toBe('create domain-2');
    });

    test.each([
        ['クラスから出る', [clearClassroomSession()]],
        ['別の課題へ移る', [studentSession({ classroomId: 'c2', sessionToken: 'tok2', moved: true })]],
        ['出て、次の生徒が入る', [clearClassroomSession(), studentSession({ seatNumber: 8, sessionToken: 'tok3' })]],
    ])('%s と切れる', async (_what, actions) => {
        const made = await setup();
        await connect(made, 1);
        await press('play-share-close');
        await made.send(...actions);
        expectCut(made);
        expect(made.alerts()).toEqual([]);
    });

    test('つなぐ途中でクラスから出ても、やめる', async () => {
        const made = await setup();
        await press('play-share-mesh-connect');
        await made.send(clearClassroomSession());
        expectCut(made);
    });

    test('画面の幅が変わって窓の部品が作り直されても、クラスから出ると切れる', async () => {
        const made = await setup();
        await connect(made, 1);
        cleanup();
        expectKept(made);
        made.mount();
        expect(frame()).toHaveTextContent('スマホ 1 台とつながっています');
        await made.send(clearClassroomSession());
        expectCut(made);
    });

    test('先生が設定を切にした・席を空けたと分かっただけでは、つながったまま（D10・D23）', async () => {
        const made = await setup();
        await connect(made, 1);
        await made.send(setPlayShareEnabled(false));
        expectKept(made);
    });

    test.each([
        ['timeLimit', '時間が来たので切れました', 'playMeshTimeLimit'],
        ['network', 'メッシュが切れました', 'playMeshLost'],
    ])('切れたら知らせ、いつもの切れたときの表示と重ねない（%s）', async (reason, text, alertId) => {
        const made = await setup();
        // 拡張は、切れたことをいつもの形でも知らせる（vm-listener-hoc.jsx がお知らせにする）
        const lose = async () => {
            await made.send(showExtensionAlert({ extensionId: 'meshV2' }));
            await made.on((mesh) => mesh.end(reason));
        };
        await connect(made, 1);
        await lose();
        expect(frame()).toHaveTextContent(text);
        expect(made.alerts()).toEqual([]);
        await connect(made, 1);
        expect(frame()).not.toHaveTextContent(text);
        await press('play-share-close');
        await lose();
        expect(made.alerts()).toEqual([alertId]);
        await made.send(openPlayShareModal());
        await press('play-share-mesh-connect');
        expect(made.alerts()).toEqual([]);
    });
});

describe('終わったお知らせを残さない', () => {
    test('切れたら「つながりました」を消す', async () => {
        const made = await setup();
        await connect(made);
        await press('play-share-close');
        await made.on((mesh) => mesh.change({ deviceCount: 2 }));
        expect(made.alerts()).toEqual(['playMeshJoined']);
        await made.send(openPlayShareModal());
        await press('play-share-mesh-stop');
        expect(made.alerts()).toEqual([]);
    });

    test('クラスから出たら、前の人の「切れました」を消す', async () => {
        const made = await setup();
        await connect(made, 1);
        await press('play-share-close');
        await made.on((mesh) => mesh.end('timeLimit'));
        expect(made.alerts()).toEqual(['playMeshTimeLimit']);
        await made.send(clearClassroomSession());
        expect(made.alerts()).toEqual([]);
    });
});

describe('生徒の作品を開いた先生', () => {
    test('生徒と同じに、つないで、やめられる', async () => {
        const made = await setup({ teacher: true });
        await connect(made, 1);
        expect(frame()).toHaveTextContent('スマホ 1 台とつながっています');
        await press('play-share-stop');
        expect(made.mesh.calls).toEqual(['create domain-1', 'disconnect']);
    });

    test.each([
        ['ログアウトする', () => [teacherLoggedOut()]],
        ['別の生徒の作品を開く', () => openWork(5)],
    ])('%s と切れる', async (_what, actions) => {
        const made = await setup({ teacher: true });
        await connect(made, 1);
        await made.send(...actions());
        expect(made.mesh.calls).toEqual(['create domain-1', 'disconnect']);
    });

    test('ログインの期限が切れただけなら、つながったまま', async () => {
        const made = await setup({ teacher: true });
        await connect(made, 1);
        await made.send(setTeacherLoggedIn(false));
        expect(made.mesh.calls).toEqual(['create domain-1']);
    });
});
