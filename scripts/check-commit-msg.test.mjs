// node --test scripts/check-commit-msg.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import test from 'node:test';

import { checkCommitMessage, isIgnoredMessage, parseMessage } from './check-commit-msg.mjs';

const errorRules = (msg) => checkCommitMessage(msg).errors.map((e) => e.rule);
const warningRules = (msg) => checkCommitMessage(msg).warnings.map((e) => e.rule);

test('good messages pass', () => {
    for (const msg of [
        'feat: add ruby export',
        'fix(dncl): ステージの変数を日本語のパレットに出さない',
        'refactor(git-hooks)!: drop husky\n\nbody line\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n',
        'docs: update `README` for v2',
        'chore: `Eslint` configuration',
        'test: 2 more cases',
        'build: x',
    ]) {
        assert.deepEqual(errorRules(msg), [], msg);
    }
});

test('type-enum: unknown types fail', () => {
    assert.deepEqual(errorRules('feature: add x'), ['type-enum']);
    assert.deepEqual(errorRules('wip: x'), ['type-enum']);
});

test('type-case: upper case types fail', () => {
    assert.ok(errorRules('Feat: add x').includes('type-case'));
    assert.ok(errorRules('FIX: add x').includes('type-case'));
    assert.deepEqual(errorRules('Feat: add x'), ['type-case', 'type-enum']);
});

test('type-empty and subject-empty: a header without the conventional form fails', () => {
    assert.deepEqual(errorRules('add something'), ['subject-empty', 'type-empty']);
    assert.deepEqual(errorRules('feat:add x'), ['subject-empty', 'type-empty']);
    assert.deepEqual(errorRules(''), ['subject-empty', 'type-empty']);
    assert.deepEqual(errorRules('fix: '), ['header-trim', 'subject-empty']);
    assert.deepEqual(errorRules(': x'), ['type-empty']);
});

test('subject-case: sentence, start, pascal and upper case fail', () => {
    assert.deepEqual(errorRules('feat: Add ruby export'), ['subject-case']);
    assert.deepEqual(errorRules('feat: Add Ruby Export'), ['subject-case']);
    assert.deepEqual(errorRules('feat: AddRubyExport'), ['subject-case']);
    assert.deepEqual(errorRules('feat: ADD RUBY EXPORT'), ['subject-case']);
    assert.deepEqual(errorRules('feat: API docs'), ['subject-case']);
});

test('subject-case: subjects not starting with a cased letter pass', () => {
    assert.deepEqual(errorRules('feat: 日本語の件名'), []);
    assert.deepEqual(errorRules('feat: `Foo` を直す'), []);
    assert.deepEqual(errorRules('feat: 3 bugs'), []);
});

test('subject-full-stop: a trailing period fails', () => {
    assert.deepEqual(errorRules('fix: add x.'), ['subject-full-stop']);
    assert.deepEqual(errorRules('fix: add x。'), []);
});

test('header-max-length: 101 characters fail, 100 pass', () => {
    const h100 = `fix: ${'a'.repeat(95)}`;
    assert.equal(h100.length, 100);
    assert.deepEqual(errorRules(h100), []);
    assert.deepEqual(errorRules(`${h100}b`), ['header-max-length']);
});

test('body-max-line-length and footer-max-line-length: lines over 100 fail', () => {
    assert.deepEqual(errorRules(`fix: x\n\n${'a'.repeat(100)}`), []);
    assert.deepEqual(errorRules(`fix: x\n\n${'a'.repeat(101)}`), ['body-max-line-length']);
    // a trailer without an issue reference stays in the body, as in commitlint
    assert.deepEqual(errorRules(`fix: x\n\nbody\n\nCo-Authored-By: ${'a'.repeat(100)}`), [
        'body-max-line-length',
    ]);
});

