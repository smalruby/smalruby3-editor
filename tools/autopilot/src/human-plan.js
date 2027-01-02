'use strict';
/**
 * human-plan.js — 人間の作業（🙋 付きの Backlog の Issue）の予定から、いまする 1 つのことを決める純粋関数（#6182・EPIC #6055 の S7）。
 *
 * 予定は Issue の本文の行 `人間がすること: 2027-01-01 ホスト 何を` から読む（「だれ」は 人間 か ホスト）。済み・autopilot が写した日・
 * AI の案は、autopilot の Bot のコメント 1 つ（{@link PLAN_MARKER}）に持つ。daemon を入れ直しても、別のモニターでも同じに見えるように。
 * 本文を書いた人・書きかえた人の中に、書きこみの権限が無い人が 1 人でもいれば、その本文の予定は全部使わない（D95）。外の人の文が、
 * 行にも、ホストの Claude に貼る文にも届かないようにするため。
 *
 * {@link HUMAN_PLAN_CLIENT_FNS} は monitor.js がブラウザへ `fn.toString()` で埋め込むので、モジュールの外を参照しない
 * （一緒に埋め込む関数は呼んでよい）。I/O・`Date.now()` は持ち込まない（今日の日付は引数で受ける）。
 */
const crypto = require('crypto');
const { isAutopilotBot, isTrustedAuthor, sanitizeForSurface } = require('./phases');
const { isValidDateKey } = require('./recheck');

const PLAN_MARKER = '<!-- autopilot-human-plan ';
const LINE_RE = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?)?人間がすること[:：]\s*`?(\d{4}-\d{2}-\d{2})`?\s+(人間|ホスト)\s+(\S.*?)\s*$/;
const WHO = { 人間: 'human', ホスト: 'host' };
const WHO_WORD = { human: '人間', host: 'ホスト' };
const MAX_ENTRIES = 50;
const MAX_DRAFT = 12;
const MAX_WHAT = 300;

const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, MAX_WHAT);

/** 予定を見分ける印。日と文で決め、だれがするか・並びは入れない（D90） */
function planId(at, what) {
    return crypto.createHash('sha256').update(`${at}\n${oneLine(what)}`).digest('hex').slice(0, 12);
}

/**
 * 本文の予定の行。日の順（同じ日は書いた順・D84）。コードの囲みと HTML コメントの中は読まない。
 * @param {string} body
 * @returns {{id:string, at:string, who:('human'|'host'), what:string}[]}
 */
