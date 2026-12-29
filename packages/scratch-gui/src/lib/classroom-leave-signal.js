/**
 * クラスから出たことを、同じブラウザのほかのタブに知らせる（EPIC #5514）。共用の PC で、ほかのタブに残った
 * 前の生徒の作品とコメントを、次の生徒に見せないため。このタブで席を空けたときに知らせる（「クラスから出る」・
 * 「出席番号がちがう」・別のクラスの URL・「すべての設定と記録をリセット」）。
 *
 * セッション（`smalruby:classroom`）が消えたことでは見分けない。期限切れ・入り直しでも消えるため。
 * 知らせのキーには時刻だけを書いてすぐ消す。storage イベントは、書いたタブには届かない。
 */
const LEFT_KEY = 'smalruby:classroom:left';

/** ほかのタブに、クラスから出たことを知らせる。 */
const announceClassLeft = () => {
    try {
        window.localStorage.setItem(LEFT_KEY, String(Date.now()));
        window.localStorage.removeItem(LEFT_KEY);
    } catch {
        // localStorage が使えなければ、タブどうしでセッションも共有していない
    }
};

/**
 * ほかのタブでクラスから出たら呼ぶ。
 * @param {Function} listener - 知らせを受けたとき
 * @returns {Function} やめる
 */
const listenClassLeft = (listener) => {
    const handleStorage = ({ key, newValue }) => {
        if (key === LEFT_KEY && newValue) listener();
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
};

export { announceClassLeft, listenClassLeft };
