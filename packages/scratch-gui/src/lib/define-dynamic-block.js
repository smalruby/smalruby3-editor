// TODO: access `BlockType` and `ArgumentType` without reaching into VM
// Should we move these into a new extension support module or something?
import {ArgumentType, BlockType} from '@smalruby/scratch-vm';

// === Smalruby: Start of build interpolation args ===
/**
 * Build the scratch-blocks argument list from blockInfo text and arguments.
 * Handles input_value (STRING, BOOLEAN) and field_dropdown (menu with menuItems).
 * @param {object} blockInfo - parsed blockInfo containing text, arguments, and optional menuItems.
 * @returns {{scratchBlocksStyleText: string, args: Array}} - the interpolation text and args array.
 */
const buildInterpolationArgs = function (blockInfo) {
    const args = [];
    let argCount = 0;
    const scratchBlocksStyleText = blockInfo.text.replace(/\[(.+?)]/g, (match, argName) => {
        const arg = blockInfo.arguments[argName];
        // === Smalruby: Start of menu field support ===
        if (arg.menu && blockInfo.menuItems && blockInfo.menuItems[arg.menu]) {
            args.push({
                type: 'field_dropdown',
                name: argName,
                options: blockInfo.menuItems[arg.menu]
            });
            return `%${++argCount}`;
        }
        // === Smalruby: End of menu field support ===
        switch (arg.type) {
        case ArgumentType.STRING:
            args.push({type: 'input_value', name: argName});
            break;
        case ArgumentType.BOOLEAN:
            args.push({type: 'input_value', name: argName, check: 'Boolean'});
            break;
        }
        return `%${++argCount}`;
    });
    return {scratchBlocksStyleText, args};
};
// === Smalruby: End of build interpolation args ===

// === Smalruby: Start of argumentsByMethod support ===

/**
 * Build a FieldVerticalSeparator instance compatible with both v1 and v2
 * scratch-blocks. v2 only registers the field via `fieldRegistry`, so the
 * v1-style `new ScratchBlocks.FieldVerticalSeparator()` constructor call
 * throws "is not a constructor" at runtime.
 * @param {object} ScratchBlocks - the ScratchBlocks namespace.
 * @returns {object|null} the field instance, or null if unavailable.
 */
const makeVerticalSeparator = function (ScratchBlocks) {
    if (typeof ScratchBlocks.FieldVerticalSeparator === 'function') {
        return new ScratchBlocks.FieldVerticalSeparator();
    }
    if (ScratchBlocks.fieldRegistry &&
        typeof ScratchBlocks.fieldRegistry.fromJson === 'function') {
        return ScratchBlocks.fieldRegistry.fromJson({type: 'field_vertical_separator'});
    }
    return null;
};

/**
 * Parse block text template into an array of components.
 * Each component is either {type: 'label', text} or {type: 'arg', name}.
 * @param {string} text - block text with [ARG_NAME] placeholders.
 * @returns {Array<object>} parsed components.
 */
const parseBlockText = function (text) {
    const components = [];
    let lastIndex = 0;
    const regex = /\[(.+?)]/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
        if (match.index > lastIndex) {
            components.push({type: 'label', text: text.substring(lastIndex, match.index)});
        }
        components.push({type: 'arg', name: match[1]});
        lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) {
        components.push({type: 'label', text: text.substring(lastIndex)});
    }
    return components;
};

/**
 * The text of the block to show. The name of the block (`String`), which is before the first argument, is the one
 * of the palette in the language now. The text in the mutation has the name in English, from the converter and the
 * methods of the menu, or in the language in which the block was put. The mutation itself keeps its text.
 * @param {object} block - the scratch-blocks Block instance.
 * @param {string} text - the text in the mutation, with [ARG_NAME] placeholders.
 * @param {object} categoryInfo - extension category info. Its blocks are made again when the language changes.
 * @returns {string} the text to show.
 */
