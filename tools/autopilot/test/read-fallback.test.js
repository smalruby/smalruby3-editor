'use strict';
// 読み取りのトークンが上限に当たったら Bot へ切りかえる（#2690）
const { test } = require('node:test');
const assert = require('node:assert');
const {
    READ_EXHAUSTION_DEFAULT_MS, rateLimitResetFromError, readExhaustionFromError, isReadExhausted,
    shouldRetryReadWithBot, withReadExhaustion, rateLimitPlan, readFallbackNotice, rateLimitSurfaceMessage,
    clockHm,
} = require('../src/phases');
const { ghWithReadFallback } = require('../src/project');

const NOW = Date.parse('2026-12-01T12:56:00Z');
const rateErr = (extra = '') => Object.assign(new Error('Command failed: gh api graphql ...'), {
    stderr: `gh: API rate limit already exceeded for user ID 52317.${extra}`,
});

test('rateLimitResetFromError: X-RateLimit-Reset（epoch 秒）を読み、無ければ null', () => {
    assert.equal(rateLimitResetFromError(rateErr('\nX-RateLimit-Reset: 1796129000')), 1796129000 * 1000);
    assert.equal(rateLimitResetFromError(rateErr()), null);
    assert.equal(rateLimitResetFromError(null), null);
});

test('readExhaustionFromError: 応答のリセット時刻まで。取れなければ 1 時間', () => {
    const reset = Math.floor(NOW / 1000) + 300;
    assert.deepEqual(readExhaustionFromError(rateErr(`\nX-RateLimit-Reset: ${reset}`), NOW), { since: NOW, until: reset * 1000 });
    assert.deepEqual(readExhaustionFromError(rateErr(), NOW), { since: NOW, until: NOW + READ_EXHAUSTION_DEFAULT_MS });
    // 過去のリセット時刻は信じず 1 時間
    assert.equal(readExhaustionFromError(rateErr('\nX-RateLimit-Reset: 100'), NOW).until, NOW + READ_EXHAUSTION_DEFAULT_MS);
});

test('isReadExhausted: 期限までは使い切り、過ぎたら読み取りのトークンに戻る', () => {
    const ex = { since: NOW, until: NOW + 1000 };
    assert.equal(isReadExhausted(ex, NOW), true);
    assert.equal(isReadExhausted(ex, NOW + 999), true);
    assert.equal(isReadExhausted(ex, NOW + 1000), false);
    assert.equal(isReadExhausted(null, NOW), false);
});

test('shouldRetryReadWithBot: 読み取りのトークンの上限のエラーだけを Bot で流し直す', () => {
    const base = { token: 'read', readToken: 'read', botToken: 'bot', error: rateErr() };
    assert.equal(shouldRetryReadWithBot(base), true);
    assert.equal(shouldRetryReadWithBot({ ...base, token: 'bot' }), false, '書き込み（Bot）は流し直さない');
    assert.equal(shouldRetryReadWithBot({ ...base, readToken: 'bot' }), false, '読みも Bot の設定');
    assert.equal(shouldRetryReadWithBot({ ...base, error: new Error('HTTP 404') }), false);
});

test('withReadExhaustion: 使い切りのあいだ rateLimitPlan が低い優先の処理を止める', () => {
    const limits = { bot: { graphql: { remaining: 4485, limit: 5000 } }, read: { graphql: { remaining: 3054, limit: 5000 } } };
    const ex = { since: NOW, until: NOW + 60_000 };
    const plan = rateLimitPlan(withReadExhaustion(limits, ex, NOW));
    assert.equal(plan.minRemaining, 0);
    assert.equal(plan.minAt, 'read/graphql');
    assert.equal(plan.skipLowPriority, true);
    // 期限を過ぎたら rate_limit の値のまま
    assert.equal(rateLimitPlan(withReadExhaustion(limits, ex, NOW + 60_000)).skipLowPriority, false);
    // read が無い（読みを Bot へ回している）ときも止める
    assert.equal(rateLimitPlan(withReadExhaustion({ bot: limits.bot }, ex, NOW)).minRemaining, 0);
    assert.equal(withReadExhaustion(limits, null, NOW), limits);
});

