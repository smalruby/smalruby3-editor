// Run a CI step command and, when it fails, put the gist of its output into check-run annotations.
//
// The containers that develop this repository cannot read the job logs (they are served from a
// blob store the egress proxy does not allow), but they can read the check-run annotations from
// api.github.com (`gh api repos/{owner}/{repo}/check-runs/<id>/annotations`). Only jest and CodeQL
// wrote annotations, so a failed lint / tap / build step showed nothing but
// `Process completed with exit code 1.` This wrapper streams the output as before and, on failure,
// writes:
// - one annotation per eslint error with its file and line (up to MAX_FILE_ANNOTATIONS),
// - one annotation with the lines that look like failures anywhere in the output
//   (`not ok`, eslint / prettier / TypeScript / webpack errors, `Error:`),
// - one annotation with the last lines of the output.
// GitHub masks the secrets of the job in annotations as in the log. Do not wrap a step whose
// output may hold other secrets (deploys).
//
// CLI: node scripts/ci-annotate-failure.mjs --title <name> [--tail <lines>] -- <command> [args...]
//   Exits with the exit code of the command (1 when it was killed by a signal).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_TAIL = 80;
export const MAX_HINTS = 40;
// GitHub keeps 10 error annotations per step: 8 eslint ones + the failure lines + the tail.
export const MAX_FILE_ANNOTATIONS = 8;
// GitHub cuts an annotation message at 64 KB; stay well below it.
export const MAX_MESSAGE_CHARS = 12000;
const KEEP_LINES = 2000;

// https://github.com/actions/toolkit/blob/main/packages/core/src/command.ts
const escapeData = s => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = s => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

const ANSI_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g');
export const stripAnsi = s => String(s).replace(ANSI_RE, '');

// eslint's default (stylish) format: a file path on its own line, then `  12:5  error  message  rule`.
const ESLINT_FILE_RE = /^(\/\S+|[\w.@-]+\/\S+)\.(m?[jt]sx?|cjs|cts|mts|json|vue|css)$/;
const ESLINT_PROBLEM_RE = /^\s+(\d+):(\d+)\s+error\s+(.+?)\s*$/;
const HINT_RES = [
    /^\s*not ok\b/, // tap, node --test
    /^\s*✖\s/, // node --test summary
    /^\[(warn|error)\]\s/, // prettier --check
    /\berror TS\d+:/, // tsc
    /^ERROR in\b/, // webpack
    /\bnpm (ERR!|error)\b/,
    /^\s*(\w+)?Error\b.*:/, // Error: ..., TypeError: ..., AssertionError [ERR_ASSERTION]: ...
    /^\s*✕\s/, // jest
];

/**
 * Find the eslint errors (file, line, column, message) in stylish output.
 * @param {string[]} lines - Output lines without ANSI codes.
 * @param {string} cwd - Directory the eslint paths are made relative to.
 * @returns {{file: string, line: number, col: number, message: string}[]} The errors.
 */
export const eslintErrors = (lines, cwd) => {
    const found = [];
    let file = null;
    for (const line of lines) {
        if (ESLINT_FILE_RE.test(line)) {
            file = path.isAbsolute(line) ? path.relative(cwd, line) : line;
            continue;
        }
        const m = ESLINT_PROBLEM_RE.exec(line);
        if (m && file) found.push({ file, line: Number(m[1]), col: Number(m[2]), message: m[3].replace(/\s{2,}/g, '  ') });
        else if (line.trim() === '') file = null;
    }
    return found;
};

/**
 * Pick the lines that look like failures.
 * @param {string[]} lines - Output lines without ANSI codes.
 * @returns {string[]} At most MAX_HINTS lines, without duplicates.
 */
export const failureHints = lines => {
    const hints = [];
    for (const line of lines) {
        if (!HINT_RES.some(re => re.test(line))) continue;
        const trimmed = line.trimEnd();
        if (!hints.includes(trimmed)) hints.push(trimmed);
        if (hints.length >= MAX_HINTS) break;
    }
    return hints;
};

