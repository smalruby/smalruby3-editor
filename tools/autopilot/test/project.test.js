'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const {
    normalizeProjectItem,
    selectClosingPr,
    selectHeadPr,
    hasMergedHeadPr,
    findPrForIssue,
    hasMergedPullRequest,
    listClosedIssueNumbers,
    closeIssue,
    withLargeFieldsInFiles,
} = require('../src/project');
const fs = require('fs');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { HITL_LABEL, AUTOPILOT_LABEL, autopilotHeadBranch } = require('../src/phases');

test('normalizeProjectItem: surfaces labels and derives hitlLabel from 🙋 label (#813)', async () => {
    const raw = {
        id: 'PVTI_x',
        content: { number: 813, title: 'refactor HITL' },
        status: 'Review',
        'aI Status': null,
        kind: 'Issue',
        size: 'small',
        labels: [AUTOPILOT_LABEL, HITL_LABEL],
    };
    const item = normalizeProjectItem(raw);
    assert.equal(item.issue, 813);
    assert.equal(item.itemId, 'PVTI_x');
    assert.equal(item.title, 'refactor HITL');
    assert.equal(item.status, 'Review');
    assert.equal(item.aiStatus, null);
    assert.equal(item.kind, 'Issue');
    assert.equal(item.size, 'small');
    assert.deepEqual(item.labels, [AUTOPILOT_LABEL, HITL_LABEL]);
    assert.equal(item.hitlLabel, true);
});

test('normalizeProjectItem: no 🙋 label -> hitlLabel false; does not read HITL field', async () => {
    const raw = {
        id: 'PVTI_y',
        content: { number: 1, title: 't' },
        status: 'In Progress',
        aiStatus: 'Implementing',
        labels: [AUTOPILOT_LABEL],
        // a stale Project HITL field value must be ignored (#813: daemon never reads it)
        hITL: 'Yes',
    };
    const item = normalizeProjectItem(raw);
    assert.equal(item.hitlLabel, false);
    assert.equal(item.aiStatus, 'Implementing');
    assert.ok(!('hitl' in item)); // no Project-field-derived HITL key
});

test('normalizeProjectItem: missing labels array defaults to empty (hitlLabel false)', async () => {
    const item = normalizeProjectItem({ id: 'z', content: { number: 2, title: 't' }, status: 'New Item' });
    assert.deepEqual(item.labels, []);
    assert.equal(item.hitlLabel, false);
});

test('normalizeProjectItem: assignees を配列で表面化する（enroll モデル用）', async () => {
    const withAssignees = normalizeProjectItem({
        id: 'a', content: { number: 3, title: 't' }, status: 'Sprint Backlog',
        assignees: ['takaokouji', 'other'],
    });
    assert.deepEqual(withAssignees.assignees, ['takaokouji', 'other']);
    // 未 assign（gh はキー自体を返さない）は空配列
    const without = normalizeProjectItem({ id: 'b', content: { number: 4, title: 't' }, status: 'New Item' });
    assert.deepEqual(without.assignees, []);
});

// selectClosingPr (#825): pick the PR that GitHub recognizes as actually closing the
// issue (closedByPullRequestsReferences), preferring open over merged/closed. This
// replaces the old `Closes #N in:body` full-text search that false-hit on PRs which
// merely mention `#N` in their body/commits.

const OWNER = { login: 'takaokouji', __typename: 'User' };
const PERMS = { takaokouji: 'admin' };
const permissions = async () => PERMS;

const prNode = (number, state, extra = {}) => ({
    number,
    state,
    isDraft: false,
    headRefName: `topic/${number}`,
    isCrossRepository: false,
    author: OWNER,
    labels: { nodes: [] },
    ...extra,
});

test('selectClosingPr: prefers an open PR over a merged one that also closes the issue', async () => {
    // The reproduction from #825: #631 is closed by open PR 818, but PR 822 (merged)
    // appears in the reference set. The open PR must win.
    const nodes = [prNode(822, 'MERGED'), prNode(818, 'OPEN')];
    const pr = selectClosingPr(nodes, PERMS);
    assert.equal(pr.number, 818);
    assert.equal(pr.isDraft, false);
    assert.equal(pr.branch, 'topic/818');
});

