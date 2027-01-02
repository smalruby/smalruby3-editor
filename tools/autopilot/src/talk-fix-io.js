'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-fix-io.js — 作業の所で頼まれたことを、作っている AI に渡し、返事を受け取る I/O（#6274・EPIC #6098）。判断は talk-fix.js。
 *
 * GitHub に書くのは daemon だけ: 確かめの番からの引き戻し（Status・🙋）と、直す人がいないときの直しの子 1 つ。
 * 話した言葉を、ログ・GitHub に出さない。
 */
const talkIo = require('./talk-io');
const T = require('./talk');
const F = require('./talk-fix');
const { workHold, workHoldText } = require('./monitor-work');
const { isReturned, returnedWords } = require('./epic-return-io');
const { talkSwap } = require('./talk-public');
const { epicTopicBranch } = require('./release-merge');
const { isEpicLike } = require('./epic-design-gate');
const { AUTOPILOT_LABEL, HITL_LABEL } = require('./phases');

const itemsOf = (state) => (state.board && state.board.items) || [];
/** EPIC の topic。子が全部済むと、板の子からは数えられないので、topic → develop の PR と一緒に覚えたものを先に見る */
function topicOf(state, epic, items) {
    const known = state.epicTopicPrs && state.epicTopicPrs[epic];
    return (known && known.topic) || epicTopicBranch(epic, items, (n) => { const d = state.directives && state.directives.get(n); return d ? d.base : null; });
}
const finishedOf = (state) => Object.values((state.finished && state.finished.items) || {});
/** AI の読み取り。題と本文は公開されるので、人間が言い換えた言葉にする（H11） */
const requestOf = (t) => talkSwap(t.reply.request, t.marks);
const isRunning = (state, n) => Boolean(state.running && state.running.has(n));

/** 書けなくても、メモリの様子だけは進める（同じ頼みを 2 回渡さない） */
function save(state, t, log) {
    try { return state.talkStore.put(t); } catch (e) {
        log(`talk ${t.id}: not saved: ${e.code || e.name}`);
        state.talkStore.remember(t);
        return t;
    }
}

/**
 * 頼みの行き先を、いまの板で決め直して話に写す。GitHub は読まない。
 * @param {object[]} [items] 板より新しい item があるとき（巡回）
 * @returns {{t:object, route:object}[]} 直すのを待っているもの
 */
function routeTalks(state, cfg, log, items = itemsOf(state)) {
    if (!state.talkStore) return [];
    const now = cfg.now();
    const limits = T.talkLimits(cfg.settings);
    const out = [];
    for (const was of state.talkStore.list().filter(F.wantsFix)) {
        let t = F.sawChild(F.adoptFix(was, now, limits), items);
        // 渡した worker が、返事を受け取る前にいなくなった（daemon の起動し直しなど）
        if (t.fix.state === 'given' && !isRunning(state, t.fix.to)) t = F.settleFix(t, null, { issue: t.fix.to, now, finished: false });
        const route = F.fixRoute(t, { items, finished: finishedOf(state), talks: state.talkStore.list() });
        t = F.placeFix(t, route);
        if (t !== was) t = save(state, t, log);
        if (F.canGiveFix(t) && t.fix.state === 'waiting') out.push({ t, route });
    }
    return out;
}

/**
 * この worker に渡す頼みを選び、渡したことを残す（talk-work-io.js の deliverTalks から）。
 * @returns {object[]}
 */
function giveFixes(state, issue, phase, log = () => {}) {
    if (!F.FIX_PHASES.includes(phase) || !state.talkStore) return [];
    const talks = state.talkStore.list();
    const items = itemsOf(state);
    return talks.filter((t) => {
        if (!F.canGiveFix(t)) return false;
        const r = F.fixRoute(t, { items, finished: finishedOf(state), talks });
        // 直しの子は、作ってすぐは板に無い
        return (r.to === 'worker' && r.issue === issue) || (r.to === 'hold' && t.fix.child === issue);
    }).map((t) => save(state, F.giveFix(t, issue), log));
}

