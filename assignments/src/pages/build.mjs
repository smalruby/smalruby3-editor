// Build the teachers' pages of the standard assignments from the catalog (CC0).
//
//   node assignments/src/pages/build.mjs           write the pages
//   node assignments/src/pages/build.mjs --check   fail when a page on disk differs from the catalog
//
// Pages (relative to assignments/):
//   index.html                  the entrance for teachers (an introduction of Smalruby, the editor and the first lesson)
//   <school type>/index.html    es / jhs / hs: the units, the upcoming units, the lesson courses of the grades
//                               (or the editor when no course fits) and the comparison with other materials
//   <unit>/teacher/index.html   the unit for teachers: the files of each time, the rubric and the URL for students
//
// The pages follow the classroom design system (docs/classroom/ui-ux.md and
// docs/design-system/components/buttons.md "クラス管理のボタン"). The headings and the order come from
// the catalog (index.json, unit.json, assignment.json); the school types come from site.json and the
// comparison with other materials from others.json, and the ties to the course of study from
// course-of-study.json. See docs/standard-assignments/README.md.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { qrSvg } from "./qrcode.mjs";
import { seoMeta } from "../../../scripts/seo/meta.mjs";
import {
    entranceText,
    fileLabel,
    jsonLdScript,
    learningResource,
    schoolText,
    teacherText,
} from "../search.mjs";
import editions from "../editions.cjs";
import gtm from "../../../school/src/gtm.cjs";

// GTM の置き場。ビルドのコピー（webpack.config.js のマーカー `standard assignments`）が GTM のスニペットに置きかえる
const GTM_PLACEHOLDER = gtm.PLACEHOLDER;

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../..");

const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(...p), "utf8"));

export const esc = (s) =>
    String(s).replace(
        /[&<>"']/g,
        (c) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
            })[c],
    );

// The external link icon of the editor (components/external-link-icon). "↗" is not used.
export const EXT =
    '<span class="ext" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor"' +
    ' stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" focusable="false">' +
    '<path d="M12.5 9v3.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1H7"/><path d="M10 2.5h3.5V6"/>' +
    '<path d="M13.5 2.5 7.5 8.5"/></svg></span><span class="vh">（新しいタブで開きます）</span>';

export const extLink = (href, text, cls = "") =>
    `<a${cls ? ` class="${cls}"` : ""} href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}${EXT}</a>`;

// Labels of the other formats of a file (files[].alternates) by audience. The teacher's slides hold the answers,
// so the label says so (a teacher must not hand them out instead of the student's)
const FORMAT_LABELS = {
    pptx: {
        student: "スライド（.pptx）",
        teacher: "記入例のスライド（.pptx）",
    },
};
const formatLabel = (f, a) =>
    (FORMAT_LABELS[a.format] || {})[f.audience] || a.file;

// The use guide (guide/src/build.mjs) and the school setup pages (school/src/build.mjs) import this CSS too.
// After changing it, rebuild them as well: node guide/src/build.mjs && node school/src/build.mjs
export const STYLE = `
:root{--text:#575E75;--action:#3373CC;--action-dark:#2F6ABC;--border:rgba(0,0,0,.15);--bg:#F9F9F9}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:#fff;color:var(--text);font:14px/1.6 "Helvetica Neue",Helvetica,Arial,"Hiragino Kaku Gothic ProN","Noto Sans JP",Meiryo,sans-serif;overflow-wrap:anywhere}
a{color:var(--action)}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ext{display:inline-flex;align-items:center;white-space:nowrap}.ext::before{content:"\\2060"}
.ext svg{width:1em;height:1em;margin-left:.25em}
.head{min-height:50px;background:#855CD6;color:#fff;display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px;padding:8px 20px}
.head a{color:#fff;text-decoration:none}.head a:hover{text-decoration:underline}
.head .back{white-space:nowrap}.head .sep{width:1px;height:22px;background:rgba(255,255,255,.45)}
.head .crumb{font-size:15px}.head .crumb b{font-weight:700}
main{max-width:1200px;margin:0 auto;padding:24px 48px 32px}
h1{font-size:22px;font-weight:700;margin:0;line-height:1.3}
h2{font-size:17px;font-weight:700;margin:24px 0 8px}
.lbl{font-size:12px}.lead{margin:8px 0 0;max-width:52em}
.title{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px 16px}
.actions{display:flex;align-items:flex-start;flex-wrap:wrap;gap:8px 12px}
.lesson{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-wrap:pretty}
.try .lbl{text-wrap:pretty}
.btn{display:inline-flex;align-items:center;gap:.25rem;min-height:36px;padding:0 1rem;border-radius:4px;font-weight:700;font-size:14px;white-space:nowrap;text-decoration:none}
.btn:focus-visible,.tab:focus-visible{outline:2px solid var(--action);outline-offset:2px}
.primary{background:var(--action);border:1px solid var(--action-dark);color:#fff}.primary:hover{background:var(--action-dark)}
.secondary{background:#fff;border:1px solid var(--border);color:var(--action)}
.secondary:hover,.text:hover{background:var(--bg);color:var(--action-dark)}
.text{color:var(--action);padding:0 .625rem}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:.875rem;margin:16px 0}
.card{border:1px solid var(--border);border-radius:.5rem;background:#fff;overflow:hidden;display:flex;flex-direction:column}
.band{min-height:4rem;padding:.5rem .875rem;color:#fff;display:flex;flex-direction:column;justify-content:center}
.band b{font-size:17px;font-weight:700;line-height:1.3}.band span{font-size:12px}
.card.big .band{min-height:5.5rem}.card.big .band b{font-size:22px}
.card-body{padding:.6rem .875rem;flex:1}.card-body p{margin:0 0 4px}
.card-foot{border-top:1px solid var(--border);padding:4px 6px;display:flex;flex-wrap:wrap;gap:2px}
.card-foot .btn{min-height:32px}
.card-foot .lesson .lbl{padding:0 0 4px .625rem}
.info{border:1px solid var(--border);border-radius:.5rem;padding:10px 16px;display:flex;flex-wrap:wrap;gap:6px 20px;align-items:center;margin:16px 0}
.info b{font-weight:700}.info .name{color:var(--action)}
.pill{display:inline-block;font-size:12px;font-weight:700;border-radius:999px;padding:1px 8px;background:#E9F1FC;color:var(--action-dark)}
.scroll{position:relative;overflow-x:auto;border:1px solid var(--border);border-radius:.5rem}
table{border-collapse:collapse;width:100%;background:#fff}
th{font-size:12px;font-weight:700;text-align:left;padding:8px 10px;border-bottom:1px solid var(--border);background:var(--bg)}
td{padding:8px 10px;border-bottom:1px solid rgba(0,0,0,.08);vertical-align:top}
tr:last-child td{border-bottom:0}
.c{text-align:center}.nowrap{white-space:nowrap}.detail{display:block;font-size:12px}tr.self td{background:#F0F4FB;font-weight:700}
td a{font-weight:700;white-space:nowrap}
.flow{font-size:12px;margin-top:2px}
.tabs{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--border);margin:16px 0}
.tab{padding:8px 14px;font-weight:700;color:var(--text);text-decoration:none;border-bottom:3px solid transparent;margin-bottom:-1px;white-space:nowrap}
.tab[aria-selected="true"]{color:var(--action);border-color:var(--action)}
.panel>h2:first-child{margin-top:0}
.share{display:flex;flex-wrap:wrap;gap:16px 24px;align-items:flex-start}
.share .url{font:700 17px/1.4 Menlo,Consolas,monospace;margin:4px 0 8px}
.qr{border:1px solid var(--border);border-radius:.5rem;padding:8px;background:#fff;line-height:0}
code{font-family:Menlo,Consolas,monospace}
.sources{font-size:12px;margin:6px 0 0;padding-left:1.2em}
footer{max-width:1200px;margin:0 auto;padding:0 48px 24px;font-size:12px}
@media (max-width:620px){main{padding:16px}footer{padding:0 16px 16px}.head{padding:8px 12px}.head .sep{display:none}.card.big .band{min-height:4rem}}
@media (max-width:620px){.actions .lesson .btn{white-space:normal;padding-top:6px;padding-bottom:6px}}
@media (max-width:620px){#times table,#times tbody,#times tr,#times td{display:block}#times tr:first-child{display:none}
#times tr{display:grid;grid-template-columns:auto 1fr;column-gap:10px;padding:8px 10px;border-bottom:1px solid rgba(0,0,0,.08)}
#times tr:last-child{border-bottom:0}#times td{padding:0;border:0}#times td:nth-child(n+3){grid-column:2;font-size:13px}
#times td:nth-child(3)::before{content:"生徒用 ";font-size:12px}#times td:nth-child(4)::before{content:"先生用 ";font-size:12px}}
`;

