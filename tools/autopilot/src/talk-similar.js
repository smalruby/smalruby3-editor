'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-similar.js — 話したことと似たもの（GitHub の EPIC・小さなタスク・まだ出していないアイデア）の様子と、EPIC の本文への足し方の判断の純粋関数（#6135・EPIC #6013）。
 *
 * 様子は、いまある判断（monitor-flow.js の `flowStage`・epic-design-gate.js の `hasAgreementLine`）から決め、別の見分けを作らない。
 * 足せるのは設計待ち（合意の前）の EPIC だけ（D3・D76）。画面のボタンは板（数分古いことがある）で、書く直前は GitHub を読み直して決める。
 * GitHub には「ほかの人が直していたら書かない」という頼み方が無い。書いたあとに本文の版を見て、どちらかの文が消えていれば入れ直す（{@link afterWrite}）。
 * I/O・時計を持ち込まない。画面へは埋め込まず、受け口（talk-io.js）が {@link similarRows} の結果だけを渡す。
 */
const { flowStage } = require('./monitor-flow');
const { isEpicLike, hasAgreementLine } = require('./epic-design-gate');
const { visibleLines } = require('./epic-story');
const { talkPlace, talkText } = require('./monitor-talk');
const { ADD_HEADING, TALK_ADD_MARKER_PREFIX } = require('./talk-public');

const ENDS = ['done', 'stopped', 'closed'];
const MAKES = ['epic', 'small', 'task'];
const ADD_MARKER = (id) => `${TALK_ADD_MARKER_PREFIX}${id} -->`;
const isOver = (it) => it.status === 'Done' || it.status === 'Close';
/** まだ始まっていない小さなタスク。Sprint Backlog は autopilot がすぐ始めるので入れない */
const isIdle = (it) => !it.status || ['New Item', 'Backlog', 'Icebox'].includes(it.status);

/** EPIC の様子と、足せるか */
function epicState(it) {
    if (isOver(it)) return { label: '済み', can: false, note: '済んでいるので、足せません。' };
    const stage = flowStage(it);
    if (stage >= 2) return { label: '確かめる番', can: false, send: true, note: '' };
    if (stage === 1) return { label: '作っている途中', can: false, send: true, note: '' };
    if (it.agreed !== false) return { label: '設計待ち', can: false, note: '合意したかをまだ読めていないので、足せません。' };
    if (it.subIssues && it.subIssues.total > 0) return { label: '設計待ち', can: false, note: 'もう子ができているので、足せません。' };
    return { label: '設計待ち', can: true, note: '' };
}

function smallState(it) {
    const label = isOver(it) ? '済み' : it.status === 'Review' ? '確かめる番' : isIdle(it) ? 'まだ始めていません' : '作っている途中';
    return { label, can: false, note: '' };
}

/**
 * 似たものの一覧（画面に出す形）。作れる行き先（EPIC・小さなタスク・定期タスク）のときだけ（D75）。
 * @param {object} t 話したこと
 * @param {{items:object[], finished?:object[], talks:object[]}} o 板の item・マージしたもの・話したことの全部
 * @returns {{issue:(number|null), talk:(string|null), title:string, label:string, why:string, can:boolean, send:boolean, note:string}[]}
 *   can は「#N に足す」（本文に足す）を出してよいか。send は、合意ずみなので、本文には足さずに頼みとして届けるもの（k10・D3）。note は足せないわけ
 */
function similarRows(t, { items, finished = [], talks }) {
    const place = talkPlace(t);
    if (ENDS.includes(t.state) || !place || !MAKES.includes(place.kind)) return [];
    const list = [...((t.reply && t.reply.similar) || []), ...(t.similar || [])];
    const unique = list.filter((s, i) => list.findIndex((x) => (s.issue ? x.issue === s.issue : x.talk === s.talk)) === i);
    return unique.map((s) => {
        const row = (x) => ({ issue: s.issue || null, talk: s.issue ? null : s.talk, why: s.why, can: false, send: false, note: '', ...x });
        if (!s.issue) {
            const other = talks.find((x) => x.id === s.talk);
            // 消したものは無い。言い直して閉じたものは、いまの話の前の形、分けたものは、分けたそれぞれが代わりになるので、似たものに数えない
            if (!other || other.state === 'closed' || (other.result && other.result.kind === 'split')) return null;
            const made = other.made || other.result;
            return row({ title: talkText(other).replace(/\s+/g, ' ').slice(0, 80), label: other.purpose === 'work' ? `#${other.issue} の所で聞きました` : made && made.issue ? `#${made.issue} に出しました` : other.state === 'stopped' ? 'やめました' : 'まだ GitHub に出していません' });
        }
        const it = (items || []).find((x) => x && x.issue === s.issue);
        const fact = (t.seen || []).find((x) => x.issue === s.issue);
        const merged = finished.find((x) => x.issue === s.issue);
        const title = (it && it.title) || (fact && fact.title) || (merged && merged.title) || '';
        if (it) return row({ title, ...(isEpicLike(it) ? epicState(it) : smallState(it)) });
        if (merged || (fact && !fact.open)) return row({ title, label: '済み' });
        return row({ title, label: 'いまの様子は分かりません' });
    }).filter(Boolean);
}

