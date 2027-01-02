'use strict';
/** release-review-http.test.js — 確認の答えを受ける口と書きかけの口（#6076）。実 GitHub に触らず、番 × 経路を表で確かめる。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const rc = require('../src/release-check');
const { releaseReviewOnce } = require('../src/release-review-http');
const { draftOnce, loadDrafts, reconcileDrafts } = require('../src/release-draft-io');
const { releaseViewOnce } = require('../src/release-view-http');
const { postReleasePageAnswer, releaseMergeCheckOnce } = require('../src/release-check-http');
const { delegateOnce } = require('../src/monitor-answers');
const { renderTurnComment } = require('../src/epic-turn');
const { HITL_LABEL } = require('../src/phases');
const shotsIo = require('../src/release-shots-io');
const draft = require('../src/release-draft');
const { cleanAsk } = require('../src/release-approve');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const CHECK = (n = 5) => [rc.releaseCheckMarker(n), '### R1. 1 行が出る', '- OK: 出る', '### R2. 音が鳴る', '- OK: 鳴る'].join('\n');
const review = (o = {}) => rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '鳴らない' }], comment: '', source: 'monitor', shownDecisions: [], ...o });
const SEEN = { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: '鳴らない' } }, decisions: {}, comment: '' };

function world(o = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-review-'));
    const env = { AUTOPILOT_STATE_DIR: dir };
    const item = { issue: 7, itemId: 'I7', title: '題', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true, labels: [HITL_LABEL, '🧭 tracking'], agreed: true,
        subIssues: { total: 1, completed: 1 }, prs: [{ number: 9, state: 'OPEN' }], ...o.item };
    const w = { posted: [], released: [], timing: [], reads: [], clock: 1000, after: 0, fail: {}, meta: { state: 'OPEN', labels: [HITL_LABEL], body: '合意: x', parent: null }, pr: { headSha: 'abcdef1234', merged: false }, comments: [{ id: 1, body: CHECK(), user: bot }, ...(o.comments || [])] };
    const ctx = { cfg: { repo: 'o/r', repoRoot: dir, assignee: 'a', now: () => w.clock }, log: () => {}, now: () => w.clock, env, afterRelease: () => { w.after++; },
        state: { board: { items: [item] }, running: new Map(o.running ? [[7, { phase: o.running }]] : []), finished: o.finished ? { items: { 7: o.finished } } : undefined } };
    const read = (k, v) => async () => { w.reads.push(k); if (w.fail[k]) throw new Error(k + ' down'); return v(); };
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b', listIssueComments: read('comments', () => w.comments), getIssueMeta: read('meta', () => w.meta), getPrInfo: read('pr', () => w.pr),
        postIssueComment: async (repo, n, body) => { if (w.fail.post) throw new Error('post down'); w.posted.push(body); w.comments.push({ id: 100 + w.posted.length, body, user: bot }); },
        releaseHumanGate: async (n) => { if (w.fail.gate) return { ok: false, error: 'gate down' }; w.released.push(n); item.hitl = false; return { ok: true }; },
        saveTimingRecord: (root, r) => w.timing.push(r), recordReleaseAnswerDrafts: () => {}, editLabels: async () => { w.released.push('label'); }, findPrForIssue: async () => null, readExhaustion: () => null,
    };
    Object.assign(w, { ctx, deps, item, env, save: (b) => draftOnce(ctx, { issue: 7, round: 5, ...b }), send: (b = {}) => releaseReviewOnce(ctx, { issue: 7, round: 5, seen: SEEN, ...b }, deps),
        fill: () => w.save({ results: { R1: { verdict: 'ok', title: '1 行が出る' }, R2: { verdict: 'ng', note: '鳴らない', title: '音が鳴る' } } }),
        open: async () => { const r = await releaseViewOnce(ctx, { issue: '7' }, deps); const l = r.html.split('\n').find((x) => x.startsWith('const DATA = ')); return l ? JSON.parse(l.slice('const DATA = '.length, -1)) : r; } });
    return w;
}

test('1 回送ると、答えが autopilot の名義で残り、🙋 が外れて AI が動く。時刻は手元にだけ残る（e5）', async () => {
    const w = world();
    w.save({ event: 'open' }); w.clock = 2000; w.fill(); w.clock = 9000;
    const r = await w.send();
    assert.deepStrictEqual([r.status, r.body.ng, r.body.turn.key, w.posted.length, w.released, w.after], [200, 1, 'reading', 1, [7], 1]);
    assert.deepStrictEqual(rc.parseReleaseReview(w.posted[0]).results, [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '鳴らない' }]);
    assert.match(w.posted[0], /autopilot が代わりに投稿しています/);
    assert.deepStrictEqual([w.timing[0].startedAt, w.timing[0].firstAnswerAt, w.timing[0].submittedAt, w.timing[0].items], [1000, 2000, 9000, 2]);
    assert.ok(!/1970|startedAt|"at"/.test(w.posted[0]), '時刻を公開の Issue に書かない');
    assert.deepStrictEqual(loadDrafts({ env: w.env }), {}, '送り終えた言葉は消える（D20）');
});
test('番 × 経路: 人間の番でなければ、どの経路でも断って理由を返し、書きかけは残る（B4・D5・D44）', async () => {
    const mark = (state) => ({ state, at: 500, stale: false, pr: null, note: null });
    const CASES = [
        ['確かめ中', { item: { turn: mark('checking') } }, 'ai-turn'], ['直し中', { item: { turn: mark('fixing') } }, 'ai-turn'],
        ['答えを読んでいる', { item: { hitl: false, releaseHandover: { at: 1 } } }, 'ai-turn'], ['worker が動いている', { running: 'release-check' }, 'ai-turn'],
        ['全部よいと届いた', { item: { releaseMerge: { pr: 9 } } }, 'already-answered'],
        ['止まった', { item: { status: 'Blocked' } }, 'halted'], ['ほかの Status に動かした', { item: { status: 'Review' } }, 'halted'],
        ['済み', { item: { status: 'Close', hitl: false }, finished: { issue: 7, mergedAt: 1, doneAt: 2, toProd: true } }, 'merged'],
    ];
    for (const [name, o, code] of CASES) {
        const w = world(o);
        w.save({ results: { R2: { verdict: 'ng', note: '鳴らない' } } });
        const dialog = { seen: undefined, results: [{ id: 'R1', verdict: 'ok' }, { id: 'R2', verdict: 'ok' }] };
        for (const [route, r] of [['画面', await w.send()], ['ダイアログ', await w.send(dialog)]]) {
            assert.deepStrictEqual([r.status, r.body.code, r.body.notNow], [409, code, true], `${name} × ${route}`);
            assert.ok(r.body.message && !/[a-z]{5,} [a-z]{4,}/.test(r.body.message), `${name} × ${route}: 人間向けの理由`);
        }
        assert.deepStrictEqual([w.posted.length, w.released.length], [0, 0], name);
        assert.strictEqual(loadDrafts({ env: w.env })[7].results.R2.note, '鳴らない', name);
    }
    // ⋯ の「確認ページの答えを AI に渡す」
    for (const state of ['checking', 'fixing']) {
        const w = world({ item: { turn: mark(state), releasePageUrl: 'https://claude.ai/artifact/x' } });
        const r = await delegateOnce(w.ctx, { issue: 7 }, w.deps);
        assert.deepStrictEqual([r.status, r.body.code, r.body.notNow, w.released.length], [409, 'ai-turn', true, 0], state);
    }
});
test('止まった EPIC では、［まだ出さない］・答えを AI に渡す・マージの確かめも断り、解けたら書きかけの続きから送れる（#6089）', async () => {
    const page = { releasePageUrl: 'https://claude.ai/artifact/x' };
    for (const status of ['Blocked', 'Review']) {
        const w = world({ item: { status, ...page } });
        const r = await delegateOnce(w.ctx, { issue: 7 }, w.deps);
        assert.deepStrictEqual([r.status, r.body.code, r.body.notNow], [409, 'halted', true], status);
        assert.match(r.body.message, /止まって.*作業机/);
        const ok = world({ item: { status, releaseMerge: { pr: 9, round: 5 } } });
        const ask = await releaseReviewOnce(ok.ctx, { issue: 7, round: 5, notYet: { reason: 'まだ早い' } }, ok.deps);
        assert.deepStrictEqual([ask.status, ask.body.code], [409, 'halted'], status);
        assert.match(ask.body.message, /作業机の #7 の行から.*書いた理由は残っています/);
        const check = await releaseMergeCheckOnce(ok.ctx, 7, ok.deps);
        assert.deepStrictEqual([check.status, check.body.code, check.body.turn.key, ok.reads], [409, 'halted', 'halted', []], status);
        for (const x of [w, ok]) assert.deepStrictEqual([x.posted, x.released, x.item.hitl], [[], [], true], status);
    }
    // 🙋 の無い止まった EPIC に「もう進んでいます」と言わない
    const off = world({ item: { status: 'Blocked', hitl: false, labels: ['🧭 tracking'] } });
    assert.strictEqual((await delegateOnce(off.ctx, { issue: 7 }, off.deps)).body.code, 'halted');
    const w = world(); w.fill(); w.item.status = 'Blocked';
    assert.strictEqual(w.save({ comment: '気づき' }).body.turn.key, 'halted');
    assert.strictEqual((await w.send()).body.code, 'halted');
    const data = await w.open();
    assert.strictEqual(data.monitor.turn.key, 'halted', '画面は見られる');
    w.item.status = 'In Progress';
    const sent = await w.send({ seen: { ...SEEN, comment: '気づき' } });
    assert.deepStrictEqual([sent.status, w.posted.length, w.released], [200, 1, [7]]);
});
test('開いたままの画面から送っても、押したときに GitHub を読み直して断る', async () => {
    const turn = renderTurnComment({ state: 'fixing', at: 1500, fixedAt: 1500, pr: null, url: null, note: null });
    const late = world(); late.fill(); late.clock = 1600; late.comments.push({ id: 2, body: turn, user: bot });
    const a = await late.send();
    assert.deepStrictEqual([a.status, a.body.code, a.body.turn.key, late.item.turn.state], [409, 'ai-turn', 'fixing', 'fixing']);
    for (const [change, code] of [[(w) => { w.meta = { ...w.meta, state: 'CLOSED' }; }, 'closed'], [(w) => { w.pr = { ...w.pr, merged: true }; }, 'merged'], [(w) => { w.meta = { ...w.meta, labels: [] }; }, 'not-release-check'],
        [(w) => { w.comments.push({ id: 3, body: CHECK(6), user: bot }); }, 'stale-round']]) {
        const w = world(); w.fill(); change(w);
        const r = await w.send();
        assert.deepStrictEqual([r.status, r.body.code, w.posted.length, Boolean(r.body.message)], [409, code, 0, true], code);
    }
});
test('GitHub を読めないときは断り、書きかけは残す（D5）', async () => {
    for (const k of ['comments', 'meta', 'pr']) {
        const w = world(); w.fill(); w.fail[k] = true;
        const r = await w.send();
        assert.deepStrictEqual([r.status, w.posted.length, w.released.length], [502, 0, 0], k);
        assert.match(r.body.message, /読めない/);
        assert.ok(loadDrafts({ env: w.env })[7]);
    }
});
test('足りないときは送らず、何が足りないかを返す（D3・e2・D26・D38）', async () => {
    const w = world();
    w.save({ results: { R2: { verdict: 'ng', note: '' } } });
    const r = await w.send({ seen: { results: { R2: { verdict: 'ng', note: '' } }, decisions: {}, comment: '' } });
    assert.deepStrictEqual([r.status, r.body.code, r.body.lacking], [409, 'incomplete', { points: ['R1'], words: ['R2'], decisions: [] }]);
    assert.match(r.body.message, /R1.*R2/);
    const dialog = await world().send({ seen: undefined, results: [{ id: 'R1', verdict: 'ok' }] });
    assert.deepStrictEqual([dialog.status, dialog.body.code], [409, 'incomplete']);
    // claude.ai のページ: 一部だけなら断る。言葉の無い［気になる］は、いまと同じに受け取る
    const p = world();
    const page = (results) => postReleasePageAnswer(p.ctx, { issue: 7, answer: { status: 'submitted', round: 5, results } }, p.deps);
    assert.deepStrictEqual(await page([{ id: 'R1', verdict: 'ok' }]), { ok: true, action: 'incomplete', round: 5, missing: ['R2'] });
    assert.strictEqual(p.posted.length, 0);
    assert.strictEqual((await page([{ id: 'R1', verdict: 'ok' }, { id: 'R2', verdict: 'ng' }])).action, 'post');
});
test('別の画面で書きかえられていたら、送らずに、いまの中身を返す（D30）', async () => {
    const w = world(); w.fill();
    w.save({ results: { R2: { verdict: 'ng', note: '別のタブで直した' } } });
    const r = await w.send();
    assert.deepStrictEqual([r.status, r.body.code, r.body.answers.results.R2.note, w.posted.length], [409, 'draft-changed', '別のタブで直した', 0]);
});
test('途中で失敗しても、二重に書かない。押し直すと続きから（3 つの段）', async () => {
    const a = world(); a.fill(); a.fail.post = true;
    assert.strictEqual((await a.send()).status, 502);
    assert.ok(loadDrafts({ env: a.env })[7], '書けていなければ、書きかけが残る');
    a.fail.post = false;
    assert.strictEqual((await a.send()).status, 200);
    const b = world(); b.fill(); b.fail.gate = true;
    const r = await b.send();
    assert.deepStrictEqual([r.status, r.body.turn.resume, b.posted.length], [502, true, 1]);
    assert.match(r.body.message, /もう一度/);
    b.fail.gate = false;
    for (const again of [{}, { seen: undefined, resume: true }]) {
        b.item.hitl = true;
        const ok = await b.send(again);
        assert.deepStrictEqual([ok.status, ok.body.action, b.posted.length], [200, 'skip', 1]);
    }
    // 片方の 🙋 だけ外れて落ちたあとでも、続きから進む
    b.item.hitl = true; b.meta = { ...b.meta, labels: [] };
    assert.strictEqual((await b.send({ seen: undefined, resume: true })).status, 200);
});
test('先に届いた答えを使う。違う答えはあとから重ねない。書いた言葉は残る（e2）', async () => {
    const w = world({ comments: [{ id: 2, body: review({ source: 'page', results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ok', note: '' }] }), user: bot }] });
    w.fill();
    const r = await w.send();
    assert.deepStrictEqual([r.status, r.body.code, r.body.turn.resume, w.posted.length], [409, 'already-answered', true, 0]);
    assert.strictEqual(loadDrafts({ env: w.env })[7].results.R2.note, '鳴らない');
});
test('書きかけ: 開き直しても、daemon を再起動しても残る。AI の番のあいだに選んだ答えは消え、言葉は次の番に残る（B12・D19）', async () => {
    const w = world(); w.fill();
    delete w.ctx.state.releaseDrafts; // 再起動
    w.ctx.state.releaseDrafts = loadDrafts({ env: w.env });
    let m = (await w.open()).monitor;
    assert.deepStrictEqual([m.turn.open, m.answers.results.R1.verdict, m.answers.results.R2.note], [true, 'ok', '鳴らない']);
    w.item.turn = { state: 'fixing', at: 1500, stale: false, pr: 1234, note: null };
    w.clock = 1600;
    const late = w.save({ results: { R1: { verdict: 'ng', note: '閉じる前に書いた' } } });
    assert.deepStrictEqual([late.status, late.body.turn.open], [200, false]);
    m = (await w.open()).monitor;
    assert.deepStrictEqual([m.turn.label, m.turn.open], ['AI が直し中', false]);
    w.item.turn = null;
    m = (await w.open()).monitor;
    assert.deepStrictEqual([m.answers.results.R1.verdict, m.answers.results.R1.note, m.answers.results.R2.verdict], ['ok', '閉じる前に書いた', 'ng']);
});
test('書きかけ: 板が遅れて AI の番に気づいたときも、そのあとに選んだ答えだけを消す', () => {
    const w = world(); w.fill(); w.clock = 3000; w.save({ results: { R1: { verdict: 'ng', note: 'あと' } } });
    w.item.turn = { state: 'checking', at: 2000, stale: false };
    reconcileDrafts(w.ctx);
    const d = loadDrafts({ env: w.env })[7];
    assert.deepStrictEqual([d.results.R1.verdict, d.results.R1.note, d.results.R2.verdict], [null, 'あと', 'ng']);
    w.ctx.state.boardError = 'down'; w.ctx.state.board.items = []; w.clock = 1e12;
    reconcileDrafts(w.ctx);
    assert.ok(w.ctx.state.releaseDrafts[7], '板を読めないあいだは消さない');
});
test('書きかけ: 次の回に持ち越し、古い回の画面から書いた言葉も失わない', async () => {
    const w = world(); w.fill();
    w.comments.push({ id: 2, body: CHECK(6).replace('R2. 音が鳴る', 'R2. 別のこと'), user: bot });
    const m = await w.open();
    assert.deepStrictEqual([m.round, m.monitor.answers.results.R1.verdict, m.monitor.answers.comment], [6, 'ok', '「音が鳴る」: 鳴らない']);
    const old = w.save({ results: { R1: { verdict: 'ng', note: '古い画面', title: '1 行が出る' } } });
    assert.deepStrictEqual([old.status, old.body.code], [409, 'stale-round']);
    assert.match(loadDrafts({ env: w.env })[7].comment, /「1 行が出る」: 古い画面/);
});
test('書きかけ: 保存できないときは、保存したと言わない。板に無いものは受けない', () => {
    const w = world();
    fs.writeFileSync(path.join(w.env.AUTOPILOT_STATE_DIR, 'x'), '');
    w.ctx.env = { AUTOPILOT_STATE_DIR: path.join(w.env.AUTOPILOT_STATE_DIR, 'x') };
    const r = w.fill();
    assert.deepStrictEqual([r.status, /保存できません/.test(r.body.message)], [500, true]);
    assert.strictEqual(draftOnce(w.ctx, { issue: 8, round: 5 }).status, 404);
    assert.strictEqual(draftOnce(w.ctx, { issue: 7 }).status, 400);
});
test('画面: 済みは、GitHub を読まずに「本番に出ました」だけを出す。AI の回は答えられない', async () => {
    const w = world({ item: { status: 'Close', hitl: false }, finished: { issue: 7, mergedAt: 1, doneAt: 2, toProd: true } });
    const m = await w.open();
    assert.deepStrictEqual([m.monitor.turn.key, m.points, w.reads], ['done', [], []]);
    const ai = world(); ai.comments = [{ id: 1, body: CHECK(1), user: bot }];
    assert.strictEqual((await ai.open()).monitor.turn.key, 'ai-round');
    assert.strictEqual((await ai.send({ round: 1 })).body.code, 'not-release-check');
});
test('画面: 送ったあとの直し中は、届いた答えで「よい」だった観点を伝える', async () => {
    const w = world({ item: { hitl: false, aiStatus: 'EPIC Decomposed', releasePageUrl: 'https://claude.ai/artifact/x' }, comments: [{ id: 2, body: review(), user: bot }] });
    const m = (await w.open()).monitor;
    assert.deepStrictEqual([m.turn.key, m.kept], ['fixing', ['R1']]);
});
test('送るときに GitHub を読むのは、会話・本文とラベル・PR の 3 回だけ', async () => {
    const w = world(); w.fill();
    await w.send();
    assert.deepStrictEqual(w.reads.sort(), ['comments', 'meta', 'pr']);
});
test('claude.ai の答えが先に使われたあとで画面を開いても、モニターで書いた言葉は残り、次の回に出る（D26）', async () => {
    const page = review({ source: 'page', results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ok', note: '' }] });
    const w = world({ comments: [{ id: 2, body: page, user: bot }] });
    w.fill();
    await w.open();
    assert.strictEqual(loadDrafts({ env: w.env })[7].results.R2.note, '鳴らない');
    assert.strictEqual((await w.send({ seen: undefined, resume: true })).status, 200);
    w.item.hitl = true; w.comments.push({ id: 9, body: CHECK(6), user: bot });
    const m = (await w.open()).monitor;
    assert.deepStrictEqual([m.answers.results.R2.verdict, m.answers.results.R2.note], [null, '鳴らない']);
});
test('AI の回の答えが届いたまま 🙋 で止まったものも、［続きを送る］で先へ進む（押しても進まないボタンを出さない）', async () => {
    const ai = () => { const w = world(); w.comments = [{ id: 1, body: CHECK(1), user: bot }, { id: 2, body: review({ round: 1, source: 'ai' }), user: bot }]; return w; };
    const w = ai();
    assert.strictEqual((await w.open()).monitor.turn.resume, true);
    const r = await w.send({ round: 1, seen: undefined, resume: true });
    assert.deepStrictEqual([r.status, r.body.action, w.released, w.posted.length], [200, 'skip', [7], 0]);
});
test('送っているあいだに板が読み直されても、読み直した印で断る', async () => {
    const w = world(); w.fill(); w.clock = 1600;
    w.comments.push({ id: 2, body: renderTurnComment({ state: 'fixing', at: 1500, fixedAt: 1500, pr: null, url: null, note: null }), user: bot });
    const read = w.deps.getIssueMeta;
    // 印が付く前に読み始めた板に、途中で入れかわる
    w.deps.getIssueMeta = async (...a) => { w.ctx.state.board = { items: [{ ...w.item }] }; return read(...a); };
    const r = await w.send();
    assert.deepStrictEqual([r.status, r.body.code, w.posted.length], [409, 'ai-turn', 0]);
});
test('応答が届かず押し直したとき、言葉の前後の空白・改行だけの違いを、別の答えと見ない', async () => {
    const w = world();
    const note = '鳴らない \r\n';
    w.save({ results: { R1: { verdict: 'ok' }, R2: { verdict: 'ng', note } }, comment: '気づき\n' });
    const seen = { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note } }, decisions: {}, comment: '気づき\n' };
    w.fail.gate = true;
    assert.strictEqual((await w.send({ seen })).status, 502);
    w.fail.gate = false;
    const r = await w.send({ seen });
    assert.deepStrictEqual([r.status, r.body.action, w.posted.length], [200, 'skip', 1]);
});
test('予備のダイアログで断るときは、そこに無いボタンではなく、開き方から案内する', async () => {
    const w = world({ comments: [{ id: 2, body: review(), user: bot }] });
    const r = await w.send({ seen: undefined, results: [{ id: 'R1', verdict: 'ok' }, { id: 'R2', verdict: 'ok' }] });
    assert.strictEqual(r.body.code, 'already-answered');
    assert.match(r.body.message, /⋯ の「確認の画面を開く」/);
});

// ---- 絵の印（#6077） ----
function withShot() {
    const w = world();
    const src = path.join(w.ctx.cfg.repoRoot, 'a.png');
    fs.writeFileSync(src, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
    const add = (o = {}) => shotsIo.addShot({ root: shotsIo.shotsRoot(w.ctx.cfg.repoRoot, w.env), issue: 7, round: 5, version: 'abcdef1', point: 'R2', file: src, now: 1, ...o });
    w.mark = { n: 1, round: 5, version: 'abcdef1', file: add(), x: 88, y: 42 };
    w.answer = (marks, note = '') => { const results = { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note, marks } }; w.save({ results }); return w.send({ seen: { results, decisions: {}, comment: '' } }); };
    return w;
}
test('印だけの［気になる］が 1 回で届き、どの絵のどこかが残る。画面には、印を付けられる絵の名前が渡る（B7）', async () => {
    const w = withShot();
    const shot = (await w.open()).monitor.points.R2.now.shots[0];
    assert.deepStrictEqual([shot.round, shot.version, shot.file], [5, 'abcdef1', w.mark.file]);
    const r = await w.answer([w.mark]);
    assert.deepStrictEqual([r.status, r.body.ng], [200, 1]);
    assert.deepStrictEqual(rc.parseReleaseReview(w.posted[0]).results[1].marks, [w.mark]);
    assert.deepStrictEqual(loadDrafts({ env: w.env }), {});
});
test('知らない絵の印は送らず、どの印かを返す。書きかけは残る', async () => {
    const w = withShot();
    const r = await w.answer([w.mark, { ...w.mark, n: 2, file: 'R2-ffffffffffff.png' }], '言葉');
    assert.deepStrictEqual([r.status, r.body.code, w.posted.length], [409, 'unknown-picture', 0]);
    assert.match(r.body.message, /R2 の印 2/);
    assert.strictEqual(loadDrafts({ env: w.env })[7].results.R2.marks.length, 2);
    const raw = await w.send({ seen: undefined, results: [{ id: 'R1', verdict: 'ok' }, { id: 'R2', verdict: 'ng', marks: [{ ...w.mark, version: '1111111' }] }] });
    assert.strictEqual(raw.body.code, 'unknown-picture', '予備の口から来た印も同じに確かめる');
});
test('前の版の絵に付けた印だけでも送れ、その版が届く（D37）', async () => {
    const w = withShot();
    shotsIo.addShot({ root: shotsIo.shotsRoot(w.ctx.cfg.repoRoot, w.env), issue: 7, round: 5, version: '2222222', point: 'R2', file: path.join(w.ctx.cfg.repoRoot, 'a.png'), now: 9 });
    assert.strictEqual((await w.open()).monitor.points.R2.now.version, '2222222');
    assert.strictEqual((await w.answer([w.mark])).status, 200);
    assert.strictEqual(rc.parseReleaseReview(w.posted[0]).results[1].marks[0].version, 'abcdef1');
});
test('観点に無い気づきだけでも届く（B7・D4）', async () => {
    const w = world();
    const seen = { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ok', note: '' } }, decisions: {}, comment: '題の字が小さい' };
    w.save({ results: seen.results, comment: seen.comment });
    assert.strictEqual((await w.send({ seen })).status, 200);
    assert.strictEqual(rc.parseReleaseReview(w.posted[0]).comment, '題の字が小さい');
});

// ---- 送れなかったとき（R4・R10） ----
test('GitHub を読んで分かった番には、そのときの板の時刻が付く。板が古いまま画面を読み直しても、人間の番に戻らない', async () => {
    for (const [name, meta, code] of [['閉じた', { state: 'CLOSED' }, 'closed'], ['🙋 が外れた', { labels: [] }, 'not-release-check']]) {
        const w = world(); w.fill(); w.ctx.state.board.updatedAt = 900; w.meta = { ...w.meta, ...meta };
        const r = await w.send();
        assert.deepStrictEqual([r.status, r.body.code, r.body.turn.open, r.body.turn.boardAt, w.posted.length], [409, code, false, 900, 0], name);
        const m = (await w.open()).monitor;
        assert.deepStrictEqual([m.turn.key, m.turn.open, m.turn.boardAt], [r.body.turn.key, false, 900], name);
        assert.ok(JSON.stringify([m.answers, m.leftover]).includes('鳴らない'), `${name}: 言葉は残る`);
        // 開き直した・🙋 を付け直した
        w.meta = { ...w.meta, state: 'OPEN', labels: [HITL_LABEL] };
        assert.strictEqual((await w.open()).monitor.turn.open, true, name);
        assert.strictEqual((await w.send()).status, 200, `${name}: 続きを送れる`);
    }
    // 板から分かる番には付けない（AI が進んだら、板のとおりに変える）
    const ai = world({ item: { turn: { state: 'fixing', at: 1, stale: false } } });
    assert.strictEqual((await ai.send()).body.turn.boardAt, undefined);
});
test('🙋 だけが外れた途中の回（答えは届いている）は、読み直しても［続きを送る］のまま', async () => {
    const w = world({ comments: [{ id: 2, body: review(), user: bot }] }); w.meta = { ...w.meta, labels: [] };
    assert.strictEqual((await w.open()).monitor.turn.resume, true);
});
test('書きかけ: 長すぎる言葉だけを断り、ほかの観点は保存する。どれが何字までかを返す（R10）', async () => {
    const w = world(); w.fill();
    for (const [n, status] of [[2001, 200], [20000, 200], [20001, 400], [70000, 400]]) {
        const r = w.save({ comment: '気づき' + n, results: { R1: { verdict: 'ng', note: 'a' + n, title: '1 行が出る' }, R2: { verdict: 'ng', note: 'あ'.repeat(n), title: '音が鳴る' } } });
        const d = loadDrafts({ env: w.env })[7];
        assert.deepStrictEqual([r.status, d.results.R1.note, d.comment], [status, 'a' + n, '気づき' + n], String(n));
        if (status === 200) assert.strictEqual(d.results.R2.note.length, n);
        else {
            assert.deepStrictEqual([r.body.code, r.body.long, r.body.notNow, d.results.R2.note.length], ['too-long', ['R2'], true, 20000]);
            assert.match(r.body.message, /長すぎて保存できません: R2（送れるのは 2000 字まで。いま (20001|70000) 字）/);
        }
    }
});
test('長すぎる言葉は、初めの断りに書いてある長さまで縮めると、1 回で送れる（#6100・R10）', async () => {
    const title = '色';
    const put = { 観点: (t) => ({ results: { R2: { verdict: 'ng', note: t, title: '音が鳴る' } } }), 気づき: (t) => ({ comment: t }), 決定待ちのメモ: (t) => ({ decisions: { D1: { choice: 'comment', note: t, title } } }), 別の案: (t) => ({ decisions: { D1: { choice: 'alternative', alternative: t, title } } }) };
    for (const [name, of] of Object.entries(put)) {
        const w = world(); w.fill();
        const max = Number(w.save(of('あ'.repeat(20001))).body.message.match(/送れるのは (\d+) 字まで/)[1]);
        const fits = { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: 'x' } }, decisions: {}, comment: '' };
        const put1 = of('あ'.repeat(max)); const v = { ...fits, results: { ...fits.results, ...put1.results }, decisions: put1.decisions || {}, comment: put1.comment || '' };
        const data = { points: [{ id: 'R1' }, { id: 'R2' }], decisions: [{ id: 'D1', title }] };
        assert.strictEqual(draft.tooLongText(v), '', name);
        assert.strictEqual(rc.normalizeReleaseReviewBody({ issue: 7, round: 5, ...draft.answersToSend(v, data) }).ok, true, name);
        const over = of('あ'.repeat(max + 1)); const o = { ...v, results: { ...v.results, ...over.results }, decisions: over.decisions || {}, comment: over.comment || '' };
        assert.match(draft.tooLongText(o), new RegExp(`長すぎて送れません: .*送れるのは ${max} 字まで。いま ${max + 1} 字`), name);
    }
    const reason = Number(world().save({ notYet: 'あ'.repeat(20001) }).body.message.match(/送れるのは (\d+) 字まで/)[1]);
    const ask = (n) => cleanAsk({ issue: 7, round: 5, notYet: { reason: 'あ'.repeat(n) } }).ok;
    assert.deepStrictEqual([ask(reason), ask(reason + 1)], [true, false]);
});
test('書きかけ: 古い回の画面で書いた長すぎる言葉も、気づきの欄に移して失わない', async () => {
    const w = world(); w.fill(); w.comments.push({ id: 2, body: CHECK(6), user: bot }); await w.open();
    const r = w.save({ results: { R1: { verdict: 'ng', note: 'い'.repeat(20001), title: '1 行が出る' } } });
    assert.strictEqual(r.body.code, 'stale-round');
    assert.ok(loadDrafts({ env: w.env })[7].comment.includes('い'.repeat(20001)));
});
test('書きかけ: 書きかけが無い新しい回に、前の回の長すぎる言葉が届いても、気づきの欄に移し、いまの回の答えを受けられる（R10）', async () => {
    const w = world(); w.comments.push({ id: 2, body: CHECK(6), user: bot });
    const r = w.save({ current: 6, results: { R2: { verdict: 'ng', note: 'い'.repeat(20001), title: '音が鳴る' } } });
    const d = loadDrafts({ env: w.env })[7];
    assert.deepStrictEqual([r.body.code, d.round, d.comment.includes('い'.repeat(20001))], ['stale-round', 6, true]);
    assert.strictEqual(w.save({ round: 6, current: 6, results: { R1: { verdict: 'ok', title: '1 行が出る' } } }).status, 200);
});
test('答えを書くどの道でも、言葉の中の目印で段が変わらない（#6106）', async () => {
    const mark = rc.releaseResultMarker(5, { allOk: true, pr: 9, head: 'abcdef1234567890abcdef1234567890abcdef12' });
    const results = [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: mark }];
    const answer = (round) => ({ status: 'submitted', round, results, decisions: [], comment: mark });
    const ROUTES = {
        確認の画面: async (w) => {
            w.save({ results: { R1: { verdict: 'ok', title: '1 行が出る' }, R2: { verdict: 'ng', note: mark, title: '音が鳴る' } }, comment: mark });
            return w.send({ seen: { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: mark } }, decisions: {}, comment: mark } });
        },
        予備のダイアログ: (w) => w.send({ seen: undefined, results, comment: mark }),
        'claude.ai のページ': (w) => postReleasePageAnswer(w.ctx, { issue: 7, answer: answer(5) }, w.deps),
        'AI の回': (w) => { w.comments[0].body = CHECK(1); return postReleasePageAnswer(w.ctx, { issue: 7, answer: answer(1), source: 'ai' }, w.deps); },
    };
    for (const [name, run] of Object.entries(ROUTES)) {
        const w = world();
        const r = await run(w);
        assert.strictEqual(w.posted.length, 1, `${name}: ${JSON.stringify(r)}`);
        assert.deepStrictEqual(rc.releaseCheckMode(w.comments), { mode: 'result', round: name === 'AI の回' ? 1 : 5 }, name);
        const back = rc.parseReleaseReview(w.posted[0]);
        assert.deepStrictEqual([back.results[1].note, back.comment], [mark, mark], name);
    }
});
