/* eslint-env jest */
import { GREEN_FLAG_NOT_STARTED } from '../../../src/containers/ruby-tab/constants';
import { runGreenFlagWithChangedCode } from '../../../src/lib/run-green-flag.js';

const makeVm = () => ({ emit: jest.fn(), start: jest.fn(), greenFlag: jest.fn() });

describe('runGreenFlagWithChangedCode', () => {
    test('変換の入口が無ければ、すぐに動かす', async () => {
        const vm = makeVm();
        await expect(runGreenFlagWithChangedCode({ vm })).resolves.toBe(true);
        expect(vm.start).toHaveBeenCalledTimes(1);
        expect(vm.greenFlag).toHaveBeenCalledTimes(1);
        expect(vm.emit).not.toHaveBeenCalled();
    });

    test('動いているときは vm.start を呼ばない', async () => {
        const vm = makeVm();
        await runGreenFlagWithChangedCode({ vm, isStarted: true });
        expect(vm.start).not.toHaveBeenCalled();
        expect(vm.greenFlag).toHaveBeenCalledTimes(1);
    });

    test('変換 → 当てる → 動かす前の処理 → 旗の順に進む（intl を渡す）', async () => {
        const vm = makeVm();
        const order = [];
        const intl = { locale: 'ja' };
        const targetCodeToBlocks = jest.fn(() => {
            order.push('convert');
            return Promise.resolve({ result: true, apply: () => Promise.resolve(order.push('apply')) });
        });
        vm.start.mockImplementation(() => order.push('start'));
        vm.greenFlag.mockImplementation(() => order.push('greenFlag'));
        await expect(
            runGreenFlagWithChangedCode({
                intl,
                vm,
                targetCodeToBlocks,
                beforeRun: () => order.push('beforeRun'),
            }),
        ).resolves.toBe(true);
        expect(targetCodeToBlocks).toHaveBeenCalledWith(intl);
        expect(order).toEqual(['convert', 'apply', 'beforeRun', 'start', 'greenFlag']);
    });

    test('変換に失敗したら、当てず・動かさず、始まらなかったことを知らせる（#4704）', async () => {
        const vm = makeVm();
        const apply = jest.fn();
        const beforeRun = jest.fn();
        const targetCodeToBlocks = jest.fn(() => Promise.resolve({ result: false, apply }));
        await expect(runGreenFlagWithChangedCode({ vm, targetCodeToBlocks, beforeRun })).resolves.toBe(false);
        expect(apply).not.toHaveBeenCalled();
        expect(beforeRun).not.toHaveBeenCalled();
        expect(vm.start).not.toHaveBeenCalled();
        expect(vm.greenFlag).not.toHaveBeenCalled();
        expect(vm.emit).toHaveBeenCalledWith(GREEN_FLAG_NOT_STARTED);
    });

    test('当てるのに失敗したら（ブロックは元に戻る）、動かさない', async () => {
        const vm = makeVm();
        const targetCodeToBlocks = jest.fn(() =>
            Promise.resolve({ result: true, apply: () => Promise.reject(new Error('boom')) }),
        );
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        await expect(runGreenFlagWithChangedCode({ vm, targetCodeToBlocks, label: 'Test' })).resolves.toBe(false);
        expect(vm.greenFlag).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalledWith('[Test] Ruby to blocks apply error:', expect.any(Error));
        consoleError.mockRestore();
    });
});