// title and description come from ../search.mjs (the words teachers search with); head is extra tags such as JSON-LD
const page = ({
    depth,
    title,
    description,
    canonical,
    crumbs,
    body,
    script = "",
    head = "",
    style = "",
}) => {
    const up = "../".repeat(depth);
    const crumbHtml = crumbs
        .map((c, i) =>
            i === crumbs.length - 1
                ? `<b>${esc(c.text)}</b>`
                : `<a href="${c.href}">${esc(c.text)}</a>`,
        )
        .join(" › ");
    return `<!DOCTYPE html>
<!-- Built by assignments/src/pages/build.mjs from the catalog. Do not edit by hand. -->
<html lang="ja">
<head>
${GTM_PLACEHOLDER}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${seoMeta({ title, description, url: canonical })}
${head}<link rel="shortcut icon" href="${up}../static/favicon.ico">
<style>${STYLE}${style}</style>
</head>
<body>
<header class="head"><a class="back" href="${up}../">← スモウルビーに戻る</a><span class="sep" aria-hidden="true"></span><nav class="crumb" aria-label="パンくずリスト">${crumbHtml}</nav></header>
<main>
${body}
</main>
<footer>標準課題の資料は CC0 1.0 で公開しています。作っているのは NPO 法人 Rubyプログラミング少年団（<a href="https://smalruby.jp/">smalruby.jp</a>）です。</footer>
${script}</body>
</html>
`;
};

const gradeLabel = (school, grade) => `${school.gradePrefix}${grade}`;
const curriculumLabel = (curriculum) =>
    curriculum.map((c) => c.item).join("・");

// The notes of a unit (site.json notes): page-only guidance such as where to rent the robots. They are not
// part of the unit's versioned contents, so they live in site.json, not in unit.json.
// unit is one unit name, or a list when the editions of a unit share the same note.
// A note has one link, or a table of textbooks (textbooks: one row for each publisher, all in the same form).
// The table has no link: the pages behind the QR codes of a textbook are only for the students who use it.
const unitNotes = (site, u) =>
    (site.notes || []).filter((n) => [n.unit].flat().includes(u.name));
const renderTextbooks = (n) =>
    `<div class="textbooks" data-note="${esc(n.id)}"><b>${esc(n.title)}</b><p>${esc(n.text)}</p><table>
<thead><tr><th scope="col">教科書</th><th scope="col">章</th><th scope="col">ページ</th></tr></thead>
<tbody>
${n.textbooks
    .map(
        (t) =>
            `<tr><th scope="row">${esc(t.publisher)}<span>${esc(t.book)}</span></th><td>${esc(
                t.chapter,
            )}</td><td>${esc(t.pages)}</td></tr>`,
    )
    .join("\n")}
</tbody></table></div>`;
const renderLinkNote = (n) =>
    `<div class="info" data-note="${esc(n.id)}"><b>${esc(n.title)}</b><span>${esc(n.text)} ${extLink(
        n.link.href,
        n.link.text,
    )}</span></div>`;
const renderNote = (n) =>
    n.textbooks ? renderTextbooks(n) : renderLinkNote(n);
// The card does not link to the publishers: it only tells that the unit page has the table.
const renderShortNote = (n) =>
    `<p class="lbl" data-note="${esc(n.id)}">${esc(n.short)}${
        n.link ? ` ${extLink(n.link.href, n.link.text)}` : ""
    }</p>`;

