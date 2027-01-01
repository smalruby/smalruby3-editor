// 作品がほかの作品に差しかわる前に、つながったファイルへ保存する（#5854）。
//   - レッスンで次のチャレンジへ移るとき（containers/lesson-mode.jsx）に使う。確認の画面は出さない。
//   - 保存する側（Google ドライブ: containers/google-drive-saver-hoc.jsx・パソコンのファイル:
//     containers/computer-file-auto-save.jsx）が、VM ごとに名乗り出る。
//   - 待つのは、作品の中身を取り終えるまで。送る・書くのは裏で続き、失敗は保存する側が知らせる。
import { showAlertWithTimeout } from '../reducers/alerts';
import log from './log';

// Ruby をブロックへ変えるのが終わらないときに、移るのを待たせる上限
const MAX_WAIT_MS = 5 * 1000;

const saversByVm = new WeakMap();

/**
 * 保存する側が名乗り出る。
 * @param {object} vm - VM。
 * @param {function(): ?Promise} saver - 保存するものが無ければ null、あれば中身を取り終えたら終わる Promise を返す。
 * @returns {function(): void} 名乗りをやめる関数。
 */
const registerSaveBeforeReplace = (vm, saver) => {
    if (!vm) return () => {};
    if (!saversByVm.has(vm)) saversByVm.set(vm, new Set());
    const savers = saversByVm.get(vm);
    savers.add(saver);
    return () => savers.delete(saver);
};

/**
 * いまの作品に保存していない変更があれば、つながったファイルへ保存する。
 * @param {object} vm - VM。
 * @returns {?Promise<void>} 保存するものが無ければ null（呼ぶ側はすぐ進む）。あれば、中身を取り終えた（もう差しかえて
 *   よい）か、待つ上限になったら終わる Promise。失敗しても reject しない。
 */
const saveBeforeReplace = (vm) => {
    const savers = (vm && saversByVm.get(vm)) || [];
    const captures = [...savers].map((saver) => saver()).filter(Boolean);
    if (captures.length === 0) return null;
    let timer;
    const limit = new Promise((resolve) => {
        timer = setTimeout(resolve, MAX_WAIT_MS);
    });
    return Promise.race([Promise.allSettled(captures), limit]).then(() => clearTimeout(timer));
};

/**
 * 差しかわる前の保存のために、書きかけの Ruby・日本語を、画面を出さずにブロックへ変える。
 * 読めない行があるときは、変えられなかったことだけを知らせる（もう直しに戻れないので、いまのブロックは保存する）。
 * @param {object} options - 変え方。
 * @param {Function} options.targetCodeToBlocks - ruby-to-blocks-converter-hoc.jsx の変換。
 * @param {object} options.intl - intl。
 * @param {function(): boolean} options.isCurrent - まだ同じ作品か。
 * @param {function(string): void} options.onShowAlert - アラートを出す。
 * @param {boolean} options.japanese - 日本語タブで書いているか。
 * @returns {Promise<boolean>} いまの作品の中身を取ってよければ true。もう差しかわっていたら false。
 */
const convertBeforeReplace = async ({ targetCodeToBlocks, intl, isCurrent, onShowAlert, japanese }) => {
    try {
        const converter = await targetCodeToBlocks(intl, { silent: true });
        if (!isCurrent()) {
            if (converter.release) converter.release();
            return false;
        }
        if (converter.result) await converter.apply();
        else onShowAlert(japanese ? 'convertJapaneseError' : 'convertRubyToBlocksError');
    } catch (error) {
        log.warn('[save-before-replace] Ruby to blocks failed:', error);
        if (isCurrent()) onShowAlert('convertRubyToBlocksError');
    }
    return isCurrent();
};

/**
 * いまの作品の中身を取る。中身は、この関数を呼んだときに決まる（作るのは裏で続く）。
 * 作るのに失敗したら（すぐに投げたときも）reject する Promise を返すので、送る・書く側が失敗を知らせる。
 * @param {function(): Promise} saveProjectSb3 - VM の saveProjectSb3。
 * @returns {Promise} 中身。
 */
const captureContent = (saveProjectSb3) => {
    const content = new Promise((resolve) => resolve(saveProjectSb3()));
    // 受けるのは、許可などを確かめたあと。それまでに失敗しても「だれも受けていない」エラーにしない
    content.catch(() => {});
    return content;
};

/**
 * convertBeforeReplace の onShowAlert に渡すもの。
 * @param {Function} dispatch - redux の dispatch。
 * @returns {function(string): void} アラートを出す関数。
 */
const showConvertAlert = (dispatch) => (alertId) => showAlertWithTimeout(dispatch, alertId);

export { captureContent, convertBeforeReplace, registerSaveBeforeReplace, saveBeforeReplace, showConvertAlert };
