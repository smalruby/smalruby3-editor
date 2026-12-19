'use strict';
/** ci-failures.test.js — 落ちた CI のまとめ（#4258）の純粋関数と、集める I/O（gh は差し替え） */
const { test } = require('node:test');
const assert = require('node:assert');
const cf = require('../src/ci-failures');
const cfio = require('../src/ci-failures-io');

const codeqlRun = {
    id: 11, name: 'CodeQL', status: 'completed', conclusion: 'failure', app: { slug: 'github-advanced-security' },
    html_url: 'https://github.com/o/r/runs/11', details_url: 'https://github.com/o/r/runs/11',
    started_at: '2026-12-18T00:00:00Z',
    output: { title: '1 new alert', summary: '1 new alert including 1 high severity security vulnerability', annotations_count: 1 },
};
const lintRun = {
    id: 22, name: 'lint', status: 'completed', conclusion: 'failure', app: { slug: 'github-actions' },
    html_url: 'https://github.com/o/r/actions/runs/900/job/22', details_url: 'https://github.com/o/r/actions/runs/900/job/22',
    started_at: '2026-12-18T00:00:00Z', output: { title: null, summary: null, annotations_count: 1 },
};

test('isFailedCheckRun: 終わっていて失敗系の conclusion だけ', () => {
    assert.equal(cf.isFailedCheckRun(lintRun), true);
    assert.equal(cf.isFailedCheckRun({ ...lintRun, conclusion: 'success' }), false);
    assert.equal(cf.isFailedCheckRun({ ...lintRun, status: 'in_progress', conclusion: null }), false);
    assert.equal(cf.isFailedCheckRun({ ...lintRun, conclusion: 'timed_out' }), true);
    assert.equal(cf.isFailedCheckRun(null), false);
});

test('failedCheckRuns: 同じ名前は最新の run だけで判定する（流し直して通ったものは出さない）', () => {
    const rerun = { ...lintRun, id: 23, conclusion: 'success', started_at: '2026-12-18T01:00:00Z' };
    assert.deepEqual(cf.failedCheckRuns([lintRun, rerun, codeqlRun]).map((r) => r.id), [11]);
    const olderOk = { ...lintRun, id: 21, conclusion: 'success', started_at: '2026-12-17T00:00:00Z' };
    assert.deepEqual(cf.failedCheckRuns([olderOk, lintRun]).map((r) => r.id), [22]);
});

test('actionsIdsFromUrl: Actions の run と job を取り、ほかは null', () => {
    assert.deepEqual(cf.actionsIdsFromUrl(lintRun.details_url), { runId: 900, jobId: 22 });
    assert.equal(cf.actionsIdsFromUrl(codeqlRun.details_url), null);
});

test('hasOnlyEmptyAnnotations: exit code の決まり文句だけ・0 件なら中身なし', () => {
    assert.equal(cf.hasOnlyEmptyAnnotations([{ message: 'Process completed with exit code 1.' }]), true);
    assert.equal(cf.hasOnlyEmptyAnnotations([]), true);
    assert.equal(cf.hasOnlyEmptyAnnotations([{ message: 'Process completed with exit code 1.' }, { message: 'expect(x).toBe(1)' }]), false);
});

test('reproForStep: 段の名前から手元のコマンドを引く', () => {
    assert.equal(cf.reproForStep('Lint').command, 'bin/lint-changed');
    assert.match(cf.reproForStep('Run scratch-gui Unit Tests').command, /jest -- --runInBand/);
    assert.equal(cf.reproForStep('Install Dependencies').transient, true);
    assert.equal(cf.reproForStep('Upload to the S3 site bucket'), null);
});

test('reproForStep: 同じ名前の段（Run unit tests）は check の名前で見分ける', () => {
    assert.match(cf.reproForStep('Run unit tests', 'Test tools/autopilot').command, /tools\/autopilot && node --test/);
    assert.match(cf.reproForStep('Run unit tests', '[smalruby3] Unit Tests (Ruby 3.4)').command, /ruby\/smalruby3 && bundle exec rake test/);
    assert.match(cf.reproForStep('Run unit tests', '[mesh-v2] Ruby Unit Tests & Lint').command, /bundle exec rspec/);
    assert.match(cf.reproForStep('Run unit tests', '[smalruby-api] Unit Tests').command, /^cd infra\/.* && npm test$/);
    // check が分からないときは、取り違えたコマンドを出さない
    assert.equal(cf.reproForStep('Run unit tests'), null);
    assert.equal(cf.reproForStep('Run unit tests', 'build'), null);
});

