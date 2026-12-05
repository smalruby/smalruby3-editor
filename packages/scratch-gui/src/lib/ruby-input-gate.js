// The keys and the clicks on the stage reach the VM without converting the Ruby: the Ruby edited in
// the Ruby tab became blocks only on the green flag, a tab switch or saving, so pressing a key or a
// sprite right after the edit ran the old blocks (Issue #3043). The gate holds the input on a press
// while the Ruby has a change, converts it, and then gives the input to the VM in the same order.

// The devices whose press starts the hat scripts: `when key pressed` and `when this sprite clicked`.
const GATED_DEVICES = ['keyboard', 'mouse'];

const isGated = (device) => GATED_DEVICES.includes(device);
const isPress = (device, data) => isGated(device) && Boolean(data) && data.isDown === true;

/**
 * Whether a press must wait for the editor: the Ruby has a change not yet blocks, or the Japanese
 * text makes no Ruby (the green flag stops then too, with an error; Issue #2560).
 * @param {object} state - What the editor knows now.
 * @param {boolean} state.modified - Whether the Ruby has a change not yet blocks.
 * @param {object} [state.target] - The target the Ruby is for.
 * @param {boolean} state.dnclMode - Whether the program is written in Japanese.
 * @param {boolean} state.japaneseEditError - Whether the Japanese text makes no Ruby.
 * @returns {boolean} True when the press waits for the conversion.
 */
const rubyNeedsConversion = ({ modified, target, dnclMode, japaneseEditError }) =>
    Boolean(dnclMode && japaneseEditError) || Boolean(modified && target);

/**
 * Holds the presses of a key or the mouse until the Ruby of the editor has become blocks.
 * @param {object} vm - The VM; its `postIOData` is wrapped.
 * @param {object} options - What the gate asks.
 * @param {function(): boolean} options.needsConversion - Whether the Ruby has a change not yet blocks.
 * @param {function(): Promise<boolean>} options.convert - Converts and applies the Ruby; false when
 *     the Ruby cannot become blocks (the presses are dropped then, as the green flag does not run).
 * @returns {function(): void} Gives the VM its own `postIOData` back.
 */
const installRubyInputGate = (vm, { needsConversion, convert }) => {
    const original = vm.postIOData;
    // The input that came while converting, in order; null while no conversion is running.
    let queue = null;

    const post = (device, data) => original.call(vm, device, data);
    const flush = (converted) => {
        const held = queue || [];
        queue = null;
        // The releases and the moves still reach the VM, or a key or the mouse would stay down.
        held.forEach(([device, data]) => {
            if (converted || !isPress(device, data)) post(device, data);
        });
    };

    const gated = function (device, data) {
        if (queue) {
            if (isGated(device)) {
                queue.push([device, data]);
                return;
            }
            return post(device, data);
        }
        if (isPress(device, data) && needsConversion()) {
            queue = [[device, data]];
            let conversion;
            try {
                conversion = Promise.resolve(convert());
            } catch (error) {
                conversion = Promise.reject(error);
            }
            conversion.then(
                (converted) => flush(converted !== false),
                (error) => {
                    // eslint-disable-next-line no-console
                    console.error('[RubyInputGate] Ruby to blocks error:', error);
                    flush(false);
                },
            );
            return;
        }
        return post(device, data);
    };
    vm.postIOData = gated;

    return () => {
        if (vm.postIOData === gated) vm.postIOData = original;
        if (queue) flush(true);
    };
};

export { installRubyInputGate, rubyNeedsConversion };
