/**
 * A stop that keeps the run counts and the trace table of the Japanese tab.
 *
 * The stop of the PC (the stop button, the green flag) takes them away, so that the next run counts
 * from 0 (docs/dncl/README.md の「はじめからにする」). On the small screen, the ■ of the side rail is
 * also the way back from the full-screen stage: pressed after the program ended, it stops what is left
 * (sounds, clones) but keeps the counts and the table, so the run can be read on the Japanese tab.
 */

const keeping = new WeakSet();

/**
 * Stop the project, keeping the run counts and the trace table of the run that ended.
 * @param {object} vm - The VM.
 */
const stopKeepingTrace = (vm) => {
    const runtime = vm.runtime;
    if (!runtime) {
        vm.stopAll();
        return;
    }
    keeping.add(runtime);
    try {
        vm.stopAll();
    } finally {
        keeping.delete(runtime);
    }
};

/**
 * Whether the stop going on keeps the run counts and the trace table.
 * @param {object} runtime - The runtime of the VM.
 * @returns {boolean} True while `stopKeepingTrace` stops the project.
 */
const isKeepingTrace = (runtime) => !!runtime && keeping.has(runtime);

export { isKeepingTrace, stopKeepingTrace };
