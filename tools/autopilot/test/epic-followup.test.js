'use strict';
// 「<EPIC> のフォローアップ」の EPIC を探す・作る・子を足す判断（#3905）
const test = require('node:test');
const assert = require('node:assert');

const fu = require('../src/epic-followup');
const { parseBaseBranch, parseAfterIssues, followUpEnrollPlan, FOLLOW_UP_MODES, HITL_LABEL, AUTOPILOT_LABEL, EPIC_STAGE_FIELD, EPIC_STAGE_NOT_READY, EPIC_WAIT_FIELD, phaseForItem } = require('../src/phases');
const { validateResult } = require('../src/contract');
const { planReleaseResult, releaseCheckReady, renderReleaseReviewComment, parseReleaseReview, releaseNgMarker } = require('../src/release-check');
const daemon = require('../src/daemon');

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const issue = (over) => ({ number: 1, title: '', body: '', state: 'open', user: BOT, author_association: 'NONE', ...over });

test('followUpEpicOf: 本文の印か、題の「（#N）のフォローアップ」で読む', () => {
    assert.strictEqual(fu.followUpEpicOf({ body: `${fu.followUpEpicMarker(2704)}\n本文` }), 2704);
    assert.strictEqual(fu.followUpEpicOf({ title: 'feat(classroom): クラス管理（#2704）のフォローアップ' }), 2704);
    assert.strictEqual(fu.followUpEpicOf({ title: 'feat: x (#12) のフォローアップ' }), 12);
    // 題の途中に「のフォローアップ」があるだけのもの（#3905 のような Issue）は読まない
    assert.strictEqual(fu.followUpEpicOf({ title: 'feat(autopilot): 後回しの Issue を「<EPIC> のフォローアップ」の EPIC の子にする' }), null);
    assert.strictEqual(fu.followUpEpicOf({ title: 'x', body: 'y' }), null);
});

// #6279 は、セッションの AI が --enroll を付け忘れ、Project に入らないまま残っていた。付けなくても入るようにする
test('enrollDecision: 何も付けなければ Project に入れる（find・worker・daemon は入れない）', () => {
    const d = (cmd, flags = [], env = {}) => fu.enrollDecision({ cmd, argv: flags, env });
    assert.strictEqual(d('add'), true);
    assert.strictEqual(d('ensure'), true);
    assert.strictEqual(d('add', ['--next']), true);
    assert.strictEqual(d('add', ['--enroll']), true, '前からの書き方も使える');
    assert.strictEqual(d('find'), false, '探すだけのときは書かない');
    assert.strictEqual(d('add', ['--no-enroll']), false);
    assert.strictEqual(d('add', [], { AUTOPILOT_ISSUE: '12' }), false, 'worker は結果の followUps で daemon に渡す');
    assert.strictEqual(d('add', [], { AUTOPILOT_ISSUE: '0' }), false, 'Issue に属さない worker も同じ');
    assert.throws(() => d('add', ['--enroll'], { AUTOPILOT_ISSUE: '12' }), /worker の中では/);
    assert.throws(() => d('add', ['--enroll', '--no-enroll']), /両方/);
});

test('enrollFollowUps: フォローアップの EPIC と、足した子を、同じ回で入れる', () => {
    assert.deepStrictEqual(fu.enrollFollowUps({ followUpEpic: 80, added: [{ issue: 5 }, { issue: 6 }] }), [
        { number: 80, mode: 'epic' }, { number: 5, mode: 'deferred' }, { number: 6, mode: 'deferred' },
    ]);
    assert.deepStrictEqual(fu.enrollFollowUps({ followUpEpic: 80 }), [{ number: 80, mode: 'epic' }]);
});

test('daemon は自分で Project に入れるので、道具には --no-enroll を渡す（二重に書かない）', () => {
    const { followUpAddArgs } = require('../src/deferral');
    assert.deepStrictEqual(followUpAddArgs(7, [5, 6], { repo: 'o/r' }, true), ['add', '7', '5', '6', '--repo', 'o/r', '--no-enroll', '--next']);
    assert.ok(!followUpAddArgs(7, [5], { repo: 'o/r' }, false).includes('--next'));
});

test('findFollowUpEpic: 開いていて信じてよい書き手のものの、いちばん小さい番号', () => {
    const issues = [
        issue({ number: 3910, body: fu.followUpEpicMarker(2704) }),
        issue({ number: 3904, title: 'feat(classroom): クラス管理（#2704）のフォローアップ' }),
        issue({ number: 3800, body: fu.followUpEpicMarker(2704), state: 'closed' }),
        issue({ number: 3700, body: fu.followUpEpicMarker(2704), user: { login: 'someone', type: 'User' } }),
        issue({ number: 3600, body: fu.followUpEpicMarker(2704), pull_request: {} }),
        issue({ number: 3500, body: fu.followUpEpicMarker(1111) }),
    ];
    assert.deepStrictEqual(fu.findFollowUpEpic({ epic: 2704, issues }), { number: 3904, hasMarker: false });
    assert.deepStrictEqual(fu.findFollowUpEpic({ epic: 2704, issues: issues.slice(0, 1) }), { number: 3910, hasMarker: true });
    assert.strictEqual(fu.findFollowUpEpic({ epic: 9999, issues }), null);
    assert.strictEqual(fu.findFollowUpEpic({ epic: 2704, issues: [] }), null);
});

