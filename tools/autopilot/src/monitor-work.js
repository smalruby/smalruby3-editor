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
 * @returns {{ok:boolean, known:boolean, issue:number, about:(number|null), title:string, why:string, small:(boolean|undefined)}}
 *   about は、子の所で聞いたときの子の番号。known が false なら、板に無い（送るときに GitHub で確かめる）。small は小さなタスクか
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
    const small = !isEpic(x);
    if (small) x = it;
    return { ok: true, known: true, small, issue: x.issue, about: x.issue === issue ? null : issue, title: x.title || '', why: '' };
}

/** その所の話。idea は、そこを作った・そこに足した「新しいアイデア」の話（D29）。どちらも古い順 */
function workTalks(talks, issue) {
    const old = (a, b) => a.at - b.at;
    const out = (t) => (t.result && t.result.kind !== 'task' && t.result.issue === issue) || Boolean(t.made && t.made.issue === issue);
    return { idea: talks.filter((t) => t.purpose !== 'work' && out(t)).sort(old), here: talks.filter((t) => t.purpose === 'work' && t.issue === issue).sort(old) };
}

/** 返事が付いて、まだ画面で見ていないか。「新しいアイデアを話す」で聞いたことの答えも同じ（#6275）。ホストに渡すことになったものは、人間の番として出る */
function workUnseen(t) {
    if (t.purpose !== 'work') return (t.picked || t.reply || {}).kind === 'answer' && Boolean(t.inquiry) && t.inquiry.state === 'read' && t.inquiry.reply.kind === 'answer' && !t.seenAt && ['done', 'stopped', 'closed'].indexOf(t.state) < 0;
    return t.purpose === 'work' && Boolean(t.reply) && !t.seenAt && ['stopped', 'closed'].indexOf(t.state) < 0;
}

/** 「新しい答え」のある所。アイデアの所で聞いたことは、1 つずつ（`issue` が null で、`talk` に id）。新しい順。人間の番の数には入れない（D48） */
function workNews(talks) {
    const by = {};
    for (const t of talks || []) {
        // 人間の番として作業机に出ているものを、2 つめに出さない
        if (!workUnseen(t) || ['changes', 'add', 'late'].indexOf(t.phase) >= 0) continue;
        const work = t.purpose === 'work';
        const key = work ? t.issue : t.id;
        const at = work ? t.readAt : t.inquiry.readAt;
        const x = by[key] || (by[key] = { issue: work ? t.issue : null, talk: work ? null : t.id, n: 0, at: 0, text: '' });
        x.n++;
        if (at >= x.at) { x.at = at; x.text = String(t.text || '').trim().slice(0, 200) || '（画像だけ）'; }
    }
    return Object.keys(by).map((k) => by[k]).sort((a, b) => b.at - a.at);
}

/** 済んだ小さなタスクへの頼みか。もう一度頼んでも直らないので、道は「別の小さなタスクにする」だけ（#6277・D90） */
function workOver(t) {
    return Boolean(t.small && t.phase === 'late' && t.fix && t.fix.error && t.ways && t.ways.later && !t.ways.design);
}

/** 作業机に出す行。めやすを過ぎたものと、ホストの Claude に渡す文があるもの。形は talkDeskRow と同じ */
function workDeskRow(t) {
    const title = String(t.text || '').trim().slice(0, 200) || '（画像だけ）';
    const turned = t.small ? ' を EPIC にしました' : ' を設計に戻しました'; // 小さなタスク（#6277）
    if (t.phase === 'late' && t.way === 'design') return { title, now: '#' + t.issue + turned + ' · 合意の何が変わるかのまとめが、まだできていません', late: true, ready: false };
    if (t.phase === 'returned') return t.ways && t.ways.sumText ? { title, now: '#' + t.issue + turned + ' · #' + t.issue + ' の本文に足すまとめを確かめる', late: false, ready: true } : null;
    if (workOver(t)) return { title, now: '#' + t.issue + ' はもう済んでいます · 別の小さなタスクにするかを決めてください', late: false, ready: true };
    if (t.phase === 'late' && t.fix) return { title, now: '#' + t.issue + (t.reply && t.reply.kind === 'maker' ? ' の所で聞いたことに、作っている AI がまだ答えていません' : ' の所で頼んだことが、まだ直っていません'), late: true, ready: false };
    if (t.phase === 'changes') return { title, now: '#' + t.issue + ' の所で頼んだこと · 合意した内容を変えます。どうするかを決めてください', late: false, ready: true };
    if (t.phase === 'add') return { title, now: '#' + t.issue + ' は設計待ち · 本文に足す文を確かめる', late: false, ready: true };
    if (t.phase === 'late') return { title, now: '#' + t.issue + ' の所で聞いたことに、まだ答えが付いていません', late: true, ready: false };
    if (t.phase !== 'read' || !t.paste) return null;
    return { title, now: '#' + t.issue + ' の所で聞いたこと · 文をコピーして、ホストの Claude に渡す', late: false, ready: true, host: true };
}

