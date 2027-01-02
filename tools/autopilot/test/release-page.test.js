'use strict';
/**
 * release-page.test.js — リリース確認の確認ページ（artifact・#2474）の下書き・描画・答えの読み取り・URL の状態。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const rp = require('../src/release-page');
const rc = require('../src/release-check');
const { renderEpicDecisionsComment, normalizeDecision } = require('../src/epic-flow');
const { scriptsOf } = require('./helpers/page-script');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };

/**
 * AI の回の確認の結果（#3911）。ngs[i] は round i+1 の NG の数。観点・結果・受けたことの 3 つのコメントを並べる。
 * 最後の round の NG が 0 なら、そこで AI の回が終わる（次の round から人間の回）。
 */
const aiRounds = (ngs) => ngs.flatMap((ng, i) => [
    rc.releaseCheckMarker(i + 1),
    rc.renderReleaseReviewComment({ round: i + 1, results: Array.from({ length: Math.max(1, ng) }, (_, k) => ({ id: `R${k + 1}`, verdict: ng ? 'ng' : 'ok' })), comment: '', source: 'ai' }),
    rc.releaseResultMarker(i + 1),
]).map((body, k) => ({ id: 9000 + k, body, user: bot }));
const CHECK = [
    rc.releaseCheckMarker(2),
    '## 🚀 リリース確認（round 2）',
    '',
    '**プレビュー**: https://preview.smalruby.app/topic-x/',
    '',
    '### R1. 例題を動かせる',
    '- 開く: プレビューの Ruby タブ',
    '- する: 例題を選んで実行',
    '- OK: 出力が出る',
    '- 出どころ: #12 の DoD',
    '補足の行',
    '',
    '### R2. 行番号',
    '- OK: 行番号が残る',
].join('\n');
const DECISIONS = renderEpicDecisionsComment([
    normalizeDecision({ kind: 'not-adopted', issue: 12, pr: 34, title: '色を変える指摘', recommendation: '今のまま', alternatives: ['濃くする'] }),
    normalizeDecision({ kind: 'question', issue: 13, title: '添字の始まり', recommendation: '0 から', alternatives: ['1 から', '設定にする'] }),
]);
const COMMENTS = [
    { id: 1, body: DECISIONS, user: bot },
    { id: 2, body: CHECK.replace('round=2', 'round=1').replace('R1. 例題', 'R1. 古い'), user: bot },
    { id: 3, body: CHECK, user: bot },
];

test('draftReleasePageData: いちばん新しい観点と決定待ちからページのデータを作る', () => {
    const d = rp.draftReleasePageData({
        epic: 10, title: 'EPIC: 日本語モード', repo: 'o/r', comments: COMMENTS, prNumber: 99, generatedAt: '2026-11-26T03:00:00Z',
    });
    assert.equal(d.schema, rp.RELEASE_PAGE_SCHEMA);
    assert.equal(d.round, 2);
    assert.equal(d.previewUrl, 'https://preview.smalruby.app/topic-x/');
    assert.equal(d.prUrl, 'https://github.com/o/r/pull/99');
    assert.equal(d.trackerUrl, 'https://github.com/o/r/issues/10');
    assert.equal(d.checkUrl, 'https://github.com/o/r/issues/10#issuecomment-3');
    assert.equal(d.answerDoc, 'answers/round-2');
    assert.equal(d.shotsDoc, 'shots/round-2');
    assert.deepEqual(d.points[0], {
        id: 'R1', title: '例題を動かせる', open: 'プレビューの Ruby タブ', do: '例題を選んで実行', ok: '出力が出る',
        source: '#12 の DoD', agreed: '', look: '', files: '', rest: '補足の行', carriedFrom: null, resolved: false, needsReal: '', questions: [],
        sig: d.points[0].sig, before: null, carriedVersion: null,
    });
    assert.match(d.points[0].sig, /^[0-9a-f]{8}$/);
    assert.equal(d.version, null);
    assert.equal(d.points[1].ok, '行番号が残る');
    assert.deepEqual(d.decisions.map((x) => [x.id, x.kind, x.title, x.recommendation]), [
        ['D1', 'not-adopted', '色を変える指摘', '今のまま'],
        ['D2', 'question', '添字の始まり', '0 から'],
    ]);
    assert.equal(d.decisions[0].kindLabel, '採用しなかった指摘');
    assert.equal(d.decisions[0].prUrl, 'https://github.com/o/r/pull/34');
    assert.deepEqual(d.decisions[1].alternatives, ['1 から', '設定にする']);
    assert.deepEqual(d.decisions.map((x) => x.tier), ['any', 'any'], '採らなかった指摘も、レビューの質問も記録だけ（閉じる・#5391）');
});

