'use strict';
/**
 * answer-draft.js — 質問への答えの書きかけと、1 回だけ届ける決まりの純粋関数（#6129・J7〜J9）。
 *
 * Mac のモニターと iPhone が同じ関数を使う（`ANSWER_CLIENT_FNS` を `fn.toString()` で埋め込むので、
 * モジュールの外を参照しない）。daemon 側の受け口は monitor-answers.js。
 *
 * 書きかけ 1 件: `{issue, round, id, pending, carried, items: {q: {key, note, wrote, at}}}`
 * - `id`: 送る中身ごとの乱数。書き直すと新しくなる。daemon は届いた id を覚え、同じものを 2 度届けない。
 * - `pending`: 人間が［答えて、先へ進める］を押したが、届いたと分かっていない。
 * - `wrote`: 手元の時計で、最後に選んだ・書いた時刻。
 * - `at`: daemon からもらった印（daemon の時計）。まだ写していないあいだは null。端末どうしの時計は比べない。
 */

const DEFAULT_KEEP_DELIVERED_DAYS = 30;

/** 届いた番号を覚えておく長さ（切れたままの iPhone が、あとでつながったときに当てるため） */
function keepDeliveredMs(settings) {
    const v = settings && settings.keepDeliveredDays;
    return (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : DEFAULT_KEEP_DELIVERED_DAYS) * 86400000;
}

/** 答えの中身が同じか（前後の空白は数えない。daemon は空白を落として持つ） */
function sameAnswer(a, b) {
    return (a.key || null) === (b.key || null) && String(a.note || '').trim() === String(b.note || '').trim();
}

/** 選んでいない・書いていない答えか */
function emptyAnswer(a) {
    return !a || (!a.key && !String(a.note || '').trim());
}

/** 書きかけの言葉（選んだものは入れない） */
function draftWords(d) {
    return Object.values((d && d.items) || {}).map((x) => String(x.note || '').trim()).filter(Boolean);
}

/** 最後に選んだ・書いた時刻（10 分はここから数える・D22） */
function wroteAt(d) {
    return Object.values((d && d.items) || {}).reduce((m, x) => Math.max(m, x.wrote || 0), 0);
}

/** 選ぶ・書く。中身が変わるので、番号も新しくし、送る予定も取り消す */
function writeAnswer(d, q, change, now, id) {
    const before = d.items[q] || { key: null, note: '' };
    return { ...d, id, pending: false, items: { ...d.items, [q]: { ...before, ...change, wrote: now, at: null } } };
}

/** 前の質問への言葉を、新しい質問の欄に足す。選んだものは足さない（D20）。既にある言葉は 2 度足さない */
function carryWords(items, old, questions, now) {
    const ids = (questions || []).map((q) => q.id);
    const out = { ...items };
    if (!ids.length) return out;
    for (const [q, x] of Object.entries(old || {})) {
        const words = String((x && x.note) || '').trim();
        const to = ids.includes(q) ? q : ids[0];
        const there = out[to] || { key: null, note: '' };
        if (!words || String(there.note || '').includes(words)) continue;
        out[to] = { ...there, note: there.note ? `${there.note}\n${words}` : words, wrote: now, at: null };
    }
    return out;
}

/**
 * 板の質問に、手元の書きかけを合わせる。まだ写していない手元の分は残し、ほかは daemon のものが新しければ替える。
 * @param {object|null} d 手元の書きかけ
 * @param {object} entry 板の質問 1 件（answers つき）
 * @param {number} now 手元の時計
 * @param {string} id 新しい番号
 */
function adoptAnswers(d, entry, now, id) {
    const same = Boolean(d) && d.round === entry.round;
    const items = same ? { ...d.items } : {};
    let changed = false;
    for (const a of entry.answers || []) {
        const mine = items[a.q];
        if (mine && (mine.at === null || mine.at >= a.at)) continue;
        if (!mine || !sameAnswer(mine, a)) changed = true;
        items[a.q] = { key: a.key || null, note: a.note || '', wrote: Math.min(a.at, now), at: a.at };
    }
    if (same) return changed ? { ...d, id, pending: false, items } : { ...d, items };
    const had = Boolean(d) && Object.values(d.items).some((x) => x.key || String(x.note || '').trim());
    return {
        issue: entry.issue, round: entry.round, id, pending: false, carried: had || Boolean(d && d.carried),
        items: d ? carryWords(items, d.items, entry.questions, now) : items,
    };
}

