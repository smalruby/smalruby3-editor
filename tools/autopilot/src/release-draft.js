'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-draft.js — 確認の画面の書きかけの判断の純粋関数（#6076・#6077・EPIC #6006 の B12・D15・D19・D20・D27・D30・D34）。
 *
 * 書きかけは Issue ごとに 1 つで、daemon の側に置く（release-draft-io.js）。どの画面・タブで開いても同じものが出る。
 * 形: `{ round, results: {R1: {verdict, note, marks?, unverified?, resolved?, title, at}}, decisions: {D1: {choice, alternative, note, title, at}}, comment, events, updatedAt }`。
 * `marks` は絵に付けた印（release-marks.js）。言葉と同じに扱い、選んだ答えが消えても残す。
 * `wordsFrom` は、その言葉を書いた版（版が変わって答えを戻したものだけ。書き直すと消える）、`sig` は答えたときの観点の文の印（#6078）。
 * `times` は欄（R1・D1・comment・notYet）ごとの、最後に書いた時刻。2 つの画面で違えば新しいほうを残す（#6129・D27）。
 * `at` は答えを選んだ時刻（daemon の時計）。AI の番に変わったあとに選んだ答えを見分けるために持つ。
 * I/O・時計を持ち込まない。
 */

const { MARKS_MAX, cleanMarks, marksLines } = require('./release-marks');

/** 1 つの欄に置いておける長さ。送れる長さ（2000・4000 字）より長くし、書きすぎた言葉も失わない（送るときに知らせる） */
const MAX_DRAFT_TEXT = 20000;
/** 閉じた Issue の書きかけを残しておく日数（D34。まちがって閉じて、開き直すことがある） */
const DRAFT_KEEP_DAYS = 30;
/** 送れる長さ。release-check.js の normalizeReleaseReviewBody・release-approve.js の cleanAsk と同じ値（release-review-http.test.js が見張る） */
const MAX_NOTE = 2000;
const MAX_COMMENT = 4000;
const MAX_ALTERNATIVE = 500;
/** 画面に渡す、決定待ちの欄ごとの送れる長さ（画面に同じ数字をもう 1 つ書かない） */
const SEND_MAX = { note: MAX_NOTE, alternative: MAX_ALTERNATIVE };
const EVENTS_MAX = 300;
const CHOICES = ['recommended', 'alternative', 'comment'];

const same = (a, b) => String(a || '').replace(/\s+/g, ' ').trim() === String(b || '').replace(/\s+/g, ' ').trim();
const text = (v) => String(v == null ? '' : v);
const isText = (v, max = Infinity) => v == null || (typeof v === 'string' && v.length <= max);
const isMap = (v) => v == null || (typeof v === 'object' && !Array.isArray(v));

/**
 * 画面から届いた書きかけの変更を確かめる。
 * @param {object} body `{issue, round, results?, decisions?, comment?, event?('open'|'close'|'away'), from?}`
 * @param {number} now ms（離れた時刻が先の時刻でないかを見る）
 * @returns {{ok:true, issue:number, round:number, results:object, decisions:object, comment:(string|null), event:(object|null), long:Array<{id:string, size:number, max:number, alternative?:boolean}>}|{ok:false, error:string}}
 *   long は、長すぎて保存できない欄（観点・決定待ちの番号か、`comment`・`notYet`。max は送れる長さ）。ほかの欄は保存できる（{@link withoutLong}）
 */
