'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');

const {
    ACTION_FAILURE_LIMIT, ACTION_JOB_LIMIT, BACKGROUND_ACTION_PATHS, REQUEST_PEEK_MAX_BYTES, JOB_RESULT_KEYS,
    actionNameFor, pickJobResult, wantsBackground, errorTextFromBody, issueFromJson, issueOf, peekRequestBody, failureEntry, pushCapped,
    restoreFailures, createActionLog, captureResponse, tapResponse, trackHttpAction, isNotNowRefusal, NOT_NOW_STATUSES, actionLogLine,
} = require('../src/monitor-actions');

test('actionNameFor: パスから先頭の / を外した名前にする', () => {
    assert.strictEqual(actionNameFor('/answer'), 'answer');
    assert.strictEqual(actionNameFor('/release-check/merge-check'), 'release-check/merge-check');
    assert.strictEqual(actionNameFor(''), 'unknown');
});

test('wantsBackground: POST・?async=1・時間のかかる操作のときだけ', () => {
    const u = (s) => new URL(s, 'http://localhost');
    assert.strictEqual(wantsBackground('POST', u('/answer?async=1')), true);
    assert.strictEqual(wantsBackground('POST', u('/release-check/close?issue=1&async=1')), true);
    // 確かめ（#3259）はその場で結果を使うので、後ろへ回さない
    assert.strictEqual(wantsBackground('POST', u('/release-check/merge-check?issue=1&async=1')), false);
    assert.strictEqual(wantsBackground('POST', u('/answer')), false, 'async を付けないと今までどおり');
    assert.strictEqual(wantsBackground('GET', u('/answer?async=1')), false);
    assert.strictEqual(wantsBackground('POST', u('/pause?async=1')), false, '一覧に無い操作は今までどおり');
    for (const p of ['/answer', '/delegate', '/release-check/close', '/release-check/review']) {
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
    assert.strictEqual(peek.bytes(), 11 + REQUEST_PEEK_MAX_BYTES);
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
        assert.deepStrictEqual(await dup.json(), { error: 'busy', message: '#4 は処理中です', issue: 4, action: 'delegate', notNow: true });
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

// ---- 失敗の一覧（#2875）: id・daemon のログの行・片づける・再起動しても残す ----

test('createActionLog: 失敗に id と daemon のログの該当の行（伏せたもの）を添える', () => {
    const t0 = Date.parse('2026-12-04T04:00:00.000Z');
    const lines = [
        { seq: 1, at: new Date(t0 - 10 * 60 * 1000).toISOString(), text: 'old' },
        { seq: 2, at: new Date(t0 - 2000).toISOString(), text: 'answer start Bearer abcdefghijklmnop' },
    ];
    const log = createActionLog({ now: () => t0, logLines: () => lines });
    const e = log.recordFailure({ action: 'answer', issue: 3, status: 500, error: 'boom' });
    assert.match(e.id, /^f[0-9a-z]+-1$/);
    assert.deepStrictEqual(e.logLines, [{ at: lines[1].at, text: 'answer start Bearer [REDACTED]' }]);
    const e2 = log.recordFailure({ action: 'answer', issue: 3, status: 500, error: 'boom' });
    assert.notStrictEqual(e2.id, e.id, '同じ時刻でも id は別');
    // ログの行が読めなくても記録は止めない
    const broken = createActionLog({ now: () => t0, logLines: () => { throw new Error('x'); } });
    assert.deepStrictEqual(broken.recordFailure({ action: 'tick', status: 500 }).logLines, []);
});

test('createActionLog: 片づける（1 件・すべて）', () => {
    let t = 1000;
    const log = createActionLog({ now: () => t++ });
    const a = log.recordFailure({ action: 'tick', status: 500 });
    log.recordFailure({ action: 'later', status: 400 });
    assert.strictEqual(log.dismissFailure(a.id), true);
    assert.strictEqual(log.dismissFailure(a.id), false, '無い id は false');
    assert.deepStrictEqual(log.snapshot().failures.map((f) => f.action), ['later']);
    assert.strictEqual(log.clearFailures(), 1);
    assert.deepStrictEqual(log.snapshot().failures, []);
});

test('createActionLog: file があれば失敗を書き出し、次の起動で読み直す（後ろの処理は残さない）', () => {
    const files = {};
    const fsImpl = {
        readFileSync: (f) => { if (!(f in files)) throw new Error('ENOENT'); return files[f]; },
        writeFileSync: (f, d) => { files[f] = d; },
        mkdirSync: () => {},
    };
    const file = '/state/monitor-action-failures.json';
    const a = createActionLog({ now: () => 5000, file, fsImpl });
    assert.deepStrictEqual(a.snapshot().failures, [], 'ファイルが無ければ空');
    a.recordFailure({ action: 'tick', status: 500, error: 'e1' });
    a.startJob({ action: 'answer', issue: 1 });
    const b = createActionLog({ now: () => 9000, file, fsImpl });
    assert.deepStrictEqual(b.snapshot().failures.map((f) => [f.action, f.error]), [['tick', 'e1']]);
    assert.deepStrictEqual(b.snapshot().jobs, []);
    b.clearFailures();
    assert.deepStrictEqual(createActionLog({ file, fsImpl }).snapshot().failures, []);
    // 書き出しに失敗しても記録は続け、ログに残す
    const logs = [];
    const c = createActionLog({ now: () => 1, file, fsImpl: { ...fsImpl, writeFileSync: () => { throw new Error('EROFS'); } }, log: (m) => logs.push(m) });
    c.recordFailure({ action: 'tick', status: 500 });
    assert.strictEqual(c.snapshot().failures.length, 1);
    assert.ok(logs.some((m) => /save failed: EROFS/.test(m)), logs.join('\n'));
});

test('restoreFailures: 形の合わないものを捨て、文を伏せ直し、上限で切る', () => {
    const ok = { id: 'f1', at: '2026-12-04T04:00:00.000Z', action: 'tick', issue: 3, status: 500, error: 'token=abc', jobId: null, logLines: [{ at: 'x', text: 'ghp_abcdefghijklmnopqrstuv' }] };
    const out = restoreFailures({ failures: [ok, { id: '', at: ok.at }, { id: 'f2', at: 'bad' }, null, 'x'] });
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0].id, 'f1');
    assert.strictEqual(out[0].error, 'token=[REDACTED]');
    assert.strictEqual(out[0].logLines[0].text, '[REDACTED]');
    assert.deepStrictEqual(restoreFailures('nope'), []);
    assert.strictEqual(restoreFailures([ok, { ...ok, id: 'f3' }], 1).length, 1);
    // ログの行の形が壊れていても、ほかの失敗まで捨てない
    const broken = restoreFailures([{ ...ok, logLines: [null, 'x', { at: 'y', text: 't' }] }]);
    assert.deepStrictEqual(broken[0].logLines, [{ at: 'y', text: 't' }]);
});

// ---- 「いまはできない」の断り（#3026）: 失敗の一覧に載せない ----

test('isNotNowRefusal: 409・503 で本文に notNow:true があるときだけ「いまはできない」の断り', () => {
    assert.deepStrictEqual([...NOT_NOW_STATUSES].sort(), [409, 503]);
    assert.strictEqual(isNotNowRefusal(409, JSON.stringify({ error: 'tick already running', notNow: true })), true);
    assert.strictEqual(isNotNowRefusal(503, JSON.stringify({ booting: true, notNow: true })), true);
    // 直す必要のある失敗は notNow が無い（409 でも載せる）
    assert.strictEqual(isNotNowRefusal(409, JSON.stringify({ error: 'no open PR' })), false);
    assert.strictEqual(isNotNowRefusal(409, JSON.stringify({ notNow: 'yes' })), false, 'true だけ');
    // 400・500 などは印があっても載せる（直す必要のある失敗を隠さない）
    assert.strictEqual(isNotNowRefusal(400, JSON.stringify({ notNow: true })), false);
    assert.strictEqual(isNotNowRefusal(500, JSON.stringify({ notNow: true })), false);
    assert.strictEqual(isNotNowRefusal(409, 'not json'), false);
    assert.strictEqual(isNotNowRefusal(409, ''), false);
});

test('trackHttpAction: その場の応答の「いまはできない」の断りは記録しない（直す必要のある失敗は記録する）', async () => {
    const log = createActionLog({ now: () => 0 });
    const route = (req, res, url) => {
        if (url.pathname === '/tick') return sendJson(res, 409, { ran: false, busy: true, error: 'tick already running', notNow: true });
        if (url.pathname === '/refresh') return sendJson(res, 503, { booting: true, error: 'starting', notNow: true });
        if (url.pathname === '/resolve-conflict') return sendJson(res, 409, { error: 'no open PR', issue: 2 });
        return sendJson(res, 400, { error: 'invalid json' });
    };
    await withServer(route, log, async (base) => {
        const r = await fetch(`${base}/tick`, { method: 'POST' });
        assert.strictEqual(r.status, 409);
        assert.strictEqual((await r.json()).notNow, true, '応答は変えない');
        assert.strictEqual((await fetch(`${base}/refresh`, { method: 'POST' })).status, 503);
        assert.strictEqual((await fetch(`${base}/resolve-conflict`, { method: 'POST' })).status, 409);
        assert.strictEqual((await fetch(`${base}/answer`, { method: 'POST' })).status, 400);
    });
    assert.deepStrictEqual(log.snapshot().failures.map((f) => [f.action, f.status]), [['answer', 400], ['resolve-conflict', 409]]);
});

test('trackHttpAction: 後ろの処理の「いまはできない」の断りは、job を notNow にして失敗の一覧に載せない', async () => {
    const log = createActionLog({ now: () => 0 });
    const route = (req, res, url) => {
        if (url.pathname === '/tick') return sendJson(res, 409, { ran: false, busy: true, error: 'tick already running', notNow: true });
        return sendJson(res, 502, { error: 'github down' });
    };
    await withServer(route, log, async (base) => {
        assert.strictEqual((await fetch(`${base}/tick?async=1`, { method: 'POST' })).status, 202);
        assert.strictEqual((await fetch(`${base}/refresh?async=1`, { method: 'POST' })).status, 202);
        await new Promise((r) => setTimeout(r, 20));
    });
    const s = log.snapshot();
    const tick = s.jobs.find((j) => j.action === 'tick');
    assert.strictEqual(tick.status, 'failed');
    assert.strictEqual(tick.code, 409);
    assert.strictEqual(tick.notNow, true);
    assert.strictEqual(tick.error, 'tick already running', 'トーストの文に使う');
    const refresh = s.jobs.find((j) => j.action === 'refresh');
    assert.strictEqual(refresh.notNow, false);
    assert.deepStrictEqual(s.failures.map((f) => [f.action, f.status]), [['refresh', 502]]);
});

// ---- 断った操作も daemon のログに 1 行残す（#3029） ----

test('actionLogLine: 操作・#番号・状態・要旨を 1 行にし、秘密を伏せる（#3029）', () => {
    assert.strictEqual(actionLogLine({ action: 'priority', issue: 12, status: 400, error: 'priority must be\n high or low' }),
        'action failed: POST /priority #12 400 priority must be high or low');
    assert.strictEqual(actionLogLine({ action: 'tick', status: 409, error: 'tick already running', notNow: true }),
        'action refused (not now): POST /tick 409 tick already running');
    assert.strictEqual(actionLogLine({ action: 'answer', status: 500, error: '' }), 'action failed: POST /answer 500');
    assert.match(actionLogLine({ action: 'answer', status: 500, error: 'token=ghp_abcdefghijklmnopqrstuv' }), /\[REDACTED\]/);
    assert.doesNotMatch(actionLogLine({ action: 'answer', status: 500, error: 'token=ghp_abcdefghijklmnopqrstuv' }), /ghp_abc/);
});

test('createActionLog: 失敗を記録するとき daemon のログに 1 行書き、その行が失敗の logLines に入る（#3029）', () => {
    const t0 = Date.parse('2026-12-04T04:00:00.000Z');
    const lines = [];
    const written = [];
    const log = (m) => { written.push(m); lines.push({ seq: lines.length + 1, at: new Date(t0).toISOString(), text: m }); };
    const a = createActionLog({ now: () => t0, log, logLines: () => lines });
    const e = a.recordFailure({ action: 'priority', issue: 12, status: 400, error: 'bad priority' });
    assert.deepStrictEqual(written, ['action failed: POST /priority #12 400 bad priority']);
    assert.deepStrictEqual(e.logLines.map((l) => l.text), ['action failed: POST /priority #12 400 bad priority']);
    // log が投げても記録は止めない
    const b = createActionLog({ now: () => t0, log: () => { throw new Error('x'); } });
    assert.strictEqual(b.recordFailure({ action: 'tick', status: 500 }).status, 500);
});

test('trackHttpAction: 「いまはできない」の断りは一覧に載せず、daemon のログには 1 行残す（#3029）', async () => {
    const written = [];
    const a = createActionLog({ now: () => 0, log: (m) => written.push(m) });
    const route = (req, res, url) => {
        if (url.pathname === '/tick') return sendJson(res, 409, { ran: false, busy: true, error: 'tick already running', notNow: true });
        if (url.pathname === '/priority') {
            // 本物の口と同じく、本文を読み終えてから断る（要求の本文の issue が記録に入る）
            req.on('data', () => {});
            return req.on('end', () => sendJson(res, 400, { error: 'priority is required' }));
        }
        return sendJson(res, 503, { booting: true, error: 'starting', notNow: true });
    };
    await withServer(route, a, async (base) => {
        assert.strictEqual((await fetch(`${base}/tick`, { method: 'POST' })).status, 409);
        assert.strictEqual((await fetch(`${base}/priority`, { method: 'POST', body: JSON.stringify({ issue: 7 }) })).status, 400);
        assert.strictEqual((await fetch(`${base}/refresh?async=1`, { method: 'POST' })).status, 202);
        await new Promise((r) => setTimeout(r, 20));
    });
    assert.deepStrictEqual(written, [
        'action refused (not now): POST /tick 409 tick already running',
        'action failed: POST /priority #7 400 priority is required',
        'action refused (not now): POST /refresh 503 starting',
    ]);
    assert.deepStrictEqual(a.snapshot().failures.map((f) => [f.action, f.status]), [['priority', 400]]);
});

test('trackHttpAction: 後ろで走っている同じ操作の二度押しの断りも daemon のログに 1 行残す（#3029）', async () => {
    const written = [];
    const a = createActionLog({ now: () => 0, log: (m) => written.push(m) });
    let finish;
    const route = (req, res) => new Promise((r) => { finish = () => { sendJson(res, 200, { ok: true }); r(); }; });
    await withServer(route, a, async (base) => {
        assert.strictEqual((await fetch(`${base}/delegate?issue=4&async=1`, { method: 'POST' })).status, 202);
        assert.strictEqual((await fetch(`${base}/delegate?issue=4&async=1`, { method: 'POST' })).status, 409);
        finish();
    });
    assert.deepStrictEqual(written, ['action refused (not now): POST /delegate #4 409 #4 は処理中です']);
});

const { requestBodyShape, failureRequestInfo } = require('../src/phases');

test('requestBodyShape: キーの名前と値の型だけを残し、値は残さない（#3551）', () => {
    const raw = JSON.stringify({ issue: 3465, proceed: true, answers: [{ id: 'q1', key: 'secret-value' }] });
    const s = requestBodyShape(raw);
    assert.strictEqual(s, '{issue:number, proceed:boolean, answers:[{id:string, key:string}]}');
    assert.ok(!s.includes('3465') && !s.includes('secret-value'));
    assert.strictEqual(requestBodyShape(''), '(empty)');
    assert.strictEqual(requestBodyShape('not json'), '(not json, 8 bytes)');
    assert.strictEqual(requestBodyShape('null'), 'null');
    assert.strictEqual(requestBodyShape('[]'), '[]');
    // 配列の要素の形がちがえば | で並べる（同じ形は 1 つにまとめる）
    assert.strictEqual(requestBodyShape(JSON.stringify({ a: [{ q: 'x' }, { q: 'y' }, { id: 'z' }, 1] })), '{a:[{q:string}|{id:string}|number]}');
    // 深すぎる・長すぎるものは切る
    const deep = { a: { b: { c: { d: { e: { f: 1 } } } } } };
    assert.ok(requestBodyShape(JSON.stringify(deep)).includes('…'));
    const wide = {};
    for (let i = 0; i < 100; i++) wide['k' + i] = i;
    assert.ok(requestBodyShape(JSON.stringify(wide)).length <= 300);
    // キーの名前に秘密が入っていても伏せる
    assert.ok(!requestBodyShape(JSON.stringify({ ['ghp_' + 'a'.repeat(30)]: 1 })).includes('ghp_' + 'a'.repeat(30)));
});

test('failureRequestInfo: 形・User-Agent の頭・?async=1 の有無（#3551）', () => {
    const info = failureRequestInfo({ body: '{"issue":1}', userAgent: 'curl/8.5.0', async: true });
    assert.deepStrictEqual(info, { shape: '{issue:number}', userAgent: 'curl/8.5.0', async: true });
    const long = failureRequestInfo({ body: '', userAgent: 'Mozilla/5.0 ' + 'x'.repeat(200), async: false });
    assert.ok(long.userAgent.length <= 61, long.userAgent);
    assert.strictEqual(long.async, false);
    assert.strictEqual(failureRequestInfo({ body: '{}' }).userAgent, '');
    // 写せなかった本文（上限を超えた・読む前に返った）を (empty) と取りちがえない
    assert.strictEqual(failureRequestInfo({ body: '', bodyBytes: 70000 }).shape, '(not kept, 70000 bytes)');
    assert.strictEqual(failureRequestInfo({ body: '', bodyBytes: 0 }).shape, '(empty)');
    assert.strictEqual(failureRequestInfo({ body: '{"a":1}', bodyBytes: 7 }).shape, '{a:number}');
});

test('trackHttpAction: 上限を超えて写さなかった本文は (empty) ではなくバイト数で残す（#3551）', async () => {
    const log = createActionLog({ now: () => 0 });
    const route = (req, res) => {
        req.on('data', () => {});
        req.on('end', () => sendJson(res, 413, { error: 'too large' }));
    };
    const body = JSON.stringify({ issue: 1, pad: 'x'.repeat(70 * 1024) });
    await withServer(route, log, async (base) => {
        await fetch(`${base}/answer`, { method: 'POST', body });
    });
    const f = log.snapshot().failures;
    assert.strictEqual(f.length, 1);
    assert.strictEqual(f[0].request.shape, `(not kept, ${Buffer.byteLength(body)} bytes)`);
});

test('trackHttpAction: 失敗の記録に送られた body の形（値なし）を残す（#3551）', async () => {
    const log = createActionLog({ now: () => 0 });
    const route = (req, res) => {
        let raw = '';
        req.on('data', (c) => { raw += c; });
        req.on('end', () => sendJson(res, 400, { error: 'answers[0].q (string) required' }));
    };
    const body = JSON.stringify({ issue: 3465, proceed: true, answers: [{ id: 'q1', key: 'a' }] });
    await withServer(route, log, async (base) => {
        await fetch(`${base}/answer`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'curl/8.5.0' }, body });
        const r = await fetch(`${base}/answer?async=1`, { method: 'POST', headers: { 'user-agent': 'monitor-test' }, body });
        assert.strictEqual(r.status, 202);
        await new Promise((res) => setTimeout(res, 20));
    });
    const f = log.snapshot().failures;
    assert.strictEqual(f.length, 2);
    const shape = '{issue:number, proceed:boolean, answers:[{id:string, key:string}]}';
    assert.deepStrictEqual(f[1].request, { shape, userAgent: 'curl/8.5.0', async: false });
    assert.deepStrictEqual(f[0].request, { shape, userAgent: 'monitor-test', async: true });
    assert.strictEqual(f[0].issue, 3465);
});

test('restoreFailures / failureEntry: request を読み直し、無いものは null（#3551）', () => {
    const e = failureEntry({ atMs: 0, action: 'answer', status: 400, error: 'x', request: { shape: '{a:string}', userAgent: 'ua', async: true } });
    assert.deepStrictEqual(e.request, { shape: '{a:string}', userAgent: 'ua', async: true });
    const back = restoreFailures([JSON.parse(JSON.stringify(e)), { ...JSON.parse(JSON.stringify(e)), id: 'old', request: undefined }]);
    assert.deepStrictEqual(back[0].request, e.request);
    assert.strictEqual(back[1].request, null);
});
