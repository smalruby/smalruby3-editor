'use strict';
/** epic-restart-comment.test.js — 止まったときのコメントの案内を、分解済みの EPIC ではモニターの手順と同じにする（#6071）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
    detectStuck, epicRestartSteps, patchBoardKids, failureBlockBody, stoppedBlockBody, errorBlockBody, stuckBlockBody, checkpointEscalationBody,
} = require('../src/daemon');
const { baseFollowConflictBody, resolveConflictFailureBody, dirtyWorktreeBlockBody, untrustedIssueBody } = require('../src/phases');
const { epicHalted, restartSteps } = require('../src/human-action');

const TRACK = '🧭 tracking';
const cfg = { repo: 'o/r', owner: 'o', project: 4, projectId: 'P', fields: {}, now: () => 100 * 60_000, stuckMs: 1000 };
const epic = (o = {}) => ({ issue: 7, itemId: 'I7', kind: 'EPIC', status: 'In Progress', aiStatus: 'Release Check', labels: [TRACK], ...o });
const read = (total, completed, agreed = true) => ({ readToken: async () => 't', getBoardEnrichment: async () => ({ 7: { subIssues: { total, completed }, agreed } }) });
/** 分解の途中で止まった EPIC（🧭 なし）の手順 */
const REDO = /^理由を確かめ、直したら、🙋 を外す。AI が分解をやり直す/;
const plan = { reason: 'edit', login: 'eve', known: true };
/** 止まったときのコメント全部。steps は分解済みの EPIC の手順 */
const bodies = (steps) => ({
    failure: failureBlockBody('s', 7, 'r', steps), stopped: stoppedBlockBody('s', steps), error: errorBlockBody('s', 'r', steps), stuck: stuckBlockBody(epic(), 65, steps),
    checkpoint: checkpointEscalationBody(epic(), 4, 3, steps), follow: baseFollowConflictBody('s', 7, 'origin/develop', 'd', steps),
    resolve: resolveConflictFailureBody('origin/develop', ['a'], 'r', steps), dirty: dirtyWorktreeBlockBody('origin/develop', ['a'], steps),
    edited: untrustedIssueBody(plan, steps), unknown: untrustedIssueBody({ ...plan, known: false }, steps),
});

test('分解済みの EPIC のコメントには、どれもモニターと同じ手順を書き、「🙋 を外すと再開」と書かない', () => {
    const steps = restartSteps({ ...epic(), hitl: true, agreed: true, subIssues: { total: 2, completed: 2 } });
    assert.match(steps, /Status を In Progress に戻して 🙋 を外す/);
    for (const [name, body] of Object.entries(bodies(steps))) {
        assert.ok(body.includes(steps), name);
        assert.match(body, /\*\*人間の対応\*\*/, name);
        assert.doesNotMatch(body, /外すと|外すか|外してください|再トリアージ/, name);
    }
});

test('EPIC でない Issue・分ける前の EPIC のコメントは、いままでどおり 🙋 を外す案内', () => {
    for (const [name, body] of Object.entries(bodies(null))) assert.match(body, /🙋[^。]*外/, name);
    assert.match(bodies(null).error, /原因を取り除いた上で `🙋 HITL` を外すと autopilot が再開します（PR があれば指摘対応、無ければ再トリアージ）。$/);
});

test('epicRestartSteps: 子の数と合意の行は、止まったときに読み直して決める', async () => {
    const steps = (item, deps, state = {}) => epicRestartSteps(item, cfg, state, () => {}, deps);
    assert.match(await steps(epic(), read(2, 2)), /AI がリリース確認を続ける/);
    // 分解の途中で止まったものは、子の有無によらず、🙋 を外すと分解をやり直す（#6308）
    for (const r of [read(3, 0), read(0, 0)]) assert.match(await steps(epic({ aiStatus: 'Decomposing', labels: [] }), r), REDO);
    // 合意の無いまま分解を始めさせない
    assert.match(await steps(epic({ aiStatus: 'Decomposing', labels: [] }), read(3, 0, false)), /「合意:」の行を書いてから、🙋 を外す。AI が分解をやり直す/);
    // 🧭 が付いていれば、いままでどおりの手順
    assert.match(await steps(epic({ aiStatus: 'Decomposing' }), read(3, 0)), /子がそろっているか.*AI Status を EPIC Decomposed に/);
    // 分解を始める前に止まったものは、先に子が付いていても、🙋 を外すと再開する（分解済みにする手順を書かない・#5553）
    for (const aiStatus of [null, 'Triaging']) assert.strictEqual(await steps(epic({ aiStatus, labels: [] }), read(1, 0)), null);
    const never = { readToken: async () => { throw new Error('読まないはず'); }, getBoardEnrichment: async () => { throw new Error('読まないはず'); } };
    assert.strictEqual(await steps(epic({ kind: 'Issue', labels: [] }), never), null);
    assert.strictEqual(await steps(epic({ kind: 'Task' }), never), null);
    // 読めなければ、板の値を使う
    const board = { board: { items: [{ issue: 7, subIssues: { total: 2, completed: 1 }, agreed: true }] } };
    assert.match(await steps(epic({ aiStatus: 'EPIC Decomposed', labels: [] }), never, board), /残りの子が全部済むと/);
});

