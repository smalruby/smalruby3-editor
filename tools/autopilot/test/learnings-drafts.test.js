'use strict';
// 学びの出どころを増やし、人間の判断を下書きの学びとして自動でためる（#4512）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const L = require('../src/learnings');
const LT = require('../src/learn-tasks');
const { validateResult } = require('../src/contract');

function tmpRoot() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'ap-learn-drafts-'));
}

test('learningDedupeKey: 出どころと ref が両方あるときだけ鍵になる', () => {
    assert.strictEqual(L.learningDedupeKey({ origin: 'monitor-answer', ref: '#12/r1/q1' }), 'monitor-answer:#12/r1/q1');
    assert.strictEqual(L.learningDedupeKey({ origin: 'monitor-answer' }), null);
    assert.strictEqual(L.learningDedupeKey({ ref: 'x' }), null);
    assert.strictEqual(L.learningDedupeKey(null), null);
});

test('newLearningEntry: 出どころ・ref・下書きの印を残す（理由が無くてもよい）', () => {
    const e = L.newLearningEntry({
        kind: 'persona', areas: ['general'], text: '下書き', draft: true,
        source: { origin: 'release-check', ref: '#5/r3/R2', epic: 5 },
    }, { nowMs: Date.parse('2026-12-22T00:00:00Z'), suffix: 'a' });
    assert.strictEqual(e.draft, true);
    assert.strictEqual(e.reason, null);
    assert.deepStrictEqual(e.source, { epic: 5, origin: 'release-check', ref: '#5/r3/R2' });
    assert.ok(L.validateLearning(e).ok);
});

test('newLearningEntry: 知らない出どころは manual にそろえる', () => {
    const e = L.newLearningEntry({ text: 't', source: { origin: 'evil<script>' } }, { nowMs: 0 });
    assert.strictEqual(e.source.origin, 'manual');
});

test('planDraftLearnings: 見た鍵・同じ呼び出しの中の重なり・鍵の無いものを除く', () => {
    const inputs = [
        { text: 'a', source: { origin: 'monitor-answer', ref: '1' } },
        { text: 'b', source: { origin: 'monitor-answer', ref: '1' } },
        { text: 'c', source: { origin: 'monitor-answer', ref: '2' } },
        { text: 'd', source: { origin: 'monitor-answer' } },
    ];
    const p = L.planDraftLearnings(inputs, ['monitor-answer:2']);
    assert.deepStrictEqual(p.add.map((x) => x.text), ['a']);
    assert.deepStrictEqual(p.keys, ['monitor-answer:1']);
    assert.strictEqual(p.skipped, 3);
});

test('countLearningsByOrigin: 出どころごとの件数（出どころの無い古い学びは manual）', () => {
    const rows = L.countLearningsByOrigin([
        { source: { origin: 'release-check' } }, { source: { origin: 'release-check' } }, { source: {} }, {},
        { source: { origin: 'address-review' } },
    ]);
    const map = Object.fromEntries(rows.map((r) => [r.origin, r.count]));
    assert.deepStrictEqual(map, { 'release-check': 2, manual: 2, 'address-review': 1 });
    assert.ok(rows.every((r) => typeof r.label === 'string' && r.label));
    // 件数の多い順
    assert.strictEqual(rows[0].count, 2);
});

test('draftsFromReleaseAnswer 1: 人間の回で NG にした観点は理由が無くても下書きにする', () => {
    const inputs = L.draftsFromReleaseAnswer({
        epic: 40, round: 3, human: true,
        points: [{ id: 'R1', title: '一覧が開く' }, { id: 'R2', title: '色が見やすい' }],
        results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '' }],
    });
    assert.strictEqual(inputs.length, 1);
    const i = inputs[0];
    assert.strictEqual(i.kind, 'persona');
    assert.strictEqual(i.draft, true);
    assert.strictEqual(i.reason, null);
    assert.deepStrictEqual(i.source.origin, 'release-check');
    assert.strictEqual(i.source.ref, '#40/r3/R2');
    assert.strictEqual(i.source.epic, 40);
    assert.match(i.text, /R2/);
    assert.match(i.text, /色が見やすい/);
});

test('draftsFromReleaseAnswer 1: AI の回の答えは下書きにしない', () => {
    const inputs = L.draftsFromReleaseAnswer({
        epic: 40, round: 1, human: false, results: [{ id: 'R2', verdict: 'ng', note: 'x' }],
    });
    assert.deepStrictEqual(inputs, []);
});

