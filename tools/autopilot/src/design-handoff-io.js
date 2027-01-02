'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-handoff-io.js — 検証に合格した設計を GitHub に書いて autopilot に渡す I/O（#6136・EPIC #6012 の G8）。判断は design-handoff.js。
 *
 * 書く順は、どこで止まっても半分だけで始まらないように決めてある: 見本（手元）→ 段階 → なに待ち → 本文 → 🙋 → Status。
 * 分解が始まるのは「本文の合意の行・🙋 が無い・Status」がそろい、設計の記録が「渡した」になったときだけ（design-io.js の `isDesignHeld`）。
 * どの書きこみも、何度しても同じ結果になる。本文だけは、届いていたらもう一度書かない。
 */
const fs = require('fs');
const path = require('path');
const { HITL_LABEL, TRACKING_LABEL, EPIC_STAGE_FIELD, EPIC_WAIT_FIELD, parseAfterIssues } = require('./phases');
const { isEpicLike, hasAgreementLine } = require('./epic-design-gate');
const { agreedOf } = require('./design-verify');
const { readStory } = require('./design-verify-io');
const { PRIVATE_KINDS, newSections, bodyPlan, bodyKey, dayOf } = require('./design-handoff');
const { noteDesignWrite } = require('./design-order-io');
const project = require('./project');

/** EPIC の「段階」の値（.claude/rules/human-wait.md の表） */
const STAGE_BUILDING = '🛠 作っている';
const STAGE_QUEUED = '⏩ 設計ずみ・自動で始まる';

const itemsOf = (state) => (state.board && state.board.items) || [];

/** 進行中の EPIC（人間と合意して、まだ終わっていないもの）。設計の前のものは、決めがまだ無いので比べない。本文を読めていないもの（agreed が null）は、抜かさずに比べる */
function othersOf(state, epic) {
    return itemsOf(state).filter((it) => it && it.issue !== epic && isEpicLike(it) && it.agreed !== false && !['Close', 'Done'].includes(it.status))
        .map((it) => ({ issue: it.issue, title: it.title || '' }));
}

/**
 * 渡す前の確かめに要るものを読む。
 * @returns {Promise<{over:string}|{story:string, others:object[], base:string, material:object}>} over は、もう渡せないわけ
 */
async function readForCheck(ctx, rec) {
    const { cfg, state, deps = {} } = ctx;
    // 一覧が無いまま比べると、「ほかの EPIC は無かった」と書いてしまう（D44）
    if (!state.board) throw new Error('一覧をまだ読めていない');
    const meta = await (deps.getIssueMeta || project.getIssueMeta)(cfg.repo, rec.epic, await (deps.readToken || project.readToken)());
    if (String(meta.state).toUpperCase() === 'CLOSED') return { over: 'GitHub で閉じた', closed: true };
    if (hasAgreementLine(meta.body) && !rec.handoff.sent) return { over: '会話の設計で、合意の行が書かれた' };
    const story = readStory(deps.env, rec.epic);
    const others = othersOf(state, rec.epic);
    return { story, others, base: bodyKey(meta.body), material: { kinds: PRIVATE_KINDS, others, text: newSections(rec, story, {}), reply: rec.handoff.reply } };
}

/** 合意した見本を、最初の画面の子が比べられる所に置く */
function keepSamples(repoRoot, rec) {
    const { samples } = agreedOf(rec.answers);
    if (!repoRoot || !samples.length) return;
    const dir = path.join(repoRoot, 'notes', `epic-${rec.epic}`, 'samples');
    fs.mkdirSync(dir, { recursive: true });
    for (const s of samples) fs.writeFileSync(path.join(dir, `${s.id}.html`), s.html);
}

/** 板のキャッシュを、次の読み直しまで古いままにしない */
function patchBoard(state, epic, status) {
    for (const it of itemsOf(state)) {
        if (!it) continue;
        if (it.issue === epic) Object.assign(it, { status, agreed: true, hitl: false, hitlLabel: false, labels: (it.labels || []).filter((l) => l !== HITL_LABEL) });
        if (it.designBlock === epic) it.designBlock = null;
    }
}

