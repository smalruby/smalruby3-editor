'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
    DEFAULT_SETTINGS,
    userSettingsPath,
    mergeSettings,
    loadSettings,
    phaseSettings,
    shellQuote,
    expandHome,
    buildClaudeCommand,
    snapshotRunAssets,
    runAssetsParentDir,
} = require('../src/settings');

/**
 * buildClaudeCommand の出力から `--settings` の JSON 引数を取り出してパースする。
 * shellQuote が single-quote で包むので、その中身（'' エスケープを戻す）を JSON.parse する。
 * @param {string} cmd buildClaudeCommand の返り値
 * @returns {object} パース済み settings オブジェクト
 */
function parseSettingsArg(cmd) {
    const m = cmd.match(/--settings '((?:[^']|'\\'')*)'/);
    assert.ok(m, `--settings の single-quote 引数が見つからない: ${cmd}`);
    return JSON.parse(m[1].replace(/'\\''/g, "'"));
}

test('mergeSettings: phases はフェーズ単位でマージ、配列は置き換え、base は破壊しない', () => {
    const base = {
        allowedTools: ['Bash', 'Read'],
        addDirs: [],
        phases: { default: { model: null }, implement: { model: 'opus' } },
    };
    const merged = mergeSettings(base, {
        addDirs: ['~/ghq'],
        phases: { implement: { effort: 'high' }, triage: { model: 'sonnet' } },
    });
    assert.deepEqual(merged.addDirs, ['~/ghq']);
    // implement は model を保ちつつ effort が加わる
    assert.deepEqual(merged.phases.implement, { model: 'opus', effort: 'high' });
    assert.deepEqual(merged.phases.triage, { model: 'sonnet' });
    assert.deepEqual(merged.phases.default, { model: null });
    // base は破壊しない
    assert.deepEqual(base.phases.implement, { model: 'opus' });
    assert.deepEqual(base.addDirs, []);
});

test('phaseSettings: default とフェーズ個別のマージ（未知フェーズは default）', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, {
        phases: { default: { effort: 'medium' }, implement: { effort: 'high' } },
    });
    assert.equal(phaseSettings(s, 'implement').model, 'opus');
    assert.equal(phaseSettings(s, 'implement').effort, 'high');
    assert.equal(phaseSettings(s, 'triage').model, 'sonnet');
    assert.equal(phaseSettings(s, 'triage').effort, 'medium'); // default から継承
    assert.equal(phaseSettings(s, 'unknown-phase').effort, 'medium');
});

test('shellQuote: 安全な引数はそのまま、特殊文字は single-quote', () => {
    assert.equal(shellQuote('claude'), 'claude');
    assert.equal(shellQuote('/tmp/autopilot-run-x'), '/tmp/autopilot-run-x');
    assert.equal(shellQuote('a b'), "'a b'");
    assert.equal(shellQuote("it's"), "'it'\\''s'");
});

test('expandHome: ~ をホームに展開する', () => {
    assert.equal(expandHome('~/ghq', '/home/dev'), path.join('/home/dev', 'ghq'));
    assert.equal(expandHome('~', '/home/dev'), '/home/dev');
    assert.equal(expandHome('/abs/path', '/home/dev'), '/abs/path');
});

test('buildClaudeCommand: 既定（auto モード）で non-interactive なコマンドを組み立てる', () => {
    const cmd = buildClaudeCommand(DEFAULT_SETTINGS, 'implement', { homedir: '/home/dev' });
    assert.match(cmd, /^claude --permission-mode auto/);
    // auto モードでは allowlist は classifier が握るので出力しない
    assert.doesNotMatch(cmd, /--allowedTools/);
    assert.match(cmd, /--model opus/);
    // effort は既定では指定しない（古い CLI との互換のため opt-in）
    assert.doesNotMatch(cmd, /--effort/);
});

test('buildClaudeCommand: フェーズ別 model/effort・addDirs・extraDirs が効く', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, {
        addDirs: ['~/ghq'],
        phases: { triage: { model: 'haiku', effort: 'low' } },
    });
    const cmd = buildClaudeCommand(s, 'triage', { homedir: '/home/dev', extraDirs: ['/tmp/autopilot-run-1'] });
    assert.match(cmd, /--add-dir \/home\/dev\/ghq/);
    assert.match(cmd, /--add-dir \/tmp\/autopilot-run-1/);
    assert.match(cmd, /--model haiku/);
    assert.match(cmd, /--effort low/);
});