test('findFollowUpEpic: メンバーが手で作ったものは信じる・外部の人のものは信じない', () => {
    const human = issue({ number: 5, body: fu.followUpEpicMarker(1), user: { login: 'm', type: 'User' }, author_association: 'MEMBER' });
    assert.strictEqual(fu.findFollowUpEpic({ epic: 1, issues: [human] }).number, 5);
    const outsider = { ...human, author_association: 'CONTRIBUTOR' };
    assert.strictEqual(fu.findFollowUpEpic({ epic: 1, issues: [outsider] }), null);
});

test('followUpEpicTitle: 型を feat にそろえ、範囲を残し、元の題に（#N）のフォローアップを付ける', () => {
    assert.strictEqual(fu.followUpEpicTitle({ epic: 2704, title: 'feat(classroom): クラス管理' }),
        'feat(classroom): クラス管理（#2704）のフォローアップ');
    assert.strictEqual(fu.followUpEpicTitle({ epic: 5, title: 'fix: 直す' }), 'feat: 直す（#5）のフォローアップ');
    assert.strictEqual(fu.followUpEpicTitle({ epic: 5, title: '範囲の無い題' }), 'feat: 範囲の無い題（#5）のフォローアップ');
    assert.strictEqual(fu.followUpEpicTitle({ epic: 5, title: '' }), 'feat: EPIC #5（#5）のフォローアップ');
});

test('renderFollowUpEpicBody: 印・進め方・子の見出しを持ち、題と本文から元の EPIC に戻れる', () => {
    const body = fu.renderFollowUpEpicBody({ epic: 2704, title: 'feat(classroom): クラス管理' });
    assert.ok(body.startsWith(fu.followUpEpicMarker(2704)));
    assert.ok(body.includes(fu.CHILDREN_HEADING));
    assert.ok(body.includes('`autopilot-after: #2704`'));
    // 説明の中のディレクティブは行頭に置かない（発火しない）
    assert.deepStrictEqual(parseAfterIssues(body), []);
    assert.strictEqual(parseBaseBranch(body), null);
    assert.strictEqual(fu.followUpEpicOf({ body }), 2704);
});

test('ensureFollowUpEpicMarker: 無ければ頭に足し、あれば変えない', () => {
    const a = fu.ensureFollowUpEpicMarker('本文', 3);
    assert.strictEqual(a.changed, true);
    assert.strictEqual(fu.followUpEpicOf({ body: a.body }), 3);
    assert.deepStrictEqual(fu.ensureFollowUpEpicMarker(a.body, 3), { body: a.body, changed: false });
});

test('addChildLine: 「## 子」の節の最後に足す。二度目は変えない', () => {
    const body = '前\n\n## 子\n\n- #3855 一覧\n- #3863 スマホ\n\n## 後\n\nあと';
    const a = fu.addChildLine(body, { number: 3901, title: '同じ  授業日' });
    assert.strictEqual(a.changed, true);
    assert.strictEqual(a.body, '前\n\n## 子\n\n- #3855 一覧\n- #3863 スマホ\n- #3901 同じ 授業日\n\n## 後\n\nあと');
    assert.deepStrictEqual(fu.addChildLine(a.body, { number: 3901 }), { body: a.body, changed: false });
    // #38 は #3855 と取り違えない
    assert.strictEqual(fu.addChildLine(body, { number: 38 }).changed, true);
});

test('addChildLine: 節が空でも・無くても足す', () => {
    const empty = fu.renderFollowUpEpicBody({ epic: 1 });
    const a = fu.addChildLine(empty, { number: 7, title: 't' });
    assert.ok(a.body.endsWith('## 子\n\n- #7 t\n') || a.body.endsWith('## 子\n\n- #7 t'), JSON.stringify(a.body.slice(-30)));
    const b = fu.addChildLine('本文だけ', { number: 7 });
    assert.strictEqual(b.body, '本文だけ\n\n## 子\n\n- #7\n');
});