function cleanPatch(body, now) {
    const no = (error) => ({ ok: false, error });
    const b = body && typeof body === 'object' ? body : {};
    if (!Number.isInteger(b.issue) || b.issue <= 0 || !Number.isInteger(b.round) || b.round <= 0) return no('issue and round (positive integers) required');
    if (!isMap(b.results) || !isMap(b.decisions)) return no('results and decisions must be objects');
    if (!isText(b.comment) || !isText(b.notYet)) return no('comment and notYet must be strings');
    const long = [];
    const measure = (id, t, max, more) => { const size = text(t).length; if (size > MAX_DRAFT_TEXT) long.push({ id, size, max, ...more }); };
    const results = {};
    for (const [id, r] of Object.entries(b.results || {})) {
        if (!/^R\d{1,3}$/.test(id) || !r || ![undefined, null, 'ok', 'ng'].includes(r.verdict) || !isText(r.note) || !isText(r.title, 500)) return no(`results ${id.slice(0, 10)} is malformed`);
        measure(id, r.note, MAX_NOTE);
        const marks = cleanMarks(r.marks);
        if (!marks) return no(`results ${id}: marks are malformed`);
        results[id] = { verdict: r.verdict || null, note: text(r.note), title: text(r.title), ...(marks.length ? { marks } : {}), ...(/^[0-9a-f]{8}$/.test(r.sig) ? { sig: r.sig } : {}) };
        if (r.unverified === true && r.verdict === 'ok') results[id].unverified = true;
        if (r.resolved === true && r.verdict === 'ok') results[id].resolved = true;
    }
    const decisions = {};
    for (const [id, r] of Object.entries(b.decisions || {})) {
        if (!/^D\d{1,4}$/.test(id) || !r || !(r.choice == null || CHOICES.includes(r.choice)) || !isText(r.note) || !isText(r.alternative) || !isText(r.title, 2000)) return no(`decisions ${id.slice(0, 10)} is malformed`);
        measure(id, r.note, MAX_NOTE);
        measure(id, r.alternative, MAX_ALTERNATIVE, { alternative: true });
        decisions[id] = { choice: r.choice || null, alternative: text(r.alternative), note: text(r.note), title: text(r.title) };
    }
    // 欄ごとの「書いてから何ミリ秒か」。端末の時計は信じない
    const ages = b.ages == null ? {} : b.ages;
    if (!isMap(ages) || !Object.entries(ages).every(([id, v]) => /^(?:[RD]\d{1,4}|comment|notYet)$/.test(id) && Number.isFinite(v) && v >= 0)) return no('ages are malformed');
    measure('comment', b.comment, MAX_COMMENT);
    measure('notYet', b.notYet, MAX_NOTE);
    if (b.event != null && !['open', 'close', 'away'].includes(b.event)) return no('event must be open, close or away');
    if (b.event === 'away' && !(Number.isFinite(b.from) && b.from > 0 && b.from < now)) return no('away needs from');
    const event = b.event ? { type: b.event, ...(b.event === 'away' ? { from: b.from } : {}) } : null;
    return { ok: true, issue: b.issue, round: b.round, results, decisions, comment: b.comment == null ? null : b.comment, ...(b.notYet == null ? {} : { notYet: b.notYet }), event, long, ages };
}

/** 長すぎる欄を除いた変更。1 つが長すぎるだけで、ほかの観点の答えまで保存できなくならないようにする */
function withoutLong(p) {
    const over = new Set(p.long.map((x) => x.id));
    const keep = (map) => Object.fromEntries(Object.entries(map).filter(([id]) => !over.has(id)));
    const { notYet, ...rest } = p;
    return { ...rest, results: keep(p.results), decisions: keep(p.decisions), comment: over.has('comment') ? null : p.comment, ...(notYet == null || over.has('notYet') ? {} : { notYet }) };
}

/** 長すぎる欄と、送れる長さを並べた文。保存できる長さを書くと、そこまで縮めても、送るときにもう一度断られる */
function longList(long) {
    const name = (x) => ({ comment: 'ほかに気づいたこと', notYet: '［まだ出さない］の理由' }[x.id] || (x.id[0] === 'D' ? `決定待ちの ${x.id}${x.alternative ? ' の別の案' : ''}` : x.id));
    return long.map((x) => `${name(x)}（送れるのは ${x.max} 字まで。いま ${x.size} 字）`).join('・');
}

