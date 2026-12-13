// 作品をパソコンに保存する流れ（「コンピューターに保存する」と Ctrl+S・#3388・#3511）。
//   - 使える環境では保存先と名前を選ぶ画面（showSaveFilePicker）を出し、保存したファイルにつなぐ（A12・F4）。
//   - 使えない環境（Safari・Firefox・iPad・iframe など・C5・C6）は、いまのダウンロード。
//   - 書きこみを止めた端末（C4）は、その場でダウンロードに切りかえ、理由を 1 回だけ知らせる。以後はダウンロード。
//   - 選ぶ画面をキャンセルしたら何も変えない（C8）。
//   - Ctrl+S（overwrite）は、パソコンのファイルにつながっていれば上書きする（E4: つながっていなければ上と同じ）。
//     許可が無ければ書く前に聞く（#3657）。上書きを断られたら（許可を断った・書きこみを止めた端末）・
//     ファイルが見つからなければ、上と同じ流れにする。
//     ほかのタブ・アプリがファイルを変えていたら、上書きするかを聞く（#3512・B5）。
//   Ruby をブロックへ変える下ごしらえは呼ぶ側（SB3Downloader）が済ませる。決まりの正は docs/computer-file/README.md。
import {
    canUseFileSystemAccess,
    computerFileMessages,
    isBlockedError,
    markWriteBlocked,
    pickFileToSave,
} from './computer-file';
import { getSaveTargetController } from './save-target';

/**
 * 保存の結果。
 * @typedef {object} ComputerSaveResult
 * @property {string} via - overwrite（つながったファイルに上書き）・file（選んだファイル）・download・none（何もしなかった）。
 * @property {boolean} saved - 保存できたか（ダウンロードを始めたときも true）。
 * @property {string} [reason] - 保存しなかった理由（cancelled・stale・error など）。
 */

/**
 * 作品をパソコンに保存する。
 * @param {object} options - 保存のしかた。
 * @param {object} options.vm - VM。
 * @param {object} options.intl - 知らせの文を作る intl。
 * @param {string} options.projectFilename - 名前の候補（作品名.sb3）。
 * @param {Function} options.getContent - 書く中身（Blob）を返す。Promise でもよい。
 * @param {Function} options.download - (filename, content) でダウンロードする。
 * @param {boolean} [options.overwrite] - つながったファイルがあれば上書きする（Ctrl+S）。
 * @param {Function} [options.notify] - 知らせを出す（既定は window.alert）。
 * @param {Function} [options.ask] - はい・いいえを聞く（既定は window.confirm）。
 * @param {object} [options.win] - window の代わり（テスト用）。
 * @returns {Promise<ComputerSaveResult>} 結果。
 */
const saveProjectToComputer = async ({
    vm,
    intl,
    projectFilename,
    getContent,
    download,
    overwrite,
    notify,
    ask,
    win,
}) => {
    const tell =
        notify ||
        ((message) => {
            // eslint-disable-next-line no-alert
            if (typeof window !== 'undefined') window.alert(message);
        });
    const confirmNow =
        ask ||
        ((message) =>
            // eslint-disable-next-line no-alert
            typeof window !== 'undefined' && window.confirm(message));
    const controller = getSaveTargetController(vm);

    const downloadNow = async () => {
        const content = await getContent();
        download(projectFilename, content);
        return { via: 'download', saved: true };
    };

    if (overwrite && controller && controller.hasComputerFile()) {
        let result = await controller.save({ getContent });
        // ほかのタブ・アプリがファイルを変えた: 上書きするかを聞く（B5）
        if (result.reason === 'conflict') {
            if (!confirmNow(intl.formatMessage(computerFileMessages.overwriteConflict))) {
                return { via: 'overwrite', saved: false, reason: 'conflict' };
            }
            result = await controller.save({ getContent, force: true });
        }
        if (result.written) return { via: 'overwrite', saved: true, reason: result.reason };
        // ファイルが見つからない（消した・名前を変えた・B6）: 下の「コンピューターに保存する」と同じにする
        // 上書きを断られた（許可を断った・C2・端末の設定で書きこみを止めた）: 「コンピューターに保存する」と同じにする。
        // 端末の設定なら、下の選ぶ画面か書きこみで止められ、ダウンロードに切りかえて 1 回だけ知らせる（C4）
        const goesToPicker =
            result.reason === 'missing' ||
            result.reason === 'permission' ||
            (result.reason === 'error' && isBlockedError(result.error));
        if (!goesToPicker) {
            if (result.reason === 'error') tell(intl.formatMessage(computerFileMessages.saveFailed));
            return { via: 'overwrite', saved: false, reason: result.reason };
        }
    }

    if (!canUseFileSystemAccess(win)) return downloadNow();

    const picked = await pickFileToSave(projectFilename, win);
    // キャンセルした・ほかの選ぶ画面が開いている（続けて押した）: 何も変えない
    if (picked.status === 'cancelled' || picked.status === 'busy') {
        return { via: 'none', saved: false, reason: picked.status };
    }
    if (picked.status === 'blocked') {
        markWriteBlocked(win);
        tell(intl.formatMessage(computerFileMessages.writeBlocked));
        return downloadNow();
    }
    // 人の操作の続きでなくなった・ほかの失敗: 今回だけダウンロードにする（以後も画面を試す）
    if (picked.status !== 'picked') return downloadNow();

    if (!controller) {
        // 保存先のコントローラーが無い（作品の画面の外）: つながずに書くだけ
        const writable = await picked.handle.createWritable();
        await writable.write(await getContent());
        await writable.close();
        return { via: 'file', saved: true };
    }

    const generation = controller.generation;
    const previous = controller.snapshot();
    controller.connectSavedComputerFile(picked.handle, picked.handle.name);
    const result = await controller.save({ getContent, generation });
    if (result.written) return { via: 'file', saved: true, reason: result.reason };
    if (result.reason === 'stale') return { via: 'file', saved: false, reason: 'stale' };

    // 書けなかった: 前の保存先に戻す（作品が差しかわっていなければ）。作品は「変更あり」のまま
    if (controller.generation === generation) {
        controller.disconnect();
        controller.restore(previous);
    }
    if (result.reason === 'error' && isBlockedError(result.error)) {
        markWriteBlocked(win);
        tell(intl.formatMessage(computerFileMessages.writeBlocked));
        return downloadNow();
    }
    tell(intl.formatMessage(computerFileMessages.saveFailed));
    return { via: 'file', saved: false, reason: result.reason };
};

export { saveProjectToComputer };
