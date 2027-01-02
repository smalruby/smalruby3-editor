'use strict';
/**
 * design.js — モニターから頼む EPIC の設計の段と番（#6126・EPIC #6012）の純粋関数。
 *
 * 段の移り方は {@link designStep} の 1 か所だけで決める（G7）。いまの段・いまの回に合わない結果は、何も変えずに捨てる（D31）。
 * 会話で進める設計の印（epic-turn.js・GitHub のコメント）とは別の記録で、互いに書きかえない。記録の I/O は design-io.js。
 * I/O・時計を持ち込まない。
 */
const { earlierProblems } = require('./consultation');
const { emptyForm, designLacks, mergeDesignPatch, sentForm, sameForm, formWords, carryForm, answerLines } = require('./design-answer');

/** 設計の段。並びは進む順（docs/autopilot/state-machine.md の「設計の段と番」） */
const DESIGN_STAGES = Object.freeze([
    { key: 'story', label: 'ストーリー' },
    { key: 'criteria', label: '見本と基準' },
    { key: 'verify', label: '検証' },
    { key: 'handoff', label: 'autopilot に渡す' },
]);
const STAGE_KEYS = DESIGN_STAGES.map((s) => s.key);
const TURNS = ['ai', 'human', 'done'];
const WHO = { ai: 'AI の番', human: '人間の番', done: '渡した' };
/** 案を作っているあいだの文（合意した絵と同じ言葉） */
const WORKING = {
    story: 'AI が、前の決めを探して、ストーリーの案を作っています。',
    criteria: 'AI が、動く見本と受け入れ基準を作っています。',
    verify: 'AI が試作で検証しています。全部合格して、合意が変わらなければ、次へ進みます。',
    handoff: 'AI が autopilot に渡しています。',
};

/** 案が届かない・差し戻しがこの回数続いたら、人間の番に出して止まる */
const DESIGN_MAX_TRIES = 3;
/** 1 つの案の項目・質問の数と、文の長さの上限（読める量にし、記録を太らせない） */
const MAX_ROWS = 30;
const MAX_TEXT = 1000;
const ID_RE = /^[A-Za-z]\d{1,3}$/;
const EARLIER_LABEL = '前の決め';
/** 段ごとに、案に入れてよい欄。ほかの段の中身が混ざった案は差し戻す（G7）。ここに無い段は、動かす AI がまだ無い（作る子が足す） */
const DRAFT_KEYS = {
    story: ['stage', 'summary', 'items', 'questions'],
    criteria: ['stage', 'summary', 'items', 'questions', 'decided', 'samples', 'noSample'],
};
/** 受け入れ基準の 1 行に要る欄（.claude/skills/epic-design の 3 の表） */
const CRITERIA_FIELDS = ['now', 'gone', 'check'];
/** 見本の数と、HTML の合計の長さ（記録と答えに残るので、太らせない） */
const MAX_SAMPLES = 5;
const MAX_SAMPLE_HTML = 200000;

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** 文の欄 1 つの検査（内部用） */
function textProblems(name, v) {
    const t = str(v);
    return !t ? [`${name} が無い`] : t.length > MAX_TEXT ? [`${name} が長すぎる（${MAX_TEXT} 字まで）`] : [];
}

/** 質問の選択肢の検査（内部用） */
function optionProblems(id, q) {
    const ok = Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 6 && q.options.every((o) => !textProblems('', o).length);
    if (!ok) return [`${id}: options は 2〜6 個の文にする`];
    return Number.isInteger(q.recommend) && q.recommend >= 0 && q.recommend < q.options.length ? [] : [`${id}: recommend（おすすめの番号。0 から）が無い`];
}

/**
 * AI の案を、人間に見せてよいか。前の決めの無い項目・質問は、見せる前に AI へ差し戻す（D12）。
 * @param {*} draft { stage, summary, items:[{id, text, earlier}], questions:[{id, text, earlier, options, recommend}] }
 * @param {string} stage いまの段
 * @returns {string[]} 直すこと。空なら見せてよい
 */
