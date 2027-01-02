'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-add.js — 話したことを、人間が押したときだけ、設計待ちの EPIC の本文に足す I/O（#6135・EPIC #6013）。
 *
 * 判断は talk-similar.js、出す文は talk-public.js。ここは順番だけを持つ: 見えていた文と同じか → いまの様子 → 言葉の見直し → 画像 → いまの様子をもう一度 → 書く → 書いたあとの確かめ。
 * 書きに行く前に `adding` を置き場に残す。途中で止まったら、次に押したとき（新しく作るときも）に本文の目印を見て、二重に出さない。
 * 話した言葉を、ログ・失敗の文に出さない。
 */
const { issueTrustPlan, issueTrustLogins } = require('./phases');
const { hasAgreementLine } = require('./epic-design-gate');
const P = require('./talk-public');
const S = require('./talk-similar');
const T = require('./talk');
const { talkView, additionOf } = require('./talk-io');

/** GitHub の本文は 65,536 字まで。gh の引数 1 つは 128 KB まで */
const BODY_MAX = 65_000;
const BODY_BYTES_MAX = 120_000;
/** ほかの人の直しと重なったときに、入れ直す回数 */
const WRITE_TRIES = 3;

const human = (message) => Object.assign(new Error('refused'), { human: message });
const boardItem = (state, issue) => ((state.board && state.board.items) || []).find((x) => x.issue === issue) || null;

/** 足した文は入ったが、ほかの人の直しを消していないかを見られなかったときに伝えること */
const unseenWarn = (issue) => `同じときにほかの人が本文を直していなかったかは、確かめられませんでした。#${issue} を開いて確かめてください。`;
const addedTo = (t, issue, now) => ({ ...T.endTalk(t, 'done', now), adding: null, result: { issue, kind: 'added' } });

/**
 * 前の回に足し始めた EPIC の本文に、もう入っているか。読めなければ投げる（分からないまま、ほかの所にも出さない）。
 * 入っていなければ、そのとき置いた画像も消す（このあと選びを外しても、公開されたまま残らないように）。
 * @returns {Promise<object>} 入っていれば済んだ話、いなければ印（adding）を外した話
 */
async function settleAdding(t, cfg, io) {
    if (!t.adding) return t;
    const meta = await io.getIssueMeta(cfg.repo, t.adding, await io.readToken());
    if (meta.body.includes(S.ADD_MARKER(t.id))) return addedTo(t, t.adding, cfg.now());
    await io.deleteBranch(cfg.repo, P.talkImageBranch(t.id), await io.botToken());
    return { ...t, adding: null };
}

/** いまの GitHub の様子を読む。足せなければ投げ、画面のボタンも消えるよう、手元の板を直す */
async function readTarget(issue, { cfg, state, io }) {
    const meta = await io.getIssueMeta(cfg.repo, issue, await io.readToken());
    const item = boardItem(state, issue);
    const why = S.addRefusal(meta, item);
    if (!why) return meta;
    if (item) {
        if (hasAgreementLine(meta.body)) item.agreed = true;
        if (meta.subTotal > 0) item.subIssues = { completed: 0, ...item.subIssues, total: meta.subTotal };
    }
    throw human(`#${issue} は${why}。足していません。新しく作ることはできます。`);
}

/** 外の人が最後に書いた本文を Bot が書き直すと、外の人の文が、信用する書き手のものに見えてしまう（#2901） */
async function assertTrusted(issue, { cfg, io }) {
    const token = await io.readToken();
    const authorship = await io.getIssueAuthorship(cfg.repo, issue, token);
    const permissions = await io.resolvePermissions(cfg.repo, issueTrustLogins(authorship).map((login) => ({ login })), token);
    if (issueTrustPlan(authorship, permissions).action !== 'ok') throw human(`#${issue} は、外の人が書いた本文か、書いた人を確かめられない本文なので、足していません。新しく作ることはできます。`);
}

/** 書いたあとの本文の版。GitHub に出るまで少しかかることがあるので、数回だけ待つ */
async function readAfterWrite(issue, o, { cfg, io }) {
    for (let i = 0; ; i++) {
        const r = S.afterWrite(await io.getBodyRevisions(cfg.repo, issue, await io.readToken()), o);
        if (r.state !== 'unseen' || i >= 3) return r;
        await io.wait(1000);
    }
}

