import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkRules, parseFrontmatter } from './check-rule-paths.mjs';

const rule = (paths) => `---\npaths:\n${paths.map((p) => `  - "${p}"`).join('\n')}\n---\n\n# Rule\n`;

const repoOf = (texts, files) => ({
    files: [...Object.keys(texts), ...files],
    submodules: [],
    read: (p) => texts[p] ?? '',
});

test('parseFrontmatter reads quoted globs and an optional description', () => {
    const r = parseFrontmatter('---\npaths:\n  - "infra/**"\ndescription: "x"\n---\n\nbody');
    assert.deepEqual(r, { paths: ['infra/**'], errors: [] });
});

test('parseFrontmatter reports a shape Claude Code would not read as paths', () => {
    assert.notDeepEqual(parseFrontmatter('---\npaths: infra/**\n---\n').errors, []);
    assert.notDeepEqual(parseFrontmatter('---\npaths:\n  - infra/**\n---\n').errors, []);
    assert.deepEqual(parseFrontmatter('# no frontmatter\n'), { paths: null, errors: [] });
});

test('fails when a rule stops loading for files in sub-folders (infra/* instead of infra/**)', () => {
    const texts = { '.claude/rules/infra/development.md': rule(['infra/', 'infra/*', 'infra/Dockerfile']) };
    const repo = repoOf(texts, ['infra/Dockerfile', 'infra/smalruby-api/lib/stack.ts']);
    const problems = checkRules(repo, { '.claude/rules/infra/development.md': ['infra/smalruby-api/lib/stack.ts'] });
    assert.ok(problems.some((p) => p.includes('does not load for infra/smalruby-api/lib/stack.ts')), problems.join('\n'));
});

test('fails when a rule misses a file type (**/*.js for .ts sources)', () => {
    const texts = { '.claude/rules/task-herder/development.md': rule(['packages/task-herder/**/*.js']) };
    const repo = repoOf(texts, ['packages/task-herder/src/a.ts', 'packages/task-herder/test/a.js']);
    const problems = checkRules(repo, { '.claude/rules/task-herder/development.md': ['packages/task-herder/src/a.ts'] });
    assert.ok(problems.some((p) => p.includes('does not load for packages/task-herder/src/a.ts')));
});

test('fails for a pattern that matches nothing, a scoped rule without samples and a moved sample', () => {
    const texts = {
        '.claude/rules/a.md': rule(['tools/old-name/**']),
        '.claude/rules/b.md': rule(['tools/b/**']),
    };
    const repo = repoOf(texts, ['tools/b/x.js']);
    const problems = checkRules(repo, { '.claude/rules/a.md': ['tools/old-name/x.js'] });
    assert.ok(problems.some((p) => p.includes('"tools/old-name/**" matches nothing')));
    assert.ok(problems.some((p) => p.includes('sample tools/old-name/x.js does not exist')));
    assert.ok(problems.some((p) => p.startsWith('.claude/rules/b.md: add the files')));
});

test('accepts folder patterns and paths inside submodules', () => {
    const texts = { '.claude/rules/a.md': rule(['src/mobile-*', 'src/mobile-*/**', 'ruby/sdl/**']) };
    const repo = { ...repoOf(texts, ['src/mobile-tabs/index.js']), submodules: ['ruby/sdl'] };
    const problems = checkRules(repo, { '.claude/rules/a.md': ['src/mobile-tabs/index.js', 'ruby/sdl/ext/main.c'] });
    assert.deepEqual(problems, []);
});

test('fails when the rules loaded in every session pass the limit', () => {
    const texts = { 'CLAUDE.md': 'x'.repeat(100_000), '.claude/rules/big.md': 'y'.repeat(30_000) };
    const problems = checkRules(repoOf(texts, []), {});
    assert.ok(problems.some((p) => p.includes('rules without paths') && p.includes('big.md')));
});
