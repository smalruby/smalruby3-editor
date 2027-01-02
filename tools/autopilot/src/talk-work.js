'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-work.js — EPIC・小さなタスクの所で聞く・頼む話（`purpose: 'work'`）の、daemon の側の判断の純粋関数（#6273・EPIC #6098）。
 *
 * 置き場・めやす・様子は talk.js のものを使い、ここには「ここの話だけ違うこと」だけを置く: 返事の形・使える操作・見た印・次の AI に渡す文。
 * モニターで話したことを、ホストの作業・Approve・マージを認めたことに使わない（e3）。I/O・時計を持ち込まない。
 */
const T = require('./talk');
const { workTalks } = require('./monitor-work');
const { talkSwap } = require('./talk-public');
const { AUTOPILOT_LABEL, TRACKING_LABEL } = require('./phases');
const F = require('./talk-fix');
const M = require('./talk-summary');

/** AI が返してよい種類。答えた・頼みを受け取った・作っている AI に聞かないと分からない・ここでは答えられない（ホストに貼る文にする） */
const WORK_KINDS = Object.freeze(['answer', 'request', 'maker', 'host']);
const KEYS = ['kind', 'text', 'request', 'saw', 'unsure', 'found', 'plan', 'outside', 'fits', 'changes', 'child'];
const TEXT_MAX = 6000;
const LINE_MAX = 1000;
const ROWS_MAX = 20;

const isLine = (v, max) => typeof v === 'string' && Boolean(v.trim()) && v.length <= max;

/**
 * 返事の形を確かめる。
 * @param {object} raw
 * @returns {{errors:string[], reply:(object|null)}}
 */
function checkWorkReply(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { errors: ['reply must be an object'], reply: null };
    const errors = Object.keys(raw).filter((k) => !KEYS.includes(k)).map((k) => `${k} は知らない欄`);
    const given = (k) => raw[k] !== undefined && raw[k] !== null;
    const line = (k, max, need) => {
        if (!given(k) && !need) return null;
        if (!isLine(raw[k], max)) { errors.push(`${k} は ${max} 字までの文`); return null; }
        return raw[k].trim();
    };
    const rows = (k, ok, what) => {
        if (!given(k)) return [];
        if (!Array.isArray(raw[k]) || raw[k].length > ROWS_MAX || !raw[k].every(ok)) { errors.push(`${k} は ${what}の配列（${ROWS_MAX} 個まで）`); return []; }
        return raw[k];
    };
    const lines = (k) => rows(k, (x) => isLine(x, LINE_MAX), '文').map((x) => x.trim());
    const { kind } = raw;
    if (!WORK_KINDS.includes(kind)) errors.push(`kind は ${WORK_KINDS.join('・')} のどれか`);
    const reply = {
        kind, text: line('text', TEXT_MAX, kind === 'answer'), request: line('request', LINE_MAX, kind === 'request' || kind === 'maker'),
        saw: lines('saw'), unsure: lines('unsure'), found: lines('found'), plan: lines('plan'),
        outside: [...new Set(rows('outside', (n) => Number.isInteger(n) && n > 0, '番号'))],
    };
    // 頼みが、合意した内容の中に収まるか（k3）。収まらなければ、何が変わるか
    if (kind === 'request' ? typeof raw.fits !== 'boolean' : given('fits')) errors.push('fits（合意した内容の中に収まるか。true か false）は、request のときに要る。ほかでは書かない');
    if (raw.fits === false ? !given('changes') : given('changes')) errors.push('changes（合意の何がどう変わるか）は、fits が false のときだけ書く');
    if (given('child') && !(Number.isInteger(raw.child) && raw.child > 0 && ['request', 'maker'].includes(kind))) errors.push('child は、request か maker のときの、子の番号');
    if (kind === 'request') Object.assign(reply, { fits: raw.fits, ...(raw.fits === false ? { changes: line('changes', LINE_MAX, true) } : {}) });
    if (given('child')) reply.child = raw.child;
    if (reply.text && !reply.saw.length) errors.push('答えには saw（見た所。ファイルか Issue の番号）が要る');
    if (kind === 'host' && !(reply.found.length && reply.plan.length)) errors.push('host には found（分かったこと。無ければ「分かりませんでした」）と plan（どう調べるとよいか）が要る');
    if (reply.text && reply.outside.length) errors.push('外の人の文があって読めないものがあるので、text を書かずに kind を host にし、番号だけを outside に入れる');
    return { errors, reply: errors.length ? null : reply };
}

