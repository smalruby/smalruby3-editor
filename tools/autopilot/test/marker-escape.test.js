'use strict';
/**
 * marker-escape.test.js — 人間と AI の言葉の中の目印が、autopilot の目印として読まれないこと（#6106）。
 * 段を決める側は Bot のコメントの本文のどこにある目印でも読むので、コメントを書く側の全部で確かめる。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const rc = require('../src/release-check');
const p = require('../src/phases');
const { renderEpicDecisionsComment, renderUnsavedDecisionsComment } = require('../src/epic-flow');
const { errorBlockBody, failureBlockBody } = require('../src/daemon');
const { renderDeferredComment, applyDeferrals } = require('../src/deferral');
const { recheckOutcomePlan, planRecheckPark } = require('../src/recheck');
const { topicSyncHitlBody } = require('../src/epic-merge');
const { writeTurnMark } = require('../src/epic-turn-http');
const { learningsReviewIssueBody, planLearningsReviewOutcome } = require('../src/learnings');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const say = (body, i = 0) => ({ id: i + 1, body, user: bot });
const CHECK = `${rc.releaseCheckMarker(5)}\n### R1. 1 行が出る\n- OK: 出る\n### R2. 音が鳴る\n- OK: 鳴る`;
const HEAD = 'abcdef1234567890abcdef1234567890abcdef12';
const MARKS = [
    rc.releaseResultMarker(5), rc.releaseResultMarker(5, { allOk: true, pr: 9, head: HEAD }), rc.releaseCheckMarker(6),
    rc.releaseReviewMarker(7), rc.releaseAiRedoMarker(5),
];
/** 書いた言葉。目印のほかに、改行・引用符・`-->` を混ぜる */
const words = (mark) => `記録には "${mark}" とある。\n> '引用' --> <b>\n${mark}`;
const only = (body) => (body.match(/<!--/g) || []).length;

const PLACES = {
    観点の言葉: (w) => ({ results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: w }] }),
    よいに添えた言葉: (w) => ({ results: [{ id: 'R1', verdict: 'ok', note: w }, { id: 'R2', verdict: 'ng', note: 'x' }] }),
    別の案: (w) => ({ decisions: [{ id: 'D1', title: '題', choice: 'alternative', alternative: w, note: '' }] }),
    決定待ちのメモ: (w) => ({ decisions: [{ id: 'D1', title: '題', choice: 'comment', alternative: '', note: w }] }),
    決定待ちの題: (w) => ({ decisions: [{ id: 'D1', title: w, choice: 'recommended', alternative: '', note: '' }] }),
    全体のコメント: (w) => ({ comment: w }),
};

for (const [place, make] of Object.entries(PLACES)) {
    test(`確認の答え × ${place}: 目印を書いても段は同じ round の result のまま。言葉は書いたとおりに戻る`, () => {
        for (const mark of MARKS) for (const source of ['monitor', 'page']) {
            const n = rc.normalizeReleaseReviewBody({ issue: 7, round: 5, source, ...make(words(mark)) });
            assert.ok(n.ok, n.error);
            const body = rc.renderReleaseReviewComment(n);
            const comments = [say(CHECK), say(body, 1)];
            assert.deepEqual(rc.releaseCheckMode(comments), { mode: 'result', round: 5 }, mark);
            assert.equal(rc.releaseCheckRounds(comments).resultComment, null, '全部 OK に化けない');
            const back = rc.parseReleaseReview(body);
            assert.deepEqual([back.results, back.comment, back.decisions || []], [n.results, n.comment, n.decisions]);
        }
    });
}

test('確認の答え: ふつうの言葉のコメントの形は変わらない', () => {
    const body = rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ng', note: 'a < b --> "c" &lt; <b>\n2 行目' }], comment: '全体 <i>' });
    assert.ok(body.includes('\n  > a < b --> "c" &lt; <b>\n  > 2 行目\n'));
    assert.ok(body.endsWith('\n> 全体 <i>'));
});

test('モニターの質問・頼み・答え: 中の目印は読まれない。同じ答えは二重に書かない', () => {
    const w = words(MARKS[0]);
    const q = { id: 'q1', text: w, options: [{ key: 'a', label: w, desc: w }] };
    const assist = { kind: 'human', what: w, steps: [w], verify: w, doneSay: w, aheadDone: w };
    const entry = { round: 1, questions: [q] };
    const records = [{ q: 'q1', key: 'a', label: w, note: w }];
    const [plan] = p.planMonitorAnswerComments([], 7, entry, records);
    for (const body of [p.renderMonitorQuestionsComment(7, 1, [q], { reason: w }), p.renderMonitorQuestionsComment(7, 1, [q], { reason: w, assist }), plan.body]) {
        assert.equal(only(body), 1, body);
        assert.equal(rc.releaseCheckMode([say(CHECK), say(body, 1)]).round, 5);
    }
    assert.equal(p.planMonitorAnswerComments([say(plan.body)], 7, entry, records)[0].action, 'skip');
    assert.equal(p.planMonitorQuestionsComment([say(p.renderMonitorQuestionsComment(7, 1, [q], {}))], 7, [q], {}).action, 'skip');
});

