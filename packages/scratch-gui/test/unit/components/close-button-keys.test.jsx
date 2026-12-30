/* eslint-env jest */
// 共有の閉じるボタン（upstream の close-button.jsx）を、キーボードで押せること（#5186）
import '@testing-library/jest-dom';
import { createEvent, fireEvent, render } from '@testing-library/react';
import React from 'react';
import CloseButton from '../../../src/components/close-button/close-button.jsx';

const renderButton = () => {
    const onClick = jest.fn();
    const { getByRole } = render(<CloseButton onClick={onClick} />);
    return { button: getByRole('button'), onClick };
};

describe('CloseButton keyboard', () => {
    test.each([
        ['Enter', 'Enter'],
        ['Space', ' '],
    ])('%s presses the button once and does not reach the browser', (_name, key) => {
        const { button, onClick } = renderButton();
        const event = createEvent.keyDown(button, { key });
        fireEvent(button, event);
        expect(onClick).toHaveBeenCalledTimes(1);
        // 閉じたあとにフォーカスが戻った先のボタンまで押さない・画面をスクロールしない
        expect(event.defaultPrevented).toBe(true);
    });

    test.each(['Tab', 'Escape', 'a'])('%s is left alone', (key) => {
        const { button, onClick } = renderButton();
        const event = createEvent.keyDown(button, { key });
        fireEvent(button, event);
        expect(onClick).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
    });

    test('a click still presses the button once', () => {
        const { button, onClick } = renderButton();
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});
