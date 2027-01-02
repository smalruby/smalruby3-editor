'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-sort.js — EPIC を作らない小さな PR を、画面をだれが確かめるかで分ける判断の純粋関数（#6117・EPIC #6034）。
 *
 * - human: 人間が先に見る（新しい文・部品・操作が増える、見た目や場所が変わる）
 * - ai: AI が確かめる（崩れや誤りを、あるべき形に戻すだけ。生徒の画面でも同じ）
 * - none: 画面の確認なし（サーバー・文書・開発の道具だけ、または見えない所だけ）
 *
 * まず変えたファイルで分け、エディタか公開のページが変わるものだけ、review の worker が読んで返した事実（結果の `screenSort`）で決める。
 * worker の書いた種類をそのまま信じず、事実から決めた種類と食い違えば「人間が先に見る」にする。決められないときも同じ。
 * 結果は PR の目印つきコメント 1 つに残す（書くのは daemon だけ・screen-sort-io.js）。I/O・時計を持ち込まない。
 */
const { isAutopilotMarkerComment, escapeMarkers, PHASE_BY_COMMAND } = require('./phases');

const SORT_LABELS = { human: '人間が先に見る', ai: 'AI が確かめる', none: '画面の確認なし' };
const WHEN_WORDS = {
    'after-school': '授業の時間の外に本番に出る',
    soon: 'マージするとすぐ本番に出る',
    next: '次にエディタが出るときに、いっしょに本番に出る',
    none: '本番には出ない',
    unknown: 'いつ本番に出るかは分からない',
};
const MAX_POINTS = 3;
const WHOLE = '変わった所の全体';
/** 人間が画面の確認に替えた PR の理由の頭（D6） */
const CHOSE = '人間が、画面を見ると決めた';
const MARKER = '<!-- autopilot-screen-sort ';
const HEAD_RE = /^<!-- autopilot-screen-sort kind=(human|ai|none) head=([0-9a-f]{7}|-) -->$/;
const DATA_HEAD = '<!-- autopilot-screen-sort-data ';
const TAIL = ' -->';

const AUTOPILOT_RE = /^(tools\/autopilot\/|docs\/autopilot\/|bin\/autopilot-|bin\/bot-|\.claude\/(rules|skills)\/(check-)?autopilot\/)/;
function areaOf(file) {
    if (file.startsWith('infra/')) return 'サーバー';
    if (AUTOPILOT_RE.test(file)) return 'autopilot';
    return file.startsWith('docs/') || /\.md$/i.test(file) ? '文書' : '開発の道具';
}

/**
 * 変えたファイルを分ける。
 * @param {string[]} files
 * @param {{isSite: function(string): boolean, incomplete?: boolean}} o isSite はエディタか公開のページが変わるファイルか。
 *   incomplete はファイルの一覧を全部は読めなかったか
 * @returns {{site:string[], label:string, server:boolean, incomplete:boolean}} label は「サーバーと文書だけ」など（site が空のとき）
 */
function fileAreas(files, { isSite, incomplete = false }) {
    const site = files.filter(isSite);
    const found = new Set(files.filter((f) => !site.includes(f)).map(areaOf));
    const names = ['サーバー', 'autopilot', '開発の道具', '文書'].filter((x) => found.has(x));
    return { site, label: `${names.join('と')}だけ`.replace(/autopilot/, ' autopilot ').trim(), server: found.has('サーバー'), incomplete: incomplete || !files.length };
}

/** 見る点を 1〜3 個にする（D11）。無ければ全体を 1 つ、多ければ 3 つめにまとめる */
function cleanPoints(points, site) {
    const list = (points || []).map((p) => ({ title: p.title.trim(), files: p.files || [] }));
    if (!list.length) return [{ title: WHOLE, files: site }];
    if (list.length <= MAX_POINTS) return list;
    const rest = list.slice(MAX_POINTS - 1);
    return [...list.slice(0, MAX_POINTS - 1), { title: rest.map((p) => p.title).join('・'), files: [...new Set(rest.flatMap((p) => p.files))] }];
}

