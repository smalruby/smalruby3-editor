// === Smalruby: This file is Smalruby-specific (the step run of the Ruby tab) ===
//
// "⤼ 1 行ずつ" and "⏵ つづける" of the toolbar of the Ruby tab (Issue #2922). The VM stops the
// scripts and lets them go on one line at a time (scratch-vm/src/smalruby/step-run); this is what
// the Ruby tab asks of it.
//
// - One line is one block of a thread of the sprite the editor shows (a clone runs the lines of its
//   sprite): the step goes on until that thread goes to its next block. The other scripts go on
//   meanwhile and stop with it. When no script of the shown sprite runs, a script of another sprite
//   is followed.
// - Nothing runs yet: the script at the cursor is started, as the run button does, and stopped on
//   its first line.
// - The lines running now are lit by RubyRunningLines (./ruby-running-lines.js): while the scripts
//   are stopped, the lines they are stopped on stay lit.
import StepRun from '@smalruby/scratch-vm/src/smalruby/step-run';
import { originalTargetOf } from '../../lib/ruby-runtime-warning-lines';

/**
 * Whether a script runs now (the scripts of the monitors are not scripts of the program).
 * @param {object} runtime - The VM runtime.
 * @returns {boolean} true when one does.
 */
const hasRunningScripts = (runtime) =>
    (runtime.threads || []).some((thread) => !thread.updateMonitor && !thread.isKilled && thread.stack.length > 0);

class RubyStepRun {
    /**
     * @param {object} options - The options.
     * @param {object} options.vm - The VM.
     * @param {function(boolean): void} [options.onChange] - Told whether the scripts are stopped,
     *     each time it changes.
     */
    constructor({ vm, onChange }) {
        this.vm = vm;
        this.onChange = onChange || (() => {});
        this._handleState = this._handleState.bind(this);
        vm.runtime.on(StepRun.STEP_RUN_STATE, this._handleState);
        this._ofShownSprite = (thread) =>
            !!thread.target && originalTargetOf(thread.target) === this.vm.editingTarget;
    }

    dispose() {
        this.vm.runtime.removeListener(StepRun.STEP_RUN_STATE, this._handleState);
    }

    get _stepRun() {
        return StepRun.of(this.vm.runtime);
    }

    /**
     * Whether the scripts are stopped (or go on to their next line).
     * @returns {boolean} true while they are.
     */
    get paused() {
        return !!this.vm.runtime._smalrubyStepRun && this._stepRun.paused;
    }

    /**
     * "⤼ 1 行ずつ": go on one line, or start the script at the cursor when nothing runs.
     * @param {function(): void} startRun - Starts the script at the cursor, as the run button does,
     *     and calls `begin()` when it has started it.
     * @returns {string} 'step' when the scripts went on one line, 'start' when the run was started.
     */
    step(startRun) {
        if (hasRunningScripts(this.vm.runtime)) {
            this._stepRun.step(this._ofShownSprite);
            return 'step';
        }
        startRun();
        return 'start';
    }

    /**
     * Stop the run just started (by `step`) on its first line.
     */
    begin() {
        this._stepRun.begin(this._ofShownSprite);
    }

    /**
     * "⏵ つづける", leaving the Ruby tab: the scripts go on as usual.
     */
    resume() {
        if (this.vm.runtime._smalrubyStepRun) this._stepRun.resume();
    }

    _handleState({ paused }) {
        this.onChange(paused);
    }
}

export { RubyStepRun, hasRunningScripts };