test('decisionTier: 決めきれなかったもの・観点で聞いているものを先に、採らなかった指摘と決めたものはおまかせ（#3911）', () => {
    const asked = rp.decisionIdsInPoints([{ rest: '人間の判断: D5 と D12 を見てください（D1x は番号でない）' }, { rest: '' }, {}]);
    assert.deepEqual([...asked].sort(), ['D12', 'D5']);
    assert.equal(rp.decisionTier({ id: 'D1', kind: 'diverge' }, asked), 'now');
    for (const kind of ['question', 'follow-up', 'as-agreed']) assert.equal(rp.decisionTier({ id: 'D2', kind }, asked), 'any', kind);
    assert.equal(rp.decisionTier({ id: 'D5', kind: 'ai-decision' }, asked), 'now');
    assert.equal(rp.decisionTier({ id: 'D12', kind: 'not-adopted' }, asked), 'now');
    assert.equal(rp.decisionTier({ id: 'D3', kind: 'not-adopted' }, asked), 'any', '見送った指摘は確かめてもらわない（記録だけ）');
    assert.equal(rp.decisionTier({ id: 'D4', kind: 'ai-decision' }, asked), 'any');
    assert.equal(rp.decisionTier({ id: 'D4', kind: 'ai-decision' }), 'any');
    for (const t of ['now', 'soon', 'any']) assert.ok(rp.DECISION_TIERS.includes(t));
});

test('draftReleasePageData: 観点の本文で聞いている決定待ちは先に答えてほしいものになる', () => {
    const check = CHECK.replace('補足の行', '人間の判断: D1 を選んでください');
    const d = rp.draftReleasePageData({ epic: 10, comments: [COMMENTS[0], { id: 3, body: check, user: bot }] });
    assert.equal(d.decisions[0].tier, 'now');
});

test('draftReleasePageData: 観点も決定待ちも無ければ空で作る', () => {
    const d = rp.draftReleasePageData({ epic: 10, comments: [] });
    assert.deepEqual([d.round, d.points, d.decisions, d.answerDoc, d.shotsDoc], [null, [], [], null, null]);
});

test('renderReleasePageHtml: テンプレートに埋め込み、テンプレートの JS がデータを読める', () => {
    const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', 'release-check', 'template.html'), 'utf8');
    assert.ok(tpl.includes(rp.RELEASE_PAGE_TOKEN));
    const data = rp.draftReleasePageData({ epic: 10, title: '</script><b>x', repo: 'o/r', comments: COMMENTS });
    const html = rp.renderReleasePageHtml(tpl, data);
    assert.ok(!html.includes('</script><b>'), '`</script>` で閉じない');
    const m = html.match(/const DATA = (.*);\n/);
    assert.deepEqual(JSON.parse(m[1]), data);
    // テンプレートの script が構文として正しい
    const scripts = scriptsOf(html);
    assert.ok(scripts.length >= 1);
    for (const s of scripts) new vm.Script(s);
    assert.throws(() => rp.renderReleasePageHtml('<html></html>', data), /data token/);
});

test('answerToReviewBody: 送った答えだけを、その round のものだけ受ける', () => {
    const doc = {
        status: 'submitted', round: 2, results: [{ id: 'R1', verdict: 'ng', note: '出ない' }],
        decisions: [{ id: 'D2', title: '添字', choice: 'alternative', alternative: '1 から' }], comment: '全体に良い',
    };
    const body = rp.answerToReviewBody(doc, { issue: 10, round: 2 });
    assert.deepEqual(body, { issue: 10, round: 2, results: doc.results, decisions: doc.decisions, comment: '全体に良い', source: 'page' });
    const n = rc.normalizeReleaseReviewBody(body);
    assert.equal(n.ok, true);
    assert.equal(n.source, 'page');
    assert.equal(rp.answerToReviewBody({ ...doc, status: 'draft' }, { issue: 10, round: 2 }), null, '下書きは受けない');
    assert.equal(rp.answerToReviewBody({ ...doc, round: 1 }, { issue: 10, round: 2 }), null, 'ほかの round は受けない');
    assert.equal(rp.answerToReviewBody(null, { issue: 10, round: 2 }), null);
});