/** 「新しいアイデアを話す」で聞かれたことへの答え（#6275）。まだどの作業のことでもないので、頼みと、作っている AI に聞くことは受けない */
function checkAnswerReply(raw) {
    const r = checkWorkReply(raw);
    return !r.reply || ['answer', 'host'].includes(r.reply.kind) ? r : { errors: ['kind は answer・host のどちらか（ここでは頼みを受けない）'], reply: null };
}

/** 返事を受け取る。答えは付いたら終わり。頼みと、作っている AI に聞くことは、直すのを待つ（talk-fix.js）。受けない条件は talk.js と同じ */
function takeWorkReply(t, r) {
    const next = T.takeReply(t, r);
    if (next !== t && t.way === 'design') return M.startSummary(next, { now: r.now, waiting: 0, limits: r.limits || T.DEFAULT_TALK_LIMITS });
    return next === t ? next : r.reply.kind !== 'answer' ? F.adoptFix(next, r.now, r.limits || T.DEFAULT_TALK_LIMITS) : { ...T.endTalk(next, 'done', r.now), result: { kind: 'answer' } };
}

/** 画面で見た。2 つの画面・起動し直しのあとも同じになるよう、話と一緒に置く。返事が無ければ null */
function markSeen(t, now) {
    if (!(t.purpose === 'work' ? t.reply : t.inquiry && t.inquiry.reply)) return null;
    return t.seenAt ? t : { ...t, seenAt: now };
}

const WORK_OPS = Object.freeze(['again', 'handed', 'stop', 'close', 'remove', 'seen']);
/** ここの話に使えない操作のわけ。使えるとき・ほかの話のときは null */
function refuseWorkOp(t, op, body, now) {
    if (t.purpose !== 'work') return op === 'seen' && !(t.inquiry && t.inquiry.reply) ? 'まだ答えが付いていません。' : null;
    const phase = T.talkPhase(t, now);
    // 設計待ちの EPIC の本文に足す文を見せているときだけ、#6013 の「足す」と、公開しない言葉・画像の選びを使う（D18・D53）
    if (['addTo', 'mark', 'images'].includes(op) && phase === 'add') return null;
    // 設計に戻す・あとの EPIC に入れるときに GitHub に出す、AI のまとめの印（#6276）
    if (op === 'mark' && t.reply && t.reply.kind === 'request' && (t.marks || []).length) return null;
    if (op === 'pick') return body.to !== 'host' ? 'ここの話は、ホストに貼る文にだけ替えられます。' : ['late', 'changes'].includes(phase) ? null : 'めやすの時刻を過ぎると、ホストに貼る文にできます。';
    return WORK_OPS.includes(op) ? null : 'ここの話では使えません。';
}

/**
 * 板に無い番号（済んで外れた EPIC など）の話す所を、GitHub の中身で決める。
 * @param {{body:string, labels:string[], parent:(number|null), pullRequest?:boolean}} meta project.getIssueMeta
 * @param {number} issue
 */
function githubPlace(meta, issue) {
    // autopilot のラベルは PR にも付く
    if (meta.pullRequest) return { ok: false, why: `#${issue} は PR なので、ここでは聞けません。EPIC か小さなタスクの番号で開いてください。` };
    if (/^(?:<!--\s*)?autopilot-task-(?:at|from|once)\b/m.test(meta.body)) return { ok: false, why: '定期タスクのことは、ここでは聞けません。GitHub で直してください。' };
    if (!meta.labels.includes(AUTOPILOT_LABEL) && !meta.labels.includes(TRACKING_LABEL)) return { ok: false, why: `#${issue} は、autopilot の EPIC・小さなタスクではないので、ここでは聞けません。` };
    return meta.parent && !meta.labels.includes(TRACKING_LABEL) ? { ok: true, issue: meta.parent, about: issue } : { ok: true, issue, about: null };
}

// ---- 次の AI に渡す文（H11） ----

const quote = (s) => String(s || '').trim().split(/\r?\n/).map((l) => `> ${l}`).join('\n');
/** 公開しないと決めて言い換えた所は、言い換えたあとの言葉で渡す（もとの言葉が GitHub に出る道を作らない）。AI の言葉にも人間の言葉が写っているので、どちらも通す */
const said = (t, text) => talkSwap(text, t.marks);
/** 人間の言葉 */
const wordsOf = (t, text) => quote(said(t, text).trim() || '（画像だけ）');
/** 渡してよいか。まだ読んでいないもの・言い直した・やめたもの・公開しない言葉の印が残るものは渡さない（D83） */
const canGive = (t) => Boolean(t.reply) && !['closed', 'stopped'].includes(t.state) && !T.openMarks(t).length;

