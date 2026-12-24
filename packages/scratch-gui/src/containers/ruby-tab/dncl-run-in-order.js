// The Japanese program runs its top-level scripts one by one, in the written order (Issue #2647).
// A function definition splits the program into scripts. Started together, a script with a loop
// gives way at each turn, and a later script without a loop would end first.

// Events of the scratch-vm runtime.
const BEFORE_STEP = 'BEFORE_STEP';
const PROJECT_STOP_ALL = 'PROJECT_STOP_ALL';
// Thread.STATUS_DONE of scratch-vm.
const THREAD_STATUS_DONE = 4;

/**
 * Whether a thread of the script is still running.
 * @param {Array<object>} threads - The threads of the runtime.
 * @param {string} topBlockId - The id of the top block of the script.
 * @returns {boolean} True while the script runs.
 */
const isScriptRunning = (threads, topBlockId) =>
    threads.some(
        (thread) => thread.topBlock === topBlockId && thread.status !== THREAD_STATUS_DONE && !thread.isKilled,
    );

/**
 * Whether the run of a script that glowed is gone. SCRIPT_GLOW_OFF does not always come: making
 * the blocks again (leaving the tab while the program runs) or switching the sprite makes the
 * runtime forget the glow, and PROJECT_RUN_STOP does not come while an edge-activated hat is
 * evaluated every frame. The threads tell it (Issue #4803).
 * @param {Array<object>} threads - The threads of the runtime.
 * @param {string} topBlockId - The id of the script that glowed.
 * @returns {boolean} True when no thread of the script runs.
 */
const isGlowingRunGone = (threads, topBlockId) =>
    !isScriptRunning(threads, topBlockId) &&
    // A running stack put under another one glows by the id of that one.
    !threads.some(
        (thread) =>
            thread.status !== THREAD_STATUS_DONE &&
            !thread.isKilled &&
            thread.target.blocks.getTopLevelScript(thread.blockGlowInFrame) === topBlockId,
    );

/**
 * Run the scripts one by one: the next one starts after the thread of the last one is done.
 * Stopping everything (the stop button, or the green flag that starts over) leaves the rest unstarted.
 * @param {object} runtime - The VM runtime.
 * @param {Array<string>} topBlockIds - The ids of the top blocks, in the order to run.
 * @param {function(string): void} start - Starts the thread of a script.
 * @param {function(string): boolean} [exists] - Whether the blocks of a script are still there. A
 *     script whose blocks are gone (made again since, or deleted) is passed over.
 * @returns {{stop: function(): void, isRunning: function(): boolean, current: function(): string}}
 *     The run, to stop the rest, and the script it has started last.
 */
const runScriptsInOrder = (runtime, topBlockIds, start, exists = () => true) => {
    let index = -1;
    let running = true;
    let startNext = null;
    // A step comes before the threads run, so the thread started in the last step is there.
    const handleStep = () => {
        if (!isScriptRunning(runtime.threads, topBlockIds[index])) startNext();
    };
    const stop = () => {
        if (!running) return;
        running = false;
        runtime.removeListener(BEFORE_STEP, handleStep);
        runtime.removeListener(PROJECT_STOP_ALL, stop);
    };
    startNext = () => {
        do {
            index += 1;
        } while (index < topBlockIds.length && !exists(topBlockIds[index]));
        if (index >= topBlockIds.length) {
            stop();
            return;
        }
        start(topBlockIds[index]);
    };
    runtime.on(BEFORE_STEP, handleStep);
    runtime.on(PROJECT_STOP_ALL, stop);
    startNext();
    return { stop, isRunning: () => running, current: () => topBlockIds[index] };
};

/**
 * Stop what the stop button of the toolbar stops (Issue #2655). `入力する` waits in the queue of
 * the questions of the sensing blocks, and stopping its thread alone leaves the question there:
 * the next run then asked twice. Stopping the sprite (`stopForTarget`) drops its questions too.
 * - The Japanese tab stops the whole program, all the scripts of the sprite.
 * - The Ruby tab stops the one script. The questions are dropped when nothing else of the sprite
 *   runs, so another script of the sprite keeps its question.
 * @param {object} runtime - The VM runtime.
 * @param {object} target - The sprite whose program runs.
 * @param {?string} topBlockId - The id of the top block of the script to stop.
 * @param {{wholeProgram: boolean}} options - Whether to stop the whole Japanese program.
 */
const stopFromToolbar = (runtime, target, topBlockId, { wholeProgram }) => {
    if (wholeProgram) {
        runtime.stopForTarget(target);
        return;
    }
    if (topBlockId) runtime.toggleScript(topBlockId, { target, stackClick: true });
    const othersRun = runtime.threads.some(
        (thread) => thread.target === target && thread.status !== THREAD_STATUS_DONE && !thread.isKilled,
    );
    if (!othersRun) runtime.stopForTarget(target);
};

export { isGlowingRunGone, isScriptRunning, runScriptsInOrder, stopFromToolbar };
