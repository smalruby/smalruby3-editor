/**
 * Whether a key event belongs to an IME conversion (Japanese input).
 *
 * The Enter that commits a conversion and the Escape that cancels one must not
 * act as a plain Enter / Escape. React's SyntheticKeyboardEvent omits
 * isComposing, so the native event is read too; keyCode 229 covers browsers
 * that do not set isComposing.
 * @param {object} event - a DOM KeyboardEvent or a React SyntheticKeyboardEvent
 * @returns {boolean} whether the key belongs to an IME conversion
 */
const isImeComposing = (event) =>
    !!event &&
    (!!(event.nativeEvent && event.nativeEvent.isComposing) || !!event.isComposing || event.keyCode === 229);

export default isImeComposing;
