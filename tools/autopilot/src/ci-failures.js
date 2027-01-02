// SPDX-License-Identifier: MIT
'use strict';
/**
 * ci-failures.js — 落ちた CI を、コンテナの中で読める情報だけでまとめる（#4258）。
 *
 * worker はジョブのログの本文を取れない（置き場の blob がプロキシの許可に無い・`.claude/rules/ci-failure-logs.md`）。
 * 読めるのは check-run の `output`（CodeQL の「N new alerts」など）・注釈（path:line・title・message）・
 * ジョブの段の名前と成否まで。これらを 1 つの Markdown にまとめ、worker と人間が同じものを読む。
 *
 * ここは**純粋関数だけ**（I/O は `ci-failures-io.js`、入口は `bin/ci-failures`）。
 */

/** 落ちたとみなす conclusion（epic-flow.js の CI_FAILURE_STATES と同じ集合・REST は小文字）。 */
const FAILED_CONCLUSIONS = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure']);

/** 中身の無い注釈（Actions が段の失敗に付ける決まり文句）。 */
const EMPTY_ANNOTATION_RE = /^Process completed with exit code \d+\.?$/;

/** daemon が worker に渡すファイルの名前（答えのファイルと同じく worktree の tmp/ に置く）。 */
const CI_FAILURES_FILE_PREFIX = 'autopilot-ci-failures-';

/** 1 つの欄に載せる文字の上限（注釈の message・summary が長いとき）。 */
const MAX_TEXT = 3000;

/** 1 つの check-run に載せる注釈の上限。 */
const MAX_ANNOTATIONS = 30;

/**
 * 落ちた段の名前 → 手元で再現するコマンド（#4258）。段の名前は `.github/workflows/*.yml` の `- name:`。
 * `check` があれば、check-run の名前（ジョブの `name:`）もその正規表現に合うときだけ使う。
 * `Run unit tests` のように、別の workflow で同じ名前の段があるため（autopilot・infra・Ruby の gem）。上から順に見る。
 * `transient: true` は、まず一時的な失敗を疑う段（流し直しで通ることが多い）。
 * 段を足した・名前を変えたときはここも直す（docs/autopilot/README.md の「CI の失敗を読む」も同じ表を指す）。
 */
const STEP_REPRO_RULES = [
    { re: /^Lint$/, command: 'bin/lint-changed' },
    { re: /^Check secrets and education content$/, command: 'npm run lint:secrets' },
    { re: /^Check rule paths$/, command: 'npm run lint:rules' },
    { re: /^Check guide pages against their sources$/, command: 'npm run lint:guide' },
    { re: /^Run scratch-vm Unit Tests$/, command: 'cd packages/scratch-vm && npm exec tap -- <変えたファイルのテスト> --disable-coverage' },
    { re: /^Run scratch-vm Integration Tests$/, command: 'cd packages/scratch-vm && npm exec tap -- <関係する test/integration のファイル> --disable-coverage' },
    { re: /^Run ja-notation Unit Tests$/, command: 'cd packages/ja-notation && node --test' },
    { re: /^Run admin Unit Tests$/, command: 'cd packages/admin && npm exec jest -- --runInBand <変えたファイルのテスト>' },
    { re: /^Run (scratch-render|scratch-svg-renderer) Unit Tests$/, command: 'cd packages/<段の名前のパッケージ> && npm exec tap -- <変えたファイルのテスト> --disable-coverage' },
    { re: /^Run scratch-gui Unit Tests$/, command: 'cd packages/scratch-gui && npm exec jest -- --runInBand <変えたファイルのテスト>' },
    { re: /^Run scratch-gui Integration Tests$/, command: 'cd packages/scratch-gui && npm exec jest -- --runInBand <関係する test/integration のファイル>' },
    { re: /^Run unit tests$/, check: /^Test tools\/autopilot$/, command: 'cd tools/autopilot && node --test test/<関係するファイル>' },
    { re: /^Run unit tests$/, check: /^\[smalruby3\]/, command: 'cd ruby/smalruby3 && bundle exec rake test' },
    { re: /^Run unit tests$/, check: /^\[[^\]]+\] Ruby Unit Tests/, command: 'cd infra/<check の名前の [ ] に当たる project> && bundle exec rspec spec/unit/' },
    { re: /^Run unit tests$/, check: /^\[[^\]]+\]/, command: 'cd infra/<check の名前の [ ] に当たる project> && npm test' },
    { re: /^(Build dependency packages|Build packages|Run Build)/, command: 'npm run build:dev（重い。`.claude/rules/parallel-work.md`）' },
    { re: /^Install Dependencies$/, command: null, transient: true },
];

/**
 * 段の名前（と check-run の名前）から、手元で再現するコマンドを引く。
 * @param {string} stepName
 * @param {string} [checkName] check-run の名前（ジョブの `name:`）。規則に `check` があるときに見る
 * @returns {{command: (string|null), transient: boolean}|null} 対応が無ければ null
 */
