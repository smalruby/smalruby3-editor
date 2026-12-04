'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');

const {
    ACTION_FAILURE_LIMIT, ACTION_JOB_LIMIT, BACKGROUND_ACTION_PATHS, REQUEST_PEEK_MAX_BYTES, JOB_RESULT_KEYS,
    actionNameFor, pickJobResult, wantsBackground, errorTextFromBody, issueFromJson, issueOf, peekRequestBody, failureEntry, pushCapped,
    createActionLog, captureResponse, tapResponse, trackHttpAction,
} = require('../src/monitor-actions');

test('actionNameFor: パスから先頭の / を外した名前にする', () => {
    assert.strictEqual(actionNameFor('/answer'), 'answer');
    assert.strictEqual(actionNameFor('/release-check/merge'), 'release-check/merge');
    assert.strictEqual(actionNameFor(''), 'unknown');
});

test('wantsBackground: POST・?async=1・時間のかかる操作のときだけ', () => {
    const u = (s) => new URL(s, 'http://localhost');
    assert.strictEqual(wantsBackground('POST', u('/answer?async=1')), true);
    assert.strictEqual(wantsBackground('POST', u('/release-check/merge?issue=1&async=1')), true);
    assert.strictEqual(wantsBackground('POST', u('/answer')), false, 'async を付けないと今までどおり');
    assert.strictEqual(wantsBackground('GET', u('/answer?async=1')), false);
    assert.strictEqual(wantsBackground('POST', u('/pause?async=1')), false, '一覧に無い操作は今までどおり');
    for (const p of ['/answer', '/delegate', '/release-check/merge', '/release-check/close', '/release-check/review']) {
        assert.ok(BACKGROUND_ACTION_PATHS.has(p), p);
    }
});

test('errorTextFromBody: message を先に、無ければ error、JSON でなければ本文', () => {
    assert.strictEqual(errorTextFromBody(JSON.stringify({ error: 'x', message: '日本語の案内' })), '日本語の案内');
    assert.strictEqual(errorTextFromBody(JSON.stringify({ error: 'tick already running' })), 'tick already running');
    assert.strictEqual(errorTextFromBody('plain text'), 'plain text');
    assert.strictEqual(errorTextFromBody(''), '');
});

test('issueOf: 応答の issue を先に、無ければ URL の issue', () => {
    const u = new URL('/stop?issue=12', 'http://localhost');
    assert.strictEqual(issueOf(u, JSON.stringify({ issue: 34 })), 34);
    assert.strictEqual(issueOf(u, '{}'), 12);
    assert.strictEqual(issueOf(new URL('/pause', 'http://localhost'), 'x'), null);
});

test('failureEntry: 秘密を伏せ、長さを切る', () => {
    const e = failureEntry({
        atMs: Date.UTC(2026, 11, 3, 1, 2, 3), action: 'answer', issue: 5, status: 502,
        error: `failed with ghp_${'a'.repeat(30)} ${'x'.repeat(1000)}`,
    });
    assert.strictEqual(e.at, '2026-12-03T01:02:03.000Z');
    assert.strictEqual(e.action, 'answer');
    assert.strictEqual(e.issue, 5);
    assert.strictEqual(e.status, 502);
    assert.ok(!e.error.includes('ghp_'), e.error);
    assert.ok(e.error.includes('[REDACTED]'));
    assert.ok(e.error.length < 700 && e.error.includes('切り詰め'), e.error.length);
});

test('pushCapped: 新しいものを先頭にして上限で切る（元の配列は変えない）', () => {
    const base = [{ n: 1 }, { n: 2 }];
    const out = pushCapped(base, { n: 0 }, 2);
    assert.deepStrictEqual(out, [{ n: 0 }, { n: 1 }]);
    assert.strictEqual(base.length, 2);
});

test('createActionLog: 失敗を新しい順に上限まで残す', () => {
    let t = 0;
    const log = createActionLog({ now: () => t, failureLimit: 3 });
    for (let i = 1; i <= 5; i++) { t = i * 1000; log.recordFailure({ action: 'later', issue: i, status: 500, error: `e${i}` }); }
    const s = log.snapshot();
    assert.deepStrictEqual(s.failures.map((f) => f.issue), [5, 4, 3]);
    assert.strictEqual(ACTION_FAILURE_LIMIT, 50);
});

