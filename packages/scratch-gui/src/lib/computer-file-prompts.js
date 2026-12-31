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

// 保存の問題（自動保存を止めた・書けなかった）の知らせ。問題が外れたら（書けた・つなぎなおした・作品が差しかわった）閉じる。
// 書きこみを止めた端末の知らせ（writeBlocked）は問題と関係しないので残す
const COMPUTER_FILE_PROBLEM_ALERT_IDS = Object.freeze([
    COMPUTER_FILE_ALERT_IDS.conflict,
    COMPUTER_FILE_ALERT_IDS.missing,
    COMPUTER_FILE_ALERT_IDS.error,
    COMPUTER_FILE_ALERT_IDS.saveFailed,
]);

let host = null;

/**
 * 画面の受け手を名乗り出る。
 * @param {object} next - 受け手。
 * @param {Function} next.notify - (kind, options) で知らせを出す。
 * @param {Function} next.ask - (kind) で問いを出し、答え（boolean）の Promise を返す。
 * @param {Function} [next.dismiss] - (kind) で出ている知らせを閉じる。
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
 * @param {object} [options] - 出し方。
 * @param {boolean} [options.keepAfterReplace] - 作品が差しかわっても閉じない（前の作品のことを知らせる・#5854）。
 */
const notifyComputerFile = (kind, options) => {
    if (host) {
        host.notify(kind, options);
        return;
    }
    log.warn(`[computer-file] no place to show the notice: ${kind}`);
};

/**
 * 出ている知らせを閉じる。上書きの問い・保存先を選ぶ画面へ進むときに、同じことを言う知らせを閉じる（#3673）。
 * 知らせは画面の上に残り、確認のダイアログの見出しに重なるため。
 * @param {string} kind - COMPUTER_FILE_ALERT_IDS のキー。
 */
const dismissComputerFile = (kind) => {
    if (host && typeof host.dismiss === 'function') host.dismiss(kind);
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

export {
    askComputerFile,
    COMPUTER_FILE_ALERT_IDS,
    COMPUTER_FILE_PROBLEM_ALERT_IDS,
    dismissComputerFile,
    notifyComputerFile,
    setComputerFilePromptHost,
};
