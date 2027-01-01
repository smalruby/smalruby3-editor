// node --test scripts/release-gate.test.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
    DEFAULT_CLASS_HOURS,
    PROTECTED_INFRA_PROJECTS,
    classWindow,
    classifyFiles,
    isClassHours,
    matchesGlob,
    parseClassHours,
    readPathsIgnore,
    releaseDecision,
    splitInfraProjects,
    wallClock
} from './release-gate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CI_CD = readFileSync(path.join(ROOT, '.github/workflows/ci-cd.yml'), 'utf8');
const PATHS_IGNORE = readPathsIgnore(CI_CD);

// JST is UTC+9 all year (no daylight saving time).
const jst = (isoLocal) => new Date(`${isoLocal}+09:00`);

// ---- paths-ignore -------------------------------------------------------------------------

test('readPathsIgnore reads the push trigger list of ci-cd.yml', () => {
    for (const p of ['infra/**', 'docs/**', 'tools/**', 'bin/**', 'ruby/**', '.claude/**', 'README.md']) {
        assert.ok(PATHS_IGNORE.includes(p), `${p} is in paths-ignore`);
    }
    assert.ok(!PATHS_IGNORE.includes('packages/**'));
});

test('readPathsIgnore takes the push list, not the pull_request list', () => {
    const yaml = [
        'name: x',
        'on:',
        '  pull_request:',
        '    paths-ignore:',
        "      - 'pr-only/**'",
        '  push:',
        '    branches: [develop]',
        '    paths-ignore:',
        "      - 'docs/**'",
        '      - "bin/**"',
        '      - README.md # comment',
        '  workflow_dispatch:',
        'jobs: {}'
    ].join('\n');
    assert.deepEqual(readPathsIgnore(yaml), ['docs/**', 'bin/**', 'README.md']);
});

test('readPathsIgnore fails loudly when the list is missing', () => {
    assert.throws(() => readPathsIgnore('on:\n  push:\n    branches: [develop]\n'), /paths-ignore/);
});

test('readPathsIgnore looks for push only inside the on: block', () => {
    const yaml = [
        'on:',
        '  workflow_dispatch:',
        'jobs:',
        '  a:',
        '    push:',
        '      paths-ignore:',
        "        - 'docs/**'"
    ].join('\n');
    assert.throws(() => readPathsIgnore(yaml), /no on\.push/);
});

test('readPathsIgnore rejects patterns that matchesGlob does not support', () => {
    for (const p of ['docs/?.md', 'docs+/**', 'docs/[ab].md']) {
        const yaml = `on:\n  push:\n    paths-ignore:\n      - '${p}'\n`;
        assert.throws(() => readPathsIgnore(yaml), /unsupported pattern/, p);
    }
});

test('matchesGlob follows the GitHub filter pattern rules', () => {
    assert.ok(matchesGlob('docs/a/b.md', 'docs/**'));
    assert.ok(matchesGlob('README.md', 'README.md'));
    assert.ok(!matchesGlob('packages/scratch-gui/README.md', 'README.md'));
    assert.ok(matchesGlob('a.md', '*.md'));
    assert.ok(!matchesGlob('dir/a.md', '*.md'));
    assert.ok(matchesGlob('dir/a.md', '**.md'));
    assert.ok(!matchesGlob('docsx/a.md', 'docs/**'));
    assert.ok(matchesGlob('.claude/rules/x.md', '.claude/**'));
    assert.ok(!matchesGlob('xclaude/rules/x.md', '.claude/**'));
    // `**/` also matches no directory at all.
    assert.ok(matchesGlob('README.md', '**/README.md'));
    assert.ok(matchesGlob('a/b/README.md', '**/README.md'));
    assert.ok(!matchesGlob('a/xREADME.md', '**/README.md'));
});

// ---- classification -----------------------------------------------------------------------

test('A: only files that do not deploy', () => {
    const r = classifyFiles(['docs/x.md', 'tools/autopilot/src/a.js', '.claude/rules/y.md'], PATHS_IGNORE);
    assert.equal(r.category, 'A');
    assert.deepEqual(r.deployedFiles, []);
    assert.deepEqual(r.infraFiles, []);
    assert.deepEqual(r.protectedInfraFiles, []);
});

test('A: an empty list deploys nothing', () => {
    assert.equal(classifyFiles([], PATHS_IGNORE).category, 'A');
});

test('B: infra that lessons do not use is not protected', () => {
    const r = classifyFiles(['infra/smalruby-bug-report/lambda/a.ts', 'docs/bug-report/README.md'], PATHS_IGNORE);
    assert.equal(r.category, 'B');
    assert.deepEqual(r.infraFiles, ['infra/smalruby-bug-report/lambda/a.ts']);
    assert.deepEqual(r.protectedInfraFiles, []);
});

