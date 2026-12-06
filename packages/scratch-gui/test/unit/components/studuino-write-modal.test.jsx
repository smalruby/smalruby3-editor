/* eslint-env jest */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StuduinoWriteModal from '../../../src/components/studuino-write-modal/studuino-write-modal.jsx';
import { STEP } from '../../../src/lib/studuino-write-steps';
import en from '../../../src/locales/en';

jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children }) => <div data-testid="fake-modal">{children}</div>;
    return FakeModal;
});

const renderModal = (props = {}) => {
    const handlers = {
        onAbort: jest.fn(),
        onClose: jest.fn(),
        onRetry: jest.fn(),
        onSaveSource: jest.fn(),
        onShowBlocks: jest.fn(),
        onWrite: jest.fn(),
    };
    render(
        <IntlProvider locale="en" messages={en}>
            <StuduinoWriteModal webSerialSupported step={STEP.READY} {...handlers} {...props} />
        </IntlProvider>,
    );
    return handlers;
};

const stepOf = (name) => screen.getByTestId(`studuino-write-step-${name}`);

afterEach(cleanup);

describe('StuduinoWriteModal (#2869・P3)', () => {
    test('numbers the steps with circles and shows a check mark on the finished ones', () => {
        renderModal({ step: STEP.READY });
        expect(within(stepOf('check')).getByTestId('studuino-write-step-number')).toHaveTextContent('✓');
        expect(within(stepOf('compile')).getByTestId('studuino-write-step-number')).toHaveTextContent('✓');
        expect(within(stepOf('write')).getByTestId('studuino-write-step-number')).toHaveTextContent('3');
    });

    test('shows the progress dots for the three steps', () => {
        renderModal({ step: STEP.COMPILING });
        const dots = screen.getByTestId('studuino-write-dots');
        expect(dots.dataset.status).toBe('doing');
        expect(
            within(dots)
                .getAllByTestId('studuino-write-dot')
                .map((d) => d.dataset.status),
        ).toEqual(['done', 'doing', 'todo']);
    });

    test('the second "Write" button is inside the third step', () => {
        const { onWrite } = renderModal({ step: STEP.READY });
        const write = within(stepOf('write')).getByTestId('studuino-write-write');
        expect(within(stepOf('write')).getByTestId('studuino-write-message')).toHaveTextContent('press Write');
        fireEvent.click(write);
        expect(onWrite).toHaveBeenCalled();
    });

    test('a failed check: the message is under the step and "Show the blocks" goes to the block', () => {
        const { onShowBlocks } = renderModal({
            step: STEP.CHECK_FAILED,
            blocks: [{ blockId: 'b', targetId: 't', reason: 'unsupported_block' }],
        });
        expect(stepOf('check').dataset.status).toBe('failed');
        expect(within(stepOf('check')).getByTestId('studuino-write-step-number')).toHaveTextContent('!');
        expect(within(stepOf('check')).getByTestId('studuino-write-message')).toHaveTextContent(
            '1 blocks can not be used',
        );
        expect(screen.getByTestId('studuino-write-dots').dataset.status).toBe('failed');
        fireEvent.click(screen.getByTestId('studuino-write-show-blocks'));
        expect(onShowBlocks).toHaveBeenCalled();
    });

    test('a failed compile: the message is under the second step', () => {
        renderModal({ step: STEP.COMPILE_FAILED, messageId: 'gui.studuinoWrite.error.network' });
        expect(within(stepOf('compile')).getByTestId('studuino-write-message')).toHaveTextContent(
            'Could not connect',
        );
        expect(screen.getByTestId('studuino-write-retry')).toBeInTheDocument();
    });

    test.each([STEP.COMPILING, STEP.WRITING])('%s: the bottom button is "Stop" and stops it (#3089)', (step) => {
        const handlers = renderModal({ step });
        expect(screen.queryByTestId('studuino-write-close')).toBeNull();
        const abort = screen.getByTestId('studuino-write-abort');
        expect(abort).toHaveTextContent('Stop');
        fireEvent.click(abort);
        expect(handlers.onAbort).toHaveBeenCalled();
        expect(handlers.onClose).not.toHaveBeenCalled();
    });

    test.each([STEP.CHECK_FAILED, STEP.COMPILE_FAILED, STEP.READY, STEP.ABORTED, STEP.DONE])(
        '%s: the bottom button is "Close"',
        (step) => {
            renderModal({ step });
            expect(screen.queryByTestId('studuino-write-abort')).toBeNull();
            expect(screen.getByTestId('studuino-write-close')).toHaveTextContent('Close');
        },
    );

    test('stopped while making the hex: says it stopped, without the firmware note (#3089)', () => {
        renderModal({ step: STEP.ABORTED });
        const message = screen.getByTestId('studuino-write-message');
        expect(message).toHaveTextContent('Stopped.');
        expect(message).not.toHaveTextContent('firmware');
    });

    test('stopped while writing: tells to write again or write back the firmware', () => {
        renderModal({ step: STEP.ABORTED, compiled: { hex: ':00000001FF', source: '' } });
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('firmware');
    });

    test('the program does not fit in the flash: tells the limit (#3089)', () => {
        renderModal({ step: STEP.COMPILE_FAILED, messageId: 'gui.studuinoWrite.error.flashOverflow' });
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('16 KB');
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('15.5 KB');
    });

    test('done: all the dots are done', () => {
        renderModal({ step: STEP.DONE });
        expect(screen.getByTestId('studuino-write-dots').dataset.status).toBe('done');
        expect(within(stepOf('write')).getByTestId('studuino-write-message')).toHaveTextContent('Done!');
    });
});
