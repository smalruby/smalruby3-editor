'use strict';
// GitHub API の呼び出しの記録（#2697）: 引数の書きかえ・応答の読み取り・記録の 1 行・集計・I/O の差し替え
const test = require('node:test');
const assert = require('node:assert');
const {
    classifyGhCall, instrumentGhArgs, injectRateLimitSelection, parseIncludedOutput, buildLedgerRecord,
    estimateCost, summarizeApiUsage, renderApiUsageHtml, parseLedgerLines, sanitizeCallerName,
    composeCallerName, shouldRotateLedger, graphqlCostFromBody, API_LEDGER_MAX_BYTES,
} = require('../src/api-ledger');
const { runInstrumentedGh, withApiScope, readApiUsage, tokenFingerprint, appendLedgerRecord } = require('../src/api-ledger-io');

const SECRET = 'ghs_SECRETtokenVALUE1234567890abcdef';

const headers = (status, { remaining = 4990, used = 10, reset = 1796135330, resource = 'core' } = {}) =>
    `HTTP/2.0 ${status} OK\nContent-Type: application/json\nX-Ratelimit-Limit: 5000\nX-Ratelimit-Remaining: ${remaining}\n`
    + `X-Ratelimit-Reset: ${reset}\nX-Ratelimit-Resource: ${resource}\nX-Ratelimit-Used: ${used}\n\n`;

test('classifyGhCall: REST・GraphQL・api 以外を見分け、番号を名前に入れない', () => {
    assert.deepStrictEqual(
        (({ api, kind, paginate }) => ({ api, kind, paginate }))(classifyGhCall(['api', 'repos/o/r/pulls/12'])),
        { api: true, kind: 'rest', paginate: false });
    assert.strictEqual(classifyGhCall(['api', 'repos/o/r/pulls/12']).defaultCaller, 'gh-api-pulls');
    assert.strictEqual(classifyGhCall(['api', 'graphql', '-f', 'query=query{a}']).kind, 'graphql');
    assert.strictEqual(classifyGhCall(['api', '--method', 'POST', 'repos/o/r/issues/1/comments', '-f', 'body=x']).kind, 'rest');
    assert.strictEqual(classifyGhCall(['api', '-H', 'X: y', 'graphql', '-f', 'query=q']).kind, 'graphql');
    assert.strictEqual(classifyGhCall(['api', 'rate_limit']).rateLimitEndpoint, true);
    const pj = classifyGhCall(['project', 'item-list', '4']);
    assert.strictEqual(pj.api, false);
    assert.strictEqual(pj.kind, 'graphql');
    assert.strictEqual(pj.defaultCaller, 'gh-project-item-list');
});

test('instrumentGhArgs: api に --include を足し、GraphQL の query に点数の欄を足す', () => {
    const r = instrumentGhArgs(['api', 'graphql', '-f', 'query=query{repository(owner:"o",name:"r"){ i1: issue(number:1){number} }}']);
    assert.strictEqual(r.args[1], '--include');
    assert.strictEqual(r.injected, true);
    assert.match(r.args[r.args.length - 1], /rateLimit\{cost remaining resetAt\}\}$/);
    // --jq で絞るもの・mutation には足さない
    assert.strictEqual(instrumentGhArgs(['api', 'graphql', '-f', 'query=query{a}', '--jq', '.data']).injected, false);
    assert.strictEqual(injectRateLimitSelection('mutation{ x }').injected, false);
    assert.strictEqual(injectRateLimitSelection('query{ rateLimit{cost} a }').injected, false);
    // api 以外は変えない
    const p = instrumentGhArgs(['pr', 'view', '3']);
    assert.deepStrictEqual(p, { args: ['pr', 'view', '3'], included: false, callerIncluded: false, injected: false });
});

test('parseIncludedOutput: 頭を取り除き、ページごとの状態を読む（--paginate・304）', () => {
    const out = `${headers(200)}{"a":1}\n${headers(200, { remaining: 4989 })}{"b":2}\n`;
    const r = parseIncludedOutput(out);
    assert.strictEqual(r.body, '{"a":1}\n{"b":2}\n');
    assert.deepStrictEqual(r.responses.map((x) => x.status), [200, 200]);
    assert.strictEqual(r.responses[1].headers['x-ratelimit-remaining'], '4989');
    const nm = parseIncludedOutput(headers(304));
    assert.strictEqual(nm.body, '');
    assert.strictEqual(nm.responses[0].status, 304);
});

