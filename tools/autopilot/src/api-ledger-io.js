'use strict';
/**
 * api-ledger-io.js — GitHub API の呼び出しの記録の I/O（#2697）。
 *
 * - {@link runInstrumentedGh}: `project.js` の `gh()` から呼ぶ。引数を書きかえて gh を走らせ、
 *   応答の頭と点数を読み、1 行を記録のファイルへ追記して、呼び出し側には元どおりの本文を返す。
 * - {@link withApiScope}: daemon の大きな処理（`tick`・`refreshBoard` など）を文脈の名前で包む。
 *   中で呼ばれた gh の記録の呼び出し元は `tick:getIssueStates` のようになる。
 * - {@link readApiUsage}: 記録のファイルを読んで集計する（`GET /api-usage`）。
 *
 * 判断（書きかえ・読み取り・集計）は `api-ledger.js` の純粋関数。記録の失敗は握りつぶし、
 * gh の呼び出しそのものには影響させない。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const {
    API_LEDGER_FILE, composeCallerName, classifyGhCall, instrumentGhArgs, parseIncludedOutput,
    graphqlRateFromRateLimitBody, graphqlCostFromBody, buildLedgerRecord, shouldRotateLedger,
    parseLedgerLines, summarizeApiUsage,
} = require('./api-ledger');
const { isRateLimitError } = require('./phases');

const scopeStore = new AsyncLocalStorage();

/**
 * 文脈の名前を付けて fn を走らせる（入れ子にすると外側から順につながる）。
 * @template T
 * @param {string} name
 * @param {() => T} fn
 * @returns {T}
 */
function withApiScope(name, fn) {
    const parent = scopeStore.getStore() || [];
    return scopeStore.run([...parent, name], fn);
}

/** いまの文脈の名前（外側から順） */
function currentApiScopes() {
    return scopeStore.getStore() || [];
}

/**
 * トークンの指紋（同じトークンの残りをまとめるため）。値そのものは記録しない。
 * @param {string} token
 * @returns {string|null}
 */
function tokenFingerprint(token) {
    if (!token) return null;
    return crypto.createHash('sha256').update(String(token)).digest('hex').slice(0, 12);
}

/** 記録のファイルの場所（env AUTOPILOT_API_LEDGER で変えられる。`off` で記録しない） */
function ledgerPath(repoRoot) {
    const env = process.env.AUTOPILOT_API_LEDGER;
    if (env === 'off') return null;
    if (env) return env;
    // node --test の中（daemon のテストの一部は deps を差し替えずに本物の gh まで届く）では、
    // 本物の記録を汚さない。テストで記録したいときは AUTOPILOT_API_LEDGER で場所を渡す
    if (process.env.NODE_TEST_CONTEXT) return null;
    return path.join(repoRoot, 'tmp', API_LEDGER_FILE);
}

/**
 * 1 行を追記する。大きくなりすぎたら `.1` へ移してから書く。失敗しても投げない。
 * @param {string|null} file
 * @param {object} record
 * @param {{fs?:object}} [deps]
 */
function appendLedgerRecord(file, record, deps = {}) {
    if (!file) return;
    const f = deps.fs || fs;
    try {
        let size = 0;
        try { size = f.statSync(file).size; } catch { /* まだ無い */ }
        if (shouldRotateLedger(size)) f.renameSync(file, `${file}.1`);
        f.mkdirSync(path.dirname(file), { recursive: true });
        f.appendFileSync(file, `${JSON.stringify(record)}\n`);
    } catch { /* 記録の失敗で gh の呼び出しを止めない */ }
}

/** api 以外の呼び出しの前後に見る GraphQL の残り（`gh api rate_limit` は点数を使わない） */
async function graphqlRateSnapshot(exec, env) {
    try {
        const { stdout } = await exec('gh', ['api', 'rate_limit'], { encoding: 'utf8', env });
        return graphqlRateFromRateLimitBody(stdout);
    } catch {
        return null;
    }
}

/**
 * gh を走らせて記録する。呼び出し側へ返す本文・投げるエラーは、記録が無いときと同じ形にする
 * （`--include` の頭は本文から取り除き、エラーの `stdout` からも取り除く）。
 * @param {string[]} args gh の引数
 * @param {object} opts
 * @param {string} opts.token
 * @param {string} opts.tokenKind `bot` / `read` / `board` / `unknown`
 * @param {string} [opts.caller] 呼び出し元の名前（無ければ引数から作る）
 * @param {boolean} [opts.fallback] Bot へ切りかえた呼び出しか（#2690）
 * @param {object} deps
 * @param {Function} deps.exec promisify(execFile) と同じ形
 * @param {string|null} deps.file 記録のファイル（null なら記録しない）
 * @param {() => number} [deps.now]
 * @param {Function} [deps.append]
 * @returns {Promise<string>} gh の stdout（頭を除いたもの）
 */