const textWithPaletteName = function (block, text, categoryInfo) {
    const inPalette = ((categoryInfo && categoryInfo.blocks) || [])
        .find(({json}) => json && json.type === block.type);
    const paletteText = inPalette && inPalette.info.text;
    if (typeof paletteText !== 'string' || !paletteText.includes('[') || !text.includes('[')) return text;
    return paletteText.slice(0, paletteText.indexOf('[')) + text.slice(text.indexOf('['));
};

/**
 * The shadow block that an argument has when its method is chosen: for a number or for a text.
 * @param {object} arg - the argument in the blockInfo.
 * @returns {{type: string, field: string}} the type of the block and the name of its field.
 */
const shadowOfArgument = function (arg) {
    return arg.type === ArgumentType.NUMBER ? {type: 'math_number', field: 'NUM'} : {type: 'text', field: 'TEXT'};
};

/**
 * Make the shadow block of an argument as XML. An argument from `withCurrentValues` has the type and the ID of
 * the shadow it had. A new ID is made without it.
 * @param {object} arg - the argument in the blockInfo.
 * @returns {Element} the shadow element.
 */
const makeShadowDom = function (arg) {
    const {type, field, id} = arg.shadow || shadowOfArgument(arg);
    const shadowDom = document.createElement('shadow');
    shadowDom.setAttribute('type', type);
    if (id) shadowDom.setAttribute('id', id);
    const fieldDom = document.createElement('field');
    fieldDom.setAttribute('name', field);
    fieldDom.textContent = String(arg.defaultValue);
    shadowDom.appendChild(fieldDom);
    return shadowDom;
};

/**
 * The shadow block for an argument whose input stays. It is the one that the input has, with its text, or another
 * one when that is not of the argument: a number for `*` cannot be changed to letters for `delete`.
 * @param {object} arg - the argument in the blockInfo.
 * @param {Element} shadowDom - the shadow element that the input has.
 * @returns {Element} the shadow element for the argument.
 */
const keepShadowDom = function (arg, shadowDom) {
    if (arg.shadow) return arg.shadow.id === shadowDom.getAttribute('id') ? shadowDom : makeShadowDom(arg);
    if (shadowOfArgument(arg).type === shadowDom.getAttribute('type')) return shadowDom;
    const text = shadowDom.textContent;
    const canKeepText = arg.type !== ArgumentType.NUMBER || (text.trim() !== '' && !isNaN(Number(text)));
    return makeShadowDom(canKeepText ? Object.assign({}, arg, {defaultValue: text}) : arg);
};

/**
 * Get the shadow block of an input as XML, also when another block is in the input.
 * @param {object} connection - the connection of the input.
 * @returns {Element|null} the shadow element, or null if there is none.
 */
const getShadowDom = function (connection) {
    const target = connection.targetBlock();
    // `getShadowDom(true)` reads the shadow block itself: the stored XML does not have the text typed after it
    return connection.getShadowDom(Boolean(target && target.isShadow())) || null;
};

/**
 * Put the values that the block has now in the default values of its arguments, and the type and the ID of the
 * shadow blocks beside them. A mutation with them brings back the menus and the typed texts by undo and redo.
 * Undo and redo of typing find the shadow block by its ID.
 * @param {object} block - the scratch-blocks Block instance.
 * @param {object} blockInfo - the blockInfo of the block.
 * @returns {object} a new blockInfo.
 */
const withCurrentValues = function (block, blockInfo) {
    const args = {};
    for (const [name, arg] of Object.entries(blockInfo.arguments)) {
        const input = block.getInput(name);
        args[name] = Object.assign({}, arg);
        if (input && input.connection) {
            const shadowDom = getShadowDom(input.connection);
            const fieldDom = shadowDom && shadowDom.querySelector('field');
            if (!fieldDom) continue;
            args[name].defaultValue = fieldDom.textContent;
            args[name].shadow = {
                type: shadowDom.getAttribute('type'),
                field: fieldDom.getAttribute('name'),
                id: shadowDom.getAttribute('id')
            };
        } else {
            const value = block.getFieldValue(name);
            if (value !== null) args[name].defaultValue = value;
        }
    }
    return Object.assign({}, blockInfo, {arguments: args});
};