// ---- the plan of a unit (site.json plans) ----

// How to run each hour (flows: time name → one line) and what to do when stuck (tips). Page-only guidance for
// teachers, not part of the unit's versioned contents (the same reason as the notes). A unit may have none: its
// teacher worksheets hold the notes of each page.
const unitPlan = (site, u) =>
    (site.plans || []).find((p) => p.unit === u.name) || {
        flows: {},
        tips: [],
    };
const renderTips = ({ tips }) =>
    tips.length
        ? `<div class="use"><h3>授業の進め方で困ったとき</h3><dl>${tips
              .map((t) => `<dt>${esc(t.title)}</dt><dd>${esc(t.text)}</dd>`)
              .join("")}</dl></div>\n`
        : "";

// ---- the ties to the course of study (course-of-study.json) ----

// Which items a unit teaches, and what is missing. Page-only guidance, not part of the unit's versioned
// contents (the same reason as the notes of site.json). names: the name of each item, for the unit card.
export const courseOfStudyOf = (courseOfStudy, u) => {
    const entry = courseOfStudy.units.find((c) => c.unit === u.name);
    if (!entry)
        throw new Error(
            `${u.name} is not in assignments/src/pages/course-of-study.json. Add its ties to the course of study.`,
        );
    // Without this the card would show "undefined" as the name
    const unnamed = u.curriculum.find((c) => !entry.names[c.item]);
    if (unnamed)
        throw new Error(
            `${u.name} has no name for ${unnamed.item} in assignments/src/pages/course-of-study.json.`,
        );
    return entry;
};
// The page of smalruby.jp that has every item of the school type
const courseOfStudyMap = (courseOfStudy, school) =>
    `${courseOfStudy.url}#${school.type}-now`;
const curriculumNames = (courseOfStudy, u) => {
    const { names } = courseOfStudyOf(courseOfStudy, u);
    return u.curriculum.map((c) => `${c.item} ${names[c.item]}`).join("・");
};
const renderCourseOfStudyInfo = (courseOfStudy, school) =>
    `<div class="info" data-course-of-study><b>学習指導要領とのつながり</b><span>どの項目を学べて、どこが足りないかを、項目ごとにまとめています。</span>${extLink(
        courseOfStudyMap(courseOfStudy, school),
        `${school.name}の対応を見る（smalruby.jp）`,
    )}</div>`;
// rows: the cells of each row, already in HTML
const renderCosTable = (heads, rows) =>
    `<div class="scroll"><table>
<tr>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr>
${rows
    .map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`)
    .join("\n")}
</table></div>`;
// The last tab of a unit page
const renderCourseOfStudy = (courseOfStudy, school, u) => {
    const c = courseOfStudyOf(courseOfStudy, u);
    const items = c.items.map((r) => [
        esc(r.item),
        esc(r.learn),
        `${esc(r.times)}${r.partial ? '<b class="part">一部だけ</b>' : ""}`,
    ]);
    const next = c.next.map((n) => [n.grade, n.learn, n.status].map(esc));
    return `<section class="panel cos" id="course-of-study" role="tabpanel"><h2>学習指導要領とのつながり</h2>
<p>${esc(c.source)}</p>
${renderCosTable(["項目", "学ぶこと", "この単元で学ぶ時間"], items)}
<p><b>補ってほしいこと:</b> ${esc(c.supplement)}</p>
<details><summary>告示の文を見る</summary><dl class="kokuji">${c.kokuji
        .map((k) => `<dt>${esc(k.item)}</dt><dd>${esc(k.text)}</dd>`)
        .join("")}</dl></details>
<h3>次の学習指導要領（2026年12月の答申）では</h3>
<p class="lbl">答申にある学習の例と見くらべました。告示で変わることがあります。</p>
${renderCosTable(["学年・科目", "学ぶこと", "この単元"], next)}
<p>${extLink(
        courseOfStudyMap(courseOfStudy, school),
        `${school.name}のほかの項目と、足りないところを見る（smalruby.jp）`,
    )}</p>
</section>`;
};

// The lesson course of a unit (site.json lessons). The link opens the editor with the stable URL
// ?lesson=<course id> (docs/lessons/README.md "レッスンを URL で開く"). A unit without a course shows no link.
// up is the path from the page to the editor ("../../" from a school type page, "../../../" from a unit page).
const unitLesson = (site, u) =>
    (site.lessons || []).find((l) => l.unit === u.name);
const lessonHref = (lesson, up) =>
    `${up}?lesson=${encodeURIComponent(lesson.course)}`;
// The text button on the unit card of a school type page (empty for a unit without a course). The note under
// the button is visible (a title only shows on hover, not on a phone), the same as on the unit page.
const renderCardLesson = (site, u, up) => {
    const lesson = unitLesson(site, u);
    return lesson
        ? `<div class="lesson"><a class="btn text" href="${esc(
              lessonHref(lesson, `${up}../`),
          )}">レッスンを開く</a><span class="lbl">${esc(site.lessonNote)}</span></div>`
        : "";
};

// ---- the lesson courses and the editor (site.json courses, entranceLesson, editorLinks) ----

// Grades are counted through (courses.js audience.grades): 3〜6 elementary, 7〜9 junior high, 10〜12 high school.
const gradeText = (g) =>
    g <= 6 ? `小${g}` : g <= 9 ? `中${g - 6}` : `高${g - 9}`;
const gradesText = ([from, to]) =>
    from === to ? gradeText(from) : `${gradeText(from)}〜${gradeText(to)}`;
const overlaps = ([a, b], [c, d]) => a <= d && c <= b;
// The courses for a school type: those whose grades overlap the grades of the school type (site.json schools grades).
const schoolCourses = (site, school) =>
    (site.courses || []).filter((c) => overlaps(c.grades, school.grades));