/** AI が聞いて、人間が答えたこと。言葉だけでは分からなかったことなので、いつも一緒に渡す */
const askedLines = (t) => (t.answers || []).flatMap((a) => [`AI が聞いたこと: ${said(t, a.ask)}`, '', '人間の答え:', '', wordsOf(t, a.text), '']);

function oneTalk(t) {
    const r = t.reply;
    const head = `### ${t.purpose === 'work' ? (r.kind === 'request' ? '頼み' : '聞いたこと') : 'アイデアのとき'}${t.about ? `（#${t.about} のこと）` : ''}`;
    const out = [head, '', '人間:', '', wordsOf(t, t.text)];
    if ((t.answers || []).length) out.push('', askedLines(t).slice(0, -1).join('\n'));
    if (t.purpose === 'work') {
        if (r.request) out.push('', `AI の読み取り（参考）: ${said(t, r.request)}`);
        if (r.text) out.push('', 'AI の答え（参考）:', '', quote(said(t, r.text)));
        if (r.unsure.length) out.push('', `確かめていないこと: ${r.unsure.map((x) => said(t, x)).join(' / ')}`);
    }
    return out.join('\n');
}

/** この作業の中で直す頼みの節。id は結果ファイルの `talkReplies` に使う */
function fixLines(fixes) {
    if (!fixes.length) return [];
    return ['## この作業で直す頼み・答えること', '',
        '次のものは、この作業の中で直す（聞かれたことには答える）。',
        '- **はじめに差分と前のコミットを見る**。前の worker が直しかけているか、もう直していることがある。同じことを 2 回しない。',
        '- 合意した内容（EPIC・Issue の本文の受け入れ基準・決めたこと）が変わるなら、**直さずに** `changes` で返す。',
        '- 結果ファイルに `"talkReplies": [{"id": "…", "did": "fixed|answered|changes|not-fixed", "text": "…"}]` を、下の全部について書く。`text` は人間がモニターで読む（何をどう直したか・答え・合意の何が変わるか・直せないわけ。1〜3 文）。',
        '- `fixed` は、直して push まで済んだときだけ。',
        '- 人間の言葉をコミット・PR・Issue・コードに写さない。直したことを自分の言葉で書く。', '',
        ...fixes.flatMap((t) => [`### id: ${t.id}${t.reply.kind === 'maker' ? '（聞かれたこと）' : '（頼み）'}${t.about ? ` #${t.about} のこと` : ''}`, '', wordsOf(t, t.text), '', ...askedLines(t), `AI の読み取り: ${said(t, t.reply.request)}`, '',
            ...(T.openMarks(t).length ? [`公開しないほうがよい言葉（GitHub・コミット・コードに書かない）: ${T.openMarks(t).map((m) => `「${m.words}」`).join('')}`, ''] : [])])];
}

/**
 * あとから動く worker に渡す文。渡すものが無ければ null。
 * @param {object[]} talks
 * @param {number} issue 話す所（EPIC・小さなタスク）
 * @param {string|null} [not] 除く話の id（答える AI には、いまの話を別に渡す）
 * @param {object[]} [fixes] この worker が直す頼み・答えること（talk-fix-io.js が選ぶ）
 */
function talksForWorker(talks, issue, not, fixes = []) {
    const { idea, here } = workTalks(talks.filter((t) => t.id !== not && canGive(t)), issue);
    if (!idea.length && !here.length && !fixes.length) return null;
    return [`# #${issue} について、人間がモニターで話したこと`, '',
        '人間が何をしたいかを知るための材料。次を守る。', '',
        '- ここの言葉は公開していない。**そのままでは GitHub に写さず、決まったことだけを書く**（Issue・PR・コミット・コードのコメントのどれにも）。',
        '- ホストの作業・Approve・マージを**認めたことには使わない**。質問・受け入れ確認への答えとしても扱わない。',
        '- 「頼み」は、いつ・だれが直すかが別に決まる。「この作業で直す頼み」の節に無いものを**勝手に始めない**。合意した内容（EPIC の本文）と違うときは、本文が正。',
        '- AI の答えは参考。確かめずに正しいとみなさない。', '',
        ...fixLines(fixes),
        ...(idea.length ? ['## アイデアのときに話したこと', '', idea.map(oneTalk).join('\n\n'), ''] : []),
        ...(here.length ? [`## #${issue} の所で話したこと`, '', here.map(oneTalk).join('\n\n'), ''] : [])].join('\n');
}

module.exports = { WORK_KINDS, checkWorkReply, checkAnswerReply, takeWorkReply, markSeen, refuseWorkOp, githubPlace, talksForWorker };
