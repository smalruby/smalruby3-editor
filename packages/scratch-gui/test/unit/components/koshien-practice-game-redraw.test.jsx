/* eslint-env jest */
// When the board of the practice game is drawn (components/koshien-practice-game/, #4203): back on the code tab
// after running the AI on the Japanese tab, the game mounts again with a game. It must not draw before the body
// is measured, and a draw waiting for the sprites must not draw later with the cell size of an older render
// (the board was drawn as the top left 5×5 cells, magnified).
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { drawGame } from '../../../src/components/koshien-mock-panel/koshien-mock-panel.jsx';
import KoshienPracticeGame from '../../../src/components/koshien-practice-game/koshien-practice-game.jsx';

// a sprite still loading (the first draw of the board loads them)
const mockSprite = new EventTarget();
mockSprite.complete = false;

jest.mock('../../../src/components/koshien-mock-panel/koshien-mock-panel.jsx', () => {
    const actual = jest.requireActual('../../../src/components/koshien-mock-panel/koshien-mock-panel.jsx');
    return {
        ...actual,
        drawGame: jest.fn(),
        getSprites: () => ({ a: mockSprite }),
    };
});

const snapshot = {
    connected: true,
    strategy: 'goal',
    myMap: Array.from({ length: 3 }, () => [-1, -1, -1]),
    game: {
        turn: 3,
        over: true,
        goal: [1, 1],
        rows: ['222', '203', '211'],
        pawns: [
            { side: 1, isUser: true, name: 'p1', x: 1, y: 1, score: 30, status: 'completed', actionsUsed: 0 },
            { side: 2, isUser: false, name: 'rival', x: 2, y: 2, score: 10, status: 'playing', actionsUsed: 0 },
        ],
        fiend: null,
    },
    journal: [],
};

describe('KoshienPracticeGame: drawing the board (#4203)', () => {
    const proto = window.HTMLElement.prototype;
    let saved;
    let size;
    let observers;

    beforeEach(() => {
        drawGame.mockClear();
        size = { width: 0, height: 0 };
        observers = [];
        saved = ['clientWidth', 'clientHeight', 'offsetHeight'].map((key) => [
            key,
            Object.getOwnPropertyDescriptor(proto, key),
        ]);
        Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => size.width });
        Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => size.height });
        Object.defineProperty(proto, 'offsetHeight', { configurable: true, get: () => 20 });
        global.ResizeObserver = class {
            constructor (callback) {
                this.callback = callback;
                observers.push(this);
            }
            observe () {}
            disconnect () {}
        };
    });

    afterEach(() => {
        saved.forEach(([key, desc]) => {
            if (desc) Object.defineProperty(proto, key, desc);
            else delete proto[key];
        });
        delete global.ResizeObserver;
    });

    const resize = (width, height) => {
        size = { width, height };
        act(() => observers.forEach((observer) => observer.callback([])));
    };

    const lastTile = () => drawGame.mock.calls[drawGame.mock.calls.length - 1][4];

    test('does not draw while the body has no size, and draws once it has one', () => {
        render(
            <IntlProvider locale="en" messages={{}}>
                <KoshienPracticeGame snapshot={snapshot} />
            </IntlProvider>,
        );
        expect(drawGame).not.toHaveBeenCalled();
        resize(200, 260);
        expect(drawGame).toHaveBeenCalled();
        const canvas = screen.getByTestId('koshien-practice-game-canvas');
        expect(lastTile() * 3).toBe(canvas.width);
    });

    test('a draw waiting for the sprites does not draw with the cell size of an older render', () => {
        size = { width: 362, height: 0 };
        render(
            <IntlProvider locale="en" messages={{}}>
                <KoshienPracticeGame snapshot={snapshot} />
            </IntlProvider>,
        );
        // the height is known only later: the board gets smaller
        resize(362, 200);
        const canvas = screen.getByTestId('koshien-practice-game-canvas');
        expect(lastTile() * 3).toBe(canvas.width);
        const before = drawGame.mock.calls.length;
        act(() => {
            mockSprite.dispatchEvent(new Event('load'));
        });
        // every draw after the sprites have loaded uses the cell size of the canvas as it is now
        const after = drawGame.mock.calls.slice(before);
        expect(after.length).toBeGreaterThan(0);
        after.forEach((call) => expect(call[4] * 3).toBe(canvas.width));
    });
});