/** worker が終わった。結果が読めなかった（失敗・止めた）ときは result が null */
function takeReplies(state, issue, result, cfg, log) {
    if (!state.talkStore) return;
    const replies = F.readTalkReplies(result && result.talkReplies);
    for (const t of state.talkStore.list().filter((x) => x.fix && x.fix.state === 'given' && x.fix.to === issue)) {
        const r = replies.find((x) => x.id === t.id) || null;
        const next = F.settleFix(t, r, { issue, now: cfg.now(), finished: Boolean(result && result.signal === 'done') });
        if (next === t) continue;
        save(state, next, log);
        log(`talk ${t.id}: ${r ? `#${issue} replied (${r.did})` : `no reply from #${issue}`}`);
    }
}

/**
 * 確かめの番から、レビューの段へ戻す。レビューの worker が頼みを直してから、いつもの道で確かめへ進む。
 * 🙋 は、手元のラベルを消す前に直接外す。`syncFaces` は手元のラベルとの差で決めるので、先に消すと外す操作が出ない（#6325）。
 * Status より先に外すのは、外せなかったときに確かめの番のまま残し、次の巡回でやり直すため（In Progress + 🙋 は、人間が止めたものと見分けられない）。
 * Status は最後に書く。先に書いて AI Status で失敗すると、In Progress・AI Status 空になり、だれも動かさない。
 * 途中で止まっても 🙋 なしの確かめの番なので、差し戻しと同じ道（address-review）が頼みを受け取る。
 */
async function pullBack(item, cfg, state, log, io) {
    if ((item.labels || []).includes(HITL_LABEL)) await io.editLabels(cfg.repo, item.issue, 'issue', { remove: [HITL_LABEL] }, await io.botToken());
    const intents = [{ field: 'AI Status', value: 'Self-Reviewing' }, { field: 'Status', value: 'In Progress' }];
    await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, item.itemId, intents, await io.botToken());
    const board = itemsOf(state).find((x) => x.issue === item.issue);
    for (const it of new Set([item, ...(board ? [board] : [])])) {
        Object.assign(it, { status: 'In Progress', aiStatus: 'Self-Reviewing', hitl: false, hitlLabel: false, labels: (it.labels || []).filter((l) => l !== HITL_LABEL) });
    }
    log(`#${item.issue}: モニターで頼まれたことを直すので、レビューの段へ戻した`);
    // PR の 🙋・Draft・sticky をそろえる（PR のラベルは GitHub から読む）
    await io.syncFaces(item, intents);
}

/** 直しの子を作る（途中で止まっていれば、続きから）。番号を覚えてから結ぶので、2 つできない */
async function makeChild(t, items, cfg, state, log, io) {
    const epic = t.issue;
    const base = topicOf(state, epic, items);
    if (!base) { log(`#${epic}: 枝が分からないので、直しの子を作れない`); return; }
    const token = await io.botToken();
    let child = await io.findMade(t, cfg, io, token);
    if (!child) {
        const said = requestOf(t);
        let words = null;
        try { words = (await io.check(cfg, said, [])).length ? null : said; } catch { /* 確かめられなければ、中身を書かない */ }
        const now = state.talkStore.get(t.id);
        if (!now || !F.canGiveFix(now)) return;
        // 確かめているあいだに人間が言い換えた。確かめていない言葉も、前の言葉も書かない
        if (requestOf(now) !== said) words = null;
        child = await io.createIssue(cfg.repo, { ...F.fixChild(t, { epic, base, words }), labels: [AUTOPILOT_LABEL] }, token);
    }
    const cur = state.talkStore.get(t.id);
    if (cur && cur.fix) save(state, { ...cur, fix: { ...cur.fix, child, linked: false, seen: false } }, log);
    log(`#${epic}: 直しの子 #${child} を作った`);
    await linkChild(epic, child, base, cfg, state, log, io);
}

async function linkChild(epic, child, base, cfg, state, log, io) {
    const meta = await io.getIssueMeta(cfg.repo, child, await io.readToken());
    if (meta.parent !== epic) await io.addSubIssue(cfg.repo, epic, child, await io.botToken());
    const r = await io.enroll({ issue: epic, phase: 'implement', followUps: [{ number: child, mode: 'autopilot', size: 'small' }] }, { parentBase: base, parentPrOpen: false });
    if (r.failed.length) throw new Error('enroll failed');
    for (const t of state.talkStore.list().filter((x) => x.fix && x.fix.child === child && x.fix.linked === false)) save(state, { ...t, fix: { ...t.fix, linked: true } }, log);
}

