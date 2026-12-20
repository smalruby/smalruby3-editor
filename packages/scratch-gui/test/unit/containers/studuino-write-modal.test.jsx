/* eslint-env jest */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { WriteModal } from '../../../src/containers/studuino-write-modal.jsx';
import en from '../../../src/locales/en';

jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children }) => <div data-testid="fake-modal">{children}</div>;
    return FakeModal;
});

jest.mock('../../../src/lib/studuino-compile', () => ({
    compileStuduinoIr: jest.fn(),
    studuinoCompileErrorMessageId: () => 'gui.studuinoWrite.error.notConfigured',
}));

jest.mock('../../../src/lib/studuino-block-marks', () => ({ jumpToBlock: jest.fn() }));

jest.mock('../../../src/lib/smalrubot-firmware-flasher', () => {
    const flashHexText = jest.fn();
    return {
        FirmwareFlasher: jest.fn(() => ({ flashHexText })),
        flashHexText,
        isWebSerialSupported: jest.fn(() => false),
    };
});

const compile = require('../../../src/lib/studuino-compile').compileStuduinoIr;
const { jumpToBlock } = require('../../../src/lib/studuino-block-marks');
const flasher = require('../../../src/lib/smalrubot-firmware-flasher');

const flag = { id: 'f', opcode: 'event_whenflagclicked', topLevel: true, next: null, inputs: {}, fields: {} };
const say = { id: 's', opcode: 'looks_nextcostume', topLevel: true, next: null, inputs: {}, fields: {} };

const makeVm = (blocks, { stageBlocks = {}, stageVariables = {} } = {}) => {
    const runtime = new EventEmitter();
    runtime.extensionStorage = {};
    runtime.targets = [
        { id: 'stage', isStage: true, isOriginal: true, blocks: { _blocks: stageBlocks }, variables: stageVariables },
        { id: 'sprite', isStage: false, isOriginal: true, blocks: { _blocks: blocks }, variables: {} },
    ];
    return { runtime, editingTarget: runtime.targets[1] };
};

const renderModal = (vm, props = {}) =>
    render(
        <IntlProvider locale="en" messages={en}>
            <WriteModal visible vm={vm} onClose={jest.fn()} {...props} />
        </IntlProvider>,
    );

const status = (name) => screen.getByTestId(`studuino-write-step-${name}`).dataset.status;

afterEach(() => {
    cleanup();
    compile.mockReset();
    jumpToBlock.mockReset();
    flasher.flashHexText.mockReset();
    flasher.isWebSerialSupported.mockReturnValue(false);
});

