'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-work-io.js — EPIC・小さなタスクの所で聞く・頼む口（`POST /talks/ask`）と、そこで話したことを次の worker に渡すファイル（#6273）。
 *
 * GitHub には書かない。読むのは、板に無い番号で聞いたときに 1 回だけ（済んで板から外れた EPIC・定期タスクでないかを確かめる）。
 * 判断は talk-work.js・monitor-work.js。話した言葉を、ログ・エラーの文に出さない。
 */
const fs = require('fs');
const path = require('path');
const talkIo = require('./talk-io');
const W = require('./talk-work');
const { giveFixes } = require('./talk-fix-io');

/** 聞く・頼む。断るときは何も置かない（画面が、書いた言葉を残す） */
async function askWork(ctx, body, deps = {}) {
    const { cfg, state, log } = ctx;
    const no = (status, error, message) => ({ status, body: { error, message } });
    const issue = body && body.issue;
    if (!(Number.isInteger(issue) && issue > 0)) return no(400, 'bad issue', 'どの作業のことか分かりません。開き直してください。');
    let place = talkIo.placeOf(state, issue);
    if (!place.known) {
        const project = deps.getIssueMeta ? deps : require('./project');
        let meta;
        try { meta = await project.getIssueMeta(cfg.repo, issue, await project.readToken()); } catch (e) {
            log(`talks: cannot read #${issue}: ${e.code || e.name}`);
            return no(502, 'issue not read', 'GitHub でこの番号を確かめられなかったので、渡せませんでした。もう一度押してください。');
        }
        place = W.githubPlace(meta, issue);
        if (place.ok && place.about) place = talkIo.placeOf(state, issue, place.issue);
    }
    if (!place.ok) return no(400, 'not a place to ask', place.why);
    const r = talkIo.talkOnce(ctx, 'add', { text: body.text, images: body.images, issue: place.issue }, { purpose: 'work', about: place.about });
    if (r.status === 200 && ctx.onChange) ctx.onChange();
    return r;
}

const fileFor = (cwd, issue) => path.join(cwd, 'tmp', `autopilot-talks-${issue}.md`);

/**
 * その Issue（子なら親の EPIC）の所の話とアイデアの話を、worker の作業場所に置く。渡すものが無ければ、前のものを消して null。
 * 終わったら呼び出し側が消す（人間が消した話の写しを残さないため）。
 * @param {{phase?:string, log?:Function}} [o] phase が直す段（talk-fix.js の FIX_PHASES）なら、直すのを待つ頼みも渡す（#6274）
 * @returns {string|null}
 */
function deliverTalks(state, issue, cwd, { phase, log } = {}) {
    const file = fileFor(cwd, issue);
    const fixes = giveFixes(state, issue, phase, log);
    const text = state.talkStore ? W.talksForWorker(state.talkStore.list(), talkIo.placeOf(state, issue).issue, null, fixes) : null;
    if (!text) { fs.rmSync(file, { force: true }); return null; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, { mode: 0o600 });
    return file;
}

module.exports = { askWork, deliverTalks };