function designDraftProblems(draft, stage) {
    if (!isObject(draft)) return ['案（draft）が無い'];
    const allowed = DRAFT_KEYS[stage];
    if (!allowed || draft.stage !== stage) return [`案の段（stage）が、いまの段（${stage}）と違う`];
    const out = [];
    const extra = Object.keys(draft).filter((k) => !allowed.includes(k));
    if (extra.length) out.push(`この段の案に入れられない欄がある: ${extra.join('・').slice(0, 200)}`);
    out.push(...textProblems('summary', draft.summary));
    const items = draft.items;
    const questions = draft.questions === undefined ? [] : draft.questions;
    if (!Array.isArray(items) || !items.length || items.length > MAX_ROWS) return [...out, `items は 1〜${MAX_ROWS} 個にする`];
    if (!Array.isArray(questions) || questions.length > MAX_ROWS) return [...out, `questions は ${MAX_ROWS} 個までの並びにする`];
    const decided = draft.decided === undefined ? [] : draft.decided;
    const samples = draft.samples === undefined ? [] : draft.samples;
    if (!Array.isArray(decided) || decided.length > MAX_ROWS) return [...out, `decided は ${MAX_ROWS} 個までの並びにする`];
    if (!Array.isArray(samples) || samples.length > MAX_SAMPLES) return [...out, `samples は ${MAX_SAMPLES} 個までの並びにする`];
    if (stage === 'criteria' && !samples.length && !str(draft.noSample)) out.push('見本（samples）が無い。画面が変わらない EPIC なら、noSample に理由を書く');
    const seen = new Set();
    for (const row of [...items, ...questions, ...decided, ...samples]) {
        if (!isObject(row) || typeof row.id !== 'string' || !ID_RE.test(row.id)) { out.push('項目・質問の番号（id）は T1・Q1 の形にする'); continue; }
        if (seen.has(row.id)) out.push(`${row.id}: 番号が重なっている`);
        seen.add(row.id);
        out.push(...textProblems(`${row.id}: text`, row.text));
        if (samples.includes(row)) { if (!str(row.html)) out.push(`${row.id}: html が無い`); continue; }
        out.push(...earlierProblems(EARLIER_LABEL, row.earlier).map((p) => `${row.id}: ${p}`));
        if (stage === 'criteria' && items.includes(row)) for (const k of CRITERIA_FIELDS) out.push(...textProblems(`${row.id}: ${k}`, row[k]));
        if (questions.includes(row)) out.push(...optionProblems(row.id, row));
    }
    const size = samples.reduce((n, x) => n + (isObject(x) ? str(x.html).length : 0), 0);
    if (size > MAX_SAMPLE_HTML) out.push(`見本の HTML が大きすぎる（合わせて ${MAX_SAMPLE_HTML} 字まで。いま ${size} 字）`);
    return out;
}

/**
 * 結果ペイロードの `design` の形（contract.js が呼ぶ）。案の中身は {@link designDraftProblems} が見て、差し戻しに使う。
 * @param {*} d
 * @returns {string[]}
 */
function designResultErrors(d) {
    if (!isObject(d)) return ['design must be an object'];
    const out = [];
    if (!Number.isInteger(d.epic) || d.epic <= 0) out.push('design.epic must be a positive integer');
    if (!Number.isInteger(d.run) || d.run <= 0) out.push('design.run must be a positive integer');
    if (!isObject(d.draft)) out.push('design.draft must be an object');
    return out;
}

/** 続けて失敗した回を数え、次の回へ進めるか、人間の番に出して止める（内部用） */
function retryOrStop(rec, { at, problems, final }) {
    const tries = rec.tries + 1;
    const base = { ...rec, tries, problems, draft: null, startedAt: null, aiAt: at };
    if (!final && tries < DESIGN_MAX_TRIES) return { ...base, turn: 'ai', run: rec.run + 1 };
    return { ...base, turn: 'human', stopped: { at, reason: problems.join('。').slice(0, MAX_TEXT) } };
}

/** その回に人間が見ていたページ（送った答えに残っている。まだ送っていなければ、いまの案） */
function pageOfRun(rec, run) {
    const a = rec.answers.find((x) => x.run === run);
    return (a && a.page) || (run === rec.run ? rec.draft : null) || null;
}

/** いま答えてよいページか（内部用） */
const isAnswerable = (rec, run) => rec.turn === 'human' && Boolean(rec.draft) && run === rec.run;

