'use strict';
// その場で状態を書き換える案は、影響の範囲を調べてから人間に出す（#4034）。
// 人間に案・質問を出すフェーズのプロンプトが、その手順を持つことを確かめる。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const RULE = '.claude/rules/state-change-impact.md';

test('決まりの文が .claude/rules にある', () => {
    const s = read(RULE);
    assert.match(s, /影響の範囲/);
    assert.match(s, /読み書きする所/);
    assert.match(s, /いつ消えるか/);
    assert.match(s, /別の経路/);
    assert.match(s, /受け入れる振る舞い/);
});

test('人間に案・質問を出すプロンプトが、影響の範囲を調べる手順を持つ', () => {
    const phases = [
        'implement',
        'discuss',
        'understand',
        'triage',
        'decompose',
        'review',
        'verify',
        'address-review',
    ];
    for (const p of phases) {
        const s = read(`tools/autopilot/prompts/autopilot-${p}.md`);
        assert.ok(s.includes(RULE), `autopilot-${p}.md が ${RULE} を参照する`);
        assert.match(s, /影響の範囲/, p);
    }
});

test('review のプロンプトが、影響の表と片方の経路だけの直しを観点に持つ', () => {
    const s = read('tools/autopilot/prompts/autopilot-review.md');
    assert.match(s, /影響の表/);
    assert.match(s, /片方の経路だけ/);
});

test('スキルと契約が影響の範囲の手順・例を持つ', () => {
    for (const f of [
        '.claude/skills/autopilot/enroll.md',
        '.claude/skills/autopilot/epic-page.md',
        '.claude/skills/takeover-worker/SKILL.md',
        '.claude/skills/release-check/SKILL.md',
    ]) {
        assert.ok(read(f).includes(RULE), `${f} が ${RULE} を参照する`);
    }
    const contract = read('docs/autopilot/autonomous-contract.md');
    assert.match(contract, /影響:/);
});
