'use strict';
/** iPhone からモニターへ通す口（#6125・J4・J6・f1・f2）。一覧に書いたものだけを通し、合言葉・記録を iPhone に渡さない。 */
const test = require('node:test');
const assert = require('node:assert/strict'); // 緩い deepEqual は、物と null を同じとみなすことがある
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { DOORS, planDoor, shapeReply } = require('../phone-gate/allow');
const { checkHttpRequest } = require('../src/http-guard');
const { MIN, setup } = require('./helpers/phone-gate');

const SRC = path.join(__dirname, '..', 'src');
const TOKEN = 'monitor-token-for-test';

/** モニターのソースに書いてある口を全部拾う。あとから足した口も、ここに自動で入る */
function daemonPaths() {
    const found = new Set();
    for (const name of fs.readdirSync(SRC).filter((n) => n.endsWith('.js'))) {
        const text = fs.readFileSync(path.join(SRC, name), 'utf8');
        for (const line of text.split('\n')) {
            if (!/\bpathname\b|\bp ===|const paths = |'\/release-check\/undo'/.test(line)) continue;
            for (const m of line.matchAll(/'(\/[a-z][a-z/.-]*)'/g)) found.add(m[1]);
        }
    }
    return [...found].sort();
}

/** 本物と同じ守り（http-guard.js）を付けた、にせのモニター */
async function fakeMonitor(t, board = {}) {
    const m = { calls: [], token: TOKEN, board: { updatedAt: 1, items: [], monitorQuestions: [], ...board }, reply: null };
    const server = http.createServer((req, res) => {
        const ok = checkHttpRequest({ method: req.method, headers: req.headers, port: server.address().port, token: m.token });
        const parts = [];
        req.on('data', (d) => parts.push(d)).on('end', () => {
            const text = Buffer.concat(parts).toString();
            const send = (status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(body); };
            if (!ok.ok) return send(403, '{"error":"forbidden"}');
            if (req.url === '/') return send(200, `<meta name="autopilot-token" content="${m.token}">`, 'text/html');
            m.calls.push({ to: `${req.method} ${req.url}`, body: text ? JSON.parse(text) : null, headers: req.headers });
            if (req.url === '/away') return send(200, '{"ok":true}');
            if (m.reply && req.url !== '/board') return send(...m.reply);
            return send(200, JSON.stringify(req.url === '/board' ? m.board : { ok: true }));
        });
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    t.after(() => { server.closeAllConnections(); server.close(); });
    m.port = server.address().port;
    m.sent = () => m.calls.map((c) => c.to);
    return m;
}
async function opened(t, board) {
    const monitor = await fakeMonitor(t, board);
    const env = await setup(t, { monitorPort: monitor.port });
    const phone = await env.phone();
    await env.learn(phone);
    monitor.calls.length = 0;
    return { env, monitor, phone };
}

test('通すのは 25 の口だけ。増やすときは、docs/autopilot/phone-gate.md の表も直す', () => {
    const names = ['GET /board', 'GET /design/page', 'GET /release-check/page', 'GET /release-check/shot', 'GET /talks/one', 'POST /answer', 'POST /design/answer', 'POST /design/draft', 'POST /release-check/draft', 'POST /release-check/review', 'POST /talks',
        ...['add', 'again', 'answer', 'choose', 'close', 'draft', 'first', 'make', 'mark', 'pick', 'propose', 'split', 'stop', 'unknown'].map((x) => `POST /talks/${x}`)];
    assert.equal(names.length, 25);
    assert.deepEqual(Object.keys(DOORS).sort(), names);
    const doc = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'autopilot', 'phone-gate.md'), 'utf8');
    for (const n of names) assert.ok(doc.includes(`| \`${n}\` |`), n);
});

test('一覧に無い口は、じかに送っても断る。モニターには届かない（J6・f1）', async (t) => {
    const { env, monitor, phone } = await opened(t);
    const paths = daemonPaths();
    for (const p of ['/stop', '/inject', '/shutdown', '/pause', '/priority', '/log', '/daemon-log', '/blocked/answer', '/delegate', '/release-check/close',
        '/release-check/merge-check', '/release-check/ai-redo', '/release-check/undo', '/learnings/pr', '/aside', '/away', '/questions', '/status.json']) assert.ok(paths.includes(p), `口を拾えている: ${p}`);
    let refused = 0;
    for (const p of [...paths, '/', '/board?async=1', '//board', '/board/', '/BOARD', '/answer/../stop']) {
        for (const method of ['GET', 'POST', 'PUT', 'HEAD', 'get']) {
            const door = `${method} ${p}`;
            if (Object.hasOwn(DOORS, door)) continue;
            const r = await phone.monitor(door, { use: 'auto' });
            assert.deepEqual([r.status, r.json.state], [403, 'not-allowed'], door);
            refused++;
        }
    }
    assert.ok(refused > 150);
    for (const door of ['constructor', '__proto__', 'toString', '', null, 1, ['GET /board'], {}]) assert.equal((await phone.monitor(door, { use: 'auto' })).status, 403);
    // モニターと同じ行き先を、iPhone の口にじかに送る
    for (const p of paths) {
        assert.equal((await env.phoneSend('GET', p)).status, 404, p);
        assert.notEqual((await phone.call(p, {})).status, 200, p);
    }
    assert.deepEqual(monitor.calls, []);
});

