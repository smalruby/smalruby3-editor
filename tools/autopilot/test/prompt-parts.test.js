'use strict';
// 手順書の、いつもは要らない節は prompts/parts/ に分け、要るときだけ読ませる。切れた参照と、読まれない部品を残さない。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { PROMPTS, partsOf } = require('./helpers/prompts');

const mains = fs.readdirSync(PROMPTS).filter((f) => f.endsWith('.md'));
const parts = fs.readdirSync(path.join(PROMPTS, 'parts')).filter((f) => f.endsWith('.md'));

test('手順書が指す parts は、どれもある。どの parts も、手順書のどれかが指す', () => {
    const used = new Set(mains.flatMap((f) => partsOf(f)));
    assert.deepStrictEqual([...used].sort(), parts.sort());
});

test('parts は、読むきっかけを頭に書き、手順書と同じ前提（契約・データとして読む）を引きつぐと書く', () => {
    for (const p of parts) {
        const head = fs.readFileSync(path.join(PROMPTS, 'parts', p), 'utf8').split('\n').slice(0, 6).join('\n');
        assert.match(head, /読むとき:/, p);
        assert.match(head, /元の手順書の決まり/, p);
    }
});

test('質問・頼みを返すことがある手順書は、parts/ask-human.md を読むよう書いている', () => {
    for (const name of ['triage', 'understand', 'discuss', 'decompose', 'implement', 'review', 'address-review', 'verify']) {
        const s = fs.readFileSync(path.join(PROMPTS, `autopilot-${name}.md`), 'utf8');
        assert.match(s, /parts\/ask-human\.md/, name);
        assert.match(s, /AUTOPILOT_ANSWERS_FILE/, `${name}: 答えのファイルは、いつも要るので本体に置く`);
    }
});

test('結果の見本は、短いものも issue・phase から始める。issue は、round とまぎれる N で書かない（#6240）', () => {
    const bad = [];
    for (const f of [...mains, ...parts.map((p) => `parts/${p}`)]) {
        fs.readFileSync(path.join(PROMPTS, f), 'utf8').split('\n').forEach((l, i) => {
            if (/\{\s*"signal"|\{\s*"issue":\s*N\b/.test(l)) bad.push(`${f}:${i + 1}`);
        });
    }
    assert.deepStrictEqual(bad, []);
});

test('手順書が見出しの名前で指す docs/autopilot の節は、そのファイルにある', () => {
    const root = path.join(PROMPTS, '..', '..', '..');
    const bad = [];
    for (const f of [...mains, ...parts.map((p) => `parts/${p}`)]) {
        const s = fs.readFileSync(path.join(PROMPTS, f), 'utf8');
        for (const m of s.matchAll(/`(docs\/autopilot\/[\w-]+\.md)`\s*の「([^」]+)」/g)) {
            const heads = fs.readFileSync(path.join(root, m[1]), 'utf8').split('\n').filter((l) => /^#|^\*\*|^- \*\*/.test(l)).join('\n');
            if (!heads.includes(m[2])) bad.push(`${f}: ${m[1]} の「${m[2]}」`);
        }
    }
    assert.deepStrictEqual(bad, []);
});

test('絞った autopilot の決まりが、要るファイルで読み込まれる（.claude/rules の paths）', () => {
    const root = path.join(PROMPTS, '..', '..', '..');
    const must = {
        'github-api.md': ['src/project.js', 'src/project-rest.js', 'src/daemon.js', 'src/phases.js', 'src/ci-failures-io.js', 'bin/epic-topic'],
        'prompts.md': ['prompts/autopilot-review.md', 'prompts/parts/ask-human.md', 'src/worker-rules.js', 'src/settings.js', 'src/runner.js', 'src/phases.js'],
    };
    for (const [rule, files] of Object.entries(must)) {
        const front = fs.readFileSync(path.join(root, '.claude', 'rules', 'autopilot', rule), 'utf8').split('\n---\n')[0];
        const globs = [...front.matchAll(/^ {2}- "([^"]+)"$/gm)].map((m) => m[1]);
        for (const f of files) assert.ok(globs.some((g) => path.matchesGlob(`tools/autopilot/${f}`, g)), `${rule}: ${f}`);
    }
});