describe('StuduinoWriteModal', () => {
    test('checks the program and shows the compile error', async () => {
        compile.mockResolvedValue({ ok: false, error: 'not_configured' });
        renderModal(makeVm({ f: flag }));
        await waitFor(() => expect(status('compile')).toBe('failed'));
        expect(status('check')).toBe('done');
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('not available here');
        expect(screen.getByTestId('studuino-write-license')).toBeInTheDocument();
    });

    test('shows the blocks that can not be used and does not compile', () => {
        renderModal(makeVm({ f: { ...flag, next: 's' }, s: { ...say, topLevel: false, parent: 'f' } }));
        expect(status('check')).toBe('failed');
        expect(compile).not.toHaveBeenCalled();
        expect(screen.getByTestId('studuino-write-show-blocks')).toBeInTheDocument();
    });

    test('ignores the scripts that are not under the green flag (S8)', async () => {
        compile.mockResolvedValue({ ok: false, error: 'not_configured' });
        renderModal(makeVm({ f: flag, s: say }));
        await waitFor(() => expect(status('compile')).toBe('failed'));
        expect(status('check')).toBe('done');
        expect(compile).toHaveBeenCalled();
    });

    test('tells that there are too many variables (S1)', () => {
        const blocks = { f: { ...flag } };
        const variables = {};
        let prev = 'f';
        for (let i = 0; i <= 32; i++) {
            variables[`g${i}`] = { id: `g${i}`, name: `n${i}`, type: '', value: 0 };
            blocks[`c${i}`] = {
                id: `c${i}`,
                opcode: 'data_changevariableby',
                topLevel: false,
                parent: prev,
                next: null,
                fields: { VARIABLE: { name: 'VARIABLE', id: `g${i}`, value: `n${i}` } },
                inputs: {},
            };
            blocks[prev].next = `c${i}`;
            prev = `c${i}`;
        }
        const vm = makeVm(blocks);
        vm.runtime.targets[0].variables = variables;
        renderModal(vm);
        expect(status('check')).toBe('failed');
        expect(compile).not.toHaveBeenCalled();
        const message = screen.getByTestId('studuino-write-message');
        expect(message).toHaveTextContent('Too many variables. Studuino can use up to 32 variables.');
        expect(message).not.toHaveTextContent('can not be used');
        // 一覧の「直す」の行も変数の話（#3089）
        const notice = screen.getByTestId('studuino-write-notice-0');
        expect(notice.dataset.reason).toBe('too_many_variables');
        expect(notice).toHaveTextContent('With this variable, there are more than 32 variables.');
    });

    test('is ready to write when the hex is made, and can save the C++', async () => {
        compile.mockResolvedValue({ ok: true, hex: ':00000001FF\n', source: 'void setup(){}' });
        renderModal(makeVm({ f: flag }));
        await waitFor(() => expect(status('compile')).toBe('done'));
        expect(screen.getByTestId('studuino-write-save-source')).toBeInTheDocument();
        // jsdom has no Web Serial: the write button is not shown and the message says so
        expect(screen.queryByTestId('studuino-write-write')).toBeNull();
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('Chrome or Edge');
    });

    test('the "Stop" button in the modal stops making the hex, then turns back to "Close" (#3089)', async () => {
        let signal = null;
        compile.mockImplementation((ir, options) => {
            signal = options.signal;
            return new Promise(() => {});
        });
        const onClose = jest.fn();
        renderModal(makeVm({ f: flag }), { onClose });
        expect(status('compile')).toBe('doing');
        fireEvent.click(screen.getByTestId('studuino-write-abort'));
        expect(signal.aborted).toBe(true);
        expect(onClose).not.toHaveBeenCalled();
        await waitFor(() => expect(screen.getByTestId('studuino-write-retry')).toBeInTheDocument());
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('Stopped.');
        expect(screen.queryByTestId('studuino-write-abort')).toBeNull();
        fireEvent.click(screen.getByTestId('studuino-write-close'));
        expect(onClose).toHaveBeenCalled();
    });

    test('"Stop" while writing, then "Try again" at once: the old write stops and does not cover it (#3089)', async () => {
        flasher.isWebSerialSupported.mockReturnValue(true);
        compile.mockResolvedValueOnce({ ok: true, hex: ':00000001FF\n', source: 'void setup(){}' });
        let onProgress = null;
        let rejectFlash = null;
        flasher.flashHexText.mockImplementation((hex, progress) => {
            onProgress = progress;
            return new Promise((resolve, reject) => {
                rejectFlash = reject;
            });
        });
        renderModal(makeVm({ f: flag }));
        await waitFor(() => expect(screen.getByTestId('studuino-write-write')).toBeInTheDocument());
        fireEvent.click(screen.getByTestId('studuino-write-write'));
        expect(status('write')).toBe('doing');
        fireEvent.click(screen.getByTestId('studuino-write-abort'));
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('firmware');
        // the second compile does not finish: the modal stays in making the hex
        compile.mockReturnValueOnce(new Promise(() => {}));
        fireEvent.click(screen.getByTestId('studuino-write-retry'));
        expect(status('compile')).toBe('doing');
        // the old write reaches the next page: it stops there and leaves the new screen as it is
        let error = null;
        try {
            onProgress(128, 1024);
        } catch (e) {
            error = e;
        }
        expect(error).not.toBeNull();
        rejectFlash(error);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(status('compile')).toBe('doing');
        expect(screen.getByTestId('studuino-write-abort')).toBeInTheDocument();
    });

    test('closes the port of the normal mode after the port is chosen and before it is opened (#4539)', async () => {
        flasher.isWebSerialSupported.mockReturnValue(true);
        compile.mockResolvedValueOnce({ ok: true, hex: ':00000001FF\n', source: 'void setup(){}' });
        flasher.flashHexText.mockResolvedValue();
        const vm = makeVm({ f: flag });
        const ext = { isPortOpen: jest.fn(() => true), closePort: jest.fn(() => Promise.resolve()) };
        vm.runtime.peripheralExtensions = { smalrubotS1: ext };
        renderModal(vm);
        await waitFor(() => expect(screen.getByTestId('studuino-write-write')).toBeInTheDocument());
        fireEvent.click(screen.getByTestId('studuino-write-write'));
        expect(flasher.flashHexText).toHaveBeenCalledTimes(1);
        // it is not closed before the port is chosen (requestPort needs the click)
        expect(ext.closePort).not.toHaveBeenCalled();
        const options = flasher.flashHexText.mock.calls[0][3];
        await options.beforeOpen();
        expect(ext.closePort).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(status('write')).toBe('done'));
    });

    test('tells to plug the USB cable in again when the port is in use (InvalidStateError, #4539)', async () => {
        flasher.isWebSerialSupported.mockReturnValue(true);
        compile.mockResolvedValueOnce({ ok: true, hex: ':00000001FF\n', source: 'void setup(){}' });
        flasher.flashHexText.mockRejectedValue(
            Object.assign(new Error('The port is already open.'), { name: 'InvalidStateError' }),
        );
        renderModal(makeVm({ f: flag }));
        await waitFor(() => expect(screen.getByTestId('studuino-write-write')).toBeInTheDocument());
        fireEvent.click(screen.getByTestId('studuino-write-write'));
        await waitFor(() => expect(status('write')).toBe('failed'));
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('plug it in again');
    });

    test('other write errors keep the message about the USB cable', async () => {
        flasher.isWebSerialSupported.mockReturnValue(true);
        compile.mockResolvedValueOnce({ ok: true, hex: ':00000001FF\n', source: 'void setup(){}' });
        flasher.flashHexText.mockRejectedValue(new Error('Receive timeout'));
        renderModal(makeVm({ f: flag }));
        await waitFor(() => expect(screen.getByTestId('studuino-write-write')).toBeInTheDocument());
        fireEvent.click(screen.getByTestId('studuino-write-write'));
        await waitFor(() => expect(status('write')).toBe('failed'));
        expect(screen.getByTestId('studuino-write-message')).toHaveTextContent('Check the USB cable');
        expect(screen.getByTestId('studuino-write-message')).not.toHaveTextContent('plug it in again');
    });

    test('two green flags: lists the used and the unused script, and a click jumps to the block (#2353)', () => {
        const onClose = jest.fn();
        const stageFlag = { ...flag, id: 'f0' };
        renderModal(makeVm({ f: flag }, { stageBlocks: { f0: stageFlag } }), { onClose });
        expect(status('check')).toBe('failed');
        expect(screen.getByTestId('studuino-write-notice-0').dataset.reason).toBe('used_flag');
        const unused = screen.getByTestId('studuino-write-notice-1');
        expect(unused.dataset.reason).toBe('unused_flag');
        expect(unused).toHaveTextContent('is not used');
        fireEvent.click(unused);
        expect(onClose).toHaveBeenCalled();
        expect(jumpToBlock).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ blockId: 'f', targetId: 'sprite' }),
            { highlight: true },
        );
    });

    test('a variable whose value is not a number is a warning and the write goes on (#2353)', async () => {
        compile.mockResolvedValue({ ok: true, hex: ':00000001FF\n', source: 'void setup(){}' });
        const change = {
            id: 'c',
            opcode: 'data_changevariableby',
            topLevel: false,
            parent: 'f',
            next: null,
            inputs: { VALUE: { name: 'VALUE', block: 'n', shadow: 'n' } },
            fields: { VARIABLE: { name: 'VARIABLE', id: 'v', value: 'score' } },
        };
        const num = {
            id: 'n',
            opcode: 'math_number',
            shadow: true,
            parent: 'c',
            inputs: {},
            fields: { NUM: { value: '1' } },
        };
        renderModal(
            makeVm(
                { f: { ...flag, next: 'c' }, c: change, n: num },
                { stageVariables: { v: { id: 'v', name: 'score', type: '', value: 'abc' } } },
            ),
        );
        await waitFor(() => expect(status('compile')).toBe('done'));
        const warning = screen.getByTestId('studuino-write-notice-0');
        expect(warning.dataset.kind).toBe('warning');
        expect(warning).toHaveTextContent('"score"');
    });
});
