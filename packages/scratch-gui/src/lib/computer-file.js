// パソコンのファイルを File System Access API で開く・保存する（#3388・#3511）。
//   - 「使える環境」は機種の名前ではなく、ブラウザに showOpenFilePicker・showSaveFilePicker があり、
//     トップの窓で動いていることで決める（iframe の中はダウンロード・C5）。
//   - 書きこみを止めた端末（学校の管理の Chromebook など・C4）では、断られたらこのブラウザでは以後ダウンロードにし、
//     理由は 1 回だけ知らせる（localStorage に覚える）。
//   - 自動操作のブラウザ（navigator.webdriver）では、ネイティブの画面を操作できないので、いまの形（<input> とダウンロード）のまま。
//   - 決まりの正は docs/computer-file/README.md。
import { defineMessages } from 'react-intl';

const WRITE_BLOCKED_KEY = 'smalruby:computerFile:writeBlocked';

const SB3_PICKER_TYPES = [
    {
        description: 'Scratch 3 Project',
        accept: { 'application/x.scratch.sb3': ['.sb3'] },
    },
];

const messages = defineMessages({
    writeBlocked: {
        id: 'gui.computerFile.writeBlocked',
        defaultMessage:
            'This computer does not allow saving directly to files, so the project will be downloaded instead. From now on, "Save to your computer" downloads the project in this browser.',
        description: 'Shown once when the browser or the school settings do not allow writing to a file',
    },
    saveFailed: {
        id: 'gui.computerFile.saveFailed',
        defaultMessage: 'Could not save the project to the file. Your project has not been saved yet.',
        description: 'Shown when writing the project to the chosen file failed',
    },
    overwriteConflict: {
        id: 'gui.computerFile.overwriteConflict',
        defaultMessage:
            'The file was changed somewhere else (in another tab or app). Do you want to overwrite it with this project?',
        description: 'Asked before saving over a file that was changed after it was opened or saved here',
    },
    autoSaveConflict: {
        id: 'gui.computerFile.autoSaveConflict',
        defaultMessage:
            'The file was changed somewhere else (in another tab or app), so automatic saving has stopped. To overwrite the file, click "Save directly". To keep both, use "Save to your computer".',
        description:
            'Shown once when automatic saving to a computer file stopped because the file was changed elsewhere',
    },
    autoSaveMissing: {
        id: 'gui.computerFile.autoSaveMissing',
        defaultMessage:
            'The file was not found (it may have been moved, renamed or deleted), so automatic saving has stopped. Use "Save to your computer" to save the project.',
        description: 'Shown once when automatic saving to a computer file stopped because the file is gone',
    },
    autoSaveFailed: {
        id: 'gui.computerFile.autoSaveFailed',
        defaultMessage:
            'Could not save the project to the file, so automatic saving has stopped. Your project has not been saved yet. Click "Save directly" to try again, or use "Save to your computer".',
        description: 'Shown once when automatic saving to a computer file failed (read-only file, disk full)',
    },
    needsPermission: {
        id: 'gui.computerFile.needsPermission',
        defaultMessage: 'Click to allow saving to the file and save the project.',
        description: 'Tooltip of the Save directly button when the browser has not allowed writing to the file',
    },
    openRetry: {
        id: 'gui.computerFile.openRetry',
        defaultMessage: 'Could not open the window to choose a file. Click "Load from your computer" again.',
        description:
            'Shown when the file chooser was blocked or failed and the browser did not show the other file chooser',
    },
    // スマホの画面（MobileGui）の文（#4387）。ドロワー（☰）には「直ちに保存」「コンピューターに保存する」
    // 「コンピューターから読み込む」が無いので、ドロワーにある項目の名前を指す
    autoSaveConflictMobile: {
        id: 'gui.computerFile.autoSaveConflictMobile',
        defaultMessage:
            'The file was changed somewhere else (in another tab or app), so automatic saving has stopped. To overwrite the file, use "Save" in the menu (☰). To keep both, use "Save As...".',
        description: 'autoSaveConflict on the small screen, naming the items of the mobile drawer',
    },
    autoSaveMissingMobile: {
        id: 'gui.computerFile.autoSaveMissingMobile',
        defaultMessage:
            'The file was not found (it may have been moved, renamed or deleted), so automatic saving has stopped. Use "Save As..." in the menu (☰) to save the project.',
        description: 'autoSaveMissing on the small screen, naming the items of the mobile drawer',
    },
    autoSaveFailedMobile: {
        id: 'gui.computerFile.autoSaveFailedMobile',
        defaultMessage:
            'Could not save the project to the file, so automatic saving has stopped. Your project has not been saved yet. Use "Save" in the menu (☰) to try again, or use "Save As...".',
        description: 'autoSaveFailed on the small screen, naming the items of the mobile drawer',
    },
    openRetryMobile: {
        id: 'gui.computerFile.openRetryMobile',
        defaultMessage:
            'Could not open the window to choose a file. Tap "Device" under "Open from" in the menu (☰) again.',
        description: 'openRetry on the small screen, naming the items of the mobile drawer',
    },
    writeBlockedMobile: {
        id: 'gui.computerFile.writeBlockedMobile',
        defaultMessage:
            'This computer does not allow saving directly to files, so the project will be downloaded instead. From now on, "Save" and "Save As..." in the menu (☰) download the project in this browser.',
        description: 'writeBlocked on the small screen, naming the items of the mobile drawer',
    },
    autoSaveStopped: {
        id: 'gui.computerFile.autoSaveStopped',
        defaultMessage: 'Automatic saving has stopped. Click to save the project now.',
        description: 'Tooltip of the Save directly button after automatic saving to a computer file stopped',
    },
});

