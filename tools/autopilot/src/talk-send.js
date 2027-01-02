'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-send.js — 「新しいアイデアを話す」で話した言葉を、いまの作業に送る所の判断の純粋関数（#6275・EPIC #6098 の H16）。
 *
 * 送ると、同じ 1 件が作業の所の話（`purpose: 'work'`）に変わる。写しを作らないので、めやす・印・消す・言い直すが 2 か所で食い違わない。
 * そこから先は、その作業の所で「聞く・頼む」を押したのと同じに動く（D34。talk-work.js・talk-fix.js）。作業は止めない。
 * 様子の見分けは talk-similar.js、話す所の決め方は受け口の `placeOf` を使い、別に作らない。I/O・時計を持ち込まない。
 */
const T = require('./talk');
const { talkPlace, talkFieldDefs } = require('./monitor-talk');
const { workPlace, workTalks } = require('./monitor-work');
const { isEpicLike } = require('./epic-design-gate');
const { epicState, smallState } = require('./talk-similar');

const isSendPlace = (t) => (talkPlace(t) || {}).kind === 'send';

/**
 * 送る先の候補（画面に出す形）。ほかの種類のときは null。
 * @param {object} t
 * @param {{items:object[], finished?:object[], talks:object[], placeOf:Function}} o placeOf は、番号から話す所を決める（talk-io.js）
 * @returns {{first:object[], others:object[]}|null} first は AI が当てたもの、others はほかの作業。
 *   1 つは `{issue, to, title, label, spokeAt}`（to は送るときの番号。子を当てたら子のまま。spokeAt は、そこで前に話した時刻）
 */
function sendRows(t, { items, finished = [], talks, placeOf }) {
    if (t.state !== 'read' || !isSendPlace(t)) return null;
    const row = (issue, to, title) => {
        const it = items.find((x) => x && x.issue === issue);
        const at = workTalks(talks, issue);
        const spoke = [...at.idea, ...at.here].map((x) => x.at);
        return { issue, to, title, spokeAt: spoke.length ? Math.max(...spoke) : null,
            label: it ? (isEpicLike(it) ? epicState(it) : smallState(it)).label : finished.some((x) => x.issue === issue) ? '済み' : 'いまの様子は分かりません' };
    };
    const first = [];
    for (const n of (t.reply && t.reply.targets) || []) {
        // PR の番号で話していることがある。持ち主の作業にする
        const owner = items.find((x) => x && (x.prs || []).some((p) => p.number === n));
        const to = owner ? owner.issue : n;
        const place = placeOf(to);
        if (place.ok && !first.some((x) => x.issue === place.issue)) first.push(row(place.issue, to, place.title));
    }
    const others = items.filter((x) => x && x.kind !== 'Task' && !['Done', 'Close'].includes(x.status) && workPlace(items, x.issue).issue === x.issue && !first.some((y) => y.issue === x.issue))
        .map((x) => row(x.issue, x.issue, x.title || '')).sort((a, b) => (b.spokeAt || 0) - (a.spokeAt || 0) || b.issue - a.issue);
    return { first, others };
}

/**
 * ここから送ってよいか。「いまの作業に送る」のときはどの作業へも、ほかの種類では、合意ずみの似た EPIC（near の `send`）にだけ（k10）。
 * @returns {string|null} 送れないわけ
 */
function sendRefusal(t, issue, near) {
    if (t.purpose === 'work') return 'もう、作業の所の話になっています。';
    if (t.creating || t.adding) return '前に GitHub に書く途中で止まっています。もう一度押して続けるか、やめてください。';
    if (isSendPlace(t) || near.some((x) => x.send && x.issue === issue)) return null;
    return '種類を「いまの作業に送る」に替えると、送れます。';
}

/** 送る言葉。人間が書いた欄・選んだ案は、送ると見えなくなるので、話した言葉のうしろに足す。AI の案は足さない */
function wordsToSend(t) {
    const place = talkPlace(t);
    const was = (t.picked && t.picked.was) || place;
    const mine = t.fields || {};
    const lines = talkFieldDefs(was.kind, was.form).filter(([name]) => (mine[name] || '').trim()).map(([name, label]) => `${label}: ${mine[name].trim()}`);
    return [t.text.trim(), ...(t.chosen ? [`選んだ案: ${t.chosen.title}。${t.chosen.what}`] : []), ...lines].filter(Boolean).join('\n\n');
}

/**
 * 作業の所の話に変える。印・答えたこと・分けた印・画像は残す。見分けていた AI の返事は、あとから来ても使わない（`since`）。
 * @param {object} t
 * @param {{issue:number, about:(number|null), size:(string|undefined)}} place
 * @param {{now:number, waiting:number, limits:object}} c
 */
function sendTo(t, place, { now, waiting, limits }) {
    const { inquiry: _i, paste: _p, proposal: _r, proposed: _d, chosen: _c, first: _f, opening: _o, searched: _s, seen: _n, seenAt: _a, notes: _t, similar: _m, repliedTry: _y, ...rest } = t;
    const no = t.try + 1;
    return {
        ...rest, ...T.pressed(t), purpose: 'work', issue: place.issue, ...(place.about ? { about: place.about } : {}), ...(place.size ? { size: place.size } : {}), text: wordsToSend(t),
        at: now, state: 'reading', try: no, since: no, askedAt: now, etaAt: now + T.etaMinutes(waiting, limits) * 60_000, error: null, readAt: null, reply: null,
        picked: null, fields: {}, unknown: [], publish: [], sent: { at: t.at },
    };
}

module.exports = { sendRows, sendRefusal, sendTo };
