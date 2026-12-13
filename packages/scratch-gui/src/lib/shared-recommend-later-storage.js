/**
 * みんなの課題の「運営の推薦」の提案の帯で［あとで］を押した投稿（#3020）。
 * その投稿の詳細では、もう提案の帯を出さない（⋮ の「みんなの課題に公開する」は残る）。
 * 覚えるのはこの PC のブラウザだけで、投稿の id の並び（新しいものを後ろ）を持つ。
 */
const STORAGE_KEY = 'smalruby:classroom:sharedRecommendLater';

/** 覚える投稿の数の上限。古いものから忘れる。 */
const LIMIT = 100;

const readIds = () => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return [];
        const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
        return [];
    }
};

const writeIds = (ids) => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    } catch {
        // ignore quota errors and blocked storage
    }
};

/**
 * @param {?string} sharedId - the post.
 * @returns {boolean} whether［あとで］was pressed for the post on this browser.
 */
const isRecommendLater = (sharedId) => !!sharedId && readIds().includes(sharedId);

/**
 * @param {?string} sharedId - the post whose suggestion banner was put off.
 */
const rememberRecommendLater = (sharedId) => {
    if (!sharedId) return;
    const ids = readIds().filter((id) => id !== sharedId);
    ids.push(sharedId);
    writeIds(ids.slice(-LIMIT));
};

export {
    LIMIT as RECOMMEND_LATER_LIMIT,
    STORAGE_KEY as RECOMMEND_LATER_STORAGE_KEY,
    isRecommendLater,
    rememberRecommendLater,
};