test('selectClosingPr: among multiple open PRs, picks the newest (highest number)', async () => {
    const nodes = [prNode(818, 'OPEN'), prNode(905, 'OPEN'), prNode(870, 'OPEN')];
    assert.equal(selectClosingPr(nodes, PERMS).number, 905);
});

test('selectClosingPr: normalizes labels to a name array', async () => {
    const nodes = [prNode(900, 'OPEN', { labels: { nodes: [{ name: '🤖 autopilot' }, { name: '🙋 HITL' }] } })];
    assert.deepEqual(selectClosingPr(nodes, PERMS).labels, ['🤖 autopilot', '🙋 HITL']);
});

test('selectClosingPr / selectHeadPr: 外の人の PR・fork の枝・作者の分からない PR は選ばない', () => {
    const outsider = { login: 'someone', __typename: 'User' };
    const mine = prNode(818, 'OPEN');
    for (const extra of [{ author: outsider }, { isCrossRepository: true }, { isCrossRepository: undefined }, { author: null },
        { author: { login: 'takaokouji', __typename: 'Bot' } }, { author: { login: 'dependabot', __typename: 'Bot' } }]) {
        assert.equal(selectClosingPr([mine, prNode(999, 'OPEN', extra)], PERMS).number, 818, JSON.stringify(extra));
        assert.equal(selectClosingPr([prNode(999, 'OPEN', extra)], PERMS), null);
    }
    const head = { number: 999, headRefName: 'topic/autopilot-1', labels: [], isCrossRepository: false, author: { login: 'takaokouji', is_bot: false } };
    assert.equal(selectHeadPr([head], PERMS).number, 999);
    assert.equal(selectHeadPr([{ ...head, isCrossRepository: true }], PERMS), null);
    assert.equal(selectHeadPr([{ ...head, author: { login: 'someone', is_bot: false } }], PERMS), null);
});

test('selectClosingPr: returns null when no open PR closes the issue', async () => {
    assert.equal(selectClosingPr([prNode(822, 'MERGED'), prNode(700, 'CLOSED')]), null);
    assert.equal(selectClosingPr([]), null);
    assert.equal(selectClosingPr(null), null);
});

// --- #831: base 非依存の head ブランチ解決 -------------------------------------
// GitHub は PR が非デフォルトブランチ宛て（EPIC サブ Issue を epic ブランチに積む等）の場合、
// 本文の `Closes #N` を closedByPullRequestsReferences に登録しない。autopilot の PR は必ず
// head ブランチが topic/autopilot-<N> なので、close リンクが空のときはこれで base 非依存に解決する。

test('autopilotHeadBranch: composes topic/autopilot-<N> (matches bin/autopilot-worktree)', async () => {
    assert.equal(autopilotHeadBranch(827), 'topic/autopilot-827');
    assert.equal(autopilotHeadBranch(827, 'topic/foo-'), 'topic/foo-827');
});

// selectHeadPr normalizes the `gh pr list --json` shape (labels is a flat array of {name},
// unlike the GraphQL `labels.nodes` shape that selectClosingPr consumes).
test('selectHeadPr: normalizes gh pr list shape; picks newest open', async () => {
    const pr = selectHeadPr([
        { number: 828, isDraft: true, headRefName: 'topic/autopilot-827', isCrossRepository: false, author: { login: 'takaokouji', is_bot: false }, labels: [{ name: '🤖 autopilot' }, { name: '🙋 HITL' }] },
    ], PERMS);
    assert.equal(pr.number, 828);
    assert.equal(pr.isDraft, true);
    assert.equal(pr.branch, 'topic/autopilot-827');
    assert.deepEqual(pr.labels, ['🤖 autopilot', '🙋 HITL']);
});

test('selectHeadPr: multiple -> highest number; empty/null -> null', async () => {
    const mk = (n) => ({ number: n, isDraft: false, headRefName: `topic/autopilot-${n}`, labels: [], isCrossRepository: false, author: { login: 'app/smalruby3-editor-bot', is_bot: true } });
    assert.equal(selectHeadPr([mk(810), mk(905), mk(870)], PERMS).number, 905);
    assert.equal(selectHeadPr([]), null);
    assert.equal(selectHeadPr(null), null);
});

test('hasMergedHeadPr: true iff a merged PR is present', async () => {
    assert.equal(hasMergedHeadPr([{ number: 828, state: 'MERGED' }]), true);
    assert.equal(hasMergedHeadPr([{ number: 828, state: 'OPEN' }]), false);
    assert.equal(hasMergedHeadPr([]), false);
    assert.equal(hasMergedHeadPr(null), false);
});

