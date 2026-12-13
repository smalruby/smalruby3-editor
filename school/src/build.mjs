// Build the pages for schools (smalruby.app/school/).
//
//   node school/src/build.mjs           write the pages
//   node school/src/build.mjs --check   fail when a page on disk differs from the sources
//
// Pages (relative to school/):
//   mesh/index.html   the mesh: what it does, how it connects and what the school network must allow
//
// The page for setting up a school (school/index.html) comes later; the mesh page already links to it.
// The pages share the CSS and the parts of the teachers' pages of the standard assignments
// (assignments/src/pages/build.mjs), so teachers read them as pages of the same site.
// The page design was agreed with a mockup. See docs/school-setup/README.md.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { esc, extLink, STYLE } from '../../assignments/src/pages/build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');

const BASE_URL = 'https://smalruby.app/school/';

// The parts the assignments pages do not have (made from their sizes and colors)
const SCHOOL_STYLE = `
h3{font-size:14px;font-weight:700;margin:16px 0 4px}
section>p,section>ul{max-width:52em}
.entry{border:1px solid var(--border);border-left:4px solid #855CD6;border-radius:.5rem;padding:10px 16px;margin:16px 0;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between}
.entry b{font-size:15px}
.toc{display:flex;gap:4px 14px;overflow-x:auto;white-space:nowrap;padding:6px 0;border-bottom:1px solid var(--border);margin:12px 0 0;font-size:13px}
.toc a{flex:none}
.blocks{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:flex-start;margin:8px 0}
.blocks img{display:block;max-width:100%;height:auto}
.shot{display:block;width:420px;max-width:100%;height:auto;border:1px solid var(--border);border-radius:.5rem;margin:8px 0}
code{background:var(--bg);border-radius:3px;padding:0 3px}
.hosts{min-width:560px}.hosts code{white-space:nowrap}
@media print{.head{-webkit-print-color-adjust:exact;print-color-adjust:exact}.toc{display:none}.cards{display:block}.card{break-inside:avoid;margin:0 0 8px}}
`;

const page = ({ depth, title, description, canonical, crumbs, body }) => {
    const up = '../'.repeat(depth);
    const crumbHtml = crumbs
        .map((c, i) => (i === crumbs.length - 1 ? `<b>${esc(c.text)}</b>` : `<a href="${c.href}">${esc(c.text)}</a>`))
        .join(' › ');
    return `<!DOCTYPE html>
<!-- Built by school/src/build.mjs. Do not edit by hand. -->
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="shortcut icon" href="${up}../static/favicon.ico">
<style>${STYLE}${SCHOOL_STYLE}</style>
</head>
<body>
<header class="head"><a class="back" href="${up}../">← スモウルビーに戻る</a><span class="sep" aria-hidden="true"></span><nav class="crumb" aria-label="パンくずリスト">${crumbHtml}</nav></header>
<main>
${body}
</main>
<footer>このページの内容は、スモウルビーのいまの作りに合わせて更新します。</footer>
</body>
</html>
`;
};

// ---- the mesh ----

// The images are taken from the editor as it is now (school/src/capture-mesh-images.mjs).
const img = (file, alt, width, height, cls = '') =>
    `<img${cls ? ` class="${cls}"` : ''} src="images/${file}" alt="${esc(alt)}" width="${width}" height="${height}" loading="lazy">`;

const MESH_HOSTS = [
    { host: 'graphql.api.smalruby.app', method: 'HTTPS・WebSocket（wss）', use: 'メッシュの通信' },
    { host: 'api.smalruby.app', method: 'HTTPS', use: '学校のネットワークから、つながる範囲（ドメイン）を決める' },
];

const SECTIONS = [
    ['m-sensor', 'センサーの値'],
    ['m-msg', 'メッセージを送る'],
    ['m-sec', '1 秒ごとの更新'],
    ['m-domain', 'ドメインの設定'],
    ['m-lesson', '授業で使う'],
    ['m-net', '通信の要件'],
    ['m-tech', '技術'],
];

