'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { run } = require('../bin/epic-turn');
const { parseTurnComment } = require('../src/epic-turn');

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };
const PAGE = 'https://claude.ai/artifact/11111111-2222-3333-4444-555555555555';

/** bin/bot-gh の代わり。コメントを 1 つの配列に持ち、呼ばれた引数を残す */
function fakeGh(comments = []) {
    const calls = [];
    const gh = (args, input) => {
        calls.push(args);
        if (args.includes('POST')) { comments.push({ id: 100 + comments.length, user: BOT, body: JSON.parse(input).body }); return '{}'; }
        if (args.includes('PATCH')) { comments.find((c) => args.some((a) => a.endsWith(`/${c.id}`))).body = JSON.parse(input).body; return '{}'; }
        return comments.map((c) => JSON.stringify(c)).join('\n');
    };
    return { gh, calls, comments };
}

test('bin/epic-turn: はじめは書き、次からは同じ 1 つのコメントを書きかえる', async () => {
    const f = fakeGh();
    const first = await run(['5985', 'asking', '--url', PAGE], { gh: f.gh, now: 1000, repo: 'o/r' });
    assert.equal(first.state, 'asking');
    await run(['5985', 'designing'], { gh: f.gh, now: 2000, repo: 'o/r' });
    assert.equal(f.comments.length, 1);
    assert.equal(parseTurnComment(f.comments[0].body).state, 'designing');
});

test('bin/epic-turn: 読むのは Bot の印のコメントだけ（外の人の文を出さない）', async () => {
    const f = fakeGh();
    await run(['7', 'checking'], { gh: f.gh, now: 1000, repo: 'o/r' });
    const jq = f.calls[0][f.calls[0].indexOf('--jq') + 1];
    assert.match(jq, /\.user\.type == "Bot"/);
    assert.match(jq, /startswith\("<!-- autopilot-turn "\)/);
});

test('bin/epic-turn: 直した時刻を、確かめ・終わりの印にも引きつぐ（D48）', async () => {
    const f = fakeGh();
    await run(['7', 'fixing', '--pr', '12'], { gh: f.gh, now: 1000, repo: 'o/r' });
    await run(['7', 'done'], { gh: f.gh, now: 5000, repo: 'o/r' });
    assert.equal(parseTurnComment(f.comments[0].body).fixedAt, 5000);
});

test('bin/epic-turn: 入力が違えば、GitHub を呼ばずに断る', async () => {
    const f = fakeGh();
    for (const argv of [[], ['7'], ['7', 'reading'], ['7', 'asking'], ['7', 'fixing', '--pull', '1'], ['7', 'fixing', '--pr']]) {
        await assert.rejects(run(argv, { gh: f.gh, now: 1, repo: 'o/r' }), Error, argv.join(' '));
    }
    assert.equal(f.calls.length, 0);
});
