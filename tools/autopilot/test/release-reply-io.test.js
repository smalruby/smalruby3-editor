'use strict';
/** release-reply-io.test.js — 返事の様子を板に載せる・止まったときに人間に知らせる・そろうまで「認める」に進めない（#6079・D18・D33）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const rc = require('../src/release-check');
const rr = require('../src/release-reply');
const { normalizeBoardEnrichment, getAutopilotBot } = require('../src/phases');
const { forYouModel } = require('../src/human-action');
const { attachReply } = require('../src/release-reply-io');
const { boardNeeds } = require('../src/aside');

const BOT = { __typename: 'Bot', login: getAutopilotBot().login, databaseId: getAutopilotBot().id };
const H = 3600000;
const T = Date.parse('2027-01-01T00:00:00Z');
const at = (ms) => new Date(ms).toISOString();
const review = { author: BOT, createdAt: at(T), body: rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }], comment: '遅い' }) };
const asUser = (c) => ({ ...c, user: { login: BOT.login, type: 'Bot', id: BOT.databaseId } });
const reply = { author: BOT, createdAt: at(T), body: rr.addReply([asUser(review)], 5, { id: 'C', kind: 'answer', text: 'はい' }, T + H).body };
const item = (o = {}) => ({ issue: 7, title: '題', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: false, labels: ['🧭 tracking'], agreed: true,
    subIssues: { total: 2, completed: 1 }, prs: [], url: 'https://github.com/o/r/issues/7', ...o });
const extra = (nodes) => normalizeBoardEnrichment({ comments: { nodes } }).releaseComments;
const attach = (x, nodes, now, state = {}, kept = null) => { attachReply(x, extra(nodes), { now: () => now, settings: {} }, state, kept); return x; };

test('板に、返事の残りが載る。ほかの人のコメントは読まない。見えなくなっても、前に見たものを覚えている', () => {
    const state = {};
    assert.deepStrictEqual(attach(item(), [review], T, state).releaseReply.left, ['C']);
    assert.deepStrictEqual(attach(item(), [], T, state).releaseReply.left, ['C']);
    assert.deepStrictEqual(attach(item(), [review, { ...reply, author: { __typename: 'User', login: BOT.login } }], T, state).releaseReply.left, ['C']);
    assert.deepStrictEqual(attach(item(), [reply, review], T, state).releaseReply.left, []);
    assert.strictEqual(attach(item(), [{ author: BOT, body: rc.releaseCheckMarker(6) + '\n### R1. 題' }], T, state).releaseReply, null);
    assert.strictEqual(attach(item({ kind: 'Issue' }), [], T, {}).releaseReply, null);
});
test('返事が無いまま 2 時間たつと、作業机に人間の行が出る。GitHub を読めないあいだは、時計だけで変えない（D33・#5985）', () => {
    const rows = (x) => forYouModel({ items: [x], humanWait: [], running: [] }, { now: T }).sections.flatMap((s) => s.rows || s.items || []).map((r) => r.issue);
    const fresh = attach(item(), [review], T + H);
    assert.deepStrictEqual([fresh.releaseReply.stale, rows(fresh)], [false, []]);
    const old = attach(item(), [review], T + 3 * H);
    assert.deepStrictEqual([old.releaseReply.stale, rows(old)], [true, [7]]);
    assert.strictEqual(attach(item(), [], T + 9 * H, {}, fresh).releaseReply.stale, false);
    assert.strictEqual(attach(item(), [reply, review], T + 9 * H).releaseReply.stale, false, '返事がそろえば、直しの長さは止まりとみなさない');
});
test('全部［よい］でも、気づきに返事が無いあいだは「認める」に進まない（D33）', () => {
    const merge = { pr: 9, head: 'abc' };
    assert.strictEqual(attach(item({ hitl: true, aiStatus: 'Release Check', releaseMerge: merge }), [review], T).releaseMerge, null);
    assert.strictEqual(attach(item({ hitl: true, aiStatus: 'Release Check', releaseMerge: merge }), [reply, review], T).releaseMerge, merge);
});
test('止まったときの行は「いまはやらない」に外せる。返事が書き足されて、また止まったら、別の用として戻ってくる', () => {
    const needs = (x) => boardNeeds({ items: [x], running: [] })[7];
    const stuck = attach(item(), [review], T + 3 * H);
    assert.strictEqual(needs(stuck).length, 1);
    assert.deepStrictEqual(needs(attach(item(), [review], T + H)), [], '止まっていなければ、用は無い');
    const two = { ...review, body: rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ng', note: 'x' }], comment: '遅い' }) };
    const part = { ...reply, body: rr.addReply([asUser(two)], 5, { id: 'C', kind: 'answer', text: 'はい' }, T + 2 * H).body };
    assert.notDeepStrictEqual(needs(attach(item(), [two], T + 9 * H)), needs(attach(item(), [part, two], T + 9 * H)));
});
test('同じ回のコメントが 2 つ見えたら、あとで書いた返事を使う（板は、更新の新しい順に届く）', () => {
    const old = { ...reply, body: reply.body.replace('"replies":[{', '"replies":[],"x":[{') };
    assert.deepStrictEqual(attach(item(), [reply, old, review], T).releaseReply.left, []);
});
