// Build the guides for teachers and learners (smalruby.app/guide/) from their sources in docs/.
//
//   node guide/src/build.mjs           write the pages
//   node guide/src/build.mjs --check   fail when a page on disk differs from the sources
//
// Pages (relative to guide/):
//   index.html                  the list of the guides
//   <dir>/index.html            one guide, made from its Markdown in docs/ (GUIDES below)
//
// The Markdown in docs/ stays the only source: fix the text there and run this script.
// The pages share the CSS and the header of the pages for schools and the teachers' pages of the standard
// assignments (assignments/src/pages/build.mjs), so readers see one site. See docs/docs-site/README.md.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { marked } from 'marked';
import { esc, EXT, STYLE } from '../../assignments/src/pages/build.mjs';
import gtm from '../../school/src/gtm.cjs';
import { sourceStamp } from '../../scripts/check-guide-sources.mjs';
import { seoMeta } from '../../scripts/seo/meta.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
const REPO = path.resolve(ROOT, '..');

const BASE_URL = 'https://smalruby.app/guide/';
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
// The names of the lesson courses, the same as in the editor (standard-assignments.test.js compares them with courses.js)
const COURSES = readJson(path.join(REPO, 'assignments/src/pages/site.json')).courses;
const GITHUB_BLOB = 'https://github.com/smalruby/smalruby3-editor/blob/develop/';

// The guides. dir is the URL (smalruby.app/guide/<dir>/): do not change it once published.
// The h1 of the Markdown is replaced by title (the Markdown's says "for teachers and learners", which the site does not need).
export const GUIDES = [
    {
        dir: 'blocks-and-ruby',
        source: 'docs/ruby-editor/blocks-and-ruby.ja.md',
        title: 'ブロックと Ruby の対応',
        description:
            'スモウルビーで、ブロックのプログラムと Ruby のプログラムを行き来するしかたと、よく使うブロックの Ruby の書き方を、カテゴリごとの表でまとめたページです。',
        band: '#3373CC',
        summary: 'ブロックと Ruby の行き来のしかたと、よく使うブロックの Ruby の書き方。',
    },
    {
        dir: 'artec-robo',
        source: 'docs/extension-smalrubot-s1/guide.ja.md',
        title: 'アーテックロボの使い方',
        description:
            'スモウルビーの拡張機能「アーテックロボ」で、Studuino をブロックや Ruby で動かすための準備・ブロックの意味・プログラムの例（ライントレーサーなど）を、先生と学習者向けにまとめたページです。',
        band: '#0FBD8C',
        summary: 'Studuino を準備して、ブロックや Ruby で動かす。計測・制御の授業で使えます。',
    },
    {
        dir: 'first-screen',
        source: 'docs/design-system/first-screen.ja.md',
        title: '最初の画面の変わったところ',
        description:
            'スモウルビーの最初の画面を教科書に近づけました。「クラス」・カメラ・バックパックの出し方と、端末ごとに違う画面をそろえるしかたを、いまの画面の絵で先生向けにまとめたページです。',
        band: '#855CD6',
        summary: '「クラス」・カメラ・バックパックの出し方と、端末ごとに違う画面のそろえ方。先生向けです。',
    },
    {
        dir: 'kirakira-ruby',
        source: 'docs/lessons/kirakira-ruby.ja.md',
        title: '小学生から楽しむ きらきら Ruby プログラミング',
        description:
            'スモウルビーの作者が書いた本『小学生から楽しむ きらきら Ruby プログラミング』の紹介です。いまのスモウルビーの画面とちがうところと、レッスンのつづきを学べる本の章も案内します。',
        band: '#B92F66',
        summary: 'スモウルビーの作者が書いた本の紹介。いまの画面とちがうところと、レッスンのつづきを学べる本の章。',
        // The page of a book: the cover and the buttons on top, and the chapters that continue the lessons (renderBook)
        book: 'kirakira-ruby.json',
    },
    {
        dir: 'high-school-joho',
        source: 'docs/lessons/high-school-joho.ja.md',
        // title is for search and for the list; the page itself shows heading and crumb
        title: '高校の「情報」を、スモウルビーで学ぶ（無料）',
        heading: '高校の「情報」を、スモウルビーで学ぼう',
        crumb: '高校の「情報」',
        description:
            '高校の「情報」で学ぶプログラムの読み方を、スモウルビーのレッスンで練習できます。変数の値を表で追う・配列と番号・二重のくり返し・時間のモデルのコースを、無料・ログインなしで、パソコンかタブレットのブラウザですぐに始められます。',
        band: '#3373CC',
        summary: '高校の「情報」のプログラムの問題を練習できるコースの案内。無料で、ログインもいりません。',
        // The page that starts a lesson: the button and the picture on top, and the cards of the courses (renderLanding)
        landing: 'high-school-joho.json',
    },
];

