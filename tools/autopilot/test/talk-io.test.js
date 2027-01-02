'use strict';
// 話したことの置き場と受け口（#6130）。黙って「渡しました」としない・1 件ずつ消せる・再起動しても残る
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const io = require('../src/talk-io');
const T = require('../src/talk');
const { startHttp } = require('../src/daemon');

const PNG = Buffer.from('89504e470d0a1a0a0001', 'hex');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'talk-'));
const MIN = 60_000;

async function setup(o = {}) {
    const dir = o.dir || tmp();
    const clock = { now: 1000 };
    const started = [];
    const logs = [];
    const state = { running: new Map(), board: { items: [] }, paused: true, talkStore: io.createTalkStore({ dir, log: (m) => logs.push(m) }) };
    const cfg = { port: 0, repo: 'o/r', now: () => clock.now, settings: {}, httpToken: 'k' };
    const server = startHttp(cfg, state, (m) => logs.push(m));
    await new Promise((r) => { server.once('listening', r); });
    const call = (method, p, body, headers = {}) => new Promise((resolve, reject) => {
        const req = http.request({ port: server.address().port, host: '127.0.0.1', method, path: p, headers: { 'x-autopilot-token': 'k', ...headers } }, (res) => {
            const c = [];
            res.on('data', (x) => c.push(x));
            res.on('end', () => { const raw = Buffer.concat(c); let json = null; try { json = JSON.parse(raw); } catch { /* 画像 */ } resolve({ status: res.statusCode, headers: res.headers, raw, json }); });
        });
        req.on('error', reject);
        req.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
    });
    return { dir, clock, state, started, logs, call, close: () => server.close() };
}

test('話すと、すぐ様子とめやすが返り、置き場に残る。待ちが増えるとめやすも延びる', async () => {
    const s = await setup();
    try {
        const a = await s.call('POST', '/talks', { text: '題名が隠れる', issue: 6013 });
        assert.equal(a.status, 200);
        assert.deepEqual([a.json.talk.phase, a.json.talk.etaAt, a.json.talk.issue], ['reading', 1000 + 10 * MIN, 6013]);
        const b = await s.call('POST', '/talks', { text: '二つめ' });
        assert.equal(b.json.talk.etaAt, 1000 + 15 * MIN);
        // 別の daemon が読んでも同じ（再起動）
        const again = io.createTalkStore({ dir: s.dir });
        assert.deepEqual(again.list().map((t) => t.text).sort(), ['二つめ', '題名が隠れる'].sort());
        assert.equal(fs.statSync(path.join(s.dir, a.json.talk.id, 'talk.json')).mode & 0o077, 0, 'ほかの利用者に読ませない');
    } finally { s.close(); }
});

test('画像だけでも渡せる。同じ所に置き、読み返せる。画像でないもの・大きすぎるものは、何も残さずに断る', async () => {
    const s = await setup();
    try {
        const a = await s.call('POST', '/talks', { images: [{ data: PNG.toString('base64') }] });
        assert.equal(a.status, 200);
        const img = await s.call('GET', `/talks/image?id=${a.json.talk.id}&n=1`);
        assert.deepEqual([img.status, img.headers['content-type'], img.headers['x-content-type-options'], img.raw.equals(PNG)], [200, 'image/png', 'nosniff', true]);
        assert.equal((await s.call('GET', `/talks/image?id=${a.json.talk.id}&n=2`)).status, 404);
        assert.equal((await s.call('GET', '/talks/image?id=../../etc&n=1')).status, 404);
        for (const data of [Buffer.from('<svg>').toString('base64'), '', 5]) {
            assert.equal((await s.call('POST', '/talks', { text: 'x', images: [{ data }] })).status, 400);
        }
        const big = Buffer.concat([PNG, Buffer.alloc(io.IMAGE_BYTES_MAX)]).toString('base64');
        assert.match((await s.call('POST', '/talks', { text: 'x', images: [{ data: big }] })).json.message, /大きすぎ/);
        assert.equal((await s.call('GET', '/talks')).json.talks.length, 1);
        assert.equal(fs.readdirSync(s.dir).length, 1);
    } finally { s.close(); }
});

test('空・壊れた JSON は 400。置き場に書けなければ 500 で、一覧にも残さない', async () => {
    const s = await setup();
    try {
        assert.equal((await s.call('POST', '/talks', { text: ' ' })).status, 400);
        assert.equal((await s.call('POST', '/talks', '{')).status, 400);
        fs.rmSync(s.dir, { recursive: true });
        fs.writeFileSync(s.dir, '');
        const r = await s.call('POST', '/talks', { text: 'ひみつの言葉' });
        assert.equal(r.status, 500);
        assert.match(r.json.message, /渡せませんでした/);
        assert.deepEqual((await s.call('GET', '/talks')).json.talks, []);
        assert.ok(!s.logs.join('\n').includes('ひみつの言葉'), '話した言葉をログに出さない');
    } finally { s.close(); }
});

