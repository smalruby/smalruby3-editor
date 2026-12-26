'use strict';
// 宣言の base の topic が先に消えていたら、develop 宛てにする（#3793）
const test = require('node:test');
const assert = require('node:assert');

const { dropBaseDirective, parseBaseBranch, parseAfterIssues } = require('../src/phases');
const daemon = require('../src/daemon');

const TOPIC = 'topic/foo-1';

test('dropBaseDirective: autopilot-base の行だけを消し、ほかのディレクティブと本文を残す', () => {
    assert.strictEqual(
        dropBaseDirective(`autopilot-base: ${TOPIC}\nautopilot-after: #10\n\n本文\n`),
        'autopilot-after: #10\n\n本文\n',
    );
    assert.strictEqual(dropBaseDirective(`autopilot-base: \`${TOPIC}\`\r\n\r\n本文`), '本文');
    assert.strictEqual(dropBaseDirective(`<!-- autopilot-base: ${TOPIC} -->\n\n本文`), '本文');
});

test('dropBaseDirective: 文の途中の言及は消さない', () => {
    const body = `autopilot-base: ${TOPIC}\n\n本文の \`autopilot-base: ${TOPIC}\` は言及`;
    assert.strictEqual(dropBaseDirective(body), `本文の \`autopilot-base: ${TOPIC}\` は言及`);
});

test('dropBaseDirective: 複数行の HTML コメントを壊さない', () => {
    const out = dropBaseDirective(`<!-- autopilot-base: ${TOPIC}\nautopilot-after: #10 -->\n本文`);
    assert.strictEqual(parseBaseBranch(out), null);
    assert.deepStrictEqual(parseAfterIssues(out), [10]);
    assert.ok(out.startsWith('<!--'));
});

test('dropBaseDirective: 宣言がコメントの最後の行にあるときは、コメントの閉じを残す（残さないと本文が全部隠れる）', () => {
    assert.strictEqual(
        dropBaseDirective(`<!--\nautopilot-after: #10\nautopilot-base: ${TOPIC} -->\n本文`),
        '<!--\nautopilot-after: #10\n-->\n本文',
    );
    assert.strictEqual(dropBaseDirective(`<!--\r\nautopilot-base: ${TOPIC} -->\r\n本文`), '<!--\r\n-->\r\n本文');
});

test('dropBaseDirective: 「ベースブランチ」の節の宣言が残るときは develop を明示する', () => {
    const body = `## ベースブランチ\n\n\`${TOPIC}\`\n`;
    assert.strictEqual(parseBaseBranch(dropBaseDirective(body)), 'develop');
    assert.ok(dropBaseDirective(body).endsWith(body));
});

const user = (login) => ({ login, type: 'User' });

/** resolveDispatchBase の差し替え。exists は branchExists の答え、body はいまの本文 */
function fixture({ exists, body = `autopilot-base: ${TOPIC}\n\n本文`, updateFails = false, editor = 'owner' }) {
    const calls = { exists: [], updates: [], logs: [] };
    const state = { directives: new Map([[7, { base: TOPIC, after: [] }]]) };
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b',
        branchExists: async (repo, branch) => { calls.exists.push(branch); return exists; },
        getIssueBody: async () => body,
        getIssueAuthorship: async () => ({ author: user('owner'), edits: [{ at: 1, editor: user(editor) }] }),
        resolvePermissions: async () => ({ owner: 'admin', stranger: 'read' }),
        updateIssueBody: async (repo, n, text, token) => {
            if (updateFails) throw new Error('boom');
            calls.updates.push([n, text, token]);
        },
    };
    const run = (base, item = { issue: 7 }) => daemon.resolveDispatchBase(item, base, { repo: 'o/r' }, state, (m) => calls.logs.push(m), deps);
    return { calls, state, run };
}

test('resolveDispatchBase: 宣言が無い・topic でない base は確かめずにそのまま使う', async () => {
    const f = fixture({ exists: false });
    assert.strictEqual(await f.run(null), 'develop');
    assert.strictEqual(await f.run('release/1'), 'release/1');
    assert.deepStrictEqual(f.calls.exists, []);
});

test('resolveDispatchBase: topic があれば、または分からなければ、宣言のまま使う', async () => {
    for (const exists of [true, null]) {
        const f = fixture({ exists });
        assert.strictEqual(await f.run(TOPIC), TOPIC);
        assert.deepStrictEqual(f.calls.updates, []);
        assert.ok(f.state.directives.has(7));
    }
});

test('resolveDispatchBase: topic が消えていれば develop にし、Bot で本文の行を消して、キャッシュを捨てる', async () => {
    const f = fixture({ exists: false });
    assert.strictEqual(await f.run(TOPIC), 'develop');
    assert.deepStrictEqual(f.calls.updates, [[7, '本文', 'b']]);
    assert.ok(!f.state.directives.has(7));
    assert.ok(f.calls.logs.some((l) => l.includes(TOPIC) && l.includes('develop')));
});

test('resolveDispatchBase: 本文を書けなくても develop で進める', async () => {
    const f = fixture({ exists: false, updateFails: true });
    assert.strictEqual(await f.run(TOPIC), 'develop');
    assert.ok(f.calls.logs.some((l) => /boom/.test(l)));
});

test('resolveDispatchBase: キャッシュのあとで人間が base を書きかえていたら、本文に触らず着手を見送る', async () => {
    const f = fixture({ exists: false, body: 'autopilot-base: topic/bar-2\n\n本文' });
    assert.strictEqual(await f.run(TOPIC), null);
    assert.deepStrictEqual(f.calls.updates, []);
    assert.ok(!f.state.directives.has(7));
});

test('resolveDispatchBase: タスクの Issue の本文は書きかえない（最後に書いた人が Bot になると動かなくなる）', async () => {
    const f = fixture({ exists: false });
    assert.strictEqual(await f.run(TOPIC, { issue: 7, kind: 'Task' }), 'develop');
    assert.deepStrictEqual(f.calls.updates, []);
});

test('resolveDispatchBase: 信用しない人が最後に書いた本文は書きかえない（Bot が最後の書き手になると、次から信用してしまう）', async () => {
    const f = fixture({ exists: false, editor: 'stranger' });
    assert.strictEqual(await f.run(TOPIC), 'develop');
    assert.deepStrictEqual(f.calls.updates, []);
});
