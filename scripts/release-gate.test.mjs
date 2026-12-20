// node --test scripts/release-gate.test.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath, pathToFileURL} from 'node:url';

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

test('B: infra only (not mesh-v2 / web-hosting) is not protected', () => {
    const r = classifyFiles(['infra/smalruby-classroom/lambda/a.ts', 'docs/classroom/README.md'], PATHS_IGNORE);
    assert.equal(r.category, 'B');
    assert.deepEqual(r.infraFiles, ['infra/smalruby-classroom/lambda/a.ts']);
    assert.deepEqual(r.protectedInfraFiles, []);
});

test('B: mesh-v2 and web-hosting are protected infra', () => {
    for (const f of ['infra/smalruby-mesh-v2/lib/stack.ts', 'infra/smalruby-web-hosting/lib/x.ts']) {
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

const CLASS_HOURS_JS = path.join(ROOT, 'packages/scratch-gui/src/lib/class-hours.js');

test('parseClassHours gives the same result as the editor (class-hours.js)', {
    skip: existsSync(CLASS_HOURS_JS) ? false : 'class-hours.js is not on this branch yet'
}, async () => {
    const editor = await import(pathToFileURL(CLASS_HOURS_JS).href);
    assert.equal(editor.DEFAULT_CLASS_HOURS, DEFAULT_CLASS_HOURS);
    for (const v of ['mon-fri 08:00-17:00', 'sat 9:30-12:00', 'fri-mon 08:00-24:00', ' MON-FRI 08:00-17:00 ',
        '', 'off', 'mon-fri', 'mon-fri 17:00-08:00', 'xyz 08:00-17:00', 'mon-fri 25:00-26:00', 'sun-sat 0:00-23:59']) {
        assert.deepEqual(parseClassHours(v), editor.parseClassHours(v), v);
    }
});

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
    for (const files of [['docs/x.md'], ['infra/smalruby-classroom/a.ts']]) {
        const d = decide(files, '2026-12-21T10:00:00');
        assert.equal(d.timing, 'anytime');
        assert.equal(d.classHours, true);
        assert.equal(d.canReleaseNow, true);
    }
});

test('releaseDecision: C and protected B wait for after school', () => {
    for (const files of [['packages/scratch-gui/src/a.js'], ['infra/smalruby-mesh-v2/a.ts']]) {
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
    assert.deepEqual(PROTECTED_INFRA_PROJECTS, ['smalruby-mesh-v2', 'smalruby-web-hosting']);
});

test('splitInfraProjects holds back only mesh-v2 and web-hosting, and only in class hours', () => {
    const names = ['smalruby-api', 'smalruby-mesh-v2', 'smalruby-web-hosting', 'smalruby-classroom'];
    assert.deepEqual(splitInfraProjects(names, true), {
        now: ['smalruby-api', 'smalruby-classroom'],
        deferred: ['smalruby-mesh-v2', 'smalruby-web-hosting']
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
    const args = ['--window', '--now', '2026-12-21T10:00:00+09:00', '--projects', 'smalruby-api,smalruby-mesh-v2'];
    assert.deepEqual(runCli(args).projects, {now: ['smalruby-api'], deferred: ['smalruby-mesh-v2']});
    const after = runCli(args, {env: {CLASS_HOURS: 'sat 09:00-12:00'}});
    assert.deepEqual(after.projects, {now: ['smalruby-api', 'smalruby-mesh-v2'], deferred: []});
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
