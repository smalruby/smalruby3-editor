'use strict';
/** release-approve-http.test.js — 「認める」の自動の確かめ・［まだ出さない］・マージ待ちの版・残った気になる所（#6080）。実 GitHub に触らず、番 × 版 × 書きかけで確かめる。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const rc = require('../src/release-check');
const a = require('../src/release-approve');
const http = require('../src/release-check-http');
const { releaseReviewOnce } = require('../src/release-review-http');
const { releaseViewOnce } = require('../src/release-view-http');
const { draftOnce, loadDrafts } = require('../src/release-draft-io');
const { watchApprovals, settleApproval } = require('../src/release-approve-io');
const { addReply } = require('../src/release-reply');
const { leftConcerns } = require('../src/release-left');
const { turnFor } = require('../src/release-draft-io');
const { HITL_LABEL } = require('../src/phases');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const V1 = 'a'.repeat(40);
const V2 = 'b'.repeat(40);
const POINTS = [rc.releaseCheckMarker(5), '### R1. 1 行が出る', '- OK: 出る', '- 関わるファイル: `src/table/**`', '### R2. 音が鳴る', '- OK: 鳴る', '- 関わるファイル: `src/sound/**`'].join('\n');
const REVIEW = rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ok', note: '' }], comment: '', source: 'monitor', shownDecisions: [] });
const GREEN = [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS' }];
const CI = (status, conclusion) => [{ __typename: 'CheckRun', name: 'test', status, conclusion }];

/** 全部よいと届いて、マージを待っている EPIC */
function world(o = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-approve-'));
    const env = { AUTOPILOT_STATE_DIR: dir };
    const merge = { round: 5, pr: 9, head: V1, at: 500 };
    const item = { issue: 7, itemId: 'I7', title: 'feat(gui): 題', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true, hitlLabel: true, labels: [HITL_LABEL, '🧭 tracking'], agreed: true,
        subIssues: { total: 1, completed: 1 }, prs: [{ number: 9, state: 'OPEN', head: V1 }], releaseMerge: merge, ...o.item };
    const w = { posted: [], released: 0, after: 0, reads: [], fail: {}, clock: 1000, calls: [], created: [], followed: [], enrolled: [], closed: [], change: { own: [], develop: [] }, childState: 'OPEN',
        facts: { number: 9, state: 'OPEN', isDraft: false, baseRefName: 'develop', headRefOid: V1, mergeable: 'MERGEABLE', statusCheckRollup: GREEN, files: [{ path: 'packages/a.js' }], changedFiles: 1, labels: [{ name: '🏫 release: after-school' }] },
        meta: { state: 'OPEN', labels: [HITL_LABEL], body: '合意: x', parent: null },
        comments: [{ id: 1, body: POINTS, user: bot }, { id: 2, body: REVIEW, user: bot }, { id: 3, body: `${rc.releaseResultMarker(5, { allOk: true, pr: 9, head: V1 })}\n全部 OK`, user: bot }] };
    const state = { board: { items: [item] }, running: new Map(), releaseMerges: { 7: merge } };
    const ctx = { cfg: { repo: 'o/r', repoRoot: dir, assignee: 'a', projectId: 'P', fields: {}, now: () => w.clock }, log: () => {}, now: () => w.clock, env, afterRelease: () => { w.after++; }, state };
    const read = (k, v) => async (...x) => { w.reads.push(k); if (w.fail[k]) throw new Error(k + ' down'); return v(...x); };
    const deps = {
        env, readToken: async () => 'r', botToken: async () => 'b', listIssueComments: read('comments', () => [...w.comments]),
        getIssueMeta: read('meta', (repo, n) => (n === 7 ? w.meta : { state: w.childState })), getPrInfo: read('pr', () => ({ headSha: w.facts.headRefOid, merged: w.facts.state === 'MERGED' })),
        getEpicMergeFacts: read('facts', () => w.facts), listPrFeedbackSources: async () => ({ reviews: [], reviewComments: [], issueComments: [] }), listSubIssueBodies: async () => [], resolvePermissions: async () => ({}),
        changeBetween: async (root, from, to) => { w.calls.push([from, to]); if (w.change === 'down') throw new Error('fetch down'); return w.change; },
        postIssueComment: async (repo, n, body) => { if (w.fail.post) throw new Error('post down'); w.posted.push(body); w.comments.push({ id: 100 + w.posted.length, body, user: bot }); },
        releaseHumanGate: async () => { if (w.fail.gate) return { ok: false, error: 'gate down' }; w.released++; item.hitl = false; item.hitlLabel = false; w.meta = { ...w.meta, labels: [] }; return { ok: true }; },
        createIssue: async (repo, i) => { w.created.push(i); return 200 + w.created.length; }, addFollowUps: async (epic, issues) => { if (w.fail.follow) throw new Error('follow down'); w.followed.push(issues); return { followUpEpic: 300 }; },
        enrollFollowUps: async (r) => { w.enrolled.push(r); }, editLabels: async () => {}, closeIssue: async (repo, n) => { w.closed.push(n); }, applyIntents: async () => {}, findMergedTopicPr: async () => null,
    };
    return Object.assign(w, { ctx, state, deps, item, env,
        check: () => http.releaseMergeCheckOnce(ctx, 7, deps), watch: () => watchApprovals(ctx, deps),
        ask: (reason = 'まだ早い', version = V1.slice(0, 7)) => releaseReviewOnce(ctx, { issue: 7, round: 5, notYet: { reason, version } }, deps),
        write: (b) => draftOnce(ctx, { issue: 7, round: 5, ...b }), draft: () => loadDrafts({ env })[7],
        to: (sha) => { w.facts = { ...w.facts, headRefOid: sha }; item.prs[0].head = sha; }, turn: () => turnFor(state, 7).key,
        open: async () => { const r = await releaseViewOnce(ctx, { issue: '7' }, deps); return JSON.parse(r.html.split('\n').find((x) => x.startsWith('const DATA = ')).slice('const DATA = '.length, -1)); } });
}
const own = (...f) => ({ own: f, develop: [] });

