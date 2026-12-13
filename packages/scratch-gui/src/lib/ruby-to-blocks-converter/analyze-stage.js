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
     * (`goukei(@a)`, `@a` used as a list) or a parameter that gets an array (`goukei(data)` in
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
};

export default AnalyzeStage;
