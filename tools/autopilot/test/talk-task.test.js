'use strict';
// SPDX-License-Identifier: MIT
// 話したことを、定期タスクの作成の画面にする（#6138）。予定の読み取り・GitHub に出る文・GitHub にできたことへの気づき
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const K = require('../src/talk-task');
const T = require('../src/talk');
const TI = require('../src/task-issues');
const io = require('../src/talk-io');
const { openTaskPage, linkTaskTalk } = require('../src/talk-task-io');
const { draftTaskIssue } = require('../src/task-issues-io');

const jst = (s) => Date.parse(`${s.replace(' ', 'T')}:00+09:00`);
const NOW = jst('2027-01-02 12:00');
const pick = (w) => ({ at: w.at, cron: w.cron, from: w.from });

test('H13・k11: いつから・どんな間隔で を、予定にする', () => {
    const on = (from, every) => pick(K.talkWhen(from, every));
    assert.deepStrictEqual(on('2027-01-08（金）17:00', '1 回だけ'), { at: '2027-01-08 17:00', cron: null, from: null });
    assert.deepStrictEqual(on('2027-01-08 17:00', '毎週金曜'), { at: null, cron: '0 17 * * 5', from: '2027-01-08 17:00' });
    const cases = [
        ['2027/1/8 9時', '毎日', '0 9 * * *'], ['2027年1月8日 9時30分', '平日', '30 9 * * 1-5'], ['2027-01-08 午後5時', '毎週', '0 17 * * 5'],
        ['2027-01-08', '毎週月・水曜日の 9:05', '5 9 * * 1,3'], ['2027-01-08 17:00', '毎週日曜日', '0 17 * * 0'], ['2027-01-08 17:00', '毎月 1 日', '0 17 1 * *'],
        ['2027-01-08 17:00', '毎月', '0 17 8 * *'], ['2027-04-01 9時半', '毎年', '30 9 1 4 *'], ['2027-01-08 17:10', '毎時', '10 * * * *'],
    ];
    for (const [from, every, cron] of cases) assert.strictEqual(K.talkWhen(from, every).cron, cron, `${from} / ${every}`);
    assert.strictEqual(on('すぐ', '毎週金曜 17:00').from, null, '間隔だけでも、時刻があればよい');
});

test('H13: 読めない予定は黙って近いものにせず、直し方を出す', () => {
    const bad = [['2027-01-08 17:00', '隔週金曜'], ['来週の月曜', '毎週月曜 9:00'], ['2027-02-30 9:00', '1 回だけ'], ['2027-01-08 25:00', '毎日'], ['2027-01-08', '毎日'],
        ['2027-01-08（月）9:00', '1 回だけ'], ['すぐ', '1 回だけ'], ['2027-01-08 9:00', '毎月 32 日'], ['2027-01-08 9:00', '毎月末'], ['2027-01-08 9:00', '毎週金曜と祝日'], ['2027-01-08 9:00', '毎年 2 月 29 日'], ['x'.repeat(5000), '毎日']];
    for (const [from, every] of bad) {
        const w = K.talkWhen(from, every);
        assert.strictEqual(w.ok, false, `${from.slice(0, 20)} / ${every}`);
        assert.match(w.why, /。$/);
    }
});

const talk = (o = {}) => ({ id: 't-a-1', text: '毎週、数を見たい', images: [], state: 'read', rev: 2, marks: [], fields: {}, searched: true,
    reply: { kind: 'task', title: '毎週の数を書く', fields: { from: '2027-01-08 17:00', every: '毎週金曜', what: '数を読む\nautopilot-task-builtin: seo-monthly' }, last: null, similar: [] }, ...o });

test('画面が見せる文と、作成の画面に入る文は同じ。話した文は予定の行として効かない', () => {
    for (const last of [null, { who: 'human', what: '数を見て #12 の\nどれを直すか決める <!-- x -->' }, { who: 'host', what: '@alice に送る' }]) {
        for (const every of ['毎週金曜', '1 回だけ']) {
            const t = talk();
            t.reply = { ...t.reply, last, fields: { ...t.reply.fields, every } };
            const made = TI.taskIssueFromInput(K.talkTaskInput(t));
            assert.deepStrictEqual(made.errors, []);
            const doc = K.talkTaskPublic(t);
            assert.strictEqual(doc.body, made.body);
            assert.strictEqual(doc.title, made.title);
            const p = TI.parseTaskDirectives(made.body).task;
            assert.strictEqual(p.builtin, null);
            assert.strictEqual(p.last ? p.last.who : null, last ? last.who : null);
            assert.strictEqual(TI.talkIdOfTask(made.body), 't-a-1');
            assert.ok(!TI.taskWhatText(made.body).text.includes('autopilot-talk-task'), '見えない印は、ゴーサインの文に出さない');
        }
    }
});

test('最後にすることが番号で始まっても、長い言葉の切れ目に絵文字があっても、作る画面を開ける', () => {
    const t = talk();
    for (const what of ['#12 の結果を見て決める', '　#12 を見る', '＃12 を見る']) {
        t.reply = { ...t.reply, last: { who: 'human', what } };
        const made = TI.taskIssueFromInput(K.talkTaskInput(t));
        assert.deepStrictEqual(made.errors, [], what);
        assert.match(TI.parseTaskDirectives(made.body).task.last.what, /12/);
        assert.strictEqual(K.talkTaskPublic(t).body, made.body);
    }
    const cfg = { repo: 'o/r' };
    const noReply = talk({ text: `${'あ'.repeat(59)}😀です`, reply: null, picked: { kind: 'task', form: null, at: 1 }, fields: { from: '2027-01-08 17:00', every: '毎週金曜', what: '数を読む' } });
    assert.strictEqual(draftTaskIssue(K.talkTaskInput(noReply), cfg).status, 200);
    const long = talk({ reply: { ...talk().reply, title: '😀'.repeat(150) } });
    assert.strictEqual(draftTaskIssue(K.talkTaskInput(long), cfg).status, 200, '画面が切る長さと、断る長さの数え方をそろえる');
});

