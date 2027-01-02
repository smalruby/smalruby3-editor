'use strict';
// 作業の所で聞く口・読むだけの worker・次の AI への受け渡し（#6273）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/talk-io');
const workIo = require('../src/talk-work-io');
const job = require('../src/talk-sort-job');
const T = require('../src/talk');
const { DEFAULT_SETTINGS } = require('../src/settings');
const { createTalkTools } = require('../src/talk-tools');
const { phasePromptCommand } = require('../src/phases');

const MIN = 60_000;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'talkwork-'));
const ANSWER = { kind: 'answer', text: '24 ページです。', saw: ['#10 の本文'] };

function setup(o = {}) {
    const root = tmp();
    const clock = { now: 1000 };
    const logs = [];
    const cfg = { repo: 'o/r', repoRoot: root, now: () => clock.now, settings: DEFAULT_SETTINGS, promptDir: '/p' };
    const state = { talkStore: io.createTalkStore({ dir: path.join(root, 'state') }), running: new Map(), paused: false,
        board: { items: [{ issue: 10, title: 'EPIC', kind: 'EPIC', status: 'In Progress' }, { issue: 11, title: '子', kind: 'Issue', parent: { number: 10 } }, { issue: 30, title: '定期', kind: 'Task' }] } };
    const runs = [];
    let changed = 0;
    const ctx = { cfg, state, log: (m) => logs.push(m), onChange: () => { changed++; } };
    const deps = { readToken: async () => 'r', getIssueMeta: o.meta || (async () => { throw new Error('no read'); }) };
    const ask = (body) => workIo.askWork(ctx, body, deps);
    const jobDeps = { readToken: async () => 'r', gh: async () => '[]', hideOutsideTitles: async (x) => x, runPhase: async (p) => {
        runs.push({ ...p, material: JSON.parse(fs.readFileSync(p.env.AUTOPILOT_TALK_FILE, 'utf8')) });
        if (o.note) fs.writeFileSync(p.env.AUTOPILOT_TALK_NOTE_FILE, JSON.stringify([o.note]));
        if (o.during) await o.during(state, clock);
        if (o.fail) return { ok: false, reason: '時間切れ' };
        fs.writeFileSync(p.env.AUTOPILOT_TALK_REPLY_FILE, JSON.stringify(ANSWER));
        return { ok: true };
    } };
    const go = () => Promise.all(job.startTalkReads(cfg, state, ctx.log, jobDeps));
    const get = (url) => { let out; io.handleTalkHttp({ method: 'GET' }, { writeHead() {}, end: (x) => { out = JSON.parse(x); } }, new URL(url, 'http://x'), ctx); return out; };
    return { root, clock, cfg, state, ctx, logs, runs, ask, go, get, changed: () => changed };
}

test('子の所で聞くと、親の EPIC に付く。すぐめやすが返り、読み始める（H5・H6）', async () => {
    const s = setup();
    const r = await s.ask({ issue: 11, text: 'この数字の出どころを教えて' });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.talk.purpose, r.body.talk.issue, r.body.talk.about, r.body.talk.phase, r.body.talk.etaAt, s.changed()], ['work', 10, 11, 'reading', 1000 + 10 * MIN, 1]);
});

test('定期タスク・GitHub で確かめられないものは断り、何も残さない（D14）', async () => {
    const s = setup();
    assert.equal((await s.ask({ issue: 30, text: 'x' })).status, 400);
    assert.equal((await s.ask({ issue: 99, text: 'x' })).status, 502);
    assert.equal((await s.ask({ text: 'x' })).status, 400);
    assert.equal((await s.ask({ issue: 10, text: ' ' })).status, 400);
    assert.equal(s.state.talkStore.list().length, 0);
    const done = setup({ meta: async () => ({ body: '', labels: ['🧭 tracking'], state: 'CLOSED', parent: null }) });
    assert.equal((await done.ask({ issue: 99, text: 'x' })).body.talk.issue, 99, '板から外れた、済んだ EPIC');
});

