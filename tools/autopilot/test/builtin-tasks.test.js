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

test('pickBuiltinTaskIssue: Bot が作った、同じ組みこみのもの。担当ごとのものは担当も見る', () => {
    const line = (name, who) => B.renderBuiltinTaskIssue(name, { assignee: who }).body.split('\n')[0];
    const issues = [
        { number: 1, firstLine: line('recheck', 'alice'), user: BOT, state: 'closed' },
        { number: 2, firstLine: line('recheck', 'bob'), user: BOT, state: 'open' },
        { number: 3, firstLine: line('recheck', 'alice'), user: { login: 'mallory', type: 'User' }, state: 'open' },
        { number: 4, firstLine: line('seo-monthly', 'bob'), user: BOT, state: 'open' },
    ];
    assert.deepEqual(B.pickBuiltinTaskIssue(issues, 'recheck', 'alice'), { number: 1, open: false });
    assert.equal(B.pickBuiltinTaskIssue([...issues, { number: 5, firstLine: line('recheck', 'alice'), user: BOT, state: 'open' }], 'recheck', 'alice').number, 5);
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
    const issue = (name, number, state) => ({ number, state, user: BOT, firstLine: B.renderBuiltinTaskIssue(name, { assignee: 'alice' }).body.split('\n')[0] });
    const by = Object.fromEntries(plan({ issues: [issue('recheck', 7, 'open'), issue('seo-monthly', 8, 'closed')] }).map((s) => [s.id, s]));
    assert.deepEqual([by.recheck.action, by.recheck.issue], ['exists', 7]);
    assert.deepEqual([by['seo-monthly'].action, by['seo-monthly'].issue], ['closed', 8]);
});

test('taskMigrationPlan: もうある Issue と手元の定義が食い違うときは、手元の定義を残し、直し方を出す', () => {
    const issue = (state, cron, name = 'judgment-check') => {
        const { body } = B.renderBuiltinTaskIssue(name, { assignee: 'alice', cron });
        return { number: 7, state, user: BOT, firstLine: body.split('\n')[0], body };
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
    const again = plan({ local, issues: [{ number: 9, state: 'open', user: BOT, firstLine: by.daily.body.split('\n')[0] }] });
    assert.deepEqual([again.find((s) => s.id === 'daily').action, again.find((s) => s.id === 'daily').issue], ['exists', 9]);
});

/** Issue と Project を持つ偽の GitHub と、手元の古い定義 */
function setup(local) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-builtin-tasks-'));
    fs.mkdirSync(path.join(root, 'tmp'));
    const file = (n) => path.join(root, 'tmp', n);
    if (local) fs.writeFileSync(file('autopilot-tasks.local.json'), JSON.stringify({ tasks: local }));
    fs.writeFileSync(file('autopilot-tasks-state.json'), '{}');
    const issues = [];
    const items = new Map();
    const c = { root, file, issues, items, out: [], daemon: null, fields: { Kind: { id: 'k', options: { Task: 't' } }, Status: { id: 's', options: { Backlog: 'b' } } } };
    const summary = (i) => ({ number: i.number, title: i.title, state: i.state, firstLine: i.body.split('\n')[0], user: BOT });
    c.io = {
        readToken: async () => 'r', botToken: async () => 'b',
        searchIssuesByTitle: async (_r, phrase) => (c.searchLag ? [] : issues.filter((i) => i.title.includes(phrase)).map(summary)),
        listOpenIssuesByLabel: async (_r, q) => issues.filter((i) => i.state === 'open' && i.labels.includes(q.label)).map(summary),
        getIssueBody: async (_r, n) => {
            if (c.bodyDown) throw new Error('body down');
            return issues.find((i) => i.number === n).body;
        },
        listItems: async () => [...items.values()],
        getProject: async () => ({ id: 'P' }), getFields: async () => c.fields,
        createIssue: async (_r, i) => { const number = 100 + issues.length; issues.push({ ...i, number, state: 'open' }); return number; },
        addIssue: async (_o, _p, _r, n) => {
            if (c.projectDown) throw new Error('project down');
            if (!items.has(n)) items.set(n, { issue: n, itemId: `I${n}` });
            return `I${n}`;
        },
        applyIntents: async (_x, id, intents) => {
            const it = [...items.values()].find((x) => x.itemId === id);
            for (const i of intents) it[i.field.toLowerCase()] = i.value;
        },
    };
    c.run = (o = {}) => BIO.migrateTasks({ root, owner: 'o', project: 4, repo: 'o/r', assignee: 'alice', port: 1, nowMs: NOW, ...o },
        { io: c.io, out: (l) => c.out.push(l), fetchTasks: async () => c.daemon });
    return c;
}