test('buildClaudeCommand: usageStatusline で status line を --settings に仕込む（#879）', () => {
    const cmd = buildClaudeCommand(DEFAULT_SETTINGS, 'implement', {
        usageStatusline: { script: '/wt/tools/autopilot/bin/usage-statusline.sh', file: '/tmp/u.json' },
    });
    // --settings に statusLine コマンド（bash <script> <file>）が入る
    assert.match(cmd, /--settings /);
    assert.match(cmd, /statusLine/);
    assert.match(cmd, /bash \/wt\/tools\/autopilot\/bin\/usage-statusline\.sh \/tmp\/u\.json/);
});

test('DEFAULT_SETTINGS.permissionAllow: worker が使うツールを含み Workflow は含まない（#893）', () => {
    const allow = DEFAULT_SETTINGS.permissionAllow;
    assert.ok(Array.isArray(allow));
    for (const tool of ['Bash', 'Edit', 'Write', 'Read', 'Glob', 'Grep', 'WebFetch']) {
        assert.ok(allow.includes(tool), `${tool} が permissionAllow に含まれるべき`);
    }
    // トークン浪費防止: Workflow / Skill は事前許可しない
    assert.ok(!allow.includes('Workflow'), 'Workflow は permissionAllow に含めない');
});

test('buildClaudeCommand: auto モードでは allowlist（--allowedTools / permissions.allow）を出力しない', () => {
    // auto は classifier が判定するので allowlist は機能しない → 出力しない。
    const cmd = buildClaudeCommand(DEFAULT_SETTINGS, 'implement', {});
    assert.doesNotMatch(cmd, /--allowedTools/);
    const json = parseSettingsArg(cmd);
    assert.equal(json.disableClaudeAiConnectors, true);
    assert.equal(json.permissions.allow, undefined);
});

test('buildClaudeCommand: auto + usageStatusline は --settings に statusLine を足す（permissions.allow は入れない）', () => {
    const cmd = buildClaudeCommand(DEFAULT_SETTINGS, 'implement', {
        usageStatusline: { script: '/wt/s.sh', file: '/tmp/u.json' },
    });
    const json = parseSettingsArg(cmd);
    assert.equal(json.statusLine.type, 'command');
    assert.match(json.statusLine.command, /bash \/wt\/s\.sh \/tmp\/u\.json/);
    // auto モードでは permissions.allow を入れない（classifier が判定）
    assert.equal(json.permissions.allow, undefined);
});

test('buildClaudeCommand: acceptEdits フォールバックでは allowlist を出力する（auto 以外の保険）', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { permissionMode: 'acceptEdits' });
    const cmd = buildClaudeCommand(s, 'implement', {});
    assert.match(cmd, /--permission-mode acceptEdits/);
    assert.match(cmd, /--allowedTools Bash Edit Read Glob Grep WebFetch/);
    const json = parseSettingsArg(cmd);
    assert.deepEqual(json.permissions.allow, DEFAULT_SETTINGS.permissionAllow);
    assert.ok(!json.permissions.allow.includes('Workflow'));
});

test('buildClaudeCommand: acceptEdits で permissionAllow が空なら --settings に permissions.allow を入れない', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { permissionMode: 'acceptEdits', permissionAllow: [] });
    const cmd = buildClaudeCommand(s, 'implement', {});
    assert.equal(parseSettingsArg(cmd).permissions.allow, undefined);
});

test('userSettingsPath: AUTOPILOT_SETTINGS > XDG_CONFIG_HOME > ~/.config', () => {
    assert.equal(userSettingsPath({ AUTOPILOT_SETTINGS: '/x/s.json' }, '/h'), '/x/s.json');
    assert.equal(userSettingsPath({ XDG_CONFIG_HOME: '/xdg' }, '/h'), path.join('/xdg', 'autopilot', 'settings.json'));
    assert.equal(userSettingsPath({}, '/h'), path.join('/h', '.config', 'autopilot', 'settings.json'));
});