// Where the table of the lessons and the chapters goes in the Markdown of a book
const CHAPTERS_MARK = '<!-- book:lessons -->';
// Where the button that starts a lesson and the cards of the courses go in the Markdown of a page that starts a lesson
const START_MARK = '<!-- landing:start -->';
const COURSES_MARK = '<!-- landing:courses -->';
const MARKS = [CHAPTERS_MARK, START_MARK, COURSES_MARK];

// The parts the other pages do not have: the parts of a Markdown page (code, quotes, lists, small headings)
// The code in a table wraps: code that does not wrap takes the width, and the first column becomes one letter wide
const GUIDE_STYLE = `
section>p,section>ul,section>ol,main>p,main>ul,main>ol{max-width:52em}
h3{font-size:15px;font-weight:700;margin:20px 0 4px}
code{background:var(--bg);border-radius:3px;padding:0 3px}
pre{background:var(--bg);border:1px solid var(--border);border-radius:.5rem;padding:10px 14px;overflow-x:auto;max-width:52em;margin:8px 0}
pre code{background:none;padding:0;font-size:13px;line-height:1.6}
blockquote.aside{border-left:4px solid #855CD6;background:var(--bg);border-radius:0 .5rem .5rem 0;margin:16px 0;padding:6px 14px;max-width:52em;font-size:13px}
blockquote.aside p{margin:4px 0}
.scroll{margin:8px 0}
td:first-child{min-width:5.5em}
.shot{display:block;max-width:100%;height:auto;border:1px solid var(--border);border-radius:.5rem;margin:8px 0}
@media print{.head{-webkit-print-color-adjust:exact;print-color-adjust:exact}pre{white-space:pre-wrap}}
`;

// The parts of the page of a book only (the agreed mockup of #3402: the cover on the left, on top on a phone)
const BOOK_STYLE = `
.book{display:grid;grid-template-columns:240px 1fr;gap:28px;align-items:start}
.book img{display:block;width:100%;height:auto;border-radius:4px;box-shadow:0 6px 10px rgba(0,0,0,.2)}
.book h1{font-size:26px;margin:6px 0 8px}.book .actions{margin-top:16px}
.tag{display:inline-block;font-size:12px;font-weight:700;border:1px solid #8A90A5;border-radius:4px;padding:0 6px;color:#4A5066}
.chapters a{white-space:normal}.chapters td:nth-child(2){white-space:nowrap}
@media (max-width:620px){.book{grid-template-columns:1fr;gap:16px}.book img{max-width:180px}}
`;

// The parts of a page that starts a lesson only (the agreed mockup of #5970: the button next to the picture of the
// lesson, both seen without scrolling on a Chromebook, 1024x600). Not made for phones: the lessons cannot be solved there
const LANDING_STYLE = `
.landing{display:grid;grid-template-columns:1fr 1.15fr;gap:28px;align-items:center}
.landing img{display:block;width:100%;height:auto;border:1px solid var(--border);border-radius:.5rem}
.landing h1{font-size:26px}.landing p{margin:10px 0;font-size:13px}.landing h1+p{font-size:16px}
.landing .btn{min-height:46px;padding:0 1.5rem;font-size:16px}
`;

const extAnchor = (href, html) => `<a href="${esc(href)}" target="_blank" rel="noopener">${html}${EXT}</a>`;

/**
 * Where a link of a guide goes on the site.
 * A link to another guide goes to its page, a link to another file of the repository goes to GitHub,
 * and a link out of the repository opens in a new tab. A relative link to a file that does not exist fails the build.
 * @param {string} href - The link in the Markdown.
 * @param {string} source - The Markdown file (relative to the repository).
 * @param {string} fromDir - The dir of the page that holds the link ('' for the list).
 * @returns {{href: string, external: boolean}} The link on the page.
 */