function parsePlanLines(body) {
    const out = [];
    let fence = null;
    for (const l of String(body || '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?(?:-->|$)/g, '').split('\n')) {
        // 1 行に収まった ```…``` は囲みの始まりではなく、言葉の付いた ```js は囲みの終わりではない
        const f = /^\s*(`{3,}|~{3,})(.*)$/.exec(l);
        if (f && !fence && !(f[1][0] === '`' && f[2].includes('`'))) { fence = f[1]; continue; }
        if (f && fence && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) { fence = null; continue; }
        const m = fence ? null : LINE_RE.exec(l);
        if (!m || !isValidDateKey(m[1])) continue;
        const e = { id: planId(m[1], m[3]), at: m[1], who: WHO[m[2]], what: oneLine(m[3]) };
        if (!out.some((x) => x.id === e.id)) out.push(e);
    }
    return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, MAX_ENTRIES);
}

/** 控えのコメントの本文。目印の中の文で、コメントが途中で終わらないようにする */
function renderPlanRecord(rec) {
    const json = JSON.stringify({ done: rec.done || [], look: rec.look || null, was: rec.was || null, draft: rec.draft || null })
        .replace(/[<>]/g, (c) => `\\u00${c.charCodeAt(0).toString(16)}`);
    return `${PLAN_MARKER}${json} -->\n🗓 autopilot が、この Issue の「人間がすること」の控えを持つコメントです（済んだ予定・次に見る日・AI の案）。書きかえないでください。`;
}

/** 控えを読む。形が違えば null */
function parsePlanRecord(body) {
    const m = /^<!-- autopilot-human-plan (\{.*\}) -->/.exec(String(body || ''));
    if (!m) return null;
    try {
        const r = JSON.parse(m[1]);
        return { done: (r.done || []).map(String), look: r.look || null, was: r.was || null, draft: Array.isArray(r.draft) ? r.draft : null };
    } catch { return null; }
}

const isPlanComment = (c) => isAutopilotBot(c.author || c.user) && String(c.body || '').startsWith(PLAN_MARKER);

/** コメントの中の控え（Bot のものだけを信じる）。無ければ空 */
function planRecordOf(comments) {
    const mine = (comments || []).filter((c) => c && isPlanComment(c)).map((c) => parsePlanRecord(c.body)).filter(Boolean);
    return mine[0] || { done: [], look: null, was: null, draft: null };
}

/** 本文を信じてよいか。書いた人と、書きかえた人の全部を見る。全部を読めていなければ信じない（D95） */
function planBodyTrusted(raw, permissions) {
    const editors = raw.editors || [];
    return [raw.author, ...editors].every((u) => isTrustedAuthor(u, permissions)) && (raw.editCount || 0) <= editors.length;
}

/**
 * 板の item に載せる予定。
 * @param {object} raw { body, author, editors, editCount, comments }（project.getBoardEnrichment の plan）
 * @param {object} permissions login → 権限
 * @param {object} [rec] いま書いた控え（読み直さずに使うとき）
 * @returns {{entries:object[], outside:boolean, done:string[], look:(string|null), was:(string|null), draft:(object[]|null), draftId:(string|null)}}
 */
function buildPlan(raw, permissions, rec = planRecordOf(raw.comments)) {
    const outside = !planBodyTrusted(raw, permissions);
    const entries = outside ? [] : parsePlanLines(raw.body).map((e) => ({ ...e, done: rec.done.includes(e.id) }));
    // 人間が予定を書いたら、案は捨てる（D92）
    const draft = entries.length ? null : normalizeDraft(rec.draft);
    return { entries, outside, done: rec.done, look: rec.look, was: rec.was, draft, draftId: draft ? planId('draft', JSON.stringify(draft)) : null };
}

/**
 * 1 つ済んだあとの控え。was は、いまの「次に見る日」。日を書く前・書けなかったときに、人間が替えた日と取りちがえないために残す。
 * @param {object} plan buildPlan の結果
 * @param {string} id 済んだ予定
 * @param {string|null} lookDate いまの「次に見る日」
 */
function recordDone(plan, id, lookDate) {
    const next = plan.entries.find((e) => !e.done && e.id !== id);
    return { done: [...new Set([...plan.done, id])], look: next ? next.at : null, was: lookDate || null, draft: null };
}

/**
 * 「次に見る日」へ写すもの。人間が替えた日（D58）は写さない。
 * @returns {{at:(string|null), record:boolean, rec:{look:string, was:(string|null)}}|null} at は「次に見る日」に書く日（書かないなら null）、
 *   record は控えも書きかえるか、rec はその中身
 */
function planLookChange(plan, lookDate, today) {
    const next = plan && humanPlanNext(plan);
    if (!next) return null;
    if (humanPlanMoved(plan, lookDate, today)) {
        // 控えが無いままだと、替えた日が来たときに、予定を書く前からの古い日と見分けられない（D88）。控えだけを先に作る
        return plan.look || plan.was ? null : { at: null, record: true, rec: { look: next.at, was: null } };
    }
    if (lookDate !== next.at || plan.look !== next.at) {
        return { at: next.at, record: plan.look !== next.at, rec: { look: next.at, was: lookDate && lookDate !== next.at ? lookDate : null } };
    }
    // 写し終えたら、先の日の was は忘れる。残すと、人間があとでその日に替えても、前の日のままだと取りちがえる（D58）
    return plan.was && plan.was > today ? { at: next.at, record: true, rec: { look: next.at, was: null } } : null;
}

/** AI の案を確かめて整える。1 つでも形が違えば null（一部だけを案として見せない） */
function normalizeDraft(list) {
    if (!Array.isArray(list) || !list.length || list.length > MAX_DRAFT) return null;
    const out = [];
    for (const e of list) {
        const what = oneLine(sanitizeForSurface(String((e && e.what) || '').replace(/<!--|-->/g, ' ').replace(/[<>]/g, ' ').replace(/@/g, '＠'), MAX_WHAT));
        if (!e || !isValidDateKey(e.at) || !WHO_WORD[e.who] || !what) return null;
        out.push({ at: e.at, who: e.who, what });
    }
    return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** 人間が［これでよい］を押した案を、本文の終わりに足す */
function appendPlanLines(body, draft) {
    return `${String(body || '').replace(/\s+$/, '')}\n\n## 人間がすること\n\n${draft.map((e) => `- 人間がすること: ${e.at} ${WHO_WORD[e.who]} ${e.what}`).join('\n')}\n`;
}

/** 予定を読む Issue か（human-action.js が「人間の作業」にするもの）。tick の item と板の item のどちらでも使う */
function isHumanWork(it) {
    return Boolean(it && it.status === 'Backlog' && (it.hitl || it.hitlLabel) && it.kind !== 'EPIC' && it.kind !== 'Task' && it.aiStatus !== 'Discussing'
        && !(it.labels || []).includes('🧭 tracking') && !(it.labels || []).includes('🔬 spike'));
}

/** 「いまはやらない」の鍵。予定が進んだら別の用にする（aside.js） */
function planNeed(plan) {
    if (!plan) return 'hand';
    const next = humanPlanNext(plan);
    return `hand#${next ? next.id : plan.entries.length ? 'all' : plan.draft ? `draft-${plan.draftId}` : 'empty'}`;
}

// ---------------------------------------------------------------- ブラウザにも埋め込む

/** 済んでいない、いちばん古い予定 */
function humanPlanNext(plan) {
    return plan.entries.find((e) => !e.done) || null;
}

/**
 * 人間が自分で替えた「次に見る日」（D58・D88）。autopilot が写した日・予定のもとの日なら null。
 * 控えがまだ無いときは、過ぎた日は予定を書く前に決めたものなので使わず、先の日だけを人間の決めとして守る。
 */
function humanPlanMoved(plan, lookDate, today) {
    if (!lookDate) return null;
    const next = humanPlanNext(plan);
    if (next && next.at === lookDate) return null;
    const mine = plan.look || plan.was ? lookDate === plan.look || lookDate === plan.was : lookDate <= today;
    return mine ? null : lookDate;
}

/** 「1 月 1 日」。年が違えば「2028 年 3 月 31 日」 */
function planDateWords(at, today) {
    const p = at.split('-').map(Number);
    return (at.slice(0, 4) === today.slice(0, 4) ? '' : p[0] + ' 年 ') + p[1] + ' 月 ' + p[2] + ' 日';
}

/**
 * 行に出すもの。
 * @param {object} it 板の item
 * @param {string} today YYYY-MM-DD
 * @returns {{state:('due'|'done'|'empty'|'draft'|'drafting'), show:boolean, date:(string|null), entry:(object|null), now:string, why:string,
 *   button:(string|null), happens:string, host:boolean, hostDue:object[], draft:object[]}|null} 予定を読めていなければ null。date は出る日（決まっていなければ null）
 */
function humanPlanView(it, today) {
    const p = it && it.humanPlan;
    if (!p) return null;
    const look = it.lookDate || null;
    // ボタンと題名の「押すと: …」。全部済むまで「閉じる」と書かない（閉じると残りの予定が消える）
    const happens = { empty: 'AI が予定の案を書く。［これでよい］を押すまで予定にならない', draft: 'AI の案を Issue の本文に書き、予定にする', drafting: '',
        done: 'Issue を開く。GitHub で閉じる', due: 'Issue を開く。済んだら［今回の分は済んだ］を押す（Issue は閉じない）' };
    const r = (state, show, date, now, button, more) => Object.assign({ state, show, date, now, button, happens: happens[state], entry: null, host: false, hostDue: [], draft: [],
        why: show && date ? planDateWords(date, today) + 'に見る予定でした' : '' }, more);
    if (!p.entries.length) {
        // 頼んだ・案が来たものは、日を決めていなくても出す。人間が先の日にしたものは、その日まで出さない
        const open = !look || look <= today;
        if (p.drafting) return r('drafting', open, look, 'AI が案を書いています', null);
        if (p.draft) {
            const d = p.draft[0];
            return r('draft', open, look, '案: ' + planDateWords(d.at, today) + ' ' + d.what + (p.draft.length > 1 ? '（ほか ' + (p.draft.length - 1) + ' 件）' : ''), 'これでよい', { draft: p.draft });
        }
        return r('empty', Boolean(look) && open, look, 'することがまだ書いてありません', 'AI に書いてもらう');
    }
    const next = humanPlanNext(p);
    const moved = humanPlanMoved(p, look, today);
    if (!next) return r('done', !moved || moved <= today, moved, '予定は全部済みました。Issue を閉じてください', 'Issue を開く', { why: '' });
    const date = moved || next.at;
    const show = date <= today;
    const host = next.who === 'host';
    return r('due', show, date, next.what, host ? '手順を見て進める' : 'Issue を開く', { entry: next, host,
        happens: host ? 'ホストの Claude に貼る 1 行と、人間がすることを見せる（Issue は閉じない）' : happens.due,
        hostDue: show ? p.entries.filter((e) => !e.done && e.who === 'host' && (e.at <= today || e === next)) : [] });
}

/**
 * 1 回で頼むホストの作業（D86）。作業机に出ている行の、きょうまでに来ている分の全部。開いた Issue を先に並べる。
 * @param {object[]} rows 作業机の行（plan を持つもの）
 * @param {number|null} issue 開いた Issue
 * @returns {{issue:number, at:string, what:string}[]}
 */
function planBatch(rows, issue) {
    const list = rows.filter((r) => r.plan && r.plan.hostDue.length);
    return list.filter((r) => r.issue === issue).concat(list.filter((r) => r.issue !== issue))
        .reduce((a, r) => a.concat(r.plan.hostDue.map((e) => ({ issue: r.issue, at: e.at, what: e.what }))), []);
}

/** ホストの Claude に貼る 1 行 */
function planPasteText(batch) {
    return 'ホストの作業をお願いします: ' + batch.map((b) => '#' + b.issue + '「' + b.what + '」（' + b.at + ' の分）').join('、')
        + '。Issue は tools/autopilot/bin/safe-gh で読み、ここに書いた分だけを行ってください。人間のログインを使う前に、人間に確かめること。Issue は閉じないこと。';
}

/** 手順の案内（monitor-host.js）に渡す様子。ホストの作業の行でなければ null */
function planHostOf(it, today) {
    if (!it || it.status !== 'Backlog') return null;
    const v = humanPlanView(it, today);
    if (!v || !v.show || !v.host) return null;
    return { kind: 'plan', state: 'stopped', at: Date.parse(v.entry.at), movedAt: 0, findings: [], comment: null, outsideAt: 0, reread: false, pr: null, readUrl: null,
        batch: v.hostDue.map((e) => ({ issue: it.issue, at: e.at, what: e.what })) };
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const HUMAN_PLAN_CLIENT_FNS = [humanPlanNext, humanPlanMoved, planDateWords, humanPlanView, planBatch, planPasteText, planHostOf];

module.exports = {
    PLAN_MARKER, WHO_WORD, planId, parsePlanLines, renderPlanRecord, parsePlanRecord, isPlanComment, planRecordOf, buildPlan, recordDone, planLookChange,
    normalizeDraft, appendPlanLines, isHumanWork, planNeed, humanPlanNext, humanPlanMoved, planDateWords, humanPlanView, planBatch, planPasteText, planHostOf, HUMAN_PLAN_CLIENT_FNS,
};
