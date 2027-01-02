'use strict';
// SPDX-License-Identifier: MIT
/**
 * pr-care.js — 小さなタスクの PR の、CI の失敗と develop とのぶつかりを、いま AI が直し始めてよいかの純粋関数（#6175・EPIC #6055 の C1〜C3）。
 *
 * PR ごとの記録（rec）は `{count, clash, conflict, ci, readAt, endedAt, ok}`:
 * - count: 続けて失敗した CI の直しの回数（D11）。読んだ様子で通っていれば 0 に戻す（D65）
 * - clash: ぶつかっていると読んだ版。develop が進むたびに GitHub は計算し直す（UNKNOWN）ので、解けたと分かるまで残す
 * - conflict / ci: 最後の直し `{head, state:'running'|'done'|'failed'}`
 * - readAt: 板を読み始めた時刻。endedAt・ok: 最後の直しが終わった時刻と、直せたか
 * 行に出す文は human-action.js の careWords。I/O・時計を持ち込まない（screen-fix-io.js が渡す）。
 */
const { shortVersion } = require('./release-version');
const { isHostOnlyItem } = require('./phases');

/** CI の直しは、続けて 2 回まで（直し続けない。EPIC の取り込む PR と同じ） */
const MAX_CI_FIXES = 2;
const KINDS = ['conflict', 'ci'];

const emptyRec = () => ({ count: 0, clash: null, conflict: null, ci: null, readAt: 0, endedAt: 0, ok: false });
const runningKind = (rec) => KINDS.find((k) => rec[k] && rec[k].state === 'running') || null;

/** CI の様子を読む行か。人間の番の、レビュー・動作の確認の段にあるもの（D15）。大きさ（小さなタスクか）は、読んだあとで決める */
function wantsCi(it) {
    return Boolean((it.hitl || it.hitlLabel) && ['Review', 'DoD'].includes(it.status) && it.kind !== 'EPIC' && it.kind !== 'Task' && !it.tracker && !it.host && !isHostOnlyItem(it));
}

/**
 * 直しが終わる前に読み始めた様子は古い。直せていれば「落ちている」「ぶつかっている」を信じず、CI を待っていることにする
 * @param {object} rec
 * @param {object} pr 板の PR
 * @param {number} at 読み始めた時刻
 * @returns {object} pr
 */
function freshPr(rec, pr, at) {
    return rec.ok && at <= rec.endedAt ? { ...pr, mergeable: pr.mergeable === 'CONFLICTING' ? null : pr.mergeable, ci: 'pending', ciOpen: false } : pr;
}

/** 読んだ様子を記録に合わせる（D10・D11・D65） */
function noteRead(rec, pr, at) {
    const head = shortVersion(pr.head);
    const clash = pr.mergeable === 'CONFLICTING' ? head : pr.mergeable === 'MERGEABLE' || rec.clash !== head ? null : rec.clash;
    return { ...rec, clash, count: pr.ci === 'success' ? 0 : rec.count, readAt: at };
}

/**
 * 行に載せる様子。
 * @param {object} rec
 * @param {object} pr
 * @param {boolean} approved
 * @returns {{pr:number, ci:(string|null), clash:boolean, fix:('running'|'failed'|null), fixKind:('conflict'|'ci'|null)}} ci は success / failure / pending / none / null（読めない）
 */
function careView(rec, pr, approved) {
    const head = shortVersion(pr.head);
    const running = runningKind(rec);
    const here = (k) => Boolean(rec[k] && rec[k].head === head);
    const clash = Boolean(rec.clash && rec.clash === head);
    const base = { pr: pr.number, ci: pr.ci || null, clash };
    if (running) return { ...base, fix: 'running', fixKind: running };
    if (clash) return { ...base, fix: here('conflict') ? 'failed' : null, fixKind: 'conflict' };
    if (pr.ci !== 'failure') return { ...base, fix: null, fixKind: null };
    // Approve ずみでは自動の 2 回目が無いので、頼んだ 1 回が直せなければそう言う
    const failed = rec.count >= MAX_CI_FIXES || (approved && here('ci') && rec.ci.state === 'failed');
    return { ...base, fix: failed ? 'failed' : null, fixKind: 'ci' };
}

/**
 * いま始める直し。無ければ null。
 * @param {object} rec
 * @param {object} pr
 * @param {{approved?:boolean, asked?:boolean}} o asked は人間が ⋯ から頼んだもの（D13。回数・Approve で断らない）
 * @returns {('conflict'|'ci'|null)}
 */
function fixKindNow(rec, pr, { approved = false, asked = false } = {}) {
    if (runningKind(rec)) return null;
    const head = shortVersion(pr.head);
    if (rec.clash && rec.clash === head) {
        if (asked) return 'conflict';
        // 同じ版は 1 回だけ（D12）。Approve ずみの版では始めない（D1）
        return !approved && pr.mergeable === 'CONFLICTING' && !(rec.conflict && rec.conflict.head === head) ? 'conflict' : null;
    }
    if (pr.ci !== 'failure') return null;
    if (asked) return 'ci';
    // 残りの CI がそろってから直す（落ちたものを 1 回で見るため）。ぶつかっているか分からないあいだは待つ（D10）
    return !approved && !pr.ciOpen && pr.mergeable === 'MERGEABLE' && rec.count < MAX_CI_FIXES && rec.readAt > rec.endedAt ? 'ci' : null;
}

/** 直しを始めた記録 */
function beginFix(rec, kind, head) {
    return { ...rec, [kind]: { head: shortVersion(head), state: 'running' }, count: rec.count + (kind === 'ci' ? 1 : 0) };
}

/** 始めた直しを、無かったことにする（始められなかった・入れ直しや認証の停止で切れた。D8・D69） */
function dropFix(rec) {
    const kind = runningKind(rec);
    return kind ? { ...rec, [kind]: null, count: Math.max(0, rec.count - (kind === 'ci' ? 1 : 0)) } : rec;
}

/** 直しが終わった記録 */
function endFix(rec, ok, at) {
    const kind = runningKind(rec);
    return kind ? { ...rec, [kind]: { ...rec[kind], state: ok ? 'done' : 'failed' }, endedAt: at, ok, clash: ok ? null : rec.clash } : rec;
}

module.exports = { MAX_CI_FIXES, emptyRec, wantsCi, freshPr, noteRead, careView, fixKindNow, beginFix, dropFix, endFix };