export const resolveLink = (href, source, fromDir) => {
    if (/^[a-z]+:/i.test(href)) return { href, external: !href.startsWith('https://smalruby.app/') };
    if (href.startsWith('#')) return { href, external: false };
    const [file, hash] = href.split('#');
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(source), decodeURI(file)));
    if (!fs.existsSync(path.join(REPO, target))) throw new Error(`${source}: the link ${href} goes to no file`);
    const guide = GUIDES.find((g) => g.source === target);
    if (guide) return { href: `${fromDir ? '../' : ''}${guide.dir}/`, external: false };
    return { href: `${GITHUB_BLOB}${encodeURI(target)}${hash ? `#${hash}` : ''}`, external: true };
};

/**
 * An image of a guide. The images live next to the page (guide/<dir>/images/), so that there is one copy:
 * the Markdown points to them from docs/, and they show on GitHub too.
 * They are taken at 2x, so the page shows them at half their size (smaller on a phone).
 * @param {string} href - The image in the Markdown.
 * @param {string} alt - The text of the image.
 * @param {string} source - The Markdown file (relative to the repository).
 * @param {string} dir - The dir of the page.
 * @returns {string} The HTML.
 */
export const renderImage = (href, alt, source, dir) => {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(source), decodeURI(href)));
    const base = `guide/${dir}/`;
    if (!target.startsWith(`${base}images/`) || !target.endsWith('.png')) {
        throw new Error(`${source}: the image ${href} is not a PNG in ${base}images/`);
    }
    if (!alt) throw new Error(`${source}: the image ${href} has no text`);
    const png = fs.readFileSync(path.join(REPO, target));
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    // alt comes escaped from marked
    return `<img class="shot" src="${esc(target.slice(base.length))}" alt="${alt}" width="${width}" height="${height}" style="width:${Math.round(width / 2)}px" loading="lazy">`;
};

const renderer = (source, dir) => {
    const r = new marked.Renderer();
    r.heading = (text, level, raw, slugger) => `<h${level} id="${esc(slugger.slug(raw))}">${text}</h${level}>\n`;
    r.link = (href, title, text) => {
        const link = resolveLink(href, source, dir);
        return link.external ? extAnchor(link.href, text) : `<a href="${esc(link.href)}">${text}</a>`;
    };
    r.image = (href, title, text) => renderImage(href, text, source, dir);
    r.table = (header, body) =>
        `<div class="scroll"><table>\n<thead>\n${header}</thead>\n${body ? `<tbody>${body}</tbody>` : ''}</table></div>\n`;
    // The comments of the Markdown are notes for the people who write it: keep only the marks
    r.html = (html) => (html.startsWith('<!--') && !MARKS.some((mark) => html.startsWith(mark)) ? '' : html);
    r.blockquote = (quote) => `<blockquote class="aside">\n${quote}</blockquote>\n`;
    return r;
};

/**
 * The HTML of a guide's Markdown, without its h1.
 * @param {string} markdown - The Markdown.
 * @param {string} source - The Markdown file (relative to the repository).
 * @param {string} dir - The dir of the page.
 * @returns {string} The HTML.
 */
export const renderMarkdown = (markdown, source, dir) =>
    marked.parse(markdown.replace(/^# .*\n+/, ''), {
        renderer: renderer(source, dir),
        gfm: true,
        mangle: false,
        headerIds: true,
    });

const courseOf = (id) => {
    const course = COURSES.find((c) => c.course === id);
    if (!course) throw new Error(`The course ${id} is not in assignments/src/pages/site.json`);
    return course;
};

// The chapter that continues the lessons of each row (the lessons first: the book continues them). guide-pages.test.js compares the chapters with the related materials of courses.js.
const renderChapters = (book) => {
    const link = (id) => `<a href="../../?lesson=${encodeURIComponent(id)}">${esc(courseOf(id).name)}</a>`;
    const rows = book.chapters.map(
        (c) =>
            `<tr><td>${c.courses.map(link).join('<br>')}</td><td>第 ${c.chapter} 章</td><td>${esc(c.note)}</td></tr>`,
    );
    return `<div class="scroll"><table class="chapters">
<thead><tr><th>レッスン</th><th>本の章</th><th>本でできること</th></tr></thead>
<tbody>
${rows.join('\n')}
</tbody></table></div>`;
};

/**
 * The body of the page of a book. The text before the first h2 of the Markdown goes next to the cover.
 * @param {object} guide - The guide (GUIDES).
 * @param {string} markdown - The Markdown.
 * @returns {string} The HTML.
 */