test('壊れたファイルは、消さず・上書きせずに知らせる。ほかのものは読める', async () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, 't-broken'));
    fs.writeFileSync(path.join(dir, 't-broken', 'talk.json'), '{"id":');
    const s = await setup({ dir });
    try {
        await s.call('POST', '/talks', { text: 'x' });
        const r = (await s.call('GET', '/talks')).json;
        assert.deepEqual([r.talks.length, r.broken], [1, ['t-broken']]);
        assert.equal(fs.readFileSync(path.join(dir, 't-broken', 'talk.json'), 'utf8'), '{"id":');
        assert.equal((await s.call('POST', '/talks/remove', { id: 't-broken' })).status, 200);
        assert.deepEqual((await s.call('GET', '/talks')).json.broken, []);
    } finally { s.close(); }
});

test('1 つずつ消せる。画像も消え、ほかは残る。無いもの・おかしな id は 404 で、置き場の外に触らない', async () => {
    const s = await setup();
    try {
        const a = (await s.call('POST', '/talks', { text: 'a', images: [{ data: PNG.toString('base64') }] })).json.talk.id;
        await s.call('POST', '/talks', { text: 'b' });
        assert.equal((await s.call('POST', '/talks/remove', { id: a })).status, 200);
        assert.equal(fs.existsSync(path.join(s.dir, a)), false);
        assert.deepEqual((await s.call('GET', '/talks')).json.talks.map((t) => t.text), ['b']);
        for (const id of [a, '..', '.', '', '../x', null]) assert.equal((await s.call('POST', '/talks/remove', { id })).status, 404, String(id));
        assert.ok(fs.existsSync(s.dir));
    } finally { s.close(); }
});

test('めやすを過ぎるまでは頼みなおせない。過ぎたら late になり、頼みなおすと読んでいる様子に戻る', async () => {
    const s = await setup();
    try {
        const { id } = (await s.call('POST', '/talks', { text: 'a' })).json.talk;
        const early = await s.call('POST', '/talks/again', { id });
        assert.deepEqual([early.status, early.json.notNow], [409, true]);
        s.clock.now += 10 * MIN + 1;
        assert.equal((await s.call('GET', '/talks')).json.talks[0].phase, 'late');
        const r = await s.call('POST', '/talks/again', { id });
        assert.deepEqual([r.status, r.json.talk.phase, r.json.talk.try], [200, 'reading', 2]);
        assert.equal((await s.call('POST', '/talks/stop', { id })).json.talk.phase, 'stopped');
        assert.equal((await s.call('POST', '/talks/again', { id })).status, 409);
        assert.equal((await s.call('GET', '/talks')).json.talks.length, 1, 'やめたものも残る');
    } finally { s.close(); }
});

test('合言葉の無い POST は断る。GET だけでは何も変わらない', async () => {
    const s = await setup();
    try {
        assert.equal((await s.call('POST', '/talks', { text: 'a' }, { 'x-autopilot-token': 'no' })).status, 403);
        assert.equal((await s.call('GET', '/talks/remove')).status, 405);
    } finally { s.close(); }
});

/** AI の返事が届いたことにする */
const reply = (s, id, r) => s.state.talkStore.put(T.takeReply(s.state.talkStore.get(id), { no: 1, now: s.clock.now, reply: T.checkReply(r).reply }));
const EPIC = { kind: 'epic', title: '題', fields: { who: '先生', when: null, what: '見る', joy: null } };

test('替える・まだ分からない・欄の書きかけが残り、起動し直しても同じ（H2・D43・D51）', async () => {
    const s = await setup();
    try {
        const { id } = (await s.call('POST', '/talks', { text: 'x' })).json.talk;
        reply(s, id, EPIC);
        const d = await s.call('POST', '/talks/draft', { id, fields: { when: '朝', joy: '' } });
        assert.equal(d.status, 200);
        const u = await s.call('POST', '/talks/unknown', { id, rev: d.json.talk.rev, field: 'joy' });
        assert.deepEqual(u.json.talk.unknown, ['joy']);
        const p = await s.call('POST', '/talks/pick', { id, rev: u.json.talk.rev, to: 'small' });
        assert.deepEqual([p.status, p.json.talk.picked.kind, p.json.talk.moves.length], [200, 'small', 1]);
        const again = io.createTalkStore({ dir: s.dir }).get(id);
        assert.deepEqual([again.fields, again.unknown, again.picked.kind], [{ when: '朝', joy: '' }, [], 'small']);
    } finally { s.close(); }
});

