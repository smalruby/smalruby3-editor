'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-order.js — 設計の並び・段階・本文の「合意:」の行・Issue の開閉を 1 組に合わせる**純粋関数**（#6356・EPIC #6314）。
 *
 * GitHub はこの 4 つを 1 回の問い合わせでは返さない。別々に読むあいだに、人間や autopilot が書きかえることがあるので、
 * 読んだものどうしが食い違ったときの決め方を、ここの 1 か所に置く。読む・書く・覚えるのは design-order-io.js。
 * 読み始めた順と autopilot が書いた順は、時刻でなく通し番号（seq）で比べる（同じミリ秒に重なっても前後が分かる）。
 */
const { isAssignee, TERMINAL_STATUSES } = require('./phases');
const { isEpicLike } = require('./epic-design-gate');

/** 設計の順番を決める組の段階（.claude/rules/human-wait.md の表） */
const STAGE_ORDER = '✏️ 設計の順番を決める';

const isOpenItem = (it) => it.contentState !== 'closed';
const isEpicItem = (it) => isEpicLike(it) && it.kind !== 'Task';

/**
 * この monitor の担当の、開いている EPIC。本文を読むのも、「画面から消えない」ことを守るのも、この範囲。
 * @param {object[]} items Project の一覧（listItems）
 * @param {string|null} assignee
 * @returns {object[]}
 */
function designEpics(items, assignee) {
    return (items || []).filter((it) => it && isEpicItem(it) && isOpenItem(it) && !TERMINAL_STATUSES.has(it.status) && isAssignee(it, assignee));
}

/**
 * 1 件の段階を決める。
 * @param {object|undefined} row ビューの行。ビューに出ていなければ undefined
 * @param {string|null} listed 一覧の段階
 * @param {{value:string, seq:number}|undefined} wrote autopilot が最後に書いた段階
 * @param {{list:number, view:number}} seqs 読み始めた番号
 * @returns {{stage:(string|null), pending:boolean}} pending は、次の読み直しまで段階が決まらない
 */
function settleStage(row, listed, wrote, seqs) {
    const sure = (stage) => ({ stage: stage || null, pending: false });
    // ビューに無いのに一覧で ✏️ のもの。どちらが新しいか分からないので、並びに入れず次の読み直しを待つ（D41）
    const byList = () => (listed === STAGE_ORDER ? { stage: null, pending: true } : sure(listed));
    const oldView = Boolean(wrote) && wrote.seq > seqs.view;
    const oldList = Boolean(wrote) && wrote.seq > seqs.list;
    // どちらも書く前に読み始めた。書いた値のほうが新しい（D44）
    if (oldView && oldList) return sure(wrote.value);
    // 一覧だけが、書いたあとの姿。✏️ なら人間が戻したので、ビューの組にあれば ✏️ のまま（D59）
    if (oldView) return row && row.stage === STAGE_ORDER && listed === STAGE_ORDER ? sure(STAGE_ORDER) : byList();
    if (row) return sure(row.stage); // ビューを正とする（D41・D60）
    return oldList ? sure(wrote.value) : byList();
}

/**
 * 読み終えた 3 つ（ビュー・一覧・本文）を 1 組にする。
 * @param {object} o
 * @param {{issue:number, stage:(string|null), open:boolean}[]} o.view ビューの並び（getViewOrder）
 * @param {object[]} o.items Project の一覧
 * @param {Object<number, {issueState:string, agreed:boolean}>} o.bodies designEpics の本文。無い番号は、GitHub から消えた Issue
 * @param {Object<number, {stage?:object, agreed?:object}>} o.writes autopilot が書いたもの（それぞれ {value, seq}）
 * @param {{list:number, view:number, body:number}} o.seqs 読み始めた番号
 * @param {string|null} o.assignee
 * @returns {{numbers:number[], queue:number[], epics:object[]}}
 *   numbers はビューの並びの全部、queue はそのうち ✏️ のもの。epics は、担当の開いている EPIC の全部と、queue にあるほかのもの:
 *   { issue, title, stage, pending, agreed（担当の EPIC だけ。ほかは null）, epic, mine（一覧にまだ無ければ null）, wait }
 */
function buildDesignSet({ view, items, bodies, writes, seqs, assignee }) {
    const rows = new Map(view.map((r) => [r.issue, r]));
    const listed = new Map((items || []).map((it) => [it.issue, it]));
    const mine = new Map(designEpics(items, assignee).map((it) => [it.issue, it]));
    const numbers = view.map((r) => r.issue);
    const epics = [];
    for (const issue of new Set([...numbers, ...mine.keys()])) {
        const row = rows.get(issue);
        const it = listed.get(issue) || null;
        const body = mine.has(issue) ? bodies[issue] || { issueState: 'CLOSED' } : null;
        if ((row && !row.open) || (it && !isOpenItem(it)) || (body && body.issueState === 'CLOSED')) continue;
        const wrote = (writes || {})[issue] || {};
        const { stage, pending } = settleStage(row, it && it.epicStage, wrote.stage, seqs);
        // 担当の EPIC でないものは、ビューの ✏️ の組にあるときだけ（D7・D26・D48）
        if (!body && stage !== STAGE_ORDER) continue;
        const agreed = !body ? null : wrote.agreed && wrote.agreed.seq > seqs.body ? wrote.agreed.value : body.agreed === true;
        epics.push({ issue, title: (it && it.title) || '', stage, pending, agreed, epic: it && isEpicItem(it), mine: it && isAssignee(it, assignee), wait: (it && it.epicWait) || null });
    }
    return { numbers, queue: queueOf(numbers, epics), epics };
}

/** ビューの順の、✏️ のもの */
function queueOf(numbers, epics) {
    const waiting = new Set(epics.filter((e) => e.stage === STAGE_ORDER).map((e) => e.issue));
    return numbers.filter((n) => waiting.has(n));
}

/**
 * autopilot が書いた値を、最後に読んだ組に写す（D30）。読んだ時刻は変えない。組に無い EPIC は足さない（D57）。
 * @param {object} set
 * @param {number} issue
 * @param {{stage?:string, agreed?:boolean}} wrote
 * @returns {object} 新しい組。変わらなければ同じもの
 */
function writeDesignSet(set, issue, wrote) {
    if (!set || !set.epics || !set.epics.some((e) => e.issue === issue)) return set;
    const epics = set.epics.map((e) => (e.issue === issue ? { ...e, ...wrote, ...(wrote.stage ? { pending: false } : {}) } : e));
    return { ...set, epics, queue: queueOf(set.numbers, epics) };
}

/**
 * 前の組に無い、担当の開いている EPIC（D34・D48）。そろって読めるまで、段階も合意の行も使わない。
 * @returns {{issue:number, title:string}[]}
 */
function freshEpics(items, assignee, set) {
    const known = new Set(set.epics.map((e) => e.issue));
    return designEpics(items, assignee).filter((it) => !known.has(it.issue)).map((it) => ({ issue: it.issue, title: it.title || '' }));
}

module.exports = { STAGE_ORDER, designEpics, buildDesignSet, writeDesignSet, freshEpics };
