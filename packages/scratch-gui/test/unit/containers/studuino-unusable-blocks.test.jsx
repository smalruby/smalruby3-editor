/* eslint-env jest */
// 使えないブロックの印とバナー（#2214・#3085）。通常モードでも［使えないブロックを見る］から移ったら印とバナーを出す
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { StuduinoUnusableBlocks } from '../../../src/containers/studuino-unusable-blocks.jsx';
import { jumpToBlock, markUnusableBlocks } from '../../../src/lib/studuino-block-marks';
import en from '../../../src/locales/en';

jest.mock('../../../src/lib/studuino-block-marks', () => ({
    jumpToBlock: jest.fn(),
    markUnusableBlocks: jest.fn(),
}));

const SETTINGS = { mode: 'normal', ports: {}, calibration: {} };

// 旗の下に見た目のブロック（Studuino モードでは使えない）を置いた作品
const unusableBlocks = () => ({
    flag: {
        id: 'flag',
        opcode: 'event_whenflagclicked',
        next: 'looks',
        parent: null,
        inputs: {},
        fields: {},
        topLevel: true,
        shadow: false,
    },
    looks: {
        id: 'looks',
        opcode: 'looks_nextcostume',
        next: null,
        parent: 'flag',
        inputs: {},
        fields: {},
        topLevel: false,
        shadow: false,
    },
});

const fakeVm = (blocks) => {
    const vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    vm.runtime.targets = [
        { id: 'stage', isOriginal: true, isStage: true, blocks: { _blocks: blocks }, variables: {} },
    ];
    vm.editingTarget = vm.runtime.targets[0];
    return vm;
};

const renderBlocks = (props) => {
    const onHideNormalModeMarks = jest.fn();
    const result = render(
        <IntlProvider locale="en" messages={en}>
            <StuduinoUnusableBlocks
                normalModeMarks={false}
                settings={SETTINGS}
                studuinoMode={false}
                onHideNormalModeMarks={onHideNormalModeMarks}
                {...props}
            />
        </IntlProvider>,
    );
    act(() => {
        jest.advanceTimersByTime(400);
    });
    return { onHideNormalModeMarks, ...result };
};

beforeEach(() => {
    jest.useFakeTimers();
    jumpToBlock.mockClear();
    markUnusableBlocks.mockClear();
});

afterEach(() => {
    cleanup();
    jest.useRealTimers();
});

describe('StuduinoUnusableBlocks', () => {
    test('shows nothing in the normal mode by default', () => {
        renderBlocks({ vm: fakeVm(unusableBlocks()) });
        expect(screen.queryByTestId('studuino-unusable-blocks-banner')).toBeNull();
        expect(markUnusableBlocks).not.toHaveBeenCalledWith(['looks']);
    });

    test('marks the blocks and shows the banner without a close button in the Studuino mode', () => {
        renderBlocks({
            vm: fakeVm(unusableBlocks()),
            studuinoMode: true,
            settings: { ...SETTINGS, mode: 'studuino' },
        });
        expect(markUnusableBlocks).toHaveBeenLastCalledWith(['looks']);
        expect(screen.getByTestId('studuino-unusable-blocks-banner')).toHaveTextContent(
            '1 blocks can not be used in the Studuino mode',
        );
        expect(screen.queryByTestId('studuino-unusable-blocks-banner-close')).toBeNull();
    });

    describe('in the normal mode after "Show the unusable blocks" (#3085)', () => {
        test('marks the blocks and shows the banner with a close button', () => {
            renderBlocks({ vm: fakeVm(unusableBlocks()), normalModeMarks: true });
            expect(markUnusableBlocks).toHaveBeenLastCalledWith(['looks']);
            expect(screen.getByTestId('studuino-unusable-blocks-banner')).toHaveTextContent(
                '1 blocks can not be used in the Studuino mode',
            );
            expect(screen.getByTestId('studuino-unusable-blocks-banner-close')).toBeInTheDocument();
        });

        test('the banner moves to the block', () => {
            const vm = fakeVm(unusableBlocks());
            renderBlocks({ vm, normalModeMarks: true });
            fireEvent.click(screen.getByTestId('studuino-unusable-blocks-banner'));
            expect(jumpToBlock).toHaveBeenCalledWith(vm, {
                targetId: 'stage',
                blockId: 'looks',
                reason: expect.any(String),
            });
        });

        const closeButton = () =>
            within(screen.getByTestId('studuino-unusable-blocks-banner-close')).getByRole('button', {
                name: 'Close',
            });

        test('the close button hides the marks', () => {
            const { onHideNormalModeMarks } = renderBlocks({ vm: fakeVm(unusableBlocks()), normalModeMarks: true });
            fireEvent.click(closeButton());
            expect(onHideNormalModeMarks).toHaveBeenCalled();
        });

        // <button> は、ブラウザが Enter・Space で押す（div role="button" は押せない）。jsdom はキーで押さないので形を確かめる
        test('the close button is a real button, so Enter and Space press it', () => {
            renderBlocks({ vm: fakeVm(unusableBlocks()), normalModeMarks: true });
            expect(closeButton().tagName).toBe('BUTTON');
            expect(closeButton()).toHaveAttribute('type', 'button');
            expect(closeButton()).not.toHaveAttribute('role');
            closeButton().focus();
            expect(closeButton()).toHaveFocus();
        });

        test('hides the marks when no unusable block is left', () => {
            const { onHideNormalModeMarks } = renderBlocks({ vm: fakeVm({}), normalModeMarks: true });
            expect(onHideNormalModeMarks).toHaveBeenCalled();
        });

        test('hides the marks when a project is loaded', () => {
            const vm = fakeVm(unusableBlocks());
            const { onHideNormalModeMarks } = renderBlocks({ vm, normalModeMarks: true });
            expect(onHideNormalModeMarks).not.toHaveBeenCalled();
            act(() => {
                vm.runtime.emit('PROJECT_LOADED');
            });
            expect(onHideNormalModeMarks).toHaveBeenCalled();
        });

        test('takes the marks off when they are hidden', () => {
            const vm = fakeVm(unusableBlocks());
            const { rerender } = renderBlocks({ vm, normalModeMarks: true });
            markUnusableBlocks.mockClear();
            rerender(
                <IntlProvider locale="en" messages={en}>
                    <StuduinoUnusableBlocks
                        normalModeMarks={false}
                        settings={SETTINGS}
                        studuinoMode={false}
                        vm={vm}
                        onHideNormalModeMarks={jest.fn()}
                    />
                </IntlProvider>,
            );
            expect(markUnusableBlocks).toHaveBeenCalledWith([]);
            expect(screen.queryByTestId('studuino-unusable-blocks-banner')).toBeNull();
        });
    });
});
