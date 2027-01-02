'use strict';
// 見分ける worker に渡す道具（MCP）。GitHub は関所を通して読むだけ・返事は形を確かめてから置く（#6130）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createTalkTools, handleRpc } = require('../src/talk-tools');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'talktools-'));

function setup(o = {}) {
    const dir = tmp();
    const calls = [];
    const env = { AUTOPILOT_TALK_REPLY_FILE: path.join(dir, 'reply.json'), AUTOPILOT_RESULT_FILE: path.join(dir, 'result.json'), AUTOPILOT_REPO: 'o/r', AUTOPILOT_OUTSIDE_FILE: path.join(dir, 'outside') };
    const tools = createTalkTools(env, {
        token: () => { if (o.noToken) throw new Error('no key'); return 'tok'; },
        runGate: (argv, e, d) => { calls.push({ argv, env: e }); d.stdout(o.out || '{"title":"x"}'); d.stderr(o.err || ''); return o.code || 0; },
    });
    return { dir, calls, env, tools, call: (name, args) => tools.call(name, args) };
}

test('GitHub は、決めた読み方だけ。引数から別のコマンドやリポジトリを作れない', () => {
    const s = setup();
    assert.equal(s.call('github_view', { kind: 'issue', number: 5 }).isError, false);
    assert.deepEqual(s.calls[0].argv.slice(0, 5), ['issue', 'view', '5', '--repo', 'o/r']);
    s.call('github_list', { kind: 'pr', search: '--web --repo evil/x', state: 'all' });
    assert.ok(s.calls[1].argv.includes('--search=--web --repo evil/x'));
    for (const a of [{ kind: 'repo', number: 5 }, { kind: 'issue', number: '5; rm' }, { kind: 'issue', number: -1 }, {}]) assert.equal(s.call('github_view', a).isError, true);
    assert.equal(s.call('github_list', { kind: 'issue', state: 'x' }).isError, true);
    assert.equal(s.call('github_comment', { number: 5 }).isError, true);
    assert.equal(s.calls.length, 2);
});

test('外の人の文に当たっても止めずに、番号だけを返す。返事の outside にも番号が入る（D32）', () => {
    const s = setup({ code: 3, out: '', err: '外の人 evil の文' });
    const r = s.call('github_view', { kind: 'issue', number: 9 });
    assert.match(r.text, /#9/);
    assert.doesNotMatch(r.text, /evil/);
    assert.equal(s.calls[0].env.AUTOPILOT_OUTSIDE_FILE, undefined, 'worker を止める記録を書かせない');
    s.call('submit', { reply: { kind: 'answer', found: ['x'] } });
    assert.deepEqual(JSON.parse(fs.readFileSync(s.env.AUTOPILOT_TALK_REPLY_FILE)).outside, [9]);
});

test('返事: 形が合わなければ置かずに誤りを返す。合えば置いて終わる', () => {
    const s = setup();
    const r = s.call('submit', { reply: { kind: 'epic' } });
    assert.equal(r.isError, true);
    assert.match(r.text, /title/);
    assert.equal(fs.existsSync(s.env.AUTOPILOT_RESULT_FILE), false);
    assert.equal(s.call('submit', { reply: { kind: 'unsure', found: ['分かりませんでした'] } }).isError, false);
    assert.equal(JSON.parse(fs.readFileSync(s.env.AUTOPILOT_TALK_REPLY_FILE)).kind, 'unsure');
    assert.equal(JSON.parse(fs.readFileSync(s.env.AUTOPILOT_RESULT_FILE)).signal, 'done');
});

test('トークンが取れなければ、GitHub を読めなかったと返して続けさせる', () => {
    const r = setup({ noToken: true }).call('github_view', { kind: 'issue', number: 5 });
    assert.equal(r.isError, true);
    assert.match(r.text, /読めません/);
});

test('MCP の受け答え: 初めの挨拶・道具の一覧・呼び出し・知らない口', () => {
    const { tools } = setup();
    assert.equal(handleRpc({ id: 1, method: 'initialize', params: { protocolVersion: 'v' } }, tools).result.protocolVersion, 'v');
    assert.deepEqual(handleRpc({ id: 2, method: 'tools/list' }, tools).result.tools.map((t) => t.name), ['github_view', 'github_list', 'submit']);
    assert.equal(handleRpc({ id: 3, method: 'tools/call', params: { name: 'nope' } }, tools).result.isError, true);
    assert.equal(handleRpc({ id: 4, method: 'x' }, tools).error.code, -32601);
    assert.equal(handleRpc({ method: 'notifications/initialized' }, tools), null);
});

test('bin/talk-mcp は 1 行ずつ受け答えし、壊れた行で落ちない', () => {
    const r = spawnSync('node', [path.join(__dirname, '..', 'bin', 'talk-mcp')], { input: 'x\n{"jsonrpc":"2.0","id":1,"method":"ping"}\n', encoding: 'utf8', env: { PATH: process.env.PATH } });
    assert.deepEqual(JSON.parse(r.stdout.trim()), { jsonrpc: '2.0', id: 1, result: {} });
});