function reproForStep(stepName, checkName = '') {
    const name = String(stepName || '').trim();
    const check = String(checkName || '').trim();
    for (const r of STEP_REPRO_RULES) {
        if (!r.re.test(name)) continue;
        if (r.check && !r.check.test(check)) continue;
        return { command: r.command || null, transient: !!r.transient };
    }
    return null;
}

/**
 * check-run が落ちたか（終わっていて conclusion が失敗系）。
 * @param {object} run REST の check-run
 * @returns {boolean}
 */
function isFailedCheckRun(run) {
    if (!run) return false;
    return String(run.status || '').toLowerCase() === 'completed'
        && FAILED_CONCLUSIONS.has(String(run.conclusion || '').toLowerCase());
}

/**
 * 同じ名前の check-run が複数あれば（流し直し）、いちばん新しいものだけを残す。
 * 時刻は started_at → completed_at、無ければ id の大きいほう。
 * @param {object[]} runs
 * @returns {object[]}
 */
function latestCheckRuns(runs) {
    const list = Array.isArray(runs) ? runs.filter(Boolean) : [];
    const keyOf = (r) => `${(r.app && r.app.slug) || ''}\u0000${r.name || ''}`;
    const timeOf = (r) => Date.parse(r.started_at || r.completed_at || '') || 0;
    const best = new Map();
    for (const r of list) {
        const k = keyOf(r);
        const cur = best.get(k);
        if (!cur || timeOf(r) > timeOf(cur) || (timeOf(r) === timeOf(cur) && (Number(r.id) || 0) > (Number(cur.id) || 0))) best.set(k, r);
    }
    return list.filter((r) => best.get(keyOf(r)) === r);
}

/**
 * 落ちた check-run（同じ名前は最新だけ）。
 * @param {object[]} runs
 * @returns {object[]}
 */
function failedCheckRuns(runs) {
    return latestCheckRuns(runs).filter(isFailedCheckRun);
}

/**
 * Actions の details_url から run と job の id を取る（`.../actions/runs/<run>/job/<job>`）。
 * Actions でない check（CodeQL など）は null。
 * @param {string} url
 * @returns {{runId: number, jobId: (number|null)}|null}
 */
function actionsIdsFromUrl(url) {
    const m = /\/actions\/runs\/(\d+)(?:\/job\/(\d+))?/.exec(String(url || ''));
    if (!m) return null;
    return { runId: Number(m[1]), jobId: m[2] ? Number(m[2]) : null };
}

/**
 * 注釈が中身の無いもの（`Process completed with exit code 1.` だけ）しかないか。
 * 注釈が 0 件のときも中身なし。
 * @param {object[]} annotations
 * @returns {boolean}
 */
function hasOnlyEmptyAnnotations(annotations) {
    const list = Array.isArray(annotations) ? annotations.filter(Boolean) : [];
    return list.every((a) => EMPTY_ANNOTATION_RE.test(String(a.message || '').trim()));
}

/**
 * Markdown に入れる文字を整える（長さを切る・バッククォート 3 つを崩す）。
 * @param {string} s
 * @param {number} [max]
 * @returns {string}
 */