/** 保存の返事を当てる。返事を待つあいだに書いた分と、うしろの空白は残す */
function applySaved(cur, sent, answers) {
    if (!cur || cur.issue !== sent.issue || cur.round !== sent.round) return cur;
    const items = { ...cur.items };
    for (const a of answers || []) {
        const mine = items[a.q];
        const was = sent.items[a.q];
        if (mine && (!was || mine.wrote !== was.wrote || mine.key !== was.key || mine.note !== was.note)) continue;
        items[a.q] = mine && sameAnswer(mine, a) ? { ...mine, at: a.at }
            : { key: a.key || null, note: a.note || '', wrote: mine ? mine.wrote : a.at, at: a.at };
    }
    return { ...cur, items };
}

/** まだ daemon に写していない分があるか */
function unsavedAnswers(d) {
    return Object.values((d && d.items) || {}).some((x) => x.at === null);
}

/** `POST /answer` の body。時刻は、もらった印か「書いてから何ミリ秒か」で渡す（端末の時計を daemon に信じさせない） */
function answerBody(d, now, proceed) {
    const answers = Object.entries(d.items).filter(([, x]) => proceed || x.at === null)
        .map(([q, x]) => ({ q, key: x.key || null, note: x.note || null, ...(x.at === null ? { age: Math.max(0, now - x.wrote) } : { at: x.at }) }));
    return { issue: d.issue, round: d.round, ...(proceed ? { id: d.id } : {}), answers, proceed };
}

/**
 * 書きかけの次の一手。
 * - `delivered` 届いていた（消す・D26） / `send` 送る / `confirm` 送ってよいかを聞く（自動の送り直しで 10 分を超えた・D22〜D24）
 * - `replaced` 質問が替わった（聞かずに、替わったことだけ出す・D25）
 * - `elsewhere` ほかで答えずみ（言葉を残す・D17） / `gone` もう答えを待っていない / `drop` 残す言葉が無いので消す
 * - `keep` 何もしない（押していない・前の daemon の板で決められない）
 * @param {object} d 書きかけ
 * @param {object} board GET /board の応答
 * @param {{now:number, limitMs:number, byHand?:boolean}} opts byHand: つながっているときに人間が押した
 */
function draftStep(d, board, { now, limitMs, byHand }) {
    const b = board || {};
    const q = (b.monitorQuestions || []).find((x) => x.issue === d.issue);
    const open = Boolean(q) && q.status !== 'answered';
    if (!Array.isArray(b.deliveredAnswers)) return byHand && open && q.round === d.round ? 'send' : 'keep';
    const mine = b.deliveredAnswers.filter((x) => x.issue === d.issue);
    if (mine.some((x) => x.ids.includes(d.id))) return 'delivered';
    if (open && q.round !== d.round) return 'replaced';
    if (open) {
        if (!d.pending && !byHand) return 'keep';
        const age = now - wroteAt(d);
        return !byHand && (age > limitMs || age < 0) ? 'confirm' : 'send';
    }
    if (!draftWords(d).length) return 'drop';
    return q || mine.some((x) => x.round === d.round) ? 'elsewhere' : 'gone';
}

/** 画面へ `fn.toString()` で埋め込む関数（モジュールの外を参照しない） */
const ANSWER_CLIENT_FNS = [
    sameAnswer, emptyAnswer, draftWords, wroteAt, writeAnswer, carryWords, adoptAnswers, applySaved, unsavedAnswers, answerBody, draftStep,
];

module.exports = {
    DEFAULT_KEEP_DELIVERED_DAYS, keepDeliveredMs, ANSWER_CLIENT_FNS,
    sameAnswer, emptyAnswer, draftWords, wroteAt, writeAnswer, carryWords, adoptAnswers, applySaved, unsavedAnswers, answerBody, draftStep,
};