test('外部の人が書いた EPIC は、本文を直しても動かないので、書き直しの案内のまま。権限の読み取りの失敗のときだけ手順を出す', () => {
    const steps = restartSteps({ ...epic(), hitl: true, agreed: true, subIssues: { total: 2, completed: 2 } });
    const author = { ...plan, reason: 'author' };
    assert.strictEqual(untrustedIssueBody(author, steps), untrustedIssueBody(author));
    const unknown = untrustedIssueBody({ ...author, known: false }, steps);
    assert.ok(unknown.includes(steps));
    assert.match(unknown, /自分の Issue/);
    assert.doesNotMatch(unknown, /本文を書き直してください|🙋 を外すと/);
});

test('分解の途中の区切りで止まったものは、先にある子が全部済んでいても、リリース確認の続きと言わない（#6308）', async () => {
    const it = epic({ aiStatus: 'Awaiting Continuation', labels: [] });
    for (const r of [read(3, 0), read(3, 3), read(0, 0)]) {
        const steps = await epicRestartSteps(it, cfg, {}, () => {}, r);
        assert.match(steps, REDO);
        assert.doesNotMatch(steps, /リリース確認|Status を/);
    }
    // 🧭 の付いたものは変わらない
    const tracked = (r) => epicRestartSteps(epic({ aiStatus: 'Awaiting Continuation' }), cfg, {}, () => {}, r);
    assert.match(await tracked(read(3, 0)), /子がそろっているか.*AI Status を EPIC Decomposed に/);
    assert.match(await tracked(read(3, 3)), /AI がリリース確認を続ける/);
});

test('分解の途中で止まった EPIC のコメントは、🙋 を外すだけで分解をやり直せることを書く（#6308）', () => {
    const steps = restartSteps(epic({ status: 'Blocked', aiStatus: 'Decomposing', labels: [], hitl: true, agreed: true, subIssues: { total: 2, completed: 0 } }));
    for (const [name, body] of Object.entries(bodies(steps))) {
        assert.ok(body.includes(steps), name);
        assert.doesNotMatch(body, /取るだけでは動きません|再トリアージ/, name);
    }
    const author = untrustedIssueBody({ ...plan, reason: 'author', known: false }, steps);
    assert.ok(author.includes(steps));
    assert.doesNotMatch(author, /取るだけでは動きません/);
});

test('detectStuck: 分解済みの EPIC を止めるときのコメントに、動き出す手順を書く', async () => {
    const posted = [];
    const deps = { token: 't', setField: async () => {}, postIssueComment: async (r, n, body) => posted.push(body), syncFaces: async () => {}, ...read(2, 1) };
    await detectStuck([epic({ aiStatus: 'Decomposing' })], cfg, { running: new Map(), stuckSince: new Map([[7, 0]]) }, () => {}, deps);
    assert.strictEqual(posted.length, 1);
    assert.match(posted[0], /AI Status を EPIC Decomposed にして 🙋 を外す/);
    assert.doesNotMatch(posted[0], /外すと autopilot が再開/);
});

test('patchBoardKids: 分解したばかりの EPIC を、板が古いあいだも「子が 0 件」と見ない', () => {
    const state = { board: { items: [{ issue: 7, status: 'In Progress', aiStatus: 'EPIC Decomposed', kind: 'EPIC', agreed: true, labels: [], subIssues: { total: 0, completed: 0 } }] } };
    const it = state.board.items[0];
    assert.strictEqual(epicHalted(it), true);
    patchBoardKids(state, 7, [8, 9]);
    assert.deepStrictEqual([it.subIssues.total, epicHalted(it)], [2, false]);
    patchBoardKids(state, 7, [10]);
    assert.strictEqual(it.subIssues.total, 2, '子があるものは、読み直しに任せる');
    assert.doesNotThrow(() => { patchBoardKids({}, 7, [1]); patchBoardKids(state, 99, [1]); patchBoardKids(state, 7, undefined); });
});
