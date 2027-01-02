'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-work-io.js — EPIC・小さなタスクの所で聞く・頼む口（`POST /talks/ask`）・アイデアの所から送る口（`POST /talks/send`）と、そこで話したことを次の worker に渡すファイル（#6273）。
 *
 * GitHub には書かない。読むのは、板に無い番号で聞いたときに 1 回だけ（済んで板から外れた EPIC・定期タスクでないかを確かめる）。
 * 判断は talk-work.js・monitor-work.js。話した言葉を、ログ・エラーの文に出さない。
 */
const fs = require('fs');
const path = require('path');
const talkIo = require('./talk-io');
const T = require('./talk');
const S = require('./talk-send');
const W = require('./talk-work');
const { isSmallMeta } = require('./small-epic');
const { giveFixes } = require('./talk-fix-io');

const no = (status, error, message, more) => ({ status, body: { error, message, ...more } });

/**
 * 番号から、話す所を決める。板に無ければ GitHub で 1 回だけ確かめる。
 * @returns {Promise<{place:object}|{refused:object}>} refused は、そのまま返す応答
 */
async function resolvePlace({ cfg, state, log }, issue, deps) {
    const refuse = (...a) => ({ refused: no(...a) });
    if (!(Number.isInteger(issue) && issue > 0)) return refuse(400, 'bad issue', 'どの作業のことか分かりません。開き直してください。');
    let place = talkIo.placeOf(state, issue);
    if (!place.known) {
        const project = deps.getIssueMeta ? deps : require('./project');
        let meta;
        try { meta = await project.getIssueMeta(cfg.repo, issue, await project.readToken()); } catch (e) {
            log(`talks: cannot read #${issue}: ${e.code || e.name}`);
            return refuse(502, 'issue not read', 'GitHub でこの番号を確かめられなかったので、渡せませんでした。もう一度押してください。');
        }
        place = W.githubPlace(meta, issue);
        if (place.ok && !place.about && isSmallMeta(meta)) place = { ...place, size: 'small' };
        if (place.ok && place.about) place = talkIo.placeOf(state, issue, place.issue);
    }
    // 板からも記録からも消えると大きさが分からないので、話と一緒に覚えておく（#6277・#6362）
    if (place.ok && place.small) place = { ...place, size: 'small' };
    return place.ok ? { place } : refuse(400, 'not a place to ask', place.why);
}

/** 聞く・頼む。断るときは何も置かない（画面が、書いた言葉を残す） */
async function askWork(ctx, body, deps = {}) {
    const { place, refused } = await resolvePlace(ctx, body && body.issue, deps);
    if (refused) return refused;
    const r = talkIo.talkOnce(ctx, 'add', { text: body.text, images: body.images, issue: place.issue }, { purpose: 'work', about: place.about, size: place.size });
    if (r.status === 200 && ctx.onChange) ctx.onChange();
    return r;
}

/**
 * 「新しいアイデアを話す」で話した言葉を、選んだ作業の所に送る（#6275・H16）。済んでいる相手でも断らない（D89）。
 * 番号を確かめているあいだに、ほかの画面で変わっていることがあるので、書く直前にもう一度見る。
 */
async function sendTalk(ctx, body, deps = {}) {
    const { cfg, state, log } = ctx;
    const id = body && typeof body.id === 'string' ? body.id : '';
    const check = () => {
        const t = state.talkStore.get(id);
        if (!t) return no(404, 'no such talk', 'もうありません。');
        const making = Boolean(state.talkMaking && state.talkMaking.has(id));
        if (body.rev !== T.revOf(t) || T.ENDS.includes(t.state) || t.made || making) return no(409, 'the talk has changed', '様子が変わりました。いまの様子を見てください。', { notNow: true, talk: talkIo.talkView(t, cfg, making, state) });
        const why = S.sendRefusal(t, body.issue, talkIo.nearOf(t, state));
        return why ? no(400, 'not sendable', why) : null;
    };
    const first = check();
    if (first) return first;
    const { place, refused } = await resolvePlace(ctx, body.issue, deps);
    if (refused) return refused;
    const again = check();
    if (again) return again;
    const waiting = T.waitingCount(state.talkStore.list().filter((x) => x.id !== id));
    let saved;
    try { saved = state.talkStore.put(S.sendTo(state.talkStore.get(id), place, { now: cfg.now(), waiting, limits: T.talkLimits(cfg.settings) })); } catch (e) {
        log(`talks: not saved: ${e.code || e.name}`);
        return no(500, 'talk not saved', '保存できなかったので、送れませんでした。もう一度押してください。');
    }
    if (ctx.onChange) ctx.onChange();
    return { status: 200, body: { ok: true, talk: talkIo.talkView(saved, cfg, false, state) } };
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

module.exports = { askWork, sendTalk, deliverTalks };
