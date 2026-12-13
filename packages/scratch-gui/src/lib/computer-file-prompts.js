// パソコンのファイルの保存の知らせと上書きの問いを、画面の部品に渡す（#3665）。
//   - 知らせは画面の上の注意のアラート（lib/alerts/index.jsx）、上書きの問いは共有の Modal の確認のダイアログ
//     （containers/computer-file-prompts.jsx）で出す。ブラウザの alert・confirm は使わない（デザインシステムと合わないため）。
//   - 保存の流れ（lib/save-project-to-computer.js）は redux も画面も持たないので、画面に置いた受け手
//     （containers/computer-file-prompts.jsx）がここに名乗り出て、知らせと問いを受ける。
//   - 受け手がいない（作品の画面の外）ときは、知らせは出さず、上書きもしない（安全な方に倒す）。
import log from './log';

// 知らせの種類 → アラートの id（lib/alerts/index.jsx の「computer file alerts」）
const COMPUTER_FILE_ALERT_IDS = Object.freeze({
    conflict: 'computerFileAutoSaveConflict',
    missing: 'computerFileAutoSaveMissing',
    error: 'computerFileAutoSaveFailed',
    writeBlocked: 'computerFileWriteBlocked',
    saveFailed: 'computerFileSaveFailed',
});

let host = null;

/**
 * 画面の受け手を名乗り出る。
 * @param {object} next - 受け手。
 * @param {Function} next.notify - (kind) で知らせを出す。
 * @param {Function} next.ask - (kind) で問いを出し、答え（boolean）の Promise を返す。
 * @returns {Function} 名乗りをやめる関数。
 */
const setComputerFilePromptHost = (next) => {
    host = next;
    return () => {
        if (host === next) host = null;
    };
};

/**
 * 知らせを出す。
 * @param {string} kind - COMPUTER_FILE_ALERT_IDS のキー。
 */
const notifyComputerFile = (kind) => {
    if (host) {
        host.notify(kind);
        return;
    }
    log.warn(`[computer-file] no place to show the notice: ${kind}`);
};

/**
 * はい・いいえを聞く。
 * @param {string} kind - 問いの種類（overwriteConflict）。
 * @returns {Promise<boolean>} はい（上書きする）なら true。
 */
const askComputerFile = (kind) => {
    if (host) return Promise.resolve(host.ask(kind));
    log.warn(`[computer-file] no place to ask: ${kind}`);
    return Promise.resolve(false);
};

export { askComputerFile, COMPUTER_FILE_ALERT_IDS, notifyComputerFile, setComputerFilePromptHost };
