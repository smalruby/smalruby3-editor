import { runGreenFlagWithChangedCode } from './run-green-flag.js';

/**
 * Run the project from the ▶ of the small screen (MobileGui), as the green flag of the PC does: turn the
 * changed Ruby (or Japanese) program into blocks first, then show the full-screen stage and run (#3375).
 * Without this, the ▶ ran the old blocks and the edits stayed in the editor only.
 * @param {object} params - The params.
 * @param {?object} [params.intl] - The intl object for the Ruby converter.
 * @param {boolean} params.isStarted - Whether the VM is started.
 * @param {Function} params.onSetFullScreen - Shows the full-screen stage.
 * @param {?Function} [params.targetCodeToBlocks] - Turns the changed Ruby code into blocks (from the HOC).
 * @param {object} params.vm - The VM.
 * @returns {Promise<boolean>} Whether the project was run. False when the program has an error: the HOC
 *   shows it (and the old blocks are not run).
 */
const startMobileRun = ({ intl = null, isStarted, onSetFullScreen, targetCodeToBlocks = null, vm }) =>
    runGreenFlagWithChangedCode({
        beforeRun: () => onSetFullScreen(true),
        intl,
        isStarted,
        label: 'MobileRun',
        targetCodeToBlocks,
        vm,
    });

export { startMobileRun };
