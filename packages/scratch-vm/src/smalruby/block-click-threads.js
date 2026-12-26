// The threads started by a block clicked in the workspace (the Code tab, Issue #4706).
//
// The runs of the Ruby tab and the Japanese tab stop at a violation of the runtime checks
// (./runtime-checks), and a block clicked on the Code tab does not, also while such a run goes on. So
// a thread remembers whether a block clicked started it (`thread.startedByBlockClick`). What such a
// script starts is of the click too: the scripts of its messages and the hats of its clones. A key, a
// click on the stage or an edge-activated hat is started by no script, so it is not of the click.

/**
 * Whether a thread that starts now is started by a block clicked, or by a script which was.
 * @param {Runtime} runtime - The VM runtime.
 * @param {?object} [opts] - The options of the thread (`runtime._pushThread`).
 * @param {?boolean} [opts.blockClick] - A block was clicked in the workspace.
 * @returns {boolean} true when it is.
 */
const isStartedByBlockClick = (runtime, opts) => {
    if (opts && opts.blockClick) return true;
    // The script running now: null between the steps.
    const starter = runtime.sequencer.activeThread;
    return Boolean(starter && starter.startedByBlockClick);
};

module.exports = { isStartedByBlockClick };
