/**
 * 「共通テストの形の練習問題」の原本を、問題のデータ（problems.json）から作る。
 *
 *   practice.html … 生徒用（1 セット = A4 縦 1 枚）
 *   answers.html  … 先生用の答えと解説（A4 縦）
 *
 * どのセットも「1 手で解く → 2 空欄を埋める → 3 広げる」の 3 段。答え（空欄の選択肢・トレース表・実行回数・出力）が
 * 日本語モードで動かしたときと合うこと、空欄の答えが 1 つに決まることを、
 * packages/scratch-gui/test/unit/lib/dncl/dncl-kyotsu-practice.test.js が確かめる。
 * 問題を直すときは problems.json を直して、このスクリプトで作り直す（HTML を手で直さない）。
 *
 * 実行: node assignments/src/hs-kyotsu-practice/build.mjs
 */
import fs from 'fs';
import path from 'path';

const escapeHtml = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CIRCLED = ['⓪', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];
const STAGE_NAMES = { 1: '手で解く', 2: '空欄を埋める', 3: '広げる' };

const STYLE = `
    @page { size: A4; margin: 0; }
    :root {
        --ink: #1f2430;
        --muted: #5a6070;
        --line: #d9dce3;
        --accent: #774dcb;
        --ja: #0b8e69;
        --head: #f3f0fb;
        --note: #fff7e6;
        --code: #f6f7f9;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body {
        color: var(--ink);
        font-family: "Noto Sans CJK JP", "Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, sans-serif;
        font-size: 12px;
        line-height: 1.5;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
    }
    .sheet { position: relative; width: 794px; height: 1123px; padding: 28px 40px 40px; overflow: hidden; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; }
    h1 { margin: 0; font-size: 20px; line-height: 1.3; }
    h1 small { font-size: 12px; color: var(--muted); font-weight: normal; margin-left: 8px; }
    .lead { margin: 4px 0 8px; color: var(--muted); font-size: 11px; }
    .themes { margin: 2px 0 6px; display: flex; gap: 6px; flex-wrap: wrap; }
    .themes span { border: 1px solid var(--accent); color: var(--accent); border-radius: 10px; padding: 0 8px; font-size: 10.5px; }
    p { margin: 3px 0; }
    .promises { margin: 4px 0; padding: 3px 10px; border: 1px solid var(--line); background: var(--head); font-size: 11.5px; }
    .provided { margin: 4px 0; padding: 3px 10px; border-left: 3px solid var(--ja); background: var(--code); }
    pre.program {
        margin: 6px 0;
        padding: 6px 10px;
        border: 1px solid var(--line);
        background: var(--code);
        font-family: "Noto Sans Mono CJK JP", "Noto Sans Mono", "Source Han Code JP", Menlo, Consolas, monospace;
        font-size: 12px;
        line-height: 1.55;
        white-space: pre;
    }
    pre.program .no { color: var(--muted); }
    .blank { display: inline-block; min-width: 3.2em; border: 1.5px solid var(--ink); text-align: center; line-height: 1.25; font-weight: bold; background: #fff; }
    h2 { margin: 10px 0 3px; font-size: 14px; color: var(--accent); border-bottom: 1px solid var(--line); }
    .q { margin: 4px 0 2px; }
    .q b { color: var(--accent); margin-right: 4px; }
    table.trace { border-collapse: collapse; margin: 3px 0 6px 18px; }
    table.trace th, table.trace td { border: 1px solid var(--ink); padding: 1px 10px; min-width: 56px; height: 20px; text-align: center; }
    table.trace th { background: var(--head); font-weight: normal; }
    .answer-box { display: inline-block; min-width: 140px; border-bottom: 1px solid var(--ink); margin-left: 18px; height: 20px; }
    .output-box { margin: 3px 0 6px 18px; border: 1px solid var(--ink); height: 26px; width: 320px; }
    .choices { margin: 2px 0 6px 18px; }
    .choices .key { font-weight: bold; margin-right: 6px; }
    .choices span.c { display: inline-block; margin-right: 18px; font-family: "Noto Sans Mono CJK JP", "Noto Sans Mono", Menlo, Consolas, monospace; font-size: 11.5px; }
    .choices.long span.c { display: block; }
    .check { margin-top: 8px; padding: 4px 10px; background: var(--note); font-size: 11px; }
    .foot { position: absolute; left: 40px; right: 40px; bottom: 16px; display: flex; justify-content: space-between; color: var(--muted); font-size: 10px; }
    .ans { margin: 2px 0 2px 18px; }
    .ans .v { font-weight: bold; }
    ul.expl { margin: 3px 0 8px; padding-left: 1.4em; }
    ul.expl li { margin: 1px 0; }
    h3 { margin: 12px 0 3px; font-size: 15px; }
`;

