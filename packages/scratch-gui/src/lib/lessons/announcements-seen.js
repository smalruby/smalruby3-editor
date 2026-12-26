// レッスン表の「お知らせ」のカードのうち、一度押したものの記録（#5150）。押したカードには「新しい」の印を出さない。
// 端末（localStorage）に覚える。覚えられない端末では、レッスン表を開いているあいだだけ画面の側が覚える。
//
// 保存の形: ["<お知らせの id>", ...]

export const ANNOUNCEMENTS_SEEN_STORAGE_KEY = 'smalruby:lessonAnnouncementsSeen';

const defaultStorage = () => {
    try {
        return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch (e) {
        // localStorage の参照自体が例外になるブラウザ設定がある
        return null;
    }
};

/**
 * 一度押したお知らせの id。読めないときは空（「新しい」を出す側に倒す）。
 * @param {?Storage} [storage] - 読む先（既定は window.localStorage）。
 * @returns {Array<string>} お知らせの id。
 */
export const loadSeenAnnouncements = (storage = defaultStorage()) => {
    if (!storage) return [];
    try {
        const parsed = JSON.parse(storage.getItem(ANNOUNCEMENTS_SEEN_STORAGE_KEY));
        return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch (e) {
        return [];
    }
};

/**
 * お知らせを押したと記録する。書けないとき（容量・プライベートモード）も落とさない。
 * @param {string} id - お知らせの id。
 * @param {?Storage} [storage] - 書く先（既定は window.localStorage）。
 * @returns {boolean} 記録できていれば true。
 */
export const markAnnouncementSeen = (id, storage = defaultStorage()) => {
    if (!storage) return false;
    try {
        const seen = loadSeenAnnouncements(storage);
        if (!seen.includes(id)) storage.setItem(ANNOUNCEMENTS_SEEN_STORAGE_KEY, JSON.stringify([...seen, id]));
        return true;
    } catch (e) {
        return false;
    }
};
