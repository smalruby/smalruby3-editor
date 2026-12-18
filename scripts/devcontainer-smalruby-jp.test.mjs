// .devcontainer/smalruby-jp.sh の検査（#3724）。
// smalruby.jp のソース（smalruby/smalruby.github.com）を /smalruby.jp にマウントしたとき、
// コンテナの中の git と Claude Code で扱えるようにする。マウントが無ければ何もしない。
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, '.devcontainer', 'smalruby-jp.sh');
const EXAMPLE = path.join(ROOT, '.devcontainer', 'compose.mounts.yml.example');
const POST_CREATE = path.join(ROOT, '.devcontainer', 'post-create.sh');
const README = path.join(ROOT, '.devcontainer', 'README.md');

const setup = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'smalruby-jp-'));
    const site = path.join(dir, 'smalruby.jp');
    const gitconfig = path.join(dir, 'gitconfig');
    const settings = path.join(dir, 'claude', 'settings.json');
    writeFileSync(gitconfig, '');
    const run = () =>
        spawnSync('bash', [SCRIPT], {
            encoding: 'utf8',
            env: {
                ...process.env,
                SMALRUBY_JP_DIR: site,
                CLAUDE_SETTINGS: settings,
                GIT_CONFIG_SYSTEM: gitconfig,
                GIT_CONFIG_GLOBAL: '/dev/null',
            },
        });
    const safeDirs = () =>
        spawnSync('git', ['config', '--system', '--get-all', 'safe.directory'], {
            encoding: 'utf8',
            env: {...process.env, GIT_CONFIG_SYSTEM: gitconfig, GIT_CONFIG_GLOBAL: '/dev/null'},
        })
            .stdout.split('\n')
            .filter(Boolean);
    const readSettings = () => JSON.parse(readFileSync(settings, 'utf8'));
    return {dir, site, settings, run, safeDirs, readSettings, cleanup: () => rmSync(dir, {recursive: true, force: true})};
};

test('without the mount, smalruby-jp.sh changes nothing', () => {
    const t = setup();
    try {
        const r = t.run();
        assert.equal(r.status, 0, r.stderr);
        assert.deepEqual(t.safeDirs(), []);
        assert.equal(existsSync(t.settings), false);
    } finally {
        t.cleanup();
    }
});

test('with the mount, git trusts it and Claude Code may read and write it', () => {
    const t = setup();
    try {
        mkdirSync(t.site);
        const r = t.run();
        assert.equal(r.status, 0, r.stderr);
        assert.deepEqual(t.safeDirs(), [t.site]);
        assert.deepEqual(t.readSettings().permissions.additionalDirectories, [t.site]);
    } finally {
        t.cleanup();
    }
});

test('smalruby-jp.sh keeps the other settings and adds nothing twice', () => {
    const t = setup();
    try {
        mkdirSync(t.site);
        mkdirSync(path.dirname(t.settings));
        writeFileSync(
            t.settings,
            JSON.stringify({model: 'opus', permissions: {allow: ['Bash(ls)'], additionalDirectories: ['/ghq']}}),
        );
        assert.equal(t.run().status, 0);
        const r = t.run();
        assert.equal(r.status, 0, r.stderr);
        assert.deepEqual(t.safeDirs(), [t.site]);
        const s = t.readSettings();
        assert.equal(s.model, 'opus');
        assert.deepEqual(s.permissions.allow, ['Bash(ls)']);
        assert.deepEqual(s.permissions.additionalDirectories, ['/ghq', t.site]);
    } finally {
        t.cleanup();
    }
});

test('the template, post-create.sh and README tell how to use /smalruby.jp', () => {
    const example = readFileSync(EXAMPLE, 'utf8');
    // 書ける bind（read_only を付けない）。devcontainer.json の mounts には書かない（readonly が捨てられる・T14）
    assert.match(example, /^\s*# - \{type: bind, source: "\$\{HOME\}\/smalruby\.github\.com", target: \/smalruby\.jp\}$/m);
    // 失敗しても post-create 全体を止めない（後ろのコミットのフックの設定まで進める）
    assert.match(readFileSync(POST_CREATE, 'utf8'), /\.devcontainer\/smalruby-jp\.sh \\\n\s*\|\| echo /);
    const readme = readFileSync(README, 'utf8');
    assert.match(readme, /\/smalruby\.jp/);
    assert.match(readme, /bot-git -C \/smalruby\.jp push/);
    // Bot が master へ直接 push してサイトを書きかえられないよう、App を入れる前にルールセットを張る
    assert.match(readme, /App を入れる前に.*`master` にルールセットを張る/);
});
