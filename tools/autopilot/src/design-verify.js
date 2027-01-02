'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-verify.js — モニターから頼む設計の「検証」の段の純粋関数（#6131・EPIC #6012 の G8・G7、D2・D3・D4・D38、e4）。
 *
 * 検証は 1 回の worker に収まらないので、区切って進める: 仕様書（spec）→ 場面（scenes）→ 試作（proto）→ 流す（run）→ 直す（fix）→ …。
 * 場面を書くのは、仕様書だけを渡した別の worker。流すのは daemon で、合格は `epic-verify` の結果だけで決める（worker の言い分を使わない）。
 * 手順の正は .claude/skills/epic-design/verify.md。段の移り方を決めるのは design.js の `designStep` で、ここはその中身の判断。
 * I/O・時計を持ち込まない。ファイルの中身は引数で受ける。
 */
const { MAX_ROWS, MAX_TEXT, MAX_SAMPLE_HTML, str, isObject, textProblems, earlierOf, optionProblems, numberedRows } = require('./design-check');
const { hostProblems, hostPage, SUMMARY } = require('./design-host');
const { checkEpicStory, sectionProblems } = require('./epic-story');
const { escapeMarkers } = require('./phases');

/** 続けて合格しなければ人間の番に出す回数（D3） */
const VERIFY_MAX_FAILS = 3;
/** 流す回数の上限。決まらない場面だけが残る回は失敗に数えないので、別に止める */
const VERIFY_MAX_ROUNDS = 8;
/** 1 つの区切りを、続きから始める回数の上限 */
const VERIFY_MAX_MORE = 4;
const VERIFY_STEPS = ['spec', 'scenes', 'proto', 'run', 'fix'];
/** 区切りごとに、できていなければならないファイル */
const NEEDS = { spec: ['story.md', 'ops.md'], scenes: ['scenes.mjs'], proto: ['proto.mjs'], fix: [] };
const DESIGNER_KEYS = ['more', 'memo', 'summary', 'changes', 'decided', 'questions', 'openAnswers', 'again', 'hosts'];
const WORK_KEYS = { spec: DESIGNER_KEYS, scenes: ['more', 'memo'], proto: DESIGNER_KEYS, fix: DESIGNER_KEYS };
/** 検証で決めたことの番号。`epic-verify` が、場面の `from` に書いてよい番号として知っている形 */
const DECIDED_ID_RE = /^[DE]\d{1,3}$/;
const DOING = {
    spec: '試作の操作と、見えるものを決めて、仕様書を作っています。',
    scenes: '別の AI が、仕様書だけを読んで、確かめる場面を書いています。',
    proto: '決まりだけを動かす試作を作っています。',
    run: '試作に場面を流しています。',
    fix: '合わなかった所と、決まっていない所を直しています。',
};

/** 検証の記録。fresh は、人間の答えを受けたばかり（先に動かす・D32） */
const newVerify = () => ({ step: 'spec', proto: false, fails: 0, rounds: 0, more: 0, memo: '', fresh: false, reply: false, opens: [], decided: [], again: [], last: null, result: null });

const isVerify = (v) => isObject(v) && VERIFY_STEPS.includes(v.step) && Number.isInteger(v.fails) && Number.isInteger(v.rounds) && Array.isArray(v.opens) && Array.isArray(v.decided);

// ---- 合意した内容 ----

/** 合意した変わる所 1 つを反映する（内部用） */
function applyChange(g, c) {
    for (const k of ['stories', 'criteria', 'decided', 'samples', 'choices']) {
        const at = g[k].findIndex((x) => x.id === c.target);
        if (at < 0) continue;
        if (c.drop) { g[k].splice(at, 1); return; }
        const was = g[k][at];
        g[k][at] = k === 'samples' ? { ...was, html: c.html, changed: [...(was.changed || []), c.text] } : k === 'choices' ? { ...was, answer: c.after } : { ...was, text: c.after, ...(c.gone === undefined ? {} : { gone: c.gone }) };
        return;
    }
}

