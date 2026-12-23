// 先生と学習者向けの使い方のページ（リポジトリの guide/。smalruby.app/guide/ に公開する）の決まりごとを確かめる。
// ページは guide/src/build.mjs が docs/ の Markdown から作る。決まりの正は docs/docs-site/README.md。
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const REPO = path.resolve(__dirname, '../../../..');
const ROOT = path.join(REPO, 'guide');
const readPage = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
const GITHUB_DOCS = 'https://github.com/smalruby/smalruby3-editor/blob/develop/docs/';

const GUIDES = [
    {
        dir: 'blocks-and-ruby',
        title: 'ブロックと Ruby の対応',
        source: 'docs/ruby-editor/blocks-and-ruby.ja.md',
        h2: ['ブロックと Ruby を行き来する', 'よく使うブロックと Ruby', '関連するページ'],
    },
    {
        dir: 'artec-robo',
        title: 'アーテックロボの使い方',
        source: 'docs/extension-smalrubot-s1/guide.ja.md',
        h2: ['できること', '準備', 'ブロック', 'プログラムの例', '関連するページ'],
    },
];

describe('guide pages (guide/src/build.mjs)', () => {
    test('the pages on disk are built from docs/', () => {
        // docs/ の原本を直したら node guide/src/build.mjs で作り直す
        expect(() =>
            execFileSync('node', [path.join(ROOT, 'src/build.mjs'), '--check'], { stdio: 'pipe' }),
        ).not.toThrow();
    });

    describe.each(GUIDES.map((g) => [g.dir, g]))('the page /guide/%s/', (dir, g) => {
        const html = readPage(dir, 'index.html');

        test('uses the same look as the pages for schools and the standard assignments', () => {
            expect(html).toContain('<header class="head">');
            expect(html).toContain('background:#855CD6');
            expect(html).toContain('← スモウルビーに戻る');
            expect(html).toMatch(new RegExp(`<a href="\\.\\./">使い方</a> › <b>${g.title}</b>`));
            expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
        });

        test('has the title of the search rules and one h1', () => {
            expect(html).toContain(`<title>${g.title} | スモウルビー</title>`);
            expect([...html.matchAll(/<h1[ >]/g)]).toHaveLength(1);
            expect(html).toContain(`<h1>${g.title}</h1>`);
            expect(html).toContain(`<link rel="canonical" href="https://smalruby.app/guide/${dir}/">`);
        });

        test('has the sections of the page in docs/', () => {
            g.h2.forEach((h) => expect(html).toMatch(new RegExp(`<h2 id="[^"]+">${h}</h2>`)));
            expect(html).toContain(`${GITHUB_DOCS}${g.source.replace(/^docs\//, '')}`);
        });

        test('wraps the tables so that a wide one scrolls on a phone', () => {
            const tables = [...html.matchAll(/<table>/g)].length;
            expect(tables).toBeGreaterThan(0);
            expect([...html.matchAll(/<div class="scroll"><table>/g)]).toHaveLength(tables);
        });

        test('links to the other guide by its public URL, and to the rest of docs/ on GitHub', () => {
            const links = hrefs(html);
            // Markdown のファイルへの相対のリンクを残さない（公開のページでは開けない）
            links.forEach((h) =>
                expect({ h, relativeMd: /^(?!https?:)[^#]*\.md(#|$)/.test(h) }).toEqual({ h, relativeMd: false }),
            );
            const other = GUIDES.find((o) => o.dir !== dir);
            expect(links).toContain(`../${other.dir}/`);
            links
                .filter((h) => h.startsWith(GITHUB_DOCS))
                .forEach((h) => {
                    const file = h.slice(GITHUB_DOCS.length).replace(/#.*$/, '');
                    expect({ h, exists: fs.existsSync(path.join(REPO, 'docs', decodeURI(file))) }).toEqual({
                        h,
                        exists: true,
                    });
                });
        });

        test('opens the links out of smalruby.app in a new tab', () => {
            [...html.matchAll(/<a [^>]*href="(https?:[^"]*)"[^>]*>/g)]
                .filter((m) => !m[1].startsWith('https://smalruby.app/'))
                .forEach((m) => expect(m[0]).toContain('target="_blank" rel="noopener"'));
        });
    });

    describe('the list of the guides (/guide/)', () => {
        const html = readPage('index.html');

        test('links to every guide', () => {
            GUIDES.forEach((g) => {
                expect(hrefs(html)).toContain(`${g.dir}/`);
                expect(html).toContain(g.title);
            });
            expect(html).toContain('<title>使い方 | スモウルビー</title>');
            expect(html).toContain('<link rel="canonical" href="https://smalruby.app/guide/">');
        });
    });
});