// The course cards of a school type page. Each opens the editor with ?lesson=<course id> (the first challenge
// stands out). The note tells that the lesson does not open on a phone.
const renderCourses = (site, school, courses) =>
    `<section class="try" id="lessons"><h2>レッスンですぐ試す</h2>
<p class="lbl">${esc(site.lessonNote)}</p>
<div class="cards">
${courses
    .map(
        (c) =>
            `<div class="card" data-course="${esc(c.course)}"><div class="band" style="background:${
                school.color
            }"><b>${esc(c.name)}</b><span>${esc(c.language)}・${esc(c.subject)}・${esc(
                gradesText(c.grades),
            )}</span></div><div class="card-foot"><a class="btn text" href="${esc(
                lessonHref(c, "../../"),
            )}" data-lesson="${esc(c.course)}">レッスンを開く</a></div></div>`,
    )
    .join("\n")}
</div>
</section>`;

// The page that leads the students of the school type to the courses (site.json schools studentGuide).
const renderStudentGuide = ({ studentGuide }) =>
    studentGuide
        ? `<div class="info" data-student-guide><b>生徒向けの案内</b><span>${esc(studentGuide.text)}</span><a href="${esc(
              studentGuide.href,
          )}">${esc(studentGuide.link)}</a></div>\n`
        : "";

// The editor links of a school type page without a course.
const renderEditor = (site) =>
    `<section class="try" id="editor"><h2>スモウルビーを開く</h2>
<p class="lbl">この学校の種類のレッスンは、まだありません。エディタを開いて、ブロック・Ruby・日本語の表記で書けます。</p>
<div class="actions">${site.editorLinks
        .map(
            (l) =>
                `<a class="btn secondary" href="../../${esc(l.query)}">${esc(l.text)}</a>`,
        )
        .join("")}</div>
</section>`;

// ---- the school year editions (docs/standard-assignments/README.md "年度版") ----

// One page is used on every day: the script in the page arranges the units on the day it is opened (in Japan),
// with the same rules as the classroom (../editions.cjs puts them into the page). Without the script every unit
// is in the list and only the guide to the previous edition is shown.
const { editionLinks } = editions.loadEditions(["editionLinks"]);
const LAST_DAY = "9999-12-31";
const yearLabel = (u) => `${u.schoolYear}年度版`;

// Not in STYLE, which the use guide and the school setup pages share
const EDITION_STYLE = `[hidden]{display:none!important}
.band .year{align-self:flex-start;margin-bottom:4px;padding:1px 8px;border-radius:999px;background:#fff;color:var(--action-dark);font-weight:700}
.previous{border:1px solid var(--border);border-radius:.5rem;margin:16px 0;padding:0 16px}.previous summary{cursor:pointer;color:var(--action);font-weight:700;min-height:44px;display:flex;align-items:center}
.previous summary::-webkit-details-marker{display:none}.previous summary::before{content:"▶";font-size:10px;margin-right:6px}.previous[open] summary::before{content:"▼"}
.previous p{margin:0}.edition{background:#E9F1FC;border-color:#9DBDEA}.edition a{font-weight:700}
.edition[data-newer]{margin-top:0}.title .lbl .pill{padding:0 8px;line-height:1.4}
`;

// The units of a page: the ones in front, and the closed "前の年度版" that the script fills on the day.
// The empty accordion is only on the pages of a school type with a newer edition.
const hasEditions = (catalog, school) =>
    catalog.units.some((u) => u.schoolType === school.type && u.replaces);
const renderUnits = (catalog, school, units, up) =>
    `<div data-editions><div class="cards">
${units.map((u) => renderUnitCard(catalog, school, u, up)).join("\n")}
</div>${
        hasEditions(catalog, school)
            ? `
<details class="previous" data-previous hidden><summary>前の年度版（<span data-count></span>）</summary>
<p>前の年度の教材です。このまま使えて、課題も作れます。</p>
<div class="cards"></div></details>`
            : ""
    }</div>`;

// The guides between the editions on a unit page. older: always (the edition this unit replaces).
// newer: hidden until the day a newer edition is in front; the script fills the link with the newest one.
const renderOlder = ({ index, units }, u) => {
    const { older } = editionLinks(index, u.name, LAST_DAY);
    if (!older) return "";
    const o = units.find((unit) => unit.name === older);
    return `<div class="info edition" data-older><span>${o.hours}時間の${esc(
        yearLabel(o),
    )}は、こちらにあります。</span><a href="../../${o.name}/teacher/">${esc(yearLabel(o))}のページを見る</a></div>\n`;
};
const renderNewer = ({ index }, u) =>
    editionLinks(index, u.name, LAST_DAY).newer
        ? `<div class="info edition" data-newer="${u.name}" hidden><span>これは${esc(
              yearLabel(u),
          )}です。</span><a href=""></a></div>\n`
        : "";

// At the end of the body, before the first paint, so that the cards do not move while the teacher looks
// The address of the guide is made from the unit in the catalog, not from the text of data-newer: CodeQL reports
// an attribute that flows into href ("DOM text reinterpreted as HTML").
const editionScript = (catalog, school) => {
    if (!hasEditions(catalog, school)) return "";
    const index = {
        units: catalog.index.units
            .filter((u) => u.schoolType === school.type)
            .map(({ name, schoolYear, replaces }) => ({
                name,
                schoolYear,
                replaces,
            })),
    };
    return `<script>
(function () {
${editions.editionsSource(["assignmentsDate", "arrangeUnits", "editionLinks"])}
var index = ${JSON.stringify(index).replace(/</g, "\\u003c")};
var date = assignmentsDate(location.search);
var arranged = arrangeUnits(index, date);
document.querySelectorAll('[data-editions]').forEach(function (box) {
    var previous = box.querySelector('[data-previous]');
    var put = function (units, cards) {
        units.forEach(function (u) {
            var card = box.querySelector("[data-unit='" + u.name + "']");
            if (card) cards.appendChild(card);
        });
        return cards.children.length;
    };
    var count = put(arranged.previous, previous.querySelector('.cards'));
    put(arranged.front, box.querySelector('.cards'));
    previous.querySelector('[data-count]').textContent = count;
    previous.hidden = count === 0;
});
var guide = document.querySelector('[data-newer]');
var newer = guide && editionLinks(index, guide.getAttribute('data-newer'), date).newer;
if (newer) {
    var unit = index.units.find(function (u) { return u.name === newer; });
    var link = guide.querySelector('a');
    link.href = '../../' + unit.name + '/teacher/';
    link.textContent = unit.schoolYear + '年度版のページを見る';
    guide.hidden = false;
}
})();
</script>
`;
};

