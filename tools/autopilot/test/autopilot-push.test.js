'use strict';

// Regression tests for Issue #2902 (threat T11): `bin/autopilot-push` must refuse to push
// changes to workflow files (`.github/workflows/**`, `.github/actions/**`).
//
// Why: it used to switch to the developer's personal credentials and push. The
// `👥 human-review-required` label does not stop CI, so a rewritten workflow could run with
// the repo secrets before a human reviewed it. Now the worker stops and hands the diff to a
// human (HITL) instead.

const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SCRIPT = path.join(REPO_ROOT, 'bin', 'autopilot-push');

function git(cwd, ...args) {
    return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
        cwd,
        encoding: 'utf8',
        // keep git's chatter ("cloned an empty repository") out of the test output
        stdio: ['ignore', 'pipe', 'pipe'],
    });
}

/**
 * A clone of a local bare "origin" with a feature branch that touches `files`.
 * `bin/bot-git` is a stub that records its arguments instead of pushing.
 */
function setup(files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot-push-'));
    const origin = path.join(dir, 'origin.git');
    const work = path.join(dir, 'work');
    git(dir, 'init', '-q', '--bare', '-b', 'develop', origin);
    git(dir, 'clone', '-q', origin, work);
    git(work, 'checkout', '-qb', 'develop');
    fs.writeFileSync(path.join(work, 'README.md'), 'x\n');
    fs.mkdirSync(path.join(work, 'bin'));
    fs.copyFileSync(SCRIPT, path.join(work, 'bin', 'autopilot-push'));
    const log = path.join(dir, 'bot-git.log');
    fs.writeFileSync(path.join(work, 'bin', 'bot-git'), `#!/usr/bin/env bash\necho "$@" >> '${log}'\n`, {
        mode: 0o755,
    });
    git(work, 'add', '.');
    git(work, 'commit', '-qm', 'init');
    git(work, 'push', '-q', 'origin', 'develop');
    git(work, 'checkout', '-qb', 'topic/autopilot-1');
    for (const f of files) {
        fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true });
        fs.writeFileSync(path.join(work, f), 'changed\n');
    }
    git(work, 'add', '.');
    git(work, 'commit', '-qm', 'change');
    return { dir, work, origin, log };
}

function run(work, args = []) {
    return spawnSync(path.join(work, 'bin', 'autopilot-push'), ['--base', 'develop', ...args], {
        cwd: work,
        encoding: 'utf8',
        env: { ...process.env, AUTOPILOT_BASE_BRANCH: 'develop' },
    });
}

function remoteHasBranch(origin) {
    return git(origin, 'branch', '--list', 'topic/autopilot-1').trim() !== '';
}

test('autopilot-push: ふつうの変更は Bot（bin/bot-git）で push する', () => {
    const { dir, work, log } = setup(['tools/x.js']);
    try {
        const r = run(work);
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, /^route=bot$/m);
        assert.match(fs.readFileSync(log, 'utf8'), /^push /m);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

for (const file of ['.github/workflows/ci-cd.yml', '.github/actions/setup/action.yml']) {
    test(`autopilot-push: ${file} を含む push を断る（個人のトークンで push しない）`, () => {
        const { dir, work, origin, log } = setup(['tools/x.js', file]);
        try {
            const r = run(work);
            assert.notEqual(r.status, 0, 'push must fail');
            assert.match(r.stdout, /^route=refused$/m);
            assert.match(r.stdout, new RegExp(`^protected=${file.replace(/\./g, '\\.')}$`, 'm'));
            assert.doesNotMatch(r.stdout, /route=personal/);
            assert.equal(fs.existsSync(log), false, 'bin/bot-git must not be called');
            assert.equal(remoteHasBranch(origin), false, 'nothing must reach origin');
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
}

test('autopilot-push --check: 判定だけを出し、push しない', () => {
    const { dir, work, origin, log } = setup(['.github/workflows/ci-cd.yml']);
    try {
        const r = run(work, ['--check']);
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, /^route=refused$/m);
        assert.equal(fs.existsSync(log), false);
        assert.equal(remoteHasBranch(origin), false);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('autopilot-push: 個人のクレデンシャルの経路（plain git push）を持たない', () => {
    const src = fs.readFileSync(SCRIPT, 'utf8');
    assert.doesNotMatch(src, /route=personal/);
    assert.doesNotMatch(src, /^\s*(exec\s+)?git push/m);
});

test('autopilot-push: PROTECTED_RE と phases.js の PROTECTED_PATH_PATTERNS が同じパスを守る', () => {
    const { protectedPaths } = require('../src/phases');
    const src = fs.readFileSync(SCRIPT, 'utf8');
    const m = src.match(/^PROTECTED_RE='([^']+)'/m);
    assert.ok(m, 'PROTECTED_RE not found');
    const re = new RegExp(m[1]);
    const samples = [
        '.github/workflows/ci-cd.yml',
        '.github/actions/setup/action.yml',
        '.github/dependabot.yml',
        'tools/autopilot/src/phases.js',
    ];
    assert.deepEqual(
        samples.filter((f) => re.test(f)),
        protectedPaths(samples),
    );
});
