'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-way.js — 合意を変える頼みで、人間が「設計に戻す」か「あとの EPIC に入れる」を選んだときの順番（#6276・EPIC #6098）。
 *
 * 設計に戻すときは、先に止めてから書く。言葉の印が残っていても、GitHub に書けなくても、止めることは遅らせない（D61・D91）。
 * 公開するのは AI のまとめ（言い換えたあとのもの）だけで、人間の言葉は出さない（H11）。話した言葉を、ログ・失敗の文に出さない。
 */
const T = require('./talk');
const P = require('./talk-public');
const S = require('./talk-similar');
const R = require('./epic-return');
const Small = require('./small-epic');
const { isEpicLike } = require('./epic-design-gate');
const ret = require('./epic-return-io');
const write = require('./epic-return-write');
const M = require('./talk-summary');
const make = require('./talk-make');
const { flowNow } = require('./monitor-flow');
const { talkView } = require('./talk-io');
const { AUTOPILOT_LABEL, SPEC_CHANGE_LABEL } = require('./phases');

/** まとめの言葉。合意の何が変わるか（AI が書く）。無ければ null */
const changesOf = (t) => (t.reply && t.reply.changes ? P.talkSwap(t.reply.changes, t.marks) : null);
const requestOf = (t) => P.talkSwap((t.reply && t.reply.request) || '', t.marks).replace(/\s+/g, ' ').trim();

/** EPIC の本文に足すまとめ。まだ無ければ空 */
function summaryText(t) {
    const words = changesOf(t);
    return words ? `## 設計しなおすこと\n\n${S.ADD_MARKER(t.id)}\n${P.talkQuote(words)}\n\n上は、人間がモニターで頼んだことを、AI がまとめたものです。まだ設計に入れていません。\n` : '';
}

