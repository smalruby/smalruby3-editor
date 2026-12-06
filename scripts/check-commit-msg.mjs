// Check a commit message the way commitlint does in CI, with node's built-in features only.
//
// The commit-msg hook (.githooks/commit-msg) runs this, so a commit works in a worktree without
// `npm install` (no husky, no node_modules). CI still runs the real commitlint
// (.github/workflows/commitlint.yml), which has the last word.
//
// KEEP IN SYNC: this file copies the error rules of `@commitlint/config-conventional`, the parser
// preset and the default ignores of commitlint. CI runs wagoid/commitlint-github-action v6.2.1, which
// bundles commitlint 19.1.0 (config-conventional 19.1.0, with `header-trim`) and looks for
// `./commitlint.config.mjs`; there is none, so CI uses plain config-conventional and does not read
// `commitlint.config.js`. The root node_modules has commitlint 17.8.1 (an upstream dependency).
// This file reads the `ignores` of `commitlint.config.js` (an upstream file) itself. When the action
// version, the commitlint version, `commitlint.config.js` (`extends` / `rules`) or `.husky/commit-msg`
// changes, change this file to match (see the commit hooks section of
// .claude/skills/upstream-merge/phase2-conflicts.md). scripts/check-commit-msg.test.mjs compares
// this file with the installed commitlint when node_modules is there.
//
// CLI: node scripts/check-commit-msg.mjs <file with the commit message>
//   exit 0 = ok (warnings are printed), 1 = an error rule failed, 2 = usage / read error

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const TYPES = [
    'build',
    'chore',
    'ci',
    'docs',
    'feat',
    'fix',
    'perf',
    'refactor',
    'revert',
    'style',
    'test',
];
export const MAX_LENGTH = 100;

// conventional-changelog-conventionalcommits (the parser preset of config-conventional)
const HEADER_PATTERN = /^(\w*)(?:\((.*)\))?!?: (.*)$/;
const NOTES_PATTERN = /^[\s|*]*(BREAKING CHANGE|BREAKING-CHANGE)[:\s]+(.*)/i;
// conventional-commits-parser defaults: referenceActions and issuePrefixes ['#']
const REFERENCE_ACTIONS =
    'close|closes|closed|fix|fixes|fixed|resolve|resolves|resolved';
const COMMENT_CHAR = '#';
const SCISSORS = '# ------------------------ >8 ------------------------';

// The `ignores` of commitlint.config.js (CommonJS, no dependency): read it, do not copy it
const CONFIG_IGNORES = createRequire(import.meta.url)('../commitlint.config.js').ignores || [];

// semver.valid() of the first line (without `chore:` / `chore(scope):`), as @commitlint/is-ignored does
const SEMVER =
    /^[v=]*(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const isSemver = (message) => {
    const firstLine = message.split('\n')[0];
    const stripped = firstLine.replace(/^chore(\([^)]+\))?:/, '').trim();
    return SEMVER.test(stripped);
};

// @commitlint/is-ignored defaults (wildcards)
const DEFAULT_IGNORES = [
    (m) => /^((Merge pull request)|(Merge (.*?) into (.*?)|(Merge branch (.*?)))(?:\r?\n)*$)/m.test(m),
    (m) => /^(Merge tag (.*?))(?:\r?\n)*$/m.test(m),
    (m) => /^(R|r)evert (.*)/.test(m),
    (m) => /^(fixup|squash)!/.test(m),
    isSemver,
    (m) => /^(Merged (.*?)(in|into) (.*)|Merged PR (.*): (.*))/.test(m),
    (m) => /^Merge remote-tracking branch(\s*)(.*)/.test(m),
    (m) => /^Automatic merge(.*)/.test(m),
    (m) => /^Auto-merged (.*?) into (.*)/.test(m),
];

