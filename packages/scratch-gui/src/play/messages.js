// このページの言葉は日本語と英語だけ。ブラウザが日本語なら日本語、ほかは英語。
const LOCALES = ['ja', 'en'];

/**
 * @param {string} search - `location.search`。`?locale=` があれば、ブラウザの言語より先に見る。
 * @param {string} browserLanguage - `navigator.language`。
 * @returns {string} `ja` か `en`。
 */
const playLocale = (search, browserLanguage) => {
    const asked = new URLSearchParams(search).get('locale');
    const language = (asked || browserLanguage || '').toLowerCase().split('-')[0];
    return LOCALES.includes(language) ? language : 'en';
};

const loaders = {
    ja: () =>
        Promise.all([
            // 変数の表示の名前（「x 座標」など）。ビルドでは日本語だけに縮める（scripts/play-l10n-loader.cjs）
            import(/* webpackChunkName: "play-ja" */ 'scratch-l10n/locales/editor-msgs'),
            import(/* webpackChunkName: "play-ja" */ '../locales/ja.js'),
        ]).then(([upstream, smalruby]) => ({ ...upstream.default.ja, ...smalruby.default })),
    en: () => import(/* webpackChunkName: "play-en" */ '../locales/en.js').then((messages) => messages.default),
};

/**
 * @param {string} locale - `ja` か `en`。
 * @returns {Promise<object>} 訳。
 */
const loadPlayMessages = (locale) => loaders[locale]();

export { loadPlayMessages, playLocale };
