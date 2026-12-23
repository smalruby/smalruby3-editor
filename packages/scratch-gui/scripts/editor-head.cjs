// エディターの日本語のページ（`/`）と英語のページ（`/en/`）の、検索とリンクの共有のための head を作る。
// webpack.config.js が HtmlWebpackPlugin の 2 つの出力に渡し、src/playground/index.ejs が
// マーカー `search and share meta` の中に出す。決まりの正は docs/seo/README.md の「エディターの日本語と英語のページ」。
// 画面の言語は、これまでどおりブラウザの言語か `?locale=` で決まる（`/en/` だけは英語が既定。src/lib/detect-locale.js）。
// ここで変えるのは、検索エンジンに見せる題名・説明・構造化データだけ。

const ORIGIN = 'https://smalruby.app';
const IMAGE = `${ORIGIN}/assets/hatti-greeting.png`;

// 英語の題名と説明の正は smalruby.jp/en/（英語の紹介のページ）。LP の文を変えたら、ここもそろえる。
const EDITOR_PAGES = {
    ja: {
        lang: 'ja',
        path: '/',
        filename: 'index.html',
        title: 'スモウルビー（Smalruby）｜学校の授業で使える無料のプログラミング',
        description:
            'スモウルビー（Smalruby）は、学校の授業で使える無料のプログラミングのエディタです。' +
            'ブロックから Ruby・共通テスト用プログラム表記まで。インストールもログインもいらず、ブラウザですぐ使えます。' +
            '島根県松江市の NPO 法人 Ruby プログラミング少年団が作っています。',
        siteName: 'スモウルビー',
        alternateName: 'Smalruby',
        ogLocale: 'ja_JP',
        ogLocaleAlternate: 'en_US',
        organization: {
            name: 'NPO 法人 Ruby プログラミング少年団',
            url: 'https://smalruby.jp/',
            sameAs: ['https://github.com/smalruby'],
        },
        // `/` はサイトの直下なので、相対の URL（static/ など）はそのままで届く
        baseHref: null,
    },
    en: {
        lang: 'en',
        path: '/en/',
        filename: 'en/index.html',
        title: 'Smalruby — Blocks and real Ruby, side by side',
        description:
            'Smalruby is a free, open-source block-based editor that turns blocks into Ruby code and ' +
            'Ruby code back into blocks, right in the browser. Used in junior high school classes in Japan.',
        siteName: 'Smalruby',
        alternateName: 'スモウルビー',
        ogLocale: 'en_US',
        ogLocaleAlternate: 'ja_JP',
        organization: {
            name: 'Ruby Programming Shounendan',
            // 英語の詳しい紹介は smalruby.jp/en/ にある（smalruby.app/en/ には紹介の文を書かない）
            url: 'https://smalruby.jp/en/',
            sameAs: ['https://smalruby.jp/', 'https://github.com/smalruby'],
        },
        // 中身は `/` と同じエディター。gui.js・static/・chunks/ などの相対の URL を、サイトの直下
        // （プレビューでは preview.smalruby.app/<slug>/）から読むために、一つ上のフォルダを base にする。
        baseHref: '../',
    },
};

// 両方のページに同じものを書く。日本語でも英語でもない人には英語を出す。
const HREFLANG = [
    ['ja', `${ORIGIN}/`],
    ['en', `${ORIGIN}/en/`],
    ['x-default', `${ORIGIN}/en/`],
];

const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pageOf = (lang) => {
    const page = EDITOR_PAGES[lang];
    if (!page) throw new Error(`unknown language of the editor page: ${lang}`);
    return page;
};

/**
 * 構造化データ（schema.org の JSON-LD）。検索の結果の名前の行（サイト名）と、作っている団体の手がかり。
 * @param {'ja'|'en'} lang - ページの言語。
 * @returns {object} JSON-LD の `@graph`。
 */
const editorJsonLd = (lang) => {
    const page = pageOf(lang);
    const url = `${ORIGIN}${page.path}`;
    const orgId = `${url}#organization`;
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebSite',
                '@id': `${url}#website`,
                name: page.siteName,
                alternateName: page.alternateName,
                url,
                inLanguage: page.lang,
                publisher: { '@id': orgId },
            },
            {
                '@type': 'WebApplication',
                '@id': `${url}#app`,
                name: page.siteName,
                alternateName: page.alternateName,
                url,
                description: page.description,
                applicationCategory: 'EducationalApplication',
                operatingSystem: 'Any',
                browserRequirements: 'Requires a modern web browser (Chrome, Edge, Safari or Firefox).',
                isAccessibleForFree: true,
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'JPY' },
                inLanguage: page.lang,
                image: IMAGE,
                publisher: { '@id': orgId },
            },
            {
                '@type': 'Organization',
                '@id': orgId,
                name: page.organization.name,
                url: page.organization.url,
                sameAs: page.organization.sameAs,
            },
        ],
    };
};

/**
 * head に入れる、説明・canonical・hreflang・OGP・Twitter のカード・JSON-LD の HTML。
 * @param {'ja'|'en'} lang - ページの言語。
 * @returns {string} 1 行に 1 つの tag。
 */
const editorSearchHead = (lang) => {
    const page = pageOf(lang);
    const url = `${ORIGIN}${page.path}`;
    const meta = [
        ['property', 'og:title', page.title],
        ['property', 'og:description', page.description],
        ['property', 'og:type', 'website'],
        ['property', 'og:url', url],
        ['property', 'og:image', IMAGE],
        ['property', 'og:site_name', page.siteName],
        ['property', 'og:locale', page.ogLocale],
        ['property', 'og:locale:alternate', page.ogLocaleAlternate],
        ['name', 'twitter:card', 'summary'],
    ];
    // `<` を逃がして、JSON の中の文字で script の tag が閉じないようにする
    const jsonLd = JSON.stringify(editorJsonLd(lang)).replace(/</g, '\\u003c');
    return [
        `<meta name="description" content="${esc(page.description)}">`,
        `<link rel="canonical" href="${url}">`,
        ...HREFLANG.map(([hreflang, href]) => `<link rel="alternate" hreflang="${hreflang}" href="${href}">`),
        ...meta.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${esc(value)}">`),
        `<script type="application/ld+json">${jsonLd}</script>`,
    ].join('\n    ');
};

module.exports = { EDITOR_PAGES, HREFLANG, editorJsonLd, editorSearchHead };
