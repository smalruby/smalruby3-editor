'use strict';
// SPDX-License-Identifier: MIT
// 「新しいアイデアを話す」で話した言葉を、いまの作業に送る（#6275・H16・D34・D86・D88・D89・D97・k10・D3・D69・I3）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const T = require('../src/talk');
const M = require('../src/monitor-talk');
const IO = require('../src/talk-io');
const W = require('../src/talk-work');
const F = require('../src/talk-fix');
const H = require('../src/talk-host');
const { workHold } = require('../src/monitor-work');
const { sendTalk } = require('../src/talk-work-io');

const MIN = 60_000;
const PNG = Buffer.from('89504e470d0a1a0a0001', 'hex').toString('base64');
const STORY = { who: '生徒', when: '授業', what: 'AI の案', joy: null };
const ITEMS = [
    { issue: 10, title: '作っている EPIC', kind: 'EPIC', status: 'In Progress', agreed: true, subIssues: { total: 2, completed: 0 } },
    { issue: 11, title: '子', kind: 'Issue', status: 'In Progress', parent: { number: 10 }, prs: [{ number: 91 }] },
    { issue: 20, title: '設計待ちの EPIC', kind: 'EPIC', status: 'New Item', agreed: false },
    { issue: 30, title: '小さなタスク', kind: 'Issue', status: 'In Progress' },
    { issue: 40, title: '定期', kind: 'Task', status: 'In Progress' },
    { issue: 50, title: '済んだもの', kind: 'Issue', status: 'Done' },
];

function setup(o = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'talksend-'));
    const clock = { now: 1000 };
    const logs = [];
    const cfg = { repo: 'o/r', repoRoot: root, now: () => clock.now, settings: {} };
    const state = { talkStore: IO.createTalkStore({ dir: path.join(root, 'state') }), running: new Map(), board: { items: ITEMS } };
    let changed = 0;
    const ctx = { cfg, state, log: (m) => logs.push(m), onChange: () => { changed++; } };
    const deps = { readToken: async () => 'r', getIssueMeta: o.meta || (async () => { throw new Error('no read'); }) };
    const get = (id) => state.talkStore.get(id);
    const press = (op, id, more) => IO.talkOnce(ctx, op, { id, rev: T.revOf(get(id)), ...more });
    const say = (raw, text = '回答した。B で進めて', images) => {
        const { id } = IO.talkOnce(ctx, 'add', { text, images }).body.talk;
        const { errors, reply } = T.checkReply(raw);
        assert.deepEqual(errors, []);
        state.talkStore.put(T.takeReply(get(id), { no: 1, reply, now: clock.now, searched: true }));
        return id;
    };
    const send = (id, issue, more) => sendTalk(ctx, { id, rev: T.revOf(get(id) || {}), issue, ...more }, deps);
    const view = (id) => IO.talkView(get(id), cfg, false, state);
    return { clock, cfg, state, ctx, logs, get, press, say, send, view, changed: () => changed };
}

test('H16・D88: AI の当てた作業が先に並び、ほかの作業（設計待ちの EPIC も）も選べる。選ぶまで送られない', () => {
    const s = setup();
    const id = s.say({ kind: 'send', targets: [11, 10, 91] });
    const { sendTo } = s.view(id);
    assert.deepEqual(sendTo.first.map((x) => [x.issue, x.label]), [[10, '作っている途中']], '子と、その PR は、親の 1 つにまとめる');
    assert.deepEqual(sendTo.others.map((x) => [x.issue, x.label]).sort(), [[20, '設計待ち'], [30, '作っている途中']], '定期タスクと済んだものは出さない');
    assert.deepEqual([s.get(id).purpose, M.talkDeskRow(s.view(id)).ready, s.view(id).paste], ['idea', false, undefined]);
    assert.match(M.talkDeskRow(s.view(id)).now, /どの作業/);
});

test('板に無い番号を当てたときも、番号で選べる。当てられなければ、ほかの作業だけが並ぶ', () => {
    const s = setup();
    assert.deepEqual(s.view(s.say({ kind: 'send', targets: [999] })).sendTo.first.map((x) => [x.issue, x.title]), [[999, '']]);
    assert.deepEqual(s.view(s.say({ kind: 'send' })).sendTo.first, []);
});

