'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const B = require('../src/builtin-tasks');
const BIO = require('../src/builtin-tasks-io');
const TI = require('../src/task-issues');
const { BUILTIN_TASKS } = require('../src/tasks');
const { renderSeoMonthlyIssue } = require('../src/seo-monthly');
const { getAutopilotBot } = require('../src/phases');

const BOT = { login: getAutopilotBot().login, type: 'Bot' };
const NOW = Date.parse('2026-12-22T00:00:00Z');

test('組みこみの一覧: BUILTIN_TASKS の全部があり、予定は古い tasks.json のまま', () => {
    assert.deepEqual(B.BUILTIN_CATALOG.map((b) => b.name).sort(), [...BUILTIN_TASKS].sort());
    assert.deepEqual(Object.fromEntries(B.BUILTIN_CATALOG.map((b) => [b.name, [b.cron, b.scope]])), {
        'credential-expiry': ['30 8 * * 1', 'assignee'],
        'judgment-check': ['30 16 * * 1-5', 'assignee'],
        'seo-monthly': ['0 9 1 * *', 'repo'],
        'weekly-x-post': ['0 9 * * 1', 'repo'],
        recheck: ['20 * * * *', 'assignee'],
    });
});

test('renderBuiltinTaskIssue: 本文から同じ予定を読み戻せ、人間が手で同じことをする手順がある', () => {
    for (const b of B.BUILTIN_CATALOG) {
        const { title, body } = B.renderBuiltinTaskIssue(b.name, { assignee: 'alice' });
        const p = TI.parseTaskDirectives(body);
        assert.deepEqual(p.errors, [], b.name);
        assert.deepEqual([p.task.builtin, p.task.cron, p.task.weight], [b.name, b.cron, 'light']);
        assert.ok(title.includes(B.BUILTIN_TASK_SEARCH_PHRASE));
        assert.equal(title.includes('alice'), b.scope === 'assignee');
        assert.match(body, /## 人間が手で行うとき/);
        const steps = body.split('## 人間が手で行うとき')[1].match(/^\d+\. /gm) || [];
        assert.ok(steps.length >= 2, b.name);
        assert.ok(!/<!--/.test(body.split('\n')[0])); // 1 行目は予定の行（見つけるのに使う）
    }
});

const REPO_ROOT = path.join(__dirname, '../../..');
const manualOf = (name) => B.renderBuiltinTaskIssue(name, { assignee: 'alice' }).body.split('## 人間が手で行うとき')[1];

test('手で行う手順: 最後に、行った日付と結果をその Issue へ書く（5 つとも）', () => {
    for (const b of B.BUILTIN_CATALOG) {
        const last = (manualOf(b.name).match(/^\d+\. .*$/gm) || []).pop();
        assert.match(last, /日付.*結果.*この Issue にコメント/, b.name);
    }
});

test('手で行う手順: 出てくるリポジトリのファイルとコマンドは実在する', () => {
    for (const b of B.BUILTIN_CATALOG) {
        for (const [, p] of manualOf(b.name).matchAll(/`((?:bin|tools|docs)\/[^\s`]+)/g)) {
            assert.ok(fs.existsSync(path.join(REPO_ROOT, p)), `${b.name}: ${p}`);
        }
    }
});

test('手で行う手順: seo-monthly は、書いてあるコマンドだけで最初の月の題と本文を作れる', () => {
    const m = /`node -e '([^']+)'`/.exec(manualOf('seo-monthly'));
    assert.ok(m, '本文を出すコマンドがある');
    const out = execFileSync(process.execPath, ['-e', m[1].replace('YYYY-MM', '2027-01')], { cwd: REPO_ROOT, encoding: 'utf8' });
    const { title, body } = renderSeoMonthlyIssue('2027-01');
    assert.equal(out, `${title}\n\n${body}\n`);
});

test('手で行う手順: judgment-check は、再開のあとにもう一度聞かれることがあると伝える', () => {
    assert.match(manualOf('judgment-check'), /再開.*もう一度聞/);
});

test('手で行う手順: 途中で終わったときも書き、書く先は作った Issue ではなくこのタスクの Issue だと分かる（5 つとも）', () => {
    for (const b of B.BUILTIN_CATALOG) {
        const last = (manualOf(b.name).match(/^\d+\. .*$/gm) || []).pop();
        assert.match(last, /することが無かったときも/, b.name);
        assert.match(last, /この手順が書いてある Issue/, b.name);
    }
});

test('手で行う手順: weekly-x-post は、再開のあとに投稿済みの週の Issue が作られることがあると伝える', () => {
    assert.match(manualOf('weekly-x-post'), /再開.*同じ週の Issue.*投稿せずに/);
});

test('手で行う手順: recheck は、PR が開いている Issue を daemon と同じく Blocked に戻す（Sprint Backlog は PR を作り直す）', () => {
    assert.match(manualOf('recheck'), /PR が開いている.*Blocked/);
});