/**
 * 公開しないことのページ（design-handoff.js の `kind:'private'`）への答え。言い換えると決めた言葉と、出してよいと答えた言葉（D39）。
 * @param {object[]} answers 設計の記録の answers
 * @returns {{swaps:Array<{word:string, say:string}>, allowed:string[]}}
 */
function privateAnswers(answers) {
    const swaps = [];
    const allowed = [];
    for (const { page, form } of answers) {
        for (const h of (page && page.kind === 'private' && form && page.hits) || []) {
            const c = form.choices[h.id];
            if (c && c.choice === 0) swaps.push({ word: h.word, say: h.say });
            else if (c && c.choice === 1) allowed.push(h.word);
        }
    }
    return { swaps, allowed };
}

/** 言い換えると決めた言葉を、文に当てる */
const swapWords = (text, swaps) => swaps.reduce((t, s) => t.split(s.word).join(s.say), String(text || ''));

/**
 * これまでの答えから、人間が合意した内容を組み立てる。検証で変わった所は、合意された答えがあるときだけ入る。
 * 選ばれた答えには、段をまたいで重ならない番号（H1…）を付ける。言葉で書いた答え（どれでもない）は、AI が案に直してから合意されるので入れない。
 * @param {object[]} answers 設計の記録の answers
 * 公開しないことの言い換えは、全部の文に当てる（聞いたこと自体は、決まったこととして残さない。残すと、その言葉が公開の文に出る）。
 * @returns {{stories:object[], criteria:object[], decided:object[], samples:object[], choices:Array<{id:string, text:string, answer:string}>, swaps:Array<{word:string, say:string}>}}
 */
function agreedOf(answers) {
    const g = { stories: [], criteria: [], decided: [], samples: [], choices: [] };
    let n = 0;
    for (const { page, form, next } of answers) {
        if (!page || !form || ['private', 'host'].includes(page.kind)) continue;
        for (const q of page.questions || []) {
            const c = form.choices[q.id];
            if (!c) continue;
            const at = g.choices.findIndex((x) => x.text === q.text);
            const id = at < 0 ? `H${n += 1}` : g.choices[at].id;
            if (at >= 0) g.choices.splice(at, 1);
            if (Number.isInteger(c.choice)) g.choices.push({ id, text: q.text, answer: q.options[c.choice] });
        }
        if (next !== 'agree') continue;
        if (page.stage === 'story') g.stories = [...page.items];
        else if (page.stage === 'criteria') Object.assign(g, { criteria: [...page.items], decided: [...(page.decided || [])], samples: [...(page.samples || [])] });
        else if (page.kind === 'changes') for (const c of page.items) applyChange(g, c);
    }
    const { swaps } = privateAnswers(answers);
    const said = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, k === 'id' || k === 'html' ? v : Array.isArray(v) ? v.map((t) => (typeof t === 'string' ? swapWords(t, swaps) : t)) : typeof v === 'string' ? swapWords(v, swaps) : v]));
    if (swaps.length) for (const k of Object.keys(g)) g[k] = g[k].map(said);
    return { ...g, swaps };
}

/** 表の 1 行に入る文にする（改行と `|` で、表・節が壊れないように。コメントの目印も作らせない）。検証と EPIC の本文が同じ文になるよう、どちらもこれを通す */
const oneLine = (s) => escapeMarkers(s || '').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '｜').trim();

