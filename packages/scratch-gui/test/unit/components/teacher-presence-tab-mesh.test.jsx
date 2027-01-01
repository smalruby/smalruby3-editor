/* eslint-env jest */
/**
 * クラスの［いまの様子］の席の「未接続」の札と、メッシュの数 (#5764)。
 */
import '@testing-library/jest-dom';
import { act, render, screen, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherPresenceTab from '../../../src/components/classroom-modal/teacher-presence-tab.jsx';
import useClassroomMeshStatus from '../../../src/containers/use-classroom-mesh-status.js';
import meshReader from '../../../src/lib/classroom-mesh-reader.js';
import { clearTeacherSession } from '../../../src/lib/classroom-teacher-session.js';
import ja from '../../../src/locales/ja.js';

const mockFetchNodes = jest.fn();
jest.mock('../../../src/lib/classroom-mesh-nodes.js', () => ({
    fetchConnectedNodes: (...args) => mockFetchNodes(...args),
}));

const CHAT = { classroomId: 'c1', assignmentName: 'チャット', joinCode: 'ABC234' };
const QUIZ = { classroomId: 'c2', assignmentName: 'クイズ', joinCode: 'xyz567' };
const CLOSED = { classroomId: 'c3', assignmentName: 'だれも開いていない', joinCode: 'mno345' };

const nodes = (...seats) => seats.map((n) => ({ id: `abcdefs${String(n).padStart(2, '0')}` }));
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const open = (classroom, ...seats) =>
    seats.map((seatNumber) => ({
        seatNumber,
        classroomId: classroom.classroomId,
        lastActiveAt: new Date().toISOString(),
    }));

const flush = async () => {
    await act(async () => {
        for (let i = 0; i < 12; i++) await Promise.resolve();
    });
};
const pass = async (ms) => {
    await act(async () => {
        jest.advanceTimersByTime(ms);
    });
    await flush();
};
const setVisibility = async (state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await flush();
};

const tabOf = (seats, extra = null) => (
    <IntlProvider locale="ja" messages={ja}>
        <TeacherPresenceTab classrooms={[CHAT, QUIZ, CLOSED]} seats={seats} studentCount={40} onOpenSeat={() => {}} />
        {extra}
    </IntlProvider>
);
const renderTab = async (seats, extra) => {
    const result = render(tabOf(seats, extra));
    await flush();
    return {
        ...result,
        show: async (next) => {
            result.rerender(tabOf(next, extra));
            await flush();
        },
    };
};

const count = () => screen.queryByTestId('classroom-board-now-mesh');
const legend = () => screen.queryByTestId('classroom-board-now-legend-mesh');
const failure = () => screen.queryByTestId('classroom-board-now-mesh-failed');
const seat = (n) => screen.getByTestId(`classroom-board-now-seat-${n}`);
const tagged = () => range(1, 40).filter((n) => seat(n).textContent.includes('未接続'));
/** domain -> connected seats, or null when it cannot be read. */
const meshOf = (byDomain) =>
    mockFetchNodes.mockImplementation((domain) =>
        byDomain[domain] === null
            ? Promise.reject(new Error('down'))
            : Promise.resolve(nodes(...(byDomain[domain] || []))),
    );

describe('［いまの様子］のメッシュ (#5764)', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        window.sessionStorage.clear();
        meshReader.reset();
        mockFetchNodes.mockReset();
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('つながっていない席だけに札を付け、数と凡例を出す (A11)', async () => {
        meshOf({ abc234: [1, 3] });
        await renderTab(open(CHAT, 1, 2, 3, 5));
        expect(tagged()).toEqual([2, 5]);
        expect(count().textContent).toBe('メッシュ 2 / 4');
        expect(legend().textContent).toBe('未接続= メッシュにまだつながっていない');
        expect(seat(4).textContent).toContain('—');
        expect(failure()).toBeNull();
    });

    test('番号だけを見せる幅でも、読み上げと title は「出席番号NN」(#6003)', async () => {
        meshOf({ abc234: [1] });
        await renderTab(open(CHAT, 1, 2));
        expect(screen.getByRole('button', { name: /^出席番号02\s*未接続\s*チャット$/ })).toBe(seat(2));
        expect(seat(2)).toHaveAttribute('title', '出席番号02 チャット');
        expect(seat(4)).toHaveAttribute('title', '出席番号04');
        [2, 4].forEach((n) => {
            expect(within(seat(n)).getByText(`出席番号0${n}`)).not.toHaveAttribute('aria-hidden');
            expect(within(seat(n)).getByText(String(n))).toHaveAttribute('aria-hidden', 'true');
        });
    });

    test('メッシュを使っていなければ、札も数も凡例も出さない (A11)', async () => {
        meshOf({});
        await renderTab(open(CHAT, 1, 2));
        expect(mockFetchNodes).toHaveBeenCalledWith('abc234');
        expect(tagged()).toEqual([]);
        expect(count()).toBeNull();
        expect(legend()).toBeNull();
    });

    test('先生だけがつないでいるあいだは、何も出さない', async () => {
        mockFetchNodes.mockResolvedValue([{ id: 'abcdef01', isHost: true }]);
        await renderTab(open(CHAT, 1, 2));
        expect(mockFetchNodes).toHaveBeenCalledTimes(1);
        expect(count()).toBeNull();
    });

    test('課題が 2 つで片方だけメッシュなら、その課題の席だけを数える (A11)', async () => {
        meshOf({ abc234: [1] });
        await renderTab([...open(CHAT, 1, 2), ...open(QUIZ, 8, 9)]);
        expect(tagged()).toEqual([2]);
        expect(count().textContent).toBe('メッシュ 1 / 2');
    });

    test('2 つともメッシュなら合わせる。前の課題のメッシュに残っていても、席に出ている課題で見る', async () => {
        meshOf({ abc234: [1, 8], xyz567: [9] });
        await renderTab([...open(CHAT, 1, 2), ...open(QUIZ, 8, 9)]);
        expect(tagged()).toEqual([2, 8]);
        expect(count().textContent).toBe('メッシュ 2 / 4');
    });

    test('つながっている生徒が 1 時間たって「—」になっても、ほかの席の札は出る', async () => {
        meshOf({ abc234: [1] });
        await renderTab(open(CHAT, 2));
        expect(tagged()).toEqual([2]);
        expect(count().textContent).toBe('メッシュ 0 / 1');
    });

    test('先生のパソコンの時計が 2 時間進んでいても、席に出ていれば数える (A5)', async () => {
        const seats = open(CHAT, 1, 2);
        jest.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
        meshOf({ abc234: [1] });
        await renderTab(seats);
        expect(tagged()).toEqual([2]);
        expect(count().textContent).toBe('メッシュ 1 / 2');
    });

    test('一度出たら、全員が切れても消えない (A2)', async () => {
        meshOf({ abc234: [1] });
        await renderTab(open(CHAT, 1, 2));
        meshOf({});
        await pass(30000);
        expect(count().textContent).toBe('メッシュ 0 / 2');
        expect(tagged()).toEqual([1, 2]);
    });

    test('読めなかったら前の内容を残して知らせ、直ったら消す (A8)', async () => {
        meshOf({ abc234: [1] });
        await renderTab(open(CHAT, 1, 2));
        meshOf({ abc234: null });
        await pass(30000);
        expect(count().textContent).toBe('メッシュ 1 / 2');
        expect(tagged()).toEqual([2]);
        expect(failure().textContent).toBe('メッシュの様子を読めませんでした');
        meshOf({ abc234: [1, 2] });
        await pass(30000);
        expect(count().textContent).toBe('メッシュ 2 / 2');
        expect(failure()).toBeNull();
    });

    test('メッシュを使っていない課題を読めなくても、何も出さない', async () => {
        meshOf({ abc234: null });
        await renderTab(open(CHAT, 1));
        expect(mockFetchNodes).toHaveBeenCalledTimes(1);
        expect(count()).toBeNull();
        expect(failure()).toBeNull();
    });

    test('メッシュを使った課題をまだ読めていないあいだは、一部だけの数を出さない (A8)', async () => {
        meshOf({ abc234: [1], xyz567: [8] });
        const first = await renderTab([...open(CHAT, 1), ...open(QUIZ, 8)]);
        first.unmount();
        const seen = { ...window.sessionStorage };
        meshReader.reset();
        Object.entries(seen).forEach(([key, value]) => window.sessionStorage.setItem(key, value));
        meshOf({ abc234: [1], xyz567: null });
        await renderTab([...open(CHAT, 1, 2), ...open(QUIZ, 8)]);
        expect(count().textContent).toBe('メッシュ - / -');
        expect(tagged()).toEqual([2]);
        expect(failure()).not.toBeNull();
    });

    test('次の日に、前の日の内容を出さない (A1)', async () => {
        meshOf({ abc234: [1] });
        const tab = await renderTab(open(CHAT, 1, 2));
        expect(count()).not.toBeNull();
        tab.unmount();
        jest.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
        meshOf({ abc234: null });
        await renderTab(open(CHAT, 1, 2));
        expect(count()).toBeNull();
        expect(tagged()).toEqual([]);
    });

    test('出したまま日が変わっても、そのあと全員が切れて消えない (A2)', async () => {
        jest.setSystemTime(new Date('2026-12-07T14:59:45Z')); // 23:59:45 in Japan
        meshOf({ abc234: [1] });
        await renderTab(open(CHAT, 1, 2));
        await pass(30000);
        expect(count().textContent).toBe('メッシュ 1 / 2');
        meshOf({});
        await pass(30000);
        expect(count().textContent).toBe('メッシュ 0 / 2');
    });

    test('席に出ている課題だけを、30 秒に 1 回読む (A9)', async () => {
        meshOf({ abc234: [1] });
        const tab = await renderTab(open(CHAT, 1));
        expect(mockFetchNodes.mock.calls).toEqual([['abc234']]);
        await tab.show([...open(CHAT, 1), ...open(QUIZ, 8)]);
        expect(mockFetchNodes.mock.calls).toEqual([['abc234'], ['xyz567']]);
        await tab.show(open(QUIZ, 1, 8));
        await pass(30000);
        expect(mockFetchNodes.mock.calls).toEqual([['abc234'], ['xyz567'], ['xyz567']]);
    });

    test('席を読む前と、だれも開いていないときは、読まない (A9)', async () => {
        const tab = await renderTab(null);
        await tab.show([]);
        await pass(30000);
        expect(mockFetchNodes).not.toHaveBeenCalled();
    });

    test('パネルで同じ課題を見ていても、30 秒に 1 回 (A9)', async () => {
        meshOf({ abc234: [1] });
        const Panel = () => {
            useClassroomMeshStatus({ active: true, classroom: CHAT, members: [] });
            return null;
        };
        await renderTab(open(CHAT, 1), <Panel />);
        expect(count()).not.toBeNull();
        expect(mockFetchNodes).toHaveBeenCalledTimes(1);
        await pass(30000);
        expect(mockFetchNodes).toHaveBeenCalledTimes(2);
    });

    test('ブラウザのタブを隠すと止め、戻すと読み、閉じると止める (A9)', async () => {
        meshOf({ abc234: [1] });
        const tab = await renderTab(open(CHAT, 1));
        await setVisibility('hidden');
        await pass(90000);
        expect(mockFetchNodes).toHaveBeenCalledTimes(1);
        await setVisibility('visible');
        expect(mockFetchNodes).toHaveBeenCalledTimes(2);
        tab.unmount();
        await pass(90000);
        expect(mockFetchNodes).toHaveBeenCalledTimes(2);
    });

    test('ログアウトすると、読むのをやめて、読んだ内容を消す (A9)', async () => {
        meshOf({ abc234: [1] });
        await renderTab(open(CHAT, 1, 2));
        expect(count()).not.toBeNull();
        await act(async () => clearTeacherSession());
        await pass(90000);
        expect(count()).toBeNull();
        expect(mockFetchNodes).toHaveBeenCalledTimes(1);
    });

    test.each([0, 1, 10, 20, 21, 40])('まだの人が %i 人でも、全部の席に札が付く (A12)', async (missing) => {
        meshOf({ abc234: range(missing + 1, 40) });
        if (missing === 40)
            window.sessionStorage.setItem(
                'smalruby:classroomMeshSeen',
                JSON.stringify({ c1: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10) }),
            );
        await renderTab(open(CHAT, ...range(1, 40)));
        expect(tagged()).toEqual(range(1, missing));
        expect(count().textContent).toBe(`メッシュ ${40 - missing} / 40`);
    });
});