/** 長すぎて保存できない欄の文。無ければ空 */
function longText(long) {
    return long.length ? `言葉が長すぎて保存できません: ${longList(long)}。短くしてください。書いた言葉は、この画面に残っています。` : '';
}

/** 画面の開け閉めを、確認ページの［はじめる］［待っててね］［続ける］と同じ種類の時刻にする。変わらないときは足さない */
function withEvent(events, ev, now) {
    const flow = events.reduce((f, e) => (e.type === 'start' || e.type === 'resume' ? 'working' : e.type === 'pause' ? 'paused' : f), 'ready');
    const add = (e) => [...events, { ...e, at: now }].slice(-EVENTS_MAX);
    if (ev.type === 'open') return flow === 'working' ? events : add({ type: flow === 'ready' ? 'start' : 'resume' });
    if (flow !== 'working') return events;
    return add(ev.type === 'close' ? { type: 'pause' } : { type: 'away', from: ev.from });
}

/** 同じ答えか（題・選んだ時刻・版の印は比べない） */
const sameField = (a, b) => JSON.stringify([a.verdict || a.choice || null, text(a.note), text(a.alternative), a.marks || [], Boolean(a.unverified), Boolean(a.resolved)])
    === JSON.stringify([b.verdict || b.choice || null, text(b.note), text(b.alternative), b.marks || [], Boolean(b.unverified), Boolean(b.resolved)]);

/**
 * 置き場のほうが新しい欄を、変更から除く（#6129・D27）。
 * @param {object|null} draft
 * @param {object} patch {@link cleanPatch}
 * @param {number} now
 * @returns {{patch:object, kept:string[], times:object}} kept は、中身が違ったので受けなかった欄
 */
function newerOnly(draft, patch, now) {
    const times = { ...((draft && draft.times) || {}) };
    const kept = [];
    const wins = (id, was, next, same) => {
        const at = Math.max(0, now - ((patch.ages || {})[id] || 0));
        if (was != null && times[id] > at) {
            if (!same(was, next)) kept.push(id);
            return false;
        }
        times[id] = at;
        return true;
    };
    const only = (next, was) => Object.fromEntries(Object.entries(next).filter(([id, r]) => wins(id, was[id], r, sameField)));
    const d = draft || { results: {}, decisions: {} };
    const { comment, notYet, ...rest } = patch;
    const eq = (a, b) => a === b;
    const out = { ...rest, results: only(patch.results, d.results), decisions: only(patch.decisions, d.decisions),
        comment: comment != null && wins('comment', d.comment, comment, eq) ? comment : null, ...(notYet != null && wins('notYet', d.notYet, notYet, eq) ? { notYet } : {}) };
    return { patch: out, kept, times };
}

/**
 * 版が変わって見直す観点（D6）に、変わる前に選んだ答えがあとから届いたら、選んだことにしない。言葉と印は残す。
 * @param {object} patch {@link cleanPatch}
 * @param {Object<string, number>} moved 観点 → 最後に見直しになった時刻（release-versions.json の `moved`）
 * @param {number} now
 * @returns {{patch:object, ids:string[]}} ids は、答えを戻した観点
 */
function beforeMove(patch, moved, now) {
    const ids = Object.keys(patch.results).filter((id) => patch.results[id].verdict && patch.ages && patch.ages[id] != null && now - patch.ages[id] < (moved || {})[id]);
    if (!ids.length) return { patch, ids };
    const results = { ...patch.results };
    for (const id of ids) results[id] = { ...results[id], verdict: null, unverified: undefined, resolved: undefined };
    return { patch: { ...patch, results }, ids };
}

/**
 * 変更を重ねる。届いた観点だけを置きかえるので、ほかの画面で書いた観点は消えない。
 * @param {object|null} draft
 * @param {object} patch {@link cleanPatch}
 * @param {{now:number, shut?:boolean}} o shut は答える所が閉じているとき（言葉だけを残し、選んだ答えは受けない）
 * @returns {object}
 */