test('板から外れた子で聞いても、答えは聞いた番号の所から見える。同じ番号で開き直しても、親の話になる（H5）', async () => {
    const s = setup({ meta: async () => ({ body: '', labels: ['🤖 autopilot'], state: 'CLOSED', parent: 10 }) });
    const { body } = await s.ask({ issue: 99, text: 'x' });
    assert.deepEqual([body.talk.issue, body.talk.about], [10, 99]);
    const at = s.get('/talks?issue=99');
    assert.deepEqual([at.place.issue, at.place.about, at.place.title, at.talks.map((t) => t.id)], [10, 99, 'EPIC', [body.talk.id]]);
});

test('PR の番号では聞けない（autopilot のラベルは PR にも付く）', async () => {
    const s = setup({ meta: async () => ({ body: '', labels: ['🤖 autopilot'], state: 'OPEN', parent: null, pullRequest: true }) });
    const r = await s.ask({ issue: 99, text: 'x' });
    assert.equal(r.status, 400);
    assert.match(r.body.message, /PR/);
    assert.equal(s.state.talkStore.list().length, 0);
    const gh = async () => JSON.stringify({ number: 99, labels: [], pull_request: { url: 'x' } });
    assert.equal((await require('../src/project').getIssueMeta('o/r', 99, 't', { gh })).pullRequest, true);
});

test('答える worker: 読むだけの道具で動き、EPIC とアイデアの話を受け取り、答えが同じ所に付く（e1・D29・D31）', async () => {
    const s = setup();
    s.state.talkStore.put({ ...T.newTalk({ id: 't-i', text: 'アイデアの言葉' }, { now: 1, waiting: 0, limits: T.talkLimits({}) }), state: 'done', reply: { kind: 'epic', title: 't', similar: [] }, result: { issue: 10, kind: 'epic' } });
    const { body } = await s.ask({ issue: 11, text: '出どころは' });
    await s.go();
    const [run] = s.runs;
    assert.deepEqual([run.skill, run.env.AUTOPILOT_TALK_JOB, run.material.place.issue, run.material.place.about, run.material.place.title], ['autopilot-talk-answer', 'answer', 10, 11, 'EPIC']);
    assert.ok(run.material.talks.includes('アイデアの言葉'));
    assert.match(run.command, /--permission-mode dontAsk/);
    assert.ok(!/Bash\b/.test(run.command.match(/--tools[= ]\S+/) || ''), '道具に Bash が無い');
    const t = s.state.talkStore.get(body.talk.id);
    assert.deepEqual([t.state, t.reply.text], ['done', '24 ページです。']);
    assert.ok(!s.logs.join('\n').includes('出どころは') && !s.logs.join('\n').includes('24 ページ'), 'ログに言葉を出さない');
});

test('新しい答えは live=1 に出て、見ると消える。再起動しても覚えている。issue= で所の全部が返る', async () => {
    const s = setup();
    const { body } = await s.ask({ issue: 10, text: 'x' });
    await s.go();
    const live = () => s.get('/talks?live=1').talks.map((t) => t.id);
    assert.deepEqual(live(), [body.talk.id]);
    const r = io.talkOnce(s.ctx, 'seen', { id: body.talk.id });
    assert.deepEqual([r.status, live().length], [200, 0]);
    assert.ok(io.createTalkStore({ dir: path.join(s.root, 'state') }).get(body.talk.id).seenAt);
    const at = s.get('/talks?issue=11');
    assert.deepEqual([at.place.issue, at.place.about, at.talks.map((t) => t.id)], [10, 11, [body.talk.id]]);
});