/**
 * 知らせの文を、画面に合わせて選ぶ（#4387）。スマホの画面の文があればそれを、無ければ PC の画面と同じ文を返す。
 * @param {string} name - 知らせの名前（computerFileMessages のキー）。
 * @param {boolean} isMobile - スマホの画面（MobileGui）か。
 * @returns {object} react-intl のメッセージ。
 */
const computerFileAlertMessage = (name, isMobile) => (isMobile && messages[`${name}Mobile`]) || messages[name];

/**
 * 使う窓（テストで差しかえる）。
 * @param {object} [win] - window の代わり。
 * @returns {?object} 窓。
 */
const getWindow = (win) => {
    if (win) return win;
    return typeof window === 'undefined' ? null : window;
};

/**
 * localStorage を安全に読む。
 * @param {object} win - 窓。
 * @param {string} key - キー。
 * @returns {?string} 値。
 */
const readStorage = (win, key) => {
    try {
        return win.localStorage ? win.localStorage.getItem(key) : null;
    } catch (_e) {
        return null;
    }
};

/**
 * このブラウザでは書きこみが止められていると覚えたか。
 * @param {object} [win] - window の代わり。
 * @returns {boolean} 覚えていれば true。
 */
const isWriteBlocked = (win) => {
    const w = getWindow(win);
    return Boolean(w) && readStorage(w, WRITE_BLOCKED_KEY) === '1';
};

/**
 * このブラウザでは書きこみが止められていると覚える（C4）。
 * @param {object} [win] - window の代わり。
 */
const markWriteBlocked = (win) => {
    const w = getWindow(win);
    try {
        if (w && w.localStorage) w.localStorage.setItem(WRITE_BLOCKED_KEY, '1');
    } catch (_e) {
        // 覚えられなくても、今回はダウンロードにする
    }
};

/**
 * トップの窓で動いているか（別のサイトの iframe の中では使えない・C5）。
 * @param {object} w - 窓。
 * @returns {boolean} トップなら true。
 */
const isTopWindow = (w) => {
    try {
        return w.self === w.top;
    } catch (_e) {
        // 別のオリジンの親を読めないときは iframe の中
        return false;
    }
};

/**
 * File System Access API でファイルを開く・保存するか。
 * @param {object} [win] - window の代わり。
 * @returns {boolean} 使えるなら true。
 */
const canUseFileSystemAccess = (win) => {
    const w = getWindow(win);
    if (!w) return false;
    if (typeof w.showOpenFilePicker !== 'function' || typeof w.showSaveFilePicker !== 'function') return false;
    if (!isTopWindow(w)) return false;
    if (w.navigator && w.navigator.webdriver) return false;
    return !isWriteBlocked(w);
};

/**
 * ファイルの名前が .sb3 か（.sb・.sb2 のファイルに sb3 を上書きして形式を壊さない・A9）。
 * @param {string} name - ファイルの名前。
 * @returns {boolean} .sb3 なら true。
 */
const isSb3FileName = (name) => typeof name === 'string' && /\.sb3$/i.test(name);

/**
 * 選ぶ画面をキャンセルしたか。
 * @param {Error} error - エラー。
 * @returns {boolean} キャンセルなら true。
 */
const isAbortError = (error) => Boolean(error) && error.name === 'AbortError';

/**
 * 端末の設定などで、ファイルへの書きこみ・選ぶ画面が止められたか。
 * @param {Error} error - エラー。
 * @returns {boolean} 止められたなら true。
 */
const isBlockedError = (error) =>
    Boolean(error) && (error.name === 'SecurityError' || error.name === 'NotAllowedError');

/**
 * 人の操作の続きか（選ぶ画面は人の操作の続きでないと出せない）。分からないブラウザでは続きとみなす。
 * @param {object} [win] - window の代わり。
 * @returns {boolean} 続きなら true。
 */
const hasUserActivation = (win) => {
    const w = getWindow(win);
    const activation = w && w.navigator && w.navigator.userActivation;
    if (!activation || typeof activation.isActive !== 'boolean') return true;
    return activation.isActive;
};

// 選ぶ画面が開いているか。Chrome は開いているあいだの 2 つめを NotAllowedError で断るので、
// 書きこみを止めた端末（C4）と取りちがえないよう、2 つめは出さずに busy を返す
let pickerOpen = false;

