'use strict';
/**
 * monitor-board.js — モニターの右の［表］（Issues）の「だれの番か」の純粋関数（#6060・EPIC #5985 の T1）。
 *
 * 番は、作業机（monitor-desk.js の `deskModel`）の行と、EPIC の流れ（monitor-flow.js の `flowModel`）のカードから写すだけにする。
 * 表のために 🙋 や Status から決め直すと、作業机・流れと言うことが食い違う。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （一緒に埋め込む関数は呼んでよい）。I/O・`Date.now()` は持ち込まない。
 */

// ブラウザでは、同じ名前の関数が並べて埋め込まれている
const { flowModel, flowWords } = require('./monitor-flow');
const { prFate } = require('./human-action');

/**
 * 表の行ごとの番。まとまり（EPIC の行）の札は、これをもとに monitor-inbox.js の `boardRows` が決める。
 * @param {object} o { board: GET /board, desk: deskModel の結果（探す欄で絞る前）, blocked: [{key, issue}]（止まっている worker）, today: 'YYYY-MM-DD' }
 * @returns {Object<number, {key:('human'|'stop'|'ai'|'idle'|'done'), label:string, now:(string|null), human:boolean, epic:boolean, own:boolean, task:boolean, beforeLook:boolean}>}
 *   番号 → 番。now は「いま」の一言（無ければ Status などを出す）。human は人間の番か（止まったものも含む）。
 *   epic は流れのカードから写したもの、own は作業机にその Issue の行があるもの。
 *   task は定期のタスクで、now が作業机の行から写した言葉のもの（札の「人間の作業」より now を使う・#6073）。
 *   beforeLook は画面を見る前に止まった小さな PR（札の「レビュー」より now を使う・#6238）
 */
function boardTurns(o) {
    const board = o.board || {};
    const d = o.desk;
    const running = (board.running || []).map((r) => r.issue);
    const stopped = (o.blocked || []).map((b) => b.issue);
    const answered = (d.answered || []).map((q) => q.issue);
    const hosting = (d.hosting || []).map((r) => r.issue);
    const cards = {};
    for (const s of flowModel(o).stages) for (const c of s.on.concat(s.wait)) cards[c.issue] = c;
    // 「いまはやらない」に外しても人間の番のまま（D40）。まだ日の来ていないもの（when）は、外してあっても人間の番ではない
    const aside = d.aside || [];
    const rows = [d.next].concat(d.after, aside.filter((r) => !r.when)).filter((r) => r && r.issue != null);
    const notYet = (d.notYet || []).concat(aside.filter((r) => r.when));
    const out = {};
    for (const it of (board.items || []).filter(Boolean)) {
        const n = it.issue;
        const s = it.status;
        const card = cards[n];
        const row = rows.find((r) => r.issue === n);
        // ホストに頼んでいるタスクも、札は「人間の作業」なので、流れと同じ言葉を使う
        const task = Boolean(row && (row.task || (it.kind === 'Task' && row.host)));
        const beforeLook = Boolean(row && row.w && row.w.beforeLook);
        const say = (key, label, now, more) => { out[n] = Object.assign({ key, label, now: now || null, human: key === 'human', epic: Boolean(card), own: Boolean(row), task, beforeLook }, more); };
        // 人間の番のうち、Status が Blocked のものは「止まった」で出す。ホストの手順が進んでいるもの・タスクは、止まったとは言わない
        const human = (now) => (s === 'Blocked' && it.kind !== 'Task' && !(it.host && it.host.state !== 'stopped')
            ? say('stop', '止まった', now, { human: true }) : say('human', '人間の番', now));
        if (s === 'Close' || s === 'Done') { say('done', '終わった'); continue; }
        if (card) {
            if (card.who === 'human') human(card.now);
            else if (card.who === 'ai') say('ai', 'AI の番', card.now);
            else say('idle', card.stage === 0 ? '設計待ち' : '待っている', card.now);
            continue;
        }
        if (stopped.indexOf(n) >= 0) { human('返事待ちで止まっています'); continue; }
        if (row) { human(flowWords(row, true)); continue; }
        // 任せる前の EPIC の行にまとめた子。作業机のボタン 1 つで、まとめて返事をする
        if (rows.some((r) => r.w && r.w.epicPhase === 'before-delegate' && r.w.targets.indexOf(n) >= 0)) { human('始めてよいかの返事待ち'); continue; }
        if (hosting.indexOf(n) >= 0) { say('ai', 'ホストで進めています', 'ホストで進めています'); continue; }
        if (running.indexOf(n) >= 0) { say('ai', 'AI が作業中'); continue; }
        if (prFate(it).state === 'merged') { say('idle', 'マージした', 'マージを受け取りました'); continue; }
        if (answered.indexOf(n) >= 0) { say('ai', 'AI の番', 'AI が答えを読んでいます'); continue; }
        const later = notYet.find((r) => r.issue === n);
        if (later) { say('idle', 'まだ出さない作業', later.when); continue; }
        if (it.waitReason ? it.waitReason === 'waiting' : it.waiting) { say('idle', '依存待ち'); continue; }
        if (s === 'Blocked') { say('stop', '止まった'); continue; }
        if (it.designBlock) { say('idle', '設計待ち'); continue; }
        say('idle', s === 'Icebox' ? 'ずっと先' : '待っている');
    }
    return out;
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const BOARD_CLIENT_FNS = [boardTurns];

module.exports = { boardTurns, BOARD_CLIENT_FNS };
