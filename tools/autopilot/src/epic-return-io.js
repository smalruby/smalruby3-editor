'use strict';
// SPDX-License-Identifier: MIT
/**
 * epic-return-io.js — 「設計に戻す」で止めた EPIC の記録と、worker の止め方（#6276・EPIC #6098）。判断は epic-return.js。
 *
 * 記録は状態の置き場の `returns/<EPIC>.json`。EPIC ごとに分けるので、1 つが壊れても、どの EPIC を止めていたかは分かる。
 */
const fs = require('fs');
const path = require('path');
const { stateDir } = require('./current-status-job');
const R = require('./epic-return');
const { ENDS, endTalk, talkLimits, pressed } = require('./talk');
const { sizeOnBoard } = require('./small-epic');

const dirOf = (env) => path.join(stateDir(env), 'returns');
const fileOf = (env, epic) => path.join(dirOf(env), `${epic}.json`);

/** 起動のときに読む。壊れた記録は捨てずに、止めたままにする（捨てると、止めた EPIC が黙って動きだす） */
function loadReturns({ env, log = () => {} } = {}) {
    let names = [];
    try { names = fs.readdirSync(dirOf(env)); } catch (e) { if (e.code !== 'ENOENT') log(`returns: cannot read: ${e.code}`); }
    return Object.fromEntries(names.filter((n) => /^[1-9]\d*\.json$/.test(n)).map((n) => {
        const epic = Number.parseInt(n, 10);
        try {
            const rec = JSON.parse(fs.readFileSync(fileOf(env, epic), 'utf8'));
            if (rec && rec.epic === epic && rec.was && rec.wrote) return [epic, rec];
        } catch { /* 下で、壊れたものとして扱う */ }
        log(`returns: #${epic} is broken (kept stopped)`);
        return [epic, { epic, state: 'broken' }];
    }));
}

/** 小さなタスクを EPIC にして止めたものか（#6277） */
const isFromSmall = (state, epic) => ((state.returns || {})[epic] || {}).from === 'small';

/** 止めているわけの言葉。止まっていなければ空 */
function returnedWords(state, issue) {
    const epic = R.returnedEpic(state.returns, (state.board && state.board.items) || [], issue, (n) => state.parents && state.parents.get(n));
    return !epic ? '' : isFromSmall(state, epic) ? 'EPIC にした' : '設計に戻した';
}

/** 止まっていることを、板の項目に載せる（`returned` は止めている EPIC の番号）。作業机・EPIC の流れが、どれも同じ 1 つの値で出す */
function markReturned(state) {
    const items = (state.board && state.board.items) || [];
    for (const it of items) {
        it.returned = R.returnedEpic(state.returns, items, it.issue, (n) => state.parents && state.parents.get(n));
        // 小さなタスクを EPIC にしたもの（#6277）。画面の言葉だけが変わる
        it.returnedSmall = Boolean(it.returned) && isFromSmall(state, it.returned);
    }
}

/** 書いてから覚える。書けなければ投げ、前のものが残る */
function saveReturn({ state, env }, rec) {
    fs.mkdirSync(dirOf(env), { recursive: true });
    const file = fileOf(env, rec.epic);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(rec, null, 1));
    fs.renameSync(`${file}.tmp`, file);
    state.returns = { ...state.returns, [rec.epic]: rec };
    markReturned(state);
    return rec;
}

/** 止めを外す */
function dropReturn({ state, env }, epic) {
    fs.rmSync(fileOf(env, epic), { force: true });
    const { [epic]: _, ...rest } = state.returns || {};
    state.returns = rest;
    markReturned(state);
}

/** この Issue が「設計に戻した EPIC」か、その下にあるか。どの入口の着手・自動マージも、ここで止める */
const isReturned = (state, issue) => Boolean(state.returns && Object.keys(state.returns).length)
    && R.returnedEpic(state.returns, (state.board && state.board.items) || [], issue, (n) => state.parents && state.parents.get(n)) !== null;

/** 巡回で動かしてよいもの。一覧には子の親が載っていないので、起動してすぐ板を読むまでは、止めた EPIC の子かが分からない。そのあいだは何も動かさない */
const activeItems = (state, list) => (!state.board && Object.keys(state.returns || {}).length ? [] : list.filter((it) => !isReturned(state, it.issue)));

const addTo = (state, key, issue) => { if (!(state[key] instanceof Set)) state[key] = new Set(); state[key].add(issue); };

/** 段階は、板に載せていないので、一覧から取る */
const stageOf = (state, epic) => { const it = ((state.itemsCache && state.itemsCache.items) || []).find((x) => x && x.issue === epic); return it && it.epicStage ? { epicStage: it.epicStage } : {}; };

/**
 * 記録を残し、動いている worker を止める。GitHub には触らないので、書けないあいだも効く（D61）。
 * @param {object} ctx { state, cfg, log, env, killSession }
 * @param {object} [extra] 小さなタスクを EPIC にするときに、記録に足すもの
 * @returns {object} 記録
 */