/** 起きることごとの移り方。back・quit・verified・handoff は、作る子がここに足す（無いものは受け取らない） */
const STEPS = {
    // firstRun は、はじめの回の番号。閉じて頼み直した設計の回が前の設計の回と重なると、開いたままの前のページから、見ていない案に答えられてしまう
    ask(rec, ev) {
        if (rec && !(rec.stopped || (ev.stale === true && rec.turn === 'ai'))) return { why: 'この EPIC は、もう設計を頼んであります' };
        if (rec) return { rec: { ...rec, turn: 'ai', run: rec.run + 1, tries: 0, stopped: null, askedAt: ev.at, startedAt: null } };
        return { rec: { epic: ev.epic, title: ev.title || '', stage: 'story', turn: 'ai', run: ev.firstRun || 1, tries: 0, askedAt: ev.at, startedAt: null, aiAt: null,
            draft: null, problems: [], answers: [], form: null, stopped: null } };
    },
    start(rec, ev) {
        return rec.turn === 'ai' && !rec.startedAt ? { rec: { ...rec, startedAt: ev.at, aiAt: ev.at } } : { why: 'AI の番ではないか、もう動いています' };
    },
    result(rec, ev) {
        if (rec.turn !== 'ai' || !rec.startedAt) return { why: 'AI の番ではない' };
        if (ev.run !== rec.run) return { why: `前の回（${ev.run}）の結果。いまは ${rec.run}` };
        if (ev.stage !== rec.stage) return { why: `いまの段（${rec.stage}）の結果ではない` };
        const problems = designDraftProblems(ev.draft, rec.stage);
        if (problems.length) return { rec: retryOrStop(rec, { at: ev.at, problems }) };
        // 送る前に残っていた言葉は、出し直したページに移す（D21・D36）
        const form = rec.form ? carryForm(rec.form, pageOfRun(rec, rec.form.run), ev.draft, rec.run) : null;
        return { rec: { ...rec, turn: 'human', draft: ev.draft, form, problems: [], tries: 0, startedAt: null, aiAt: ev.at } };
    },
    // 書きかけ（D20）。先に送られたあとに届いた言葉も捨てず、次のページに残す
    save(rec, ev) {
        if (isAnswerable(rec, ev.run)) {
            const form = rec.form || emptyForm(rec.run);
            return { rec: { ...rec, form: { ...mergeDesignPatch(form, ev.patch), run: rec.run, rev: form.rev + 1 } } };
        }
        const was = pageOfRun(rec, ev.run);
        if (!was || ev.run >= rec.run) return { why: 'このページは、もう使われていません', code: 'moved' };
        const words = mergeDesignPatch(emptyForm(ev.run), ev.patch);
        // いまのページがあれば、そこへ。まだ無ければ、書いたページの形のまま持っておく
        if (rec.turn === 'human' && rec.draft) return { late: true, rec: { ...rec, form: carryForm(words, was, rec.draft, rec.run, rec.form) } };
        const kept = rec.form && rec.form.run !== ev.run ? carryForm(rec.form, pageOfRun(rec, rec.form.run), was, ev.run) : rec.form || emptyForm(ev.run);
        return { late: true, rec: { ...rec, form: { ...mergeDesignPatch(kept, ev.patch), run: ev.run, rev: kept.rev + 1 } } };
    },
    // ［答えを送る］（G5）。key は押した 1 回の印。返事を受け取れずに送り直したものは、2 度数えない
    answer(rec, ev) {
        const sent = rec.answers.find((a) => a.run === ev.run);
        if (sent) return sent.key === ev.key ? { rec } : { code: 'sent', why: 'もう 1 つの画面から、先に答えが送られています。書き足すことは、次のページで書いてください' };
        if (!isAnswerable(rec, ev.run)) return { code: 'moved', why: 'いまは、このページの答えを受け取れません。ページが新しくなっています' };
        const page = rec.draft;
        const form = rec.form || emptyForm(rec.run);
        if (!sameForm(page, ev.seen, form)) return { code: 'changed', why: '別の画面で書きかえられていたので、送りませんでした。いまの書きかけを出しました。確かめてから、もう一度送ってください' };
        const lacks = designLacks(page, form);
        if (lacks.length) return { code: 'lacks', why: lacks.join('') };
        const said = sentForm(page, form);
        const answers = [...rec.answers, { stage: rec.stage, run: rec.run, at: ev.at, next: said.next, page, form: said, key: ev.key }];
        const stage = said.next === 'agree' ? STAGE_KEYS[STAGE_KEYS.indexOf(rec.stage) + 1] : rec.stage;
        return { rec: { ...rec, answers, stage, turn: DRAFT_KEYS[stage] ? 'ai' : 'human', run: rec.run + 1, tries: 0, problems: [], draft: null, form: null, startedAt: null } };
    },
    fail(rec, ev) {
        if (rec.turn !== 'ai' || ev.run !== rec.run) return { why: '前の回の失敗' };
        return { rec: retryOrStop(rec, { at: ev.at, problems: [str(ev.reason) || '理由は分かりません'], final: ev.final === true }) };
    },
    // daemon を起動し直すと worker も止まる（shutdownTerminal）。失敗に数えず、同じ段を始め直す（D19）
    restart(rec, ev) {
        return rec.turn === 'ai' && rec.startedAt ? { rec: { ...rec, run: rec.run + 1, startedAt: null, aiAt: ev.at } } : { why: '始め直すものが無い' };
    },
    // 閉じた・会話の設計で合意の行が書かれた。どちらも、この設計は終わり
    close() { return { rec: null }; },
};