test('readFallbackNotice: 使い切りのあいだだけ帯の文を返す', () => {
    const until = new Date(2026, 11, 1, 22, 1).getTime();
    const ex = { since: until - 1000, until };
    assert.equal(readFallbackNotice(ex, until - 1), '読み取りのトークンを使い切り・22:01 まで Bot で読んでいます');
    assert.equal(readFallbackNotice(ex, until), null);
    assert.equal(readFallbackNotice(null, until), null);
    assert.equal(clockHm(new Date(2026, 0, 2, 3, 4).getTime()), '03:04');
});

test('rateLimitSurfaceMessage: コマンド行を入れず、何が起きたかと戻る時刻を返す', () => {
    const until = new Date(2026, 11, 1, 22, 1).getTime();
    const ex = { since: until - 1000, until };
    const both = Object.assign(rateErr(), { readFallbackTried: true });
    const msg = rateLimitSurfaceMessage(both, { exhaustion: ex, nowMs: until - 1000 });
    assert.equal(msg, 'GitHub の読み取りの上限に達しました（22:01 に戻ります）。Bot のトークンで流し直しても通りませんでした');
    assert.doesNotMatch(msg, /gh api|graphql|Command failed/);
    // Bot の書き込みが上限に当たった（流し直していない）ときは別の文
    const write = rateLimitSurfaceMessage(rateErr(), { exhaustion: null, nowMs: until - READ_EXHAUSTION_DEFAULT_MS });
    assert.equal(write, 'GitHub の上限に達しました（22:01 に戻ります）');
    // 上限でないエラーは null（呼び出し側がふつうに伏せて出す）
    assert.equal(rateLimitSurfaceMessage(new Error('HTTP 404'), { nowMs: NOW }), null);
});

test('ghWithReadFallback: 読み取りのトークンが上限のエラーを返したら Bot で流し直して通る', async () => {
    const calls = [];
    let exhaustion = null;
    const deps = {
        run: async (args, token) => {
            calls.push(token);
            if (token === 'read') throw rateErr();
            return 'ok-from-' + token;
        },
        botToken: async () => 'bot',
        readTokenValue: () => 'read',
        getExhaustion: () => exhaustion,
        setExhaustion: (ex) => { exhaustion = ex; },
        now: () => NOW,
    };
    assert.equal(await ghWithReadFallback(['api', 'graphql'], 'read', deps), 'ok-from-bot');
    assert.deepEqual(calls, ['read', 'bot']);
    assert.deepEqual(exhaustion, { since: NOW, until: NOW + READ_EXHAUSTION_DEFAULT_MS });
    // 使い切りのあいだは、読み取りのトークンを渡されても初めから Bot で読む
    calls.length = 0;
    assert.equal(await ghWithReadFallback(['api', 'graphql'], 'read', deps), 'ok-from-bot');
    assert.deepEqual(calls, ['bot']);
    // 期限を過ぎたら読み取りのトークンに戻る
    calls.length = 0;
    deps.now = () => NOW + READ_EXHAUSTION_DEFAULT_MS;
    deps.run = async (args, token) => { calls.push(token); return 'ok-from-' + token; };
    assert.equal(await ghWithReadFallback(['api'], 'read', deps), 'ok-from-read');
    assert.deepEqual(calls, ['read']);
});

test('ghWithReadFallback: Bot でも上限なら readFallbackTried を付けて投げる。書き込みは流し直さない', async () => {
    let exhaustion = null;
    const deps = {
        run: async () => { throw rateErr(); },
        botToken: async () => 'bot',
        readTokenValue: () => 'read',
        getExhaustion: () => exhaustion,
        setExhaustion: (ex) => { exhaustion = ex; },
        now: () => NOW,
    };
    await assert.rejects(ghWithReadFallback(['api'], 'read', deps), (e) => e.readFallbackTried === true);
    exhaustion = null;
    const calls = [];
    deps.run = async (args, token) => { calls.push(token); throw rateErr(); };
    await assert.rejects(ghWithReadFallback(['api'], 'bot', deps), (e) => !e.readFallbackTried);
    assert.deepEqual(calls, ['bot']);
    assert.equal(exhaustion, null, '書き込みの上限では読み取りを使い切りにしない');
});
