'use strict';
// PR ブランチで作業するフェーズのプロンプトが、対象の PR を正しく引くこと（#3491）。
// 本文の `Closes #N in:body` の検索は、🧱 infra の PR（本文は `Refs #N`）を見つけられず、
// `Closes #<別の番号>` と `#N` を両方含む別の PR を返す。daemon が渡す `AUTOPILOT_PR` を先に使い、
// 無ければ worktree の head ブランチ（`topic/autopilot-<N>`）で引く。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const PROMPTS_DIR = path.join(__dirname, '..', 'prompts');
const PR_PHASE_PROMPTS = ['autopilot-review.md', 'autopilot-address-review.md', 'autopilot-verify.md'];

for (const file of PR_PHASE_PROMPTS) {
    test(`${file}: PR を本文の検索で引かない（#3491）`, () => {
        const body = fs.readFileSync(path.join(PROMPTS_DIR, file), 'utf8');
        assert.doesNotMatch(body, /--search\s+"Closes #\$AUTOPILOT_ISSUE in:body"/);
    });

    test(`${file}: AUTOPILOT_PR を先に使い、無ければ head ブランチで引く（#3491）`, () => {
        const body = fs.readFileSync(path.join(PROMPTS_DIR, file), 'utf8');
        assert.match(body, /PR="\$\{AUTOPILOT_PR:-\}"/);
        assert.match(body, /HEAD_BRANCH=\$\(git branch --show-current\)/);
        assert.match(body, /pr list[^\n]*--head "\$HEAD_BRANCH"/);
    });

    test(`${file}: head ブランチが空なら引かず、PR が無ければ止まる（#3491）`, () => {
        const body = fs.readFileSync(path.join(PROMPTS_DIR, file), 'utf8');
        // `--head ""` だと gh は絞らずに無関係の PR を返すので、空のブランチでは pr list を呼ばない
        assert.match(body, /\[ -n "\$PR" \] \|\| \[ -z "\$HEAD_BRANCH" \] \|\| PR=\$\(/);
        assert.match(body, /`PR` が空のままなら、ほかの PR を推測せずに `signal:"error"`/);
    });
}

test('どのプロンプトも PR を `Closes #$AUTOPILOT_ISSUE in:body` で引かない（#3491）', () => {
    for (const file of fs.readdirSync(PROMPTS_DIR, { recursive: true }).filter((f) => f.endsWith('.md'))) {
        const body = fs.readFileSync(path.join(PROMPTS_DIR, file), 'utf8');
        assert.doesNotMatch(body, /Closes #\$AUTOPILOT_ISSUE in:body/, file);
    }
});

test('daemon は PR ブランチのフェーズの worker に AUTOPILOT_PR を渡す（#3491）', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'daemon.js'), 'utf8');
    // 通常のフェーズの env（AUTOPILOT_STATUS を持つもの）に AUTOPILOT_PR がある
    // 正規表現の入れ子の繰り返しは指数的なバックトラックになる（CodeQL）ので、文字列の検索で切り出す
    const blocks = [];
    for (let at = src.indexOf('const env = {'); at !== -1; at = src.indexOf('const env = {', at + 1)) {
        const end = src.indexOf('};', at);
        if (end !== -1) blocks.push(src.slice(at, end));
    }
    const env = blocks.find((block) => block.includes('AUTOPILOT_STATUS:'));
    assert.ok(env, '通常のフェーズの env が見つからない');
    assert.ok(env.includes("AUTOPILOT_PR: pr ? String(pr) : ''"), env);
});