test('確かめが通ると、3 つの文と PR の行き先が返る。何も書かない（B10）', async () => {
    const w = world();
    const r = await w.check();
    assert.deepStrictEqual([r.status, r.body.ok, r.body.url, r.body.version], [200, true, 'https://github.com/o/r/pull/9', V1.slice(0, 7)]);
    assert.match(r.body.words[1].v, /授業の時間の外に、本番に出ます/);
    assert.deepStrictEqual([w.posted, w.released], [[], 0]);
});
test('押せないとき: CI の失敗・待ち・コンフリクト・読めない・閉じた PR は、理由を返す。どれも［まだ出さない］は受ける（D5・D8・D25・D41）', async () => {
    const CASES = [['ci-failed', { statusCheckRollup: CI('COMPLETED', 'FAILURE') }, /CI が落ちて/], ['ci-pending', { statusCheckRollup: CI('IN_PROGRESS', null) }, /CI がまだ終わって/],
        ['conflict', { mergeable: 'CONFLICTING' }, /コンフリクト/], ['mergeable-unknown', { mergeable: 'UNKNOWN' }, /計算して/], ['pr-closed', { state: 'CLOSED' }, /マージされずに閉じ/]];
    for (const [code, facts, text] of CASES) {
        const w = world(); Object.assign(w.facts, facts);
        const r = await w.check();
        assert.deepStrictEqual([r.status, r.body.code, r.body.turn.key], [409, code, 'approve'], code);
        assert.match(r.body.message, text);
        assert.doesNotMatch(r.body.message, /押してください/, '自動で確かめるので、押し直させない');
        assert.strictEqual(r.body.words.length, 3, '押せなくても、3 つの文は読める');
        assert.deepStrictEqual([(await w.ask()).status, w.turn()], [200, 'thinking'], code);
    }
    const w = world(); w.fail.facts = true;
    const r = await w.check();
    assert.deepStrictEqual([r.status, Boolean(r.body.message)], [502, true]);
    assert.match(r.body.message, /読めない/);
});
test('GitHub でもうマージされていたら、待つ画面の番を返す（D25）', async () => {
    const w = world(); w.facts.state = 'MERGED';
    const r = await w.check();
    assert.deepStrictEqual([r.status, r.body.code, r.body.turn.key], [409, 'merged', 'waiting']);
    const s = await w.ask();
    assert.deepStrictEqual([s.status, s.body.turn.key, w.posted.length], [409, 'waiting', 0]);
});
test('版が変わって、関わる観点が無い: 「認める」のまま。CI が終わるまで押せず、終われば新しい版で押せる（D8）', async () => {
    for (const route of ['watch', 'check']) {
        const w = world(); w.change = own('docs/a.md'); w.to(V2); w.facts.statusCheckRollup = CI('IN_PROGRESS', null);
        if (route === 'watch') { await w.watch(); await w.watch(); }
        const r = await w.check();
        assert.deepStrictEqual([r.body.code, w.turn(), w.posted.length, w.released, w.state.releaseMerges[7].head], ['ci-pending', 'approve', 1, 0, V2], route);
        assert.deepStrictEqual(rc.parseReleaseResultMarker(w.posted[0]), { round: 5, allOk: true, pr: 9, head: V2 });
        assert.match(r.body.words[0].v, /bbbbbbb/);
        w.facts.statusCheckRollup = GREEN;
        assert.deepStrictEqual([(await w.check()).status, w.posted.length, w.calls.length], [200, 1, 1], `${route}: 確かめ直しは 1 回だけ`);
    }
});
test('版が変わって、関わる観点がある: 受け入れ確認に戻り、AI が動く（D8）', async () => {
    for (const route of ['watch', 'check', 'ask']) {
        const w = world(); w.change = own('src/sound/a.js'); w.to(V2);
        const r = await w[route]();
        if (route !== 'watch') { assert.strictEqual(r.status, 409, route); assert.match(r.body.message, /版が変わ.*R2/); }
        assert.deepStrictEqual([w.released, w.after, w.item.releaseMerge, w.turn()], [1, 1, null, 'checking'], route);
        assert.match(w.posted[0], /R2 に関わる/);
        assert.deepStrictEqual(rc.releaseCheckMode(w.comments), { mode: 'collect', round: 6 }, route);
        await w.watch();
        assert.deepStrictEqual([w.posted.length, w.released], [1, 1], `${route}: 2 回始めない`);
    }
});
test('版の確かめに失敗したら、押せないまま。次に読み直したときに続きから進む', async () => {
    const w = world(); w.change = 'down'; w.to(V2);
    await w.watch();
    const r = await w.check();
    assert.deepStrictEqual([r.status, w.posted.length, w.turn()], [502, 0, 'approve']);
    w.change = own('src/sound/a.js'); w.fail.gate = true;
    await w.watch();
    assert.deepStrictEqual([w.released, w.posted.length, w.turn()], [0, 1, 'approve']);
    w.fail.gate = false;
    await w.watch();
    assert.deepStrictEqual([w.released, w.posted.length, w.turn()], [1, 1, 'checking'], '頼みは二重に書かない');
});
test('［まだ出さない］: 理由が届いて AI の番になる。続けて押した 2 つ目は断る。理由はコメントに残り、書きかけは消える（B11・D23）', async () => {
    const w = world();
    w.write({ notYet: 'まだ早い' });
    assert.strictEqual(w.draft().notYet, 'まだ早い');
    const [x, y] = await Promise.all([w.ask(), w.ask('別の理由')]);
    assert.deepStrictEqual([x.status, x.body.turn.key, y.status, w.posted.length, w.released, w.after], [200, 'thinking', 409, 1, 1, 1]);
    assert.strictEqual(a.approveTalk(w.comments, 5)[0].reason, 'まだ早い');
    assert.deepStrictEqual(rc.releaseCheckMode(w.comments), { mode: 'plan', round: 5, n: 1, head: V1.slice(0, 7) });
    assert.strictEqual(w.draft(), undefined);
    assert.strictEqual((await w.check()).body.turn.key, 'thinking', '考えているあいだは［GitHub を開く］を押せない');
    assert.deepStrictEqual([(await w.ask('もう 1 つ')).body.code, w.posted.length], ['ai-turn', 1]);
});
test('［まだ出さない］: 理由が無い・GitHub を読めない・書けないときは送らず、書きかけは残る（D5・D23）', async () => {
    const empty = await world().ask('  ');
    assert.deepStrictEqual([empty.status, empty.body.code], [409, 'incomplete']);
    for (const k of ['comments', 'meta', 'pr', 'post']) {
        const w = world(); w.write({ notYet: 'まだ' }); w.fail[k] = true;
        const r = await w.ask('まだ');
        assert.deepStrictEqual([r.status, w.posted.length, w.released, w.draft().notYet], [502, 0, 0, 'まだ'], k);
        assert.ok(r.body.message);
    }
    // 🙋 を外す所で落ちたら、押し直すと続きから進む（二重に書かない）
    const w = world(); w.fail.gate = true;
    assert.strictEqual((await w.ask()).status, 502);
    w.fail.gate = false;
    assert.deepStrictEqual([(await w.ask()).status, w.posted.length, w.released], [200, 1, 1]);
});
test('［まだ出さない］: 見ていた版と違えば送らない。「認める」でなければ断る', async () => {
    const w = world(); w.change = own('docs/a.md'); w.to(V2);
    const r = await w.ask('まだ', V1.slice(0, 7));
    assert.deepStrictEqual([r.status, r.body.code, r.body.version, w.released], [409, 'version-changed', V2.slice(0, 7), 0]);
    assert.strictEqual((await w.ask('まだ', V2.slice(0, 7))).status, 200);
    const human = world({ item: { releaseMerge: null } });
    assert.deepStrictEqual([(await human.ask()).status, human.posted.length], [409, 0]);
});
test('画面: 「認める」の中身・案・書きかけが入る。版が変わった案は出さない（D24・D29）', async () => {
    const w = world();
    w.comments.push({ id: 4, body: a.askComment({ round: 5, head: V1, n: 1, reason: '早い' }), user: bot }, { id: 5, body: a.planComment({ round: 5, head: V1, n: 1, text: '来週に' }), user: bot });
    w.write({ results: { R1: { verdict: null, note: '色が濃い', title: '1 行が出る' } }, comment: '戻ると遅い', notYet: 'もう少し' });
    const m = (await w.open()).monitor;
    assert.deepStrictEqual([m.turn.key, m.approve.version, m.approve.asks[0].plan.text, m.approve.reason], ['approve', V1.slice(0, 7), '来週に', 'もう少し']);
    assert.match(m.leftover, /「1 行が出る」: 色が濃い[\s\S]*戻ると遅い/);
    assert.doesNotMatch(m.leftover, /もう少し/, '理由は、欄に出す');
    w.comments.push({ id: 6, body: rc.releaseResultMarker(5, { allOk: true, pr: 9, head: V2 }), user: bot });
    const next = (await w.open()).monitor.approve;
    assert.deepStrictEqual([next.version, next.asks, next.dropped], [V2.slice(0, 7), [], true]);
});
test('マージされたあとも、送っていない書きかけを画面で写せる（D34）', async () => {
    const w = world();
    w.write({ comment: '戻ると遅い', notYet: 'まだ早い' });
    w.item.status = 'Close'; w.item.hitl = false;
    w.state.finished = { items: { 7: { issue: 7, pr: 9, title: '題', mergedAt: 1 } } };
    const m = (await w.open()).monitor;
    assert.strictEqual(m.turn.key, 'waiting');
    assert.match(m.leftover, /戻ると遅い[\s\S]*まだ早い/);
    assert.ok(m.marks.places.length, '窓だけが持っている印の場所も、言葉で書ける');
});
test('GitHub でじかにマージ: 残った気になる所をフォローアップに移してから、EPIC を閉じる（D25）', async () => {
    const ng = () => rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '鳴らない' }], comment: '', source: 'monitor', shownDecisions: [] });
    const merged = async (w) => http.applyReleaseMergedEpics(w.state.board.items, w.ctx.cfg, w.state, () => {}, w.deps);
    const w = world(); w.comments = [w.comments[0], { id: 2, body: ng(), user: bot }]; w.facts.state = 'MERGED';
    assert.deepStrictEqual(await merged(w), [7]);
    assert.match(w.created[0].title, /^fix\(gui\): .*音が鳴る/);
    assert.match(w.created[0].body, /鳴らない/);
    assert.deepStrictEqual([w.followed, w.closed], [[[201]], [7]]);
    assert.deepStrictEqual(w.enrolled[0].followUps, [{ number: 300, mode: 'epic' }, { number: 201, mode: 'deferred' }]);
    // 移せないあいだは閉じずに待ち、Issue を作り直さない。3 回だめなら、そう書いて閉じる
    const bad = world(); bad.comments = [bad.comments[0], { id: 2, body: ng(), user: bot }]; bad.facts.state = 'MERGED'; bad.fail.follow = true;
    await merged(bad); await merged(bad);
    assert.deepStrictEqual([bad.closed, bad.created.length], [[], 1]);
    await merged(bad);
    assert.deepStrictEqual([bad.closed, bad.created.length, /移せませんでした/.test(bad.posted[0])], [[7], 1, true]);
    const none = world(); none.facts.state = 'MERGED';
    await merged(none);
    assert.deepStrictEqual([none.created.length, none.followed.length, none.posted.length, none.closed], [0, 0, 0, [7]], '全部よいなら、何も足さない');
});
test('確かめた版を短い SHA で覚えた結果でも、版が変わっていなければ通る', async () => {
    const w = world(); w.comments[2].body = rc.releaseResultMarker(5, { allOk: true, pr: 9, head: V1.slice(0, 7) });
    assert.deepStrictEqual([(await w.check()).status, w.posted.length], [200, 0]);
});
test('［まだ出さない］: 自動の確かめの途中でも、終わるのを待って届く。続けて押した 2 つ目は断る（D23・D41）', async () => {
    const w = world();
    const checking = w.check();
    const [x, y] = await Promise.all([w.ask(), w.ask('別の理由')]);
    assert.deepStrictEqual([(await checking).status, x.status, y.status, w.posted.length, w.released], [200, 200, 409, 1, 1]);
    // 確かめているあいだに受け入れ確認へ戻ったら、送らずに知らせる
    const v = world(); v.change = own('src/sound/a.js'); v.to(V2);
    const c = v.check();
    const r = await v.ask();
    assert.deepStrictEqual([(await c).status, r.status, v.turn(), v.posted.length, v.released], [409, 409, 'checking', 1, 1]);
});
test('案を待つのを取り消すと、板が読み直されていても「認める」に戻る。取り消した理由に案を求めず、フォローアップにも残さない', async () => {
    const w = world();
    await w.ask();
    w.item.releaseMerge = null; // 🙋 が無いあいだに板を読み直した
    assert.strictEqual((await http.releaseUndoOnce(w.ctx, 7, w.deps)).status, 200);
    assert.strictEqual(w.turn(), 'approve');
    assert.strictEqual(a.pendingAsk(w.comments, 5), null);
    assert.deepStrictEqual(leftConcerns(w.comments), []);
    // 同じ理由をもう一度送ると、新しい理由として届く
    w.meta = { ...w.meta, labels: [HITL_LABEL] };
    assert.strictEqual((await w.ask()).status, 200);
    assert.deepStrictEqual(rc.releaseCheckMode(w.comments), { mode: 'plan', round: 5, n: 2, head: V1.slice(0, 7) });
});
test('版が変わって元に戻ったあとに同じ理由を送っても、案を考える段に入る', async () => {
    const w = world();
    const again = (head) => w.comments.push({ id: 50 + w.comments.length, body: rc.releaseResultMarker(5, { allOk: true, pr: 9, head }), user: bot });
    w.comments.push({ id: 4, body: a.askComment({ round: 5, head: V1, n: 1, reason: 'まだ早い' }), user: bot });
    again(V2); again(V1);
    assert.strictEqual((await w.ask()).status, 200);
    assert.deepStrictEqual(rc.releaseCheckMode(w.comments), { mode: 'plan', round: 5, n: 2, head: V1.slice(0, 7) });
});
test('版を合わせているあいだに、もう 1 つ版が進んだら、確かめていない版を通さない', async () => {
    const V3 = 'c'.repeat(40);
    for (const route of ['check', 'ask']) {
        const w = world(); w.to(V2);
        let go; const gate = new Promise((r) => { go = r; });
        w.deps.changeBetween = async (root, from, to) => { w.calls.push([from, to]); await gate; return own('docs/a.md'); };
        const watching = w.watch();
        while (!w.calls.length) await new Promise(setImmediate);
        w.to(V3);
        const pressed = route === 'check' ? w.check() : w.ask('まだ', V3.slice(0, 7));
        for (let i = 0; i < 20; i++) await new Promise(setImmediate);
        go();
        await watching;
        const r = await pressed;
        assert.deepStrictEqual([r.status, w.released, w.state.releaseMerges[7].head], [409, 0, V2], route);
        assert.strictEqual((await w.check()).status, 200, `${route}: 次の確かめで、新しい版に合わせて通る`);
    }
});
test('古い会話を持ったまま版を合わせても、目印を 2 つ書かず、2 回戻さない', async () => {
    for (const [file, posted, released] of [['src/sound/a.js', 1, 1], ['docs/a.md', 1, 0]]) {
        const w = world(); w.change = own(file); w.to(V2);
        const old = [...w.comments];
        await w.watch();
        await settleApproval(w.ctx, 7, V2, old, w.deps);
        assert.deepStrictEqual([w.posted.length, w.released], [posted, released], file);
    }
});
test('「直す」と PR の番号だけで返した気になる所は、その PR がマージ済みならフォローアップに移さない', async () => {
    const ng = rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '鳴らない' }], comment: '', source: 'monitor', shownDecisions: [], reply: true });
    for (const merged of [true, false]) {
        const w = world(); w.facts.state = 'MERGED';
        const reply = addReply([w.comments[0], { id: 2, body: ng, user: bot }], 5, { id: 'R2', kind: 'fix', text: '直す', pr: 12 }, 1).body;
        w.comments = [w.comments[0], { id: 2, body: ng, user: bot }, { id: 3, body: reply, user: bot }];
        w.deps.getPrInfo = async (repo, n) => ({ merged: n === 12 && merged });
        await http.applyReleaseMergedEpics(w.state.board.items, w.ctx.cfg, w.state, () => {}, w.deps);
        assert.deepStrictEqual([w.created.length, w.closed], [merged ? 0 : 1, [7]]);
    }
});
test('2 つの窓の確かめが重なっても、断らずに同じ結果を返す。GitHub は 1 回分だけ読む', async () => {
    const w = world();
    const [x, y] = await Promise.all([w.check(), w.check()]);
    assert.deepStrictEqual([x.status, y.status, w.reads.filter((k) => k === 'facts').length], [200, 200, 1]);
    assert.strictEqual((await w.check()).status, 200);
    assert.strictEqual(w.reads.filter((k) => k === 'facts').length, 2, '終わったあとは、もう一度読む');
});

test('［まだ出さない］を GitHub で閉じた・🙋 が外れたあとに押すと、理由と板の時刻を返し、読み直しても「認める」に戻らない', async () => {
    for (const meta of [{ state: 'CLOSED' }, { labels: [] }]) {
        const w = world(); w.state.board.updatedAt = 900; w.meta = { ...w.meta, ...meta }; w.write({ notYet: 'まだ早い' });
        const r = await w.ask();
        assert.deepStrictEqual([r.status, r.body.turn.boardAt, r.body.turn.open, w.posted.length], [409, 900, false, 0]);
        const m = (await w.open()).monitor;
        assert.strictEqual(m.turn.key, r.body.turn.key);
        assert.strictEqual(w.draft().notYet, 'まだ早い');
    }
});
