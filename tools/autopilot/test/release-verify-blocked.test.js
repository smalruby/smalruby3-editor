'use strict';
/**
 * release-verify-blocked.test.js — リリース確認の AI の回で、プレビューが無くて 🙋 で返すときに
 * トラッカーへ書く理由のコメント（#3599）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const rc = require('../src/release-check');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const human = { login: 'someone', type: 'User' };

test('releaseVerifyBlockedMarker: round と state を持つ', () => {
    assert.equal(rc.releaseVerifyBlockedMarker({ round: 1, state: 'conflict' }),
        '<!-- autopilot-release-verify-blocked round=1 state=conflict -->');
    assert.equal(rc.releaseVerifyBlockedMarker({ round: 2, state: 'bogus' }),
        '<!-- autopilot-release-verify-blocked round=2 state=missing -->', '知らない state は missing にまとめる');
});

test('renderReleaseVerifyBlockedComment: 理由・関係する PR・次にすることを書く', () => {
    const body = rc.renderReleaseVerifyBlockedComment({
        round: 1, state: 'conflict', text: 'develop と競合しています。', pr: 3500, syncPr: 3510,
    });
    assert.match(body, /^<!-- autopilot-release-verify-blocked round=1 state=conflict -->\n/);
    assert.match(body, /round 1/);
    assert.match(body, /develop と競合しています。/);
    assert.match(body, /topic → develop の PR\*\*: #3500/);
    assert.match(body, /develop を topic に取りこむ PR\*\*: #3510/);
    assert.match(body, /🙋 を外す/);
    assert.match(body, /#3510/);
});

test('renderReleaseVerifyBlockedComment: 取りこむ PR がまだ無い競合・CI の失敗・待ちきれない', () => {
    const conflict = rc.renderReleaseVerifyBlockedComment({ round: 1, state: 'conflict', text: 'x', pr: 3500 });
    assert.match(conflict, /まだありません/);
    const failed = rc.renderReleaseVerifyBlockedComment({ round: 2, state: 'failed', text: 'CI が落ちています', pr: 3500 });
    assert.match(failed, /CI/);
    assert.doesNotMatch(failed, /取りこむ PR/);
    const building = rc.renderReleaseVerifyBlockedComment({ round: 1, state: 'building', text: 'y', pr: 3500, waitedMinutes: 20 });
    assert.match(building, /20 分/);
    const noPr = rc.renderReleaseVerifyBlockedComment({ round: 1, state: 'no-ci', text: 'z' });
    assert.match(noPr, /topic → develop の PR\*\*: 無し/);
});

test('renderReleaseVerifyBlockedComment: 理由の文の秘密を伏せる', () => {
    const body = rc.renderReleaseVerifyBlockedComment({
        round: 1, state: 'failed', text: 'see https://example.com/x?token=abcdef123456', pr: 1,
    });
    assert.doesNotMatch(body, /abcdef123456/);
});

test('planReleaseVerifyBlockedPost: 同じ round・同じ理由の Bot のコメントがあれば書かない', () => {
    const marker = rc.releaseVerifyBlockedMarker({ round: 1, state: 'conflict' });
    assert.deepEqual(rc.planReleaseVerifyBlockedPost([], { round: 1, state: 'conflict' }), { action: 'post' });
    assert.deepEqual(rc.planReleaseVerifyBlockedPost([{ id: 5, user: bot, body: `${marker}\n...` }],
        { round: 1, state: 'conflict' }), { action: 'skip', id: 5 });
    // 理由が変わった・round が変わったら新しく書く
    assert.equal(rc.planReleaseVerifyBlockedPost([{ id: 5, user: bot, body: marker }],
        { round: 1, state: 'failed' }).action, 'post');
    assert.equal(rc.planReleaseVerifyBlockedPost([{ id: 5, user: bot, body: marker }],
        { round: 2, state: 'conflict' }).action, 'post');
    // 取り直したらプレビューができていた: 書かない（🙋 で返さずに確かめへ進む）
    assert.deepEqual(rc.planReleaseVerifyBlockedPost([], { round: 1, state: 'ready' }), { action: 'ready' });
    // 人間が目印を写したコメントは信じない
    assert.equal(rc.planReleaseVerifyBlockedPost([{ id: 6, user: human, body: marker }],
        { round: 1, state: 'conflict' }).action, 'post');
});
