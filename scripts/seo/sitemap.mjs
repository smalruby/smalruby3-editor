// smalruby.app の sitemap.xml と robots.txt を、検索に載せるページの一覧（scripts/seo/pages.json）から作る。
//
//     node scripts/seo/sitemap.mjs           # packages/scratch-gui/pages/ に書く
//     node scripts/seo/sitemap.mjs --check   # ディスクのファイルが一覧とずれていたら落ちる
//
// packages/scratch-gui/pages/ はビルドで smalruby.app の直下へコピーされる（/sitemap.xml・/robots.txt）。
// 決まりの正は docs/seo/README.md。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * sitemap.xml を作る。lastmod は書かない（正しく保てない値は Google が無視するため）。
 * @param {object} config - pages.json の中身。
 * @returns {string} XML。
 */
export const renderSitemap = (config) =>
    [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...config.pages.map((p) => `  <url><loc>${xmlEsc(`${config.origin}${p.path}`)}</loc></url>`),
        '</urlset>',
        '',
    ].join('\n');

/**
 * robots.txt を作る。
 * @param {object} config - pages.json の中身。
 * @returns {string} テキスト。
 */
export const renderRobots = (config) =>
    [
        '# Built by scripts/seo/sitemap.mjs from scripts/seo/pages.json. Do not edit by hand.',
        'User-agent: *',
        ...config.disallow.map((d) => `Disallow: ${d.path}`),
        '',
        `Sitemap: ${config.origin}/sitemap.xml`,
        '',
    ].join('\n');

const main = (argv) => {
    const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const config = JSON.parse(fs.readFileSync(path.join(repo, 'scripts/seo/pages.json'), 'utf8'));
    const out = path.join(repo, 'packages/scratch-gui/pages');
    const files = { 'sitemap.xml': renderSitemap(config), 'robots.txt': renderRobots(config) };
    const check = argv.includes('--check');
    let stale = false;
    Object.entries(files).forEach(([name, content]) => {
        const file = path.join(out, name);
        if (check) {
            const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
            if (now !== content) {
                console.error(`${path.relative(repo, file)} is out of date. Run node scripts/seo/sitemap.mjs`);
                stale = true;
            }
        } else {
            fs.writeFileSync(file, content);
            console.log(`wrote ${path.relative(repo, file)}`);
        }
    });
    if (stale) process.exit(1);
};

if (process.argv[1] && path.basename(process.argv[1]) === 'sitemap.mjs') main(process.argv.slice(2));
