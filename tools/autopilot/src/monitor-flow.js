'use strict';
/**
 * monitor-flow.js — モニターの右の「EPIC の流れ」の判断の純粋関数（#6029・EPIC #5985 の M4）。
 *
 * どの EPIC も、設計・作る・受け入れ確認・リリースのどこか 1 つに置き、だれの番か（人間・AI・待ち）と、いまの様子を 1 行で出す。
 * 人間の番かどうかは作業机（monitor-desk.js の `deskModel`）の行をそのまま使う。別に決めると、左と右で言うことが食い違う。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （一緒に埋め込む関数は呼んでよい）。I/O・`Date.now()` は持ち込まない。
 */

// ブラウザでは、同じ名前の関数が並べて埋め込まれている
const { deskPriority, deskWaiters, deskBehind } = require('./monitor-desk');
const { epicUnsplit } = require('./human-action');
const { finishedRows } = require('./monitor-finished');
const { designQueue } = require('./monitor-design-queue');

/**
 * EPIC の段。設計がまだか（合意の行）を先に見る（D18）。本文を読めていない（agreed が null）ときだけ、分解済みかで決める。
 * @param {object} it board item
 * @returns {0|1|2|3} 設計 / 作る / 受け入れ確認 / リリース
 */
function flowStage(it) {
    // 設計に戻した EPIC（#6276）。GitHub に書けるまでは、合意の行がまだ残っている
    if (it.returned && it.returned === it.issue) return 0;
    const sub = it.subIssues || {};
    // 分解の前に付いた子は、分けた跡でも、作り終わった印でもない（#5553）
    const kids = sub.total > 0 && !epicUnsplit(it);
    const split = it.aiStatus === 'EPIC Decomposed' || kids;
    if (!(it.agreed == null ? split : it.agreed)) return 0;
    if (it.releaseMerge || it.epicCloseOffer) return 3;
    return it.aiStatus === 'Release Check' || (kids && sub.completed >= sub.total) ? 2 : 1;
}

/**
 * EPIC・小さなタスクの作業の、いまの様子（#6327）。「作業は続きます」「確かめには進みません」を出してよいかを、画面も daemon もこれで決める。
 * @param {object[]} items 板の item
 * @param {number} issue
 * @param {object[]} [finished] マージして板から外れたもの（{ issue }）
 * @returns {'going'|'returned'|'design'|'stopped'|'over'|''} 動いている（確かめる番も） / 設計に戻した / 設計待ち / 人間が GitHub で止めた・まだ始めていない / 済んだ / 分からない
 */
function flowNow(items, issue, finished) {
    const it = (items || []).find((x) => x && x.issue === issue);
    if (!it) return (finished || []).some((x) => x && x.issue === issue) ? 'over' : '';
    if (it.status === 'Done' || it.status === 'Close') return 'over';
    if (it.returned) return 'returned';
    // マージずみで、［EPIC を閉じる］を待つもの。確かめはもう無いが、残った子が動いていることがあるので、どちらとも言わない
    if (it.epicCloseOffer) return '';
    const epic = it.kind === 'EPIC' || Boolean(it.tracker) || (it.labels || []).indexOf('🧭 tracking') >= 0;
    const stage = epic ? flowStage(it) : 1;
    if (stage === 0) return 'design';
    // 確かめる番の 🙋 は人間の用。ほかの 🙋 は、人間が止めているか人間の返事待ち（talk-fix.js の workerRoute と同じ）
    const gate = epic ? stage >= 2 : it.status === 'Review' || it.status === 'DoD';
    const hitl = it.hitl || it.hitlLabel || (it.labels || []).indexOf('🙋 HITL') >= 0;
    return ['Sprint Backlog', 'In Progress', 'Review', 'DoD'].indexOf(it.status) < 0 || it.aiStatus === 'Discussing' || (hitl && !gate) ? 'stopped' : 'going';
}

/**
 * 作業机の行を、EPIC のカードに出す短い言葉にする。
 * @param {object} r deskModel の行
 * @param {boolean} kid 子の行か（「子の #N が」に続ける）
 * @returns {string}
 */
