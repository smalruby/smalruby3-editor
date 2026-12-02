// Runtime boundary checks for the Japanese mode (日本語モード).
//
// While enabled, the blocks listed in the check table (./checks.js) are wrapped
// through `runtime._primitives`, the same way the console extension reuses
// "ask and wait". The upstream VM files are not changed. A violation does not
// change what the block does (it still falls back to the empty value); it is only
// reported with the RUNTIME_CHECK_VIOLATION event.
//
// The GUI turns the checks on only while it runs a program in the Japanese mode,
// so the Ruby mode and block-only projects keep the original functions and speed.

const log = require('../../util/log');
const { CHECKS } = require('./checks');

const RUNTIME_CHECK_VIOLATION = 'SMALRUBY_RUNTIME_CHECK_VIOLATION';

const isThenable = (value) => value !== null && typeof value === 'object' && typeof value.then === 'function';

/**
 * Find the id of the block that is running with `args`. The primitive does not
 * receive its block id, so look for the cached operation that owns this argument
 * object in the current stack block (a reporter is one of its `_ops`).
 * @param {object} args - The argument object passed to the primitive.
 * @param {object} util - The block utility.
 * @returns {?string} The block id, or the stack block id when it is not found.
 */
const findBlockId = (args, util) => {
    const thread = util && util.thread;
    if (!thread || typeof thread.peekStack !== 'function') return null;
    const stackBlockId = thread.peekStack() || null;
    const container = thread.blockContainer;
    const cache = container && container._cache && container._cache._executeCached;
    const cached = cache && stackBlockId && cache[stackBlockId];
    if (cached && Array.isArray(cached._ops)) {
        const op = cached._ops.find((o) => o._argValues === args);
        if (op) return op.id;
    }
    return stackBlockId;
};

/**
 * Build the map from opcode to the checks that watch it.
 * @param {Array<object>} checks - The check table.
 * @returns {Map<string, Array<{check: object, facts: Function}>>} The map.
 */
const indexByOpcode = (checks) => {
    const map = new Map();
    for (const check of checks) {
        for (const opcode of Object.keys(check.opcodes)) {
            if (!map.has(opcode)) map.set(opcode, []);
            map.get(opcode).push({ check, facts: check.opcodes[opcode] });
        }
    }
    return map;
};

class RuntimeChecks {
    /**
     * @param {Runtime} runtime - The VM runtime.
     * @param {Array<object>} [checks] - The check table (defaults to ./checks.js).
     */
    constructor(runtime, checks = CHECKS) {
        this.runtime = runtime;
        this._byOpcode = indexByOpcode(checks);
        // opcode -> {original, wrapped}
        this._installed = new Map();
    }

    static get RUNTIME_CHECK_VIOLATION() {
        return RUNTIME_CHECK_VIOLATION;
    }

    /**
     * Get the RuntimeChecks of the runtime, creating it on first use.
     * @param {Runtime} runtime - The VM runtime.
     * @returns {RuntimeChecks} The shared instance.
     */
    static of(runtime) {
        if (!runtime._smalrubyRuntimeChecks) {
            runtime._smalrubyRuntimeChecks = new RuntimeChecks(runtime);
        }
        return runtime._smalrubyRuntimeChecks;
    }

    get enabled() {
        return this._installed.size > 0;
    }

    /**
     * Wrap the watched blocks. Call it before running a program in the Japanese mode.
     */
    enable() {
        if (this.enabled) return;
        const primitives = this.runtime._primitives;
        for (const [opcode, entries] of this._byOpcode) {
            const original = primitives[opcode];
            if (typeof original !== 'function') continue;
            const wrapped = this._wrap(opcode, original, entries);
            primitives[opcode] = wrapped;
            this._installed.set(opcode, { original, wrapped });
        }
        this._resetExecuteCaches();
    }

    /**
     * Restore the original block functions.
     */
    disable() {
        if (!this.enabled) return;
        const primitives = this.runtime._primitives;
        for (const [opcode, { original, wrapped }] of this._installed) {
            // Leave it alone if someone else replaced it after us.
            if (primitives[opcode] === wrapped) primitives[opcode] = original;
        }
        this._installed.clear();
        this._resetExecuteCaches();
    }

    /**
     * Turn the checks on or off.
     * @param {boolean} on - Whether to enable the checks.
     */
    setEnabled(on) {
        if (on) {
            this.enable();
        } else {
            this.disable();
        }
    }

    _wrap(opcode, original, entries) {
        const report = (args, util, gathered, result) => {
            for (const { check, facts } of gathered) {
                let violation = null;
                try {
                    violation = check.judge(facts, result);
                } catch (e) {
                    violation = null;
                }
                if (violation) this._emit(check, opcode, args, util, violation);
            }
        };
        return (args, util) => {
            const gathered = [];
            for (const entry of entries) {
                try {
                    gathered.push({ check: entry.check, facts: entry.facts(args, util) });
                } catch (e) {
                    // A broken check must not stop the program.
                }
            }
            const result = original(args, util);
            if (isThenable(result)) {
                return result.then((value) => {
                    report(args, util, gathered, value);
                    return value;
                });
            }
            report(args, util, gathered, result);
            return result;
        };
    }

    _emit(check, opcode, args, util, violation) {
        // The listeners run inside the block, so an error in one of them must not
        // stop the program either.
        try {
            this.runtime.emit(RUNTIME_CHECK_VIOLATION, {
                checkId: check.id,
                message: check.message,
                opcode,
                blockId: findBlockId(args, util),
                targetId: util && util.target ? util.target.id : null,
                values: violation,
            });
        } catch (e) {
            log.warn(`runtime check ${check.id}: a violation listener failed`, e);
        }
    }

    // Each cached block keeps the function it looked up, so drop the caches to
    // make the change take effect.
    _resetExecuteCaches() {
        const runtime = this.runtime;
        const containers = new Set();
        for (const target of runtime.targets || []) {
            if (target.blocks) containers.add(target.blocks);
        }
        if (runtime.flyoutBlocks) containers.add(runtime.flyoutBlocks);
        if (runtime.monitorBlocks) containers.add(runtime.monitorBlocks);
        for (const blocks of containers) {
            if (typeof blocks.resetCache === 'function') blocks.resetCache();
        }
    }
}

// RUNTIME_CHECK_VIOLATION is the static getter: assigning it here throws in strict mode
// (the GUI imports this file through babel).
module.exports = RuntimeChecks;
module.exports.findBlockId = findBlockId;