/** 変えたファイルと worker の事実だけで決める（前の分けは見ない） */
function sortOnce({ site, label, server, incomplete }, facts) {
    const say = (kind, reason) => ({ kind, reason });
    if (incomplete) return say('human', '変えたファイルを全部は読めなかった');
    // エディタもページも変えていなければ、確認は無し（D4）。サーバーだけは、画面に出る所を AI が書く（D30）
    if (!site.length) return say('none', label + (server && facts ? `。${facts.reason.trim()}` : ''));
    if (!facts) return say('human', 'AI が分け方を決められなかった');
    const reason = facts.reason.trim();
    const kind = facts.adds ? 'human' : facts.fixes ? 'ai' : 'none';
    // 見えない所だけのはずなのに生徒の画面に印がある、種類と事実が合わない など（D4）。重いほうを選んだものは、そのまま
    const odd = (kind === 'none' && facts.student) || facts.kind !== kind;
    if (odd && facts.kind !== 'human') return say('human', `AI の分け方が食い違っている。${reason}`);
    return say(odd ? 'human' : kind, reason);
}

/**
 * PR を分ける。中身が変わるたびに呼び、前の分けと合わせる。
 * @param {object} p
 * @param {object} p.areas fileAreas の結果
 * @param {object|null} p.facts 形を確かめた worker の `screenSort`（contract.js の screenSortErrors）。無い・形が違えば null
 * @param {object|null} p.prior 前の分け（latestSort の結果）
 * @returns {{kind:string, reason:string, points:object[], once:boolean, site:boolean, chosen?:boolean, from?:object}} once は、一度でも「人間が先に見る」になったか。
 *   site は、エディタかページが変わる（見る画面がある）か。chosen は、人間が画面の確認に替えたか（from は、もとの分けと理由・{@link switchSort}）
 */
function decideSort({ areas, facts, prior }) {
    let { kind, reason } = sortOnce(areas, facts);
    if (!areas.incomplete && !areas.site.length) {
        // 画面の変更が全部無くなったときだけ、軽いほうへ戻す（D29）
        if (prior && prior.kind !== 'none') reason = `画面の変更が無くなった（${areas.label}）${reason.slice(areas.label.length)}`;
    } else if (prior && prior.chosen) {
        // 替えたことは、PR が閉じるまで効く（D6）
        kind = 'human';
        reason = `${CHOSE}。${reason}`;
    } else if (kind !== 'human' && prior && prior.once) {
        // 番が黙って消えないように、軽くしない（D14）
        kind = 'human';
        reason = `一度、人間が先に見ると決めた。${reason}`;
    }
    return { kind, reason, points: kind === 'none' ? [] : cleanPoints(facts && facts.points, areas.site), once: kind === 'human' || Boolean(prior && prior.once),
        site: areas.incomplete || areas.site.length > 0, ...chosenOf(prior) };
}

const chosenOf = (s) => (s && s.chosen ? { chosen: true, from: s.from } : {});

/**
 * 人間が、画面の確認に替える（#6121・D5・D6）。取り消しは無い。
 * @param {object} prior いまの分け
 * @param {{site:string[]}} areas fileAreas の結果
 * @param {{ready:boolean}} o いまの版の画面が、もう撮れているか。無ければ撮った版を消し、撮り直すまで人間に見せない
 * @returns {object} 新しい分け
 */
function switchSort(prior, areas, { ready }) {
    const from = prior.chosen ? prior.from : { kind: prior.kind, reason: prior.reason };
    return { ...prior, kind: 'human', once: true, chosen: true, site: true, from, reason: `${CHOSE}。${from.reason}`,
        points: prior.points.length ? prior.points : cleanPoints(null, areas.site), shot: ready ? prior.shot : null };
}

