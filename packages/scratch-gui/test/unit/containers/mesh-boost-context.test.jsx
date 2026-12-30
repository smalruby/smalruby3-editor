/* eslint-env jest */
import { act, render } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { MeshBoostContext } from '../../../src/containers/mesh-boost-context.jsx';

const makeVm = (loaded = true) => {
    const vm = new EventEmitter();
    vm.meshLoaded = loaded;
    vm.extensionManager = { isExtensionLoaded: (id) => id === 'meshV2' && vm.meshLoaded };
    vm.setBoostContext = jest.fn();
    vm.runtime = {
        peripheralExtensions: loaded ? { meshV2: { setBoostContext: vm.setBoostContext } } : {},
    };
    return vm;
};

describe('MeshBoostContext (#5222)', () => {
    test('tells the VM each time the assignment or the full screen changes, always with both', () => {
        const vm = makeVm();
        const { rerender } = render(<MeshBoostContext fullScreen={false} inAssignment={false} vm={vm} />);
        expect(vm.setBoostContext).toHaveBeenLastCalledWith({ inAssignment: false, fullScreen: false });
        rerender(<MeshBoostContext fullScreen={false} inAssignment vm={vm} />);
        expect(vm.setBoostContext).toHaveBeenLastCalledWith({ inAssignment: true, fullScreen: false });
        rerender(<MeshBoostContext fullScreen inAssignment vm={vm} />);
        expect(vm.setBoostContext).toHaveBeenLastCalledWith({ inAssignment: true, fullScreen: true });
        rerender(<MeshBoostContext fullScreen={false} inAssignment vm={vm} />);
        expect(vm.setBoostContext).toHaveBeenLastCalledWith({ inAssignment: true, fullScreen: false });
        rerender(<MeshBoostContext fullScreen={false} inAssignment={false} vm={vm} />);
        expect(vm.setBoostContext).toHaveBeenLastCalledWith({ inAssignment: false, fullScreen: false });
    });

    test('tells it when the extension is added later', () => {
        jest.useFakeTimers();
        const vm = makeVm(false);
        render(<MeshBoostContext fullScreen inAssignment vm={vm} />);
        expect(vm.setBoostContext).not.toHaveBeenCalled();
        vm.runtime.peripheralExtensions.meshV2 = { setBoostContext: vm.setBoostContext };
        act(() => {
            vm.emit('EXTENSION_ADDED');
            vm.meshLoaded = true;
            jest.runAllTimers();
        });
        expect(vm.setBoostContext).toHaveBeenCalledWith({ inAssignment: true, fullScreen: true });
        jest.useRealTimers();
    });
});
