'use strict';
// SPDX-License-Identifier: MIT
/**
 * epic-return-write.js — 「設計に戻す」「続きから動かす」を GitHub に書く順番（#6276・EPIC #6098）。
 *
 * 止めるのは epic-return-io.js がもう済ませている。ここは何度流しても同じ結果になり、失敗したら次の巡回で続きから進む。
 * 合意の行を先に効かなくする。あとの列だけが書けても、合意したままの EPIC として動きださないように。
 */
const R = require('./epic-return');
const io = require('./epic-return-io');
const { designBlocks } = require('./epic-design-gate');
const { appendBlock } = require('./talk-similar');
const { HITL_LABEL, EPIC_STAGE_FIELD, EPIC_STAGE_DESIGN } = require('./phases');

/** 本文の目印。同じ目印があれば、もう足さない。書くのは daemon だけ */
const mark = (rec, state) => `<!-- autopilot-epic-return id=${rec.talk} state=${state} -->`;
/** 本文に足す文。押す前に、画面でも同じものを見せる */
const returnBlock = (rec) => `## 設計に戻した記録\n\n${mark(rec, 'returned')}\n人間がモニターで、この EPIC を設計に戻しました。もう一度合意するまで、作業は始まりません。できている所は残しています。\n`;
const undoBlock = (rec) => `${mark(rec, 'undone')}\n人間がモニターで、設計に戻すのを取り消しました。合意した内容は、戻す前のままです。\n`;

const itemsOf = (state) => (state.board && state.board.items) || [];

/** 板を読み直すまでのあいだも、どの画面にも同じ様子を見せる */
function patchBoard(state, epic, patch) {
    for (const list of new Set([itemsOf(state), (state.itemsCache && state.itemsCache.items) || []])) {
        const it = list.find((x) => x && x.issue === epic);
        if (it) Object.assign(it, patch);
    }
    const blocks = designBlocks(itemsOf(state));
    for (const it of itemsOf(state)) it.designBlock = blocks[it.issue] || null;
}

function toolsOf(ctx) {
    const project = require('./project');
    const names = ['readToken', 'botToken', 'getIssueMeta', 'getIssueAuthorship', 'resolvePermissions', 'updateIssueBody', 'getBodyRevisions', 'setField', 'editLabels', 'moveItemAfter'];
    const tools = { ...Object.fromEntries(names.map((n) => [n, project[n]])), wait: (ms) => new Promise((r) => { setTimeout(r, ms); }), ...ctx.deps };
    const { cfg } = ctx;
    return { ...tools, set: async (item, field, value) => tools.setField({ projectId: cfg.projectId, fields: cfg.fields }, item.itemId, field, value, await tools.botToken()) };
}

function itemOf(state, epic) {
    const item = [state.itemsCache, state.board].flatMap((c) => (c && c.items) || []).find((x) => x && x.issue === epic && x.itemId);
    if (!item) throw new Error('no project item');
    return item;
}

/** 本文を書きかえる。もう書いてあれば何もしない */
async function writeBody(ctx, tools, epic, marker, compose) {
    const add = require('./talk-add');
    const c = { cfg: ctx.cfg, state: ctx.state, io: tools };
    const read = async () => (await tools.getIssueMeta(ctx.cfg.repo, epic, await tools.readToken())).body;
    if ((await read()).includes(marker)) return;
    await add.assertTrusted(epic, c);
    await add.writeBlock(epic, '', marker, c, await read(), compose);
}

/**
 * 戻したことを GitHub に書く。1 歩ごとに記録へ残す。
 * @param {object} ctx { state, cfg, log, env, deps }
 * @param {number} epic
 */