function stopEpic(ctx, t, item, extra) {
    const { state, cfg, log, killSession } = ctx;
    const rec = saveReturn(ctx, R.startReturn(t, { ...stageOf(state, item.issue), ...item }, cfg.now(), extra));
    for (const [issue, r] of state.running || []) {
        if (!isReturned(state, issue)) continue;
        // 解消の worker は、印を読む所が違う（daemon の POST /stop と同じ）
        addTo(state, r.phase === 'resolve-conflict' ? 'conflictStops' : 'stopRequests', issue);
        addTo(state, 'returnStops', issue);
        killSession(r.session);
        log(`#${issue}: #${item.issue} を${extra ? ' EPIC にした' : '設計に戻した'}ので止めた`);
    }
    return rec;
}

/** 止めた worker が終わった。「設計に戻す」で止めたものなら true を返し、印を片づける（人間の番にせず、様子を残す） */
function takeReturnStop(state, issue) {
    if (!(state.returnStops instanceof Set) || !state.returnStops.delete(issue)) return false;
    if (state.stopRequests instanceof Set) state.stopRequests.delete(issue);
    return true;
}

/** worker を起こすときに、前の印を捨てる。止める直前に終わっていた回の印が残ると、あとで人間が止めたときに、人間の番にならない */
const forgetReturnStop = (state, issue) => { if (state.returnStops instanceof Set) state.returnStops.delete(issue); };

/** 戻したときの話を終わりにする。合意しなおした（returned）・取り消した（undone）・EPIC が閉じた（closed） */
const endReturned = (ctx, epic, kind) => eachReturned(ctx, epic, (t) => ({ ...endTalk(t, 'done', ctx.cfg.now()), result: { kind } }));

/**
 * 合意しなおしたあとの頼み。子がもうある EPIC は分け直されないので、足りない所は、いつもの直しの子（talk-fix.js）で作る。
 * 子がまだ無ければ、分けるときに新しい合意を読むので、終わりにする。まとめを待っているうちなら、ふつうの頼みに戻す。
 */
function resumeReturned(ctx, item) {
    if (!(item.subIssues && item.subIssues.total > 0)) return endReturned(ctx, item.issue, 'returned');
    return eachReturned(ctx, item.issue, ({ way: _, ...t }) => {
        if (!t.reply) return { ...t, ...pressed(t) };
        const next = { ...t, ...pressed(t), picked: null, redone: true, reply: { ...t.reply, kind: 'request', fits: true } };
        return { ...next, fix: require('./talk-fix').newFix(next, ctx.cfg.now(), talkLimits(ctx.cfg.settings)) };
    });
}

function eachReturned({ state, log }, epic, change) {
    for (const t of state.talkStore ? state.talkStore.list() : []) {
        if (t.issue !== epic || t.way !== 'design' || ENDS.includes(t.state)) continue;
        const next = change(t);
        try { state.talkStore.put(next); } catch (e) { log(`talk ${t.id}: not saved: ${e.code || e.name}`); state.talkStore.remember(next); }
    }
}

/** 作業の所の話に覚えた大きさを、板に合わせる（#6362）。EPIC にして止めているあいだは、どちらになるか決まっていないので触らない。`rev` は変えない（開いている画面の操作を断らないため） */
function rememberSizes({ state, log }) {
    const items = (state.board && state.board.items) || [];
    for (const t of state.talkStore ? state.talkStore.list() : []) {
        if (t.purpose !== 'work' || (state.returns || {})[t.issue]) continue;
        const now = sizeOnBoard(items, t.issue);
        if (now === undefined || now === (t.size || null)) continue;
        const { size: _, ...rest } = t;
        const next = now ? { ...rest, size: now } : rest;
        try { state.talkStore.put(next); } catch (e) { log(`talk ${t.id}: not saved: ${e.code || e.name}`); state.talkStore.remember(next); }
    }
}

/** EPIC が閉じた。止めを外し、話を終わりにする */
function closeReturn(ctx, epic) {
    dropReturn(ctx, epic);
    endReturned(ctx, epic, 'closed');
    rememberSizes(ctx);
    ctx.log(`#${epic}: 閉じたので、止めた記録を片づけた`);
}

/** 板を読み直したとき。合意しなおした・閉じた EPIC の止めを外す。前からある子は、止めたときの段から続く。GitHub に書いている途中のものは、次に見る */
function settleReagreed(ctx, items, readAt) {
    const writing = ctx.state.returnWrites;
    for (const rec of Object.values(ctx.state.returns || {})) {
        if (writing && writing.has(rec.epic)) continue;
        const item = items.find((x) => x.issue === rec.epic);
        if (R.isOver(item)) closeReturn(ctx, rec.epic);
        else if (R.reagreed(rec, item, readAt)) {
            dropReturn(ctx, rec.epic);
            resumeReturned(ctx, item);
            ctx.log(`#${rec.epic}: 合意しなおしたので、止めを外した`);
        }
    }
    markReturned(ctx.state);
    rememberSizes(ctx);
}

module.exports = { rememberSizes, stageOf, isFromSmall, returnedWords, activeItems, markReturned, closeReturn, endReturned, settleReagreed, loadReturns, saveReturn, dropReturn, isReturned, stopEpic, takeReturnStop, forgetReturnStop };