test('footer starts at an issue reference or a BREAKING CHANGE note', () => {
    const long = 'a'.repeat(101);
    assert.deepEqual(errorRules(`fix: x\n\nbody\n\nCloses #1 ${long}`), ['footer-max-line-length']);
    assert.deepEqual(errorRules(`fix: x\n\nsee #3\n${long}`), ['footer-max-line-length']);
    assert.deepEqual(errorRules(`fix: x\n\ncloses smalruby/x#3\n${long}`), [
        'footer-max-line-length',
    ]);
    assert.deepEqual(errorRules(`fix: x\n\nBREAKING CHANGE: y\n${long}`), [
        'footer-max-line-length',
    ]);
    assert.deepEqual(errorRules(`fix: x\n\nBREAKING-CHANGE y\n${long}`), [
        'footer-max-line-length',
    ]);
    const p = parseMessage('fix: x\n\nbody\n\nRefs #12\nmore');
    assert.deepEqual(p.body, ['', 'body', '']);
    assert.deepEqual(p.footer, ['Refs #12', 'more']);
});

test('footer-leading-blank is only a warning', () => {
    assert.deepEqual(errorRules('fix: x\n\nbody\nCloses #2'), []);
    assert.deepEqual(warningRules('fix: x\n\nbody\nCloses #2'), ['footer-leading-blank']);
    assert.deepEqual(warningRules('fix: x\n\nbody\n\nCloses #2'), []);
    // a footer right after the header (as commitlint does)
    assert.deepEqual(warningRules('fix: x\nCloses #2'), ['footer-leading-blank']);
    assert.deepEqual(warningRules('fix: x\nBREAKING CHANGE: y'), ['footer-leading-blank']);
});

test('header-trim: a header surrounded by whitespace fails (config-conventional 19, as in CI)', () => {
    assert.deepEqual(errorRules('fix: x '), ['header-trim']);
    assert.ok(errorRules(' fix: x').includes('header-trim'));
    assert.deepEqual(errorRules('fix: x\n\nbody '), []);
});

test('comment lines and the scissors section are not checked', () => {
    const msg = [
        'fix: x',
        '',
        `# ${'a'.repeat(200)}`,
        '# ------------------------ >8 ------------------------',
        `+${'b'.repeat(200)}`,
    ].join('\n');
    assert.deepEqual(errorRules(msg), []);
    assert.deepEqual(errorRules(`# comment\nfix: x\n`), []);
});

test('body-leading-blank is only a warning', () => {
    const r = checkCommitMessage('fix: x\nbody');
    assert.deepEqual(r.errors, []);
    assert.deepEqual(warningRules('fix: x\nbody'), ['body-leading-blank']);
    assert.deepEqual(warningRules('fix: x\n\nbody'), []);
});

test('ignores from commitlint.config.js', () => {
    assert.ok(isIgnoredMessage('chore(release): v1.2.3 Release Notes.'));
    const dependabot = `ci(deps): bump actions/x from 1 to 2\n\n${'a'.repeat(200)}\n\nSigned-off-by: dependabot[bot] <x@y>`;
    assert.ok(isIgnoredMessage(dependabot));
    assert.equal(checkCommitMessage(dependabot).ignored, true);
    // trailer だけ真似ても件名の形が違えば検査する
    assert.ok(!isIgnoredMessage('feat: Bump\n\nSigned-off-by: dependabot[bot] <x@y>'));
});

test('commitlint.config.mjs (read by CI) is commitlint.config.js', async () => {
    // wagoid/commitlint-github-action reads only ./commitlint.config.mjs
    const mjs = (await import('../commitlint.config.mjs')).default;
    const js = createRequire(import.meta.url)('../commitlint.config.js');
    assert.equal(mjs, js);
    assert.deepEqual(mjs.extends, ['@commitlint/config-conventional']);
    const dependabot = `ci(deps): bump actions/x from 1 to 2\n\n${'a'.repeat(200)}\n\nSigned-off-by: dependabot[bot] <x@y>`;
    assert.ok(mjs.ignores.some((f) => f(dependabot)));
    assert.ok(mjs.ignores.some((f) => f('chore(release): v1.2.3')));
});

test('default ignores of commitlint', () => {
    for (const msg of [
        "Merge branch 'develop' into topic/x",
        'Merge pull request #1 from a/b',
        "Merge remote-tracking branch 'origin/develop' into x",
        'Merge tag v1.0.0',
        'Revert "feat: add x"',
        'revert something',
        'fixup! feat: x',
        'squash! feat: x',
        'chore: 1.2.3',
        '1.2.3',
        'Merged in feature (pull request #1)',
        'Automatic merge from x',
        'Auto-merged a into b',
    ]) {
        assert.ok(isIgnoredMessage(msg), msg);
    }
    assert.ok(!isIgnoredMessage('Mergeable stuff'));
});