/**
 * The arguments of a method for a block that has another method now. An argument that is an input now stays
 * an input: `reverse` to `gsub!` keeps the text (the name of a variable) instead of changing it to a menu.
 * The VM reads the name from either of them.
 * @param {object} block - the scratch-blocks Block instance.
 * @param {object} methodArguments - the arguments of the chosen method.
 * @param {string} methodFieldName - the name of the menu of the methods.
 * @returns {object} the arguments for the block.
 */
const argumentsKeepingInputs = function (block, methodArguments, methodFieldName) {
    const args = {};
    for (const [name, arg] of Object.entries(methodArguments)) {
        const input = name === methodFieldName ? null : block.getInput(name);
        args[name] = (arg.menu && input && input.connection) ?
            {type: arg.type, defaultValue: arg.defaultValue} :
            arg;
    }
    return args;
};

/**
 * Take the blocks out of the inputs, and save them and the shadow blocks.
 * The shadow blocks are disposed of with the inputs, and made again from the saved XML with the same ID.
 * @param {object} block - the scratch-blocks Block instance.
 * @returns {object} connectionMap keyed by input name.
 */
const disconnectOldBlocks = function (block) {
    const connectionMap = {};
    for (const input of block.inputList) {
        if (!input.connection) continue;
        const target = input.connection.targetBlock();
        const saveInfo = {shadow: getShadowDom(input.connection), block: null};
        if (target && !target.isShadow()) {
            saveInfo.block = target;
            input.connection.disconnect();
        }
        connectionMap[input.name] = saveInfo;
    }
    return connectionMap;
};

/**
 * Remove all inputs by disposing them directly.
 * Follows the procedures_call removeAllInputs_ pattern.
 * @param {object} block - the scratch-blocks Block instance.
 */
const removeAllInputs = function (block) {
    for (let i = 0; i < block.inputList.length; i++) {
        block.inputList[i].dispose();
    }
    block.inputList = [];
};

/**
 * Make a menu field that has a value from the start, so that no change event is sent for it.
 * @param {object} ScratchBlocks - the ScratchBlocks namespace.
 * @param {Array} options - the items of the menu.
 * @param {string} [value] - the value. The first item is chosen when the menu does not have it.
 * @returns {object} the field instance.
 */
const makeDropdown = function (ScratchBlocks, options, value) {
    const field = new ScratchBlocks.FieldDropdown(options);
    if (options.some(option => option[1] === value)) field.setValue(value);
    return field;
};

/**
 * Create all inputs from blockInfo text and arguments.
 * Uses appendValueInput/appendDummyInput instead of interpolate_.
 * Follows the procedures_call createAllInputs_ pattern.
 * @param {object} block - the scratch-blocks Block instance.
 * @param {object} blockInfo - parsed blockInfo with text, arguments, menuItems.
 * @param {object} connectionMap - saved connections from disconnectOldBlocks.
 * @param {object} ScratchBlocks - the ScratchBlocks namespace (for FieldDropdown).
 * @param {boolean} skipShadows - if true, skip creating shadow blocks (XML parser will handle them).
 * @param {object} categoryInfo - extension category info (for resolving dynamic menus).
 */