function clip(s, max = MAX_TEXT) {
    let t = String(s == null ? '' : s).replace(/\r\n/g, '\n').trim();
    if (t.length > max) t = `${t.slice(0, max)}…（${t.length - max} 字を省略）`;
    return t.replace(/```/g, "'''");
}

/**
 * 1 行に入れる文字（改行を空白にする）。
 * @param {string} s
 * @returns {string}
 */
function oneLine(s) {
    return clip(s, 300).replace(/\s*\n\s*/g, ' ');
}

/**
 * 1 つの落ちた check の事実を、表示に使う形にそろえる。
 * @param {object} run REST の check-run
 * @param {{annotations?: object[], steps?: object[]}} [extra] 注釈と、Actions のジョブの段
 * @returns {object}
 */
function summarizeFailedCheck(run, extra = {}) {
    const annotations = (Array.isArray(extra.annotations) ? extra.annotations : []).filter(Boolean);
    const ids = actionsIdsFromUrl(run.details_url || run.html_url);
    const steps = (Array.isArray(extra.steps) ? extra.steps : []).filter(Boolean);
    const failedSteps = steps
        .filter((s) => FAILED_CONCLUSIONS.has(String(s.conclusion || '').toLowerCase()))
        .map((s) => String(s.name || ''));
    const output = run.output || {};
    return {
        name: String(run.name || '(名前なし)'),
        app: (run.app && run.app.slug) || '',
        conclusion: String(run.conclusion || ''),
        url: run.html_url || run.details_url || '',
        runId: ids ? ids.runId : null,
        failedSteps,
        annotations: annotations.map((a) => ({
            path: a.path || '', line: a.start_line || null, level: a.annotation_level || '',
            title: a.title || '', message: a.message || '',
        })),
        outputTitle: output.title || '',
        outputSummary: output.summary || '',
        empty: hasOnlyEmptyAnnotations(annotations) && !String(output.summary || '').trim(),
    };
}

/**
 * まとめの Markdown（worker と人間の両方が読む）。
 * @param {{repo?: string, pr?: number, headSha?: string, checks: object[]}} facts
 *   checks は {@link summarizeFailedCheck} の結果
 * @returns {string}
 */
function renderCiFailuresMarkdown(facts) {
    const checks = Array.isArray(facts && facts.checks) ? facts.checks : [];
    const lines = [];
    const head = facts && facts.headSha ? `（head ${String(facts.headSha).slice(0, 10)}）` : '';
    lines.push(`# 落ちた CI${facts && facts.pr ? `: PR #${facts.pr}` : ''}${head}`);
    lines.push('');
    if (!checks.length) {
        lines.push('落ちた check はありません（まだ動いているものは数えていません）。');
        return `${lines.join('\n')}\n`;
    }
    lines.push(`落ちた check: ${checks.length} 件。読み方と直し方は \`.claude/rules/ci-failure-logs.md\`。`);
    for (const c of checks) {
        lines.push('');
        lines.push(`## ${oneLine(c.name)}${c.empty ? '（中身なし）' : ''}`);
        lines.push('');
        lines.push(`- 結果: ${c.conclusion || '不明'}${c.app ? `（${c.app}）` : ''}`);
        if (c.url) lines.push(`- URL: ${c.url}`);
        if (c.runId) lines.push(`- 流し直し: \`bin/bot-gh run rerun ${c.runId} --failed --repo ${(facts && facts.repo) || 'smalruby/smalruby3-editor'}\``);
        if (c.failedSteps.length) {
            lines.push(`- 落ちた段: ${c.failedSteps.map((s) => `\`${oneLine(s)}\``).join('、')}`);
            for (const s of c.failedSteps) {
                const r = reproForStep(s, c.name);
                if (!r) continue;
                if (r.command) lines.push(`  - 手元で再現: \`${r.command}\`（\`${oneLine(s)}\`）`);
                if (r.transient) lines.push(`  - \`${oneLine(s)}\` はまず一時的な失敗を疑う（1 回だけ流し直す）`);
            }
        }
        if (c.outputTitle || c.outputSummary) {
            lines.push('');
            if (c.outputTitle) lines.push(`**${oneLine(c.outputTitle)}**`);
            if (c.outputSummary) {
                lines.push('');
                lines.push('```');
                lines.push(clip(c.outputSummary));
                lines.push('```');
            }
        }
        const meaningful = c.annotations.filter((a) => !EMPTY_ANNOTATION_RE.test(String(a.message || '').trim()));
        if (meaningful.length) {
            lines.push('');
            lines.push(`### 注釈（${meaningful.length} 件）`);
            for (const a of meaningful.slice(0, MAX_ANNOTATIONS)) {
                const where = a.path ? `${a.path}${a.line ? `:${a.line}` : ''}` : '(場所なし)';
                lines.push('');
                lines.push(`- \`${oneLine(where)}\`${a.level ? ` [${a.level}]` : ''}${a.title ? ` ${oneLine(a.title)}` : ''}`);
                if (a.message) {
                    lines.push('');
                    lines.push('  ```');
                    lines.push(clip(a.message).split('\n').map((l) => `  ${l}`).join('\n'));
                    lines.push('  ```');
                }
            }
            if (meaningful.length > MAX_ANNOTATIONS) lines.push(`- ほか ${meaningful.length - MAX_ANNOTATIONS} 件は省略`);
        } else if (c.empty) {
            lines.push('');
            lines.push('注釈は `Process completed with exit code N.` だけで、中身がありません。' +
                '1 回だけ流し直すか、落ちた段のコマンドを手元で、変えたファイルに絞って流して再現します。');
        }
    }
    return `${lines.join('\n')}\n`;
}

/**
 * daemon が worker に渡すファイルのパス（worktree の tmp/）。
 * @param {string} cwd worktree
 * @param {number|string} issue
 * @returns {string}
 */
function ciFailuresFilePath(cwd, issue) {
    return `${String(cwd).replace(/\/+$/, '')}/tmp/${CI_FAILURES_FILE_PREFIX}${issue}.md`;
}

module.exports = {
    FAILED_CONCLUSIONS, EMPTY_ANNOTATION_RE, CI_FAILURES_FILE_PREFIX, STEP_REPRO_RULES, MAX_ANNOTATIONS,
    reproForStep, isFailedCheckRun, latestCheckRuns, failedCheckRuns, actionsIdsFromUrl, hasOnlyEmptyAnnotations,
    summarizeFailedCheck, renderCiFailuresMarkdown, ciFailuresFilePath,
};