test('planReleasePageState: artifact の URL だけを EPIC ごとに覚え、2 回目は同じ場所を上書きする', () => {
    const url = 'https://claude.ai/artifact/abc-123';
    let s = rp.planReleasePageState({}, { issue: 10, round: 1, artifactUrl: url, now: 100 });
    assert.equal(s.changed, true);
    assert.deepEqual(s.pages, { 10: { url, round: 1, updatedAt: 100 } });
    s = rp.planReleasePageState(s.pages, { issue: 10, round: 2, artifactUrl: url, now: 200 });
    assert.deepEqual(s.pages[10], { url, round: 2, updatedAt: 200 });
    const bad = rp.planReleasePageState(s.pages, { issue: 10, artifactUrl: 'javascript:alert(1)', now: 300 });
    assert.equal(bad.changed, false);
    assert.equal(bad.pages[10].url, url);
    assert.equal(rp.releasePageUrl(s.pages, 10), url);
    assert.equal(rp.releasePageUrl(s.pages, 11), null);
});

test('releaseMonitorUrl / isMonitorUrl: モニターの URL は http の localhost と 127.0.0.1 だけを通す（#2687）', () => {
    assert.equal(rp.releaseMonitorUrl(8787, 2158), 'http://localhost:8787/#2158');
    assert.equal(rp.releaseMonitorUrl(0, 2158), null, 'port が無ければ作らない');
    assert.equal(rp.releaseMonitorUrl(8787, null), 'http://localhost:8787/');
    for (const ok of ['http://localhost:8787/', 'http://localhost:8787/#2158', 'http://127.0.0.1:9000/#1']) {
        assert.equal(rp.isMonitorUrl(ok), true, ok);
    }
    for (const ng of ['https://evil.example/', 'http://evil.example:8787/', 'http://localhost.evil.example:8787/',
        'javascript:alert(1)', 'http://localhost/', 'http://localhost:8787/x', 'http://localhost:8787/#a"b',
        'http://user@localhost:8787/', ' http://localhost:8787/', null, 42]) {
        assert.equal(rp.isMonitorUrl(ng), false, String(ng));
    }
});

test('draftReleasePageData: monitorUrl は形の正しいものだけを入れ、無ければ null（#2687）', () => {
    const base = { epic: 10, repo: 'o/r', comments: COMMENTS };
    assert.equal(rp.draftReleasePageData({ ...base, monitorUrl: 'http://localhost:8787/#10' }).monitorUrl, 'http://localhost:8787/#10');
    assert.equal(rp.draftReleasePageData(base).monitorUrl, null);
    assert.equal(rp.draftReleasePageData({ ...base, monitorUrl: 'https://evil.example/' }).monitorUrl, null);
});

test('テンプレートの safeMonitorUrl は isMonitorUrl と同じものを通す（#2687）', () => {
    const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', 'release-check', 'template.html'), 'utf8');
    const line = tpl.split('\n').find((l) => l.startsWith('function safeMonitorUrl('));
    assert.ok(line, 'テンプレートに safeMonitorUrl がある');
    const ctx = {};
    vm.runInNewContext(`${line}\nthis.f = safeMonitorUrl;`, ctx);
    for (const u of ['http://localhost:8787/#2158', 'http://127.0.0.1:9000/', 'https://evil.example/', 'http://evil.example:8787/',
        'javascript:alert(1)', 'http://localhost:8787/x', null]) {
        assert.equal(ctx.f(u) !== null, rp.isMonitorUrl(u), String(u));
    }
});

test('answerToReviewBody: AI が受け取った時刻（receivedAt）があっても同じに読む（#2687）', () => {
    const doc = { status: 'submitted', round: 2, results: [{ id: 'R1', verdict: 'ok', note: '' }], decisions: [], comment: '' };
    const want = { issue: 10, round: 2 };
    assert.deepEqual(rp.answerToReviewBody({ ...doc, receivedAt: '2026-12-01T09:42:00Z' }, want), rp.answerToReviewBody(doc, want));
    assert.equal(rc.normalizeReleaseReviewBody(rp.answerToReviewBody({ ...doc, receivedAt: 'x' }, want)).ok, true);
});