const createAllInputs = function (block, blockInfo, connectionMap, ScratchBlocks, skipShadows, categoryInfo) {
    const components = parseBlockText(textWithPaletteName(block, blockInfo.text, categoryInfo));
    let pendingLabels = [];

    // Add extension icon at the start of the block (matching runtime._convertBlockForScratchBlocks)
    const iconURI = (blockInfo.blockIconURI || (categoryInfo && categoryInfo.blockIconURI));
    if (iconURI) {
        pendingLabels.push({
            fieldImage: true,
            src: iconURI,
            width: 40,
            height: 40
        });
        pendingLabels.push({fieldVerticalSeparator: true});
    }

    for (const component of components) {
        if (component.type === 'label') {
            pendingLabels.push(component.text);
        } else {
            // component.type === 'arg'
            const argName = component.name;
            const arg = blockInfo.arguments[argName];

            if (arg.menu) {
                // Menu field (dropdown) — attach to pending labels, don't create a value input.
                // Resolution order:
                // 1. Static menuItems embedded in blockInfo (for argumentsByMethod menus)
                // 2. Dynamic menu from categoryInfo.menuInfo (for runtime-resolved menus like variableNames)
                // 3. Fallback: single option with defaultValue
                let options = blockInfo.menuItems && blockInfo.menuItems[arg.menu];
                if (!options && categoryInfo && categoryInfo.menuInfo && categoryInfo.menuInfo[arg.menu]) {
                    const menuInfo = categoryInfo.menuInfo[arg.menu];
                    if (typeof menuInfo.items === 'function') {
                        options = menuInfo.items();
                    } else if (Array.isArray(menuInfo.items)) {
                        options = menuInfo.items;
                    }
                    // Normalize items to [text, value] pairs
                    if (options && options.length > 0 && !Array.isArray(options[0])) {
                        options = options.map(item => (
                            (typeof item === 'object' && item.text) ?
                                [item.text, item.value] :
                                [String(item), String(item)]
                        )
                        );
                    }
                }
                if (!options) {
                    options = [[String(arg.defaultValue || ' '), String(arg.defaultValue || ' ')]];
                }
                pendingLabels.push({fieldDropdown: true, name: argName, options: options, value: arg.defaultValue});
            } else {
                // Value input
                const input = block.appendValueInput(argName);
                if (arg.type === ArgumentType.BOOLEAN) {
                    input.setCheck('Boolean');
                }

                // Add pending labels and fields to this input
                for (const label of pendingLabels) {
                    if (typeof label === 'string') {
                        input.appendField(label);
                    } else if (label.fieldDropdown) {
                        input.appendField(makeDropdown(ScratchBlocks, label.options, label.value), label.name);
                    } else if (label.fieldImage) {
                        input.appendField(new ScratchBlocks.FieldImage(
                            label.src, label.width, label.height
                        ));
                    } else if (label.fieldVerticalSeparator) {
                        const sep = makeVerticalSeparator(ScratchBlocks);
                        if (sep) input.appendField(sep);
                    }
                }
                pendingLabels = [];

                // Skip on initial domToMutation — the XML parser will create shadows from toolbox XML.
                const saveInfo = connectionMap[argName];
                if (saveInfo) {
                    // The shadow first: the block then covers it, and it comes back when the block is taken out
                    if (saveInfo.shadow) input.connection.setShadowDom(keepShadowDom(arg, saveInfo.shadow));
                    if (saveInfo.block) input.connection.connect(saveInfo.block.outputConnection);
                } else if (!skipShadows && typeof arg.defaultValue !== 'undefined') {
                    input.connection.setShadowDom(makeShadowDom(arg));
                }
            }
        }
    }

    // Any remaining labels go into a dummy input
    if (pendingLabels.length > 0) {
        const dummyInput = block.appendDummyInput();
        for (const label of pendingLabels) {
            if (typeof label === 'string') {
                dummyInput.appendField(label);
            } else if (label.fieldDropdown) {
                dummyInput.appendField(makeDropdown(ScratchBlocks, label.options, label.value), label.name);
            } else if (label.fieldImage) {
                dummyInput.appendField(new ScratchBlocks.FieldImage(
                    label.src, label.width, label.height
                ));
            } else if (label.fieldVerticalSeparator) {
                const sep = makeVerticalSeparator(ScratchBlocks);
                if (sep) dummyInput.appendField(sep);
            }
        }
    }
};

