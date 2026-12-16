// Ctrl+S（Mac は ⌘S）で作品を保存する決まり（#3388・#3511・E1〜E4）。
//   - どの環境でも、ブラウザの「ページを保存」を出さない（E1）。
//   - パソコンのファイルにつながっていれば上書き、Google ドライブにつながっていれば Google ドライブの直ちに保存、
//     どちらでもなければ「コンピューターに保存する」と同じ（E4）。
//   - 決まりの正は docs/computer-file/README.md の「決まったこと」。

const SAVE_TO_COMPUTER = 'computer';
const SAVE_TO_GOOGLE_DRIVE = 'googleDrive';
const SAVE_TO_SERVER = 'server';

/**
 * キーの操作が「作品の保存」か。
 * @param {KeyboardEvent} event - キーの操作。
 * @param {boolean} isMac - Mac か（⌘ を使う・E3）。
 * @returns {boolean} 保存なら true。
 */
const isSaveShortcut = (event, isMac) => {
    if (!event) return false;
    const modifier = isMac ? event.metaKey : event.ctrlKey;
    if (!modifier || event.altKey) return false;
    // 日本語の入力や Caps Lock でも、押したキーの位置（KeyS）で見る
    if (event.code === 'KeyS') return true;
    return typeof event.key === 'string' && event.key.toLowerCase() === 's';
};

/**
 * Ctrl+S でどこへ保存するか。
 * @param {object} state - いまの状態。
 * @param {boolean} state.hasComputerFile - パソコンのファイルにつながっているか。
 * @param {boolean} state.isGoogleDriveFile - Google ドライブのファイルにつながっているか。
 * @param {boolean} state.canSave - upstream のサーバーに保存できるか。
 * @returns {string} computer・googleDrive・server のどれか。
 */
const decideSaveShortcut = ({ hasComputerFile, isGoogleDriveFile, canSave }) => {
    if (hasComputerFile) return SAVE_TO_COMPUTER;
    if (isGoogleDriveFile) return SAVE_TO_GOOGLE_DRIVE;
    if (canSave) return SAVE_TO_SERVER;
    return SAVE_TO_COMPUTER;
};

export { decideSaveShortcut, isSaveShortcut, SAVE_TO_COMPUTER, SAVE_TO_GOOGLE_DRIVE, SAVE_TO_SERVER };