test('renderCiFailuresMarkdown: 落ちた段の再現は check の名前も見て引く', () => {
    const infraRun = { ...lintRun, name: '[rubytee-relay] Unit Tests' };
    const c = cf.summarizeFailedCheck(infraRun, { steps: [{ name: 'Run unit tests', conclusion: 'failure' }] });
    const md = cf.renderCiFailuresMarkdown({ repo: 'o/r', pr: 5, checks: [c] });
    assert.match(md, /手元で再現: `cd infra\/.* && npm test`/);
    assert.doesNotMatch(md, /tools\/autopilot && node --test/);
});

test('renderCiFailuresMarkdown: CodeQL は output と注釈（path:line・規則）を出す', () => {
    const c = cf.summarizeFailedCheck(codeqlRun, {
        annotations: [{ path: 'tools/autopilot/test/assist.test.js', start_line: 264, annotation_level: 'failure',
            title: 'Bad HTML filtering regexp', message: 'This regular expression does not match upper case <SCRIPT> tags.' }],
    });
    assert.equal(c.empty, false);
    const md = cf.renderCiFailuresMarkdown({ repo: 'o/r', pr: 5, headSha: 'abcdef1234567890', checks: [c] });
    assert.match(md, /# 落ちた CI: PR #5（head abcdef1234）/);
    assert.match(md, /## CodeQL\n/);
    assert.match(md, /\*\*1 new alert\*\*/);
    assert.match(md, /`tools\/autopilot\/test\/assist\.test\.js:264` \[failure\] Bad HTML filtering regexp/);
    assert.doesNotMatch(md, /run rerun/); // Actions でないので流し直しのコマンドは出さない
});

test('renderCiFailuresMarkdown: 中身なしのジョブは印を付け、流し直しと再現のコマンドを出す', () => {
    const c = cf.summarizeFailedCheck(lintRun, {
        annotations: [{ path: '.github', start_line: 1, message: 'Process completed with exit code 1.' }],
        steps: [{ name: 'Install Dependencies', conclusion: 'success' }, { name: 'Lint', conclusion: 'failure' }],
    });
    assert.equal(c.empty, true);
    assert.deepEqual(c.failedSteps, ['Lint']);
    const md = cf.renderCiFailuresMarkdown({ repo: 'o/r', pr: 5, checks: [c] });
    assert.match(md, /## lint（中身なし）/);
    assert.match(md, /`bin\/bot-gh run rerun 900 --failed --repo o\/r`/);
    assert.match(md, /落ちた段: `Lint`/);
    assert.match(md, /手元で再現: `bin\/lint-changed`/);
    assert.doesNotMatch(md, /### 注釈/);
});

test('renderCiFailuresMarkdown: 落ちたものが無ければそう書く・バッククォート 3 つは崩す', () => {
    assert.match(cf.renderCiFailuresMarkdown({ pr: 1, checks: [] }), /落ちた check はありません/);
    const c = cf.summarizeFailedCheck(codeqlRun, { annotations: [{ path: 'a.js', start_line: 1, message: 'x ``` y' }] });
    const md = cf.renderCiFailuresMarkdown({ pr: 1, checks: [c] });
    assert.match(md, /x ''' y/);
});

test('ciFailuresFilePath: worktree の tmp/ に置く', () => {
    assert.equal(cf.ciFailuresFilePath('/w/', 7), '/w/tmp/autopilot-ci-failures-7.md');
});

/** gh の差し替え（呼ばれた引数と caller を控える） */
function fakeGh(map) {
    const calls = [];
    const ghJson = async (args, caller) => {
        calls.push({ path: args.find((a) => a.startsWith('repos/')), caller });
        const p = args.find((a) => a.startsWith('repos/'));
        for (const [k, v] of Object.entries(map)) {
            if (p.startsWith(k)) {
                if (v instanceof Error) throw v;
                return v;
            }
        }
        throw new Error(`unexpected ${p}`);
    };
    return { ghJson, calls };
}

test('collectCiFailures: 落ちたものだけ注釈と段を読む・呼び出しに caller を付ける', async () => {
    const okRun = { ...lintRun, id: 33, name: 'unit-test-gui', conclusion: 'success' };
    const { ghJson, calls } = fakeGh({
        'repos/o/r/pulls/5': { head: { sha: 'sha1' } },
        'repos/o/r/commits/sha1/check-runs': { total_count: 3, check_runs: [codeqlRun, lintRun, okRun] },
        'repos/o/r/check-runs/11/annotations': [{ path: 'a.js', start_line: 3, title: 'Rule', message: 'm' }],
        'repos/o/r/check-runs/22/annotations': [{ message: 'Process completed with exit code 1.' }],
        'repos/o/r/actions/jobs/22': { steps: [{ name: 'Lint', conclusion: 'failure' }] },
    });
    const facts = await cfio.collectCiFailures('o/r', 5, { ghJson });
    assert.equal(facts.headSha, 'sha1');
    assert.deepEqual(facts.checks.map((c) => [c.name, c.empty]), [['CodeQL', false], ['lint', true]]);
    assert.deepEqual(facts.checks[1].failedSteps, ['Lint']);
    assert.ok(calls.every((c) => typeof c.caller === 'string' && c.caller));
    assert.ok(!calls.some((c) => c.path.includes('/33/')));
});

test('collectCiFailures: check-run の一覧は自分でページをめくる（--slurp を使わない）', async () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ ...lintRun, id: 1000 + i, name: `job-${i}`, conclusion: 'success' }));
    const seen = [];
    const ghJson = async (args) => {
        assert.ok(!args.includes('--slurp') && !args.includes('--paginate'), args.join(' '));
        const p = args.find((a) => a.startsWith('repos/'));
        seen.push(p);
        if (p === 'repos/o/r/pulls/5') return { head: { sha: 'sha1' } };
        if (p.endsWith('&page=1')) return { total_count: 101, check_runs: many };
        if (p.endsWith('&page=2')) return { total_count: 101, check_runs: [codeqlRun] };
        if (p.startsWith('repos/o/r/check-runs/11/annotations')) return [];
        throw new Error(`unexpected ${p}`);
    };
    const facts = await cfio.collectCiFailures('o/r', 5, { ghJson });
    assert.deepEqual(facts.checks.map((c) => c.name), ['CodeQL']);
    assert.equal(seen.filter((p) => p.includes('/check-runs?')).length, 2);
});

test('collectCiFailures: 注釈・段が読めなくても名前と結果は渡す', async () => {
    const { ghJson } = fakeGh({
        'repos/o/r/pulls/5': { head: { sha: 'sha1' } },
        'repos/o/r/commits/sha1/check-runs': { total_count: 1, check_runs: [lintRun] },
        'repos/o/r/check-runs/22/annotations': new Error('403'),
        'repos/o/r/actions/jobs/22': new Error('404'),
    });
    const facts = await cfio.collectCiFailures('o/r', 5, { ghJson });
    assert.deepEqual(facts.checks.map((c) => c.name), ['lint']);
    assert.equal(facts.checks[0].empty, true);
});

test('deliverCiFailures: 落ちたものがあればファイルを書き、無ければ古いファイルを消して null', async () => {
    const written = {};
    const removed = [];
    const fsx = {
        mkdirSync: () => {}, writeFileSync: (f, s) => { written[f] = s; }, rmSync: (f) => removed.push(f),
    };
    const failing = fakeGh({
        'repos/o/r/pulls/5': { head: { sha: 'sha1' } },
        'repos/o/r/commits/sha1/check-runs': { total_count: 1, check_runs: [codeqlRun] },
        'repos/o/r/check-runs/11/annotations': [],
    });
    const file = await cfio.deliverCiFailures('o/r', 5, '/w', 7, { ghJson: failing.ghJson, fs: fsx });
    assert.equal(file, '/w/tmp/autopilot-ci-failures-7.md');
    assert.match(written[file], /## CodeQL/);
    const green = fakeGh({
        'repos/o/r/pulls/5': { head: { sha: 'sha1' } },
        'repos/o/r/commits/sha1/check-runs': { total_count: 1, check_runs: [{ ...lintRun, conclusion: 'success' }] },
    });
    assert.equal(await cfio.deliverCiFailures('o/r', 5, '/w', 7, { ghJson: green.ghJson, fs: fsx }), null);
    assert.deepEqual(removed, ['/w/tmp/autopilot-ci-failures-7.md']);
});