/**
 * Rebuild the block's inputs based on new blockInfo.
 * Follows the procedures_call updateDisplay_ pattern (scratch-blocks v2):
 * disconnect → remove (with the shadow blocks) → create. **Do NOT toggle
 * `block.rendered` and do NOT call `block.initSvg()` / `block.render()`
 * manually** — Blockly v12's `Input.appendField` is now responsible for
 * initialising fresh fields based on the block state:
 *
 *   appendField(field, name) {
 *     field.setSourceBlock(this.sourceBlock);
 *     this.sourceBlock.initialized && this.initField(field);
 *     this.sourceBlock.rendered && this.sourceBlock.queueRender();
 *   }
 *   initField(field) {
 *     this.sourceBlock.rendered ? field.init() : field.initModel();
 *   }
 *
 * If we set `block.rendered = false` before `appendField` runs, only
 * `field.initModel()` is called and the SVG `<text>` element of a fresh
 * `FieldDropdown` is never created. The follow-up `block.initSvg()` is
 * a no-op because `block.initialized` is already `true` (initSvg has a
 * one-shot guard), so the missing text element is never repaired and
 * the next render throws `Field.getTextContent()` "The text content is
 * null." (issue #634).
 *
 * scratch-blocks v2's own `procedures.ts updateDisplay_` does exactly
 * the no-rendered-toggle pattern below.
 * @param {object} block - the scratch-blocks Block instance.
 * @param {object} newBlockInfo - the new blockInfo to build from.
 * @param {object} ScratchBlocks - the ScratchBlocks namespace.
 * @param {boolean} skipShadows - if true, skip creating shadow blocks.
 * @param {object} categoryInfo - extension category info (for resolving dynamic menus).
 */
const updateBlockDisplay = function (block, newBlockInfo, ScratchBlocks, skipShadows, categoryInfo) {
    const connectionMap = disconnectOldBlocks(block);
    removeAllInputs(block);
    createAllInputs(block, newBlockInfo, connectionMap, ScratchBlocks, skipShadows, categoryInfo);

    // For freshly-built blocks (block.initialized === false), the
    // appendField calls above did NOT trigger field.init() because
    // Blockly v12's `Input.initField` checks `block.initialized` first.
    // Call `block.initSvg()` to walk inputList and run `field.init()`
    // for every field, which creates each field's SVG `<text>` element
    // (the missing `getTextContent()` target — issue #634).
    //
    // `initSvg()` is idempotent via its one-shot guard, so calling it on
    // an already-initialized block is a no-op. `render()` then re-measures
    // and lays out the block with the new inputs/fields.
    if (block.initSvg && !block.isInsertionMarker()) {
        block.initSvg();
        if (block.render) {
            block.render();
        }
    }
};

/**
 * Set up a validator on the METHOD dropdown field that dynamically rebuilds
 * the block's inputs when a different method is selected.
 * Uses the procedures_call updateDisplay_ pattern for reliable input reconstruction.
 * @param {object} block - the scratch-blocks Block instance.
 * @param {object} blockInfo - the current parsed blockInfo.
 * @param {object} ScratchBlocks - the ScratchBlocks namespace.
 * @param {object} categoryInfo - extension category info (for resolving dynamic menus).
 */
