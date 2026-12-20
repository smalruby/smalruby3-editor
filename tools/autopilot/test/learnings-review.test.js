'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/learnings');
const BENCH = require('./fixtures/learnings-review-benchmark.json');

const NOW = Date.parse('2026-12-20T00:00:00Z');

test('learningsReviewIssueTitle: docs(autopilot): の後ろは日本語', () => {
    assert.equal(L.learningsReviewIssueTitle(5), 'docs(autopilot): ためた学び 5 件を見直す');
});

test('learningIssueRefs: 本文・理由・問いと答えに出てくる番号を集める（L1 は #3139・#3138 も読む）', () => {
    const refs = L.learningIssueRefs(BENCH.entries[0]);
    for (const n of BENCH.expected.L1.mustRead) assert.ok(refs.includes(n), `#${n} を読む入口に入れる`);
    assert.ok(refs.includes(3638));
    assert.deepEqual(L.learningIssueRefs({ text: 'a&#39;b #12 x#5', source: {} }), [12], 'HTML の文字参照と語の途中は番号にしない');
});

test('learningsReviewIssueBody: 学びの一覧・もとの場面へのリンク・id の印を書き、印から id を読み戻せる', () => {
    const body = L.learningsReviewIssueBody(BENCH.entries, { repo: 'o/r' });
    assert.match(body, /\*\*L1\*\*/);
    assert.match(body, /\[#3139\]\(https:\/\/github\.com\/o\/r\/issues\/3139\)/);
    assert.deepEqual(L.parseLearningsReviewIds(body), BENCH.entries.map((e) => e.id));
    assert.equal(L.parseLearningsReviewIds('no marker'), null);
});

test('renderLearningsReviewWorkFile: 行の番号・いまの書く先・全体像の入口を並べる', () => {
    const md = L.renderLearningsReviewWorkFile(BENCH.entries, { issue: 9, round: 1, repo: 'o/r', url: null });
    assert.match(md, /## L1 — 20261218-000000Z-persona-l1/);
    assert.match(md, /docs\/personas\/README\.md/);
    assert.match(md, /#3139/);
    assert.match(md, /ページはまだ無い/);
    assert.match(L.renderLearningsReviewWorkFile(BENCH.entries, { issue: 9, round: 2, url: 'https://claude.ai/artifact/x' }), /同じ URL を直す/);
});

test('normalizeLearningsReviewPage: 直したほうがよい行を上に、G1 は最後（Q3 = a）', () => {
    const r = L.normalizeLearningsReviewPage(BENCH.page);
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.deepEqual(r.data.learnings.map((x) => x.id), ['L1', 'L2', 'L5', 'L3', 'L4', 'G1']);
    assert.equal(r.data.answerDoc, 'answers/round-1');
    assert.equal(r.data.schema, L.LEARNINGS_REVIEW_SCHEMA);
});

test('ベンチマーク: 期待する見立てで直したほうがよい行と、ずれの無い行が分かれる', () => {
    const rows = L.normalizeLearningsReviewPage(BENCH.page).data.learnings;
    for (const [id, exp] of Object.entries(BENCH.expected)) {
        assert.equal(rows.find((x) => x.id === id).needsFix, exp.needsFix, id);
    }
});

test('normalizeLearningsReviewPage: 書く先は docs/ の Markdown か null だけ・行の id の重複を断る', () => {
    const bad = JSON.parse(JSON.stringify(BENCH.page));
    bad.learnings[0].cands[0].target = '.claude/rules/x.md';
    bad.learnings[1].id = 'L1';
    const r = L.normalizeLearningsReviewPage(bad);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /target must be docs/.test(e)));
    assert.ok(r.errors.some((e) => /duplicate/.test(e)));
});

function answer(items, extra = {}) {
    return L.normalizeLearningsReviewAnswer({ status: 'submitted', round: 1, items, ...extra }, 1);
}
const page = L.normalizeLearningsReviewPage(BENCH.page).data;

test('normalizeLearningsReviewAnswer: 下書き・round 違いは null、知らない答えは捨てる', () => {
    assert.equal(L.normalizeLearningsReviewAnswer({ status: 'draft', round: 1, items: {} }, 1), null);
    assert.equal(L.normalizeLearningsReviewAnswer({ status: 'submitted', round: 2, items: {} }, 1), null);
    const a = answer({ L1: { choice: 'take', cand: '1' }, L2: { choice: 'hack' }, '../x': { choice: 'take' } });
    assert.deepEqual(Object.keys(a.items), ['L1']);
    assert.equal(a.items.L1.cand, 1);
});

test('learningsReviewNextStep: 送っていなければ待つ', () => {
    assert.equal(L.learningsReviewNextStep(null, page).next, 'wait');
});

test('learningsReviewNextStep: 「考え直して」が 1 つでもあれば見直す', () => {
    const all = Object.fromEntries(page.learnings.map((r) => [r.id, { choice: 'take' }]));
    const s = L.learningsReviewNextStep(answer({ ...all, L1: { choice: 'rethink', note: 'もう一度' } }), page);
    assert.equal(s.next, 'revise');
    assert.deepEqual(s.reconsider, ['L1']);
});

test('learningsReviewNextStep: 答えていない行・文の無い「直して採る」も見直しに回す', () => {
    const s = L.learningsReviewNextStep(answer({ L1: { choice: 'edit', text: '' } }), page);
    assert.equal(s.next, 'revise');
    assert.ok(s.missing.includes('L1') && s.missing.includes('L2'));
});

test('learningsReviewNextStep: 全部決まれば合意した文だけを PR に渡す（捨てる・書かないは片づける）', () => {
    const s = L.learningsReviewNextStep(answer({
        L1: { choice: 'take', cand: 0 },
        L2: { choice: 'take' }, // おすすめは「書かない」（target null）
        L3: { choice: 'edit', text: '直した文' },
        L4: { choice: 'drop' },
        L5: { choice: 'take' },
        G1: { choice: 'take', note: 'いいね' },
    }), page);
    assert.equal(s.next, 'pr');
    assert.deepEqual(s.agreed.map((a) => [a.row, a.target]), [
        ['L1', 'docs/personas/README.md'], ['L5', 'docs/personas/README.md'],
        ['L3', 'docs/autopilot/learned/scratch-gui.md'], ['G1', 'docs/autopilot/learned/general.md'],
    ]);
    assert.equal(s.agreed.find((a) => a.row === 'L3').text, '直した文');
    assert.deepEqual(s.dropped.sort(), ['20261218-000100Z-intent-l2', '20261218-000300Z-intent-l4']);
    assert.deepEqual(s.issues.map((i) => i.row), ['L5'], 'すでにある決まりを直す案は PR に入れず Issue にする');
});

test('normalizeAgreedLearnings: 見直しに入れた学びと docs/ の書く先だけを通す', () => {
    const ids = ['a'];
    const out = L.normalizeAgreedLearnings([
        { row: 'L1', learningId: 'a', target: 'docs/autopilot/learned/general.md', text: 'x' },
        { row: 'L2', learningId: 'zzz', target: 'docs/autopilot/learned/general.md', text: 'x' },
        { row: 'L3', learningId: 'a', target: 'tools/autopilot/src/x.js', text: 'x' },
        { row: 'G1', learningId: null, target: 'docs/autopilot/learned/general.md', text: 'g' },
        { row: 'L4', learningId: 'a', target: 'docs/autopilot/learned/general.md', text: '  ' },
    ], ids);
    assert.deepEqual(out.map((a) => a.row), ['L1', 'G1']);
});

test('renderAgreedLearningsWorkFile: 書く先ごとに合意した文だけを並べ、Closes を書くよう伝える', () => {
    const s = L.learningsReviewNextStep(answer(Object.fromEntries(page.learnings.map((r) => [r.id, { choice: 'take' }]))), page);
    const md = L.renderAgreedLearningsWorkFile(s.agreed, { issue: 9999, url: 'https://claude.ai/artifact/x', repo: 'o/r', entries: BENCH.entries });
    assert.match(md, /Closes #9999/);
    assert.match(md, /## `docs\/personas\/README\.md`/);
    assert.doesNotMatch(md, /learned には書かない/, '書かない候補は載せない');
    assert.match(md, /\[#3139\]/);
});

test('learningsPrPlan: 見直しの途中は次の見直しを作らず、そこに入れた学びを数えない', () => {
    const e = (id) => ({ id, kind: 'intent', areas: ['general'], text: id, createdAt: '2026-12-19T00:00:00Z' });
    const entries = ['a', 'b', 'c', 'd', 'e', 'f'].map(e);
    const p = L.learningsPrPlan(entries, { nowMs: NOW, review: { issue: 9, ids: ['a', 'b', 'c', 'd', 'e'], stage: 'waiting' } });
    assert.equal(p.ready, false);
    assert.equal(p.count, 1);
    assert.match(p.reason, /見直し #9 の途中/);
});

test('learningsAction: 見直しの段ごとの操作', () => {
    assert.match(L.learningsAction({ plan: { ready: true, count: 5 }, pr: null }).label, /見直して PR にする/);
    assert.equal(L.learningsAction({ plan: {}, pr: null, reviewing: true }).action, 'reviewing');
    const w = L.learningsAction({ plan: {}, pr: null, review: { issue: 9, stage: 'waiting', url: 'https://claude.ai/artifact/x' } });
    assert.equal(w.action, 'review-continue');
    assert.match(w.label, /#9/);
    assert.equal(L.learningsAction({ plan: {}, pr: null, review: { issue: 9, stage: 'pr' } }).action, 'review-pr');
    assert.equal(L.learningsAction({ plan: {}, pr: { number: 3 }, review: { issue: 9, stage: 'pr' } }).action, 'merge');
});

const isUrl = (u) => /^https:\/\/claude\.ai\/artifact\/[\w-]+$/.test(u);
const rec0 = { issue: 9, ids: ['20261218-000000Z-persona-l1'], key: 'learnings-review-9', stage: 'reviewing', round: 1, url: null };

test('planLearningsReviewOutcome: 下書きは URL を受けて待ち、Issue に URL を書く', () => {
    const o = L.planLearningsReviewOutcome(rec0, { ok: true, result: { signal: 'done', next: 'drafted', artifactUrl: 'https://claude.ai/artifact/abc' } },
        { mode: 'draft', now: NOW, isArtifactUrl: isUrl });
    assert.equal(o.action, 'comment');
    assert.equal(o.rec.stage, 'waiting');
    assert.equal(o.rec.url, 'https://claude.ai/artifact/abc');
    assert.match(o.comment, /autopilot-learnings-review-page round=1/);
});

test('planLearningsReviewOutcome: 見直しは同じ URL のまま round を進める', () => {
    const rec = { ...rec0, stage: 'reviewing', url: 'https://claude.ai/artifact/abc' };
    const o = L.planLearningsReviewOutcome(rec, { ok: true, result: { signal: 'done', next: 'revise', artifactUrl: 'https://claude.ai/artifact/zzz' } },
        { mode: 'answers', now: NOW, isArtifactUrl: isUrl });
    assert.equal(o.rec.url, 'https://claude.ai/artifact/abc');
    assert.equal(o.rec.round, 2);
    assert.match(o.comment, /round=2/);
});

test('planLearningsReviewOutcome: 合意した文があれば PR、無ければ閉じる。失敗は前の段に戻す', () => {
    const rec = { ...rec0, url: 'https://claude.ai/artifact/abc' };
    const ctx = { mode: 'answers', now: NOW, isArtifactUrl: isUrl };
    const pr = L.planLearningsReviewOutcome(rec, { ok: true, result: { signal: 'done', next: 'pr',
        agreed: [{ row: 'L1', learningId: rec.ids[0], target: 'docs/personas/README.md', text: 'x' }] } }, ctx);
    assert.equal(pr.action, 'pr');
    assert.equal(pr.rec.agreed.length, 1);
    assert.equal(L.planLearningsReviewOutcome(rec, { ok: true, result: { signal: 'done', next: 'pr', agreed: [] } }, ctx).action, 'close');
    assert.equal(L.planLearningsReviewOutcome(rec, { ok: false, reason: 'boom' }, ctx).rec.stage, 'waiting');
    assert.equal(L.planLearningsReviewOutcome(rec0, { ok: true, result: { signal: 'done', next: 'drafted' } }, { ...ctx, mode: 'draft' }).rec.stage, 'redo');
    assert.equal(L.learningsAction({ plan: {}, pr: null, review: { issue: 9, stage: 'redo' } }).action, 'review-redo');
});

test('learningsAction: daemon が見直しの途中で止まっても（reviewing・close のまま）続けられる', () => {
    const cont = L.learningsAction({ plan: {}, pr: null, review: { issue: 9, stage: 'reviewing', url: 'https://claude.ai/artifact/x' } });
    assert.equal(cont.action, 'review-continue');
    assert.equal(L.learningsAction({ plan: {}, pr: null, review: { issue: 9, stage: 'reviewing', url: null } }).action, 'review-redo');
    assert.equal(L.learningsAction({ plan: {}, pr: null, review: { issue: 9, stage: 'close', url: 'https://claude.ai/artifact/x' } }).action, 'review-continue');
    assert.equal(L.learningsAction({ plan: {}, pr: null, reviewing: true, review: { issue: 9, stage: 'reviewing' } }).action, 'reviewing');
});

test('learningsReviewMode: ページが無い・やり直しなら draft、ページがあれば answers', () => {
    assert.equal(L.learningsReviewMode({ stage: 'redo', url: 'https://claude.ai/artifact/x' }), 'draft');
    assert.equal(L.learningsReviewMode({ stage: 'reviewing', url: null }), 'draft');
    assert.equal(L.learningsReviewMode({ stage: 'waiting', url: 'https://claude.ai/artifact/x' }), 'answers');
    assert.equal(L.learningsReviewMode({ stage: 'reviewing', url: 'https://claude.ai/artifact/x' }), 'answers');
});

test('LEARNINGS_REVIEW_TARGET_RE: docs/ の外へ出るパス（..）を断る', () => {
    assert.ok(L.LEARNINGS_REVIEW_TARGET_RE.test('docs/autopilot/learned/general.md'));
    assert.ok(!L.LEARNINGS_REVIEW_TARGET_RE.test('docs/../.claude/rules/x.md'));
    assert.ok(!L.LEARNINGS_REVIEW_TARGET_RE.test('docs/a/../../tools/x.md'));
    assert.ok(!L.LEARNINGS_REVIEW_TARGET_RE.test('docs/..md'));
    assert.deepEqual(L.normalizeAgreedLearnings([{ row: 'L1', learningId: 'a', target: 'docs/../.claude/x.md', text: 'x' }], ['a']), []);
});

test('テンプレート: 番号のリンクは HTML の文字参照（&#39;）を壊さない', () => {
    const fs = require('fs');
    const path = require('path');
    const html = fs.readFileSync(path.join(__dirname, '..', 'templates', 'learnings-review', 'template.html'), 'utf8');
    const src = /const link=(s=>[^\n]*?\);)\n/.exec(html);
    assert.ok(src, 'link の定義が見つかる');
    // eslint-disable-next-line no-new-func
    const link = new Function('repo', `return ${src[1].replace(/;$/, '')}`)('o/r');
    const out = link('it&#39;s #12 と PR #34');
    assert.match(out, /it&#39;s /);
    assert.match(out, /href="https:\/\/github\.com\/o\/r\/issues\/12">#12</);
    assert.match(out, />PR #34</);
});
