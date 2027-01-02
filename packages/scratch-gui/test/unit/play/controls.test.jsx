import '@testing-library/jest-dom';
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import messages from '../../../src/locales/ja.js';
import AnswerBar from '../../../src/play/answer-bar.jsx';
import KeyPad from '../../../src/play/key-pad.jsx';
import createKeyPresses from '../../../src/play/key-presses.js';

jest.mock('../../../src/play/controls.css', () => ({ meshAroundKeys: 'meshAroundKeys' }));

const show = (element) =>
    render(
        <IntlProvider locale="ja" messages={messages}>
            {element}
        </IntlProvider>,
    );

/** jsdom は PointerEvent を持たないので、pointerId を足す。 */
const pointer = (type, element, pointerId = 1) => {
    const event = createEvent[type](element);
    Object.defineProperty(event, 'pointerId', { value: pointerId });
    fireEvent(element, event);
};

describe('AnswerBar', () => {
    test('shows the question, and the field only after the button is pressed', () => {
        const onAnswer = jest.fn();
        show(<AnswerBar question="なにが たべたい?" onAnswer={onAnswer} />);
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'なにが たべたい? — おして こたえる' }));
        const input = screen.getByRole('textbox', { name: 'なにが たべたい?' });
        expect(input).toHaveFocus();
        expect(screen.getByText('なにが たべたい?')).toBeInTheDocument();
        fireEvent.change(input, { target: { value: 'カレー' } });
        fireEvent.submit(input.closest('form'));
        expect(onAnswer).toHaveBeenCalledWith('カレー');
    });

    test('can be answered when the question is empty', () => {
        const onAnswer = jest.fn();
        show(<AnswerBar question="" onAnswer={onAnswer} />);
        fireEvent.click(screen.getByRole('button', { name: 'おして こたえる' }));
        fireEvent.submit(screen.getByRole('textbox', { name: 'こたえ' }).closest('form'));
        expect(onAnswer).toHaveBeenCalledWith('');
    });

    test('keeps what was typed when the stage is touched to see it again', () => {
        show(<AnswerBar question="なに?" onAnswer={jest.fn()} />);
        fireEvent.click(screen.getByTestId('play-answer-open'));
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'カレ' } });
        fireEvent.pointerDown(document.body);
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        fireEvent.click(screen.getByTestId('play-answer-open'));
        expect(screen.getByRole('textbox')).toHaveValue('カレ');
    });
});

