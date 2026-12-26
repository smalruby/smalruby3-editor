/* eslint-env jest */
// The step run of the Ruby tab (Issue #2922): what the toolbar asks of the step run of the VM.
import StepRun from '@smalruby/scratch-vm/src/smalruby/step-run';
import { EventEmitter } from 'events';
import { RubyStepRun, hasRunningScripts } from '../../../../src/containers/ruby-tab/ruby-step-run';

const makeThread = (target, blockId, extra = {}) => ({
    target,
    topBlock: 'hat',
    stack: [blockId],
    isKilled: false,
    status: 0,
    peekStack: () => blockId,
    blockContainer: { getBlock: (id) => ({ opcode: id === 'hat' ? 'event_whenflagclicked' : 'motion_movesteps' }) },
    ...extra,
});

const makeVm = () => {
    const runtime = new EventEmitter();
    runtime.threads = [];
    runtime.getIsHat = (opcode) => opcode.startsWith('event_when');
    const cat = { id: 'cat', isOriginal: true };
    const ball = { id: 'ball', isOriginal: true };
    return { runtime, cat, ball, editingTarget: cat };
};

describe('RubyStepRun', () => {
    test('hasRunningScripts leaves out the scripts of the monitors', () => {
        const { runtime, cat } = makeVm();
        expect(hasRunningScripts(runtime)).toBe(false);
        runtime.threads.push(makeThread(cat, 'b1', { updateMonitor: true }));
        expect(hasRunningScripts(runtime)).toBe(false);
        runtime.threads.push(makeThread(cat, 'b1'));
        expect(hasRunningScripts(runtime)).toBe(true);
    });

    test('with nothing running, 1 行ずつ starts the script at the cursor', () => {
        const vm = makeVm();
        const stepRun = new RubyStepRun({ vm });
        const startRun = jest.fn();
        expect(stepRun.step(startRun)).toBe('start');
        expect(startRun).toHaveBeenCalled();
        expect(stepRun.paused).toBe(false);
    });

    test('while scripts run, 1 行ずつ follows a script of the sprite the editor shows', () => {
        const vm = makeVm();
        const onChange = jest.fn();
        const stepRun = new RubyStepRun({ vm, onChange });
        const ballThread = makeThread(vm.ball, 'b1');
        const catThread = makeThread(vm.cat, 'c1');
        vm.runtime.threads.push(ballThread, catThread);
        const startRun = jest.fn();
        expect(stepRun.step(startRun)).toBe('step');
        expect(startRun).not.toHaveBeenCalled();
        expect(StepRun.of(vm.runtime).followedThread).toBe(catThread);
        expect(stepRun.paused).toBe(true);
        expect(onChange).toHaveBeenLastCalledWith(true);
        stepRun.resume();
        expect(stepRun.paused).toBe(false);
        expect(onChange).toHaveBeenLastCalledWith(false);
    });

    test('a clone of the shown sprite is followed as the sprite', () => {
        const vm = makeVm();
        const stepRun = new RubyStepRun({ vm });
        const clone = { id: 'clone', isOriginal: false, sprite: { clones: [vm.cat] } };
        const cloneThread = makeThread(clone, 'c1');
        vm.runtime.threads.push(makeThread(vm.ball, 'b1'), cloneThread);
        stepRun.step(jest.fn());
        expect(StepRun.of(vm.runtime).followedThread).toBe(cloneThread);
    });

    test('begin stops the run just started on its first line', () => {
        const vm = makeVm();
        const stepRun = new RubyStepRun({ vm });
        vm.runtime.threads.push(makeThread(vm.cat, 'c1'));
        stepRun.begin();
        expect(stepRun.paused).toBe(true);
    });

    test('dispose stops listening', () => {
        const vm = makeVm();
        const onChange = jest.fn();
        const stepRun = new RubyStepRun({ vm, onChange });
        stepRun.dispose();
        vm.runtime.threads.push(makeThread(vm.cat, 'c1'));
        StepRun.of(vm.runtime).pause();
        expect(onChange).not.toHaveBeenCalled();
    });
});