test('createActionLog: 後ろの処理の始まり・終わり・失敗を記録する', () => {
    let t = 1000;
    const log = createActionLog({ now: () => t });
    const a = log.startJob({ action: 'answer', issue: 7 });
    const b = log.startJob({ action: 'delegate', issue: 8 });
    assert.notStrictEqual(a, b);
    let s = log.snapshot();
    assert.deepStrictEqual(s.jobs.map((j) => [j.id, j.status]), [[b, 'running'], [a, 'running']]);
    t = 2000;
    log.finishJob(a, { status: 200, body: JSON.stringify({ ok: true, issue: 7 }) });
    log.finishJob(b, { status: 502, body: JSON.stringify({ error: 'boom', issue: 8 }) });
    s = log.snapshot();
    const ja = s.jobs.find((j) => j.id === a);
    const jb = s.jobs.find((j) => j.id === b);
    assert.strictEqual(ja.status, 'done');
    assert.strictEqual(ja.code, 200);
    assert.strictEqual(ja.finishedAt, new Date(2000).toISOString());
    assert.strictEqual(jb.status, 'failed');
    assert.strictEqual(jb.error, 'boom');
    assert.deepStrictEqual(s.failures.map((f) => [f.action, f.issue, f.status, f.jobId]), [['delegate', 8, 502, b]]);
    // 知らない id は何もしない
    log.finishJob('nope', { status: 500, body: '' });
    assert.strictEqual(log.snapshot().failures.length, 1);
});

test('createActionLog: 済んだ処理は上限まで、走っている処理は全部残す', () => {
    const log = createActionLog({ now: () => 0, jobLimit: 2 });
    const running = log.startJob({ action: 'answer', issue: 1 });
    for (let i = 2; i <= 5; i++) log.finishJob(log.startJob({ action: 'later', issue: i }), { status: 200, body: '{}' });
    const s = log.snapshot();
    assert.ok(s.jobs.some((j) => j.id === running && j.status === 'running'));
    assert.strictEqual(s.jobs.filter((j) => j.status !== 'running').length, 2);
    assert.strictEqual(ACTION_JOB_LIMIT, 50);
});

test('createActionLog: snapshot は中を書きかえられない写し', () => {
    const log = createActionLog({ now: () => 0 });
    log.recordFailure({ action: 'x', issue: null, status: 500, error: 'e' });
    const s = log.snapshot();
    s.failures[0].error = 'changed';
    s.failures.push({});
    assert.strictEqual(log.snapshot().failures.length, 1);
    assert.strictEqual(log.snapshot().failures[0].error, 'e');
});

test('captureResponse: writeHead と end を受けて、終わったら知らせる', () => {
    let got = null;
    const res = captureResponse((r) => { got = r; });
    res.writeHead(409, { 'content-type': 'application/json' });
    assert.strictEqual(res.headersSent, true);
    res.end('{"error":"busy"}');
    assert.deepStrictEqual(got, { status: 409, body: '{"error":"busy"}' });
    res.end('again');
    assert.strictEqual(got.body, '{"error":"busy"}', '2 回目は知らせない');
});

test('tapResponse: 本物の応答を変えずに、状態と本文を写す', () => {
    const calls = [];
    const real = { statusCode: 200, writeHead(c, h) { this.statusCode = c; calls.push(['head', c, h]); return this; }, end(b) { calls.push(['end', b]); } };
    let got = null;
    tapResponse(real, (r) => { got = r; });
    real.writeHead(500, { a: 1 });
    real.end('{"error":"x"}');
    assert.deepStrictEqual(calls, [['head', 500, { a: 1 }], ['end', '{"error":"x"}']]);
    assert.deepStrictEqual(got, { status: 500, body: '{"error":"x"}' });
});

/** 本物の http で trackHttpAction を通す小さなサーバ */
async function withServer(route, actionLog, fn) {
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://localhost');
        trackHttpAction(req, res, url, actionLog, route);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
        await fn(`http://127.0.0.1:${server.address().port}`);
    } finally {
        await new Promise((r) => server.close(r));
    }
}

function sendJson(res, code, obj) {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
}

test('trackHttpAction: 失敗した POST を記録する（成功・GET は記録しない）', async () => {
    const log = createActionLog({ now: () => 0 });
    const route = (req, res, url) => {
        if (url.pathname === '/ok') return sendJson(res, 200, { ok: true });
        if (url.pathname === '/later') return sendJson(res, 500, { error: 'later failed', issue: 3 });
        return sendJson(res, 404, { error: 'not found' });
    };
    await withServer(route, log, async (base) => {
        assert.strictEqual((await fetch(`${base}/ok`, { method: 'POST' })).status, 200);
        assert.strictEqual((await fetch(`${base}/nothing`)).status, 404);
        const r = await fetch(`${base}/later`, { method: 'POST' });
        assert.strictEqual(r.status, 500);
        assert.deepStrictEqual(await r.json(), { error: 'later failed', issue: 3 }, '応答は変えない');
    });
    assert.deepStrictEqual(log.snapshot().failures.map((f) => [f.action, f.issue, f.status, f.error]),
        [['later', 3, 500, 'later failed']]);
});