function flowWords(r, kid) {
    const w = r.w || {};
    const pr = (r.prs || []).find((p) => p.state === 'OPEN');
    if (r.type === 'host') return r.host.state === 'stale' ? 'ホストで止まっているかもしれません' : 'ホストの作業待ち';
    if (r.host) return r.host.pr ? 'Approve 待ち' : '確かめ待ち';
    if (r.type === 'question') return '質問の答え待ち';
    if (r.type === 'assist') return '手伝い待ち';
    // 定期のタスクは、作業机の一文の 1 文めを写す（#6073）。「タスクを」は省く（「子の #N が」に続けて読め、表の狭い列でも「始められない」が切れない）
    if (r.task) return r.now.split('。')[0].replace(/^タスクを/, '');
    if (w.planBack) return w.planBack; // コンフリクトしていても、案が返ったことを先に伝える（#6101）
    if (w.act === 'merge-epic') return '全部 OK。マージ待ち';
    if (w.act === 'close-epic') return 'マージ済み。EPIC を閉じる';
    if (w.act === 'resolve') return 'コンフリクトの解消待ち';
    if (w.epicPhase === 'before-delegate') return '子 ' + w.targets.length + ' 件を始めてよいかの返事待ち';
    if (w.beforeLook) return '画面の確認の前で止まっている'; // マージを頼む言葉にしない（#6215）
    if (r.status === 'Review' && pr) return 'Approve 待ち';
    if (!kid) return r.now;
    return r.status === 'Blocked' ? '止まっている' : w.kind === 'go' ? '始めてよいかの返事待ち' : w.kind === 'hand' ? '人間の作業待ち'
        : w.kind === 'answer' ? '答え待ち' : '確かめ待ち';
}

/**
 * EPIC の流れの中身。
 * @param {object} o { board: GET /board, desk: deskModel の結果（探す欄で絞る前）, blocked: [{key, issue}]（止まっている worker）, today: 'YYYY-MM-DD' }
 * @returns {{stages: {on:object[], wait:object[], count:number}[], past:object[], design:object[], total:number, orderUnknown:boolean}}
 *   on は人間・AI の番と済み、wait は待ち。カードは { issue, title, url, who: 'human'|'ai'|'wait'|'done', now, priority }。
 *   design は、設計を待つ EPIC の並び（designQueue・#6124）。wait の設計の列も、作業机の欄も、この順番と番号を使う。
 *   past は、前の日までに済んだ EPIC と小さなタスク（#6031・D10・D52。段の数には入れない）
 */
