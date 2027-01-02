'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-fix.js — 作業の所で頼まれたこと（talk-work.js）を、作っている AI が作業の切れ目で直すまでの判断の純粋関数（#6274・EPIC #6098）。
 *
 * 走っている worker は止めない。次にその作業の枝で動く worker（{@link FIX_PHASES}）に渡し、結果ファイルの `talkReplies` で返事を受ける。
 * だれに渡すかは {@link fixRoute} の 1 か所で決める。人間が GitHub で止めたものは動かさない（D96）。I/O は talk-fix-io.js。
 */
const T = require('./talk');
const { isEpicLike } = require('./epic-design-gate');
const { epicState } = require('./talk-similar');
const { TALK_MARKER_PREFIX } = require('./talk-public');
const { HITL_LABEL } = require('./phases');

/** 頼みを渡す段。どれも、その作業の枝で直して push する */
const FIX_PHASES = Object.freeze(['implement', 'review', 'address-review']);
/** worker が返す種類。直した・聞かれたことに答えた・合意が変わるので直していない・直せない */
const DIDS = Object.freeze(['fixed', 'answered', 'changes', 'not-fixed']);
const SAID_MAX = 1000;
/** 返事の無い回がこれだけ続いたら、渡し続けずに人間の番に出す */
const MISSES_MAX = 2;
const MIN_MS = 60_000;

const isOver = (it) => it.status === 'Done' || it.status === 'Close';
const isHitl = (it) => Boolean(it.hitl || it.hitlLabel || (it.labels || []).includes(HITL_LABEL));
/** 直すか答えるのを待つ話か。設計に戻す・あとの EPIC に入れると決めたもの（way・#6276）は、直さない */
const wantsFix = (t) => t.purpose === 'work' && !T.ENDS.includes(t.state) && !t.picked && !t.way && Boolean(t.reply) && ['request', 'maker'].includes(t.reply.kind);

/** 待ち始める。`etaAt` は直すめやす（答えのめやすとは別・talkLimits の fixMinutes） */
const newFix = (t, now, limits) => ({ state: t.reply.fits === false ? 'changes' : 'waiting', add: false, try: 1, misses: 0, askedAt: now, etaAt: now + limits.fixMinutes * MIN_MS, error: null, to: null, child: null });
/** この欄ができる前からある頼みも、直すのを待つものにする */
const adoptFix = (t, now, limits) => (wantsFix(t) && !t.fix ? { ...t, fix: newFix(t, now, limits) } : t);

const hold = (why) => ({ to: 'hold', why });
const none = (why) => ({ to: 'none', why });

/** 1 つの作業（EPIC の子か小さなタスク）に渡せるか。小さなタスクのフォローアップにも親はあるので、子かは呼ぶ側が渡す */
function workerRoute(it, t, isChild) {
    const gate = it.status === 'Review' || it.status === 'DoD';
    // 小さなタスクで 🙋 が外れていれば、人間が差し戻したところ。次に動く address-review に渡す（引き戻すと、差し戻しを読まずに確かめの番へ戻ってしまう）
    const sentBack = gate && !isChild && !isHitl(it) && it.aiStatus !== 'Running DoD';
    const checking = !sentBack && (gate || it.aiStatus === 'Running DoD');
    // 子の 🙋 と、確かめの番でない 🙋 は、人間が止めているか人間の用（D96）
    if (['Blocked', 'Icebox'].includes(it.status) || it.aiStatus === 'Discussing' || (isHitl(it) && (isChild || !gate))) return hold(`#${it.issue} は GitHub で止まっています`);
    if (checking && t.reply.kind === 'maker') return none(`#${it.issue} を作っていた AI は、もう手を離れています`);
    return { to: 'worker', issue: it.issue, pull: checking };
}

/**
 * だれが直すか。
 * @param {object} t
 * @param {{items:object[], finished?:object[], talks?:object[]}} o 板の item・マージして板から外れたもの・話の全部（直しの子に合流するため）
 * @returns {{to:'worker', issue:number, pull:boolean}|{to:'child'|'add'}|{to:'hold'|'none', why:string}}
 *   worker の pull は、確かめの番からレビューの段へ引き戻すか。child は直しの子を作る。add は設計待ちの本文に足す（人間が押す）。none は直す人がいない
 */