test('B: the infra used in lessons is protected', () => {
    for (const f of [
        'infra/smalruby-mesh-v2/lib/stack.ts', 'infra/smalruby-web-hosting/lib/x.ts',
        'infra/smalruby-classroom/lambda/a.ts', 'infra/smalruby-api/lambda/a.ts',
        'infra/smalruby-rubytee-relay/lambda/a.ts'
    ]) {
        const r = classifyFiles([f], PATHS_IGNORE);
        assert.equal(r.category, 'B');
        assert.deepEqual(r.protectedInfraFiles, [f]);
    }
    // Only the exact project directory: a project whose name starts the same is not protected.
    assert.deepEqual(classifyFiles(['infra/smalruby-mesh-v2x/a.ts'], PATHS_IGNORE).protectedInfraFiles, []);
});

test('C: any file outside paths-ignore changes the editor', () => {
    const r = classifyFiles(['docs/x.md', 'packages/scratch-gui/src/a.js', 'infra/smalruby-mesh-v2/a.ts'], PATHS_IGNORE);
    assert.equal(r.category, 'C');
    assert.deepEqual(r.deployedFiles, ['packages/scratch-gui/src/a.js']);
    assert.deepEqual(r.protectedInfraFiles, ['infra/smalruby-mesh-v2/a.ts']);
    // .github/** and scripts/** are not in paths-ignore, so they deploy (and notify).
    assert.equal(classifyFiles(['.github/workflows/ci-cd.yml'], PATHS_IGNORE).category, 'C');
    assert.equal(classifyFiles(['scripts/release-gate.mjs'], PATHS_IGNORE).category, 'C');
});

test('classifyFiles drops blank lines and a leading ./', () => {
    const r = classifyFiles(['', '  ', './docs/x.md'], PATHS_IGNORE);
    assert.equal(r.category, 'A');
});

// ---- CLASS_HOURS --------------------------------------------------------------------------

test('parseClassHours reads "days times"', () => {
    assert.deepEqual(parseClassHours('mon-fri 08:00-17:00'), {days: [1, 2, 3, 4, 5], start: 480, end: 1020});
    assert.deepEqual(parseClassHours('sat 9:30-12:00'), {days: [6], start: 570, end: 720});
    assert.deepEqual(parseClassHours('fri-mon 08:00-24:00'), {days: [5, 6, 0, 1], start: 480, end: 1440});
    assert.deepEqual(parseClassHours(' MON-FRI 08:00-17:00 '), {days: [1, 2, 3, 4, 5], start: 480, end: 1020});
});

test('parseClassHours returns null for what it cannot read', () => {
    for (const v of [undefined, null, '', 'off', 'mon-fri', 'mon-fri 17:00-08:00', 'mon-fri 08:00-08:00',
        'xyz 08:00-17:00', 'mon-fri 25:00-26:00', 'mon-fri 08:60-17:00', 'mon-fri 24:30-24:45']) {
        assert.equal(parseClassHours(v), null, String(v));
    }
});

// The comparison with the editor's class-hours.js is in release-gate-editor.test.mjs: the scheduled
// run of the `release-gate` job runs this file, so it must not depend on the editor's files.

test('wallClock reads the time in Asia/Tokyo', () => {
    // 2026-12-21 (Mon) 08:00 JST is 2026-12-20 (Sun) 23:00 UTC.
    assert.deepEqual(wallClock(new Date('2026-12-20T23:00:00Z')), {day: 1, minutes: 480});
    assert.deepEqual(wallClock(new Date('2026-12-20T14:59:00Z')), {day: 0, minutes: 23 * 60 + 59});
    assert.deepEqual(wallClock(new Date('2026-12-20T15:00:00Z')), {day: 1, minutes: 0});
});

test('isClassHours: the edges of the default (weekdays 8:00-17:00 JST)', () => {
    assert.equal(isClassHours(jst('2026-12-21T07:59:59')), false);
    assert.equal(isClassHours(jst('2026-12-21T08:00:00')), true);
    assert.equal(isClassHours(jst('2026-12-21T16:59:59')), true);
    assert.equal(isClassHours(jst('2026-12-21T17:00:00')), false);
    assert.equal(isClassHours(jst('2026-12-25T12:00:00')), true); // Friday
    assert.equal(isClassHours(jst('2026-12-26T12:00:00')), false); // Saturday
    assert.equal(isClassHours(jst('2026-12-27T12:00:00')), false); // Sunday
});

test('isClassHours: there is no lunch window', () => {
    assert.equal(isClassHours(jst('2026-12-21T12:50:00')), true);
    assert.equal(isClassHours(jst('2026-12-21T13:00:00')), true);
});

test('isClassHours: holidays are treated like weekdays', () => {
    // 2027-01-11 is Coming of Age Day (a Monday holiday).
    assert.equal(isClassHours(jst('2027-01-11T10:00:00')), true);
});

test('isClassHours: CLASS_HOURS overrides, and unreadable values fall back to the default', () => {
    assert.equal(isClassHours(jst('2026-12-26T10:00:00'), 'sat 09:00-12:00'), true);
    assert.equal(isClassHours(jst('2026-12-21T10:00:00'), 'sat 09:00-12:00'), false);
    assert.equal(isClassHours(jst('2026-12-21T10:00:00'), 'garbage'), true);
    assert.equal(isClassHours(jst('2026-12-21T10:00:00'), undefined), true);
    assert.equal(isClassHours(jst('2026-12-21T10:00:00'), 'off'), true);
});