function flowModel(o) {
    const board = o.board || {};
    const items = (board.items || []).filter(Boolean);
    const byIssue = {};
    for (const it of items) byIssue[it.issue] = it;
    const waiters = deskWaiters(items, null);
    const running = (board.running || []).map((r) => r.issue);
    const stopped = (o.blocked || []).map((b) => b.issue);
    // 「いまはやらない」に外しても、人間の番のまま（D40）。まだ日の来ていないもの（when）は、もともと人間の番ではない
    const rows = [o.desk.next].concat(o.desk.after, (o.desk.aside || []).filter((r) => !r.when)).filter((r) => r && r.issue != null);
    const hosting = (o.desk.hosting || []).map((r) => r.issue);
    // 設計を待つ並びから外したもの（#6137）
    const shelved = (o.desk.aside || []).filter((r) => r.shelved).map((r) => r.issue);
    const order = board.designOrder || {};
    const numbers = Array.isArray(order.numbers) ? order.numbers : null;
    const under = (issue, epic) => {
        let x = byIssue[issue];
        for (let i = 0; x && i < 10; i++) {
            const p = x.parent && x.parent.number != null ? x.parent.number : null;
            if (p === epic) return true;
            x = p == null ? null : byIssue[p];
        }
        return false;
    };
    const cards = [];
    for (const it of items) {
        if (!(it.kind === 'EPIC' || it.tracker) || it.kind === 'Task' || it.status === 'Close' || it.status === 'Done') continue;
        const n = it.issue;
        const sub = it.subIssues || {};
        const stage = flowStage(it);
        const count = sub.total ? '（' + (sub.completed || 0) + ' / ' + sub.total + '）' : '';
        const own = rows.find((r) => r.issue === n);
        const kidStop = stopped.find((s) => under(s, n));
        const kidRow = rows.find((r) => under(r.issue, n));
        // 送った言葉に返事がそろうまでは、worker が動いていても・終わっていても同じ言葉（確認の画面の answerTurn と同じ・#6079・#6089）
        const marked = it.turn && !it.turn.stale && (it.turn.state === 'checking' || it.turn.state === 'fixing');
        const handed = !it.hitl && it.status === 'In Progress' ? it.releaseHandover : null;
        const replying = !it.hitl && ['Backlog', 'Icebox'].indexOf(it.status) < 0 && it.releaseReply && it.releaseReply.left.length;
        // だれも EPIC 自身を進めていないか。子が人間の番なだけなら、設計を待つ並びから消さない（D30）。設計中・作業中は並びに出さない（D27）。
        // 止まった印（stale）は、作業机に行が出ていれば own で外れる。行の出ないもの（Icebox など）は並びに残す
        const idle = !own && !(it.design && it.design.turn !== 'done') && !(it.turn && !it.turn.stale) && !handed && !replying && stopped.indexOf(n) < 0 && hosting.indexOf(n) < 0 && running.indexOf(n) < 0;
        const say = (who, now) => cards.push({
            issue: n, title: it.title || '', url: it.url || null, stage, who, now, prs: it.prs || [], status: it.status || null,
            priority: deskPriority(it, byIssue), behind: deskBehind(n, waiters, byIssue).count, queued: stage === 0 && shelved.indexOf(n) < 0 && (who === 'wait' || idle),
            returned: it.returned === n, small: Boolean(it.returnedSmall), kept: it.designKept || null, ahead: it.designAhead || null, ask: it.designAsk || null,
        });
        // 人間の番: EPIC 自身 → 作業机でいちばん上の子（D6）。止まっている worker は作業机でも先に出る
        if (stopped.indexOf(n) >= 0) { say('human', '返事待ちで止まっています'); continue; }
        if (own) { say('human', flowWords(own, false)); continue; }
        // モニターから頼んだ設計（#6126）。人間の番は、上の作業机の行から出る
        if (it.design && it.design.turn === 'ai') { say('ai', it.design.note); continue; }
        // 案だけを頼んだもの（#6141）。並びに残したまま、AI の番と分かるようにする
        if (it.designAhead && it.designAhead.state === 'making') { say('ai', it.designAhead.note); continue; }
        if (kidStop != null) { say('human', '子の #' + kidStop + ' が 返事待ちで止まっています' + count); continue; }
        if (kidRow) { say('human', '子の #' + kidRow.issue + ' が ' + flowWords(kidRow, true) + count); continue; }
        if (hosting.indexOf(n) >= 0) { say('ai', 'ホストで進めています'); continue; }
        if (!marked && (handed || replying)) { say('ai', handed && handed.plan ? 'AI が案を考え中' : 'AI が答えを読んでいます'); continue; }
        if (running.indexOf(n) >= 0) { say('ai', stage === 0 ? 'AI が作業中' : stage === 1 ? 'AI が作っています' + count : 'AI が確かめています'); continue; }
        // 印（epic-turn.js・#6030）。止まったものと答え待ちは、上の作業机の行で人間の番になっている
        const t = it.turn;
        if (t && !t.stale && t.state !== 'asking') {
            say('ai', t.state === 'fixing' ? 'AI が直し中' + (t.pr ? '（PR #' + t.pr + '）' : '') : t.state === 'checking' ? 'AI が確かめ中'
                : t.state === 'designing' ? 'AI が設計中' : 'AI が答えを読んでいます');
            continue;
        }
        // 設計前のものは、ほかを待っていても順番待ちのまま並びに残す（D47）。順番は下で付ける
        if (stage === 0) { say('wait', shelved.indexOf(n) >= 0 ? '「いまはやらない」に外してあります' : ''); continue; }
        if (it.waitReason ? it.waitReason === 'waiting' : it.waiting) {
            say('wait', ((it.waitingOn || []).map((x) => '#' + x).join('・') || 'ほかの Issue') + ' のあと');
            continue;
        }
        if ((it.labels || []).indexOf('🚀 after-release') >= 0) { say('wait', 'リリースのあとに始めます'); continue; }
        if (it.status === 'Icebox') { say('wait', 'ずっと先（Icebox）'); continue; }
        if (it.status === 'Backlog') { say('wait', sub.total ? '止めています（Backlog）' : 'まだ始めていません'); continue; }
        const kids = items.filter((k) => k.parent && k.parent.number === n && k.status !== 'Close' && k.status !== 'Done');
        const hand = (k) => k.kind === 'Task' || (k.kind !== 'EPIC' && k.status === 'Backlog' && k.hitl);
        if (kids.length && kids.every(hand)) { say('wait', '残りは人間の作業 ' + kids.map((k) => '#' + k.issue).join('・')); continue; }
        if (stage === 1 && !sub.total) { say('ai', it.status === 'Sprint Backlog' ? 'AI が始める順番を待っています' : 'AI が進めています'); continue; }
        say('ai', stage === 1 ? 'AI が作っています' + count : stage === 2 ? 'AI が確かめています' : 'AI が進めています');
    }
    // マージした EPIC（#6031）。板からは消えているので、daemon の記録から出す
    const finished = finishedRows(board, o.today);
    const card = (f) => ({ issue: f.issue, title: f.title, url: f.url, stage: 3, who: f.view.state === 'waiting' ? 'wait' : 'done', now: f.view.now,
        prs: [{ number: f.pr }], status: null, priority: f.priority || 'P2', behind: 0 });
    for (const f of finished) if (f.size === 'epic' && f.view.state !== 'past') cards.push(card(f));
    const past = finished.filter((f) => f.view.state === 'past').sort((a, b) => b.doneAt - a.doneAt || a.issue - b.issue).map(card);
    // ビューの並び → ビューに無いものは番号の順（D17・D30）
    const design = designQueue(cards.filter((c) => c.queued), numbers);
    const rankOf = {};
    design.forEach((c, i) => { rankOf[c.issue] = i; });
    const byRank = (a, b) => (a.priority < b.priority ? -1 : a.priority > b.priority ? 1 : 0) || b.behind - a.behind || a.issue - b.issue;
    const stages = [0, 1, 2, 3].map((s) => {
        const list = cards.filter((c) => c.stage === s);
        const turn = { human: 0, ai: 1, done: 2 };
        const on = list.filter((c) => c.who !== 'wait').sort((a, b) => turn[a.who] - turn[b.who] || byRank(a, b));
        const waits = list.filter((c) => c.who === 'wait');
        waits.sort(s === 0 ? (a, b) => (a.issue in rankOf ? rankOf[a.issue] : Infinity) - (b.issue in rankOf ? rankOf[b.issue] : Infinity) || a.issue - b.issue : byRank);
        if (s === 0) {
            for (const c of waits) {
                const r = design[rankOf[c.issue]];
                if (!r) continue;
                c.now = !numbers ? '設計の順番待ち' : r.rank ? '設計の順番 ' + r.rank + ' 番め' : '設計の順番待ち（ビューに無い）';
                if (c.returned) c.now = (c.small ? '小さなタスクの作業を止めて、EPIC にしました' : '作業を止めて、設計に戻しました') + '（「聞く・頼む」から、続きから動かせます）。' + c.now;
                if (c.ahead) c.now += '。' + c.ahead.note;
            }
        }
        return { on, wait: waits, count: list.length };
    });
    return { stages, past, design, total: cards.length, orderUnknown: !numbers || Boolean(order.error) };
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const FLOW_CLIENT_FNS = [flowStage, flowNow, flowWords, flowModel];

module.exports = { flowStage, flowNow, flowWords, flowModel, FLOW_CLIENT_FNS };