/**
 * Show program lines with line numbers like (01), and blanks as boxes.
 * @param {Array<string>} lines - The lines.
 * @param {number} [start] - The first line number.
 * @returns {string} The HTML.
 */
const program = (lines, start = 1) => {
    const body = lines
        .map((line, i) => {
            const no = String(start + i).padStart(2, '0');
            const text = escapeHtml(line).replace(/【(.+?)】/g, '<span class="blank">$1</span>');
            return `<span class="no">(${no})</span> ${text}`;
        })
        .join('\n');
    return `<pre class="program">${body}</pre>`;
};

const choicesHtml = (blank) => {
    const long = blank.choices.some((c) => c.length > 14) ? ' long' : '';
    const cs = blank.choices
        .map((c, k) => `<span class="c">${CIRCLED[k]} ${escapeHtml(c)}</span>`)
        .join('');
    return `<div class="choices${long}"><span class="key">${escapeHtml(blank.key)} の解答群</span>${cs}</div>`;
};

const traceTable = (item, withAnswer) => {
    const head = `<tr>${item.vars.map((v) => `<th>${escapeHtml(v)}</th>`).join('')}</tr>`;
    const rows = item.answer
        .map((row, r) => {
            // 生徒用でも、最初の行だけは例として値を見せる
            const show = withAnswer || r === 0;
            return `<tr>${row.map((v) => `<td>${show ? escapeHtml(v) : ''}</td>`).join('')}</tr>`;
        })
        .join('');
    return `<table class="trace">${head}${rows}</table>`;
};

/**
 * Render one item of a stage for the student.
 * @param {object} set - The set.
 * @param {object} item - The item.
 * @param {string} label - The label of the item (1-1 など).
 * @returns {string} The HTML.
 */
const itemHtml = (set, item, label) => {
    const q = `<p class="q"><b>${label}</b>${escapeHtml(item.text)}</p>`;
    switch (item.kind) {
        case 'trace':
            return q + traceTable(item, false);
        case 'count':
            return `${q}<div><span class="answer-box"></span> 回</div>`;
        case 'output':
            return `${q}<div class="output-box"></div>`;
        case 'blanks':
            return (
                q +
                item.keys.map((key) => choicesHtml(set.blanks.find((b) => b.key === key))).join('')
            );
        case 'extend': {
            let code = '';
            if (item.program) code = program(item.program);
            else if (item.provided) code = program(item.provided);
            else code = program(item.addLines, set.program.length + 1);
            return q + code + item.blanks.map(choicesHtml).join('');
        }
        case 'count-formula':
            return q + choicesHtml({ key: item.key, choices: item.choices });
        default:
            throw new Error(`unknown item kind: ${item.kind}`);
    }
};

const foot = (left, page, pages) =>
    `<div class="foot"><span>${escapeHtml(left)}</span><span>${page} / ${pages}</span></div>`;

const FOOT = 'スモウルビー https://smalruby.app/ ・ CC0 1.0 ・ 大学入試センターの問題ではなく、表記をまねた自作の問題です';

const htmlDoc = (title, comment, sheets) => `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(title)}</title>
<!--
  ${comment}
  このファイルは build.mjs が problems.json から作る。手で直さない。PDF は render.mjs が作る。
-->
<style>${STYLE}</style>
</head>
<body>
${sheets.join('\n')}
</body>
</html>
`;

/**
 * 生徒用の原本（practice.html）を作る。
 * @param {object} data - problems.json の中身（title・lead・sets）。
 * @returns {string} practice.html の中身。
 */
export const renderPractice = (data) => {
    const sheets = data.sets.map((set, i) => {
        const head = [
            `<h1>問題 ${i + 1}　${escapeHtml(set.title)}<small>${escapeHtml(data.title)}・情報I</small></h1>`,
            ...(i === 0 ? [`<p class="lead">${escapeHtml(data.lead)}</p>`] : []),
            `<div class="themes">${set.themes.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>`,
            ...set.story.map((s) => `<p>${escapeHtml(s)}</p>`),
            `<div class="promises">${set.promises.map(escapeHtml).join('<br>')}</div>`,
            ...(set.provided ? [`<div class="provided">${escapeHtml(set.provided.text)}</div>`] : []),
            program(set.program),
        ];
        const stages = set.stages.map((stage) => {
            const its = stage.items.map((it, j) => itemHtml(set, it, `${stage.stage}-${j + 1}`)).join('\n');
            return `<h2>${stage.stage}　${STAGE_NAMES[stage.stage]}</h2>\n${its}`;
        });
        const check =
            '<p class="check">確かめよう: 日本語タブの「問題の約束」で添字を 1 からにして、空欄に答えを入れたプログラムを動かす。トレース表は、その行の前に 表示する(…) を入れると確かめられる。</p>';
        return `<section class="sheet">\n${head.join('\n')}\n${stages.join('\n')}\n${check}\n${foot(FOOT, i + 1, data.sets.length)}\n</section>`;
    });
    return htmlDoc(data.title, '共通テストの形の練習問題（高校 情報I・生徒用・A4 縦・CC0）。', sheets);
};