/**
 * Lines that git (and commitlint with `--edit`) does not keep: comment lines and the scissors section.
 * @param {string} raw the message as written in COMMIT_EDITMSG
 * @returns {string[]} the remaining lines, without leading and trailing blank lines
 */
function messageLines(raw) {
    const lines = String(raw).replace(/\r\n?/g, '\n').split('\n');
    const scissors = lines.indexOf(SCISSORS);
    const kept = (scissors === -1 ? lines : lines.slice(0, scissors)).filter(
        (line) => !line.startsWith(COMMENT_CHAR),
    );
    while (kept.length && kept[0] === '') kept.shift();
    while (kept.length && kept[kept.length - 1] === '') kept.pop();
    return kept;
}

/**
 * Whether commitlint skips the message (commitlint.config.js `ignores` + its default ignores).
 * @param {string} raw the commit message
 * @returns {boolean} true when the message is not checked
 */
export function isIgnoredMessage(raw) {
    const message = messageLines(raw).join('\n');
    return [...CONFIG_IGNORES, ...DEFAULT_IGNORES].some((ignore) => ignore(message));
}

/**
 * Whether a body line holds an issue reference (conventional-commits-parser `getReferences`).
 * Such a line, and every line after it, belongs to the footer.
 * @param {string} line a line after the header
 * @returns {boolean} true when the line has a reference like `#123` or `closes owner/repo#1`
 */