/** 「人間が決めたこと」の行（合意したストーリー・選ばれた答え・見本の変更）。検証の仕様書と EPIC の本文で同じものを使う */
function decidedByHuman(agreed, storyMd) {
    // 見本の変更は、絵だけが変わり基準の文に出ない。合意した文を渡さないと、場面の AI がまた「決まらない」と書く
    const drawn = (agreed.samples || []).flatMap((s) => (s.changed || []).map((t) => `- 画面の見本「${oneLine(s.text)}」の変更: ${oneLine(t)}`));
    // ストーリーの節は AI が書き、機械は番号しか照らさない。合意した文をいつも並べ、変更に合意したあとの古い文や、意味のずれを、場面の AI が見つけられるようにする
    const ids = /^### S\d/m.test(String(storyMd || '')) ? sceneStoryIds(agreed.stories) : null;
    const stories = agreed.stories.map((s, i) => `- ストーリー${ids ? ` ${ids[i]}` : ''}: ${oneLine(s.text)}`);
    return [...stories, ...agreed.choices.map((c) => `- ${oneLine(c.text)} → ${oneLine(c.answer)}`), ...drawn];
}

/**
 * 検証に使う EPIC の本文（GitHub には書かない）。仕様書は `epic-verify spec` と同じ関数がここから作る。
 * いまの動き・確かめ方・見本の絵・書いた言葉は、答えを誘うので入れない（e4）。
 * @param {object} agreed {@link agreedOf}
 * @param {object[]} decided 検証で決めたこと
 * @param {string} storyMd 「## ストーリー」の節
 * @returns {string}
 */
function verifyBody(agreed, decided, storyMd) {
    const swap = (t) => swapWords(t, agreed.swaps || []);
    const list = (head, rows) => (rows.length ? [`## ${head}`, '', ...rows, ''] : []);
    return [swap(storyMd).trim(), '',
        ...list('人間が決めたこと', decidedByHuman(agreed, storyMd)),
        '## 受け入れ基準', '', '| 番号 | 基準 |', '|---|---|', ...agreed.criteria.map((c) => `| ${c.id} | ${oneLine(c.text)} |`), '',
        ...list('AI が決めたこと', agreed.decided.map((d) => `- **${d.id}** ${oneLine(d.text)}`)),
        ...list('検証で決めたこと', decided.map((d) => `- **${d.id}** ${oneLine(swap(d.text))}`))].join('\n');
}

// ---- ファイルの検査 ----

/** 合意したストーリー（T1…）を、ストーリーの節の番号（S1…）にする。番号が重なるなら、並びの順 */
function sceneStoryIds(stories) {
    const ids = stories.map((s) => `S${s.id.slice(1)}`);
    return new Set(ids).size === ids.length ? ids : stories.map((s, i) => `S${i + 1}`);
}

/**
 * ストーリーの節を、検証に使ってよいか。合意したストーリーを落とすと、通しの場面が無いまま合格してしまう。
 * @param {string} md
 * @param {Array<{id:string, text?:string}>} stories 合意したストーリー
 * @returns {string[]}
 */