/** 様子の札 */
function workState(t) {
    const phase = t.phase || t.state;
    if (phase === 'reading' && t.way === 'design') return { label: 'AI がまとめを書いています', tone: 'ai' };
    if (phase === 'reading') return { label: '答えを待っています', tone: 'ai' };
    if (phase === 'fixing') return t.reply.kind === 'maker' ? { label: '作っている AI の答えを待っています', tone: 'ai' } : { label: '直すのを待っています', tone: 'ai' };
    if (phase === 'changes') return { label: '合意した内容を変えます', tone: 'human' };
    if (phase === 'returned') return { label: t.small ? 'EPIC にしました' : '設計に戻しました', tone: t.ways && t.ways.sumText ? 'human' : 'idle' };
    if (phase === 'add') return { label: '本文に足すのを待っています', tone: 'human' };
    if (phase === 'late' && t.way === 'design') return { label: 'まとめがまだできていません', tone: 'human' };
    if (phase === 'late') return { label: t.fix ? 'まだ直っていません' : 'まだ答えが付いていません', tone: 'human' };
    if (phase === 'stopped') return { label: 'やめました', tone: 'idle' };
    if (phase === 'closed') return { label: '言い直しました', tone: 'idle' };
    if (phase === 'done' && t.result && t.result.kind === 'fixed') return { label: '直しました', tone: 'done' };
    if (phase === 'done' && t.result && t.result.kind === 'added') return { label: '本文に足しました', tone: 'done' };
    if (phase === 'done' && t.result && t.result.kind === 'later') return { label: 'あとの EPIC に入れました', tone: 'done' };
    if (phase === 'done' && t.result && t.result.kind === 'undone') return { label: t.small ? 'EPIC にするのを取り消しました' : '設計に戻すのを取り消しました', tone: 'done' };
    if (phase === 'done' && t.result && t.result.kind === 'closed') return { label: t.small ? '閉じたので終わりました' : 'EPIC が閉じたので終わりました', tone: 'done' };
    if (phase === 'done' && t.result && t.result.kind === 'small') return { label: '別の小さなタスクにしました', tone: 'done' };
    if (phase === 'done' && t.result && t.result.kind === 'returned') return { label: '設計しなおしました', tone: 'done' };
    if (phase === 'done') return t.result && t.result.kind === 'host' ? { label: 'ホストに渡しました', tone: 'done' } : { label: '答えが付きました', tone: 'done' };
    return t.reply && t.reply.kind === 'request' && !t.paste ? { label: '頼みを受け取りました', tone: 'done' } : { label: 'ホストに渡すのを待っています', tone: 'human' };
}

/** 済んだ話が入った先。番号が無ければ空。結果の言葉は workState（#6327） */
function workWent(t) {
    const r = t.state === 'done' && t.result;
    if (!r || ['later', 'added'].indexOf(r.kind) < 0) return '';
    return '#' + r.issue + (r.kind === 'later' && r.epic ? '（あとの EPIC #' + r.epic + ' の子）' : '');
}

/** 「あとの EPIC に入れる」の説明の頭に書く、いまの作業の様子。`now` は monitor-flow.js の flowNow。当てはまる文が無ければ空（#6327） */
function workNowText(now, issue) {
    return { going: 'いまの作業は続きます。', returned: '#' + issue + ' は設計に戻したので、作業は止まったままです。', over: '#' + issue + ' はもう済んでいます。' }[now] || '';
}

/**
 * その所（EPIC・小さなタスク）の確かめを待たせている話（D87）。まだ読まれていないもの・直すか答えるのを待つもの・どうするかを決めていないもの・
 * 直した子がまだ入っていないもの。やめる・言い直す・消す・ホストに貼る文にすると外れるので、永久には止まらない。
 * 設計に戻したもの（`way: 'design'`）は数えない。EPIC ごと止まっていて、別の門（epic-return-io.js の isReturned）が止める。
 * daemon（talk-fix-io.js）と画面が同じものを使う。
 * @param {object[]} talks
 * @param {number} issue
 * @param {object[]|null} items 板の item。まだ読んでいなければ null（直した子は、まだ入っていないとみなす）
 */
function workHold(talks, issue, items) {
    const open = (n) => items === null || (items || []).some((x) => x && x.issue === n && ['Done', 'Close', 'Icebox'].indexOf(x.status) < 0);
    return (talks || []).filter((t) => {
        if (t.purpose !== 'work' || t.issue !== issue || t.state === 'stopped' || t.state === 'closed' || t.way === 'design') return false;
        if (t.state === 'done') return Boolean(t.result && t.result.kind === 'fixed' && t.result.by !== issue && open(t.result.by));
        return t.state === 'reading' || (!t.picked && Boolean(t.reply) && ['request', 'maker'].indexOf(t.reply.kind) >= 0);
    });
}
/** 確かめに進まないわけの 1 文。待つものが無ければ空 */
function workHoldText(rows) {
    return rows.length ? 'ここで話したこと ' + rows.length + ' つが済むまで、確かめには進みません。' : '';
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
const WORK_CLIENT_FNS = [workPlace, workTalks, workUnseen, workNews, workOver, workDeskRow, workState, workWent, workNowText, workHold, workHoldText, workShown];

module.exports = { workPlace, workTalks, workUnseen, workNews, workOver, workDeskRow, workState, workWent, workNowText, workHold, workHoldText, workShown, WORK_CLIENT_FNS };
