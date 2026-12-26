// === Smalruby: This file is Smalruby-specific (DNCL menus that choose a variable / list) ===
import { spriteOnlyWorkspace } from './dncl-variables-category';

/**
 * The Japanese does not write the stage variables / lists (`$a`, docs/dncl/design.md, "ステージの変数は書かない"),
 * so in the Japanese mode the menus that choose the variable / list of a block do not have them (#3540):
 * the ▼ of the commands (set / change / add to list ...), the ▼ of the koshien blocks that save to a
 * list, and the context menu of the reporters.
 * The palette is narrowed by ./dncl-variables-category.js.
 */
let narrowed = false;
let editingVm = null;

/**
 * Turn the narrowing of the menus on or off (the Japanese mode, containers/blocks.jsx).
 * @param {boolean} on - Whether the Japanese mode is on.
 */
const setDnclVariableMenuNarrowed = (on) => {
    narrowed = Boolean(on);
};

/**
 * Whether the menus are narrowed now. While the stage is edited every variable is a stage variable,
 * so its menus are the upstream ones.
 * @returns {boolean} Whether to leave the stage variables / lists out.
 */
const isNarrowing = () => {
    const target = editingVm && editingVm.editingTarget;
    return narrowed && !!target && !target.isStage;
};

const INSTALLED = Symbol('smalrubyDnclVariableMenu');

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/**
 * Leave the stage variables / lists out of the options of a ▼. The one the block has now stays, so
 * the block is not changed silently (docs/dncl/policy.md). Messages also belong to the stage, but
 * the Japanese writes them; the commands (rename / delete ...) are not variables. Both stay.
 * @param {object} field - The FieldVariable.
 * @param {Array.<Array>} options - The options of the dropdown (`[label, id]`).
 * @returns {Array.<Array>} The options kept.
 */
const withoutStageVariables = (field, options) => {
    const block = field.getSourceBlock();
    if (!block) return options;
    const variables = block.workspace.getVariableMap();
    return options.filter(([, id]) => {
        const variable = variables.getVariableById(id);
        if (!variable || !['', 'list'].includes(variable.getType())) return true;
        return variable.isLocal || id === field.getValue();
    });
};

// The fields of the koshien blocks that choose a variable / list, and the type of what they choose
// (the menus `variableNames` / `listNames` of scratch-vm/src/extensions/koshien).
const KOSHIEN_NAME_FIELDS = { EXCEPT_CELLS: 'list', RESULT: 'list', MAP: '' };

/**
 * Leave the stage variables / lists out of the ▼ of a koshien block, which chooses by the name and
 * not by the id. As above, the one the block has now stays. The other dropdowns are not changed.
 * @param {object} field - The FieldDropdown.
 * @param {Array.<Array>} options - The options of the dropdown (`[label, name]`).
 * @returns {Array.<Array>} The options kept.
 */
const withoutStageNames = (field, options) => {
    const block = field.getSourceBlock();
    if (!block || !block.type.startsWith('koshien_') || !hasOwn(KOSHIEN_NAME_FIELDS, field.name)) {
        return options;
    }
    const names = editingVm.editingTarget.getAllVariableNamesInScopeByType(KOSHIEN_NAME_FIELDS[field.name], true);
    // ' ' is "not chosen".
    return options.filter(([, name]) => name === ' ' || name === field.getValue() || names.includes(name));
};

/**
 * Narrow the ▼. scratch-blocks registers its own fields when a workspace is injected; they extend
 * these classes and do not override `getOptions`, so this covers them too.
 * Only the menu that opens is narrowed (`getOptions(false)`); the cached options keep every choice.
 * @param {Function} FieldClass - ScratchBlocks.FieldVariable / FieldDropdown.
 * @param {function(object, Array.<Array>): Array.<Array>} narrow - Gives the options kept.
 */
const installFieldMenu = (FieldClass, narrow) => {
    // FieldVariable extends FieldDropdown, so only the mark of the class itself counts.
    if (!FieldClass || hasOwn(FieldClass.prototype, INSTALLED)) return;
    const getOptions = FieldClass.prototype.getOptions;
    FieldClass.prototype.getOptions = function (useCache) {
        const options = getOptions.call(this, useCache);
        return isNarrowing() && !useCache ? narrow(this, options) : options;
    };
    FieldClass.prototype[INSTALLED] = true;
};

/**
 * Narrow the context menu of a reporter ("(variable)" / "(list)"), which lists the variables of
 * `this.workspace`: it is given a block whose workspace has only the variables of the sprite.
 * @param {object} definition - The definition of the block.
 */
const installContextMenu = (definition) => {
    if (!definition || definition.init[INSTALLED]) return;
    const init = definition.init;
    /**
     * The init of the block, with the context menu narrowed in the Japanese mode.
     * @this {object} The block.
     */
    const narrowingInit = function () {
        init.call(this);
        const customContextMenu = this.customContextMenu;
        // genai-block-diff.js calls the init with a stand-in that has no context menu.
        if (typeof customContextMenu !== 'function') return;
        this.customContextMenu = (options) => {
            if (!isNarrowing()) return customContextMenu.call(this, options);
            const block = Object.create(this, { workspace: { value: spriteOnlyWorkspace(this.workspace) } });
            return customContextMenu.call(block, options);
        };
    };
    narrowingInit[INSTALLED] = true;
    definition.init = narrowingInit;
};

/**
 * Leave the stage variables / lists out of the menus in the Japanese mode.
 * @param {object} ScratchBlocks - The ScratchBlocks.
 * @param {object} vm - The VM, which knows whether the stage is edited.
 */
const installDnclVariableMenu = (ScratchBlocks, vm) => {
    editingVm = vm;
    installFieldMenu(ScratchBlocks.FieldVariable, withoutStageVariables);
    installFieldMenu(ScratchBlocks.FieldDropdown, withoutStageNames);
    installContextMenu(ScratchBlocks.Blocks.data_variable);
    installContextMenu(ScratchBlocks.Blocks.data_listcontents);
};

export { installDnclVariableMenu, setDnclVariableMenuNarrowed };
