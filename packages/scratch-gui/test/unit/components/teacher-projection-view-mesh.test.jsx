/* eslint-env jest */
/**
 * 映す画面の［メッシュの様子］(#5765)。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherPresenceTab from '../../../src/components/classroom-modal/teacher-presence-tab.jsx';
import TeacherProjectionView from '../../../src/components/classroom-modal/teacher-projection-view.jsx';
import useClassroomMeshStatus from '../../../src/containers/use-classroom-mesh-status.js';
import meshReader from '../../../src/lib/classroom-mesh-reader.js';
import ja from '../../../src/locales/ja.js';
import TeacherEscapeScope from '../../helpers/teacher-escape-scope.jsx';

const mockFetchNodes = jest.fn();
jest.mock('../../../src/lib/classroom-mesh-nodes.js', () => ({
    fetchConnectedNodes: (...args) => mockFetchNodes(...args),
}));

const CHAT = {
    classroomId: 'c1',
    className: '技術',
    assignmentName: 'チャット',
    joinCode: 'ABC234',
    studentCount: 40,
};

const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
const nodes = (seats) => seats.map((n) => ({ id: `abcdefs${String(n).padStart(2, '0')}` }));
const membersOf = (seats) =>
    seats.map((n) => ({
        memberId: `seat-${String(n).padStart(2, '0')}`,
        displayName: `なまえ${n}`,
        lastActiveAt: new Date().toISOString(),
    }));
const connect = (seats) => mockFetchNodes.mockImplementation(() => Promise.resolve(nodes(seats)));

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
const show = async (members, extra = null) => {
    const result = render(
        <IntlProvider locale="ja" messages={ja}>
            <TeacherEscapeScope>
                <TeacherProjectionView classroom={CHAT} members={members} onClose={() => {}} />
                {extra}
            </TeacherEscapeScope>
        </IntlProvider>,
    );
    await flush();
    return result;
};

const button = () => screen.queryByTestId('classroom-projection-mesh-button');
const box = () => screen.queryByTestId('classroom-projection-mesh');
const numbers = () => screen.queryAllByTestId('classroom-projection-mesh-missing').map((n) => Number(n.textContent));

describe('映す画面の［メッシュの様子］(#5765)', () => {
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

    test('押したときだけ、数とまだの番号を出し、もう一度押すと消える (A6)', async () => {
        connect([1, 3]);
        await show(membersOf([1, 2, 3, 5]));
        expect(box()).toBeNull();
        expect(button().getAttribute('aria-pressed')).toBe('false');
        expect(document.activeElement).toBe(screen.getByTestId('classroom-projection-close'));

        fireEvent.click(button());
        expect(button().getAttribute('aria-pressed')).toBe('true');
        expect(box().textContent).toContain('メッシュ 2 / 4');
        expect(box().textContent).toContain('まだつながっていない番号');
        expect(numbers()).toEqual([2, 5]);
        expect(screen.getByTestId('classroom-projection').textContent).not.toContain('なまえ');

        fireEvent.click(button());
        expect(box()).toBeNull();
    });

    test('閉じて開き直すと、また出ていない (A6)', async () => {
        connect([1]);
        const { unmount } = await show(membersOf([1, 2]));
        fireEvent.click(button());
        expect(box()).not.toBeNull();
        unmount();
        await show(membersOf([1, 2]));
        expect(button()).not.toBeNull();
        expect(box()).toBeNull();
    });

    test('映したまま次の日になったら、その日は押すまで出さない (A6)', async () => {
        const seats = membersOf([1, 2]);
        connect([1]);
        await show(seats);
        fireEvent.click(button());
        expect(box()).not.toBeNull();

        connect([]);
        await act(async () => {
            jest.advanceTimersByTime(24 * 60 * 60 * 1000);
        });
        await flush();
        await nextRead();
        expect(button()).toBeNull();
        connect([1]);
        await nextRead();
        expect(button().getAttribute('aria-pressed')).toBe('false');
        expect(box()).toBeNull();
    });

    test('メッシュを使わない授業では、ボタンも出さない (A1)', async () => {
        connect([]);
        await show(membersOf([1, 2]));
        expect(mockFetchNodes).toHaveBeenCalledWith('abc234');
        expect(button()).toBeNull();
    });

    test('別の課題へ移った生徒は、つながったままでも数えないが、「使った」とはみなす (A1・A4)', async () => {
        connect([5]);
        const [one, two, five] = membersOf([1, 2, 5]);
        await show([one, two, { ...five, movedAt: new Date().toISOString() }]);
        fireEvent.click(button());
        expect(box().textContent).toContain('メッシュ 0 / 2');
        expect(numbers()).toEqual([1, 2]);
    });

    test.each([
        [0, '0 人'],
        [1, null],
        [20, null],
        [21, '21 人'],
        [40, '40 人'],
    ])('まだが %i 人: 20 人まで番号、21 人からと 0 人は人数 (A2)', async (count, people) => {
        connect([1]);
        await show(membersOf(range(1, 40)));
        fireEvent.click(button());
        connect(range(count + 1, 40));
        await nextRead();
        expect(box().textContent).toContain(`メッシュ ${40 - count} / 40`);
        expect(numbers()).toEqual(people ? [] : range(1, count));
        if (people) expect(box().textContent).toContain(`まだつながっていない人${people}`);
    });

    test('読めなかったときは前の内容を残し、小さく知らせる (A8)', async () => {
        connect([1]);
        await show(membersOf([1, 2]));
        mockFetchNodes.mockImplementation(() => Promise.reject(new Error('down')));
        await nextRead();
        const failed = () => screen.queryByTestId('classroom-projection-mesh-failed');
        expect(failed()).toBeNull();
        fireEvent.click(button());
        expect(numbers()).toEqual([2]);
        expect(failed().textContent).toBe('メッシュの様子を読めませんでした');
        connect([1, 2]);
        await nextRead();
        expect(failed()).toBeNull();
        expect(numbers()).toEqual([]);
    });

    test('パネル・［いまの様子］・映す画面で同じ課題を見ても、30 秒に 1 回だけ読む (A9)', async () => {
        const Panel = () => {
            useClassroomMeshStatus({ active: true, classroom: CHAT, members: [] });
            return null;
        };
        connect([1]);
        const seats = [{ seatNumber: 1, classroomId: 'c1', lastActiveAt: new Date().toISOString() }];
        await show(
            membersOf([1, 2]),
            <>
                <Panel />
                <TeacherPresenceTab classrooms={[CHAT]} seats={seats} studentCount={40} onOpenSeat={() => {}} />
            </>,
        );
        fireEvent.click(button());
        expect(mockFetchNodes).toHaveBeenCalledTimes(1);
        await nextRead();
        expect(mockFetchNodes).toHaveBeenCalledTimes(2);
    });
});
