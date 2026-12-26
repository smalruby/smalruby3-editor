// 画面全体にかかわることの確認（window.confirm の代わり・#3118）を、共通の確認のモーダルに渡す。
//   - 聞く側（コンテナ・画面を持たない処理）は askConfirm に文の定義を渡し、答え（boolean）の Promise を待つ。
//   - モーダルは画面に 1 つ置いた受け手（containers/confirm-dialog-host.jsx）が出す。受け手がここに名乗り出る。
//   - 受け手がいないときは「やめる」と同じ（安全な方に倒す）。
//   使い分けは docs/design-system/components/README.md の「警告と確認の使い分け」。
import log from './log';

let host = null;

/**
 * 画面の受け手を名乗り出る。
 * @param {Function} ask - 問いを受けて、答え（boolean）の Promise を返す。
 * @returns {Function} 名乗りをやめる関数。
 */
const setConfirmDialogHost = (ask) => {
    host = ask;
    return () => {
        if (host === ask) host = null;
    };
};

/**
 * 確認のモーダルで聞く。文は react-intl の定義（defineMessages の値）で渡す。
 * @param {object} question - 問い。
 * @param {object} question.title - 見出し。
 * @param {object} question.body - 何が起きるか。
 * @param {object} question.confirm - 決めるボタンの文字（何が起きるかの動詞）。
 * @param {object} [question.cancel] - やめるボタンの文字（省くと「やめる」）。
 * @returns {Promise<boolean>} 決めるボタンを押したら true。やめる・Esc・閉じるは false。
 */
const askConfirm = (question) => {
    if (host) return host(question);
    log.warn(`[confirm-dialog] no place to ask: ${question.title.id}`);
    return Promise.resolve(false);
};

export { askConfirm, setConfirmDialogHost };
