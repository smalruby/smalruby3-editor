'use strict';

// Tests for Issue #4084: session worktrees (`bin/autopilot-worktree create --name <name>`)
// and the warning when the shared node_modules does not match the worktree's lock.
//
// Why: the session AI (and its subagents) used plain `git worktree add`, which gives a
// worktree without node_modules, so unit tests could not run there and the RED step of
// TDD was skipped. The worker's lightweight worktree already links node_modules from the
// main checkout; sessions now get the same thing without an Issue number.
// The shared node_modules can also lag behind the lock (on 2026-12-18 `@ruby/prism` was
// 1.9.0 while the lock had 2.2.0), so test results there could not be trusted. Creating
// a worktree now says so instead of letting tests run silently against other versions.

const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const WORKTREE_SCRIPT = path.join(REPO_ROOT, 'bin', 'autopilot-worktree');
const SYNC_SCRIPT = path.join(REPO_ROOT, 'bin', 'sync-worktree-env');
const LOCKFILE_JS = path.join(REPO_ROOT, 'tools', 'autopilot', 'src', 'lockfile.js');

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const lockOf = (version) => ({
    name: 'smalruby3-editor',
    lockfileVersion: 3,
    requires: true,
    packages: {
        '': { name: 'smalruby3-editor' },
        'node_modules/@ruby/prism': {
            version,
            resolved: `https://registry.npmjs.org/@ruby/prism/-/prism-${version}.tgz`,
        },
    },
});

const installedOf = (version) => {
    const lock = lockOf(version);
    delete lock.packages[''];
    return lock;
};

/**
 * origin（bare）と main checkout を作り、main に対象スクリプトと lockfile.js を置く。
 * main の node_modules には、入っている版の記録（`.package-lock.json`）を書く。
 * @param {object} t node:test のテストコンテキスト。
 * @param {object} [opts] 設定。
 * @param {string} [opts.installed] main の node_modules に入っている `@ruby/prism` の版。
 * @returns {{base: string, main: string, root: string, env: object}} パスと実行用 env。
 */
function setup(t, { installed = '2.2.0' } = {}) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-session-'));
    t.after(() => fs.rmSync(base, { recursive: true, force: true }));
    const origin = path.join(base, 'origin.git');
    const seed = path.join(base, 'seed');
    const main = path.join(base, 'main');
    const root = path.join(base, 'worktrees');

    git(base, 'init', '-q', '--bare', origin);
    git(base, 'init', '-q', '-b', 'develop', seed);
    git(seed, 'config', 'user.email', 'test@example.com');
    git(seed, 'config', 'user.name', 'test');
    fs.writeFileSync(path.join(seed, 'package-lock.json'), `${JSON.stringify(lockOf('2.2.0'), null, 2)}\n`);
    fs.writeFileSync(path.join(seed, '.gitignore'), 'node_modules\n');
    git(seed, 'add', '-A');
    git(seed, 'commit', '-q', '-m', 'init', '--no-verify');
    git(seed, 'checkout', '-q', '-b', 'feature/existing');
    fs.writeFileSync(path.join(seed, 'feature.txt'), 'feature\n');
    git(seed, 'add', '-A');
    git(seed, 'commit', '-q', '-m', 'feature', '--no-verify');
    git(seed, 'push', '-q', origin, 'develop', 'feature/existing');

    git(base, 'clone', '-q', '-b', 'develop', origin, main);
    git(main, 'config', 'user.email', 'test@example.com');
    git(main, 'config', 'user.name', 'test');
    fs.mkdirSync(path.join(main, 'bin'));
    for (const [from, name] of [
        [WORKTREE_SCRIPT, 'autopilot-worktree'],
        [SYNC_SCRIPT, 'sync-worktree-env'],
    ]) {
        fs.copyFileSync(from, path.join(main, 'bin', name));
        fs.chmodSync(path.join(main, 'bin', name), 0o755);
    }
    fs.mkdirSync(path.join(main, 'tools', 'autopilot', 'src'), { recursive: true });
    fs.copyFileSync(LOCKFILE_JS, path.join(main, 'tools', 'autopilot', 'src', 'lockfile.js'));
    fs.mkdirSync(path.join(main, 'node_modules'));
    fs.writeFileSync(
        path.join(main, 'node_modules', '.package-lock.json'),
        JSON.stringify(installedOf(installed)),
    );

    const env = { ...process.env, AUTOPILOT_WORKTREE_ROOT: root };
    return { base, main, root, env };
}

const run = (main, env, args) =>
    spawnSync(path.join(main, 'bin', 'autopilot-worktree'), args, { cwd: main, env, encoding: 'utf8' });

