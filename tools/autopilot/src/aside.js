'use strict';
/**
 * aside.js — 作業机の「いまはやらない」の判断の純粋関数（#6033・EPIC #5985 の M10）。
 *
 * 外すのは Issue ではなく、**そのとき出ていた用**（D28・D39）。板・質問・タスクの控えから、いまの用を `種類#id` の鍵にして全部挙げ、
 * 記録にない用が 1 つでもあれば作業机に出す。優先度・「次に見る日」・待ちは鍵に入れない（変わっただけでは出し直さない）。
 * コンフリクトは別の理由（D5）なので、もとの用とは別の鍵にする。
 * 理由が重なっているもの（質問が開いていて、止まってもいる など）は、画面に出ていない理由も挙げる。片方が済んだだけで戻ってこないように。
 *
 * 何をするかの判断は human-action.js をそのまま使い、ここで決め直さない。I/O・`Date.now()` は持ち込まない（置き場は aside-io.js）。
 */
const { humanAction, epicHalted, latestPr, prFate, prApproved } = require('./human-action');
const { hostRowOf } = require('./monitor-host');
const { wantsHostThread } = require('./host-turn');
const { planNeed } = require('./human-plan');

/** 学びの行の鍵（Issue が無い）。ほかの行の鍵は Issue の番号 */
const LEARN_KEY = 'learn';
/** 話したこと（#6133）の鍵の形。話の id をそのまま使う */
const TALK_KEY_RE = /^t-[A-Za-z0-9-]{1,40}$/;
/** ホストの時刻は、ラベルとコメントのどちらから読めたかで少しずれる。このくらいのずれは同じ用とみなす */
const SAME_TIME_MS = 10 * 60_000;
/** 作業机に出さない Status */
const AWAY = ['Close', 'Done', 'Icebox'];

/** 待ち・印・コンフリクト・「答えたあと」を外した item。その下にある、もとの用を知るため */
const bare = (it) => ({
    ...it, turn: null, waiting: false, waitReason: null, hitlAnswered: null,
    labels: (it.labels || []).filter((l) => l !== '⏳ waiting' && l !== '🚀 after-release'),
    prs: (it.prs || []).map((p) => ({ ...p, mergeable: null })),
});

/**
 * 人間が AI に解消を頼めるコンフリクトの鍵。途中の相談の行は子のコンフリクトを指すので、自分の PR のときだけ。
 * 小さなタスクの行（care）は AI が自分で直すので、直せなかったときと、Approve ずみで始めないときだけ、人間の用になる（#6175）
 */
function conflictNeeds(it, ctx) {
    if (it.care) {
        const pr = latestPr(it.prs, 'OPEN');
        return pr && it.care.clash && (it.care.fix === 'failed' || prApproved(it, pr)) ? [`conflict#${pr.number}`] : [];
    }
    const a = humanAction({ ...bare(it), prs: it.prs || [] }, ctx);
    return a && a.act === 'resolve' && a.targets[0] === it.issue ? [`conflict#${latestPr(it.prs, 'OPEN').number}`] : [];
}

