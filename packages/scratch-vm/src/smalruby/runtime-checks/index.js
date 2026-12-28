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
//
// The stop mode (違反で止める, the Ruby tab): when a predicate is set, a violation it takes
// stops every script (`runtime.stopAll()`, as "stop all" does), with `stopped: true` on its
// event, instead of going on with the empty value. A script of a block clicked on the Code tab
// (../block-click-threads.js) is not of that run: it always goes on, as Scratch does, with
// `startedByBlockClick: true` on its event.
//
// `event.snapshot()` takes the values the block read and the custom blocks it was called from
// (./snapshot.js). It is a function so that nothing is taken unless a listener asks for it.

const log = require('../../util/log');
const { CHECKS, QUIET } = require('./checks');
const { findBlockId } = require('./block-id');
const { takeSnapshot } = require('./snapshot');

const RUNTIME_CHECK_VIOLATION = 'SMALRUBY_RUNTIME_CHECK_VIOLATION';

const isThenable = (value) => value !== null && typeof value === 'object' && typeof value.then === 'function';

/**
 * What a block gives when its violation stopped the program: a promise that never settles. The
 * execution of the script stops there, so the blocks around it do not run with the empty value
 * (`runtime.stopAll()` already took the script away).
 * @returns {Promise} The promise.
 */
const stoppedHere = () => new Promise(() => {});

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
     * @param {object} [quiet] - The short cuts for the table: opcode -> (args, util) => true when
     *     no check can report the block. The default table has its own (QUIET of ./checks.js).
     */
    constructor(runtime, checks = CHECKS, quiet = checks === CHECKS ? QUIET : {}) {
        this.runtime = runtime;
        this._byOpcode = indexByOpcode(checks);
        this._quiet = quiet;
        // opcode -> {original, wrapped}
        this._installed = new Map();
        // (event) => boolean: the violations that stop the program, or null to go on (warnings only).
        this._stopWhen = null;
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
            const wrapped = this._wrap(opcode, original, entries, this._quiet[opcode]);
            primitives[opcode] = wrapped;
            this._installed.set(opcode, { original, wrapped });
        }
        this._resetExecuteCaches();
    }

    /**
     * The violations that stop the program (the stop mode), or null when every violation is only told.
     * @returns {?function(object): boolean} The predicate.
     */
    get stopOnViolation() {
        return this._stopWhen;
    }

    /**
     * Stop the program at a violation instead of going on with the empty value. The predicate gets
     * the event of the violation (without `stopped`) and says whether to stop. `disable` turns it off.
     * It is not asked about the scripts of a block clicked on the Code tab: they never stop the program.
     * @param {?function(object): boolean} predicate - The violations that stop, or null to go on.
     */
    setStopOnViolation(predicate) {
        this._stopWhen = typeof predicate === 'function' ? predicate : null;
    }

    /**
     * Restore the original block functions.
     */
    disable() {
        this._stopWhen = null;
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

    _wrap(opcode, original, entries, quiet) {
        // Tells the violations; true when one of them stopped the program.
        const report = (args, util, gathered, result, where) => {
            for (const { check, facts, after } of gathered) {
                let violation = null;
                try {
                    const all = after ? Object.assign({}, facts, after(result, this.runtime)) : facts;
                    violation = check.judge(all, result);
                } catch (e) {
                    violation = null;
                }
                // A muted violation is not a mistake of the student: it does not stop the program either.
                if (!violation || this._isMuted(check, facts)) continue;
                if (this._emit(check, opcode, args, util, violation, where)) return true;
            }
            return false;
        };
        return (args, util) => {
            // Most blocks get values that no check can report: run them as they are.
            if (quiet) {
                let isQuiet = false;
                try {
                    isQuiet = quiet(args, util);
                } catch (e) {
                    // Take the long way.
                }
                if (isQuiet) return original(args, util);
            }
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
                    if (report(args, util, gathered, value, where)) return stoppedHere();
                    return value;
                });
            }
            if (report(args, util, gathered, result, null)) return stoppedHere();
            return result;
        };
    }

    _where(args, util) {
        const target = (util && util.target) || null;
        return {
            blockId: findBlockId(args, util),
            targetId: target ? target.id : null,
            target,
            thread: (util && util.thread) || null,
        };
    }

    /**
     * Tell a violation, and stop the program when the stop mode takes it.
     * @param {object} check - The row of the check table.
     * @param {string} opcode - The block.
     * @param {object} args - The arguments of the block.
     * @param {object} util - The block utility.
     * @param {object} violation - What the judge found.
     * @param {?object} where - The block and the target, when they were read before (a promise).
     * @returns {boolean} true when the program was stopped.
     */
    _emit(check, opcode, args, util, violation, where) {
        let event;
        try {
            const { blockId, targetId, target, thread } = where || this._where(args, util);
            event = { checkId: check.id, message: check.message, opcode, blockId, targetId, values: violation };
            event.startedByBlockClick = Boolean(thread && thread.startedByBlockClick);
            event.snapshot = () => {
                try {
                    return takeSnapshot({ blockId, target, thread });
                } catch (e) {
                    log.warn(`runtime check ${check.id}: cannot take the values of a violation`, e);
                    return null;
                }
            };
        } catch (e) {
            log.warn(`runtime check ${check.id}: cannot find the block of a violation`, e);
            return false;
        }
        let stopped = false;
        if (this._stopWhen && !event.startedByBlockClick) {
            try {
                stopped = Boolean(this._stopWhen(event));
            } catch (e) {
                log.warn(`runtime check ${check.id}: the stop predicate failed`, e);
            }
        }
        event.stopped = stopped;
        // The listeners run inside the block, so an error in one of them must not
        // stop the program either.
        try {
            this.runtime.emit(RUNTIME_CHECK_VIOLATION, event);
        } catch (e) {
            log.warn(`runtime check ${check.id}: a violation listener failed`, e);
        }
        if (stopped) this.runtime.stopAll();
        return stopped;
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