// ---- decision -----------------------------------------------------------------------------

const decide = (files, at, classHours) =>
    releaseDecision({files, now: jst(at), classHours, pathsIgnore: PATHS_IGNORE});

test('releaseDecision: A and unprotected B may go any time', () => {
    for (const files of [['docs/x.md'], ['infra/smalruby-bug-report/a.ts']]) {
        const d = decide(files, '2026-12-21T10:00:00');
        assert.equal(d.timing, 'anytime');
        assert.equal(d.classHours, true);
        assert.equal(d.canReleaseNow, true);
    }
});

test('releaseDecision: C and protected B wait for after school', () => {
    for (const files of [['packages/scratch-gui/src/a.js'], ['infra/smalruby-mesh-v2/a.ts'], ['infra/smalruby-classroom/a.ts']]) {
        const during = decide(files, '2026-12-21T10:00:00');
        assert.equal(during.timing, 'after-school');
        assert.equal(during.canReleaseNow, false);
        assert.match(during.reason, /授業の時間/);
        const after = decide(files, '2026-12-21T17:00:00');
        assert.equal(after.canReleaseNow, true);
        const weekend = decide(files, '2026-12-26T10:00:00');
        assert.equal(weekend.canReleaseNow, true);
    }
});

test('releaseDecision reports the CLASS_HOURS that it used', () => {
    assert.equal(decide([], '2026-12-21T10:00:00').classHoursSetting, DEFAULT_CLASS_HOURS);
    assert.equal(decide([], '2026-12-21T10:00:00', 'garbage').classHoursSetting, DEFAULT_CLASS_HOURS);
    assert.equal(decide([], '2026-12-21T10:00:00', 'sat 09:00-12:00').classHoursSetting, 'sat 09:00-12:00');
});

// ---- window (the deploy side, #4296) --------------------------------------------------------

test('classWindow: in class hours, it opens at the end of the day\'s class hours', () => {
    const w = classWindow(jst('2026-12-21T10:15:30'));
    assert.equal(w.classHours, true);
    assert.equal(w.canReleaseNow, false);
    assert.equal(w.opensAt, '2026-12-21T08:00:00.000Z');
    assert.equal(w.opensAtLocal, '2026-12-21 17:00');
});

test('classWindow: outside class hours, it is open now', () => {
    for (const t of ['2026-12-21T07:59:00', '2026-12-21T17:00:00', '2026-12-26T10:00:00']) {
        const w = classWindow(jst(t));
        assert.equal(w.classHours, false, t);
        assert.equal(w.canReleaseNow, true, t);
        assert.equal(w.opensAt, null, t);
    }
});

test('classWindow follows CLASS_HOURS and reports the setting it used', () => {
    const w = classWindow(jst('2026-12-26T10:00:00'), 'sat 09:00-12:30');
    assert.equal(w.classHours, true);
    assert.equal(w.opensAtLocal, '2026-12-26 12:30');
    assert.equal(w.classHoursSetting, 'sat 09:00-12:30');
    assert.equal(classWindow(jst('2026-12-21T10:00:00'), 'nonsense').classHoursSetting, DEFAULT_CLASS_HOURS);
});

test('PROTECTED_INFRA_PROJECTS are the names of the protected infra directories', () => {
    assert.deepEqual(PROTECTED_INFRA_PROJECTS, [
        'smalruby-mesh-v2', 'smalruby-web-hosting', 'smalruby-classroom', 'smalruby-api', 'smalruby-rubytee-relay'
    ]);
});

test('splitInfraProjects holds back only the infra used in lessons, and only in class hours', () => {
    const names = ['smalruby-bug-report', 'smalruby-mesh-v2', 'smalruby-api', 'smalruby-admin'];
    assert.deepEqual(splitInfraProjects(names, true), {
        now: ['smalruby-bug-report', 'smalruby-admin'],
        deferred: ['smalruby-mesh-v2', 'smalruby-api']
    });
    assert.deepEqual(splitInfraProjects(names, false), {now: names, deferred: []});
    assert.deepEqual(splitInfraProjects([' smalruby-mesh-v2 ', ''], true), {now: [], deferred: ['smalruby-mesh-v2']});
});

// ---- CLI ----------------------------------------------------------------------------------

const SCRIPT = path.join(ROOT, 'scripts/release-gate.mjs');
const runCli = (args, {input = '', env = {}} = {}) => {
    const cleanEnv = {...process.env};
    delete cleanEnv.CLASS_HOURS;
    return JSON.parse(execFileSync(process.execPath, [SCRIPT, ...args], {
        input, env: {...cleanEnv, ...env}, encoding: 'utf8'
    }));
};

