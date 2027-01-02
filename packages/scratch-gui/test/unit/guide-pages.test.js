// 先生と学習者向けの使い方のページ（リポジトリの guide/。smalruby.app/guide/ に公開する）の決まりごとを確かめる。
// ページは guide/src/build.mjs が docs/ の Markdown から作る。決まりの正は docs/docs-site/README.md。
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import upstreamJa from 'scratch-l10n/editor/interface/ja.json';
import { ANNOUNCEMENTS } from '../../src/lib/lessons/announcements';
import { COURSES, KIRAKIRA_RUBY_URL } from '../../src/lib/lessons/courses';
import { PUBLISHED_LESSON_IDS } from '../../src/lib/lessons/lesson-ids';
import { ja as lessonsJa } from '../../src/lib/lessons/lessons.locale';
import { containsV1Code } from '../../src/lib/ruby-to-blocks-converter/v1-detection';
import jaMessages from '../../src/locales/ja';

const REPO = path.resolve(__dirname, '../../../..');
const ROOT = path.join(REPO, 'guide');
const readPage = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
// ページの CSS から @media の中を除いたもの（どの幅でも効く決まり）
const baseCss = (html) =>
    html
        .slice(html.indexOf('<style>'), html.indexOf('</style>'))
        .replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*\s*\}/g, '');
const GITHUB_DOCS = 'https://github.com/smalruby/smalruby3-editor/blob/develop/docs/';

