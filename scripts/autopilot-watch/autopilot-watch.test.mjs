import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    ALERT_TITLE,
    DAILY_LIMITS,
    GUARD_WORKFLOWS,
    checkCommit,
    checkRuleset,
    checkTask,
    checkVolume,
    checkWorkflows,
    isGuardPath,
    isTaskBody,
    lookbackFrom,
    notify,
    renderAlert,
    renderReport,
} from './autopilot-watch.mjs';

const human = { __typename: 'User', login: 'takaokouji' };
const bot = { __typename: 'Bot', login: 'smalruby3-editor-bot' };
const NOW = Date.parse('2026-12-27T00:00:00Z');
const SINCE = Date.parse('2026-12-26T00:00:00Z');
const release = (actor, createdAt = '2026-12-26T10:00:00Z') => ({ createdAt, label: { name: '🙋 HITL' }, actor });
const task = (over = {}) => ({
    number: 1,
    author: human,
    editor: null,
    lastEditedAt: null,
    timelineItems: { nodes: [release(human)] },
    ...over,
});

test('人間が作り、書き、始めたタスクは知らせない', () => {
    assert.deepEqual(checkTask(task(), SINCE), []);
    assert.deepEqual(checkTask(task({ editor: human, lastEditedAt: '2026-12-26T09:00:00Z' }), SINCE), []);
    assert.deepEqual(checkTask(task({ timelineItems: { nodes: [] } }), SINCE), []);
});

test('Bot が作った・書きかえた・🙋 を外したタスクを知らせる', () => {
    assert.match(checkTask(task({ author: bot }), SINCE)[0], /作ったのが人間ではない/);
    assert.match(checkTask(task({ editor: bot, lastEditedAt: '2026-12-26T09:00:00Z' }), SINCE)[0], /本文を最後に書いた/);
    assert.match(checkTask(task({ timelineItems: { nodes: [release(bot)] } }), SINCE)[0], /🙋 を人間でないものが外した/);
});

test('Bot が外したあとで人間が外しなおしても、見ている期間のものは知らせる', () => {
    const nodes = [release(bot, '2026-12-26T09:00:00Z'), release(human, '2026-12-26T10:00:00Z')];
    assert.equal(checkTask(task({ timelineItems: { nodes } }), SINCE).length, 1);
    nodes[0].createdAt = '2026-12-20T09:00:00Z';
    assert.equal(checkTask(task({ timelineItems: { nodes } }), SINCE).length, 0);
});

test('人間と同じ名前の Bot・消えたアカウント・一覧に無い人は、人間とみなさない', () => {
    for (const author of [{ __typename: 'Bot', login: 'takaokouji' }, null, { __typename: 'User', login: 'someone' }]) {
        assert.equal(checkTask(task({ author }), SINCE).length, 1);
    }
});

test('ほかのラベルを Bot が外しても知らせない', () => {
    const nodes = [{ createdAt: '2026-12-26T10:00:00Z', label: { name: '⏳ waiting' }, actor: bot }];
    assert.deepEqual(checkTask(task({ timelineItems: { nodes } }), SINCE), []);
});

test('タスクの本文は、行頭の autopilot-task-…: で見分ける', () => {
    assert.ok(isTaskBody('autopilot-task-cron: 0 9 * * 1\n\nすること'));
    assert.ok(isTaskBody('前の行\r\n<!-- autopilot-task-at: 2026-12-27 09:00 -->'));
    assert.ok(isTaskBody('autopilot-task-cron：0 9 * * 1'));
    assert.ok(!isTaskBody('- `autopilot-task-cron:` を直す'));
    assert.ok(!isTaskBody(null));
});

const commit = (pr) => ({ oid: '0123456789abcdef', associatedPullRequests: { nodes: pr ? [pr] : [] } });
const pull = (over = {}) => ({ merged: true, baseRefName: 'develop', mergedBy: human, reviews: { nodes: [] }, ...over });

test('develop の commit は、人間がマージしたか Approve した PR のものだけを通す', () => {
    assert.deepEqual(checkCommit(commit(pull())), []);
    assert.deepEqual(checkCommit(commit(pull({ mergedBy: bot, reviews: { nodes: [{ author: human }] } }))), []);
    assert.equal(checkCommit(commit(pull({ mergedBy: bot, reviews: { nodes: [{ author: bot }] } }))).length, 1);
    assert.equal(checkCommit(commit(pull({ baseRefName: 'topic/x' }))).length, 1);
    assert.equal(checkCommit(commit(null)).length, 1);
});