function applyPatch(draft, patch, { now, shut }) {
    const d = draft || { round: patch.round, results: {}, decisions: {}, comment: '', events: [] };
    const merge = (prev, next, key) => {
        const out = { ...prev };
        for (const [id, r] of Object.entries(next)) {
            const was = out[id];
            const title = r.title || (was && was.title) || ''; // スマホに残した書きかけには、題が無い
            // 書き直した言葉は、いまの版で書いたもの
            const from = was && was.wordsFrom && was.note === r.note ? { wordsFrom: was.wordsFrom } : { wordsFrom: undefined };
            if (shut) out[id] = { ...(was || { ...r, title, [key]: null, at: now }), note: r.note, marks: r.marks, ...from, ...(was ? {} : { unverified: undefined, resolved: undefined }) };
            else out[id] = { ...r, title, ...from, at: was && was[key] === r[key] && Boolean(was.unverified) === Boolean(r.unverified) ? was.at : now };
        }
        return out;
    };
    let events = d.events || [];
    if (patch.event) events = withEvent(events, patch.event, now);
    const picked = !shut && [...Object.values(patch.results).map((r) => r.verdict), ...Object.values(patch.decisions).map((r) => r.choice)].some(Boolean);
    if (picked && events.length && !events.some((e) => e.type === 'first-answer')) events = [...events, { type: 'first-answer', at: now }];
    return {
        ...d, results: merge(d.results, patch.results, 'verdict'), decisions: merge(d.decisions, patch.decisions, 'choice'),
        comment: patch.comment == null ? d.comment : patch.comment, ...(patch.notYet == null ? {} : { notYet: patch.notYet }), events, updatedAt: now,
    };
}

/**
 * AI の番に変わったあとに選んだ答えだけを消す。言葉は残す（D19。見ていた画面が、もう古いかもしれないため）。
 * @param {object} draft
 * @param {number|null} at AI の番に変わった時刻
 * @returns {object} 変わらなければ同じもの
 */
function settleDraft(draft, at) {
    if (!draft || !at) return draft;
    let changed = false;
    const clear = (map, key) => Object.fromEntries(Object.entries(map).map(([id, r]) => {
        if (!r[key] || !(r.at > at)) return [id, r];
        changed = true;
        return [id, { ...r, [key]: null, unverified: undefined, resolved: undefined }];
    }));
    const next = { ...draft, results: clear(draft.results, 'verdict'), decisions: clear(draft.decisions, 'choice') };
    return changed ? next : draft;
}

/**
 * 版が変わって見直す観点の、選んだ答えだけを戻す。印と言葉は残し、どの版で書いたかを付ける（D6）。
 * @param {object} draft
 * @param {string[]} ids 見直す観点
 * @param {string} from 前の版（頭 7 桁）
 * @returns {object} 変わらなければ同じもの
 */
function resetPoints(draft, ids, from) {
    const hit = ids.filter((id) => draft.results[id]);
    if (!hit.length) return draft;
    const results = { ...draft.results };
    for (const id of hit) {
        const r = results[id];
        results[id] = { ...r, verdict: null, unverified: undefined, resolved: undefined, wordsFrom: r.note.trim() ? r.wordsFrom || from : undefined };
    }
    return { ...draft, results };
}

/** 観点に書いたもの（言葉と印）を、気づきの欄に移すときの文。無ければ空 */
function wordsOf(r) {
    const words = [r.note.trim(), ...marksLines(r.marks)].filter(Boolean).join('\n');
    return words && `${r.title ? `「${r.title}」: ` : ''}${words}`;
}

/**
 * いまの観点に合わせる。次の回では番号を振り直すので、題が同じ観点に当てる。文が変わった観点は未回答に戻し、無くなった観点と、
 * 前の答えを引き継いだ観点（その場では選び直せない・D12）の言葉は「ほかに気づいたこと」に移す。同じ回で観点が書き直されたときも同じ（D28）。
 * @param {object|null} draft
 * @param {object} data release-page.js の draftReleasePageData
 * @param {{answered:boolean}} o 前の回の答えが、別の経路でもう届いているか（届いていれば、選んだ答えは持ち越さない）
 * @returns {object|null}
 */
