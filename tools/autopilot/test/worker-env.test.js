'use strict';
/**
 * worker の環境から人間の個人のトークンを外す（#2908・脅威 T6）。
 * 実 tmux / 実 herdr / 実 claude には触らない（fake の端末を注入する）。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const {
    PERSONAL_TOKEN_ENV_KEYS, workerLaunchEnv, workerLaunchCommand,
    autopilotBotEnv, getAutopilotBot, setAutopilotBot,
} = require('../src/phases');
const { runPhase } = require('../src/runner');
const { resolveTerminalSettings } = require('../src/blocked');

const TOOLS = path.join(__dirname, '..');
// 画面の確かめのブラウザを使い回す仕込み（#5575）
const HOOK = [process.env.NODE_OPTIONS, `--require ${TOOLS}/src/shared-browser-hook.js`].filter(Boolean).join(' ');

test('PERSONAL_TOKEN_ENV_KEYS: 個人のトークンの 3 つの名前を持つ', () => {
    assert.deepStrictEqual([...PERSONAL_TOKEN_ENV_KEYS].sort(), ['AUTOPILOT_READ_TOKEN', 'GH_TOKEN', 'GITHUB_TOKEN']);
});

test('workerLaunchEnv: 個人のトークンを落とし、ほかは残す', () => {
    const env = { AUTOPILOT_ISSUE: '5', GH_TOKEN: 'x', GITHUB_TOKEN: 'y', AUTOPILOT_READ_TOKEN: 'z' };
    assert.deepStrictEqual(workerLaunchEnv(env), { AUTOPILOT_ISSUE: '5' });
    assert.strictEqual(env.GH_TOKEN, 'x', '渡したオブジェクトは変えない');
    assert.deepStrictEqual(workerLaunchEnv(undefined), {});
});

test('workerLaunchCommand: 端末が受け継いだ個人のトークンも env -u で外す', () => {
    const cmd = workerLaunchCommand("claude --model opus --settings '{\"a\":1}'");
    assert.strictEqual(cmd,
        "env -u GH_TOKEN -u GITHUB_TOKEN -u AUTOPILOT_READ_TOKEN claude --model opus --settings '{\"a\":1}'");
});

test('workerLaunchCommand: 包んだコマンドの中では個人のトークンが見えない（sh で確かめる）', () => {
    const cmd = workerLaunchCommand('sh -c \'echo "[${GH_TOKEN-}][${GITHUB_TOKEN-}][${AUTOPILOT_READ_TOKEN-}][$KEEP]"\'');
    const out = execFileSync('sh', ['-c', cmd], {
        encoding: 'utf8',
        env: { ...process.env, GH_TOKEN: 'p1', GITHUB_TOKEN: 'p2', AUTOPILOT_READ_TOKEN: 'p3', KEEP: 'k' },
    });
    assert.strictEqual(out.trim(), '[][][][k]');
});

test('workerLaunchCommand: 空のコマンドはそのまま（起動側の既定に任せる）', () => {
    assert.strictEqual(workerLaunchCommand(''), '');
});

const GATE = { AUTOPILOT_GATE_REPO: 'smalruby/smalruby3-editor', PATH: `${path.join(TOOLS, 'bin', 'gate')}${path.delimiter}${process.env.PATH}` };

test('runPhase: 端末へ渡す環境とコマンドに個人のトークンが無い', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap2908-'));
    const resultFile = path.join(dir, 'r.json');
    const launches = [];
    const term = {
        kind: 'fake',
        launch(name, cwd, env, command) { launches.push({ env, command }); fs.writeFileSync(resultFile, '{}'); },
        killSession() {},
        snapshot() { return { alive: true, screen: 'working', status: 'working' }; },
        sendLine() {}, sendKeys() {},
    };
    let clock = 0;
    await runPhase({
        session: 's', cwd: dir, env: { AUTOPILOT_ISSUE: '1', GH_TOKEN: 'personal', AUTOPILOT_READ_TOKEN: 'read' },
        command: 'claude', skill: 'autopilot-implement', issue: 1, resultFile, terminal: term,
        terminalSettings: { ...resolveTerminalSettings({}), judge: false },
        now: () => { clock += 1000; return clock; }, watchdog: { pollMs: 1, minBootMs: 0 },
    });
    assert.ok(launches.length >= 1);
    for (const l of launches) {
        assert.deepStrictEqual(l.env, { ...autopilotBotEnv(), AUTOPILOT_TOOLS: TOOLS, ...GATE, AUTOPILOT_OUTSIDE_FILE: path.join(dir, 'tmp', 'autopilot-outside-r.jsonl'), NODE_OPTIONS: HOOK, AUTOPILOT_ISSUE: '1' });
        assert.match(l.command, /^env -u GH_TOKEN -u GITHUB_TOKEN -u AUTOPILOT_READ_TOKEN claude$/);
    }
});

test('runner の launch（外に出している口）も個人のトークンを外す', () => {
    const { configureRunner, launch } = require('../src/runner');
    const launches = [];
    configureRunner({}, () => {}, {
        createTerminal: () => ({ kind: 'fake', launch(name, cwd, env, command) { launches.push({ env, command }); } }),
    });
    launch('s', '/w', { AUTOPILOT_ISSUE: '2', GITHUB_TOKEN: 'personal' }, 'claude');
    assert.deepStrictEqual(launches, [{
        env: { ...autopilotBotEnv(), AUTOPILOT_TOOLS: TOOLS, ...GATE, NODE_OPTIONS: HOOK, AUTOPILOT_ISSUE: '2' }, command: 'env -u GH_TOKEN -u GITHUB_TOKEN -u AUTOPILOT_READ_TOKEN claude',
    }]);
});

test('runner の launch: daemon が決めた Bot を worker の env に入れる（#2911）', () => {
    const { configureRunner, launch } = require('../src/runner');
    const prev = getAutopilotBot();
    const launches = [];
    try {
        setAutopilotBot({ login: 'other-app[bot]', id: 4242 });
        configureRunner({}, () => {}, {
            createTerminal: () => ({ kind: 'fake', launch(name, cwd, env) { launches.push(env); } }),
        });
        launch('s', '/w', { AUTOPILOT_ISSUE: '3' }, 'claude');
    } finally {
        setAutopilotBot(prev);
    }
    assert.deepStrictEqual(launches, [{
        AUTOPILOT_BOT_LOGIN: 'other-app[bot]', AUTOPILOT_BOT_ID: '4242', AUTOPILOT_TOOLS: TOOLS, ...GATE, NODE_OPTIONS: HOOK, AUTOPILOT_ISSUE: '3',
    }]);
});

test('bin/author-permissions: env の Bot の目印つきコメントだけを Bot として残す（#2911）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap2911-'));
    const file = path.join(dir, 'c.json');
    fs.writeFileSync(file, JSON.stringify([
        { id: 1, body: 'a', user: { login: 'other-app[bot]', type: 'Bot', id: 4242 } },
        { id: 2, body: 'b', user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 } },
    ]));
    const bin = path.join(__dirname, '..', 'bin', 'author-permissions');
    const out = execFileSync(process.execPath, [bin, '--filter', 'o/r', file], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, AUTOPILOT_BOT_LOGIN: 'other-app', AUTOPILOT_BOT_ID: '4242' },
    });
    assert.deepStrictEqual(JSON.parse(out).map((c) => c.id), [1]);
});

test('プロンプト: 素の gh を使わない（bin/bot-gh だけ・#2908）', () => {
    const dir = path.join(__dirname, '..', 'prompts');
    const bad = [];
    for (const f of fs.readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.md'))) {
        fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
            // `bin/bot-gh`・`gh auth` 以外の `gh <サブコマンド>` と、GH_TOKEN を渡す形を探す
            if (/(?<![-\w/])gh (?!auth\b)[a-z]/.test(line) || /GH_TOKEN=/.test(line)) bad.push(`${f}:${i + 1}: ${line.trim()}`);
        });
    }
    assert.deepStrictEqual(bad, []);
});
