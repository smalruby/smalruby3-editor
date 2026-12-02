import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import DnclCodeTabProblem from '../components/dncl-code-tab-problem/dncl-code-tab-problem.jsx';
import { remainingProblems } from '../lib/dncl/dncl-code-tab-problems';
import { setCodeTabProblems } from '../reducers/dncl-mode';
import { BLOCKS_TAB_INDEX } from '../reducers/editor-tab';

// The code tab draws its blocks again when it is shown: the block is shown after that.
const SHOW_BLOCK_DELAY_MS = 300;

/**
 * Glow a block (or stop it), as the VM glows a running script. The glow of scratch-blocks is
 * yellow, and it is used without changing the files of the upstream.
 * @param {object} scratchBlocks - ScratchBlocks.
 * @param {string} blockId - The id of the block.
 * @param {boolean} on - Whether to glow it.
 */
const glow = (scratchBlocks, blockId, on) => {
    try {
        scratchBlocks.glowStack(blockId, on);
    } catch (_e) {
        // The block is gone (deleted, or another sprite is shown): nothing to glow.
    }
};

/**
 * Scroll the script area to a block and glow it.
 * @param {object} scratchBlocks - ScratchBlocks.
 * @param {string} blockId - The id of the block.
 * @returns {boolean} Whether the block was shown.
 */
const showBlock = (scratchBlocks, blockId) => {
    const workspace = scratchBlocks.getMainWorkspace && scratchBlocks.getMainWorkspace();
    if (!workspace || !workspace.getBlockById(blockId)) return false;
    try {
        workspace.centerOnBlock(blockId);
    } catch (_e) {
        // A workspace that is not drawn yet cannot scroll: the glow still tells the block.
    }
    glow(scratchBlocks, blockId, true);
    return true;
};

/**
 * The row of the code tab that tells the blocks that cannot be written in Japanese (Issue #2654):
 * it shows the block of the row in the script area, and "Next" goes to the next one. A block that
 * is deleted, or another sprite edited, takes the row away.
 * @returns {?React.ReactElement} The row, or null when there is no block to tell.
 */
const DnclCodeTabProblemContainer = () => {
    const dispatch = useDispatch();
    const problems = useSelector((state) => state.scratchGui.dnclMode.codeTabProblems);
    const vm = useSelector((state) => state.scratchGui.vm);
    const scratchBlocks = useSelector((state) => state.scratchGui.blockDisplay.scratchBlocks);
    const inCodeTab = useSelector((state) => state.scratchGui.editorTab.activeTabIndex === BLOCKS_TAB_INDEX);
    const [index, setIndex] = useState(0);

    useEffect(() => setIndex(0), [problems]);

    const problem = problems && problems.length > 0 ? problems[Math.min(index, problems.length - 1)] : null;
    const blockId = problem ? problem.blockId : null;

    useEffect(() => {
        if (!blockId || !inCodeTab || !scratchBlocks) return;
        const timer = setTimeout(() => showBlock(scratchBlocks, blockId), SHOW_BLOCK_DELAY_MS);
        return () => {
            clearTimeout(timer);
            glow(scratchBlocks, blockId, false);
        };
    }, [blockId, inCodeTab, scratchBlocks]);

    useEffect(() => {
        if (!vm || !problems || problems.length === 0) return;
        const check = () => {
            const target = vm.editingTarget;
            const remaining = remainingProblems(problems, target ? target.id : null, (id) =>
                Boolean(target && target.blocks.getBlock(id)),
            );
            if (remaining !== problems) dispatch(setCodeTabProblems(remaining));
        };
        vm.on('PROJECT_CHANGED', check);
        vm.on('workspaceUpdate', check);
        return () => {
            vm.removeListener('PROJECT_CHANGED', check);
            vm.removeListener('workspaceUpdate', check);
        };
    }, [vm, problems, dispatch]);

    const handleNext = useCallback(() => {
        setIndex((i) => (problems && problems.length > 0 ? (i + 1) % problems.length : 0));
    }, [problems]);

    if (!problems || problems.length === 0) return null;
    return (
        <DnclCodeTabProblem index={Math.min(index, problems.length - 1)} problems={problems} onNext={handleNext} />
    );
};

export default DnclCodeTabProblemContainer;
