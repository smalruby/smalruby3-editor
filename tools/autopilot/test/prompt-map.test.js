'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('path');
const { summarizeTranscript, renderUsageTable, renderSizeTable } = require('../src/prompt-map');
const { WORKER_PHASES } = require('../src/worker-rules');

const line = (id, usage) => JSON.stringify({ type: 'assistant', message: { id, usage } });

test('summarizeTranscript: フェーズを読み、同じ応答の行を 2 度数えない', () => {
    const u = { input_tokens: 2, cache_creation_input_tokens: 100, cache_read_input_tokens: 10, output_tokens: 5 };
    const text = ['{"x":"/s/prompts/autopilot-address-review.md を Read"}', line('a', u), line('a', u), 'broken "usage"',
        line('b', { ...u, cache_creation_input_tokens: 1, cache_read_input_tokens: 112 })].join('\n');
    assert.deepStrictEqual(summarizeTranscript(text),
        { phase: 'address-review', first: 112, turns: 2, cacheWrite: 101, cacheRead: 122, output: 10 });
    assert.strictEqual(summarizeTranscript(line('a', u)), null, 'worker の記録ではない');
});

test('renderUsageTable: フェーズごとの中央値', () => {
    const r = (first) => ({ phase: 'review', first, turns: 1, cacheWrite: 0, cacheRead: 0, output: 0 });
    assert.match(renderUsageTable([r(1), r(9), r(5)]), /\| review \| 3 \| 5 \|/);
});

test('renderSizeTable と bin/prompt-map: 全フェーズの行を出す', () => {
    const t = renderSizeTable({ phases: ['x'], baseChars: () => 1000, promptChars: () => 0, parts: () => [] });
    assert.match(t, /\| x \| 700 \| 0 \| — \|/);
    const out = execFileSync(process.execPath, [path.join(__dirname, '..', 'bin', 'prompt-map')], { encoding: 'utf8' });
    for (const p of WORKER_PHASES) assert.ok(out.includes(`| ${p} |`), p);
});
