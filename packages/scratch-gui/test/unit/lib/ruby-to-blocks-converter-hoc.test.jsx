// === Smalruby: This file is Smalruby-specific (Ruby to blocks converter HOC tests) ===
import React from 'react';
import configureStore from 'redux-mock-store';
import RubyToBlocksConverterHOC from '../../../src/lib/ruby-to-blocks-converter-hoc.jsx';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/ruby-to-blocks-converter', () => ({
    NullRubyToBlocksConverter: { result: true, errors: [], apply: () => Promise.resolve() },
    targetCodeToBlocks: jest.fn(),
}));

jest.mock('../../../src/lib/module-sync', () => ({
    syncModules: jest.fn(async () => {}),
}));

const { targetCodeToBlocks } = require('../../../src/lib/ruby-to-blocks-converter');
const { syncModules } = require('../../../src/lib/module-sync');

// Issue #2560: Japanese lines that make no Ruby stay only in the editor. Saving, submitting
// and the green flag go through the HOC, which used to see only `rubyCode.modified` and saved
// the program without those lines. While they are there, the HOC stops like a Ruby error.
describe('RubyToBlocksConverterHOC', () => {
    const mockStore = configureStore();
    const target = { id: 'sprite1', isStage: false };
    let vm;

    const renderHOC = (dnclState, rubyCode = { modified: false, target, code: '' }, rubyVersion = '2') => {
        vm = { setEditingTarget: jest.fn(), runtime: { emit: jest.fn() } };
        const store = mockStore({
            scratchGui: {
                dnclMode: dnclState,
                targets: { editingTarget: 'sprite1' },
                rubyCode,
                settings: { rubyVersion },
                vm,
            },
        });
        let captured;
        const Component = (props) => {
            captured = props.targetCodeToBlocks;
            return <div />;
        };
        const Wrapped = RubyToBlocksConverterHOC(Component);
        renderWithIntl(<Wrapped store={store} />);
        return { store, targetCodeToBlocksProp: captured };
    };

    beforeEach(() => {
        targetCodeToBlocks.mockReset();
        syncModules.mockReset();
        syncModules.mockImplementation(async () => {});
    });

    test('stops on the Japanese tab when the Japanese program has lines with an error', async () => {
        const { store, targetCodeToBlocksProp } = renderHOC({ dnclMode: true, japaneseEditError: true });
        const converter = await targetCodeToBlocksProp(null);
        expect(converter.result).toBe(false);
        expect(targetCodeToBlocks).not.toHaveBeenCalled();
        expect(vm.setEditingTarget).toHaveBeenCalledWith('sprite1');
        const types = store.getActions().map((a) => a.type);
        expect(store.getActions()).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ type: 'scratch-gui/navigation/ACTIVATE_TAB', activeTabIndex: 4 }),
            ]),
        );
        expect(store.getActions()).toEqual(
            expect.arrayContaining([expect.objectContaining({ alertId: 'convertJapaneseError' })]),
        );
        expect(types).not.toContain('smalruby3-gui/ruby-code/CONVERTED_RUBYCODE');
    });

    test('stops even when the Ruby code is modified', async () => {
        const { targetCodeToBlocksProp } = renderHOC(
            { dnclMode: true, japaneseEditError: true },
            { modified: true, target, code: 'move(10)' },
        );
        const converter = await targetCodeToBlocksProp(null);
        expect(converter.result).toBe(false);
        expect(targetCodeToBlocks).not.toHaveBeenCalled();
    });

    test('passes when the Japanese program has no error', async () => {
        const { targetCodeToBlocksProp } = renderHOC({ dnclMode: true, japaneseEditError: false });
        const converter = await targetCodeToBlocksProp(null);
        expect(converter.result).toBe(true);
        expect(vm.setEditingTarget).not.toHaveBeenCalled();
    });

    // Issue #3512: autosave converts the Ruby too, but must not open a tab or show an alert.
    describe('silent (autosave)', () => {
        test('stops quietly when the Japanese program has lines with an error', async () => {
            const { store, targetCodeToBlocksProp } = renderHOC({ dnclMode: true, japaneseEditError: true });
            const converter = await targetCodeToBlocksProp(null, { silent: true });
            expect(converter.result).toBe(false);
            expect(vm.setEditingTarget).not.toHaveBeenCalled();
            expect(store.getActions()).toEqual([]);
        });

        test('stops quietly when the Ruby has an error', async () => {
            targetCodeToBlocks.mockResolvedValueOnce({ result: false, errors: [{ row: 1 }], apply: jest.fn() });
            const { store, targetCodeToBlocksProp } = renderHOC(
                { dnclMode: false },
                { modified: true, target, code: 'move(' },
            );
            const converter = await targetCodeToBlocksProp(null, { silent: true });
            expect(converter.result).toBe(false);
            expect(vm.setEditingTarget).not.toHaveBeenCalled();
            expect(store.getActions()).toEqual([]);
            // 次の呼び出しは待たずに変換する
            targetCodeToBlocks.mockResolvedValueOnce({ result: true, errors: [], apply: jest.fn() });
            expect((await targetCodeToBlocksProp(null)).result).toBe(true);
        });
    });

    // Issue #3042: the lessons count "edited in the Ruby tab and run". Applying the edited Ruby
    // tells the runtime, so that the goal monitor sees the scripts run after it.
    describe('tells the runtime that the edited Ruby became blocks', () => {
        const modifiedRuby = { modified: true, target, code: 'move(10)' };

        test('after the edited Ruby was applied', async () => {
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);
            const converter = await targetCodeToBlocksProp(null);
            expect(vm.runtime.emit).not.toHaveBeenCalled();
            await converter.apply();
            expect(vm.runtime.emit).toHaveBeenCalledWith('SMALRUBY_RUBY_EDIT_APPLIED');
        });

        test('not for the Japanese program', async () => {
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: true, japaneseEditError: false }, modifiedRuby);
            const converter = await targetCodeToBlocksProp(null);
            await converter.apply();
            expect(vm.runtime.emit).not.toHaveBeenCalled();
        });

        test('not when the Ruby is not modified', async () => {
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false });
            const converter = await targetCodeToBlocksProp(null);
            await converter.apply();
            expect(vm.runtime.emit).not.toHaveBeenCalled();
        });
    });

    // Issue #3562: saving, the green flag and the other callers convert the edited Ruby through
    // the HOC and clear its modified flag. Leaving the Ruby tab then converts nothing, so the HOC
    // syncs the modules to the other sprites, as the Ruby tab does when it is left (v2).
    describe('syncs the modules of the edited Ruby to the other sprites', () => {
        const modifiedRuby = { modified: true, target, code: 'module M\nend' };
        const intl = { formatMessage: jest.fn() };

        test('after the edited Ruby was applied (v2)', async () => {
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply });
            const { store, targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);
            const converter = await targetCodeToBlocksProp(intl);
            expect(syncModules).not.toHaveBeenCalled();
            await converter.apply();
            expect(syncModules).toHaveBeenCalledTimes(1);
            expect(syncModules).toHaveBeenCalledWith(vm, target, intl, '2');
            expect(apply.mock.invocationCallOrder[0]).toBeLessThan(syncModules.mock.invocationCallOrder[0]);
            expect(store.getActions().map((a) => a.type)).toContain('smalruby3-gui/ruby-code/CONVERTED_RUBYCODE');
        });

        test('also for the program written in Japanese', async () => {
            targetCodeToBlocks.mockResolvedValue({
                result: true,
                errors: [],
                apply: jest.fn(() => Promise.resolve()),
            });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: true, japaneseEditError: false }, modifiedRuby);
            await (await targetCodeToBlocksProp(intl)).apply();
            expect(syncModules).toHaveBeenCalledTimes(1);
        });

        test('not for Ruby v1', async () => {
            targetCodeToBlocks.mockResolvedValue({
                result: true,
                errors: [],
                apply: jest.fn(() => Promise.resolve()),
            });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby, '1');
            await (await targetCodeToBlocksProp(intl)).apply();
            expect(syncModules).not.toHaveBeenCalled();
        });

        test('not when the Ruby is not modified', async () => {
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false });
            await (await targetCodeToBlocksProp(intl)).apply();
            expect(syncModules).not.toHaveBeenCalled();
        });

        test('not when the apply failed', async () => {
            targetCodeToBlocks.mockResolvedValue({
                result: true,
                errors: [],
                apply: jest.fn(() => Promise.reject(new Error('apply failed'))),
            });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);
            await expect((await targetCodeToBlocksProp(intl)).apply()).rejects.toThrow('apply failed');
            expect(syncModules).not.toHaveBeenCalled();
        });

        test('a failed sync does not fail the apply', async () => {
            targetCodeToBlocks.mockResolvedValue({
                result: true,
                errors: [],
                apply: jest.fn(() => Promise.resolve()),
            });
            syncModules.mockImplementation(async () => {
                throw new Error('sync failed');
            });
            const { store, targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);
            await expect((await targetCodeToBlocksProp(intl)).apply()).resolves.toBeUndefined();
            expect(store.getActions().map((a) => a.type)).toContain('smalruby3-gui/ruby-code/CONVERTED_RUBYCODE');
        });

        test('a call during the sync waits for the sync to end', async () => {
            let endSync;
            syncModules.mockImplementation(
                () =>
                    new Promise((resolve) => {
                        endSync = resolve;
                    }),
            );
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks.mockResolvedValueOnce({ result: true, errors: [], apply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const applied = (await targetCodeToBlocksProp(intl)).apply();
            let secondDone = false;
            const second = targetCodeToBlocksProp(intl).then((converter) => {
                secondDone = true;
                return converter;
            });
            for (let i = 0; i < 5; i++) await Promise.resolve();
            expect(syncModules).toHaveBeenCalledTimes(1);
            expect(secondDone).toBe(false);

            endSync();
            await applied;
            await (await second).apply();
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(1);
            expect(syncModules).toHaveBeenCalledTimes(1);
        });
    });

    // A command of the Ruby tab that the Japanese cannot write keeps the Japanese tab from being pressed
    // for a while (lib/japanese-tab-lock.js).
    describe('writes the time the Japanese tab became unusable', () => {
        const modifiedRuby = { modified: true, target, code: 'x = 3' };
        const UNUSABLE_AT_KEY = 'smalruby:japaneseUnusableAt';
        const convertedTo = (blocks) => {
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply, blocks });
        };
        const setX = {
            a: { opcode: 'motion_setx', shadow: false },
            b: { opcode: 'math_number', shadow: true },
        };

        beforeEach(() => {
            window.localStorage.removeItem(UNUSABLE_AT_KEY);
        });

        test('after the Ruby with a block the Japanese cannot write was applied', async () => {
            convertedTo(setX);
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);
            const converter = await targetCodeToBlocksProp(null);
            expect(window.localStorage.getItem(UNUSABLE_AT_KEY)).toBeNull();
            await converter.apply();
            expect(Number(window.localStorage.getItem(UNUSABLE_AT_KEY))).toBeGreaterThan(0);
        });

        test('not when every block can be written in Japanese', async () => {
            convertedTo({
                a: { opcode: 'data_setvariableto', shadow: false },
                b: { opcode: 'text', shadow: true },
            });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);
            const converter = await targetCodeToBlocksProp(null);
            await converter.apply();
            expect(window.localStorage.getItem(UNUSABLE_AT_KEY)).toBeNull();
        });

        test('not for the Japanese program', async () => {
            convertedTo(setX);
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: true, japaneseEditError: false }, modifiedRuby);
            const converter = await targetCodeToBlocksProp(null);
            await converter.apply();
            expect(window.localStorage.getItem(UNUSABLE_AT_KEY)).toBeNull();
        });
    });

    // Issue #3068: the green flag, a tab switch, saving and a press of a key or the stage each call
    // the HOC. A call that came while another one was converting (or applying) converted the same
    // Ruby again and applied it twice: the second apply made all the blocks again and stopped the
    // scripts that the first one had let start.
    describe('makes one conversion of the calls that come at the same time', () => {
        const modifiedRuby = { modified: true, target, code: 'move(10)' };

        const deferred = () => {
            let resolve;
            let reject;
            const promise = new Promise((res, rej) => {
                resolve = res;
                reject = rej;
            });
            return { promise, resolve, reject };
        };

        test('a call during the conversion waits and does not convert the same Ruby again', async () => {
            const conversion = deferred();
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks.mockReturnValueOnce(conversion.promise);
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const first = targetCodeToBlocksProp(null);
            const second = targetCodeToBlocksProp(null);
            conversion.resolve({ result: true, errors: [], apply });
            const firstConverter = await first;
            await firstConverter.apply();
            const secondConverter = await second;

            expect(targetCodeToBlocks).toHaveBeenCalledTimes(1);
            expect(secondConverter.result).toBe(true);
            await secondConverter.apply();
            expect(apply).toHaveBeenCalledTimes(1);
        });

        test('a call during the apply waits for the apply to end', async () => {
            const applying = deferred();
            const apply = jest.fn(() => applying.promise);
            targetCodeToBlocks.mockResolvedValueOnce({ result: true, errors: [], apply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const firstConverter = await targetCodeToBlocksProp(null);
            const applied = firstConverter.apply();
            let secondDone = false;
            const second = targetCodeToBlocksProp(null).then((converter) => {
                secondDone = true;
                return converter;
            });
            await Promise.resolve();
            await Promise.resolve();
            expect(secondDone).toBe(false);

            applying.resolve();
            await applied;
            const secondConverter = await second;
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(1);
            await secondConverter.apply();
            expect(apply).toHaveBeenCalledTimes(1);
        });

        test('a call after the Ruby changed again converts the new Ruby', async () => {
            const conversion = deferred();
            const firstApply = jest.fn(() => Promise.resolve());
            const secondApply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks
                .mockReturnValueOnce(conversion.promise)
                .mockResolvedValueOnce({ result: true, errors: [], apply: secondApply });
            const rubyCode = { ...modifiedRuby };
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, rubyCode);

            const first = targetCodeToBlocksProp(null);
            const second = targetCodeToBlocksProp(null);
            conversion.resolve({ result: true, errors: [], apply: firstApply });
            const firstConverter = await first;
            // The Ruby is edited again before the first conversion is applied.
            rubyCode.code = 'move(20)';
            await firstConverter.apply();
            const secondConverter = await second;

            expect(targetCodeToBlocks).toHaveBeenCalledTimes(2);
            expect(targetCodeToBlocks.mock.calls[1][2]).toBe('move(20)');
            await secondConverter.apply();
            expect(secondApply).toHaveBeenCalledTimes(1);
        });

        test('a call after a conversion with an error converts again', async () => {
            const conversion = deferred();
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks
                .mockReturnValueOnce(conversion.promise)
                .mockResolvedValueOnce({ result: true, errors: [], apply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const first = targetCodeToBlocksProp(null);
            const second = targetCodeToBlocksProp(null);
            conversion.resolve({ result: false, errors: [{ row: 1 }], apply: jest.fn() });
            expect((await first).result).toBe(false);
            const secondConverter = await second;
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(2);
            expect(secondConverter.result).toBe(true);
        });

        test('a call after a conversion that threw converts again', async () => {
            const conversion = deferred();
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks
                .mockReturnValueOnce(conversion.promise)
                .mockResolvedValueOnce({ result: true, errors: [], apply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const first = targetCodeToBlocksProp(null);
            const second = targetCodeToBlocksProp(null);
            conversion.reject(new Error('broken'));
            await expect(first).rejects.toThrow('broken');
            const secondConverter = await second;
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(2);
            expect(secondConverter.result).toBe(true);
        });

        test('a call after the apply failed converts again', async () => {
            const firstApply = jest.fn(() => Promise.reject(new Error('apply failed')));
            const secondApply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks
                .mockResolvedValueOnce({ result: true, errors: [], apply: firstApply })
                .mockResolvedValueOnce({ result: true, errors: [], apply: secondApply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const firstConverter = await targetCodeToBlocksProp(null);
            const second = targetCodeToBlocksProp(null);
            await expect(firstConverter.apply()).rejects.toThrow('apply failed');
            const secondConverter = await second;
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(2);
            await secondConverter.apply();
            expect(secondApply).toHaveBeenCalledTimes(1);
        });

        // The Ruby applied before an apply that failed is not on the blocks any more: a call that
        // waited for the failed one converts the Ruby again even when it is the same as that one.
        test('a call after the apply failed converts again even if the Ruby was applied before', async () => {
            const firstApply = jest.fn(() => Promise.resolve());
            const failedApply = jest.fn(() => Promise.reject(new Error('apply failed')));
            const thirdApply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks
                .mockResolvedValueOnce({ result: true, errors: [], apply: firstApply })
                .mockResolvedValueOnce({ result: true, errors: [], apply: failedApply })
                .mockResolvedValueOnce({ result: true, errors: [], apply: thirdApply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            await (await targetCodeToBlocksProp(null)).apply();
            const failedConverter = await targetCodeToBlocksProp(null);
            const third = targetCodeToBlocksProp(null);
            await expect(failedConverter.apply()).rejects.toThrow('apply failed');
            const thirdConverter = await third;
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(3);
            await thirdConverter.apply();
            expect(thirdApply).toHaveBeenCalledTimes(1);
        });

        // #3664: autosave to a computer file does not apply a conversion made for a project that
        // was replaced meanwhile. Releasing the converter lets the waiting calls go on, and they
        // convert again: the Ruby was not applied.
        test('a call after the converter was released without the apply converts again', async () => {
            const firstApply = jest.fn(() => Promise.resolve());
            const secondApply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks
                .mockResolvedValueOnce({ result: true, errors: [], apply: firstApply })
                .mockResolvedValueOnce({ result: true, errors: [], apply: secondApply });
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const firstConverter = await targetCodeToBlocksProp(null);
            const second = targetCodeToBlocksProp(null);
            firstConverter.release();
            const secondConverter = await second;
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(2);
            expect(firstApply).not.toHaveBeenCalled();
            await secondConverter.apply();
            expect(secondApply).toHaveBeenCalledTimes(1);
        });

        test('a release after the apply does not let a later conversion run beside another', async () => {
            const conversion = deferred();
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks
                .mockResolvedValueOnce({ result: true, errors: [], apply })
                .mockReturnValueOnce(conversion.promise);
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const firstConverter = await targetCodeToBlocksProp(null);
            await firstConverter.apply();
            // the Ruby is still modified in the mock store: the next call converts again
            const second = targetCodeToBlocksProp(null);
            await Promise.resolve();
            firstConverter.release();
            let thirdStarted = false;
            const third = targetCodeToBlocksProp(null).then((converter) => {
                thirdStarted = true;
                return converter;
            });
            await Promise.resolve();
            await Promise.resolve();
            expect(thirdStarted).toBe(false);
            conversion.resolve({ result: true, errors: [], apply });
            await (await second).apply();
            await third;
            expect(thirdStarted).toBe(true);
        });

        test('three calls at the same time make one conversion', async () => {
            const conversion = deferred();
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks.mockReturnValueOnce(conversion.promise);
            const { targetCodeToBlocksProp } = renderHOC({ dnclMode: false }, modifiedRuby);

            const first = targetCodeToBlocksProp(null);
            const others = [targetCodeToBlocksProp(null), targetCodeToBlocksProp(null)];
            conversion.resolve({ result: true, errors: [], apply });
            await (await first).apply();
            const converters = await Promise.all(others);
            await Promise.all(converters.map((c) => c.apply()));
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(1);
            expect(apply).toHaveBeenCalledTimes(1);
        });

        // Each caller has its own HOC: the Ruby tab (a key or a press of the stage) and the green
        // flag (controls) are two components. They share the conversion of their VM.
        test('the HOCs of two components on the same VM make one conversion', async () => {
            const conversion = deferred();
            const apply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks.mockReturnValueOnce(conversion.promise);
            const { store, targetCodeToBlocksProp: rubyTabCall } = renderHOC({ dnclMode: false }, modifiedRuby);
            let flagCall;
            const Flag = (props) => {
                flagCall = props.targetCodeToBlocks;
                return <div />;
            };
            const WrappedFlag = RubyToBlocksConverterHOC(Flag);
            renderWithIntl(<WrappedFlag store={store} />);
            expect(flagCall).not.toBe(rubyTabCall);

            const first = rubyTabCall(null);
            const second = flagCall(null);
            conversion.resolve({ result: true, errors: [], apply });
            await (await first).apply();
            await (await second).apply();
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(1);
            expect(apply).toHaveBeenCalledTimes(1);
        });

        test('the HOCs on different VMs do not wait for each other', async () => {
            const conversion = deferred();
            const otherApply = jest.fn(() => Promise.resolve());
            targetCodeToBlocks
                .mockReturnValueOnce(conversion.promise)
                .mockResolvedValueOnce({ result: true, errors: [], apply: otherApply });
            const { targetCodeToBlocksProp: firstCall } = renderHOC({ dnclMode: false }, modifiedRuby);
            const { targetCodeToBlocksProp: otherCall } = renderHOC({ dnclMode: false }, modifiedRuby);

            const first = firstCall(null);
            const otherConverter = await otherCall(null);
            expect(targetCodeToBlocks).toHaveBeenCalledTimes(2);
            await otherConverter.apply();
            expect(otherApply).toHaveBeenCalledTimes(1);
            conversion.resolve({ result: false, errors: [], apply: jest.fn() });
            expect((await first).result).toBe(false);
        });
    });
});