/** 🙋 の用の鍵（コンフリクトの下にある、もとの用） */
function hitlNeeds(it, ctx) {
    const x = bare(it);
    const a = humanAction(x, ctx);
    if (!a || !['check', 'answer', 'go', 'hand'].includes(a.kind)) return [];
    const pr = (latestPr(x.prs, 'OPEN') || {}).number || '';
    if (it.kind === 'Task') {
        const t = ctx.task;
        return [t ? `task#${t.state}:${t.run == null ? '' : t.run}` : 'task#'];
    }
    // マージせずに閉じたのは、レビューとは別の用（#6166）
    if (a.prClosed) return [`closed#${a.prClosed}`];
    if (a.epicPhase === 'before-delegate') return a.targets.map((n) => `start#${n}`);
    if (a.epicPhase === 'consult') return a.targets.map((n) => `consult#${n}`);
    // 止まったのは、確認とは別の用（#6067）
    if (it.status === 'Blocked') return ['blocked'];
    // AI が動けない EPIC は、🙋 を外しても同じ用（#6071）。下の鍵は 🙋 の有無で変わる材料（全部 OK の記録など）を見るので、先に決める
    if (epicHalted(it) || (it.aiStatus === 'Release Check' && it.status !== 'In Progress')) return [`check#${it.status}/${it.aiStatus || ''}`];
    if (it.aiStatus === 'Release Check') {
        // 確かめの回は、最後の印の時刻で見分ける。画面を見ていないあいだに AI が確かめ直した「次の回」に気づくため
        const m = it.releaseMerge;
        if (!m || !m.pr) return [`release#${ctx.markAt || ''}`];
        // 代わりの案が返ったのは、マージ待ちとは別の用（#6101）。分けておくと、版が変わって案が消えただけでは戻らない
        return [`merge#${m.pr}:${m.round || ''}`, ...(m.plan ? [`plan#${m.round || ''}:${m.plan}`] : [])];
    }
    if (a.proposalUrl) return ['proposal'];
    if (it.aiStatus === 'Awaiting Continuation') return ['continue'];
    if (a.epicPhase === 'final-check') return [`topic#${pr}`];
    if (it.status === 'Review') return [`review#${pr}`];
    // 「AI が確かめる」PR は、撮る前も撮ったあとも同じ「PR を見る」（#6121）
    if (it.status === 'DoD' && it.screenSort && it.screenSort.kind === 'ai') return [`review#${pr}`];
    if (it.status === 'DoD') return [`dod#${pr}`];
    // 人間の作業は、予定ごとに別の用（#6182）
    if (a.kind === 'hand') return [planNeed(it.humanPlan)];
    return [a.kind === 'answer' ? 'discuss' : a.kind === 'check' ? `check#${it.status}/${it.aiStatus || ''}` : a.kind];
}

/** 作る前の案（#6140）の用。待つあいだは AI の番で、届くか、めやすを過ぎると、別の用として戻ってくる */
const proposalNeeds = (p) => (p.phase === 'reading' ? [] : p.phase === 'late' ? [`talk-proposal-late#${p.try}`] : [`talk-proposal#${p.readAt || ''}`]);

/** 設計を待つ並びにいるだけの EPIC の用（#6137）。［あとで］で並びから外すための鍵 */
const DESIGN_QUEUE_NEED = 'design-queue#';
/** 設計の順番を待っているか。ほかの用（質問・確認）が来たら別の用なので、外したことは消えて戻ってくる */
const isQueued = (it) => (it.kind === 'EPIC' || Boolean(it.tracker)) && it.designBlock === it.issue && !(it.design && it.design.turn !== 'done')
    && !(it.turn && !it.turn.stale) && !['Close', 'Done'].includes(it.status);

/** ホストの結果が戻ったら、同じページでも別の用（#6139）。見ずに外したままにしない */
const hostBacks = (design) => (design.hosts || []).filter((h) => ['done', 'refused'].includes(h.state)).map((h) => `/h${h.n}`).join('');

/** 1 件の用。worker が走っているあいだは、決められないので null */
function itemNeeds(it, ctx) {
    const needs = deskNeedsOf(it, ctx);
    return needs && !needs.length && isQueued(it) ? [DESIGN_QUEUE_NEED] : needs;
}