test('followUpChildBody: base を topic に置きかえ、元の EPIC を待つ。ほかの after は残す', () => {
    const r = fu.followUpChildBody({
        body: 'autopilot-base: topic/classroom-2704\nautopilot-after: #3849\n\n## 何が問題か\n本文',
        topic: 'topic/classroom-3904', epic: 2704,
    });
    assert.strictEqual(r.changed, true);
    assert.strictEqual(parseBaseBranch(r.body), 'topic/classroom-3904');
    assert.deepStrictEqual(parseAfterIssues(r.body).sort(), [2704, 3849]);
    assert.ok(!r.body.includes('topic/classroom-2704'));
    // 冪等
    assert.deepStrictEqual(fu.followUpChildBody({ body: r.body, topic: 'topic/classroom-3904', epic: 2704 }), { body: r.body, changed: false });
});

test('followUpChildBody: ディレクティブの無い本文・HTML コメントの base も扱う', () => {
    const a = fu.followUpChildBody({ body: '本文', topic: 'topic/x-9', epic: 1 });
    assert.strictEqual(a.body, 'autopilot-base: topic/x-9\nautopilot-after: #1\n\n本文');
    const b = fu.followUpChildBody({ body: '<!-- autopilot-base: topic/old -->\n本文', topic: 'topic/x-9', epic: 1 });
    assert.strictEqual(parseBaseBranch(b.body), 'topic/x-9');
    assert.ok(!b.body.includes('topic/old'));
});

test('topicFastForwardPlan: 独自のコミットが無く develop より遅れている topic だけ早送りする', () => {
    const p = (o) => fu.topicFastForwardPlan({ base: 'topic/x-1', ...o }).action;
    assert.strictEqual(p({ ahead: 0, behind: 3 }), 'fast-forward');
    assert.strictEqual(p({ ahead: 1, behind: 3 }), 'none');
    assert.strictEqual(p({ ahead: 0, behind: 0 }), 'none');
    assert.strictEqual(p({ ahead: NaN, behind: 3 }), 'none');
    assert.strictEqual(fu.topicFastForwardPlan({ base: 'develop', ahead: 0, behind: 3 }).action, 'none');
    assert.strictEqual(fu.topicFastForwardPlan({ base: null, ahead: 0, behind: 3 }).action, 'none');
});

test('fastForwardTopicBase: 早送りのときだけ Bot で fast-forward の push をする', async () => {
    const run = async (counts) => {
        const calls = [];
        const exec = async (cmd, args) => {
            calls.push([cmd, ...args]);
            if (args[0] === 'rev-list') return { stdout: counts };
            return { stdout: '' };
        };
        const r = await daemon.fastForwardTopicBase('topic/x-1', () => {}, { execFileP: exec, botGitBin: 'BOTGIT', cwd: '/' });
        return { r, calls };
    };
    const ff = await run('0\t5\n');
    assert.strictEqual(ff.r.action, 'fast-forward');
    assert.deepStrictEqual(ff.calls.at(-1), ['BOTGIT', 'push', 'origin', 'origin/develop:refs/heads/topic/x-1']);
    const own = await run('2\t5\n');
    assert.strictEqual(own.r.action, 'none');
    assert.ok(!own.calls.some((c) => c[0] === 'BOTGIT'));
    // topic 宛てでなければ git も呼ばない
    const calls = [];
    const r = await daemon.fastForwardTopicBase('develop', () => {}, { execFileP: async (...a) => { calls.push(a); return { stdout: '' }; } });
    assert.strictEqual(r.action, 'none');
    assert.deepStrictEqual(calls, []);
    // 失敗しても投げない
    const e = await daemon.fastForwardTopicBase('topic/x-1', () => {}, { execFileP: async () => { throw new Error('boom'); } });
    assert.strictEqual(e.action, 'none');
});