test('draftsFromReleaseAnswer 2: 決定待ちでおすすめと違う答えは decision-page の下書きにする', () => {
    const inputs = L.draftsFromReleaseAnswer({
        epic: 40, round: 3, human: true, results: [],
        decisions: [
            { id: 'D1', title: '色', choice: 'recommended', alternative: '', note: '' },
            { id: 'D2', title: '並び順', choice: 'alternative', alternative: '新しい順', note: '先生が探しやすい' },
            { id: 'D3', title: '文言', choice: 'comment', alternative: '', note: '相談したい' },
        ],
    });
    assert.deepStrictEqual(inputs.map((x) => x.source.ref), ['#40/r3/D2', '#40/r3/D3']);
    assert.ok(inputs.every((x) => x.source.origin === 'decision-page' && x.kind === 'intent' && x.draft));
    assert.strictEqual(inputs[0].reason, '先生が探しやすい');
    assert.match(inputs[0].source.answer, /新しい順/);
});

test('draftsFromReleaseAnswer: 人間のメモの秘密は伏せる', () => {
    const inputs = L.draftsFromReleaseAnswer({
        epic: 1, round: 2, human: true,
        results: [{ id: 'R1', verdict: 'ng', note: 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789 が出た' }],
    });
    assert.doesNotMatch(inputs[0].reason, /ghp_abcdefghijklmnopqrstuvwxyz0123456789/);
});

test('draftsFromMonitorAnswer 3: おすすめと違う選択肢だけを下書きにする', () => {
    const entry = {
        round: 2, phase: 'understand',
        questions: [
            { id: 'q1', text: 'どちらにする？', options: [{ key: 'a', label: 'A 案' }, { key: 'b', label: 'B 案' }], recommended: 'a' },
            { id: 'q2', text: 'もう一つ', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], recommended: 'a' },
            { id: 'q3', text: 'おすすめ無し', options: [{ key: 'a', label: 'A' }] },
            { id: 'q4', text: 'メモだけ', options: [{ key: 'a', label: 'A' }], recommended: 'a' },
        ],
    };
    const records = [
        { q: 'q1', key: 'b', label: 'B 案', note: '速いほうがよい' },
        { q: 'q2', key: 'a', label: 'A', note: null },
        { q: 'q3', key: 'a', label: 'A', note: null },
        { q: 'q4', key: null, label: null, note: '別の案にして' },
    ];
    const inputs = L.draftsFromMonitorAnswer(77, entry, records);
    assert.deepStrictEqual(inputs.map((x) => x.source.ref), ['#77/r2/q1', '#77/r2/q4']);
    const a = inputs[0];
    assert.strictEqual(a.source.origin, 'monitor-answer');
    assert.strictEqual(a.source.issue, 77);
    assert.strictEqual(a.source.recommendation, 'a A 案');
    assert.strictEqual(a.source.answer, 'b B 案');
    assert.strictEqual(a.reason, '速いほうがよい');
    assert.strictEqual(a.kind, 'intent');
    assert.ok(a.draft);
});

test('draftsFromMonitorAnswer 4: 判断の確かめで「合っている」以外は judgment-check の下書きにし、分野を鍵から取る', () => {
    const entry = {
        round: 1, origin: 'judgment-check',
        questions: [
            { id: 'j1', text: '「scratch-gui/fyi-skip」の AI の判断 3 件（迷ったもの・見送ったもの）。…', options: [{ key: 'a', label: 'AI の判断で合っている' }, { key: 'b', label: '人間なら別の案を選ぶ' }], recommended: 'a' },
            { id: 'j2', text: '「autopilot/naming」の AI の判断 3 件', options: [{ key: 'a', label: 'AI の判断で合っている' }], recommended: 'a' },
        ],
    };
    const inputs = L.draftsFromMonitorAnswer(90, entry, [
        { q: 'j1', key: 'b', label: '人間なら別の案を選ぶ', note: 'その見送りはまちがい' },
        { q: 'j2', key: 'a', label: 'AI の判断で合っている', note: null },
    ]);
    assert.strictEqual(inputs.length, 1);
    assert.strictEqual(inputs[0].source.origin, 'judgment-check');
    assert.deepStrictEqual(inputs[0].areas, ['scratch-gui']);
    assert.strictEqual(inputs[0].source.ref, '#90/r1/j1');
});

test('draftsFromResult 5: 結果の learningDrafts を address-review の下書きにする', () => {
    const inputs = L.draftsFromResult(55, {
        phase: 'address-review',
        learningDrafts: [
            { ref: 'review:123', text: '人間の指摘: 名前が分かりにくい。直した: 名前を変えた', areas: ['autopilot'] },
            { ref: 'bad ref!', text: 'x' },
            { ref: 'comment:9', text: '' },
        ],
    });
    assert.strictEqual(inputs.length, 1);
    assert.strictEqual(inputs[0].source.origin, 'address-review');
    assert.strictEqual(inputs[0].source.ref, '#55/review:123');
    assert.strictEqual(inputs[0].source.issue, 55);
    assert.deepStrictEqual(inputs[0].areas, ['autopilot']);
    assert.strictEqual(inputs[0].kind, 'review');
    assert.deepStrictEqual(L.draftsFromResult(55, { phase: 'implement' }), []);
});

test('validateResult: learningDrafts の形を確かめる', () => {
    const base = { issue: 1, phase: 'address-review', signal: 'done', summary: 's', hitl: false };
    assert.ok(validateResult({ ...base, learningDrafts: [{ ref: 'review:1', text: 't', areas: ['general'] }] }).ok);
    assert.ok(!validateResult({ ...base, learningDrafts: {} }).ok);
    assert.ok(!validateResult({ ...base, learningDrafts: [{ ref: 'review:1' }] }).ok);
    assert.ok(!validateResult({ ...base, learningDrafts: [{ ref: 'a b', text: 't' }] }).ok);
});

test('addDraftLearnings: ためて、同じ答えを 2 度ためない（学びを片づけたあとも）', () => {
    const root = tmpRoot();
    const input = { kind: 'intent', areas: ['general'], text: '下書き', draft: true, source: { origin: 'monitor-answer', ref: '#1/r1/q1' } };
    const r1 = LT.addDraftLearnings(root, [input], Date.parse('2026-12-22T00:00:00Z'));
    assert.strictEqual(r1.added.length, 1);
    const r2 = LT.addDraftLearnings(root, [input], Date.parse('2026-12-22T00:01:00Z'));
    assert.strictEqual(r2.added.length, 0);
    assert.strictEqual(r2.skipped, 1);
    // PR にして学びを消しても、見た鍵は残るので戻ってこない
    for (const e of LT.listLearnings(root)) fs.rmSync(path.join(root, L.LEARNINGS_DIR, `${e.id}.json`));
    const r3 = LT.addDraftLearnings(root, [input], Date.parse('2026-12-22T00:02:00Z'));
    assert.strictEqual(r3.added.length, 0);
    assert.strictEqual(LT.listLearnings(root).length, 0);
});

test('addDraftLearnings: 形の悪い入力は errors で返し、鍵を覚えない（もうためてある、と取り違えない）', () => {
    const root = tmpRoot();
    const bad = { kind: 'intent', areas: ['general'], text: '   ', draft: true, source: { origin: 'manual', ref: '#1/Q1' } };
    const r1 = LT.addDraftLearnings(root, [bad], Date.parse('2026-12-22T00:00:00Z'));
    assert.strictEqual(r1.added.length, 0);
    assert.strictEqual(r1.skipped, 0);
    assert.ok(r1.errors.length > 0);
    // 直せばためられる（鍵を覚えていない）
    const r2 = LT.addDraftLearnings(root, [{ ...bad, text: '直した' }], Date.parse('2026-12-22T00:01:00Z'));
    assert.strictEqual(r2.added.length, 1);
    assert.deepStrictEqual(r2.errors, []);
});

test('draftsFromReleaseAnswer 1: AI の回が上限で NG を残すこともあるので、「AI は OK にした」とは書かない', () => {
    const [i] = L.draftsFromReleaseAnswer({
        epic: 40, round: 5, human: true, points: [{ id: 'R1', title: 'x' }], results: [{ id: 'R1', verdict: 'ng', note: '' }],
    });
    assert.doesNotMatch(i.text, /OK にした/);
    assert.doesNotMatch(i.source.recommendation, /^OK/);
});

test('learningsResponse: 出どころごとの件数を返す', () => {
    const root = tmpRoot();
    LT.addDraftLearnings(root, [
        { text: 'a', source: { origin: 'release-check', ref: '1' } },
        { text: 'b', source: { origin: 'release-check', ref: '2' } },
        { text: 'c', source: { origin: 'address-review', ref: '3' } },
    ], 1000);
    LT.addLearning(root, { text: 'manual' }, 2000);
    const r = LT.learningsResponse({ repoRoot: root, now: () => 3000 }, {});
    const map = Object.fromEntries(r.byOrigin.map((x) => [x.origin, x.count]));
    assert.deepStrictEqual(map, { 'release-check': 2, 'address-review': 1, manual: 1 });
    assert.ok(r.entries.every((e) => typeof e.origin === 'string'));
});

test('recordMonitorAnswerDrafts / recordResultDrafts: 失敗しても投げない', () => {
    const logs = [];
    const r = LT.recordResultDrafts('/nonexistent/\0bad', 1, { learningDrafts: [{ ref: 'review:1', text: 't' }] }, 0, (m) => logs.push(m));
    assert.strictEqual(r.added.length, 0);
    assert.ok(logs.length >= 1);
});

// ---------------------------------------------------------------- つなぎ目
const rc = require('../src/release-check');
const { postReleasePageAnswer, recordReleaseDrafts } = require('../src/release-check-http');
const { createAnswerStore, answerOnce, recordHitlQuestions } = require('../src/monitor-answers');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };

test('postReleasePageAnswer: 人間の回の NG と決定待ちの別の案を下書きにため、AI の回はためない', async () => {
    const recorded = [];
    const deps = (round) => {
        const comments = [{ id: 7, body: [rc.releaseCheckMarker(round), '### R1. 開ける', '開けば OK'].join('\n'), user: bot }];
        return {
            readToken: async () => 'r', botToken: async () => 'b',
            listIssueComments: async () => comments,
            postIssueComment: async (repo, n, body) => { comments.push({ id: 8, body, user: bot }); },
            recordReleaseAnswerDrafts: (root, p) => recorded.push({ root, p }),
        };
    };
    const answer = (round) => ({
        status: 'submitted', round,
        results: [{ id: 'R1', verdict: 'ng', note: '開かない' }],
        decisions: [{ id: 'D1', title: '色', choice: 'alternative', alternative: '青' }],
    });
    const ctx = { cfg: { repo: 'o/r', repoRoot: '/repo', now: () => 1 }, log: () => {} };
    // round 5 は AI の回（上限 4 回）が終わったあとの人間の回
    await postReleasePageAnswer(ctx, { issue: 10, answer: answer(5) }, deps(5));
    assert.strictEqual(recorded.length, 1);
    assert.strictEqual(recorded[0].root, '/repo');
    const inputs = L.draftsFromReleaseAnswer(recorded[0].p);
    assert.deepStrictEqual(inputs.map((x) => x.source.ref), ['#10/r5/R1', '#10/r5/D1']);
    assert.match(inputs[0].text, /開ける/);
    // AI の回（round 1）・AI の答え（source=ai）・置き場が無いときはためない
    await postReleasePageAnswer(ctx, { issue: 10, answer: answer(1) }, deps(1));
    await postReleasePageAnswer(ctx, { issue: 10, answer: answer(5), source: 'ai' }, deps(5));
    await postReleasePageAnswer({ cfg: { repo: 'o/r' }, log: () => {} }, { issue: 10, answer: answer(5) }, deps(5));
    assert.strictEqual(recorded.length, 1);
});

