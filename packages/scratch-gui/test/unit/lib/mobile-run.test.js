/* eslint-env jest */
import { startMobileRun } from '../../../src/lib/mobile-run.js';

const makeVm = () => ({ start: jest.fn(), emit: jest.fn(), greenFlag: jest.fn() });

describe('startMobileRun', () => {
    test('変換の入口が無ければ、すぐに全画面にして動かす', async () => {
        const vm = makeVm();
        const onSetFullScreen = jest.fn();
        await expect(startMobileRun({ vm, isStarted: false, onSetFullScreen })).resolves.toBe(true);
        expect(onSetFullScreen).toHaveBeenCalledWith(true);
        expect(vm.start).toHaveBeenCalledTimes(1);
        expect(vm.greenFlag).toHaveBeenCalledTimes(1);
    });

    test('動いているときは vm.start を呼ばない', async () => {
        const vm = makeVm();
        await startMobileRun({ vm, isStarted: true, onSetFullScreen: jest.fn() });
        expect(vm.start).not.toHaveBeenCalled();
        expect(vm.greenFlag).toHaveBeenCalledTimes(1);
    });

    test('変換して当ててから動かす（intl を渡す）', async () => {
        const vm = makeVm();
        const order = [];
        const intl = { locale: 'ja' };
        const targetCodeToBlocks = jest.fn(() =>
            Promise.resolve({ result: true, apply: () => Promise.resolve(order.push('apply')) }),
        );
        const onSetFullScreen = jest.fn(() => order.push('fullScreen'));
        vm.greenFlag.mockImplementation(() => order.push('greenFlag'));
        await expect(
            startMobileRun({ intl, vm, isStarted: false, onSetFullScreen, targetCodeToBlocks }),
        ).resolves.toBe(true);
        expect(targetCodeToBlocks).toHaveBeenCalledWith(intl);
        expect(order).toEqual(['apply', 'fullScreen', 'greenFlag']);
    });

    test('変換に失敗したら、当てず・全画面にせず・動かさない', async () => {
        const vm = makeVm();
        const apply = jest.fn();
        const onSetFullScreen = jest.fn();
        const targetCodeToBlocks = jest.fn(() => Promise.resolve({ result: false, apply }));
        await expect(startMobileRun({ vm, isStarted: false, onSetFullScreen, targetCodeToBlocks })).resolves.toBe(
            false,
        );
        expect(apply).not.toHaveBeenCalled();
        expect(onSetFullScreen).not.toHaveBeenCalled();
        expect(vm.greenFlag).not.toHaveBeenCalled();
    });

    test('当てるのに失敗したら（ブロックは元に戻る）、動かさない', async () => {
        const vm = makeVm();
        const onSetFullScreen = jest.fn();
        const targetCodeToBlocks = jest.fn(() =>
            Promise.resolve({ result: true, apply: () => Promise.reject(new Error('boom')) }),
        );
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        await expect(startMobileRun({ vm, isStarted: false, onSetFullScreen, targetCodeToBlocks })).resolves.toBe(
            false,
        );
        expect(onSetFullScreen).not.toHaveBeenCalled();
        expect(vm.greenFlag).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });
});
