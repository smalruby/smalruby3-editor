/* eslint-env jest */
import { setStuduinoSettings } from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import { cleanup, render } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { StuduinoModeSync } from '../../../src/containers/studuino-mode-sync.jsx';

// Writing to Studuino opens the same port as the normal mode: entering the Studuino mode closes the port of
// the normal mode while it is open, on every way into the mode (#4539).
const makeVm = ({ studuino = false, portOpen = false } = {}) => {
    const runtime = new EventEmitter();
    runtime.extensionStorage = {};
    const ext = {
        isPortOpen: jest.fn(() => portOpen),
        closePort: jest.fn(() => Promise.resolve()),
    };
    runtime.peripheralExtensions = { smalrubotS1: ext };
    if (studuino) setStuduinoSettings(runtime, { mode: 'studuino' });
    const vm = {
        runtime,
        extensionManager: { isExtensionLoaded: () => true, loadExtensionURL: jest.fn() },
    };
    return { vm, ext };
};

const renderSync = (vm) =>
    render(<StuduinoModeSync vm={vm} onPendingApplied={jest.fn()} onSettings={jest.fn()} pendingSettings={null} />);

afterEach(cleanup);

describe('StuduinoModeSync closes the port of the normal mode (#4539)', () => {
    test('closes the port when the settings turn to the Studuino mode while it is open', () => {
        const { vm, ext } = makeVm({ portOpen: true });
        renderSync(vm);
        expect(ext.closePort).not.toHaveBeenCalled();
        setStuduinoSettings(vm.runtime, { mode: 'studuino' });
        expect(ext.closePort).toHaveBeenCalledTimes(1);
    });

    test('closes the port when a project of the Studuino mode is read in while it is open', () => {
        const { vm, ext } = makeVm({ portOpen: true });
        renderSync(vm);
        vm.runtime.extensionStorage = { smalrubotS1: { version: 1, mode: 'studuino' } };
        vm.runtime.emit('PROJECT_LOADED');
        expect(ext.closePort).toHaveBeenCalledTimes(1);
    });

    test('does not close the port when it is not open', () => {
        const { vm, ext } = makeVm({ studuino: true, portOpen: false });
        renderSync(vm);
        vm.runtime.emit('PROJECT_LOADED');
        expect(ext.closePort).not.toHaveBeenCalled();
    });

    test('does not close the port in the normal mode', () => {
        const { vm, ext } = makeVm({ portOpen: true });
        renderSync(vm);
        vm.runtime.emit('PROJECT_LOADED');
        setStuduinoSettings(vm.runtime, { mode: 'normal', ports: { A0: 'light_sensor' } });
        expect(ext.closePort).not.toHaveBeenCalled();
    });

    test('works without the extension (not loaded yet)', () => {
        const { vm } = makeVm({ studuino: true });
        vm.runtime.peripheralExtensions = {};
        expect(() => renderSync(vm)).not.toThrow();
    });
});
