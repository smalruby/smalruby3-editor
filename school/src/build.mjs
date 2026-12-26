// Build the pages for schools (smalruby.app/school/).
//
//   node school/src/build.mjs           write the pages
//   node school/src/build.mjs --check   fail when a page on disk differs from the sources
//
// Pages (relative to school/):
//   index.html        setting up a school: the hosts to allow, the Google Admin console, the Chrome policies
//                     and Microsoft, by the features the school uses, and the mail to the administrator
//   mesh/index.html   the mesh: what it does, how it connects and what the school network must allow
//
// The settings come from the table of docs/school-setup/README.md. The OAuth client ids are put in
// by the build (school/src/client-ids.cjs), not written here.
// The pages share the CSS and the parts of the teachers' pages of the standard assignments
// (assignments/src/pages/build.mjs), so teachers read them as pages of the same site.
// The page design was agreed with a mockup. See docs/school-setup/README.md.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { esc, extLink, STYLE } from '../../assignments/src/pages/build.mjs';
import gtm from './gtm.cjs';
import { seoMeta } from '../../scripts/seo/meta.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');

const BASE_URL = 'https://smalruby.app/school/';

// Put above a table that can be wider than the page: when it is, only the first columns show and the cut
// falls on a column border, so teachers do not notice the other columns without this hint.
// SWIPE_SCRIPT shows it only while the table is wider than its box (a phone, a tablet held upright).
const SWIPE_HINT = '<p class="lbl swipe" hidden>表は横に動かせます →</p>';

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
.hosts{min-width:560px}.hosts code{white-space:nowrap}.hosts th{white-space:nowrap}
.hosts code.wrap{display:inline-block;white-space:normal;padding:0 3px 0 calc(1.5em + 3px);text-indent:-1.5em}.host span{white-space:nowrap}
.hosts .use{min-width:12em}
.nowrap{white-space:nowrap}
@media screen{.hosts td.nowrap wbr{display:none}}
.pill{white-space:nowrap}
.swipe{margin:8px 0 4px}
table.net{min-width:780px}
ul.settings{padding-left:1.2em;max-width:60em}ul.settings li{margin:0 0 8px}
.pill.opt{background:var(--bg);color:var(--text);border:1px solid var(--border);font-weight:400}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.chip{position:relative}
.chip input{position:absolute;opacity:0;width:1px;height:1px}
.chip span{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border:1px solid var(--border);border-radius:4px;font-weight:700;cursor:pointer;background:#fff}
.chip span::before{content:"";flex:none;width:14px;height:14px;border:1.5px solid currentColor;border-radius:3px}
.chip input:checked+span{border-color:var(--action-dark);background:#E9F1FC;color:var(--action-dark)}
.chip input:checked+span::before{background:var(--action);border-color:var(--action);box-shadow:inset 0 0 0 2px #fff}
.chip input:disabled+span{cursor:default}
.chip input:focus-visible+span{outline:2px solid var(--action);outline-offset:2px}
.mail{border:1px solid var(--border);border-radius:.5rem;overflow:hidden;max-width:60em}
.mail-head{display:flex;flex-wrap:wrap;gap:6px 12px;justify-content:space-between;align-items:center;padding:6px 10px;background:var(--bg);border-bottom:1px solid var(--border)}
.mail-btns{display:flex;flex-wrap:wrap;gap:6px}
button.btn{font-family:inherit;cursor:pointer}
.copied{font-size:12px;font-weight:700;color:#0A8562;margin:0;padding:0 10px}.copied:empty{display:none}
.copied.warn{background:#FEF3E5;color:#7A4D1F;font-weight:400;padding:6px 10px;overflow-wrap:anywhere}
.mail pre{margin:0;padding:12px 14px;font:13px/1.6 Menlo,Consolas,"Noto Sans JP",monospace;white-space:pre-wrap;max-height:360px;overflow:auto}
@media print{button,a.btn,.mail-btns,.copied,.entry,.card-foot,.swipe{display:none}.mail pre{max-height:none}.chip input:not(:checked)+span{display:none}.head{-webkit-print-color-adjust:exact;print-color-adjust:exact}.toc{display:none}.cards{display:block}.card{break-inside:avoid;margin:0 0 8px}.scroll{overflow:visible}table.net,.hosts{min-width:0}.hosts{font-size:11px}.hosts th{font-size:11px}.hosts code{font-size:10px}.hosts th,.hosts td{padding:5px 4px}.hosts .use{min-width:8em}.hosts .pill{font-size:10px;padding:1px 6px}.hosts td.nowrap:has(.word){white-space:normal}.hosts .word{white-space:nowrap}}
`;

// A host name longer than this may wrap (the S3 buckets). The others stay on one line: splitting every host
// let the column of the hosts get as narrow as its longest part, and short hosts broke ("assets.scratch.mit." / "edu").
// A wrapped one is one box whose second line is indented (.hosts code.wrap), so its second line
// ("ap-northeast-1.amazonaws.com") does not look like another host listed under it in the same cell.
const WRAP_HOST_LENGTH = 40;

/**
 * A host name in a table. A long one may wrap only after its dots, never in the middle of a part (after a hyphen);
 * a short one does not wrap.
 * The tags hold no text, so copying the host from the page gives the same letters.
 * @param {string} host - The host name.
 * @returns {string} The HTML of the host name.
 */
export const hostCode = (host) =>
    host.length <= WRAP_HOST_LENGTH
        ? `<code class="host">${esc(host)}</code>`
        : `<code class="host wrap">${host
              .split('.')
              .map((part, i, parts) => `<span>${esc(part)}${i < parts.length - 1 ? '.' : ''}</span>`)
              .join('<wbr>')}</code>`;

/**
 * The method or the port of a host (「HTTPS・WebSocket（wss）」「20110・20111」). On the screen the cell stays on one line
 * (td.nowrap); only in print may it wrap, and only after a 「・」 or before a 「（」, so the table fits the paper.
 * Each part stays on one line (.hosts .word), so a word is never split (「WebSoc／ket」「HT／TPS」「パソ／コン」).
 * The tags hold no text, so copying the cell from the page gives the same letters.
 * @param {string} text - The method or the port.
 * @returns {string} The HTML of the cell.
 */
export const wordsHtml = (text) =>
    text
        .split(/(?<=・)|(?=（)/)
        .map((part) => `<span class="word">${esc(part)}</span>`)
        .join('<wbr>');

const page = ({ depth, title, description, canonical, crumbs, body, script = '' }) => {
    const up = '../'.repeat(depth);
    const crumbHtml = crumbs
        .map((c, i) =>
            i === crumbs.length - 1
                ? `<b>${esc(c.text)}</b>`
                : `<a${c.ga ? ` data-ga="${c.ga}" data-ga-from="crumb"` : ''} href="${c.href}">${esc(c.text)}</a>`,
        )
        .join(' › ');
    return `<!DOCTYPE html>
<!-- Built by school/src/build.mjs. Do not edit by hand. -->
<html lang="ja">
<head>
${gtm.PLACEHOLDER}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${seoMeta({ title, description, url: canonical })}
<link rel="shortcut icon" href="${up}../static/favicon.ico">
<style>${STYLE}${SCHOOL_STYLE}</style>
</head>
<body>
<header class="head"><a class="back" href="${up}../">← スモウルビーに戻る</a><span class="sep" aria-hidden="true"></span><nav class="crumb" aria-label="パンくずリスト">${crumbHtml}</nav></header>
<main>
${body}
</main>
<footer>このページの内容は、スモウルビーのいまの作りに合わせて更新します。</footer>
${script}</body>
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
            `<tr><td>${hostCode(h.host)}</td><td class="nowrap">${wordsHtml(h.method)}</td><td class="nowrap">${wordsHtml('443')}</td><td class="use">${esc(
                h.use,
            )}</td></tr>`,
    ).join('\n');
    const body = `<div class="title"><h1>メッシュ</h1></div>
<p class="lead">インターネットを通じて、いくつものスモウルビーのあいだで、変数の値やメッセージをやりとりできます。同じ教室の友だちとも、離れた場所の友だちとも、つながるプログラムを作れます。エディターの左下の「拡張機能を選ぶ」から「メッシュ」を入れて使います。</p>
<div class="entry"><span><b>学校で使うときの設定</b><br><span class="lbl">通信の許可・Google の管理コンソールなど、管理者に伝える内容をまとめています。</span></span><a class="btn primary" data-ga="to_setup" data-ga-from="entry" href="../">詳しくはこちら</a></div>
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
${SWIPE_HINT}
<div class="scroll"><table class="hosts">
<tr><th scope="col">宛先（ホスト名）</th><th scope="col">方式</th><th scope="col">ポート</th><th scope="col">何に使うか</th></tr>
${hosts}
</table></div>
<p class="lbl">エディターそのもの（<code>smalruby.app</code>）など、メッシュのほかに要る設定は「<a data-ga="to_setup" data-ga-from="network" href="../">学校で導入する</a>」にまとめています。</p>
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
        crumbs: [{ text: '学校で導入する', href: '../', ga: 'to_setup' }, { text: 'メッシュ' }],
        body,
        script: gaScript('mesh') + SWIPE_SCRIPT,
    });
};

// ---- setting up a school ----

// The features a teacher can pick. The editor is always needed.
const FEATURES = [
    { id: 'base', name: 'エディター', note: '必須' },
    { id: 'mesh', name: 'メッシュ' },
    { id: 'drive', name: 'Google ドライブに保存' },
    { id: 'classroom', name: 'クラス管理' },
    { id: 'rubytee', name: 'ルビティー（AI に相談）' },
    { id: 'device', name: 'micro:bit などの機器' },
    { id: 'camera', name: 'カメラ・マイク' },
    // The label in the tables is short: a label does not wrap, and the long one made the table wider than a wide screen
    { id: 'other', name: 'そのほか（チュートリアルの動画・不具合の報告など）', label: 'そのほか' },
];

// The features picked when the page opens: the mesh is the main reason schools set up Smalruby.
const DEFAULT_PICKED = ['base', 'mesh'];

const S3 = (bucket) => `${bucket}.s3.ap-northeast-1.amazonaws.com`;
const H = 'HTTPS';

// The hosts to allow (docs/school-setup/README.md, 1). f: the features that need the host.
const HOSTS = [
    { hosts: ['smalruby.app'], method: H, port: '443', use: 'エディターそのもの', f: ['base'] },
    {
        hosts: ['api.smalruby.app'],
        method: H,
        port: '443',
        use: '共通の API（メッシュのドメインの決定・翻訳と音声合成の中継・Scratch の作品の読み込み・Studuino の書きこみ）',
        f: ['base'],
    },
    { hosts: ['assets.scratch.mit.edu'], method: H, port: '443', use: 'Scratch のライブラリのコスチューム・背景・音', f: ['base'] },
    { hosts: ['cdn.assets.scratch.mit.edu'], method: H, port: '443', use: 'Scratch のライブラリの一覧の小さな画像', f: ['base'] },
    { hosts: ['graphql.api.smalruby.app'], method: 'HTTPS・WebSocket（wss）', port: '443', use: 'メッシュの通信', f: ['mesh'] },
    { hosts: ['accounts.google.com'], method: H, port: '443', use: 'Google のログイン', f: ['drive', 'classroom'] },
    { hosts: ['apis.google.com'], method: H, port: '443', use: 'Google の API の読み込み', f: ['drive'] },
    { hosts: ['www.googleapis.com'], method: H, port: '443', use: 'Google ドライブのファイルの保存・読み込み', f: ['drive'] },
    {
        hosts: ['docs.google.com'],
        method: H,
        port: '443',
        use: 'Google ドライブのファイルを選ぶ画面・意見と問い合わせの Google フォーム',
        f: ['drive', 'other'],
    },
    {
        hosts: ['content.googleapis.com', '*.gstatic.com'],
        method: H,
        port: '443',
        use: 'Google の API とログインのボタンが裏で読むもの',
        f: ['drive', 'classroom'],
    },
    { hosts: ['classroom.api.smalruby.app'], method: H, port: '443', use: 'クラス管理（クラス・課題・提出・返却）', f: ['classroom'] },
    {
        hosts: [S3('smalruby-classroom-submissions')],
        method: H,
        port: '443',
        use: '提出した作品と画面の画像・課題の最初の作品',
        f: ['classroom'],
    },
    {
        hosts: [S3('smalruby-shared-assignments')],
        method: H,
        port: '443',
        use: '先生どうしで共有する課題（みんなの課題）',
        f: ['classroom'],
    },
    { hosts: ['login.microsoftonline.com'], method: H, port: '443', use: '先生の Microsoft のログイン', f: ['classroom'] },
    {
        hosts: ['gemini.google.com', 'chatgpt.com'],
        method: H,
        port: '443',
        use: '学校の生成 AI に相談（生徒が別のタブで開く。先生が URL を決めたときはその宛先。「使わない」にすれば要らない）',
        f: ['classroom'],
    },
    { hosts: ['rubytee.api.smalruby.app'], method: H, port: '443', use: 'ルビティー（AI に相談）の中継', f: ['rubytee'] },
    {
        hosts: ['127.0.0.1', 'device-manager.scratch.mit.edu'],
        method: 'WebSocket（パソコンの中だけ）',
        port: '20110・20111',
        use: 'Scratch Link（micro:bit・EV3・BOOST・WeDo 2.0・Go Direct）。外へは出ない。プロキシを通さない（例外）にし、DNS でこの名前が引けるようにする',
        f: ['device'],
    },
    { hosts: ['cdn.jsdelivr.net'], method: H, port: '443', use: '顔認識のモデル（smalruby.app から読めないときだけ）', f: ['camera'] },
    {
        hosts: ['teachablemachine.withgoogle.com', 'storage.googleapis.com'],
        method: H,
        port: '443',
        use: 'Teachable Machine で作ったモデルの読み込み',
        f: ['camera'],
    },
    { hosts: ['fast.wistia.com'], method: H, port: '443', use: 'チュートリアル（「?」メニュー）の動画', f: ['other'] },
    { hosts: ['bug-report.api.smalruby.app'], method: H, port: '443', use: 'プログラムの不具合の報告', f: ['other'] },
    {
        hosts: [S3('smalruby-bug-report')],
        method: H,
        port: '443',
        use: '不具合の報告に付ける作品と画像',
        f: ['other'],
    },
    { hosts: ['projects.scratch.mit.edu'], method: H, port: '443', use: 'Scratch の作品を URL で読みこむ', f: ['other'] },
    { hosts: ['smalruby-koshien-web.netlab.jp'], method: H, port: '443', use: 'スモウルビー甲子園のテストのページ', f: ['other'] },
];

// The Google Admin console (docs/school-setup/README.md, 2). cid: show the OAuth client id.
const GOOGLE = [
    {
        f: ['drive', 'classroom'],
        text: 'スモウルビー（OAuth のクライアント）を「信頼できる」にする（または「制限付き」にして、下の権限を許可する）。18 歳未満に指定したユーザー（生徒）は、この設定が無いとログインできません。',
        where: 'セキュリティ › アクセスとデータ管理 › API の制御 › アプリのアクセス制御 › サードパーティ製アプリのアクセスを管理',
        cid: 'google',
    },
    {
        f: ['drive'],
        text: 'Drive SDK（Drive API）を使えるようにする',
        where: 'アプリ › Google Workspace › ドライブとドキュメント › 機能とアプリケーション › Drive SDK',
    },
    {
        f: ['classroom'],
        text: 'Classroom API を使えるようにする（Google Classroom に課題を出す先生がいるときだけ）',
        where: 'アプリ › Google Workspace › Classroom › データアクセス › Classroom API',
    },
];

// The permissions (OAuth scopes) Smalruby asks for
const SCOPES = [
    { f: ['drive'], use: 'Google ドライブに保存・読み込み', scope: 'drive.file（スモウルビーで作った・開いたファイルだけ）' },
    { f: ['classroom'], use: 'クラス管理の先生のログイン', scope: 'ログインだけ（ID トークン）' },
    {
        f: ['classroom'],
        use: 'Google Classroom に課題を出す（先生だけ）',
        scope: 'classroom.courses.readonly・classroom.rosters.readonly・classroom.coursework.students・classroom.topics（単元のトピックに入れるときだけ）',
    },
];

// The Chrome policies (docs/school-setup/README.md, 3)
const CHROME = [
    { f: ['drive', 'classroom'], text: 'ポップアップ（Google・Microsoft のログイン）', policy: 'PopupsAllowedForUrls' },
    { f: ['device'], text: 'Web Bluetooth（micro:bit More を Bluetooth でつなぐ）', policy: 'DefaultWebBluetoothGuardSetting' },
    {
        f: ['device'],
        text: 'Web Serial（micro:bit More の USB・スモウルボット S1・Studuino モード・G2S）',
        policy: 'DefaultSerialGuardSetting・SerialAskForUrls',
    },
    {
        f: ['device'],
        text: 'WebUSB（micro:bit・micro:bit More のプログラムの書きこみ）',
        policy: 'DefaultWebUsbGuardSetting・WebUsbAskForUrls',
    },
    {
        f: ['camera'],
        text: 'カメラ（ビデオモーション・顔認識・Teachable Machine の画像）',
        policy: 'VideoCaptureAllowed・VideoCaptureAllowedUrls',
    },
    {
        f: ['camera'],
        text: 'マイク（音の録音・Teachable Machine の音）',
        policy: 'AudioCaptureAllowed・AudioCaptureAllowedUrls',
    },
    {
        f: ['base'],
        text: 'クリップボードの読み取り（Ruby タブ・日本語タブの右クリックの「貼り付け」。Ctrl+V は止めても使えます）',
        policy: 'DefaultClipboardSetting・ClipboardAllowedForUrls',
    },
];

const CHROME_WHERE = 'デバイス › Chrome › 設定 › ユーザーとブラウザ';

// Microsoft (docs/school-setup/README.md, 4)
const MICROSOFT = {
    f: ['classroom'],
    text: 'クラス管理の先生が Microsoft のアカウントでログインします。求める権限は openid・profile・email（サインインと、プロフィール・メールアドレスの読み取り）だけです。ユーザーがアプリに同意できない設定のときは、スモウルビーに管理者の同意を与えてください。',
    where: 'Microsoft Entra 管理センター › エンタープライズ アプリケーション › 同意とアクセス許可 › ユーザーの同意設定',
};

const SETUP_URL = BASE_URL;
const MAIL_SUBJECT = 'スモウルビーを使うための設定のお願い';
const FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSemSOgv8TlJXF6vmFzVm5yUdcNZVMEKBcBcsKHnbW0RFmU3sg/viewform';
const ASK = '「導入について問い合わせる」';

const MAIL_DATA = {
    features: FEATURES,
    hosts: HOSTS,
    google: GOOGLE,
    scopes: SCOPES,
    chrome: CHROME,
    chromeWhere: CHROME_WHERE,
    microsoft: MICROSOFT,
    url: SETUP_URL,
    ask: ASK,
};

/**
 * The body of the mail to the administrator, with the settings of the picked features only.
 * The page runs the same function (it is copied into the page's script), so it uses nothing but its arguments.
 * @param {string[]} picked - The ids of the picked features.
 * @param {{google: string, microsoft: string}} ids - The OAuth client ids ('' when unknown).
 * @param {object} [data] - The settings (MAIL_DATA).
 * @returns {string} The body.
 */
export const mailBody = (picked, ids, data = MAIL_DATA) => {
    const on = (item) => item.f.some((f) => picked.indexOf(f) !== -1);
    const cid = (id) => (id ? id : `${data.url} の${data.ask}からお尋ねください`);
    const names = data.features.filter((f) => picked.indexOf(f.id) !== -1).map((f) => f.name);
    const out = [
        'ご担当者様',
        '',
        '授業で、プログラミングの教材「スモウルビー」（https://smalruby.app/）を使います。',
        `使う機能: ${names.join('・')}`,
        '',
        '学校のネットワークや端末の管理で制限をかけているときは、次の設定をお願いします。',
        '',
        '■ 通信の許可',
    ];
    const seen = {};
    data.hosts.filter(on).forEach((row) => {
        row.hosts.forEach((host) => {
            if (seen[host]) return;
            seen[host] = true;
            out.push(`・${host}（${row.method}・${row.port}）… ${row.use}`);
        });
    });
    if (data.hosts.filter(on).some((row) => row.method.indexOf('wss') !== -1)) {
        out.push('WebSocket（wss）と書いたものは、同じ 443 番で WebSocket も通してください。');
    }
    const google = data.google.filter(on);
    if (google.length) {
        out.push('', '■ Google の管理コンソール');
        google.forEach((g) => {
            out.push(`・${g.text}`, `  場所: ${g.where}`);
            if (g.cid) {
                out.push(`  クライアント ID: ${cid(ids.google)}`);
                const scopes = data.scopes.filter(on).map((s) => `${s.use}: ${s.scope}`);
                if (scopes.length) out.push(`  求める権限: ${scopes.join(' / ')}`);
            }
        });
    }
    const chrome = data.chrome.filter(on);
    if (chrome.length) {
        out.push('', '■ Chromebook・Chrome のポリシー（止めているときだけ、https://smalruby.app を許可してください）');
        chrome.forEach((c) => out.push(`・${c.text} … ${c.policy}`));
        out.push(`  場所: ${data.chromeWhere}`);
    }
    if (on(data.microsoft)) {
        out.push(
            '',
            '■ Microsoft のアカウント',
            `・${data.microsoft.text}`,
            `  場所: ${data.microsoft.where}`,
            `  アプリケーション（クライアント）ID: ${cid(ids.microsoft)}`,
        );
    }
    out.push('', '詳しくは次のページにまとめています。', data.url, '', 'よろしくお願いいたします。');
    return out.join('\n');
};

/**
 * The class of the notice under the head of the mail: green only when it went well,
 * the colors of the note of the standard assignments when the teacher must look (a failure, a hint).
 * The page runs the same function (it is copied into the page's script), so it uses nothing but its arguments.
 * @param {string} kind - 'ok' or 'warn'.
 * @returns {string} The class of the notice.
 */
export const noticeClass = (kind) => (kind === 'warn' ? 'copied warn' : 'copied');

/**
 * The mailto: URL with the subject and the body (no address: the teacher writes it).
 * @param {string} subject - The subject.
 * @param {string} body - The body.
 * @returns {string} The URL.
 */
export const mailtoUrl = (subject, body) =>
    `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

// ---- GA (the category school_setup. The table is in docs/school-setup/README.md 「GA の計測」) ----

// The values the events may carry. Anything else is left out, so that nothing tells the school.
const GA_DATA = {
    category: 'school_setup',
    actions: ['open', 'scroll', 'feature', 'copy', 'mailto', 'ask', 'to_setup'],
    pages: ['setup', 'mesh'],
    depths: [25, 50, 75, 100],
    features: FEATURES.map((f) => f.id),
    froms: ['entry', 'network', 'crumb'],
    results: ['ok', 'error'],
};

/**
 * The event to push to the dataLayer. It always has every item of the category (undefined when unused),
 * because the data layer of GTM keeps the values of the last push.
 * The page runs the same function (it is copied into the page's script), so it uses nothing but its arguments.
 * @param {string} action - What the teacher did (GA_DATA.actions).
 * @param {object} [fields] - school_page, depth, feature, checked, features (the picked ids), from, result.
 * @param {object} [data] - The values allowed (GA_DATA).
 * @returns {?object} The event, or null when the action is not one of ours.
 */
export const gaEvent = (action, fields, data = GA_DATA) => {
    if (data.actions.indexOf(action) === -1) return null;
    const f = fields || {};
    const pick = (list, value) => (list.indexOf(value) !== -1 ? value : undefined);
    // The picked features in the order of the page, without the editor (it is always picked)
    const picked = Array.isArray(f.features)
        ? data.features.filter((id) => id !== 'base' && f.features.indexOf(id) !== -1)
        : null;
    return {
        event: data.category,
        action,
        school_page: pick(data.pages, f.school_page),
        depth: pick(data.depths, f.depth),
        feature: pick(data.features, f.feature),
        checked: typeof f.checked === 'boolean' ? f.checked : undefined,
        features: picked ? picked.join('-') || 'base' : undefined,
        from: pick(data.froms, f.from),
        result: pick(data.results, f.result),
    };
};

/**
 * Whether the hint above a table is hidden: it is shown only while the table is wider than its box.
 * The page runs the same function (it is copied into the page's script), so it uses nothing but its arguments.
 * @param {number} scrollWidth - The width of the table in the box.
 * @param {number} clientWidth - The width of the box.
 * @returns {boolean} True when the table fits, so the hint is hidden.
 */
export const swipeHintHidden = (scrollWidth, clientWidth) => scrollWidth <= clientWidth;

// The script of both pages: show the hint above a table while the table moves sideways.
// The width changes with the window and with the rows of the picked features, so it is measured again then.
const SWIPE_SCRIPT = `<script>
(function () {
var swipeHintHidden = ${swipeHintHidden.toString()};
var boxes = [].slice.call(document.querySelectorAll('.swipe + .scroll'));
var fit = function (box) { box.previousElementSibling.hidden = swipeHintHidden(box.scrollWidth, box.clientWidth); };
boxes.forEach(fit);
if (!window.ResizeObserver) return;
var observer = new ResizeObserver(function (entries) {
    entries.forEach(function (e) { fit(e.target.closest('.scroll')); });
});
boxes.forEach(function (box) {
    observer.observe(box);
    observer.observe(box.firstElementChild);
});
})();
</script>
`;

// The script of both pages: the page was opened, how far it was read, and the links with data-ga.
// The setup page's script sends the rest through window.smalrubySchoolTrack.
const gaScript = (schoolPage) => `<script>
(function () {
var GA_DATA = ${JSON.stringify(GA_DATA)};
var gaEvent = ${gaEvent.toString()};
var FIXED = ${JSON.stringify({ school_page: schoolPage })};
var track = function (action, fields) {
    try {
        var f = Object.assign({}, fields || {}, FIXED);
        var ev = gaEvent(action, f, GA_DATA);
        if (!ev) return;
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push(ev);
    } catch (e) {
        // A failure of the measurement must not stop the page
    }
};
window.smalrubySchoolTrack = track;
track('open');
var sent = {};
var depth = function () {
    var doc = document.documentElement;
    var seen = ((window.scrollY + window.innerHeight) / Math.max(doc.scrollHeight, 1)) * 100;
    GA_DATA.depths.forEach(function (d) {
        if (sent[d] || seen < d - 1) return;
        sent[d] = true;
        track('scroll', { depth: d });
    });
};
var waiting = false;
window.addEventListener('scroll', function () {
    if (waiting) return;
    waiting = true;
    window.requestAnimationFrame(function () { waiting = false; depth(); });
}, { passive: true });
window.addEventListener('load', depth);
document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('[data-ga]');
    if (a) track(a.dataset.ga, { from: a.dataset.gaFrom });
});
})();
</script>
`;

const featureName = (id) => FEATURES.find((f) => f.id === id).name;
const featureLabel = (id) => FEATURES.find((f) => f.id === id).label || featureName(id);
const when = (f) =>
    f.includes('base')
        ? '<span class="pill">必須</span>'
        : f.map((id) => `<span class="pill opt">${esc(featureLabel(id))}</span>`).join(' ');
const shown = (f) => (f.some((id) => DEFAULT_PICKED.includes(id)) ? '' : ' hidden');
const dataF = (f) => ` data-f="${f.join(' ')}"${shown(f)}`;
const none = (group, items) =>
    `<p class="lbl" data-none="${group}"${items.some((i) => i.f.some((id) => DEFAULT_PICKED.includes(id))) ? ' hidden' : ''}>選んだ機能では、設定は要りません。</p>`;

const CID_PLACEHOLDER = { google: '__SMALRUBY_GOOGLE_CLIENT_ID__', microsoft: '__SMALRUBY_MICROSOFT_CLIENT_ID__' };
const cidCode = (kind) => `<code data-cid="${kind}">${CID_PLACEHOLDER[kind]}</code>`;

// The page's script: pick the features, show their settings, make the mail, copy it.
const SETUP_SCRIPT = `<script>
(function () {
var MAIL_DATA = ${JSON.stringify(MAIL_DATA).replace(/</g, '\\u003c')};
var mailBody = ${mailBody.toString()};
var mailtoUrl = ${mailtoUrl.toString()};
var noticeClass = ${noticeClass.toString()};
var SUBJECT = ${JSON.stringify(MAIL_SUBJECT)};
var all = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
var ids = {};
all('[data-cid]').forEach(function (el) {
    var v = el.textContent.trim();
    if (/^__SMALRUBY_/.test(v)) v = '';
    ids[el.dataset.cid] = v;
    if (!v) el.replaceWith(${JSON.stringify(`ページの最後の${ASK}からお尋ねください`)});
});
var track = window.smalrubySchoolTrack || function () {};
var pickedNow = function () { return all('input[name="feature"]:checked').map(function (i) { return i.value; }); };
var status = document.getElementById('copied');
var say = function (text, kind) {
    status.className = noticeClass(kind);
    status.textContent = text;
};
var render = function () {
    say('');
    var picked = pickedNow();
    all('[data-f]').forEach(function (el) {
        el.hidden = !el.dataset.f.split(' ').some(function (f) { return picked.indexOf(f) !== -1; });
    });
    all('[data-none]').forEach(function (el) {
        el.hidden = all('[data-group="' + el.dataset.none + '"] [data-f]').some(function (r) { return !r.hidden; });
    });
    var body = mailBody(picked, ids, MAIL_DATA);
    document.getElementById('mailbody').textContent = body;
    document.getElementById('mailto').href = mailtoUrl(SUBJECT, body);
};
document.getElementById('features').addEventListener('change', function (e) {
    var input = e.target;
    if (input && input.name === 'feature') track('feature', { feature: input.value, checked: input.checked });
    render();
});
document.getElementById('copy').addEventListener('click', function () {
    var text = document.getElementById('mailbody').textContent;
    var features = pickedNow();
    var failed = function () {
        say('コピーできませんでした。本文を選んでコピーしてください。', 'warn');
        track('copy', { features: features, result: 'error' });
    };
    var copied = navigator.clipboard && navigator.clipboard.writeText(text);
    if (!copied) return failed();
    copied.then(function () {
        say('コピーしました', 'ok');
        track('copy', { features: features, result: 'ok' });
    }, failed);
});
document.getElementById('mailto').addEventListener('click', function () {
    say('メールの本文が最後（「よろしくお願いいたします。」）まで入っているかを確かめてください。開かないとき・途中で切れているときは、「本文をコピー」を押して、メールに貼りつけてください。', 'warn');
    track('mailto', { features: pickedNow() });
});
render();
})();
</script>
`;

const renderSetup = () => {
    const chips = FEATURES.map((f) => {
        const attrs = `${DEFAULT_PICKED.includes(f.id) ? ' checked' : ''}${f.id === 'base' ? ' disabled' : ''}`;
        const label = f.note ? `${f.name}（${f.note}）` : f.name;
        return `<label class="chip"><input type="checkbox" name="feature" value="${f.id}"${attrs}><span>${esc(label)}</span></label>`;
    }).join('');
    const hostRows = HOSTS.map(
        (r) =>
            `<tr${dataF(r.f)}><td>${r.hosts.map(hostCode).join('<br>')}</td><td class="nowrap">${wordsHtml(r.method)}</td><td class="nowrap">${wordsHtml(r.port)}</td><td class="use">${esc(r.use)}</td><td>${when(r.f)}</td></tr>`,
    ).join('\n');
    const googleItems = GOOGLE.map(
        (g) =>
            `<li${dataF(g.f)}>${esc(g.text)}<br><span class="lbl">場所: ${esc(g.where)}</span>${
                g.cid ? `<br><span class="lbl">クライアント ID: ${cidCode(g.cid)}</span>` : ''
            }</li>`,
    ).join('\n');
    const scopeRows = SCOPES.map(
        (s) => `<tr${dataF(s.f)}><td class="nowrap">${esc(s.use)}</td><td>${esc(s.scope)}</td></tr>`,
    ).join('\n');
    const chromeRows = CHROME.map(
        (c) => `<tr${dataF(c.f)}><td>${esc(c.text)}</td><td><code>${c.policy.split('・').map(esc).join('</code><br><code>')}</code></td><td>${when(c.f)}</td></tr>`,
    ).join('\n');
    const body0 = mailBody(DEFAULT_PICKED, CID_PLACEHOLDER);
    const body = `<div class="title"><h1>学校で導入する</h1><a class="btn secondary" href="mesh/">メッシュの説明</a></div>
<p class="lead">スモウルビーは、ブラウザーで開くだけで使えます。インストールは要りません。学校のネットワークや Google の管理コンソールで制限をかけているときは、このページの設定を管理者（情報担当の先生・管理業者）に伝えてください。使う機能を選ぶと、伝える内容がそろいます。</p>

<section>
<h2 id="s-pick">1. 使う機能を選ぶ</h2>
<p class="lbl">選んだ機能の設定だけが、下の表とメールの本文に入ります。</p>
<div class="chips" id="features" role="group" aria-label="使う機能">${chips}</div>
</section>

<section data-group="net">
<h2 id="s-net">2. ネットワーク（通信を許可する宛先）</h2>
<p class="lbl">外への通信は、どれも TCP の 443 番（HTTPS）です。WebSocket（wss）と書いたものは、同じ 443 番で WebSocket も通してください。通さないと、メッシュは 2 秒ごとに取りに行く遅い方式でつながります。ワイルドカード（<code>*.smalruby.app</code> など）で許可できるなら、それがいちばん漏れがありません。</p>
${SWIPE_HINT}
<div class="scroll"><table class="hosts net">
<tr><th scope="col">宛先（ホスト名）</th><th scope="col">方式</th><th scope="col">ポート</th><th scope="col">何に使うか</th><th scope="col">要るとき</th></tr>
${hostRows}
</table></div>
<p class="lbl">使われ方の計測（<code>www.googletagmanager.com</code>・<code>www.google-analytics.com</code>）は、止めてもエディターは動きます。Google Classroom の API・Scratch の翻訳と音声合成のサービスへは、スモウルビーのサーバーが通信するので、学校から許可する必要はありません。</p>
</section>

<section data-group="google">
<h2 id="s-google">3. Google の管理コンソール（Google Workspace for Education）</h2>
<p>学校の Google アカウントでログインする機能は、管理コンソールで許可されていないと「学校の管理者に、スモウルビーを許可してもらってください」と出て使えません。</p>
<ul class="settings">
${googleItems}
</ul>
${SWIPE_HINT}
<div class="scroll" data-f="drive classroom"${shown(['drive', 'classroom'])}><table class="hosts scopes">
<tr><th scope="col">スモウルビーが求める権限</th><th scope="col">スコープ</th></tr>
${scopeRows}
</table></div>
${none('google', GOOGLE)}
</section>

<section data-group="chrome">
<h2 id="s-chrome">4. Chromebook・Chrome のポリシー</h2>
<p>どれも既定では「使うたびに聞く」なので、学校が止めていなければ設定は要りません。止めているときだけ、<code>https://smalruby.app</code> を許可の一覧に入れてください。</p>
<p class="lbl">場所（管理コンソール）: ${esc(CHROME_WHERE)}</p>
${SWIPE_HINT}
<div class="scroll"><table class="hosts">
<tr><th scope="col">ブラウザの機能</th><th scope="col">ポリシー</th><th scope="col">要るとき</th></tr>
${chromeRows}
</table></div>
<p class="lbl" data-f="device"${shown(['device'])}>micro:bit（標準）・EV3・BOOST・WeDo 2.0・Go Direct は、パソコンに入れる Scratch Link を使うので、Chromebook では使えません。Chromebook では micro:bit More を使ってください。</p>
</section>

<section data-group="ms">
<h2 id="s-ms">5. Microsoft のアカウント</h2>
<div${dataF(MICROSOFT.f)}>
<p>${esc(MICROSOFT.text)}</p>
<p class="lbl">場所: ${esc(MICROSOFT.where)}（または、アプリケーションの「アクセス許可」で「管理者の同意を与えます」）<br>アプリケーション（クライアント）ID: ${cidCode('microsoft')}</p>
</div>
${none('ms', [MICROSOFT])}
</section>

<section>
<h2 id="s-mail">6. 管理者へ伝える</h2>
<p class="lbl">下の文をコピーして、メールに貼ってください。宛先と、学校の名前・あなたの名前を書き足してください。</p>
<div class="mail">
<div class="mail-head"><span class="lbl"><b>件名</b> ${esc(MAIL_SUBJECT)}</span><span class="mail-btns"><button class="btn primary" id="copy" type="button">本文をコピー</button><a class="btn secondary" id="mailto" href="${esc(
        mailtoUrl(MAIL_SUBJECT, body0),
    )}">メールを開く</a></span></div>
<p class="copied" id="copied" aria-live="polite"></p>
<pre id="mailbody">${esc(body0)}</pre>
</div>
</section>

<section>
<h2 id="s-ask">7. 導入について問い合わせる</h2>
<div class="info"><span>分からないこと・うまくつながらないときは、フォームから問い合わせてください。</span>${extLink(FORM_URL, '導入について問い合わせる', 'btn secondary').replace('<a ', '<a data-ga="ask" ')}</div>
</section>`;
    return page({
        depth: 0,
        title: '学校で導入する | スモウルビー',
        description:
            '学校でスモウルビーを使うときの設定。通信を許可する宛先・Google の管理コンソール・Chromebook のポリシー・Microsoft のアカウント。使う機能を選ぶと、管理者へのメールの本文ができます。',
        canonical: BASE_URL,
        crumbs: [{ text: '学校で導入する' }],
        body,
        script: gaScript('setup') + SETUP_SCRIPT + SWIPE_SCRIPT,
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
    pages.set('index.html', renderSetup());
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
