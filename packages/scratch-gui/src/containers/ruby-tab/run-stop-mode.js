// === Smalruby: This file is Smalruby-specific (which runs stop at a violation, Issue #4432) ===
//
// A run started on the Ruby tab or the Japanese tab (their run button, or the green flag while the
// tab is open) stops at the first violation of the runtime checks. Every other run (the Code tab,
// a block clicked, a key pressed on another tab) goes on as Scratch does. The rule is decided when
// the run starts: moving to another tab while it runs keeps it, and the next run that starts on
// another tab ends it. docs/ruby-editor/README.md has the table of the ways a program runs.
import { isTextTabIndex, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../../reducers/editor-tab';

// Thread.STATUS_DONE of scratch-vm.
const THREAD_STATUS_DONE = 4;

/**
 * Whether the program runs now: a script thread (not a monitor) is not done, or the Japanese
 * program run in the written order has scripts left (between two of them no thread runs).
 * @param {Array<object>} threads - The threads of the runtime.
 * @param {?{isRunning: function(): boolean}} [japaneseRun] - The run of the Japanese program.
 * @returns {boolean} true while it runs.
 */
const isProgramRunning = (threads, japaneseRun = null) =>
    Boolean(japaneseRun && japaneseRun.isRunning()) ||
    (threads || []).some(
        (thread) => !thread.updateMonitor && thread.status !== THREAD_STATUS_DONE && !thread.isKilled,
    );

/**
 * What the runtime checks of the Ruby tab do when the tab or the mode changes.
 * @param {object} state - The editor state.
 * @param {boolean} state.dnclMode - Whether the editor shows the program in Japanese.
 * @param {number} state.activeTabIndex - The index of the open tab.
 * @param {boolean} state.programRunning - Whether the program runs now (`isProgramRunning`).
 * @returns {'keep'|'stop'|'forget'} `keep`: go on watching (and stopping) the run of the Ruby tab;
 *     `stop`: stop watching, the rows stay; `forget`: the Japanese mode has its own warnings.
 */
const checksAfterLeavingRubyTab = ({ dnclMode, activeTabIndex, programRunning }) => {
    if (dnclMode) return 'forget';
    if (activeTabIndex === RUBY_TAB_INDEX) return 'keep';
    // A run started on the Ruby tab keeps its rule on the other tabs until it ends (b09 of EPIC #2859).
    return programRunning ? 'keep' : 'stop';
};

/**
 * Whether a run of the Japanese tab still stops at a violation after the tab changes.
 * @param {object} state - The editor state.
 * @param {number} state.activeTabIndex - The index of the open tab.
 * @param {boolean} state.programRunning - Whether the program runs now (`isProgramRunning`).
 * @returns {boolean} true to keep stopping.
 */
const japaneseStopModeAfterLeaving = ({ activeTabIndex, programRunning }) =>
    activeTabIndex === JAPANESE_TAB_INDEX || programRunning;

/**
 * Whether a run that starts now (`PROJECT_RUN_START`: no script ran before) ends the stop mode: it
 * starts on a tab other than the Ruby tab and the Japanese tab, such as a block clicked on the Code
 * tab. The next script of the Japanese program run in the written order is not a new run.
 * @param {object} state - The state.
 * @param {number} state.activeTabIndex - The index of the open tab.
 * @param {boolean} state.japaneseRunContinues - The Japanese program run in the written order has
 *     scripts left.
 * @returns {boolean} true to end it.
 */
const endsStopModeAtRunStart = ({ activeTabIndex, japaneseRunContinues }) =>
    !isTextTabIndex(activeTabIndex) && !japaneseRunContinues;

export { checksAfterLeavingRubyTab, endsStopModeAtRunStart, isProgramRunning, japaneseStopModeAfterLeaving };