test('D64: 2 つの画面で違うものを押すと、先に押したほうだけが効き、あとには変わったと返す', async () => {
    const press = { pick: { to: 'small' }, stop: {}, close: {}, unknown: { field: 'joy' }, remove: {} };
    for (const first of Object.keys(press)) {
        for (const second of Object.keys(press)) {
            const s = await setup();
            try {
                const { id } = (await s.call('POST', '/talks', { text: 'x' })).json.talk;
                reply(s, id, EPIC);
                const { rev } = s.state.talkStore.get(id);
                assert.equal((await s.call('POST', `/talks/${first}`, { id, rev, ...press[first] })).status, 200, first);
                const before = JSON.stringify(s.state.talkStore.get(id));
                const b = await s.call('POST', `/talks/${second}`, { id, rev, ...press[second] });
                assert.equal(b.status, first === 'remove' ? 404 : 409, `${first} → ${second}`);
                if (b.status === 409) { assert.match(b.json.message, /変わりました/); assert.equal(b.json.notNow, true); assert.equal(b.json.talk.id, id); }
                assert.equal(JSON.stringify(s.state.talkStore.get(id)), before);
            } finally { s.close(); }
        }
    }
});

test('替えられない先・無い欄は 400 で理由が出る。終えたものの欄は書きかえられない', async () => {
    const s = await setup();
    try {
        const { id } = (await s.call('POST', '/talks', { text: 'x' })).json.talk;
        reply(s, id, { ...EPIC, cannot: '本番のデータは見られない' });
        const { rev } = s.state.talkStore.get(id);
        const r = await s.call('POST', '/talks/pick', { id, rev, to: 'small' });
        assert.equal(r.status, 400);
        assert.match(r.json.message, /本番のデータは見られない/);
        assert.equal((await s.call('POST', '/talks/pick', { id, rev, to: 'answer' })).status, 400);
        assert.equal((await s.call('POST', '/talks/draft', { id, fields: { nope: 'x' } })).status, 400);
        assert.equal((await s.call('POST', '/talks/unknown', { id, rev, field: 'who' })).status, 400);
        await s.call('POST', '/talks/stop', { id, rev });
        assert.equal((await s.call('POST', '/talks/draft', { id, fields: { who: 'x' } })).status, 409);
    } finally { s.close(); }
});

test('D10: 言い直すと前のものは閉じ、探せば出る。画面が 5 秒ごとに読む一覧には、終えたものを入れない', async () => {
    const s = await setup();
    try {
        const a = (await s.call('POST', '/talks', { text: 'a' })).json.talk;
        await s.call('POST', '/talks', { text: 'b' });
        assert.equal((await s.call('POST', '/talks/close', { id: a.id, rev: a.rev })).json.talk.state, 'closed');
        assert.deepEqual((await s.call('GET', '/talks?live=1')).json.talks.map((t) => t.text), ['b']);
        assert.deepEqual((await s.call('GET', '/talks')).json.talks.map((t) => t.text), ['a', 'b']);
    } finally { s.close(); }
});

test('作業机の「いまはやらない」に、話したことも外せる。もう一度頼んでまた過ぎたら、出し直す', async () => {
    const s = await setup();
    s.state.aside = {};
    process.env.AUTOPILOT_STATE_DIR = tmp();
    try {
        const { id } = (await s.call('POST', '/talks', { text: 'x' })).json.talk;
        s.clock.now += 11 * MIN;
        const needs = (await s.call('GET', '/board')).json.deskNeeds[id];
        assert.equal(needs.length, 1);
        assert.equal((await s.call('POST', '/aside', { key: id, aside: true, needs })).status, 200);
        assert.deepEqual((await s.call('GET', '/board')).json.aside, [id]);
        await s.call('POST', '/talks/again', { id });
        s.clock.now += 11 * MIN;
        assert.deepEqual((await s.call('GET', '/board')).json.aside, []);
        assert.equal((await s.call('POST', '/aside', { key: 't-../x', aside: false })).status, 400);
    } finally { delete process.env.AUTOPILOT_STATE_DIR; s.close(); }
});

