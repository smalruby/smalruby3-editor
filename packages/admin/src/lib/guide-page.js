/**
 * お知らせの行き先にする使い方のページが、本当にあるかを確かめる（EPIC #5903 A11・D13）。
 *
 * 管理の画面と使い方のページは、本番では同じ smalruby.app にあるので、同じオリジンのパスで読む。
 * 手元の dev server は /guide を本番へ取り次ぐ（webpack.config.js）。取り次げなければ unknown になる。
 */
const TIMEOUT_MS = 10000;

/**
 * @param {string} path - `/guide/<ページ>/`
 * @returns {Promise<string>} 'ok'（ある）・'missing'（無い）・'unknown'（確かめられない）
 */
const checkGuidePage = async path => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const {status} = await fetch(path, {cache: 'no-store', signal: controller.signal});
        if (status === 200) return 'ok';
        return status === 404 ? 'missing' : 'unknown';
    } catch {
        return 'unknown';
    } finally {
        clearTimeout(timer);
    }
};

export {checkGuidePage};
