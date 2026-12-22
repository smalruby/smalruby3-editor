// The execution trace of the Japanese mode (日本語モード): which blocks ran, in which order,
// and what values of the variables and lists they changed (docs/dncl/design.md, "8. トレースと実行回数").
//
// While enabled, `runtime.getOpcodeFunction` gives a wrapper of each block function, so the
// blocks cached after `enable()` run through it. The upstream VM files are not changed, and
// the block functions in `runtime._primitives` are not replaced either, so it works with
// the runtime checks (which do replace them) in either order.
//
// It is off by default: nothing is wrapped and the program runs as fast as before. The GUI
// turns it on only to show the trace and the run counts.
//
// While stepping (docs/dncl/design.md, "1 行ずつ進める"), a thread waits after each stack block
// it finished: the wrapper moves the thread on to the block that runs next, as the sequencer
// would, and leaves it waiting (STATUS_PROMISE_WAIT, which the sequencer does not step) until
// `step` or `stopStepping`. Stopping after the block, not before the next one, keeps the inputs
// of the next block (`入力する`) from being asked before it is stepped to.

const Thread = require('../../engine/thread');

/** The most records of one recording. The run counts go on after it. */
const DEFAULT_LIMIT = 10000;

/** The blocks that repeat their branch: their line counts the times they went into it. */
const LOOP_OPCODES = new Set([
    'control_repeat',
    'control_repeat_until',
    'control_while',
    'control_for_each',
    'control_forever',
]);

/**
 * The blocks that set a variable (field VARIABLE) or change a list (field LIST): what they set is a
 * change of their line even when the value stays the same (`a ← 0` run again when `a` is 0), so
 * the trace shows the value the line set.
 */
const SETTING_OPCODES = new Set([
    'data_setvariableto',
    'data_changevariableby',
    'data_addtolist',
    'data_deleteoflist',
    'data_deletealloflist',
    'data_insertatlist',
    'data_replaceitemoflist',
]);

/**
 * The ids of the variables and lists a block sets.
 * @param {string} opcode - The opcode of the block.
 * @param {object} args - The argument object of the block function.
 * @returns {Array<string>} The ids (empty for a block that sets none).
 */
const idsSetBy = (opcode, args) => {
    if (!SETTING_OPCODES.has(opcode) || !args || typeof args !== 'object') return [];
    return ['VARIABLE', 'LIST']
        .map((name) => args[name])
        .filter((field) => field && typeof field === 'object' && typeof field.id === 'string')
        .map((field) => field.id);
};

const isPlain = (value) => ['string', 'number', 'boolean'].includes(typeof value);

/**
 * A copy of the value of a variable or a list, as it is now.
 * @param {*} value - The value.
 * @returns {*} The copy (a new array for a list).
 */
const copyValue = (value) => (Array.isArray(value) ? value.slice() : value);

/**
 * Whether two values of a variable or a list are the same.
 * @param {*} a - A value.
 * @param {*} b - Another value.
 * @returns {boolean} True when they are the same.
 */
const sameValue = (a, b) => {
    if (Array.isArray(a) && Array.isArray(b)) {
        return a.length === b.length && a.every((item, i) => item === b[i]);
    }
    return a === b;
};

/**
 * The inputs and fields of a block that are plain values (a number, a text, a boolean).
 * @param {object} args - The argument object of the block function.
 * @returns {object} The plain values by name.
 */
const plainInputs = (args) => {
    const inputs = {};
    if (!args || typeof args !== 'object') return inputs;
    for (const name of Object.keys(args)) {
        if (isPlain(args[name])) inputs[name] = args[name];
    }
    return inputs;
};

/**
 * Whether the call on the top of a thread was gone back to after a return: `procedures_call`
 * marks its frame `executed` when it starts the function, and then only lets the thread go on.
 * @param {Thread} thread - The thread running the call.
 * @returns {boolean} True when the call already started its function.
 */
const isCallGoneBackTo = (thread) => {
    const frame = typeof thread.peekStackFrame === 'function' ? thread.peekStackFrame() : null;
    return Boolean(frame && frame.executionContext && frame.executionContext.executed);
};

class ExecutionTrace {
    /**
     * @param {Runtime} runtime - The VM runtime.
     */
    constructor(runtime) {
        this.runtime = runtime;
        this._enabled = false;
        this._wrappers = new WeakMap();
        // The depth of the wrappers running now: a block function that calls another
        // wrapped one (the mesh extension keeps the function it looked up) is one record.
        this._depth = 0;
        this._getOpcodeFunction = null;
        this.limit = DEFAULT_LIMIT;
        // The stepping: null when off, else {shouldPause, onPause}.
        this._stepping = null;
        // The threads waiting to be stepped.
        this._paused = [];
        this.clear();
    }

