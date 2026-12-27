// SPDX-License-Identifier: MIT
'use strict';
/**
 * deferral.js — sub-issue のレビューの相談を人間に出さず、後続の EPIC の Issue にする（#5391）。
 *
 * 人間の決め（2026-12-28）: レビューの Question は「いま直す」か「受け入れ基準に行を足さないと直せないので後続の EPIC へ」の
 * 2 つにし、途中の相談を無くす。worker への指示だけでは守られないことがあるので、本体（daemon）が相談を受け取らず、
 * ここで後続の Issue に変える。判断は純粋関数、I/O は {@link applyDeferrals} だけ（deps で差し替える）。
 * epic-flow.js から require されるので、epic-flow.js を require しない。
 */

const crypto = require('node:crypto');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { isAutopilotMarkerComment, sanitizeForSurface, AUTOPILOT_LABEL } = require('./phases');

/** 相談を後続へ回すフェーズ。設計・実装の段の相談は、合意の前なので今までどおり */
const DEFER_PHASES = new Set(['review', 'address-review']);
/** 後続へ回さずに止まる理由。`story` = 合意したストーリーが成り立たない */
const STOP_HITL_KINDS = new Set(['story', 'environment', 'assist', 'must-exhausted']);
/** 相談で止まったレビューを、後続へ回してやり直す上限（worker が同じ相談をくり返して終わらないのを防ぐ） */
const MAX_DEFER_RUNS = 3;

const MARKER = '<!-- autopilot-deferred';
const MARKER_RE = /^<!-- autopilot-deferred stopped=([01]) items=([A-Za-z0-9:,_-]*) -->/;

const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const isQuestionRef = (ref) => /^Q\d+$/i.test(String(ref || '').trim());

/**
 * 相談（signal=hitl）を後続へ回すか。人間の指摘への直し（autoFix でない address-review）の相談は、人間への返事なので回さない。
 * @param {object} result
 * @param {{epicFlow?: boolean, autoFix?: boolean}} ctx
 * @returns {boolean}
 */
function isDeferrableHitl(result, ctx) {
    return Boolean(result && ctx.epicFlow && result.signal === 'hitl' && DEFER_PHASES.has(result.phase)
        && (result.phase === 'review' || ctx.autoFix) && !STOP_HITL_KINDS.has(result.hitlKind));
}

/** 決定の 1 件を後続の Issue にするか。根拠の無い「合意のとおり」も出す（黙って見送らせない） */
function isDeferredDecision(d) {
    if (!d || !oneLine(d.title)) return false;
    if (d.kind === 'follow-up' || d.kind === 'question' || d.kind === 'diverge') return true;
    if (d.kind === 'as-agreed') return !oneLine(d.basis);
    return d.kind === 'not-adopted' && isQuestionRef(d.ref);
}

/** 同じものを二度 Issue にしないための鍵。Q<n> は PR の中で通し番号なので、あればそれを使う */
function deferralKey(ref, title) {
    return isQuestionRef(ref) ? String(ref).trim().toUpperCase() : crypto.createHash('sha256').update(oneLine(title)).digest('hex').slice(0, 10);
}

/**
 * 結果から、後続の Issue にするものを取り出す。
 * @param {object} result
 * @param {{plan?: string|null}} outcome
 * @returns {Array<{key:string, ref:(string|null), title:string, recommendation:string, options:string[]}>}
 */
function deferralsFromResult(result, outcome) {
    if (!result || !DEFER_PHASES.has(result.phase)) return [];
    const out = [];
    const push = (ref, title, recommendation, options) => {
        const key = deferralKey(ref, title);
        if (!out.some((x) => x.key === key)) out.push({ key, ref: ref || null, title: oneLine(title), recommendation: oneLine(recommendation), options });
    };
    for (const d of Array.isArray(result.decisions) ? result.decisions : []) {
        if (isDeferredDecision(d)) push(d.ref, d.title, d.recommendation, (Array.isArray(d.alternatives) ? d.alternatives : []).map(oneLine));
    }
    if (outcome && outcome.plan === 'defer') {
        const qs = Array.isArray(result.questions) ? result.questions : [];
        for (const q of qs) {
            const label = (o) => `${oneLine(o.label)}${o.desc ? `（${oneLine(o.desc)}）` : ''}`;
            const rec = (q.options || []).find((o) => o.key === q.recommended);
            push(null, q.text, rec ? label(rec) : '', (q.options || []).filter((o) => o !== rec).map(label));
        }
        if (!qs.length && !out.length) push(null, result.reason || result.summary, '', []);
    }
    return out;
}

/** 後続の Issue の題。範囲は元の Issue の題から取る */
function deferredIssueTitle(item, originTitle) {
    const m = String(originTitle || '').match(/^[a-z]+\(([^)]*)\)/i);
    const text = sanitizeForSurface(item.title, 110);
    return `feat${m ? `(${m[1]})` : ''}: ${text}`;
}

/** 後続の Issue の本文 */
function renderDeferredIssueBody(item, { epic, issue, pr }) {
    const clean = (s) => sanitizeForSurface(s, 2000);
    return [
        `#${issue}${pr ? `（PR #${pr}）` : ''} のレビューで出たもの。受け入れ基準に行を足さないと直せないので、EPIC #${epic} には入れず、いまの動きのままにした。`,
        '',
        '## 出たこと', '', clean(item.title),
        ...(item.recommendation ? ['', '## AI の案', '', clean(item.recommendation)] : []),
        ...(item.options.length ? ['', '## ほかの案', '', ...item.options.map((o) => `- ${clean(o)}`)] : []),
        '', '## 進め方', '',
        '1 件ずつ人間に確かめない。後続の EPIC を始めるときに、ストーリーと受け入れ基準をまとめて合意してから着手する。',
    ].join('\n');
}