test('loadSettings: 開発者 settings.json を上書き適用、壊れた JSON はスキップ', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-settings-'));
    const userFile = path.join(tmp, 'settings.json');
    fs.writeFileSync(userFile, JSON.stringify({ phases: { implement: { model: 'sonnet' } } }));
    const s = loadSettings({ repoRoot: tmp, env: { AUTOPILOT_SETTINGS: userFile }, homedir: tmp });
    assert.equal(phaseSettings(s, 'implement').model, 'sonnet');
    // 壊れた JSON は既定へフォールバック（throw しない）
    fs.writeFileSync(userFile, '{broken');
    const s2 = loadSettings({ repoRoot: tmp, env: { AUTOPILOT_SETTINGS: userFile }, homedir: tmp });
    assert.equal(phaseSettings(s2, 'implement').model, 'opus');
    fs.rmSync(tmp, { recursive: true, force: true });
});

test('snapshotRunAssets: プロンプト一式と解決済み settings をコピーする', () => {
    const repoRoot = path.resolve(__dirname, '..', '..', '..');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-snap-'));
    const snap = snapshotRunAssets({ repoRoot, settings: DEFAULT_SETTINGS, tmpdir: tmp });
    assert.ok(fs.existsSync(path.join(snap.promptDir, 'autopilot-triage.md')));
    assert.ok(fs.existsSync(path.join(snap.dir, 'settings.resolved.json')));
    // スナップショットは元ディレクトリから独立（コピーであって symlink ではない）
    assert.ok(!fs.lstatSync(snap.promptDir).isSymbolicLink());
    fs.rmSync(tmp, { recursive: true, force: true });
});

test('runAssetsParentDir: 既定は <repoRoot>/tmp（--add-dir の信頼の確認を出さない）、tmpdir 指定が優先', () => {
    assert.equal(runAssetsParentDir('/app'), path.join('/app', 'tmp'));
    assert.equal(runAssetsParentDir('/app', '/x/y'), '/x/y');
});

test('snapshotRunAssets: tmpdir を省くと <repoRoot>/tmp の下に作る', () => {
    const repoRoot = path.resolve(__dirname, '..', '..', '..');
    const fakeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-root-'));
    fs.symlinkSync(path.join(repoRoot, 'tools'), path.join(fakeRoot, 'tools'));
    const snap = snapshotRunAssets({ repoRoot: fakeRoot, settings: DEFAULT_SETTINGS });
    assert.equal(path.dirname(snap.dir), path.join(fakeRoot, 'tmp'));
    assert.match(path.basename(snap.dir), /^autopilot-run-/);
    fs.rmSync(fakeRoot, { recursive: true, force: true });
});

test('usagePause: 既定はセッション 90 / 週間 95、部分上書きは既定とマージ（#1193）', () => {
    const { DEFAULT_SETTINGS, mergeSettings, resolveUsagePauseThresholds } = require('../src/settings');
    assert.deepStrictEqual(resolveUsagePauseThresholds(DEFAULT_SETTINGS), { session: 90, weekly: 95 });
    const merged = mergeSettings(DEFAULT_SETTINGS, { usagePause: { sessionPercent: 80 } });
    assert.deepStrictEqual(merged.usagePause, { sessionPercent: 80, weeklyPercent: 95 });
    assert.deepStrictEqual(resolveUsagePauseThresholds(merged), { session: 80, weekly: 95 });
    // base を破壊しない
    assert.strictEqual(DEFAULT_SETTINGS.usagePause.sessionPercent, 90);
    // 数値でない値・未設定は既定へ
    assert.deepStrictEqual(resolveUsagePauseThresholds({ usagePause: { sessionPercent: '70' } }), { session: 90, weekly: 95 });
    assert.deepStrictEqual(resolveUsagePauseThresholds(undefined), { session: 90, weekly: 95 });
});

test('mergeSettings: watchdog は部分指定を既定とマージする', () => {
    const merged = mergeSettings(DEFAULT_SETTINGS, { watchdog: { maxMinutes: 90 } });
    assert.deepEqual(merged.watchdog, { maxMinutes: 90, softMinutes: 52 });
    assert.deepEqual(DEFAULT_SETTINGS.watchdog, { maxMinutes: 60, softMinutes: 52 });
});

test('talk の設定は部分指定でき、残りは既定のまま（#6130）', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { talk: { baseMinutes: 3 } });
    assert.deepStrictEqual(s.talk, { ...DEFAULT_SETTINGS.talk, baseMinutes: 3 });
});