// 同じブランチで PR を分けて出す Issue（#1934 の形）: 前の PR がマージ済みでも、open の PR が
// あればそれが今の PR なのでマージ済みとみなさない（#2498）。
test('hasMergedHeadPr: false when an open PR remains on the same head branch (#2498)', async () => {
    assert.equal(hasMergedHeadPr([{ number: 2490, state: 'OPEN' }, { number: 1997, state: 'MERGED' }]), false);
    // 開いている PR が無ければ、いちばん新しい PR で決める（#6166・D32）
    assert.equal(hasMergedHeadPr([{ number: 1997, state: 'MERGED' }, { number: 2000, state: 'CLOSED' }]), false);
});

// findPrForIssue: close リンク優先 → 無ければ head ブランチ検索（base 非依存）。
test('findPrForIssue: falls back to head search when close link is empty (#831)', async () => {
    const calls = [];
    const fakeGh = (args) => {
        calls.push(args);
        if (args.includes('graphql')) {
            return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: { nodes: [] } } } } });
        }
        return JSON.stringify([
            { number: 828, isDraft: true, headRefName: 'topic/autopilot-827', isCrossRepository: false, author: { login: 'takaokouji', is_bot: false }, labels: [{ name: '🙋 HITL' }] },
        ]);
    };
    const pr = await findPrForIssue('smalruby/smalruby3-editor', 827, 'tok', { gh: fakeGh, resolvePermissions: permissions });
    assert.equal(pr.number, 828);
    assert.deepEqual(pr.labels, ['🙋 HITL']);
    const listCall = calls.find((a) => a.includes('list'));
    assert.ok(listCall, 'head search (pr list) must run when close link is empty');
    assert.ok(listCall.includes('topic/autopilot-827'), 'head search must target topic/autopilot-<N>');
    assert.ok(listCall.includes('open'), 'head search must filter to open PRs');
});

test('findPrForIssue: close link wins; head search is not performed (regression)', async () => {
    const calls = [];
    const fakeGh = (args) => {
        calls.push(args);
        return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: { nodes: [
            { number: 900, state: 'OPEN', isDraft: false, headRefName: 'topic/autopilot-900', isCrossRepository: false, author: OWNER, labels: { nodes: [] } },
        ] } } } } });
    };
    const pr = await findPrForIssue('o/r', 900, 'tok', { gh: fakeGh, resolvePermissions: permissions });
    assert.equal(pr.number, 900);
    assert.equal(calls.length, 1, 'must short-circuit on close link (no fallback gh call)');
});

// hasMergedPullRequest: close リンクの merged → 無ければ head ブランチの merged PR を見る。
test('hasMergedPullRequest: detects merge to non-default base via head branch (#831)', async () => {
    const calls = [];
    const fakeGh = (args) => {
        calls.push(args);
        if (args.includes('graphql')) {
            return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: { nodes: [] } } } } });
        }
        return JSON.stringify([{ number: 828, state: 'MERGED' }]);
    };
    assert.equal(await hasMergedPullRequest('o/r', 827, 'tok', { gh: fakeGh }), true);
    const listCall = calls.find((a) => a.includes('list'));
    assert.ok(listCall.includes('topic/autopilot-827'));
});

test('hasMergedPullRequest: close-link merged counts when the head branch has no open PR', async () => {
    const fakeGh = (args) => {
        if (args.includes('graphql')) {
            return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: { nodes: [{ merged: true }] } } } } });
        }
        return '[]';
    };
    assert.equal(await hasMergedPullRequest('o/r', 1, 'tok', { gh: fakeGh }), true);
});

// 前の PR は Closes 付きでマージ済み、今の PR は close キーワード無し（Refs など）で同じブランチに open（#2498）
test('hasMergedPullRequest: an open head PR beats a merged close-linked one (#2498)', async () => {
    const fakeGh = (args) => {
        if (args.includes('graphql')) {
            return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: {
                nodes: [{ merged: true, state: 'MERGED' }] } } } } });
        }
        return JSON.stringify([{ number: 2490, state: 'OPEN' }, { number: 1997, state: 'MERGED' }]);
    };
    assert.equal(await hasMergedPullRequest('o/r', 1934, 'tok', { gh: fakeGh }), false);
});