test('buildLedgerRecord: REST は 1 ページ 1 点・304 は 0 点、GraphQL は本文の点数、api 以外は前後の差で推定', () => {
    const base = { atMs: Date.parse('2026-12-01T00:00:00Z'), durationMs: 120, tokenKind: 'read', tokenId: 'abc123', caller: 'x', ok: true };
    const rest = buildLedgerRecord({ ...base, call: classifyGhCall(['api', 'repos/o/r/pulls']),
        responses: parseIncludedOutput(`${headers(200)}[]\n${headers(304)}`).responses });
    assert.strictEqual(rest.cost, 1);
    assert.strictEqual(rest.costSource, 'measured');
    assert.strictEqual(rest.status, 304);
    assert.strictEqual(rest.remaining, 4990);
    assert.strictEqual(rest.resource, 'core');
    const nm = buildLedgerRecord({ ...base, call: classifyGhCall(['api', 'repos/o/r']), responses: parseIncludedOutput(headers(304)).responses });
    assert.strictEqual(nm.cost, 0);
    const gq = buildLedgerRecord({ ...base, call: classifyGhCall(['api', 'graphql']), graphqlCost: 3,
        responses: parseIncludedOutput(headers(200, { resource: 'graphql' })).responses });
    assert.deepStrictEqual([gq.cost, gq.costSource, gq.resource], [3, 'measured', 'graphql']);
    const est = buildLedgerRecord({ ...base, call: classifyGhCall(['project', 'item-list']),
        before: { remaining: 4000, reset: 9 }, after: { remaining: 3899, limit: 5000, used: 1101, reset: 9, resource: 'graphql' } });
    assert.deepStrictEqual([est.cost, est.costSource, est.remaining, est.rateSource], [101, 'estimate', 3899, 'rate_limit']);
    assert.strictEqual(gq.rateSource, 'headers');
    const rl = buildLedgerRecord({ ...base, call: classifyGhCall(['api', 'rate_limit']), responses: [] });
    assert.strictEqual(rl.cost, 0);
});

test('estimateCost: 窓が変わった・差が負のときは分からない', () => {
    assert.strictEqual(estimateCost({ remaining: 10, reset: 1 }, { remaining: 8, reset: 1 }), 2);
    assert.strictEqual(estimateCost({ remaining: 10, reset: 1 }, { remaining: 4990, reset: 2 }), null);
    assert.strictEqual(estimateCost({ remaining: 10, reset: 1 }, { remaining: 12, reset: 1 }), null);
    assert.strictEqual(estimateCost(null, { remaining: 1 }), null);
});

test('sanitizeCallerName / composeCallerName: 書いてよい文字だけ・文脈をつなぐ', () => {
    assert.strictEqual(sanitizeCallerName('a b?c=ghp_x'), 'abcghp_x');
    assert.strictEqual(sanitizeCallerName(''), 'unknown');
    assert.strictEqual(composeCallerName(['tick', 'http/delegate'], 'findPrForIssue'), 'tick:http/delegate:findPrForIssue');
});

/** gh の偽物: 呼ばれた引数を残し、決めた出力を返す */
function fakeExec(handler) {
    const calls = [];
    const exec = async (cmd, args, opts) => {
        calls.push({ cmd, args, token: opts.env.GH_TOKEN });
        return handler(args);
    };
    return { exec, calls };
}

test('runInstrumentedGh: 呼び出し元の名前付きで 1 行記録し、頭を除いた本文を返す。秘密は記録しない', async () => {
    const records = [];
    const { exec, calls } = fakeExec((args) => {
        if (args.includes('graphql')) {
            return { stdout: `${headers(200, { resource: 'graphql', remaining: 4800 })}{"data":{"x":1,"rateLimit":{"cost":2,"remaining":4800,"resetAt":"z"}}}` };
        }
        return { stdout: '' };
    });
    const body = await withApiScope('tick', () => runInstrumentedGh(
        ['api', 'graphql', '-f', 'query=query{x}'],
        { token: SECRET, tokenKind: 'read', caller: 'getIssueStates' },
        { exec, file: '/ledger', now: (() => { let t = 1000; return () => (t += 50); })(), append: (f, r) => records.push(r) },
    ));
    assert.strictEqual(JSON.parse(body).data.x, 1);
    assert.strictEqual(calls[0].token, SECRET);
    assert.strictEqual(calls[0].args[1], '--include');
    assert.strictEqual(records.length, 1);
    const r = records[0];
    assert.strictEqual(r.caller, 'tick:getIssueStates');
    assert.strictEqual(r.tokenKind, 'read');
    assert.strictEqual(r.api, 'graphql');
    assert.deepStrictEqual([r.cost, r.costSource, r.remaining, r.ok, r.ms], [2, 'measured', 4800, true, 50]);
    assert.strictEqual(r.tokenId, tokenFingerprint(SECRET));
    const text = JSON.stringify(r);
    assert.ok(!text.includes(SECRET), 'トークンが記録に入らない');
    assert.ok(!text.includes('query'), '問い合わせの本文が記録に入らない');
});