test('parseMessage splits header, type, scope and subject', () => {
    const p = parseMessage('feat(scope)!: do it\n\nbody\n');
    assert.equal(p.header, 'feat(scope)!: do it');
    assert.equal(p.type, 'feat');
    assert.equal(p.subject, 'do it');
    assert.deepEqual(p.rest, ['', 'body']);
});

test('CLI exits 1 on a bad message and 0 on a good one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-commit-msg-'));
    const script = fileURLToPath(new URL('./check-commit-msg.mjs', import.meta.url));
    const good = join(dir, 'good');
    const bad = join(dir, 'bad');
    writeFileSync(good, 'fix: x\n');
    writeFileSync(bad, 'Bad message\n');
    execFileSync(process.execPath, [script, good], { stdio: 'pipe' });
    assert.throws(() => execFileSync(process.execPath, [script, bad], { stdio: 'pipe' }), (e) => {
        assert.equal(e.status, 1);
        assert.match(String(e.stderr), /type-empty/);
        return true;
    });
});

// When node_modules has commitlint (CI, a checkout after `npm install`), compare with it, so a
// commitlint or config change that this script does not follow yet shows up as a failing test.
const SAMPLES = [
    'feat: add ruby export',
    'fix(dncl): ステージの変数を日本語のパレットに出さない',
    'refactor(git-hooks)!: drop husky\n\nbody\n\nCo-Authored-By: Claude <noreply@anthropic.com>',
    'feature: add x',
    'Feat: add x',
    'add something',
    'feat:add x',
    'fix: ',
    'feat: Add ruby export',
    'feat: API docs',
    'feat: `Foo` を直す',
    'feat: 3 bugs',
    'fix: add x.',
    'fix: add x。',
    `fix: ${'a'.repeat(96)}`,
    `fix: x\n\n${'a'.repeat(101)}`,
    `fix: x\n\nbody\n\nCloses #1 ${'a'.repeat(100)}`,
    `fix: x\n\nbody\n\nCo-Authored-By: ${'a'.repeat(100)}`,
    `fix: x\n\nthis closes #3 maybe\n${'a'.repeat(101)}`,
    `fix: x\n\nBREAKING CHANGE: y\nmore\n\n${'a'.repeat(101)}`,
    'fix: x\nbody',
    'fix: x\n\nbody\nCloses #2',
    'fix: x\nCloses #2',
    'fix: x\nBREAKING CHANGE: y',
    'chore(release): v1.2.3 Release Notes.',
    `ci(deps): bump a from 1 to 2\n\n${'a'.repeat(200)}\n\nSigned-off-by: dependabot[bot] <x@y>`,
    'feat: Bump\n\nSigned-off-by: dependabot[bot] <x@y>',
    "Merge branch 'develop' into topic/x",
    'Revert "feat: add x"',
    'fixup! feat: x',
    'chore: 1.2.3',
];

const repoRequire = createRequire(new URL('../package.json', import.meta.url));
let commitlint = null;
try {
    commitlint = {
        lint: repoRequire('@commitlint/lint').default,
        load: repoRequire('@commitlint/load').default,
    };
} catch {
    commitlint = null;
}

test(
    'agrees with commitlint (skipped without node_modules)',
    { skip: commitlint ? false : 'commitlint is not installed' },
    async () => {
        const cwd = fileURLToPath(new URL('..', import.meta.url));
        const config = await commitlint.load({}, { cwd });
        for (const msg of SAMPLES) {
            const r = await commitlint.lint(msg, config.rules, {
                parserOpts: { ...config.parserPreset.parserOpts, commentChar: '#' },
                ignores: config.ignores,
                defaultIgnores: config.defaultIgnores,
            });
            const ours = checkCommitMessage(msg);
            // CI's commitlint (19.1.0) has rules that the installed one (17.8.1) lacks, e.g. header-trim
            const known = (e) => e.rule in config.rules;
            assert.deepEqual(
                ours.errors.filter(known).map((e) => e.rule),
                r.errors.map((e) => e.name).sort(),
                msg,
            );
            assert.deepEqual(
                ours.warnings.map((e) => e.rule),
                r.warnings.map((e) => e.name).sort(),
                msg,
            );
        }
    },
);