async function runInstrumentedGh(args, opts, deps) {
    const now = deps.now || Date.now;
    const append = deps.append || appendLedgerRecord;
    const env = { ...process.env, GH_TOKEN: opts.token };
    const execOpts = { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 };
    if (!deps.file) {
        const { stdout } = await deps.exec('gh', args, execOpts);
        return stdout;
    }
    const call = classifyGhCall(args);
    const inst = instrumentGhArgs(args);
    const caller = composeCallerName(currentApiScopes(), opts.caller || call.defaultCaller);
    const before = call.api ? null : await graphqlRateSnapshot(deps.exec, env);
    const t0 = now();
    let parsed = { body: '', responses: [] };
    let error = null;
    // 呼び出し側が自分で --include を付けたとき（#2698）は、記録のために頭を読むが、頭ごと返す
    let raw = '';
    try {
        const { stdout } = await deps.exec('gh', inst.args, execOpts);
        raw = stdout;
        parsed = inst.included || inst.callerIncluded ? parseIncludedOutput(stdout) : { body: stdout, responses: [] };
    } catch (e) {
        error = e;
        if ((inst.included || inst.callerIncluded) && e && e.stdout != null) {
            parsed = parseIncludedOutput(e.stdout);
            if (inst.included) e.stdout = parsed.body;
        }
    }
    const t1 = now();
    const after = call.api ? null : await graphqlRateSnapshot(deps.exec, env);
    const rateLimited = Boolean(error && (isRateLimitError(error)
        || parsed.responses.some((r) => (r.status === 403 || r.status === 429)
            && r.headers['x-ratelimit-remaining'] === '0')));
    // 上限のエラーには応答の頭のリセット時刻を添える。#2690 の「使い切り」の期間（readExhaustionFromError）は
    // エラーの文の `X-RateLimit-Reset` を読むが、頭は stdout に出て上で取り除くので、そのままでは 1 時間の既定になる
    const lastHeaders = parsed.responses.length ? parsed.responses[parsed.responses.length - 1].headers : null;
    if (rateLimited && lastHeaders && /^\d+$/.test(lastHeaders['x-ratelimit-reset'] || '')
        && !/X-RateLimit-Reset:/i.test(String(error.stderr || ''))) {
        error.stderr = `${error.stderr || ''}\nX-RateLimit-Reset: ${lastHeaders['x-ratelimit-reset']}`;
    }
    const record = buildLedgerRecord({
        atMs: t0,
        durationMs: t1 - t0,
        tokenKind: opts.tokenKind,
        tokenId: tokenFingerprint(opts.token),
        caller,
        call,
        responses: parsed.responses,
        graphqlCost: inst.injected ? graphqlCostFromBody(parsed.body) : null,
        before,
        after,
        // 304（変わっていない）は gh が終了コード 1 を返すが、失敗ではない（#2698）
        ok: !error || (parsed.responses.length > 0 && parsed.responses.every((r) => r.status === 304)),
        rateLimited,
        fallback: Boolean(opts.fallback),
    });
    append(deps.file, record);
    if (error) throw error;
    return inst.callerIncluded ? raw : parsed.body;
}

/**
 * 記録を読んで集計する（いまのファイルと `.1`）。
 * @param {string|null} file
 * @param {number} nowMs
 * @param {{fs?:object}} [deps]
 * @returns {object} {@link summarizeApiUsage} の結果（file が null なら `disabled: true`）
 */
function readApiUsage(file, nowMs, deps = {}) {
    if (!file) return { ...summarizeApiUsage([], nowMs), disabled: true };
    const f = deps.fs || fs;
    const read = (p) => { try { return f.readFileSync(p, 'utf8'); } catch { return ''; } };
    const records = [...parseLedgerLines(read(`${file}.1`)), ...parseLedgerLines(read(file))];
    return summarizeApiUsage(records, nowMs);
}

module.exports = {
    withApiScope, currentApiScopes, tokenFingerprint, ledgerPath, appendLedgerRecord,
    runInstrumentedGh, readApiUsage,
};