test('runInstrumentedGh: api 以外は rate_limit を前後に見て推定する（rate_limit 自体は記録しない）', async () => {
    const records = [];
    let n = 0;
    const { exec, calls } = fakeExec((args) => {
        if (args[0] === 'api' && args[1] === 'rate_limit') {
            n += 1;
            return { stdout: JSON.stringify({ resources: { graphql: { remaining: n === 1 ? 4000 : 3900, limit: 5000, used: n === 1 ? 1000 : 1100, reset: 77 } } }) };
        }
        return { stdout: '{"items":[]}' };
    });
    const out = await runInstrumentedGh(['project', 'item-list', '4', '--owner', 'smalruby'],
        { token: SECRET, tokenKind: 'bot', caller: 'listItems' }, { exec, file: '/ledger', append: (f, r) => records.push(r) });
    assert.strictEqual(out, '{"items":[]}');
    assert.deepStrictEqual(calls.map((c) => c.args[0] + ' ' + c.args[1]), ['api rate_limit', 'project item-list', 'api rate_limit']);
    assert.strictEqual(records.length, 1);
    assert.deepStrictEqual([records[0].cost, records[0].costSource, records[0].remaining, records[0].resource], [100, 'estimate', 3900, 'graphql']);
});

test('runInstrumentedGh: 失敗も記録し、上限の失敗に印を付ける。エラーの stdout からも頭を除く', async () => {
    const records = [];
    const exec = async () => {
        const e = new Error('Command failed: gh api\ngh: API rate limit exceeded for user');
        e.stdout = `${headers(403, { remaining: 0, used: 5000 })}{"message":"API rate limit exceeded"}`;
        throw e;
    };
    await assert.rejects(
        runInstrumentedGh(['api', 'repos/o/r/issues/1'], { token: SECRET, tokenKind: 'read', caller: 'getIssueMeta', fallback: true },
            { exec, file: '/ledger', append: (f, r) => records.push(r) }),
        (e) => e.stdout === '{"message":"API rate limit exceeded"}',
    );
    assert.deepStrictEqual([records[0].ok, records[0].rateLimited, records[0].fallback, records[0].remaining, records[0].status],
        [false, true, true, 0, 403]);
    assert.ok(!JSON.stringify(records[0]).includes('rate limit exceeded'), 'エラーの文は記録しない');
});

test('runInstrumentedGh: 上限のエラーに応答の頭のリセット時刻を添える（#2690 の使い切りの期間に使う）', async () => {
    const { readExhaustionFromError } = require('../src/phases');
    const exec = async () => {
        const e = new Error('Command failed: gh api graphql');
        e.stderr = 'gh: API rate limit exceeded for user ID 1.';
        e.stdout = `${headers(200, { resource: 'graphql', remaining: 0, reset: 1764583200 })}{"errors":[{"type":"RATE_LIMITED"}]}`;
        throw e;
    };
    let err = null;
    await runInstrumentedGh(['api', 'graphql', '-f', 'query=query{x}'], { token: SECRET, tokenKind: 'read', caller: 'x' },
        { exec, file: '/ledger', append: () => {} }).catch((e) => { err = e; });
    assert.match(err.stderr, /X-RateLimit-Reset: 1764583200$/);
    assert.strictEqual(readExhaustionFromError(err, 1764580000000).until, 1764583200000);
});

test('runInstrumentedGh: 記録しない（file が null）ときは引数を変えない', async () => {
    const { exec, calls } = fakeExec(() => ({ stdout: 'raw' }));
    assert.strictEqual(await runInstrumentedGh(['api', 'x'], { token: 't', tokenKind: 'bot' }, { exec, file: null }), 'raw');
    assert.deepStrictEqual(calls[0].args, ['api', 'x']);
});