test('migrateTasks: 既定は dry-run で、何も書かない。作る題と本文を出す', async () => {
    const c = setup([{ id: 'daily', title: '毎朝', prompt: 'x', schedule: { type: 'cron', cron: '0 9 * * *' } }]);
    assert.equal((await c.run()).ok, true);
    assert.equal(c.issues.length, 0);
    assert.ok(fs.existsSync(c.file('autopilot-tasks.local.json')));
    assert.match(c.out.join('\n'), /autopilot-task-builtin: seo-monthly/);
});

test('migrateTasks --apply: Kind=Task・Backlog で入れ、🙋 は付けない（聞くのは daemon）。もう一度流しても増えない', async () => {
    const c = setup();
    c.searchLag = true; // 作った直後は search に出ない
    assert.equal((await c.run({ apply: true })).ok, true);
    assert.equal(c.issues.length, 5);
    for (const i of c.issues) {
        assert.deepEqual(i.labels, ['🤖 autopilot']);
        assert.deepEqual(i.assignees, ['alice']);
    }
    assert.ok([...c.items.values()].every((it) => it.kind === 'Task' && it.status === 'Backlog'));
    assert.ok(!fs.existsSync(c.file('autopilot-tasks-state.json'))); // 残りが無いので、古い記録も消す
    await c.run({ apply: true });
    assert.equal(c.issues.length, 5);
});

test('migrateTasks --apply: Project に入れそこねたものは、次に流したときに直す。人間が動かした Status は変えない', async () => {
    const c = setup();
    c.projectDown = true;
    const r = await c.run({ apply: true });
    assert.equal(r.ok, false);
    assert.ok(fs.existsSync(c.file('autopilot-tasks-state.json')));
    const made = c.issues.length;
    c.projectDown = false;
    assert.equal((await c.run({ apply: true })).ok, true);
    assert.equal(c.issues.length, 5);
    assert.ok(made >= 1 && c.items.size === 5);
    c.items.get(100).status = 'Icebox';
    await c.run({ apply: true });
    assert.equal(c.items.get(100).status, 'Icebox');
});

test('migrateTasks --apply: 手元の定義は --local のときだけ移し、移したものから外す', async () => {
    const local = [{ id: 'daily', title: '毎朝', prompt: 'x', schedule: { type: 'cron', cron: '0 9 * * *' } },
        { id: 'off', title: '止めた', prompt: 'x', enabled: false, schedule: { type: 'once' } }];
    const c = setup(local);
    await c.run({ apply: true });
    assert.equal(c.issues.length, 5);
    assert.ok(fs.existsSync(c.file('autopilot-tasks-state.json')));
    await c.run({ apply: true, local: true });
    assert.equal(c.issues.length, 6);
    assert.deepEqual(JSON.parse(fs.readFileSync(c.file('autopilot-tasks.local.json'), 'utf8')).tasks.map((t) => t.id), ['off']);
});

test('migrateTasks --apply: 止めてある組みこみは、2 回流しても作らず、止めたことを手元の定義に残す', async () => {
    const c = setup([{ id: 'recheck', enabled: false },
        { id: 'judgment-check', schedule: { type: 'cron', cron: '0 17 * * 1-5' } },
        { id: 'daily', title: '毎朝', prompt: 'x', schedule: { type: 'cron', cron: '0 9 * * *' } }]);
    for (let i = 0; i < 2; i++) {
        c.out.length = 0;
        assert.equal((await c.run({ apply: true, local: true })).ok, true);
        assert.equal(c.issues.length, 5); // 組みこみ 4 つと自作の 1 つ
        assert.ok(!c.issues.some((x) => x.body.startsWith('autopilot-task-builtin: recheck')));
        // 予定を変えた組みこみと自作のタスクは外れ、止めたものだけが残る
        assert.deepEqual(JSON.parse(fs.readFileSync(c.file('autopilot-tasks.local.json'), 'utf8')).tasks, [{ id: 'recheck', enabled: false }]);
        assert.match(c.out.join('\n'), /手元の定義が残っています: recheck（止めてあります）/);
    }
    assert.ok(c.issues.some((x) => /^autopilot-task-cron: 0 17 \* \* 1-5$/m.test(x.body)));
});