/**
 * 設計の状態の機械。起きたことを受け、次の記録を返す。受け取らないときは ok:false で、記録は元のまま。
 * @param {object|null} rec いまの記録
 * @param {object} ev { type, at, … }
 * @returns {{ok:boolean, rec:(object|null), why?:string, code?:string, late?:boolean}}
 */
function designStep(rec, ev) {
    const step = Object.prototype.hasOwnProperty.call(STEPS, ev.type) ? STEPS[ev.type] : null;
    if (!step || (!rec && ev.type !== 'ask')) return { ok: false, rec, why: step ? 'この EPIC の設計の記録が無い' : 'まだ受け取れない操作' };
    const r = step(rec, ev);
    return r.why ? { ok: false, rec, why: r.why, ...(r.code ? { code: r.code } : {}) } : { ok: true, rec: r.rec, ...(r.late ? { late: true } : {}) };
}

/** まだ autopilot に渡していない設計か */
function designIsOpen(rec) { return Boolean(rec) && rec.turn !== 'done'; }

/**
 * 次に AI を動かす設計。AI は 1 つずつなので、動いているものがあれば null。人間の答えを受けたものを、案を作るものより先にする（D16）。
 * @param {object[]} recs
 * @returns {object|null}
 */
function designNext(recs) {
    const ai = recs.filter((r) => r && r.turn === 'ai');
    if (ai.some((r) => r.startedAt)) return null;
    const fresh = (r) => (r.answers.length ? 0 : 1);
    return ai.sort((a, b) => fresh(a) - fresh(b) || a.askedAt - b.askedAt || a.epic - b.epic)[0] || null;
}

/**
 * 設計中なので、triage・discuss・decompose・「始める」から止める Issue（EPIC と、その下の全部）。
 * @param {object[]} items 板の item（issue・parent）
 * @param {object[]} recs
 * @returns {Object<number, number>} Issue の番号 → 設計中の EPIC の番号
 */
function designHolds(items, recs) {
    const open = new Set(recs.filter(designIsOpen).map((r) => r.epic));
    const byIssue = new Map((items || []).map((it) => [it.issue, it]));
    const out = {};
    for (const it of open.size ? items || [] : []) {
        let n = it.issue;
        for (let i = 0; n != null && i < 10; i++) {
            if (open.has(n)) { out[it.issue] = n; break; }
            const x = byIssue.get(n);
            n = x && x.parent ? x.parent.number : null;
        }
    }
    return out;
}

/**
 * ほかのセッションが設計中なら、だれが進めているか（D29）。頼む前に知らせるために使う。止まったかもしれない印も、知らせる。
 * @param {object} it 板の item（turn・epicWait）
 * @returns {{text:string}|null}
 */