/** 作業机の行になる用 */
function deskNeedsOf(it, ctx) {
    if (ctx.running.includes(it.issue)) return null;
    // 人間がマージしたら、片づけを待つだけで用は無い（#6166）。EPIC はリリース確認の段だけなので、設計中とは重ならない
    if (prFate(it).state === 'merged') return [];
    // モニターから頼んだ設計（#6126）。Icebox のままでも作業机に出る
    const design = it.design && it.design.turn !== 'done' && !['Close', 'Done'].includes(it.status) ? it.design : null;
    if (AWAY.includes(it.status) && !design && !(it.designAhead && it.designAhead.human)) return [];
    // 案だけを頼んだ設計（#6141）。できた案
    const ahead = it.designAhead && it.designAhead.human && !['Close', 'Done'].includes(it.status) ? it.designAhead : null;
    const q = ctx.open.find((x) => x.issue === it.issue) || null;
    const host = hostRowOf(it, q && q.assist && q.assist.kind === 'host' ? q : null);
    if (host && host.state === 'working') return [];
    const turn = it.turn || null;
    const closing = it.epicCloseOffer && it.epicCloseOffer.pr;
    const out = [];
    if (host) {
        out.push(host.state === 'review' ? `host-review#${host.pr || ''}` : host.state === 'stopped' ? `host:${host.kind}#${host.at || ''}` : `host-${host.state}#${host.movedAt || ''}`);
    }
    if (q) out.push(`question#${q.round == null ? '' : q.round}:${q.askedAt ? Date.parse(q.askedAt) : ''}`);
    // 設計中は、ほかの用の行が出ない。次の回の案は、別の用
    if (design) return design.turn === 'human' ? [...out, `design-${design.again ? 'stopped' : design.stage}#${design.run}${hostBacks(design)}`] : out;
    if (ahead) return [...out, `design-ahead-ready#${ahead.run}`];
    // AI が確かめ中・直し中のあいだは、確かめる用は無い（済んで戻ってくるのは次の回）。開いている質問の行は、そのあいだも出ている
    if (turn && !turn.stale && !closing && ['checking', 'fixing'].includes(turn.state)) return out;
    if (turn && turn.state === 'asking') out.push(`asking#${turn.at || ''}`);
    else if (turn && turn.stale) out.push(`stalled-${turn.state}#${turn.at || ''}`);
    if (closing) return [...out, `close#${closing}`];
    const halted = epicHalted(it);
    if (it.releaseHandover && it.status === 'In Progress' && !it.hitl && !halted) return it.releaseHandover.stale ? [...out, `handover#${it.releaseHandover.at || ''}`] : out;
    // 画面を撮る段が止まっているかもしれない（#6118）
    if (!it.hitl && it.shotStale) return [...out, `shoot#${(latestPr(it.prs, 'OPEN') || {}).number || ''}`];
    // 送った言葉に返事が無いまま止まっている（#6079）。残りが変われば、別の用
    if (!it.hitl && !halted && it.status !== 'Backlog' && it.releaseReply && it.releaseReply.stale) return [...out, `reply#${it.releaseReply.round}:${it.releaseReply.left.join(',')}`];
    return it.hitl || halted ? out.concat(conflictNeeds(it, ctx), hitlNeeds(it, ctx)) : out;
}

/**
 * 板に出ている Issue ごとの、いまの用。
 * @param {object} board { items, running: [{issue}], monitorQuestions, humanWait }
 * @param {object} [x] { tasks: GET /tasks, turnMarks: Map（issue → 最後の印）, marksRead: 印を読めているか（無いことと、読めていないことを分ける）, learn: {action, number}（学びの次の一手。読めていなければ null）, talks: 話したこと（`phase` つき） }
 * @returns {Object<string, string[]|null>} null は「いまは決められない」。鍵は Issue の番号・{@link LEARN_KEY}・話の id
 */
function boardNeeds(board, x = {}) {
    const items = (board.items || []).filter(Boolean);
    const running = (board.running || []).map((r) => r.issue);
    const open = (board.monitorQuestions || []).filter((q) => q && q.status !== 'answered');
    const delegate = Object.fromEntries((board.humanWait || []).filter(Boolean).map((h) => [h.issue, h.delegate]));
    const taskOf = Object.fromEntries(((x.tasks && x.tasks.issues) || []).map((t) => [t.issue, t]));
    const all = items.map((it) => (delegate[it.issue] ? { ...it, delegate: delegate[it.issue] } : it));
    const kidsOf = {};
    for (const it of all) if (it.parent && it.parent.number != null) (kidsOf[it.parent.number] = kidsOf[it.parent.number] || []).push(it);
    const out = {};
    for (const it of all) {
        const mark = x.turnMarks && x.turnMarks.get(it.issue);
        out[it.issue] = itemNeeds(it, {
            running, open, kids: kidsOf[it.issue] || [], kidsOf, task: taskOf[it.issue] || null, markAt: mark ? mark.at : x.marksRead ? 'none' : null,
            questions: open.map((q) => q.issue).filter((n) => n !== it.issue),
        });
    }
    // 定期タスクの用意ができて、最後に人間かホストがすること（#6138）。いちばん新しい回で見分けるので、次の用意ができたら戻ってくる
    for (const t of Object.values(taskOf)) {
        const rows = (t.lasts && t.lasts.rows) || [];
        if (rows.length && out[t.issue]) out[t.issue] = [...out[t.issue], `task-last#${rows[0].run}`];
    }
    // 話したこと: めやすを過ぎた（何回めか）・読み終わって人間が決める。作業机に出す行（monitor-talk.js の talkDeskRow）と同じもの
    for (const t of x.talks || []) out[t.id] = t.phase === 'late' ? [`talk-late#${t.try}`] : t.phase !== 'read' ? [] : t.proposal ? proposalNeeds(t.proposal) : [`talk-read#${t.readAt || ''}`];
    const learn = x.learn;
    out[LEARN_KEY] = !learn || ['creating', 'reviewing', 'merging'].includes(learn.action) ? null
        : ['create', 'merge'].includes(learn.action) ? [`learn-${learn.action}#${learn.number || ''}`] : [];
    return out;
}

