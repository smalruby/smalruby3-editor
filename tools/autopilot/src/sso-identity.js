'use strict';
/**
 * sso-identity.js — SSO でログインしたのがコンテナ用のユーザーかを確かめる I/O（#2927・脅威 T12）。
 *
 * device code の承認は、ブラウザに残った人間の管理者のサインインでも通ってしまう。管理者で入ると
 * root の worker から管理者のロールを取れるので、ログインのあと（モニタの再接続・起動待ちの確かめ直し・
 * 認証のヘルスチェック）に aws CLI で確かめ、ちがえば `aws sso logout` する。
 * 判定は phases.js の純粋関数（`ssoIdentityVerdict` / `ssoCheckAction`）。ここは aws の呼び出しと state の記録だけ。
 * アクセストークンはログ・state・GitHub に出さない（state には要約の key だけを置く）。
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { ssoIdentityVerdict, ssoCheckAction, sanitizeForSurface } = require('./phases');

const execFileP = promisify(execFile);

/** SSO のセッション名と profile の名前（`infra/aws-sso.env`・`~/.aws/config` と一致） */
const SSO_SESSION = 'smalruby';
const SSO_PROFILE = 'smalruby';

/** aws CLI 1 回の上限（固まったときに health check を止めない） */
const AWS_TIMEOUT_MS = 30_000;

/**
 * SSO のトークンのキャッシュ（`~/.aws/sso/cache/<sha1(セッション名)>.json`）を読む。
 * @param {string} [session]
 * @param {string} [home]
 * @returns {{accessToken: string, region: (string|null), expiresAt: (string|null)}|null} 無い・読めなければ null
 */
function readSsoCache(session = SSO_SESSION, home = os.homedir()) {
    const name = crypto.createHash('sha1').update(session).digest('hex');
    try {
        const j = JSON.parse(fs.readFileSync(path.join(home, '.aws', 'sso', 'cache', `${name}.json`), 'utf8'));
        if (!j || !j.accessToken) return null;
        return { accessToken: j.accessToken, region: j.region || null, expiresAt: j.expiresAt || null };
    } catch {
        return null;
    }
}

/**
 * トークンを state に置ける要約にする（トークンそのものは置かない）。
 * @param {{accessToken: string}|null} cache
 * @returns {string|null}
 */
function ssoCacheKey(cache) {
    if (!cache || !cache.accessToken) return null;
    return crypto.createHash('sha256').update(cache.accessToken).digest('hex').slice(0, 16);
}

/**
 * aws を呼んで stdout を返す。失敗は stderr を含む文字列で返す（throw しない）。
 * @param {Function} run execFile の promise 版
 * @param {string[]} args
 * @returns {Promise<{ok: boolean, out: string}>}
 */
async function runAws(run, args) {
    try {
        const { stdout } = await run('aws', args, { timeout: AWS_TIMEOUT_MS, env: process.env });
        return { ok: true, out: String(stdout || '') };
    } catch (e) {
        return { ok: false, out: `${(e && e.message) || e}${e && e.stderr ? `: ${e.stderr}` : ''}` };
    }
}

/**
 * いまのロール（Arn）と、SSO のトークンで取れるロールの一覧を aws CLI で調べる。
 * @param {{accessToken: string, region: (string|null)}} cache
 * @param {object} [deps] `execFile`（promise 版）を差し替える
 * @returns {Promise<{arn: (string|null), identityError: (string|null), roles: (string[]|null)}>}
 */
async function inspectSsoIdentity(cache, deps = {}) {
    const run = deps.execFile || execFileP;
    const id = await runAws(run, ['sts', 'get-caller-identity', '--profile', SSO_PROFILE, '--output', 'json']);
    let arn = null;
    let identityError = null;
    if (id.ok) {
        try { arn = JSON.parse(id.out).Arn || null; } catch { identityError = 'get-caller-identity: JSON を読めない'; }
    } else {
        identityError = id.out;
    }
    let roles = null;
    const acct = await runAws(run, ['configure', 'get', 'sso_account_id', '--profile', SSO_PROFILE]);
    const accountId = acct.ok ? acct.out.trim() : '';
    if (accountId) {
        const args = ['sso', 'list-account-roles', '--access-token', cache.accessToken, '--account-id', accountId, '--output', 'json'];
        if (cache.region) args.push('--region', cache.region);
        const list = await runAws(run, args);
        if (list.ok) {
            try { roles = (JSON.parse(list.out).roleList || []).map((r) => r && r.roleName).filter(Boolean); } catch { roles = null; }
        }
    }
    return { arn, identityError, roles };
}

/**
 * ログインしたのがコンテナ用のユーザーかを確かめ、ちがえば `aws sso logout` して state に残す。
 * 期待するロール（`cfg.ssoExpectedRole`）が無ければ何もしない（テスト・別の AWS 組織の fork）。
 * state.ssoCheck = {key, status, verdict}（トークンの要約ごとの判定）、state.ssoWrongUser = 知らせる中身。
 * @param {object} cfg ssoExpectedRole
 * @param {object} state
 * @param {Function} log
 * @param {object} [deps] `execFile` / `readCache` を差し替える
 * @returns {Promise<object|null>} 判定（`ssoIdentityVerdict` の形）。確かめなかったら null
 */
async function verifySsoIdentity(cfg, state, log, deps = {}) {
    const expectedRole = cfg && cfg.ssoExpectedRole;
    if (!expectedRole) return null;
    const cache = (deps.readCache || readSsoCache)();
    const key = ssoCacheKey(cache);
    const action = ssoCheckAction(state.ssoCheck || null, key);
    if (action === 'reuse') return state.ssoCheck.verdict;
    if (action === 'skip') {
        state.ssoCheck = null;
        state.ssoWrongUser = null;
        return null;
    }
    const facts = await inspectSsoIdentity(cache, deps);
    const verdict = ssoIdentityVerdict({ expectedRole, ...facts });
    if (verdict.status === 'wrong') {
        const run = deps.execFile || execFileP;
        const out = await runAws(run, ['sso', 'logout']);
        log(`sso: コンテナ用でないユーザーで承認された（${verdict.reason}: ${verdict.role || ''}` +
            `${verdict.extraRoles && verdict.extraRoles.length ? ` / ${verdict.extraRoles.join(',')}` : ''}）— ` +
            (out.ok ? 'aws sso logout した' : `aws sso logout に失敗: ${sanitizeForSurface(out.out, 200)}`));
        // ログアウトに失敗したらトークンが残る。いまの key と一致させないことで、次も確かめ直して
        // またログアウトを試す（ssoCheckAction が verify を返す）
        state.ssoCheck = { key: out.ok ? null : `${key}:logout-failed`, status: 'wrong', verdict };
        state.ssoWrongUser = { reason: verdict.reason, role: verdict.role || null, extraRoles: verdict.extraRoles || [] };
        return verdict;
    }
    // 判断できないあいだは毎回確かめ直すので、ログは判断できなくなったときの 1 回だけにする
    const wasUnknown = state.ssoCheck && state.ssoCheck.status === 'unknown';
    if (verdict.status === 'unknown' && !wasUnknown) {
        const why = facts.identityError ? sanitizeForSurface(facts.identityError, 200) : 'ロールの一覧を取れない';
        log(`sso: ユーザーを確かめられない（あとで確かめ直す）: ${why}`);
    }
    state.ssoCheck = { key, status: verdict.status, verdict };
    state.ssoWrongUser = null;
    return verdict;
}

module.exports = {
    SSO_SESSION, SSO_PROFILE,
    readSsoCache, ssoCacheKey, inspectSsoIdentity, verifySsoIdentity,
};