const renderMesh = (images) => {
    const size = (name) => images[name] || { width: 0, height: 0 };
    const pic = (name, alt, cls) => img(name, alt, size(name).width, size(name).height, cls);
    const hosts = MESH_HOSTS.map(
        (h) =>
            `<tr><td><code>${esc(h.host)}</code></td><td class="nowrap">${esc(h.method)}</td><td class="nowrap">443</td><td>${esc(
                h.use,
            )}</td></tr>`,
    ).join('\n');
    const body = `<div class="title"><h1>メッシュ</h1></div>
<p class="lead">インターネットを通じて、いくつものスモウルビーのあいだで、変数の値やメッセージをやりとりできます。同じ教室の友だちとも、離れた場所の友だちとも、つながるプログラムを作れます。エディターの左下の「拡張機能を選ぶ」から「メッシュ」を入れて使います。</p>
<div class="entry"><span><b>学校で使うときの設定</b><br><span class="lbl">通信の許可・Google の管理コンソールなど、管理者に伝える内容をまとめています。</span></span><a class="btn primary" href="../">詳しくはこちら</a></div>
<nav class="toc" aria-label="このページの節">${SECTIONS.map(([id, text]) => `<a href="#${id}">${esc(text)}</a>`).join('')}</nav>

<section>
<h2 id="m-sensor">センサーの値</h2>
<div class="blocks">${pic('sensor-value.png', '「(名前) センサーの値」のブロック')}</div>
<p>ほかのスモウルビーの変数の値を読みます。読めるのは、ステージの変数（すべてのスプライト用の変数）です。ほかの人が変数「名前」を「スモウルビー」にすると、あなたのスモウルビーでも「名前 センサーの値」が「スモウルビー」になります。</p>
<p>いくつものスモウルビーが同じ名前の変数を変えたときは、いちばん新しい値が読めます。自分の変数の値も読めます。</p>
</section>

<section>
<h2 id="m-msg">メッセージを送る</h2>
<p class="lbl">イベントのブロック（いつもの「送る」がメッシュでも届きます）</p>
<div class="blocks">${pic('event-broadcast.png', '「(メッセージ1) を送る」「(メッセージ1) を送って待つ」「(メッセージ1) を受け取ったとき」のブロック')}</div>
<p>メッシュにつなぐと、イベントの「送る」が、ほかのスモウルビーにも届きます。だれかが「こんにちは」を送ると、ほかの人のスモウルビーの「こんにちは を受け取ったとき」が動き出します。自分のスモウルビーの「受け取ったとき」も、いつもどおり動きます。</p>
<p class="lbl">メッシュのブロック</p>
<div class="blocks">${pic('broadcast-with-value.png', '「(メッセージ1) といっしょに (こんにちは) を送る」のブロック')}${pic(
        'message-value.png',
        '「メッセージの値」のブロック',
    )}</div>
<p>値といっしょに送ることもできます。受け取ったスクリプトの中で「メッセージの値」を使うと、送られた値が読めます。値は 1,000 文字まで送れます。</p>
</section>

<section>
<h2 id="m-sec">1 秒ごとの更新</h2>
<p>変数の値とメッセージは、<b>1 秒ごと</b>にまとめて届きます。送ってから相手に届くまで、1 秒くらいかかることがあります。1 秒の間に同じ名前のメッセージを何回も送ったときは、最後に送ったものだけが届きます。</p>
<p>WebSocket が使えないネットワークでは、2 秒ごとに取りに行く方式に自動で切りかわります（届くまで、もう少しかかります）。</p>
</section>

<section>
<h2 id="m-domain">ドメインの設定</h2>
<p>メッシュでは、「ホスト」になった人がグループを作り、ほかの人がそのグループに参加します。参加できるグループの一覧には、同じ<b>ドメイン</b>のグループだけが出ます。</p>
<p>はじめは、同じネットワーク（同じ学校・同じ家など、インターネットへの出口が同じ場所）のスモウルビーが、同じドメインになります。メッシュの画面の「ドメイン名を入力...」に同じ言葉を入れた人同士だけがつながるので、クラスを分けたり、離れた場所の友だちとつながったりできます。ホストのグループが一覧に出ないときも、ドメインをそろえてください（学校などの施設の郵便番号がおすすめです）。</p>
${pic('domain-modal.png', 'メッシュの画面。「メッシュのホストになる」「メッシュに参加する」と、ドメイン名を入れる欄', 'shot')}
<p>クラス管理でクラスに参加しているときは、クラスの参加コードがドメインになり、同じクラスの人とだけつながります。生徒は出席番号を選ぶだけでつながれます。</p>
<p class="lbl">1 つのグループにつながっていられるのは、1 回 35 分までです。</p>
</section>

<section>
<h2 id="m-lesson">授業で使う</h2>
<div class="cards"><div class="card"><div class="band" style="background:#3373CC"><b>チャット（中学校 技術 D(2)）</b><span>標準課題の単元</span></div><div class="card-body"><p>ネットワークを利用した双方向性のあるコンテンツを、メッシュでチャットを作りながら学びます。ワークシート・記入例・評価規準があります。</p></div><div class="card-foot"><a class="btn text" href="../../assignments/chat/teacher/">単元のページを見る</a></div></div></div>
</section>

<section>
<h2 id="m-net">通信の要件</h2>
<p>学校のネットワークで制限があるときは、次の通信を許可してください。どれも TCP の 443 番です。WebSocket が通らないときは、2 秒ごとに取りに行く方式でつながります。</p>
<div class="scroll"><table class="hosts">
<tr><th scope="col">宛先（ホスト名）</th><th scope="col">方式</th><th scope="col">ポート</th><th scope="col">何に使うか</th></tr>
${hosts}
</table></div>
<p class="lbl">エディターそのもの（<code>smalruby.app</code>）など、メッシュのほかに要る設定は「<a href="../">学校で導入する</a>」にまとめています。</p>
</section>

<section>
<h2 id="m-tech">技術</h2>
<p>メッシュは、${extLink('https://aws.amazon.com/appsync/', 'AWS AppSync')}（GraphQL）と Amazon DynamoDB を使って作っています。相手の画面へは、WebSocket の購読（subscription）で届けます。</p>
</section>`;
    return page({
        depth: 1,
        title: 'メッシュ | スモウルビー',
        description:
            'スモウルビーのメッシュの説明。いくつものスモウルビーのあいだで、変数の値やメッセージをやりとりします。ドメインの設定と、学校のネットワークで許可する通信。',
        canonical: `${BASE_URL}mesh/`,
        crumbs: [{ text: '学校で導入する', href: '../' }, { text: 'メッシュ' }],
        body,
    });
};

// The width and the height of a PNG, so that the page does not jump while the images load
const pngSize = (file) => {
    const buf = fs.readFileSync(file);
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
};

// The images are taken at twice the size (deviceScaleFactor: 2), so they are shown at half
const imageSizes = (dir) =>
    Object.fromEntries(
        (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
            .filter((f) => f.endsWith('.png'))
            .map((f) => {
                const { width, height } = pngSize(path.join(dir, f));
                return [f, { width: Math.round(width / 2), height: Math.round(height / 2) }];
            }),
    );

/**
 * All the pages, by path relative to school/.
 * @param {string} [root] the school directory
 * @returns {Map<string, string>} path → HTML
 */
export const buildPages = (root = ROOT) => {
    const pages = new Map();
    pages.set('mesh/index.html', renderMesh(imageSizes(path.join(root, 'mesh', 'images'))));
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
            console.log(`wrote school/${rel}`);
        }
    });
    if (stale.length) {
        console.error(
            `These pages differ from the sources. Run: node school/src/build.mjs\n${stale
                .map((s) => `  school/${s}`)
                .join('\n')}`,
        );
        process.exit(1);
    }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