/**
 * 本文のうしろに足し、同じときに直した人の文が消えていれば、その文に足し直す。
 * compose は、足すほかに本文を変えるとき（設計に戻すときの合意の行・epic-return-write.js）の作り方。入れ直すときも、いまの本文から作り直す。
 * @returns {Promise<string>} 人間に添えて伝えること（無ければ空）
 */
async function writeBlock(issue, block, marker, ctx, first, compose = (base) => S.appendBlock(base, block)) {
    const { cfg, io } = ctx;
    const tangled = `同じときに、ほかの人も #${issue} の本文を直していました。どちらかの文が消えているかもしれないので、GitHub の「編集」の履歴で確かめてください。`;
    const own = [];
    let base = first;
    for (let i = 0; i < WRITE_TRIES; i++) {
        const body = compose(base);
        own.push(body);
        try { await io.updateIssueBody(cfg.repo, issue, body, await io.botToken()); } catch (e) {
            // 2 回めからは、もう足してあり、消したほかの人の文を戻せなかった
            if (i > 0) return tangled;
            // 返事が届かなかっただけで、書けていることがある
            const now = await io.getIssueMeta(cfg.repo, issue, await io.readToken());
            if (!now.body.includes(marker)) throw e;
        }
        let r;
        try { r = await readAfterWrite(issue, { base, own, marker }, ctx); } catch { r = { state: 'unseen' }; }
        if (r.state === 'ok') return '';
        if (r.state === 'unseen') return i > 0 ? tangled : unseenWarn(issue);
        if (r.state === 'tangled') return tangled;
        base = r.base;
    }
    return `#${issue} の本文が、くり返し直されています。足した文とほかの人の文が残っているか、GitHub の「編集」の履歴で確かめてください。`;
}

/**
 * `POST /talks/add` の 1 回分。`text` は、押した画面で見えていた文（いまの文と違えば書かない・D11）。
 * @param {object} ctx { cfg, state, log }
 * @param {{id:string, rev:number, issue:number, text:string}} body
 * @param {object} [deps] I/O の差し替え（テスト用）
 * @returns {Promise<{status:number, body:object}>}
 */