test('D34: 送ったものは、その作業の所で聞いたのと同じ形になり、話は 1 つのまま', async () => {
    const s = setup();
    const id = s.say({ kind: 'send', targets: [11], secret: [{ words: '青空中', why: '学校の名前' }] }, '青空中の件は B で', [{ data: PNG }]);
    s.clock.now = 9000;
    const r = await s.send(id, 11);
    assert.equal(r.status, 200);
    const t = s.get(id);
    assert.deepEqual([t.purpose, t.issue, t.about, t.state, t.at, t.etaAt, t.text, t.images.length], ['work', 10, 11, 'reading', 9000, 9000 + 10 * MIN, '青空中の件は B で', 1]);
    assert.deepEqual([t.marks.length, t.sent.at, s.changed(), s.state.talkStore.list().length], [1, 1000, 1, 1]);
    const { body } = await require('../src/talk-work-io').askWork(s.ctx, { issue: 11, text: 'x' });
    const keys = (x) => Object.keys(x).sort();
    for (const k of keys(body.talk).filter((x) => !['phase', 'imageBase', 'making', 'near', 'ways'].includes(x))) assert.ok(k in t, k);
    assert.ok(!s.logs.join().includes('青空中'));
    // 見分けていた AI の返事が、あとから来ても使わない
    assert.equal(T.takeReply(t, { no: 1, reply: T.checkReply({ kind: 'send' }).reply, now: 1 }), t);
    // 消す・言い直すも、この 1 つに効く
    assert.equal(s.press('close', id).status, 200);
});

test('D97: 「やり直して」も、頼みとして作業の所に届く。作業は止めず、差し戻しにしない（I3）', async () => {
    const s = setup();
    const id = s.say({ kind: 'send', targets: [10] }, 'NG。やり直して');
    await s.send(id, 10);
    const got = W.takeWorkReply(s.get(id), { no: 2, reply: W.checkWorkReply({ kind: 'request', request: 'やり直す', fits: true }).reply, now: 1 });
    assert.ok(F.wantsFix(got));
    assert.equal(ITEMS[0].status, 'In Progress');
});

test('D89: 送る前に済んでいても断らず、受け取る。設計待ちなら本文に足す番になる（D88）', async () => {
    const s = setup();
    const id = s.say({ kind: 'send', targets: [50] });
    assert.equal(s.view(id).sendTo.first[0].label, '済み');
    assert.equal((await s.send(id, 50)).status, 200);
    const d = s.say({ kind: 'send', targets: [20] });
    await s.send(d, 20);
    const t = W.takeWorkReply(s.get(d), { no: 2, reply: W.checkWorkReply({ kind: 'request', request: 'x', fits: true }).reply, now: 1 });
    assert.equal(F.fixRoute(t, { items: ITEMS }).to, 'add');
});

test('送れない相手・読めない番号・古い画面では、何も変えない', async () => {
    const s = setup();
    const id = s.say({ kind: 'send', targets: [40] });
    const before = s.get(id);
    assert.deepEqual(s.view(id).sendTo.first, [], '定期タスクは候補にしない');
    assert.equal((await s.send(id, 40)).status, 400);
    assert.equal((await s.send(id, 999)).status, 502);
    assert.equal((await s.send(id, undefined)).status, 400);
    assert.equal((await s.send(id, 10, { rev: 0 })).status, 409);
    assert.equal((await s.send('t-none', 10)).status, 404);
    assert.equal(s.get(id), before);
    const pr = setup({ meta: async () => ({ body: '', labels: ['🤖 autopilot'], state: 'OPEN', parent: null, pullRequest: true }) });
    const x = pr.say({ kind: 'send', targets: [999] });
    assert.equal((await pr.send(x, 999)).status, 400);
});

test('GitHub で番号を確かめているあいだに、ほかの画面で変わったら送らない', async () => {
    let s = null;
    let id = null;
    s = setup({ meta: async () => { s.press('stop', id); return { body: '', labels: ['🤖 autopilot'], state: 'OPEN', parent: null }; } });
    id = s.say({ kind: 'send', targets: [999] });
    assert.equal((await s.send(id, 999)).status, 409);
    assert.deepEqual([s.get(id).purpose, s.get(id).state], ['idea', 'stopped']);
});

test('種類が「いまの作業に送る」でないときは、似た EPIC のほかには送れない', async () => {
    const s = setup();
    const id = s.say({ kind: 'small', title: '題', fields: STORY });
    assert.equal((await s.send(id, 10)).status, 400);
    assert.equal(s.press('pick', id, { to: 'send' }).status, 200);
    assert.equal((await s.send(id, 10)).status, 200);
});