function hasReference(line) {
    const actions = new RegExp(
        `(${REFERENCE_ACTIONS})(?:\\s+(.*?))(?=(?:${REFERENCE_ACTIONS})|$)`,
        'gi',
    );
    const sentences = [];
    if (line.match(actions) !== null) {
        for (const m of line.matchAll(actions)) sentences.push(m[2]);
    } else {
        sentences.push(line);
    }
    return sentences.some((s) => /(?:.*?)??\s*([\w\-./]*?)??(#)([\w-]*\d+)/i.test(s));
}

/**
 * Split a commit message into the parts commitlint checks.
 * @param {string} raw the commit message
 * @returns {{header:string, type:string|null, scope:string|null, subject:string|null,
 *   rest:string[], body:string[], footer:string[], footerStart:number}} the parts. `rest` is every
 *   line after the header; `footerStart` is the index in `rest` where the footer begins (-1 if none)
 */
export function parseMessage(raw) {
    const lines = messageLines(raw);
    const header = lines.length ? lines[0] : '';
    const rest = lines.slice(1);
    const m = header.match(HEADER_PATTERN);
    let footerStart = -1;
    for (let i = 0; i < rest.length; i++) {
        if (NOTES_PATTERN.test(rest[i]) || hasReference(rest[i])) {
            footerStart = i;
            break;
        }
    }
    return {
        header,
        type: m ? m[1] : null,
        scope: m && m[2] !== undefined ? m[2] : null,
        subject: m ? m[3] : null,
        rest,
        body: footerStart === -1 ? rest : rest.slice(0, footerStart),
        footer: footerStart === -1 ? [] : rest.slice(footerStart),
        footerStart,
    };
}

// @commitlint/ensure case(): text in quotes may be proper names, so it is removed first
const stripQuoted = (s) => s.replace(/`.*?`|".*?"|'.*?'/g, '').trim();
const isBlank = (lines) => lines.every((line) => line.trim() === '');

/**
 * Check a commit message with the rules of `@commitlint/config-conventional`.
 * @param {string} raw the commit message
 * @returns {{ignored:boolean, errors:{rule:string, message:string}[],
 *   warnings:{rule:string, message:string}[]}} the failed rules, sorted by name
 */
export function checkCommitMessage(raw) {
    if (isIgnoredMessage(raw)) return { ignored: true, errors: [], warnings: [] };
    const p = parseMessage(raw);
    const errors = [];
    const warnings = [];
    const fail = (list, rule, message) => list.push({ rule, message });

    if (!p.type) fail(errors, 'type-empty', 'type may not be empty');
    if (p.type && p.type !== p.type.toLowerCase()) {
        fail(errors, 'type-case', 'type must be lower-case');
    }
    if (p.type && !TYPES.includes(p.type)) {
        fail(errors, 'type-enum', `type must be one of [${TYPES.join(', ')}]`);
    }
    if (!p.subject) fail(errors, 'subject-empty', 'subject may not be empty');
    // subject-case never [sentence-case, start-case, pascal-case, upper-case]: only subjects that
    // start with a cased letter are checked, and all four cases start with a capital letter
    if (p.subject && /^[\p{Ll}\p{Lu}\p{Lt}]/u.test(p.subject)) {
        const input = stripQuoted(p.subject);
        if (input !== '' && /^[\p{Lu}\p{Lt}]/u.test(input)) {
            fail(
                errors,
                'subject-case',
                'subject must not be sentence-case, start-case, pascal-case, upper-case',
            );
        }
    }
    const colon = p.header.indexOf(':');
    const onlyType = colon > 0 && colon === p.header.length - 1;
    if (!onlyType && p.header.endsWith('.')) {
        fail(errors, 'subject-full-stop', 'subject may not end with full stop');
    }
    // header-trim (config-conventional 19, used by CI). git strips trailing whitespace when it commits
    if (p.header !== p.header.trim()) {
        fail(errors, 'header-trim', 'header must not be surrounded by whitespace');
    }
    if (p.header.length > MAX_LENGTH) {
        fail(errors, 'header-max-length', `header must not be longer than ${MAX_LENGTH} characters`);
    }
    if (p.body.some((line) => line.length > MAX_LENGTH)) {
        fail(
            errors,
            'body-max-line-length',
            `body's lines must not be longer than ${MAX_LENGTH} characters`,
        );
    }
    if (p.footer.some((line) => line.length > MAX_LENGTH)) {
        fail(
            errors,
            'footer-max-line-length',
            `footer's lines must not be longer than ${MAX_LENGTH} characters`,
        );
    }
    // warnings of config-conventional
    if (!isBlank(p.body) && p.rest[0] !== '') {
        fail(warnings, 'body-leading-blank', 'body must have leading blank line');
    }
    // a footer right after the header has no blank line before it either (rest[-1] is undefined)
    if (p.footerStart >= 0 && p.rest[p.footerStart - 1] !== '') {
        fail(warnings, 'footer-leading-blank', 'footer must have leading blank line');
    }
    const byRule = (a, b) => a.rule.localeCompare(b.rule);
    return { ignored: false, errors: errors.sort(byRule), warnings: warnings.sort(byRule) };
}

/**
 * CLI for the commit-msg hook.
 * @param {string[]} argv the arguments after the script
 * @returns {number} the exit code
 */
function main(argv) {
    const file = argv[0];
    if (!file) {
        process.stderr.write('usage: node scripts/check-commit-msg.mjs <commit message file>\n');
        return 2;
    }
    let raw;
    try {
        raw = readFileSync(file, 'utf8');
    } catch (err) {
        process.stderr.write(`check-commit-msg: cannot read ${file}: ${err.message}\n`);
        return 2;
    }
    const { errors, warnings } = checkCommitMessage(raw);
    const header = parseMessage(raw).header;
    for (const w of warnings) process.stderr.write(`⚠ ${w.message} [${w.rule}]\n`);
    if (errors.length === 0) return 0;
    process.stderr.write(`⧗ input: ${header}\n`);
    for (const e of errors) process.stderr.write(`✖ ${e.message} [${e.rule}]\n`);
    process.stderr.write(
        '\nコミットメッセージが Conventional Commits の形になっていません（例: "fix(scope): do something"）。\n' +
            '決まりは .claude/rules/git-workflow.md の「Commit Message Format」を見てください。\n',
    );
    return 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    process.exit(main(process.argv.slice(2)));
}
