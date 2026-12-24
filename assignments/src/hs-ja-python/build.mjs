/**
 * 「日本語の表記と Python の対応表」の原本（table.html）を、表のデータ（table.json）から作る。
 *
 * 表の行は、日本語モード（共通テスト用プログラム表記）のプログラム・Python のプログラム・出力の組。
 * どの行も、日本語のプログラムを日本語モードで動かしたときと、Python のプログラムを python3 で動かしたときに
 * 「出力」を表示することを、packages/scratch-gui/test/unit/lib/dncl/dncl-python-table.test.js が確かめる。
 * 表を直すときは table.json を直して、このスクリプトで table.html を作り直す（table.html を手で直さない）。
 *
 * 実行: node assignments/src/hs-ja-python/build.mjs
 */
import fs from 'fs';
import path from 'path';

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const code = (lines) => `<pre>${lines.map(escapeHtml).join('\n')}</pre>`;

const STYLE = `
    @page { size: A4; margin: 0; }
    :root {
        --ink: #1f2430;
        --muted: #5a6070;
        --line: #d9dce3;
        --accent: #774dcb;
        --ja: #0b8e69;
        --py: #3373cc;
        --head: #f3f0fb;
        --note: #fff7e6;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body {
        color: var(--ink);
        font-family: "Noto Sans CJK JP", "Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, sans-serif;
        font-size: 11.5px;
        line-height: 1.4;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
    }
    .sheet { position: relative; width: 794px; height: 1123px; padding: 28px 34px 40px; overflow: hidden; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; }
    h1 { margin: 0; font-size: 22px; line-height: 1.25; }
    h1 small { font-size: 13px; color: var(--muted); font-weight: normal; margin-left: 8px; }
    .lead { margin: 4px 0 10px; color: var(--muted); }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 6px; }
    caption { text-align: left; font-weight: bold; font-size: 14px; color: var(--accent); padding: 2px 0 3px; }
    th, td { border: 1px solid var(--line); padding: 2px 6px; vertical-align: top; text-align: left; }
    thead th { background: var(--head); font-size: 11px; }
    thead th.ja { color: var(--ja); }
    thead th.py { color: var(--py); }
    col.title { width: 92px; }
    col.ja { width: 290px; }
    col.py { width: 238px; }
    th.title { font-weight: bold; }
    pre {
        margin: 0;
        font-family: "Noto Sans Mono CJK JP", "Noto Sans Mono", "Source Han Code JP", Menlo, Consolas, monospace;
        font-size: 11px;
        line-height: 1.3;
        white-space: pre;
    }
    td.out pre { color: var(--muted); }
    td.note { background: var(--note); font-size: 10.5px; line-height: 1.3; padding: 1px 6px; }
    td.note::before { content: "気をつける  "; font-weight: bold; color: #b35c00; }
    .footnotes { margin: 6px 0 0; padding-left: 1.2em; color: var(--muted); font-size: 11px; }
    .foot { position: absolute; left: 34px; right: 34px; bottom: 16px; display: flex; justify-content: space-between; color: var(--muted); font-size: 10px; }
`;

const groupTable = (group, withHead) => {
    const rows = group.rows
        .map((row) => {
            const span = row.note ? ' rowspan="2"' : '';
            const main = `<tr><th class="title" scope="row"${span}>${escapeHtml(row.title)}</th><td class="ja">${code(row.ja)}</td><td class="py">${code(row.python)}</td><td class="out">${code(row.output)}</td></tr>`;
            const note = row.note ? `\n<tr><td class="note" colspan="3">${escapeHtml(row.note)}</td></tr>` : '';
            return main + note;
        })
        .join('\n');
    return [
        '<table>',
        `<caption>${escapeHtml(group.name)}</caption>`,
        '<colgroup><col class="title"><col class="ja"><col class="py"><col class="out"></colgroup>',
        // 列の見出しは、ページの最初の表にだけ付ける
        ...(withHead
            ? [
                  '<thead><tr><th>項目</th><th class="ja">日本語の表記（スモウルビー）</th><th class="py">Python</th><th>出力</th></tr></thead>',
              ]
            : []),
        `<tbody>\n${rows}\n</tbody>`,
        '</table>',
    ].join('\n');
};

/**
 * 表のデータから原本の HTML を作る。
 * @param {object} table - table.json の中身（title・lead・groups・footnotes）。
 * @returns {string} table.html の中身。
 */
export const renderTable = (table) => {
    const pages = [...new Set(table.groups.map((g) => g.page))].sort((a, b) => a - b);
    const sheets = pages.map((page, i) => {
        const head =
            i === 0
                ? `<h1>${escapeHtml(table.title)}<small>情報I・プログラミング</small></h1>\n<p class="lead">${escapeHtml(table.lead)}</p>`
                : `<h1>${escapeHtml(table.title)}<small>（つづき）</small></h1>`;
        const groups = table.groups
            .filter((g) => g.page === page)
            .map((g, j) => groupTable(g, j === 0))
            .join('\n');
        const notes =
            i === pages.length - 1
                ? `\n<ul class="footnotes">\n${table.footnotes.map((n) => `<li>${escapeHtml(n)}</li>`).join('\n')}\n</ul>`
                : '';
        const foot = `<div class="foot"><span>スモウルビー https://smalruby.app/ ・ CC0 1.0</span><span>${i + 1} / ${pages.length}</span></div>`;
        return `<section class="sheet">\n${head}\n${groups}${notes}\n${foot}\n</section>`;
    });
    return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(table.title)}</title>
<!--
  日本語の表記と Python の対応表（高校 情報I・A4 縦・CC0）。
  このファイルは build.mjs が table.json から作る。手で直さない。PDF は render.mjs が作る。
-->
<style>${STYLE}</style>
</head>
<body>
${sheets.join('\n')}
</body>
</html>
`;
};

// コマンドとして動かしたときだけ書く（テストは renderTable だけを読む。import.meta は jest の変換で使えない）
if (process.argv[1] && path.basename(process.argv[1]) === 'build.mjs') {
    const DIR = path.dirname(path.resolve(process.argv[1]));
    const table = JSON.parse(fs.readFileSync(path.join(DIR, 'table.json'), 'utf8'));
    fs.writeFileSync(path.join(DIR, 'table.html'), renderTable(table));
    console.log(`${path.join(DIR, 'table.html')}`);
}
