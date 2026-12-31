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
const Cast = require('../../util/cast');
const { CHECKS } = require('./checks');
const { findBlockId } = require('./block-id');

const RUNTIME_CHECK_VIOLATION = 'SMALRUBY_RUNTIME_CHECK_VIOLATION';

// `and` / `or`: the blocks of Scratch evaluate both sides, but a program of the
// Japanese mode (and Ruby) does not read the right side when the left side decides,
// as in `i <= 要素数(A) and A[i] != x`. A violation inside the right side waits for
// its and / or, and is dropped when the left side decided (Issue #3677).
const GATES = {
    operator_and: (left) => !Cast.toBoolean(left),
    operator_or: (left) => Cast.toBoolean(left),
};

/**
 * The name of the input of `parent` that has the block `childId`, or undefined.
 * @param {object} parent - The parent block.
 * @param {string} childId - The block in it.
 * @returns {string|undefined} The input name.
 */
const inputNameOf = (parent, childId) =>
    Object.keys(parent.inputs).find((name) => {
        const input = parent.inputs[name];
        return input && input.block === childId;
    });

/**
 * The and / or whose right side (OPERAND2) has the block in it, or null. It goes up
 * through the inputs of reporters only: a block in a C block or after another is a
 * statement of its own.
 * @param {object} container - The block container.
 * @param {?string} blockId - The block.
 * @returns {?string} The id of the and / or.
 */
const enclosingGate = (container, blockId) => {
    if (!container || typeof container.getBlock !== 'function') return null;
    let childId = blockId;
    let child = childId ? container.getBlock(childId) : null;
    while (child && child.parent) {
        const parent = container.getBlock(child.parent);
        if (!parent || !parent.inputs) return null;
        const inputName = inputNameOf(parent, childId);
        if (!inputName || inputName.startsWith('SUBSTACK')) return null;
        if (Object.prototype.hasOwnProperty.call(GATES, parent.opcode) && inputName === 'OPERAND2') {
            return parent.id;
        }
        childId = parent.id;
        child = parent;
    }
    return null;
};

const isThenable = (value) => value !== null && typeof value === 'object' && typeof value.then === 'function';

/**
 * Build the map from opcode to the checks that watch it. An opcode of a row is a
 * `facts` function (read before the block runs), or `{before, after}` when the
 * judge also needs something only known after the block ran (`after(result, runtime)`).
 * @param {Array<object>} checks - The check table.
 * @returns {Map<string, Array<{check: object, facts: Function, after: ?Function}>>} The map.
 */
