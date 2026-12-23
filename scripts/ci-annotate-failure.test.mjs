// node --test scripts/ci-annotate-failure.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { DEFAULT_TAIL, MAX_HINTS, annotationCommands, eslintErrors, failureHints, parseArgs, stripAnsi } from './ci-annotate-failure.mjs';

const SCRIPT = fileURLToPath(new URL('./ci-annotate-failure.mjs', import.meta.url));
const ESC = String.fromCharCode(27);

test('nothing is written when the command passed', () => {
    assert.deepEqual(annotationCommands({ title: 'lint', output: 'error: something', code: 0 }), []);
});

test('a failed command gets the last lines, escaped for the workflow command', () => {
    const output = `${Array.from({ length: 100 }, (_, i) => `line ${i + 1}`).join('\n')}\n\n`;
    const commands = annotationCommands({ title: 'unit-test-vm', output, code: 1 });
    assert.equal(commands.length, 1);
    const [cmd] = commands;
    assert.match(cmd, /^::error title=unit-test-vm%3A exit 1%2C last 80 lines::line 21%0A/);
    assert.match(cmd, /line 100$/);
    assert.ok(!cmd.includes('line 20%0A'));
});

test('ANSI colours are taken out', () => {
    assert.equal(stripAnsi(`${ESC}[31mred${ESC}[39m ${ESC}[2Kplain`), 'red plain');
    const [cmd] = annotationCommands({ title: 't', output: `${ESC}[31mboom${ESC}[39m`, code: 2 });
    assert.match(cmd, /::boom$/);
});

test('eslint errors become annotations on their file and line', () => {
    const output = [
        '',
        '/home/runner/work/repo/repo/packages/scratch-gui/src/a.js',
        '  12:5  error  \'x\' is assigned a value but never used  no-unused-vars',
        '  13:1  warning  Unexpected console statement  no-console',
        '',
        'packages/scratch-vm/src/b.js',
        '  3:10  error  Missing semicolon  semi',
        '',
        '✖ 3 problems (2 errors, 1 warning)',
    ].join('\n');
    const lines = output.split('\n');
    assert.deepEqual(eslintErrors(lines, '/home/runner/work/repo/repo'), [
        { file: 'packages/scratch-gui/src/a.js', line: 12, col: 5, message: "'x' is assigned a value but never used  no-unused-vars" },
        { file: 'packages/scratch-vm/src/b.js', line: 3, col: 10, message: 'Missing semicolon  semi' },
    ]);
    const commands = annotationCommands({ title: 'lint', output, code: 1, cwd: '/home/runner/work/repo/repo' });
    assert.match(commands[0], /^::error file=packages\/scratch-gui\/src\/a.js,line=12,col=5,title=lint%3A eslint::/);
    assert.match(commands[1], /^::error file=packages\/scratch-vm\/src\/b.js,line=3,col=10,/);
    assert.match(commands[2], /^::error title=lint%3A failure lines::✖ 3 problems/);
});

test('failure lines are picked from anywhere in the output, not only the tail', () => {
    const lines = [
        'TAP version 13',
        'not ok 3 - test/unit/foo.js # time=12ms',
        ...Array.from({ length: 200 }, (_, i) => `ok ${i}`),
        '[warn] packages/scratch-gui/src/x.js',
        'src/y.ts(4,2): error TS2322: Type string is not assignable',
        'ERROR in ./src/index.js 3:0',
        'npm error code 1',
        'TypeError: cannot read properties of undefined',
        'not ok 3 - test/unit/foo.js # time=12ms',
    ];
    assert.deepEqual(failureHints(lines), [
        'not ok 3 - test/unit/foo.js # time=12ms',
        '[warn] packages/scratch-gui/src/x.js',
        'src/y.ts(4,2): error TS2322: Type string is not assignable',
        'ERROR in ./src/index.js 3:0',
        'npm error code 1',
        'TypeError: cannot read properties of undefined',
    ]);
    assert.equal(failureHints(Array.from({ length: 100 }, (_, i) => `not ok ${i}`)).length, MAX_HINTS);
});

test('arguments: title, tail and the command after --', () => {
    assert.deepEqual(parseArgs(['--title', 'lint', '--', 'npm', 'run', 'lint']), { title: 'lint', tail: DEFAULT_TAIL, command: ['npm', 'run', 'lint'] });
    assert.deepEqual(parseArgs(['--tail', '20', '--', 'tap', 'a.js']), { title: 'step', tail: 20, command: ['tap', 'a.js'] });
    assert.throws(() => parseArgs(['npm', 'test']), /usage/);
    assert.throws(() => parseArgs(['--title', 'x', '--']), /usage/);
    assert.throws(() => parseArgs(['--what', 'x', '--', 'ls']), /unknown option/);
});

test('CLI: streams the output, keeps the exit code and annotates on failure', () => {
    const run = spawnSync(process.execPath, [SCRIPT, '--title', 'demo', '--', process.execPath, '-e', 'console.log("hello"); console.error("Error: boom"); process.exit(3)'], {
        encoding: 'utf8',
    });
    assert.equal(run.status, 3);
    assert.match(run.stdout, /^hello$/m);
    assert.match(run.stderr, /Error: boom/);
    assert.match(run.stdout, /^::error title=demo%3A failure lines::Error: boom$/m);
    assert.match(run.stdout, /^::error title=demo%3A exit 3%2C last 2 lines::hello%0AError: boom$/m);
});

test('CLI: a passing command prints no annotation', () => {
    const run = spawnSync(process.execPath, [SCRIPT, '--title', 'ok', '--', process.execPath, '-e', 'console.log("fine")'], { encoding: 'utf8' });
    assert.equal(run.status, 0);
    assert.equal(run.stdout, 'fine\n');
});

test('CLI: a command that cannot start fails with an annotation', () => {
    const run = spawnSync(process.execPath, [SCRIPT, '--title', 'nope', '--', 'no-such-command-4259'], { encoding: 'utf8' });
    assert.notEqual(run.status, 0);
    assert.match(run.stdout, /::error title=nope%3A could not run::/);
});