test('一覧の口でも、書いてない項目は断る（あとから足された強い項目を、黙って通さない）', () => {
    assert.equal(planDoor({ door: 'GET /board' }).ok, true);
    assert.equal(planDoor({ door: 'GET /board', query: { async: '1' } }).ok, false);
    assert.equal(planDoor({ door: 'GET /board', data: {} }).ok, false);
    assert.equal(planDoor({ door: 'GET /release-check/page', query: { issue: '12', theme: 'dark' } }).path, '/release-check/page?issue=12&theme=dark');
    for (const query of [{ issue: 12 }, { issue: ['12'] }, { issue: '1'.repeat(300) }, [], 'issue=12']) assert.equal(planDoor({ door: 'GET /release-check/page', query }).ok, false);
    assert.equal(planDoor({ door: 'GET /release-check/shot', query: { issue: '1', file: 'a&b=/../c' } }).path, '/release-check/shot?issue=1&file=a%26b%3D%2F..%2Fc');
    assert.equal(planDoor({ door: 'POST /answer', data: { issue: 5, answers: [], proceed: true } }).ok, true);
    for (const data of [{ issue: 5, force: true }, null, [], 'x']) assert.equal(planDoor({ door: 'POST /answer', data }).ok, false);
    assert.equal(planDoor({ door: 'POST /release-check/review', data: { issue: 5, round: 1, seen: {} } }).ok, true);
    assert.equal(planDoor({ door: 'POST /release-check/review', data: { issue: 5, round: 1, results: [], source: 'ai' } }).ok, false, 'AI の名で答えを書けない');
});

test('ホストの作業の頼みには、iPhone から答えられない（J6）', async (t) => {
    const q = (issue, assist) => ({ issue, status: 'open', assist, questions: [] });
    const { monitor, phone } = await opened(t, { monitorQuestions: [q(7, { kind: 'host' }), q(8, { kind: 'session' }), q(9, null)] });
    for (const data of [{ issue: 7, answers: [], proceed: true }, { issue: '7', answers: [], proceed: false }]) {
        const r = await phone.monitor('POST /answer', { use: 'act', data });
        assert.deepEqual([r.status, r.json.state], [403, 'host-only']);
    }
    assert.ok(!monitor.sent().includes('POST /answer'));
    for (const issue of [8, 9]) assert.equal((await phone.monitor('POST /answer', { use: 'act', data: { issue, answers: [], proceed: true } })).status, 200);
    assert.equal(monitor.sent().filter((c) => c === 'POST /answer').length, 2);
    monitor.board = { error: 'x' }; // 質問の一覧が無い返事。頼みでないとは言えない
    assert.equal((await phone.monitor('POST /answer', { use: 'act', data: { issue: 7, answers: [], proceed: true } })).status, 502);
    monitor.board = null; // 頼みかどうかを確かめられない
    assert.equal((await phone.monitor('POST /answer', { use: 'act', data: { issue: 9, answers: [], proceed: true } })).status, 502);
    assert.equal(monitor.sent().filter((c) => c === 'POST /answer').length, 2);
});

test('モニターあてに書き直す: 名前・合言葉は中継が付け、iPhone には渡さない（f1）', async (t) => {
    const { env, monitor, phone } = await opened(t);
    const ok = await phone.monitor('GET /board', { use: 'auto' });
    assert.deepEqual([ok.status, ok.json.state, ok.json.status], [200, 'ok', 200]);
    const h = monitor.calls[0].headers;
    assert.deepEqual([h.host, h['x-phone-sign'], h['user-agent']], [`localhost:${monitor.port}`, undefined, undefined]);
    monitor.token = 'token-after-restart';
    assert.equal((await phone.monitor('POST /release-check/draft', { use: 'act', data: { issue: 1, round: 1 } })).status, 200, 'モニターが起動し直しても、合言葉を読み直して 1 回だけ送る');
    assert.equal(monitor.sent().filter((c) => c === 'POST /release-check/draft').length, 1);
    monitor.reply = [200, JSON.stringify({ ok: true, message: `x ${monitor.token}` })];
    const leak = await phone.monitor('POST /release-check/draft', { use: 'auto', data: { issue: 1, round: 1 } });
    assert.deepEqual([leak.status, leak.json.state], [502, 'monitor-off']);
    assert.ok(!leak.text.includes(monitor.token));
    assert.ok(!env.logs.join('\n').includes(monitor.token));
});

