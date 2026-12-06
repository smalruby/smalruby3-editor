// node --test scripts/githooks.test.mjs
//
// The commit hooks in .githooks/ run with node only (#3073): a repository without husky and
// without node_modules can commit, a bad message or a staged DEV_BYPASS_TOKEN value stops the
// commit, and a missing node stops it with the reason.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// The files the hooks run. check-rule-paths.mjs reads the whole rules tree, so it is a stub here
// (it has its own tests); the others are the real scripts.
const COPIED = [
    '.githooks/pre-commit',
    '.githooks/commit-msg',
    '.githooks/_require-node.sh',
    '.husky/pre-commit',
    'commitlint.config.js',
    'scripts/check-commit-msg.mjs',
    'scripts/check-dev-bypass-token.mjs',
    'scripts/check-education-content.mjs',
];

/**
 * A throwaway repository with the hooks of this checkout and no node_modules.
 * @param {object} t the node:test context (for cleanup)
 * @param {string} hooksPath the value of core.hooksPath
 * @returns {string} the repository path
 */
function makeRepo(t, hooksPath = '.githooks') {
    const dir = mkdtempSync(join(tmpdir(), 'githooks-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'test');
    git('config', 'core.hooksPath', hooksPath);
    for (const rel of COPIED) {
        mkdirSync(join(dir, dirname(rel)), { recursive: true });
        copyFileSync(join(ROOT, rel), join(dir, rel));
    }
    writeFileSync(join(dir, 'scripts/check-rule-paths.mjs'), '// stub\n');
    git('add', '-A');
    return dir;
}

/**
 * Run `git commit` in the repository.
 * @param {string} dir the repository
 * @param {string} message the commit message
 * @param {object} env extra environment
 * @returns {{status:number, output:string}} the exit status and stdout + stderr
 */
function commit(dir, message, env = {}) {
    const r = spawnSync('git', ['commit', '-q', '-m', message], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, ...env },
    });
    return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

test('a good message commits without husky or node_modules', (t) => {
    const dir = makeRepo(t);
    const r = commit(dir, 'feat: add the hooks');
    assert.equal(r.status, 0, r.output);
});

test('a bad message stops the commit', (t) => {
    const dir = makeRepo(t);
    const r = commit(dir, 'Add the hooks');
    assert.notEqual(r.status, 0);
    assert.match(r.output, /type-empty/);
});

test('a staged DEV_BYPASS_TOKEN value stops the commit', (t) => {
    const dir = makeRepo(t);
    // Built at run time so this test file itself does not hold a token-shaped value.
    writeFileSync(join(dir, 'leak.env'), `DEV_BYPASS_${'TOKEN'}=${'z9'.repeat(10)}\n`);
    execFileSync('git', ['add', 'leak.env'], { cwd: dir });
    const r = commit(dir, 'feat: add the hooks');
    assert.notEqual(r.status, 0);
    assert.match(r.output, /DEV_BYPASS_TOKEN/);
});

test('without node on PATH the commit stops with the reason', (t) => {
    const dir = makeRepo(t);
    // A PATH with git and the few commands the hooks use, but no node.
    const bin = mkdtempSync(join(tmpdir(), 'githooks-bin-'));
    t.after(() => rmSync(bin, { recursive: true, force: true }));
    for (const cmd of ['git', 'dirname', 'basename']) {
        const found = execFileSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' }).trim();
        symlinkSync(found, join(bin, cmd));
    }
    const r = commit(dir, 'feat: add the hooks', { PATH: bin });
    assert.notEqual(r.status, 0);
    assert.match(r.output, /need node/);
});

test('.husky/pre-commit forwards to .githooks/pre-commit without husky.sh', (t) => {
    const dir = makeRepo(t, '.husky');
    writeFileSync(join(dir, 'leak.env'), `DEV_BYPASS_${'TOKEN'}=${'z9'.repeat(10)}\n`);
    execFileSync('git', ['add', 'leak.env'], { cwd: dir });
    // .husky/commit-msg (upstream) needs husky.sh, so skip only the commit-msg hook here
    const r = spawnSync('git', ['-c', 'core.hooksPath=.husky', 'commit', '-q', '-m', 'feat: x'], {
        cwd: dir,
        encoding: 'utf8',
    });
    assert.notEqual(r.status, 0);
    assert.match(`${r.stdout}${r.stderr}`, /DEV_BYPASS_TOKEN/);
    assert.doesNotMatch(`${r.stdout}${r.stderr}`, /husky\.sh/);
});
