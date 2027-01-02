// SPDX-License-Identifier: MIT
'use strict';
// 合意した EPIC の受け入れ基準を、作る前に試作で検証したかの検査と、検証の結果の節の描画（純粋関数）。
//
// 人間が合意のページで「作り始めてよい」と答えても、基準が矛盾なく満たせるかは別の話。検証を文の決まりだけにしていたら、
// コードの点検で代えて飛ばし、そのまま autopilot に渡した（#5903）。結果の印が無いと分解に進めない形にする。
// 手順の正は .claude/skills/epic-design/verify.md。I/O は `bin/epic-verify` と `bin/epic-topic` が行う。

const { hasAgreementLine } = require('./epic-design-gate');
const crypto = require('crypto');
const { checkEpicStory } = require('./epic-story');

const VERIFY_HEADING = '## 試作での検証';
const CRITERIA_HEADING = '## 受け入れ基準';
const MARK_RE = /<!-- epic-verify (\{.*?\}) -->/g;
const WAIVER_RE = /^検証を省く\s*[:：]\s*(\S.*?)（人間が\s*\d{4}-\d{2}-\d{2}\s*に決めた）\s*$/m;

const normalize = (body) => String(body || '').replace(/\r\n?/g, '\n');

/** 見出しから次の `## ` までの中身。無ければ空 */
function sectionOf(body, heading) {
    const lines = normalize(body).split('\n');
    const start = lines.findIndex((l) => l.trim() === heading || l.trim().startsWith(`${heading}（`));
    if (start < 0) return '';
    const next = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
    return lines.slice(start + 1, next < 0 ? lines.length : next).join('\n');
}

/**
 * 受け入れ基準の表の、番号と基準の文。
 * @param {string} body
 * @returns {Array<{id:string, text:string}>}
 */
function parseCriteria(body) {
    return sectionOf(body, CRITERIA_HEADING).split('\n').map((l) => l.match(/^\s*\|\s*([A-Z]\d+)\s*\|\s*(.*?)\s*\|/)).filter(Boolean)
        .map((m) => ({ id: m[1], text: m[2] }));
}

/** ストーリーの番号（S1 など）。先生も生徒も使わない EPIC では空 */
function storyIds(body) {
    return checkEpicStory({ body }).stories.map((s) => s.id);
}

/** 基準の印。検証のあとで基準の文が変わったら、検証をやり直させるため */
function criteriaDigest(criteria) {
    return crypto.createHash('sha256').update(JSON.stringify(criteria.map((c) => [c.id, c.text]))).digest('hex').slice(0, 12);
}

/** 検証の対象か。人間と合意した（分解の承認を聞き直さない）EPIC だけ */
function needsVerification(body) {
    return hasAgreementLine(body) && parseCriteria(body).length > 0;
}

/**
 * 検証の結果が、いまの基準をすべて確かめたものか。
 * @param {object} result `renderVerification` に渡すもの
 * @param {Array<{id:string, text:string}>} criteria
 * @param {string[]} stories ストーリーの番号
 * @returns {string[]} 足りないこと
 */
function verificationProblems(result, criteria, stories) {
    const n = (v) => (Number.isInteger(v) && v >= 0 ? v : -1);
    const out = [];
    if (result.criteria !== criteriaDigest(criteria)) out.push('検証のあとで受け入れ基準が変わっている（検証をやり直す）');
    if (n(result.scenes) < 1 || result.passed !== result.scenes) out.push(`試作に合わない場面がある（${result.passed} / ${result.scenes}）`);
    if (n(result.bugs) < 1 || result.found !== result.bugs) out.push(`わざと入れたまちがいを、検査が見つけていない（${result.found} / ${result.bugs}）`);
    if (result.open !== 0) out.push(`答えの決まらない場面が残っている（${result.open} 件）`);
    const screen = result.screen && typeof result.screen === 'object' ? result.screen : {};
    const covered = new Set(Array.isArray(result.covered) ? result.covered : []);
    for (const { id } of criteria) {
        if (!covered.has(id) && !String(screen[id] || '').trim()) out.push(`${id} を確かめる場面が無い（画面でしか確かめられないなら、その理由を書く）`);
    }
    for (const id of stories) if (!covered.has(id)) out.push(`ストーリー ${id} を始めから終わりまで通す場面が無い`);
    if (criteria.length && !criteria.some((c) => covered.has(c.id))) out.push('試作で確かめた基準が 1 つも無い');
    return out;
}

/**
 * EPIC の本文に、いまの受け入れ基準の検証の結果があるか。
 * @param {{body?:string|null}} epic
 * @returns {{ok:boolean, mode:'not-agreed'|'waived'|'verified'|'missing', problems:string[]}}
 */
function checkEpicVerification(epic) {
    const body = normalize(epic && epic.body);
    if (!needsVerification(body)) return { ok: true, mode: 'not-agreed', problems: [] };
    if (WAIVER_RE.test(body)) return { ok: true, mode: 'waived', problems: [] };
    const marks = [...sectionOf(body, VERIFY_HEADING).matchAll(MARK_RE)];
    if (marks.length !== 1) return { ok: false, mode: 'missing', problems: [`本文に「${VERIFY_HEADING}」の結果が無い`] };
    let result;
    try { result = JSON.parse(marks[0][1]); } catch { return { ok: false, mode: 'missing', problems: ['検証の結果が読めない'] }; }
    const problems = verificationProblems(result, parseCriteria(body), storyIds(body));
    return { ok: !problems.length, mode: 'verified', problems };
}