const setupMethodValidator = function (block, blockInfo, ScratchBlocks, categoryInfo) {
    const methodFieldName = blockInfo.methodFieldName || 'METHOD';
    const methodField = block.getField(methodFieldName);
    if (!methodField) return;

    const argumentsByMethod = blockInfo.argumentsByMethod;

    methodField.setValidator(newValue => {
        const newConfig = argumentsByMethod[newValue];
        // The method is also set while the block is loaded: a number of the Ruby stays as it is
        if (!newConfig || newValue === methodField.getValue()) return newValue;
        // Undo and redo: the event of the mutation rebuilds the block (`domToMutation`)
        if (!ScratchBlocks.Events.getRecordUndo()) return newValue;

        const currentBlockInfo = JSON.parse(block.blockInfoText);
        const newArguments = argumentsKeepingInputs(block, newConfig.arguments, methodFieldName);

        // If the text and the inputs do not change, no rebuild needed
        const isSameShape = Object.entries(newArguments).every(([name, arg]) => {
            const input = block.getInput(name);
            if (!input || !input.connection) return Boolean(arg.menu);
            const shadowDom = getShadowDom(input.connection);
            return !arg.menu && (!shadowDom || shadowDom.getAttribute('type') === shadowOfArgument(arg).type);
        });
        if (currentBlockInfo.text === newConfig.text && isSameShape) return newValue;

        const oldGroup = ScratchBlocks.Events.getGroup();
        if (!oldGroup) ScratchBlocks.Events.setGroup(true);
        try {
            const oldMethodValue = methodField.getValue();
            block.blockInfoText = JSON.stringify(withCurrentValues(block, currentBlockInfo));
            const oldMutation = ScratchBlocks.utils.xml.domToText(block.mutationToDom());

            // Rebuild block display using procedures_call pattern
            const newBlockInfo = Object.assign({}, currentBlockInfo, {
                text: newConfig.text,
                arguments: Object.assign({}, newArguments, {
                    [methodFieldName]: Object.assign({}, newArguments[methodFieldName], {defaultValue: newValue})
                })
            });
            // A menu that stays keeps its value
            for (const [name, arg] of Object.entries(newBlockInfo.arguments)) {
                const value = arg.menu && name !== methodFieldName ? block.getFieldValue(name) : null;
                if (value !== null) newBlockInfo.arguments[name] = Object.assign({}, arg, {defaultValue: value});
            }
            updateBlockDisplay(block, newBlockInfo, ScratchBlocks, false, categoryInfo);
            block.blockInfoText = JSON.stringify(withCurrentValues(block, newBlockInfo));

            // Re-attach the validator to the new dropdown field
            setupMethodValidator(block, newBlockInfo, ScratchBlocks, categoryInfo);

            // Fire field change event so the VM updates its blocks model
            ScratchBlocks.Events.fire(new ScratchBlocks.Events.BlockChange(
                block, 'field', methodFieldName, oldMethodValue, newValue
            ));

            // Fire mutation change event for undo/redo. The VM also takes the inputs and fields from it.
            const newMutation = ScratchBlocks.utils.xml.domToText(block.mutationToDom());
            ScratchBlocks.Events.fire(new ScratchBlocks.Events.BlockChange(
                block, 'mutation', null, oldMutation, newMutation
            ));
        } finally {
            ScratchBlocks.Events.setGroup(oldGroup);
        }

        // Return null to prevent default setValue (the new field has the value already)
        return null;
    });
};
// === Smalruby: End of argumentsByMethod support ===

/**
 * Define a block using extension info which has the ability to dynamically determine (and update) its layout.
 * This functionality is used for extension blocks which can change its properties based on different state
 * information. For example, the `control_stop` block changes its shape based on which menu item is selected
 * and a variable block changes its text to reflect the variable name without using an editable field.
 * @param {object} ScratchBlocks - The ScratchBlocks name space.
 * @param {object} categoryInfo - Information about this block's extension category, including any menus and icons.
 * @param {object} staticBlockInfo - The base block information before any dynamic changes.
 * @param {string} extendedOpcode - The opcode for the block (including the extension ID).
 */
