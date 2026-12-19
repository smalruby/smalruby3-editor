// SPDX-License-Identifier: MIT
'use strict';
/**
 * ci-failures-io.js — 落ちた CI の事実を GitHub から集める I/O（#4258）。
 *
 * 判断と整形は `ci-failures.js`（純粋関数）。gh の呼び出しは `deps.ghJson(args, caller)` で受ける:
 * daemon は `project.js` の `gh()`（読み取りのトークン・記録つき）を、worker の道具（`bin/ci-failures`）は
 * `bin/bot-gh` を渡す。読むのは PR の head・check-run の一覧・落ちたものの注釈とジョブの段だけ（ログの本文は読まない）。
 */

const ciFailures = require('./ci-failures');

/**
 * PR の落ちた CI を集める。
 * @param {string} repo owner/name
 * @param {number} pr
 * @param {{ghJson: function(string[], string): Promise<any>}} deps
 * @returns {Promise<{repo: string, pr: number, headSha: string, checks: object[]}>}
 */
async function collectCiFailures(repo, pr, deps) {
    const ghJson = deps.ghJson;
    const info = await ghJson(['api', `repos/${repo}/pulls/${pr}`], 'ciFailuresPr');
    const headSha = (info && info.head && info.head.sha) || '';
    if (!headSha) return { repo, pr, headSha: '', checks: [] };
    const pages = await ghJson(['api', '--paginate', '--slurp', `repos/${repo}/commits/${headSha}/check-runs?per_page=100`],
        'ciFailuresCheckRuns');
    const runs = (Array.isArray(pages) ? pages : [pages])
        .flatMap((p) => (p && Array.isArray(p.check_runs) ? p.check_runs : []));
    const checks = [];
    for (const run of ciFailures.failedCheckRuns(runs)) {
        let annotations = [];
        let steps = [];
        // 注釈・段が読めなくても（権限・消えた run）、名前と結果だけは渡す
        try {
            if (!run.output || run.output.annotations_count !== 0) {
                annotations = await ghJson(['api', `repos/${repo}/check-runs/${run.id}/annotations?per_page=100`],
                    'ciFailuresAnnotations');
            }
        } catch { annotations = []; }
        const ids = ciFailures.actionsIdsFromUrl(run.details_url || run.html_url);
        if (ids) {
            try {
                const job = await ghJson(['api', `repos/${repo}/actions/jobs/${ids.jobId || run.id}`], 'ciFailuresJob');
                steps = (job && Array.isArray(job.steps)) ? job.steps : [];
            } catch { steps = []; }
        }
        checks.push(ciFailures.summarizeFailedCheck(run, { annotations, steps }));
    }
    return { repo, pr, headSha, checks };
}

/**
 * 落ちた CI があれば worktree の tmp/ に Markdown を書いて、そのパスを返す（無ければ null・古いファイルは消す）。
 * daemon が address-review を起こす前に呼ぶ（答えのファイルと同じ形）。失敗は呼び出し側で握る。
 * @param {string} repo
 * @param {number} pr
 * @param {string} cwd worktree
 * @param {number|string} issue
 * @param {{ghJson: Function, fs: object}} deps
 * @returns {Promise<string|null>}
 */
async function deliverCiFailures(repo, pr, cwd, issue, deps) {
    const fsx = deps.fs;
    const file = ciFailures.ciFailuresFilePath(cwd, issue);
    const facts = await collectCiFailures(repo, pr, deps);
    if (!facts.checks.length) {
        try { fsx.rmSync(file, { force: true }); } catch { /* 無ければよい */ }
        return null;
    }
    fsx.mkdirSync(`${String(cwd).replace(/\/+$/, '')}/tmp`, { recursive: true });
    fsx.writeFileSync(file, ciFailures.renderCiFailuresMarkdown(facts));
    return file;
}

module.exports = { collectCiFailures, deliverCiFailures };
