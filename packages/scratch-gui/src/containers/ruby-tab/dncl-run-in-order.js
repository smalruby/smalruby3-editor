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
 * Whether a thread still runs (a thread told to stop stays in the list until the next step).
 * @param {object} thread - A thread of the runtime.
 * @returns {boolean} True while it runs.
 */
const isRunning = (thread) => thread.status !== THREAD_STATUS_DONE && !thread.isKilled;
const glowIdOf = (thread) => thread.target.blocks.getTopLevelScript(thread.blockGlowInFrame);

/**
 * The run that glows by the id of a script. A run inside a method glows by the id of the `def`, and a
 * stack put under another one by the id of that one, while the thread keeps the `topBlock` it was
 * started from (Issue #4829). Only the sprite that is open glows, while its clones run scripts of the
 * same ids: with the sprite known, a run of a clone is not taken for it (Issue #4841).
 * @param {Array<object>} threads - The threads of the runtime.
 * @param {string} glowId - The id of the script that glows.
 * @param {?object} [litThread] - The thread that lit the glow. It is found even when its blocks were
 *     made again (leaving the tab), which leaves no block to tell the script by. So is the thread put
 *     in its place when its script was started over (the green flag): the method glows on, with no
 *     SCRIPT_GLOW_ON for the new thread.
 * @param {?object} [target] - The sprite that is open. The sprite of `litThread` goes before it: the one
 *     that glowed when the sprite was switched since. A run that is over within the frame leaves no
 *     `litThread`. Without either, the run of any sprite is found.
 * @returns {?object} The thread, or null when no run is left.
 */
const findGlowingRun = (threads, glowId, litThread = null, target = null) => {
    const glowing = litThread ? litThread.target : target;
    const running = threads.filter((thread) => isRunning(thread) && (!glowing || thread.target === glowing));
    const isGlowing = (thread) => thread.topBlock === glowId || glowIdOf(thread) === glowId;
    const isStartedOver = (thread) => thread.topBlock === litThread.topBlock;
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
 * The glow the button of the toolbar follows, when the one it followed goes off: the script its run has
 * gone into, or else another script of the sprite that still glows, so that the button says 「実行を停止」
 * while a script runs (Issue #4902).
 * @param {Array<object>} threads - The threads of the runtime.
 * @param {string} glowId - The id of the script whose glow went off.
 * @param {?object} litThread - The thread that lit the glow.
 * @param {?object} target - The sprite that is open, whose other scripts are looked for. Null looks for
 *     none: the Japanese tab runs its scripts one by one, and follows the run it started alone.
 * @returns {?{id: string, thread: object}} The glow, or null when none is left.
 */
const nextGlow = (threads, glowId, litThread, target) => {
    const nextId = nextGlowId(litThread, glowId);
    if (nextId) return { id: nextId, thread: litThread };
    if (!target) return null;
    // The runtime lights the same threads (`_updateGlows`).
    const glowing = threads
        .filter(
            (thread) =>
                thread.target === target &&
                isRunning(thread) &&
                (thread.requestScriptGlowInFrame || thread.stackClick),
        )
        .map((thread) => ({ id: glowIdOf(thread), thread }))
        .filter(({ id }) => id && id !== glowId);
    return glowing.length > 0 ? glowing[glowing.length - 1] : null;
};

/**
 * Whether the run of a script that glowed is gone. SCRIPT_GLOW_OFF does not always come: making
 * the blocks again (leaving the tab while the program runs) or switching the sprite makes the
 * runtime forget the glow, and PROJECT_RUN_STOP does not come while an edge-activated hat is
 * evaluated every frame. The threads tell it (Issue #4803).
 * @param {Array<object>} threads - The threads of the runtime.
 * @param {string} glowId - The id of the script that glowed.
 * @param {?object} [litThread] - The thread that lit the glow.
 * @param {?object} [target] - The sprite that is open.
 * @returns {boolean} True when the run is gone.
 */
const isGlowingRunGone = (threads, glowId, litThread = null, target = null) =>
    !findGlowingRun(threads, glowId, litThread, target);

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
 * - The Ruby tab stops the script of the run that glows, the one the run was started from: inside a
 *   method that is not the one that glows (Issue #4829). The clones that run the same script stop with
 *   it (Issue #4841). It never starts one. The questions of a sprite or a clone are dropped when
 *   nothing else of it runs, so another script keeps its question.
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
    const run = findGlowingRun(runtime.threads, glowId, litThread, target);
    // A clone shares the blocks of its sprite.
    const runs = run
        ? runtime.threads.filter(
              (thread) =>
                  isRunning(thread) && thread.topBlock === run.topBlock && thread.target.blocks === run.target.blocks,
          )
        : [];
    // `toggleScript` goes by the id of the script alone: it would stop another sprite whose blocks have
    // the same ids (the same .sprite3 opened twice). Stop the threads themselves, as it does.
    runs.forEach((thread) => {
        thread.isKilled = true;
        runtime.sequencer.retireThread(thread);
    });
    const stopped = new Set(run ? runs.map((thread) => thread.target) : [target]);
    const busy = new Set(runtime.threads.filter(isRunning).map((thread) => thread.target));
    stopped.forEach((it) => {
        if (!busy.has(it)) runtime.stopForTarget(it);
    });
};

export {
    findGlowingRun,
    isGlowingRunGone,
    isRunning as isThreadRunning,
    isScriptRunning,
    nextGlow,
    runScriptsInOrder,
    stopFromToolbar,
};