function designOwner(it) {
    const turn = it && it.turn;
    const out = [];
    if (turn && ['designing', 'asking', 'reading'].includes(turn.state)) {
        out.push(`AI のセッションが、会話で設計を進めています${str(turn.note) ? `（${str(turn.note)}）` : ''}${turn.stale ? '。止まっているかもしれません' : ''}`);
    }
    if (str(it && it.epicWait)) out.push(`Project の「EPIC なに待ち」に「${str(it.epicWait)}」と書いてあります`);
    return out.length ? { text: out.join('。') } : null;
}

/**
 * 画面に出す形。だれの番か・4 つの段・いまの様子の文を、ここで決める（画面ごとに決めない）。
 * @param {object} rec
 * @param {{now:number, staleMs:number, paused?:boolean, hostOnly?:boolean}} o hostOnly はホストで続ける EPIC（頼んでも断るので、ボタンを出さない）
 * @returns {object}
 */
function designView(rec, o) {
    // 始まるのを待つあいだは数えない（D42）
    const stale = rec.turn === 'ai' && Boolean(rec.startedAt) && o.now - rec.aiAt > o.staleMs;
    const turn = stale ? 'human' : rec.turn;
    const at = STAGE_KEYS.indexOf(rec.stage);
    const label = DESIGN_STAGES[at].label;
    const last = rec.answers[rec.answers.length - 1] || null;
    const page = rec.turn === 'human' && Boolean(rec.draft);
    // 動かす AI がまだ無い段まで進んだ
    const halted = rec.turn === 'human' && !page && !rec.stopped;
    const got = last ? '答えを受け取りました。' : '頼んであります。';
    const note = stale ? 'AI が長く動いていません。止まっているかもしれません。'
        : rec.stopped ? `AI が ${label} の案を作れませんでした。${rec.stopped.reason}`
            : rec.turn === 'done' ? '検証が全部合格したので、autopilot に渡しました。このあとは「EPIC の流れ」で見られます。'
                : halted ? `${last ? `${DESIGN_STAGES.find((s) => s.key === last.stage).label}に合意しました。` : ''}${label}は、まだモニターから始められません。続きは、セッションの /epic-design で進めてください。`
                    : rec.turn === 'human' ? `${label}の案ができました。`
                        : rec.startedAt ? last && last.next === 'again' && last.stage === rec.stage ? `AI が、答えを読んで、${label}の案を直しています。` : WORKING[rec.stage]
                            : o.paused ? `${got}autopilot を一時停止しているので、再開すると自動で始まります。` : `${got}AI の手が空くと、自動で始まります。`;
    return {
        epic: rec.epic, title: rec.title, stage: rec.stage, turn, who: WHO[turn], stale, stopped: Boolean(rec.stopped), again: !o.hostOnly && (stale || Boolean(rec.stopped)), note,
        stages: DESIGN_STAGES.map((s, i) => ({ key: s.key, label: s.label, state: rec.turn === 'done' || i < at ? 'done' : i === at ? 'now' : 'todo' })),
        page, samples: page && Boolean((rec.draft.samples || []).length), form: page ? rec.form || emptyForm(rec.run) : null, run: rec.run, aiAt: rec.aiAt,
        // 送る前に先を越された言葉（次のページに入る）と、ここまでの答え
        left: page ? '' : formWords(rec.form || null, rec.form ? pageOfRun(rec, rec.form.run) : null),
        history: rec.answers.map((a) => ({ label: DESIGN_STAGES.find((s) => s.key === a.stage).label, lines: answerLines(a) })),
    };
}

/** ファイルから読んだ記録。形の合わないものは使わない（null） */
function normalizeDesignRecord(v) {
    const ok = isObject(v) && Number.isInteger(v.epic) && v.epic > 0 && STAGE_KEYS.includes(v.stage) && TURNS.includes(v.turn)
        && Number.isInteger(v.run) && v.run > 0 && Number.isInteger(v.tries) && Array.isArray(v.answers) && Array.isArray(v.problems);
    return ok ? v : null;
}

module.exports = {
    DESIGN_STAGES, DESIGN_MAX_TRIES, designStep, designDraftProblems, designResultErrors, designView, designOwner, designIsOpen, designHolds, designNext, normalizeDesignRecord,
};
