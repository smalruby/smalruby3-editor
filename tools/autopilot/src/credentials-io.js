'use strict';
/**
 * credentials-io.js — 鍵と読むだけの PAT の期限を集める I/O（#3355）。
 * 判断は `credentials.js`（純粋関数）。ここは事実（応答の頭・日付のファイル・更新日時）を集めるだけ。
 *
 * **トークンや鍵の中身を読まない・出さない**:
 *  - 読むだけの PAT は `gh api -i rate_limit` の応答の頭 `github-authentication-token-expiration` だけを見る
 *    （`rate_limit` は上限を消費しない）。トークンの値は gh に env で渡すだけで、出力しない。
 *  - Bot の鍵は `~/.config/smalruby-bot/rotated-at`（日付だけ）を読み、無ければ `private-key.pem` の
 *    更新日時（stat）を使う。`.pem` の中身は読まない。
 * admin の PAT はコンテナでは扱わない（ホストのスキルで確かめる）。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const C = require('./credentials');

/** 読むだけの PAT の場所（daemon の読み取りと同じ順・`project.readToken()` の env の部分） */
const READ_TOKEN_ENV_KEYS = Object.freeze(['AUTOPILOT_READ_TOKEN', 'GH_TOKEN']);

function botConfigDir(home) {
    return path.join(home || os.homedir(), '.config', 'smalruby-bot');
}

/**
 * 読むだけの PAT の期限の事実を集める。
 * @param {{env?: object}} opts
 * @param {{gh: Function}} deps `gh(args, token)` → stdout（daemon は project.gh を包んで渡す）
 * @returns {Promise<{expiresMs?: number, noExpiry?: boolean, unknown?: string}>}
 */
async function collectPatFacts(opts, deps) {
    const env = (opts && opts.env) || process.env;
    const key = READ_TOKEN_ENV_KEYS.find((k) => env[k]);
    if (!key) return { unknown: '読むだけの PAT が環境に無い（GH_TOKEN が空）' };
    let out;
    try {
        out = await deps.gh(['api', '--include', 'rate_limit'], env[key]);
    } catch {
        // エラーの文にトークンの断片が混ざらないよう、理由は決まった文にする
        return { unknown: 'API に問い合わせられない（トークンが無効か、通信できない）' };
    }
    if (!C.isOkResponseHead(out)) return { unknown: 'API の応答が成功でない' };
    const ms = C.parseTokenExpirationHeader(out);
    return Number.isFinite(ms) ? { expiresMs: ms } : { noExpiry: true };
}

/**
 * Bot の鍵の事実を集める。
 * @param {{home?: string}} opts
 * @param {{readFile?: Function, stat?: Function}} [deps]
 * @returns {{rotatedAtMs?: number, keyMtimeMs?: number, unknown?: string}}
 */
function collectBotFacts(opts, deps = {}) {
    const dir = botConfigDir(opts && opts.home);
    const readFile = deps.readFile || ((f) => fs.readFileSync(f, 'utf8'));
    const stat = deps.stat || ((f) => fs.statSync(f));
    try {
        const ms = C.parseRotatedAt(readFile(path.join(dir, 'rotated-at')));
        if (Number.isFinite(ms)) return { rotatedAtMs: ms };
    } catch { /* 無ければ鍵のファイルの更新日時で代わりにする */ }
    try {
        // 中身は読まない（更新日時だけ）
        return { keyMtimeMs: stat(path.join(dir, 'private-key.pem')).mtimeMs };
    } catch {
        return { unknown: '取り替えた日（rotated-at）も鍵のファイルも見つからない' };
    }
}

/**
 * 期限の一覧を作る。
 * @param {{env?: object, home?: string, nowMs: number}} opts
 * @param {{gh: Function, readFile?: Function, stat?: Function}} deps
 * @returns {Promise<{generatedAt: string, credentials: object[]}>}
 */
async function collectCredentialExpiry(opts, deps) {
    const [pat, bot] = await Promise.all([collectPatFacts(opts, deps), Promise.resolve(collectBotFacts(opts, deps))]);
    return C.buildExpiryReport({ pat, bot }, opts.nowMs);
}

/**
 * daemon と `bin/credential-expiry` が使う gh。project.js の gh（API の記録つき）を包む。
 * @param {string[]} args
 * @param {string} token
 * @returns {Promise<string>}
 */
function projectGh(args, token) {
    // 読むだけの PAT そのものの頭を読むので、上限で Bot へ切りかえない（exactToken）
    return require('./project').gh(args, { token, caller: 'credentialExpiry', exactToken: true });
}

/**
 * `bin/credential-expiry` の本体。`--json` で機械が読める形を出す。
 * 出すのは対象の名前・期限の日・残りの日数だけ（トークンや鍵の中身を出さない）。
 * @param {string[]} argv
 * @returns {Promise<number>} 終了コード
 */
async function main(argv) {
    if (argv.includes('-h') || argv.includes('--help')) {
        process.stdout.write('Usage: bin/credential-expiry [--json]\n'
            + 'Bot の鍵と読むだけの PAT の期限の日と残りの日数を出す（中身は読まない・出さない）。\n');
        return 0;
    }
    const report = await collectCredentialExpiry({ env: process.env, nowMs: Date.now() }, { gh: projectGh });
    process.stdout.write(argv.includes('--json') ? `${JSON.stringify(report, null, 2)}\n` : `${C.formatExpiryText(report)}\n`);
    return 0;
}

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
        process.stderr.write(`credential-expiry: ${e && e.message ? e.message : e}\n`);
        process.exitCode = 1;
    });
}

module.exports = {
    READ_TOKEN_ENV_KEYS,
    projectGh,
    main,
    botConfigDir,
    collectPatFacts,
    collectBotFacts,
    collectCredentialExpiry,
};