test('follow-up の mode epic: 契約で通り、分解済みの EPIC の形で入れる', () => {
    assert.ok(FOLLOW_UP_MODES.includes('epic'));
    const v = validateResult({ issue: 10, phase: 'release-check', signal: 'done', summary: 's', hitl: false, followUps: [{ number: 11, mode: 'epic' }] });
    assert.ok(v.ok, v.errors.join(';'));
    const p = followUpEnrollPlan({ number: 11, mode: 'epic' }, {
        parentIssue: 12, originEpic: 10, parentBase: 'topic/foo-1', defaultBase: 'develop', topicExists: true, parentPrOpen: true,
        body: fu.renderFollowUpEpicBody({ epic: 10 }), labels: [], assignees: [], existing: {}, assignee: 'takaokouji',
    });
    assert.deepStrictEqual(p.intents, [
        { field: 'Status', value: 'Backlog' },
        { field: 'Kind', value: 'EPIC' },
        { field: 'AI Status', value: 'EPIC Decomposed' },
    ]);
    // 人間に見せる印（段階と、何を待つかの列）
    assert.deepStrictEqual(p.display[0], { field: EPIC_STAGE_FIELD, value: EPIC_STAGE_NOT_READY });
    assert.strictEqual(p.display[1].field, EPIC_WAIT_FIELD);
    assert.match(p.display[1].value, /^#10 /);
    assert.deepStrictEqual(p.addLabels, [AUTOPILOT_LABEL, HITL_LABEL]);
    assert.strictEqual(p.hitl, true);
    assert.strictEqual(p.bodyPrefix, null);
    assert.strictEqual(p.base, null);
    assert.strictEqual(p.after, null);
});

test('follow-up の mode epic: 既に Status が入っていれば上書きしない', () => {
    const p = followUpEnrollPlan({ number: 11, mode: 'epic' }, { parentIssue: 10, existing: { status: 'In Progress', kind: 'EPIC', aiStatus: 'EPIC Decomposed' } });
    assert.deepStrictEqual(p.intents, []);
    assert.deepStrictEqual(p.display, []); // 人間が変えた列を戻さない
});

test('フォローアップの EPIC の子: 本文の base と元の EPIC の after を残し、レビューの親の after を足さない', () => {
    const body = fu.followUpChildBody({ body: '本文', topic: 'topic/classroom-3904', epic: 2704 }).body;
    const p = followUpEnrollPlan({ number: 3901 }, {
        parentIssue: 3880, parentBase: 'topic/classroom-2704', defaultBase: 'develop', topicExists: true, parentPrOpen: true,
        body, labels: [], assignees: [], existing: {}, assignee: 'takaokouji',
    });
    assert.strictEqual(p.base, 'topic/classroom-3904');
    assert.strictEqual(p.bodyPrefix, null);
    assert.strictEqual(p.hitl, false);
});

test('planReleaseResult: OK でメモのある観点を後回しの候補（later）にし、allOk には数えない', () => {
    const results = [
        { id: 'R1', verdict: 'ok', note: '後回し: 凡例が隠れる' },
        { id: 'R2', verdict: 'ok', note: '' },
        { id: 'R3', verdict: 'ok', note: 'round 2 で OK・引き継ぎ' },
        { id: 'R4', verdict: 'ng', note: '壊れている' },
    ];
    const body = renderReleaseReviewComment({ round: 3, results, comment: '', source: 'page' });
    const review = parseReleaseReview(body);
    assert.strictEqual(review.source, 'page');
    const points = [{ id: 'R1', title: '一覧' }];
    const plan = planReleaseResult({ epic: 2704, round: 3, review, points,
        existingBodies: [`x ${releaseNgMarker({ epic: 2704, round: 3, point: 'R1' })}`] });
    assert.deepStrictEqual(plan.later, [{ point: 'R1', title: '一覧', note: '後回し: 凡例が隠れる',
        marker: releaseNgMarker({ epic: 2704, round: 3, point: 'R1' }), made: true }]);
    assert.deepStrictEqual(plan.create.map((c) => c.point), ['R4']);
    const okOnly = planReleaseResult({ epic: 2704, round: 3, review: { ...review, results: results.slice(0, 3) }, points });
    assert.strictEqual(okOnly.allOk, true);
    assert.strictEqual(okOnly.later.length, 1);
    assert.strictEqual(okOnly.later[0].made, false);
});

test('planReleaseResult: AI の回の OK のメモは後回しにしない', () => {
    const body = renderReleaseReviewComment({ round: 1, results: [{ id: 'R1', verdict: 'ok', note: '見た値' }], comment: '', source: 'ai' });
    const plan = planReleaseResult({ epic: 1, round: 1, review: parseReleaseReview(body) });
    assert.deepStrictEqual(plan.later, []);
});

test('originEpicOf: フォローアップの EPIC は元の EPIC に読みかえる。ふつうの EPIC はそのまま', () => {
    assert.strictEqual(fu.originEpicOf(issue({ number: 3904, title: 'feat(classroom): クラス管理（#2704）のフォローアップ' })), 2704);
    assert.strictEqual(fu.originEpicOf(issue({ number: 2704, title: 'feat(classroom): クラス管理' })), 2704);
    // 外部の人の Issue は読みかえない
    assert.strictEqual(fu.originEpicOf(issue({ number: 9, body: fu.followUpEpicMarker(1), user: { login: 'x', type: 'User' } })), 9);
});

test('Backlog のフォローアップの EPIC は動かず、In Progress に動かすとリリース確認に入れる', () => {
    const epic = { issue: 80, itemId: 'i', status: 'Backlog', aiStatus: 'EPIC Decomposed', kind: 'EPIC',
        labels: ['🧭 tracking', HITL_LABEL], hitlLabel: true, subIssues: { total: 2, completed: 2 } };
    assert.strictEqual(releaseCheckReady(epic, []), false);
    assert.strictEqual(phaseForItem({ ...epic, hitlLabel: false, labels: ['🧭 tracking'] }), null);
    assert.strictEqual(releaseCheckReady({ ...epic, status: 'In Progress' }, []), true);
});