/**
 * いまの用 now が、外したときの用 rec と同じか。id を読めていないもの（起動したばかり など）は、種類が同じなら同じとみなし、急に出さない。
 * いま印が無い（none）のも同じ。印は消えないので、前に見た印が、読める範囲（更新の新しい 10 件のコメント）の外に出ただけ。
 */
function sameNeed(now, rec) {
    if (now === rec) return true;
    const [ha, ia] = now.split('#');
    const [hb, ib] = rec.split('#');
    if (ha !== hb) return false;
    if (!ia || !ib || ia === 'none') return true;
    return ha.startsWith('host:') && Math.abs(Number(ia) - Number(ib)) < SAME_TIME_MS;
}
const covered = (need, recs) => recs.some((r) => sameNeed(need, r));

/** 鍵の形。Issue の番号は数、学びと話したことは文字 */
const keyOf = (k) => (k === LEARN_KEY || TALK_KEY_RE.test(k) ? k : Number(k));

/**
 * いま「いまはやらない」に出す鍵。
 * @param {Object<string, {needs:string[], at:number}>} store 外した記録
 * @param {object} needs {@link boardNeeds} の結果
 * @returns {Array<number|string>}
 */
function asideKeys(store, needs) {
    return Object.keys(store || {}).filter((k) => needs[k] && needs[k].length && needs[k].every((n) => covered(n, store[k].needs))).map(keyOf);
}

/** 外した記録を足す。needs が無ければ外す（戻す） */
function putAside(store, key, needs, now) {
    const next = { ...store };
    delete next[key];
    return needs ? { ...next, [key]: { needs: [...needs], at: now } } : next;
}

/**
 * 済んだ用を記録から除く。変わらなければ同じものを返す。板を正しく読めたときだけ呼ぶ。
 * @param {object} store
 * @param {object} board
 * @param {object} needs
 * @returns {object}
 */
function pruneAside(store, board, needs) {
    const byIssue = new Map((board.items || []).map((it) => [it.issue, it]));
    const asked = new Set((board.monitorQuestions || []).filter((q) => q.status !== 'answered').map((q) => q.issue));
    const next = {};
    let changed = false;
    for (const [k, rec] of Object.entries(store)) {
        const now = k in needs ? needs[k] : [];
        if (now === null) { next[k] = rec; continue; }
        const it = byIssue.get(Number(k));
        // ホストの様子（会話）を読めなかったら host は空になる。済んだとは言えないので残す
        const unread = Boolean(it && !AWAY.includes(it.status) && !it.host && wantsHostThread(it, asked.has(it.issue)));
        // GitHub がコンフリクトを計算しなおしているあいだ（UNKNOWN）は、解けたとは言えない
        const pr = it && latestPr(it.prs, 'OPEN');
        const unsure = pr && pr.mergeable !== 'MERGEABLE' ? `conflict#${pr.number}` : null;
        const keep = rec.needs.filter((r) => now.some((n) => sameNeed(n, r)) || (unread && r.startsWith('host')) || (now.length && r === unsure));
        if (keep.length !== rec.needs.length) changed = true;
        if (keep.length) next[k] = keep.length === rec.needs.length ? rec : { ...rec, needs: keep };
    }
    return changed ? next : store;
}

module.exports = { LEARN_KEY, TALK_KEY_RE, DESIGN_QUEUE_NEED, boardNeeds, sameNeed, asideKeys, putAside, pruneAside };
