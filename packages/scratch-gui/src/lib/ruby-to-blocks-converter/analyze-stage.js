// === Smalruby: This file is Smalruby-specific (the analysis stage, docs/ruby-editor/converter-stages.md) ===
import { analyze } from './analysis';
import { Variable } from './constants';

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
        this._context.analysis = analyze(root, this._analyzeOptions(code));
        // `studuino do ... end` (the port settings of Studuino mode) is read before converting (#2218, #3155)
        this._analyzeStuduino(root);
        // One `@a` used as both a variable and a list is an error (issues #1593 / #1622)
        this._rejectRubyNameOfVariableAndList();
    },

    /**
     * The options of `analyze`. Ruby version 2 makes a list of the array that a method returns
     * (`@a = "1:2".split(":")`, issue #5039); version 1 has no array.
     * @param {string} code - The Ruby code.
     * @returns {object} The options.
     */
    _analyzeOptions(code) {
        if (this.version < 2) return { source: code };
        const isProjectList = (rubyName) => {
            const scope = rubyName[0] === '$' ? 'global' : 'instance';
            const has = (name, type) => this._ownerHasVariable(scope, name, type);
            const name = rubyName.slice(1);
            if (has(name, Variable.SCALAR_TYPE)) return false;
            if (has(name, Variable.LIST_TYPE)) return true;
            // `@_a_list_` is the list `a` beside the variable `a` (`_listNameOfAlias`)
            const alias = name.match(/^_(.+)_list\d*_$/);
            return Boolean(alias) && has(alias[1], Variable.LIST_TYPE) && has(alias[1], Variable.SCALAR_TYPE);
        };
        return { source: code, isProjectList };
    },

    /**
     * Analyze the code of a module read from another sprite, whose defs are converted with this
     * code (`_importModuleFromOtherSprites`).
     * @param {object} root - The root node of the module's code.
     * @param {string} code - The module's code.
     */
    _analyzeImported(root, code) {
        this._context.importedAnalyses.push(
            analyze(root, { ...this._analyzeOptions(code), includerAttrs: this._context.attrAccessors }),
        );
        // Decided from all the analyses: decide them again with this one
        this._context.listParameters = null;
        this._context.listAliases = null;
    },

    /**
     * The analysis of this code and those of the modules read from other sprites. What the code does
     * with a name (a method, `@a`, `$a`) is looked for in all of them, so that such a module gives the
     * same blocks as the module written in this code (issue #5107).
     * @returns {Array<object>} The analyses. Empty before `targetCodeToBlocks` has analyzed the code.
     */
    _analyses() {
        const { analysis, importedAnalyses } = this._context;
        return analysis ? [analysis, ...importedAnalyses] : [];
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
            const found = new Set();
            const getsList = (arg, analysis) =>
                (arg.rubyName && this._kindOfRubyName(arg.rubyName) === 'list') ||
                this._isLocalListArgument(arg, analysis) ||
                (arg.parameter && found.has(`${arg.parameter.method}:${arg.parameter.index}`));
            const candidates = [];
            this._analyses().forEach((analysis) => {
                Object.entries(analysis.procedures.callArguments).forEach(([method, calls]) => {
                    calls.forEach((call) => {
                        call.args.forEach((arg, index) =>
                            candidates.push({ key: `${method}:${index}`, arg, analysis }),
                        );
                    });
                });
            });
            // A parameter passed on to another method gets an array when its own method does: repeat
            // until nothing more is found.
            let size = -1;
            while (size !== found.size) {
                size = found.size;
                for (const { key, arg, analysis } of candidates) {
                    if (!found.has(key) && getsList(arg, analysis)) found.add(key);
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
     * @param {object} analysis - The analysis that has the argument.
     * @returns {boolean} true if it is a local list.
     */
    _isLocalListArgument(arg, analysis) {
        if (!arg || !arg.local) return false;
        const use = this._localUsesOf(arg.local.name, arg.local.unit, analysis);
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
        return this._analyses().some((analysis) => {
            const call = (analysis.procedures.callArguments[name] || []).find((c) => c.node === callNode);
            return Boolean(call) && this._isLocalListArgument(call.args[index], analysis);
        });
    },

    /**
     * How many times a method is called as a value (`procedures.valueCallCounts`), in this code and in
     * the modules read from other sprites.
     * @param {string} name - The name of the method.
     * @returns {number} The number of the calls.
     */
    _valueCallCountOf(name) {
        return this._analyses().reduce(
            (count, analysis) => count + (analysis.procedures.valueCallCounts[name] || 0),
            0,
        );
    },

    /**
     * The entry of `procedures.definitions` of a DefNode, from the analysis of this code or of a
     * module read from another sprite.
     * @param {object} defNode - The DefNode.
     * @returns {?object} The entry, or null.
     */
    _definitionOf(defNode) {
        const analysis = this._analyses().find(({ procedures }) => procedures.ofNode.has(defNode));
        return analysis ? analysis.procedures.ofNode.get(defNode) : null;
    },

    /**
     * The methods that run while the bodies of some methods run: those that they call, those that these
     * call, and so on (`procedures.definitions`, `calls`). A method given is among them only when one of the
     * bodies calls it. The names are those of the procedures: a method of a module that `super` calls has a
     * name of its own (`superMethodMap`).
     * @param {Array<string>} names - The names of the methods.
     * @returns {Set<string>} The names of the methods that the bodies run.
     */
    _methodsRunInBodiesOf(names) {
        if (names.length === 0) return new Set();
        const superMethodMap = this._context.superMethodMap || {};
        const renamedNameOf = (definition) => {
            const entry = superMethodMap[definition.name];
            const moduleDef = entry && this._context.modules[entry.moduleName];
            return moduleDef && moduleDef.methods.includes(definition.node) ? entry.renamedProcName : null;
        };
        const callsOf = Object.create(null);
        this._analyses().forEach(({ procedures }) => {
            procedures.definitions.forEach((definition) => {
                const renamed = renamedNameOf(definition);
                const name = renamed || definition.name;
                const calls = [...definition.calls];
                const superEntry = superMethodMap[definition.name];
                if (definition.usesSuper && superEntry && !renamed) calls.push(superEntry.renamedProcName);
                callsOf[name] = [...(callsOf[name] || []), ...calls];
            });
        });
        const found = new Set();
        const rest = [...names];
        while (rest.length > 0) {
            (callsOf[rest.pop()] || []).forEach((name) => {
                if (!callsOf[name] || found.has(name)) return;
                found.add(name);
                rest.push(name);
            });
        }
        return found;
    },
};

export default AnalyzeStage;