/** あとの EPIC の子にする Issue の目印。直しの子（talk-fix.js の fixChild）と同じにすると、開いている直しの子をあとの EPIC へ移してしまう */
const laterId = (t) => `${t.id}-later`;
/** もとの作業のいま。続くと書くのは、動いているときだけ（#6327） */
const NOW_WORDS = { going: 'の作業はそのまま続けます。', returned: 'は設計に戻したので、もう一度合意するまで止まっています。', over: 'はもう済んでいます。' };
/** あとの EPIC の子にする Issue。`now` は flowNow */
function laterIssue(t, now) {
    const words = requestOf(t);
    const changes = changesOf(t);
    return {
        title: `feat: ${Array.from(words.replace(/</g, '＜').replace(/@/g, '＠')).slice(0, 80).join('')}`,
        body: [`${P.TALK_MARKER_PREFIX}${laterId(t)} -->`, '## すること', '', P.talkQuote(words), ...(changes ? ['', '## 前の EPIC の内容から変わること', '', P.talkQuote(changes)] : []), '',
            `上は、#${t.issue} について人間がモニターで頼んだことを、AI がまとめたものです。${NOW_WORDS[now] ? `#${t.issue} ${NOW_WORDS[now]}` : ''}`, '', `Refs #${t.issue}`, ''].join('\n'),
    };
}

/** 小さなタスクの所の話か（#6277）。道は同じ 2 つの口で、中身と言葉が変わる */
const smallOf = (t, state) => t.purpose === 'work' && Small.isSmallTalk(t, { items: itemsOf(state), finished: (state.finished && state.finished.items) || {}, recs: state.returns || {} });
/** 止めた記録に足すもの。小さなタスクでなければ無し */
const extraOf = (t, state) => { const item = itemOf(state, t.issue); return item && smallOf(t, state) ? Small.smallExtra(item) : undefined; };

/** 押す前に見せる、GitHub に出る文（「別の小さなタスクにする」では、新しいアイデアに入る文）。押したときに、同じ文かを確かめる */
function wayTexts(t, state = {}) {
    const sum = summaryText(t);
    const small = smallOf(t, state);
    if (small) return { design: write.returnBlock({ talk: t.id, ...extraOf(t, state) }) + (sum ? `\n${sum}` : ''), later: requestOf(t) ? P.talkSwap(Small.separateText(t), t.marks) : '' };
    const later = requestOf(t) ? laterIssue(t, nowOf(t, state)) : null;
    return { design: write.returnBlock({ talk: t.id }) + (sum ? `\n${sum}` : ''), later: later ? `${later.title}\n\n${later.body}` : '' };
}

const itemsOf = (state) => (state.board && state.board.items) || [];
/** 作業のいまの様子。設計に戻したかは、板より新しい記録で見る */
const nowOf = (t, state) => flowNow(itemsOf(state).map((x) => (x && x.issue === t.issue ? { ...x, returned: R.returnedEpic(state.returns, itemsOf(state), t.issue) } : x)), t.issue, Object.values((state.finished && state.finished.items) || {}));
const itemOf = (state, n) => itemsOf(state).find((x) => x && x.issue === n) || null;
/** 作っている AI か直しの子が、いま直しているか。あとの EPIC にも入れると、同じことを 2 回作る */
const beingFixed = (t) => Boolean(t.fix) && !t.fix.error && (t.fix.state === 'given' || (t.fix.state === 'waiting' && Boolean(t.fix.child)));
/** まとめを本文に足せるか。戻したあとで、合意を変えると分かったほかの頼みも足せる（D94） */
const canSum = (t, state) => t.purpose === 'work' && !T.ENDS.includes(t.state) && !t.summed && !t.picked && Boolean((state.returns || {})[t.issue])
    && (t.way === 'design' || (!t.way && Boolean(t.fix) && t.fix.state === 'changes'));
/** 設計待ちの EPIC の本文に足す段か。まだ合意の前なので、選ばせずに受け取る（D18・talk-fix.js の placeFix） */
const adding = (t) => Boolean(t.fix && t.fix.add);
/** いま選べる道。画面も、受け口も、これで決める */
const waysOf = (t, state) => ({
    design: t.purpose === 'work' && (R.canReturn(t, itemOf(state, t.issue), state.returns) || Small.canBeEpic(t, itemOf(state, t.issue), itemsOf(state), state.returns)),
    later: t.purpose === 'work' && !T.ENDS.includes(t.state) && t.way !== 'design' && !t.redone && !t.picked && !adding(t) && !beingFixed(t) && Boolean(requestOf(t)),
});

/** 画面に渡す値。作業の所の話だけ */
const wayView = (t, state) => {
    const ways = waysOf(t, state);
    const texts = wayTexts(t, state);
    return { ...ways, now: nowOf(t, state), designText: ways.design ? texts.design : '', laterText: ways.later ? texts.later : '', sumText: canSum(t, state) ? summaryText(t) : '', marks: T.openMarks(t).length > 0 };
};
/** 止まっている EPIC のこと。無ければ null */
function returnedView(state, issue) {
    const epic = R.returnedEpic(state.returns, (state.board && state.board.items) || [], issue);
    const rec = epic && state.returns[epic];
    if (!rec) return null;
    const item = itemOf(state, epic);
    const broken = rec.state === 'broken';
    return { epic, ...(rec.from === 'small' ? { small: true } : {}), at: rec.at || null, broken, undo: undoable(state, rec, item), wrote: broken || Boolean(rec.wrote.fields) };
}
/** 取り消せるか。記録が壊れていると、効かなくした合意の行も、EPIC にした Kind も戻せないので、もとに戻っているときだけ */
const undoable = (state, rec, item) => R.canUndo(rec, { design: (state.designs || {})[rec.epic], turn: item && item.turn }) && (rec.state !== 'broken' || Boolean(item && (item.agreed === true || !isEpicLike(item))));

const no = (status, error, message) => ({ status, body: { error, message, ...(status === 409 ? { notNow: true } : {}) } });
const CHANGED = ['the talk has changed', '様子が変わりました。いまの様子を見てください。'];

/** 1 つの話に、同時に 1 つだけ書く。2 つの画面で違うものを押しても、先の 1 つだけが効く（D55） */
async function once(ctx, body, run) {
    const { state, cfg, log } = ctx;
    const id = body && typeof body.id === 'string' ? body.id : '';
    const making = state.talkMaking || (state.talkMaking = new Set());
    const t = state.talkStore.get(id);
    if (!t) return no(404, 'no such talk', 'もうありません。');
    const view = (r) => ({ ...r, body: { ...r.body, talk: talkView(state.talkStore.get(id), cfg, making.has(id), state) } });
    if (making.has(id)) return view(no(409, 'already making', 'いま GitHub に書いているところです。少し待ってください。'));
    if (body.rev !== T.revOf(t) || T.ENDS.includes(t.state)) return view(no(409, ...CHANGED));
    making.add(id);
    let r;
    try { r = await run(t); } catch (e) {
        log(`talk ${id}: ${e.human ? 'refused' : make.reasonOf(e)}`);
        r = e.human ? no(409, 'refused', e.human) : no(502, 'not written', 'GitHub に書けませんでした。もう一度押してください（2 つできることはありません）。');
    } finally { making.delete(id); }
    return state.talkStore.get(id) ? view(r) : r;
}

const toolsOf = (deps) => {
    const project = require('./project');
    return { ...make.makeIo(), getIssueAuthorship: project.getIssueAuthorship, resolvePermissions: project.resolvePermissions, updateIssueBody: project.updateIssueBody, getBodyRevisions: project.getBodyRevisions,
        createIssue: project.createIssue, findMade: make.findMade, addToFollowUpEpic: require('./deferral').addToFollowUpEpic, wait: (ms) => new Promise((r) => { setTimeout(r, ms); }), ...deps };
};

/** まとめを本文に足す。印が残っていれば足さない。もう入っていれば何もしない */
async function putSummary(ctx, t, io) {
    const { cfg, state, log } = ctx;
    if (!summaryText(t)) return no(409, 'no summary yet', 'まとめがまだできていません。');
    if (T.openMarks(t).length) return no(409, 'words to settle', '公開しないほうがよい言葉を、どうするか選ぶと、本文に足せます。');
    const checked = await make.reviewText(t, changesOf(t), { cfg, store: state.talkStore, io, log });
    if (checked.refuse) return no(...checked.refuse.slice(0, 3));
    const add = require('./talk-add');
    const c = { cfg, state, io };
    const marker = S.ADD_MARKER(t.id);
    await add.assertTrusted(t.issue, c);
    const { body } = await io.getIssueMeta(cfg.repo, t.issue, await io.readToken());
    const warn = body.includes(marker) ? '' : await add.writeBlock(t.issue, summaryText(t), marker, c, body);
    state.talkStore.put({ ...state.talkStore.get(t.id), ...T.pressed(t), way: 'design', summed: true });
    return { status: 200, body: { ok: true, ...(warn ? { warn } : {}) } };
}

/** `POST /talks/return` 設計に戻す */
const returnTalk = (ctx, body, deps = {}) => once(ctx, body, async (t) => {
    const { state } = ctx;
    if (!waysOf(t, state).design) return no(409, 'not returnable', 'いまは、作業を止めて設計することはできません。いまの様子を見てください。');
    if (body.text !== wayTexts(t, state).design) return no(409, 'the text has changed', 'GitHub に出る文が変わりました。いまの文を見て、もう一度押してください。');
    try { ret.stopEpic(ctx, t, itemOf(state, t.issue), extraOf(t, state)); } catch { return no(500, 'not stopped', '保存できなかったので、止められませんでした。もう一度押してください。'); }
    const limits = T.talkLimits(ctx.cfg.settings);
    // 合意の何が変わるかがまだ無ければ、AI に書いてもらう（D54）。GitHub に書けるのを待たずに頼む
    const kept = M.startSummary({ ...t, ...T.pressed(t), way: 'design' }, { now: ctx.cfg.now(), waiting: T.waitingCount(state.talkStore.list().filter((x) => x.id !== t.id)), limits });
    try { state.talkStore.put(kept); } catch { state.talkStore.remember(kept); }
    if (ctx.onChange) ctx.onChange();
    // ここからは書くだけ。だめでも、止めたことは変わらない。続きは巡回が書く
    try { await write.writeReturn({ ...ctx, deps: { ...ctx.deps, ...deps } }, t.issue); } catch (e) {
        ctx.log(`#${t.issue}: 設計に戻したことを書けない（次の巡回でやり直す）: ${make.reasonOf(e)}`);
        return { status: 200, body: { ok: true, warn: `#${t.issue} を止めました。GitHub にはまだ書けていないので、あとで自動で書きます。` } };
    }
    // GitHub ではもう閉じていた。止めは外れ、話も終わっている
    if (!state.returns[t.issue]) return { status: 200, body: { ok: true, warn: `#${t.issue} は GitHub で閉じていたので、何も書いていません。` } };
    if (!summaryText(kept)) return { status: 200, body: { ok: true } };
    let r;
    try { r = await putSummary(ctx, kept, toolsOf(deps)); } catch { r = no(502, 'not written', 'まとめを本文に足せませんでした。'); }
    return r.status === 200 ? r : { status: 200, body: { ok: true, warn: `#${t.issue} を止めました。${r.body.message}` } };
});

/** `POST /talks/summary` 止めたあとで、まとめを本文に足す。ほかの頼みのものも、足したら、設計に戻した頼みと一緒に片づく */
const addSummary = (ctx, body, deps = {}) => once(ctx, body, async (t) => {
    if (!canSum(t, ctx.state)) return no(409, ...CHANGED);
    if (body.text !== summaryText(t)) return no(409, 'the text has changed', 'GitHub に出る文が変わりました。いまの文を見て、もう一度押してください。');
    return putSummary(ctx, t, toolsOf(deps));
});

/** `POST /talks/go-on` 続きから動かす。話を消していても取り消せるよう、EPIC の番号で受ける */
async function goOn(ctx, body, deps = {}) {
    const { state, log } = ctx;
    const epic = body && body.issue;
    const rec = (state.returns || {})[epic];
    const item = itemOf(state, epic);
    if (!rec) return no(409, 'not returned', 'いまは止めていません。いまの様子を見てください。');
    if (!R.canUndo(rec, { design: (state.designs || {})[epic], turn: item && item.turn })) return no(409, 'design started', 'もう設計の相談が始まっているので、取り消せません。相談で合意すると、続きが動きます。');
    if (!undoable(state, rec, item)) return no(409, 'broken record', `止めた記録が壊れているので、自動では戻せません。${write.BROKEN_HOW}`);
    const going = state.returnGoing || (state.returnGoing = new Set());
    if (going.has(epic) || (state.talkMaking && state.talkMaking.has(rec.talk))) return no(409, 'already writing', 'いま GitHub に書いているところです。少し待ってください。');
    going.add(epic);
    try {
        await write.undoReturn({ ...ctx, deps: { ...ctx.deps, ...deps } }, epic);
        return { status: 200, body: { ok: true } };
    } catch (e) {
        log(`#${epic}: 続きから動かせない: ${make.reasonOf(e)}`);
        return no(502, 'not written', e.human || 'GitHub に書けなかったので、まだ止まっています。自動でもう一度書きます。');
    } finally { going.delete(epic); }
}

/** 別の小さなタスクにする（#6277）。新しいアイデアを置き、もとの頼みを終える。GitHub には、人間が新しいアイデアの所で押すまで書かない。返事の `open` は、画面が開く話 */
function separate({ cfg, state }, t) {
    const store = state.talkStore;
    const id = Small.separateId(t);
    if (!store.get(id)) store.put(Small.separateTalk(t, cfg.now()));
    store.put({ ...T.endTalk(t, 'done', cfg.now()), ...T.pressed(t), way: 'later', seenAt: t.seenAt || cfg.now(), result: { kind: 'small', talk: id } });
    return { status: 200, body: { ok: true, open: id, opened: talkView(store.get(id), cfg, false, state) } };
}

/** `POST /talks/later` あとの EPIC に入れる（小さなタスクでは、別の小さなタスクにする）。いまの作業は変えない */
const laterTalk = (ctx, body, deps = {}) => once(ctx, body, async (t) => {
    const { cfg, state, log } = ctx;
    const io = toolsOf({ enroll: ctx.enroll, ...deps });
    const store = state.talkStore;
    if (!waysOf(t, state).later) return no(409, 'not addable', 'いまは、選べません。いまの様子を見てください。');
    if (body.text !== wayTexts(t, state).later) return no(409, 'the text has changed', 'GitHub に出る文が変わりました。いまの文を見て、もう一度押してください。');
    if (smallOf(t, state)) return separate(ctx, t);
    if (T.openMarks(t).length) return no(409, 'words to settle', '公開しないほうがよい言葉を、どうするか選ぶと押せます。');
    let child = t.later || null;
    if (!child) {
        const checked = await make.reviewText(t, [requestOf(t), changesOf(t)].filter(Boolean).join('\n'), { cfg, store, io, log });
        if (checked.refuse) return no(...checked.refuse.slice(0, 3));
        // 見直しているあいだに、作っている AI へ渡ったかもしれない
        if (!waysOf(checked.t, state).later) return no(409, ...CHANGED);
        // 様子が変わると、文も変わる。見せていない文は出さない
        if (wayTexts(checked.t, state).later !== body.text) return no(409, ...CHANGED);
        const doc = laterIssue(checked.t, nowOf(checked.t, state));
        // 作る前に道を決める。作れたのに返事が届かなかったあとで「設計に戻す」も選ぶと、両方に入る
        t = store.put({ ...checked.t, ...T.pressed(checked.t), way: 'later' });
        const token = await io.botToken();
        child = await io.findMade({ ...t, id: laterId(t) }, cfg, io, token) || await io.createIssue(cfg.repo, { ...doc, labels: [AUTOPILOT_LABEL, SPEC_CHANGE_LABEL] }, token);
        t = store.put({ ...t, later: child });
    }
    const { followUpEpic } = await io.addToFollowUpEpic(t.issue, [child], cfg);
    const r = await io.enroll({ issue: t.issue, phase: 'implement', followUps: [{ number: followUpEpic, mode: 'epic' }, { number: child, mode: 'deferred' }] });
    if (r && r.failed && r.failed.length) throw new Error('enroll failed');
    store.put({ ...T.endTalk(t, 'done', cfg.now()), result: { kind: 'later', issue: child, epic: followUpEpic } });
    log(`#${t.issue}: 頼みを #${followUpEpic} の子 #${child} にした`);
    return { status: 200, body: { ok: true } };
});

module.exports = { smallOf, wayView, returnedView, summaryText, wayTexts, waysOf, returnTalk, addSummary, goOn, laterTalk };
