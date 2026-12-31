import React from 'react';
import configureStore from 'redux-mock-store';
import {render} from '@testing-library/react';
import VM from '@smalruby/scratch-vm';

import vmListenerHOC from '../../../src/lib/vm-listener-hoc.jsx';
// === Smalruby: Start of close connection lost alerts ===
import {createStore} from 'redux';
import alertsReducer, {showStandardAlert} from '../../../src/reducers/alerts';
// === Smalruby: End of close connection lost alerts ===
import '@testing-library/jest-dom';

describe('VMListenerHOC', () => {
    const mockStore = configureStore();
    let store;
    let vm;

    beforeEach(() => {
        vm = new VM();
        store = mockStore({
            scratchGui: {
                mode: {},
                modals: {},
                vm: vm
            }
        });
    });

    test('vm green flag event is bound to the passed in prop callback', () => {
        const Component = () => (<div />);
        const WrappedComponent = vmListenerHOC(Component);
        const onGreenFlag = jest.fn();
        render(
            <WrappedComponent
                store={store}
                vm={vm}
                onGreenFlag={onGreenFlag}
            />
        );
        expect(onGreenFlag).not.toHaveBeenCalled();
        vm.emit('PROJECT_START');
        expect(onGreenFlag).toHaveBeenCalled();
    });

    test('onGreenFlag is not passed to the children', () => {
        const Component = ({onGreenFlag}) => (
            <div id="onGreenFlag">{`${onGreenFlag ?
                onGreenFlag() :
                onGreenFlag
            }`}</div>
        );
        const WrappedComponent = vmListenerHOC(Component);
        const {container} = render(
            <WrappedComponent
                store={store}
                vm={vm}
                onGreenFlag={jest.fn()}
            />
        );
        const element = container.querySelector('#onGreenFlag');
        expect(element).toHaveTextContent(/undefined/i);
    });

    test('targetsUpdate event from vm triggers targets update action', () => {
        const Component = () => (<div />);
        const WrappedComponent = vmListenerHOC(Component);
        render(
            <WrappedComponent
                store={store}
                vm={vm}
            />
        );
        const targetList = [];
        const editingTarget = 'id';
        vm.emit('targetsUpdate', {targetList, editingTarget});
        const actions = store.getActions();
        expect(actions[0].type).toEqual('scratch-gui/targets/UPDATE_TARGET_LIST');
        expect(actions[0].targets).toEqual(targetList);
        expect(actions[0].editingTarget).toEqual(editingTarget);
    });

    test('targetsUpdate does not dispatch if the sound recorder is visible', () => {
        const Component = () => (<div />);
        const WrappedComponent = vmListenerHOC(Component);
        store = mockStore({
            scratchGui: {
                mode: {},
                modals: {soundRecorder: true},
                vm: vm
            }
        });
        render(
            <WrappedComponent
                store={store}
                vm={vm}
            />
        );
        const targetList = [];
        const editingTarget = 'id';
        vm.emit('targetsUpdate', {targetList, editingTarget});
        const actions = store.getActions();
        expect(actions.length).toEqual(0);
    });

    test('PROJECT_CHANGED does dispatch if the sound recorder is visible', () => {
        const Component = () => (<div />);
        const WrappedComponent = vmListenerHOC(Component);
        store = mockStore({
            scratchGui: {
                mode: {},
                modals: {soundRecorder: true},
                vm: vm
            }
        });
        render(
            <WrappedComponent
                store={store}
                vm={vm}
            />
        );
        vm.emit('PROJECT_CHANGED');
        const actions = store.getActions();
        expect(actions.length).toEqual(1);
    });

    test('PROJECT_CHANGED does not dispatch if in fullscreen mode', () => {
        const Component = () => (<div />);
        const WrappedComponent = vmListenerHOC(Component);
        store = mockStore({
            scratchGui: {
                mode: {isFullScreen: true},
                modals: {soundRecorder: true},
                vm: vm
            }
        });
        render(
            <WrappedComponent
                store={store}
                vm={vm}
            />
        );
        vm.emit('PROJECT_CHANGED');
        const actions = store.getActions();
        expect(actions.length).toEqual(0);
    });

    test('keypresses go to the vm', () => {
        const Component = () => (<div />);
        const WrappedComponent = vmListenerHOC(Component);

        // Mock document.addEventListener so we can trigger keypresses manually
        // Cannot use the enzyme simulate method because that only works on synthetic events
        const eventTriggers = {};
        document.addEventListener = jest.fn((event, cb) => {
            eventTriggers[event] = cb;
        });

        vm.postIOData = jest.fn();

        store = mockStore({
            scratchGui: {
                mode: {isFullScreen: true},
                modals: {soundRecorder: true},
                vm: vm
            }
        });
        render(
            <WrappedComponent
                attachKeyboardEvents
                store={store}
                vm={vm}
            />
        );

        // keydown with an HTML target (e.g. project title input) should not be forwarded to VM
        const inputEl = document.createElement('input');
        eventTriggers.keydown({key: 'A', target: inputEl});
        expect(vm.postIOData).not.toHaveBeenLastCalledWith('keyboard', {key: 'A', isDown: true});

        // keydown with an SVG target (Blockly workspace) should always be forwarded to VM
        // even when a block has Blockly focus, so game controls work from the Code tab
        const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        eventTriggers.keydown({key: 'A', target: svgEl});
        expect(vm.postIOData).toHaveBeenLastCalledWith('keyboard', {key: 'A', isDown: true});

        // keydown/up with target as the document are sent to the vm via postIOData
        eventTriggers.keydown({key: 'A', target: document});
        expect(vm.postIOData).toHaveBeenLastCalledWith('keyboard', {key: 'A', isDown: true});

        eventTriggers.keyup({key: 'A', target: document});
        expect(vm.postIOData).toHaveBeenLastCalledWith('keyboard', {key: 'A', isDown: false});

        // When key is 'Dead' e.g. bluetooth keyboards on iOS, it sends keyCode instead
        // because the VM can process both named keys or keyCodes as the `key` property
        eventTriggers.keyup({key: 'Dead', keyCode: 10, target: document});
        expect(vm.postIOData).toHaveBeenLastCalledWith('keyboard', {key: 10, isDown: false});
    });

    // === Smalruby: Start of checkboxes by Space ===
    describe('keyup outside of the body', () => {
        let eventTriggers;

        const inputOf = type => {
            const input = document.createElement('input');
            input.type = type;
            return input;
        };
        const releaseSpaceOn = target => {
            const event = {key: ' ', keyCode: 32, target, preventDefault: jest.fn()};
            eventTriggers.keyup(event);
            return event;
        };

        beforeEach(() => {
            eventTriggers = {};
            document.addEventListener = jest.fn((event, cb) => {
                eventTriggers[event] = cb;
            });
            vm.postIOData = jest.fn();
            const WrappedComponent = vmListenerHOC(() => (<div />));
            render(
                <WrappedComponent
                    attachKeyboardEvents
                    store={store}
                    vm={vm}
                />
            );
        });

        test('Space released on a checkbox is left to the browser, which presses it', () => {
            expect(releaseSpaceOn(inputOf('checkbox')).preventDefault).not.toHaveBeenCalled();
        });

        test('Space released on a checkbox still goes to the vm', () => {
            // pressed elsewhere (the stage), then released on the checkbox: the key must not stay down
            eventTriggers.keydown({key: ' ', keyCode: 32, target: document.body, preventDefault: jest.fn()});
            expect(vm.postIOData).toHaveBeenLastCalledWith('keyboard', {key: ' ', isDown: true});
            releaseSpaceOn(inputOf('checkbox'));
            expect(vm.postIOData).toHaveBeenLastCalledWith('keyboard', {key: ' ', isDown: false});
        });

        test.each([
            ['a button', () => document.createElement('button')],
            ['a radio button', () => inputOf('radio')],
            ['a text input', () => inputOf('text')],
            ['the workspace', () => document.createElementNS('http://www.w3.org/2000/svg', 'svg')]
        ])('Space released on %s is cancelled as before', (_name, create) => {
            expect(releaseSpaceOn(create()).preventDefault).toHaveBeenCalledTimes(1);
        });
    });
    // === Smalruby: End of checkboxes by Space ===

    // === Smalruby: Start of close connection lost alerts ===
    describe('connection lost alerts', () => {
        let connected;
        let realStore;
        let view;

        const shownIds = () => realStore.getState().scratchGui.alerts.alertsList.map(a => a.alertId || a.extensionId);

        beforeEach(() => {
            connected = {meshV2: false, microbit: false};
            Object.keys(connected).forEach(id => {
                vm.runtime.registerPeripheralExtension(id, {isConnected: () => connected[id]});
            });
            const scratchGui = {mode: {}, modals: {}, vm};
            realStore = createStore((state, action) => ({
                scratchGui: {...scratchGui, alerts: alertsReducer(state?.scratchGui.alerts, action)}
            }));
            const WrappedComponent = vmListenerHOC(() => (<div />));
            view = render(
                <WrappedComponent
                    store={realStore}
                    vm={vm}
                />
            );
            realStore.dispatch(showStandardAlert('creating'));
            vm.emit('PERIPHERAL_CONNECTION_LOST_ERROR', {extensionId: 'meshV2'});
            vm.emit('PERIPHERAL_CONNECTION_LOST_ERROR', {extensionId: 'microbit'});
        });

        test('are closed when the extension is connected again, and the others stay', () => {
            connected.meshV2 = true;
            vm.emit('PERIPHERAL_CONNECTED');
            expect(shownIds()).toEqual(['creating', 'microbit']);
        });

        test('do not pile up while losing and connecting again', () => {
            for (let i = 0; i < 3; i++) {
                connected.meshV2 = true;
                vm.emit('PERIPHERAL_CONNECTED');
                connected.meshV2 = false;
                vm.emit('PERIPHERAL_CONNECTION_LOST_ERROR', {extensionId: 'meshV2'});
            }
            expect(shownIds().filter(id => id === 'meshV2')).toHaveLength(1);
        });

        test('stay when the extension could not be connected', () => {
            vm.emit('PERIPHERAL_REQUEST_ERROR', {extensionId: 'meshV2'});
            expect(shownIds()).toEqual(['creating', 'meshV2', 'microbit']);
        });

        test('are not handled after unmount', () => {
            view.unmount();
            connected.meshV2 = true;
            vm.emit('PERIPHERAL_CONNECTED');
            expect(shownIds()).toContain('meshV2');
            expect(vm.listenerCount('PERIPHERAL_CONNECTED')).toBe(0);
        });
    });
    // === Smalruby: End of close connection lost alerts ===
});
