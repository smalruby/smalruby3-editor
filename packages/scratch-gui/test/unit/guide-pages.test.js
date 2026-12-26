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
    {
        dir: 'first-screen',
        title: '最初の画面の変わったところ',
        source: 'docs/design-system/first-screen.ja.md',
        h2: [
            '「クラス」が見えないとき',
            'カメラ・バックパック・パレットをたたむボタンを使うとき',
            '端末ごとに画面が違うとき',
            '関連するページ',
        ],
        // 「関連するページ」のほかの節には、いまの画面の絵を付ける
        images: true,
    },
];

// PNG の大きさ（IHDR の幅と高さ）
const pngSize = (file) => {
    const png = fs.readFileSync(file);
    return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
};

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

    describe.each(GUIDES.filter((g) => g.images).map((g) => [g.dir, g]))('the images of /guide/%s/', (dir, g) => {
        const html = readPage(dir, 'index.html');
        const images = [...html.matchAll(/<img ([^>]*)>/g)].map((m) =>
            Object.fromEntries([...m[1].matchAll(/([a-z]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])),
        );

        test('every section but the last one shows the screen', () => {
            const sections = html.split(/<h2 id=/).slice(1, g.h2.length);
            expect(sections.map((s) => s.includes('<img '))).toEqual(sections.map(() => true));
        });

        test('the images are published next to the page, with a text and their size', () => {
            expect(images.length).toBeGreaterThan(0);
            images.forEach((i) => {
                expect(i.src).toMatch(/^images\/[\w-]+\.png$/);
                expect(i.alt).not.toBe('');
                // 大きさが無いと、読みこむあいだに文がずれる
                const { width, height } = pngSize(path.join(ROOT, dir, i.src));
                expect({ src: i.src, width: i.width, height: i.height }).toEqual({
                    src: i.src,
                    width: String(width),
                    height: String(height),
                });
            });
        });

        test('no image is left unused', () => {
            const files = fs.readdirSync(path.join(ROOT, dir, 'images')).sort();
            expect([...new Set(images.map((i) => i.src.replace('images/', '')))].sort()).toEqual(files);
        });
    });

    describe('renderImage stops the build', () => {
        const render = (href, alt) =>
            execFileSync(
                'node',
                [
                    '--input-type=module',
                    '-e',
                    `import { renderImage } from ${JSON.stringify(path.join(ROOT, 'src/build.mjs'))};
                    process.stdout.write(renderImage(${JSON.stringify(href)}, ${JSON.stringify(alt)}, 'docs/design-system/first-screen.ja.md', 'first-screen'));`,
                ],
                { stdio: 'pipe', encoding: 'utf8' },
            );
        const image = '../../guide/first-screen/images/join-class.png';

        test('but not for an image with a text next to the page', () => {
            expect(render(image, '設定のメニュー')).toContain('src="images/join-class.png" alt="設定のメニュー"');
        });

        test('when the image has no text', () => {
            expect(() => render(image, '')).toThrow('has no text');
        });

        test('when the image is not next to the page', () => {
            expect(() => render('screenshots/0406-reset-display-confirm.png', '確認')).toThrow(
                'is not a PNG in guide/first-screen/images/',
            );
        });

        test('when the image does not exist', () => {
            expect(() => render('../../guide/first-screen/images/none.png', '無い画像')).toThrow('ENOENT');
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
