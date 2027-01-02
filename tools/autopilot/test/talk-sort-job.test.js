'use strict';
// 話したことを見分ける、読むだけの worker（#6130）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTalkStore, talkView } = require('../src/talk-io');
const job = require('../src/talk-sort-job');
const { stateDir } = require('../src/current-status-job');
const T = require('../src/talk');
const { DEFAULT_SETTINGS } = require('../src/settings');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'talkjob-'));
const REPLY = { kind: 'small', title: '題', fields: { who: 'a', when: 'b', what: 'c', joy: null } };
const PNG = Buffer.from('89504e470d0a1a0a0001', 'hex');

function setup(o = {}) {
    const root = tmp();
    const store = createTalkStore({ dir: path.join(root, 'state') });
    const clock = { now: 1 };
    const cfg = { repo: 'o/r', repoRoot: root, now: () => clock.now, settings: DEFAULT_SETTINGS, promptDir: '/p' };
    const state = { talkStore: store, running: new Map(), board: { items: [{ issue: 7, title: '進行中', status: 'In Progress' }] }, paused: false };
    const runs = [];
    const deps = {
        readToken: async () => 'r', gh: async () => JSON.stringify([{ number: 5, title: 'レッスンの題名', state: 'OPEN', labels: [{ name: '🧭 tracking' }], author: { login: 'me' } }]),
        hideOutsideTitles: async (x) => x,
        runPhase: async (p) => {
            const material = JSON.parse(fs.readFileSync(p.env.AUTOPILOT_TALK_FILE, 'utf8'));
            runs.push({ ...p, material, files: fs.readdirSync(p.cwd) });
            if (o.during) await o.during({ p, state, store, clock });
            if (o.fail) return { ok: false, reason: '時間切れ' };
            fs.writeFileSync(p.env.AUTOPILOT_TALK_REPLY_FILE, JSON.stringify(o.reply || REPLY));
            return { ok: true };
        },
        ...o.deps,
    };
    const add = (text, x = {}) => { const t = T.newTalk({ id: `t-${runs.length}-${store.list().length}`, text, ...x }, { now: clock.now, waiting: 0, limits: T.talkLimits({}) }); store.put(t, x.blobs); return t.id; };
    const go = () => job.startTalkReads(cfg, state, () => {}, deps);
    return { root, store, clock, cfg, state, runs, add, go };
}

test('読んで返事を置く。材料（進んでいる作業・GitHub のもの・画像）を渡し、作業場所は残さない', async () => {
    const s = setup();
    const id = s.add('レッスンの題名が隠れる', { images: [{ n: 1, type: 'png' }], blobs: [PNG] });
    await Promise.all(s.go());
    const t = s.store.get(id);
    assert.deepEqual([t.state, t.reply.kind, t.reply.form], ['read', 'small', 'story']);
    const m = s.runs[0].material;
    assert.deepEqual([m.text, m.working[0].issue, m.github.ok, m.github.epics[0].issue, m.images.length], ['レッスンの題名が隠れる', 7, true, 5, 1]);
    assert.ok(s.runs[0].files.includes('image-1.png'));
    assert.deepEqual(fs.readdirSync(path.join(s.root, 'tmp')), [], '話した言葉の写しを残さない');
});

test('続けて同じ話をしたとき: 前の話を AI が見ていなくても、似ているものとして知らせる（D7）', async () => {
    const s = setup();
    const a = s.add('レッスンの題名が隠れる');
    s.clock.now += 1;
    const b = s.add('レッスンの題名が隠れるので直して');
    await Promise.all(s.go());
    assert.deepEqual(s.runs.map((r) => r.material.before), [[], []]);
    assert.deepEqual(s.store.get(a).reply.similar, []);
    assert.deepEqual(s.store.get(b).reply.similar.map((x) => x.talk), [a]);
    const t = s.store.get(b);
    assert.deepEqual(talkView(t, s.cfg, false, s.state).near.map((x) => [x.talk, x.label]), [[a, 'まだ GitHub に出していません']]);
});

