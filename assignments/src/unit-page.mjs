// 生徒向けの単元の入口（assignments/<単元>/index.html）を、目録（assignments/index.json）から作る。
//
//     node assignments/src/unit-page.mjs assignments
//
// - 目録の単元ごとに 1 ページ。単元を足せば、ページも増える。
// - ページには、その単元の生徒用の資料（student/）だけを並べる。先生用・ほかの単元・先生向けの入口へはリンクしない。
// - 時間の行を押すと、その時間の生徒用の資料（ワークシートの PDF）が開く。行の右の［やってみる］は、その時間の
//   assignment.json の lessons から開くレッスンを、新しいタブのエディタで開く（レッスンの無い時間はエディタだけを開く）。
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

// 今日の時間の資料のボタンの文言（資料の種類ごと）と、行の右の短い文言
const OPEN_LABELS = {
    worksheet: 'ワークシートを開く',
    map: 'スモウルビーの地図を開く',
};
const DEFAULT_OPEN_LABEL = '資料を開く';
// 行の右のボタンの文言（[名前, すること]）。押すと何が起きるかが分かるよう、動詞まで書く。スマホでは 2 行に分けて出す
const SHORT_LABELS = {
    worksheet: ['ワークシート', 'を開く'],
    map: ['地図', 'を開く'],
};
const DEFAULT_SHORT_LABEL = ['資料', 'を開く'];
// レッスンのある時間も無い時間も同じ文言。生徒に見せるのは道具の名前ではなく、「やってみるかどうか」
const TRY_LABEL = 'やってみる';
const labelHtml = (parts) => parts.map((part) => `<span>${part}</span>`).join('');

// エディタ（単元の入口から見た smalruby.app の / ）。相対にして、ブランチのプレビューでも同じ所を開く
const EDITOR_HREF = '../../';

/**
 * 時間の lessons（assignment.json）から、入口で開くレッスンを決める。最初のコースの最初のレッスンで、
 * チャレンジがあればその最初のチャレンジ（クラス管理の標準課題と同じく、最初のコースだけを使う）。
 * @param {Array<object>} [refs] - assignment.json の `lessons`。
 * @returns {?{course: string, lesson: string, challenge: ?string, path: string}} 開くもの。無ければ null。
 */
export const lessonTarget = (refs) => {
    const ref = (refs || [])[0];
    if (!ref || !ref.course || !(ref.lessons || [])[0]) return null;
    const lesson = ref.lessons[0];
    const challenge = (ref.challenges || [])[0] || null;
    return {
        course: ref.course,
        lesson,
        challenge,
        path: [ref.course, lesson, challenge].filter(Boolean).join('/'),
    };
};

/**
 * 開くレッスンの名前（「コース › レッスン › チャレンジ」）。名前の表に無いものは null（名前を出さない）。
 * @param {?object} target - lessonTarget の結果。
 * @param {object} names - lesson-names.json。
 * @returns {?string} 名前。
 */
