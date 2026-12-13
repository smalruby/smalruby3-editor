/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
// eslint-disable-next-line import/first
import KoshienMockPanel from '../../../src/components/koshien-mock-panel/koshien-mock-panel.jsx';

const renderPanel = (props) =>
    render(
        <IntlProvider locale="en">
            <KoshienMockPanel onClose={jest.fn()} onGreenFlag={jest.fn()} onStopAll={jest.fn()} {...props} />
        </IntlProvider>,
    );

const fakeSnapshot = () => ({
    connected: true,
    playerName: 'p1',
    side: 1,
    strategy: 'goal',
    finished: false,
    myMap: Array.from({ length: 3 }, () => [-1, -1, -1]),
    game: {
        mapId: 'meadow',
        turn: 3,
        over: false,
        goal: [1, 1],
        rows: ['222', '203', '211'],
        events: [],
        pawns: [
            {
                side: 1,
                isUser: true,
                name: 'p1',
                x: 1,
                y: 1,
                score: 30,
                status: 'playing',
                dynamiteLeft: 2,
                bombLeft: 1,
                actionsUsed: 1,
                actionsLimit: 2,
                canMove: true,
                inWater: false,
                walkCount: 2,
                message: '',
                level: 4,
            },
            {
                side: 2,
                isUser: false,
                name: 'rival',
                x: 1,
                y: 1,
                score: 10,
                status: 'playing',
                dynamiteLeft: 2,
                bombLeft: 2,
                actionsUsed: 0,
                actionsLimit: 2,
                canMove: true,
                inWater: false,
                walkCount: 0,
                message: '',
                level: 4,
            },
        ],
        fiend: { x: 1, y: 1, prev_x: 1, prev_y: 1, state: 'normal', kill_player: 'none', killed: false },
    },
    journal: [
        { turn: 1, kind: 'action', text: 'マップ取得 (1:1)' },
        { turn: 1, kind: 'error', text: '移動: このターンではもう行動できません' },
    ],
});

