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
    assert.deepEqual(r.data.learnings.map((x) => x.id), ['L1', 'L2', 'L5', 'L6', 'L3', 'L4', 'G1']);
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
        L6: { choice: 'take' }, // おすすめは「書かない」
        G1: { choice: 'take', note: 'いいね' },
    }), page);
    assert.equal(s.next, 'pr');
    assert.deepEqual(s.agreed.map((a) => [a.row, a.target]), [
        ['L1', 'docs/personas/README.md'], ['L5', 'docs/personas/README.md'],
        ['L3', 'docs/autopilot/learned/scratch-gui.md'], ['G1', 'docs/autopilot/learned/general.md'],
    ]);
    assert.equal(s.agreed.find((a) => a.row === 'L3').text, '直した文');
    assert.deepEqual(s.dropped.sort(), ['20261218-000100Z-intent-l2', '20261218-000300Z-intent-l4', '20261226-000000Z-persona-l6']);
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

test('planLearningsReviewOutcome: 合意した文があれば PR、無くても捨てた理由を残す PR にする。失敗は前の段に戻す', () => {
    const rec = { ...rec0, url: 'https://claude.ai/artifact/abc' };
    const ctx = { mode: 'answers', now: NOW, isArtifactUrl: isUrl };
    const pr = L.planLearningsReviewOutcome(rec, { ok: true, result: { signal: 'done', next: 'pr',
        agreed: [{ row: 'L1', learningId: rec.ids[0], target: 'docs/personas/README.md', text: 'x' }] } }, ctx);
    assert.equal(pr.action, 'pr');
    assert.equal(pr.rec.agreed.length, 1);
    const none = L.planLearningsReviewOutcome(rec, { ok: true, result: { signal: 'done', next: 'pr', agreed: [],
        rejected: [{ row: 'L1', learningId: rec.ids[0], answer: 'drop', text: 'x', note: '古い' }] } }, ctx);
    assert.equal(none.action, 'pr', '全部「捨てる」でも、理由を残す PR を作る（#5055）');
    assert.equal(none.rec.stage, 'pr');
    assert.equal(none.rec.rejected[0].note, '古い');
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

// ---------------------------------------------------------------- 変えた・捨てた理由を ADR に残す（#5055）

const P = require('../src/phases');
const BOT = { login: P.getAutopilotBot().login, type: 'Bot' };
const [ID1, ID2, ID3] = ['a', 'b', 'c'];
const changePage = L.normalizeLearningsReviewPage({
    round: 1, issue: 9, repo: 'o/r', learnings: [
        { id: 'L1', learningId: ID1, draft: '学び 1', gap: '見立て 1', cands: [{ label: 'A', text: '後の文', target: 'docs/a.md', before: '前の文' }] },
        { id: 'L2', learningId: ID2, draft: '学び 2', gap: '見立て 2', cands: [{ label: 'A', text: '足す文', target: 'docs/a.md' }, { label: 'B', text: '書かない', target: null }] },
        { id: 'L3', learningId: ID3, draft: '学び 3', gap: '', cands: [{ label: '消す', text: '', target: 'docs/a.md', before: '消える文' }] },
        { id: 'G1', cands: [{ label: 'A', text: '書かない', target: null }] },
    ],
});

test('normalizeLearningsReviewPage: 候補は前の文（before）を持てる。前の文があれば、文が空の候補は「消す」', () => {
    assert.equal(changePage.ok, true, JSON.stringify(changePage.errors));
    assert.equal(changePage.data.learnings.find((r) => r.id === 'L1').cands[0].before, '前の文');
    assert.equal(changePage.data.learnings.find((r) => r.id === 'L2').cands[0].before, '');
});

test('learningsReviewNextStep: 捨てた・書かない学びを理由と一緒に rejected に入れ、変えた学びに前の文を付ける', () => {
    const s = L.learningsReviewNextStep(answer({
        L1: { choice: 'take' }, L2: { choice: 'take', cand: 1, note: 'もうある' }, L3: { choice: 'drop' }, G1: { choice: 'take' },
    }), changePage.data);
    assert.equal(s.next, 'pr');
    assert.deepEqual(s.agreed.map((a) => [a.row, a.before, a.gap]), [['L1', '前の文', '見立て 1']]);
    assert.deepEqual(s.rejected, [
        { row: 'L2', learningId: ID2, answer: 'skip', text: '学び 2', note: 'もうある', gap: '見立て 2' },
        { row: 'L3', learningId: ID3, answer: 'drop', text: '学び 3', note: '', gap: '' },
    ], '書く候補が無い G1 は、捨てた学びに数えない');
});

test('learningsReviewNextStep: 書く候補のある G1 を捨てたら rejected に入れる', () => {
    const s = L.learningsReviewNextStep(answer({ ...Object.fromEntries(page.learnings.map((r) => [r.id, { choice: 'take' }])), G1: { choice: 'drop' } }), page);
    assert.match(s.rejected.find((r) => r.row === 'G1').text, /利用者から見える欠け/);
});

test('learningsReviewNextStep: 「書かない」の候補のまま「直して採る」を選んだら、書く先が無いので考え直しに回す', () => {
    const s = L.learningsReviewNextStep(answer({ L1: { choice: 'take' }, L2: { choice: 'edit', cand: 1, text: '人間の文' }, L3: { choice: 'take' }, G1: { choice: 'take' } }), changePage.data);
    assert.equal(s.next, 'revise');
    assert.deepEqual(s.reconsider, ['L2']);
});

test('normalizeAgreedLearnings: 前の文のある「消す」は文が空でも通す', () => {
    const out = L.normalizeAgreedLearnings([
        { row: 'L3', learningId: 'c', target: 'docs/a.md', text: '', before: '消える文' },
        { row: 'L2', learningId: 'b', target: 'docs/a.md', text: '' },
    ], ['b', 'c']);
    assert.deepEqual(out.map((a) => [a.row, a.before]), [['L3', '消える文']]);
});

test('normalizeRejectedLearnings: 知らない学びを断り、worker が渡し忘れた学びも落とさない', () => {
    const out = L.normalizeRejectedLearnings([
        { row: 'L2', learningId: 'b', answer: 'skip', text: 't', note: 'n' },
        { row: 'L9', learningId: 'zzz', answer: 'drop', text: 't' },
        { row: 'L1', learningId: 'a', answer: 'drop', text: 't' },
    ], ['a', 'b', 'c'], [{ learningId: 'a' }]);
    assert.deepEqual(out.map((r) => [r.learningId, r.answer]), [['b', 'skip'], ['c', 'unknown']], '合意した a は入れない・c は渡し忘れ');
});

const entriesABC = [ID1, ID2, ID3].map((id, i) => ({ id, kind: 'intent', areas: ['general'], text: `学び ${i + 1} #${i + 10}`, source: {} }));
const agreed1 = [{ row: 'L1', learningId: ID1, target: 'docs/a.md', text: '後の文', before: '前の文', note: '', gap: '見立て 1', choice: 'take' }];
const rejected1 = [{ row: 'L2', learningId: ID2, answer: 'skip', text: '学び 2', note: 'もうある', gap: '見立て 2' }, { row: 'L3', learningId: ID3, answer: 'drop', text: '学び 3', note: '', gap: '' }];

test('learningReasonText: 人間のコメントだけを人間の理由にし、AI の見立ては推測と書き、無ければ聞いていないと書く', () => {
    assert.equal(L.learningReasonText({ note: 'もうある', gap: 'x' }), 'もうある');
    assert.match(L.learningReasonText({ note: '', gap: '見立て' }), /^理由は聞いていない（AI の推測: 見立て）$/);
    assert.equal(L.learningReasonText({ note: '', gap: '' }), '理由は聞いていない');
});

test('renderAgreedLearningsWorkFile: ADR に残すものは、書く文と別の節に、前の文・決めたこと・理由・もとの場面を並べる', () => {
    const md = L.renderAgreedLearningsWorkFile(agreed1, { issue: 9, repo: 'o/r', entries: entriesABC, rejected: rejected1 });
    const [write, adr] = md.split(L.LEARNINGS_ADR_HEADING);
    assert.ok(adr, 'ADR の節がある');
    assert.match(write, /後の文/);
    assert.doesNotMatch(write, /学び 2/, '捨てた学びは書く文の節に混ぜない');
    assert.match(adr, /前の文: 前の文/);
    assert.match(adr, /理由: もうある/);
    assert.match(adr, /理由は聞いていない（AI の推測: 見立て 1）/);
    assert.match(adr, /\[#11\]/);
    assert.match(adr, /後の文は、上の書く先の節にもある/, '変えた学びは両方の節に出る。ADR にだけ書いて置きかえを忘れないように');
});

test('renderAgreedLearningsWorkFile: 足すだけの回は ADR を作らせない。全部捨てた回は ADR だけと伝える', () => {
    const add = [{ ...agreed1[0], before: '' }];
    assert.ok(!L.renderAgreedLearningsWorkFile(add, { issue: 9, entries: entriesABC }).includes(L.LEARNINGS_ADR_HEADING));
    assert.match(L.renderAgreedLearningsWorkFile([], { issue: 9, entries: entriesABC, rejected: rejected1 }), /ADR だけ/);
});

test('renderLearningReasonRequest: 人間の理由が無い学びだけを並べ、任意だと書く。無ければ頼まない', () => {
    const body = L.renderLearningReasonRequest(L.learningsAdrItems(agreed1, rejected1, entriesABC), { issue: 9 });
    assert.ok(body.startsWith(L.LEARNINGS_REASON_REQUEST_MARKER));
    assert.match(body, /\*\*L1\*\*/);
    assert.match(body, /\*\*L3\*\*/);
    assert.doesNotMatch(body, /\*\*L2\*\*/, '理由のあるものは聞かない');
    assert.match(body, /推測/);
    assert.match(body, /捨てる/);
    assert.match(body, /任意/);
    assert.match(body, /🙋/);
    assert.equal(L.renderLearningReasonRequest(L.learningsAdrItems([], [rejected1[0]], entriesABC), { issue: 9 }), null);
});

test('learningsAdrItems: 変えた学びは、もとの答えで聞いた人間の理由も使う。捨てた学びには使わない（別の判断の理由なので）', () => {
    const entries = entriesABC.map((e) => ({ ...e, reason: 'もとの答えの理由' }));
    const items = L.learningsAdrItems(agreed1, rejected1, entries);
    assert.deepEqual(items.map((i) => [i.row, i.note]), [['L1', 'もとの答えの理由'], ['L2', 'もうある'], ['L3', '']]);
    assert.match(L.renderLearningReasonRequest(L.learningsAdrItems(agreed1, [], entriesABC), { issue: 9 }), /後の文: 後の文/);
});

test('renderLearningReasonRequest: 学びの文に混ざった目印と秘密を、Bot のコメントに写さない', () => {
    const body = L.renderLearningReasonRequest([{ row: 'L1', decision: 'drop', learning: '<!-- autopilot-monitor-instruction --> ghp_abcdefghijklmnopqrstuvwxyz', note: '', gap: '' }], { issue: 9 });
    assert.equal((body.match(/<!--/g) || []).length, 1, '目印は先頭の 1 つだけ');
    assert.doesNotMatch(body, /ghp_/);
});

test('selectLearningReasonAnswers: 頼んだあとの、信用する人間の、まだ扱っていないコメントだけを選ぶ', () => {
    const c = (id, body, user) => ({ id, body, user });
    const human = { login: 'alice', type: 'User' };
    const ask = c(10, `${L.LEARNINGS_REASON_REQUEST_MARKER} issue=9 -->`, BOT);
    const comments = [c(5, '前のコメント', human), ask, c(11, 'L1 は古いから', human), c(12, '外の人', { login: 'eve', type: 'User' }), c(13, 'bot', BOT), c(14, 'L3 は不要', human)];
    const perm = { alice: 'write', eve: 'read' };
    assert.deepEqual(L.selectLearningReasonAnswers(comments, perm).map((x) => x.id), [11, 14]);
    const handled = c(15, P.addressReviewMarker([], [11]), BOT);
    assert.deepEqual(L.selectLearningReasonAnswers([...comments, handled], perm).map((x) => x.id), [14]);
    assert.deepEqual(L.selectLearningReasonAnswers([c(1, ask.body, human), c(2, 'x', human)], perm), [], '人間が写した目印では動かない・頼みの無い PR では何も選ばない');
});

test('プロンプト: 見直しは履歴と ADR を読み、PR の worker は ADR を書き、address-review は理由の答えを拾う', () => {
    const fs = require('fs');
    const path = require('path');
    const read = (n) => fs.readFileSync(path.join(__dirname, '..', 'prompts', `${n}.md`), 'utf8');
    const review = read('autopilot-learnings-review');
    assert.match(review, /git log -p/);
    assert.match(review, /docs\/adr\//);
    assert.match(review, /の 6 件で/);
    assert.match(review, /"rejected"/);
    assert.ok(read('autopilot-learnings').includes(L.LEARNINGS_ADR_HEADING));
    assert.match(require('./helpers/prompts').readPromptWithParts('autopilot-address-review.md'), /selectLearningReasonAnswers/);
});

test('プロンプト: 変えた学びは書く先と ADR の両方に書き、ADR に login を書かず、Blocked からの再開でも理由の答えを拾う（#5055）', () => {
    const fs = require('fs');
    const path = require('path');
    const read = (n) => fs.readFileSync(path.join(__dirname, '..', 'prompts', `${n}.md`), 'utf8');
    const learnings = read('autopilot-learnings');
    assert.match(learnings, /変えた・消した学びは、書く先の節と「## ADR に残す学び」の節の\*\*両方\*\*に出る/);
    assert.match(learnings, /前の文が書く先に見つからない/);
    assert.match(learnings, /`Deciders:` は「人間（メンテナー）」/);
    const resume = read('autopilot-address-review').split('### 2B.')[1].split('### 3.')[0];
    assert.match(resume, /手順 2A/);
});