// The card of a unit. The school type pages and the unit pages ("ほかの単元") show the same card.
// up is the path from the page to assignments/ ("../" from a school type page, "../../" from a unit page).
const renderUnitCard = ({ site, courseOfStudy }, school, u, up) =>
    `<div class="card" data-unit="${u.name}"><div class="band" style="background:${school.color}"><span class="year">${esc(
        yearLabel(u),
    )}</span><b>${esc(
        u.title,
    )}</b><span>${esc(gradeLabel(school, u.grade))}・${esc(u.subject)}・${
        u.hours
    }時間</span></div><div class="card-body"><p>${esc(u.description)}</p><p class="lbl">学習指導要領: ${esc(
        curriculumNames(courseOfStudy, u),
    )}</p>${unitNotes(site, u).map(renderShortNote).join("")}</div><div class="card-foot"><a class="btn text" href="${up}${
        u.name
    }/teacher/">単元のページ</a><a class="btn text" href="${up}${
        u.name
    }/teacher/#share">生徒に配るURL</a>${renderCardLesson(site, u, up)}</div></div>`;

const loadCatalog = (root) => {
    const index = readJson(root, "index.json");
    const site = readJson(HERE, "site.json");
    const others = readJson(HERE, "others.json");
    const courseOfStudy = readJson(HERE, "course-of-study.json");
    const units = index.units.map((entry) => {
        const unit = readJson(root, entry.name, "unit.json");
        const times = entry.times.map((t) => ({
            ...t,
            ...readJson(root, entry.name, t.name, "assignment.json"),
        }));
        return { ...entry, description: unit.description, times };
    });
    return { index, site, others, courseOfStudy, units };
};

// ---- the entrance ----

// The entrance opens the editor and the first lesson (site.json entranceLesson).
const renderTry = (site) => {
    const lesson = site.courses.find((c) => c.course === site.entranceLesson);
    return `<section class="try" id="try"><h2>スモウルビーを試す</h2>
<div class="actions"><a class="btn secondary" href="../">エディタを開く</a><div class="lesson"><a class="btn secondary" href="${esc(
        lessonHref(lesson, "../"),
    )}" data-lesson="${esc(lesson.course)}">レッスン「${esc(lesson.name)}」を開く</a><span class="lbl">${esc(
        site.lessonNote,
    )}</span></div></div>
</section>`;
};

const renderTop = ({ index, site, units }) => {
    const cards = site.schools
        .map((s) => {
            const count = units.filter((u) => u.schoolType === s.type).length;
            const upcoming = index.upcoming.filter(
                (u) => u.schoolType === s.type,
            ).length;
            const counts = [
                count ? `${count}単元` : "",
                upcoming ? `準備中 ${upcoming}` : "",
            ]
                .filter(Boolean)
                .join("・");
            return `<div class="card big" data-school="${s.type}"><div class="band" style="background:${s.color}"><b>${esc(
                s.name,
            )}</b><span>${esc(s.courseOfStudy)}</span></div><div class="card-body"><p>${esc(
                s.lead,
            )}</p><p class="lbl">${esc(counts)}</p></div><div class="card-foot"><a class="btn text" href="${
                s.type
            }/">${esc(s.name)}の単元を見る</a></div></div>`;
        })
        .join("\n");
    const features = site.features
        .map(
            (f) =>
                `<span><b class="name">${esc(f.name)}</b> ${esc(f.text)}</span>`,
        )
        .join("");
    const body = `<div class="title"><h1>標準課題</h1></div>
<p class="lead">${esc(site.intro)}</p>
<div class="cards">
${cards}
</div>
<div class="info"><b>スモウルビーでできること</b>${features}</div>
${renderTry(site)}`;
    return page({
        depth: 0,
        ...entranceText(site),
        canonical: site.baseUrl,
        crumbs: [{ text: "標準課題" }],
        body,
    });
};

// ---- the comparison with other materials ----

const renderComparison = (others, schoolType) => {
    const rows = others.rows.filter((r) => r.targets.includes(schoolType));
    const head = `<tr><th scope="col">教材</th><th scope="col">対象</th>${others.columns
        .map((c) => `<th scope="col" class="c">${esc(c.label)}</th>`)
        .join("")}</tr>`;
    const TARGET = { es: "小", jhs: "中", hs: "高" };
    const cell = (v) =>
        v === undefined
            ? ""
            : v
              ? `●<span class="detail">${esc(v)}</span>`
              : "●";
    const body = rows
        .map(
            (r) =>
                `<tr${r.self ? ' class="self"' : ""}><td>${esc(r.name)}</td><td class="nowrap">${r.targets
                    .map((t) => TARGET[t])
                    .join("・")}</td>${others.columns
                    .map((c) => `<td class="c">${cell(r.cells[c.key])}</td>`)
                    .join("")}</tr>`,
        )
        .join("\n");
    const sources = rows
        .filter((r) => r.sources.length)
        .map(
            (r) =>
                `<li>${esc(r.name)}: ${r.sources.map((u) => extLink(u, u)).join("・")}</li>`,
        )
        .join("\n");
    return `<h2 id="others">ほかの教材との比べ</h2>
<div class="scroll"><table>
${head}
${body}
</table></div>
<p class="lbl">●は、その教材が扱っている（出典がある）印です。空の欄は、調べた範囲では見つからなかったもので、扱わないという意味ではありません。${esc(
        others.summary,
    )}</p>
<p class="lbl">調べた時点: ${esc(others.checkedAt)}。各教材の公式サイト:</p>
<ul class="sources">
${sources}
</ul>`;
};

// ---- the school type ----

// Page-only styles, not in STYLE (which the use guide and the school setup pages share): a long link in the
// frame wraps on a phone width.
const WRAP_EXT = "display:inline;white-space:normal";
const SCHOOL_STYLE = `.info .ext{${WRAP_EXT}}
${EDITION_STYLE}`;