test('GitHub を読めないときは「探せませんでした」と分かる形で渡して、進める（D7）', async () => {
    const s = setup({ deps: { gh: async () => { throw new Error('HTTP 502'); } } });
    const id = s.add('レッスンの題名が隠れる');
    await Promise.all(s.go());
    assert.deepEqual(s.runs[0].material.github, { ok: false, epics: [], small: [] });
    const t = s.store.get(id);
    assert.deepEqual([t.state, t.searched], ['read', false]);
});

test('似た EPIC の題と開いているかを覚え、板に無くても様子が分かる（D7）', async () => {
    const closed = JSON.stringify([{ number: 5, title: '前の EPIC', state: 'CLOSED', labels: [{ name: '🧭 tracking' }], author: { login: 'me' } }]);
    const s = setup({ reply: { ...REPLY, similar: [{ issue: 5, why: '同じ' }] }, deps: { gh: async () => closed } });
    const id = s.add('一覧を見たい');
    await Promise.all(s.go());
    assert.deepEqual(talkView(s.store.get(id), s.cfg, false, s.state).near.map((x) => [x.issue, x.title, x.label, x.can]), [[5, '前の EPIC', '済み', false]]);
});

test('合わない返事・動かなかった worker は使わず、めやすを待たずに late にする', async () => {
    for (const o of [{ reply: { kind: 'epic' } }, { fail: true }]) {
        const s = setup(o);
        const id = s.add('x');
        await Promise.all(s.go());
        const t = s.store.get(id);
        assert.deepEqual([t.state, t.reply, T.talkPhase(t, 2)], ['reading', null, 'late']);
        assert.ok(t.error);
        assert.equal(s.go().length, 0, '自分からくり返し頼まない');
    }
});

test('一時停止中（使用量の上限も同じ）は始めない。再開すると読む', async () => {
    const s = setup();
    s.add('x');
    s.state.paused = true;
    assert.equal(s.go().length, 0);
    s.state.paused = false;
    assert.equal(s.go().length, 1);
    assert.equal(s.go().length, 0, '同じものを重ねて読まない');
});

test('読んでいるあいだに消した・やめたら、返事を使わず、worker も止める', async () => {
    const stops = [];
    const s = setup({ during: ({ p, store }) => { stops.push(p.shouldStop()); store.remove(store.list()[0].id); stops.push(p.shouldStop()); } });
    s.add('x');
    await Promise.all(s.go());
    assert.deepEqual([stops, s.store.list()], [[false, true], []]);
});

test('もう一度頼んだあとに前の返事が来たら、それを使い、あとの worker は止める', async () => {
    let free;
    const gate = new Promise((r) => { free = r; });
    const s = setup({ during: async ({ p }) => { if (p.session.endsWith('-1')) await gate; } });
    const id = s.add('x');
    const first = s.go();
    await new Promise((r) => { setTimeout(r, 20); });
    s.clock.now += 11 * 60_000;
    s.store.put(T.askAgain(s.store.get(id), { now: s.clock.now, waiting: 0, limits: T.talkLimits({}) }));
    await Promise.all(s.go());
    assert.equal(s.store.get(id).repliedTry, 2);
    const at = s.store.get(id).readAt;
    assert.equal(s.runs[0].shouldStop(), true);
    free();
    await Promise.all(first);
    assert.deepEqual([s.store.get(id).repliedTry, s.store.get(id).readAt], [2, at]);
});

