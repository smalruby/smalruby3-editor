// この端末で 1 回だけ送る計測（lesson-analytics.js）の、もう送ったものの控え。
// 持つのはイベントの名前とコース・チャレンジの id だけ。書いた答えも、合ったかも持たない。

export const SENT_ONCE_STORAGE_KEY = 'smalruby:lessonSentOnce';

// localStorage に書けなかったもの（容量・プライベートモード）。ページを開いているあいだは覚えておく
const unsaved = new Set();

const defaultStorage = () => {
    try {
        return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch (_e) {
        // localStorage の参照自体が例外になるブラウザ設定がある
        return null;
    }
};

const load = (storage) => {
    try {
        const keys = JSON.parse(storage.getItem(SENT_ONCE_STORAGE_KEY));
        return Array.isArray(keys) ? keys : [];
    } catch (_e) {
        return [];
    }
};

/**
 * はじめてのときだけ true を返し、そのことを端末に覚える。
 * @param {string} key - 1 回だけにしたいもの。
 * @param {?Storage} [storage] - 覚える先（既定は window.localStorage）。
 * @returns {boolean} はじめてなら true。
 */
export const claimOnce = (key, storage = defaultStorage()) => {
    const keys = storage ? load(storage) : [];
    if (keys.includes(key) || unsaved.has(key)) return false;
    try {
        storage.setItem(SENT_ONCE_STORAGE_KEY, JSON.stringify([...keys, key]));
    } catch (_e) {
        // 書けなくても（storage が無いときも）、レッスンは止めない
        unsaved.add(key);
    }
    return true;
};