const indexByOpcode = (checks) => {
    const map = new Map();
    for (const check of checks) {
        for (const opcode of Object.keys(check.opcodes)) {
            const spec = check.opcodes[opcode];
            const before = typeof spec === 'function' ? spec : spec.before;
            const after = typeof spec === 'function' ? null : spec.after || null;
            if (!map.has(opcode)) map.set(opcode, []);
            map.get(opcode).push({ check, facts: before, after });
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
        // thread -> (id of an and / or -> the violations waiting for it)
        this._waiting = new WeakMap();
        // owner -> (checkId, items) => boolean
        this._mutes = new Map();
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
            this._installed.set(opcode, { opcode, original, wrapped });
        }
        for (const opcode of Object.keys(GATES)) {
            const original = primitives[opcode];
            if (typeof original !== 'function') continue;
            const wrapped = this._wrapGate(opcode, original);
            primitives[opcode] = wrapped;
            this._installed.set(`gate:${opcode}`, { opcode, original, wrapped });
        }
        this._resetExecuteCaches();
    }

    /**
     * Restore the original block functions.
     */
    disable() {
        if (!this.enabled) return;
        const primitives = this.runtime._primitives;
        // The last wrapped first, as a gate may wrap a check of the same block.
        for (const { opcode, original, wrapped } of [...this._installed.values()].reverse()) {
            // Leave it alone if someone else replaced it after us.
            if (primitives[opcode] === wrapped) primitives[opcode] = original;
        }
        this._installed.clear();
        this._waiting = new WeakMap();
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

    /**
     * Let an extension keep quiet about the violations that are not a mistake of the
     * student (the practice game of koshien, after it is over). One mute for one owner.
     * @param {string} owner - Who mutes (an extension id).
     * @param {?function(string, ?Array): boolean} mute - Given the check id and the items of
     *   the list the block works on (undefined when it is not C1 / C2 of a list), true to
     *   not report. null takes the mute away.
     */
    setMute(owner, mute) {
        if (mute) {
            this._mutes.set(owner, mute);
        } else {
            this._mutes.delete(owner);
        }
    }

    _isMuted(check, facts) {
        for (const mute of this._mutes.values()) {
            try {
                if (mute(check.id, facts.items)) return true;
            } catch (e) {
                log.warn(`runtime check ${check.id}: a mute failed`, e);
            }
        }
        return false;
    }

    _wrap(opcode, original, entries) {
        const report = (args, util, gathered, result, where) => {
            for (const { check, facts, after } of gathered) {
                let violation = null;
                try {
                    const all = after ? Object.assign({}, facts, after(result, this.runtime)) : facts;
                    violation = check.judge(all, result);
                } catch (e) {
                    violation = null;
                }
                if (violation && !this._isMuted(check, facts))
                    this._emit(check, opcode, args, util, violation, where);
            }
        };
        return (args, util) => {
            const gathered = [];
            for (const entry of entries) {
                try {
                    gathered.push({ check: entry.check, facts: entry.facts(args, util), after: entry.after });
                } catch (e) {
                    // A broken check must not stop the program.
                }
            }
            const result = original(args, util);
            if (isThenable(result)) {
                // The block utility is shared by all the blocks, so by the time the promise
                // settles it is another block's: remember where this block is now.
                const where = this._where(args, util);
                return result.then((value) => {
                    report(args, util, gathered, value, where);
                    return value;
                });
            }
            report(args, util, gathered, result, null);
            return result;
        };
    }

    _where(args, util) {
        const thread = util && util.thread ? util.thread : null;
        return {
            blockId: findBlockId(args, util),
            targetId: util && util.target ? util.target.id : null,
            thread,
            container: thread ? thread.blockContainer : null,
        };
    }

    _emit(check, opcode, args, util, violation, where) {
        const { blockId, targetId, thread, container } = where || this._where(args, util);
        const event = {
            checkId: check.id,
            message: check.message,
            opcode,
            blockId,
            targetId,
            values: violation,
        };
        this._deliver(event, blockId, thread, container);
    }

    /**
     * Report a violation, or keep it until the and / or whose right side has `fromId`
     * runs (see GATES).
     * @param {object} event - The violation.
     * @param {?string} fromId - The block to look up from.
     * @param {?object} thread - The thread running the block.
     * @param {?object} container - The block container of the thread.
     */
    _deliver(event, fromId, thread, container) {
        let gateId = null;
        try {
            gateId = thread ? enclosingGate(container, fromId) : null;
        } catch (e) {
            gateId = null;
        }
        if (gateId) {
            if (!this._waiting.has(thread)) this._waiting.set(thread, new Map());
            const waiting = this._waiting.get(thread);
            if (!waiting.has(gateId)) waiting.set(gateId, []);
            waiting.get(gateId).push(event);
            return;
        }
        // The listeners run inside the block, so an error in one of them must not
        // stop the program either.
        try {
            this.runtime.emit(RUNTIME_CHECK_VIOLATION, event);
        } catch (e) {
            log.warn(`runtime check ${event.checkId}: a violation listener failed`, e);
        }
    }

    _wrapGate(opcode, original) {
        const decidedByLeft = GATES[opcode];
        return (args, util) => {
            const result = original(args, util);
            try {
                const thread = util && util.thread;
                const waiting = thread ? this._waiting.get(thread) : null;
                if (waiting && waiting.size > 0) {
                    const gateId = findBlockId(args, util);
                    const events = waiting.get(gateId);
                    if (events) {
                        waiting.delete(gateId);
                        if (!decidedByLeft(args.OPERAND1)) {
                            for (const event of events) {
                                this._deliver(event, gateId, thread, thread.blockContainer);
                            }
                        }
                    }
                }
            } catch (e) {
                // A broken check must not stop the program.
            }
            return result;
        };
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