describe('KeyPad', () => {
    const pad = { arrows: ['up arrow', 'left arrow'], left: [], right: ['space', 'A'], keyboard: false };
    const makePresses = () => ({ press: jest.fn(), release: jest.fn(), releaseAll: jest.fn() });

    test('shows only the keys of the work', () => {
        show(<KeyPad pad={pad} presses={makePresses()} />);
        expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
            '上向き矢印',
            '左向き矢印',
            'スペース',
            'A',
        ]);
    });

    test.each(['pointerUp', 'pointerCancel', 'pointerLeave'])('releases the key on %s', (type) => {
        const presses = makePresses();
        show(<KeyPad pad={pad} presses={presses} />);
        const key = screen.getByRole('button', { name: 'スペース' });
        pointer('pointerDown', key, 7);
        expect(presses.press).toHaveBeenCalledWith(7, 'space');
        if (type === 'pointerLeave') pointer('pointerOut', key, 7);
        else pointer(type, key, 7);
        expect(presses.release).toHaveBeenCalledWith(7);
    });

    test('releases all the keys when the page is hidden or closed', () => {
        const presses = makePresses();
        const { unmount } = show(<KeyPad pad={pad} presses={presses} />);
        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        fireEvent(document, new Event('visibilitychange'));
        delete document.hidden;
        expect(presses.releaseAll).toHaveBeenCalledTimes(1);
        fireEvent.blur(window);
        expect(presses.releaseAll).toHaveBeenCalledTimes(2);
        unmount();
        expect(presses.releaseAll).toHaveBeenCalledTimes(3);
    });

    test('releases the held keys when the phone is turned upright, until they are pressed again', () => {
        const listeners = new Set();
        const query = {
            matches: false,
            addEventListener: (_type, listener) => listeners.add(listener),
            removeEventListener: (_type, listener) => listeners.delete(listener),
        };
        window.matchMedia = () => query;
        const turn = (matches) => {
            query.matches = matches;
            act(() => listeners.forEach((listener) => listener({ matches })));
        };
        const post = jest.fn();
        jest.useFakeTimers();
        try {
            const { unmount } = show(<KeyPad pad={pad} presses={createKeyPresses(post)} />);
            const key = screen.getByRole('button', { name: '左向き矢印' });
            const restingClass = key.className;
            pointer('pointerDown', key, 7);
            fireEvent.keyDown(document.body, { key: 'a', code: 'KeyA' });
            post.mockClear();
            turn(true);
            expect(post.mock.calls).toEqual([[{ key: 'ArrowLeft', isDown: false }], [{ key: 'A', isDown: false }]]);
            expect(key.className).toBe(restingClass);
            turn(false);
            jest.advanceTimersByTime(2000);
            expect(post).toHaveBeenCalledTimes(2);
            pointer('pointerUp', key, 7);
            pointer('pointerDown', key, 8);
            expect(post).toHaveBeenLastCalledWith({ key: 'ArrowLeft', isDown: true });
            unmount();
            expect(listeners.size).toBe(0);
        } finally {
            jest.useRealTimers();
            delete window.matchMedia;
        }
    });

    test('takes the keys of a real keyboard, but not what is typed in a field', () => {
        const presses = makePresses();
        show(
            <>
                <input />
                <KeyPad pad={pad} presses={presses} />
            </>,
        );
        fireEvent.keyDown(document.body, { key: 'ArrowLeft', code: 'ArrowLeft' });
        expect(presses.press).toHaveBeenCalledWith('ArrowLeft', 'left arrow');
        fireEvent.keyUp(document.body, { key: 'ArrowLeft', code: 'ArrowLeft' });
        expect(presses.release).toHaveBeenCalledWith('ArrowLeft');
        fireEvent.keyDown(screen.getByRole('textbox'), { key: 'a', code: 'KeyA' });
        fireEvent.keyDown(document.body, { key: 'Shift', code: 'ShiftLeft' });
        expect(presses.press).toHaveBeenCalledTimes(1);
    });

    test('opens and closes the keyboard with the letters, the numbers and Enter', () => {
        const presses = makePresses();
        show(<KeyPad pad={{ ...pad, right: ['space'], keyboard: true }} presses={presses} />);
        fireEvent.click(screen.getByRole('button', { name: '文字盤' }));
        pointer('pointerDown', screen.getByRole('button', { name: 'Q' }), 1);
        expect(presses.press).toHaveBeenCalledWith(1, 'Q');
        expect(screen.getByRole('button', { name: '0' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'エンター' })).toBeInTheDocument();
        // 文字盤の下になる左右のボタンは出さず、スペースは文字盤の中に出す
        expect(screen.getAllByRole('button', { name: 'スペース' })).toHaveLength(1);
        expect(screen.getByTestId('play-keyboard')).toContainElement(
            screen.getByRole('button', { name: 'スペース' }),
        );
        expect(screen.queryByRole('button', { name: '上向き矢印' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'とじる' }));
        expect(screen.queryByRole('button', { name: 'Q' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: '上向き矢印' })).toBeInTheDocument();
    });

    test('closes the keyboard when a question comes, as it covers the button to answer', () => {
        const element = (questionId) => (
            <IntlProvider locale="ja" messages={messages}>
                <KeyPad pad={{ ...pad, keyboard: true }} presses={makePresses()} questionId={questionId} />
            </IntlProvider>
        );
        const { rerender } = render(element(null));
        fireEvent.click(screen.getByRole('button', { name: '文字盤' }));
        rerender(element(1));
        expect(screen.queryByTestId('play-keyboard')).not.toBeInTheDocument();
        // 質問のあいだも、文字盤を出しなおせる。答えたあとも、そのまま使える
        fireEvent.click(screen.getByRole('button', { name: '文字盤' }));
        rerender(element(null));
        expect(screen.getByTestId('play-keyboard')).toBeInTheDocument();
    });

    describe('with the mesh', () => {
        const lostMesh = { connect: jest.fn(), getState: () => 'lost', subscribe: () => () => {} };
        const showWithMesh = (more) =>
            show(<KeyPad mesh={lostMesh} pad={{ ...pad, ...more }} presses={makePresses()} />);

        test.each([
            ['arrows', { arrows: ['up arrow'], keyboard: false }, true],
            ['arrows and the keyboard', { arrows: ['up arrow'], keyboard: true }, true],
            ['only the keyboard', { arrows: [], keyboard: true }, false],
            ['no keys on the left', { arrows: [], keyboard: false }, false],
        ])('parts the words and the button only around the arrows (%s)', (_, keys, parted) => {
            showWithMesh(keys);
            expect(screen.getByTestId('play-mesh').classList.contains('meshAroundKeys')).toBe(parted);
        });

        test('hides the button to connect, but not the words, while the keyboard covers it', () => {
            showWithMesh({ arrows: [], keyboard: true });
            fireEvent.click(screen.getByTestId('play-keyboard-open'));
            expect(screen.getByTestId('play-mesh-state')).toHaveTextContent('切れました');
            expect(screen.queryByTestId('play-mesh-connect')).not.toBeInTheDocument();
            fireEvent.click(screen.getByTestId('play-keyboard-close'));
            expect(screen.getByTestId('play-mesh-connect')).toBeInTheDocument();
        });

        test('shows nothing about the mesh in a work without it', () => {
            show(<KeyPad pad={pad} presses={makePresses()} />);
            expect(screen.queryByTestId('play-mesh')).not.toBeInTheDocument();
        });
    });
});
