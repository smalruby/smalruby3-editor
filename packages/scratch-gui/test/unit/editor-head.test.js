// エディター（`/` と `/en/`）の検索とリンクの共有のための head を確かめる。
// 決まりの正は docs/seo/README.md の「エディターの日本語と英語のページ」。
import fs from 'fs';
import path from 'path';

const { EDITOR_PAGES, editorJsonLd, editorSearchHead } = require('../../scripts/editor-head.cjs');

const REPO = path.resolve(__dirname, '../../../..');
const ORIGIN = 'https://smalruby.app';

const metaContent = (html, key) => {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = html.match(new RegExp(`<meta (?:name|property)="${escaped}" content="([^"]*)"`));
    return m ? m[1] : null;
};
const hreflangs = (html) =>
    [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]);
const jsonLdOf = (html) => {
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    return m ? JSON.parse(m[1]) : null;
};

describe('the head of the editor (scripts/editor-head.cjs)', () => {
    test('the Japanese page is / and the English page is /en/', () => {
        expect(EDITOR_PAGES.ja.path).toBe('/');
        expect(EDITOR_PAGES.en.path).toBe('/en/');
        expect(EDITOR_PAGES.ja.filename).toBe('index.html');
        expect(EDITOR_PAGES.en.filename).toBe('en/index.html');
    });

    test('the Japanese title puts the Japanese name first and says it is for school classes', () => {
        expect(EDITOR_PAGES.ja.title).toMatch(/^スモウルビー（Smalruby）/);
        expect(EDITOR_PAGES.ja.title).toContain('授業');
    });

    test('the English title and description are the ones of smalruby.jp/en/', () => {
        expect(EDITOR_PAGES.en.title).toBe('Smalruby — Blocks and real Ruby, side by side');
        expect(EDITOR_PAGES.en.description).toBe(
            'Smalruby is a free, open-source block-based editor that turns blocks into Ruby code and ' +
                'Ruby code back into blocks, right in the browser. Used in junior high school classes in Japan.',
        );
    });

    test('the names of the trademark of the other product are not used', () => {
        ['ja', 'en'].forEach((lang) => {
            const html = editorSearchHead(lang);
            expect({ lang, scratch: /scratch/i.test(html + EDITOR_PAGES[lang].title) }).toEqual({
                lang,
                scratch: false,
            });
        });
    });

    test.each([
        ['ja', `${ORIGIN}/`, 'ja_JP', 'en_US'],
        ['en', `${ORIGIN}/en/`, 'en_US', 'ja_JP'],
    ])('the %s page has its description, canonical URL and OGP', (lang, url, ogLocale, alternate) => {
        const html = editorSearchHead(lang);
        const page = EDITOR_PAGES[lang];
        expect(metaContent(html, 'description')).toBe(page.description);
        expect(html).toContain(`<link rel="canonical" href="${url}">`);
        expect(metaContent(html, 'og:title')).toBe(page.title);
        expect(metaContent(html, 'og:description')).toBe(page.description);
        expect(metaContent(html, 'og:url')).toBe(url);
        expect(metaContent(html, 'og:type')).toBe('website');
        expect(metaContent(html, 'og:image')).toMatch(/^https:\/\/smalruby\.app\//);
        expect(metaContent(html, 'og:locale')).toBe(ogLocale);
        expect(metaContent(html, 'og:locale:alternate')).toBe(alternate);
        expect(metaContent(html, 'twitter:card')).toBe('summary');
    });

    test('the Japanese description says it is free, needs no install or login, and who makes it', () => {
        const d = EDITOR_PAGES.ja.description;
        ['授業', '無料', 'インストール', 'ログイン', 'NPO 法人 Ruby プログラミング少年団'].forEach((word) =>
            expect({ word, has: d.includes(word) }).toEqual({ word, has: true }),
        );
    });

    test('both pages have the same hreflang: ja is /, en and x-default are /en/', () => {
        const expected = [
            ['ja', `${ORIGIN}/`],
            ['en', `${ORIGIN}/en/`],
            ['x-default', `${ORIGIN}/en/`],
        ];
        expect(hreflangs(editorSearchHead('ja'))).toEqual(expected);
        expect(hreflangs(editorSearchHead('en'))).toEqual(expected);
    });

    test('the JSON-LD in the head is the one of editorJsonLd', () => {
        ['ja', 'en'].forEach((lang) => expect(jsonLdOf(editorSearchHead(lang))).toEqual(editorJsonLd(lang)));
    });

    test('the Japanese WebSite is named スモウルビー with Smalruby as the other name', () => {
        const site = editorJsonLd('ja')['@graph'].find((n) => n['@type'] === 'WebSite');
        expect(site).toMatchObject({
            name: 'スモウルビー',
            alternateName: 'Smalruby',
            url: `${ORIGIN}/`,
            inLanguage: 'ja',
        });
    });

    test('the English WebSite is named Smalruby', () => {
        const site = editorJsonLd('en')['@graph'].find((n) => n['@type'] === 'WebSite');
        expect(site).toMatchObject({ name: 'Smalruby', url: `${ORIGIN}/en/`, inLanguage: 'en' });
    });

    test.each([['ja'], ['en']])('the %s WebApplication is a free educational app by the NPO', (lang) => {
        const graph = editorJsonLd(lang)['@graph'];
        const app = graph.find((n) => n['@type'] === 'WebApplication');
        expect(app).toMatchObject({
            applicationCategory: 'EducationalApplication',
            isAccessibleForFree: true,
            inLanguage: lang,
            url: `${ORIGIN}${EDITOR_PAGES[lang].path}`,
            offers: { '@type': 'Offer', price: '0' },
        });
        const org = graph.find((n) => n['@type'] === 'Organization');
        expect(app.publisher).toEqual({ '@id': org['@id'] });
        expect(graph.find((n) => n['@type'] === 'WebSite').publisher).toEqual({ '@id': org['@id'] });
    });

    test('the Organization points to smalruby.jp, and the English one to smalruby.jp/en/ too', () => {
        const orgOf = (lang) => editorJsonLd(lang)['@graph'].find((n) => n['@type'] === 'Organization');
        expect(orgOf('ja')).toMatchObject({
            name: 'NPO 法人 Ruby プログラミング少年団',
            url: 'https://smalruby.jp/',
        });
        expect(orgOf('en').url).toBe('https://smalruby.jp/en/');
        expect(orgOf('en').sameAs).toContain('https://smalruby.jp/');
    });

    test('the JSON-LD cannot close its script tag', () => {
        ['ja', 'en'].forEach((lang) => {
            const html = editorSearchHead(lang);
            const body = html.slice(html.indexOf('application/ld+json'));
            expect(body.split('</script>').length).toBe(2);
        });
    });

    test('only the English page sets the base URL to the folder above', () => {
        expect(EDITOR_PAGES.ja.baseHref).toBeNull();
        expect(EDITOR_PAGES.en.baseHref).toBe('../');
    });
});

describe('the template of the editor (src/playground/index.ejs)', () => {
    const ejs = fs.readFileSync(path.join(REPO, 'packages/scratch-gui/src/playground/index.ejs'), 'utf8');
    const config = fs.readFileSync(path.join(REPO, 'packages/scratch-gui/webpack.config.js'), 'utf8');

    test('takes the language, the base URL and the search head from the page of the build', () => {
        expect(ejs).toMatch(/<html lang="<%= htmlWebpackPlugin\.options\.editorPage\.lang %>">/);
        expect(ejs).toContain('htmlWebpackPlugin.options.editorPage.baseHref');
        // HtmlWebpackPlugin の lodash のテンプレートでは `<%=` がそのまま出し、`<%-` は逃がす（逃がすと head が文字になる）
        expect(ejs).toContain('<%= htmlWebpackPlugin.options.editorSearchHead %>');
        expect(ejs).not.toContain('<%- htmlWebpackPlugin.options.editorSearchHead');
    });

    test('the <base> comes before the first relative URL of the head', () => {
        expect(ejs.indexOf('<base href=')).toBeGreaterThan(-1);
        expect(ejs.indexOf('<base href=')).toBeLessThan(ejs.indexOf('href="static/favicon.ico"'));
    });

    test('webpack builds both pages of the editor', () => {
        expect(config).toContain("editorHtmlPlugin('ja')");
        expect(config).toContain("editorHtmlPlugin('en')");
    });
});
