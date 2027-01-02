'use strict';
/** host-turn.test.js — ホストの手が要るもの（外の人の文・ホストへの頼み・人間の push）が、だれの番かの判断（#6032・M9）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { hostState, hostMark, hostThreadQuery, wantsHostThread, outsideWroteAt, maskTitles, OUTSIDE_TITLE, UNKNOWN_TITLE } = require('../src/host-turn');
const { outsideBlockBody, parseOutsideBlockBody, HOST_ONLY_LABEL } = require('../src/outside-text');
const { taskMarker } = require('../src/task-issues');
const { HITL_LABEL, renderMonitorQuestionsComment, assistToQuestions } = require('../src/phases');

const H = 3600_000;
const T = Date.parse('2027-01-01T00:00:00Z');
const at = (h) => new Date(T + h * H).toISOString();
const BOT = { __typename: 'Bot', login: 'smalruby3-editor-bot', databaseId: 297607354 };
const ME = { __typename: 'User', login: 'takao' };
const EVE = { __typename: 'User', login: 'eve' };
const PERMS = { takao: 'admin', eve: 'read' };
const label = (type, name, h) => ({ __typename: type, createdAt: at(h), label: { name } });
const on = (name, h) => label('LabeledEvent', name, h);
const off = (name, h) => label('UnlabeledEvent', name, h);
const status = (s, h, number = 4) => ({ __typename: 'ProjectV2ItemStatusChangedEvent', createdAt: at(h), status: s, project: { number } });
const say = (author, body, h, o = {}) => ({ author, body, createdAt: at(h), lastEditedAt: null, url: `https://x/${h}`, ...o });
const stop = (findings = [{ number: 50, login: 'dependabot[bot]', what: '本文' }]) => say(BOT, outsideBlockBody(7, 'o/r', findings), 0);
const pr = (o = {}) => ({ number: 90, state: 'OPEN', isDraft: false, isCrossRepository: false, author: BOT, createdAt: at(5), reviewDecision: 'REVIEW_REQUIRED', commits: { nodes: [{ commit: { committedDate: at(5) } }] }, ...o });
const thread = (o = {}) => ({
    number: 7, state: 'OPEN', author: ME, lastEditedAt: null, labels: { nodes: [] },
    comments: { nodes: o.comments || [stop()] }, timelineItems: { nodes: [on(HOST_ONLY_LABEL, 0), on(HITL_LABEL, 0), ...(o.events || [])] },
    closedByPullRequestsReferences: { nodes: o.prs || [] }, headPrs: o.headPrs || [], branchAt: o.branchAt || null,
});
const stopped = { issue: 7, status: 'Blocked', hitl: true, labels: [HOST_ONLY_LABEL, HITL_LABEL] };
const taken = { issue: 7, status: 'In Progress', hitl: false, labels: [HOST_ONLY_LABEL] };
const run = (item, t, o = {}) => hostState(item, t, { permissions: PERMS, now: T + (o.h == null ? 1 : o.h) * H, staleMs: 24 * H, project: 4, others: o.others || [], asked: Boolean(o.asked) });
const pick = [status('In Progress', 2), off(HITL_LABEL, 2)];

test('外の人の文で止まった: だれが・どこに書いたかを、Bot の説明のコメントから読む', () => {
    const h = run(stopped, thread());
    assert.deepStrictEqual([h.kind, h.state, h.at, h.comment, h.reread], ['outside', 'stopped', T, null, false]);
    assert.deepStrictEqual(h.findings, [{ number: 50, login: 'dependabot[bot]', what: '本文' }]);
    // Bot のほかが目印を写しても信じない
    assert.deepStrictEqual(run(stopped, thread({ comments: [{ ...stop(), author: EVE }] })).findings, []);
});

test('止めた説明のコメントは、書いた形のまま読み戻せる', () => {
    const f = [{ number: 50, login: 'dependabot[bot]', what: '本文' }, { number: null, login: null, what: '文' }, { number: 7, login: 'eve', what: 'コメント' }];
    assert.deepStrictEqual(parseOutsideBlockBody(outsideBlockBody(7, 'o/r', f)), f);
    assert.strictEqual(parseOutsideBlockBody('続けてください'), null);
});

test('D29: してほしいことは、止まったあとに人間が書いたコメントだけ。書いたとおりに出す（D55）', () => {
    const c = (...comments) => run(stopped, thread({ comments }), { h: 9 }).comment;
    assert.strictEqual(c(say(ME, '前の話', -1), stop()), null);
    assert.strictEqual(c(stop(), say(EVE, '続けて', 1)), null);
    assert.strictEqual(c(stop(), say(BOT, 'メモ', 1)), null);
    assert.strictEqual(c(stop(), say(ME, '  ', 1)), null);
    assert.deepStrictEqual(c(stop(), say(ME, '直して\n<b>', 1), say(ME, '版は 3', 2)), { at: T + 2 * H, url: 'https://x/2', text: '版は 3' });
});

test('D30: 人間のコメントのあとで外の人がまた書いたら「読む」だけを戻す。外の PR の書きこみ・書きかえも見る', () => {
    const mine = say(ME, '直して', 2);
    const r = (comments, others) => { const h = run(stopped, thread({ comments }), { h: 9, others }); return [h.reread, Boolean(h.comment)]; };
    assert.deepStrictEqual(r([stop(), say(EVE, 'a', 1), mine]), [false, true]);
    assert.deepStrictEqual(r([stop(), mine, say(EVE, 'b', 3)]), [true, true]);
    assert.deepStrictEqual(r([stop(), say(EVE, 'a', 1, { lastEditedAt: at(4) }), mine]), [true, true]);
    const other = { __typename: 'PullRequest', number: 50, author: EVE, lastEditedAt: at(3), comments: { nodes: [] }, reviews: { nodes: [] } };
    assert.deepStrictEqual(r([stop(), mine], [other]), [true, true]);
    assert.strictEqual(outsideWroteAt({ ...other, lastEditedAt: null, reviews: { nodes: [say(EVE, '', 6)] } }, PERMS), T + 6 * H);
});

test('M9: ホストの AI が引き取ると「進めています」。コメントが無くても同じ（D32）', () => {
    assert.strictEqual(run(taken, thread({ events: pick }), { h: 3 }).state, 'working');
    // 🙋 だけ外れて Blocked のままなら、だれも引き取っていない
    assert.strictEqual(run({ ...stopped, hitl: false }, thread({ events: [off(HITL_LABEL, 2)] }), { h: 3 }).state, 'stopped');
});

test('D32・D42: 24 時間動きが無ければ止まったとみなす。コメント・push・状態の変更は動き、外の人の書きこみは動きではない', () => {
    const s = (o, h) => run(taken, thread({ events: pick, ...o }), { h }).state;
    assert.strictEqual(s({}, 25.9), 'working');
    assert.strictEqual(s({}, 26), 'stale');
    assert.strictEqual(s({ comments: [stop(), say(BOT, '進めた', 10)] }, 33), 'working');
    assert.strictEqual(s({ branchAt: at(10) }, 33), 'working');
    assert.strictEqual(s({ events: [...pick, status('Review', 10)] }, 33), 'working');
    assert.strictEqual(s({ events: [...pick, status('Review', 10, 99)] }, 33), 'stale');
    assert.strictEqual(s({ comments: [stop(), say(EVE, 'x', 10)] }, 33), 'stale');
    assert.strictEqual(s({ comments: [stop(), say(BOT, '<!-- autopilot-sticky-status -->', 10)] }, 33), 'stale');
});

test('D33: ホストの AI の PR が Approve 待ちになったら「確かめる」。引き取る前からある PR・外の人の PR・下書きは違う', () => {
    const s = (p, item = taken) => { const h = run(item, thread({ events: pick, prs: [p] }), { h: 6 }); return [h.state, h.pr]; };
    assert.deepStrictEqual(s(pr()), ['review', 90]);
    assert.deepStrictEqual(s(pr({ createdAt: at(-9), commits: { nodes: [{ commit: { committedDate: at(-9) } }] } })), ['working', null]);
    assert.deepStrictEqual(s(pr({ isCrossRepository: true })), ['working', null]);
    assert.deepStrictEqual(s(pr({ author: EVE })), ['working', null]);
    assert.deepStrictEqual(s(pr({ isDraft: true })), ['working', null]);
    assert.deepStrictEqual(s(pr({ reviewDecision: 'CHANGES_REQUESTED' })), ['working', null]);
    assert.deepStrictEqual(s(pr({ reviewDecision: 'CHANGES_REQUESTED' }), { ...taken, hitl: true }), ['review', 90]);
    assert.strictEqual(run(taken, thread({ events: pick, headPrs: [pr()] }), { h: 6 }).pr, 90);
    // PR が無くても、引き取ったあとで 🙋 が付けば人間の番
    assert.deepStrictEqual((({ state, pr: n }) => [state, n])(run({ ...taken, hitl: true }, thread({ events: pick }), { h: 6 })), ['review', null]);
});

test('止め直したら、前の回のコメント・引き取りを使わない', () => {
    const t = thread({ comments: [stop(), say(ME, '直して', 1)], events: [...pick, off(HOST_ONLY_LABEL, 20), on(HOST_ONLY_LABEL, 30)] });
    const h = run(stopped, t, { h: 31 });
    assert.deepStrictEqual([h.state, h.at, h.comment], ['stopped', T + 30 * H, null]);
});

const assist = { kind: 'host', what: '数を読む', instructions: 'notes/host-handoff/a/INSTRUCTIONS.md', sha256: 'a'.repeat(64) };
const ask = () => say(BOT, renderMonitorQuestionsComment(7, 1, assistToQuestions(assist), { phase: 'implement', assist }), 0);
const asked = { issue: 7, status: 'Blocked', hitl: true, labels: [HITL_LABEL] };

test('ホストへの頼み: 頼みのコメントを開ける。Bot の目印で引き取り・済みが分かる', () => {
    const r = (comments, h = 3) => run(asked, { ...thread({ comments }), timelineItems: { nodes: [on(HITL_LABEL, 0)] } }, { asked: true, h });
    assert.deepStrictEqual([r([ask()]).kind, r([ask()]).state, r([ask()]).readUrl], ['ask', 'stopped', 'https://x/0']);
    assert.strictEqual(r([ask(), say(BOT, `${hostMark('working')} 引き取りました`, 1)]).state, 'working');
    assert.strictEqual(r([ask(), say(ME, `${hostMark('working')} にせもの`, 1)]).state, 'stopped');
    assert.strictEqual(r([say(BOT, hostMark('working'), -1), ask()]).state, 'stopped');
    assert.strictEqual(r([ask(), say(BOT, hostMark('working'), 1)], 25).state, 'stale');
    assert.strictEqual(r([ask(), say(BOT, hostMark('working'), 1), say(BOT, hostMark('done'), 2)]).state, 'done');
});

test('人間の push: workflow の差分のコメントで見分ける。🙋 を外したあとは出さない', () => {
    const diff = say(BOT, '<!-- autopilot-protected-diff -->\n差分', 1);
    const t = (events) => ({ ...thread({ comments: [diff] }), timelineItems: { nodes: events } });
    assert.deepStrictEqual((({ kind, state }) => [kind, state])(run(asked, t([on(HITL_LABEL, 1.1)]), { h: 2 })), ['push', 'stopped']);
    assert.strictEqual(run(asked, t([on(HITL_LABEL, 1.1), off(HITL_LABEL, 2), on(HITL_LABEL, 3)]), { h: 4 }), null);
    assert.strictEqual(run({ ...asked, hitl: false }, t([]), { h: 2 }), null);
    assert.strictEqual(run(asked, thread({ comments: [{ ...diff, author: ME }], events: [] }), { h: 2 }), null);
});

test('定期のタスクのホストへの頼みも出す。頼みでない結果が後にあれば出さない', () => {
    const res = (h, host) => say(BOT, `${taskMarker({ run: 1, at: T, next: null, state: 'asked', sha: 'a'.repeat(64) })}\n${host ? '<!-- autopilot-task-host dir=notes/host-handoff/0123456789abcdef -->\n' : ''}結果`, h);
    const t = (...comments) => ({ ...thread({ comments }), timelineItems: { nodes: [] } });
    const item = { ...asked, kind: 'Task', status: 'Backlog' };
    assert.strictEqual(run(item, t(res(0, true))).kind, 'task');
    assert.strictEqual(run(item, t(res(0, true), res(0.5, false))), null);
});

test('GitHub を読めないときは、ラベルと Status だけで決め、止まったとは言わない', () => {
    assert.strictEqual(run(stopped, null, { h: 99 }).state, 'stopped');
    assert.strictEqual(run(taken, null, { h: 99 }).state, 'working');
    assert.strictEqual(run(asked, null), null);
    assert.strictEqual(run(asked, null, { asked: true }).kind, 'ask');
});

test('会話を読むのは、ホストの手が要るかもしれないものだけ', () => {
    assert.ok(wantsHostThread(taken, false));
    assert.ok(wantsHostThread(asked, false));
    assert.ok(wantsHostThread({ issue: 1, status: 'Backlog', kind: 'Task', hitl: true, labels: [] }, false));
    assert.ok(!wantsHostThread({ issue: 1, status: 'Review', hitl: true, labels: [] }, false));
    assert.ok(!wantsHostThread({ ...stopped, status: 'Close' }, false));
    const q = hostThreadQuery('o/r', [7]);
    assert.match(q, /i7: issue\(number:7\)/);
    assert.match(q, /headRefName:"topic\/autopilot-7"/);
});

test('D34: 外の人が作った Issue の題名は出さない。確かめられない人のものも出さない', () => {
    const items = [{ issue: 1, title: 'a', author: { login: 'takao', type: 'User' } }, { issue: 2, title: 'b', author: { login: 'eve', type: 'User' } },
        { issue: 3, title: 'c', author: { login: 'dependabot[bot]', type: 'Bot' } }, { issue: 4, title: 'd', author: { login: 'x', type: 'User' } }, { issue: 5, title: 'e' }];
    const out = maskTitles(items, PERMS, ['x']);
    assert.deepStrictEqual(out.map((i) => i.title), ['a', OUTSIDE_TITLE, OUTSIDE_TITLE, UNKNOWN_TITLE, 'e']);
    assert.strictEqual(items[1].title, 'b');
});