function fixRoute(t, { items, finished = [], talks = [] }) {
    const find = (n) => (items || []).find((x) => x && x.issue === n) || null;
    const gone = (n) => finished.some((x) => x.issue === n);
    const place = find(t.issue);
    if (!place) return gone(t.issue) ? none(`#${t.issue} はもう済んでいます`) : hold(`#${t.issue} は、いまの一覧にありません`);
    const over = () => none(`#${t.issue} はもう済んでいます`);
    if (place.returned === place.issue && place.returnedSmall) return hold(`#${t.issue} を EPIC にしたので、合意するまで待ちます`);
    if (!isEpicLike(place)) return isOver(place) ? over() : workerRoute(place, t, false);
    if (isOver(place)) return over();
    if (place.returned) return hold(`#${t.issue} は設計に戻したので、合意しなおすまで待ちます`);
    if (epicState(place).can) return { to: 'add' };
    const ofEpic = (n) => { const x = n ? find(n) : null; return x && x.parent && x.parent.number === t.issue ? x : null; };
    const own = ofEpic(t.about) || (find(t.about) && find(t.about).parent ? find(t.about) : null) || ofEpic(t.reply.child);
    if (own && !isOver(own)) return workerRoute(own, t, true);
    if (t.reply.kind === 'maker') return none('作っていた AI は、もう終わっています');
    if (!(place.subIssues && place.subIssues.total > 0)) return hold(`#${t.issue} を分けるのを待っています`);
    if (place.status !== 'In Progress') return hold(`#${t.issue} は GitHub で止まっています`);
    const made = [t, ...talks.filter((x) => x.purpose === 'work' && x.issue === t.issue)].filter((x) => x.fix && x.fix.child);
    const open = made.map((x) => find(x.fix.child)).find((x) => x && !isOver(x));
    if (open) return workerRoute(open, t, true);
    // 一覧に無い子は、作ったばかりか、済んで外れたもの。一度でも一覧で見たもの・頼みが済んだものは、外れたとみなす
    return made.some((x) => wantsFix(x) && !x.fix.seen && !find(x.fix.child)) ? hold('直す作業を、作ったところです') : { to: 'child' };
}

/** 決まった先を話に写す（画面の様子に使う）。変わらなければ同じものを返す */
function placeFix(t, route) {
    if (!t.fix) return t;
    const add = route.to === 'add';
    const error = route.to === 'none' && t.fix.state === 'waiting' ? route.why : t.fix.error;
    return add === t.fix.add && error === t.fix.error ? t : { ...t, ...T.pressed(t), fix: { ...t.fix, add, error } };
}

/** 直しの子を一覧で見たことを残す。見たあとで一覧から消えたら、済んだか閉じたもの */
const sawChild = (t, items) => (t.fix && t.fix.child && !t.fix.seen && (items || []).some((x) => x && x.issue === t.fix.child) ? { ...t, fix: { ...t.fix, seen: true } } : t);

/** worker に渡した */
const giveFix = (t, issue) => ({ ...t, fix: { ...t.fix, state: 'given', to: issue } });
/** 渡してよいか。公開しない言葉の印は、GitHub に書くときだけ止める（D53）ので、ここでは見ない */
const canGiveFix = (t) => wantsFix(t) && Boolean(t.fix) && !t.fix.add && !t.fix.error && ['waiting', 'given'].includes(t.fix.state);

/**
 * worker が終わった。返事があれば付け、無ければ待ちに戻す。
 * 人間が先にホストに貼る文にしていても、「直しました」は受け取る（人間が同じことをもう一度頼まないように）。
 * @param {object} t
 * @param {{did:string, text:string}|null} r
 * @param {{issue:number, now:number, finished?:boolean}} o finished は、worker が最後まで終えたか（失敗・止めた回は、返事の無い回に数えない）
 */
