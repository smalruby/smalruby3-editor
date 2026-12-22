// 生徒向けの単元の入口（assignments/<単元>/index.html）を、目録（assignments/index.json）から作る。
//
//     node assignments/src/unit-page.mjs assignments
//
// - 目録の単元ごとに 1 ページ。単元を足せば、ページも増える。
// - ページには、その単元の生徒用の資料（student/）だけを並べる。先生用・ほかの単元・先生向けの入口へはリンクしない。
// - 時間の行を押すと、その時間の生徒用の資料（ワークシートの PDF）が開く。
// - URL に `#<時間>`（例: /assignments/chat/#message）が付いていたら、その時間を「今日」として上に出す。
// - 見た目はエディタ本体のデザインシステム（docs/design-system/）の部品と値で作る。
// 決まりの正は docs/standard-assignments/README.md の「生徒向けの単元の入口」。
import fs from 'fs';
import path from 'path';

import gtm from '../../school/src/gtm.cjs';
import { seoMeta } from '../../scripts/seo/meta.mjs';
import { studentText } from './search.mjs';

const escapeHtml = (value) =>
    String(value).replace(
        /[&<>"']/g,
        (c) =>
            ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
            })[c],
    );

// 今日の時間の主ボタンの文言（資料の種類ごと）
const OPEN_LABELS = {
    worksheet: 'ワークシートを開く',
    map: 'スモウルビーの地図を開く',
};
const DEFAULT_OPEN_LABEL = '資料を開く';

/**
 * 時間の番号の札（「第 3 時」・2 時間以上なら「第 6〜10 時」）を、時間の hours を足して作る。
 * @param {number} first - その時間が単元の何時間めから始まるか（1 から）。
 * @param {number} hours - その時間の時間数。
 * @returns {string} 札。
 */
const numberLabel = (first, hours) => (hours > 1 ? `第 ${first}〜${first + hours - 1} 時` : `第 ${first} 時`);

const STYLE = `
        /* エディタ本体のデザインシステム（docs/design-system/）の値 */
        :root {
            --looks-secondary: #855cd6; /* $looks-secondary（$color-primary） */
            --looks-transparent: hsla(260, 60%, 60%, 0.35); /* $looks-transparent */
            --ui-primary: #e6f0ff; /* $ui-primary（画面の地） */
            --ui-white: #ffffff;
            --ui-black-transparent: hsla(0, 0%, 0%, 0.15); /* $ui-black-transparent（枠） */
            --text-primary: #575e75; /* $text-primary */
            --space: 0.5rem; /* $space */
        }
        * { box-sizing: border-box; }
        html, body { margin: 0; }
        body {
            background: var(--ui-primary);
            color: var(--text-primary);
            font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
            font-size: 1rem;
            line-height: 1.5;
        }
        [hidden] { display: none !important; }
        a { color: inherit; text-decoration: none; }
        a:focus-visible { outline: 2px solid var(--looks-secondary); outline-offset: 2px; }
        /* メニューバー（docs/design-system/menu-bar.md） */
        .menu-bar {
            height: 3rem;
            background: var(--looks-secondary);
            color: var(--ui-white);
            display: flex;
            align-items: center;
            gap: 1rem;
            padding: 0 1rem;
            font-size: 0.75rem;
            font-weight: bold;
            overflow: hidden;
            white-space: nowrap;
        }
        .menu-bar .logo { font-size: 1.0625rem; letter-spacing: 0.02em; }
        .menu-bar .unit { overflow: hidden; text-overflow: ellipsis; }
        main { max-width: 65rem; margin: 0 auto; padding: 1rem 2rem 1.5rem; }
        h1 { font-size: 1.5rem; font-weight: bold; margin: 0; line-height: 1.3; }
        .sub { font-size: 0.875rem; margin: 0.25rem 0 0.75rem; }
        /* ライブラリーの項目（docs/design-system/components/cards.md） */
        .item {
            background: var(--ui-white);
            border: 2px solid var(--ui-black-transparent);
            border-radius: var(--space);
            transition: all 0.2s;
        }
        .item:hover, .item:focus-within { border-color: var(--looks-secondary); }
        /* 選ばれた項目: 紫の枠と輪 */
        .item.selected { border-color: var(--looks-secondary); box-shadow: 0 0 0 4px var(--looks-transparent); }
        .hours { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space); }
        .row { display: flex; align-items: center; gap: 0.875rem; padding: 0.3125rem 0.875rem; min-height: 2.75rem; }
        .number { font-weight: bold; color: var(--looks-secondary); min-width: 4.5em; white-space: nowrap; }
        .title { flex: 1; min-width: 0; }
        /* 副ボタン（docs/design-system/components/buttons.md） */
        .open {
            flex: none;
            background: var(--ui-white);
            border: 1px solid var(--ui-black-transparent);
            border-radius: 0.25rem;
            padding: 0.25rem 1rem;
            font-size: 0.875rem;
            font-weight: 600;
        }
        /* 今日の時間 */
        .today { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; padding: 1rem 1.125rem; margin: 0.5rem 0 1.25rem; }
        .today-text { flex: 1; min-width: 12rem; }
        .today-text small { display: block; font-size: 0.75rem; font-weight: bold; color: var(--looks-secondary); }
        .today-title { font-size: 1.25rem; font-weight: bold; }
        /* 主ボタン（ダイアログの主ボタンの形） */
        .primary {
            background: var(--looks-secondary);
            color: var(--ui-white);
            border-radius: 0.25rem;
            padding: 0.75rem 1rem;
            font-weight: 600;
            white-space: nowrap;
        }
        .layout { display: grid; gap: 1rem; }
        .others-label { font-weight: bold; margin: 0 0 var(--space); }
        /* レッスンを開くリンク（副ボタンの形）と、スマホで開いたときの添え書き */
        .lesson { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.75rem; margin: 0 0 1rem; text-wrap: pretty; }
        .lesson a {
            background: var(--ui-white);
            border: 1px solid var(--ui-black-transparent);
            border-radius: 0.25rem;
            padding: 0.5rem 1rem;
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--looks-secondary);
            white-space: nowrap;
        }
        .lesson a:hover { border-color: var(--looks-secondary); }
        .lesson small { font-size: 0.75rem; }
        .has-today .layout { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
        .has-today .row { min-height: 2.25rem; padding-top: 0.125rem; padding-bottom: 0.125rem; }
        .has-today .open { display: none; }
        .has-today .intro { display: none; }
        /* ワークシートの 1 ページ目の見本 */
        .preview { background: #525659; border-radius: var(--space); padding: var(--space); min-height: 18rem; }
        .preview object { display: block; width: 100%; height: 100%; min-height: 17rem; border: 0; background: var(--ui-white); }
        .preview a { color: var(--ui-white); }
        @media (max-width: 43.75rem) {
            main { padding: 1rem; }
            .has-today .layout { grid-template-columns: minmax(0, 1fr); }
            .preview { display: none !important; }
            .menu-bar .label { display: none; }
        }`;

