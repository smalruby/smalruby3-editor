'use strict';

// Regression tests for Issue #2610: in the lightweight mode, `bin/autopilot-worktree`
// links workspace packages that exist only on the branch into the worktree's
// `packages/node_modules/<name>`.
//
// Why: the lightweight worktree symlinks the root `node_modules` to the main checkout.
// The npm workspaces links (`node_modules/@smalruby/<pkg>`) exist only for the packages
// installed in main, so a package added on the branch (e.g. `@smalruby/ja-notation` on a
// topic branch) could not be resolved (`Cannot find module`). Linking it inside the
// worktree keeps the shared node_modules (a named volume) untouched.

const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SCRIPT = path.join(REPO_ROOT, 'bin', 'autopilot-worktree');

function shellFunction(src, name) {
    const start = src.indexOf(`${name}() {`);
    assert.notStrictEqual(start, -1, `${name}() not found in bin/autopilot-worktree`);
    const end = src.indexOf('\n}\n', start);
    assert.notStrictEqual(end, -1, `${name}() has no closing brace`);
    return src.slice(start, end + 3);
}

function writeJson(file, value) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value));
}

function runLink(src, main, wt) {
    const script = `set -euo pipefail\nMAIN_CHECKOUT="$1"\n${shellFunction(src, 'link_new_workspace_packages')}\nlink_new_workspace_packages "$2"\n`;
    return execFileSync('bash', ['-c', script, 'bash', main, wt], { encoding: 'utf8' });
}

test('links only the workspace packages that main does not have, and they resolve from a sibling', () => {
    const src = fs.readFileSync(SCRIPT, 'utf8');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-new-pkgs-'));
    try {
        const main = path.join(dir, 'main');
        const wt = path.join(dir, 'wt');
        // main: has @smalruby/old linked, and a shared dependency in the root node_modules
        fs.mkdirSync(path.join(main, 'packages', 'old'), { recursive: true });
        fs.mkdirSync(path.join(main, 'node_modules', '@smalruby'), { recursive: true });
        fs.symlinkSync('../../packages/old', path.join(main, 'node_modules', '@smalruby', 'old'));
        writeJson(path.join(main, 'node_modules', 'shared-dep', 'package.json'), { name: 'shared-dep', main: 'index.js' });
        fs.writeFileSync(path.join(main, 'node_modules', 'shared-dep', 'index.js'), 'module.exports = "dep";\n');

        // worktree: root node_modules -> main, a new scoped package, a new unscoped package
        fs.mkdirSync(wt);
        fs.symlinkSync(path.join(main, 'node_modules'), path.join(wt, 'node_modules'));
        writeJson(path.join(wt, 'packages', 'old', 'package.json'), { name: '@smalruby/old' });
        writeJson(path.join(wt, 'packages', 'ja-notation', 'package.json'), { name: '@smalruby/ja-notation', main: 'index.js' });
        fs.writeFileSync(
            path.join(wt, 'packages', 'ja-notation', 'index.js'),
            'module.exports = "ja:" + require("shared-dep");\n',
        );
        writeJson(path.join(wt, 'packages', 'plain', 'package.json'), { name: 'plain-pkg', main: 'index.js' });
        fs.writeFileSync(path.join(wt, 'packages', 'plain', 'index.js'), 'module.exports = "plain";\n');
        writeJson(path.join(wt, 'packages', 'bad', 'package.json'), { name: '../../evil' });
        fs.mkdirSync(path.join(wt, 'packages', 'gui'));

        runLink(src, main, wt);
        const out2 = runLink(src, main, wt);
        assert.strictEqual(out2, '', 'second run should be a no-op (idempotent)');

        const nm = path.join(wt, 'packages', 'node_modules');
        assert.strictEqual(fs.readlinkSync(path.join(nm, '@smalruby', 'ja-notation')), '../../ja-notation');
        assert.strictEqual(fs.readlinkSync(path.join(nm, 'plain-pkg')), '../plain');
        assert.strictEqual(fs.existsSync(path.join(nm, '@smalruby', 'old')), false, 'packages main has must not be linked');
        assert.deepStrictEqual(fs.readdirSync(nm).sort(), ['@smalruby', 'plain-pkg']);

        // Node resolves the new package from a sibling package, and its own deps from the root node_modules
        const probe = path.join(wt, 'packages', 'gui', 'probe.js');
        fs.writeFileSync(probe, 'console.log(require("@smalruby/ja-notation"), require("plain-pkg"));\n');
        assert.strictEqual(execFileSync(process.execPath, [probe], { encoding: 'utf8' }).trim(), 'ja:dep plain');

        // A dangling link (package removed) is replaced when the package comes back elsewhere
        fs.rmSync(path.join(nm, 'plain-pkg'));
        fs.symlinkSync('../gone', path.join(nm, 'plain-pkg'));
        runLink(src, main, wt);
        assert.strictEqual(fs.readlinkSync(path.join(nm, 'plain-pkg')), '../plain');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('bin/autopilot-worktree calls the linker in the lightweight mode and excludes packages/node_modules', () => {
    const src = fs.readFileSync(SCRIPT, 'utf8');
    // The setup shared by `create <issue>` and `create --name` (#4084) lives in prepare_worktree.
    const create = shellFunction(src, 'prepare_worktree');
    const lightweight = create.slice(create.indexOf('else'), create.indexOf('link_bot_helpers'));
    assert.ok(/link_new_workspace_packages\s+"\$\{wt\}"/.test(lightweight), 'lightweight mode must call the linker');
    const lines = shellFunction(src, 'exclude_node_modules')
        .split('\n')
        .map((line) => line.trim());
    assert.ok(lines.includes('echo "packages/node_modules"'), 'exclude_node_modules must append packages/node_modules');
    assert.ok(lines.some((line) => line.includes('Issue #2610')), 'exclude block should reference Issue #2610');
});
