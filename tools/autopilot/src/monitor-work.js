'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-work.js — EPIC・小さなタスクの所で「聞く・頼む」ときの、所の決め方・「新しい答え」の印・作業机の行の純粋関数（#6273・EPIC #6098）。
 *
 * ここで話したもの（`purpose: 'work'`）は、置き場・めやす・貼る文を「新しいアイデアを話す」と同じもの（talk.js）で扱う。
 * 番は決め直さず、画面（monitor-work-view.js）が作業机・流れのものを写す。見たか（`seenAt`）は daemon に 1 つだけ置く。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**（一緒に埋め込む関数は呼んでよい）。
 * I/O・`Date.now()` は持ち込まない。返す文は HTML にしていないので、画面に出すときに `esc` を通す。
 */

/**
 * 番号から、話す所を決める。EPIC と小さなタスクは自分、子はいちばん近い親の EPIC（どこから開いても、同じ 1 つの話になる）。
 * たどっても EPIC が無いもの（小さなタスクのフォローアップ）は、それも小さなタスク（monitor-desk.js の deskSize と同じ）。
 * @param {object[]} items 板の item（マージしたものの記録を足してよい）
 * @param {number} issue
 * @returns {{ok:boolean, known:boolean, issue:number, about:(number|null), title:string, why:string}}
 *   about は、子の所で聞いたときの子の番号。known が false なら、板に無い（送るときに GitHub で確かめる）
 */
function workPlace(items, issue) {
    const find = (n) => (items || []).find((x) => x && x.issue === n) || null;
    const isEpic = (x) => x.kind === 'EPIC' || Boolean(x.tracker) || (x.labels || []).indexOf('🧭 tracking') >= 0;
    const it = find(issue);
    if (!it) return { ok: true, known: false, issue, about: null, title: '', why: '' };
    if (it.kind === 'Task') return { ok: false, known: true, issue, about: null, title: it.title || '', why: '定期タスクのことは、ここでは聞けません。GitHub で直してください。' };
    let x = it;
    for (let i = 0; i < 10 && !isEpic(x) && x.parent; i++) {
        const up = find(x.parent.number);
        if (!up) { x = { issue: x.parent.number, title: x.parent.title || '', kind: 'EPIC' }; break; }
        x = up;
    }
    if (!isEpic(x)) x = it;
    return { ok: true, known: true, issue: x.issue, about: x.issue === issue ? null : issue, title: x.title || '', why: '' };
}

/** その所の話。idea は、そこを作った・そこに足した「新しいアイデア」の話（D29）。どちらも古い順 */
function workTalks(talks, issue) {
    const old = (a, b) => a.at - b.at;
    const out = (t) => (t.result && t.result.kind !== 'task' && t.result.issue === issue) || Boolean(t.made && t.made.issue === issue);
    return { idea: talks.filter((t) => t.purpose !== 'work' && out(t)).sort(old), here: talks.filter((t) => t.purpose === 'work' && t.issue === issue).sort(old) };
}

/** 返事が付いて、まだ画面で見ていないか */
function workUnseen(t) {
    return t.purpose === 'work' && Boolean(t.reply) && !t.seenAt && ['stopped', 'closed'].indexOf(t.state) < 0;
}

/** 「新しい答え」のある所。新しい順。人間の番の数には入れない（D48） */
function workNews(talks) {
    const by = {};
    for (const t of talks || []) {
        if (!workUnseen(t)) continue;
        const x = by[t.issue] || (by[t.issue] = { issue: t.issue, n: 0, at: 0, text: '' });
        x.n++;
        if (t.readAt >= x.at) { x.at = t.readAt; x.text = String(t.text || '').trim().slice(0, 200) || '（画像だけ）'; }
    }
    return Object.keys(by).map((k) => by[k]).sort((a, b) => b.at - a.at);
}

/** 作業机に出す行。めやすを過ぎたものと、ホストの Claude に渡す文があるもの。形は talkDeskRow と同じ */
function workDeskRow(t) {
    const title = String(t.text || '').trim().slice(0, 200) || '（画像だけ）';
    if (t.phase === 'late') return { title, now: '#' + t.issue + ' の所で聞いたことに、まだ答えが付いていません', late: true, ready: false };
    if (t.phase !== 'read' || !t.paste) return null;
    return { title, now: '#' + t.issue + ' の所で聞いたこと · 文をコピーして、ホストの Claude に渡す', late: false, ready: true, host: true };
}

/** 様子の札 */
function workState(t) {
    const phase = t.phase || t.state;
    if (phase === 'reading') return { label: '答えを待っています', tone: 'ai' };
    if (phase === 'late') return { label: 'まだ答えが付いていません', tone: 'human' };
    if (phase === 'stopped') return { label: 'やめました', tone: 'idle' };
    if (phase === 'closed') return { label: '言い直しました', tone: 'idle' };
    if (phase === 'done') return t.result && t.result.kind === 'host' ? { label: 'ホストに渡しました', tone: 'done' } : { label: '答えが付きました', tone: 'done' };
    return t.reply && t.reply.kind === 'request' && !t.paste ? { label: '頼みを受け取りました', tone: 'done' } : { label: 'ホストに渡すのを待っています', tone: 'human' };
}

/**
 * 答えを見たことにしてよいか。答えの終わりが画面に入って 1 秒たってから（開いただけ・下に隠れているあいだは消さない）。
 * @param {{top:number, bottom:number}} el 答えの場所
 * @param {{top:number, bottom:number}} box 見えている所
 * @param {number} ms 見えてからの時間
 */
function workShown(el, box, ms) {
    return el.bottom <= box.bottom + 1 && el.bottom > box.top && ms >= 1000;
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const WORK_CLIENT_FNS = [workPlace, workTalks, workUnseen, workNews, workDeskRow, workState, workShown];

module.exports = { workPlace, workTalks, workUnseen, workNews, workDeskRow, workState, workShown, WORK_CLIENT_FNS };