    static get DEFAULT_LIMIT() {
        return DEFAULT_LIMIT;
    }

    static get LOOP_OPCODES() {
        return LOOP_OPCODES;
    }

    /**
     * Get the ExecutionTrace of the runtime, creating it on first use.
     * @param {Runtime} runtime - The VM runtime.
     * @returns {ExecutionTrace} The shared instance.
     */
    static of(runtime) {
        if (!runtime._smalrubyExecutionTrace) {
            runtime._smalrubyExecutionTrace = new ExecutionTrace(runtime);
        }
        return runtime._smalrubyExecutionTrace;
    }

    get enabled() {
        return this._enabled;
    }

    /**
     * The records, in the order the blocks ran. Each record is
     * `{step, blockId, opcode, targetId, topBlockId, inputs, branch, loop, changes}`:
     * `branch` is the branch the block went into (null when none), `loop` whether the
     * block repeats its branch, and `changes` the variables and lists it changed
     * (`{targetId, id, name, type, value, previous}`).
     * @returns {Array<object>} The records.
     */
    get records() {
        return this._records;
    }

    /**
     * The variables and lists when the recording started (`{targetId, id, name, type, value}`).
     * @returns {Array<object>} The values.
     */
    get initial() {
        return this._initial;
    }

    /**
     * Whether the records stopped at the limit.
     * @returns {boolean} True when some blocks ran without a record.
     */
    get truncated() {
        return this._truncated;
    }

    /**
     * How many times a block ran (finished) since the recording started. A loop counts the
     * times it repeated its branch (docs/dncl/design.md: the line of a loop counts the
     * repetitions, not the last check).
     * @param {string} blockId - The block id.
     * @returns {number} The count.
     */
    countOf(blockId) {
        return this._counts.get(blockId) || 0;
    }

    /**
     * The run counts of all the blocks that ran.
     * @returns {Map<string, number>} The counts by block id.
     */
    get counts() {
        return this._counts;
    }

    /**
     * Forget the records and the counts.
     */
    clear() {
        this._records = [];
        this._initial = [];
        this._counts = new Map();
        this._truncated = false;
        // targetId -> Map(variableId -> value): the values the changes are found against.
        this._snapshots = new Map();
    }

    /**
     * Start a new recording. Call it before the scripts of the program start.
     * @param {object} [options] - The options.
     * @param {number} [options.limit] - The most records (DEFAULT_LIMIT by default).
     */
    enable({ limit = DEFAULT_LIMIT } = {}) {
        this.clear();
        this.limit = limit;
        for (const target of this.runtime.targets || []) {
            this._initial.push(...this._takeSnapshot(target));
        }
        if (this._enabled) return;
        this._enabled = true;
        const runtime = this.runtime;
        this._getOpcodeFunction = runtime.getOpcodeFunction;
        // An own property in front of the method of the prototype; `disable` removes it.
        runtime.getOpcodeFunction = (opcode) =>
            this._wrapperOf(opcode, this._getOpcodeFunction.call(runtime, opcode));
        this._resetExecuteCaches();
    }

    /**
     * Stop recording. The records stay until the next `enable` or `clear`.
     */
    disable() {
        this.stopStepping();
        if (!this._enabled) return;
        this._enabled = false;
        delete this.runtime.getOpcodeFunction;
        this._getOpcodeFunction = null;
        this._resetExecuteCaches();
    }

    /**
     * Turn the recording on or off.
     * @param {boolean} on - Whether to record.
     */
    setEnabled(on) {
        if (on) {
            this.enable();
        } else {
            this.disable();
        }
    }

    /**
     * Whether the threads wait after each block (`startStepping`).
     * @returns {boolean} True while stepping.
     */
    get stepping() {
        return this._stepping !== null;
    }

    /**
     * Whether a thread is waiting to be stepped.
     * @returns {boolean} True when one waits.
     */
    get paused() {
        return this._pausedThreads().length > 0;
    }