test('起動の形: 道具は Read・Grep・Glob と関所だけ。コマンドを動かす道具・書きこみの道具・Bot の鍵の場所を渡さない', async () => {
    const s = setup();
    s.add('x');
    const was = process.env.AUTOPILOT_CLAUDE_CMD;
    delete process.env.AUTOPILOT_CLAUDE_CMD;
    try { await Promise.all(s.go()); } finally { if (was !== undefined) process.env.AUTOPILOT_CLAUDE_CMD = was; }
    const { command, env } = s.runs[0];
    assert.match(command, /--permission-mode dontAsk --restricted --strict-mcp-config/);
    assert.match(command, /--tools Read,Grep,Glob /);
    assert.doesNotMatch(command, /\bBash\b|\bWrite\b|WebFetch|--permission-mode auto/);
    assert.match(command, /--disallowedTools \S*mcp__claude-artifacts/);
    for (const p of ['.env', 'autopilot-state', '.git/', 'notes/']) assert.ok(command.includes(p), p);
    assert.ok(command.includes(`Read(/${path.join(stateDir(), '**')})`), '置き場を変えていても、ほかの話を読ませない');
    assert.ok(!fs.existsSync(env.SMALRUBY_BOT_DIR) && !fs.existsSync(env.SMALRUBY_BOT_CACHE), 'bin/bot-token が鍵を見つけない');
    assert.ok(!Object.keys(env).some((k) => /TOKEN/.test(k)));
});

test('前の daemon が残した作業場所（話した言葉の写し）を、起動のときに片づける', () => {
    const s = setup();
    const dir = path.join(s.root, 'tmp', `${job.WORK_PREFIX}t-1-x`);
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(s.root, 'tmp', 'other'));
    job.cleanTalkWork(s.root);
    assert.deepEqual(fs.readdirSync(path.join(s.root, 'tmp')), ['other']);
});

test('分ける返事は、道具が確かめて置いたものを、もう一度確かめても通る（#6140）', async () => {
    const raw = { kind: 'split', parts: [{ text: 'a', title: 'a', kind: 'small', similar: [{ issue: 5, why: '同じ' }] }, { text: 'b', title: 'b', kind: 'host', found: ['x'] }] };
    const placed = T.checkReply(raw).reply;
    assert.deepEqual(T.checkReply(placed), { errors: [], reply: placed });
    const s = setup({ reply: placed });
    const id = s.add('a と b');
    await Promise.all(s.go());
    assert.deepEqual([s.store.get(id).reply.parts.length, s.store.get(id).seen.map((x) => x.issue)], [2, [5]]);
});

test('作る前の案: 欄と答えを渡して頼み、読んだときの欄を覚える。取り消したら worker を止め、案を使わない（#6140）', async () => {
    const R = require('../src/talk-propose');
    const M = require('../src/monitor-talk');
    const ready = (s) => {
        const id = s.add('先生の方へ、を直す。AI も意見して');
        const reply = T.checkReply({ ...REPLY, first: true }).reply;
        s.store.put(R.askProposal({ ...T.takeReply(s.store.get(id), { no: 1, reply, now: 1 }), answers: [{ ask: 'どこ', text: '一覧', images: [] }] }, { now: 1, waiting: 0, limits: T.talkLimits({}) }));
        return id;
    };
    const s = setup({ reply: { text: '「先生へ」がよいです。' } });
    const id = ready(s);
    await Promise.all(s.go());
    const t = s.store.get(id);
    assert.deepEqual([t.proposal.state, t.proposal.text, t.proposal.basis, M.talkFirst(t).edited], ['read', '「先生へ」がよいです。', M.talkBasis(t), false]);
    const run = s.runs[0];
    assert.deepEqual([run.skill, run.env.AUTOPILOT_TALK_JOB, run.material.kind, run.material.answers[0].text, run.material.github], ['autopilot-talk-propose', 'propose', 'small', '一覧', undefined]);
    assert.equal(s.go().length, 0);

    const stops = [];
    const c = setup({ reply: { text: '案' }, during: ({ p, store }) => { stops.push(p.shouldStop()); const x = store.list()[0]; store.put(T.pickPlace(x, 'epic', 5)); stops.push(p.shouldStop()); } });
    const cid = ready(c);
    await Promise.all(c.go());
    assert.deepEqual([stops, c.store.get(cid).proposal], [[false, true], null]);

    const f = setup({ fail: true });
    const fid = ready(f);
    await Promise.all(f.go());
    assert.equal(T.talkPhase(f.store.get(fid).proposal, 2), 'late');
    assert.equal(f.go().length, 0, '自分からくり返し頼まない');
});