test('normalizeReleaseShots: 観点ごとの画面と AI の見立てを決まった形にする', () => {
    const r = rp.normalizeReleaseShots({
        round: 3, points: { R1: { shots: [{ asset: 'abc_123-x', caption: '保存したあと' }], aiNote: '先生なら迷わない' }, R2: {} },
        updatedAt: 5,
    }, 3);
    assert.deepEqual(r, {
        ok: true,
        doc: { schema: 1, round: 3, updatedAt: 5, points: {
            R1: { shots: [{ asset: 'abc_123-x', caption: '保存したあと' }], aiNote: '先生なら迷わない' },
            R2: { shots: [], aiNote: '' },
        } },
    });
});

test('normalizeReleaseShots: round・観点の id・asset の id・枚数・長さの違いを断る', () => {
    const ok = { shots: [{ asset: 'a1' }] };
    assert.equal(rp.normalizeReleaseShots({ round: 2, points: { R1: ok } }, 3).error, 'round-mismatch');
    assert.equal(rp.normalizeReleaseShots({ round: 3, points: { D1: ok } }, 3).error, 'bad-point:D1');
    assert.equal(rp.normalizeReleaseShots({ round: 3, points: { R1: { shots: [{ asset: '../x' }] } } }, 3).error, 'bad-asset:R1');
    assert.equal(rp.normalizeReleaseShots({ round: 3, points: { R1: { shots: [{ asset: 'a" onerror="x' }] } } }, 3).error, 'bad-asset:R1');
    const many = Array.from({ length: rp.SHOT_MAX_PER_POINT + 1 }, (_, i) => ({ asset: `a${i}` }));
    assert.equal(rp.normalizeReleaseShots({ round: 3, points: { R1: { shots: many } } }, 3).error, 'too-many:R1');
    assert.equal(rp.normalizeReleaseShots({ round: 3, points: { R1: { shots: [{ asset: 'a', caption: 'x'.repeat(201) }] } } }, 3).error, 'caption-too-long:R1');
    assert.equal(rp.normalizeReleaseShots({ round: 3 }, 3).error, 'no-points');
});

test('テンプレートの SHOT_ID_RE は release-page.js と同じ', () => {
    const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', 'release-check', 'template.html'), 'utf8');
    const m = tpl.match(/const SHOT_ID_RE = (\/.+?\/);/);
    assert.ok(m, 'テンプレートに SHOT_ID_RE がある');
    assert.equal(m[1], String(rp.SHOT_ID_RE));
    assert.match(tpl, new RegExp(`const SHOT_MAX_PER_POINT = ${rp.SHOT_MAX_PER_POINT};`));
});

// ---- 前の人間の回の OK を引き継ぐ（#3888） ----
function carriedCheck(round, fromRound) {
    return [
        rc.releaseCheckMarker(round),
        `## 🚀 リリース確認（round ${round}）`,
        '',
        '### R1. 例題を動かせる',
        '- OK: 出力が出る',
        rc.carryOverLine(fromRound),
        '',
        '### R2. 直しが効いた',
        '- OK: 行番号が残る',
    ].join('\n');
}

test('carryOverLine / parseCarryOver: 引き継ぎの行を作って読む（#3888）', () => {
    assert.equal(rc.carryOverLine(4), '- 引き継ぎ: round 4 で OK');
    assert.equal(rc.parseCarryOver(rc.carryOverLine(4)), 4);
    assert.equal(rc.parseCarryOver('- OK: 出力が出る\n* 引き継ぎ：round 12 で OK（直しは画面に触れていない）'), 12);
    assert.equal(rc.parseCarryOver('- OK: 引き継ぎ: round 4 で OK'), null, '行頭の項目だけ読む');
    assert.equal(rc.parseCarryOver('- 引き継ぎ: round 4 で NG'), null);
    assert.equal(rc.parseCarryOver(''), null);
});