function defaultIo() {
    const project = require('./project');
    const make = require('./talk-make');
    return { botToken: project.botToken, readToken: project.readToken, applyIntents: project.applyIntents, editLabels: project.editLabels, createIssue: project.createIssue, addSubIssue: project.addSubIssue,
        listOpenIssuesByLabel: project.listOpenIssuesByLabel, getIssueMeta: project.getIssueMeta, findMade: make.findMade, check: make.checkPublicText };
}

/**
 * 巡回ごとに 1 回。頼みの行き先を決め、確かめの番のものを引き戻し、直す人がいなければ直しの子を作る。1 つの失敗で、ほかを止めない。
 * @param {object} cfg
 * @param {object} state
 * @param {object[]} items この巡回で読んだ item（引き戻したものは、ここで書きかえる。このあとの自動マージ・着手に効く）
 * @param {Function} log
 * @param {object} deps { syncFaces, enroll } と I/O の差し替え
 */
async function applyTalkFixes(cfg, state, items, log, deps) {
    if (!state.talkStore || !state.board) return;
    const io = { ...defaultIo(), ...deps };
    // 合意したか・子の数は、板を読み直したときにだけ付く
    const board = new Map(itemsOf(state).map((x) => [x.issue, x]));
    // モニターで人間が差し戻したばかりのものは、一覧の 🙋 がまだ古い。外れたものとして見る
    const off = (it) => (state.monitorReleases && state.monitorReleases[it.issue] ? { hitl: false, hitlLabel: false, labels: (it.labels || []).filter((l) => l !== HITL_LABEL) } : {});
    const merged = items.map((it) => ({ ...(board.get(it.issue) || {}), ...it, ...off(it) }));
    const failed = (issue, what) => (e) => log(`#${issue}: ${what}に失敗（次の巡回でやり直す）: ${e.code || e.name}`);
    const pulled = new Set();
    const made = new Set();
    for (const { t, route } of routeTalks(state, cfg, log, merged)) {
        if (route.to === 'worker' && route.pull && !pulled.has(route.issue) && !isRunning(state, route.issue)) {
            pulled.add(route.issue);
            const item = items.find((x) => x.issue === route.issue);
            if (item) await pullBack(item, cfg, state, log, io).catch(failed(route.issue, '引き戻し'));
        }
        if (made.has(t.issue)) continue;
        if (t.fix.child && t.fix.linked === false) {
            made.add(t.issue);
            const d = topicOf(state, t.issue, merged);
            if (d) await linkChild(t.issue, t.fix.child, d, cfg, state, log, io).catch(failed(t.issue, '直しの子を結ぶの'));
        } else if (route.to === 'child') {
            made.add(t.issue);
            await makeChild(t, merged, cfg, state, log, io).catch(failed(t.issue, '直しの子を作るの'));
        }
    }
}

// 起動し直したすぐあとで板をまだ読んでいなければ、直した子が入ったとみなさない（null）
const holdOf = (state, issue) => (state.talkStore ? workHold(state.talkStore.list(), issue, state.board ? itemsOf(state) : null) : []);
/**
 * 確かめの段を待たせるか（D87）。リリースの確認と、小さなタスクの画面の確かめだけ。子の段・直す段は止めない。
 * @param {object} state
 * @param {{issue:number}} item
 * @param {string} phase
 */
function isHeld(state, item, phase) {
    if (phase === 'release-check' && isReturned(state, item.issue)) return true;
    if (!['release-check', 'verify'].includes(phase) || !holdOf(state, item.issue).length) return false;
    const known = itemsOf(state).find((x) => x.issue === item.issue) || item;
    return phase === 'release-check' || (!isEpicLike(known) && talkIo.placeOf(state, item.issue).issue === item.issue);
}
/** マージの前の確かめを断るわけ。待つものが無ければ空 */
const mergeCheckHeld = (state, issue) => {
    if (isReturned(state, issue)) return `#${issue} は、${returnedWords(state, issue)}ので、もう一度合意するまでマージに進めません。「聞く・頼む」の窓の［続きから動かす］で取り消せます。`;
    const text = workHoldText(holdOf(state, issue));
    return text && `${text}「聞く・頼む」の窓で様子を見られます。`;
};

module.exports = { routeTalks, giveFixes, takeReplies, applyTalkFixes, isHeld, mergeCheckHeld };