test('hasMergedPullRequest: an open PR on the head branch beats an earlier merged one (#2498)', async () => {
    const calls = [];
    const fakeGh = (args) => {
        calls.push(args);
        if (args.includes('graphql')) {
            return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: { nodes: [] } } } } });
        }
        return JSON.stringify([{ number: 2490, state: 'OPEN' }, { number: 1997, state: 'MERGED' }]);
    };
    assert.equal(await hasMergedPullRequest('o/r', 1934, 'tok', { gh: fakeGh }), false);
    const listCall = calls.find((a) => a.includes('list'));
    // open と merged を 1 回の問い合わせで取る（read を増やさない）
    assert.equal(listCall[listCall.indexOf('--state') + 1], 'all');
    assert.equal(calls.length, 2);
});

test('hasMergedPullRequest: an open close-linked PR beats an earlier merged one (#2498)', async () => {
    let listCalled = false;
    const fakeGh = (args) => {
        if (args.includes('graphql')) {
            return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: {
                nodes: [{ merged: true, state: 'MERGED' }, { merged: false, state: 'OPEN' }] } } } } });
        }
        listCalled = true;
        return '[]';
    };
    assert.equal(await hasMergedPullRequest('o/r', 1934, 'tok', { gh: fakeGh }), false);
    assert.equal(listCalled, false, 'open が close リンクにあれば head の問い合わせは要らない');
});

test('hasMergedPullRequest: false when neither close link nor head branch is merged', async () => {
    const fakeGh = (args) => {
        if (args.includes('graphql')) {
            return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: { nodes: [{ merged: false }] } } } } });
        }
        return JSON.stringify([]);
    };
    assert.equal(await hasMergedPullRequest('o/r', 5, 'tok', { gh: fakeGh }), false);
});

test('listClosedIssueNumbers: REST + 🤖 ラベル限定で closed 番号の Set を返す (#843)', async () => {
    let captured;
    const fakeGh = (args) => { captured = args; return '738\n839\n840\n'; };
    const set = await listClosedIssueNumbers('smalruby/smalruby3-editor', 'tok', { gh: fakeGh });
    assert.ok(set instanceof Set);
    assert.deepEqual([...set].sort((a, b) => a - b), [738, 839, 840]);
    // REST（gh api --paginate）でラベル限定・closed 限定・PR 除外の問い合わせになっている
    assert.equal(captured[0], 'api');
    assert.ok(captured.includes('--paginate'));
    const path = captured.find((a) => a.includes('/issues?'));
    assert.match(path, /state=closed/);
    assert.match(path, /labels=/);
    const jq = captured[captured.indexOf('--jq') + 1];
    assert.match(jq, /pull_request/); // REST の /issues は PR も返すので除外している
});

test('listClosedIssueNumbers: 空出力は空 Set', async () => {
    assert.deepEqual([...await listClosedIssueNumbers('o/r', 't', { gh: () => '' })], []);
    assert.deepEqual([...await listClosedIssueNumbers('o/r', 't', { gh: () => '\n' })], []);
});

test('getIssueStates: バッチ GraphQL で番号→state を返す（存在しない番号は含まれない）', async () => {
    const { getIssueStates } = require('../src/project');
    let query;
    const fakeGh = (args) => {
        query = args[args.indexOf('-f') + 1];
        return JSON.stringify({ data: { repository: {
            i10: { number: 10, state: 'OPEN' },
            i11: { number: 11, state: 'CLOSED' },
            i12: null, // 存在しない
        } } });
    };
    const states = await getIssueStates('o/r', [10, 11, 12, 11], 't', { gh: fakeGh });
    assert.deepEqual(states, { 10: 'OPEN', 11: 'CLOSED' });
    // alias バッチ 1 クエリ（重複は除去される）
    assert.match(query, /i10: issue\(number:10\)/);
    assert.match(query, /i11: issue\(number:11\)/);
    assert.equal((query.match(/issue\(number:11\)/g) || []).length, 1);
});

