// === Smalruby: This file is Smalruby-specific (lesson goal: VM execution hook) ===
// 「どのブロックが、どのスレッド（＝どのハットから始まったスクリプト）で動いたか」を、
// scratch-vm を変えずに取るための仕組み。
//
// scratch-vm はブロックの実行を知らせるイベントを持たない（BLOCK_GLOW_ON は押した
// スクリプトだけ、SCRIPT_GLOW は編集中のスプライトだけ、Profiler は opcode ごとの回数
// だけでスレッドが分からない）。そこで runtime インスタンスの `getOpcodeFunction` を
// 包み、execute.js がブロックの関数（primitive）を取りに来たときに、呼び出しを記録する
// ラッパーを返す。ラッパーは `(args, util)` をそのまま元の関数へ渡し、`util.thread` から
// スレッド（topBlock・target）が分かる。
//
// 注意:
// - execute.js は取った関数を BlockCached に持つ（ブロックの編集で `resetCache` される）。
//   そのため一度包んだら runtime の間は包んだままにし、listener が無いときは何もしない
//   （goal-monitor が attach 時に全ターゲットの cache を reset して、包む前に取られた関数を
//   作り直させる）。
// - primitive の中から別の primitive を呼ぶもの（mesh v2 の broadcast など）は、外側だけを
//   記録する（depth で二重記録を防ぐ）。
// - ハットだけのスクリプトは primitive を 1 つも呼ばないので、上のしくみでは分からない。スクリプトの始まりは、
//   runtime の `_pushThread` / `_restartThread`（スレッドを作って返す）を包んで知らせる（hookThreadStart・#5856）。
// - スプライトを押しても、「このスプライトが押されたとき」が無ければ何も始まらない。押したことは、io/mouse.js が呼ぶ
//   `startHats` を包んで知らせる（hookSpriteClick・#5858）。

const hooks = new WeakMap();
const startHooks = new WeakMap();
const clickHooks = new WeakMap();

const notify = (listeners, ...info) => {
    listeners.forEach((listener) => {
        try {
            listener(...info);
        } catch (error) {
            // 見張りの失敗でプログラムを止めない
            // eslint-disable-next-line no-console
            console.error('lesson goal: execution listener failed', error);
        }
    });
};

const wrapPrimitive = (hook, opcode, fn) =>
    function lessonHookedPrimitive(args, util) {
        const isOuter = hook.depth === 0;
        if (isOuter && hook.listeners.size > 0) notify(hook.listeners, opcode, args, util);
        hook.depth += 1;
        let result;
        try {
            result = fn(args, util);
        } finally {
            hook.depth -= 1;
        }
        if (isOuter && hook.resultListeners.size > 0) notify(hook.resultListeners, opcode, args, util, result);
        return result;
    };

const installHook = (runtime) => {
    const original = runtime.getOpcodeFunction;
    const hook = { listeners: new Set(), resultListeners: new Set(), wrappers: new Map(), depth: 0, original };
    runtime.getOpcodeFunction = function getOpcodeFunction(opcode) {
        const fn = original.call(this, opcode);
        if (typeof fn !== 'function') return fn;
        const cached = hook.wrappers.get(opcode);
        // 拡張機能の読み込みや mesh v2 の差し替えで関数が変わったら包み直す
        if (cached && cached.fn === fn) return cached.wrapper;
        const wrapper = wrapPrimitive(hook, opcode, fn);
        hook.wrappers.set(opcode, { fn, wrapper });
        return wrapper;
    };
    hooks.set(runtime, hook);
    return hook;
};

/**
 * ブロックの実行を listener に知らせる。
 * @param {object} runtime - VM の runtime（`vm.runtime`）。
 * @param {function(string, object, object): void} listener - `(opcode, args, util)`。
 *   `util.thread` が動かしたスレッド、`util.target` が動かしたターゲット。
 * @param {?function(string, object, object, *): void} [onResult] - ブロックが動いたあとに、返した値も付けて呼ぶ
 *   （`(opcode, args, util, result)`）。
 * @returns {function(): void} listener を外す関数。
 */
export const hookOpcodeExecution = (runtime, listener, onResult = null) => {
    const hook = hooks.get(runtime) || installHook(runtime);
    hook.listeners.add(listener);
    if (onResult) hook.resultListeners.add(onResult);
    return () => {
        hook.listeners.delete(listener);
        hook.resultListeners.delete(onResult);
    };
};

const installStartHook = (runtime) => {
    const listeners = new Set();
    ['_pushThread', '_restartThread'].forEach((name) => {
        const original = runtime[name];
        if (typeof original !== 'function') return;
        runtime[name] = function lessonHookedThreadStart(...args) {
            const thread = original.apply(this, args);
            listeners.forEach((listener) => {
                try {
                    listener(thread);
                } catch (error) {
                    // 見張りの失敗でプログラムを止めない
                    // eslint-disable-next-line no-console
                    console.error('lesson goal: thread start listener failed', error);
                }
            });
            return thread;
        };
    });
    startHooks.set(runtime, listeners);
    return listeners;
};

/**
 * スクリプト（スレッド）が始まったことを listener に知らせる。ブロックが 1 つも動かないスクリプトも知らせる。
 * @param {object} runtime - VM の runtime。
 * @param {function(object): void} listener - `(thread)`。
 * @returns {function(): void} listener を外す関数。
 */
export const hookThreadStart = (runtime, listener) => {
    const listeners = startHooks.get(runtime) || installStartHook(runtime);
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

const installClickHook = (runtime) => {
    const listeners = new Set();
    const original = runtime.startHats;
    if (typeof original === 'function') {
        runtime.startHats = function lessonHookedStartHats(opcode, fields, target, ...rest) {
            // io/mouse.js は、ステージを押したときも同じ opcode で呼ぶ
            if (opcode === 'event_whenthisspriteclicked' && target && !target.isStage) {
                listeners.forEach((listener) => listener(target));
            }
            return original.call(this, opcode, fields, target, ...rest);
        };
    }
    clickHooks.set(runtime, listeners);
    return listeners;
};

/**
 * ステージの上のスプライトが押されたことを listener に知らせる。押されて始まるスクリプトが無くても知らせる。
 * @param {object} runtime - VM の runtime。
 * @param {function(object): void} listener - 押されたときに、押されたスプライト（ターゲット）で呼ぶ。
 * @returns {function(): void} listener を外す関数。
 */
export const hookSpriteClick = (runtime, listener) => {
    const listeners = clickHooks.get(runtime) || installClickHook(runtime);
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/**
 * @param {object} runtime - VM の runtime。
 * @returns {boolean} 包んであれば true（テスト用）。
 */
export const isExecutionHooked = (runtime) => hooks.has(runtime);

/**
 * execute.js の cache を作り直させる（包む前に取られた関数を置き換えるため）。
 * @param {object} runtime - VM の runtime。
 */
export const resetExecuteCaches = (runtime) => {
    const containers = [...(runtime.targets || []).map((target) => target.blocks), runtime.flyoutBlocks];
    containers.forEach((blocks) => {
        if (blocks && typeof blocks.resetCache === 'function') blocks.resetCache();
    });
};