test('CLI reads files from arguments', () => {
    const out = runCli(['--now', '2026-12-21T10:00:00+09:00', 'packages/scratch-gui/src/a.js']);
    assert.equal(out.category, 'C');
    assert.equal(out.canReleaseNow, false);
    assert.equal(out.now, '2026-12-21T01:00:00.000Z');
});

test('CLI reads files from stdin, and CLASS_HOURS from the environment', () => {
    const out = runCli(['--now', '2026-12-21T10:00:00+09:00'], {
        input: 'docs/x.md\npackages/scratch-gui/src/a.js\n',
        env: {CLASS_HOURS: 'sat 09:00-12:00'}
    });
    assert.equal(out.category, 'C');
    assert.equal(out.classHours, false);
    assert.equal(out.canReleaseNow, true);
    assert.equal(out.classHoursSetting, 'sat 09:00-12:00');
});

test('CLI rejects an unreadable --now', () => {
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--now', 'yesterday', 'a'], {stdio: 'pipe'}));
});

test('CLI rejects an option without a value', () => {
    for (const args of [['a', '--now'], ['a', '--workflow']]) {
        assert.throws(() => execFileSync(process.execPath, [SCRIPT, ...args], {stdio: 'pipe'}),
            e => /needs a value/.test(String(e.stderr)), args.join(' '));
    }
});

test('CLI fails on an empty list of changed files (not "any time")', () => {
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--now', '2026-12-21T10:00:00+09:00'], {
        input: '\n  \n', stdio: 'pipe'
    }), e => /no changed files/.test(String(e.stderr)));
});

test('CLI --window needs no files and tells when the window opens', () => {
    const out = runCli(['--window', '--now', '2026-12-21T10:00:00+09:00']);
    assert.equal(out.classHours, true);
    assert.equal(out.canReleaseNow, false);
    assert.equal(out.opensAtLocal, '2026-12-21 17:00');
    assert.equal(out.category, undefined);
});

test('CLI --window --projects splits the infra projects', () => {
    const args = ['--window', '--now', '2026-12-21T10:00:00+09:00', '--projects', 'smalruby-admin,smalruby-mesh-v2'];
    assert.deepEqual(runCli(args).projects, {now: ['smalruby-admin'], deferred: ['smalruby-mesh-v2']});
    const after = runCli(args, {env: {CLASS_HOURS: 'sat 09:00-12:00'}});
    assert.deepEqual(after.projects, {now: ['smalruby-admin', 'smalruby-mesh-v2'], deferred: []});
});

test('CLI --projects without --window is an error', () => {
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--projects', 'a', 'b'], {stdio: 'pipe'}),
        e => /--projects needs --window/.test(String(e.stderr)));
});

// ---- the scheduled runs read every changed path (#4504) -----------------------------------

const DEPLOY_INFRA = readFileSync(path.join(ROOT, '.github/workflows/deploy-infra-stg.yml'), 'utf8');

/**
 * Cut the text of one top-level job out of a workflow file.
 * @param {string} yaml - The workflow file.
 * @param {string} job - The job id under `jobs:`.
 * @returns {string} The lines of the job.
 */
const jobText = (yaml, job) => {
    const start = yaml.indexOf(`\n  ${job}:\n`);
    assert.ok(start >= 0, `job ${job} exists`);
    const rest = yaml.slice(start + 1);
    const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
    return next < 0 ? rest : rest.slice(0, next + 1);
};

test('git diff --name-only --no-renames lists both paths of a renamed file', (t) => {
    const dir = path.join(ROOT, 'tmp', `release-gate-rename-${process.pid}`);
    t.after(() => execFileSync('rm', ['-rf', dir]));
    const git = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com',
        '-c', 'commit.gpgsign=false', '-c', 'diff.renames=true', ...args], {encoding: 'utf8'});
    execFileSync('mkdir', ['-p', path.join(dir, 'packages/scratch-gui/src')]);
    git('init', '-q');
    execFileSync('sh', ['-c', `seq 1 50 > ${dir}/packages/scratch-gui/src/a.js`]);
    git('add', '.');
    git('commit', '-q', '-m', 'add');
    const before = git('rev-parse', 'HEAD').trim();
    execFileSync('mkdir', ['-p', path.join(dir, 'docs')]);
    git('mv', 'packages/scratch-gui/src/a.js', 'docs/a.js');
    git('commit', '-q', '-m', 'move');
    const renamed = git('diff', '--name-only', before, 'HEAD').trim().split('\n');
    assert.deepEqual(renamed, ['docs/a.js'], 'the default drops the old path');
    const both = git('diff', '--name-only', '--no-renames', before, 'HEAD').trim().split('\n').sort();
    assert.deepEqual(both, ['docs/a.js', 'packages/scratch-gui/src/a.js']);
    assert.equal(classifyFiles(both, PATHS_IGNORE).category, 'C');
});

test('ci-cd.yml release-gate lists the changes since prod with --no-renames', () => {
    const job = jobText(CI_CD, 'release-gate');
    assert.match(job, /git diff --name-only --no-renames "\$\{prod\}" "\$\{HEAD_SHA\}"/);
    assert.doesNotMatch(job, /git diff --name-only "\$\{prod\}"/);
});