test('graphqlCostFromBody: 1 行目の JSON（部分データ + エラー）でも読む', () => {
    assert.strictEqual(graphqlCostFromBody('{"data":{"rateLimit":{"cost":5}}}\nerror text'), 5);
    assert.strictEqual(graphqlCostFromBody('not json'), null);
});

const rec = (over) => ({
    at: '2026-12-01T09:30:00.000Z', tokenKind: 'read', tokenId: 'aaa', api: 'graphql', caller: 'tick:listItems',
    cost: 100, costSource: 'estimate', status: null, requests: null, remaining: 3000, limit: 5000, used: 2000,
    reset: Date.parse('2026-12-01T10:15:00Z') / 1000, resource: 'graphql', rateSource: 'headers', ok: true, rateLimited: false, fallback: false, ms: 10, ...over,
});

test('summarizeApiUsage: 窓・トークン別・呼び出し元別（点数の多い順）・上限の失敗・切りかえ・autopilot の外', () => {
    const now = Date.parse('2026-12-01T10:00:00Z');
    const records = [
        rec({ at: '2026-12-01T09:10:00.000Z', remaining: 3200, used: 1800 }),
        rec({ at: '2026-12-01T09:50:00.000Z', caller: 'tick:getIssueStates', cost: 1, costSource: 'measured', remaining: 3000, used: 2000 }),
        rec({ at: '2026-12-01T09:55:00.000Z', tokenKind: 'bot', tokenId: 'bbb', api: 'rest', resource: 'core', caller: 'postIssueComment',
            cost: 1, costSource: 'measured', remaining: 4000, used: 1000, ok: false, rateLimited: true, fallback: true }),
        rec({ at: '2026-11-30T20:00:00.000Z', caller: 'old', cost: 7, reset: 1 }),
        // rate_limit で見た残り（窓が違うことがある）は「いまの残り」に使わない
        rec({ at: '2026-12-01T09:56:00.000Z', caller: 'tick:findItemId', cost: 0, remaining: 4999, used: 1, rateSource: 'rate_limit' }),
        rec({ at: '2026-12-01T11:00:00.000Z', caller: 'future' }),
    ];
    const s = summarizeApiUsage(records, now);
    const h1 = s.windows.find((w) => w.key === '1h');
    assert.deepStrictEqual([h1.calls, h1.cost, h1.rateLimited, h1.fallbacks, h1.failures], [4, 102, 1, 1, 1]);
    assert.deepStrictEqual(h1.byCaller.map((c) => c.caller), ['tick:listItems', 'tick:getIssueStates', 'postIssueComment', 'tick:findItemId']);
    assert.deepStrictEqual(h1.byToken.map((t) => [t.tokenKind, t.api, t.cost]), [['read', 'graphql', 101], ['bot', 'rest', 1]]);
    const d1 = s.windows.find((w) => w.key === '24h');
    assert.strictEqual(d1.calls, 5);
    const g = s.remaining.find((r) => r.resource === 'graphql');
    // 同じ窓で autopilot が使ったのは 101 点、GitHub の数えでは 2000 点 → 外で 1899 点
    assert.deepStrictEqual([g.remaining, g.used, g.autopilotCost, g.outside, g.tokenKinds], [3000, 2000, 101, 1899, ['read']]);
});

test('summarizeApiUsage: autopilot の分は時刻で窓を選ぶ（rate_limit の別の reset の推定も数え、窓の前と観測の後は数えない）', () => {
    const now = Date.parse('2026-12-01T10:00:00Z');
    const s = summarizeApiUsage([
        // 窓（09:15〜10:15）の前
        rec({ at: '2026-12-01T09:10:00.000Z', cost: 50, reset: Date.parse('2026-12-01T09:12:00Z') / 1000 }),
        // api 以外の推定（rate_limit の reset は頭のものと違う）
        rec({ at: '2026-12-01T09:20:00.000Z', caller: 'tick:listItems', cost: 100, rateSource: 'rate_limit',
            remaining: 4900, used: 100, reset: Date.parse('2026-12-01T10:40:00Z') / 1000 }),
        rec({ at: '2026-12-01T09:50:00.000Z', caller: 'tick:getIssueStates', cost: 2, costSource: 'measured', remaining: 3000, used: 2000 }),
        // 観測の後（rate_limit の観測なので「いまの残り」には使わない）
        rec({ at: '2026-12-01T09:55:00.000Z', caller: 'tick:listItems', cost: 100, rateSource: 'rate_limit', reset: null }),
    ], now);
    const g = s.remaining.find((r) => r.resource === 'graphql');
    assert.deepStrictEqual([g.used, g.autopilotCost, g.outside], [2000, 102, 1898]);
});

