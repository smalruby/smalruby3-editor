// 「コンピューターから読み込む」を File System Access API で開く（#3388・#3511）。
//   - 使える環境では showOpenFilePicker でファイルを選ぶ。.sb3 なら、いまの書きこみの許可を画面を出さずに確かめるだけにする
//     （開いた直後に許可の画面を出すと戸惑うため・#3657）。許可は「直ちに保存」を押したときに聞く（save-target.js）。
//     .sb・.sb2 はつながない（sb3 を上書きして形式を壊さない・A9）。
//   - キャンセルしたら何もしない（A5）。ほかの選ぶ画面が開いているときも何もしない。止められた・失敗したら、いまの <input> の形に戻る（C4・C5）。
//   - 止められた・失敗したあとに <input> を click しても、人の操作の続き（選ぶ画面が使い切ることがある）が無ければ
//     ブラウザは画面を出さない。そのときは押しなおしてもらう知らせを出し、次に押したときは <input> の形で開く（#3548）。
//   - 開いたあと（置きかえの確かめ・読み込み・つなぐ）は SBFileUploaderHOC が行う。
import {
    canUseFileSystemAccess,
    checkWritePermission,
    hasUserActivation,
    isSb3FileName,
    markWriteBlocked,
    pickFileToOpen,
} from './computer-file';
import log from './log';

// 選ぶ画面が失敗したあと、次に押したときは <input> の形で開く（1 回だけ。止められたときは markWriteBlocked が覚える）
let useInputNext = false;
// 押しなおしてもらう知らせを出した。次に押したときに閉じる（押しなおしたあとまで残さない）
let retryShown = false;

/**
 * ファイルを選ぶ画面で作品を開く。
 * @param {object} options - 開きかた。
 * @param {Function} options.onPicked - (file, handle, writePermission) で開いたファイルを渡す。.sb3 でなければ handle は null。
 *   writePermission は聞かずに確かめた許可（granted・denied・prompt）。
 * @param {Function} options.onFallback - いまの <input> の形で選びなおす。
 * @param {Function} [options.onRetry] - 人の操作の続きが無く <input> の画面を出せないときに、押しなおしてもらう知らせを出す。
 * @param {Function} [options.onCloseRetry] - 押しなおしたときに、onRetry で出した知らせを閉じる。
 * @param {object} [options.win] - window の代わり（テスト用）。
 * @returns {boolean} 選ぶ画面で開くなら true（呼ぶ側はほかに何もしない）。使えない環境なら false。
 */
const openComputerFile = ({ onPicked, onFallback, onRetry, onCloseRetry, win }) => {
    if (retryShown) {
        retryShown = false;
        if (onCloseRetry) onCloseRetry();
    }
    if (useInputNext) {
        useInputNext = false;
        return false;
    }
    if (!canUseFileSystemAccess(win)) return false;
    (async () => {
        const picked = await pickFileToOpen(win);
        // キャンセルした・ほかの選ぶ画面が開いている: 何もしない
        if (picked.status === 'cancelled' || picked.status === 'busy') return;
        if (picked.status !== 'picked') {
            // 端末の設定で止められた: このブラウザでは以後いまの形にする
            if (picked.status === 'blocked') markWriteBlocked(win);
            // 人の操作の続きが残っていれば、そのまま <input> を開ける
            if (!onRetry || hasUserActivation(win)) {
                onFallback();
                return;
            }
            // 続きが無いと <input> の画面は出ないので、押しなおしてもらう（次は <input> の形で開く）
            if (picked.status !== 'blocked') useInputNext = true;
            retryShown = true;
            onRetry();
            return;
        }
        const handle = isSb3FileName(picked.file.name) ? picked.handle : null;
        const writePermission = handle ? await checkWritePermission(handle) : null;
        onPicked(picked.file, handle, writePermission);
    })().catch((error) => log.warn(error));
    return true;
};

export { openComputerFile };