test('deploy-infra-stg.yml deploy-prod overwrites the prod-result artifact on a re-run', () => {
    const job = jobText(DEPLOY_INFRA, 'deploy-prod');
    const upload = job.slice(job.indexOf('name: prod-result-'));
    assert.match(upload.split(/\n\s+- /)[0], /overwrite: true/);
});

test('deploy-infra-stg.yml select reads every file of a held PR, old paths included', () => {
    const job = jobText(DEPLOY_INFRA, 'select');
    assert.doesNotMatch(job, /--json files/, 'gh pr view --json files stops at 100 files');
    assert.match(job, /gh api --paginate "repos\/\$\{REPO\}\/pulls\/\$\{pr\}\/files"/);
    assert.match(job, /\.previous_filename \/\/ empty/);
});

test('deploy-infra-stg.yml select drops a held PR without mesh / delivery files', () => {
    const job = jobText(DEPLOY_INFRA, 'select');
    assert.match(job, /if \[ "\$\{#pr_names\[@\]\}" -eq 0 \]; then/);
    assert.match(job, /none-\$\{pr\}\.md/);
});

test('deploy-infra-stg.yml select stops instead of dropping a held PR when the file list cannot be read', () => {
    const job = jobText(DEPLOY_INFRA, 'select');
    // A failed read inside a process substitution is ignored, and would look like "no mesh / delivery files".
    assert.match(job, /pr_files="\$\(gh api --paginate "repos\/\$\{REPO\}\/pulls\/\$\{pr\}\/files"/);
    assert.doesNotMatch(job, /done < <\(gh api/);
});

// ---- the play share period comes from the repository Variables (#5783) ----------------------

test('deploy-infra-stg.yml passes PLAY_SHARE_MINUTES to every step that runs cdk', () => {
    // A step left out would diff or deploy another value than the others, and the approved diff would not match.
    const steps = DEPLOY_INFRA.split(/\n(?= {6}- )/).filter(step => /^[^#\n]*npx cdk (diff|deploy)/m.test(step));
    assert.equal(steps.length, 6, 'stg deploy, prod diff + deploy, manual prod diff + re-check + deploy');
    const without = steps
        .filter(step => !/\n {8}env:\n(?: {10}.*\n)*? {10}PLAY_SHARE_MINUTES: \$\{\{ vars\.PLAY_SHARE_MINUTES \}\}\n/.test(step))
        .map(step => step.match(/name: (.*)/)[1]);
    assert.deepEqual(without, []);
});

// ---- the steps fail loudly instead of deploying (#4545) -----------------------------------

const RELEASE_GATE_YML = readFileSync(path.join(ROOT, '.github/workflows/release-gate.yml'), 'utf8');

/**
 * Cut the shell of one step (`run: |`) out of a job.
 * @param {string} job - The text of the job (see `jobText`).
 * @param {string} step - The `id:` or `name:` of the step.
 * @returns {string} The script, dedented.
 */
const stepScript = (job, step) => {
    const lines = job.split('\n');
    const head = lines.findIndex(l => new RegExp(`^\\s*(- )?(id|name): ${step.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
        .test(l));
    assert.ok(head >= 0, `step ${step} exists`);
    const run = lines.findIndex((l, i) => i > head && /^\s*run: \|$/.test(l));
    assert.ok(run > head, `step ${step} has run: |`);
    const indent = lines[run].search(/\S/);
    const body = [];
    for (const l of lines.slice(run + 1)) {
        if (l.trim() !== '' && l.search(/\S/) <= indent) break;
        body.push(l);
    }
    const pad = Math.min(...body.filter(l => l.trim() !== '').map(l => l.search(/\S/)));
    return `${body.map(l => l.slice(pad)).join('\n')}\n`;
};

const HAS_BASH_JQ = (() => {
    try {
        execFileSync('sh', ['-c', 'command -v bash && command -v jq'], {stdio: 'ignore'});
        return true;
    } catch {
        return false;
    }
})();

/**
 * Run the shell of a step with `node --test`, `node scripts/release-gate.mjs --window`, `curl`
 * and `gh` stubbed, as GitHub Actions runs it (`bash -e`), in a temporary directory.
 * @param {object} t - The node:test context (for the clean-up).
 * @param {string} script - The shell of the step.
 * @param {object} options - Stubs and the environment.
 * @param {string} [options.window] - What `release-gate.mjs --window` prints.
 * @param {number} [options.testRc] - The exit code of `node --test`.
 * @param {number} [options.windowRc] - The exit code of `release-gate.mjs --window`.
 * @param {string} [options.prod] - What `curl` prints (empty: curl fails).
 * @param {string} [options.gh] - The body of the `gh` stub (default: gh fails).
 * @param {object} [options.env] - More environment variables.
 * @returns {{rc: number, stdout: string, stderr: string, output: string, summary: string}} The result.
 */
const runStep = (t, script, {window = '', testRc = 0, windowRc = 0, prod = '', gh = '', env = {}} = {}) => {
    const dir = path.join(ROOT, 'tmp', `release-gate-step-${process.pid}-${Math.random().toString(36).slice(2)}`);
    t.after(() => execFileSync('rm', ['-rf', dir]));
    const bin = path.join(dir, 'bin');
    execFileSync('mkdir', ['-p', bin]);
    const write = (name, text) => {
        execFileSync('sh', ['-c', 'cat > "$1" && chmod +x "$1"', 'sh', path.join(bin, name)], {input: text});
    };
    write('node', [
        '#!/bin/bash',
        'if [ "$1" = --test ]; then echo "not ok 1 - a stubbed test"; exit "${STUB_TEST_RC}"; fi',
        'for a in "$@"; do if [ "$a" = --window ]; then printf "%s" "${STUB_WINDOW}"; exit "${STUB_WINDOW_RC}"; fi; done',
        `exec "${process.execPath}" "$@"`,
        ''
    ].join('\n'));
    write('curl', '#!/bin/bash\n[ -n "${STUB_PROD}" ] || exit 22\nprintf \'{"commitId":"%s"}\\n\' "${STUB_PROD}"\n');
    write('gh', `#!/bin/bash\n${gh || 'echo "gh is not stubbed: $*" >&2\nexit 1'}\n`);
    const output = path.join(dir, 'output');
    const summary = path.join(dir, 'summary');
    execFileSync('touch', [output, summary]);
    let rc = 0;
    let stdout = '';
    let stderr = '';
    try {
        stdout = execFileSync('bash', ['-e', '-c', script], {
            cwd: ROOT,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            env: {
                ...process.env,
                PATH: `${bin}:${process.env.PATH}`,
                GITHUB_OUTPUT: output,
                GITHUB_STEP_SUMMARY: summary,
                RUNNER_TEMP: dir,
                STUB_WINDOW: window,
                STUB_TEST_RC: String(testRc),
                STUB_WINDOW_RC: String(windowRc),
                STUB_PROD: prod,
                ...env
            }
        });
    } catch (e) {
        rc = e.status ?? 1;
        stdout = String(e.stdout);
        stderr = String(e.stderr);
    }
    return {rc, stdout, stderr, output: readFileSync(output, 'utf8'), summary: readFileSync(summary, 'utf8')};
};

const windowJson = (classHours, deferred = []) => JSON.stringify({
    classHours, canReleaseNow: !classHours, opensAt: null, opensAtLocal: classHours ? '2026-12-21 17:00' : null,
    now: '2026-12-21T01:00:00.000Z', classHoursSetting: 'mon-fri 08:00-17:00', timeZone: 'Asia/Tokyo',
    projects: {now: [], deferred}
});

// Values that are not the answer: not JSON, JSON without the field, the field of a wrong type.
// The empty output (`--window` printed nothing and exited 0): jq reads no input and prints nothing
// with exit code 0, so a check of the jq exit code alone lets it through (#4574).
const UNREADABLE_WINDOWS = ['', 'not json', '{}', '{"classHours":"yes","projects":{"deferred":"x"}}'];

const CI_GATE = () => stepScript(jobText(CI_CD, 'release-gate'), 'gate');
const GATE_ENV = {HEAD_SHA: 'a'.repeat(40), SITE_URL: 'https://example.invalid'};

test('ci-cd.yml release-gate gate: a failing release-gate.test.mjs stops the run with the reason', {
    skip: !HAS_BASH_JQ
}, (t) => {
    const r = runStep(t, CI_GATE(), {window: windowJson(false), testRc: 1, env: GATE_ENV});
    assert.notEqual(r.rc, 0);
    assert.doesNotMatch(r.output, /build=true/);
    assert.match(r.stdout, /not ok 1 - a stubbed test/, 'the test output is not thrown away');
    assert.match(r.stdout, /::error::.*本番は develop より古いままかもしれない/);
    assert.match(r.summary, /本番へ出す時間（定期実行）[\s\S]*本番は develop より古いままかもしれない/);
});

test('ci-cd.yml release-gate gate: an unreadable --window stops the run (not "outside class hours")', {
    skip: !HAS_BASH_JQ
}, (t) => {
    for (const window of UNREADABLE_WINDOWS) {
        const r = runStep(t, CI_GATE(), {window, env: GATE_ENV});
        assert.notEqual(r.rc, 0, window);
        assert.doesNotMatch(r.output, /build=true/, window);
        assert.match(r.stdout, /::error::/, window);
        assert.match(r.summary, /本番は develop より古いままかもしれない/, window);
    }
});

test('ci-cd.yml release-gate gate: the readable cases decide as before', {skip: !HAS_BASH_JQ}, (t) => {
    const inClass = runStep(t, CI_GATE(), {window: windowJson(true), env: GATE_ENV});
    assert.equal(inClass.rc, 0);
    assert.match(inClass.output, /build=false/);
    assert.match(inClass.summary, /なので、何もしない/);
    const noVersion = runStep(t, CI_GATE(), {window: windowJson(false), env: GATE_ENV});
    assert.equal(noVersion.rc, 0);
    assert.match(noVersion.output, /build=true/);
    const same = runStep(t, CI_GATE(), {window: windowJson(false), prod: GATE_ENV.HEAD_SHA, env: GATE_ENV});
    assert.equal(same.rc, 0);
    assert.match(same.output, /build=false/);
});

test('ci-cd.yml build-and-deploy window: an unreadable --window stops (does not deploy)', {
    skip: !HAS_BASH_JQ
}, (t) => {
    const script = stepScript(jobText(CI_CD, 'build-and-deploy'), 'window');
    for (const window of UNREADABLE_WINDOWS) {
        const r = runStep(t, script, {window, env: {FORCE: 'false'}});
        assert.notEqual(r.rc, 0, window);
        assert.doesNotMatch(r.output, /deploy=true/, window);
        assert.match(r.stdout, /::error::/, window);
    }
    assert.match(runStep(t, script, {window: windowJson(false), env: {FORCE: 'false'}}).output, /deploy=true/);
    assert.match(runStep(t, script, {window: windowJson(true), env: {FORCE: 'false'}}).output, /deploy=false/);
});

// GitHub drops many scheduled runs, so they are asked for 4 times an hour. A production build takes
// longer than the interval, so the next run must wait instead of cancelling it.
test('the scheduled runs ask 4 times an hour and never cancel each other', () => {
    for (const [name, yaml] of [['ci-cd.yml', CI_CD], ['deploy-infra-stg.yml', DEPLOY_INFRA]]) {
        const cron = yaml.match(/^ {4}- cron: '([\d,]+) \* \* \* \*'$/m);
        assert.ok(cron, name);
        assert.equal(cron[1].split(',').length, 4, name);
        assert.ok(!cron[1].split(',').includes('0'), `${name}: minute 0 is the busiest`);
    }
    const top = (yaml) => yaml.match(/^concurrency:\n(?: {2}.*\n)+/m)?.[0] ?? '';
    assert.match(top(CI_CD), /\(schedule\)/);
    assert.match(top(CI_CD), /cancel-in-progress: \$\{\{ github\.event_name != 'schedule' \}\}/);
    assert.match(top(DEPLOY_INFRA), /github\.event_name == 'schedule' && 'deploy-infra-schedule'/);
    assert.match(top(DEPLOY_INFRA), /github\.run_id/, 'other runs are not queued behind each other');
    assert.match(top(DEPLOY_INFRA), /cancel-in-progress: false/);
});

test('deploy-infra-stg.yml select: an unreadable --window on a scheduled run stops', {skip: !HAS_BASH_JQ}, (t) => {
    const script = stepScript(jobText(DEPLOY_INFRA, 'select'), 'detect');
    for (const window of UNREADABLE_WINDOWS) {
        const r = runStep(t, script, {window, env: {EVENT: 'schedule', HOLD_LABEL: 'hold'}});
        assert.notEqual(r.rc, 0, window);
        assert.match(r.stdout, /::error::/, window);
        assert.doesNotMatch(r.stderr, /gh is not stubbed/, window);
    }
    const inClass = runStep(t, script, {window: windowJson(true), env: {EVENT: 'schedule', HOLD_LABEL: 'hold'}});
    assert.equal(inClass.rc, 0);
    assert.match(inClass.output, /prod_projects=\[\]/);
});

test('deploy-infra-stg.yml deploy-prod window: an unreadable --window stops (does not hold=false)', {
    skip: !HAS_BASH_JQ
}, (t) => {
    const script = stepScript(jobText(DEPLOY_INFRA, 'deploy-prod'), 'window');
    const env = {PROJECT: 'smalruby-mesh-v2'};
    for (const window of UNREADABLE_WINDOWS) {
        const r = runStep(t, script, {window, env});
        assert.notEqual(r.rc, 0, window);
        assert.doesNotMatch(r.output, /hold=/, window);
        assert.match(r.stdout, /::error::/, window);
    }
    assert.match(runStep(t, script, {window: windowJson(true, ['smalruby-mesh-v2']), env}).output, /hold=true/);
    assert.match(runStep(t, script, {window: windowJson(false, []), env}).output, /hold=false/);
});

test('a failing --window stops each of the 4 steps with the reason in ::error (#4574)', {skip: !HAS_BASH_JQ}, (t) => {
    const steps = [
        ['ci-cd.yml release-gate gate', CI_GATE(), GATE_ENV],
        ['ci-cd.yml build-and-deploy window', stepScript(jobText(CI_CD, 'build-and-deploy'), 'window'), {FORCE: 'false'}],
        ['deploy-infra-stg.yml select', stepScript(jobText(DEPLOY_INFRA, 'select'), 'detect'),
            {EVENT: 'schedule', HOLD_LABEL: 'hold'}],
        ['deploy-infra-stg.yml deploy-prod window', stepScript(jobText(DEPLOY_INFRA, 'deploy-prod'), 'window'),
            {PROJECT: 'smalruby-mesh-v2'}]
    ];
    for (const [name, script, env] of steps) {
        const r = runStep(t, script, {window: windowJson(false), windowRc: 1, env});
        assert.notEqual(r.rc, 0, name);
        assert.match(r.stdout, /::error::.*--window が失敗した/, name);
        assert.doesNotMatch(r.output, /(build|deploy)=true|hold=|prod_projects=/, name);
        assert.doesNotMatch(r.stderr, /gh is not stubbed/, name);
    }
    const prod = runStep(t, steps[3][1], {window: windowJson(false), windowRc: 1, env: steps[3][2]});
    assert.match(prod.summary, /--window が失敗した/, 'deploy-prod writes the reason to the summary too');
});

test('release-gate.yml compares the listed files with changed_files of the PR', () => {
    const job = jobText(RELEASE_GATE_YML, 'classify');
    assert.match(job, /github\.event\.pull_request\.changed_files/);
    assert.match(stepScript(job, 'Classify'), /--listed-files .* --changed-files "\$\{CHANGED_FILES\}"/);
});

test('release-gate.yml: a list cut short by the API makes the PR after-school', {skip: !HAS_BASH_JQ}, (t) => {
    const job = jobText(RELEASE_GATE_YML, 'classify');
    const script = `${stepScript(job, 'List changed files')}${stepScript(job, 'Classify')}cat "$RUNNER_TEMP/labels.json"\n`;
    // Two pages, as `gh api --paginate` prints them: one array after another. A renamed file has its old path.
    const gh = "echo '[{\"filename\":\"docs/a.md\"}]'; " +
        "echo '[{\"filename\":\"docs/b.md\",\"previous_filename\":\"docs/old.md\"}]'";
    const env = {CLASS_HOURS: '', REPO: 'o/r', PR: '1'};
    const complete = runStep(t, script, {gh, env: {...env, CHANGED_FILES: '2'}});
    assert.equal(complete.rc, 0, complete.stderr);
    assert.match(complete.stdout, /"add":"🕘 release: anytime"/);
    assert.doesNotMatch(complete.summary, /全部を読めなかった/);
    const cut = runStep(t, script, {gh, env: {...env, CHANGED_FILES: '3001'}});
    assert.equal(cut.rc, 0, cut.stderr);
    assert.match(cut.stdout, /"add":"🏫 release: after-school"/);
    assert.match(cut.summary, /全部を読めなかったので、授業の時間には出さない側にした/);
    assert.match(cut.summary, /2 \/ 3001/);
});

// ---- an incomplete list of changed files (#4545) -----------------------------------------

test('releaseDecision: a list shorter than changed_files waits for after school', () => {
    const d = releaseDecision({
        files: ['docs/a.md'], now: jst('2026-12-21T10:00'), pathsIgnore: PATHS_IGNORE,
        fileCount: {listed: 3000, changed: 3200}
    });
    assert.equal(d.category, 'A');
    assert.equal(d.timing, 'after-school');
    assert.equal(d.canReleaseNow, false);
    assert.deepEqual(d.filesIncomplete, {listed: 3000, changed: 3200});
    assert.match(d.reason, /ファイルが多すぎて全部を読めなかった/);
    const outside = releaseDecision({
        files: ['docs/a.md'], now: jst('2026-12-21T20:00'), pathsIgnore: PATHS_IGNORE,
        fileCount: {listed: 3000, changed: 3200}
    });
    assert.equal(outside.timing, 'after-school');
    assert.equal(outside.canReleaseNow, true);
});

test('releaseDecision: a complete list decides as before', () => {
    for (const fileCount of [undefined, {listed: 1, changed: 1}, {listed: 2, changed: 1}]) {
        const d = releaseDecision({
            files: ['docs/a.md'], now: jst('2026-12-21T10:00'), pathsIgnore: PATHS_IGNORE, fileCount
        });
        assert.equal(d.timing, 'anytime', JSON.stringify(fileCount));
        assert.equal(d.filesIncomplete, null);
    }
});

test('CLI --listed-files / --changed-files mark an incomplete list', () => {
    const out = JSON.parse(execFileSync('node', [path.join(ROOT, 'scripts/release-gate.mjs'),
        '--now', '2026-12-21T10:00:00+09:00', '--listed-files', '3000', '--changed-files', '3001', 'docs/a.md'],
    {encoding: 'utf8', env: {...process.env, CLASS_HOURS: ''}}));
    assert.equal(out.timing, 'after-school');
    assert.deepEqual(out.filesIncomplete, {listed: 3000, changed: 3001});
});

test('CLI rejects unreadable counts and one count without the other', () => {
    const script = path.join(ROOT, 'scripts/release-gate.mjs');
    for (const args of [['--listed-files', 'x', '--changed-files', '1'], ['--listed-files', '1', '--changed-files', '-1'],
        ['--listed-files', '1'], ['--changed-files', '1']]) {
        assert.throws(() => execFileSync('node', [script, ...args, 'docs/a.md'], {stdio: 'pipe'}),
            e => /--listed-files|--changed-files/.test(String(e.stderr)), args.join(' '));
    }
});