const runOk = (main, env, args) => {
    const r = run(main, env, args);
    assert.strictEqual(r.status, 0, `${args.join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
    return r;
};

test('create --name -b makes a named worktree on a new branch from origin/develop', (t) => {
    const { main, root, env } = setup(t);
    const r = runOk(main, env, ['create', '--name', 'pr-4070', '-b', 'fix/session-x']);
    const wt = path.join(root, 'pr-4070');
    assert.strictEqual(git(wt, 'rev-parse', '--abbrev-ref', 'HEAD'), 'fix/session-x');
    assert.strictEqual(git(wt, 'rev-parse', 'HEAD'), git(main, 'rev-parse', 'origin/develop'));
    // node_modules is shared with main (no npm install)
    assert.ok(fs.lstatSync(path.join(wt, 'node_modules')).isSymbolicLink(), 'node_modules should be a symlink');
    assert.match(r.stdout, new RegExp(`ready: ${wt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
});

test('create --name -b takes an explicit base', (t) => {
    const { main, root, env } = setup(t);
    runOk(main, env, ['create', '--name', 'on-feature', '-b', 'fix/on-feature', 'origin/feature/existing']);
    const wt = path.join(root, 'on-feature');
    assert.strictEqual(git(wt, 'rev-parse', 'HEAD'), git(main, 'rev-parse', 'origin/feature/existing'));
});

test('create --name --detach checks out a commit without a branch', (t) => {
    const { main, root, env } = setup(t);
    runOk(main, env, ['create', '--name', 'look', '--detach', 'origin/feature/existing']);
    const wt = path.join(root, 'look');
    assert.strictEqual(git(wt, 'rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD');
    assert.strictEqual(git(wt, 'rev-parse', 'HEAD'), git(main, 'rev-parse', 'origin/feature/existing'));
});

test('create --name without a ref option detaches at origin/develop', (t) => {
    const { main, root, env } = setup(t);
    runOk(main, env, ['create', '--name', 'plain']);
    const wt = path.join(root, 'plain');
    assert.strictEqual(git(wt, 'rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD');
    assert.strictEqual(git(wt, 'rev-parse', 'HEAD'), git(main, 'rev-parse', 'origin/develop'));
});

test('create --name --branch checks out an existing remote branch', (t) => {
    const { main, root, env } = setup(t);
    runOk(main, env, ['create', '--name', 'merge-it', '--branch', 'feature/existing']);
    const wt = path.join(root, 'merge-it');
    assert.strictEqual(git(wt, 'rev-parse', '--abbrev-ref', 'HEAD'), 'feature/existing');
    assert.ok(fs.existsSync(path.join(wt, 'feature.txt')));
});

test('create --name refuses names that leave the worktree root or look like worker worktrees', (t) => {
    const { main, root, env } = setup(t);
    for (const name of ['../escape', 'a/b', '.hidden', 'issue-12', '']) {
        const r = run(main, env, ['create', '--name', name]);
        assert.notStrictEqual(r.status, 0, `name ${JSON.stringify(name)} should be refused`);
    }
    assert.ok(!fs.existsSync(path.join(path.dirname(root), 'escape')));
});

test('path --name and remove --name --delete-branch clean up a session worktree', (t) => {
    const { main, root, env } = setup(t);
    runOk(main, env, ['create', '--name', 'tmp-work', '-b', 'fix/tmp-work']);
    const wt = path.join(root, 'tmp-work');
    assert.strictEqual(runOk(main, env, ['path', '--name', 'tmp-work']).stdout.trim(), wt);

    runOk(main, env, ['remove', '--name', 'tmp-work', '--delete-branch']);
    assert.ok(!fs.existsSync(wt), 'worktree directory should be removed');
    assert.strictEqual(git(main, 'branch', '--list', 'fix/tmp-work'), '', 'branch should be deleted');
});

test('create warns when the shared node_modules does not match the lock', (t) => {
    const { main, env } = setup(t, { installed: '1.9.0' });
    const r = runOk(main, env, ['create', '--name', 'drift', '-b', 'fix/drift']);
    assert.match(r.stderr, /node_modules/);
    assert.match(r.stderr, /@ruby\/prism: 1\.9\.0 != 2\.2\.0/);
    assert.match(r.stderr, /npm ci/);
});

test('create stays quiet about node_modules when it matches the lock', (t) => {
    const { main, env } = setup(t, { installed: '2.2.0' });
    const r = runOk(main, env, ['create', '--name', 'same', '-b', 'fix/same']);
    assert.doesNotMatch(r.stderr, /npm ci/);
});

test('the worker form (create <issue>) also warns about a drifted node_modules', (t) => {
    const { main, env } = setup(t, { installed: '1.9.0' });
    const r = runOk(main, env, ['create', '7']);
    assert.match(r.stderr, /@ruby\/prism: 1\.9\.0 != 2\.2\.0/);
});

test('check-deps exits 1 on drift and 0 when node_modules matches', (t) => {
    const drift = setup(t, { installed: '1.9.0' });
    runOk(drift.main, drift.env, ['create', '--name', 'd', '-b', 'fix/d']);
    const bad = run(drift.main, drift.env, ['check-deps', path.join(drift.root, 'd')]);
    assert.strictEqual(bad.status, 1);
    assert.match(bad.stderr, /@ruby\/prism/);

    const same = setup(t, { installed: '2.2.0' });
    runOk(same.main, same.env, ['create', '--name', 's', '-b', 'fix/s']);
    assert.strictEqual(run(same.main, same.env, ['check-deps', path.join(same.root, 's')]).status, 0);
});

test('an option without its value is refused with a message, not a silent exit', (t) => {
    const { main, env } = setup(t);
    for (const args of [
        ['create', '--name'],
        ['create', '--name', 'x', '--detach'],
        ['create', '--name', 'x', '--branch'],
        ['create', '--name', 'x', '-b'],
        ['remove', '--name'],
    ]) {
        const r = run(main, env, args);
        assert.strictEqual(r.status, 2, `${args.join(' ')} should exit 2:\n${r.stderr}`);
        assert.match(r.stderr, /needs a value/, `${args.join(' ')} should say what is missing`);
    }
});
