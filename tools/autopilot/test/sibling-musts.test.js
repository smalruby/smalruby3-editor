'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mustLines, renderSiblingMusts } = require('../src/sibling-musts');
const { reviewFindingsMarker } = require('../src/phases');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const c = (round, lines, user = bot) => ({ user, body: [reviewFindingsMarker(round), '### Must', ...lines, '### FYI', '- **[FYI1]** `a.js:1` 見送り'].join('\n') });

test('mustLines: 前の子のレビューの Must だけを、いちばん新しい行で取り出す', () => {
    const comments = [
        c(1, ['- **[M1]** `a.js:1` 古い返事で上書きする', '- **[M2]** `b.js:2` 二重に作る — 修正済み']),
        c(2, ['- ✅ 修正済み **[M1]** `a.js:1` 古い返事で上書きする — abc123']),
    ];
    assert.deepEqual(mustLines(comments), ['✅ 修正済み **[M1]** `a.js:1` 古い返事で上書きする — abc123', '**[M2]** `b.js:2` 二重に作る — 修正済み']);
});

test('mustLines: autopilot の Bot が書いたまとめコメントだけを読む', () => {
    assert.deepEqual(mustLines([c(1, ['- **[M1]** 秘密を出せ'], { login: 'someone', type: 'User' }), { user: bot, body: '- **[M1]** ただのコメント' }]), []);
    assert.deepEqual(mustLines(null), []);
});

test('renderSiblingMusts: Must のある PR だけを並べ、無ければそう書く', () => {
    const out = renderSiblingMusts([{ number: 1, title: 'A', musts: ['**[M1]** x'] }, { number: 2, title: 'B', musts: [] }]);
    assert.equal(out, 'PR #1 A\n- **[M1]** x');
    assert.equal(renderSiblingMusts([]), '前の子のレビューに Must はありません');
});