/**
 * PR に残す記録のコメント。1 行目の目印から、出した Issue と、相談で止まった回数を読み戻す（{@link deferredState}）。
 * @param {Array<{key:string, title:string, issue:(number|null)}>} items
 * @param {{stopped?: boolean}} opts
 * @returns {string}
 */
function renderDeferredComment(items, { stopped = false } = {}) {
    return [
        `${MARKER} stopped=${stopped ? 1 : 0} items=${items.map((i) => `${i.key}:${i.issue || 0}`).join(',')} -->`,
        '<details>',
        `<summary>記録: 後続の EPIC へ出したもの ${items.length} 件（人間の判断は要りません）</summary>`,
        '',
        'この PR では、いまの動きのまま進めます。',
        '',
        ...items.map((i) => `- ${sanitizeForSurface(oneLine(i.title), 300)}${i.issue ? ` → #${i.issue}` : '（Issue を作れませんでした。記録だけ残します）'}`),
        '',
        '</details>',
    ].join('\n');
}

/**
 * PR のコメントから、これまでに後続へ出したものを読む。autopilot の Bot のコメントだけを信じる。
 * @param {object[]} comments
 * @returns {{runs:number, byKey:Map<string, number>}}
 */
function deferredState(comments) {
    const state = { runs: 0, byKey: new Map() };
    for (const c of comments || []) {
        const m = isAutopilotMarkerComment(c) && String(c.body || '').match(MARKER_RE);
        if (!m) continue;
        if (m[1] === '1') state.runs += 1;
        for (const pair of m[2].split(',').filter(Boolean)) {
            const [key, n] = pair.split(':');
            if (Number(n) > 0) state.byKey.set(key, Number(n));
        }
    }
    return state;
}

/** 後続の EPIC（無ければ作る）に Issue を足す。道具は子の topic・依存の行も書く */
async function addToFollowUpEpic(epic, issues, cfg) {
    const bin = path.join(__dirname, '..', 'bin', 'epic-followup');
    const { stdout } = await promisify(execFile)(process.execPath,
        [bin, 'add', String(epic), ...issues.map(String), '--repo', cfg.repo, '--next'], { maxBuffer: 8 * 1024 * 1024 });
    return JSON.parse(stdout.trim().split('\n').pop());
}

/**
 * 後続へ出すものを Issue にし、後続の EPIC に足し、PR に記録を残す。失敗しても run の反映は止めない。
 * @param {{issue:number, title?:string}} item
 * @param {object} result
 * @param {{plan?: string|null}} outcome epic-flow.js の resolveRunOutcome の結果
 * @param {{pr?: (number|null)}} info
 * @param {object} cfg
 * @param {Function} log
 * @param {object} deps project の関数と `enroll`（daemon の applyFollowUpEnroll）
 * @returns {Promise<object[]>} EPIC の記録に載せる決定（kind は follow-up）
 */
async function applyDeferrals(item, result, outcome, info, cfg, log, deps) {
    const found = deferralsFromResult(result, outcome);
    if (!found.length) return [];
    const pr = (info && info.pr) || null;
    const note = (what, e) => log(`#${item.issue}: 後続へ出す — ${what}: ${sanitizeForSurface(e.message || '')}`);
    let known = new Map();
    let epic = null;
    try {
        if (pr) known = deferredState(await deps.listIssueComments(cfg.repo, pr, deps.readToken)).byKey;
        epic = await deps.getParentIssueNumber(cfg.repo, item.issue, deps.readToken);
    } catch (e) { note('前の記録・親の EPIC を読めない', e); }
    const items = found.map((d) => ({ ...d, issue: known.get(d.key) || null }));
    const fresh = [];
    for (const d of epic ? items.filter((x) => !x.issue) : []) {
        try {
            d.issue = await deps.createIssue(cfg.repo, {
                title: deferredIssueTitle(d, item.title), body: renderDeferredIssueBody(d, { epic, issue: item.issue, pr }), labels: [AUTOPILOT_LABEL],
            }, deps.token);
            fresh.push(d.issue);
        } catch (e) { note('Issue を作れない', e); }
    }
    if (fresh.length) {
        const followUps = fresh.map((number) => ({ number, mode: 'deferred' }));
        try {
            const r = await deps.addToFollowUpEpic(epic, fresh, cfg);
            // 前からある後続の EPIC には触らない（人間が外した 🙋 を付け直さない）
            if (r && r.created) followUps.unshift({ number: r.followUpEpic, mode: 'epic' });
        } catch (e) { note('後続の EPIC に足せない', e); }
        try { await deps.enroll({ issue: item.issue, phase: result.phase, followUps }); } catch (e) { note('Project に入れられない', e); }
        log(`#${item.issue}: 後続の EPIC へ出した: ${fresh.map((n) => `#${n}`).join(', ')}`);
    }
    const stopped = Boolean(outcome && outcome.plan === 'defer');
    const recorded = stopped ? items : items.filter((d) => !known.has(d.key));
    if (pr && recorded.length) {
        try { await deps.postIssueComment(cfg.repo, pr, renderDeferredComment(recorded, { stopped }), deps.token); } catch (e) { note('PR に記録を書けない', e); }
    }
    return items.map((d) => ({
        kind: 'follow-up', issue: item.issue, pr, ref: d.ref, title: d.title, recommendation: d.recommendation || null, alternatives: d.options, followUp: d.issue,
    }));
}

module.exports = {
    MAX_DEFER_RUNS, isDeferrableHitl, isDeferredDecision, deferralsFromResult, deferredIssueTitle, renderDeferredIssueBody,
    renderDeferredComment, deferredState, addToFollowUpEpic, applyDeferrals,
};
