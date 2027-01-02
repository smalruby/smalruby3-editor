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

/** いちばん新しく読んだ項目 */
const itemsNow = (state, epic) => [state.itemsCache, state.board].flatMap((c) => (c && c.items) || []).find((x) => x && x.issue === epic);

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
 * EPIC ごとに、1 つずつ順に書く。押した直後の書きこみ・巡回・取り消しが重なると、本文や列を 2 つが書きかえてしまう。
 * 番が来たときに記録を読み直すので、先の人が済ませていれば何もしない。
 */
function inTurn(state, epic, run) {
    const writes = state.returnWrites || (state.returnWrites = new Map());
    const mine = (writes.get(epic) || Promise.resolve()).catch(() => {}).then(run);
    writes.set(epic, mine);
    return mine.finally(() => { if (writes.get(epic) === mine) writes.delete(epic); });
}

/** 列と、どの画面も読む板を、いっしょに変える */
async function setColumn(ctx, tools, item, field, key, value) {
    await tools.set(item, field, value);
    patchBoard(ctx.state, item.issue, { [key]: value });
}
async function setHitl(ctx, tools, epic, on) {
    await tools.editLabels(ctx.cfg.repo, epic, 'issue', { [on ? 'add' : 'remove']: [HITL_LABEL] }, await tools.botToken());
    const old = (itemOf(ctx.state, epic).labels || []).filter((l) => l !== HITL_LABEL);
    patchBoard(ctx.state, epic, { hitl: on, hitlLabel: on, labels: on ? [...old, HITL_LABEL] : old });
}

/**
 * 戻したことを GitHub に書く。1 歩ごとに記録へ残す。
 * @param {object} ctx { state, cfg, log, env, deps }
 * @param {number} epic
 */
const writeReturn = (ctx, epic) => inTurn(ctx.state, epic, async () => {
    const { state, cfg } = ctx;
    const rec = () => state.returns[epic];
    if (!rec() || rec().state !== 'stopped') return;
    const tools = toolsOf(ctx);
    const wrote = (k) => io.saveReturn(ctx, { ...rec(), wrote: { ...rec().wrote, [k]: true } });
    // 閉じた EPIC の列を、設計待ちに書きかえない
    if (!rec().wrote.last && String((await tools.getIssueMeta(cfg.repo, epic, await tools.readToken())).state).toUpperCase() === 'CLOSED') { io.closeReturn(ctx, epic); return; }
    if (!rec().wrote.body) {
        // 何行を効かなくしたかは、書く前に残す。書けたのに返事が届かなくても、取り消すときに戻せる
        await writeBody(ctx, tools, epic, mark(rec(), 'returned'), (base) => {
            const off = R.agreementOff(base);
            io.saveReturn(ctx, { ...rec(), lines: off.lines });
            return appendBlock(off.body, returnBlock(rec()));
        });
        io.saveReturn(ctx, { ...rec(), bodyAt: cfg.now() });
        wrote('body');
        patchBoard(state, epic, { agreed: false });
    }
    const item = itemOf(state, epic);
    if (!rec().wrote.fields) {
        // 段階は人間に見せるためのもの。列か選択肢の無い Project では飛ばす
        const stage = (cfg.fields || {})[EPIC_STAGE_FIELD];
        if (stage && (stage.options || {})[EPIC_STAGE_DESIGN]) await setColumn(ctx, tools, item, EPIC_STAGE_FIELD, 'epicStage', EPIC_STAGE_DESIGN);
        await setColumn(ctx, tools, item, 'Status', 'status', R.RETURNED_STATUS);
        // 確認の途中だったものを、確認の番から下ろす
        const { was, ai } = rec();
        if (was.aiStatus && was.aiStatus !== ai) await setColumn(ctx, tools, item, 'AI Status', 'aiStatus', ai || null);
        await setHitl(ctx, tools, epic, true);
        wrote('fields');
    }
    if (!rec().wrote.last) {
        const order = ((state.designOrder && state.designOrder.numbers) || []).filter((n) => n !== epic);
        const all = (state.itemsCache && state.itemsCache.items) || itemsOf(state);
        const after = order.map((n) => all.find((x) => x && x.issue === n && x.itemId)).filter(Boolean).pop();
        if (after) await tools.moveItemAfter(cfg.projectId, item.itemId, after.itemId, await tools.botToken());
        if (after) state.designOrder = { ...state.designOrder, numbers: [...order, epic] };
        wrote('last');
    }
});

/** 取り消す。全部書けてから止めを外す（合意が戻る前に動きだすと、設計待ちとして止まり直す）。もとの頼みもここで終える（D92）。巡回が続きを済ませたときも、頼みが残らないように */
const undoReturn = (ctx, epic) => inTurn(ctx.state, epic, async () => {
    const { state, cfg } = ctx;
    const rec = state.returns[epic];
    if (!rec) return;
    // 壊れた記録には、戻す値が無い。合意の行が残っていることは、呼ぶ側（talk-way.js）が確かめる
    if (rec.state === 'broken') { undone(ctx, epic); return; }
    const tools = toolsOf(ctx);
    // 途中で止まっても、次の巡回が「戻す」の続きを書かないように、先に残す
    io.saveReturn(ctx, { ...rec, state: 'undoing' });
    if (rec.wrote.body || rec.lines) {
        const has = (await tools.getIssueMeta(cfg.repo, epic, await tools.readToken())).body.includes(mark(rec, 'returned'));
        if (has) await writeBody(ctx, tools, epic, mark(rec, 'undone'), (base) => appendBlock(R.agreementOn(base, rec.lines), undoBlock(rec)));
    }
    if (rec.wrote.body) {
        const item = itemOf(state, epic);
        for (const { field, key, value } of R.undoIntents(rec, item)) await setColumn(ctx, tools, item, field, key, value);
        if (!rec.was.hitl) await setHitl(ctx, tools, epic, false);
    }
    patchBoard(state, epic, { agreed: true });
    undone(ctx, epic);
});
function undone(ctx, epic) {
    io.dropReturn(ctx, epic);
    io.endReturned(ctx, epic, 'undone');
}

/** 巡回ごとに 1 回。GitHub に書けなかった分を、続きから書く。書き終えていれば GitHub に触らない */
async function applyReturns(ctx) {
    for (const rec of Object.values(ctx.state.returns || {})) {
        if (R.isOver(itemsNow(ctx.state, rec.epic)) && !(ctx.state.returnWrites || new Map()).has(rec.epic)) { io.closeReturn(ctx, rec.epic); continue; }
        if (rec.state === 'broken' || (rec.state === 'stopped' && rec.wrote.last)) continue;
        try { await (rec.state === 'undoing' ? undoReturn : writeReturn)(ctx, rec.epic); } catch (e) {
            ctx.log(`#${rec.epic}: 設計に戻したことを書けない（次の巡回でやり直す）: ${e.human || e.code || e.name}`);
        }
    }
}

/** 記録が壊れたときの、人間の出口。合意の行が戻れば「続きから動かす」を押せる */
const BROKEN_HOW = 'GitHub で EPIC の本文の「前の合意:」を「合意:」に直し、一覧が新しくなってから［続きから動かす］を押してください。';

module.exports = { BROKEN_HOW, applyReturns, returnBlock, undoBlock, writeReturn, undoReturn };
