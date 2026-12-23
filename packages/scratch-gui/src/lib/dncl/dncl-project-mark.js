// === Smalruby: This file is Smalruby-specific (the mark of a project written in Japanese, #4397) ===
// 日本語モードで作った作品の印。作品の project.json の extensionStorage に置き、開いたときに日本語のタブへ移る
// （Studuino モードの extensionStorage.smalrubotS1 と同じ置き場。設計は docs/dncl/README.md の「作品の印」）。
//   - VM は extensionStorage を中身を問わずそのまま保存・読みこみする（scratch-vm の sb3.js）。
//   - Scratch の読みこみ（scratch-parser の schema）は知らない上の段のキーを拒まないので、Scratch でも開ける。
//     Scratch で保存し直すと印は消え、ふつうのモードの作品になる。
//   - スモウルビーの Ruby の gem（ruby/smalruby3）は project.json を読まない。

/** extensionStorage のキー。拡張機能の ID ではないので、ほかの拡張機能の ID とぶつからない名前にする。 */
const JAPANESE_MODE_STORAGE_KEY = 'smalrubyJapaneseMode';

/**
 * 作品に印があるか（日本語モードで作った作品か）。
 * @param {?object} runtime - VM の runtime（`extensionStorage` を持つ）。
 * @returns {boolean} 印があれば true。
 */
const hasJapaneseModeMark = (runtime) => {
    const storage = runtime && runtime.extensionStorage;
    const value = storage && typeof storage === 'object' ? storage[JAPANESE_MODE_STORAGE_KEY] : null;
    return Boolean(value && typeof value === 'object' && value.written === true);
};

/**
 * 作品に印を書く・消す。
 * @param {?object} runtime - VM の runtime。
 * @param {boolean} on - 書くなら true、消すなら false。
 * @returns {boolean} 変えたら true。
 */
const setJapaneseModeMark = (runtime, on) => {
    if (!runtime) return false;
    if (hasJapaneseModeMark(runtime) === Boolean(on)) return false;
    if (on) {
        if (!runtime.extensionStorage || typeof runtime.extensionStorage !== 'object') {
            runtime.extensionStorage = {};
        }
        runtime.extensionStorage[JAPANESE_MODE_STORAGE_KEY] = { written: true };
    } else {
        delete runtime.extensionStorage[JAPANESE_MODE_STORAGE_KEY];
    }
    return true;
};

/**
 * 読みこんだ作品で日本語のタブを開くか。
 * @param {object} input - いまの状態。
 * @param {boolean} input.marked - 作品に印があるか。
 * @param {boolean} input.japaneseAvailable - 日本語のタブを出しているか（日本語の表示）。
 * @param {boolean} input.japaneseLocked - 日本語のタブを押せないか（日本語を使わないレッスン・Studuino モード）。
 * @param {boolean} input.studuinoMode - 読みこんだ作品が Studuino モードか（redux に写る前に VM から読む）。
 * @param {boolean} input.japaneseTabActive - もう日本語のタブにいるか。
 * @returns {boolean} 開くなら true。
 */
const shouldOpenJapaneseTab = ({ marked, japaneseAvailable, japaneseLocked, studuinoMode, japaneseTabActive }) =>
    Boolean(marked && japaneseAvailable && !japaneseLocked && !studuinoMode && !japaneseTabActive);

export { hasJapaneseModeMark, JAPANESE_MODE_STORAGE_KEY, setJapaneseModeMark, shouldOpenJapaneseTab };
