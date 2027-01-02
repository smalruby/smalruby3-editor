'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { validateResult, normalizeResult, readResultFile, detectToken, TOKENS } = require('../src/contract');

test('validateResult: accepts a valid done payload', () => {
    const r = validateResult({
        issue: 760, phase: 'triage', signal: 'done', summary: 'ok',
        nextStatus: 'Backlog', nextAiStatus: null, hitl: false, size: 'middle', kind: 'Issue',
        createdSubIssues: [], prUrl: null,
    });
    assert.deepEqual(r, { ok: true, errors: [] });
});

test('validateResult: rejects bad signal', () => {
    const r = validateResult({ issue: 1, phase: 'triage', signal: 'nope', summary: 's' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some(e => e.includes('signal')));
});

test('validateResult: done requires boolean hitl and valid size/kind', () => {
    const r = validateResult({ issue: 1, phase: 'triage', signal: 'done', summary: 's', hitl: 'yes', size: 'huge', kind: 'X' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some(e => e.includes('hitl')));
    assert.ok(r.errors.some(e => e.includes('size')));
    assert.ok(r.errors.some(e => e.includes('kind')));
});

test('validateResult: done accepts subIssueSizes with valid sizes (#914)', () => {
    const r = validateResult({
        issue: 906, phase: 'decompose', signal: 'done', summary: 'ok', hitl: false,
        createdSubIssues: [910, 911], subIssueSizes: { 910: 'small', 911: 'middle' },
    });
    assert.deepEqual(r, { ok: true, errors: [] });
});

test('validateResult: done rejects subIssueSizes with an invalid size (#914)', () => {
    const r = validateResult({
        issue: 906, phase: 'decompose', signal: 'done', summary: 'ok', hitl: false,
        createdSubIssues: [910], subIssueSizes: { 910: 'huge' },
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some(e => e.includes('subIssueSizes')));
});

test('validateResult: done rejects subIssueSizes that is not an object (#914)', () => {
    const r = validateResult({
        issue: 906, phase: 'decompose', signal: 'done', summary: 'ok', hitl: false,
        createdSubIssues: [910], subIssueSizes: ['small'],
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some(e => e.includes('subIssueSizes')));
});

test('validateResult: hitl signal requires reason', () => {
    const r = validateResult({ issue: 1, phase: 'triage', signal: 'hitl', summary: 's' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some(e => e.includes('reason')));
});

test('validateResult: error signal requires error message', () => {
    const r = validateResult({ issue: 1, phase: 'triage', signal: 'error', summary: 's' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some(e => e.includes('error')));
});

test('readResultFile: parses and validates a file', () => {
    const p = path.join(os.tmpdir(), `autopilot-test-${process.pid}.json`);
    fs.writeFileSync(p, JSON.stringify({ issue: 5, phase: 'triage', signal: 'done', summary: 'x', hitl: false }));
    const r = readResultFile(p);
    fs.unlinkSync(p);
    assert.equal(r.ok, true);
    assert.equal(r.result.issue, 5);
});

test('normalizeResult: hitl without reason takes summary as the reason (#2632)', () => {
    const obj = { issue: 2621, phase: 'review', signal: 'hitl', summary: 'Bot のトークンが取れない', hitlKind: 'environment' };
    const n = normalizeResult(obj);
    assert.equal(n.reason, 'Bot のトークンが取れない');
    assert.equal(obj.reason, undefined, '入力は変えない');
    assert.equal(validateResult(n).ok, true);
    assert.equal(normalizeResult({ ...obj, reason: '' }).reason, 'Bot のトークンが取れない');
    assert.equal(normalizeResult({ ...obj, reason: '  ' }).reason, 'Bot のトークンが取れない');
});

test('normalizeResult: leaves other results as they are (#2632)', () => {
    const withReason = { issue: 1, phase: 'triage', signal: 'hitl', summary: 's', reason: 'r' };
    assert.equal(normalizeResult(withReason), withReason);
    const noSummary = { issue: 1, phase: 'triage', signal: 'hitl', summary: '' };
    assert.equal(normalizeResult(noSummary), noSummary);
    assert.equal(validateResult(normalizeResult(noSummary)).ok, false);
    const badReason = { issue: 1, phase: 'triage', signal: 'hitl', summary: 's', reason: 3 };
    assert.equal(normalizeResult(badReason), badReason);
    const done = { issue: 1, phase: 'triage', signal: 'done', summary: 's', hitl: false };
    assert.equal(normalizeResult(done), done);
    assert.equal(normalizeResult(null), null);
});

test('normalizeResult: decisions[].alternatives in another shape becomes strings (#4769)', () => {
    const d = (alternatives) => ({ kind: 'ai-decision', title: 't', alternatives });
    const obj = {
        issue: 4647, phase: 'implement', signal: 'done', summary: 's', hitl: false,
        decisions: [
            d(' 別の案 '),
            d([{ title: '案 B', desc: '影響: なし' }, { key: 'c', label: '案 C' }, '案 D', 3, {}, null, '  ']),
            d({ title: '案 E' }),
            d(5),
            d(['案 F']),
            { kind: 'question', title: 't' },
        ],
    };
    const n = normalizeResult(obj);
    assert.deepEqual(n.decisions.map((x) => x.alternatives), [
        ['別の案'], ['案 B — 影響: なし', '案 C', '案 D'], ['案 E'], [], ['案 F'], undefined,
    ]);
    assert.equal(obj.decisions[0].alternatives, ' 別の案 ', '入力は変えない');
    assert.equal(n.decisions[4], obj.decisions[4], '正しい形はそのまま');
    assert.deepEqual(validateResult(n), { ok: true, errors: [] });
});

test('normalizeResult: a hitl result gets both the reason and the alternatives (#4769)', () => {
    const n = normalizeResult({
        issue: 1, phase: 'review', signal: 'hitl', summary: 's', decisions: [{ kind: 'question', title: 't', alternatives: 'b' }],
    });
    assert.equal(n.reason, 's');
    assert.deepEqual(n.decisions[0].alternatives, ['b']);
});

test('normalizeResult: a wrong kind or title of a decision is still an error (#4769)', () => {
    const n = normalizeResult({
        issue: 1, phase: 'review', signal: 'done', summary: 's', hitl: false, decisions: [null, { kind: 'x', title: '', alternatives: 'b' }],
    });
    assert.equal(validateResult(n).errors.length, 3);
});

test('readResultFile: accepts hitl without reason by using summary (#2632)', () => {
    const p = path.join(os.tmpdir(), `autopilot-test-hitl-${process.pid}.json`);
    fs.writeFileSync(p, JSON.stringify({
        issue: 2621, phase: 'review', signal: 'hitl', hitlKind: 'environment',
        summary: 'Bot のトークンが取れないため、まとめコメントを書けない',
    }));
    const r = readResultFile(p);
    fs.unlinkSync(p);
    assert.equal(r.ok, true, r.errors.join('; '));
    assert.equal(r.result.reason, 'Bot のトークンが取れないため、まとめコメントを書けない');
});

// === #6240: 動かした Issue と段の書き忘れだけで、済んだ仕事を Blocked にしない ===
const readAs = (obj, run) => {
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ap-run-')), 'r.json');
    fs.writeFileSync(p, JSON.stringify(obj));
    return readResultFile(p, run);
};
const RUN = { issue: 6034, phase: 'release-check' };
const DONE = { signal: 'done', summary: 's', hitl: true };

test('readResultFile: 動かした Issue と段が分かれば、無い issue・phase を補って filled で知らせる（#6240）', () => {
    for (const [given, filled] of [
        [{ phase: 'release-check' }, ['issue']],
        [{ issue: 6034 }, ['phase']],
        [{}, ['issue', 'phase']],
        [{ issue: null, phase: null }, ['issue', 'phase']],
    ]) {
        const r = readAs({ ...DONE, ...given }, RUN);
        assert.deepEqual(r, { ok: true, result: { ...DONE, ...RUN }, errors: [], filled });
    }
    assert.deepEqual(readAs({ ...DONE, ...RUN }, RUN).filled, []);
});

test('readResultFile: issue・phase が動かしたものと違えば不正（#6240）', () => {
    for (const [given, re] of [
        [{ issue: 5786 }, /^issue must be 6034/],
        [{ issue: '6034' }, /^issue must be an integer/],
        [{ issue: 0 }, /^issue must be 6034/],
        [{ phase: 'review' }, /^phase must be release-check/],
        [{ phase: '' }, /^phase must be a non-empty string/],
        // 片方が無くても、もう片方が違えば不正
        [{ issue: 5786, phase: undefined }, /^issue must be 6034/],
    ]) {
        const r = readAs({ ...DONE, ...RUN, ...given }, RUN);
        assert.equal(r.ok, false, JSON.stringify(given));
        assert.equal(r.errors.length, 1, r.errors.join('; '));
        assert.match(r.errors[0], re);
    }
});

test('readResultFile: issue・phase と一緒にほかの欄も無ければ不正（#6240）', () => {
    assert.deepEqual(readAs({ summary: 's', hitl: true }, RUN).errors, ['signal must be one of done|hitl|error']);
    assert.deepEqual(readAs({ signal: 'done', hitl: true }, RUN).errors, ['summary must be a string']);
    assert.deepEqual(readAs({ signal: 'done', summary: 's' }, RUN).errors, ['done: hitl must be boolean']);
    assert.equal(readAs(null, RUN).ok, false);
    assert.equal(readAs([], RUN).ok, false);
});

test('readResultFile: 動かしたものを渡さなければ、無い issue・phase は補わない（#6240）', () => {
    assert.equal(readAs(DONE).errors.length, 2);
});

test('readResultFile: reports missing file', () => {
    const r = readResultFile('/no/such/file.json');
    assert.equal(r.ok, false);
});

test('detectToken: returns the last token seen', () => {
    assert.equal(detectToken('blah\nAUTOPILOT_DONE\n'), TOKENS.DONE);
    assert.equal(detectToken('AUTOPILOT_DONE then AUTOPILOT_HITL'), TOKENS.HITL);
    assert.equal(detectToken('nothing here'), null);
});

// ---- モニターで答える質問（signal=hitl の questions） ----

const hitlBase = { issue: 1, phase: 'triage', signal: 'hitl', summary: 's', reason: 'どちらにしますか' };
const goodQuestions = [
    {
        id: 'q1', text: 'どちらの案にしますか',
        options: [{ key: 'a', label: '案 A', desc: '速い' }, { key: 'b', label: '案 B' }],
        recommended: 'a',
        evaluation: { earlier: '無かった（探した言葉: 旗・始め方）', teacher: '口で指示する場所が変わると、授業の案内が通らない', student: '探すボタンが変わると、作品を動かせずに止まる',
            options: { a: 'いまの指示のまま動かせる', b: '別の始め方を教え直す' }, basis: '先生の口での指示が変わらないため', learned: '無い',
            humanOnly: '授業での使い方を変えるかどうかの選択のため' },
    },
    { id: 'q2', text: 'ログを置けましたか', options: [{ key: 'done', label: '置いた' }], request: 'ログはコンテナから取れない' },
];

test('validateResult: hitl accepts questions with options and recommended', () => {
    assert.deepEqual(validateResult({ ...hitlBase, questions: goodQuestions }), { ok: true, errors: [] });
});

test('validateResult: questions only with signal=hitl (no new signal)', () => {
    const r = validateResult({ issue: 1, phase: 'triage', signal: 'done', summary: 's', hitl: true, questions: goodQuestions });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('only when signal=hitl')));
});

test('validateResult: questions rejects bad ids, duplicate keys, unknown recommended', () => {
    const bad = (questions) => validateResult({ ...hitlBase, questions });
    assert.equal(bad([]).ok, false);
    assert.equal(bad([{ ...goodQuestions[0], id: 'q 1 -->' }]).ok, false);
    assert.equal(bad([goodQuestions[0], { ...goodQuestions[1], id: 'q1' }]).ok, false);
    assert.equal(bad([{ ...goodQuestions[0], options: [{ key: 'a', label: 'x' }, { key: 'a', label: 'y' }] }]).ok, false);
    assert.equal(bad([{ ...goodQuestions[0], recommended: 'z' }]).ok, false);
    assert.equal(bad([{ ...goodQuestions[0], options: [] }]).ok, false);
    assert.equal(bad([{ ...goodQuestions[0], text: ' ' }]).ok, false);
    assert.equal(bad([{ ...goodQuestions[0], options: [{ key: 'a', label: '' }] }]).ok, false);
    assert.equal(bad([{ ...goodQuestions[0], options: [{ key: 'a', label: 'x', desc: 3 }] }]).ok, false);
});

test('validateResult: 選択肢の recheck（Icebox に置き、N 日後に確かめ直す・#4299）', () => {
    const q = (recheck, extra = []) => [{ id: 'q1', text: '外のものを待ちます',
        options: [{ key: 'park', label: 'Icebox に置き、7 日後に確かめ直す', recheck }, { key: 'go', label: '進める' }, ...extra],
        recommended: 'park', evaluation: { ...goodQuestions[0].evaluation, options: { park: '新しい版が出てから直せる', go: '古い版のまま作り直す' } } }];
    assert.deepEqual(validateResult({ ...hitlBase, questions: q({ days: 7, what: 'tap の新しい版' }) }), { ok: true, errors: [] });
    assert.deepEqual(validateResult({ ...hitlBase, questions: q({ days: 90 }) }), { ok: true, errors: [] });
    const bad = (recheck, extra) => validateResult({ ...hitlBase, questions: q(recheck, extra) }).ok;
    assert.equal(bad({ days: 0 }), false);
    assert.equal(bad({ days: 91 }), false);
    assert.equal(bad({ days: 1.5 }), false);
    assert.equal(bad({ days: 7, what: '' }), false);
    assert.equal(bad({ days: 7, what: 'a\nb' }), false);
    assert.equal(bad({ days: 7, what: 'x'.repeat(501) }), false);
    assert.equal(bad('7'), false);
    // 1 問に確かめ直しの選択肢は 1 つまで（どの日にするかが割れない）
    assert.equal(bad({ days: 7 }, [{ key: 'park2', label: 'x', recheck: { days: 14 } }]), false);
});

test('normalizeResult: ストーリーの相談に選択肢が無ければ、モニターで答えられる質問を補う（#5391）', () => {
    for (const phase of ['implement', 'review', 'address-review']) {
        const obj = { issue: 5416, phase, signal: 'hitl', summary: 's', hitlKind: 'story', reason: 'S2 の「続きを作る」が、いまの保存のしかたではできない' };
        const n = normalizeResult(obj);
        assert.equal(validateResult(n).ok, true, JSON.stringify(validateResult(n).errors));
        assert.equal(n.questions.length, 1);
        assert.match(n.questions[0].text, /S2 の「続きを作る」が/);
        assert.deepEqual(n.questions[0].options.map((o) => o.key), ['keep', 'change']);
        assert.equal(n.questions[0].recommended, 'keep');
        assert.equal(obj.questions, undefined); // 入力は変えない
    }
});

test('normalizeResult: 質問があるとき・ほかの理由のときは、質問を補わない', () => {
    const base = { issue: 1, phase: 'review', signal: 'hitl', summary: 's', reason: 'r' };
    const questions = [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }] }];
    assert.equal(normalizeResult({ ...base, hitlKind: 'story', questions }).questions, questions);
    for (const hitlKind of ['environment', 'security', 'design', undefined]) {
        assert.equal(normalizeResult({ ...base, hitlKind }).questions, undefined);
    }
});