const renderSchool = (catalog, school) => {
    const { index, site, others, courseOfStudy, units } = catalog;
    const own = units.filter((u) => u.schoolType === school.type);
    const courses = schoolCourses(site, school);
    const upcoming = index.upcoming
        .filter((u) => u.schoolType === school.type)
        .sort((a, b) => a.grade - b.grade || a.order - b.order);
    const soon = upcoming.length
        ? `<div class="info" data-upcoming><b>準備中</b>${upcoming
              .map(
                  (u) =>
                      `<span>${esc(u.title)}（${esc(u.subject)} ${esc(gradeLabel(school, u.grade))}${
                          u.curriculum.length
                              ? `・${esc(curriculumLabel(u.curriculum))}`
                              : ""
                      }）</span>`,
              )
              .join(
                  "",
              )}${school.upcomingNote ? `<span class="pill">${esc(school.upcomingNote)}</span>` : ""}</div>`
        : "";
    const body = `<div class="title"><h1>${esc(school.name)}</h1></div>
<p class="lead">${esc(school.lead)}</p>
<p class="lbl">${esc(school.courseOfStudy)} ${esc(school.subjects)}</p>
${renderCourseOfStudyInfo(courseOfStudy, school)}
${own.length ? renderUnits(catalog, school, own, "../") : "<p>資料のある単元は、まだありません。</p>"}
${soon}
${courses.length ? renderCourses(site, school, courses) : renderEditor(site)}
${renderStudentGuide(school)}${renderComparison(others, school.type)}`;
    return page({
        depth: 1,
        ...schoolText(school, own, upcoming),
        canonical: `${site.baseUrl}${school.type}/`,
        crumbs: [{ text: "標準課題", href: "../" }, { text: school.name }],
        body,
        script: editionScript(catalog, school),
        style: SCHOOL_STYLE,
    });
};

// ---- the unit for teachers ----

const timeLabel = (t, start) =>
    t.hours > 1 ? `第${start}〜${start + t.hours - 1}時` : `第${start}時`;

const TAB_SCRIPT = `<script>
(function () {
    var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
    var show = function () {
        var id = location.hash.slice(1);
        if (!tabs.some(function (t) { return t.getAttribute('aria-controls') === id; })) id = tabs[0].getAttribute('aria-controls');
        tabs.forEach(function (t) {
            var on = t.getAttribute('aria-controls') === id;
            t.setAttribute('aria-selected', on ? 'true' : 'false');
            document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
        });
    };
    window.addEventListener('hashchange', show);
    show();
    // 題名の下の案内のリンク: 隠れていたタブへは、ブラウザがスクロールしないので、タブの行まで動かす
    Array.prototype.forEach.call(document.querySelectorAll('.way a, [data-to-tab]'), function (a) {
        a.addEventListener('click', function () {
            setTimeout(function () { document.querySelector('.tab-row').scrollIntoView(); }, 0);
        });
    });
})();
</script>
`;

// The styles of the textbooks table and the sections below the tabs. They are not in STYLE, which the use guide
// and the school setup pages share.
const TEACHER_STYLE = `
.textbooks{border:1px solid var(--border);border-radius:.5rem;padding:12px 16px;margin:16px 0}.textbooks p{margin:4px 0 10px}
.textbooks th,.textbooks td{padding:8px 12px 8px 0;border:0;border-top:1px solid var(--border);background:none;vertical-align:top;font-size:inherit}
.textbooks thead th{font-size:.75rem;border-top:0;padding-top:0;padding-bottom:6px}.textbooks tbody th span{display:block;font-weight:400}.textbooks td:last-child{white-space:nowrap}
@media (max-width:640px){.textbooks thead{display:none}.textbooks table,.textbooks tbody,.textbooks tr,.textbooks tbody th,.textbooks td{display:block}
.textbooks tr{border-top:1px solid var(--border);padding:8px 0}.textbooks tbody th,.textbooks td{border:0;padding:1px 0}}
.way{margin:4px 0 0;line-height:1.6}.way b{margin-right:8px}.way span{display:inline-block;margin-right:12px}
.cap{display:block;font-size:13px;font-weight:700;margin:0 0 2px}.use-for{font-weight:400}
.tab-row{display:flex;flex-wrap:wrap;align-items:center;border-top:1px solid var(--border);border-bottom:1px solid var(--border);margin:14px 0 16px;padding-top:6px}
.tab-row h2{font-size:17px;margin:0;padding:6px 16px 6px 0}.tab-row .tabs{border:0;margin:0}
.refs{border-top:3px solid var(--border);font-size:13px;font-weight:700;margin:28px 0 0;padding-top:4px}
#other-units,#about{border-top:1px solid var(--border);margin-top:14px}
@media (max-width:620px){.tab-row h2{flex-basis:100%;padding:4px 0 0}.way b,.way span{display:block;margin-right:0}}
.use dl{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;max-width:60em}.use dt{font-weight:700}.use dd{margin:0}
.about p{max-width:52em;margin:0 0 6px}.about .facts{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px;padding:0;list-style:none}
@media (max-width:620px){.use dl{grid-template-columns:1fr}.use dd{margin-bottom:6px}}
.cos p{margin:0 0 8px;max-width:52em}.cos table{font-size:14px}.cos .part{display:inline-block;margin-left:6px;font-size:12px;font-weight:700}
.cos .scroll{margin:0 0 12px}.cos h3{font-size:14px;margin:16px 0 4px}.cos summary{cursor:pointer;color:var(--action);font-weight:700;min-height:36px;display:flex;align-items:center}
.cos summary::before{content:"▶";font-size:10px;margin-right:6px}.cos details[open] summary::before{content:"▼"}
.cos .kokuji{margin:0 0 10px;padding:10px 16px;border:1px solid var(--border);border-radius:.5rem;max-width:60em;display:grid;grid-template-columns:max-content 1fr;gap:6px 14px}.cos .kokuji dt{font-weight:700}.cos .kokuji dd{margin:0}
.cos .ext,.info .ext{${WRAP_EXT}}
@media (max-width:620px){.cos table,.cos tbody,.cos tr,.cos td{display:block}.cos tr:first-child{display:none}.cos tr{padding:8px 10px;border-bottom:1px solid rgba(0,0,0,.08)}.cos tr:last-child{border-bottom:0}
.cos td{padding:0;border:0}.cos td:first-child{font-size:12px;font-weight:700}.cos td:last-child{font-size:13px}.cos .kokuji{grid-template-columns:1fr;gap:2px}.cos .kokuji dd{margin-bottom:6px}}
`;