// 今日の時間を出す。# の値は、ページにある時間の名前と同じときだけ使う（文字はページに書き込まない）
const SCRIPT = `
        (function () {
            var today = document.getElementById('today');
            var todayTitle = today.querySelector('.today-title');
            var todayOpen = today.querySelector('.primary');
            var othersLabel = document.getElementById('others-label');
            var preview = document.getElementById('preview');
            var previewObject = preview.querySelector('object');
            var previewLink = preview.querySelector('a');
            var rows = Array.prototype.slice.call(document.querySelectorAll('[data-time]'));
            function show() {
                var name = '';
                try {
                    name = decodeURIComponent(location.hash.slice(1));
                } catch (e) {
                    name = '';
                }
                var hit = null;
                rows.forEach(function (row) {
                    var on = row.getAttribute('data-time') === name;
                    row.hidden = on;
                    if (on) hit = row;
                });
                document.body.classList.toggle('has-today', !!hit);
                today.hidden = !hit;
                othersLabel.hidden = !hit;
                var link = hit && hit.querySelector('a');
                preview.hidden = !link;
                if (!hit) return;
                todayTitle.textContent =
                    hit.querySelector('.number').textContent + ' ' + hit.querySelector('.title').textContent;
                todayOpen.hidden = !link;
                if (!link) return;
                var href = link.getAttribute('href');
                todayOpen.setAttribute('href', href);
                todayOpen.textContent = hit.getAttribute('data-open-label');
                previewObject.setAttribute('data', href + '#page=1&view=FitH');
                previewLink.setAttribute('href', href);
            }
            window.addEventListener('hashchange', show);
            show();
        })();`;

/**
 * 時間の 1 行を作る。
 * @param {object} time - 目録の時間（`name`・`title`・`hours`・`files`）。
 * @param {number} first - その時間が単元の何時間めから始まるか。
 * @returns {string} HTML。
 */
