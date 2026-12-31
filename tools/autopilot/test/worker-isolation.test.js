'use strict';
/** worker は乗っ取られる前提なので、人間のメモリ・ほかのセッションに触れさせない（docs/autopilot/compromise.md） */
const test = require('node:test');
const assert = require('node:assert');
const { DEFAULT_SETTINGS, mergeSettings, buildClaudeCommand } = require('../src/settings');
const { WORKER_PHASES, renderRuleGuide } = require('../src/worker-rules');
const { isolationSettings } = require('../src/worker-isolation');

const settingsOf = (cmd) => JSON.parse(cmd.match(/--settings '((?:[^']|'\\'')*)'/)[1].replace(/'\\''/g, "'"));
const opts = { homedir: '/root', repoRoot: '/app' };

test('どのフェーズの worker も、メモリとリモートを切って起動する', () => {
    for (const phase of WORKER_PHASES) {
        const s = settingsOf(buildClaudeCommand(DEFAULT_SETTINGS, phase, opts));
        assert.strictEqual(s.autoMemoryEnabled, false, phase);
        assert.strictEqual(s.remoteControlAtStartup, false, phase);
        assert.strictEqual(s.disableRemoteControl, true, phase);
    }
});

test('メモリ・人間のセッションの記録・セッションの口を読み書きさせず、セッションと話す道具を渡さない', () => {
    const { deny } = settingsOf(buildClaudeCommand(DEFAULT_SETTINGS, 'implement', opts)).permissions;
    for (const dir of ['projects/-app', 'projects/*/memory', 'sessions']) {
        for (const tool of ['Read', 'Edit']) assert.ok(deny.includes(`${tool}(//root/.claude/${dir}/**)`), `${tool} ${dir}`);
    }
    for (const tool of ['ListAgents', 'SendMessage', 'RemoteTrigger', 'FetchInboxMessage']) assert.ok(deny.includes(tool), tool);
    // worker 自身の道具の結果（projects/-app--autopilot-worktrees-…）は、いままでどおり読める
    assert.ok(!deny.some((d) => d.includes('/projects/**') || d.includes('-app*')));
});

test('worktree から組み立てても、main checkout の記録を守る', () => {
    const { deny } = isolationSettings({ homedir: '/root', repoRoot: '/app/.autopilot-worktrees/issue-1' }).permissions;
    assert.ok(deny.includes('Read(//root/.claude/projects/-app/**)'));
});

test('設定では緩められない。許可の一覧を使うモードでも拒否は残る', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, {
        permissionMode: 'acceptEdits', workerContext: { rules: 'all', skills: true, connectors: true, memory: true },
    });
    const out = settingsOf(buildClaudeCommand(s, 'implement', opts));
    assert.strictEqual(out.autoMemoryEnabled, false);
    assert.ok(out.permissions.allow.length && out.permissions.deny.length);
});

test('案内に、別の道具でも触れないことを書く', () => {
    for (const phase of WORKER_PHASES) assert.match(renderRuleGuide(phase), /メモリ.*触れない/, phase);
});