test('印を片づける・画像を選ぶ・作る、の受け口。選ぶまでは何も出ず、いまの様子が返る（#6134）', async () => {
    const s = await setup();
    try {
        const { id } = (await s.call('POST', '/talks', { text: '〇〇中学校で見た', images: [{ data: PNG.toString('base64') }] })).json.talk;
        reply(s, id, { ...EPIC, secret: [{ words: '〇〇中学校', why: '学校の名前', instead: 'ある学校' }] });
        const t = (await s.call('GET', '/talks')).json.talks[0];
        assert.deepEqual([t.making, t.imageBase, t.marks[0].instead], [false, `https://raw.githubusercontent.com/o/r/pr-assets/${id}/`, 'ある学校']);
        const a = await s.call('POST', '/talks/mark', { id, rev: t.rev, words: '〇〇中学校', to: 'ある学校' });
        assert.deepEqual([a.status, a.json.talk.marks[0].state], [200, 'reworded']);
        assert.equal((await s.call('POST', '/talks/mark', { id, rev: t.rev, words: '〇〇中学校' })).status, 409, '先に押したほうだけが効く');
        assert.equal((await s.call('POST', '/talks/mark', { id, words: '〇〇中学校', to: '〇〇中学校区' })).status, 400);
        assert.deepEqual((await s.call('POST', '/talks/images', { id, n: 1, on: true })).json.talk.publish, [1]);
        assert.equal((await s.call('POST', '/talks/images', { id, n: 2, on: true })).status, 400);
        const r = await s.call('POST', '/talks/make', { id, rev: 0, title: '', text: '' });
        assert.deepEqual([r.status, r.json.notNow, r.json.talk.id], [409, true, id]);
    } finally { s.close(); }
});

test('GET /talks/one は 1 件だけを返す。終えたものも返し、無ければ 404（#6298）', async () => {
    const s = await setup();
    try {
        const { id } = (await s.call('POST', '/talks', { text: 'あ' })).json.talk;
        await s.call('POST', '/talks', { text: 'ほかの話' });
        await s.call('POST', '/talks/stop', { id });
        const r = await s.call('GET', `/talks/one?id=${id}`);
        assert.deepEqual([r.status, Object.keys(r.json), r.json.talk.id, r.json.talk.state], [200, ['talk'], id, 'stopped']);
        assert.ok(!r.raw.toString().includes('ほかの話'));
        assert.equal((await s.call('GET', '/talks/one?id=t-none')).status, 404);
    } finally { s.close(); }
});

test('同じ番号（key）の 2 回めは、新しく作らず、前の話を返す。答えも 1 回だけ（#6298）', async () => {
    const s = await setup();
    try {
        const a = await s.call('POST', '/talks', { text: 'あ', key: 'k-1' });
        const b = await s.call('POST', '/talks', { text: 'あ', key: 'k-1' });
        assert.deepEqual([b.status, b.json.talk.id, s.state.talkStore.list().length], [200, a.json.talk.id, 1]);
        assert.equal((await s.call('POST', '/talks', { text: 'あ', key: { x: 1 } })).status, 400);
        const t = s.state.talkStore.get(a.json.talk.id);
        s.state.talkStore.put({ ...t, state: 'read', reply: { kind: 'which', ask: 'どれ', similar: [], outside: [] } });
        const body = { id: t.id, rev: t.rev, text: '答え', key: 'k-2' };
        assert.equal((await s.call('POST', '/talks/answer', body)).status, 200);
        const again = await s.call('POST', '/talks/answer', body);
        assert.deepEqual([again.status, again.json.talk.answers.length], [200, 1], '返事だけが届かなかったときの送り直し');
        await s.call('POST', '/talks/stop', { id: t.id });
        assert.equal((await s.call('POST', '/talks/answer', body)).status, 200, '終えたあとでも、届いていたと分かる');
    } finally { s.close(); }
});

test('書きかけに、書いてからの時間（ages）が付いていれば、あとから書いた新しい欄を古いもので消さない（#6298）', async () => {
    const s = await setup();
    try {
        const { id } = (await s.call('POST', '/talks', { text: 'あ' })).json.talk;
        await s.call('POST', '/talks/draft', { id, fields: { who: 'Mac' } });
        s.clock.now += 1000;
        const r = await s.call('POST', '/talks/draft', { id, fields: { who: '古い', what: '新' }, ages: { who: 5000, what: 5000 } });
        assert.deepEqual([r.json.talk.fields.who, r.json.talk.fields.what], ['Mac', '新']);
        assert.equal((await s.call('POST', '/talks/draft', { id, fields: { who: 'x' }, ages: 'bad' })).status, 400);
        assert.equal((await s.call('POST', '/talks/draft', { id, fields: { who: 'あと' }, ages: { who: 10 } })).json.talk.fields.who, 'あと');
    } finally { s.close(); }
});