async function writeReturn(ctx, epic) {
    const { state } = ctx;
    const rec = () => state.returns[epic];
    if (!rec() || rec().state !== 'stopped') return;
    const tools = toolsOf(ctx);
    const wrote = (k) => io.saveReturn(ctx, { ...rec(), wrote: { ...rec().wrote, [k]: true } });
    if (!rec().wrote.body) {
        // 何行を効かなくしたかは、書く前に残す。書けたのに返事が届かなくても、取り消すときに戻せる
        await writeBody(ctx, tools, epic, mark(rec(), 'returned'), (base) => {
            const off = R.agreementOff(base);
            io.saveReturn(ctx, { ...rec(), lines: off.lines });
            return appendBlock(off.body, returnBlock(rec()));
        });
        io.saveReturn(ctx, { ...rec(), bodyAt: ctx.cfg.now() });
        wrote('body');
        patchBoard(state, epic, { agreed: false });
    }
    const item = itemOf(state, epic);
    if (!rec().wrote.fields) {
        // 段階は人間に見せるためのもの。列か選択肢の無い Project では飛ばす
        const stage = (ctx.cfg.fields || {})[EPIC_STAGE_FIELD];
        if (stage && (stage.options || {})[EPIC_STAGE_DESIGN]) await tools.set(item, EPIC_STAGE_FIELD, EPIC_STAGE_DESIGN);
        await tools.set(item, 'Status', R.RETURNED_STATUS);
        await tools.editLabels(ctx.cfg.repo, epic, 'issue', { add: [HITL_LABEL] }, await tools.botToken());
        wrote('fields');
        patchBoard(state, epic, { status: R.RETURNED_STATUS, hitl: true });
    }
    if (!rec().wrote.last) {
        const order = ((state.designOrder && state.designOrder.numbers) || []).filter((n) => n !== epic);
        const all = (state.itemsCache && state.itemsCache.items) || itemsOf(state);
        const after = order.map((n) => all.find((x) => x && x.issue === n && x.itemId)).filter(Boolean).pop();
        if (after) await tools.moveItemAfter(ctx.cfg.projectId, item.itemId, after.itemId, await tools.botToken());
        wrote('last');
    }
}

/** 取り消す。全部書けてから止めを外す（合意が戻る前に動きだすと、設計待ちとして止まり直す） */
async function undoReturn(ctx, epic) {
    const { state, cfg } = ctx;
    const rec = state.returns[epic];
    if (!rec || rec.state === 'broken') return;
    const tools = toolsOf(ctx);
    // 途中で止まっても、次の巡回が「戻す」の続きを書かないように、先に残す
    io.saveReturn(ctx, { ...rec, state: 'undoing' });
    if (rec.wrote.body || rec.lines) {
        const has = (await tools.getIssueMeta(cfg.repo, epic, await tools.readToken())).body.includes(mark(rec, 'returned'));
        if (has) await writeBody(ctx, tools, epic, mark(rec, 'undone'), (base) => appendBlock(R.agreementOn(base, rec.lines), undoBlock(rec)));
    }
    if (rec.wrote.body) {
        const item = itemOf(state, epic);
        for (const { field, value } of R.undoIntents(rec, item)) await tools.set(item, field, value);
        if (!rec.was.hitl) await tools.editLabels(cfg.repo, epic, 'issue', { remove: [HITL_LABEL] }, await tools.botToken());
    }
    patchBoard(state, epic, { agreed: true, ...(R.undoIntents(rec, itemOf(state, epic)).length ? { status: rec.was.status } : {}), hitl: rec.was.hitl });
    io.dropReturn(ctx, epic);
}

/** 巡回ごとに 1 回。GitHub に書けなかった分を、続きから書く。書き終えていれば GitHub に触らない */
async function applyReturns(ctx) {
    for (const rec of Object.values(ctx.state.returns || {})) {
        if (rec.state === 'broken' || (rec.state === 'stopped' && rec.wrote.last)) continue;
        try { await (rec.state === 'undoing' ? undoReturn : writeReturn)(ctx, rec.epic); } catch (e) {
            ctx.log(`#${rec.epic}: 設計に戻したことを書けない（次の巡回でやり直す）: ${e.human || e.code || e.name}`);
        }
    }
}

module.exports = { applyReturns, returnBlock, undoBlock, writeReturn, undoReturn };