function storyProblems(md, stories) {
    const form = sectionProblems(md);
    // 検証の道具は、コメントやコードの中の見出しも節として読む。隠れた「## 受け入れ基準」で、合意した基準の表が置きかわらないようにする
    if (!form.length && md.trim().split('\n').slice(1).some((l) => /^\s*#{1,2}\s/.test(l))) form.push('コメントかコードの中に、節の見出しがある');
    if (form.length) return form.map((p) => `story.md: ${p}`);
    const r = checkEpicStory({ body: md });
    if (!r.ok) return r.problems.map((p) => `story.md: ${p}`);
    // 先生も生徒も使わない EPIC には S の番号が無い。合意した文が、そのまま入っているかを見る
    if (r.mode === 'internal') return stories.filter((s) => !md.includes(str(s.text))).map((s) => `story.md: 合意したストーリー ${s.id} の文が無い`);
    const want = sceneStoryIds(stories);
    const have = r.stories.map((s) => s.id);
    const diff = [...want.filter((id) => !have.includes(id)).map((id) => `${id} が無い`), ...have.filter((id) => !want.includes(id)).map((id) => `${id} は合意したストーリーに無い`)];
    return diff.map((p) => `story.md: ${p}（T1 は S1 の形で、全部を 1 つずつ書く）`);
}

/** 試作と場面が読み込んでよいもの。ほかの作業・設計の記録を読まない形にする */
function importProblems(name, text) {
    const used = [...text.matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"\n]+)['"]/g)].map((m) => m[1]).filter((m) => !['node:assert', 'node:assert/strict'].includes(m));
    return used.length || /\brequire\s*\(|\bimport\s*\(/.test(text) ? [`${name}: 読み込んでよいのは node:assert/strict だけ`] : [];
}

/** 届いたファイルの検査（内部用） */
function fileProblems(step, files, agreed, hostOnly) {
    const out = (hostOnly ? [] : NEEDS[step]).filter((n) => !str(files[n])).map((n) => `${n} が無いか空`);
    if (str(files['story.md'])) out.push(...storyProblems(files['story.md'], agreed.stories));
    for (const n of ['proto.mjs', 'scenes.mjs']) if (str(files[n])) out.push(...importProblems(n, files[n]));
    return out;
}

// ---- worker の仕事の結果 ----

/** 変わる所 1 つの検査。前の文は、AI に書かせず、合意したページから写す（G8・D4） */
function readChange(c, agreed, out) {
    out.push(...textProblems(`${c.id}: text`, c.text), ...textProblems(`${c.id}: why`, c.why), ...earlierOf(c));
    const kind = ['stories', 'criteria', 'decided', 'samples', 'choices'].find((k) => agreed[k].some((x) => x.id === c.target));
    if (!kind) { out.push(`${c.id}: 合意した内容に ${str(c.target) || '（target が無い）'} が無い`); return null; }
    const was = agreed[kind].find((x) => x.id === c.target);
    const base = { id: c.id, target: c.target, text: c.text, why: c.why, earlier: c.earlier };
    if (c.drop === true) {
        if (kind === 'choices') out.push(`${c.id}: 人間が選んだ答えは、やめずに after に新しい答えを書く`);
        return { ...base, drop: true, before: kind === 'choices' ? was.answer : was.text, ...(kind === 'samples' ? { htmlBefore: was.html } : {}) };
    }
    if (kind === 'samples') {
        if (!str(c.html)) out.push(`${c.id}: 見本（${c.target}）の変更には、直したあとの html が要る`);
        else if (c.html === was.html) out.push(`${c.id}: 前と変わっていない`);
        return { ...base, before: was.text, htmlBefore: was.html, html: c.html };
    }
    out.push(...textProblems(`${c.id}: after`, c.after));
    const before = kind === 'choices' ? was.answer : was.text;
    const gone = kind === 'criteria' && c.gone !== undefined && str(c.gone) !== str(was.gone);
    if (gone) out.push(...textProblems(`${c.id}: gone`, c.gone));
    if (str(c.after) === str(before) && !gone) out.push(`${c.id}: 前と変わっていない`);
    return { ...base, before, after: c.after, ...(gone ? { goneBefore: was.gone, gone: c.gone } : {}) };
}

/** 「決まらない場面」を控えに足す。前に答えたものがもう一度挙がったら、答えが足りていないので、答えを消す */
function noteOpens(opens, texts) {
    const out = opens.map((o) => (texts.includes(o.text) ? { ...o, answer: null } : o));
    for (const text of texts) if (!out.some((o) => o.text === text)) out.push({ id: `O${out.length + 1}`, text, answer: null });
    return out;
}

/**
 * worker の 1 区切りの結果を読む。
 * @param {object} v 検証の記録
 * @param {object} agreed 合意した内容
 * @param {{work:object, files?:Object<string,string>, fileProblems?:string[], hosts?:object[]}} ev hosts は、もう記録にあるホストへの頼み。 files は、fix では前に流したときから変わったものだけ
 * @returns {{problems:string[]}|{verify:object, page?:object, hosts?:object[]}} page があれば人間に見せる。hosts は新しい頼み
 */
function verifyWork(v, agreed, ev) {
    const w = ev.work;
    const files = ev.files || {};
    if (!isObject(w)) return { problems: ['work が無い'] };
    const out = [...(ev.fileProblems || [])];
    const extra = Object.keys(w).filter((k) => !WORK_KEYS[v.step].includes(k));
    if (extra.length) out.push(`この区切りの結果に入れられない欄がある: ${extra.join('・').slice(0, 200)}`);
    if (w.more === true) {
        if (v.more >= VERIFY_MAX_MORE) out.push(`続きから始めた回が ${VERIFY_MAX_MORE} 回を超えた。この回で終える`);
        return out.length ? { problems: out } : { verify: { ...v, more: v.more + 1, memo: str(w.memo).slice(0, MAX_TEXT) } };
    }
    // ホストの手が要るので、この区切りはまだできていない（D23）
    const asked = Array.isArray(w.hosts) ? w.hosts : [];
    const hostOnly = asked.length > 0 && !(w.changes || []).length && !(w.questions || []).length;
    out.push(...hostProblems(w.hosts, ev.hosts), ...fileProblems(v.step, files, agreed, hostOnly));
    const lists = {};
    for (const k of ['changes', 'decided', 'questions', 'again']) {
        lists[k] = w[k] === undefined ? [] : w[k];
        if (!Array.isArray(lists[k]) || lists[k].length > MAX_ROWS) { out.push(`${k} は ${MAX_ROWS} 個までの並びにする`); lists[k] = []; }
    }
    if (w.openAnswers !== undefined && !isObject(w.openAnswers)) out.push('openAnswers は {"O1":"D9"} の形にする');
    const openAnswers = isObject(w.openAnswers) ? w.openAnswers : {};
    const agreedIds = ['stories', 'criteria', 'decided', 'choices'].flatMap((k) => agreed[k].map((x) => x.id));

    const rows = numberedRows([...lists.changes, ...lists.decided, ...lists.questions], out);
    const only = (k) => rows.filter((x) => lists[k].includes(x));
    for (const d of only('decided')) {
        if (agreedIds.includes(d.id)) out.push(`${d.id}: 合意ずみの番号。変えるなら changes に書いて、人間に見せる`);
        else if (!DECIDED_ID_RE.test(d.id)) out.push(`${d.id}: 検証で決めたことの番号は D9 か E9 の形にする`);
        out.push(...textProblems(`${d.id}: text`, d.text), ...earlierOf(d));
    }
    for (const q of only('questions')) out.push(...textProblems(`${q.id}: text`, q.text), ...earlierOf(q), ...optionProblems(q.id, q));
    const items = only('changes').map((c) => readChange(c, agreed, out)).filter(Boolean);
    if (new Set(items.map((c) => c.target)).size < items.length) out.push('同じ所の変更が 2 つある。1 つにまとめる');
    if (agreed.criteria.length && agreed.criteria.every((a) => items.some((c) => c.target === a.id && c.drop))) out.push('基準を全部やめる変更は出せない');
    if (items.reduce((n, c) => n + str(c.html).length, 0) > MAX_SAMPLE_HTML) out.push(`見本の HTML が大きすぎる（合わせて ${MAX_SAMPLE_HTML} 字まで）`);
    const sceneIds = [...sceneStoryIds(agreed.stories), ...agreed.criteria.map((c) => c.id)];
    for (const id of lists.again) if (!sceneIds.includes(id)) out.push(`again に、ストーリー（S1 の形）でも基準でもない番号がある: ${String(id).slice(0, 20)}`);

    const decided = [...v.decided.filter((d) => !only('decided').some((x) => x.id === d.id)), ...only('decided').map(({ id, text, earlier }) => ({ id, text, earlier }))];
    const known = [...agreedIds, ...decided.map((d) => d.id), ...rows.filter((x) => !lists.decided.includes(x)).map((x) => x.id)];
    for (const [id, to] of Object.entries(openAnswers)) {
        if (!v.opens.some((o) => o.id === id)) out.push(`openAnswers の ${id.slice(0, 20)} は、決まらない場面に無い`);
        else if (!known.includes(to)) out.push(`${id}: 答えの番号 ${String(to).slice(0, 20)} が、合意した内容にも、検証で決めたことにも無い`);
    }
    const opens = v.opens.map((o) => (Object.prototype.hasOwnProperty.call(openAnswers, o.id) ? { ...o, answer: openAnswers[o.id] } : o));
    const respec = lists.decided.length || Object.keys(openAnswers).length || lists.again.length || files['story.md'] !== undefined || files['ops.md'] !== undefined;
    const asks = items.length || lists.questions.length || asked.length;
    if (v.step === 'fix' && !hostOnly) {
        for (const o of opens) if (!o.answer) out.push(`${o.id}（${o.text.slice(0, 60)}）に、どの決め・基準が答えるかが無い（openAnswers）`);
        if (!respec && !asks && !Object.keys(files).length) out.push('何も直していない');
    }
    if (v.reply && !asks) out.push('人間が「違う」を付けずに言葉を書いた。読んで直し、変わる所（changes）か質問（questions）のページをもう一度出す');
    if (out.length) return { problems: out };

    const base = { ...v, opens, decided, again: lists.again, more: 0, memo: '', fresh: false };
    if (hostOnly) return { verify: base, hosts: asked, page: hostPage('verify', str(w.summary).slice(0, MAX_TEXT) || SUMMARY.ask) };
    if (asks) {
        return { verify: base, hosts: asked, page: { stage: 'verify', kind: 'changes', summary: str(w.summary).slice(0, MAX_TEXT) || (items.length ? '検証で、ここが変わります。これでよいですか？' : '検証の途中で、決めてほしいことが出ました。'),
            items, questions: lists.questions } };
    }
    // 試作を書くあいだに足した決めも、場面の AI に見せてから流す。見せないと、その決めを確かめる場面が無いまま合格する
    const step = v.step === 'spec' ? 'scenes' : v.step === 'scenes' ? (v.proto ? 'run' : 'proto') : respec ? 'scenes' : 'run';
    return { verify: { ...base, step, proto: v.proto || v.step === 'proto' } };
}

// ---- 流した結果 ----

const lines = (v) => (Array.isArray(v) ? v : []).slice(0, 200).map((x) => String(x).slice(0, MAX_TEXT));

/** `epic-verify` の結果のうち、記録に残すもの（長さをそろえる） */
function cleanOutcome(o) {
    const n = (v) => (Number.isInteger(v) ? v : 0);
    return { ok: o.ok === true, broken: o.broken || null, scenes: n(o.scenes), passed: n(o.passed), bugs: n(o.bugs), found: n(o.found), open: n(o.open),
        opens: lines(o.opens), missed: lines(o.missed), problems: lines(o.problems),
        failed: (Array.isArray(o.failed) ? o.failed : []).slice(0, 200).map((f) => ({ name: String(f.name).slice(0, 200), why: String(f.why).slice(0, 600) })) };
}

/** 合格しないまま止まったときのページ（D3） */
function failedPage(v, o) {
    const failed = [...o.failed.map((f) => `場面「${f.name}」: ${f.why}`), ...o.missed.map((b) => `わざと入れたまちがいを見つけられない: ${b}`), ...o.opens.map((t) => `決まらない場面: ${t}`)];
    return { stage: 'verify', kind: 'failed', items: [], questions: [], failed: (failed.length ? failed : o.problems).slice(0, MAX_ROWS),
        summary: `試作での検証を ${v.rounds} 回流しましたが、合格しませんでした。何も書かずに送ると、AI がもう ${VERIFY_MAX_FAILS} 回まで試します。言葉を送ると、見本と基準に戻って直します。` };
}

/**
 * 流した結果で、次を決める（G8・D3）。
 * @param {object} v 検証の記録
 * @param {object} raw `epic-verify run --detail` の結果
 * @returns {{verify:object, passed?:boolean, page?:object, problems?:string[]}}
 */
function verifyRan(v, raw) {
    const o = cleanOutcome(raw);
    const rounds = v.rounds + 1;
    if (o.ok) return { passed: true, verify: { ...v, rounds, last: o, result: { scenes: o.scenes, passed: o.passed, bugs: o.bugs, found: o.found, open: o.open, rounds, section: str(raw.section) } } };
    const onlyOpen = o.open > 0 && !o.failed.length && !o.missed.length && o.problems.length <= 1;
    const next = { ...v, rounds, last: o, opens: noteOpens(v.opens, o.opens), fails: v.fails + (onlyOpen || o.broken === 'scenes' ? 0 : 1), fresh: false };
    if (next.fails >= VERIFY_MAX_FAILS || rounds >= VERIFY_MAX_ROUNDS) return { verify: { ...next, step: 'fix' }, page: failedPage(next, o) };
    // 場面のファイルそのものが読めないときは、書いた AI に返す（試作の中身は伝えない）
    if (o.broken === 'scenes') return { verify: { ...next, step: 'scenes' }, problems: o.problems };
    return { verify: { ...next, step: 'fix' } };
}

/**
 * 検証の段のページへの答え（D2・D10・D38）。
 * @returns {{stage:string, verify:object}}
 */
function verifyAnswer(v, page, said) {
    const again = { ...v, fails: 0, rounds: 0, more: 0, memo: '', fresh: true };
    const back = { stage: 'criteria', verify: v };
    if (page.kind === 'failed') return said.next === 'agree' ? { stage: 'verify', verify: { ...again, step: 'fix' } } : back;
    if (Object.keys(said.rows).length) return back;
    // 言葉だけ・「どれでもない」は、合意とみなさない。変わる所のページをもう一度出す
    if (said.next !== 'agree') return { stage: 'verify', verify: { ...v, step: 'spec', reply: true, fresh: true } };
    // ホストの結果を見たときも、仕様書から検証し直す（D22）。頼みだけのページは、前に書いた言葉への返事ではないので、応える約束を残す（D10）
    return { stage: 'verify', verify: { ...again, step: 'spec', proto: false, reply: page.kind === 'host' && Boolean(v.reply) } };
}

/** 検証の段の、いまの様子の文 */
function verifyNote(rec, o) {
    const v = rec.verify;
    if (rec.stopped) return `検証を続けられませんでした。${rec.stopped.reason}`;
    if (rec.turn === 'human') {
        if (!rec.draft) return '検証は、もう一度頼むと始まります。';
        return rec.draft.clash ? '進行中の、ほかの設計と食い違う所がありました。まだ渡していません。' : rec.draft.kind === 'failed' ? '試作での検証に合格しませんでした。どう進めるかを決めてください。'
            : rec.draft.items.length ? '検証で、合意した内容に変わる所が出ました。' : '検証の途中で、決めてほしいことが出ました。';
    }
    if (rec.startedAt) return `AI が試作で検証しています。全部合格して、合意が変わらなければ、次へ進みます。${v ? DOING[v.step] : ''}`;
    return o.paused ? '検証の続きは、autopilot を再開すると自動で始まります。' : o.wait ? `検証の続きを待っています。${o.wait}` : '検証の続きは、AI の手が空くと、自動で始まります。';
}

/** 合格した結果の 1 文 */
function passedLine(v) {
    const r = v.result;
    return `検証が全部合格しました（場面 ${r.passed} / ${r.scenes}・わざと入れたまちがい ${r.found} / ${r.bugs}）。`;
}

module.exports = {
    VERIFY_MAX_FAILS, VERIFY_MAX_ROUNDS, VERIFY_MAX_MORE, newVerify, isVerify, agreedOf, privateAnswers, swapWords, oneLine, decidedByHuman, verifyBody, storyProblems, noteOpens, verifyWork, verifyRan, verifyAnswer, verifyNote, passedLine,
};