// 「最初の画面の変わったところ」のページに「」で書く、画面の項目の名前（#5984）。
// 名前ではなく文言の鍵で結ぶ（「クラス」のような短い名前は、別の画面の文言にもあるため）。
// where は、その鍵を画面に出している部品。項目そのものが無くなったときも気づける。
const MENU_ITEMS = 'menu-bar/textbook-settings-items.jsx';
const DRAWER = 'mobile-drawer/mobile-drawer.jsx';
const FIRST_SCREEN_NAMES = [
    // PC の「設定」は upstream の文言（scratch-l10n）
    { name: '設定', id: 'gui.menuBar.settings', where: 'menu-bar/settings-menu.jsx' },
    { name: '設定', id: 'gui.mobile.drawer.section.settings', where: DRAWER },
    { name: 'クラス', id: 'gui.menuBar.classroom', where: 'menu-bar/menu-bar.jsx' },
    { name: 'クラス', id: 'gui.mobile.drawer.classroom', where: DRAWER },
    { name: 'クラスに参加...', id: 'gui.textbookLayout.joinClassroom', where: MENU_ITEMS },
    { name: '便利な機能を使ってみる', id: 'gui.textbookLayout.handyFeatures', where: MENU_ITEMS },
    { name: '設定のリセット', id: 'gui.textbookLayout.resetSettings', where: MENU_ITEMS },
    { name: '表示の設定をリセット...', id: 'gui.textbookLayout.resetDisplay', where: MENU_ITEMS },
    { name: '最初に戻す', id: 'gui.textbookLayout.resetConfirmOk', where: MENU_ITEMS },
    { name: 'すべての設定と記録をリセット...', id: 'gui.textbookLayout.resetAll', where: MENU_ITEMS },
];
// ふつうの言葉としても何度も書くので「」を付けない、画面の項目の名前
const FIRST_SCREEN_PLAIN_NAMES = [
    { name: 'バックパック', id: 'gui.backpack.header', where: 'backpack/backpack.jsx' },
    { name: 'バックパック', id: 'gui.mobile.sideRail.backpack', where: 'mobile-side-rail/mobile-side-rail.jsx' },
];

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
    {
        dir: 'kirakira-ruby',
        title: '小学生から楽しむ きらきら Ruby プログラミング',
        source: 'docs/lessons/kirakira-ruby.ja.md',
        h2: ['いまの画面とちがうところ', 'レッスンのつづきを、本で'],
        // 本の紹介のページは、ほかの使い方のページへつながない（つなぐ先はレッスンと出版社）
        linksToGuides: false,
    },
    {
        dir: 'high-school-joho',
        title: '高校の「情報」を、スモウルビーで学ぶ（無料）',
        heading: '高校の「情報」を、スモウルビーで学ぼう',
        crumb: '高校の「情報」',
        source: 'docs/lessons/high-school-joho.ja.md',
        h2: ['いまあるコース'],
        // 高校生がレッスンを始めるためのページ。つなぐ先はレッスンだけで、表も無い
        linksToGuides: false,
        tables: false,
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
            expect(html).toMatch(new RegExp(`<a href="\\.\\./">使い方</a> › <b>${g.crumb || g.title}</b>`));
            expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
        });

        test('has the title of the search rules and one h1', () => {
            expect(html).toContain(`<title>${g.title} | スモウルビー</title>`);
            expect([...html.matchAll(/<h1[ >]/g)]).toHaveLength(1);
            expect(html).toContain(`<h1>${g.heading || g.title}</h1>`);
            expect(html).toContain(`<link rel="canonical" href="https://smalruby.app/guide/${dir}/">`);
        });

        test('has the sections of the page in docs/', () => {
            g.h2.forEach((h) => expect(html).toMatch(new RegExp(`<h2 id="[^"]+">${h}</h2>`)));
            expect(html).toContain(`${GITHUB_DOCS}${g.source.replace(/^docs\//, '')}`);
        });

        test('wraps the tables so that a wide one scrolls on a phone', () => {
            const tables = [...html.matchAll(/<table[ >]/g)].length;
            expect({ dir, tables: tables > 0 }).toEqual({ dir, tables: g.tables !== false });
            expect([...html.matchAll(/<div class="scroll"><table[ >]/g)]).toHaveLength(tables);
        });

        test('keeps the first column of a table readable at every width, not only on a phone', () => {
            // 折り返さないコードが幅を取ると、1 列目が 1〜2 文字ずつの縦書きになる。幅の決まりは @media の外に置く
            const css = baseCss(html);
            expect(css).toMatch(/td:first-child\{min-width:5\.5em\}/);
            expect(css).not.toMatch(/td code\{[^}]*white-space:nowrap/);
        });

        test('centers the mark of a new tab on the text', () => {
            // .ext は flex なので、vertical-align は効かない
            expect(baseCss(html)).toMatch(/\.ext\{[^}]*display:inline-flex;align-items:center/);
        });

        test('links to the other guide by its public URL, and to the rest of docs/ on GitHub', () => {
            const links = hrefs(html);
            // Markdown のファイルへの相対のリンクを残さない（公開のページでは開けない）
            links.forEach((h) =>
                expect({ h, relativeMd: /^(?!https?:)[^#]*\.md(#|$)/.test(h) }).toEqual({ h, relativeMd: false }),
            );
            if (g.linksToGuides !== false) {
                const other = GUIDES.find((o) => o.dir !== dir);
                expect(links).toContain(`../${other.dir}/`);
            }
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

        test('does not publish the notes for the people who write the Markdown', () => {
            // 残ってよいコメントは、ページの頭の印（sha256）と GTM の置き場だけ
            const comments = [...html.matchAll(/<!--(.*)/g)].map((m) => m[1]);
            expect(comments.filter((c) => !/^( Built by guide\/src\/build\.mjs |__SMALRUBY_GTM__)/.test(c))).toEqual(
                [],
            );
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

    // 項目の名前を変えたら、先生へのお知らせの行き先のページも直す（#5984）
    describe('the names of the screen in /guide/first-screen/', () => {
        const messages = { ...upstreamJa, ...jaMessages };

        test('every name in 「」 is in the list of the names of the screen, and the other way around', () => {
            const html = readPage('first-screen', 'index.html');
            const names = [...html.matchAll(/「([^「」]*)」/g)].map((m) => m[1]);
            expect([...new Set(names)].sort()).toEqual([...new Set(FIRST_SCREEN_NAMES.map((n) => n.name))].sort());
        });

        test('the names without 「」 are in the page', () => {
            const html = readPage('first-screen', 'index.html');
            FIRST_SCREEN_PLAIN_NAMES.forEach((n) => expect(html).toContain(`<strong>${n.name}</strong>`));
        });

        test.each([...FIRST_SCREEN_NAMES, ...FIRST_SCREEN_PLAIN_NAMES].map((n) => [n.name, n.id, n.where]))(
            '「%s」 is what the screen shows (%s)',
            (name, id, where) => {
                // 落ちたら docs/design-system/first-screen.ja.md の文と画像を直す（docs/docs-site/README.md の「画像」）
                expect({ id, name: messages[id] }).toEqual({ id, name });
                const component = path.join(REPO, 'packages/scratch-gui/src/components', where);
                const ids = [...fs.readFileSync(component, 'utf8').matchAll(/['"](gui\.[\w.]+)['"]/g)].map(
                    (m) => m[1],
                );
                expect(ids).toContain(id);
            },
        );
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

    // きらきら Ruby 本の紹介ページ（#5151）。レッスン表のお知らせの本のカードが開く
    describe('the page of the book (/guide/kirakira-ruby/)', () => {
        const html = readPage('kirakira-ruby', 'index.html');
        const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/kirakira-ruby.json'), 'utf8'));
        // JPEG の区切り（マーカー）の並び。画像のデータ（SOS）の前まで
        const jpegMarkers = (file) => {
            const data = fs.readFileSync(file);
            const markers = [];
            let at = 2;
            while (at < data.length && data[at] === 0xff && data[at + 1] !== 0xda) {
                markers.push(data[at + 1]);
                at += 2 + data.readUInt16BE(at + 2);
            }
            return markers;
        };

        test('shows the cover, the tag, the authors and the two buttons', () => {
            expect(html).toMatch(/<img src="cover\.jpg" alt="[^"]+" width="720" height="\d+">/);
            expect(html).toContain('作者の本');
            expect(html).toContain('著: 高尾宏治・藤村健吾');
            expect(html).toContain('監修: まつもとゆきひろ');
            expect(html).toContain('これからプログラミングをする人のために');
            expect(html).toContain(
                `<a class="btn primary" href="${KIRAKIRA_RUBY_URL}" target="_blank" rel="noopener">`,
            );
            expect(html).toContain('<a class="btn secondary" href="../../">スモウルビーを開く</a>');
        });

        test('the old ways of writing in the table are those the editor finds as the code of the book', () => {
            const end = html.indexOf('>レッスンのつづきを、本で</h2>');
            // 見つからないと -1 で切り出して、表のほかの所まで見てしまう
            expect(end).toBeGreaterThan(0);
            const section = html.slice(html.indexOf('いまの画面とちがうところ'), end);
            const rows = [
                ...section.matchAll(
                    /<tr>\s*<td>.*?<\/td>\s*<td><code>(.*?)<\/code><\/td>\s*<td><code>(.*?)<\/code>/gs,
                ),
            ];
            expect(rows.length).toBeGreaterThan(0);
            rows.forEach(([, before, now]) => {
                expect({ before, found: containsV1Code(before) }).toEqual({ before, found: true });
                expect({ now, found: containsV1Code(now) }).toEqual({ now, found: false });
            });
        });

        test('the chapters and the lessons are those of the related materials of the courses', () => {
            const chapters = {};
            COURSES.forEach((course) =>
                course.materials.forEach(({ id }) => {
                    const m = /^kirakira-ruby-ch(\d+)$/.exec(id);
                    if (m) (chapters[m[1]] = chapters[m[1]] || []).push(course.id);
                }),
            );
            expect(Object.fromEntries(book.chapters.map((c) => [c.chapter, c.courses]))).toEqual(chapters);
            book.chapters.forEach((c) => {
                expect(c.note).toBe(lessonsJa[`gui.lessons.material.kirakira-ruby-ch${c.chapter}.shortNote`]);
                c.courses.forEach((id) => {
                    expect(PUBLISHED_LESSON_IDS.courses).toContain(id);
                    expect(html).toContain(
                        `<a href="../../?lesson=${id}">${lessonsJa[`gui.lessons.course.${id}.name`]}</a>`,
                    );
                });
            });
        });

        test('tells that the book continues the lessons, not the other way around', () => {
            expect(html).toContain(
                '<p>レッスンのつづきを学べる章が、本にあるよ。レッスンは、パソコンかタブレットで開いてね。</p>',
            );
            const direction = 'レッスンのつづきを学べる本の章';
            expect(html).toMatch(new RegExp(`<meta name="description" content="[^"]*${direction}[^"]*">`));
            expect(html).toMatch(new RegExp(`<meta property="og:description" content="[^"]*${direction}[^"]*">`));
            const list = readPage('index.html');
            expect(list).toMatch(new RegExp(`<p>[^<]*${direction}[^<]*</p>`));
            [html, list].forEach((page) => expect(page).not.toMatch(/本のつづき|合うレッスン/));
        });

        test('the table goes from the lessons to the chapter, and the number of the chapter does not wrap', () => {
            const table = html.slice(html.indexOf('<table class="chapters">'));
            expect([...table.matchAll(/<th>(.*?)<\/th>/g)].map((m) => m[1])).toEqual([
                'レッスン',
                '本の章',
                '本でできること',
            ]);
            const rows = [...table.matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)];
            expect(
                rows.map(([, lessons, chapter, note]) => ({
                    courses: [...lessons.matchAll(/\?lesson=([^"]+)"/g)].map((m) => m[1]),
                    chapter,
                    note,
                })),
            ).toEqual(
                book.chapters.map((c) => ({ courses: c.courses, chapter: `第 ${c.chapter} 章`, note: c.note })),
            );
            const css = baseCss(html);
            expect(css).toContain('.chapters td:nth-child(2){white-space:nowrap}');
            expect(css).not.toMatch(/\.chapters td:first-child\{[^}]*nowrap/);
        });

        test('the card of the book in the lessons library opens this page', () => {
            const card = ANNOUNCEMENTS.find((a) => a.id === 'kirakira-ruby');
            expect(html).toContain(`<link rel="canonical" href="${card.url}">`);
        });

        test('the photos of the cover hold no data of the camera (place, time)', () => {
            [
                path.join(ROOT, 'kirakira-ruby/cover.jpg'),
                path.join(REPO, 'packages/scratch-gui/src/lib/lessons/images/kirakira-ruby-cover.jpg'),
            ].forEach((file) => {
                const markers = jpegMarkers(file);
                expect(markers.length).toBeGreaterThan(0);
                // APP1〜APP15（Exif・XMP・ICC・IPTC）とコメント（COM）が無い。APP0（JFIF）だけは残る
                expect(markers.filter((m) => (m >= 0xe1 && m <= 0xef) || m === 0xfe)).toEqual([]);
                expect(fs.statSync(file).size).toBeLessThan(250 * 1024);
            });
        });
    });

    // 高校生向けの案内のページ（#5970）。ふりかえりとレッスン表の知らせが開く
    describe('the page for high school students (/guide/high-school-joho/)', () => {
        const html = readPage('high-school-joho', 'index.html');
        const main = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
        const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/high-school-joho.json'), 'utf8'));
        const anchors = [...main.matchAll(/<a [^>]*>/g)].map((m) => m[0]);

        test('the only primary button starts "表で追う" in the same tab, and the note on phones is right under it', () => {
            expect(main.match(/class="btn primary[^"]*"/g)).toHaveLength(1);
            expect(main).toMatch(
                /<a class="btn primary" href="\.\.\/\.\.\/\?lesson=trace-table">「表で追う」を始める<\/a><\/p>\s*<p[^>]*>スマホには対応していません。学校の Chromebook などのパソコンか、タブレットで開いてください。<\/p>/,
            );
            expect(anchors.length).toBeGreaterThan(0);
            anchors.forEach((a) => expect(a).not.toContain('target='));
        });

        test('tells that it is free, needs no login, and that junior high school students can try it', () => {
            expect(main).toContain('無料で、ログインもいりません。');
            expect(main).toContain('高校 1 年生で学ぶ内容です。中学生が先に試してもかまいません。');
            expect(main).not.toContain('中学生向け');
        });

        test('has a card for every high school course of informatics, with the names of the editor', () => {
            const courses = COURSES.filter(
                (c) => PUBLISHED_LESSON_IDS.courses.includes(c.id) && c.audience.subject === 'informatics',
            );
            // コースを足したら guide/src/high-school-joho.json にも足す
            expect(data.courses.map((c) => c.course)).toEqual(courses.map((c) => c.id));
            courses.forEach((c) => {
                const m = main.match(new RegExp(`<div class="card" data-course="${c.id}">.*?</div></div>`, 's'));
                expect({ course: c.id, card: !!m }).toEqual({ course: c.id, card: true });
                expect(m[0]).toContain(`<b>${lessonsJa[`gui.lessons.course.${c.id}.name`]}</b>`);
                expect(m[0]).toContain(`情報・高校 1 年生・${c.lessons.length} レッスン`);
                expect(m[0]).toContain(`<a class="btn text" href="../../?lesson=${c.id}">コースを開く</a>`);
            });
        });

        test('shows the picture of the lesson', () => {
            const m = main.match(/<img src="([^"]+)" alt="[^"]+" width="(\d+)" height="(\d+)">/);
            expect(m).not.toBeNull();
            const png = fs.readFileSync(path.join(ROOT, 'high-school-joho', m[1]));
            expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([Number(m[2]), Number(m[3])]);
            expect(png.length).toBeLessThan(250 * 1024);
        });

        test('the page of the standard assignments for high school links to it', () => {
            const hs = fs.readFileSync(path.join(REPO, 'assignments/hs/index.html'), 'utf8');
            expect(hrefs(hs)).toContain('../../guide/high-school-joho/');
        });
    });

    describe('the list of the guides (/guide/)', () => {
        const html = readPage('index.html');

        test('names the book in the description for search', () => {
            expect(html).toMatch(/<meta name="description" content="[^"]*きらきら Ruby[^"]*">/);
        });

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