test('本物の daemon の守り（http-guard.js）を、ゆるめずに通る', async (t) => {
    const { startHttp } = require('../src/daemon');
    const state = { running: new Map(), booting: false, board: { updatedAt: 1, items: [{ issue: 1, title: 'T', status: 'Review' }] } };
    const server = startHttp({ port: 0, host: '127.0.0.1', now: Date.now, concurrency: 1, httpToken: 'z'.repeat(64) }, state, () => {});
    t.after(() => { server.closeAllConnections(); server.close(); });
    if (!server.listening) await new Promise((ok) => server.once('listening', ok));
    const env = await setup(t, { monitorPort: server.address().port });
    const phone = await env.phone();
    await env.learn(phone);
    const r = await phone.monitor('GET /board', { use: 'open' });
    assert.deepEqual([r.json.state, r.json.data.items.map((x) => x.title)], ['ok', ['T']]);
    for (const k of ['actions', 'history', 'version', 'claudeUsage', 'reauthHint', 'epicGroups', 'rateLimits']) assert.ok(!(k in r.json.data), k);
    const post = await phone.monitor('POST /release-check/draft', { use: 'act', data: {} });
    assert.equal(post.json.status, 400, '合言葉は通り、中身の確かめまで届く');
    assert.ok(!post.text.includes('zzzz'));
});

test('返す中身: 記録・手元の場所・Mac の情報を除く', () => {
    const board = {
        updatedAt: 5, boardError: 'HTTP 502 /root/x', reauthHint: 'run x', version: { commit: 'a' }, history: [1], actions: { failures: [{ log: 'x' }] }, newLater: 'x',
        running: [{ issue: 1, phase: 'implement', since: 2, weight: 'heavy', session: 's' }], items: [{ issue: 1, title: 'T', itemId: 'I', newLater: 'x' }],
        away: { mac: true, phone: true, turns: [{ key: '1', issue: 1, at: 3 }] },
        monitorQuestions: [{ issue: 1, round: 2, questions: [{ id: 'q1' }], assist: { kind: 'host', what: 'W', instructions: 'tmp/x.md', sha256: 'f' }, newLater: 'x' }],
    };
    const r = shapeReply('GET /board', { status: 200, type: 'application/json', body: Buffer.from(JSON.stringify(board)) });
    assert.deepEqual(r, {
        status: 200, data: {
            updatedAt: 5, boardError: true, running: [{ issue: 1, phase: 'implement', since: 2 }], items: [{ issue: 1, title: 'T' }], away: { turns: [{ key: '1', issue: 1, at: 3 }] },
            monitorQuestions: [{ issue: 1, round: 2, questions: [{ id: 'q1' }], assist: { kind: 'host', what: 'W' } }],
        },
    });
    const post = (status, body) => shapeReply('POST /answer', { status, type: 'application/json', body: Buffer.from(JSON.stringify(body)) });
    assert.deepEqual(post(409, { error: 'already answered', message: '文', notNow: true, stack: 'x' }), { status: 409, data: { error: 'already answered', message: '文', notNow: true } });
    assert.deepEqual(post(500, { error: 'ENOENT /app/tmp' }), { status: 500, data: {} }, '失敗の文には、手元の場所が入ることがある');
});

test('EPIC の PR（topicPr）は、番号・様子・版・コンフリクトの有無だけを渡す（#6234）', () => {
    const topicPr = { number: 90, state: 'OPEN', head: 'abcdef1234', mergeable: 'MERGEABLE', isDraft: false, branch: 'topic/x', base: 'develop', newLater: 'x' };
    const board = { items: [{ issue: 1, prs: [], topicPr }, { issue: 2, topicPr: null }, { issue: 3 }, { issue: 4, topicPr: { number: 91, state: null } }] };
    const r = shapeReply('GET /board', { status: 200, type: 'application/json', body: Buffer.from(JSON.stringify(board)) });
    assert.deepEqual(r.data.items, [
        { issue: 1, prs: [], topicPr: { number: 90, state: 'OPEN', head: 'abcdef1234', mergeable: 'MERGEABLE' } }, { issue: 2, topicPr: null }, { issue: 3 }, { issue: 4, topicPr: { number: 91, state: null } },
    ]);
});