function settleFix(t, r, { issue, now, finished }) {
    if (!t.fix || t.fix.state !== 'given' || t.fix.to !== issue || T.ENDS.includes(t.state)) return t;
    if (t.way === 'design') return require('./talk-summary').keepLate(t, r);
    if (!r) {
        const misses = t.fix.misses + (finished ? 1 : 0);
        return { ...t, fix: { ...t.fix, state: 'waiting', to: null, misses, error: misses >= MISSES_MAX ? '作っている AI から、返事がありませんでした' : null } };
    }
    // 新しい答えとして、もう一度知らせる
    const told = { ...t, readAt: now, seenAt: null };
    if (r.did === 'changes') return { ...told, ...T.pressed(t), reply: { ...t.reply, fits: false, changes: r.text }, fix: { ...t.fix, state: 'changes', to: null } };
    if (r.did === 'not-fixed') return { ...told, ...T.pressed(t), fix: { ...t.fix, state: 'waiting', to: null, error: r.text } };
    return { ...T.endTalk(told, 'done', now), fix: { ...t.fix, state: 'done', did: r.did, said: r.text, at: now }, result: r.did === 'fixed' ? { kind: 'fixed', by: issue } : { kind: 'answer' } };
}

/**
 * めやすを過ぎた・直せなかった頼みを、もう一度頼む。渡してある worker がまだ動いていれば、めやすだけを延ばす（2 回直させない）。
 * 直しの子が一度も一覧に出ていなければ、作り直せるように外す（開いていれば、作る前に目印で見つかる）。
 */
function askFixAgain(t, now, limits) {
    if (!t.fix || T.talkPhase(t, now) !== 'late' || t.state !== 'read') return null;
    return { ...t, ...T.pressed(t), fix: { ...t.fix, try: t.fix.try + 1, misses: 0, askedAt: now, etaAt: now + limits.fixMinutes * MIN_MS, error: null, child: t.fix.error || (t.fix.state !== 'given' && !t.fix.seen) ? null : t.fix.child } };
}

/** 結果ファイルの `talkReplies` を読む。形の悪いものだけを捨て、結果の全体は生かす */
function readTalkReplies(raw) {
    return (Array.isArray(raw) ? raw : []).filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && DIDS.includes(x.did) && typeof x.text === 'string' && x.text.trim())
        .map((x) => ({ id: x.id, did: x.did, text: x.text.trim().slice(0, SAID_MAX) }));
}

/** GitHub に出す 1 行。隠れた文・目印・知らせを作らせない */
const safeLine = (s) => String(s).replace(/\s+/g, ' ').replace(/</g, '＜').replace(/@/g, '＠').trim();

/**
 * 直しの子の題と本文。人間の言葉は入れない（中身は、着手する worker に別に渡る）。
 * @param {object} t
 * @param {{epic:number, base:string, words:(string|null)}} o words は、公開してよいと確かめた AI の言い直し。確かめられなければ null
 */
function fixChild(t, { epic, base, words }) {
    const what = words ? safeLine(words) : '';
    return {
        title: `fix: ${what ? Array.from(what).slice(0, 80).join('') : `#${epic} の所で頼まれたことを直す`}`,
        body: [`${TALK_MARKER_PREFIX}${t.id} -->`, `autopilot-base: ${base}`, '', '## すること', '',
            `#${epic} について、人間がモニターで頼んだことを直す。合意した内容（#${epic} の本文）の中に収まるものだけを直す。`,
            ...(t.redone ? ['', `#${epic} は設計しなおしたので、合意した内容が変わっている。いまある子と、できている所を確かめ、足りない所だけを作る。`] : []), ...(what ? ['', `- ${what}`] : []), '',
            '頼みの言葉は公開していない。着手する worker には、起動のときに別のファイルで渡る。', '', `Refs #${epic}`, ''].join('\n'),
    };
}

module.exports = { FIX_PHASES, DIDS, wantsFix, newFix, adoptFix, fixRoute, placeFix, sawChild, giveFix, canGiveFix, settleFix, askFixAgain, readTalkReplies, fixChild };
