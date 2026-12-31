'use strict';
// worker の手順書は起動時の写し（daemon と同じ版）を読むのに、道具を worktree から呼ぶと、develop を取りこんでいない
// topic ブランチでは古い版が動く。道具も daemon と同じ checkout のものを使わせる（AUTOPILOT_TOOLS）。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const TOOLS = path.join(__dirname, '..');
const PROMPTS = path.join(TOOLS, 'prompts');

test('worker の env に、daemon と同じ版の道具の場所（絶対パス）が入る', () => {
    const { configureRunner, launch } = require('../src/runner');
    const envs = [];
    configureRunner({}, () => {}, {
        createTerminal: () => ({ kind: 'fake', launch(name, cwd, env) { envs.push(env); } }),
    });
    launch('s', '/w', { AUTOPILOT_ISSUE: '1' }, 'claude');
    assert.strictEqual(envs[0].AUTOPILOT_TOOLS, TOOLS);
    assert.ok(path.isAbsolute(envs[0].AUTOPILOT_TOOLS));
});

test('手順書は、道具を worktree の相対パスで呼ばない', () => {
    // 変更中の画面そのものを見る例（verify の MONITOR_HTML）だけは、worktree のものを使う
    const allowed = /require\('\.\/tools\/autopilot\/src\/monitor'\)/;
    const bad = [];
    for (const f of fs.readdirSync(PROMPTS, { recursive: true }).filter((n) => n.endsWith('.md'))) {
        fs.readFileSync(path.join(PROMPTS, f), 'utf8').split('\n').forEach((line, i) => {
            if (allowed.test(line)) return;
            if (/require\(["']\.\/tools\/autopilot\//.test(line) || /(^|[^/\w-])tools\/autopilot\/bin\//.test(line)) {
                bad.push(`${f}:${i + 1}`);
            }
        });
    }
    assert.deepStrictEqual(bad, []);
});

test('手順書が呼ぶ道具は、どれもある', () => {
    const missing = new Set();
    let count = 0;
    for (const f of fs.readdirSync(PROMPTS, { recursive: true }).filter((n) => n.endsWith('.md'))) {
        const s = fs.readFileSync(path.join(PROMPTS, f), 'utf8');
        const refs = [
            ...[...s.matchAll(/"\$\{AUTOPILOT_TOOLS:-tools\/autopilot\}"\/(bin\/[\w.-]+)/g)].map((m) => m[1]),
            ...[...s.matchAll(/require\(\(process\.env\.AUTOPILOT_TOOLS \|\| "\.\/tools\/autopilot"\) \+ "\/(src\/[\w.-]+)"\)/g)].map((m) => m[1]),
        ];
        for (const r of refs) {
            count += 1;
            if (![r, `${r}.js`].some((p) => fs.existsSync(path.join(TOOLS, p)))) missing.add(`${f}: ${r}`);
        }
    }
    assert.ok(count > 0, '呼び方の形が変わっていないこと');
    assert.deepStrictEqual([...missing], []);
});
