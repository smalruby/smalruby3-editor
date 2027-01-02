'use strict';
/** 確認の画面の答えと書きかけも、新しいほうが残り、1 回だけ届く（#6129・J7・J8・D22・D25〜D27）。実 GitHub に触らない。 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const rc = require('../src/release-check');
const { releaseReviewOnce } = require('../src/release-review-http');
const { draftOnce, loadDrafts } = require('../src/release-draft-io');
const { settleVersion, putVersion } = require('../src/release-version-io');
const { createAnswerStore } = require('../src/monitor-answers');
const { HITL_LABEL } = require('../src/phases');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const SEEN = { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: '鳴らない' } }, decisions: {}, comment: '' };
const CHECK = (n) => ({ id: n, body: [rc.releaseCheckMarker(n), '### R1. 1 行が出る', '- OK: 出る', '### R2. 音が鳴る', '- OK: 鳴る'].join('\n'), user: bot });

function world(o = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-once-'));
    const w = { clock: 100_000, posted: [], released: 0, env: { AUTOPILOT_STATE_DIR: dir }, comments: [CHECK(5), ...(o.comments || [])] };
    w.item = { issue: 7, itemId: 'I7', title: '題', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true, labels: [HITL_LABEL, '🧭 tracking'], agreed: true,
        subIssues: { total: 1, completed: 1 }, prs: [{ number: 9, state: 'OPEN', head: 'abcdef1234' }], ...o.item };
    w.ctx = { cfg: { repo: 'o/r', repoRoot: dir, assignee: 'a', now: () => w.clock }, log: () => {}, now: () => w.clock, env: w.env, afterRelease: () => {},
        state: { board: { items: [w.item] }, running: new Map(), answerStore: createAnswerStore({ now: () => w.clock }) } };
    w.deps = {
        readToken: async () => 'r', botToken: async () => 'b', listIssueComments: async () => w.comments, getIssueMeta: async () => ({ state: 'OPEN', labels: [HITL_LABEL], body: '合意: x', parent: null }),
        getPrInfo: async () => ({ headSha: 'abcdef1234', merged: false }), postIssueComment: async (_r, _n, body) => { w.posted.push(body); w.comments.push({ id: 100 + w.posted.length, body, user: bot }); },
        releaseHumanGate: async () => { w.released++; w.item.hitl = false; return { ok: true }; }, saveTimingRecord: () => {}, recordReleaseAnswerDrafts: () => {},
    };
    w.save = (b) => draftOnce(w.ctx, { issue: 7, round: 5, ...b });
    w.send = (b) => releaseReviewOnce(w.ctx, { issue: 7, round: 5, seen: SEEN, ...b }, w.deps);
    w.fill = () => w.save({ results: { R1: { verdict: 'ok', title: '1 行が出る' }, R2: { verdict: 'ng', note: '鳴らない', title: '音が鳴る' } } });
    w.draft = () => loadDrafts({ env: w.env })[7];
    return w;
}

test('観点・決定待ち・気づきごとに、新しいほうを残す。古くて受けなかった欄を返す（D27）', () => {
    const w = world();
    w.save({ results: { R1: { verdict: 'ng', note: 'Mac の言葉', title: '1 行が出る' } }, comment: 'Mac の気づき', ages: { R1: 1000, comment: 1000 } });
    w.clock += 10_000;
    const r = w.save({ results: { R1: { verdict: 'ng', note: 'スマホの前の言葉' }, R2: { verdict: 'ok', note: '' } }, comment: 'スマホの前の気づき', ages: { R1: 60_000, R2: 60_000, comment: 60_000 } });
    assert.deepEqual([r.status, r.body.kept], [200, ['R1', 'comment']]);
    const d = w.draft();
    assert.deepEqual([d.results.R1.note, d.results.R2.verdict, d.comment], ['Mac の言葉', 'ok', 'Mac の気づき']);
    const same = w.save({ results: { R1: { verdict: 'ng', note: 'Mac の言葉' } }, ages: { R1: 60_000 } });
    assert.equal(same.body.kept, undefined, '中身が同じなら、違ったとは言わない');
    w.save({ results: { R1: { verdict: 'ng', note: 'スマホの新しい言葉' } }, ages: { R1: 0 } });
    assert.deepEqual([w.draft().results.R1.note, w.draft().results.R1.title], ['スマホの新しい言葉', '1 行が出る'], '題の無い書きかけでも、前の題を残す');
});

test('書いた時刻の無い書きかけは、いままでどおり受ける。形の違う時刻は断る', () => {
    const w = world();
    w.fill();
    w.save({ comment: 'あと' });
    assert.equal(w.draft().comment, 'あと');
    for (const ages of [[], { R1: -1 }, { R1: 'x' }, { x: 1 }]) assert.equal(w.save({ comment: 'x', ages }).status, 400, JSON.stringify(ages));
});

test('J8・D26: 返事だけが戻らずに送り直しても、届いていたと返し、2 回は書かない', async () => {
    const w = world();
    w.fill();
    assert.equal((await w.send({ id: 'one' })).status, 200);
    const again = await w.send({ id: 'one' });
    assert.deepEqual([again.status, again.body.ok, again.body.delivered, again.body.turn.key], [200, true, true, 'reading']);
    assert.deepEqual([w.posted.length, w.released], [1, 1]);
    assert.equal((await w.send({ id: 'two' })).status, 409, '別の答えは重ねない');
    assert.deepEqual(w.ctx.state.answerStore.deliveredView().map((x) => x.ids), [['one']]);
});

test('D22・D25: 古い答えの自動の送り直しは、聞くまで届けない。回が替わっていたら、聞かずに、替わったと返す', async () => {
    const w = world();
    w.fill();
    const late = await w.send({ id: 'a', late: true });
    assert.deepEqual([late.status, late.body.code, w.posted.length], [409, 'late', 0]);
    w.comments.push(CHECK(6));
    assert.equal((await w.send({ id: 'a', late: true })).body.code, 'stale-round');
    const ok = world();
    ok.fill();
    assert.equal((await ok.send({ id: 'a' })).status, 200, '人間が［送る］を押した');
});

test('［まだ出さない］の理由も、同じ決まりで 1 回だけ届く', async () => {
    const merge = { round: 5, pr: 9, head: 'abcdef1234' };
    const review = rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ok', note: '' }], comment: '', source: 'monitor', shownDecisions: [] });
    const w = world({ item: { releaseMerge: merge }, comments: [{ id: 20, body: review, user: bot }, { id: 21, body: `${rc.releaseResultMarker(5, { allOk: true, pr: 9, head: 'abcdef1234' })}\n全部 OK`, user: bot }] });
    w.ctx.state.releaseMerges = { 7: merge };
    const ask = (more) => w.send({ seen: undefined, notYet: { reason: 'まだ早い', version: 'abcdef1' }, ...more });
    assert.deepEqual([(await ask({ id: 'n', late: true })).body.code, w.posted.length], ['late', 0]);
    assert.equal((await ask({ id: 'n' })).status, 200);
    assert.equal((await ask({ id: 'n' })).body.delivered, true);
    assert.equal(w.posted.length, 1);
});

test('版が変わって見直す観点に、変わる前に選んだ答えがあとから届いても、選んだことにしない。言葉は残す', async () => {
    const MIN = 60_000;
    const late = (id, verdict, note, minutes) => ({ results: { [id]: { verdict, note } }, ages: { [id]: minutes * MIN } });
    const w = world();
    w.clock = 1000 * MIN;
    putVersion(w.ctx, 7, { round: 5, version: 'aaaaaaa111' });
    const points = [{ id: 'R1', files: '`a.js`' }, { id: 'R2', files: '`b.js`' }];
    const move = (head, file) => settleVersion(w.ctx, { issue: 7, round: 5, points, head }, { changeBetween: async () => ({ own: [file], develop: [] }) });
    assert.deepEqual((await move('bbbbbbb222', 'a.js')).points, ['R1']);
    w.clock += 60 * MIN;
    w.item.turn = null;
    assert.deepEqual(w.save(late('R1', 'ng', '前の版の言葉', 61)).body.kept, ['R1'], '画面に、選び直しを見せる');
    assert.deepEqual([w.draft().results.R1.verdict, w.draft().results.R1.note], [null, '前の版の言葉']);
    assert.equal(w.save(late('R2', 'ok', '', 61)).body.kept, undefined);
    assert.equal(w.draft().results.R2.verdict, 'ok', '変わっていない観点の答えは使う');
    w.save(late('R1', 'ok', '', 1));
    assert.equal(w.draft().results.R1.verdict, 'ok', '変わったあとに選んだものは使う');
    await move('ccccccc333', 'b.js');
    w.clock += MIN;
    w.save(late('R1', 'ok', '見た', 2));
    assert.equal(w.draft().results.R1.verdict, 'ok', 'ほかの観点の変更では戻さない');
});

test('前の回の書きかけが、書きかけの無い所に届いても、いまの回の答えを断らない', () => {
    const w = world();
    putVersion(w.ctx, 7, { round: 6, version: 'aaaaaaa111' });
    assert.equal(w.save({ results: { R1: { verdict: 'ng', note: '前の回の言葉' } }, ages: { R1: 5 } }).body.code, 'stale-round');
    assert.equal(w.save({ round: 6, results: { R1: { verdict: 'ok', note: '' } } }).status, 200);
    assert.deepEqual([w.draft().round, w.draft().comment], [6, '前の回の言葉']);
});