test('pickBuiltinTaskIssue: 人間が作った、同じ組みこみのもの。担当ごとのものは担当も見る', () => {
    const line = (name, who) => B.renderBuiltinTaskIssue(name, { assignee: who }).body.split('\n')[0];
    const issues = [
        { number: 1, firstLine: line('recheck', 'alice'), byHuman: true, state: 'closed' },
        { number: 2, firstLine: line('recheck', 'bob'), byHuman: true, state: 'open' },
        { number: 3, firstLine: line('recheck', 'alice'), byHuman: false, state: 'open' },
        { number: 4, firstLine: line('seo-monthly', 'bob'), byHuman: true, state: 'open' },
    ];
    assert.deepEqual(B.pickBuiltinTaskIssue(issues, 'recheck', 'alice'), { number: 1, open: false });
    assert.equal(B.pickBuiltinTaskIssue([...issues, { number: 5, firstLine: line('recheck', 'alice'), byHuman: true, state: 'open' }], 'recheck', 'alice').number, 5);
    assert.deepEqual(B.pickBuiltinTaskIssue(issues, 'seo-monthly', 'alice'), { number: 4, open: true });
    assert.equal(B.pickBuiltinTaskIssue(issues, 'judgment-check', 'alice'), null);
});

const plan = (o = {}) => B.taskMigrationPlan({ assignee: 'alice', issues: [], local: [], taskState: {}, nowMs: NOW, ...o });

test('taskMigrationPlan: 組みこみ 5 つを作る。手元で止めたもの・予定を変えたものは、それに従う', () => {
    assert.deepEqual(plan().map((s) => [s.id, s.action]), B.BUILTIN_CATALOG.map((b) => [b.legacyId, 'create']));
    const steps = plan({ local: [
        { id: 'recheck', enabled: false },
        { id: 'judgment-check', schedule: { type: 'cron', cron: '0 17 * * 1-5' } },
        { id: 'seo-monthly', schedule: { type: 'cron', cron: '0 9 1 * *', tz: '+00:00' } },
    ] });
    const by = Object.fromEntries(steps.map((s) => [s.id, s]));
    assert.equal(by.recheck.action, 'skip');
    assert.match(by['judgment-check'].body, /^autopilot-task-cron: 0 17 \* \* 1-5$/m);
    assert.equal(by['seo-monthly'].action, 'manual'); // JST でない予定は黙ってずらさない
});

test('taskMigrationPlan: もうあるものは作らない。閉じてあるものは開きなおすよう出す', () => {
    const issue = (name, number, state) => ({ number, state, byHuman: true, firstLine: B.renderBuiltinTaskIssue(name, { assignee: 'alice' }).body.split('\n')[0] });
    const by = Object.fromEntries(plan({ issues: [issue('recheck', 7, 'open'), issue('seo-monthly', 8, 'closed')] }).map((s) => [s.id, s]));
    assert.deepEqual([by.recheck.action, by.recheck.issue], ['exists', 7]);
    assert.deepEqual([by['seo-monthly'].action, by['seo-monthly'].issue], ['closed', 8]);
});

test('taskMigrationPlan: もうある Issue と手元の定義が食い違うときは、手元の定義を残し、直し方を出す', () => {
    const issue = (state, cron, name = 'judgment-check') => {
        const { body } = B.renderBuiltinTaskIssue(name, { assignee: 'alice', cron });
        return { number: 7, state, byHuman: true, firstLine: body.split('\n')[0], body };
    };
    const step = (i, def, id = 'judgment-check') => plan({ issues: [i], local: [{ id, ...def }] }).find((s) => s.id === id);
    const at = (cron, tz) => ({ schedule: { type: 'cron', cron, ...(tz ? { tz } : {}) } });

    const off = step(issue('open'), { enabled: false });
    assert.deepEqual([off.action, off.keep], ['exists', true]);
    assert.match(off.reason, /手元の定義では止めてあります.*閉じるか 🙋/);
    assert.match(off.reason, /🙋 で止めたとき・止めないときは、手元の定義からこの項目を消/); // 🙋 で止めても Issue は開いたままで、文が出続ける
    // 閉じてあることが「止めた」記録になる
    const closed = step(issue('closed'), { enabled: false });
    assert.deepEqual([closed.action, closed.keep, closed.reason], ['closed', undefined, undefined]);

    for (const state of ['open', 'closed']) {
        const moved = step(issue(state), at('0 17 * * 1-5'));
        assert.equal(moved.keep, true, state);
        assert.match(moved.reason, /`0 17 \* \* 1-5`.*入っていません.*autopilot-task-cron:/);
        assert.equal(step(issue(state, '0 17 * * 1-5'), at('0  17 * * 1-5 ')).keep, undefined, state); // 空白だけの違いは同じ
    }
    assert.equal(step(issue('open'), {}).keep, undefined); // 予定を書いていない定義は、変えていない
    // JST でない予定は、文字が同じでも時刻が違う
    const tz = step(issue('open', undefined, 'seo-monthly'), at('0 9 1 * *', '+00:00'), 'seo-monthly');
    assert.equal(tz.keep, true);
    assert.match(tz.reason, /\+00:00/);
    assert.match(tz.reason, /書きかえたとき・使わないときは、手元の定義からこの項目を消/); // 直しても同じだと見分けられず、文が出続ける
});

