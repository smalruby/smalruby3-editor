// SPDX-License-Identifier: MIT
'use strict';
/** release-plan-cli.test.js — ［まだ出さない］の理由に、代わりの案を返す道具（#6080・B11・D24・D32）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { run } = require('../bin/release-plan');
const rc = require('../src/release-check');
const a = require('../src/release-approve');
const { getAutopilotBot } = require('../src/phases');

const bot = getAutopilotBot();
const V1 = 'a'.repeat(40);
const V2 = 'b'.repeat(40);
const said = (body, id) => ({ id, body, created_at: '2027-01-01T00:00:00Z', user: { login: bot.login, type: 'Bot', id: bot.id } });
const ok = (head) => rc.releaseResultMarker(5, { allOk: true, pr: 9, head });
const ask = (n, head = V1) => a.askComment({ round: 5, head, n, reason: 'まだ早い' });
function github(bodies, head = V1) {
    const wrote = [];
    const gh = (args, input) => {
        if (args.includes('-X')) { wrote.push([args[2], args[3], input && JSON.parse(input).body]); return ''; }
        if (args[1].endsWith('/pulls/9')) return `${head}\n`;
        return bodies.map((b, i) => JSON.stringify(said(b, i + 1))).join('\n');
    };
    return { wrote, go: (...argv) => run(argv, { gh, repo: 'o/r' }) };
}

test('案を書くと、理由と同じ回・同じ n のコメントになり、段が plan でなくなる', async () => {
    const g = github([ok(V1), ask(1)]);
    assert.deepStrictEqual(await g.go('add', '7', '--round', '5', '--n', '1', '--text', '来週に出す', '--issue', '12'), { ok: true, round: 5, n: 1 });
    assert.deepStrictEqual(g.wrote[0].slice(0, 2), ['POST', 'repos/o/r/issues/7/comments']);
    const all = [said(ok(V1), 1), said(ask(1), 2), said(g.wrote[0][2], 3)];
    assert.deepStrictEqual(a.approveTalk(all, 5)[0].plan, { text: '来週に出す', issues: [12] });
    assert.strictEqual(a.pendingAsk(all, 5), null);
});
test('もう一度書くと置きかわる（二重に書かない）', async () => {
    const g = github([ok(V1), ask(1), a.planComment({ round: 5, head: V1, n: 1, text: '前の案' })]);
    await g.go('add', '7', '--round', '5', '--n', '1', '--text', '直した案');
    assert.deepStrictEqual(g.wrote.map((w) => w.slice(0, 2)), [['PATCH', 'repos/o/r/issues/comments/3']]);
});
test('考えているあいだに版が変わったら、案を書かずに stale を返す（D32）', async () => {
    const g = github([ok(V1), ask(1)], V2);
    assert.deepStrictEqual(await g.go('add', '7', '--round', '5', '--n', '1', '--text', 'x'), { stale: true, from: 'aaaaaaa', to: 'bbbbbbb', exitCode: 3 });
    assert.deepStrictEqual(g.wrote, []);
});
test('理由の無い n・空の案・知らない引数は断る', async () => {
    const g = github([ok(V1), ask(1)]);
    await assert.rejects(g.go('add', '7', '--round', '5', '--n', '2', '--text', 'x'), /理由がありません/);
    await assert.rejects(g.go('add', '7', '--round', '5', '--n', '1', '--text', ' '), /案の文/);
    await assert.rejects(g.go('add', '7', '--round', '5', '--n', '1', '--texts', 'x'), /読めません/);
    await assert.rejects(g.go('add', '7', '--round', '5', '--n', '1', '--text', 'x', '--issue', 'abc'), /--issue/);
    assert.deepStrictEqual(g.wrote, []);
});
test('版が変わって「認める」を始めからやり直したら、前の版の理由に案を求めない（D32）', () => {
    const all = [ok(V1), ask(1), ok(V2)].map(said);
    assert.strictEqual(a.pendingAsk(all, 5), null);
    assert.strictEqual(a.pendingAsk([...all, said(ask(2, V2), 9)], 5).n, 2);
});
test('案の文の秘密は伏せる。答えた PR のレビュー・コメントは --seen で目印に残り、次の確かめで止まらない', async () => {
    const g = github([ok(V1), ask(1)]);
    const secret = `ghp_${'x'.repeat(36)}`;
    await g.go('add', '7', '--round', '5', '--n', '1', '--text', `来週に ${secret}`, '--seen', 'review-3,comment-4');
    const body = g.wrote[0][2];
    assert.doesNotMatch(body, /ghp_/);
    assert.match(body, /来週に/);
    const handled = rc.handledPrFeedbackRefs({ epic: 7, existingBodies: [], comments: [said(body, 9)] });
    assert.deepStrictEqual([...handled].sort(), ['comment-4', 'review-3']);
    await assert.rejects(g.go('add', '7', '--round', '5', '--n', '1', '--text', 'x', '--seen', 'abc'), /--seen/);
});