test('k10・D3・D69: 似た EPIC が作っている途中なら、頼みとして届ける。設計待ちは本文に足す。済みは知らせるだけ', async () => {
    const s = setup();
    const id = s.say({ kind: 'epic', title: '題', fields: STORY, similar: [10, 20, 30, 50].map((issue) => ({ issue, why: '似ている' })) }, '一覧に数を出して');
    assert.deepEqual(s.view(id).near.map((x) => [x.issue, x.can, x.send]), [[10, false, true], [20, true, false], [30, false, false], [50, false, false]]);
    assert.equal(s.view(id).near[0].note, '');
    for (const n of [20, 30, 50]) assert.equal((await s.send(id, n)).status, 400, String(n));
    assert.equal((await s.send(id, 10)).status, 200);
    assert.deepEqual([s.get(id).purpose, s.get(id).issue], ['work', 10]);
});

test('人間が書いた欄・選んだ案・聞かれて答えたことは、送っても失われず、作る AI とホストの文に届く', async () => {
    const s = setup();
    const id = s.say({ kind: 'small', title: '題', fields: STORY, ask: 'どの画面ですか' }, 'ここを直して');
    s.press('draft', id, { fields: { what: '数を大きくする' } });
    s.press('answer', id, { text: '一覧の画面' });
    s.state.talkStore.put(T.takeReply(s.get(id), { no: 2, reply: T.checkReply({ kind: 'small', title: '題', fields: STORY }).reply, now: 1 }));
    s.press('pick', id, { to: 'send' });
    await s.send(id, 10);
    const t = s.get(id);
    assert.match(t.text, /^ここを直して\n\n何をする: 数を大きくする$/);
    assert.ok(!t.text.includes('AI の案'));
    const got = W.takeWorkReply(t, { no: 3, reply: W.checkWorkReply({ kind: 'request', request: '直す', fits: true }).reply, now: 1 });
    assert.match(W.talksForWorker([got], 10, null, [got]).split('## #10')[0], /一覧の画面/);
    assert.match(H.talkHostText({ ...t, picked: { kind: 'host' } }), /一覧の画面/);
});

test('分けた 1 つを送っても、分けたものの一覧に出て、あとの分は順番を待たない', async () => {
    const s = setup();
    const id = s.say({ kind: 'split', parts: [{ text: 'B で進めて', title: 'a', kind: 'send', targets: [10] }, { text: '直して', title: 'b', kind: 'small', fields: STORY, after: 1 }] });
    const [a, b] = s.press('split', id).body.talks.map((x) => x.id);
    assert.equal((await s.send(a, 10)).status, 200);
    const v = s.view(b);
    assert.deepEqual(v.family.map((x) => x.id), [a, b]);
    assert.match(v.family[0].label, /#10 に送りました/);
    assert.deepEqual([v.afterIssue, /待ちません/.test(v.afterNote)], [null, true]);
    assert.doesNotThrow(() => s.view(a));
});

test('保存できなければ、送る前のまま残る', async () => {
    const s = setup();
    const id = s.say({ kind: 'send', targets: [10] });
    const { put } = s.state.talkStore;
    s.state.talkStore.put = () => { throw Object.assign(new Error('x'), { code: 'ENOSPC' }); };
    assert.equal((await s.send(id, 10)).status, 500);
    s.state.talkStore.put = put;
    assert.equal(s.get(id).purpose, 'idea');
});

test('聞かれて答える前に種類を替えていても、送ったあとの頼みは失われない（答える前の種類に戻さない）', async () => {
    const s = setup();
    const id = s.say({ kind: 'epic', title: '題', fields: STORY, ask: 'どの画面ですか' }, 'ここを直して');
    s.press('pick', id, { to: 'small' });
    s.press('answer', id, { text: '一覧の画面' });
    s.state.talkStore.put(T.takeReply(s.get(id), { no: 2, reply: T.checkReply({ kind: 'epic', title: '題', fields: STORY }).reply, now: 1 }));
    assert.equal(s.get(id).picked.kind, 'small', '送る前は、人間が選んだ種類に戻る（D6）');
    s.press('pick', id, { to: 'send' });
    await s.send(id, 10);
    const got = W.takeWorkReply(s.get(id), { no: 3, reply: W.checkWorkReply({ kind: 'request', request: '直す', fits: true }).reply, now: 1 });
    assert.deepEqual([got.picked, F.wantsFix(got), Boolean(got.fix), workHold([got], 10, ITEMS).length], [null, true, true, 1]);
});
