'use strict';
/**
 * github-answers.js — モニターを開けないときに、GitHub に書いた答えの受け取り方の純粋関数（#6122・EPIC #6007 の J10・D18・D19）。
 *
 * 答えが届いたのは、コメントを書いて 🙋 を外したとき（コメントだけでは動かさない・state-machine.md の I3）。
 * 渡されるコメントは信用する書き手のものだけ（project.js の listIssueComments）。I/O・`Date.now()` は持ち込まない。
 */
const { toMs, isAutopilotMarkerComment, isBotUser, isGateReleased, blockedResumePhase, itemHasHitl, TERMINAL_STATUSES } = require('./phases');
const { isEpicLike } = require('./epic-design-gate');

/** GitHub の答えが先に届いていたとき、モニターで送った人に出す文（D18） */
const FIRST_MESSAGE = 'GitHub に書いた答えが先に届いているので、その答えで進めています。いまの答えは送っていません';

const lateMarker = (issue, round) => `<!-- autopilot-late-answer issue=${issue} round=${round} -->`;
const isHuman = (c) => Boolean(c && c.user) && !isBotUser(c.user);

/**
 * いちばん新しい質問への、GitHub に書いた答え（D19: その質問のコメントよりあとに、人間が書いたもの）。
 * @param {Array<{id:string, body:string, user:object, createdAt:string}>} comments 古い順
 * @param {Array<{at:number}>} unlabels Issue の 🙋 を外した記録
 * @param {number} issue
 * @returns {{round:number, released:boolean, comments:Array<{id:string, body:string, at:number}>}|null}
 *   質問が無い・モニターの答えがもう書かれているときは null。released は、質問のあとに 🙋 が外れたか
 */
function githubAnswer(comments, unlabels, issue) {
    const re = new RegExp(`^<!-- autopilot-monitor-questions issue=${Number(issue)} round=(\\d+) -->`);
    let ask = null;
    for (const c of comments || []) {
        const m = isAutopilotMarkerComment(c) && re.exec(c.body || '');
        if (m && (!ask || Number(m[1]) >= ask.round)) ask = { round: Number(m[1]), at: toMs(c.createdAt) };
    }
    if (!ask) return null;
    const answered = `<!-- autopilot-monitor-answer issue=${Number(issue)} round=${ask.round} q=`;
    if (comments.some((c) => isAutopilotMarkerComment(c) && (c.body || '').includes(answered))) return null;
    return {
        round: ask.round,
        released: (unlabels || []).some((u) => u && Number(u.at) > ask.at),
        comments: comments.filter((c) => isHuman(c) && toMs(c.createdAt) > ask.at).map((c) => ({ id: String(c.id), body: c.body, at: toMs(c.createdAt) })),
    };
}

/**
 * 止まった（Blocked）Issue のうち、質問に GitHub で答えていれば、止まる前の段へ戻すもの。
 * 🙋 を外しただけの Blocked は triage / address-review へ回る（phases.js の `blockedResumePhase`）ので、見分けないと、
 * 質問した段ではない worker が答えを受け取って使い切ってしまう。EPIC は設計の確かめ（epic-design-gate.js）が要るので入れない。
 * @param {object[]} items tick の一覧
 * @param {object} contexts issue 番号 → phaseForItem の ctx
 * @param {function(number): (object|null)} entryOf 質問の置き場の 1 件
 * @returns {number[]}
 */
function resumeCandidates(items, contexts, entryOf) {
    return (items || []).filter((it) => {
        const ctx = contexts[it.issue] || {};
        if (isEpicLike(it) || ctx.monitorReleased || !blockedResumePhase(it, { monitorReleased: true }) || !isGateReleased(it, ctx)) return false;
        const e = entryOf(it.issue);
        return Boolean(e) && (e.status === 'open' || e.via === 'github');
    }).map((it) => it.issue);
}

/** 先の答えの覚えのうち、まだあとの答えを見るもの */
function settledInTime(settled, now, lateMs) {
    return Object.fromEntries(Object.entries(settled || {}).filter(([, s]) => s && now - s.at <= lateMs));
}

/**
 * あとから GitHub に書いた答えへの返事（D18）。1 つの質問に 1 回だけ。
 * ほかの用で人間の番になっているもの（🙋）・新しい質問が開いているものは、その用への返事かもしれないので何も返さない。
 * 済んだ・一覧に無いものにも返さない（もう「進めています」ではない）。
 * @param {object[]} comments 最近のコメント（issue 付き）
 * @param {Object<string, {round:number, via:('monitor'|'github'), at:number, lastId:(string|null), replied?:boolean}>} settled
 * @param {{now:number, lateMs:number, items:object[], openIssues:number[]}} ctx items は tick の一覧か板（どちらの形でもよい）
 * @returns {Array<{issue:number, body:string}>}
 */
function lateReplies(comments, settled, ctx) {
    return Object.entries(settledInTime(settled, ctx.now, ctx.lateMs)).flatMap(([k, s]) => {
        const issue = Number(k);
        const item = ctx.items.find((x) => x.issue === issue);
        if (s.replied || ctx.openIssues.includes(issue) || !item || itemHasHitl(item) || TERMINAL_STATUSES.has(item.status)) return [];
        const late = (comments || []).some((c) => c.issue === issue && isHuman(c) && toMs(c.createdAt) > s.at && (!s.lastId || Number(c.id) > Number(s.lastId)));
        if (!late) return [];
        return [{ issue, body: [
            lateMarker(issue, s.round),
            '先の答えで進めています。',
            '',
            `この質問（${s.round} 回め）には、先に${s.via === 'github' ? ' GitHub ' : 'モニター'}で答えが届いています。あとのコメントは、この質問の答えとしては受け取っていません。`,
        ].join('\n') }];
    });
}

/**
 * GitHub に書いた答えを worker に渡す文（AUTOPILOT_ANSWERS_FILE の中身）。
 * @param {number} issue
 * @param {object} entry 質問の置き場の 1 件 { round, phase, questions, githubAnswers }
 * @returns {string}
 */
function renderGithubAnswersForPrompt(issue, entry) {
    const lines = [
        `<!-- autopilot-monitor-answers issue=${issue} round=${entry.round} -->`,
        `# 人間の答え（#${issue}・${entry.phase || '-'} の質問・round ${entry.round}）`,
        '',
        '人間が GitHub のコメントで答え、🙋 を外しました。下の質問への答えとして読み、この答えに従って続けてください。',
        'これより前のコメントは前の質問への答えなので、この質問には当てないでください。もう一度同じことを質問しないでください。',
        '', '## 質問',
    ];
    for (const q of entry.questions || []) {
        lines.push('', `### ${q.id}. ${q.text}`, ...(q.options || []).map((o) => `- \`${o.key}\` ${o.label}`));
    }
    lines.push('', '## GitHub に書かれた答え');
    for (const c of entry.githubAnswers || []) lines.push('', ...String(c.body).split('\n').map((l) => `> ${l}`));
    return `${lines.join('\n')}\n`;
}

module.exports = { FIRST_MESSAGE, githubAnswer, resumeCandidates, settledInTime, lateReplies, renderGithubAnswersForPrompt };
