/* eslint-env jest */
// 切り替えのダイアログの［使えないブロックを見る］（#2214・#3085）
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { StuduinoModeSwitchDialogContainer } from '../../../src/containers/studuino-mode-switch-dialog.jsx';
import { jumpToBlock } from '../../../src/lib/studuino-block-marks';
import en from '../../../src/locales/en';

jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children }) => <div data-testid="fake-modal">{children}</div>;
    return FakeModal;
});

jest.mock('../../../src/lib/studuino-block-marks', () => ({ jumpToBlock: jest.fn() }));

const BLOCK = { targetId: 'stage', blockId: 'looks', reason: 'unsupported' };

const renderDialog = (toStuduino) => {
    const handlers = { onClear: jest.fn(), onClose: jest.fn(), onShowNormalModeMarks: jest.fn() };
    const vm = {};
    render(
        <IntlProvider locale="en" messages={en}>
            <StuduinoModeSwitchDialogContainer dialog={{ toStuduino, blocks: [BLOCK] }} vm={vm} {...handlers} />
        </IntlProvider>,
    );
    fireEvent.click(screen.getByTestId('studuino-mode-switch-dialog-show-blocks'));
    return { vm, ...handlers };
};

afterEach(() => {
    cleanup();
    jumpToBlock.mockClear();
});

describe('StuduinoModeSwitchDialogContainer', () => {
    test('marks the blocks in the normal mode when it can not enter the Studuino mode (#3085)', () => {
        const { vm, onClose, onShowNormalModeMarks } = renderDialog(true);
        expect(onClose).toHaveBeenCalled();
        expect(onShowNormalModeMarks).toHaveBeenCalled();
        expect(jumpToBlock).toHaveBeenCalledWith(vm, BLOCK);
    });

    test('does not mark the blocks in the normal mode when it can not leave the Studuino mode', () => {
        const { vm, onShowNormalModeMarks } = renderDialog(false);
        expect(onShowNormalModeMarks).not.toHaveBeenCalled();
        expect(jumpToBlock).toHaveBeenCalledWith(vm, BLOCK);
    });
});