test('isValidCarryOver: 人間の回で、それより前の人間の回の OK だけを引き継ぐ（#3888）', () => {
    // AI の回が round 2 で終わった EPIC（#3911）
    assert.equal(rc.isHumanReleaseRound(2, 2), false);
    assert.equal(rc.isHumanReleaseRound(3, 2), true);
    // まだ終わっていなければ、上限（4 回）まで AI の回
    assert.equal(rc.isHumanReleaseRound(4), false);
    assert.equal(rc.isHumanReleaseRound(5), true);
    assert.equal(rc.isValidCarryOver(4, 5, 2), true);
    assert.equal(rc.isValidCarryOver(3, 4, 2), true);
    assert.equal(rc.isValidCarryOver(2, 3, 2), false, 'AI の回の OK は人間がまだ見ていない');
    assert.equal(rc.isValidCarryOver(1, 2, 2), false, 'AI の回は全部を確かめ直す');
    assert.equal(rc.isValidCarryOver(3, 4, 3), false, 'AI の回が round 3 まで続いた');
    assert.equal(rc.isValidCarryOver(5, 5, 2), false);
    assert.equal(rc.isValidCarryOver(6, 5, 2), false);
    assert.equal(rc.isValidCarryOver(null, 5, 2), false);
});

test('draftReleasePageData: 引き継いだ観点は初めから OK で埋める（#3888）', () => {
    const d = rp.draftReleasePageData({ epic: 10, comments: [...aiRounds([1, 0]), { id: 3, body: carriedCheck(5, 4), user: bot }] });
    assert.equal(d.round, 5);
    assert.equal(d.points[0].carriedFrom, 4);
    assert.equal(d.points[0].rest, '', '引き継ぎの行は本文の残りに出さない');
    assert.equal(d.points[1].carriedFrom, null);
    assert.deepEqual(d.prefill, { results: { R1: { verdict: 'ok', note: 'round 4 で OK・引き継ぎ' } }, decisions: {} });
    // 埋めた答えは、そのまま送っても検証を通る形
    const r = rc.normalizeReleaseReviewBody({ issue: 10, round: 5, results: [{ id: 'R1', ...d.prefill.results.R1 }], decisions: [], comment: '' });
    assert.equal(r.ok, true, JSON.stringify(r));
});

test('draftReleasePageData: AI の回・AI の回からの引き継ぎは埋めない（#3888）', () => {
    for (const [round, from] of [[2, 1], [3, 2], [4, 4]]) {
        const d = rp.draftReleasePageData({ epic: 10, comments: [{ id: 3, body: carriedCheck(round, from), user: bot }] });
        assert.equal(d.points[0].carriedFrom, null, `round ${round} ← ${from}`);
        assert.deepEqual(d.prefill, { results: {}, decisions: {} });
    }
});

test('テンプレートの initialAnswers は prefill の OK だけを答えの初めの値にする（#3888）', () => {
    const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', 'release-check', 'template.html'), 'utf8');
    const line = tpl.split('\n').find((l) => l.startsWith('function initialAnswers('));
    assert.ok(line, 'テンプレートに initialAnswers がある');
    const ctx = {};
    vm.runInNewContext(`${line}\nthis.f = initialAnswers;`, ctx);
    const d = rp.draftReleasePageData({ epic: 10, comments: [{ id: 3, body: carriedCheck(5, 4), user: bot }] });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.f(d))), d.prefill.results);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.f({ prefill: { results: { R1: { verdict: 'ng' }, x: { verdict: 'ok' } } } }))), {});
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.f(null))), {});
});

test('draftReleasePageData: AI が決めたこと（ai-decision）は確認ページに出さない。番号は詰めず、観点で聞いているものだけ出す（#4281）', () => {
    const body = renderEpicDecisionsComment([
        normalizeDecision({ kind: 'ai-decision', issue: 12, pr: 34, title: '名前の付け方', recommendation: 'A', alternatives: ['B'] }),
        normalizeDecision({ kind: 'not-adopted', issue: 12, pr: 34, title: '色を変える指摘', recommendation: '今のまま' }),
        normalizeDecision({ kind: 'ai-decision', issue: 13, title: '並べる順', recommendation: '新しい順', alternatives: ['古い順'] }),
        normalizeDecision({ kind: 'question', issue: 13, title: '添字の始まり', recommendation: '0 から' }),
    ]);
    const check = CHECK.replace('補足の行', '人間の判断: D3 を見てください');
    const d = rp.draftReleasePageData({ epic: 10, comments: [{ id: 1, body, user: bot }, { id: 3, body: check, user: bot }] });
    assert.deepEqual(d.decisions.map((x) => [x.id, x.kind, x.tier]), [
        ['D2', 'not-adopted', 'any'],
        ['D3', 'ai-decision', 'now'],
        ['D4', 'question', 'any'],
    ]);
    assert.equal(d.hiddenAiDecisions, 1, '外した ai-decision の数をページに残す');
});