test('途中の分かった所は、失敗しても、待ちきれずに貼る文にしても入る（D31・D95）', async () => {
    const s = setup({ note: '計測の docs を見つけた', fail: true });
    const { body } = await s.ask({ issue: 10, text: 'x' });
    await s.go();
    const r = io.talkOnce(s.ctx, 'pick', { id: body.talk.id, to: 'host' });
    assert.match(r.body.talk.paste, /計測の docs を見つけた/);
    let paste;
    const q = setup({ note: '途中の分', during: (state, clock) => { clock.now += 11 * MIN; paste = io.talkOnce({ cfg: q.cfg, state, log() {} }, 'pick', { id: state.talkStore.list()[0].id, to: 'host' }).body.talk.paste; } });
    await q.ask({ issue: 10, text: 'x' });
    await q.go();
    assert.match(paste, /途中の分/);
    assert.equal(q.state.talkStore.list()[0].reply, null, 'あとから来た答えで、渡す文を変えない');
});

test('ここの話に「作る」は使えない', () => {
    const s = setup();
    s.state.talkStore.put(T.newTalk({ id: 't-a', text: 'x', issue: 10, purpose: 'work' }, { now: 1, waiting: 0, limits: T.talkLimits({}) }));
    assert.equal(io.talkOnce(s.ctx, 'pick', { id: 't-a', to: 'epic' }).status, 400);
    assert.equal(io.talkOnce(s.ctx, 'choose', { id: 't-a', n: 0 }).status, 400);
});

test('次の AI に渡すファイル: 子の worker にも EPIC の話を渡し、起動の指示で読ませる。話が無ければ前のものも消す（H11）', async () => {
    const s = setup();
    const { body } = await s.ask({ issue: 10, text: '出どころは' });
    await s.go();
    const cwd = tmp();
    const file = workIo.deliverTalks(s.state, 11, cwd);
    assert.match(fs.readFileSync(file, 'utf8'), /出どころは/);
    assert.match(phasePromptCommand('autopilot-implement', 11, '/p', { talksFile: file }), new RegExp(path.basename(file)));
    // 起動し直したすぐあとは、板をまだ読んでいない。着手の前に読んだ親（state.parents）で決める
    const booting = { talkStore: s.state.talkStore, board: null, parents: new Map([[11, 10]]) };
    assert.match(fs.readFileSync(workIo.deliverTalks(booting, 11, tmp()), 'utf8'), /出どころは/);
    io.talkOnce(s.ctx, 'remove', { id: body.talk.id });
    assert.equal(workIo.deliverTalks(s.state, 11, cwd), null);
    assert.equal(fs.existsSync(file), false);
});

test('答える worker の道具: 見た所の無い答えは返し、外の人の文に当たったら答えにさせない。途中の分を置ける', () => {
    const dir = tmp();
    const env = { AUTOPILOT_REPO: 'o/r', AUTOPILOT_TALK_JOB: 'answer', AUTOPILOT_TALK_REPLY_FILE: path.join(dir, 'r'), AUTOPILOT_RESULT_FILE: path.join(dir, 'x'), AUTOPILOT_TALK_NOTE_FILE: path.join(dir, 'n') };
    let code = 0;
    const tools = createTalkTools(env, { token: () => 't', runGate: () => code });
    assert.deepEqual(tools.list().map((x) => x.name), ['github_view', 'github_list', 'note', 'submit']);
    assert.equal(tools.call('submit', { reply: { kind: 'answer', text: 'x' } }).isError, true);
    assert.equal(tools.call('note', { found: ['a'] }).isError, false);
    assert.deepEqual(JSON.parse(fs.readFileSync(env.AUTOPILOT_TALK_NOTE_FILE, 'utf8')), ['a']);
    assert.equal(tools.call('submit', { reply: ANSWER }).isError, false);
    assert.equal(JSON.parse(fs.readFileSync(env.AUTOPILOT_RESULT_FILE, 'utf8')).phase, 'talk-answer');
    code = require('../src/outside-text').GATE_EXIT.OUTSIDE;
    tools.call('github_view', { kind: 'issue', number: 5 });
    assert.equal(tools.call('submit', { reply: ANSWER }).isError, true);
    assert.equal(createTalkTools({ AUTOPILOT_REPO: 'o/r' }, { token: () => 't' }).call('note', { found: ['a'] }).isError, true, 'ほかの worker には無い');
});