test('getIssueStates: NOT_FOUND 混在（exit 1 + partial data）でも生きている番号は返す', async () => {
    const { getIssueStates } = require('../src/project');
    // gh api graphql は alias の 1 つが NOT_FOUND だと throw するが stdout に partial data が残る
    const err = new Error('gh: Could not resolve to an Issue');
    err.stdout = JSON.stringify({
        data: { repository: { i10: { number: 10, state: 'CLOSED' }, i99999: null } },
        errors: [{ type: 'NOT_FOUND', path: ['repository', 'i99999'] }],
    });
    const states = await getIssueStates('o/r', [10, 99999], 't', { gh: () => { throw err; } });
    // typo 番号（99999）は欠落 = 呼び出し側で保守的に「未完了」扱い。10 は正しく確認できる
    assert.deepEqual(states, { 10: 'CLOSED' });
    // stdout に JSON が無い本物のエラーは throw する
    const hardErr = new Error('network');
    hardErr.stdout = '';
    await assert.rejects(() => getIssueStates('o/r', [10], 't', { gh: () => { throw hardErr; } }));
});

test('getIssueMeta: REST 1 回で body/labels/state を返す', async () => {
    const { getIssueMeta } = require('../src/project');
    let captured;
    const fakeGh = (args) => {
        captured = args;
        return JSON.stringify({ body: 'b', labels: [{ name: '🤖 autopilot' }], state: 'open' });
    };
    const meta = await getIssueMeta('o/r', 5, 't', { gh: fakeGh });
    assert.deepEqual(meta, { body: 'b', labels: ['🤖 autopilot'], state: 'OPEN', assignees: [], parent: null });
    assert.deepEqual(captured, ['api', 'repos/o/r/issues/5']);
    // 作った時刻（定期のタスクの予定の起点・#4644）は、応答にあるときだけ入れる
    const dated = await getIssueMeta('o/r', 5, 't', { gh: () => JSON.stringify({ created_at: '2026-12-20T00:00:00Z' }) });
    assert.equal(dated.createdAt, '2026-12-20T00:00:00Z');
});

test('getIssueMeta: parent_issue_url から親の番号を取る（EPIC #2384）', async () => {
    const { getIssueMeta, parentIssueNumber } = require('../src/project');
    const fakeGh = () => JSON.stringify({ body: '', labels: [], state: 'open',
        parent_issue_url: 'https://api.github.com/repos/o/r/issues/2384' });
    assert.equal((await getIssueMeta('o/r', 5, 't', { gh: fakeGh })).parent, 2384);
    assert.equal(parentIssueNumber(null), null);
});

test('normalizeProjectItem: Priority を読む（EPIC #2384）', () => {
    const { normalizeProjectItem } = require('../src/project');
    const it = normalizeProjectItem({ id: 'x', content: { number: 1, title: 't' }, priority: 'P1' });
    assert.equal(it.priority, 'P1');
    assert.equal(normalizeProjectItem({ id: 'x', content: { number: 1 } }).priority, null);
});

test('setPriority: getFields に無ければ予備の field id で設定する', async () => {
    const { setPriority, PRIORITY_FIELD_FALLBACK } = require('../src/project');
    // gh の I/O を注入できないので、未知の option で失敗する経路だけ確かめる
    await assert.rejects(setPriority({ projectId: 'p', fields: {} }, 'i', 'P9', 'tok'), /no option "P9"/);
    assert.equal(PRIORITY_FIELD_FALLBACK.options.P0, '8f8a727e');
});

test('closeIssue: runs `gh issue close` for the given issue (#843)', async () => {
    let captured;
    await closeIssue('o/r', 839, 'tok', { gh: (args) => { captured = args; return ''; } });
    assert.deepEqual(captured, ['issue', 'close', '839', '--repo', 'o/r']);
});

test('searchOpenIssuesByText: 🤖 autopilot の開いた Issue の本文を検索の API 1 回で探す（#4287）', async () => {
    const { searchOpenIssuesByText } = require('../src/project');
    const calls = [];
    const gh = async (args, opts) => {
        calls.push({ args, opts });
        return `${JSON.stringify({ number: 4266, title: 't', body: 'autopilot-recheck: 2026-12-23' })}\n`;
    };
    const out = await searchOpenIssuesByText('o/r', 'autopilot-"recheck', 'read', { gh });
    assert.deepStrictEqual(out, [{ number: 4266, title: 't', body: 'autopilot-recheck: 2026-12-23' }]);
    assert.strictEqual(calls.length, 1);
    const q = calls[0].args.find((a) => a.startsWith('q='));
    assert.strictEqual(q, `q=repo:o/r is:issue is:open label:"${AUTOPILOT_LABEL}" in:body "autopilot-recheck"`);
    assert.strictEqual(calls[0].opts.caller, 'searchOpenIssuesByText');
    assert.strictEqual(calls[0].opts.token, 'read');
    // search の別枠の上限で、読み取りのトークン全体を「使い切り」にしない
    assert.strictEqual(calls[0].opts.exactToken, true);
});

