/* eslint-env jest */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StuduinoModeSwitchDialog from '../../../src/components/studuino-mode-switch-dialog/studuino-mode-switch-dialog.jsx';
import en from '../../../src/locales/en';

jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children }) => <div data-testid="fake-modal">{children}</div>;
    return FakeModal;
});

const renderDialog = (props = {}) => {
    const handlers = { onCancel: jest.fn(), onClearAndSwitch: jest.fn(), onShowBlocks: jest.fn() };
    render(
        <IntlProvider locale="en" messages={en}>
            <StuduinoModeSwitchDialog toStuduino count={2} {...handlers} {...props} />
        </IntlProvider>,
    );
    return handlers;
};

afterEach(cleanup);

describe('StuduinoModeSwitchDialog (#2869・P5)', () => {
    test('has one primary button to show the unusable blocks', () => {
        const { onShowBlocks } = renderDialog();
        const show = screen.getByTestId('studuino-mode-switch-dialog-show-blocks');
        expect(show).toHaveTextContent('Show the unusable blocks');
        expect(screen.getAllByRole('button').map((b) => b.dataset.testid)).toEqual([
            'studuino-mode-switch-dialog-clear',
            'studuino-mode-switch-dialog-cancel',
            'studuino-mode-switch-dialog-show-blocks',
        ]);
        fireEvent.click(show);
        expect(onShowBlocks).toHaveBeenCalled();
    });

    test('"delete all" is a quiet link and asks before it deletes', () => {
        const { onClearAndSwitch } = renderDialog();
        const clear = screen.getByTestId('studuino-mode-switch-dialog-clear');
        fireEvent.click(clear);
        expect(onClearAndSwitch).not.toHaveBeenCalled();
        expect(screen.getByTestId('studuino-mode-switch-dialog-confirm')).toHaveTextContent('can not be undone');
        expect(screen.getByTestId('studuino-mode-switch-dialog-confirm-back')).toHaveFocus();
        fireEvent.click(screen.getByTestId('studuino-mode-switch-dialog-confirm-clear'));
        expect(onClearAndSwitch).toHaveBeenCalled();
    });

    test('the confirm can be canceled and goes back', () => {
        const { onClearAndSwitch } = renderDialog();
        fireEvent.click(screen.getByTestId('studuino-mode-switch-dialog-clear'));
        fireEvent.click(screen.getByTestId('studuino-mode-switch-dialog-confirm-back'));
        expect(onClearAndSwitch).not.toHaveBeenCalled();
        expect(screen.queryByTestId('studuino-mode-switch-dialog-confirm')).toBeNull();
        expect(screen.getByTestId('studuino-mode-switch-dialog-show-blocks')).toBeInTheDocument();
        // 消えた［やめる］の代わりに、押したリンクへフォーカスを戻す
        expect(screen.getByTestId('studuino-mode-switch-dialog-clear')).toHaveFocus();
    });
});

describe('StuduinoModeSwitchDialog warning (#3085)', () => {
    test('shows the reason in the warning box with an icon', () => {
        renderDialog();
        const warning = screen.getByTestId('studuino-mode-switch-dialog-warning');
        expect(warning).toHaveTextContent('2 blocks can not be used, so the mode can not be switched.');
        expect(warning.querySelector('svg')).not.toBeNull();
    });
});