/** 探した材料から、似たものについて分かったこと（題・開いているか）だけを残す。板に無いものの様子に使う */
function seenFacts(similar, github) {
    const all = [...github.epics.map((x) => ({ ...x, epic: true })), ...github.small.map((x) => ({ ...x, epic: false }))];
    return similar.map((s) => s.issue && all.find((x) => x.issue === s.issue)).filter(Boolean).map((x) => ({ issue: x.issue, title: x.title, epic: x.epic, open: x.open }));
}

/**
 * 作る直前に探しなおした AI の返事を読む。読めない・渡していない番号を挙げたときは null（「無かった」と取りちがえない）。
 * @param {string} out
 * @param {{epics:object[], small:object[]}} github 渡した題名
 */
function readSimilarCheck(out, github) {
    const s = String(out);
    let list;
    try { list = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)).similar; } catch { return null; }
    const known = new Set([...github.epics, ...github.small].map((x) => x.issue));
    if (!Array.isArray(list) || !list.every((x) => x && known.has(x.issue) && typeof x.why === 'string' && x.why.trim())) return null;
    return list.slice(0, 20).map((x) => ({ issue: x.issue, talk: null, why: x.why.trim().slice(0, 500) }));
}

/**
 * 書く直前に読み直した GitHub の様子で、足してよいか。足せなければ、人間に見せるわけ。
 * @param {{state:string, labels:string[], body:string, subTotal?:number}} meta
 * @param {object|null} item 板の item（Kind は GitHub の Issue に無いので、分解の前の EPIC は板で見分ける）
 * @returns {string|null}
 */
function addRefusal(meta, item) {
    if (meta.state !== 'OPEN') return '閉じています';
    if (item && isOver(item)) return 'もう済んでいます';
    if (!isEpicLike(item) && !isEpicLike({ labels: meta.labels })) return 'EPIC だと確かめられません';
    if (hasAgreementLine(meta.body)) return 'もう合意ずみで、作っている途中です';
    if (meta.subTotal > 0) return 'もう子ができていて、作っている途中です';
    // 閉じていないコードの囲み・コメントのうしろに足すと、足した文が見えなくなる
    if (!visibleLines(appendBlock(meta.body, `${ADD_HEADING}\n${ADD_MARKER('x')}`).replace(/\r\n?/g, '\n')).includes(ADD_HEADING)) return '本文に、閉じていないコードの囲みかコメントがあります';
    return null;
}

/** 本文のうしろに足す。もとの本文は 1 文字も変えない（行の終わりだけを足す） */
function appendBlock(base, block) {
    const b = String(base || '');
    const gap = !b.trim() || /\n\r?\n$/.test(b) ? '' : b.endsWith('\n') ? '\n' : '\n\n';
    return b + gap + block;
}

const same = (a, b) => String(a).replace(/\r\n?/g, '\n') === String(b).replace(/\r\n?/g, '\n');

/**
 * 書いたあとの本文の版（新しい順）を見て、同じときに直した人の文も、足した文も残っているかを決める。
 * @param {{body:string}[]} revs 新しい順
 * @param {{base:string, own:string[], marker:string}} o base は最後に読んだ本文、own は自分が書いた本文（最後のものが、いま確かめるもの）
 * @returns {{state:'ok'|'unseen'|'tangled'}|{state:'redo', base:string}} redo は、base に足し直す。tangled は機械で合わせられない
 */
function afterWrite(revs, { base, own, marker }) {
    const at = revs.findIndex((r) => same(r.body, own[own.length - 1]));
    if (at < 0) return { state: 'unseen' };
    const prev = revs[at + 1];
    // 読んでから書くまでのあいだに、ほかの人が直していた（その文を、いまの上書きで消した）
    const lost = prev && !same(prev.body, base) && !own.some((b) => same(b, prev.body)) ? prev.body : null;
    if (at === 0 && lost === null) return { state: 'ok' };
    // 消した文に、足した文がもう入っているときは、そこに足し直すと 2 つ入る
    if (lost !== null) return at === 0 && !String(lost).includes(marker) ? { state: 'redo', base: lost } : { state: 'tangled' };
    return String(revs[0].body).includes(marker) ? { state: 'ok' } : { state: 'redo', base: revs[0].body };
}

module.exports = { ADD_MARKER, epicState, smallState, similarRows, seenFacts, readSimilarCheck, addRefusal, appendBlock, afterWrite };
