// SPDX-License-Identifier: MIT
'use strict';
// EPIC の本文の「## ストーリー」の節の検査と、子の本文からストーリーをたどる行の読み取り（純粋関数・#5318）。
//
// 先生と生徒のだれが・どの場面で・どう使うかを決めずに EPIC を分解すると、ボタン 1 つずつは決まりどおりでも、
// 授業の流れでは使えないものができる。リリース確認まで気づけないので、分解の前に機械で確かめる。
// 書き方の正は docs/autopilot/epic-story.md。I/O（gh）は `bin/epic-story` と `bin/epic-topic` が行う。

const { followUpEpicOf } = require('./epic-followup');

/** 節の見出し */
const STORY_HEADING = '## ストーリー';
/** ストーリー 1 つに書く項目（EPIC #5317 の「ストーリーの形」。全部の段で同じものを使う） */
const STORY_ITEMS = ['だれが', 'いつ・どんな場面で', '何をする', 'どう気づく', '何がうれしい', 'うまくいかないとき'];
/** どちらかが抜けると先生と生徒の画面の食い違いを見落とすので、関わらないときも理由を書かせる */
const PERSONAS = ['先生', '生徒'];

const STORY_HEADING_RE = /^###\s+(S\d+)\s+(先生と生徒|先生|生徒)\s*[:：]\s*(.*)$/;
const ROW_RE = /^\s*\|\s*(.+?)\s*\|\s*(.*?)\s*\|?\s*$/;
const FOR_WHOM_RE = /^(?:-\s+)?だれのため\s*[:：]\s*(.*)$/;
const REF_RE = /^ストーリー\s*[:：]\s*#(\d+)(?!\d)(.*)$/;

/** 書いていないのと同じ値か（空・記号だけ・`<...>` の書きかけ・仮の言葉） */
function isBlankValue(value) {
    // `<...>` を飛ばして読む（`<` で分け、`>` があればそのあとだけを残す）
    const text = String(value || '').split('<').map((part, i) => (i && part.includes('>') ? part.slice(part.indexOf('>') + 1) : part)).join(' ');
    const v = text.replace(/^[\s（(]+|[\s）)。]+$/g, '');
    return !/[\p{L}\p{N}]/u.test(v) || /^(todo|tbd|未定|未記入|なし|無し|特になし|あとで書く)$/i.test(v);
}

/**
 * コードブロックと HTML コメントの中を空にした行（行の数は変えない）。書き方の例を本物の節と取りちがえないため。
 * @param {string} body
 * @returns {string[]}
 */
function visibleLines(body) {
    let fence = null;
    const lines = String(body || '').split('\n').map((line) => {
        const m = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
        if (fence) {
            // 閉じの行には記号のほかに何も書けない（中の「```js」を閉じと取りちがえない）
            if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
            return '';
        }
        if (m) { fence = m[1]; return ''; }
        return line;
    });
    // 文中のコード（`<!--` など）は先に読み飛ばす。コメントの始まりと取りちがえると、あとの節が見えなくなる
    return lines.join('\n').replace(/`[^`\n]*`|<!--[\s\S]*?-->/g, (s) => (s[0] === '`' ? s : s.replace(/[^\n]/g, ''))).split('\n');
}

/** 節の行の範囲 `{start, end}`（start は見出しの行・end は次の節の行）。無ければ null */
function sectionRange(lines) {
    const start = lines.findIndex((l) => l.trim() === STORY_HEADING);
    if (start < 0) return null;
    const next = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
    return { start, end: next < 0 ? lines.length : next };
}

