'use strict';
/**
 * epic-design-gate.js — 設計がまだの EPIC を、モニターから始めさせない判断の純粋関数（#6029・EPIC #5985 の M8）。
 *
 * 人間と合意したかは、EPIC の本文の「合意:」の行だけで決める（D18）。GitHub の Project の「段階」は見ない。
 * daemon が板の 1 件ごとに `designBlock`（設計がまだの EPIC の番号）を載せ、ボタン（human-action.js）と
 * 受ける口（phases.js の planDelegate・daemon の /inject・/answer）は、どれもその 1 つの値で決める。
 */

/** 始める段。ここから先へ進むと、合意の無いまま分解・実装が始まる（discuss は、承認されると Sprint Backlog を返してそのまま始まる） */
const DESIGN_START_PHASES = ['triage', 'discuss', 'understand', 'decompose', 'implement'];
/** まだ始まっていない Issue の Status */
const NOT_STARTED = ['New Item', 'Backlog', 'Sprint Backlog', 'Icebox'];

/** 閉じた EPIC は設計を待っていない。残った子を止める理由にしない */
const isOver = (it) => it.status === 'Close' || it.status === 'Done';

const isEpicLike = (it) => Boolean(it && (it.kind === 'EPIC' || it.tracker || (it.labels || []).includes('🧭 tracking')));

/**
 * 本文に合意の行があるか。
 * @param {string|null} body Issue の本文
 * @returns {boolean}
 */
function hasAgreementLine(body) {
    return /^合意\s*[:：]/m.test(String(body || '').replace(/\r\n/g, '\n'));
}

/**
 * 板の item ごとに、始められない理由になる EPIC（設計がまだのもの）の番号を返す。EPIC は自分、子はいちばん近い EPIC を見る。
 * 閉じた EPIC は飛ばして、その上の EPIC を見る。
 * agreed が null（本文を読めていない）なら、始めさせない側に倒す。子だけを始めて設計を飛ばす道も塞ぐ。
 * @param {object[]} items board の items（agreed・parent を含む）
 * @returns {Object<number, number>} 始められない Issue の番号 → EPIC の番号
 */
function designBlocks(items) {
    const byIssue = new Map((items || []).map((it) => [it.issue, it]));
    const out = {};
    for (const it of items || []) {
        let x = it;
        for (let i = 0; x && i < 10 && (!isEpicLike(x) || (x !== it && isOver(x))); i++) x = x.parent ? byIssue.get(x.parent.number) : null;
        if (x && isEpicLike(x) && x.agreed !== true) out[it.issue] = x.issue;
    }
    return out;
}

/**
 * その段へ進めることが「始める」に当たるか。子は、もう始まっているもの（続き・直し）を止めない。
 * @param {object} item
 * @param {string} phase
 * @returns {boolean}
 */
function isDesignStart(item, phase) {
    if (!DESIGN_START_PHASES.includes(phase)) return false;
    return isEpicLike(item) || NOT_STARTED.includes(item.status || 'New Item');
}

/**
 * 押したときに GitHub を読み直して、設計がまだの EPIC の番号を返す（D1）。無ければ null。
 * 板は最大で数分古いので、そのあいだに合意の行が書かれた・消されたものを、古い姿で決めない。
 * 読めないときは throw（呼ぶ側が断る）。
 * @param {object} item { issue, kind, labels, tracker }
 * @param {{body:string, parent:(number|null), state?:string}} meta getIssueMeta の結果
 * @param {object} o { readMeta(number): Promise<meta>, known(number): 板の item か undefined }
 * @returns {Promise<number|null>}
 */
async function freshDesignBlock(item, meta, { readMeta, known }) {
    let cur = item;
    let m = meta;
    for (let i = 0; i < 10; i++) {
        if (isEpicLike(cur) && !(i > 0 && m.state === 'CLOSED')) return hasAgreementLine(m.body) ? null : cur.issue;
        if (!m.parent) return null;
        const issue = m.parent;
        m = await readMeta(issue);
        cur = { ...(known(issue) || {}), issue };
        if (!isEpicLike(cur)) cur.labels = m.labels;
    }
    return null;
}

module.exports = { DESIGN_START_PHASES, isEpicLike, hasAgreementLine, designBlocks, isDesignStart, freshDesignBlock };
