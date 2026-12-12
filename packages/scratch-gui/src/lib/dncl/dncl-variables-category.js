// === Smalruby: This file is Smalruby-specific (Japanese mode Variables flyout) ===

/**
 * The Variables flyout of the Japanese mode keeps only the variables / lists of the sprite.
 *
 * The Japanese does not write the stage variables / lists (`$a`, docs/dncl/design.md, "ステージの変数は書かない"):
 * a block that picks a stage variable becomes the `stageVariable` error on the Japanese tab. So the palette
 * does not show them (#2641). The stage itself has only stage variables, so its flyout is empty.
 *
 * scratch-blocks' getVariablesCategory reads the variables with `getVariablesOfType` and registers the
 * create buttons with `registerButtonCallback` (the buttons call the target workspace, not this one).
 * It is given a workspace that answers only the local variables, so the blocks that use the first variable
 * (set / change / add to list ...) also pick a variable of the sprite.
 * @param {function(object): Array.<Element>} getVariablesCategory - ScratchBlocks.ScratchVariables.getVariablesCategory.
 * @param {object} workspace - The Blockly workspace of the code tab.
 * @param {boolean} isStage - Whether the stage is being edited.
 * @returns {Array.<Element>} the flyout contents.
 */
const getDnclVariablesCategory = (getVariablesCategory, workspace, isStage) => {
    if (isStage) return [];
    const spriteOnlyWorkspace = {
        getVariablesOfType: (type) => workspace.getVariablesOfType(type).filter((variable) => variable.isLocal),
        registerButtonCallback: (key, callback) => workspace.registerButtonCallback(key, callback),
    };
    return getVariablesCategory(spriteOnlyWorkspace);
};

export { getDnclVariablesCategory };
