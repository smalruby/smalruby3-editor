'use strict';
/**
 * monitor-finished.js — マージしたもの（GET /board の finished）の出し方と、作業机の下の「小さなタスクのいま」の判断の純粋関数（#6031・M6・M14）。
 *
 * 人間の番かどうかは作業机（monitor-desk.js の `deskModel`）の行をそのまま使い、そこに出ているものはここに重ねない。
 * 本番に出たかは daemon（finished.js）が決める。日の切りかわりは人間の時計なので、今日の日付を引数で受けてここで決める。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**（一緒に埋め込む関数は呼んでよい）。
 */

// ブラウザでは、同じ名前の関数が並べて埋め込まれている
const { deskSize, deskPriority, deskDateLabel } = require('./monitor-desk');
const { matchesQuery } = require('./monitor-inbox');
const { prFate } = require('./human-action');

/**
 * マージしたものの、いまの出し方。済みは、人間が画面で見た日の終わりまで出し（まだ見ていなければ何日でも）、次の日からたたむ（D3・D10）。
 * たたんで残すのは、済んだ次の日から 7 日間（D53）。
 * @param {object} f finished の 1 件
 * @param {string} today 今日（YYYY-MM-DD）
 * @returns {{state:('waiting'|'done'|'past'|'gone'), now:string}}
 */
function finishedView(f, today) {
    if (!f.doneAt) return { state: 'waiting', now: '本番へ出るのを待っています' + (f.unseen ? '（見ないまま出す）' : '') };
    const day = (t) => t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    const t = new Date(f.doneAt);
    const when = (day(t) === today ? 'きょう' : deskDateLabel(day(t), today)) + ' ' + t.getHours() + ':' + String(t.getMinutes()).padStart(2, '0');
    const now = (f.toProd ? '本番に出ました（' + when + '）' : 'マージしました（' + when + '）。本番へは出ない変更です') + (f.unseen ? '（見ないまま出した）' : '');
    if (!f.seenOn || f.seenOn >= today) return { state: 'done', now };
    return { state: day(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 7)) >= today ? 'past' : 'gone', now };
}

/**
 * いま出すマージしたもの。開き直して板に戻ったものは、板の行だけを出す（D25）。
 * @param {object} board GET /board
 * @param {string} today
 * @returns {object[]} finished の 1 件に { view: finishedView の結果 } を足したもの
 */
function finishedRows(board, today) {
    const open = (board.items || []).filter((it) => it && it.status !== 'Close' && it.status !== 'Done').map((it) => it.issue);
    return (board.finished || []).filter((f) => open.indexOf(f.issue) < 0)
        .map((f) => Object.assign({}, f, { view: finishedView(f, today) })).filter((f) => f.view.state !== 'gone');
}

/**
 * 「小さなタスクのいま」（M14）。EPIC を作らない Issue の、AI の番・待ち・済み。
 * 置いてあるもの（Backlog・Icebox）・タスク・見張り（D36）・ホストで進めているもの・まだ出さない作業（D52）は入れない。
 * @param {object} o { board: GET /board, desk: deskModel の結果, blocked: [{key, issue}], today, query: 探す欄の文字 }
 * @returns {{rows:object[], idle:object[]}} rows は { issue, title, url, status, who:'ai'|'wait'|'done', now, priority, active }（active は板にある行）。
 *   idle は、こちらに移した行を除いた「人間の番ではない」
 */
function smallModel(o) {
    const board = o.board || {};
    const items = (board.items || []).filter(Boolean);
    const byIssue = {};
    for (const it of items) byIssue[it.issue] = it;
    const d = o.desk;
    const human = [d.next].concat(d.after, d.aside || [], d.handed, d.notYet, d.design, d.start).filter(Boolean).concat(o.blocked || []).map((r) => r.issue);
    const hosting = (d.hosting || []).map((r) => r.issue);
    const idle = d.idle.map((r) => r.issue);
    const answered = (d.answered || []).map((q) => q.issue);
    const running = (board.running || []).map((r) => r.issue);
    const rows = [];
    for (const it of items) {
        const labels = it.labels || [];
        if (it.kind === 'Task' || deskSize(it, byIssue).key !== 'small' || human.indexOf(it.issue) >= 0) continue;
        if (['Close', 'Done', 'Icebox'].indexOf(it.status) >= 0 || labels.indexOf('🖥 ホストで続ける') >= 0 || hosting.indexOf(it.issue) >= 0) continue;
        const runs = running.indexOf(it.issue) >= 0;
        if (it.status === 'Backlog' && !runs && idle.indexOf(it.issue) < 0) continue;
        const say = (who, now) => rows.push({ issue: it.issue, title: it.title || '', url: it.url || null, status: it.status || null, prs: it.prs || [],
            who, now, priority: deskPriority(it, byIssue), active: true });
        // 着手すると Status は In Progress になるので、撮っている最中は AI Status と実行中の一覧で見分ける
        if (it.aiStatus === 'Running DoD' && (runs || it.status === 'DoD')) say('ai', runs ? 'AI が画面を撮っています' : 'AI が画面を撮る順番を待っています');
        else if (runs) say('ai', 'AI が作業中');
        else if (prFate(it).state === 'merged') say('wait', 'マージを受け取りました。片づけを待っています');
        else if (it.prsUnread && it.hitl) say('wait', 'まだ GitHub を読めていません');
        else if (it.waitReason ? it.waitReason === 'waiting' : it.waiting) say('wait', ((it.waitingOn || []).map((n) => '#' + n).join('・') || 'ほかの Issue') + ' のあと');
        else if (labels.indexOf('🚀 after-release') >= 0) say('wait', 'リリースのあとに始めます');
        else if (answered.indexOf(it.issue) >= 0) say('ai', 'AI が答えを読んでいます');
        else if (it.status === 'Sprint Backlog' || it.status === 'New Item') say('ai', 'AI が始める順番を待っています');
        else if (it.status === 'Blocked') say('wait', '止まっています（Blocked）');
        else say('ai', /Review/.test(it.aiStatus || '') ? 'AI がレビューしています' : 'AI が進めています');
    }
    for (const f of finishedRows(board, o.today)) {
        if (f.size !== 'small' || f.view.state === 'past') continue;
        rows.push({ issue: f.issue, title: f.title, url: f.url, status: null, prs: [{ number: f.pr }], who: f.view.state === 'done' ? 'done' : 'wait', now: f.view.now,
            priority: f.priority || 'P2', active: false });
    }
    const rank = { ai: 0, wait: 1, done: 2 };
    rows.sort((a, b) => rank[a.who] - rank[b.who] || (a.priority < b.priority ? -1 : a.priority > b.priority ? 1 : 0) || a.issue - b.issue);
    const moved = rows.map((r) => r.issue);
    return { rows: rows.filter((r) => matchesQuery(r, o.query)), idle: d.idle.filter((r) => moved.indexOf(r.issue) < 0) };
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const FINISHED_CLIENT_FNS = [finishedView, finishedRows, smallModel];

module.exports = { finishedView, finishedRows, smallModel, FINISHED_CLIENT_FNS };