const clip = text => (text.length > MAX_MESSAGE_CHARS ? `... (cut)\n${text.slice(-MAX_MESSAGE_CHARS)}` : text);

/**
 * Build the workflow commands for a failed step.
 * @param {object} run - What happened.
 * @param {string} run.title - Name of the step (shown as the annotation title).
 * @param {string} run.output - The whole output kept (stdout and stderr, in order).
 * @param {number} run.code - Exit code.
 * @param {number} [run.tail] - How many last lines to show.
 * @param {string} [run.cwd] - Directory the file paths are made relative to.
 * @returns {string[]} `::error` lines (none when the command passed).
 */
export const annotationCommands = ({ title, output, code, tail = DEFAULT_TAIL, cwd = process.cwd() }) => {
    if (code === 0) return [];
    const lines = stripAnsi(output).split(/\r?\n/);
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    const commands = [];
    for (const e of eslintErrors(lines, cwd).slice(0, MAX_FILE_ANNOTATIONS)) {
        commands.push(
            `::error file=${escapeProperty(e.file)},line=${e.line},col=${e.col},title=${escapeProperty(`${title}: eslint`)}::` +
                escapeData(e.message),
        );
    }
    const hints = failureHints(lines);
    if (hints.length) {
        commands.push(`::error title=${escapeProperty(`${title}: failure lines`)}::${escapeData(clip(hints.join('\n')))}`);
    }
    const last = lines.slice(-tail).join('\n');
    commands.push(
        `::error title=${escapeProperty(`${title}: exit ${code}, last ${Math.min(tail, lines.length)} lines`)}::` +
            escapeData(clip(last || '(no output)')),
    );
    return commands;
};

/**
 * Split the CLI arguments.
 * @param {string[]} argv - Arguments after the script name.
 * @returns {{title: string, tail: number, command: string[]}} The options and the command.
 */
export const parseArgs = argv => {
    const sep = argv.indexOf('--');
    if (sep < 0 || sep === argv.length - 1) throw new Error('usage: ci-annotate-failure.mjs --title <name> [--tail <lines>] -- <command> [args...]');
    const opts = argv.slice(0, sep);
    let title = 'step';
    let tail = DEFAULT_TAIL;
    for (let i = 0; i < opts.length; i += 2) {
        if (opts[i] === '--title') title = opts[i + 1] || title;
        else if (opts[i] === '--tail') tail = Number(opts[i + 1]) || DEFAULT_TAIL;
        else throw new Error(`unknown option: ${opts[i]}`);
    }
    return { title, tail, command: argv.slice(sep + 1) };
};

const main = argv => {
    const { title, tail, command } = parseArgs(argv);
    const kept = [];
    let size = 0;
    const keep = chunk => {
        kept.push(chunk);
        size += chunk.length;
        // Keep about the last KEEP_LINES lines' worth of bytes, plus everything for the hints below.
        while (kept.length > 1 && size > KEEP_LINES * 400) size -= kept.shift().length;
    };
    const child = spawn(command[0], command.slice(1), { stdio: ['inherit', 'pipe', 'pipe'] });
    child.stdout.on('data', d => {
        process.stdout.write(d);
        keep(d.toString());
    });
    child.stderr.on('data', d => {
        process.stderr.write(d);
        keep(d.toString());
    });
    child.on('error', err => {
        console.log(`::error title=${escapeProperty(`${title}: could not run`)}::${escapeData(String(err.message))}`);
        process.exitCode = 1;
    });
    child.on('close', (code, signal) => {
        const exit = code === null ? 1 : code;
        if (signal) keep(`\n(killed by ${signal})\n`);
        for (const c of annotationCommands({ title, output: kept.join(''), code: exit, tail })) console.log(c);
        process.exitCode = exit;
    });
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        main(process.argv.slice(2));
    } catch (e) {
        console.error(e.message);
        process.exitCode = 2;
    }
}
