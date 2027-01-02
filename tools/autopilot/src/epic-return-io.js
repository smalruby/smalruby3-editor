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
const { ENDS, endTalk } = require('./talk');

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

/** 書いてから覚える。書けなければ投げ、前のものが残る */
function saveReturn({ state, env }, rec) {
    fs.mkdirSync(dirOf(env), { recursive: true });
    const file = fileOf(env, rec.epic);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(rec, null, 1));
    fs.renameSync(`${file}.tmp`, file);
    state.returns = { ...state.returns, [rec.epic]: rec };
    return rec;
}

/** 止めを外す */
function dropReturn({ state, env }, epic) {
    fs.rmSync(fileOf(env, epic), { force: true });
    const { [epic]: _, ...rest } = state.returns || {};
    state.returns = rest;
}

/** この Issue が「設計に戻した EPIC」か、その下にあるか。どの入口の着手・自動マージも、ここで止める */
const isReturned = (state, issue) => Boolean(state.returns && Object.keys(state.returns).length)
    && R.returnedEpic(state.returns, (state.board && state.board.items) || [], issue, (n) => state.parents && state.parents.get(n)) !== null;

const addTo = (state, key, issue) => { if (!(state[key] instanceof Set)) state[key] = new Set(); state[key].add(issue); };

/**
 * 記録を残し、動いている worker を止める。GitHub には触らないので、書けないあいだも効く（D61）。
 * @param {object} ctx { state, cfg, log, env, killSession }
 * @returns {object} 記録
 */
function stopEpic(ctx, t, item) {
    const { state, cfg, log, killSession } = ctx;
    const rec = saveReturn(ctx, R.startReturn(t, item, cfg.now()));
    for (const [issue, r] of state.running || []) {
        if (!isReturned(state, issue)) continue;
        // 解消の worker は、印を読む所が違う（daemon の POST /stop と同じ）
        if (r.phase === 'resolve-conflict') addTo(state, 'conflictStops', issue);
        else { addTo(state, 'stopRequests', issue); addTo(state, 'returnStops', issue); }
        killSession(r.session);
        log(`#${issue}: #${item.issue} を設計に戻したので止めた`);
    }
    return rec;
}

/** 止めた worker が終わった。「設計に戻す」で止めたものなら true を返し、印を片づける（人間の番にせず、様子を残す） */
function takeReturnStop(state, issue) {
    if (!(state.returnStops instanceof Set) || !state.returnStops.delete(issue)) return false;
    if (state.stopRequests instanceof Set) state.stopRequests.delete(issue);
    return true;
}

/** 戻したときの話を終わりにする。合意しなおした（returned）か、取り消した（undone）か */
function endReturned({ state, cfg, log }, epic, kind) {
    for (const t of state.talkStore ? state.talkStore.list() : []) {
        if (t.issue !== epic || t.way !== 'design' || ENDS.includes(t.state)) continue;
        const next = { ...endTalk(t, 'done', cfg.now()), result: { kind } };
        try { state.talkStore.put(next); } catch (e) { log(`talk ${t.id}: not saved: ${e.code || e.name}`); state.talkStore.remember(next); }
    }
}

/** 板を読み直したとき。合意しなおした EPIC の止めを外す。前からある子は、止めたときの段から続く */
function settleReagreed(ctx, items, readAt) {
    for (const rec of Object.values(ctx.state.returns || {})) {
        if (!R.reagreed(rec, items.find((x) => x.issue === rec.epic), readAt)) continue;
        dropReturn(ctx, rec.epic);
        endReturned(ctx, rec.epic, 'returned');
        ctx.log(`#${rec.epic}: 合意しなおしたので、止めを外した`);
    }
}

module.exports = { endReturned, settleReagreed, loadReturns, saveReturn, dropReturn, isReturned, stopEpic, takeReturnStop };
