'use strict';
// SPDX-License-Identifier: MIT
/**
 * small-epic.js — 小さなタスクのストーリーを変える頼みの判断の純粋関数（#6277・EPIC #6098）。
 *
 * 「EPIC にする」は、同じ Issue の Kind を EPIC に替える。番号が変わらないので、止めた記録・設計の並び・取り消し（epic-return*.js）をそのまま使える。
 * 「別の小さなタスクにする」は、AI のまとめを入れた新しいアイデアを作るだけで、GitHub には書かない。作るのは、いつもの道（talk-make.js）。
 * I/O・時計を持ち込まない。
 */
const T = require('./talk');
const { workPlace } = require('./monitor-work');
const { isEpicLike } = require('./epic-design-gate');
const { RETURNED_STATUS } = require('./epic-return');
const { EPIC_STAGE_FIELD, EPIC_STAGE_DESIGN, TRACKING_LABEL } = require('./phases');

/** 板の item が小さなタスクか。EPIC の子・定期タスクは違う。小さなタスクのフォローアップは、それも小さなタスク（workPlace） */
function isSmall(items, item) {
    const at = item && !isEpicLike(item) ? workPlace(items, item.issue) : null;
    return Boolean(at && at.ok && at.known && at.issue === item.issue);
}

/** 板に無い Issue が小さなタスクか。分けた EPIC には 🧭 か子がある */
const isSmallMeta = (meta) => !meta.labels.includes(TRACKING_LABEL) && !meta.subTotal;

/**
 * 話の所が小さなタスクか。EPIC にして止めているあいだも、合意しなおすまでは小さなタスクの言葉で見せる。
 * @param {object} t
 * @param {{items:object[], finished?:Object<number, object>, recs?:Object<number, object>}} o finished は、マージして板から外れたものの記録
 */
function isSmallTalk(t, { items, finished = {}, recs = {} }) {
    const rec = recs[t.issue];
    if (rec && rec.state !== 'broken') return rec.from === 'small';
    const item = items.find((x) => x && x.issue === t.issue);
    if (item) return isSmall(items, item);
    return ((finished[t.issue] || {}).size || t.size) === 'small';
}

/**
 * 話に覚えておく大きさを、いまの板で決め直す（#6362）。閉じたタスクは、板にもマージの記録にも残らないので、あるうちに覚える。
 * EPIC になったものは外す。覚えたままだと、板から消えたあとに小さなタスクへ戻ってしまう。
 * @returns {'small'|null|undefined} null は EPIC かその子、undefined は板から決められない（前に覚えたものを変えない）
 */
function sizeOnBoard(items, issue) {
    const item = items.find((x) => x && x.issue === issue);
    if (!item) return undefined;
    if (isSmall(items, item)) return 'small';
    const at = workPlace(items, issue);
    // 親が板に無いときは、親が EPIC かは分からない
    return isEpicLike(item) || (at.ok && at.issue !== issue && items.some((x) => x && x.issue === at.issue)) ? null : undefined;
}

/** 「EPIC にする」を選べるか。AI の見立てでは決めない（D84）。済んだものは選べない（D90） */
const canBeEpic = (t, item, items, recs) => Boolean(!T.ENDS.includes(t.state) && !t.way && !t.redone && isSmall(items, item)
    && !['Done', 'Close'].includes(item.status) && !(recs && recs[item.issue]));

/** 止めた記録に足すもの。`pr` は残しておく PR、`kids` はフォローアップの数（本文に書く） */
const smallExtra = (item) => ({ from: 'small', pr: ((item.prs || []).find((p) => p && p.state === 'OPEN') || {}).number || null, kids: (item.subIssues && item.subIssues.total) || 0 });

/** 戻す値。worker が終わりきってから取り直すので、終わりぎわに入った結果もそのまま戻る */
const smallWas = (item, { hitl, stage }) => ({ status: item.status || null, aiStatus: item.aiStatus || null, hitl, stage: stage || null, kind: item.kind || 'Issue', size: item.size || null, agreed: item.agreed === undefined ? null : item.agreed });

/** 本文に足す文。押す前に、画面でも同じものを見せる */
const epicWords = (rec) => '人間がモニターで、この小さなタスクを EPIC にしました。設計をして、もう一度合意するまで、作業は始まりません。'
    + (rec.pr ? `できている所は、PR #${rec.pr} とその枝に残しています。使うか閉じるかは、設計のときに決めます。` : 'できている所は残しています。')
    + (rec.kids ? 'フォローアップの Issue も、合意するまで止まります。' : '');
const undoWords = '人間がモニターで、EPIC にするのを取り消しました。小さなタスクのまま続けます。';

/** 取り消すときに書く列。替えたときの値のままのものだけを、前の値にする（人間が変えたものを上書きしない）。空だったものは空に戻す */
function smallUndo(rec, now) {
    const same = (key, value) => (now[key] || null) === (value || null);
    return [
        { field: EPIC_STAGE_FIELD, key: 'epicStage', set: EPIC_STAGE_DESIGN, value: rec.was.stage },
        { field: 'Size', key: 'size', set: null, value: rec.was.size },
        // Status を人間が動かしていれば、AI Status は戻さない。Status より先に書く（epic-return.js の undoIntents と同じ）
        ...(now.status === RETURNED_STATUS ? [{ field: 'AI Status', key: 'aiStatus', set: rec.ai, value: rec.was.aiStatus }] : []),
        { field: 'Status', key: 'status', set: RETURNED_STATUS, value: rec.was.status },
        // 最後に替える。途中で止まっても、EPIC のまま設計を待つ
        { field: 'Kind', key: 'kind', set: 'EPIC', value: rec.was.kind },
    ].filter((x) => (x.value || null) !== (x.set || null) && same(x.key, x.set));
}

/** 新しいアイデアの id。決まった形にして、押し直しても 2 つできないようにする */
const separateId = (t) => `${t.id}-s`;
/** 新しいアイデアに入れる言葉。人間の言葉は写さず、AI のまとめだけにする（H11） */
const separateText = (t) => [t.reply.request, ...(t.reply.changes ? [`変わること: ${t.reply.changes}`] : [])].join('\n\n');
/** 「別の小さなタスクにする」で開く、新しいアイデア。種類はもう決まっていて、欄がそろうと作れる（D56）。公開しない言葉の印は引きつぐ（D53） */
const separateTalk = (t, now) => ({
    ...T.newTalk({ id: separateId(t), text: separateText(t) }, { now, waiting: 0, limits: T.DEFAULT_TALK_LIMITS }),
    state: 'read', readAt: now, marks: t.marks || [], from: { issue: t.issue, talk: t.id },
    picked: { kind: 'small', form: 'story', at: now }, fields: { what: t.reply.request },
});

module.exports = { isSmall, isSmallMeta, isSmallTalk, sizeOnBoard, canBeEpic, smallExtra, smallWas, epicWords, undoWords, smallUndo, separateId, separateText, separateTalk };