test('ページと絵は、文字の中に入れて渡す。中継の名前のページとしては出さない', async (t) => {
    const { monitor, phone } = await opened(t);
    monitor.reply = [200, '<script>x</script>', 'text/html; charset=utf-8'];
    const page = await phone.monitor('GET /release-check/page', { use: 'open', query: { issue: '1' } });
    assert.match(page.headers['content-type'], /^application\/json/);
    assert.deepEqual(page.json.data, { html: '<script>x</script>' });
    monitor.reply = [200, 'PNG', 'image/png'];
    assert.deepEqual((await phone.monitor('GET /release-check/shot', { query: { issue: '1' } })).json.data, { type: 'image/png', base64: Buffer.from('PNG').toString('base64') });
    monitor.reply = [200, '<svg/>', 'image/svg+xml'];
    assert.equal((await phone.monitor('GET /release-check/shot', { query: { issue: '1' } })).status, 502, '決めた形の絵だけ');
});

test('覚えていない iPhone・忘れさせた iPhone・待っている iPhone には、何も出さず、モニターにも聞かない（J4）', async (t) => {
    const { env, monitor, phone } = await opened(t);
    const other = await env.phone();
    assert.deepEqual([(await other.monitor('GET /board')).status, (await other.monitor('GET /stop')).json], [401, { state: 'unknown' }]);
    await other.pair(await env.newCode());
    assert.equal((await other.monitor('GET /board')).status, 401);
    await env.admin('/api/device/forget', { id: (await env.state()).devices[0].id });
    assert.deepEqual((await phone.monitor('GET /board')).json, { state: 'unknown', wipe: true });
    assert.deepEqual(monitor.calls, []);
});

test('さわった: iPhone で使う・「スマホの入口」をさわると、モニターに伝わる。自動の読み直しは数えない（D11・D32）', async (t) => {
    const { env, monitor, phone } = await opened(t);
    const touched = () => monitor.calls.filter((c) => c.to === 'POST /away').map((c) => c.body);
    const step = async (run) => { env.now += MIN; monitor.calls.length = 0; await run(); await new Promise((ok) => setTimeout(ok, 50)); return touched(); };
    const usedAt = async () => (await env.state()).devices[0].usedAt;
    const before = await usedAt();
    assert.deepEqual(await step(() => phone.monitor('GET /board', { use: 'auto' })), []);
    assert.deepEqual(await step(() => phone.open('auto')), []);
    assert.deepEqual(await step(() => env.state()), []);
    assert.equal(await usedAt(), before);
    assert.deepEqual(await step(() => phone.monitor('GET /board', { use: 'act' })), [{ touch: true }]);
    assert.equal(await usedAt(), env.now);
    assert.deepEqual(await step(() => phone.open('open')), [{ touch: true }]);
    assert.deepEqual(await step(() => env.admin('/api/touch')), [{ touch: true }]);
    assert.deepEqual(await step(async () => { await env.admin('/api/touch'); await phone.open('open'); }), [{ touch: true }], '続けては送らない');
});

test('モニターが動いていない: わけを返し、まちがいにも数えず、入口は開いたまま', async (t) => {
    const env = await setup(t);
    const phone = await env.phone();
    await env.learn(phone);
    for (let i = 0; i < 6; i++) {
        const r = await phone.monitor('GET /board', { use: 'act' });
        assert.deepEqual([r.status, r.json], [502, { state: 'monitor-off' }]);
    }
    assert.equal((await env.state()).open, true);
});

test('大きさ: 確認の書きかけは通し、覚える・開くの口は、これまでどおり小さいものだけ', async (t) => {
    const { env, phone } = await opened(t);
    assert.equal((await phone.monitor('POST /release-check/draft', { use: 'act', data: { issue: 1, round: 1, comment: 'あ'.repeat(20000) } })).status, 200);
    assert.equal((await env.phoneSend('POST', '/api/monitor', 'x'.repeat(600 * 1024))).status, 413);
    assert.equal((await env.phoneSend('POST', '/api/open', 'x'.repeat(5000))).status, 413);
});

test('番を作業机と同じに数える材料は、要る項目だけを渡す（#6127）', async (t) => {
    const desk = { learn: { count: 2, action: { action: 'create', label: 'L' }, entries: ['x'], pr: { url: 'x' } }, blocked: [{ issue: 3, screen: 'secret', session: 's' }],
        tasks: { issues: [{ issue: 4, state: 'asked', waitingOn: [], errors: ['/home/x'], where: 'x' }], rechecks: ['x'] } };
    const { phone } = await opened(t, { desk });
    const r = await phone.monitor('GET /board', { use: 'auto' });
    assert.deepEqual(r.json.data.desk, { learn: { count: 2, action: { action: 'create', label: 'L' } }, blocked: [{ issue: 3 }], tasks: { issues: [{ issue: 4, state: 'asked', waitingOn: [] }] } });
});
