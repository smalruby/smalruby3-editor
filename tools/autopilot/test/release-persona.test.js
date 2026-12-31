'use strict';
/**
 * release-persona.test.js — リリース確認の 2 回目からの観点に付けるペルソナの問いと、観点ごとの 3 つの観点の判定（#3418）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const rc = require('../src/release-check');
const rp = require('../src/release-page');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };

test('PERSONA_QUESTIONS: docs/personas の 3 つの観点の表（5 行 × 先生・生徒）をそろえて持つ', () => {
    assert.equal(rc.PERSONA_QUESTIONS.length, 10);
    const keys = new Set(rc.PERSONA_QUESTIONS.map((q) => q.key));
    assert.equal(keys.size, 10);
    for (const q of rc.PERSONA_QUESTIONS) {
        assert.ok(['teacher', 'student'].includes(q.who), q.key);
        assert.ok(rc.PERSONA_ASPECTS.some((a) => a.key === q.aspect), q.key);
        assert.ok(q.text.length > 10, q.key);
    }
    assert.deepEqual(rc.PERSONA_ASPECTS.map((a) => a.key), ['function', 'safety', 'usability']);
});

test('isPersonaRound: 2 回目から', () => {
    assert.equal(rc.isPersonaRound(1), false);
    assert.equal(rc.isPersonaRound(2), true);
    assert.equal(rc.isPersonaRound(3), true);
    assert.equal(rc.isPersonaRound(null), false);
});

test('personaQuestionLines ↔ parsePersonaQuestions: 選んだ問いを行にして読み戻せる', () => {
    const r = rc.personaQuestionLines(['understand-teacher', 'safety-student']);
    assert.equal(r.ok, true);
    assert.equal(r.lines.length, 2);
    assert.match(r.lines[0], /^- 問い（先生・操作性・分かる）: /);
    assert.match(r.lines[1], /^- 問い（生徒・安全性）: /);
    const qs = rc.parsePersonaQuestions(['- 開く: x', ...r.lines, '- OK: y'].join('\n'));
    assert.deepEqual(qs.map((q) => [q.who, q.aspect, q.label]), [['teacher', 'usability', '操作性・分かる'], ['student', 'safety', '安全性']]);
});

test('personaQuestionLines: 2〜4 つ・知っている問いだけ・重ねない', () => {
    assert.equal(rc.personaQuestionLines(['function-teacher']).ok, false, '1 つは少ない');
    assert.equal(rc.personaQuestionLines(['function-teacher', 'function-student', 'safety-teacher', 'safety-student', 'find-student']).ok, false, '5 つは多い');
    assert.equal(rc.personaQuestionLines(['function-teacher', 'nope']).ok, false);
    assert.equal(rc.personaQuestionLines(['function-teacher', 'function-teacher']).ok, false);
});

function checkBody(round, withQuestions) {
    const q = rc.personaQuestionLines(['function-teacher', 'understand-student']).lines;
    return [
        rc.releaseCheckMarker(round),
        `## 🚀 リリース確認（round ${round}）`,
        '',
        '### R1. 課題を作れる',
        '- 開く: /classroom',
        '- する: 課題を作る',
        '- OK: 一覧に出る',
        '- 出どころ: #1 の DoD',
        ...(withQuestions ? q : []),
        '',
        '### R2. 生徒が参加できる',
        '- 開く: /join',
        '- OK: 入れる',
        ...q,
    ].join('\n');
}

test('missingPersonaQuestions: round が 2 以上なら、問いの無い観点を返す（1 回目は問わない）', () => {
    const p2 = rc.parseReleaseCheckPoints(checkBody(2, false));
    assert.deepEqual(rc.missingPersonaQuestions(p2, 2), ['R1']);
    assert.deepEqual(rc.missingPersonaQuestions(rc.parseReleaseCheckPoints(checkBody(2, true)), 2), []);
    assert.deepEqual(rc.missingPersonaQuestions(rc.parseReleaseCheckPoints(checkBody(1, false)), 1), []);
});

test('normalizeReleaseReviewBody: 観点ごとの 3 つの観点の判定（aspects）を検証する', () => {
    const base = { issue: 10, round: 2 };
    const ok = rc.normalizeReleaseReviewBody({ ...base, results: [{ id: 'R1', verdict: 'ng', aspects: { function: 'ok', safety: 'ng', usability: 'na' } }] });
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.results[0].aspects, { function: 'ok', safety: 'ng', usability: 'na' });
    const none = rc.normalizeReleaseReviewBody({ ...base, results: [{ id: 'R1', verdict: 'ok' }] });
    assert.equal(none.ok, true);
    assert.equal('aspects' in none.results[0], false, '無いときは今までと同じ形');
    assert.equal(rc.normalizeReleaseReviewBody({ ...base, results: [{ id: 'R1', verdict: 'ok', aspects: { function: 'maybe' } }] }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ ...base, results: [{ id: 'R1', verdict: 'ok', aspects: { other: 'ok' } }] }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ ...base, results: [{ id: 'R1', verdict: 'ok', aspects: ['ok'] }] }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ ...base, results: [{ id: 'R1', verdict: 'ok', aspects: { safety: 'ng' } }] }).ok, false,
        'どれかの観点が NG なのに OK にはできない');
});

test('renderReleaseReviewComment ↔ parseReleaseReview: 観点の判定を書いて読み戻せる', () => {
    const results = [{ id: 'R1', verdict: 'ng', note: '名前を書かせる', aspects: { function: 'ok', safety: 'ng', usability: 'ok' } }, { id: 'R2', verdict: 'ok', note: '' }];
    const body = rc.renderReleaseReviewComment({ round: 2, results, comment: '' });
    assert.match(body, /\*\*R1\*\*: ❌ NG（機能性 ✅・安全性 ❌・操作性 ✅）/);
    assert.match(body, /\*\*R2\*\*: ✅ OK$/m);
    assert.deepEqual(rc.parseReleaseReview(body).results, results);
});

test('planReleaseResult: NG の観点に、NG になった 3 つの観点を添える', () => {
    const plan = rc.planReleaseResult({
        epic: 10, round: 2, points: [{ id: 'R1', title: '課題を作れる' }],
        review: { results: [{ id: 'R1', verdict: 'ng', note: '', aspects: { function: 'ok', safety: 'ng', usability: 'ng' } }], comment: '' },
    });
    assert.deepEqual(plan.create[0].ngAspects, ['安全性', '操作性']);
});

test('draftReleasePageData: 2 回目からは問いを観点ごとに分けて、判定する 3 つの観点を入れる', () => {
    const d2 = rp.draftReleasePageData({ epic: 10, comments: [{ id: 1, body: checkBody(2, true), user: bot }] });
    assert.equal(d2.schema, rp.RELEASE_PAGE_SCHEMA);
    assert.equal(d2.personaRound, true);
    assert.deepEqual(d2.aspects.map((a) => a.key), ['function', 'safety', 'usability']);
    assert.equal(d2.points[0].questions.length, 2);
    assert.equal(d2.points[0].questions[0].who, 'teacher');
    assert.doesNotMatch(d2.points[0].rest, /問い/, '問いは rest に残さない');
    const d1 = rp.draftReleasePageData({ epic: 10, comments: [{ id: 1, body: checkBody(1, true), user: bot }] });
    assert.equal(d1.personaRound, false);
    assert.equal(d1.aspects, null);
});

test('answerToReviewBody: 観点の判定をそのまま渡し、検証を通る', () => {
    const doc = { status: 'submitted', round: 2, results: [{ id: 'R1', verdict: 'ng', aspects: { function: 'ok', safety: 'ng', usability: 'ok' } }] };
    const body = rp.answerToReviewBody(doc, { issue: 10, round: 2 });
    const n = rc.normalizeReleaseReviewBody(body);
    assert.equal(n.ok, true);
    assert.deepEqual(n.results[0].aspects, { function: 'ok', safety: 'ng', usability: 'ok' });
});

test('テンプレートの verdictFromAspects は normalizeReleaseReviewBody が通す決まりで OK / NG を決める', () => {
    const fs = require('fs');
    const path = require('path');
    const vm = require('node:vm');
    const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', 'release-check', 'template.html'), 'utf8');
    const lines = tpl.split('\n');
    const start = lines.findIndex((l) => l.startsWith('function verdictFromAspects('));
    assert.ok(start >= 0, 'テンプレートに verdictFromAspects がある');
    const end = lines.findIndex((l, i) => i > start && l === '}');
    const ctx = { DATA: { aspects: rc.PERSONA_ASPECTS } };
    vm.runInNewContext(`${lines.slice(start, end + 1).join('\n')}\nthis.f = verdictFromAspects;`, ctx);
    assert.equal(ctx.f({ function: 'ok', safety: 'ok' }), null, '全部に答えるまでは決めない');
    assert.equal(ctx.f({ safety: 'ng' }), 'ng', 'どれかが NG なら NG');
    const all = { function: 'ok', safety: 'na', usability: 'ok' };
    assert.equal(ctx.f(all), 'ok');
    for (const as of [all, { function: 'ok', safety: 'ng', usability: 'ok' }]) {
        const n = rc.normalizeReleaseReviewBody({ issue: 1, round: 2, results: [{ id: 'R1', verdict: ctx.f(as), aspects: as }] });
        assert.equal(n.ok, true);
    }
});

test('PERSONA_QUESTIONS は docs/personas/README.md の「3 つの観点」の表と同じ文（出典の [n] を除く）', () => {
    const fs = require('fs');
    const path = require('path');
    const md = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'personas', 'README.md'), 'utf8');
    const sec = md.split(/^## 3 つの観点\s*$/m)[1].split(/^## /m)[0];
    const rows = sec.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*(観点|---)/.test(l));
    const strip = (s) => s.replace(/\s*\[\d+\]/g, '').trim();
    const fromDocs = [];
    for (const row of rows) {
        const [label, teacher, student] = row.split('|').slice(1, 4).map(strip);
        fromDocs.push([label, 'teacher', teacher], [label, 'student', student]);
    }
    assert.deepEqual(rc.PERSONA_QUESTIONS.map((q) => [q.label, q.who, q.text]), fromDocs);
});

test('normalizeReleaseReviewBody: 「今回は確かめない」（unverified）は OK の観点だけに付き、解決済みとは一緒にできない', () => {
    const n = (r) => rc.normalizeReleaseReviewBody({ issue: 10, round: 5, source: 'page', results: [{ id: 'R1', ...r }] });
    assert.deepEqual(n({ verdict: 'ok', unverified: true }).results, [{ id: 'R1', verdict: 'ok', note: '', unverified: true }]);
    assert.equal('unverified' in n({ verdict: 'ok' }).results[0], false, '無いときは今までと同じ形');
    assert.equal(n({ verdict: 'ng', unverified: true }).ok, false);
    assert.equal(n({ verdict: 'ok', unverified: true, resolved: true }).ok, false);
    assert.equal(n({ verdict: 'ok', unverified: 'yes' }).ok, false);
});

test('「今回は確かめない」は結果のコメントで OK と分けて数え、リリースを止めず、後回しにもしない', () => {
    const results = [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ok', note: '実機は見ない', unverified: true }];
    const body = rc.renderReleaseReviewComment({ round: 5, results, comment: '', source: 'page' });
    assert.match(body, /OK \*\*1\*\* \/ NG \*\*0\*\* \/ 確かめていない \*\*1\*\*/);
    assert.match(body, /\*\*R2\*\*: ⏭️ 今回は確かめない/);
    assert.deepEqual(rc.parseReleaseReview(body).results, results, '読み戻しても印が残る');
    const plan = rc.planReleaseResult({ epic: 10, round: 5, review: { results, comment: '', source: 'page' }, points: [], existingBodies: [] });
    assert.equal(plan.allOk, true);
    assert.deepEqual(plan.later, [], 'メモがあっても、後で直すものとして扱わない');
    assert.deepEqual(plan.unverified, [{ point: 'R2', title: 'R2', note: '実機は見ない' }]);
});