// What to do, in order, in one line under the title. The names of the files differ by unit (a worksheet, a map).
const renderWay = (studentFile, teacherFile) =>
    `<p class="way"><b>授業での使い方</b> <span>① ${esc(teacherFile)}を${
        teacherFile === "記入例" ? "見ながら" : "読んで"
    }、先生が試す</span> <span>② <a href="#times">${esc(
        studentFile,
    )}</a>を${studentFile === "ワークシート" ? "印刷する" : "映すか、印刷する"}</span> <span>③ 授業で［<a href="#share">生徒に配る</a>］のURLを見せる</span></p>`;

// How to use the materials. A version has files only: its folder and its pages have no index.html (their URLs are a 404).
// So the text tells to put the version into the URL of a PDF, and the example is a file in the version.
const renderUse = (site, u) => {
    const unitUrl = `${site.baseUrl}${u.name}/`;
    const fixed = `v${u.version}/`;
    const [time, file] = u.times
        .flatMap((t) => t.files.map((f) => [t, f]))
        .find(([, f]) => f.audience === "student");
    const example = `${fixed}${time.name}/${file.file}`;
    return `<section class="use" id="use"><h2>この資料の使い方</h2>
<dl><dt>自由に使えます</dt><dd>ワークシート・記入例・評価規準は、無料で自由に使えます（CC0 1.0）。印刷して配る、学校や生徒に合わせて作り変える、研修で使う、のどれにも届け出や許可は要りません。</dd>
<dt>版を固定したリンク</dt><dd>資料は直すことがあります。年度の途中で直しても、版の入ったリンクなら、いまの版（${esc(
        u.version,
    )}）のまま開けます。年間の指導計画や学校のページに載せるときは、PDFのURLの <code>/${esc(
        u.name,
    )}/</code> の後ろに <code>${esc(fixed)}</code> を足して使ってください。<br>例: ${extLink(
        `../${example}`,
        `${unitUrl}${example}`,
    )}</dd>
<dt>生徒に見せるもの</dt><dd>生徒には「生徒に配る」の URL を見せてください。生徒の入口には、記入例と評価規準は出ません。</dd></dl>
</section>`;
};

// The other units of the same school type (nothing when the unit is the only one)
const renderOtherUnits = (catalog, school, u) => {
    const others = catalog.units.filter(
        (o) => o.schoolType === school.type && o.name !== u.name,
    );
    return others.length
        ? `<section id="other-units"><h2>${esc(school.name)}のほかの単元</h2>
${renderUnits(catalog, school, others, "../../")}
<p><a class="btn text" href="../../${school.type}/">${esc(school.name)}の標準課題をすべて見る →</a></p>
</section>
`
        : "";
};

// Who makes the materials, for teachers coming from other sites (site.json about)
const renderAbout = ({ about }) =>
    `<section class="about" id="about"><h2>スモウルビーについて</h2>
<p>${esc(about.text)}</p>
<ul class="facts">${about.facts.map((f) => `<li class="pill">${esc(f)}</li>`).join("")}</ul>
<p>${esc(about.record)}</p>
<p>${esc(about.support)}</p>
<p><a class="btn secondary" href="${esc(about.supportLink.href)}">${esc(
        about.supportLink.text,
    )}</a> <a class="btn text" href="../../../">スモウルビーを開く</a></p>
</section>`;