    /**
     * Make the threads wait after each stack block they finish. Call it after `enable`. The
     * last block of a script does not wait: the script ends.
     * @param {object} [options] - The options.
     * @param {function(object, object): boolean} [options.shouldPause] - Whether to wait after
     *     the block of a record (`records`), told the block that runs next
     *     (`{blockId, again}`: `again` when a loop runs its check again). Waits when left out.
     * @param {function(object)} [options.onPause] - Told the record of the block a thread
     *     waits after (`{blockId, step, loop}` only after the limit of the records).
     */
    startStepping({ shouldPause = null, onPause = null } = {}) {
        this._stepping = { shouldPause, onPause };
    }

    /**
     * Let the waiting threads run on to the next block they wait after.
     */
    step() {
        const threads = this._pausedThreads();
        this._paused = [];
        for (const thread of threads) thread.status = Thread.STATUS_RUNNING;
    }

    /**
     * Stop stepping: the waiting threads run on to the end.
     */
    stopStepping() {
        this._stepping = null;
        this.step();
    }

    _pausedThreads() {
        const threads = this.runtime.threads || [];
        this._paused = this._paused.filter(
            (thread) => !thread.isKilled && thread.status === Thread.STATUS_PROMISE_WAIT && threads.includes(thread),
        );
        return this._paused;
    }

    // Wait after the block, if stepping: the thread goes on to the block that runs next and waits.
    _pauseAfter(record, thread, blockId) {
        const stepping = this._stepping;
        if (!stepping || thread.status !== Thread.STATUS_RUNNING) return;
        try {
            const next = this._whereNext(thread, blockId);
            // The script ends after this block: it does not wait.
            if (!next) return;
            if (stepping.shouldPause && !stepping.shouldPause(record, { blockId: next.blockId, again: next.again })) {
                return;
            }
            while (thread.stack.length - 1 > next.depth) thread.popStack();
            if (next.reuse) thread.reuseStackForNextBlock(next.blockId);
            thread.status = Thread.STATUS_PROMISE_WAIT;
            this._paused.push(thread);
            if (stepping.onPause) stepping.onPause(record);
        } catch (e) {
            // The stepping must not stop the program.
        }
    }

    // Where the thread goes after the block, as the sequencer finds it (Sequencer#stepThread):
    // {depth, blockId, reuse, again} — the stack frame it runs in, the block, whether the frame
    // is reused for the next block, and whether a loop runs again. Null when the script ends.
    _whereNext(thread, blockId) {
        const blocks = thread.target.blocks;
        let depth = thread.stack.length - 1;
        const top = thread.stack[depth];
        if (top === blockId) {
            const nextId = blocks.getNextBlock(blockId);
            if (nextId) return { depth, blockId: nextId, reuse: true, again: false };
        } else if (top) {
            // The block went into a branch or a function.
            return { depth, blockId: top, reuse: false, again: false };
        }
        // The end of the stack (or an empty branch, which the sequencer drops): look below.
        depth--;
        for (; depth >= 0; depth--) {
            const frame = thread.stackFrames[depth];
            const id = thread.stack[depth];
            if (frame.isLoop || frame.waitingReporter) {
                return { depth, blockId: id, reuse: false, again: Boolean(frame.isLoop) };
            }
            const nextId = blocks.getNextBlock(id);
            if (nextId) return { depth, blockId: nextId, reuse: true, again: false };
        }
        return null;
    }

    _wrapperOf(opcode, original) {
        if (typeof original !== 'function') return original;
        let wrapper = this._wrappers.get(original);
        if (!wrapper) {
            wrapper = this._wrap(opcode, original);
            this._wrappers.set(original, wrapper);
        }
        return wrapper;
    }