function carryDraft(draft, data, { answered }) {
    if (!draft) return draft;
    const sameRound = draft.round === data.round;
    const comment = [draft.comment];
    const move = (map, list, key) => {
        const out = {};
        for (const [id, r] of Object.entries(map)) {
            const to = r.title ? list.find((x) => same(x.title, r.title) && !out[x.id]) : sameRound && list.find((x) => x.id === id);
            const reset = (answered && !sameRound) || Boolean(to && r.sig && to.sig && r.sig !== to.sig);
            if (to && !Number.isInteger(to.carriedFrom)) out[to.id] = reset ? { ...r, [key]: null, unverified: undefined, resolved: undefined } : r;
            // ［よい］のときの隠れた言葉は、見えていなかったものなので、気づきの欄に出さない
            else if (r[key] !== 'ok' && wordsOf(r)) comment.push(wordsOf(r));
        }
        return out;
    };
    const results = move(draft.results, data.points, 'verdict');
    const decisions = move(draft.decisions, data.decisions, 'choice');
    // 前の回の［まだ出さない］に書きかけた理由。新しい回では、その欄が無い
    if (!sameRound && text(draft.notYet).trim()) comment.push(draft.notYet.trim());
    if (sameRound && JSON.stringify([results, decisions]) === JSON.stringify([draft.results, draft.decisions])) return draft;
    return { ...withNotYet(draft, sameRound ? draft.notYet : '', true), round: data.round, results, decisions, comment: comment.filter((s) => s && s.trim()).join('\n'), events: sameRound ? draft.events : [], ...(draft.times ? { times: {} } : {}) };
}

const marksOf = (r) => (r && Array.isArray(r.marks) ? r.marks : []);
const result = (r) => ({ verdict: (r && r.verdict) || null, note: text(r && r.note), ...(marksOf(r).length ? { marks: cleanMarks(r.marks) } : {}), ...(r && r.unverified ? { unverified: true } : {}), ...(r && r.resolved ? { resolved: true } : {}), ...(r && r.wordsFrom ? { wordsFrom: r.wordsFrom } : {}) });
const decision = (r) => ({ choice: (r && r.choice) || null, alternative: text(r && r.alternative), note: text(r && r.note) });

/**
 * 画面に出す答え。初めの値（引き継いだ OK・前の回の決定待ちの答え）に、書きかけを重ねる。いまの回に無い番号は出さない。
 * @param {object|null} draft
 * @param {object} data draftReleasePageData
 * @returns {{results:object, decisions:object, comment:string}}
 */
function visibleAnswers(draft, data) {
    const d = draft || { results: {}, decisions: {}, comment: '' };
    const pre = data.prefill || {};
    const of = (list, mine, first, fn) => Object.fromEntries(list.map((x) => [x.id, fn((mine || {})[x.id] || (first || {})[x.id])]));
    return { results: of(data.points, d.results, pre.results, result), decisions: of(data.decisions, d.decisions, pre.decisions, decision), comment: text(d.comment) };
}

/** 画面に見えていた答えと、保存した答えが同じか（D30）。seen は画面から届いた値なので、同じ形にそろえてから比べる */
function sameAnswers(seen, now, data) {
    const s = seen && typeof seen === 'object' ? seen : {};
    const shape = (v) => JSON.stringify([data.points.map((p) => ({ ...result((v.results || {})[p.id]), wordsFrom: undefined })), data.decisions.map((x) => decision((v.decisions || {})[x.id])), text(v.comment)]);
    return shape(s) === shape(now);
}

