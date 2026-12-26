// 検索に載せるページ（smalruby.app の静的なページ）の決まりごとを確かめる。
// 一覧の正は scripts/seo/pages.json、決まりの正は docs/seo/README.md。
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const REPO = path.resolve(__dirname, '../../../..');
const CONFIG = JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/seo/pages.json'), 'utf8'));
const { PLACEHOLDER: GTM_PLACEHOLDER } = require('../../../../school/src/gtm.cjs');
const read = (file) => fs.readFileSync(path.join(REPO, file), 'utf8');

// <meta name|property="key" content="..."> の content を取り出す
const metaContent = (html, key) => {
    // 正規表現で意味を持つ文字を全部逃がす（CodeQL: Incomplete string escaping）
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = html.match(new RegExp(`<meta (?:name|property)="${escaped}" content="([^"]*)"`));
    return m ? m[1] : null;
};
const canonicalOf = (html) => {
    const m = html.match(/<link rel="canonical" href="([^"]*)"/);
    return m ? m[1] : null;
};

// 公開する静的な HTML（ビルドで smalruby.app に出るもの）を URL の path と一緒に並べる
const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === 'src' ? [] : walk(p);
        return e.name.endsWith('.html') ? [p] : [];
    });
const toUrlPath = (file) => {
    const rel = path.relative(REPO, file).split(path.sep).join('/');
    const served = rel.replace(/^packages\/scratch-gui\/(pages|legal)\//, '');
    return `/${served.replace(/index\.html$/, '')}`;
};
const publishedHtml = () =>
    [
        ...walk(path.join(REPO, 'assignments')),
        ...walk(path.join(REPO, 'school')),
        ...walk(path.join(REPO, 'guide')),
        ...fs
            .readdirSync(path.join(REPO, 'packages/scratch-gui/pages'))
            .filter((n) => n.endsWith('.html'))
            .map((n) => path.join(REPO, 'packages/scratch-gui/pages', n)),
        ...fs
            .readdirSync(path.join(REPO, 'packages/scratch-gui/legal'))
            .filter((n) => n.endsWith('.html'))
            .map((n) => path.join(REPO, 'packages/scratch-gui/legal', n)),
    ].map(toUrlPath);

describe('pages for search (scripts/seo/pages.json)', () => {
    test('sitemap.xml and robots.txt on disk are built from the list', () => {
        // 一覧を直したら node scripts/seo/sitemap.mjs で作り直す
        expect(() =>
            execFileSync('node', [path.join(REPO, 'scripts/seo/sitemap.mjs'), '--check'], { stdio: 'pipe' }),
        ).not.toThrow();
    });

    test('the sitemap lists every page of the list with an absolute URL on smalruby.app', () => {
        const xml = read('packages/scratch-gui/pages/sitemap.xml');
        const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
        expect(locs).toEqual(CONFIG.pages.map((p) => `${CONFIG.origin}${p.path}`));
        expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    });

    test('robots.txt points to the sitemap and keeps the auth and admin pages out', () => {
        const robots = read('packages/scratch-gui/pages/robots.txt');
        expect(robots).toContain(`Sitemap: ${CONFIG.origin}/sitemap.xml`);
        expect(robots).toContain('User-agent: *');
        expect(robots).toContain('Disallow: /auth-redirect.html');
        expect(robots).toContain('Disallow: /admin/');
        // 検索に載せるページを止めていない
        const disallows = [...robots.matchAll(/^Disallow: (.+)$/gm)].map((m) => m[1]);
        CONFIG.pages.forEach((p) => {
            disallows.forEach((d) =>
                expect({ page: p.path, blocked: p.path.startsWith(d) }).toEqual({
                    page: p.path,
                    blocked: false,
                }),
            );
        });
    });

    test('every published static page is either listed or excluded with a reason', () => {
        const listed = new Set(CONFIG.pages.map((p) => p.path));
        const excluded = new Map(CONFIG.exclude.map((p) => [p.path, p.reason]));
        publishedHtml().forEach((urlPath) => {
            expect({ urlPath, decided: listed.has(urlPath) || excluded.has(urlPath) }).toEqual({
                urlPath,
                decided: true,
            });
        });
        CONFIG.exclude.forEach((p) => expect(p.reason).toEqual(expect.any(String)));
        CONFIG.pages.forEach((p) => expect(excluded.has(p.path)).toBe(false));
    });

    describe.each(CONFIG.pages.filter((p) => p.source.endsWith('.html')).map((p) => [p.path, p]))(
        'the page %s',
        (urlPath, p) => {
            const html = read(p.source);
            const url = `${CONFIG.origin}${urlPath}`;

            test('has a title, a description and the canonical URL of the list', () => {
                expect(html).toMatch(/<title>[^<]+<\/title>/);
                expect(metaContent(html, 'description')).toEqual(expect.stringMatching(/.{20,}/));
                expect(canonicalOf(html)).toBe(url);
            });

            test('has OGP and the Twitter card that point to the same URL', () => {
                expect(metaContent(html, 'og:title')).toEqual(expect.stringMatching(/.+/));
                expect(metaContent(html, 'og:description')).toEqual(expect.stringMatching(/.+/));
                expect(metaContent(html, 'og:url')).toBe(url);
                expect(metaContent(html, 'og:type')).toMatch(/^(website|article)$/);
                expect(metaContent(html, 'og:image')).toMatch(/^https:\/\/smalruby\.app\//);
                expect(metaContent(html, 'og:site_name')).toBe('スモウルビー');
                expect(metaContent(html, 'og:locale')).toBe('ja_JP');
                expect(metaContent(html, 'twitter:card')).toBe('summary');
            });

            test('holds the place of GTM, so that the visits from search are counted in GA4', () => {
                // ビルドのコピー（webpack.config.js）が、school/src/gtm.cjs で GTM のスニペットに置きかえる
                expect(html).toContain(GTM_PLACEHOLDER);
            });

            test('is not marked noindex', () => {
                expect(metaContent(html, 'robots') || '').not.toMatch(/noindex/);
            });
        },
    );

    test.each([
        ['ja', '/'],
        ['en', '/en/'],
    ])('the editor (%s, %s) is listed and has a description, the canonical URL and OGP', (lang, urlPath) => {
        // エディターの head は scripts/editor-head.cjs が作り、index.ejs のマーカー search and share meta に入る
        const { editorSearchHead } = require('../../scripts/editor-head.cjs');
        const html = editorSearchHead(lang);
        expect(CONFIG.pages.find((p) => p.path === urlPath)).toEqual({
            path: urlPath,
            source: 'packages/scratch-gui/src/playground/index.ejs',
        });
        expect(metaContent(html, 'description')).toEqual(expect.stringMatching(/.{20,}/));
        expect(canonicalOf(html)).toBe(`${CONFIG.origin}${urlPath}`);
        expect(metaContent(html, 'og:url')).toBe(`${CONFIG.origin}${urlPath}`);
        expect(metaContent(html, 'og:image')).toMatch(/^https:\/\/smalruby\.app\//);
        expect(read('packages/scratch-gui/src/playground/index.ejs')).toContain(
            '<%= htmlWebpackPlugin.options.editorSearchHead %>',
        );
    });

    test('the student entries of the units have a description too', () => {
        ['chat', 'kyou-kara-programmer', 'sensor-control', 'koshien'].forEach((unit) => {
            const html = read(`assignments/${unit}/index.html`);
            expect({ unit, description: metaContent(html, 'description') }).toEqual({
                unit,
                description: expect.stringMatching(/.{20,}/),
            });
        });
    });

    test('docs/seo/README.md has every listed page in its table', () => {
        const doc = read('docs/seo/README.md');
        CONFIG.pages.forEach((p) => {
            expect({ page: p.path, inDocs: doc.includes(`\`${p.path}\``) }).toEqual({ page: p.path, inDocs: true });
        });
    });
});
