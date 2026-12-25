// === Smalruby: This file is Smalruby-specific (the analysis stage, docs/ruby-editor/converter-stages.md) ===
import { analyze } from './analysis';

/**
 * The analysis stage: the frozen `Analysis` of `analysis.js`, which the later stages read. Mixed
 * into RubyToBlocksConverter.prototype by `stages.js`.
 * @type {object}
 */
const AnalyzeStage = {
    /**
     * The analysis stage (analysis.js): walk the tree once before converting and keep what the
     * conversion reads in a frozen table: how each variable name is used, so that `@a.length` does
     * not depend on whether `@a = "abc"` was converted before it (issue #1613), the units of the
     * locals (issue #1630), the calls of the procedures whose values are used (the variables of
     * their return values), and the structure of the classes and the modules.
     * @param {object} root - The root node.
     * @param {string} code - The Ruby code.
     */
    _analyze(root, code) {
        this._context.analysis = analyze(root, { source: code });
        // `studuino do ... end` (the port settings of Studuino mode) is read before converting (#2218, #3155)
        this._analyzeStuduino(root);
        // One `@a` used as both a variable and a list is an error (issues #1593 / #1622)
        this._rejectRubyNameOfVariableAndList();
    },

    /**
     * Analyze the code of a module read from another sprite, whose defs are converted with this
     * code (`_importModuleFromOtherSprites`).
     * @param {object} root - The root node of the module's code.
     * @param {string} code - The module's code.
     */
    _analyzeImported(root, code) {
        this._context.importedAnalyses.push(analyze(root, { source: code }));
    },

    /**
     * The scope index of the locals of a method (the `2` of `_a_2_`), decided by the analysis stage
     * (`locals.scopeIndexOfDef`). The methods of a module read from another sprite are not in this
     * code: they get the indexes after the last one of this code, in the order they are converted.
     * @param {object} defNode - The DefNode.
     * @returns {number} The scope index.
     */
    _scopeIndexOfDef(defNode) {
        const locals = this._context.analysis.locals;
        if (locals.scopeIndexOfDef.has(defNode)) return locals.scopeIndexOfDef.get(defNode);
        const imported = this._context.importedScopeIndexes;
        if (!imported.has(defNode)) imported.set(defNode, locals.lastScopeIndex + imported.size + 1);
        return imported.get(defNode);
    },

    /**
     * The indexes of the parameters of a method that get an array (issue #2665): a call passes a list
     * (`goukei(@a)`, `@a` or a local used as a list) or a parameter that gets an array (`goukei(data)` in
     * `def heikin(data)` called with an array). In the method, such a parameter is a list.
     * @param {string} name - The name of the method.
     * @returns {Array<number>} The indexes, in order.
     */
    _listParameterIndexes(name) {
        if (!this._context.listParameters) {
            const analysis = this._context.analysis;
            const callArguments = (analysis && analysis.procedures.callArguments) || {};
            const found = new Set();
            const getsList = (arg) =>
                (arg.rubyName && this._kindOfRubyName(arg.rubyName) === 'list') ||
                this._isLocalListArgument(arg) ||
                (arg.parameter && found.has(`${arg.parameter.method}:${arg.parameter.index}`));
            const candidates = [];
            Object.keys(callArguments).forEach((method) => {
                callArguments[method].forEach((call) => {
                    call.args.forEach((arg, index) => candidates.push({ key: `${method}:${index}`, arg }));
                });
            });
            // A parameter passed on to another method gets an array when its own method does: repeat
            // until nothing more is found.
            let size = -1;
            while (size !== found.size) {
                size = found.size;
                for (const { key, arg } of candidates) {
                    if (!found.has(key) && getsList(arg)) found.add(key);
                }
            }
            this._context.listParameters = found;
        }
        const prefix = `${name}:`;
        return [...this._context.listParameters]
            .filter((key) => key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length)))
            .map((key) => Number(key.slice(prefix.length)))
            .sort((a, b) => a - b);
    },

    /**
     * Whether an argument of a call (`procedures.callArguments`) is a local that the code uses as a
     * list where the call is (`a = [1, 2]`, `goukei(a)`, issue #3542).
     * @param {?object} arg - The argument in the analysis.
     * @returns {boolean} true if it is a local list.
     */
    _isLocalListArgument(arg) {
        if (!arg || !arg.local) return false;
        const use = this._localUsesOf(arg.local.name, arg.local.unit);
        return Boolean(use) && use.list;
    },

    /**
     * Whether an argument of a call being converted is a local list (`_isLocalListArgument`).
     * @param {string} name - The name of the method.
     * @param {object} callNode - The CallNode.
     * @param {number} index - The index of the argument.
     * @returns {boolean} true if it is a local list.
     */
    _passesLocalList(name, callNode, index) {
        const analysis = this._context.analysis;
        const calls = (analysis && analysis.procedures.callArguments[name]) || [];
        const call = calls.find((c) => c.node === callNode);
        return Boolean(call) && this._isLocalListArgument(call.args[index]);
    },

    /**
     * The entry of `procedures.definitions` of a DefNode, from the analysis of this code or of a
     * module read from another sprite.
     * @param {object} defNode - The DefNode.
     * @returns {?object} The entry, or null.
     */
    _definitionOf(defNode) {
        const analyses = [this._context.analysis, ...this._context.importedAnalyses];
        for (const analysis of analyses) {
            if (analysis && analysis.procedures.ofNode.has(defNode)) return analysis.procedures.ofNode.get(defNode);
        }
        return null;
    },

    /**
     * How many times this code and the modules read from other sprites call a method as a value. A module
     * written in this code is counted in the analysis of this code, so both give the same blocks.
     * @param {string} name - The name of the method.
     * @returns {number} The number of the calls.
     */
    _valueCallCount(name) {
        const analyses = [this._context.analysis, ...this._context.importedAnalyses].filter(Boolean);
        return analyses.reduce((count, { procedures }) => count + (procedures.valueCallCounts[name] || 0), 0);
    },

    /**
     * The number of the variable that keeps the return value of a call (`@_return_foo_<N>_`), before
     * the method is called again. `@_return_foo_1_` is also the return variable of a method `foo_1`, so
     * the numbers of such methods are not used (issue #4973); without one, it is the index of the call.
     * @param {string} name - The name of the method.
     * @param {number} callIndex - The index of the call in the line, from 1.
     * @returns {number} The number.
     */
    _keptReturnValueNumber(name, callIndex) {
        const analyses = [this._context.analysis, ...this._context.importedAnalyses].filter(Boolean);
        const isMethod = (number) =>
            analyses.some(({ procedures }) => procedures.definitions.some((d) => d.name === `${name}_${number}`));
        let number = 0;
        for (let i = 0; i < callIndex; i++) {
            do number++;
            while (isMethod(number));
        }
        return number;
    },
};

export default AnalyzeStage;