const lessonName = (target, names) => {
    if (!target) return null;
    const parts = [
        names.courses?.[target.course],
        names.lessons?.[target.lesson],
        ...(target.challenge ? [names.challenges?.[target.challenge]] : []),
    ];
    return parts.every(Boolean) ? parts.join(' › ') : null;
};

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
        /* 行の左（番号と題）を押すとワークシート */
        .row-link { flex: 1; min-width: 0; display: flex; align-items: center; gap: 0.875rem; align-self: stretch; }
        .buttons { flex: none; display: flex; gap: var(--space); }
        /* 副ボタン（docs/design-system/components/buttons.md） */
        .open {
            flex: none;
            /* 文言が違っても幅をそろえ、どの行でも同じ位置に並べる */
            width: 10rem;
            text-align: center;
            background: var(--ui-white);
            border: 1px solid var(--ui-black-transparent);
            border-radius: 0.25rem;
            padding: 0.25rem 0.5rem;
            font-size: 0.875rem;
            font-weight: 600;
            white-space: nowrap;
        }
        a.open:hover { border-color: var(--looks-secondary); color: var(--looks-secondary); }
        .open.lesson { color: var(--looks-secondary); }
        /* 今日の時間 */
        .today { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; padding: 1rem 1.125rem; margin: 0.5rem 0 1rem; }
        .today-text { flex: 1; min-width: 12rem; }
        .today-text small { display: block; font-size: 0.75rem; font-weight: bold; color: var(--looks-secondary); }
        .today-title { font-size: 1.25rem; font-weight: bold; }
        .today-lesson { display: block; font-size: 0.8125rem; margin-top: 0.125rem; }
        .today-buttons { display: flex; flex-wrap: wrap; gap: var(--space); }
        /* 主ボタン（ダイアログの主ボタンの形） */
        .primary {
            background: var(--looks-secondary);
            color: var(--ui-white);
            border-radius: 0.25rem;
            padding: 0.75rem 1rem;
            font-weight: 600;
            white-space: nowrap;
        }
        /* 副ボタン（主ボタンの横。同じ高さ） */
        .secondary {
            background: var(--ui-white);
            border: 1px solid var(--ui-black-transparent);
            border-radius: 0.25rem;
            padding: 0.6875rem 1rem;
            font-weight: 600;
            white-space: nowrap;
        }
        .layout { display: grid; gap: 1rem; }
        .others-label { font-weight: bold; margin: 0 0 var(--space); }
        /* レッスンを開くリンク（副ボタンの形）と、スマホで開いたときの添え書き */
        .lesson-unit { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.75rem; margin: 0 0 1rem; text-wrap: pretty; }
        .lesson-unit a {
            background: var(--ui-white);
            border: 1px solid var(--ui-black-transparent);
            border-radius: 0.25rem;
            padding: 0.5rem 1rem;
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--looks-secondary);
            white-space: nowrap;
        }
        .lesson-unit a:hover { border-color: var(--looks-secondary); }
        .lesson-unit small { font-size: 0.75rem; }
        /* 広い画面では題名の右に置き、8 時間の単元でも時間の列がスクロールせずに見えるようにする */
        @media (min-width: 62.5rem) {
            .head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
            .head .lesson-unit { flex: none; flex-direction: column; align-items: flex-end; row-gap: 0.125rem; margin-bottom: 0.5rem; }
        }
        .has-today .layout { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); }
        .has-today .row { min-height: 2.25rem; padding-top: 0.125rem; padding-bottom: 0.125rem; }
        .has-today .row, .has-today .row-link { gap: 0.625rem; font-size: 0.875rem; }
        .has-today .open.ws { display: none; }
        .has-today .open { width: 8.5rem; padding: 0.125rem 0.25rem; font-size: 0.8125rem; }
        .has-today .intro { display: none; }
        /* 今日の箱に「レッスンを開く」があるので、単元のレッスンのボタンは重ねて出さない */
        .has-today .lesson-unit { display: none; }
        /* ワークシートの 1 ページ目の見本 */
        .preview { background: #525659; border-radius: var(--space); padding: var(--space); min-height: 18rem; }
        .preview object { display: block; width: 100%; height: 100%; min-height: 17rem; border: 0; background: var(--ui-white); }
        .preview a { color: var(--ui-white); }
        /* スマホ（縦は幅 700px 未満・横は高さ 480px 未満）: 見本を出さず 1 列 */
        @media (max-width: 43.75rem), (max-height: 30rem) {
            main { padding: 0.75rem; }
            h1 { font-size: 1.25rem; }
            .has-today .layout { grid-template-columns: minmax(0, 1fr); }
            .preview { display: none !important; }
            /* 「第 N 時」を題の上に置き、ボタンは同じ段の右に置く（題の下にボタンだけの段を作らない） */
            .row, .has-today .row { height: 100%; gap: var(--space); padding: 0.25rem 0.375rem 0.25rem 0.75rem; }
            .row-link, .has-today .row-link { flex-direction: column; justify-content: center; align-items: flex-start; gap: 0; }
            .number { min-width: 0; font-size: 0.75rem; line-height: 1.4; }
            .title { flex: none; max-width: 100%; font-size: 0.875rem; line-height: 1.35; text-wrap: pretty; }
            .buttons { gap: 0.375rem; }
            /* 指で押せる高さ（44px）にする */
            .open, .has-today .open { display: inline-flex; flex-direction: column; justify-content: center; align-items: center; width: 5.5rem; min-height: 2.75rem; padding: 0; font-size: 0.75rem; line-height: 1.3; }
            .has-today .open.ws { display: none; }
            .today { gap: var(--space); padding: 0.625rem 0.75rem; margin: 0.25rem 0 0.75rem; }
            .today-title { font-size: 1.125rem; line-height: 1.35; }
            .today-lesson { font-size: 0.75rem; text-wrap: pretty; }
            .primary, .secondary { display: inline-flex; justify-content: center; align-items: center; min-height: 2.75rem; padding: 0 0.75rem; font-size: 0.875rem; }
        }
        @media (max-width: 43.75rem) {
            .menu-bar .label { display: none; }
        }
        /* スマホの縦向き: 「今日」の 2 つのボタンを横に並べる */
        @media (max-width: 35rem) {
            .today-buttons { width: 100%; flex-wrap: nowrap; }
            .primary, .secondary { flex: 1 1 auto; padding: 0 0.25rem; }
        }
        /* スマホの横向き: 高さが足りないので、時間を 2 列に並べ、題名とボタンを 1 段にする */
        @media (max-height: 30rem) and (min-width: 35rem) and (orientation: landscape) {
            .menu-bar { height: 2.25rem; }
            main { padding: 0.5rem 0.75rem; }
            .hours { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.375rem; }
            .row, .has-today .row { padding-top: 0.125rem; padding-bottom: 0.125rem; }
            .title { font-size: 0.8125rem; line-height: 1.3; }
            .head { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; margin-bottom: 0.375rem; }
            /* 単元の名前は上の帯に出ているので、題名は読み上げにだけ残す */
            h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
            .sub { font-size: 0.75rem; margin: 0; }
            .head .lesson-unit { flex: none; flex-flow: row-reverse; gap: var(--space); margin: 0; }
            .head .lesson-unit small { max-width: 14em; line-height: 1.3; }
            .today { padding: 0.375rem 0.75rem; margin: 0.25rem 0 0.5rem; }
            .today-text small { display: inline; margin-right: 0.5em; }
            .others-label { font-size: 0.875rem; margin-bottom: 0.125rem; }
        }`;

// 今日の時間を出す。# の値は、ページにある時間の名前と同じときだけ使う（文字はページに書き込まない）
const SCRIPT = `
        (function () {
            var today = document.getElementById('today');
            var todayTitle = today.querySelector('.today-title');
            var todayLesson = today.querySelector('.today-lesson');
            var todayMain = today.querySelector('.primary');
            var todayOpen = today.querySelector('.secondary');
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
                var link = hit && hit.querySelector('a.row-link');
                preview.hidden = !link;
                if (!hit) return;
                todayTitle.textContent =
                    hit.querySelector('.number').textContent + ' ' + hit.querySelector('.title').textContent;
                var lesson = hit.querySelector('a.lesson');
                var lessonName = hit.getAttribute('data-lesson-name');
                todayMain.setAttribute('href', lesson.getAttribute('href'));
                todayLesson.textContent = lessonName ? 'レッスン: ' + lessonName : '';
                todayLesson.hidden = !lessonName;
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
 * @param {?object} target - その時間に開くレッスン（lessonTarget の結果）。
 * @param {?string} name - そのレッスンの名前。
 * @returns {string} HTML。
 */
const renderTime = (time, first, target, name) => {
    const file = time.files.find((f) => f.audience === 'student');
    const label = file ? OPEN_LABELS[file.kind] || DEFAULT_OPEN_LABEL : DEFAULT_OPEN_LABEL;
    const href = file ? escapeHtml(`${time.name}/${file.file}`) : '';
    const text = [
        `<span class="number">${numberLabel(first, time.hours)}</span>`,
        `<span class="title">${escapeHtml(time.title)}</span>`,
    ].join('');
    const left = file ? `<a class="row-link" href="${href}">${text}</a>` : `<span class="row-link">${text}</span>`;
    const lessonHref = target ? `${EDITOR_HREF}?lesson=${escapeHtml(target.path)}` : EDITOR_HREF;
    const buttons = [
        // 行の左と同じ所へ行くので、Tab と読み上げでは飛ばす（行の左で開ける）
        file
            ? `<a class="open ws" href="${href}" tabindex="-1" aria-hidden="true">${labelHtml(SHORT_LABELS[file.kind] || DEFAULT_SHORT_LABEL)}</a>`
            : '',
        `<a class="open lesson" href="${lessonHref}" target="_blank" rel="noopener" aria-label="${TRY_LABEL}: ${numberLabel(first, time.hours)} ${escapeHtml(time.title)}">${TRY_LABEL}</a>`,
    ].join('');
    const attrs = [
        `data-time="${escapeHtml(time.name)}"`,
        `data-open-label="${escapeHtml(label)}"`,
        target ? `data-lesson="${escapeHtml(target.path)}"` : '',
        name ? `data-lesson-name="${escapeHtml(name)}"` : '',
    ]
        .filter(Boolean)
        .join(' ');
    return `                <li class="item" ${attrs}><div class="row">${left}<span class="buttons">${buttons}</span></div></li>`;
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
        <p class="lesson-unit" data-lesson="${escapeHtml(lesson.course)}"><a href="${escapeHtml(href)}" target="_blank" rel="noopener">レッスンでスモウルビーを試す</a><small>${escapeHtml(site.lessonNote)}</small></p>`;
};

/**
 * 単元の入口のページを作る。
 * @param {object} unit - 目録（index.json）の `units` の 1 つ。
 * @param {object} site - 学校の種類の説明（`assignments/src/pages/site.json`）。題名と説明の語に使う。
 * @param {object} [lessons] - 時間の名前 → その時間の assignment.json の `lessons`（readUnitLessons）。
 * @param {object} [names] - レッスンの名前の表（lesson-names.json・readLessonNames）。
 * @returns {string} HTML。
 */
export const renderUnitPage = (unit, site, lessons = {}, names = {}) => {
    let first = 1;
    const rows = unit.times.map((time) => {
        const target = lessonTarget(lessons[time.name]);
        const row = renderTime(time, first, target, lessonName(target, names));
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
            <div class="today-text"><small>今日</small><span class="today-title"></span><span class="today-lesson" hidden></span></div>
            <div class="today-buttons">
                <a class="primary" target="_blank" rel="noopener">${TRY_LABEL}</a>
                <a class="secondary"></a>
            </div>
        </section>
        <div class="head">
        <div class="intro">
            <h1>${title}</h1>
            <p class="sub">今日の時間の［やってみる］を押しましょう。スモウルビーが新しいタブで開きます。</p>
        </div>${renderLesson(unit, site)}
        </div>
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
 * 単元の時間ごとの `lessons`（各時間の assignment.json）を読む。
 * @param {string} root - assignments/ のパス。
 * @param {object} unit - 目録の単元。
 * @returns {object} 時間の名前 → `lessons`。
 */
export const readUnitLessons = (root, unit) =>
    Object.fromEntries(
        unit.times.map((time) => {
            const meta = JSON.parse(fs.readFileSync(path.join(root, unit.name, time.name, 'assignment.json'), 'utf8'));
            return [time.name, meta.lessons || []];
        }),
    );

/**
 * レッスンの名前の表（このスクリプトの隣の lesson-names.json）を読む。
 * 公開スクリプトは別の置き場の目録にも書くので、目録の置き場ではなく、原本の置き場から読む。
 * @param {string} srcDir - assignments/src/ のパス。
 * @returns {object} 名前の表。
 */
export const readLessonNames = (srcDir) => JSON.parse(fs.readFileSync(path.join(srcDir, 'lesson-names.json'), 'utf8'));

/**
 * 目録の単元ごとに、`<単元>/index.html` を書く。
 * @param {string} root - assignments/ のパス。
 * @param {object} names - レッスンの名前の表（readLessonNames）。
 * @returns {Array<string>} 書いたファイル。
 */
export const writeUnitPages = (root, names) => {
    const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
    const site = JSON.parse(fs.readFileSync(path.join(root, 'src', 'pages', 'site.json'), 'utf8'));
    return index.units.map((unit) => {
        const file = path.join(root, unit.name, 'index.html');
        fs.writeFileSync(file, renderUnitPage(unit, site, readUnitLessons(root, unit), names));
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
    writeUnitPages(root, readLessonNames(path.dirname(path.resolve(process.argv[1])))).forEach((file) => console.log(`wrote ${file}`));
}