const ruleset = () => ({
    enforcement: 'active',
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } },
    rules: [
        { type: 'deletion' },
        { type: 'non_fast_forward' },
        {
            type: 'pull_request',
            parameters: { required_approving_review_count: 1, dismiss_stale_reviews_on_push: true, require_last_push_approval: true },
        },
        { type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'x' }] } },
    ],
});

test('ルールセットがゆるむと知らせる', () => {
    assert.deepEqual(checkRuleset(ruleset()), []);
    assert.equal(checkRuleset(undefined).length, 1);
    assert.equal(checkRuleset({ ...ruleset(), enforcement: 'disabled' }).length, 1);
    const loose = ruleset();
    loose.rules[2].parameters.required_approving_review_count = 0;
    assert.match(checkRuleset(loose)[0], /承認が必須でない/);
    assert.ok(checkRuleset({ ...ruleset(), rules: [] }).length >= 5);
});

test('守りの workflow が無い・止まっていると知らせる', () => {
    const all = GUARD_WORKFLOWS.map((f) => ({ path: `.github/workflows/${f}`, state: 'active' }));
    assert.deepEqual(checkWorkflows(all), []);
    assert.equal(checkWorkflows(all.slice(1)).length, 1);
    assert.match(checkWorkflows([{ ...all[0], state: 'disabled_manually' }, ...all.slice(1)])[0], /止まっている/);
});

test('書きこみの数は、上限を超えたときだけ知らせる', () => {
    assert.deepEqual(checkVolume({ ...DAILY_LIMITS }), []);
    assert.equal(checkVolume({ ...DAILY_LIMITS, comments: DAILY_LIMITS.comments + 1 }).length, 1);
});

test('前に見終えた回の 2 時間前から見る。長くても 14 日まで', () => {
    assert.equal(lookbackFrom('2026-12-26T00:00:00Z', NOW), Date.parse('2026-12-25T22:00:00Z'));
    assert.equal(lookbackFrom('2026-11-01T00:00:00Z', NOW), Date.parse('2026-12-13T00:00:00Z'));
    assert.equal(lookbackFrom(undefined, NOW), Date.parse('2026-12-25T22:00:00Z'));
});

test('守りの設定のファイルを見分ける', () => {
    for (const p of ['.github/workflows/ci-cd.yml', '.claude/settings.json', 'CLAUDE.md', 'bin/bot-git', 'scripts/autopilot-watch/x.mjs']) {
        assert.ok(isGuardPath(p), p);
    }
    for (const p of ['docs/README.md', 'bin/lint-changed', 'packages/scratch-gui/CLAUDE.md']) assert.ok(!isGuardPath(p), p);
});

test('知らせの文に、人間がすることと見た範囲を入れる', () => {
    const report = renderReport({
        findings: ['x'],
        counts: { issues: 1, prs: 2, comments: 3 },
        tasks: 4,
        commits: 5,
        guardFiles: [],
        since: SINCE,
        runUrl: 'https://example.com/run',
    });
    assert.match(report, /\*\*1 件見つかりました/);
    assert.match(renderAlert(report), /人間がすること/);
    assert.ok(ALERT_TITLE);
});

const fakeGh = (open) => {
    const calls = [];
    return {
        calls,
        pages: () => open,
        gh: (args) => {
            calls.push(args);
            return 'https://github.com/o/r/issues/7\n';
        },
    };
};

test('初めての知らせは、Issue を作り、見つけたものをメンションつきのコメントでも書く', () => {
    const io = fakeGh([]);
    notify({ findings: ['タスクの #1 を作ったのが人間ではない'], body: '本文' }, io);
    assert.deepEqual(io.calls.map((c) => c.slice(0, 2).join(' ')), ['issue create', 'issue comment']);
    assert.equal(io.calls[1][2], 'https://github.com/o/r/issues/7');
    const comment = io.calls[1].at(-1);
    assert.match(comment, /^@takaokouji /);
    assert.match(comment, /タスクの #1 を作ったのが人間ではない/);
});

test('開いている知らせがあれば、コメントを 1 つ足すだけ', () => {
    const io = fakeGh([{ number: 7, title: ALERT_TITLE }]);
    notify({ findings: ['x'], body: '本文' }, io);
    assert.deepEqual(io.calls.map((c) => c.slice(0, 3).join(' ')), ['issue comment 7']);
});
