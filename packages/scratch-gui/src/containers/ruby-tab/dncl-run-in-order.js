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

const isRunning = (thread) => thread.status !== THREAD_STATUS_DONE && !thread.isKilled;
const glowIdOf = (thread) => thread.target.blocks.getTopLevelScript(thread.blockGlowInFrame);

/**
 * The run that glows by the id of a script. A run inside a method glows by the id of the `def`, and a
 * stack put under another one by the id of that one, while the thread keeps the `topBlock` it was
 * started from (Issue #4829).
 * @param {Array<object>} threads - The threads of the runtime.
 * @param {string} glowId - The id of the script that glows.
 * @param {?object} [litThread] - The thread that lit the glow. It is found even when its blocks were
 *     made again (leaving the tab), which leaves no block to tell the script by. So is the thread put
 *     in its place when its script was started over (the green flag): the method glows on, with no
 *     SCRIPT_GLOW_ON for the new thread.
 * @returns {?object} The thread, or null when no run is left.
 */
const findGlowingRun = (threads, glowId, litThread = null) => {
    const running = threads.filter(isRunning);
    const isGlowing = (thread) => thread.topBlock === glowId || glowIdOf(thread) === glowId;
    const isStartedOver = (thread) => thread.topBlock === litThread.topBlock && thread.target === litThread.target;
    const lit = running.includes(litThread) ? litThread : (litThread && running.find(isStartedOver)) || null;
    if (lit && isGlowing(lit)) return lit;
    return running.find(isGlowing) || lit;
};

/**
 * The script a run has gone into, when the glow it lit goes off. A script that glows already (another
 * run is in the same method) sends no SCRIPT_GLOW_ON for this run (Issue #4829).
 * @param {?object} litThread - The thread that lit the glow.
 * @param {string} glowId - The id of the script whose glow went off.
 * @returns {?string} The id of the script the run is in now, or null when the run is over.
 */
const nextGlowId = (litThread, glowId) => {
    const id = litThread && isRunning(litThread) ? glowIdOf(litThread) : null;
    return id === glowId ? null : id;
};

/**
 * Whether the run of a script that glowed is gone. SCRIPT_GLOW_OFF does not always come: making
 * the blocks again (leaving the tab while the program runs) or switching the sprite makes the
 * runtime forget the glow, and PROJECT_RUN_STOP does not come while an edge-activated hat is
 * evaluated every frame. The threads tell it (Issue #4803).
 * @param {Array<object>} threads - The threads of the runtime.
 * @param {string} glowId - The id of the script that glowed.
 * @param {?object} [litThread] - The thread that lit the glow.
 * @returns {boolean} True when the run is gone.
 */
const isGlowingRunGone = (threads, glowId, litThread = null) => !findGlowingRun(threads, glowId, litThread);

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
 * - The Ruby tab stops the one run that glows, by the script it was started from: inside a method
 *   that is not the one that glows (Issue #4829). It never starts one. The questions are dropped when
 *   nothing else of the sprite runs, so another script of the sprite keeps its question.
 * @param {object} runtime - The VM runtime.
 * @param {object} target - The sprite whose program runs.
 * @param {string} glowId - The id of the script that glows.
 * @param {{wholeProgram: boolean, litThread: ?object}} options - Whether to stop the whole Japanese
 *     program, and the thread that lit the glow (see `findGlowingRun`).
 */
const stopFromToolbar = (runtime, target, glowId, { wholeProgram, litThread = null }) => {
    if (wholeProgram) {
        runtime.stopForTarget(target);
        return;
    }
    const run = findGlowingRun(runtime.threads, glowId, litThread);
    const runTarget = run ? run.target : target;
    // An edge-activated hat has a thread of its own beside the one started by a click: with the
    // `stackClick` of the run, toggling finds that run and does not start another.
    if (run) runtime.toggleScript(run.topBlock, { target: runTarget, stackClick: run.stackClick });
    const othersRun = runtime.threads.some(
        (thread) => thread.target === runTarget && thread.status !== THREAD_STATUS_DONE && !thread.isKilled,
    );
    if (!othersRun) runtime.stopForTarget(runTarget);
};

export { findGlowingRun, isGlowingRunGone, isScriptRunning, nextGlowId, runScriptsInOrder, stopFromToolbar };