// TODO: grow this until it can fully replace `_convertForScratchBlocks` in the VM runtime
const defineDynamicBlock = (ScratchBlocks, categoryInfo, staticBlockInfo, extendedOpcode) => ({
    init: function () {
        const blockJson = {
            type: extendedOpcode,
            inputsInline: true,
            category: categoryInfo.name,
            style: categoryInfo.id
        };
        // There is a scratch-blocks / Blockly extension called "scratch_extension" which adjusts the styling of
        // blocks to allow for an icon, a feature of Scratch extension blocks. However, Scratch "core" extension
        // blocks don't have icons and so they should not use 'scratch_extension'. Adding a scratch-blocks / Blockly
        // extension after `jsonInit` isn't fully supported (?), so we decide now whether there will be an icon.
        if (staticBlockInfo.blockIconURI || categoryInfo.blockIconURI) {
            blockJson.extensions = ['scratch_extension'];
        }
        // initialize the basics of the block, to be overridden & extended later by `domToMutation`
        this.jsonInit(blockJson);
        // initialize the cached block info used to carry block info from `domToMutation` to `mutationToDom`
        this.blockInfoText = '{}';
        // we need a block info update (through `domToMutation`) before we have a completely initialized block
        this.needsBlockInfoUpdate = true;
    },
    mutationToDom: function () {
        // === Smalruby: Start of blockinfo attribute case ===
        // Upstream: document.createElement('mutation') + setAttribute('blockInfo', ...)
        // `document.createElement('mutation')` creates an HTMLUnknownElement,
        // which lowercases attribute names. After XMLSerializer round-trip
        // (used by Blockly v2's JSON serialization for `extraState`), the
        // camelCase attribute name `blockInfo` becomes `blockinfo`, and
        // `getAttribute('blockInfo')` then returns `null` when re-parsed as
        // XML. Use Blockly's `utils.xml.createElement` so the element is in
        // the XML namespace and attribute case is preserved through the
        // round-trip — and also fall back to lowercase `blockinfo` on the
        // read side for any state already written with the lowercase form.
        const xmlUtils = ScratchBlocks.utils && ScratchBlocks.utils.xml;
        const container = xmlUtils && typeof xmlUtils.createElement === 'function' ?
            xmlUtils.createElement('mutation') :
            document.createElement('mutation');
        container.setAttribute('blockinfo', this.blockInfoText);
        // === Smalruby: End of blockinfo attribute case ===
        return container;
    },
    domToMutation: function (xmlElement) {
        // === Smalruby: Start of blockinfo attribute case ===
        // Upstream: const blockInfoText = xmlElement.getAttribute('blockInfo');
        const blockInfoText =
            xmlElement.getAttribute('blockinfo') || xmlElement.getAttribute('blockInfo');
        // === Smalruby: End of blockinfo attribute case ===
        if (!blockInfoText) return;

        // === Smalruby: Start of argumentsByMethod support ===
        // For blocks with argumentsByMethod, allow multiple domToMutation calls
        // (needed for undo/redo and project load).
        // For other blocks, preserve the original one-time guard.
        const hasArgumentsByMethod = JSON.parse(blockInfoText).argumentsByMethod;
        if (!this.needsBlockInfoUpdate && !hasArgumentsByMethod) {
            throw new Error('Attempted to update block info twice');
        }
        const isFirstCall = !!this.needsBlockInfoUpdate;
        // === Smalruby: End of argumentsByMethod support ===

        delete this.needsBlockInfoUpdate;
        this.blockInfoText = blockInfoText;
        const blockInfo = JSON.parse(blockInfoText);

        switch (blockInfo.blockType) {
        case BlockType.COMMAND:
        case BlockType.CONDITIONAL:
        case BlockType.LOOP:
            this.setOutputShape(ScratchBlocks.OUTPUT_SHAPE_SQUARE);
            this.setPreviousStatement(true);
            this.setNextStatement(!blockInfo.isTerminal);
            break;
        case BlockType.REPORTER:
            this.setOutput(true);
            this.setOutputShape(ScratchBlocks.OUTPUT_SHAPE_ROUND);
            if (!blockInfo.disableMonitor) {
                this.setCheckboxInFlyout(true);
            }
            break;
        case BlockType.BOOLEAN:
            this.setOutput(true);
            this.setOutputShape(ScratchBlocks.OUTPUT_SHAPE_HEXAGONAL);
            break;
        case BlockType.HAT:
        case BlockType.EVENT:
            this.setOutputShape(ScratchBlocks.OUTPUT_SHAPE_SQUARE);
            this.setNextStatement(true);
            break;
        }

        // === Smalruby: Start of argumentsByMethod layout ===
        if (blockInfo.argumentsByMethod) {
            // Use manual input construction (procedures_call pattern)
            // for blocks with dynamic arguments.
            // On first call (from XML parser), skip shadow creation —
            // the XML parser will create shadows from the toolbox XML.
            updateBlockDisplay(this, blockInfo, ScratchBlocks, isFirstCall, categoryInfo);
            setupMethodValidator(this, blockInfo, ScratchBlocks, categoryInfo);
        } else {
            // Original interpolate_ path for standard dynamic blocks
            const {scratchBlocksStyleText, args} = buildInterpolationArgs(blockInfo);
            this.interpolate_(scratchBlocksStyleText, args);
        }
        // === Smalruby: End of argumentsByMethod layout ===
    }
});

export default defineDynamicBlock;