async function addTalk({ cfg, state, log }, body, deps = {}) {
    const project = require('./project');
    const make = require('./talk-make');
    const io = { ...make.makeIo(), getIssueAuthorship: project.getIssueAuthorship, resolvePermissions: project.resolvePermissions, updateIssueBody: project.updateIssueBody,
        getBodyRevisions: project.getBodyRevisions, wait: (ms) => new Promise((r) => { setTimeout(r, ms); }), ...deps };
    const store = state.talkStore;
    const making = state.talkMaking || (state.talkMaking = new Set());
    const id = body && typeof body.id === 'string' ? body.id : '';
    let t = store.get(id);
    const answer = (status, x) => ({ status, body: { ...x, ...(t ? { talk: talkView(t, cfg, making.has(id), state) } : {}) } });
    const no = (status, error, message, notNow) => answer(status, { error, message, ...(notNow ? { notNow: true } : {}) });
    if (!t) return no(404, 'no such talk', 'もうありません。');
    if (making.has(id)) return no(409, 'already making', 'いま GitHub に書いているところです。少し待ってください。', true);
    if (T.ENDS.includes(t.state) || body.rev !== T.revOf(t)) return no(409, 'the talk has changed', '様子が変わりました。いまの様子を見てください。', true);
    if (t.made) return no(409, 'already made', `もう #${t.made.issue} ができているので、足せません。続きを押すか、やめてください。`, true);
    const { issue } = body;
    const keep = (next) => { try { t = store.put(next); } catch (e) { log(`talk ${id}: not saved: ${e.code || e.name}`); store.remember(next); t = next; } };
    const ctx = { cfg, state, io };
    const marker = S.ADD_MARKER(id);
    let placed = false;
    let wrote = false;
    making.add(id);
    const end = (r) => { making.delete(id); if (r.body.talk) r.body.talk = talkView(t, cfg, false, state); return r; };
    try {
        // 作業の所で頼んだことは、その EPIC にだけ足せる（#6274）
        const here = t.purpose === 'work' && t.issue === issue && T.talkPhase(t, cfg.now()) === 'add';
        if (!here && !S.similarRows(t, { items: (state.board && state.board.items) || [], talks: store.list() }).some((x) => x.issue && x.issue === issue)) return end(no(400, 'not addable', 'この話は、そこには足せません。'));
        if (T.openMarks(t).length) return end(no(400, 'not ready', '公開しないほうがよい言葉を、どうするか選んでいないので、まだ足せません。'));
        const doc = additionOf(t, cfg);
        if (body.text !== doc.body) return end(no(409, 'the text has changed', 'GitHub に出る文が変わりました。いまの文を見て、もう一度押してください。', true));

        const again = t.creating || t.adding;
        if (t.adding) {
            const was = t.adding;
            keep(await settleAdding(t, cfg, io));
            if (t.state === 'done') return end(was === issue ? answer(200, { ok: true, warn: unseenWarn(issue) }) : no(409, 'already added', `もう #${was} に足してありました。#${issue} には足していません。`, true));
        }
        if (t.creating) {
            const made = await make.findMade(t, cfg, io, await io.botToken());
            // 種類を替えているかもしれないので、続きは作る側（makeTalk）に任せる
            if (made) return end(no(409, 'already made', `前に押したときの #${made} ができていたので、足していません。作るほうのボタンを押すと、#${made} の続きから進みます。`, true));
        }
        const early = await readTarget(issue, ctx);
        if (early.body.includes(marker)) {
            keep(addedTo(t, issue, cfg.now()));
            return end(answer(200, { ok: true, warn: unseenWarn(issue) }));
        }
        const tooLong = (base) => { const all = S.appendBlock(base, doc.body); return all.length > BODY_MAX || Buffer.byteLength(all) > BODY_BYTES_MAX; };
        const long = () => end(no(400, 'too long', `#${issue} の本文が長くなりすぎるので、足せません。短くするか、新しく作ってください。`));
        if (tooLong(early.body)) return long();

        const checked = await make.reviewText(t, doc.plain, { cfg, store, io, log });
        t = checked.t;
        if (checked.refuse) return end(no(...checked.refuse));
        const images = make.publicImages(t, store);
        // 画像より先に覚える。画像を置いてから止まっても、次に押したときに片づけられる
        t = store.put({ ...t, creating: false, adding: issue });
        if (images.length) { placed = true; await io.putImagesOnBranch(cfg.repo, P.talkImageBranch(id), images, await io.botToken()); } else if (again) await io.deleteBranch(cfg.repo, P.talkImageBranch(id), await io.botToken());
        // 見直しと画像のあいだに、様子も本文も変わっていることがある。書く直前のものを使う
        await assertTrusted(issue, ctx);
        const meta = await readTarget(issue, ctx);
        if (tooLong(meta.body)) throw human(`#${issue} の本文が長くなりすぎるので、足していません。短くするか、新しく作ってください。`);
        const warn = await writeBlock(issue, doc.body, marker, ctx, meta.body);
        wrote = true;
        keep(addedTo(t, issue, cfg.now()));
        log(`talk ${id}: added to #${issue}`);
        return end(answer(200, { ok: true, ...(warn ? { warn } : {}) }));
    } catch (e) {
        if (!e.human) log(`talk ${id}: not added: ${make.reasonOf(e)}`);
        return end(await undo(e));
    }

    /** 足せなかった。本文に入っていないと確かめられたときだけ、置いた画像と印を片づける */
    async function undo(e) {
        let left = '';
        if (!wrote && t.adding && !e.human) {
            const was = t.adding;
            try { keep(await settleAdding(t, cfg, io)); } catch { return no(502, 'talk not added', `#${was} に足せたかを確かめられませんでした。もう一度押してください（2 回入ることはありません）。`); }
            if (t.state === 'done') return answer(200, { ok: true, warn: unseenWarn(was) });
            placed = false;
        } else if (t.adding) keep({ ...t, adding: null });
        if (placed) {
            try { await io.deleteBranch(cfg.repo, P.talkImageBranch(id), await io.botToken()); } catch (e2) {
                log(`talk ${id}: images not removed: ${make.reasonOf(e2)}`);
                left = `選んだ画像は、GitHub の枝 ${P.talkImageBranch(id)} に残っているかもしれません。`;
            }
        }
        return e.human ? no(409, 'not addable now', left + e.human, true) : no(502, 'talk not added', `${left}GitHub に足せませんでした。もう一度押してください（2 回入ることはありません）。`);
    }
}

module.exports = { addTalk, settleAdding, unseenWarn, assertTrusted, writeBlock };
