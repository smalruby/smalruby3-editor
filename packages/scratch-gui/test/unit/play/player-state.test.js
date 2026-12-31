import EventEmitter from 'events';
import { OrderedMap } from 'immutable';
import { createPlayerStore } from '../../../src/play/player-state.js';

describe('play player state', () => {
    test('has what the stage reads, in the player mode', () => {
        const vm = new EventEmitter();
        const { locales, scratchGui } = createPlayerStore(vm).getState();
        expect(locales.isRtl).toBe(false);
        expect(scratchGui.vm).toBe(vm);
        expect(scratchGui.mode).toMatchObject({ isPlayerOnly: true, isFullScreen: false });
        expect(scratchGui.vmStatus.started).toBe(false);
    });

    test('follows the events of the VM', () => {
        const vm = new EventEmitter();
        const store = createPlayerStore(vm);
        const monitors = OrderedMap({ x: 1 });
        vm.emit('RUNTIME_STARTED');
        vm.emit('MONITORS_UPDATE', monitors);
        vm.emit('MIC_LISTENING', true);
        const { scratchGui } = store.getState();
        expect(scratchGui.vmStatus.started).toBe(true);
        expect(scratchGui.monitors).toBe(monitors);
        expect(scratchGui.micIndicator).toBe(true);
    });
});
