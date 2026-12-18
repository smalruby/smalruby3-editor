'use strict';

// Regression tests for Issue #3073: the commit hooks live in `.githooks/` and run with node only,
// so a lightweight worktree (no `npm install`, no husky helper `.husky/_`) can commit. The worktree
// scripts keep the *shared* `core.hooksPath` at `.githooks`, writing it only when it differs.
// (Before #3073, `bin/autopilot-worktree` symlinked `.husky/_` from main for #1137.)

const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SYNC = path.join(REPO_ROOT, 'bin', 'sync-worktree-env');
const WORKTREE = path.join(REPO_ROOT, 'bin', 'autopilot-worktree');

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const hooksPath = (cwd) => {
    try {
        return git(cwd, 'config', '--get', 'core.hooksPath');
    } catch {
        return '';
    }
};

/**
 * main と worktree の一時的なリポジトリを作る。
 * @param {object} t node:test のテストコンテキスト（後片付けの登録に使う）。
 * @param {string|null} initial main の core.hooksPath の初めの値（null は設定しない）。
 * @returns {{main: string, worktree: string}} 生成したパス。
 */
function makeRepo(t, initial) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-path-'));
    t.after(() => fs.rmSync(base, { recursive: true, force: true }));
    const main = path.join(base, 'main');
    const worktree = path.join(base, 'wt');
    fs.mkdirSync(main);
    git(main, 'init', '-q', '-b', 'main');
    git(main, 'config', 'user.email', 'test@example.com');
    git(main, 'config', 'user.name', 'test');
    fs.writeFileSync(path.join(main, 'README.md'), 'test\n');
    git(main, 'add', '-A');
    git(main, 'commit', '-q', '-m', 'init', '--no-verify');
    if (initial !== null) git(main, 'config', 'core.hooksPath', initial);
    git(main, 'worktree', 'add', '-q', worktree, '-b', 'topic/test');
    return { main, worktree };
}

test('sync-worktree-env sets the shared core.hooksPath to .githooks when it differs', (t) => {
    const { main, worktree } = makeRepo(t, '.husky');
    const stdout = execFileSync(SYNC, [], { cwd: worktree, encoding: 'utf8' });
    assert.match(stdout, /set: core\.hooksPath=\.githooks \(was: \.husky\)/);
    assert.strictEqual(hooksPath(main), '.githooks', 'the shared config (main) is updated');
    assert.strictEqual(hooksPath(worktree), '.githooks');
});

test('sync-worktree-env leaves core.hooksPath alone when it is already .githooks', (t) => {
    const { worktree } = makeRepo(t, '.githooks');
    const stdout = execFileSync(SYNC, [], { cwd: worktree, encoding: 'utf8' });
    assert.doesNotMatch(stdout, /core\.hooksPath/);
    assert.strictEqual(hooksPath(worktree), '.githooks');
});

/**
 * シェルの関数の本体を切り出す。
 * @param {string} src スクリプトの中身。
 * @param {string} name 関数の名前。
 * @returns {string} `name() {` から閉じ括弧までの文字列。
 */
function shellFunction(src, name) {
    const start = src.indexOf(`${name}() {`);
    assert.notStrictEqual(start, -1, `${name}() not found in bin/autopilot-worktree`);
    const end = src.indexOf('\n}\n', start);
    assert.notStrictEqual(end, -1, `${name}() has no closing brace`);
    return src.slice(start, end + 2);
}

test('autopilot-worktree ensure_hooks_path sets .githooks once (unset → set, then no write)', (t) => {
    const src = fs.readFileSync(WORKTREE, 'utf8');
    const fn = shellFunction(src, 'ensure_hooks_path');
    const { main, worktree } = makeRepo(t, null);
    const run = () =>
        execFileSync('bash', ['-c', `set -euo pipefail\n${fn}\nensure_hooks_path "$1"`, 'x', worktree], {
            encoding: 'utf8',
        });
    assert.match(run(), /set: core\.hooksPath=\.githooks \(was: <unset>\)/);
    assert.strictEqual(hooksPath(main), '.githooks');
    assert.strictEqual(run(), '');
});

test('autopilot-worktree calls ensure_hooks_path for every mode and no longer links .husky/_', () => {
    const src = fs.readFileSync(WORKTREE, 'utf8');
    // The setup shared by `create <issue>` and `create --name` (#4084) lives in prepare_worktree.
    for (const name of ['cmd_create', 'cmd_create_session']) {
        assert.match(shellFunction(src, name), /prepare_worktree "\$\{wt\}"/, `${name} must call prepare_worktree`);
    }
    const create = shellFunction(src, 'prepare_worktree');
    const fullBranch = create.indexOf('bin/setup-worktree');
    const call = create.indexOf('ensure_hooks_path "${wt}"');
    assert.notStrictEqual(call, -1, 'prepare_worktree must call ensure_hooks_path');
    assert.ok(call > fullBranch, 'call it after the --full npm install, which may run husky install');
    assert.doesNotMatch(src, /link_husky_helpers|\.husky\/_/);
});
