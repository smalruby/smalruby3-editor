// Studuino の練習用の基板の状態を VM から読む（containers/studuino-practice-board.jsx と
// components/studuino-right-column/ が使う）。

// 拡張機能の id と、Studuino モードの練習用の基板の状態が変わったときの VM のイベント
export const EXTENSION_ID = 'smalrubotS1';
export const STUDUINO_MODE_STATE_EVENT = 'STUDUINO_MODE_PRACTICE_STATE';

/**
 * 読みこんだ Studuino の拡張機能。
 * @param {object} vm - VM。
 * @returns {?object} 拡張機能。読みこんでいなければ null。
 */
export const getExtension = (vm) =>
    (vm && vm.runtime && vm.runtime.peripheralExtensions && vm.runtime.peripheralExtensions[EXTENSION_ID]) || null;

/**
 * Studuino モードの練習用の基板のいまの状態（拡張機能の getStuduinoPracticeState と同じ形）。
 * @param {object} vm - VM。
 * @returns {?object} 状態。まだ無ければ null。
 */
export const initialStuduinoModeState = (vm) => {
    if (!vm || !vm.runtime) return null;
    const ext = getExtension(vm);
    if (ext && typeof ext.getStuduinoPracticeState === 'function') return ext.getStuduinoPracticeState();
    return vm.runtime.studuinoModePracticeState || null;
};
