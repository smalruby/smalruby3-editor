'use strict';
/** github-answers.test.js — GitHub に書いた答えの受け取り（#6122・EPIC #6007 の J10・D18・D19）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const g = require('../src/github-answers');
const { setAutopilotBot } = require('../src/phases');

const at = (m) => `2027-01-02T03:${String(m).padStart(2, '0')}:00Z`;
const ms = (m) => Date.parse(at(m));
setAutopilotBot({ login: 'smalruby3-editor-bot[bot]', id: 297607354 });
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };
const human = (id, m, body) => ({ id: String(id), body, user: { login: 'me', type: 'User' }, createdAt: at(m) });
const bot = (id, m, body) => ({ id: String(id), body, user: BOT, createdAt: at(m) });
const ask = (id, m, round) => bot(id, m, `<!-- autopilot-monitor-questions issue=7 round=${round} -->\n質問`);

test('D19: いちばん新しい質問のコメントよりあとに書いた人間のコメントだけを、答えとして受け取る', () => {
    const list = [ask(1, 1, 1), human(2, 2, '前の質問への答え'), ask(3, 3, 2), bot(4, 4, '<!-- autopilot-away-notice -->\n@me #7 番が来ました'), human(5, 5, 'a')];
    const r = g.githubAnswer(list, [{ at: ms(6) }], 7);
    assert.deepStrictEqual(r, { round: 2, released: true, comments: [{ id: '5', body: 'a', at: ms(5) }] });
});

test('🙋 を外すまでは、届いたことにしない。質問より前に外した 🙋 も数えない', () => {
    assert.strictEqual(g.githubAnswer([ask(1, 3, 1), human(2, 4, 'a')], [], 7).released, false);
    assert.strictEqual(g.githubAnswer([ask(1, 3, 1), human(2, 4, 'a')], [{ at: ms(2) }], 7).released, false);
});

test('モニターの答えが先に Issue に書かれていれば、GitHub の答えは無い。質問のコメントが無いときも無い', () => {
    const list = [ask(1, 1, 1), bot(2, 2, '<!-- autopilot-monitor-answer issue=7 round=1 q=q1 -->'), human(3, 3, 'b')];
    assert.strictEqual(g.githubAnswer(list, [{ at: ms(4) }], 7), null);
    assert.strictEqual(g.githubAnswer([human(3, 3, 'b')], [{ at: ms(4) }], 7), null);
});

test('D18: 先の答えのあとに書いたコメントに、1 回だけ返事をする', () => {
    const settled = { 7: { round: 1, via: 'monitor', at: ms(10), lastId: null } };
    const late = (c) => ({ ...c, issue: 7 });
    const ctx = { now: ms(20), lateMs: 86_400_000, board: [{ issue: 7, hitl: false }], openIssues: [] };
    const r = g.lateReplies([late(human(1, 9, '前')), late(human(2, 11, 'b')), late(human(3, 12, 'c')), late(bot(4, 13, 'x'))], settled, ctx);
    assert.strictEqual(r.length, 1);
    assert.strictEqual(r[0].issue, 7);
    assert.match(r[0].body, /^<!-- autopilot-late-answer issue=7 round=1 -->\n/);
    assert.match(r[0].body, /先の答えで進めています/);
    assert.match(r[0].body, /モニター/);
    assert.deepStrictEqual(g.lateReplies([late(human(2, 11, 'b'))], { 7: { ...settled[7], replied: true } }, ctx), []);
});

test('D18: GitHub の答えが先なら、受け取ったコメントより新しいものだけに返す', () => {
    const settled = { 7: { round: 1, via: 'github', at: ms(10), lastId: '5' } };
    const ctx = { now: ms(20), lateMs: 86_400_000, board: [{ issue: 7, hitl: false }], openIssues: [] };
    assert.deepStrictEqual(g.lateReplies([{ ...human(5, 11, 'a'), issue: 7 }], settled, ctx), []);
    assert.strictEqual(g.lateReplies([{ ...human(6, 11, 'b'), issue: 7 }], settled, ctx).length, 1);
});

test('別の用で人間の番になっている・新しい質問が開いている・日がたった・ほかの Issue のコメントには、返事をしない', () => {
    const settled = { 7: { round: 1, via: 'monitor', at: ms(10), lastId: null } };
    const c = [{ ...human(2, 11, 'b'), issue: 7 }];
    const base = { now: ms(20), lateMs: 86_400_000, board: [{ issue: 7, hitl: false }], openIssues: [] };
    assert.deepStrictEqual(g.lateReplies(c, settled, { ...base, board: [{ issue: 7, hitl: true }] }), []);
    assert.deepStrictEqual(g.lateReplies(c, settled, { ...base, openIssues: [7] }), []);
    assert.deepStrictEqual(g.lateReplies(c, settled, { ...base, lateMs: 5 * 60_000 }), []);
    assert.deepStrictEqual(g.lateReplies([{ ...c[0], issue: 8 }], settled, base), []);
});

test('worker に渡す文: 何回めの質問への答えかと、コメントの中身。前の質問への答えは当てないと書く', () => {
    const t = g.renderGithubAnswersForPrompt(7, { round: 2, phase: 'implement', questions: [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: '残す' }] }], githubAnswers: [{ id: '5', body: 'a', at: ms(5) }] });
    assert.match(t, /round 2/);
    assert.match(t, /q1\. どちら/);
    assert.match(t, /`a` 残す/);
    assert.match(t, /^> a$/m);
    assert.match(t, /前の質問/);
});
