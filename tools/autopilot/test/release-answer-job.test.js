'use strict';
// 確認ページの答えを、渡されたらすぐ読んで Issue に書く（#5614）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const rc = require('../src/release-check');
const { startPendingAnswerReads, isReadingAnswer } = require('../src/release-answer-job');
const { forYouModel } = require('../src/human-action');

process.env.AUTOPILOT_CLAUDE_CMD = 'true';
const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const check = `${rc.releaseCheckMarker(2)}\n### R1. 名前が残る\n- 開く: a\n- する: b\n- OK: c\n- 出どころ: d`;
const ANSWER = { status: 'submitted', round: 2, results: [{ id: 'R1', verdict: 'ok', note: '見た' }], decisions: [], comment: '' };

function setup(answer, extra = {}) {
    const posted = []; const edits = []; const runs = [];
    const item = { issue: 10, aiStatus: 'Release Check', hitl: false, hitlLabel: false, labels: ['🧭 tracking'] };
    const state = { board: { items: [item] }, running: new Map(), releasePages: { 10: { url: 'https://claude.ai/artifact/abc' } },
        releaseHandovers: { 10: { at: 1, read: 'pending' } } };
    const deps = {
        listIssueComments: async () => [{ id: 1, body: extra.check || check, user: bot }], readToken: async () => 'r', botToken: async () => 't',
        postIssueComment: async (_r, n, body) => posted.push([n, body]), editLabels: async (_r, _n, _k, e) => edits.push(e),
        runPhase: async (o) => {
            runs.push(o);
            if (extra.during) extra.during(state);
            if (extra.fail) return { ok: false, reason: '時間切れ' };
            fs.writeFileSync(o.env.AUTOPILOT_ANSWER_FILE, JSON.stringify(answer));
            fs.writeFileSync(o.resultFile, JSON.stringify({ issue: 0, phase: 'release-answer', signal: 'done', summary: 's', hitl: false }));
            return { ok: true };
        },
    };
    const go = () => Promise.all(startPendingAnswerReads({ repo: 'o/r', now: () => 5 }, state, () => {}, deps));
    return { posted, edits, runs, item, state, go };
}

test('送った答えを読んで、内容を Issue に書く。重ねて読まない', async () => {
    const s = setup(ANSWER);
    const first = s.go();
    assert.equal(isReadingAnswer(s.state, 10), true);
    await Promise.all([first, s.go()]);
    assert.equal(s.runs.length, 1);
    assert.equal(s.runs[0].env.AUTOPILOT_RELEASE_ROUND, '2');
    assert.equal(s.posted.length, 1);
    assert.match(s.posted[0][1], /autopilot-release-review round=2/);
    assert.match(s.posted[0][1], /見た/);
    assert.equal(s.state.releaseHandovers[10].read, 'done');
});

test('読めなくても続きは止めない。理由をモニターに出す', async () => {
    const s = setup(ANSWER, { fail: true });
    await s.go();
    assert.deepEqual([s.posted.length, isReadingAnswer(s.state, 10)], [0, false]);
    s.item.releaseHandover = s.state.releaseHandovers[10];
    const m = forYouModel({ items: [{ ...s.item, status: 'In Progress', tracker: true }], running: [], humanWait: [] }, {});
    assert.match(m.sections[0].rows[0].state, /書けませんでした（時間切れ）/);
});

test('答えを送る前に押したら、人間の番に戻して、することを書く', async () => {
    const s = setup({ ...ANSWER, status: 'draft' });
    await s.go();
    assert.deepEqual(s.edits, [{ add: ['🙋 HITL'] }]);
    assert.match(s.posted[0][1], /まだ送られていません/);
    assert.equal(s.item.hitl, true);
    assert.equal(s.state.releaseHandovers[10], undefined);
});

test('読んでいるあいだに取り消したら書かない。一時停止中は読まない', async () => {
    const s = setup(ANSWER, { during: (st) => { st.releaseHandovers = {}; } });
    await s.go();
    assert.equal(s.posted.length, 0);
    const p = setup(ANSWER);
    p.state.paused = true;
    await p.go();
    assert.equal(p.runs.length, 0);
    assert.equal(isReadingAnswer(p.state, 10), true); // 再開後の tick で読む
});

test('人間の回で一部だけの答えは書かず、足りない観点を Issue に書いて、人間の番に戻す（#6076・e2）', async () => {
    const s = setup({ ...ANSWER, round: 5 }, { check: `${rc.releaseCheckMarker(5)}\n### R1. a\n- OK: a\n### R2. b\n- OK: b` });
    await s.go();
    assert.equal(s.item.hitl, true);
    assert.equal(s.posted.length, 1);
    assert.match(s.posted[0][1], /R2/);
    assert.doesNotMatch(s.posted[0][1], /autopilot-release-review/);
});