test('searchIssuesByTitle: 開いた・閉じた Issue を題の句で search API から探す（PR を除く・本文は 1 行目だけ）', async () => {
    const { searchIssuesByTitle } = require('../src/project');
    let captured = null;
    const fakeGh = (args, opts) => {
        captured = { args, opts };
        return [
            JSON.stringify({ number: 10, title: 'chore(seo): SEO の月次（2027-01）', state: 'closed', firstLine: '<!-- x -->',
                user: { login: 'b[bot]', type: 'Bot', id: 1 } }),
            '',
        ].join('\n');
    };
    const out = await searchIssuesByTitle('o/r', 'SEO の月次', 'tok', { gh: fakeGh });
    assert.deepEqual(out.map((i) => [i.number, i.state, i.firstLine]), [[10, 'closed', '<!-- x -->']]);
    assert.equal(captured.opts.caller, 'searchIssuesByTitle');
    assert.equal(captured.opts.token, 'tok');
    // search の別枠の上限で、読み取りのトークン全体を「使い切り」にしない
    assert.equal(captured.opts.exactToken, true);
    const a = captured.args;
    assert.deepEqual(a.slice(0, 4), ['api', '-X', 'GET', 'search/issues']);
    assert.ok(a.includes('q=repo:o/r is:issue in:title "SEO の月次"'));
    assert.ok(a.includes('sort=created') && a.includes('order=desc'));
    assert.match(a[a.indexOf('--jq') + 1], /pull_request \| not/);
    assert.deepEqual(await searchIssuesByTitle('o/r', 'x', 't', { gh: () => '' }), []);
});

test('withLargeFieldsInFiles: a field over the size of one argument is given as a file (#4773)', async () => {
    const body = 'あ'.repeat(60000); // 180,000 バイト（Linux の引数 1 つの上限は 131,072 バイト）
    const args = ['api', '--method', 'PATCH', 'repos/o/r/issues/comments/1', '-f', 'title=@x', '-f', `body=${body}`];
    let file;
    const out = await withLargeFieldsInFiles(args, async (a) => {
        assert.deepEqual(a.slice(0, 6), args.slice(0, 6), '小さな値はそのまま');
        assert.equal(a[6], '-F');
        file = a[7].replace(/^body=@/, '');
        assert.equal(fs.readFileSync(file, 'utf8'), body);
        assert.equal(fs.statSync(file).mode & 0o077, 0, 'ほかの利用者に読ませない');
        await promisify(execFile)('true', a); // 引数として渡せる大きさ
        return 'ok';
    });
    assert.equal(out, 'ok');
    assert.equal(fs.existsSync(file), false, '終わったら消す');
    assert.equal(args[6], '-f', '入力は変えない');
});

test('withLargeFieldsInFiles: the file is removed when gh fails, and small calls get the same args (#4773)', async () => {
    let file;
    await assert.rejects(withLargeFieldsInFiles(['api', 'x', '-f', `body=${'a'.repeat(200000)}`], async (a) => {
        file = a[3].replace(/^body=@/, '');
        throw new Error('boom');
    }), /boom/);
    assert.equal(fs.existsSync(file), false);
    const small = ['api', 'x', '-f', 'body=a'];
    await withLargeFieldsInFiles(small, async (a) => assert.equal(a, small));
});

test('getIssueMeta は子の数を、getBodyRevisions は本文の版を新しい順に返す（#6135）', async () => {
    const { getIssueMeta, getBodyRevisions } = require('../src/project');
    assert.strictEqual((await getIssueMeta('o/r', 5, 't', { gh: () => JSON.stringify({ sub_issues_summary: { total: 6 } }) })).subTotal, 6);
    let args;
    const nodes = [{ diff: '新' }, { diff: '旧' }];
    const r = await getBodyRevisions('o/r', 5, 't', { gh: (a) => { args = a; return JSON.stringify({ data: { repository: { issue: { userContentEdits: { nodes } } } } }); } });
    assert.deepStrictEqual(r, [{ body: '新' }, { body: '旧' }]);
    assert.ok(args.includes('n=5'));
});