test('draftReleasePageData: verify が書く「headful の確認が要る」は ai-decision でも外さない（EPIC の確認でまとめて見る・#4281 のレビュー）', () => {
    const body = renderEpicDecisionsComment([
        normalizeDecision({ kind: 'ai-decision', issue: 12, pr: 34, title: 'headful の確認が要る: 音が鳴るか', recommendation: 'EPIC の確認でまとめて見る' }),
        normalizeDecision({ kind: 'ai-decision', issue: 13, title: '並べる順', recommendation: '新しい順' }),
    ]);
    const d = rp.draftReleasePageData({ epic: 10, comments: [{ id: 1, body, user: bot }, { id: 3, body: CHECK, user: bot }] });
    assert.deepEqual(d.decisions.map((x) => [x.id, x.title]), [['D1', 'headful の確認が要る: 音が鳴るか']]);
    assert.equal(d.hiddenAiDecisions, 1);
    assert.equal(rp.isHiddenAiDecision({ kind: 'ai-decision', title: 'headful の確認が要る: 音', tier: 'any' }), false);
    assert.equal(rp.isHiddenAiDecision({ kind: 'ai-decision', title: '並べる順', tier: 'any' }), true);
    assert.equal(rp.isHiddenAiDecision({ kind: 'ai-decision', title: '並べる順', tier: 'now' }), false);
    assert.equal(rp.isHiddenAiDecision({ kind: 'not-adopted', title: '並べる順', tier: 'any' }), false);
});

// ---- 前の人間の回の答え（決定待ち・解決済みの観点）を次の round へ引き継ぐ（#4564） ----
function humanRoundsFixture() {
    const decisions = renderEpicDecisionsComment([
        normalizeDecision({ kind: 'question', issue: 12, title: '添字の始まり', recommendation: '0 から', alternatives: ['1 から'] }),
        normalizeDecision({ kind: 'not-adopted', issue: 12, pr: 34, title: '色を変える指摘', recommendation: '今のまま' }),
        normalizeDecision({ kind: 'question', issue: 13, title: 'あとから増えた問い', recommendation: 'A' }),
    ]);
    const check2 = [
        rc.releaseCheckMarker(2), '## 🚀 リリース確認（round 2）', '',
        '### R1. 例題を動かせる', '- OK: 出力が出る', '',
        '### R2. 行番号', '- OK: 行番号が残る',
    ].join('\n');
    const review2 = rc.renderReleaseReviewComment({
        round: 2, source: 'page', comment: '',
        results: [{ id: 'R1', verdict: 'ok', note: '小問はすべて OK', resolved: true }, { id: 'R2', verdict: 'ng', note: 'ずれる' }],
        decisions: [
            { id: 'D1', title: '添字の始まり', choice: 'comment', alternative: '', note: '0 からでよいが説明を足す' },
            { id: 'D2', title: '色を変える指摘', choice: 'recommended', alternative: '', note: '' },
        ],
    });
    const check3 = [
        rc.releaseCheckMarker(3), '## 🚀 リリース確認（round 3）', '',
        '### R1. 例題を動かせる', '- OK: 出力が出る', rc.carryOverLine(2, { resolved: true }), '',
        '### R2. 行番号', '- OK: 行番号が残る', '',
        '### R3. 添字（D1）', '- OK: 0 から',
    ].join('\n');
    return [
        ...aiRounds([0]),
        { id: 1, body: decisions, user: bot },
        { id: 2, body: check2, user: bot },
        { id: 3, body: review2, user: bot },
        { id: 4, body: rc.releaseResultMarker(2), user: bot },
        { id: 5, body: check3, user: bot },
    ];
}

