/**
 * ステージの指と、ボタンの指を分ける。
 *
 * containers/stage.jsx は、`document` に届く全部の指の動きを見て、画面でいちばん先に触った指（`touches[0]`）を
 * ステージの指とみなす。ボタンを押しながらステージに触ると、ボタンの場所をマウスの場所にしてしまう。
 * エディタでの動きを変えないために、`stage.jsx` は変えず、届く前にこのページの中で分ける。
 * @param {Element} stage - ステージの要素。
 * @returns {Function} やめる操作。
 */
const splitFingers = (stage) => {
    const { body } = document;
    let pressedOutside = false;
    let byMouse = false;

    // ステージには、ステージに触った指だけを見せる
    const narrowTouches = (event) => {
        if (stage.contains(event.target)) Object.defineProperty(event, 'touches', { value: event.targetTouches });
    };
    // React（`#play`）が受け取ったあと、`document` に届く前に止める
    const stopOutside = (event) => {
        if (!stage.contains(event.target)) event.stopPropagation();
    };
    // 指が作るマウスのイベントと、本物のマウスのイベントは、直前の pointer のイベントで見分ける
    const notePointer = (event) => {
        byMouse = event.pointerType === 'mouse';
    };
    // ボタンを押したあとに、ブラウザが作るマウスのイベントも止める。本物のマウスは、ステージの外へ出ても通す
    // （止めると、速く動かしたときに、ステージの端まで届かない）
    const notePress = (event) => {
        pressedOutside = !stage.contains(event.target);
    };
    const stopMouseOutside = (event) => {
        if (pressedOutside || (event.type === 'mousemove' && event.buttons === 0 && !byMouse)) stopOutside(event);
        if (event.type === 'mouseup') pressedOutside = false;
    };
    // `stage.jsx` は touchcancel を見ないので、押したままにならないように、離したことにする
    const liftCancelled = (event) => {
        const touch = event.changedTouches[0];
        if (!touch || !stage.contains(event.target)) return;
        const { clientX, clientY } = touch;
        document.dispatchEvent(new MouseEvent('mouseup', { clientX, clientY }));
    };

    const listeners = [
        ['touchstart', narrowTouches, true],
        ['touchmove', narrowTouches, true],
        ['touchend', narrowTouches, true],
        ['touchmove', stopOutside, false],
        ['touchend', stopOutside, false],
        ['touchcancel', liftCancelled, false],
        ['pointerdown', notePointer, true],
        ['pointermove', notePointer, true],
        ['mousedown', notePress, true],
        ['mousemove', stopMouseOutside, false],
        ['mouseup', stopMouseOutside, false],
    ];
    listeners.forEach(([type, listener, capture]) =>
        body.addEventListener(type, listener, { capture, passive: true }),
    );
    return () => listeners.forEach(([type, listener, capture]) => body.removeEventListener(type, listener, capture));
};

export default splitFingers;