const renderBook = (guide, markdown) => {
    const book = readJson(path.join(HERE, guide.book));
    const html = renderMarkdown(markdown, guide.source, guide.dir);
    const sections = html.indexOf('<h2');
    if (sections < 0 || !html.includes(CHAPTERS_MARK)) throw new Error(`${guide.source}: no h2 or no ${CHAPTERS_MARK}`);
    const { file, alt, width, height } = book.cover;
    return `<div class="book"><img src="${esc(file)}" alt="${esc(alt)}" width="${width}" height="${height}">
<div><span class="tag">${esc(book.tag)}</span>
<h1>${esc(guide.title)}</h1>
${html.slice(0, sections)}<p>${esc(book.authors)}<br>${esc(book.publication)}</p>
<div class="actions"><a class="btn primary" href="${esc(book.publisherUrl)}" target="_blank" rel="noopener">出版社のページで見る${EXT}</a><a class="btn secondary" href="../../">スモウルビーを開く</a></div>
</div></div>
${html.slice(sections).replace(CHAPTERS_MARK, () => renderChapters(book))}`;
};

// The name of a grade counted through (site.json courses grades), for the students: 10 → 高校 1 年生
const SCHOOLS = [
    { name: '高校', after: 9 },
    { name: '中学', after: 6 },
    { name: '小学', after: 0 },
];
const gradeName = (grade) => {
    const school = SCHOOLS.find((s) => grade > s.after);
    return `${school.name} ${grade - school.after} 年生`;
};
const gradesName = ([from, to]) => (from === to ? gradeName(from) : `${gradeName(from)}〜${gradeName(to)}`);

/**
 * The body of a page that starts a lesson. The text before the first h2 of the Markdown goes next to the picture.
 * The links stay in the same tab: the reader came here to start the lesson.
 * @param {object} guide - The guide (GUIDES).
 * @param {string} markdown - The Markdown.
 * @returns {string} The HTML.
 */
const renderLanding = (guide, markdown) => {
    const landing = readJson(path.join(HERE, guide.landing));
    const html = renderMarkdown(markdown, guide.source, guide.dir);
    const sections = html.indexOf('<h2');
    if (sections < 0 || ![START_MARK, COURSES_MARK].every((mark) => html.includes(mark))) {
        throw new Error(`${guide.source}: no h2, no ${START_MARK} or no ${COURSES_MARK}`);
    }
    const lessonUrl = (id) => `../../?lesson=${encodeURIComponent(id)}`;
    const start = `<p><a class="btn primary" href="${lessonUrl(landing.start)}">「${esc(
        courseOf(landing.start).name,
    )}」を始める</a></p>`;
    const cards = landing.courses.map(({ course, lessons, about }) => {
        const { name, subject, grades } = courseOf(course);
        return `<div class="card" data-course="${esc(course)}"><div class="band" style="background:${guide.band}"><b>${esc(
            name,
        )}</b><span>${esc(subject)}・${gradesName(grades)}・${lessons} レッスン</span></div><div class="card-body"><p>${esc(
            about,
        )}</p></div><div class="card-foot"><a class="btn text" href="${lessonUrl(course)}">コースを開く</a></div></div>`;
    });
    const { file, alt, width, height } = landing.picture;
    return `<div class="landing"><div>
<h1>${esc(guide.heading)}</h1>
${html.slice(0, sections).replace(START_MARK, () => start)}</div>
<img src="${esc(file)}" alt="${esc(alt)}" width="${width}" height="${height}"></div>
${html.slice(sections).replace(COURSES_MARK, () => `<div class="cards">\n${cards.join('\n')}\n</div>`)}`;
};

const page = ({ depth, title, description, canonical, crumbs, body, footer, stamp, style = '' }) => {
    const up = '../'.repeat(depth);
    const crumbHtml = crumbs
        .map((c, i) => (i === crumbs.length - 1 ? `<b>${esc(c.text)}</b>` : `<a href="${c.href}">${esc(c.text)}</a>`))
        .join(' › ');
    return `<!DOCTYPE html>
${stamp || '<!-- Built by guide/src/build.mjs. Do not edit by hand. -->'}
<html lang="ja">
<head>
${gtm.PLACEHOLDER}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)} | スモウルビー</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${seoMeta({ title, description, url: canonical, type: depth ? 'article' : 'website' })}
<link rel="shortcut icon" href="${up}../static/favicon.ico">
<style>${STYLE}${GUIDE_STYLE}${style}</style>
</head>
<body>
<header class="head"><a class="back" href="${up}../">← スモウルビーに戻る</a><span class="sep" aria-hidden="true"></span><nav class="crumb" aria-label="パンくずリスト">${crumbHtml}</nav></header>
<main>
${body}
</main>
<footer>${footer}</footer>
</body>
</html>
`;
};

