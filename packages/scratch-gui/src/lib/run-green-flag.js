import { GREEN_FLAG_NOT_STARTED } from '../containers/ruby-tab/constants';

/**
 * Run the project as the green flag of the PC does: turn the changed Ruby (or Japanese) program into blocks
 * first, apply them, then start the VM and press the green flag. Used by the buttons that run the project
 * outside the stage controls (the ▶ of the small screen #3375, the green flag of the koshien practice panel
 * #3399). Without the conversion, they ran the old blocks and the edits stayed in the editor only.
 * @param {object} params - The params.
 * @param {?Function} [params.beforeRun] - Called after the blocks were applied, just before running.
 * @param {?object} [params.intl] - The intl object for the Ruby converter.
 * @param {boolean} [params.isStarted] - Whether the VM is started (vm.start is not called again).
 * @param {string} [params.label] - The prefix of the error log.
 * @param {?Function} [params.targetCodeToBlocks] - Turns the changed Ruby code into blocks (from the HOC).
 * @param {object} params.vm - The VM.
 * @returns {Promise<boolean>} Whether the project was run. False when the program has an error: the HOC
 *   shows it on the Ruby (Japanese) tab (and the old blocks are not run).
 */
const runGreenFlagWithChangedCode = async ({
    beforeRun = null,
    intl = null,
    isStarted = false,
    label = 'RunGreenFlag',
    targetCodeToBlocks = null,
    vm,
}) => {
    if (targetCodeToBlocks) {
        const converter = await targetCodeToBlocks(intl);
        if (!converter.result) {
            // The warnings of the last run are not of this one, as for the green flag of the PC (Issue #4704).
            vm.emit(GREEN_FLAG_NOT_STARTED);
            return false;
        }
        try {
            await converter.apply();
        } catch (error) {
            // apply() rolled the target's blocks back (issue #710), as for the green flag of the PC.
            // eslint-disable-next-line no-console
            console.error(`[${label}] Ruby to blocks apply error:`, error);
            return false;
        }
    }
    if (beforeRun) beforeRun();
    if (!isStarted) vm.start();
    vm.greenFlag();
    return true;
};

export { runGreenFlagWithChangedCode };