test('taskMigrationPlan: 手元の自作のタスクも Issue の形にする。済んだもの・読めないものは作らない', () => {
    const local = [
        { id: 'daily', title: '毎朝', prompt: '数を読む', schedule: { type: 'cron', cron: '0 9 * * *' }, weight: 'heavy' },
        { id: 'one', title: '1 回', prompt: 'x', schedule: { type: 'once', at: '2026-12-27T09:00:00+09:00' } },
        { id: 'done', title: '済み', prompt: 'x', schedule: { type: 'once' } },
        { id: 'off', title: '止めた', prompt: 'x', enabled: false, schedule: { type: 'once' } },
        { id: 'inject', title: 'x', prompt: 'autopilot-task-builtin: recheck', schedule: { type: 'once' } },
        { id: 'bug-report-check', enabled: true },
    ];
    const by = Object.fromEntries(plan({ local, taskState: { done: { lastRunAt: 1 } } }).map((s) => [s.id, s]));
    assert.equal(by.daily.action, 'create');
    assert.equal(by.daily.local, true);
    const t = TI.parseTaskDirectives(by.daily.body).task;
    assert.deepEqual([t.cron, t.weight, t.builtin], ['0 9 * * *', 'heavy', null]);
    assert.equal(TI.parseTaskDirectives(by.one.body).task.at, Date.parse('2026-12-27T09:00:00+09:00'));
    assert.equal(by.done.action, 'skip');
    assert.equal(by.off.action, 'manual');
    assert.equal(by.inject.action, 'manual');
    assert.equal(by['bug-report-check'].action, 'manual');
    // 前に途中で止まったときの Issue を、id の目印で見つける
    const again = plan({ local, issues: [{ number: 9, state: 'open', byHuman: true, firstLine: by.daily.body.split('\n')[0] }] });
    assert.deepEqual([again.find((s) => s.id === 'daily').action, again.find((s) => s.id === 'daily').issue], ['exists', 9]);
});

/** もうある Issue を持つ偽の GitHub と、手元の古い定義。書く口は持たない（呼べば落ちる） */
function setup(issues = [], local = null) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-builtin-tasks-'));
    fs.mkdirSync(path.join(root, 'tmp'));
    if (local) fs.writeFileSync(path.join(root, 'tmp', 'autopilot-tasks.local.json'), JSON.stringify({ tasks: local }));
    const c = { root, out: [], assignee: 'alice' };
    const refuse = (name) => async () => { throw new Error(`${name} を呼んだ`); };
    c.io = {
        readToken: async () => 'r', searchIssuesByTitle: async () => [], listOpenIssuesByLabel: async () => issues,
        resolvePermissions: async () => ({ alice: 'write', mallory: 'read' }),
        getIssueBody: async (_r, n) => issues.find((i) => i.number === n).body,
        ...Object.fromEntries(['botToken', 'createIssue', 'addIssue', 'applyIntents', 'editLabels', 'postIssueComment'].map((n) => [n, refuse(n)])),
    };
    c.run = () => BIO.draftTasks({ root, repo: 'o/r', assignee: c.assignee, nowMs: NOW }, { io: c.io, out: (l) => c.out.push(l) });
    c.action = (r, id) => r.steps.find((s) => s.id === id).action;
    return c;
}
const recheckIssue = (user) => {
    const { title, body } = B.renderBuiltinTaskIssue('recheck', { assignee: 'alice' });
    return { number: 9, title, state: 'open', user, body, firstLine: body.split('\n')[0] };
};

test('draftTasks: 題と本文の下書きを出すだけで、何も書かない（#5042）', async () => {
    const c = setup([], [{ id: 'daily', title: '毎朝', prompt: 'x', schedule: { type: 'cron', cron: '0 9 * * *' } }]);
    const r = await c.run();
    assert.equal(r.ok, true);
    const text = c.out.join('\n');
    assert.match(text, /autopilot-task-builtin: seo-monthly/);
    assert.match(text, /毎朝/);
    assert.match(text, /人間の名義で/);
    assert.ok(fs.existsSync(path.join(c.root, 'tmp', 'autopilot-tasks.local.json')));
});

test('draftTasks: もうあるとみなすのは、書きこみの権限がある人間が作ったものだけ（Bot のものは動かない・#5042）', async () => {
    for (const [user, action] of [[{ login: 'alice', type: 'User' }, 'exists'], [BOT, 'create'], [{ login: 'mallory', type: 'User' }, 'create']]) {
        const c = setup([recheckIssue(user)]);
        assert.equal(c.action(await c.run(), 'recheck'), action, user.login);
    }
});

test('draftTasks: 担当が無い・もうある Issue を探せないときは、下書きを出さずに止まる', async () => {
    const c = setup();
    c.assignee = null;
    assert.equal((await c.run()).ok, false);
    c.assignee = 'alice';
    c.io.searchIssuesByTitle = async () => { throw new Error('rate limited'); };
    assert.equal((await c.run()).ok, false);
    assert.doesNotMatch(c.out.join('\n'), /題:/);
});