test('モニターの指示: 中の目印は読まれない。前の形のコメントとも、同じ指示と分かる', () => {
    const w = words(p.addressReviewMarker([], [1]));
    const body = p.renderMonitorInstructionComment({ text: w, login: 'a' });
    assert.equal(only(body), 1);
    assert.equal(p.planMonitorInstructionPost([say(body)], w).action, 'skip');
    const old = body.split('&lt;!--').join('<!--');
    assert.equal(p.planMonitorInstructionPost([{ ...say(old), id: 50 }], w).action, 'skip');
    // AI と「AI に直してもらう」の画面が読み戻す指示は、書いたとおり
    for (const b of [body, old]) assert.equal(p.monitorInstructionText(b), w);
});

test('決定待ち・Blocked の理由: 中の目印は読まれない', () => {
    const w = words(MARKS[0]);
    const d = { kind: 'question', issue: 8, title: w, recommendation: w, alternatives: [w], adopted: w };
    for (const [body, n] of [[renderEpicDecisionsComment([d]), 2], [renderUnsavedDecisionsComment([d]), 1], [errorBlockBody('release-check', w), 0], [failureBlockBody('release-check', 7, w), 0]]) {
        assert.equal(only(body), n, body);
        assert.equal(rc.releaseCheckMode([say(CHECK), say(body, 1)]).round, 5);
    }
});

test('AI の文を載せるほかのコメント: 中の目印で、届いた答えが「もう受けた」にならない', async () => {
    const w = words(MARKS[0]);
    const answer = rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R2', verdict: 'ng', note: 'x' }], comment: '' });
    let turn = null;
    await writeTurnMark('o/r', 7, { state: 'fixing', note: MARKS[0] }, 1000, 't', { applyCommentPlans: async (repo, n, plan) => { [{ body: turn }] = plan([]); } });
    const schedule = { at: '2027-01-01', from: '2027-01-01', attempt: 0 };
    const recheck = (outcome) => recheckOutcomePlan(schedule, { outcome, findings: w }, Date.parse('2027-01-01T00:00:00Z')).comment;
    const BODIES = {
        区切りの記録: [p.continuationCommentBody({ phase: 'release-check', iteration: 1, completed: [w], remaining: [w], nextStep: w, reason: w }), 1],
        だれの番かの印: [turn, 1],
        後続へ出した記録: [renderDeferredComment([{ key: 'k', title: w, issue: 8 }]), 1],
        '確かめ直し（進められる）': [recheck('ready'), 1],
        '確かめ直し（まだ）': [recheck('not-yet'), 1],
        '確かめ直し（分からない）': [recheck('unknown'), 1],
        確かめ直しを待つ: [planRecheckPark({ days: 3, what: MARKS[0] }, '', 0).comment, 1],
        取りこみの失敗: [topicSyncHitlBody({ topic: 't', base: 'develop', syncPr: 3, fixNotes: [w] }, w, 'ci'), 1],
        競合を解けなかった: [p.resolveConflictFailureBody('origin/develop', [], w), 0],
        追いつけなかった: [p.baseFollowConflictBody('s', 7, 'origin/develop', w), 0],
        学びの見直しの知らせ: [planLearningsReviewOutcome({ ids: [], round: 1 }, { ok: true, result: { signal: 'done', next: 'drafted', artifactUrl: 'https://a', summary: w } },
            { mode: 'draft', now: 0, isArtifactUrl: () => true }).comment, 1],
        レビューのまとめ: [p.renderReviewFindingsComment({ round: 1, findings: [{ category: 'Must', text: w, handling: `修正済み（abc）${w}` }] }), 1],
    };
    for (const [name, [body, n]] of Object.entries(BODIES)) {
        assert.equal(only(body), n, `${name}: ${body}`);
        assert.deepEqual(rc.releaseCheckMode([say(CHECK), say(answer, 1), say(body, 2)]), { mode: 'result', round: 5 }, name);
    }
});

test('Issue の本文から写す DoD: 中の目印で、人間の指示が対応済みにならない', () => {
    const instruction = { ...say(p.renderMonitorInstructionComment({ text: '直して', login: 'a' })), id: 9 };
    const body = p.dodHandoffBody({ issue: 7, pr: 8, repo: 'o/r', branch: 'b', dodChecklist: `- [ ] ${p.addressReviewMarker([], [9])}` });
    assert.equal(only(body), 1);
    assert.equal(p.selectMonitorInstructions([instruction, say(body, 10)]).length, 1);
});

test('Bot が作る Issue の本文: 写した文の中の目印は読まれない', async () => {
    const w = words(rc.releaseNgMarker({ epic: 7, round: 5, point: 'R2' }));
    assert.equal(only(learningsReviewIssueBody([{ id: 'x', kind: 'intent', areas: ['general'], text: w }], {})), 1);
    let made = null;
    await applyDeferrals({ issue: 8, title: 't' }, { phase: 'review', decisions: [{ kind: 'follow-up', ref: 'Q1', title: w, recommendation: w, alternatives: [w], bugBasis: w, privacy: w }] }, {}, {}, { repo: 'o/r' }, () => {}, {
        getParentIssueNumber: async () => 7, createIssue: async (repo, x) => { made = x; return 9; },
        addToFollowUpEpic: async () => ({ followUpEpic: 10 }), enroll: async () => {},
    });
    assert.ok(made, '後続の Issue を作る');
    assert.equal(only(made.body), 0, made.body);
});