// The body and the styles of a guide, by the kind of its page
const guideParts = (guide, markdown) => {
    if (guide.book) return { body: renderBook(guide, markdown), style: BOOK_STYLE };
    if (guide.landing) return { body: renderLanding(guide, markdown), style: LANDING_STYLE };
    return {
        body: `<div class="title"><h1>${esc(guide.title)}</h1></div>\n${renderMarkdown(markdown, guide.source, guide.dir)}`,
    };
};

const renderGuide = (guide) => {
    const markdown = fs.readFileSync(path.join(REPO, guide.source), 'utf8');
    return page({
        depth: 1,
        title: guide.title,
        description: guide.description,
        canonical: `${BASE_URL}${guide.dir}/`,
        crumbs: [{ text: '使い方', href: '../' }, { text: guide.crumb || guide.title }],
        ...guideParts(guide, markdown),
        // scripts/check-guide-sources.mjs compares it with the source, with node only (the commit hook)
        stamp: sourceStamp(guide.source, markdown),
        footer: `このページは、スモウルビーのいまの作りに合わせて更新します。原本は ${extAnchor(
            `${GITHUB_BLOB}${guide.source}`,
            'GitHub の docs/',
        )} にあります。`,
    });
};

const renderList = () => {
    const cards = GUIDES.map(
        (g) =>
            `<div class="card"><div class="band" style="background:${g.band}"><b>${esc(g.title)}</b></div><div class="card-body"><p>${esc(
                g.summary,
            )}</p></div><div class="card-foot"><a class="btn text" href="${g.dir}/">ページを見る</a></div></div>`,
    ).join('\n');
    const spec = (file, text) => extAnchor(`${GITHUB_BLOB}docs/${file}`, esc(text));
    const body = `<div class="title"><h1>使い方</h1></div>
<p class="lead">スモウルビーを使う先生と学習者に向けて、使い方をまとめたページです。</p>
<div class="cards">
${cards}
</div>
<h2 id="more">もっとくわしく</h2>
<ul>
<li>${spec('smalruby-language-spec.ja.md', 'Smalruby 言語仕様')} — 使える Ruby の書き方と、すべての命令の一覧</li>
<li>${spec('smalruby-language-spec-extensions.ja.md', 'Smalruby 言語仕様 — 拡張機能')} — 拡張機能の命令の一覧</li>
<li><a href="../school/">学校で導入する</a> — 学校のネットワーク・Google の管理コンソールの設定</li>
<li><a href="../assignments/">標準課題</a> — 授業で使えるワークシート・指導案・評価規準</li>
</ul>`;
    return page({
        depth: 0,
        title: '使い方',
        description:
            'スモウルビーの使い方のページの一覧です。ブロックと Ruby の対応、アーテックロボ（Studuino）の使い方、最初の画面の変わったところ、本『きらきら Ruby プログラミング』の紹介、高校の「情報」を学べるコースの案内を、先生と学習者向けにまとめています。',
        canonical: BASE_URL,
        crumbs: [{ text: '使い方' }],
        body,
        footer: 'このページの内容は、スモウルビーのいまの作りに合わせて更新します。',
    });
};

/**
 * All the pages, by path relative to guide/.
 * @returns {Map<string, string>} path → HTML
 */
export const buildPages = () => {
    const pages = new Map();
    pages.set('index.html', renderList());
    GUIDES.forEach((g) => pages.set(`${g.dir}/index.html`, renderGuide(g)));
    return pages;
};

const main = () => {
    const check = process.argv.includes('--check');
    const stale = [];
    buildPages().forEach((html, rel) => {
        const file = path.join(ROOT, rel);
        const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
        if (current === html) return;
        if (check) {
            stale.push(rel);
        } else {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, html);
            console.log(`wrote guide/${rel}`);
        }
    });
    if (stale.length) {
        console.error(
            `These pages differ from their sources in docs/. Run: node guide/src/build.mjs\n${stale
                .map((s) => `  guide/${s}`)
                .join('\n')}`,
        );
        process.exit(1);
    }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