/** 検証の結果を、EPIC の本文に入れる節にする。`-->` が理由に入っても印が壊れないようにする */
function renderVerification(result, perCriterion) {
    const rows = perCriterion.map((c) => `| ${c.id} | ${c.scenes ? `${c.passed} / ${c.scenes}` : '—'} | ${c.screen || ''} |`);
    return [VERIFY_HEADING, '',
        `- 会話を知らない別の AI が、ストーリーと基準だけから書いた場面: ${result.passed} / ${result.scenes} が試作に合った`,
        `- 試作にわざと入れたまちがい: ${result.found} / ${result.bugs} を検査が見つけた`,
        `- 答えの決まらない場面: 残り ${result.open} 件`, '',
        '試作は決まりだけを動かすもので、本物の画面・サーバーでは確かめていない。', '',
        '| ストーリー・基準 | 合った場面 | 画面で確かめるもの |', '|---|---|---|', ...rows, '',
        `<!-- epic-verify ${JSON.stringify(result).replace(/>/g, '\\u003e')} -->`, ''].join('\n');
}

/** 決めたことの節（見出しは EPIC によって違う）。中の「### 作り」は、答えを誘うので外す */
function decisionSections(body) {
    return normalize(body).split(/^(?=## )/m).filter((s) => /^## (人間が決めたこと|AI が決めたこと|検証で決めたこと|決めたこと|前からの決まり|共通の決まり|残る心配|.*(人間の決め|人間と同意|人間と合意|合意ずみ))/.test(s))
        .map((s) => s.split(/^(?=### )/m).filter((x, i) => !i || !/^### (作り|実装)/.test(x)).join('').trim());
}

/**
 * 会話を知らない別の AI に渡す仕様書。「いまの動き」「確かめ方」の欄と、作り・点検の節は、答えを誘うので渡さない。
 * @param {string} body EPIC の本文
 * @param {string} operations 試作の操作と見えるものの一覧（設計する AI が書く）
 * @returns {string}
 */
function renderTesterSpec(body, operations) {
    const section = (h) => { const s = sectionOf(body, h).trim(); return s ? `${h}\n\n${s}\n` : ''; };
    const criteria = parseCriteria(body);
    if (!criteria.length) throw new Error(`本文に「${CRITERIA_HEADING}」の表が無い`);
    return ['# 作る前の試作を確かめる場面を書いてください', '',
        '**基準どうしが矛盾しないか・ストーリーを最後まで通せるか**を、作る前に確かめます。あなたは、下のストーリーと基準だけを読んで、',
        '試作に流す場面を `scenes.mjs` に書きます。試作は別の AI が書いていて、あなたには見せません。', '',
        section('## ストーリー'), ...decisionSections(body).map((s) => `${s}\n`),
        `${CRITERIA_HEADING}\n\n| 番号 | 基準 |\n|---|---|\n${criteria.map((c) => `| ${c.id} | ${c.text} |`).join('\n')}\n`,
        section('## やらないこと'),
        '## 試作の操作と、見えるもの（`w` = `createWorld()` が返すもの）', '', operations.trim(), '',
        '## 書くもの（このフォルダの中だけに書く）', '',
        '```js',
        "import assert from 'node:assert/strict';",
        "export const SCENES = [{ name: '短い日本語の説明', from: ['S1', 'A1'], run(w) { /* 操作して assert */ } }];",
        "export const OPEN = ['答えが 1 つに決まらない場面: … / 考えられる答え: ア … イ … / 足りない基準: …'];",
        "export const SCREEN = { A9: '画面でしか確かめられない理由と、画面で何を見るか' };",
        '```', '',
        '1. ストーリーごとに、始めから終わりまで通す場面を 1 つ以上（`from` に `S1` などを付ける）。「うまくいかないとき」も 1 つ以上。',
        '2. 基準ごとに 2 つ以上。境目（ちょうど・1 つ前・1 つ後）を入れる。',
        '3. 掛け合わせ: 状態（空・上限・アーカイブ・削除）× 同時（別のタブ・別の人・続けて押す）× 途中で切れる（通信・閉じる・ログアウト・ログイン切れ）。',
        '   基準どうしがぶつかりそうな所を、とくに狙う。',
        '4. **答えが 1 つに決まらない場面は、推測で場面にせず `OPEN` に書く。** ここがいちばん大事。多くてかまわない。',
        '5. 試作の「見えるもの」で確かめられない基準だけを `SCREEN` に書く。確かめられるのに `SCREEN` に逃がさない。',
        '6. 場面は短く、名前は重ねない。assert には、何が違うかが分かる文を付ける。`node --check scenes.mjs` で構文だけ確かめる。', '',
        'このフォルダの外のファイル・GitHub・ウェブは見ない（すでにある設計や答えに引っぱられると、確かめにならないため）。', ''].join('\n');
}

/** 節を置きかえる。無ければ「## やらないこと」の前か末尾に足す（冪等） */
function upsertVerification(body, section) {
    const lines = normalize(body).split('\n');
    let start = lines.findIndex((l) => l.trim() === VERIFY_HEADING);
    let end;
    if (start >= 0) {
        const next = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
        end = next < 0 ? lines.length : next;
    } else {
        const at = lines.findIndex((l) => l.trim() === '## やらないこと');
        start = at < 0 ? lines.length : at;
        end = start;
    }
    return [lines.slice(0, start).join('\n').trimEnd(), section.trim(), lines.slice(end).join('\n').trim()].filter(Boolean).join('\n\n').concat('\n');
}

module.exports = {
    VERIFY_HEADING,
    parseCriteria,
    storyIds,
    criteriaDigest,
    verificationProblems,
    checkEpicVerification,
    renderVerification,
    renderTesterSpec,
    upsertVerification,
};
