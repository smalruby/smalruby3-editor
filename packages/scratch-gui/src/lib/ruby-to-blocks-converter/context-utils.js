import { BLOCK_STORE_TABLES, BlockStore } from './block-store';
import { Variable, LOCAL_VARIABLE_PATTERN } from './constants';

/**
 * Context and state management utilities for RubyToBlocksConverter.
 * @mixes RubyToBlocksConverter
 */
const ContextUtils = {
    reset() {
        // The tables keyed by names from the Ruby code (variables, lists, methods, ...) have no
        // prototype, so that `__proto__`, `constructor` or `toString` is a name like any other
        // (issue #2034): `table.__proto__ = v` on `{}` changes the prototype instead of adding a key.
        this._context = {
            currentNode: null,
            errors: [],
            argumentBlocks: Object.create(null),
            procedureCallBlocks: Object.create(null),
            // procedures_call block id -> the node of the call (#3162)
            procedureCallNodes: Object.create(null),
            // The nodes of the calls of methods that return no value, where a value is needed
            // (method-without-value.js, issue #5316)
            callsWithoutValue: [],
            extensionIDs: new Set(),

            methodCallIndices: Object.create(null),
            // return value reporter id -> id of the method block it gives the value of (issue #1725)
            returnValueSources: Object.create(null),
            // ids of the return value reporters that are a copy, as `a >= b` has `a` and `b` twice (issue #5355)
            returnValueCopies: new Set(),
            // the numbers of `@_retN` the code already uses (issue #1725), found when first needed
            returnValueTempsInSource: null,
            // The StatementsNode of `(...)` / `begin ... end` in an expression, whose return values the
            // statement outside saves (issue #5228), and the statement being visited: {node, isOperand}
            operandStatements: null,
            currentStatement: null,
            // ids of the range blocks with an end that is not a number or a value (issue #1906):
            // `rand` does not take them, and they are left as the error of a wrong instruction
            rangesWithWrongEnd: new Set(),
            elsifCounter: 0,
            caseCounter: 0,
            isValue: false,
            inMyBlockDefinition: false,
            // what the statements being converted are the body of (#1544): 'block' for a block
            // body (`do ... end`, `if`, ...), where neither an event nor a value written as a line
            // by itself can be placed; 'method' for a method body (`def`), where an event cannot
            // be placed but a value can (it is the return value); null for a script or a class.
            statementBodyKind: null,
            scopeStack: [],
            currentScopeIndex: 1,
            currentProcedureName: null,
            nodeToBlockMap: new Map(),
            lineToNodeMap: new Map(),
            containerNodeRanges: [], // Store {startLine, endLine} for container nodes (block, begin, kwbegin)
            processDepth: 0,
            rootNode: null,
            // The parent of each node of the tree (parse-stage.js, `parentIndexOf`)
            parentOfNode: null,
            // The DefNodes of `without_screen_refresh def` (screen-refresh-defs.js)
            warpDefNodes: new Set(),
            modules: Object.create(null),
            currentModuleName: null,
            superMethodMap: Object.create(null),
            superRenameTarget: null,
            // What the analysis stage decides before converting (`analysis.js`, read-only): how
            // each variable name is used (issue #1613), where each local is used (issue #1630), how
            // many times each method is called as a value, ...
            analysis: null,
            // The analyses of the modules read from other sprites (`_importModuleFromOtherSprites`),
            // whose defs are not in the tree of this code
            importedAnalyses: [],
            // The codes and the trees of those modules (`_importedModuleOf` of node-utils.js), since the
            // locations of their nodes are those of the module's code: {code, byteToChar, root,
            // parentOfNode, includeNode, comments, lineToNodeMap, containerNodeRanges}. The last three
            // are for the comments in the module (`_associateSourceComments`). `newlineBytes` is added
            // when the lines of the module are first needed (`_withImportedCode`)
            importedModules: [],
            // The scope indexes of the methods of modules read from other sprites, which are not in
            // the analysis of this code (`_scopeIndexOfDef`)
            importedScopeIndexes: new Map(),
            // `<method>:<index>` of the parameters that get an array (issue #2665), found when first
            // needed (`_listParameterIndexes`)
            listParameters: null,
            // The list blocks that read `@a` / `$a` of Ruby version 2 (issue #1622)
            listReadBlockIds: new Set(),
            // The unit of locals being converted (issue #1630), and the analysis that has it (null for
            // that of this code)
            currentLocalUnit: 0,
            currentLocalAnalysis: null,
        };
        // What the conversion writes (blocks, comments, variables, ...) is in one BlockStore, which
        // records the writes so that a conversion attempt can be rolled back (see `_saveContext`).
        // The conversion writes through the store and reads its tables, which the context points at.
        const store = new BlockStore();
        this._context.store = store;
        BLOCK_STORE_TABLES.forEach((name) => {
            this._context[name] = store[name];
        });
        if (this.vm && this.vm.runtime && this.vm.runtime.getTargetForStage) {
            this._loadVariables(this.vm.runtime.getTargetForStage());
        }
    },

    _loadVariables(target) {
        if (!target || !target.variables) {
            return;
        }

        let scope;
        if (target.isStage) {
            scope = 'global';
        } else {
            scope = 'instance';
        }
        Object.keys(target.variables).forEach((blockId) => {
            const variable = target.variables[blockId];

            // Skip local variables - they should not be loaded from target
            // Local variables are scope-specific and temporary
            if (LOCAL_VARIABLE_PATTERN.test(variable.name)) {
                return;
            }

            let storeName;
            if (variable.type === Variable.SCALAR_TYPE) {
                storeName = 'variables';
            } else if (variable.type === Variable.BROADCAST_MESSAGE_TYPE) {
                storeName = 'broadcastMsgs';
            } else {
                storeName = 'lists';
            }
            // `fromTarget` marks what the project already has, so that a list left behind by
            // earlier code can give way to a variable of the same name (issue #1612).
            this._context.store.setVariable(
                storeName,
                variable.name,
                Object.assign({}, variable, {
                    scope: scope,
                    fromTarget: true,
                }),
            );
        });
    },

    /**
     * Start a conversion attempt that `_restoreContext` can roll back.
     * Nothing is copied: the tables (blocks, comments, variables, ...) record what is written to
     * them from now on (`context-journal.js`).
     * @returns {{mark: object}} The point to roll back to.
     */
    _saveContext() {
        return { mark: this._context.store.mark() };
    },

    /**
     * The entries a table had when `_saveContext` was called (a copy, for reading).
     * @param {{mark: object}} saved - The point returned by `_saveContext`.
     * @param {string} name - The name of the table (e.g. 'variables').
     * @returns {object} The entries.
     */
    _savedStore(saved, name) {
        return this._context.store.storeAt(saved.mark, name);
    },

    /**
     * Roll the context back to a `_saveContext` point: drop the entries (blocks, comments,
     * variables, ...) made since then and put back the ones removed or replaced since then,
     * so that a conversion attempt that was given up leaves no orphan block or comment behind.
     * The attributes of an entry that was kept (e.g. a block's `parent`) are not restored.
     * @param {{mark: object}} saved - The point returned by `_saveContext`.
     */
    _restoreContext(saved) {
        if (!saved) {
            return;
        }

        this._context.store.rollback(saved.mark);

        const exists = (blockId) => Object.prototype.hasOwnProperty.call(this._context.blocks, blockId);
        const nodeToBlockMap = this._context.nodeToBlockMap;
        if (nodeToBlockMap) {
            nodeToBlockMap.forEach((blockId, node) => {
                if (!exists(blockId)) {
                    nodeToBlockMap.delete(node);
                }
            });
        }
        // A kept block may have been given a comment that was dropped above.
        Object.values(this._context.blocks).forEach((block) => {
            if (block.comment && !Object.prototype.hasOwnProperty.call(this._context.comments, block.comment)) {
                delete block.comment;
            }
        });
        this._forgetRemovedBlocks();
    },

    /**
     * Drop the IDs of removed blocks from the lists of the blocks of the arguments and of the calls. They
     * are not snapshotted; otherwise a later pass (e.g. turning an argument into a boolean one) looks the
     * block up and gets undefined.
     */
    _forgetRemovedBlocks() {
        const exists = (blockId) => Object.prototype.hasOwnProperty.call(this._context.blocks, blockId);
        ['argumentBlocks', 'procedureCallBlocks'].forEach((key) => {
            const byId = this._context[key];
            if (!byId) return;
            Object.keys(byId).forEach((id) => {
                byId[id] = byId[id].filter(exists);
            });
        });
    },

    _setTarget(target) {
        this._context.target = target;
    },

    _getReceiverName(receiver) {
        if (this._isSelf(receiver) || receiver === null) {
            if (this._context.target && this._context.target.isStage) {
                return 'stage';
            }
            return 'sprite';
        }

        if (this.isVariableBlockType(receiver)) {
            return 'variable';
        }

        if (this._isString(receiver)) {
            return 'string';
        }

        if (this._isNumber(receiver)) {
            return 'number';
        }

        if (this._isArray(receiver)) {
            return 'array';
        }

        if (this._isHash(receiver)) {
            return 'hash';
        }

        if (this._isTrue(receiver) || this._isFalse(receiver)) {
            return 'boolean';
        }

        if (this.isNil(receiver)) {
            return 'nil';
        }

        if (this._isSymbol(receiver)) {
            return 'symbol';
        }

        // === Smalruby: Start of regex receiver support ===
        if (this._isRegexp(receiver)) {
            return 'regexp';
        }
        // === Smalruby: End of regex receiver support ===

        if (this._isConst(receiver)) {
            return receiver.toString();
        }

        if (this._isBlock(receiver) && receiver.opcode === 'ruby_expression') {
            const textBlock = this._context.blocks[receiver.inputs.EXPRESSION.block];
            const text = textBlock.fields.TEXT.value;

            // Sprite call pattern detection
            const SpriteCallRe = /^sprite\("(.*)"\)$/;
            if (SpriteCallRe.test(text)) {
                return 'sprite_call';
            }

            return text;
        }

        if (this._isBlock(receiver)) {
            return 'block';
        }

        return null;
    },

    _anyReceiverNames() {
        // === Smalruby: 'regexp' added for regex match operators ===
        return [
            'sprite',
            'stage',
            'variable',
            'string',
            'number',
            'array',
            'hash',
            'boolean',
            'nil',
            'block',
            'regexp',
        ];
    },

    _getSpriteCallName(receiver) {
        if (this._isBlock(receiver) && receiver.opcode === 'ruby_expression') {
            const textBlock = this._context.blocks[receiver.inputs.EXPRESSION.block];
            const text = textBlock.fields.TEXT.value;
            const SpriteCallRe = /^sprite\("(.*)"\)$/;
            const match = SpriteCallRe.exec(text);
            if (match) {
                return match[1];
            }
        }
        return null;
    },

    _isSpriteCall(receiver) {
        return this._getSpriteCallName(receiver) !== null;
    },

    getBlockType(block) {
        if (this.isBlock(block)) {
            return this._context.blockTypes[block.id];
        }
        return 'primitive';
    },

    _getBlockType(block) {
        return this.getBlockType(block);
    },

    _setBlockType(block, type) {
        this._context.store.setBlockType(block.id, type);
    },

    isValueContext() {
        return this._context.isValue;
    },
};

export default ContextUtils;
