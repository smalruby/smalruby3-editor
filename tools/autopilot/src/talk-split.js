'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-split.js — 頼みが 2 つ以上の話を、1 つずつ別のアイデアに分ける純粋関数（#6140・EPIC #6013 の H17・D35）。
 *
 * 分けたものの `text` は、その分の言葉だけ。公開される文・AI に渡す材料は `text` から作るので、ホストに回した分がほかから公開されない。
 * もとの言葉の全部は `split.whole` に写し、画面に見せるだけにする（もとのものを消しても見える）。
 * 片方をやめた・消した・作ったときに、もう片方がどうなるかの表は `docs/autopilot/talk.md` の「分ける」。I/O・時計を持ち込まない。
 */
const T = require('./talk');
const { talkPlace, talkPlaceWords, talkState, talkText } = require('./monitor-talk');

/**
 * 分ける。分けられる様子でなければ null。
 * @param {object} t 分ける話
 * @param {number} now
 * @param {{waiting:number, limits:object}} [eta] 質問があったときに調べ始める、めやすの材料
 * @returns {{children:object[], parent:object}|null} children の id は決まった形なので、途中で止まって押し直しても増えない
 */
function splitTalks(t, now, eta) {
    if (t.state !== 'read' || (talkPlace(t) || {}).kind !== 'split') return null;
    // どの分のことか書かれていない、読まなかった外の人の番号。落とさずに、全部に引きつぐ（D32）
    const told = new Set(t.reply.parts.flatMap((p) => (p.reply ? p.reply.outside : [])));
    const untold = (t.reply.outside || []).filter((n) => !told.has(n));
    let asked = 0;
    const children = t.reply.parts.map((p, i) => {
        // 前の版の返事には、1 つずつの欄が無い
        const reply = p.reply || T.checkReply({ kind: p.kind, title: p.title, ...(T.MAKE_KINDS.includes(p.kind) ? { fields: Object.fromEntries(T.FIELDS[p.kind === 'task' ? 'task' : 'story'].map((k) => [k, null])) } : {}) }).reply;
        const similar = [...reply.similar, ...t.reply.similar.filter((x) => !reply.similar.some((y) => (x.issue ? y.issue === x.issue : y.talk === x.talk)))];
        // まだ決めていない印は、この分に出てくるものだけ。決めたものは全部（あとで同じ言葉を書いたとき、もう一度聞かない）
        const mine = `${p.text}\n${Object.values({ title: reply.title, ...reply.fields, last: reply.last && reply.last.what }).filter(Boolean).join('\n')}`;
        const base = T.newTalk({ id: `${t.id}-${i + 1}`, text: p.text, images: t.images, issue: t.issue, purpose: t.purpose }, { now, waiting: 0, limits: T.DEFAULT_TALK_LIMITS });
        const child = T.settleInquiry({
            // 見分けは済んでいるので、読むめやすは残さない（残すと、調べるめやすがそれになる）
            ...base, etaAt: now, state: 'read', readAt: now, reply: { ...reply, similar, outside: [...new Set([...reply.outside, ...untold])] }, marks: (t.marks || []).filter((m) => m.state !== 'open' || mine.includes(m.words)),
            ...(t.searched === undefined ? {} : { searched: t.searched }), ...(t.seen ? { seen: t.seen } : {}), ...(t.answers ? { answers: t.answers } : {}),
            split: { from: t.id, n: i + 1, of: t.reply.parts.length, whole: talkText(t), after: p.after },
        }, now, eta && { ...eta, waiting: eta.waiting + asked });
        if (child.inquiry) asked++;
        return T.withPaste(child);
    });
    return { children, parent: { ...T.endTalk(t, 'done', now), result: { kind: 'split', talks: children.map((c) => c.id) } } };
}

const madeOf = (t) => t.made || (t.result && t.result.issue ? t.result : null);

/** 順番の元。分けたものが答えたあとにもう一度分かれて、自分の順番が無ければ、はじめに分けたときの順番を引きつぐ */
function orderOf(t, talks) {
    const up = t.split.after ? null : talks.find((x) => x.id === t.split.from);
    return up && up.split ? orderOf(up, talks) : t.split;
}

/** 先に済ませる分が、いまどうなっているか。番号があるときだけ、公開される文に順番を書く */
function afterOf(t, talks) {
    const { from, after } = orderOf(t, talks);
    if (!after) return { afterIssue: null, afterNote: '' };
    const no = (note) => ({ afterIssue: null, afterNote: `${after} つめのあとで、という頼みです。${note}` });
    const waits = ['epic', 'small'].includes((talkPlace(t) || {}).kind);
    const o = talks.find((x) => x.id === `${from}-${after}`);
    if (!o) return no(`${after} つめは、もうありません。待たずに進みます。`);
    // 聞いたことに答えて、読み直しているあいだ
    if (!talkPlace(t)) return no('種類が決まると、待つかどうかも決まります。');
    if (!waits) return no('この種類では、autopilot は順番を待ちません。');
    if (o.purpose === 'work') return no(`${after} つめは #${o.issue} に送ったので、autopilot は順番を待ちません。`);
    const made = madeOf(o);
    // 定期タスクはくり返すので、閉じるのを待つと、ずっと始まらない
    if (made && made.kind !== 'task') return { afterIssue: made.issue, afterNote: `${after} つめ（#${made.issue}）が済んでから始まります。` };
    if (T.ENDS.includes(o.state)) return no(`${after} つめは「${talkState(o).label}」なので、autopilot は順番を待ちません。`);
    return no(`先に ${after} つめを GitHub に出すと、それが済むまで待つようになります。こちらを先に作ると、待たずに進みます。`);
}

/**
 * 画面に足すもの: いっしょに分けたものの一覧と、順番。分けたことが無ければ空。
 * @param {object} t
 * @param {object[]} talks
 * @returns {{family?:{id:string, n:number, title:string, label:string, state:string, issue:(number|null)}[], afterIssue?:(number|null), afterNote?:string}}
 */
function familyOf(t, talks) {
    // 分けたものがもう一度分かれたら、そこから分けた先を見せる
    const from = T.isSplit(t) ? t.id : t.split ? t.split.from : null;
    if (!from) return {};
    const family = talks.filter((x) => x.split && x.split.from === from).sort((a, b) => a.split.n - b.split.n).map((x) => ({
        id: x.id, n: x.split.n, title: (x.reply && x.reply.title) || talkText(x).slice(0, 80),
        // 聞いたことに答えて、読み直しているあいだは決まっていない
        label: x.purpose === 'work' ? `#${x.issue} に送りました` : talkPlace(x) ? talkPlaceWords(talkPlace(x)).label : '種類はこれから', state: talkState(x).label, issue: (madeOf(x) || {}).issue || null,
    }));
    return { family, ...(t.split && !T.isSplit(t) && t.purpose !== 'work' ? afterOf(t, talks) : {}) };
}

module.exports = { splitTalks, familyOf };