/**
 * GitHub に書く。
 * @param {object} ctx
 * @param {object} rec
 * @param {{mine:function():boolean, sending:function():boolean}} o mine はまだこの設計か・sending は本文を書く直前に呼ぶ（false なら書かない）
 * @returns {Promise<{done?:boolean, moved?:boolean, bad?:string, over?:string, closed?:boolean}|null>} 失敗は throw（呼ぶ側が間をあけて書き直す）。null は、途中で閉じた
 */
async function writeHandoff(ctx, rec, { mine, sending }) {
    const { cfg, state, log, deps = {} } = ctx;
    const { epic } = rec;
    const d = (name) => deps[name] || project[name];
    const read = async () => d('getIssueMeta')(cfg.repo, epic, await d('readToken')());
    const sections = newSections(rec, readStory(deps.env, epic), rec.handoff);
    const agreedAt = rec.answers.filter((a) => a.next === 'agree').pop();
    const planOf = (meta) => (String(meta.state).toUpperCase() === 'CLOSED' ? { act: 'closed' }
        : bodyPlan({ body: meta.body, sections, handoff: rec.handoff, day: dayOf(agreedAt ? agreedAt.at : cfg.now()), now: cfg.now() }));
    const stop = { moved: { moved: true }, agreed: { over: '会話の設計で、合意の行が書かれた' }, closed: { over: 'GitHub で閉じた', closed: true } };

    let meta = await read();
    let plan = planOf(meta);
    if (plan.act === 'bad') return { bad: plan.why };
    if (stop[plan.act]) return stop[plan.act];
    const item = itemsOf(state).find((it) => it && it.issue === epic);
    if (!item || !item.itemId) throw new Error('一覧に、この EPIC の Project の項目が無い');
    const open = [];
    for (const n of parseAfterIssues(meta.body)) {
        const m = await d('getIssueMeta')(cfg.repo, n, await d('readToken')());
        if (String(m.state).toUpperCase() !== 'CLOSED') open.push(n);
    }
    if (!mine()) return null;
    keepSamples(cfg.repoRoot, rec);

    const set = async (field, value) => d('setField')({ projectId: cfg.projectId, fields: cfg.fields }, item.itemId, field, value, await d('botToken')());
    // 段階となに待ちは、人間に見せるためのもの。列や選択肢が無い Project では飛ばす
    const stage = open.length ? STAGE_QUEUED : STAGE_BUILDING;
    const fields = cfg.fields || {};
    if (fields[EPIC_STAGE_FIELD] && (fields[EPIC_STAGE_FIELD].options || {})[stage]) {
        await set(EPIC_STAGE_FIELD, stage);
        noteDesignWrite(state, epic, { stage }); // 設計の順番からすぐ外す（#6356・D30）
    } else log(`design: Project の「${EPIC_STAGE_FIELD}」に「${stage}」が無いので、書かない`);
    if (!mine()) return null;
    if (fields[EPIC_WAIT_FIELD]) await set(EPIC_WAIT_FIELD, open.length ? `${open.map((n) => `#${n}`).join('・')} が終わるのを待つ` : null);
    if (!mine()) return null;

    // 書く直前に、もう一度読む。読んでから書くまでの人間の直しを、重ねて消さない
    meta = await read();
    plan = planOf(meta);
    if (!mine()) return null;
    if (plan.act === 'bad') return { bad: plan.why };
    if (stop[plan.act]) return stop[plan.act];
    if (plan.act === 'write') {
        const token = await d('botToken')();
        // 戻した・やめた・閉じたあとなら、書かない（D1・D28）
        if (!sending()) return null;
        await d('updateIssueBody')(cfg.repo, epic, plan.text, token);
    }
    noteDesignWrite(state, epic, { agreed: true }); // 届いていた（landed）ときも、組はまだ知らない
    if (!mine()) return null;
    if (meta.labels.includes(HITL_LABEL)) await d('editLabels')(cfg.repo, epic, 'issue', { remove: [HITL_LABEL] }, await d('botToken')());
    if (!mine()) return null;
    // 分解ずみの EPIC は、Sprint Backlog に置いても何も始まらない
    const status = meta.labels.includes(TRACKING_LABEL) ? 'In Progress' : 'Sprint Backlog';
    await set('Status', status);
    patchBoard(state, epic, status);
    return { done: true };
}

module.exports = { readForCheck, writeHandoff };
