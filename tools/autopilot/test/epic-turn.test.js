'use strict';
/** epic-turn.test.js — 「AI が確かめ中・直し中・設計中」の印の判断（#6030・M5・M7）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
    normalizeTurnInput, nextTurn, renderTurnComment, parseTurnComment, latestTurn, newerTurn, isConfirming, boardTurn, mergeHeldByFix,
} = require('../src/epic-turn');
const { isAutopilotBot, normalizeBoardEnrichment, getAutopilotBot } = require('../src/phases');

const MIN = 60_000;
const T = Date.parse('2027-01-01T00:00:00Z');
const BOT = { __typename: 'Bot', login: getAutopilotBot().login, ...(getAutopilotBot().id ? { databaseId: getAutopilotBot().id } : {}) };
const mark = (state, at = T, o = {}) => ({ state, at, fixedAt: null, pr: null, url: null, note: null, ...o });
const opts = (o = {}) => ({ now: T, staleMs: 120 * MIN, floor: 0, confirming: true, ...o });

test('印は書いて読むと同じになる。人間が読む 1 行も付く', () => {
    const m = mark('asking', T, { url: 'https://claude.ai/artifact/abc', note: 'ストーリー --> の答え待ち' });
    const body = renderTurnComment(m);
    assert.deepStrictEqual(parseTurnComment(body), m);
    assert.strictEqual(body.split('\n')[0].split('-->').length - 1, 1, '目印の中で閉じない');
    assert.match(body, /人間の番/);
    assert.strictEqual(parseTurnComment('ふつうのコメント'), null);
    assert.strictEqual(parseTurnComment('<!-- autopilot-turn state=hack at=2027-01-01T00:00:00.000Z -->'), null);
    assert.strictEqual(parseTurnComment('引用 ' + body), null, '先頭に無いものは読まない');
});

test('印は autopilot の Bot のものだけを信じ、いちばん新しいものを使う', () => {
    const c = (state, at, author) => ({ author, body: renderTurnComment(mark(state, at)) });
    const list = [c('checking', T, BOT), c('done', T + 1, { __typename: 'User', login: BOT.login }), c('fixing', T - 1, BOT)];
    assert.strictEqual(latestTurn(list, isAutopilotBot).state, 'checking');
    assert.strictEqual(latestTurn([c('fixing', T, null)], isAutopilotBot), null);
    assert.strictEqual(normalizeBoardEnrichment({ comments: { nodes: list } }).turn.state, 'checking');
    assert.strictEqual(normalizeBoardEnrichment({}).turn, null);
    assert.strictEqual(newerTurn(mark('done', 5), mark('checking', 4)).state, 'done');
    assert.strictEqual(newerTurn(null, mark('checking', 4)).state, 'checking');
});

test('道具の入力: 答え待ちは相談のページの URL が要る。決まった状態だけを受ける', () => {
    assert.strictEqual(normalizeTurnInput({ issue: '9', state: 'checking' }).ok, true);
    assert.strictEqual(normalizeTurnInput({ issue: '9', state: 'asking' }).ok, false);
    assert.strictEqual(normalizeTurnInput({ issue: '9', state: 'asking', url: 'http://x.test' }).ok, false);
    assert.strictEqual(normalizeTurnInput({ issue: '9', state: 'asking', url: 'https://claude.ai/artifact/abc' }).ok, true);
    assert.strictEqual(normalizeTurnInput({ issue: '9', state: 'reading' }).ok, false, '「答えた」は人間がモニターで押す');
    assert.strictEqual(normalizeTurnInput({ issue: 'x', state: 'done' }).ok, false);
    assert.strictEqual(normalizeTurnInput({ issue: '9', state: 'fixing', pr: 'x' }).ok, false);
});

test('直した時刻は、終わりの印・次の印にも残る。URL は答えを読むあいだも残る', () => {
    const fixing = nextTurn(null, { state: 'fixing', pr: 7 }, T);
    assert.deepStrictEqual([fixing.fixedAt, fixing.pr], [T, 7]);
    const done = nextTurn(fixing, { state: 'done' }, T + 5);
    assert.deepStrictEqual([done.state, done.at, done.fixedAt, done.pr], ['done', T + 5, T + 5, null], '直し終わった時刻まで進める');
    assert.strictEqual(nextTurn(done, { state: 'checking' }, T + 9).fixedAt, T + 5);
    const asking = nextTurn(null, { state: 'asking', url: 'https://claude.ai/artifact/abc' }, T);
    assert.strictEqual(nextTurn(asking, { state: 'reading' }, T + 1).url, 'https://claude.ai/artifact/abc');
});

test('2 時間新しくならなければ止まったとみなす。答え待ちは、いくら待っても止まったと言わない（D21・D38）', () => {
    for (const s of ['checking', 'fixing', 'designing', 'reading']) {
        assert.strictEqual(boardTurn(mark(s), opts({ now: T + 119 * MIN })).stale, false, s);
        assert.strictEqual(boardTurn(mark(s), opts({ now: T + 120 * MIN })).stale, true, s);
    }
    assert.strictEqual(boardTurn(mark('asking'), opts({ now: T + 9999 * MIN })).stale, false);
    assert.strictEqual(boardTurn(mark('done'), opts()), null);
    assert.strictEqual(boardTurn(null, opts()), null);
});

test('作る段で付いた確かめの印は無視する。設計の印は無視しない（D23・D18）', () => {
    assert.strictEqual(boardTurn(mark('checking'), opts({ confirming: false })), null);
    assert.strictEqual(boardTurn(mark('fixing'), opts({ floor: T })), null, '作る段で見た印・worker の結果より前の印');
    assert.strictEqual(boardTurn(mark('fixing', T + 1), opts({ floor: T })).state, 'fixing');
    assert.strictEqual(boardTurn(mark('asking'), opts({ confirming: false, floor: T })).state, 'asking');
    assert.strictEqual(isConfirming({ aiStatus: 'Release Check' }), true);
    assert.strictEqual(isConfirming({ aiStatus: 'EPIC Decomposed', subIssues: { total: 2, completed: 2 } }), true);
    assert.strictEqual(isConfirming({ aiStatus: 'EPIC Decomposed', subIssues: { total: 2, completed: 1 } }), false);
    // 分解の前に付いた子が済んでいても、受け入れ確認ではない（#5553）
    assert.strictEqual(isConfirming({ kind: 'EPIC', labels: [], status: 'Sprint Backlog', aiStatus: null, subIssues: { total: 1, completed: 1 } }), false);
});

test('全部 OK のあとで直したら、確かめ直すまでマージへ進めない（D48）', () => {
    const ok = { pr: 9, head: 'abc', at: T };
    assert.strictEqual(mergeHeldByFix(ok, mark('fixing', T + 1, { fixedAt: T + 1 })), true);
    assert.strictEqual(mergeHeldByFix(ok, mark('done', T + 2, { fixedAt: T + 2 })), true);
    assert.strictEqual(mergeHeldByFix({ ...ok, at: T + 3 }, mark('done', T + 2, { fixedAt: T + 2 })), false, '直したあとで確かめ直した');
    assert.strictEqual(mergeHeldByFix(ok, mark('checking', T + 2)), false);
    assert.strictEqual(mergeHeldByFix(ok, null), false);
});