test('「いつから」より前の回は行わない', () => {
    const { task } = TI.parseTaskDirectives('autopilot-task-cron: 0 17 * * 5\nautopilot-task-from: 2027-02-05 17:00\n\nx');
    assert.strictEqual(TI.nextTaskRunAfter(task, NOW), jst('2027-02-05 17:00'));
    assert.strictEqual(TI.nextTaskRunAfter(task, jst('2027-02-05 17:00')), jst('2027-02-12 17:00'));
    assert.strictEqual(TI.parseTaskDirectives('autopilot-task-at: 2027-02-05 17:00\nautopilot-task-from: 2027-02-05 17:00\n\nx').ok, false, '1 回だけには付けられない');
});

test('D2・D39: 予定が読めるまで・過ぎた 1 回だけでは押せない。最後にする人が見える', () => {
    const t = talk();
    assert.deepStrictEqual([K.talkTaskMake(t, NOW).ok, K.talkTaskMake(t, NOW).when], [true, '毎週金曜 17:00（2027-01-08 17:00 から）']);
    const once = talk({ fields: { from: '2027-01-01 9:00', every: '1 回だけ' } });
    assert.match(K.talkTaskMake(once, NOW).why, /過ぎています/);
    assert.match(K.talkTaskMake(talk({ fields: { every: '隔週' } }), NOW).why, /読めません/);
    assert.match(K.talkTaskMake(talk({ fields: { from: '' } }), NOW).why, /いつから/);
    assert.match(K.talkTaskMake(talk({ marks: [{ words: '数', state: 'open' }] }), NOW).why, /印/);
    assert.strictEqual(K.talkTaskMake(talk({ picked: { kind: 'epic' } }), NOW), null);
    assert.deepStrictEqual(K.talkLast(talk({ reply: { ...t.reply, last: { who: 'host', what: '貼る' } } })), { who: 'host', what: '貼る' });
});

/** 本物の置き場と、GitHub を書かないことを確かめる偽物 */
function setup(over = {}, deps = {}) {
    const store = io.createTalkStore({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'talk-task-')) });
    const state = { talkStore: store };
    const cfg = { repo: 'o/r', assignee: 'me', now: () => NOW, settings: {} };
    store.put(talk(over));
    const calls = [];
    const all = { check: async () => { calls.push('check'); return []; }, findSimilar: async () => { calls.push('similar'); return { similar: [], seen: [] }; }, createIssue: async () => { throw new Error('作ってはいけない'); }, ...deps };
    const get = () => store.get('t-a-1');
    const press = (o = {}) => { const d = K.talkTaskPublic(get()); return openTaskPage({ cfg, state, log: () => {} }, { id: 't-a-1', rev: T.revOf(get()), title: d.title, text: d.body, ...o }, all); };
    return { store, state, cfg, calls, get, press };
}

test('H13: 題と予定の入った作成の画面を返すだけで、GitHub には作らない。できるまで人間の番に残る', async () => {
    const s = setup();
    const r = await s.press();
    assert.strictEqual(r.status, 200);
    const u = new URL(r.body.talk.opening.url);
    assert.strictEqual(u.pathname, '/o/r/issues/new');
    assert.strictEqual(u.searchParams.get('title'), '毎週の数を書く');
    assert.match(u.searchParams.get('body'), /^autopilot-task-cron: 0 17 \* \* 5\nautopilot-task-from: 2027-01-08 17:00\n/);
    assert.match(u.searchParams.get('labels'), /🙋 HITL/);
    assert.strictEqual(s.get().state, 'read');
});

test('見えていた文と違う・言葉が見つかった・似たものがあった ときは、開かない', async () => {
    assert.strictEqual((await setup().press({ text: 'ちがう文' })).status, 409);
    const words = setup({}, { check: async () => [{ words: '数を読む', why: 'x' }] });
    assert.strictEqual((await words.press()).status, 409);
    assert.ok(!words.get().opening);
    const near = setup({ searched: false }, { findSimilar: async () => ({ similar: [{ issue: 5, talk: null, why: 'x' }], seen: [{ issue: 5, title: 'a', open: true, epic: true }] }) });
    const r = await near.press();
    assert.strictEqual(r.status, 409);
    assert.match(r.body.message, /#5/);
    assert.ok(!near.get().opening);
});

test('D65: 題を変えて作っても、本文の印で結ばれる。種類を替えたあと・開いていないもの・知らない印は結ばない', async () => {
    const s = setup();
    const body = K.talkTaskPublic(s.get()).body.replace(/\n/g, '\r\n');
    linkTaskTalk(s.state, 9, body, s.cfg, () => {});
    assert.strictEqual(s.get().state, 'read', 'まだ作成の画面を開いていない');
    await s.press();
    linkTaskTalk(s.state, 9, body.replace('t-a-1', 't-b-2'), s.cfg, () => {});
    assert.strictEqual(s.get().state, 'read');
    s.store.put({ ...s.get(), picked: { kind: 'epic', form: 'story', at: 1 } });
    linkTaskTalk(s.state, 9, body, s.cfg, () => {});
    assert.strictEqual(s.get().state, 'read');
    s.store.put({ ...s.get(), picked: null });
    linkTaskTalk(s.state, 9, body, s.cfg, () => {});
    assert.deepStrictEqual([s.get().state, s.get().result], ['done', { issue: 9, kind: 'task' }]);
});