/** 送る中身。［よい］のときの言葉・印と、決定待ちで替えたあとに隠れた言葉・別の案は、画面に見えていないので届けない（D15）。引き継いだ観点は、この回に答えたものではないので届けない（D13） */
function answersToSend(v, data) {
    const carried = (id) => data.points.some((p) => p.id === id && Number.isInteger(p.carriedFrom));
    // 全部が引き継ぎの回だけは、そのまま届ける（空の答えは受け取れず、先へ進めなくなる）
    const all = data.points.every((p) => Number.isInteger(p.carriedFrom));
    return {
        results: Object.entries(v.results).filter(([id, r]) => r.verdict && (all || !carried(id))).map(([id, { marks, wordsFrom, ...r }]) => ({
            id, ...r, note: r.verdict === 'ng' || carried(id) ? r.note : '', ...(r.verdict === 'ng' && marks ? { marks } : {}), ...(r.verdict === 'ng' && wordsFrom ? { wordsFrom } : {}),
        })),
        decisions: Object.entries(v.decisions).filter(([, r]) => r.choice).map(([id, r]) => ({
            id, title: (data.decisions.find((x) => x.id === id) || {}).title || '', choice: r.choice,
            alternative: r.choice === 'alternative' ? r.alternative : '', note: r.choice === 'recommended' ? '' : r.note,
        })),
        shownDecisions: data.decisions.map((x) => x.title || '').filter(Boolean), comment: v.comment,
    };
}

/**
 * 送る前に足りないもの（D3）。
 * @returns {{points:string[], words:string[], decisions:string[]}} points は答えていない観点、words は印も言葉も無い［気になる］、decisions は先に答えてほしい決定待ち
 */
function lacking(v, data) {
    const r = (id) => v.results[id] || {};
    const needs = (x) => { const a = v.decisions[x.id] || {}; return a.choice ? (a.choice === 'comment' && !a.note.trim()) || (a.choice === 'alternative' && !a.note.trim() && !a.alternative.trim()) : x.tier === 'now'; };
    return {
        points: missingPoints(data.points, Object.keys(v.results).filter((id) => r(id).verdict)),
        words: data.points.filter((p) => r(p.id).verdict === 'ng' && !r(p.id).note.trim() && !marksOf(r(p.id)).length).map((p) => p.id),
        decisions: data.decisions.filter(needs).map((x) => x.id),
    };
}

/** 答えの無い観点。前の回から引き継いだものは、確かめ直さなくてよいので数えない */
function missingPoints(points, answered) {
    return points.filter((p) => !Number.isInteger(p.carriedFrom) && !answered.includes(p.id)).map((p) => p.id);
}

/** 足りないもの・長すぎるものの文。無ければ空 */
function lackingText(l) {
    return [l.points.length ? `${l.points.join('・')} に、まだ答えていません。` : '', l.words.length ? `${l.words.join('・')} の［気になる］に、印か言葉を付けてください。` : '',
        l.decisions.length ? `決定待ちの ${l.decisions.join('・')} に答えてください。` : ''].join('');
}

/** 送れる長さ・数を超えたもの（超えていれば文、無ければ空） */
function tooLongText(v) {
    const marks = Object.values(v.results).reduce((n, r) => n + (r.verdict === 'ng' ? marksOf(r).length : 0), 0);
    if (marks > MARKS_MAX) return `印が多すぎて送れません（全部で ${MARKS_MAX} 個まで。いま ${marks} 個）。`;
    const over = [];
    const measure = (id, t, max, more) => { const size = text(t).trim().length; if (size > max) over.push({ id, size, max, ...more }); };
    for (const [id, r] of Object.entries(v.results)) if (r.verdict === 'ng') measure(id, r.note, MAX_NOTE);
    for (const [id, r] of Object.entries(v.decisions || {})) {
        if (r.choice && r.choice !== 'recommended') measure(id, r.note, MAX_NOTE);
        if (r.choice === 'alternative') measure(id, r.alternative, MAX_ALTERNATIVE, { alternative: true });
    }
    measure('comment', v.comment, MAX_COMMENT);
    return over.length ? `言葉が長すぎて送れません: ${longList(over)}。短くしてください。` : '';
}