const answerOf = (set, item) => {
    switch (item.kind) {
        case 'trace':
            return traceTable(item, true);
        case 'count':
            return `<p class="ans"><span class="v">${item.answer} 回</span></p>`;
        case 'output':
            return `<p class="ans"><span class="v">${item.answer.map(escapeHtml).join('<br>')}</span></p>`;
        case 'blanks':
            return item.keys
                .map((key) => {
                    const b = set.blanks.find((x) => x.key === key);
                    return `<p class="ans">${escapeHtml(key)}: <span class="v">${CIRCLED[b.answer]} ${escapeHtml(b.choices[b.answer])}</span></p>`;
                })
                .join('');
        case 'extend':
            return item.blanks
                .map(
                    (b) =>
                        `<p class="ans">${escapeHtml(b.key)}: <span class="v">${CIRCLED[b.answer]} ${escapeHtml(b.choices[b.answer])}</span>（出力: ${item.output.map(escapeHtml).join(' / ')}）</p>`,
                )
                .join('');
        case 'count-formula':
            return `<p class="ans">${escapeHtml(item.key)}: <span class="v">${CIRCLED[item.answer]} ${escapeHtml(item.choices[item.answer])}</span></p>`;
        default:
            throw new Error(`unknown item kind: ${item.kind}`);
    }
};

const SETS_PER_ANSWER_PAGE = 2;

/**
 * 先生用の答えと解説（answers.html）を作る。
 * @param {object} data - problems.json の中身（title・lead・sets）。
 * @returns {string} answers.html の中身。
 */
export const renderAnswers = (data) => {
    const pages = Math.ceil(data.sets.length / SETS_PER_ANSWER_PAGE);
    const sheets = Array.from({ length: pages }, (_v, p) => {
        const sets = data.sets.slice(p * SETS_PER_ANSWER_PAGE, (p + 1) * SETS_PER_ANSWER_PAGE);
        const body = sets.map((set, k) => {
            const n = p * SETS_PER_ANSWER_PAGE + k + 1;
            const items = set.stages
                .flatMap((stage) =>
                    stage.items.map(
                        (it, j) => `<p class="q"><b>${stage.stage}-${j + 1}</b></p>${answerOf(set, it)}`,
                    ),
                )
                .join('\n');
            const keys = set.blanks.length;
            return [
                `<h3>問題 ${n}　${escapeHtml(set.title)}</h3>`,
                `<p>出力（空欄 ${keys} つに答えを入れたとき）: ${set.output.map(escapeHtml).join(' / ')}</p>`,
                items,
                `<ul class="expl">${set.explanation.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`,
            ].join('\n');
        });
        const head =
            p === 0
                ? `<h1>${escapeHtml(data.title)}<small>先生用・答えと解説</small></h1>\n<p class="lead">答えは、日本語モードで動かして確かめてあります。空欄のほかの選択肢では、問題の出力にならないことも確かめてあります。</p>`
                : `<h1>${escapeHtml(data.title)}<small>先生用・答えと解説（つづき）</small></h1>`;
        return `<section class="sheet">\n${head}\n${body.join('\n')}\n${foot(FOOT, p + 1, pages)}\n</section>`;
    });
    return htmlDoc(`${data.title}（先生用）`, '共通テストの形の練習問題（高校 情報I・先生用の答えと解説・A4 縦・CC0）。', sheets);
};

// コマンドとして動かしたときだけ書く（テストは render* だけを読む。import.meta は jest の変換で使えない）
if (process.argv[1] && path.basename(process.argv[1]) === 'build.mjs') {
    const DIR = path.dirname(path.resolve(process.argv[1]));
    const data = JSON.parse(fs.readFileSync(path.join(DIR, 'problems.json'), 'utf8'));
    fs.writeFileSync(path.join(DIR, 'practice.html'), renderPractice(data));
    fs.writeFileSync(path.join(DIR, 'answers.html'), renderAnswers(data));
    console.log(`${path.join(DIR, 'practice.html')}\n${path.join(DIR, 'answers.html')}`);
}
