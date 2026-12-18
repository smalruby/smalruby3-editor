// The green flag runs the Japanese program in the Japanese mode, on any tab (Issues #2552, #2858).
// The Japanese program is made of scripts without a hat, so the green flag alone would not run it:
// it behaves as if the program had a "when green flag clicked" hat (the blocks keep their shape).
import { JAPANESE_TAB_INDEX } from '../../reducers/editor-tab';

// Thread.STATUS_DONE of scratch-vm.
const THREAD_STATUS_DONE = 4;

/**
 * How the green flag runs the Japanese program, as the run button of the toolbar does.
 * On the Japanese tab the blocks are made from the Japanese first. On the other tabs the blocks
 * may have been changed there, and the Ruby kept for the Japanese tab is not written again from
 * them, so the blocks run as they are.
 * @param {object} state - The editor state.
 * @param {boolean} state.dnclMode - Whether the editor shows the program in Japanese.
 * @param {number} state.activeTabIndex - The index of the open tab.
 * @returns {?string} 'japanese' to make the blocks and run them, 'blocks' to run the blocks as
 *     they are, or null not to run the Japanese program.
 */
const japaneseGreenFlagRun = ({ dnclMode, activeTabIndex }) => {
    if (!dnclMode) return null;
    return activeTabIndex === JAPANESE_TAB_INDEX ? 'japanese' : 'blocks';
};

/**
 * The top-level scripts that make up the Japanese program, in the written order.
 * The script of a defined function only runs when it is called, so it is left out (Issue #2609).
 * @param {object} blocks - The blocks container of the editing target.
 * @returns {Array<string>} The ids of the top blocks to run.
 */
const japaneseScriptsToRun = (blocks) =>
    blocks
        .getScripts()
        .filter((topBlockId) => blocks.getOpcode(blocks.getBlock(topBlockId)) !== 'procedures_definition');

/**
 * The top-level scripts the green flag starts for the Japanese program.
 * Hat scripts are started by the green flag itself, and a running script is not toggled off.
 * @param {object} blocks - The blocks container of the editing target.
 * @param {object} runtime - The VM runtime.
 * @returns {Array<string>} The ids of the top blocks to start, in the written order.
 */
const japaneseScriptsToStart = (blocks, runtime) =>
    japaneseScriptsToRun(blocks).filter((topBlockId) => {
        const opcode = blocks.getOpcode(blocks.getBlock(topBlockId));
        if (runtime.getIsHat(opcode)) return false;
        return !runtime.threads.some(
            (thread) => thread.topBlock === topBlockId && thread.status !== THREAD_STATUS_DONE,
        );
    });

/**
 * What the green flag on the other tabs keeps of the blocks made when the Japanese tab is left, to
 * find the lines of the runtime warnings (Issue #2858). When another way (the green flag, a key, the
 * stage) made the blocks of the same Ruby meanwhile, the HOC gives a converter that made no blocks
 * and has no lines (Issue #3068). The blocks are new then, so nothing is kept: the warnings are
 * told without a line number, as when nothing was made from the Japanese.
 * @param {object} run - The run to keep (`startRun` of the runtime warnings).
 * @param {object} run.converter - The converter the HOC gave.
 * @returns {?object} The run, or null when the converter cannot find the line of a block.
 */
const japaneseRunToKeep = (run) =>
    run.converter && typeof run.converter.getLineForBlockId === 'function' ? run : null;

// The opcode of the koshien connect HAT, the one hat the Japanese can write (docs/dncl/koshien.md).
const KOSHIEN_CONNECT_GAME = 'koshien_connectGame';

/**
 * Whether the koshien game must be started over after the Japanese run of the green flag made
 * the blocks again. The green flag started the connect HAT before that, and making the blocks
 * again retires its thread; the client is still connected, so the HAT alone would not run again.
 * @param {object} blocks - The blocks container of the editing target.
 * @param {object} runtime - The VM runtime.
 * @returns {boolean} Whether a connect HAT has no running thread.
 */
const koshienGameToRestart = (blocks, runtime) =>
    blocks
        .getScripts()
        .some(
            (topBlockId) =>
                blocks.getOpcode(blocks.getBlock(topBlockId)) === KOSHIEN_CONNECT_GAME &&
                !runtime.threads.some(
                    (thread) => thread.topBlock === topBlockId && thread.status !== THREAD_STATUS_DONE,
                ),
        );

/**
 * What running the Japanese program does with the scripts found to start.
 * The green flag also starts the hat scripts of the other sprites: their runtime warnings are told
 * even when the editing sprite has no Japanese program to run (Issue #4128). The run button with
 * nothing to run tells that it cannot run.
 * @param {object} options - The run.
 * @param {boolean} options.greenFlag - Whether the green flag started the run.
 * @param {number} options.scriptCount - How many scripts of the editing sprite are to start.
 * @param {boolean} options.restartKoshien - Whether the koshien game is started over.
 * @returns {string} 'run' to watch and start the scripts, 'watch' only to watch the scripts the
 *     green flag started, or 'cannot' to tell that nothing can be run.
 */
const japaneseRunStart = ({ greenFlag, scriptCount, restartKoshien }) => {
    if (scriptCount > 0 || restartKoshien) return 'run';
    return greenFlag ? 'watch' : 'cannot';
};

export {
    japaneseGreenFlagRun,
    japaneseRunStart,
    japaneseRunToKeep,
    japaneseScriptsToRun,
    japaneseScriptsToStart,
    koshienGameToRestart,
};
