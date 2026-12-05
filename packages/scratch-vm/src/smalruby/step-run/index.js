// Step run (1 行ずつ, the Ruby tab): stop every script at its next block, and go on one line at a time.
//
// The sequencer asks `beforeBlock(thread, blockId)` before it runs each block of a thread (the one
// hook in engine/sequencer.js, between the Smalruby markers). While the step run is off it is not
// asked anything else, so the projects run as in Scratch.
//
// - pause(): every script stops before its next block (the block it is on is not run).
// - step(prefer): the scripts run as usual until one thread (the "followed" thread: a thread
//   `prefer` takes, such as one of the sprite the editor shows) goes on to another block; then every
//   script stops again before its next block. A block that waits (`wait(1)`) runs to its end, so one
//   step is one line of the Ruby, whatever time it takes. The other scripts go on meanwhile, so a
//   thread that waits for them (a message, `wait until`) does not stop the step for ever.
// - resume(): the scripts go on as usual.
//
// Stopping all the scripts (the stop button, the green flag) or the end of every script turns the
// step run off. The scripts that keep the monitors up to date are never stopped.

const Thread = require('../../engine/thread');

const STEP_RUN_STATE = 'SMALRUBY_STEP_RUN_STATE';

const RUN = 'run';
const PAUSED = 'paused';
const STEPPING = 'stepping';

/**
 * Whether a thread is on its hat, waiting for its event.
 * @param {Runtime} runtime - The VM runtime.
 * @param {Thread} thread - The thread.
 * @returns {boolean} true when it is.
 */
const isOnHat = (runtime, thread) => {
    const blockId = thread.peekStack();
    if (!blockId || blockId !== thread.topBlock || !thread.blockContainer) return false;
    const block = thread.blockContainer.getBlock(blockId);
    return !!(block && runtime.getIsHat(block.opcode));
};

/**
 * Whether a thread has no more blocks to run.
 * @param {Thread} thread - The thread.
 * @returns {boolean} true when it has ended or was stopped.
 */
const hasEnded = (thread) => thread.isKilled || thread.stack.length === 0 || thread.status === Thread.STATUS_DONE;

class StepRun {
    /**
     * @param {Runtime} runtime - The VM runtime.
     */
    constructor(runtime) {
        this.runtime = runtime;
        this._mode = RUN;
        this._thread = null;
        this._startBlock = null;
        this._startRan = false;
        this._off = this._off.bind(this);
        runtime.on('PROJECT_STOP_ALL', this._off);
        runtime.on('PROJECT_RUN_STOP', this._off);
    }

    static get STEP_RUN_STATE() {
        return STEP_RUN_STATE;
    }

    /**
     * Get the StepRun of the runtime, creating it on first use. The sequencer finds it there.
     * @param {Runtime} runtime - The VM runtime.
     * @returns {StepRun} The shared instance.
     */
    static of(runtime) {
        if (!runtime._smalrubyStepRun) {
            runtime._smalrubyStepRun = new StepRun(runtime);
        }
        return runtime._smalrubyStepRun;
    }

    /**
     * Whether the sequencer must ask before each block (the step run is on).
     * @returns {boolean} true while the scripts are stopped or go on one line.
     */
    get active() {
        return this._mode !== RUN;
    }

    /**
     * Whether the step run is on: the scripts are stopped, or go on to the next line.
     * @returns {boolean} true while it is on.
     */
    get paused() {
        return this._mode !== RUN;
    }

    /**
     * The thread the last step followed.
     * @returns {?Thread} The thread, or null.
     */
    get followedThread() {
        return this._thread;
    }

    /**
     * Stop every script before its next block.
     */
    pause() {
        this._setMode(PAUSED);
    }

    /**
     * Go on until the followed thread goes on to another block, then stop every script again.
     * @param {function(Thread): boolean} [prefer] - The threads to follow first (such as the threads
     *     of the sprite the editor shows). The last followed thread is kept while it runs and `prefer`
     *     takes it.
     * @returns {boolean} false when there is no script to go on with.
     */
    step(prefer = () => true) {
        const thread = this._threadToFollow(prefer);
        if (!thread) return false;
        this._thread = thread;
        this._startBlock = thread.peekStack();
        this._startRan = false;
        this._setMode(STEPPING);
        return true;
    }

    /**
     * Stop a run that has just started on its first line: a script on its hat goes on to the
     * block after the hat; a script without a hat stops before its first block.
     * @param {function(Thread): boolean} [prefer] - The threads to follow first.
     * @returns {boolean} false when there is no script to stop.
     */
    begin(prefer = () => true) {
        const thread = this._threadToFollow(prefer);
        if (!thread) return false;
        if (isOnHat(this.runtime, thread)) return this.step(prefer);
        this._thread = thread;
        this.pause();
        return true;
    }

    /**
     * Let the scripts go on as usual.
     */
    resume() {
        this._setMode(RUN);
    }

    /**
     * Asked by the sequencer before it runs a block of a thread.
     * @param {Thread} thread - The thread.
     * @param {string} blockId - The block it is about to run.
     * @returns {boolean} true when the block may run; false to stop the thread before it.
     */
    beforeBlock(thread, blockId) {
        if (this._mode === RUN || thread.updateMonitor) return true;
        if (this._mode === PAUSED) return false;
        // Stepping.
        if (thread === this._thread) {
            // A block that waits (`wait(1)`) is run again and again: it is the same line. A loop with
            // nothing in it (`loop do end`) comes back to its own block: that is its next line.
            if (blockId === this._startBlock && !(this._startRan && thread.peekStackFrame().isLoop)) {
                this._startRan = true;
                return true;
            }
            this._setMode(PAUSED);
            return false;
        }
        if (!this._thread || hasEnded(this._thread) || !this.runtime.threads.includes(this._thread)) {
            // The followed thread has ended, or was started over as a new thread (a message it
            // receives again): the step is over.
            this._setMode(PAUSED);
            return false;
        }
        return true;
    }

    /**
     * The thread a step follows.
     * @param {function(Thread): boolean} prefer - The threads to follow first.
     * @returns {?Thread} The thread, or null when no script runs.
     */
    _threadToFollow(prefer) {
        const threads = (this.runtime.threads || []).filter((thread) => !thread.updateMonitor && !hasEnded(thread));
        const last = this._thread;
        if (last) {
            // The same script, or the new thread it was started over as.
            const same = threads.includes(last)
                ? last
                : threads.find((thread) => thread.target === last.target && thread.topBlock === last.topBlock);
            if (same && prefer(same)) return same;
        }
        const ranks = [
            (thread) => prefer(thread) && !isOnHat(this.runtime, thread),
            (thread) => prefer(thread),
            (thread) => !isOnHat(this.runtime, thread),
            () => true,
        ];
        for (const rank of ranks) {
            const found = threads.find(rank);
            if (found) return found;
        }
        return null;
    }

    _off() {
        this._thread = null;
        this._startBlock = null;
        this._startRan = false;
        this._setMode(RUN);
    }

    _setMode(mode) {
        const wasPaused = this.paused;
        this._mode = mode;
        if (mode !== STEPPING) this._startBlock = null;
        if (wasPaused !== this.paused) this.runtime.emit(STEP_RUN_STATE, { paused: this.paused });
    }
}

module.exports = StepRun;
