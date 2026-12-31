'use strict';
// worker に読み込ませる決まり（.claude/rules）を、フェーズごとに絞る（worker-rules.js）。
// 起動時に全部を読み込むと 1 回の要求ごとに約 7 万トークンかかるので、要らないものを外し、「いつ読むか」の案内に替える。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const wr = require('../src/worker-rules');
const { DEFAULT_SETTINGS, mergeSettings, buildClaudeCommand, snapshotRunAssets } = require('../src/settings');

const ROOT = path.join(__dirname, '..', '..', '..');
const RULES_DIR = path.join(ROOT, '.claude', 'rules');

/** `paths:` の無い（いつも読み込まれる）決まりの一覧 */
function alwaysLoadedRules() {
    return fs.readdirSync(RULES_DIR, { recursive: true })
        .filter((f) => f.endsWith('.md'))
        .map((f) => f.split(path.sep).join('/'))
        .filter((f) => !fs.readFileSync(path.join(RULES_DIR, f), 'utf8').startsWith('---'))
        .sort();
}

test('いつも読み込まれる決まりは、どれも表にある（足したら、どのフェーズに要るかを決める）', () => {
    assert.deepStrictEqual(Object.keys(wr.WORKER_RULES).sort(), alwaysLoadedRules());
});

test('表の行は、読むきっかけ（when）を持ち、フェーズの名前が正しい', () => {
    for (const [rule, r] of Object.entries(wr.WORKER_RULES)) {
        assert.ok(r.when, `${rule}: when`);
        for (const p of r.keep) assert.ok(wr.WORKER_PHASES.includes(p), `${rule}: ${p}`);
    }
});

test('フェーズの一覧は、prompts/ の手順書と同じ', () => {
    const files = fs.readdirSync(path.join(__dirname, '..', 'prompts')).filter((f) => /^autopilot-.*\.md$/.test(f))
        .map((f) => f.slice('autopilot-'.length, -'.md'.length));
    assert.deepStrictEqual([...wr.WORKER_PHASES].sort(), files.sort());
});

test('外した決まりは、必ず案内に出る。読み込む決まりは案内に出ない', () => {
    for (const phase of wr.WORKER_PHASES) {
        const guide = wr.renderRuleGuide(phase);
        const excluded = wr.excludedRules(phase);
        assert.ok(excluded.length > 0, phase);
        for (const rule of Object.keys(wr.WORKER_RULES)) {
            assert.strictEqual(guide.includes(`.claude/rules/${rule}`), excluded.includes(rule), `${phase}: ${rule}`);
        }
    }
});

test('破ると取り返しがつかない決まりの要点は、外しても案内に残る', () => {
    for (const phase of wr.WORKER_PHASES) {
        const guide = wr.renderRuleGuide(phase);
        for (const s of ['bin/bot-gh', 'bin/bot-git', '`.env`', '--no-verify', 'cdk deploy', '本番のデータ']) assert.ok(guide.includes(s), `${phase}: ${s}`);
    }
});

test('コードを書く・見るフェーズは、コードと画面の決まりを読み込む', () => {
    for (const phase of ['implement', 'review', 'address-review']) {
        const ex = wr.excludedRules(phase);
        for (const rule of ['code-style.md', 'documentation.md', 'product-principles.md', 'user-content-settings.md',
            'state-change-impact.md', 'working-practices.md', 'education-content.md', 'ui-mockup-first.md', 'supply-chain-security.md']) {
            assert.ok(!ex.includes(rule), `${phase}: ${rule}`);
        }
    }
});

test('知らないフェーズでは、何も外さない（絞りそこねても精度を落とさない）', () => {
    assert.deepStrictEqual(wr.excludedRules('unknown'), []);
    assert.strictEqual(wr.renderRuleGuide('unknown'), '');
});

test('buildClaudeCommand: 案内のファイルがあるときだけ、決まりを外して案内を足す', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-rules-'));
    try {
        const plain = buildClaudeCommand(DEFAULT_SETTINGS, 'review');
        assert.doesNotMatch(plain, /claudeMdExcludes|append-system-prompt-file/);
        assert.doesNotMatch(buildClaudeCommand(DEFAULT_SETTINGS, 'review', { snapshotDir: dir }), /claudeMdExcludes/, '写しに案内が無い');
        wr.writeRuleGuides(dir);
        const cmd = buildClaudeCommand(DEFAULT_SETTINGS, 'review', { snapshotDir: dir });
        assert.match(cmd, /\*\*\/\.claude\/rules\/devcontainer-workflow\.md/);
        assert.doesNotMatch(cmd, /rules\/code-style\.md/);
        assert.ok(cmd.includes(`--append-system-prompt-file ${path.join(dir, 'worker-rules', 'review.md')}`));
        const all = mergeSettings(DEFAULT_SETTINGS, { workerContext: { rules: 'all' } });
        assert.doesNotMatch(buildClaudeCommand(all, 'review', { snapshotDir: dir }), /claudeMdExcludes|append-system-prompt-file/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('buildClaudeCommand: スキルと claude.ai のコネクターは既定で切り、設定で戻せる', () => {
    const cmd = buildClaudeCommand(DEFAULT_SETTINGS, 'implement');
    assert.match(cmd, /--disable-slash-commands/);
    assert.match(cmd, /"disableClaudeAiConnectors":true/);
    const s = mergeSettings(DEFAULT_SETTINGS, { workerContext: { skills: true, connectors: true } });
    assert.strictEqual(s.workerContext.rules, 'phase', '部分指定は既定とマージする');
    const back = buildClaudeCommand(s, 'implement');
    assert.doesNotMatch(back, /disable-slash-commands|disableClaudeAiConnectors/);
});

test('snapshotRunAssets: 案内と、手順書の parts/ が写しに入る', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-snap-'));
    try {
        const { dir, promptDir } = snapshotRunAssets({ repoRoot: ROOT, tmpdir: tmp });
        assert.ok(fs.existsSync(path.join(dir, 'worker-rules', 'implement.md')));
        assert.ok(fs.existsSync(path.join(promptDir, 'parts', 'ask-human.md')));
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});