/**
 * 選ぶ画面を 1 つずつ出す。show は同じ呼び出しの中で（人の操作の続きのうちに）呼ぶ。
 * @param {Function} show - 選ぶ画面を出す（Promise を返す）。
 * @returns {Promise<?{value: *}>} show の結果を value に入れたもの。ほかの画面が開いていれば null。
 */
const showOnePicker = (show) => {
    if (pickerOpen) return Promise.resolve(null);
    pickerOpen = true;
    let shown;
    try {
        shown = Promise.resolve(show());
    } catch (error) {
        shown = Promise.reject(error);
    }
    return shown
        .then((value) => ({ value }))
        .finally(() => {
            pickerOpen = false;
        });
};

/**
 * 開くファイルを選ぶ。
 * @param {object} [win] - window の代わり。
 * @returns {Promise<{status: string, handle: ?object, file: ?File, error: ?Error}>}
 *   status は picked（選んだ）・cancelled（キャンセル）・busy（ほかの選ぶ画面が開いている）・blocked（止められた）・failed（ほかの失敗）。
 */
const pickFileToOpen = async (win) => {
    const w = getWindow(win);
    try {
        const shown = await showOnePicker(() =>
            w.showOpenFilePicker({
                multiple: false,
                types: [
                    {
                        description: 'Scratch Project',
                        accept: { 'application/x.scratch.sb3': ['.sb', '.sb2', '.sb3'] },
                    },
                ],
            }),
        );
        if (!shown) return { status: 'busy', handle: null, file: null, error: null };
        const handles = shown.value;
        const handle = handles && handles[0];
        if (!handle) return { status: 'cancelled', handle: null, file: null, error: null };
        const file = await handle.getFile();
        return { status: 'picked', handle, file, error: null };
    } catch (error) {
        if (isAbortError(error)) return { status: 'cancelled', handle: null, file: null, error };
        if (isBlockedError(error)) return { status: 'blocked', handle: null, file: null, error };
        return { status: 'failed', handle: null, file: null, error };
    }
};

/**
 * 保存するファイルを選ぶ。
 * @param {string} suggestedName - 名前の候補（作品名.sb3）。
 * @param {object} [win] - window の代わり。
 * @returns {Promise<{status: string, handle: ?object, error: ?Error}>}
 *   status は picked・cancelled・busy（ほかの選ぶ画面が開いている）・blocked（止められた）・
 *   no-activation（人の操作の続きでない）・failed。
 */
const pickFileToSave = async (suggestedName, win) => {
    const w = getWindow(win);
    if (pickerOpen) return { status: 'busy', handle: null, error: null };
    if (!hasUserActivation(w)) return { status: 'no-activation', handle: null, error: null };
    try {
        const shown = await showOnePicker(() =>
            w.showSaveFilePicker({
                suggestedName,
                types: SB3_PICKER_TYPES,
            }),
        );
        if (!shown) return { status: 'busy', handle: null, error: null };
        const handle = shown.value;
        if (!handle) return { status: 'cancelled', handle: null, error: null };
        return { status: 'picked', handle, error: null };
    } catch (error) {
        if (isAbortError(error)) return { status: 'cancelled', handle: null, error };
        if (isBlockedError(error)) return { status: 'blocked', handle: null, error };
        return { status: 'failed', handle: null, error };
    }
};

/**
 * いまの書きこみの許可を、許可の画面を出さずに確かめる（ファイルを開いたとき・#3657）。
 * @param {object} handle - FileSystemFileHandle。
 * @returns {Promise<string>} granted・denied・prompt（まだ決まっていない・確かめられなかった）。
 */
const checkWritePermission = async (handle) => {
    if (!handle) return 'denied';
    if (typeof handle.queryPermission !== 'function') return 'prompt';
    try {
        const current = await handle.queryPermission({ mode: 'readwrite' });
        return current === 'granted' || current === 'denied' ? current : 'prompt';
    } catch (_e) {
        return 'prompt';
    }
};

/**
 * 書きこみの許可を聞く（人が「直ちに保存」・Ctrl+S を押したとき・#3657）。すでに決まっていれば聞かない。
 * @param {object} handle - FileSystemFileHandle。
 * @returns {Promise<string>} granted・denied・prompt（聞けなかった）。
 */
const requestWritePermission = async (handle) => {
    if (!handle) return 'denied';
    const options = { mode: 'readwrite' };
    try {
        if (typeof handle.queryPermission === 'function') {
            const current = await handle.queryPermission(options);
            if (current === 'granted' || current === 'denied') return current;
        }
        if (typeof handle.requestPermission !== 'function') return 'prompt';
        return await handle.requestPermission(options);
    } catch (_e) {
        // 人の操作の続きでなくなったなど、許可の画面を出せなかった
        return 'prompt';
    }
};

export {
    canUseFileSystemAccess,
    checkWritePermission,
    computerFileAlertMessage,
    hasUserActivation,
    isBlockedError,
    isSb3FileName,
    isWriteBlocked,
    markWriteBlocked,
    messages as computerFileMessages,
    pickFileToOpen,
    pickFileToSave,
    requestWritePermission,
    WRITE_BLOCKED_KEY,
};