/** 節の中の `### ...` ごとのかたまりを読む */
function parseStories(lines) {
    const stories = [];
    const unreadable = [];
    let cur = null;
    for (const line of lines) {
        if (/^###\s/.test(line)) {
            const m = line.trim().match(STORY_HEADING_RE);
            cur = m ? { id: m[1], personas: PERSONAS.filter((p) => m[2].includes(p)), title: m[3].trim(), items: {} } : null;
            if (cur) stories.push(cur);
            else unreadable.push(line.replace(/^###\s+/, '').trim());
            continue;
        }
        const row = cur && line.match(ROW_RE);
        if (row && STORY_ITEMS.includes(row[1])) cur.items[row[1]] = row[2];
    }
    return { stories, unreadable };
}

/**
 * EPIC の本文にストーリーがそろっているか。そろっていなければ、人間と AI が直せる理由を並べる。
 * @param {{title?:string, body?:string|null}} epic
 * @returns {{ok:boolean, mode:'stories'|'internal'|'follow-up'|'missing', problems:string[],
 *   stories:Array<{id:string, personas:string[], title:string}>, origin?:number}}
 *   `internal` は先生も生徒も使わない EPIC、`follow-up` は元の EPIC（`origin`）のストーリーを引き継ぐもの
 */
function checkEpicStory(epic) {
    const { title, body } = epic || {};
    const lines = visibleLines(String(body || '').replace(/\r\n?/g, '\n'));
    const range = sectionRange(lines);
    if (!range) {
        const origin = followUpEpicOf({ title, body });
        if (origin) return { ok: true, mode: 'follow-up', problems: [], stories: [], origin };
        return { ok: false, mode: 'missing', problems: [`本文に「${STORY_HEADING}」の節が無い`], stories: [] };
    }
    const section = lines.slice(range.start + 1, range.end);
    const { stories, unreadable } = parseStories(section);
    const problems = unreadable.map((h) => `見出し「${h}」が読めない（「### S1 先生: <題>」「### S2 生徒: <題>」の形で書く）`);

    if (!stories.length) {
        const forWhom = section.map((l) => l.trim().match(FOR_WHOM_RE)).find(Boolean);
        if (!forWhom) problems.push('ストーリーが 1 つも無い（先生も生徒も使わない EPIC なら「だれのため: 」の行を書く）');
        else if (isBlankValue(forWhom[1])) problems.push('「だれのため」が空（だれのための、どんな変更かを 1 行で書く）');
        return { ok: !problems.length, mode: forWhom ? 'internal' : 'missing', problems, stories: [] };
    }

    const seen = new Set();
    for (const s of stories) {
        if (seen.has(s.id)) problems.push(`${s.id} が 2 つある（番号を分ける）`);
        seen.add(s.id);
        if (isBlankValue(s.title)) problems.push(`${s.id} の題が空`);
        for (const item of STORY_ITEMS) {
            if (isBlankValue(s.items[item])) problems.push(`${s.id}（${s.personas.join('と')}）の「${item}」が無いか空`);
        }
    }
    for (const p of PERSONAS) {
        if (stories.some((s) => s.personas.includes(p))) continue;
        const reason = section.map((l) => l.trim().match(new RegExp(`^(?:-\\s+)?${p}は関わらない\\s*[:：]\\s*(.*)$`))).find(Boolean);
        if (!reason || isBlankValue(reason[1])) {
            problems.push(`${p}のストーリーが無い（関わらないなら「${p}は関わらない: <理由>」の行を書く）`);
        }
    }
    return { ok: !problems.length, mode: 'stories', problems, stories: stories.map(({ id, personas, title: t }) => ({ id, personas, title: t })) };
}

/**
 * 節のファイルを本文に入れてよい形か。ほかの節の見出しが混ざっていると、次に書き直すときに置きかえの範囲の外に残り、
 * 書くたびに本文に増えるので断る。
 * @param {string} section
 * @returns {string[]} だめな理由（空なら入れてよい）
 */
function sectionProblems(section) {
    const [first, ...rest] = visibleLines(String(section || '').replace(/\r\n?/g, '\n').trim());
    if (first.trim() !== STORY_HEADING) return [`ファイルが「${STORY_HEADING}」の見出しで始まっていない`];
    return rest.filter((l) => /^#{1,2}\s/.test(l)).map((l) => `ファイルに、ほかの節の見出し「${l.trim()}」がある（ストーリーの節だけを書く）`);
}

/**
 * 本文の「## ストーリー」の節を置きかえる。無ければ「## 子」の前か末尾に足す。ほかの節は変えない（冪等）。
 * @param {string|null} body
 * @param {string} section 見出しから始まる節
 * @returns {string}
 */
function upsertStorySection(body, section) {
    const text = String(body || '').replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    const visible = visibleLines(text);
    let range = sectionRange(visible);
    if (!range) {
        const child = visible.findIndex((l) => l.trim() === '## 子');
        range = child < 0 ? { start: lines.length, end: lines.length } : { start: child, end: child };
    }
    const before = lines.slice(0, range.start).join('\n').replace(/\s+$/, '');
    const after = lines.slice(range.end).join('\n');
    return [before, String(section).replace(/\r\n?/g, '\n').trim(), after].filter((x) => x.trim()).join('\n\n').replace(/\s*$/, '\n');
}

/**
 * 子の本文の行頭の「ストーリー: #<EPIC> S1・S2 — <どの部分を作るか>」を読む。
 * @param {string} body
 * @returns {Array<{epic:number, ids:string[], part:string}>}
 */
function parseStoryRefs(body) {
    const out = [];
    for (const line of visibleLines(String(body || '').replace(/\r\n?/g, '\n'))) {
        const m = line.match(REF_RE);
        if (!m) continue;
        const head = m[2].match(/^(?:[\s・、,]*S\d+(?!\d))*/)[0];
        const part = m[2].slice(head.length).replace(/^[\s—–:：（(-]+|[\s）)]+$/g, '');
        out.push({ epic: Number(m[1]), ids: head.match(/S\d+/g) || [], part });
    }
    return out;
}

function isClosed(child) { return /^closed$/i.test(String(child.state || '')); }

/**
 * もとのストーリーをたどれない子。閉じた子は数えない（もう直せない）。
 * @param {{epic:number, story:object, children:Array<{number:number, body?:string, state?:string}>}} p
 *   story は checkEpicStory の戻り値。フォローアップの EPIC の子なら、epic と story は元の EPIC のもの
 * @returns {Array<{number:number, reason:string}>}
 */
function childrenMissingStory({ epic, story, children }) {
    const known = new Set(story.stories.map((s) => s.id));
    const out = [];
    for (const c of children || []) {
        if (isClosed(c)) continue;
        const refs = parseStoryRefs(c.body).filter((r) => r.epic === epic);
        const ids = refs.flatMap((r) => r.ids);
        const unknown = ids.filter((id) => !known.has(id));
        let reason = null;
        if (!refs.length) reason = `行頭の「ストーリー: #${epic} …」の行が無い`;
        else if (unknown.length) reason = `#${epic} に無いストーリーを指している（${unknown.join('・')}）`;
        else if (known.size && !ids.length) reason = 'どのストーリーかが無い（S1 など）';
        else if (refs.some((r) => isBlankValue(r.part))) reason = 'ストーリーのどの部分を作るかが無い';
        if (reason) out.push({ number: c.number, reason });
    }
    return out;
}

/**
 * どの子も作らないストーリーの ID（分解の漏れ）。済んで閉じた子も数える。
 * @param {{epic:number, story:object, children:Array<{body?:string}>}} p
 * @returns {string[]}
 */
function uncoveredStories({ epic, story, children }) {
    const covered = new Set((children || []).flatMap((c) => parseStoryRefs(c.body)).filter((r) => r.epic === epic).flatMap((r) => r.ids));
    return story.stories.map((s) => s.id).filter((id) => !covered.has(id));
}

module.exports = {
    STORY_HEADING,
    STORY_ITEMS,
    visibleLines,
    checkEpicStory,
    sectionProblems,
    upsertStorySection,
    parseStoryRefs,
    childrenMissingStory,
    uncoveredStories,
};
