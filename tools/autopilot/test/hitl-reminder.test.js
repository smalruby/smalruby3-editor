'use strict';
/**
 * hitl-reminder.test.js — 「答えたのに 🙋 が付いたまま」の知らせ（#2719）。
 * 判定（phases.js）・取得（project.getHitlActivity）・ボードへの反映（daemon.refreshBoard）・
 * 作業机の行（human-action.js）を見る。ゲートは解かない（I2）ことも確かめる。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
    selectHitlActivityTargets, normalizeHitlTimeline, hitlAnsweredAfter, phaseForItem, HITL_LABEL,
} = require('../src/phases');
const { humanAction, forYouModel } = require('../src/human-action');

const labeled = (at) => ({ __typename: 'LabeledEvent', createdAt: at, label: { name: HITL_LABEL } });
const comment = (at, who = 'User', url = 'https://x/c') => ({ __typename: 'IssueComment', createdAt: at, url, author: { __typename: who, login: 'u' } });
const review = (at, state, who = 'User') => ({ __typename: 'PullRequestReview', submittedAt: at, state, url: 'https://x/r', author: { __typename: who, login: 'u' } });
// 書きこみの権限がある人（#2900）。権限が無い人のコメント・レビューは「人間が答えた」にしない
const PERMS = { u: 'admin' };
const norm = (n) => normalizeHitlTimeline(n, PERMS);
const node = (hitl, items) => ({ labels: { nodes: hitl ? [{ name: HITL_LABEL }, { name: '🤖 autopilot' }] : [] }, timelineItems: { nodes: items } });

test('normalizeHitlTimeline: 🙋 の付いた時刻・人間のコメント・レビューを取り出す', () => {
    const n = norm(node(true, [
        labeled('2026-12-01T10:00:00Z'),
        { __typename: 'LabeledEvent', createdAt: '2026-12-01T10:00:00Z', label: { name: '🤖 autopilot' } },
        comment('2026-12-01T11:00:00Z', 'Bot'),
        review('2026-12-01T12:00:00Z', 'CHANGES_REQUESTED'),
    ]));
    assert.equal(n.hitl, true);
    assert.deepEqual(n.events.map((e) => [e.type, e.human || false]), [['labeled', false], ['comment', false], ['review', true]]);
    assert.equal(normalizeHitlTimeline(null), null);
});

test('hitlAnsweredAfter: 🙋 のあとに人間の Request changes があり、両面に 🙋 が残っていれば知らせる（#2700 の形）', () => {
    const r = hitlAnsweredAfter({
        issue: norm(node(true, [labeled('2026-12-01T10:00:00Z')])),
        pr: norm(node(true, [labeled('2026-12-01T10:00:01Z'), review('2026-12-01T12:00:00Z', 'CHANGES_REQUESTED')])),
    });
    assert.equal(r.kind, 'review');
    assert.equal(r.face, 'pr');
    assert.equal(r.state, 'CHANGES_REQUESTED');
    assert.equal(r.at, Date.parse('2026-12-01T12:00:00Z'));
});

test('hitlAnsweredAfter: Issue のコメントでも知らせる（PR が無い Issue）', () => {
    const r = hitlAnsweredAfter({
        issue: norm(node(true, [labeled('2026-12-01T10:00:00Z'), comment('2026-12-01T10:30:00Z')])),
        pr: null,
    });
    assert.equal(r.kind, 'comment');
    assert.equal(r.face, 'issue');
});

test('normalizeHitlTimeline: 書きこみの権限が無い人（外部の人）のコメント・レビューは人間の答えにしない（#2900）', () => {
    const items = [labeled('2026-12-01T10:00:00Z'), comment('2026-12-01T11:00:00Z'), review('2026-12-01T12:00:00Z', 'CHANGES_REQUESTED')];
    for (const perms of [{ u: 'read' }, { u: 'triage' }, { u: null }, {}, undefined]) {
        const n = normalizeHitlTimeline(node(true, items), perms);
        assert.deepEqual(n.events.map((e) => e.human || false), [false, false, false]);
        assert.equal(hitlAnsweredAfter({ issue: n, pr: null }), null);
    }
    for (const p of ['admin', 'maintain', 'write']) {
        assert.equal(hitlAnsweredAfter({ issue: normalizeHitlTimeline(node(true, items), { U: p }), pr: null }).kind, 'review');
    }
});

test('hitlAnsweredAfter: 人間が何もしていない 🙋 には出さない', () => {
    assert.equal(hitlAnsweredAfter({ issue: norm(node(true, [labeled('2026-12-01T10:00:00Z')])), pr: null }), null);
    // Bot のコメントだけ
    assert.equal(hitlAnsweredAfter({
        issue: norm(node(true, [labeled('2026-12-01T10:00:00Z'), comment('2026-12-01T11:00:00Z', 'Bot')])), pr: null,
    }), null);
    // 人間のコメントは 🙋 が付くより前（前の番の答え）
    assert.equal(hitlAnsweredAfter({
        issue: norm(node(true, [comment('2026-12-01T09:00:00Z'), labeled('2026-12-01T10:00:00Z')])), pr: null,
    }), null);
    // 下書きのレビュー（PENDING）は答えにしない
    assert.equal(hitlAnsweredAfter({
        issue: norm(node(true, [labeled('2026-12-01T10:00:00Z')])),
        pr: norm(node(true, [review('2026-12-01T11:00:00Z', 'PENDING')])),
    }), null);
});

test('hitlAnsweredAfter: 片方の面の 🙋 を外していれば解除なので出さない', () => {
    const answered = [labeled('2026-12-01T10:00:00Z'), comment('2026-12-01T11:00:00Z')];
    assert.equal(hitlAnsweredAfter({ issue: norm(node(true, answered)), pr: norm(node(false, [])) }), null);
    assert.equal(hitlAnsweredAfter({ issue: norm(node(false, answered)), pr: norm(node(true, [])) }), null);
});

test('hitlAnsweredAfter: 🙋 を付けた時刻が timeline に無ければ出さない（安全側）', () => {
    assert.equal(hitlAnsweredAfter({ issue: norm(node(true, [comment('2026-12-01T11:00:00Z')])), pr: null }), null);
});

test('hitlAnsweredAfter: 最後に 🙋 が付いた時刻で見る（付け直されたあとの答えだけ）', () => {
    const r = hitlAnsweredAfter({
        issue: norm(node(true, [
            labeled('2026-12-01T08:00:00Z'), comment('2026-12-01T09:00:00Z'), labeled('2026-12-01T10:00:00Z'),
        ])),
        pr: null,
    });
    assert.equal(r, null);
});

test('知らせが出てもゲートは解けない（I2: 🙋 を外したときだけ）', () => {
    const item = { issue: 1, status: 'Review', hitlLabel: true, kind: 'Issue' };
    assert.equal(phaseForItem(item, { hitlSignals: { issueLabel: true, prLabel: true }, pr: 10 }), null);
});

test('selectHitlActivityTargets: 🙋 の付いた非終端の item と open PR を選ぶ', () => {
    const t = selectHitlActivityTargets([
        { issue: 1, status: 'Review', hitl: true, prs: [{ number: 9, state: 'MERGED' }, { number: 10, state: 'OPEN' }] },
        { issue: 2, status: 'Review', hitl: false },
        { issue: 3, status: 'Close', hitl: true },
        { issue: 4, status: 'Icebox', hitl: true },
        { issue: 5, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true, kind: 'EPIC' },
        { issue: 6, status: 'Backlog', hitl: true },
        { issue: 7, status: 'Backlog', aiStatus: 'Discussing', hitl: true },
        { issue: 8, status: 'Blocked', hitl: true },
        { issue: 11, status: 'In Progress', tracker: true, hitl: true },
    ], { running: [8] });
    assert.deepEqual(t, [{ issue: 1, pr: 10 }, { issue: 7, pr: null }]);
});

test('project.getHitlActivity: 1 回の GraphQL にまとめ、面ごとに正規化して返す', async () => {
    const project = require('../src/project');
    const calls = [];
    const gh = async (args, opts) => {
        calls.push({ args, opts });
        const q = args.find((a) => a.startsWith('query='));
        assert.match(q, /i1: issue\(number:1\)/);
        assert.match(q, /p1: pullRequest\(number:10\)/);
        assert.match(q, /i2: issue\(number:2\)/);
        assert.doesNotMatch(q, /p2:/);
        return JSON.stringify({ data: { repository: {
            i1: node(true, [labeled('2026-12-01T10:00:00Z')]),
            p1: node(true, [review('2026-12-01T12:00:00Z', 'CHANGES_REQUESTED')]),
            i2: node(true, []),
        } } });
    };
    let askedUsers = null;
    const resolvePermissions = async (repo, users) => { askedUsers = users.filter(Boolean).map((u) => u.login); return PERMS; };
    const out = await project.getHitlActivity('o/r', [{ issue: 1, pr: 10 }, { issue: 2, pr: null }], 't', { gh, resolvePermissions });
    assert.deepEqual(askedUsers, ['u']); // 書いた人（User）の権限を 1 回にまとめて引く
    assert.equal(out[1].pr.events[0].human, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].opts.caller, 'getHitlActivity');
    assert.equal(out[1].issue.hitl, true);
    assert.equal(out[1].pr.events[0].type, 'review');
    assert.equal(out[2].pr, null);
    assert.deepEqual(await project.getHitlActivity('o/r', [], 't', { gh, resolvePermissions }), {});
    assert.equal(calls.length, 1);
});

test('refreshBoard: 答えたのに 🙋 が付いたままの item に hitlAnswered を載せる', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: null, now: () => 0, statusOrder: [] };
    const state = { running: new Map() };
    let asked = null;
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 1, status: 'Review', kind: 'Issue', title: 'a', labels: [HITL_LABEL], hitlLabel: true },
            { issue: 2, status: 'Review', kind: 'Issue', title: 'b', labels: [HITL_LABEL], hitlLabel: true },
            { issue: 3, status: 'Review', kind: 'Issue', title: 'c', labels: [], hitlLabel: false },
        ],
        getBoardEnrichment: () => ({
            1: { subIssues: { total: 0, completed: 0, percent: 0 }, prs: [{ number: 10, state: 'OPEN' }] },
            2: { subIssues: { total: 0, completed: 0, percent: 0 }, prs: [{ number: 20, state: 'OPEN' }] },
            3: { subIssues: { total: 0, completed: 0, percent: 0 }, prs: [{ number: 30, state: 'OPEN' }] },
        }),
        listHeadPrs: () => [],
        getHitlActivity: (repo, targets) => {
            asked = targets;
            return {
                1: { issue: norm(node(true, [labeled('2026-12-01T10:00:00Z')])),
                    pr: norm(node(true, [review('2026-12-01T12:00:00Z', 'CHANGES_REQUESTED')])) },
                2: { issue: norm(node(true, [labeled('2026-12-01T10:00:00Z')])), pr: norm(node(true, [])) },
            };
        },
    });
    assert.deepEqual(asked, [{ issue: 1, pr: 10 }, { issue: 2, pr: 20 }]);
    const byIssue = Object.fromEntries(state.board.items.map((i) => [i.issue, i]));
    assert.equal(byIssue[1].hitlAnswered.kind, 'review');
    assert.equal(byIssue[2].hitlAnswered, null);
    assert.equal(byIssue[3].hitlAnswered, null);
});

test('refreshBoard: 取得に失敗してもボードは作る（知らせが出ないだけ）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: null, now: () => 0, statusOrder: [] };
    const state = { running: new Map() };
    const logs = [];
    await refreshBoard(cfg, state, (m) => logs.push(m), {
        token: 't',
        listItems: () => [{ issue: 1, status: 'Review', kind: 'Issue', title: 'a', labels: [HITL_LABEL], hitlLabel: true }],
        getBoardEnrichment: () => ({}),
        listHeadPrs: () => [],
        getHitlActivity: () => { throw new Error('boom'); },
    });
    assert.equal(state.board.items.length, 1);
    assert.equal(state.board.items[0].hitlAnswered, null);
    assert.ok(logs.some((m) => /hitl activity/.test(m)));
});

const ANSWERED = { at: Date.parse('2026-12-01T12:00:00Z'), kind: 'review', face: 'pr', url: 'https://x/r', state: 'CHANGES_REQUESTED' };

test('humanAction: 答えたのに 🙋 が付いたままなら、知らせと 🙋 を外すボタンを出す', () => {
    const it = { issue: 2702, status: 'Review', hitl: true, hitlAnswered: ANSWERED, prs: [{ number: 2702, state: 'OPEN' }],
        delegate: { ok: true, action: 'release', nextPhase: 'address-review' } };
    const a = humanAction(it, { repoUrl: 'https://github.com/o/r' });
    assert.equal(a.reminder, true);
    assert.equal(a.act, 'delegate');
    assert.deepEqual(a.targets, [2702]);
    assert.equal(a.button, '🙋 を外して再開する');
    assert.match(a.state, /答えたあと 🙋 が付いたまま — 外すと再開します/);
    assert.match(a.state, /Request changes/);
    assert.match(a.happens, /address-review/);
});

test('humanAction: 🙋 を外せない item は、知らせだけ出して答えの場所を開く', () => {
    const it = { issue: 5, status: 'Blocked', hitl: true, hitlAnswered: { ...ANSWERED, kind: 'comment', face: 'issue', url: 'https://x/c' },
        delegate: { ok: false, code: 'no-ai-phase' } };
    const a = humanAction(it, {});
    assert.equal(a.reminder, true);
    assert.equal(a.act, 'open');
    assert.equal(a.url, 'https://x/c');
    assert.match(a.state, /コメント/);
});

test('humanAction: 人間が何もしていない 🙋・質問の答え待ち・動いている item には知らせを出さない', () => {
    const base = { issue: 2702, status: 'Review', hitl: true, prs: [{ number: 2702, state: 'OPEN' }], delegate: { ok: true, nextPhase: 'address-review' } };
    assert.notEqual(humanAction(base, {}).reminder, true);
    assert.equal(humanAction({ ...base, hitlAnswered: ANSWERED }, { questions: [2702] }).act, 'answer');
    assert.equal(humanAction({ ...base, hitlAnswered: ANSWERED }, { running: [2702] }).kind, 'idle');
    // 🙋 が外れている（board の hitl が false）なら出さない
    assert.notEqual(humanAction({ ...base, hitl: false, hitlAnswered: ANSWERED }, {}).reminder, true);
});

test('forYouModel: 知らせの行はゴーサインの欄に入り、reminder が付く', () => {
    const items = [{ issue: 2702, title: 'fix', status: 'Review', hitl: true, hitlAnswered: ANSWERED, prs: [{ number: 2702, state: 'OPEN' }] }];
    const fy = forYouModel({ items, humanWait: [{ issue: 2702, delegate: { ok: true, action: 'release', nextPhase: 'address-review' } }] }, {});
    const go = fy.sections.find((s) => s.kind === 'go');
    assert.ok(go);
    assert.equal(go.rows[0].reminder, true);
});

test('humanAction: EPIC の子が答えたのに 🙋 が付いたままなら、EPIC の行の「途中の相談」で知らせて外す', () => {
    const epic = { issue: 2450, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        subIssues: { total: 3, completed: 1 } };
    const kid = { issue: 2457, status: 'Blocked', hitl: true, parent: { number: 2450 },
        hitlAnswered: { ...ANSWERED, kind: 'comment', face: 'issue', url: 'https://x/c' },
        delegate: { ok: true, action: 'release', nextPhase: 'address-review' } };
    const r = humanAction(epic, { kids: [kid], repoUrl: 'https://github.com/o/r' });
    assert.deepEqual([r.epicPhase, r.kind, r.act, r.targets], ['consult', 'go', 'delegate', [2457]]);
    assert.match(r.state, /#2457: 答えたあと 🙋 が付いたまま/);
});

test('project.getHitlUnlabels: Issue と PR の「🙋 を外した」を 1 回の GraphQL で読む (#2725)', async () => {
    const project = require('../src/project');
    const calls = [];
    const unlabeled = (at, typename, login) => ({ __typename: 'UnlabeledEvent', createdAt: at, label: { name: HITL_LABEL }, actor: { __typename: typename, login } });
    const gh = async (args, opts) => {
        calls.push(opts.caller);
        const q = args.find((a) => a.startsWith('query='));
        assert.match(q, /i: issue\(number:7\)/);
        assert.match(q, /p: pullRequest\(number:70\)/);
        assert.match(q, /UNLABELED_EVENT/);
        return JSON.stringify({ data: { repository: {
            i: { timelineItems: { nodes: [unlabeled('2026-12-01T10:00:00Z', 'User', 'u')] } },
            p: { timelineItems: { nodes: [unlabeled('2026-12-01T10:01:00Z', 'Bot', 'smalruby3-editor-bot')] } },
        } } });
    };
    let asked = null;
    const out = await project.getHitlUnlabels('o/r', { issue: 7, pr: 70 }, 't', {
        gh, resolvePermissions: async (repo, users) => { asked = users.filter(Boolean).map((u) => u.login); return PERMS; },
    });
    assert.deepEqual(calls, ['getHitlUnlabels']);
    assert.deepEqual(asked, ['u']);
    assert.deepEqual(out.issue, [{ at: Date.parse('2026-12-01T10:00:00Z'), human: true }]);
    assert.deepEqual(out.pr, [{ at: Date.parse('2026-12-01T10:01:00Z'), human: false }]);
    assert.deepEqual(await project.getHitlUnlabels('o/r', { issue: 7, pr: null }, 't', { gh }), { issue: [], pr: [] });
    assert.equal(calls.length, 1);
});