test('trackHttpAction: ?async=1 の時間のかかる操作は 202 を先に返し、後ろで続けて結果を記録する', async () => {
    const log = createActionLog({ now: () => 0 });
    let finish;
    const gate = new Promise((r) => { finish = r; });
    let body = null;
    const route = (req, res) => {
        let raw = '';
        req.on('data', (c) => { raw += c; });
        req.on('end', () => {
            body = JSON.parse(raw);
            gate.then(() => sendJson(res, 502, { error: 'github down', issue: body.issue }));
        });
    };
    await withServer(route, log, async (base) => {
        const r = await fetch(`${base}/answer?async=1`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ issue: 9 }),
        });
        assert.strictEqual(r.status, 202);
        const j = await r.json();
        assert.strictEqual(j.accepted, true);
        assert.strictEqual(j.action, 'answer');
        assert.ok(j.jobId);
        assert.strictEqual(log.snapshot().jobs[0].status, 'running');
        finish();
        await new Promise((res) => setTimeout(res, 20));
        const s = log.snapshot();
        assert.strictEqual(body.issue, 9, '後ろの処理も本文を読める');
        assert.strictEqual(s.jobs[0].status, 'failed');
        assert.strictEqual(s.jobs[0].issue, 9);
        assert.deepStrictEqual(s.failures.map((f) => [f.action, f.issue, f.error, f.jobId]), [['answer', 9, 'github down', j.jobId]]);
    });
});

test('trackHttpAction: 後ろの処理が投げた例外も失敗として記録する', async () => {
    const log = createActionLog({ now: () => 0 });
    const route = () => { throw new Error('crash with ghp_' + 'b'.repeat(30)); };
    await withServer(route, log, async (base) => {
        const r = await fetch(`${base}/delegate?async=1`, { method: 'POST', body: '{}' });
        assert.strictEqual(r.status, 202);
    });
    const s = log.snapshot();
    assert.strictEqual(s.jobs[0].status, 'failed');
    assert.ok(s.failures[0].error.includes('[REDACTED]'), s.failures[0].error);
});

test('trackHttpAction: actionLog が無ければそのまま通す', async () => {
    await withServer((req, res) => sendJson(res, 500, { error: 'x' }), null, async (base) => {
        assert.strictEqual((await fetch(`${base}/answer?async=1`, { method: 'POST' })).status, 500);
    });
});

test('issueOf / issueFromJson: 応答 → URL → 要求の本文の順に issue を拾う', () => {
    const plain = new URL('/later', 'http://localhost');
    assert.strictEqual(issueOf(plain, JSON.stringify({ error: 'x' }), JSON.stringify({ issue: 7 })), 7);
    assert.strictEqual(issueOf(new URL('/x?issue=8', 'http://localhost'), '{}', JSON.stringify({ issue: 7 })), 8);
    assert.strictEqual(issueOf(plain, JSON.stringify({ issue: 6 }), JSON.stringify({ issue: 7 })), 6);
    assert.strictEqual(issueFromJson(JSON.stringify({ issue: 'x' })), null);
    assert.strictEqual(issueFromJson('not json'), null);
    assert.strictEqual(issueFromJson('null'), null);
});

test('trackHttpAction: 応答に issue が無い失敗は、要求の本文の issue を記録する（口の読み取りは変えない）', async () => {
    const log = createActionLog({ now: () => 0 });
    const seen = [];
    const route = (req, res) => {
        let raw = '';
        req.on('data', (c) => { raw += c; });
        req.on('end', () => { seen.push(JSON.parse(raw)); sendJson(res, 500, { error: 'later failed' }); });
    };
    await withServer(route, log, async (base) => {
        const post = (p) => fetch(`${base}${p}`, { method: 'POST', body: JSON.stringify({ issue: 41, later: true }) });
        assert.strictEqual((await post('/later')).status, 500);
        assert.strictEqual((await post('/later?async=1')).status, 202);
        await new Promise((r) => setTimeout(r, 20));
    });
    assert.deepStrictEqual(seen, [{ issue: 41, later: true }, { issue: 41, later: true }], '口は本文を全部読める');
    const s = log.snapshot();
    assert.deepStrictEqual(s.failures.map((f) => [f.action, f.issue, f.status]), [['later', 41, 500], ['later', 41, 500]]);
    assert.strictEqual(s.jobs[0].issue, 41);
});

