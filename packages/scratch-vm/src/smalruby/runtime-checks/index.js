// Runtime boundary checks for the Japanese mode (日本語モード).
//
// While enabled, the blocks listed in the check table (./checks.js) are wrapped
// through `runtime._primitives`, the same way the console extension reuses
// "ask and wait". The upstream VM files are not changed. A violation does not
// change what the block does (it still falls back to the empty value); it is only
// reported with the RUNTIME_CHECK_VIOLATION event. Only the checks given to
// `setStopOn` stop the program at the block (the lessons of the GUI).
//
// The GUI turns the checks on only while it runs a program in the Japanese mode,
// so the Ruby mode and block-only projects keep the original functions and speed.

const log = require('../../util/log');
const { CHECKS } = require('./checks');
const { findBlockId } = require('./block-id');

const RUNTIME_CHECK_VIOLATION = 'SMALRUBY_RUNTIME_CHECK_VIOLATION';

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
        // owner -> (checkId, items) => boolean
        this._mutes = new Map();
        // The ids of the checks that stop the program
        this._stopOn = new Set();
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
        this._stopOn.clear();
        this._resetExecuteCaches();
    }

    /**
     * Choose the checks that stop the whole program at the block that breaks them. The other
     * checks only report. Turning the checks off forgets the choice.
     * @param {Array<string>} checkIds - The check ids (an empty array stops at nothing).
     */
    setStopOn(checkIds) {
        this._stopOn = new Set(checkIds);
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
        // Gives what the block returns: its result, or a promise that never settles when the program
        // stops here, so that the block around it does not run with the value.
        const report = (args, util, gathered, result, where) => {
            const violations = [];
            for (const { check, facts, after } of gathered) {
                let violation = null;
                try {
                    const all = after ? Object.assign({}, facts, after(result, this.runtime)) : facts;
                    violation = check.judge(all, result);
                } catch (e) {
                    violation = null;
                }
                if (violation && !this._isMuted(check, facts)) violations.push({ check, violation });
            }
            const stopping = violations.find(({ check }) => this._stopOn.has(check.id));
            if (stopping) {
                // The other violations say how the program goes on, which it does not
                this._emit(stopping.check, opcode, args, util, stopping.violation, where, true);
                this.runtime.stopAll();
                return new Promise(() => {});
            }
            violations.forEach(({ check, violation }) =>
                this._emit(check, opcode, args, util, violation, where, false),
            );
            return result;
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
                return result.then((value) => report(args, util, gathered, value, where));
            }
            return report(args, util, gathered, result, null);
        };
    }

    _where(args, util) {
        return {
            blockId: findBlockId(args, util),
            targetId: util && util.target ? util.target.id : null,
        };
    }

    _emit(check, opcode, args, util, violation, where, stopped) {
        // The listeners run inside the block, so an error in one of them must not
        // stop the program either.
        try {
            const { blockId, targetId } = where || this._where(args, util);
            this.runtime.emit(RUNTIME_CHECK_VIOLATION, {
                checkId: check.id,
                message: check.message,
                opcode,
                blockId,
                targetId,
                values: violation,
                stopped,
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