/**
 * 画面を撮り終えたあとの分け（#6118・#6121）。「AI が確かめる」は、あとの画面が 1 つでも撮れていなければ、人間が先に見るに替える（D8）。
 * @param {object|null} prior いまの分け
 * @param {{head:(string|null), taken:(string|null), sides:Array<{title:string, ok:boolean, why:string}>, before:boolean, asked:(string|null)}} p
 *   taken は撮った絵（か訳）の版、sides は見る点ごとのあとの画面、before は前の画面が全部あるか、asked は撮り直しを頼んだ版
 * @returns {object|null}
 */
function shotSort(prior, { head, taken, sides, before, asked }) {
    if (!prior || prior.kind === 'none') return prior;
    const next = { ...prior, head, shot: taken || head, before };
    if (prior.kind !== 'ai') return next;
    // 頼んだ版の絵が置かれていない。前の版の絵で「確かめた」と言わない
    const gap = !taken || (asked === head && taken !== head) ? 'いまの版の画面が無い' : sides.filter((s) => !s.ok).map((s) => `「${s.title}」: ${s.why}`)[0];
    return gap ? { ...next, kind: 'human', once: true, reason: `AI が、あとの画面を確かめられなかった（${gap}）。${prior.reason}` } : next;
}

/**
 * この PR を分けるか。EPIC の子は、topic 宛て（D25）も、develop へ単独で出るもの（D45）も分けない。
 * @param {{epicFlow:boolean, pr:(number|null), parent:({number:number, item:(object|null)}|null)}} p item は親の Project の item
 *   （一覧に無ければ、ラベルだけのもの）。分からなければ EPIC とみなす
 * @returns {boolean}
 */
function sortTarget({ epicFlow, pr, parent }) {
    if (epicFlow || !pr) return false;
    return !parent || Boolean(parent.item && parent.item.kind !== 'EPIC' && !(parent.item.labels || []).includes('🧭 tracking'));
}

/**
 * いつ本番に出るか。
 * @param {object} d scripts/release-gate.mjs の releaseDecision の結果
 * @param {{page?: boolean}} [o] page はエディタか公開のページが変わるか（使い方のページのもとの文書は、分類では A になる）
 * @returns {string} WHEN_WORDS の鍵
 */
function releaseWhen(d, { page = false } = {}) {
    if (d.filesIncomplete) return 'unknown';
    if (d.timing === 'after-school') return 'after-school';
    if (d.category === 'B') return 'soon';
    return page ? 'next' : 'none';
}

const shortHead = (head) => (typeof head === 'string' && /^[0-9a-f]{7}/.test(head) ? head.slice(0, 7) : null);

/** PR に残すコメント。頭の 2 行が機械向け（書きかえてよいのは daemon だけ） */
function renderSortComment(s) {
    const data = JSON.stringify({ reason: s.reason, points: s.points, once: s.once, when: s.when, site: Boolean(s.site), ...chosenOf(s), ...(s.shot ? { shot: s.shot, before: Boolean(s.before) } : {}), ...(s.reply ? { reply: s.reply, replyAt: s.replyAt } : {}) }).replace(/-/g, '\\u002d').replace(/>/g, '\\u003e');
    const list = s.points.map((p) => `- ${p.title}${p.files.length ? `（${p.files.slice(0, 5).map((f) => `\`${f.replace(/`/g, '')}\``).join('・')}${p.files.length > 5 ? ` ほか ${p.files.length - 5} 件` : ''}）` : ''}`);
    return [`${MARKER}kind=${s.kind} head=${shortHead(s.head) || '-'} -->`, `${DATA_HEAD}${data}${TAIL}`,
        escapeMarkers([`### 画面の確認: ${SORT_LABELS[s.kind]}`, '', `- 理由: ${s.reason}`, `- 本番: ${WHEN_WORDS[s.when]}`,
            ...(list.length ? ['', '見る点:', '', ...list] : [])].join('\n'))].join('\n');
}