/**
 * 送り終えた言葉と印を消す（D20）。別の画面で書き足したものと、claude.ai のページの答えが先に使われて届いていないものは残す（D26）。
 * @param {object|null} draft
 * @param {{results:object[], decisions?:object[], comment:string}} review Issue に書いた答え
 * @returns {object|null} 残る言葉が無ければ null
 */
function dropSent(draft, review) {
    if (!draft) return null;
    // ［よい］・［推奨でよい］で隠れている言葉は、そのとおりに届いていれば、もう要らない
    const hidden = (v) => v === 'ok' || v === 'recommended';
    const keep = (map, sent, key) => Object.fromEntries(Object.entries(map).filter(([id, r]) => {
        const s = (sent || []).find((x) => x.id === id);
        if (!r.note.trim() && !marksOf(r).length) return false;
        const arrived = s && same(s.note, r.note) && JSON.stringify(marksOf(r)) === JSON.stringify(marksOf(s));
        return !(s && ((hidden(r[key]) && s[key] === r[key]) || arrived));
    }).map(([id, r]) => [id, { ...r, [key]: null, unverified: undefined, resolved: undefined }]));
    const next = {
        ...draft, results: keep(draft.results, review.results, 'verdict'), decisions: keep(draft.decisions, review.decisions, 'choice'),
        comment: same(draft.comment, review.comment) ? '' : draft.comment, events: [],
    };
    return Object.keys(next.results).length || Object.keys(next.decisions).length || next.comment.trim() || text(next.notYet).trim() ? next : null;
}

/** ［まだ出さない］の理由の書きかけだけを置きかえる（空なら消す）。keep でなければ、ほかに何も無い書きかけは null にする */
function withNotYet(draft, notYet, keep) {
    if (!draft) return draft;
    const { notYet: _, ...rest } = draft;
    const next = text(notYet).trim() ? { ...rest, notYet } : rest;
    return keep || next.notYet || next.comment.trim() || Object.keys(next.results).length || Object.keys(next.decisions).length ? next : null;
}

/**
 * 送っていない書きかけを、写せる 1 つの文にする（D29・D34）。答えを送る番が終わったあとの画面に出す。
 * @param {object|null} draft
 * @param {{reason:boolean}} o reason は［まだ出さない］の理由も入れるか（欄が出ている画面では入れない）
 * @returns {string} 無ければ空
 */
function leftoverText(draft, { reason }) {
    if (!draft) return '';
    return [...Object.values(draft.results).filter((r) => r.verdict !== 'ok').map(wordsOf),
        ...Object.values(draft.decisions).filter((r) => r.choice !== 'recommended').map((r) => wordsOf({ title: r.title, note: [r.alternative, r.note].filter((s) => s && s.trim()).join('\n') })),
        draft.comment.trim(), reason ? text(draft.notYet).trim() : ''].filter(Boolean).join('\n');
}

/** 閉じた Issue・板に無い Issue の書きかけを、30 日たったら消す（D34） */
function pruneDrafts(drafts, items, now) {
    const open = (n) => items.some((x) => x && x.issue === n && x.status !== 'Close' && x.status !== 'Done');
    return Object.fromEntries(Object.entries(drafts).filter(([n, d]) => open(Number(n)) || now - (d.updatedAt || 0) <= DRAFT_KEEP_DAYS * 86400000));
}

module.exports = {
    withNotYet, leftoverText, withoutLong, longText,
    MAX_DRAFT_TEXT, SEND_MAX, cleanPatch, applyPatch, newerOnly, beforeMove, settleDraft, resetPoints, carryDraft, visibleAnswers, sameAnswers, answersToSend, lacking, missingPoints, lackingText, tooLongText, dropSent, pruneDrafts, wordsOf,
};