const renderTeacher = (catalog, school, u) => {
    const { site, courseOfStudy } = catalog;
    const plan = unitPlan(site, u);
    let hour = 1;
    const rows = u.times
        .map((t) => {
            const label = timeLabel(t, hour);
            hour += t.hours;
            // 資料と、その別の形（Google スライドに直せる .pptx）を並べる
            const links = (audience) =>
                t.files
                    .filter((f) => f.audience === audience)
                    .map((f) =>
                        [
                            extLink(`../${t.name}/${f.file}`, fileLabel(f)),
                            ...(f.alternates || []).map((a) =>
                                extLink(
                                    `../${t.name}/${a.file}`,
                                    formatLabel(f, a),
                                ),
                            ),
                        ].join(" "),
                    )
                    .join(" ") || "—";
            const flowText = t.schedule
                ? t.schedule.map((s) => s.title).join(" → ")
                : plan.flows[t.name];
            const flow = flowText
                ? `<div class="flow">${esc(flowText)}</div>`
                : "";
            return `<tr data-time="${t.id}"><td class="nowrap">${label}</td><td>${esc(t.title)}${flow}</td><td>${links(
                "student",
            )}</td><td>${links("teacher")}</td></tr>`;
        })
        .join("\n");
    const slidesHowTo = u.times.some((t) =>
        t.files.some((f) =>
            (f.alternates || []).some((a) => a.format === "pptx"),
        ),
    )
        ? '<p class="lbl">スライド（.pptx）は Google スライドに直せます。Google ドライブに上げて開き、「ファイル」→「Google スライドとして保存」を選びます。生徒用のスライドを Google Classroom の「生徒ごとにコピーを作成」で配ると、生徒は色の付いた欄をクリックして書きこめます。○を付ける所は、「挿入」→「図形」の円を重ねます。</p>\n'
        : "";
    const rubrics = u.files.filter((f) => f.kind === "rubric");
    const rubricBody = rubrics.length
        ? `<p>単元の評価規準と、観点ごとのルーブリックです。</p><p>${rubrics
              .map((f) =>
                  extLink(
                      `../${f.file}`,
                      `${fileLabel(f)}（PDF）`,
                      "btn secondary",
                  ),
              )
              .join(" ")}</p>`
        : "<p>この単元の評価規準の資料は、まだありません。</p>";
    const studentUrl = `${site.baseUrl}${u.name}/`;
    const lesson = unitLesson(site, u);
    const lessonLink = lesson
        ? `<div class="lesson"><span class="cap">先生が試すとき</span><a class="btn secondary" href="${esc(lessonHref(lesson, "../../../"))}" data-lesson="${esc(
              lesson.course,
          )}">レッスンを開く</a><span class="lbl">${esc(site.lessonNote)}</span></div>`
        : "";
    const example = u.times[Math.min(1, u.times.length - 1)].name;
    const firstFile = (audience) =>
        fileLabel(
            u.times
                .flatMap((t) => t.files)
                .find((f) => f.audience === audience),
        );
    const studentFile = firstFile("student");
    const teacherFile = firstFile("teacher");
    const body = `${renderNewer(catalog, u)}<div class="title"><div><h1>${esc(u.title)}</h1><p class="lbl" style="margin:2px 0 0">${esc(
        gradeLabel(school, u.grade),
    )}・${esc(u.subject)}・<a href="#course-of-study" data-to-tab>学習指導要領 ${esc(
        curriculumLabel(u.curriculum),
    )}</a>・${u.hours}時間・<b class="pill">${esc(yearLabel(u))}</b>・版 ${esc(
        u.version,
    )}</p>${renderWay(studentFile, teacherFile)}</div><div class="actions">${lessonLink}<div class="lesson"><span class="cap">スモウルビーで課題を配り、提出を集めるとき</span><a class="btn primary" href="../../../">＋ クラス管理でこの単元を課題にする</a><span class="lbl">${esc(
        site.assignNote,
    )}</span></div></div></div>
<p class="lead"><b>学ぶこと:</b> ${esc(u.description)}</p>
${renderOlder(catalog, u)}${unitNotes(site, u)
    .map((n) => `${renderNote(n)}\n`)
    .join(
        "",
    )}<div class="tab-row"><h2>授業で使う資料</h2><div class="tabs" role="tablist"><a class="tab" role="tab" href="#times" aria-controls="times" aria-selected="true">時間ごとの資料</a><a class="tab" role="tab" href="#rubric" aria-controls="rubric" aria-selected="false">評価規準</a><a class="tab" role="tab" href="#share" aria-controls="share" aria-selected="false">生徒に配る</a><a class="tab" role="tab" href="#course-of-study" aria-controls="course-of-study" aria-selected="false">学習指導要領</a></div></div>
<section class="panel" id="times" role="tabpanel"><h2 class="vh">時間ごとの資料</h2>
<div class="scroll"><table>
<tr><th scope="col">時間</th><th scope="col">題</th><th scope="col">生徒用<span class="use-for">（${
        studentFile === "ワークシート" ? "印刷して配る" : "映すか、印刷して配る"
    }）</span></th><th scope="col">先生用${
        teacherFile === "記入例"
            ? '<span class="use-for">（答えの見本）</span>'
            : ""
    }</th></tr>
${rows}
</table></div>
${renderTips(plan)}${slidesHowTo}</section>
<section class="panel" id="rubric" role="tabpanel"><h2>評価規準</h2>
${rubricBody}
</section>
<section class="panel" id="share" role="tabpanel"><h2>生徒に配る</h2>
<div class="share"><div><p>生徒の入口（生徒用の資料だけを並べたページ）のURLです。黒板やスライドに出してください。</p>
<p class="url"><a href="../" data-student-entrance>${esc(studentUrl)}</a></p>
<p class="lbl">その日の時間を開かせるときは、URLの後ろに <code>#時間の名前</code> を付けます（例: <code>${esc(
        studentUrl,
    )}#${esc(example)}</code>）。</p></div>
<div class="qr">${qrSvg(studentUrl, { size: 160, label: `${studentUrl} のQRコード` })}</div></div>
</section>
${renderCourseOfStudy(courseOfStudy, school, u)}
<p class="refs">ここから下は参考です。授業の前に読まなくても使えます。</p>
${renderUse(site, u)}
${renderOtherUnits(catalog, school, u)}${renderAbout(site)}`;
    const text = teacherText(school, u);
    const canonical = `${site.baseUrl}${u.name}/teacher/`;
    return page({
        depth: 2,
        ...text,
        canonical,
        head: `${jsonLdScript(learningResource(school, u, { url: canonical, description: text.description }))}\n`,
        crumbs: [
            { text: "標準課題", href: "../../" },
            { text: school.name, href: `../../${school.type}/` },
            { text: u.title },
        ],
        body,
        script: `${editionScript(catalog, school)}${TAB_SCRIPT}`,
        style: `${TEACHER_STYLE}${EDITION_STYLE}`,
    });
};

/**
 * All the pages, by path relative to assignments/.
 * @param {string} [root] the assignments directory
 * @returns {Map<string, string>} path → HTML
 */
export const buildPages = (root = ROOT) => {
    const catalog = loadCatalog(root);
    const pages = new Map();
    pages.set("index.html", renderTop(catalog));
    catalog.site.schools.forEach((s) =>
        pages.set(`${s.type}/index.html`, renderSchool(catalog, s)),
    );
    catalog.units.forEach((u) => {
        const school = catalog.site.schools.find(
            (s) => s.type === u.schoolType,
        );
        pages.set(
            `${u.name}/teacher/index.html`,
            renderTeacher(catalog, school, u),
        );
    });
    return pages;
};

const main = () => {
    const check = process.argv.includes("--check");
    const stale = [];
    buildPages().forEach((html, rel) => {
        const file = path.join(ROOT, rel);
        const current = fs.existsSync(file)
            ? fs.readFileSync(file, "utf8")
            : null;
        if (current === html) return;
        if (check) {
            stale.push(rel);
        } else {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, html);
            console.log(`wrote assignments/${rel}`);
        }
    });
    if (stale.length) {
        console.error(
            `These pages differ from the catalog. Run: node assignments/src/pages/build.mjs\n${stale
                .map((s) => `  assignments/${s}`)
                .join("\n")}`,
        );
        process.exit(1);
    }
};

if (
    process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
    main();