const localIds = (c) => (fs.existsSync(c.file('autopilot-tasks.local.json'))
    ? JSON.parse(fs.readFileSync(c.file('autopilot-tasks.local.json'), 'utf8')).tasks.map((t) => t.id) : []);

test('migrateTasks: 止めた・予定を変えた組みこみの Issue が開いていれば、何度流しても手元の定義に残し、食い違いを出す', async () => {
    const c = setup();
    await c.run({ apply: true });
    const before = JSON.stringify(c.issues);
    fs.writeFileSync(c.file('autopilot-tasks.local.json'), JSON.stringify({ tasks: [{ id: 'recheck', enabled: false },
        { id: 'judgment-check', schedule: { type: 'cron', cron: '0 17 * * 1-5' } },
        { id: 'weekly-x-post', schedule: { type: 'cron', cron: '0 9 * * 1' } }] }));
    for (const apply of [false, true, true, true]) {
        c.out.length = 0;
        assert.equal((await c.run({ apply })).ok, true);
        const text = c.out.join('\n');
        assert.match(text, /recheck: もうある #\d+（手元の定義では止めてあります/);
        assert.match(text, /judgment-check: もうある #\d+（手元の定義の予定 `0 17 \* \* 1-5`/);
        // 予定が同じものだけが外れる
        assert.deepEqual(localIds(c), apply ? ['recheck', 'judgment-check'] : ['recheck', 'judgment-check', 'weekly-x-post']);
    }
    assert.equal(JSON.stringify(c.issues), before); // もうある Issue は閉じない・書きかえない

    // 人間が Issue の予定を書きかえ、止めるほうを閉じると、手元の定義から外れる
    const of = (name) => c.issues.find((i) => i.body.startsWith(`autopilot-task-builtin: ${name}`));
    of('judgment-check').body = of('judgment-check').body.replace(/^autopilot-task-cron: .*$/m, 'autopilot-task-cron: 0 17 * * 1-5');
    of('recheck').state = 'closed';
    await c.run({ apply: true });
    assert.deepEqual(localIds(c), []);
});

test('migrateTasks --apply: 予定を比べる Issue の本文を読めないときは止まり、手元の定義を消さない', async () => {
    const c = setup();
    await c.run({ apply: true });
    fs.writeFileSync(c.file('autopilot-tasks.local.json'), JSON.stringify({ tasks: [{ id: 'judgment-check', schedule: { type: 'cron', cron: '0 17 * * 1-5' } }] }));
    c.bodyDown = true;
    assert.equal((await c.run({ apply: true })).ok, false);
    assert.deepEqual(localIds(c), ['judgment-check']);
});

test('migrateTasks --apply: 済んだ 1 回の自作のタスクは、これまでどおり手元の定義から外す', async () => {
    const c = setup([{ id: 'done', title: '済み', prompt: 'x', schedule: { type: 'once' } }]);
    fs.writeFileSync(c.file('autopilot-tasks-state.json'), JSON.stringify({ done: { lastRunAt: 1 } }));
    await c.run({ apply: true, local: true });
    assert.equal(c.issues.length, 5);
    assert.ok(!fs.existsSync(c.file('autopilot-tasks.local.json')));
});

test('migrateTasks --apply: 古い daemon が動いている・Kind に Task が無い・探せない・担当が無いときは、何も作らない', async () => {
    const c = setup();
    c.daemon = { tasks: [], issues: [] };
    assert.equal((await c.run({ apply: true })).ok, false);
    c.daemon = { issues: [], rechecks: [] };
    c.fields = { ...c.fields, Kind: { id: 'k', options: { Issue: 'i' } } };
    assert.equal((await c.run({ apply: true })).ok, false);
    c.fields.Kind.options.Task = 't';
    const search = c.io.searchIssuesByTitle;
    c.io.searchIssuesByTitle = async () => { throw new Error('rate limited'); };
    assert.equal((await c.run({ apply: true })).ok, false);
    c.io.searchIssuesByTitle = search;
    assert.equal((await c.run({ apply: true, assignee: null })).ok, false);
    assert.equal(c.issues.length, 0);
});
