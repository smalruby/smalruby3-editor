// Fail when exam or grading material enters this public repository (#2758).
//
// Teaching materials are split by who may see them: the public worksheet sources and PDFs live
// in `assignments/` (CC0), while final exams (questions, answers, marking schemes) and the
// grading of real students live in the private `education` repository. This check stops the
// private side from being committed here, in CI (`npm run lint`) and in `bin/lint-changed`.
//
//   - paths: an `exams/` directory, a `grading-g<N>/` directory (grading work per grade), an
//     `exam.md` file, or a file name with 期末試験 / 定期テスト.
//   - words under `assignments/`: references to the private side that the public worksheets
//     must not carry (the private sample programs, exams, textbook publishers).
//
// The classroom feature's own "grading" code (`classroom-evaluation/grading-*.js`) is a product
// feature, not grading work, so plain `grading` in a file name passes.
//
// CLI:
//   node scripts/check-education-content.mjs           -> tracked files in the working tree
//   node scripts/check-education-content.mjs --staged  -> staged contents (pre-commit)

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PRIVATE_PATH_RES = [
    /(^|\/)exams\//,
    /(^|\/)grading-g\d+\//,
    /(^|\/)exam\.md$/,
    /期末試験|定期テスト/,
];

// Words that must not appear in the public assignments (same list as the render scripts' guard).
const ASSIGNMENT_WORDS = ['期末試験', '定期テスト', 'exam.md', 'programs/', '.sb3', '開隆堂', '東京書籍', '教育図書'];

const ASSIGNMENTS_PREFIX = 'assignments/';

/**
 * Tracked paths that belong to the private education repository.
 * @param {string[]} paths tracked file paths
 * @returns {string[]} the offending paths
 */
const findPrivatePaths = (paths) => paths.filter((p) => PRIVATE_PATH_RES.some((re) => re.test(p)));

/**
 * Lines under assignments/ that carry a forbidden word.
 * @param {Array<{file: string, line: number, text: string}>} lines candidate lines
 * @returns {Array<{file: string, line: number, word: string}>} the offending lines
 */
const findAssignmentWords = (lines) =>
    lines
        .filter(({ file }) => file.startsWith(ASSIGNMENTS_PREFIX))
        .flatMap(({ file, line, text }) => {
            const word = ASSIGNMENT_WORDS.find((w) => text.includes(w));
            return word ? [{ file, line, word }] : [];
        });

/**
 * Parse `git grep -z -n` output (`file\0line\0text\n`).
 * @param {string} out git grep output
 * @returns {Array<{file: string, line: number, text: string}>} parsed lines
 */
const parseGitGrep = (out) =>
    out
        .split('\n')
        .filter(Boolean)
        .map((row) => {
            const [file, line, ...rest] = row.split('\0');
            return { file, line: Number(line), text: rest.join('\0') };
        });

const git = (args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const trackedPaths = (staged) =>
    git(['-c', 'core.quotePath=false', 'ls-files', '-z', ...(staged ? ['--cached'] : [])])
        .split('\0')
        .filter(Boolean);

const assignmentLines = (staged) => {
    const args = ['grep', '-z', '-n', '-I', '--fixed-strings'];
    if (staged) args.push('--cached');
    for (const w of ASSIGNMENT_WORDS) args.push('-e', w);
    args.push('--', ASSIGNMENTS_PREFIX);
    try {
        return parseGitGrep(git(args));
    } catch (e) {
        if (e.status === 1) return []; // no match
        throw e;
    }
};

const main = () => {
    const staged = process.argv.includes('--staged');
    const paths = findPrivatePaths(trackedPaths(staged));
    const words = findAssignmentWords(assignmentLines(staged));
    if (!paths.length && !words.length) return 0;
    if (paths.length) {
        console.error('試験・採点のファイルがリポジトリに入っています:');
        for (const p of paths) console.error(`  ${p}`);
    }
    if (words.length) {
        console.error('公開の教材（assignments/）に、非公開の側への言及があります:');
        for (const { file, line, word } of words) console.error(`  ${file}:${line} 「${word}」`);
    }
    console.error(
        '試験の問題・解答・採点基準と、生徒の採点の作業は private の education リポジトリに置きます（.claude/rules/education-content.md）。',
    );
    return 1;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = main();
}

export { ASSIGNMENT_WORDS, findAssignmentWords, findPrivatePaths, parseGitGrep };
