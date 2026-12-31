'use strict';
/** worker は乗っ取られる前提なので、人間のメモリに触れさせない（docs/autopilot/compromise.md） */
const test = require('node:test');
const assert = require('node:assert');
const { DEFAULT_SETTINGS, mergeSettings, buildClaudeCommand } = require('../src/settings');
const { WORKER_PHASES, renderRuleGuide } = require('../src/worker-rules');

const settingsOf = (cmd) => JSON.parse(cmd.match(/--settings '((?:[^']|'\\'')*)'/)[1].replace(/'\\''/g, "'"));
const DENY = ['Read(//root/.claude/projects/*/memory/**)', 'Edit(//root/.claude/projects/*/memory/**)'];

test('どのフェーズの worker も、メモリの目次を読み込まず、メモリの読み書きを拒否する', () => {
    for (const phase of WORKER_PHASES) {
        const s = settingsOf(buildClaudeCommand(DEFAULT_SETTINGS, phase, { homedir: '/root' }));
        assert.strictEqual(s.autoMemoryEnabled, false, phase);
        assert.deepStrictEqual(s.permissions.deny, DENY, phase);
    }
});

test('設定では緩められない。許可の一覧を使うモードでも拒否は残る', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { permissionMode: 'acceptEdits', workerContext: { rules: 'all', skills: true, connectors: true } });
    const out = settingsOf(buildClaudeCommand(s, 'implement', { homedir: '/root' }));
    assert.strictEqual(out.autoMemoryEnabled, false);
    assert.ok(out.permissions.allow.length);
    assert.deepStrictEqual(out.permissions.deny, DENY);
});

test('案内に、別の道具でもメモリに触れないことを書く', () => {
    for (const phase of WORKER_PHASES) assert.match(renderRuleGuide(phase), /メモリ.*触れない/, phase);
});
