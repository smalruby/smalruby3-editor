// === Smalruby: This file is Smalruby-specific (the error of the value of a method that returns no value) ===
import { messages } from './converter-errors';
import { RubyToBlocksConverterError } from './errors';
import { nodeTypeName } from './node-walk';

// The nodes whose last line is their value: `(foo)` and `begin ... end`
const VALUE_BODY_NODE_TYPES = new Set(['ParenthesesNode', 'BeginNode']);

/**
 * The value of a method that returns no value (`@r = foo` of a `def foo` with only `move(1)`), issue #5316.
 * Such a call becomes a command, and the line that takes it stops later with an error for any line: the wrong
 * instruction, which tells to check the spelling, a condition that is not true or false, or a value that cannot
 * be returned (`return foo` in another method). The conversion only notes the calls; when it stops with such an
 * error, the error tells about the call instead. So what is an error and what is not does not depend on this.
 */
const MethodWithoutValue = {
    /**
     * Note a call that is a command where a value is needed (`my-blocks.js`).
     * @param {object} node - The node of the call.
     */
    _noteCallWithoutValue(node) {
        // `foo += 1` reads `foo` with the node of the whole assignment
        if (nodeTypeName(node) === 'CallNode') this._context.callsWithoutValue.push(node);
    },

    /**
     * The error of a call whose value is used, though the method returns no value.
     * @param {object} node - The node of the call.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _methodWithoutValueError(node) {
        return new RubyToBlocksConverterError(
            node,
            this._translator(messages.methodWithoutValue, { NAME: String(node.name) }),
        );
    },

    /**
     * The error to report: the one of the first call without a value in the node of a generic error, or the
     * error itself.
     * @param {RubyToBlocksConverterError} error - The error that stopped the conversion.
     * @returns {RubyToBlocksConverterError} The error to report.
     */
    _explainCallWithoutValue(error) {
        if (!error.isGeneric) return error;
        const calls = this._context.callsWithoutValue.filter((call) => this._isValueIn(call, error.node));
        if (calls.length === 0) return error;
        const startOf = (node) => node.location.startOffset;
        return this._methodWithoutValueError(calls.reduce((a, b) => (startOf(b) < startOf(a) ? b : a)));
    },

    /**
     * Whether a call is in a node, as a part of an expression. A line of a body (`foo` of
     * `x = if a ... foo ... end`) is a command, whose value nothing uses. Nor does a call in `"#{foo}"` or
     * `1..foo` count: it is an error even when the method returns a value, so a `return` would not help.
     * @param {object} call - The node of the call.
     * @param {object} node - The node.
     * @returns {boolean} true if the call is in the node.
     */
    _isValueIn(call, node) {
        const imported = this._importedModuleOf(call);
        const parents = imported ? imported.parentOfNode : this._parentIndex();
        for (let current = call; current; current = parents.get(current)) {
            if (current === node) return true;
            const parent = parents.get(current);
            if (nodeTypeName(parent) === 'RangeNode') return false;
            if (nodeTypeName(parent) === 'StatementsNode') {
                const isLast = parent.body[parent.body.length - 1] === current;
                if (!isLast || !VALUE_BODY_NODE_TYPES.has(nodeTypeName(parents.get(parent)))) return false;
            }
        }
        return false;
    },

    /**
     * Whether a node is only a call without a value, maybe in parentheses (`foo` of `if foo`). As a condition
     * it is wrong even when the method returns a value, so the error of the condition stays.
     * @param {object} node - The node.
     * @returns {boolean} true if it is.
     */
    _isOnlyCallWithoutValue(node) {
        let inner = node;
        while (nodeTypeName(inner) === 'ParenthesesNode' && inner.body && inner.body.body.length === 1) {
            inner = inner.body.body[0];
        }
        return this._context.callsWithoutValue.includes(inner);
    },
};

export default MethodWithoutValue;