test('recordReleaseDrafts: やり直しの AI の回（aiStartRound）の round はためない', () => {
    const recorded = [];
    const deps = { recordReleaseAnswerDrafts: (root, p) => recorded.push(p) };
    const ctx = { cfg: { repoRoot: '/repo', now: () => 1 }, log: () => {} };
    const n = { results: [{ id: 'R1', verdict: 'ng', note: '' }], decisions: [], source: 'page' };
    recordReleaseDrafts(ctx, { issue: 3, round: 6, view: { aiEndRound: null, aiStartRound: 5, check: { points: [] } }, n, ai: false }, deps);
    assert.strictEqual(recorded.length, 0);
    recordReleaseDrafts(ctx, { issue: 3, round: 2, view: { aiEndRound: 1, aiStartRound: 1, check: { points: [] } }, n, ai: false }, deps);
    assert.strictEqual(recorded.length, 1);
});

test('answerOnce: 答えを書けたら onAnswered に答えを渡す（失敗しても答えは通る）', async () => {
    const store = createAnswerStore();
    store.setQuestions(5, {
        phase: 'session', round: 1, origin: 'judgment-check',
        questions: [{ id: 'j1', text: '「autopilot/x」', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], recommended: 'a' }],
    });
    assert.strictEqual(store.get(5).origin, 'judgment-check');
    const seen = [];
    const ctx = {
        store, now: () => 1,
        onProceed: async () => ({ status: 200, body: {} }),
        onAnswered: (issue, entry, records) => { seen.push({ issue, origin: entry.origin, records }); throw new Error('boom'); },
    };
    const r = await answerOnce(ctx, { issue: 5, answers: [{ q: 'j1', key: 'b' }], proceed: true });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(seen.length, 1);
    assert.strictEqual(seen[0].origin, 'judgment-check');
    assert.strictEqual(seen[0].records[0].key, 'b');
});

test('recordHitlQuestions: 結果の learnOrigin を置き場の origin にする', async () => {
    const store = createAnswerStore();
    const ctx = { cfg: { repo: 'o/r' }, store, log: () => {} };
    const deps = { botToken: async () => 'b', readToken: async () => 'r', applyCommentPlans: async () => {} };
    await recordHitlQuestions(9, {
        signal: 'hitl', phase: 'session', reason: 'x', learnOrigin: 'judgment-check',
        questions: [{ id: 'j1', text: 't', options: [{ key: 'a', label: 'A' }], recommended: 'a' }],
    }, ctx, deps);
    assert.strictEqual(store.get(9).origin, 'judgment-check');
});