    _wrap(opcode, original) {
        const trace = this;
        // A hat is not a statement: the hats whose condition is checked every frame
        // (`event_whengreaterthan`, the hats of the extensions) would fill the records.
        const isHat = Boolean(this.runtime.getIsHat && this.runtime.getIsHat(opcode));
        if (isHat) return original;
        return (args, util) => {
            // A wrapper kept by someone after `disable` just runs the block.
            if (!trace._enabled || trace._depth > 0 || !trace._isStackBlock(args, util)) {
                return original(args, util);
            }
            const thread = util.thread;
            // A return (`を返す`, "stop this script") takes the thread back to the call, which runs
            // again only to let the thread go on past it (its frame is marked executed): not a run.
            if (opcode === 'procedures_call' && isCallGoneBackTo(thread)) return original(args, util);
            const blockId = thread.peekStack();
            let branch = null;
            let loop = LOOP_OPCODES.has(opcode);
            // The block utility is shared by all the blocks: take its startBranch back after.
            const hadOwnStartBranch = Object.prototype.hasOwnProperty.call(util, 'startBranch');
            const ownStartBranch = util.startBranch;
            util.startBranch = (branchNum, isLoop) => {
                branch = branchNum || 1;
                if (isLoop) loop = true;
                return ownStartBranch.call(util, branchNum, isLoop);
            };
            let result;
            trace._depth++;
            try {
                result = original(args, util);
            } finally {
                trace._depth--;
                if (hadOwnStartBranch) {
                    util.startBranch = ownStartBranch;
                } else {
                    delete util.startBranch;
                }
            }
            // A block that waits (control_wait, glide) runs again each frame: it ran once
            // when it is done.
            if (thread.status === Thread.STATUS_YIELD || thread.status === Thread.STATUS_YIELD_TICK) {
                return result;
            }
            const record = trace._record({
                blockId,
                opcode,
                target: util.target,
                topBlockId: thread.topBlock,
                inputs: plainInputs(args),
                branch,
                loop,
                setIds: idsSetBy(opcode, args),
            });
            // A block that returned a promise is not done yet: it does not wait.
            if (!(result && typeof result.then === 'function')) {
                trace._pauseAfter(record || { blockId, step: trace._records.length, loop }, thread, blockId);
            }
            return result;
        };
    }

    // The stack block runs with the argument object of its own cached operation; its
    // reporters run with theirs.
    _isStackBlock(args, util) {
        const thread = util && util.thread;
        if (!thread || typeof thread.peekStack !== 'function') return false;
        // The monitor of a variable runs its reporter at the top of a thread every frame.
        if (thread.updateMonitor) return false;
        const blockId = thread.peekStack();
        const container = thread.blockContainer;
        const cache = container && container._cache && container._cache._executeCached;
        const cached = cache && blockId && cache[blockId];
        return Boolean(cached && cached._argValues === args);
    }

    _record({ blockId, opcode, target, topBlockId, inputs, branch, loop, setIds: ids = [] }) {
        // The trace must not stop the program.
        try {
            // A loop counts the times it went into its branch, not the last check that left it.
            if (!loop || branch !== null) this._counts.set(blockId, (this._counts.get(blockId) || 0) + 1);
            // After the limit no record needs the changes: skip comparing the values
            // (a long list would be copied at each block).
            if (this._records.length >= this.limit) {
                this._truncated = true;
                return null;
            }
            const changes = this._changes(target, ids);
            const record = {
                step: this._records.length,
                blockId,
                opcode,
                targetId: target ? target.id : null,
                topBlockId: topBlockId || null,
                inputs,
                branch,
                loop,
                changes,
            };
            this._records.push(record);
            return record;
        } catch (e) {
            // Nothing is recorded for this block.
            return null;
        }
    }

    // A block changes the variables of its own target and of the stage. The variables and lists
    // it set (`setIds`) are changes even when their values stay the same.
    _changes(target, ids = []) {
        const changes = [];
        const stage = this.runtime.getTargetForStage ? this.runtime.getTargetForStage() : null;
        const targets = [target, stage].filter((t, i, all) => t && all.indexOf(t) === i);
        for (const t of targets) {
            const snapshot = this._snapshots.get(t.id);
            if (!snapshot) {
                // A target seen for the first time (a clone) has no changes yet.
                this._takeSnapshot(t);
                continue;
            }
            for (const id of Object.keys(t.variables || {})) {
                const variable = t.variables[id];
                if (variable.type === 'broadcast_msg') continue;
                const had = snapshot.has(id);
                const previous = snapshot.get(id);
                if (had && sameValue(previous, variable.value) && !ids.includes(id)) continue;
                const value = copyValue(variable.value);
                snapshot.set(id, value);
                changes.push({
                    targetId: t.id,
                    id,
                    name: variable.name,
                    type: variable.type,
                    value: copyValue(value),
                    previous: had ? previous : null,
                });
            }
        }
        return changes;
    }

    _takeSnapshot(target) {
        const snapshot = new Map();
        const values = [];
        for (const id of Object.keys(target.variables || {})) {
            const variable = target.variables[id];
            // Broadcast messages are not values.
            if (variable.type === 'broadcast_msg') continue;
            snapshot.set(id, copyValue(variable.value));
            values.push({
                targetId: target.id,
                id,
                name: variable.name,
                type: variable.type,
                value: copyValue(variable.value),
            });
        }
        this._snapshots.set(target.id, snapshot);
        return values;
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

module.exports = ExecutionTrace;
