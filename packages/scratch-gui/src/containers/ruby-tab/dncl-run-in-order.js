// The Japanese program runs its top-level scripts one by one, in the written order (Issue #2647).
// A function definition splits the program into scripts, and so does an endless loop of the top
// level (Issue #4982). Started together, a script with a loop gives way at each turn, and a later
// script without a loop would end first.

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
 * Run the scripts one by one: the next one starts after the thread of the last one is done.
 * Stopping everything (the stop button, or the green flag that starts over) leaves the rest unstarted.
 * @param {object} runtime - The VM runtime.
 * @param {Array<string>} topBlockIds - The ids of the top blocks, in the order to run.
 * @param {function(string): void} start - Starts the thread of a script.
 * @returns {{stop: function(): void, isRunning: function(): boolean, current: function(): string}}
 *     The run, to stop the rest, and the script it has started last.
 */
const runScriptsInOrder = (runtime, topBlockIds, start) => {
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
        index += 1;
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

export { isScriptRunning, runScriptsInOrder, stopFromToolbar };