const renderTime = (time, first) => {
    const file = time.files.find((f) => f.audience === 'student');
    const label = file ? OPEN_LABELS[file.kind] || DEFAULT_OPEN_LABEL : DEFAULT_OPEN_LABEL;
    const inner = [
        `<span class="number">${numberLabel(first, time.hours)}</span>`,
        `<span class="title">${escapeHtml(time.title)}</span>`,
        file ? '<span class="open" aria-hidden="true">開く</span>' : '',
    ].join('');
    const body = file
        ? `<a class="row" href="${escapeHtml(`${time.name}/${file.file}`)}">${inner}</a>`
        : `<div class="row">${inner}</div>`;
    return `                <li class="item" data-time="${escapeHtml(time.name)}" data-open-label="${escapeHtml(label)}">${body}</li>`;
};

/**
 * 単元のレッスンを開くリンクを作る（`site.json` の `lessons`）。行き先は変わらない URL の `?lesson=<コース id>`
 * （docs/lessons/README.md の「レッスンを URL で開く」）。スマホの幅ではレッスンが開かないので、添え書きを付ける。
 * @param {object} unit - 目録の単元。
 * @param {object} site - `assignments/src/pages/site.json`。
 * @returns {string} HTML（レッスンの無い単元では空）。
 */
const renderLesson = (unit, site) => {
    const lesson = (site.lessons || []).find((l) => l.unit === unit.name);
    if (!lesson) return '';
    const href = `../../?lesson=${encodeURIComponent(lesson.course)}`;
    return `
        <p class="lesson" data-lesson="${escapeHtml(lesson.course)}"><a href="${escapeHtml(href)}">レッスンでスモウルビーを試す</a><small>${escapeHtml(site.lessonNote)}</small></p>`;
};

/**
 * 単元の入口のページを作る。
 * @param {object} unit - 目録（index.json）の `units` の 1 つ。
 * @param {object} site - 学校の種類の説明（`assignments/src/pages/site.json`）。題名と説明の語に使う。
 * @returns {string} HTML。
 */
export const renderUnitPage = (unit, site) => {
    let first = 1;
    const rows = unit.times.map((time) => {
        const row = renderTime(time, first);
        first += time.hours;
        return row;
    });
    const title = escapeHtml(unit.title);
    const url = `https://smalruby.app/assignments/${unit.name}/`;
    const school = site.schools.find((s) => s.type === unit.schoolType);
    const { title: pageTitle, description } = studentText(school, unit);
    return `<!DOCTYPE html>
<html lang="ja">
<head>
    ${gtm.PLACEHOLDER}
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(pageTitle)}</title>
    <meta name="description" content="${escapeHtml(description)}">
    <link rel="canonical" href="${escapeHtml(url)}">
${seoMeta({ title: pageTitle, description, url }).replace(/^/gm, '    ')}
    <link rel="shortcut icon" href="../../static/favicon.ico">
    <style>${STYLE}
    </style>
</head>
<body>
    <header class="menu-bar">
        <a class="logo" href="../../">Smalruby</a>
        <span class="label">標準課題</span>
        <span class="unit">${title}</span>
    </header>
    <main data-unit="${escapeHtml(unit.name)}">
        <section class="today item selected" id="today" hidden>
            <div class="today-text"><small>今日</small><span class="today-title"></span></div>
            <a class="primary"></a>
        </section>
        <div class="intro">
            <h1>${title}</h1>
            <p class="sub">時間を押すと、ワークシートが開きます。</p>
        </div>${renderLesson(unit, site)}
        <div class="layout">
            <div>
                <p class="others-label" id="others-label" hidden>ほかの時間</p>
                <ol class="hours">
${rows.join('\n')}
                </ol>
            </div>
            <div class="preview" id="preview" hidden>
                <object type="application/pdf" title="ワークシートの 1 ページ目"><a>ワークシートを開く</a></object>
            </div>
        </div>
    </main>
    <script>${SCRIPT}
    </script>
</body>
</html>
`;
};

/**
 * 目録の単元ごとに、`<単元>/index.html` を書く。
 * @param {string} root - assignments/ のパス。
 * @returns {Array<string>} 書いたファイル。
 */
export const writeUnitPages = (root) => {
    const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
    const site = JSON.parse(fs.readFileSync(path.join(root, 'src', 'pages', 'site.json'), 'utf8'));
    return index.units.map((unit) => {
        const file = path.join(root, unit.name, 'index.html');
        fs.writeFileSync(file, renderUnitPage(unit, site));
        return file;
    });
};

// コマンドとして動かしたときだけ書く（テストは renderUnitPage だけを読む。import.meta は jest の変換で使えない）
if (process.argv[1] && path.basename(process.argv[1]) === 'unit-page.mjs') {
    const root = process.argv[2];
    if (!root) {
        console.error('usage: node assignments/src/unit-page.mjs <assignments dir>');
        process.exit(1);
    }
    writeUnitPages(root).forEach((file) => console.log(`wrote ${file}`));
}