function parseSort(c) {
    if (!isAutopilotMarkerComment(c)) return null;
    const [first, second = ''] = String(c.body || '').split('\n');
    const m = first.match(HEAD_RE);
    if (!m || !second.startsWith(DATA_HEAD) || !second.endsWith(TAIL)) return null;
    try {
        const d = JSON.parse(second.slice(DATA_HEAD.length, -TAIL.length));
        if (typeof d.reason !== 'string' || !Array.isArray(d.points) || !WHEN_WORDS[d.when]) return null;
        return { kind: m[1], head: m[2] === '-' ? null : m[2], reason: d.reason, points: d.points, once: Boolean(d.once), when: d.when, shot: shortHead(d.shot), before: d.before === true,
            site: d.site === true || m[1] !== 'none', ...(d.chosen === true && d.from && SORT_LABELS[d.from.kind] && typeof d.from.reason === 'string' ? { chosen: true, from: { kind: d.from.kind, reason: d.from.reason } } : {}),
            ...(typeof d.reply === 'string' && Number.isFinite(d.replyAt) ? { reply: d.reply, replyAt: d.replyAt } : {}) };
    } catch { return null; }
}

/** 分けた結果のコメント（autopilot の Bot のものだけ） */
const sortComments = (comments) => (comments || []).filter((c) => isAutopilotMarkerComment(c) && String(c.body || '').startsWith(MARKER));

/** いまの分け。無ければ null */
function latestSort(comments) {
    return sortComments(comments).map(parseSort).filter(Boolean).pop() || null;
}

/** 画面の確認に替えられるか（D5）。替えたのに AI に渡せていないものは、もう一度押せる。null は、替えるものでない */
const swapOf = (s) => (s.kind === 'human' ? (s.chosen && !s.shot ? 'yes' : null) : s.site === false ? 'no' : 'yes');

/** 板に載せる形（モニターは言葉を持たない）。check は答えの様子（screen-check.js の checkView・#6119）。shown は、AI が確かめた前と後の画面があるか（#6121） */
function sortView(s, pr, check) {
    return s ? { pr, kind: s.kind, label: SORT_LABELS[s.kind], reason: s.reason, when: WHEN_WORDS[s.when], points: s.points, swap: swapOf(s), shown: s.kind === 'ai' && Boolean(s.shot), ...(s.shot ? { shot: s.shot, before: Boolean(s.before) } : {}), ...(check ? { check } : {}) } : null;
}

/** 画面を撮る段に移す・人間に渡すときの、Project への書きこみ */
const SHOOT = [{ field: 'Status', value: 'DoD' }, { field: 'AI Status', value: PHASE_BY_COMMAND.verify.aiStatus }];
const SHOWN = [{ field: 'Status', value: 'DoD' }, { field: 'AI Status', value: null }];

/**
 * 画面が変わる PR（「人間が先に見る」と「AI が確かめる」）を、レビューのあと画面を撮る段（verify）へ移し、撮り終えたら 🙋 で人間に渡す（#6118・#6121・D7・D34）。
 * ほかの PR・区切り・相談・失敗では、渡された書きこみをそのまま返す。
 * @param {{intents:object[], hitl:(boolean|null), sort:(object|null), result:object, closed?:boolean, epicFlow?:boolean}} p
 *   sort はいまの分け（shot は画面を撮り終えた版）
 * @returns {{intents:object[], hitl:(boolean|null)}}
 */
function planShot({ intents, hitl, sort, result, closed = false, epicFlow = false }) {
    const same = { intents, hitl };
    if (!sort || sort.kind === 'none' || closed || epicFlow || result.signal !== 'done') return same;
    if (result.phase === 'verify') return { intents: SHOWN, hitl: true };
    const reviewed = ['review', 'address-review'].includes(result.phase) && !(result.mustCount > 0)
        && hitl && intents.some((i) => i.field === 'Status' && i.value === 'Review');
    if (!reviewed) return same;
    return sort.shot && sort.shot === shortHead(sort.head) ? { intents: SHOWN, hitl: true } : { intents: SHOOT, hitl: false };
}

module.exports = { SORT_LABELS, WHEN_WORDS, fileAreas, decideSort, sortTarget, releaseWhen, renderSortComment, sortComments, latestSort, sortView, shortHead, planShot, switchSort, shotSort, SHOOT };