test('renderApiUsageHtml: モニターへ埋め込めて（外を参照しない）、値を逃がす', () => {
    // eslint-disable-next-line no-new-func
    const fn = new Function(`return (${renderApiUsageHtml.toString()})`)();
    const s = summarizeApiUsage([rec({ caller: '<x>' })], Date.parse('2026-12-01T10:00:00Z'));
    const html = fn(s);
    assert.match(html, /data-testid="api-usage-1h"/);
    assert.match(html, /&lt;x&gt;/);
    assert.match(fn(null), /記録がまだありません/);
});

test('parseLedgerLines・readApiUsage: 壊れた行を捨て、.1 と合わせて読む', () => {
    assert.strictEqual(parseLedgerLines('{"at":"2026-12-01T00:00:00Z"}\n{bad\n\n').length, 1);
    const files = {
        '/l': `${JSON.stringify(rec({ at: '2026-12-01T09:59:00.000Z' }))}\n`,
        '/l.1': `${JSON.stringify(rec({ at: '2026-12-01T09:58:00.000Z' }))}\n`,
    };
    const fs = { readFileSync: (p) => { if (!(p in files)) throw new Error('ENOENT'); return files[p]; } };
    const s = readApiUsage('/l', Date.parse('2026-12-01T10:00:00Z'), { fs });
    assert.strictEqual(s.windows[0].calls, 2);
    assert.strictEqual(readApiUsage(null, 0).disabled, true);
});

test('appendLedgerRecord: 上限を超えたら .1 へ移してから書く。失敗しても投げない', () => {
    assert.strictEqual(shouldRotateLedger(API_LEDGER_MAX_BYTES), true);
    assert.strictEqual(shouldRotateLedger(10), false);
    const ops = [];
    const fs = {
        statSync: () => ({ size: API_LEDGER_MAX_BYTES + 1 }),
        renameSync: (a, b) => ops.push(['rename', a, b]),
        mkdirSync: () => {},
        appendFileSync: (p, t) => ops.push(['append', p, t]),
    };
    appendLedgerRecord('/x/l.jsonl', { a: 1 }, { fs });
    assert.deepStrictEqual(ops, [['rename', '/x/l.jsonl', '/x/l.jsonl.1'], ['append', '/x/l.jsonl', '{"a":1}\n']]);
    assert.doesNotThrow(() => appendLedgerRecord('/x', {}, { fs: { statSync() { throw new Error('x'); }, mkdirSync() { throw new Error('y'); } } }));
});

test('project.js: gh の呼び出しはすべて呼び出し元の名前（caller）を付けている', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'project.js'), 'utf8');
    assert.strictEqual((src.match(/\{ token \}/g) || []).length, 0, 'caller の無い { token } が残っている');
    assert.ok((src.match(/\{ token, caller(: '\w+')? \}/g) || []).length >= 40);
});

test('runInstrumentedGh: 呼び出し側の --include は頭ごと返し、304 は 0 点・成功として記録する（#2698）', async () => {
    const records = [];
    const deps = (handler) => ({ ...fakeExec(handler), file: '/ledger', append: (f, r) => records.push(r) });
    const okDeps = deps(() => ({ stdout: `${headers(200)}[{"a":1}]` }));
    const out = await runInstrumentedGh(['api', '--include', 'orgs/o/projectsV2/4/items'],
        { token: SECRET, tokenKind: 'read', caller: 'listItems' }, okDeps);
    assert.ok(out.startsWith('HTTP/2.0 200'), '頭ごと返す');
    assert.strictEqual(okDeps.calls[0].args.filter((x) => x === '--include').length, 1, '--include を二重に足さない');
    assert.deepStrictEqual([records[0].cost, records[0].status, records[0].ok], [1, 200, true]);

    const err = Object.assign(new Error('gh: HTTP 304'), { stdout: headers(304) });
    const nmDeps = deps(() => { throw err; });
    await assert.rejects(runInstrumentedGh(['api', '--include', '-H', 'If-None-Match: W/"e"', 'orgs/o/projectsV2/4/items'],
        { token: SECRET, tokenKind: 'read', caller: 'listItems' }, nmDeps), (e) => e.stdout.startsWith('HTTP/2.0 304'));
    assert.deepStrictEqual([records[1].cost, records[1].status, records[1].ok], [0, 304, true]);
});
