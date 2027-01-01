/* eslint-env jest */
/**
 * 先生の「課題の状況」パネルの、メッシュの数と、まだつながっていない番号 (#5763)。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomTeacherPanel from '../../../src/containers/classroom-teacher-panel.jsx';
import meshReader from '../../../src/lib/classroom-mesh-reader.js';
import ja from '../../../src/locales/ja.js';
import classroomReducer, {
    classroomInitialState,
    closeTeacherPanel,
    openTeacherPanel,
    setTeacherLoggedIn,
} from '../../../src/reducers/classroom.js';

const mockFetchNodes = jest.fn();
jest.mock('../../../src/lib/classroom-mesh-nodes.js', () => ({
    fetchConnectedNodes: (...args) => mockFetchNodes(...args),
}));

const mockListMembers = jest.fn();
const mockListClassrooms = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        listClassrooms: (...args) => mockListClassrooms(...args),
        listMembers: (...args) => mockListMembers(...args),
        listSubmissions: () => Promise.resolve({ submissions: [] }),
        getLessonProgress: () => Promise.resolve({}),
    },
}));
jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    getCachedTeacherIdToken: () => 'token',
    setCachedTeacherIdToken: () => {},
    getCachedTeacherAuthProvider: () => 'google',
}));
jest.mock('../../../src/lib/teacher-auth.js', () => ({ attemptSilentReauth: jest.fn() }));

// CSS の名前が空になるテストでは、持ち手を押しても動かないので、部品が伝えるものを直接渡す
let mockDraggable;
jest.mock('react-draggable', () => ({
    __esModule: true,
    default: (props) => {
        mockDraggable = props;
        return props.children;
    },
}));

const seat = (n) => `seat-${String(n).padStart(2, '0')}`;
const nodes = (...seats) => seats.map((n) => ({ id: `abcdefs${String(n).padStart(2, '0')}` }));
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const flush = async () => {
    await act(async () => {
        for (let i = 0; i < 12; i++) await Promise.resolve();
    });
};
const nextRead = async () => {
    await act(async () => {
        jest.advanceTimersByTime(30000);
    });
    await flush();
};

const renderPanel = async () => {
    const store = createStore(combineReducers({ scratchGui: combineReducers({ classroom: classroomReducer }) }), {
        scratchGui: {
            classroom: {
                ...classroomInitialState,
                teacherLoggedIn: true,
                teacherPanelOpen: true,
                teacherLastSelection: { classroomId: 'c1', groupId: 'g1' },
            },
        },
    });
    render(
        <IntlProvider locale="ja" messages={ja}>
            <Provider store={store}>
                <ClassroomTeacherPanel />
            </Provider>
        </IntlProvider>,
    );
    await flush();
    await flush();
    return store;
};

const tag = () => screen.queryByTestId('classroom-teacher-panel-mesh');
const box = () => screen.queryByTestId('classroom-teacher-panel-mesh-box');
const numbers = () =>
    screen.queryAllByTestId('classroom-teacher-panel-mesh-missing').map((el) => Number(el.textContent));
const failure = () => screen.queryByTestId('classroom-teacher-panel-mesh-error');

describe('課題の状況パネルのメッシュ (#5763)', () => {
    let classSize;

    beforeEach(() => {
        jest.useFakeTimers();
        window.sessionStorage.clear();
        meshReader.reset();
        classSize = 27;
        mockFetchNodes.mockReset();
        mockListMembers.mockReset();
        mockListMembers.mockImplementation(() =>
            Promise.resolve({
                members: range(1, classSize).map((n) => ({
                    memberId: seat(n),
                    lastActiveAt: new Date().toISOString(),
                })),
            }),
        );
        mockListClassrooms.mockReset();
        mockListClassrooms.mockResolvedValue({
            classrooms: [
                { classroomId: 'c1', studentCount: 40, joinCode: 'ABC234' },
                { classroomId: 'c2', studentCount: 40, joinCode: 'xyz567' },
            ],
        });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('メッシュを使わない授業では、札も枠も出さない (A1)', async () => {
        mockFetchNodes.mockResolvedValue([]);
        await renderPanel();
        expect(mockFetchNodes).toHaveBeenCalledWith('abc234');
        expect(tag()).toBeNull();
        expect(box()).toBeNull();
    });

    test('1 人でもつながると、数の札と、まだの番号を出す (A1)', async () => {
        mockFetchNodes.mockResolvedValue(nodes(...range(1, 13)));
        await renderPanel();
        expect(tag().textContent).toBe('メッシュ 13 / 27');
        expect(tag().previousElementSibling).toBe(screen.getByTestId('classroom-teacher-panel-submitted'));
        expect(box().textContent).toContain('まだメッシュにつながっていない');
        expect(numbers()).toEqual(range(14, 27));
    });

    test('別の課題へ移った生徒だけがつながっていても「使った」とみなし、その生徒は数えない (A1・A4)', async () => {
        const now = new Date().toISOString();
        const row = (n, movedAt) => ({ memberId: seat(n), lastActiveAt: now, movedAt });
        mockListMembers.mockResolvedValue({ members: [row(1, null), row(2, null), row(5, now)] });
        mockFetchNodes.mockResolvedValue(nodes(5));
        await renderPanel();
        expect(tag().textContent).toBe('メッシュ 0 / 2');
        expect(numbers()).toEqual([1, 2]);

        // 戻ってきたら数える
        mockListMembers.mockResolvedValue({ members: [row(1, null), row(2, null), row(5, null)] });
        await nextRead();
        expect(tag().textContent).toBe('メッシュ 1 / 3');
        mockFetchNodes.mockResolvedValue([]);
        await nextRead();
        expect(tag().textContent).toBe('メッシュ 0 / 3');
    });

    test('一度出たら、全員が切れても消えない (A2)', async () => {
        mockFetchNodes.mockResolvedValue(nodes(1));
        await renderPanel();
        mockFetchNodes.mockResolvedValue([]);
        await nextRead();
        expect(tag().textContent).toBe('メッシュ 0 / 27');
    });

    test('出したまま日が変わっても、そのあと全員が切れて消えない (A2)', async () => {
        jest.setSystemTime(new Date('2026-12-07T14:59:45Z')); // 23:59:45 in Japan
        mockFetchNodes.mockResolvedValue(nodes(1));
        await renderPanel();
        await nextRead();
        expect(tag().textContent).toBe('メッシュ 1 / 27');
        mockFetchNodes.mockResolvedValue([]);
        await nextRead();
        expect(tag().textContent).toBe('メッシュ 0 / 27');
    });

    test.each([
        ['メッシュを使わない', () => mockFetchNodes.mockResolvedValue([])],
        ['読めない', () => mockFetchNodes.mockRejectedValue(new Error('down'))],
    ])('次の日に開き直した課題が%sとき、前の日の数を出さない (A1)', async (_, nextDay) => {
        mockFetchNodes.mockResolvedValue(nodes(1));
        const store = await renderPanel();
        expect(tag()).not.toBeNull();
        await act(async () => {
            store.dispatch(closeTeacherPanel());
        });
        jest.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
        nextDay();
        await act(async () => {
            store.dispatch(openTeacherPanel());
        });
        await flush();
        expect(tag()).toBeNull();
        expect(failure()).toBeNull();
    });

    test.each([
        [20, true],
        [21, false],
        [40, false],
    ])('まだの人が %i 人: 番号を全部並べるか = %s (A2)', async (missing, listed) => {
        classSize = 41;
        mockFetchNodes.mockResolvedValue(nodes(...range(missing + 1, 41)));
        await renderPanel();
        if (listed) {
            expect(numbers()).toEqual(range(1, missing));
        } else {
            expect(numbers()).toEqual([]);
            expect(box().textContent).toContain(`${missing} 人`);
            expect(box().textContent).toContain('番号は［いまの様子］で見られます');
        }
    });

    test('全員つながったら「0 人」', async () => {
        mockFetchNodes.mockResolvedValue(nodes(...range(1, 27)));
        await renderPanel();
        expect(tag().textContent).toBe('メッシュ 27 / 27');
        expect(box().textContent).toContain('0 人');
        expect(box().textContent).not.toContain('いまの様子');
    });

    test('読めなかったら前の内容を残して知らせ、直ったら消す (A8)', async () => {
        mockFetchNodes.mockResolvedValue(nodes(1));
        await renderPanel();
        expect(failure()).toBeNull();
        mockFetchNodes.mockRejectedValue(new Error('down'));
        await nextRead();
        expect(tag().textContent).toBe('メッシュ 1 / 27');
        expect(failure().textContent).toBe('メッシュの様子を読めませんでした');
        mockFetchNodes.mockResolvedValue(nodes(1, 2));
        await nextRead();
        expect(tag().textContent).toBe('メッシュ 2 / 27');
        expect(failure()).toBeNull();
    });

    test('メッシュを使っていない授業で読めなくても、何も出さない (A1)', async () => {
        mockFetchNodes.mockRejectedValue(new Error('down'));
        await renderPanel();
        expect(tag()).toBeNull();
        expect(failure()).toBeNull();
    });

    test('別の課題に切り替えると、その課題のメッシュを読み、前の課題の数を残さない (A9)', async () => {
        mockFetchNodes.mockImplementation((domain) => Promise.resolve(domain === 'abc234' ? nodes(1) : []));
        await renderPanel();
        expect(tag()).not.toBeNull();
        fireEvent.change(screen.getByTestId('classroom-teacher-panel-assignment'), { target: { value: 'c2' } });
        await flush();
        expect(mockFetchNodes).toHaveBeenLastCalledWith('xyz567');
        expect(tag()).toBeNull();
        await nextRead();
        expect(mockFetchNodes.mock.calls.filter(([domain]) => domain === 'abc234')).toHaveLength(1);
    });

    test('↻ を押すと、メッシュもすぐ読み直す', async () => {
        mockFetchNodes.mockResolvedValue(nodes(1));
        await renderPanel();
        mockFetchNodes.mockResolvedValue(nodes(1, 2, 3));
        fireEvent.click(screen.getByTestId('classroom-teacher-panel-refresh'));
        await flush();
        expect(tag().textContent).toBe('メッシュ 3 / 27');
    });

    test('ログアウトすると読むのをやめる (A9)', async () => {
        mockFetchNodes.mockResolvedValue(nodes(1));
        const store = await renderPanel();
        await act(async () => {
            store.dispatch(setTeacherLoggedIn(false));
        });
        await nextRead();
        await nextRead();
        expect(mockFetchNodes).toHaveBeenCalledTimes(1);
    });

    describe('メッシュが届いて、パネルが低くなったとき (1300×600)', () => {
        const KEY = 'smalruby:classroomTeacherPanelPosition';
        const original = HTMLElement.prototype.getBoundingClientRect;
        const screenSize = { width: window.innerWidth, height: window.innerHeight };
        let sendNodes;

        // メッシュの枠が出るまでは 544px まで伸び、出ると 462px までになる (classroom-teacher-panel.css)
        beforeEach(() => {
            window.innerWidth = 1300;
            window.innerHeight = 600;
            window.localStorage.removeItem(KEY);
            HTMLElement.prototype.getBoundingClientRect = function () {
                if (this.dataset.testid !== 'classroom-teacher-panel') return original.call(this);
                return { width: 280, height: box() ? 462 : 544 };
            };
            mockFetchNodes.mockReturnValue(
                new Promise((resolve) => {
                    sendNodes = () => resolve(nodes(...range(1, 13)));
                }),
            );
        });

        afterEach(() => {
            HTMLElement.prototype.getBoundingClientRect = original;
            window.innerWidth = screenSize.width;
            window.innerHeight = screenSize.height;
            window.localStorage.removeItem(KEY);
        });

        const panelTop = () => mockDraggable.position.y;
        const meshArrives = async () => {
            sendNodes();
            await flush();
        };
        // react-draggable は、動かさずに放しても onStop を呼ぶ
        const release = (place) => act(() => mockDraggable.onStop({}, place));
        const dragTo = (place) => {
            act(() => mockDraggable.onDrag({}, { ...place, deltaX: -100, deltaY: 0 }));
            release(place);
        };

        test('画面に収めるために上げた分を戻し、ステージの上のボタンをふさがない', async () => {
            await renderPanel();
            expect(panelTop()).toBe(56);
            await meshArrives();
            expect(panelTop()).toBe(138);
        });

        test('先生が動かした位置は、変えない', async () => {
            await renderPanel();
            dragTo({ x: 900, y: 56 });
            await meshArrives();
            expect(mockDraggable.position).toEqual({ x: 900, y: 56 });
            expect(JSON.parse(window.localStorage.getItem(KEY))).toEqual({ x: 900, y: 56 });
        });

        test('↻ などヘッダーを押しただけでは、上げた位置を覚えない', async () => {
            await renderPanel();
            release(mockDraggable.position);
            expect(window.localStorage.getItem(KEY)).toBeNull();
            await meshArrives();
            expect(panelTop()).toBe(138);
        });
    });
});
