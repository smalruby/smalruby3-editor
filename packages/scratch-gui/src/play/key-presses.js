/** 押し続けたときに、くり返し始めるまでの時間と、くり返す間（キーボードと同じくらい）。 */
const REPEAT_DELAY_MS = 500;
const REPEAT_INTERVAL_MS = 50;

const BROWSER_KEYS = {
    space: ' ',
    enter: 'Enter',
    'left arrow': 'ArrowLeft',
    'up arrow': 'ArrowUp',
    'right arrow': 'ArrowRight',
    'down arrow': 'ArrowDown',
};

/**
 * ブラウザのキーの名前を、VM のキーの名前にする。
 * @param {string} browserKey - `KeyboardEvent.key`。
 * @returns {string} VM のキーの名前。Shift などは空の文字。
 */
const scratchKeyOf = (browserKey) => {
    const named = Object.keys(BROWSER_KEYS).find((key) => BROWSER_KEYS[key] === browserKey);
    return named || (browserKey?.length === 1 ? browserKey.toUpperCase() : '');
};

/**
 * どの指がどのキーを押しているかを覚え、VM に伝える。同じキーを 2 本の指で押したら、両方が離れるまで押したまま。
 * 押し続けると、キーボードと同じようにくり返す（「スペースキーが押されたとき」は、くり返しで何度も動く）。
 * @param {Function} post - VM に伝える（`{key, isDown}`）。
 * @returns {{press: Function, release: Function, releaseAll: Function}} 操作。
 */
const createKeyPresses = (post) => {
    const keyOfFinger = new Map();
    const timers = new Map();
    const send = (key, isDown) => post({ key: BROWSER_KEYS[key] || key, isDown });

    const press = (finger, key) => {
        if (keyOfFinger.has(finger)) return;
        const held = timers.has(key);
        keyOfFinger.set(finger, key);
        if (held) return;
        const repeat = () => {
            send(key, true);
            timers.set(key, setTimeout(repeat, REPEAT_INTERVAL_MS));
        };
        send(key, true);
        timers.set(key, setTimeout(repeat, REPEAT_DELAY_MS));
    };
    const release = (finger) => {
        const key = keyOfFinger.get(finger);
        if (!keyOfFinger.delete(finger) || [...keyOfFinger.values()].includes(key)) return;
        clearTimeout(timers.get(key));
        timers.delete(key);
        send(key, false);
    };
    const releaseAll = () => [...keyOfFinger.keys()].forEach(release);
    return { press, release, releaseAll };
};

export { REPEAT_DELAY_MS, REPEAT_INTERVAL_MS, createKeyPresses as default, scratchKeyOf };