test('draftReleasePageData: 前の人間の回で答えた決定待ちは、答え済みの値で埋め、新しいものと分ける（#4564）', () => {
    const d = rp.draftReleasePageData({ epic: 10, comments: humanRoundsFixture() });
    assert.equal(d.timingDoc, `timing/round-${d.round}`, '人間の回だけ、時刻の文書を持つ');
    assert.equal(d.estimateMinutes, null, '前の記録が無ければ、めやすを出さない');
    assert.equal(d.round, 3);
    assert.equal(d.previousRound, 2);
    const byId = Object.fromEntries(d.decisions.map((x) => [x.id, x]));
    assert.equal(byId.D1.answeredRound, 2);
    assert.equal(byId.D1.isNew, false);
    assert.equal(byId.D2.answeredRound, 2);
    assert.equal(byId.D3.answeredRound, null);
    assert.equal(byId.D3.isNew, true, 'round 2 のあとに増えた決定待ち');
    assert.deepEqual(d.prefill.decisions, {
        D1: { choice: 'comment', alternative: '', note: '0 からでよいが説明を足す' },
        D2: { choice: 'recommended', alternative: '', note: '' },
    });
    // 埋めた答えは、そのまま送っても検証を通る形
    const decs = Object.entries(d.prefill.decisions).map(([id, a]) => ({ id, ...a }));
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 3, decisions: decs }).ok, true);
});

test('draftReleasePageData: 題が変わった決定待ちは、前の答えで埋めない（#4564）', () => {
    const comments = humanRoundsFixture().map((c) => (c.id === 3 ? { ...c, body: c.body.replace('添字の始まり', '別の題') } : c));
    const d = rp.draftReleasePageData({ epic: 10, comments });
    assert.equal(d.decisions.find((x) => x.id === 'D1').answeredRound, null);
    assert.equal(d.prefill.decisions.D1, undefined);
});

test('applyPreviousDecisionAnswers: 題の無い前の答えは、番号だけで当てない（#4564）', () => {
    const decisions = [{ id: 'D1', title: '添字の始まり' }];
    const prev = { lastRound: 2, decisions: { D1: { round: 2, title: '', choice: 'recommended', alternative: '', note: '' } } };
    assert.deepEqual(rp.applyPreviousDecisionAnswers(decisions, prev), {});
    assert.equal(decisions[0].answeredRound, null);
});

test('draftReleasePageData: 人間が解決済みにした観点は、引き継ぎの印と解決済みの答えで埋める（#4564）', () => {
    const d = rp.draftReleasePageData({ epic: 10, comments: humanRoundsFixture() });
    const r1 = d.points.find((p) => p.id === 'R1');
    assert.equal(r1.carriedFrom, 2);
    assert.equal(r1.resolved, true);
    assert.equal(d.points.find((p) => p.id === 'R2').resolved, false);
    assert.equal(d.prefill.results.R1.resolved, true);
    const r = rc.normalizeReleaseReviewBody({ issue: 10, round: 3, results: [{ id: 'R1', ...d.prefill.results.R1 }] });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.results[0].resolved, true);
});

test('draftReleasePageData: AI の回の答えと、いまが AI の回のときは、決定待ちを埋めない（#4564）', () => {
    const d = rp.draftReleasePageData({ epic: 10, comments: humanRoundsFixture().filter((c) => c.id !== 3 && c.id !== 4) });
    assert.equal(d.previousRound, null);
    assert.deepEqual(d.prefill.decisions, {});
    assert.ok(d.decisions.every((x) => x.isNew === false && x.answeredRound === null), '前の人間の回が無ければ「新しい」も付けない');
});

// ---- 「🆕 新しい」は、前の人間の回の確認ページに出ていなかった決定待ちだけに付ける（#4569） ----
function shownRoundsFixture(shownDecisions) {
    return humanRoundsFixture().map((c) => {
        if (c.id !== 3) return c;
        // round 2 では D1〜D3 の 3 つが出ていて、D3 には答えなかった（どちらでもよいの段で空のまま送った）
        const body = rc.renderReleaseReviewComment({
            round: 2, source: 'page', comment: '',
            results: [{ id: 'R1', verdict: 'ok', note: '' }],
            decisions: [{ id: 'D1', title: '添字の始まり', choice: 'recommended', alternative: '', note: '' }],
            shownDecisions,
        });
        return { ...c, body };
    });
}