describe('KoshienMockPanel', () => {
    test('shows a hint before the AI connects', () => {
        const { getByTestId, queryByTestId } = renderPanel({ snapshot: null });
        expect(getByTestId('koshien-mock-panel')).toBeInTheDocument();
        expect(getByTestId('koshien-mock-panel-not-connected')).toBeInTheDocument();
        expect(queryByTestId('koshien-mock-panel-canvas')).not.toBeInTheDocument();
    });

    test('shows the board, turn, both pawns and the journal once connected', () => {
        const { getByTestId } = renderPanel({ snapshot: fakeSnapshot() });
        expect(getByTestId('koshien-mock-panel-canvas')).toBeInTheDocument();
        expect(getByTestId('koshien-mock-panel-turn')).toHaveTextContent('3 / 50');
        expect(getByTestId('koshien-mock-panel-me')).toHaveTextContent('p1');
        expect(getByTestId('koshien-mock-panel-rival')).toHaveTextContent('goal');
        const journal = getByTestId('koshien-mock-panel-journal');
        expect(journal).toHaveTextContent('マップ取得');
        expect(journal).toHaveTextContent('もう行動できません');
    });

    test('the close button calls onClose', () => {
        const onClose = jest.fn();
        const { getByTestId } = renderPanel({ snapshot: fakeSnapshot(), onClose });
        fireEvent.click(getByTestId('koshien-mock-panel-close'));
        expect(onClose).toHaveBeenCalled();
    });

    test('the toggle button collapses the body', () => {
        const { getByTestId, queryByTestId } = renderPanel({ snapshot: fakeSnapshot() });
        fireEvent.click(getByTestId('koshien-mock-panel-toggle'));
        expect(queryByTestId('koshien-mock-panel-canvas')).not.toBeInTheDocument();
        fireEvent.click(getByTestId('koshien-mock-panel-toggle'));
        expect(queryByTestId('koshien-mock-panel-canvas')).toBeInTheDocument();
    });

    test('the log expand button hides the pawn cards and restores them', () => {
        const { getByTestId, queryByTestId } = renderPanel({ snapshot: fakeSnapshot() });
        expect(getByTestId('koshien-mock-panel-me')).toBeInTheDocument();
        fireEvent.click(getByTestId('koshien-mock-panel-log-toggle'));
        expect(queryByTestId('koshien-mock-panel-me')).not.toBeInTheDocument();
        expect(queryByTestId('koshien-mock-panel-rival')).not.toBeInTheDocument();
        // The view switch, the turn and the log all stay visible.
        expect(getByTestId('koshien-mock-panel-view-all')).toBeInTheDocument();
        expect(getByTestId('koshien-mock-panel-turn')).toBeInTheDocument();
        expect(getByTestId('koshien-mock-panel-journal')).toBeInTheDocument();
        fireEvent.click(getByTestId('koshien-mock-panel-log-toggle'));
        expect(getByTestId('koshien-mock-panel-me')).toBeInTheDocument();
    });

    test('the green flag / stop buttons call their handlers and survive log mode', () => {
        const onGreenFlag = jest.fn();
        const onStopAll = jest.fn();
        const { getByTestId } = renderPanel({ snapshot: fakeSnapshot(), onGreenFlag, onStopAll });
        fireEvent.click(getByTestId('koshien-mock-panel-green-flag'));
        expect(onGreenFlag).toHaveBeenCalled();
        fireEvent.click(getByTestId('koshien-mock-panel-stop-all'));
        expect(onStopAll).toHaveBeenCalled();
        // Still there in the expanded-log layout.
        fireEvent.click(getByTestId('koshien-mock-panel-log-toggle'));
        expect(getByTestId('koshien-mock-panel-green-flag')).toBeInTheDocument();
        expect(getByTestId('koshien-mock-panel-stop-all')).toBeInTheDocument();
    });

    test('hovering a cell shows its tooltip after a beat and hides it after leaving', () => {
        jest.useFakeTimers();
        try {
            const { getByTestId, queryByTestId } = renderPanel({ snapshot: fakeSnapshot() });
            const canvas = getByTestId('koshien-mock-panel-canvas');
            // Cell (1,1): jsdom rects sit at 0,0, so client 30,30 / 22px tiles = 1,1.
            fireEvent.mouseMove(canvas, { clientX: 30, clientY: 30 });
            expect(queryByTestId('koshien-mock-panel-tip')).not.toBeInTheDocument();
            act(() => jest.advanceTimersByTime(350));
            const tip = getByTestId('koshien-mock-panel-tip');
            expect(tip).toHaveTextContent('1:1');
            expect(tip).toHaveTextContent('0'); // map value (space)
            fireEvent.mouseLeave(canvas);
            expect(getByTestId('koshien-mock-panel-tip')).toBeInTheDocument(); // lingers
            act(() => jest.advanceTimersByTime(350));
            expect(queryByTestId('koshien-mock-panel-tip')).not.toBeInTheDocument();
        } finally {
            jest.useRealTimers();
        }
    });

    test('stops auto-scrolling the journal once the game is over', () => {
        const tree = (snapshot) => (
            <IntlProvider locale="en">
                <KoshienMockPanel
                    onClose={jest.fn()}
                    onGreenFlag={jest.fn()}
                    onStopAll={jest.fn()}
                    snapshot={snapshot}
                />
            </IntlProvider>
        );
        const { getByTestId, rerender } = render(tree(fakeSnapshot()));
        const journal = getByTestId('koshien-mock-panel-journal');
        let scrollWrites = 0;
        Object.defineProperty(journal, 'scrollTop', {
            configurable: true,
            get: () => 0,
            set: () => {
                scrollWrites += 1;
            },
        });
        Object.defineProperty(journal, 'scrollHeight', { configurable: true, get: () => 999 });

        // A running-game snapshot update still auto-scrolls to the newest entry.
        rerender(tree(fakeSnapshot()));
        expect(scrollWrites).toBeGreaterThan(0);

        // After game over, snapshot updates must not force the journal to the bottom,
        // so the user can scroll up and read the full log.
        scrollWrites = 0;
        const over = fakeSnapshot();
        over.game.over = true;
        rerender(tree(over));
        expect(scrollWrites).toBe(0);

        // Starting a new game (over back to false) resumes auto-scrolling.
        rerender(tree(fakeSnapshot()));
        expect(scrollWrites).toBeGreaterThan(0);
    });

    test('shows the player as stopped by an error after the AI was halted', () => {
        const { getByTestId, rerender } = renderPanel({ snapshot: fakeSnapshot() });
        expect(getByTestId('koshien-mock-panel-me')).toHaveTextContent('playing');

        const halted = fakeSnapshot();
        halted.halted = true;
        rerender(
            <IntlProvider locale="en">
                <KoshienMockPanel
                    onClose={jest.fn()}
                    onGreenFlag={jest.fn()}
                    onStopAll={jest.fn()}
                    snapshot={halted}
                />
            </IntlProvider>,
        );
        expect(getByTestId('koshien-mock-panel-me')).toHaveTextContent('stopped by an error');
        expect(getByTestId('koshien-mock-panel-me')).not.toHaveTextContent('playing');
        // Only the user's AI was stopped; the rival keeps its own status.
        expect(getByTestId('koshien-mock-panel-rival')).toHaveTextContent('playing');
    });

    test('a halted AI that already reached the goal keeps its status', () => {
        const snapshot = fakeSnapshot();
        snapshot.halted = true;
        snapshot.game.pawns[0].status = 'completed';
        const { getByTestId } = renderPanel({ snapshot });
        expect(getByTestId('koshien-mock-panel-me')).toHaveTextContent('GOAL!');
    });

    test('the all / my-AI view switch renders and toggles without crashing', () => {
        const { getByTestId } = renderPanel({ snapshot: fakeSnapshot() });
        expect(getByTestId('koshien-mock-panel-view-all')).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(getByTestId('koshien-mock-panel-view-mine'));
        expect(getByTestId('koshien-mock-panel-view-mine')).toHaveAttribute('aria-pressed', 'true');
        expect(getByTestId('koshien-mock-panel-view-all')).toHaveAttribute('aria-pressed', 'false');
        expect(getByTestId('koshien-mock-panel-canvas')).toBeInTheDocument();
        fireEvent.click(getByTestId('koshien-mock-panel-view-all'));
        expect(getByTestId('koshien-mock-panel-view-all')).toHaveAttribute('aria-pressed', 'true');
    });
});
