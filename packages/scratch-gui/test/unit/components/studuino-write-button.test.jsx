/* eslint-env jest */
// Studuino モードの旗・停止の右の「Studuino に書きこむ」ボタン（#3097）。緑の旗は練習用の基板で試すだけにし、
// 書きこみはこのボタンで始める。
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import {
    startStuduinoWrite,
    StuduinoWriteButton,
} from '../../../src/components/studuino-write-button/studuino-write-button.jsx';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

const makeVm = () => ({ stopAll: jest.fn(), greenFlag: jest.fn(), start: jest.fn() });

const renderButton = (props, messages = en, locale = 'en') =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <StuduinoWriteButton studuinoMode vm={makeVm()} onOpenWrite={jest.fn()} {...props} />
        </IntlProvider>,
    );

describe('StuduinoWriteButton', () => {
    test('is shown next to the green flag only in the Studuino mode', () => {
        const { rerender } = renderButton({ studuinoMode: false });
        expect(screen.queryByTestId('studuino-write-button')).toBeNull();
        rerender(
            <IntlProvider locale="en" messages={en}>
                <StuduinoWriteButton studuinoMode vm={makeVm()} onOpenWrite={jest.fn()} />
            </IntlProvider>,
        );
        const button = screen.getByTestId('studuino-write-button');
        expect(button.tagName).toBe('BUTTON');
        expect(button).toHaveTextContent('Write to Studuino');
    });

    test('is not shown on the small screen (MobileGui has no Web Serial)', () => {
        renderButton({ narrow: true });
        expect(screen.queryByTestId('studuino-write-button')).toBeNull();
    });

    test('says it in ja and ja-Hira', () => {
        const { unmount } = renderButton({}, ja, 'ja');
        expect(screen.getByTestId('studuino-write-button')).toHaveTextContent('Studuino に書きこむ');
        unmount();
        renderButton({}, jaHira, 'ja-Hira');
        expect(screen.getByTestId('studuino-write-button')).toHaveTextContent('スタディーノにかきこむ');
    });

    test('a click converts the Ruby code, stops the scripts and opens the write modal', async () => {
        const vm = makeVm();
        const onOpenWrite = jest.fn();
        const apply = jest.fn(() => Promise.resolve());
        const targetCodeToBlocks = jest.fn(() => Promise.resolve({ result: true, apply }));
        renderButton({ vm, onOpenWrite, targetCodeToBlocks });
        await act(async () => {
            fireEvent.click(screen.getByTestId('studuino-write-button'));
        });
        expect(targetCodeToBlocks).toHaveBeenCalled();
        expect(apply).toHaveBeenCalled();
        expect(vm.stopAll).toHaveBeenCalled();
        expect(onOpenWrite).toHaveBeenCalled();
        // 書きこみのあいだ、ブラウザでスクリプトを動かさない（ブロックを光らせない）
        expect(vm.greenFlag).not.toHaveBeenCalled();
        expect(vm.start).not.toHaveBeenCalled();
    });
});

describe('startStuduinoWrite', () => {
    test('does not open the write modal when the Ruby code cannot be converted', async () => {
        const vm = makeVm();
        const onOpen = jest.fn();
        const targetCodeToBlocks = jest.fn(() => Promise.resolve({ result: false }));
        await expect(startStuduinoWrite({ intl: {}, onOpen, targetCodeToBlocks, vm })).resolves.toBe(false);
        expect(onOpen).not.toHaveBeenCalled();
        expect(vm.stopAll).not.toHaveBeenCalled();
    });

    test('opens the write modal without a converter (the Ruby tab is not used)', async () => {
        const vm = makeVm();
        const onOpen = jest.fn();
        await expect(startStuduinoWrite({ intl: {}, onOpen, vm })).resolves.toBe(true);
        expect(onOpen).toHaveBeenCalled();
    });

    test('the button text is in en, ja and ja-Hira', () => {
        ['gui.studuinoMode.writeButton', 'gui.studuinoMode.writeButtonTitle'].forEach((key) => {
            expect(en[key]).toEqual(expect.any(String));
            expect(ja[key]).toEqual(expect.any(String));
            expect(jaHira[key]).toEqual(expect.any(String));
        });
    });
});
