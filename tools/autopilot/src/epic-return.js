'use strict';
// SPDX-License-Identifier: MIT
/**
 * epic-return.js — 作っている途中の EPIC を「設計に戻す」ときの判断の純粋関数（#6276・EPIC #6098）。
 *
 * 止めた記録は、話とは別に EPIC ごとに残す。話を消しても・daemon を起動し直しても、止めが外れないようにするため。
 * 記録を置いた時点で止まり、GitHub に書くのはそのあと（書けないあいだも止まる・D61）。子の Status・AI Status は変えない。
 * 変えなければ、「続きから動かす」で記録を外したときに、同じ段から動きだせる。I/O・時計を持ち込まない。
 */
const { isEpicLike } = require('./epic-design-gate');
const { epicSplit } = require('./human-action');
const { ENDS } = require('./talk');
const { EPIC_STAGE_FIELD, EPIC_STAGE_DESIGN } = require('./phases');

/** 設計の順番を待つ EPIC の Status */
const RETURNED_STATUS = 'Backlog';
/** 親をたどる深さ。輪になっていても終わるように */
const DEPTH_MAX = 10;

/**
 * この Issue を止めている「設計に戻した EPIC」の番号。無ければ null。
 * @param {Object<number, object>} recs EPIC の番号 → 記録
 * @param {object[]} items 板の item
 * @param {number} issue
 * @param {(n:number)=>(number|null|undefined)} [parentOf] 板に無い子の、分かっている親
 */
function returnedEpic(recs, items, issue, parentOf = () => null) {
    let n = issue;
    for (let i = 0; n && i < DEPTH_MAX; i++) {
        if (recs && recs[n]) return n;
        const it = (items || []).find((x) => x && x.issue === n);
        n = (it && it.parent && it.parent.number) || parentOf(n);
    }
    return null;
}

/** 人間が「設計に戻す」を選べるか。AI の見立て（合意が変わるか）では決めない（D19）。
 * topic → develop の PR がマージずみで［EPIC を閉じる］を待つもの（epicCloseOffer）は、GitHub で先に済んでいるので選べない（D20・#6347） */
function canReturn(t, item, recs) {
    return Boolean(t && !ENDS.includes(t.state) && !t.way && isEpicLike(item) && item.agreed === true
        && !t.redone && !isOver(item) && !item.epicCloseOffer && !(recs && recs[item.issue]));
}

/** 止めた記録。`extra` は、小さなタスクを EPIC にしたとき（small-epic.js の smallExtra）に足すもの。`was` は取り消すときに戻す値、`lines` は効かなくした合意の行の数。`ai` は止めているあいだの AI Status で、
 * 分けた EPIC（小さなタスクなら、フォローアップがあるもの。押したときの Status では変えない）は分解ずみの値にする（空にすると、合意しなおして子が全部済んでも、リリースの確認に入れない・releaseCheckReady） */
const startReturn = (t, item, now, extra = {}) => ({
    epic: item.issue, talk: t.id, at: now, state: 'stopped',
    was: { status: item.status || null, aiStatus: item.aiStatus || null, hitl: Boolean(item.hitl || item.hitlLabel), stage: item.epicStage || null },
    ...extra, ai: (extra.from ? extra.kids > 0 : epicSplit(item)) ? 'EPIC Decomposed' : null, lines: 0, wrote: { body: false, fields: false, last: false },
});

/** 合意の行を効かない形にする。見分け方は epic-design-gate.js の hasAgreementLine と同じ */
function agreementOff(body) {
    let lines = 0;
    const out = String(body || '').replace(/^合意\s*[:：]/gm, (m) => { lines += 1; return `前の${m}`; });
    return { body: out, lines };
}

/** 効かなくした行を、上から `lines` 個だけ戻す。それより下は、もっと前に戻したときの合意 */
function agreementOn(body, lines) {
    let left = lines;
    return String(body || '').replace(/^前の合意\s*[:：]/gm, (m) => (left-- > 0 ? m.slice('前の'.length) : m));
}

/**
 * 「続きから動かす」で取り消せるか。設計の相談が始まるまで（D45）。戻したあとで済んだ設計は、もう新しい合意を書いている。
 * @param {object|null} rec
 * @param {{design?:object, turn?:object}} o モニターの設計の記録と、会話の設計の印（epic-turn.js）
 */
const canUndo = (rec, { design, turn }) => Boolean(rec) && !(design && (design.turn !== 'done' || design.doneAt > rec.at)) && !(turn && ['designing', 'asking'].includes(turn.state));

/** 取り消すときに書く列。戻したときの値のままのものだけを、前の値にする（人間が変えたものを上書きしない）。
 * AI Status は、人間が Status を動かしていれば戻さない。Status より先に書く（あとにすると、途中で止まったときに、人間が動かしたのと見分けられない） */
const undoIntents = (rec, now) => [
    { field: EPIC_STAGE_FIELD, key: 'epicStage', set: EPIC_STAGE_DESIGN, value: rec.was.stage },
    ...(now.status === RETURNED_STATUS ? [{ field: 'AI Status', key: 'aiStatus', set: rec.ai || null, value: rec.was.aiStatus }] : []),
    { field: 'Status', key: 'status', set: RETURNED_STATUS, value: rec.was.status },
].filter((x) => x.value && x.value !== x.set && (now[x.key] || null) === x.set);

/** 済んだか閉じた EPIC。止めておくものが無い（閉じた EPIC が子を止めないのは epic-design-gate.js と同じ） */
const isOver = (item) => Boolean(item) && ['Done', 'Close'].includes(item.status);

/** 合意しなおしたか。本文を書きかえるより前に読んだ板は、戻す前の合意を見ているので使わない */
const reagreed = (rec, item, readAt) => rec.state === 'stopped' && Boolean(rec.wrote.body) && readAt > rec.bodyAt && Boolean(item && item.agreed === true);

module.exports = { RETURNED_STATUS, isOver, reagreed, returnedEpic, canReturn, startReturn, agreementOff, agreementOn, canUndo, undoIntents };