test('draftReleasePageData: 前の回に出ていて答えなかった決定待ちには「新しい」を付けない（#4569）', () => {
    const d = rp.draftReleasePageData({ epic: 10, comments: shownRoundsFixture(['添字の始まり', '色を変える指摘', 'あとから増えた問い']) });
    const byId = Object.fromEntries(d.decisions.map((x) => [x.id, x]));
    assert.equal(byId.D1.answeredRound, 2);
    assert.equal(byId.D2.isNew, false, '前の回に出ていた（答えていない）');
    assert.equal(byId.D2.answeredRound, null);
    assert.equal(byId.D3.isNew, false, '前の回に出ていた（答えていない）');
});

test('draftReleasePageData: 前の回に出ていなかった題だけを「新しい」にする（#4569）', () => {
    const d = rp.draftReleasePageData({ epic: 10, comments: shownRoundsFixture(['添字の始まり', '色を変える指摘']) });
    const byId = Object.fromEntries(d.decisions.map((x) => [x.id, x]));
    assert.equal(byId.D2.isNew, false);
    assert.equal(byId.D3.isNew, true, '前の回の一覧に無い');
});

test('applyPreviousDecisionAnswers: 一覧の無い古い答えは、今までどおり答えの無いものを「新しい」にする（#4569）', () => {
    const decisions = [{ id: 'D1', title: '添字の始まり' }, { id: 'D2', title: '色' }];
    rp.applyPreviousDecisionAnswers(decisions, { lastRound: 2, decisions: {}, shownDecisions: null });
    assert.deepEqual(decisions.map((x) => x.isNew), [true, true]);
    const again = [{ id: 'D1', title: '添字の  始まり' }, { id: 'D2', title: '色' }];
    rp.applyPreviousDecisionAnswers(again, { lastRound: 2, decisions: {}, shownDecisions: ['添字の 始まり '] });
    assert.deepEqual(again.map((x) => x.isNew), [false, true], '空白の違いは同じ題として見る');
});

test('answerToReviewBody: 確認ページの答えの、出ていた決定待ちの題の一覧を通す（#4569）', () => {
    const doc = { status: 'submitted', round: 2, results: [{ id: 'R1', verdict: 'ok', note: '' }], decisions: [], comment: '',
        shownDecisions: ['添字の始まり'] };
    const body = rp.answerToReviewBody(doc, { issue: 10, round: 2 });
    assert.deepEqual(body.shownDecisions, ['添字の始まり']);
    const n = rc.normalizeReleaseReviewBody(body);
    assert.equal(n.ok, true);
    assert.deepEqual(n.shownDecisions, ['添字の始まり']);
    assert.equal(rp.answerToReviewBody({ ...doc, shownDecisions: undefined }, { issue: 10, round: 2 }).shownDecisions, undefined);
});

test('draftReleasePageData: 人間の回は 3 つの観点を判定させず、本物が要る観点に印を付ける', () => {
    const body = [rc.releaseCheckMarker(3), '### R1. 通し', '- OK: 進める', '',
        '### R2. 選び直し', '- 本物が要る: Google のアカウント', '- OK: 選べる', '',
        '### R3. ログイン（AI では確かめられない）', '- OK: 入れる'].join('\n');
    const d = rp.draftReleasePageData({ epic: 10, comments: [...aiRounds([1, 0]), { id: 3, body, user: bot }] });
    assert.equal(d.humanRound, true);
    assert.equal(d.personaRound, false);
    assert.equal(d.aspects, null);
    assert.deepEqual(d.points.map((p) => p.needsReal), ['', 'Google のアカウント', '本物のアカウント']);
    assert.doesNotMatch(d.points[1].rest, /本物が要る/);
});

test('normalizeReleaseShots: AI が確かめた 3 つの観点の結果（aspects）を検証する', () => {
    const doc = (aspects) => ({ round: 3, points: { R1: { shots: [], aiNote: '', aspects } } });
    assert.deepEqual(rp.normalizeReleaseShots(doc({ function: 'ok', safety: 'na' }), 3).doc.points.R1.aspects, { function: 'ok', safety: 'na' });
    assert.equal('aspects' in rp.normalizeReleaseShots(doc(undefined), 3).doc.points.R1, false);
    for (const bad of [{ other: 'ok' }, { function: 'maybe' }, ['ok'], 'ok']) {
        assert.equal(rp.normalizeReleaseShots(doc(bad), 3).error, 'bad-aspects:R1');
    }
});