test('peekRequestBody: 上限を超えた本文は写さない', async () => {
    const { EventEmitter } = require('events');
    const req = new EventEmitter();
    const peek = peekRequestBody(req);
    req.emit('data', Buffer.from('{"issue":3}'));
    assert.strictEqual(peek(), '{"issue":3}');
    req.emit('data', Buffer.alloc(REQUEST_PEEK_MAX_BYTES));
    assert.strictEqual(peek(), '');
});

test('pickJobResult: 決めた名前の短い値だけを拾い、秘密を伏せる（#2874）', () => {
    assert.deepStrictEqual(pickJobResult(JSON.stringify({ ok: true, issue: 7, nextPhase: 'implement', body: 'long' })), { nextPhase: 'implement' });
    assert.deepStrictEqual(pickJobResult(JSON.stringify({ closed: false, pr: 12, failed: ['close: ghp_' + 'a'.repeat(30)] })),
        { closed: false, pr: 12, failed: ['close: [REDACTED]'] });
    assert.deepStrictEqual(pickJobResult(JSON.stringify({ ng: 0, skipped: true, minRemaining: 10 })), { ng: 0, skipped: true, minRemaining: 10 });
    assert.strictEqual(pickJobResult('not json'), null);
    assert.strictEqual(pickJobResult(JSON.stringify({ ok: true })), null);
    assert.strictEqual(pickJobResult('[1,2]'), null);
    assert.ok(JOB_RESULT_KEYS.includes('nextPhase'));
});

test('createActionLog: 済んだ処理の結果の要点を result に残し、isRunning で走っているかを答える（#2874）', () => {
    const log = createActionLog({ now: () => 0 });
    const a = log.startJob({ action: 'delegate', issue: 5 });
    assert.strictEqual(log.isRunning('delegate', 5), true);
    assert.strictEqual(log.isRunning('delegate', 6), false);
    assert.strictEqual(log.isRunning('answer', 5), false);
    log.finishJob(a, { status: 200, body: JSON.stringify({ ok: true, nextPhase: 'review' }) });
    assert.strictEqual(log.isRunning('delegate', 5), false);
    assert.deepStrictEqual(log.snapshot().jobs[0].result, { nextPhase: 'review' });
    const b = log.startJob({ action: 'answer', issue: 6 });
    log.finishJob(b, { status: 500, body: JSON.stringify({ error: 'x', nextPhase: 'no' }) });
    assert.strictEqual(log.snapshot().jobs[0].result, null, '失敗した処理には結果を載せない');
});

test('trackHttpAction: 同じ Issue の同じ操作が後ろで走っていれば 409 で断る（#2874）', async () => {
    const log = createActionLog({ now: () => 0 });
    let finish;
    const gate = new Promise((r) => { finish = r; });
    let calls = 0;
    const route = (req, res) => { calls += 1; gate.then(() => sendJson(res, 200, { ok: true })); };
    await withServer(route, log, async (base) => {
        assert.strictEqual((await fetch(`${base}/delegate?async=1&issue=4`, { method: 'POST', body: '{"issue":4}' })).status, 202);
        const dup = await fetch(`${base}/delegate?async=1&issue=4`, { method: 'POST', body: '{"issue":4}' });
        assert.strictEqual(dup.status, 409);
        assert.deepStrictEqual(await dup.json(), { error: 'busy', message: '#4 は処理中です', issue: 4, action: 'delegate' });
        // ほかの Issue・ほかの操作は受け付ける
        assert.strictEqual((await fetch(`${base}/delegate?async=1&issue=5`, { method: 'POST', body: '{}' })).status, 202);
        assert.strictEqual((await fetch(`${base}/answer?async=1&issue=4`, { method: 'POST', body: '{}' })).status, 202);
        finish();
        await new Promise((r) => setTimeout(r, 20));
        assert.strictEqual(calls, 3, '断った要求は口へ渡さない');
        assert.strictEqual(log.snapshot().failures.length, 0, '断った要求は失敗に数えない');
        // 済んだら、もう一度受け付ける
        assert.strictEqual((await fetch(`${base}/delegate?async=1&issue=4`, { method: 'POST', body: '{}' })).status, 202);
    });
});
