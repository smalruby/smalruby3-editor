// Fail when exam or grading material enters this public repository (#2758).
//
// Teaching materials are split by who may see them: the public worksheet sources and PDFs live
// in `assignments/` (CC0), while final exams (questions, answers, marking schemes) and the
// grading of real students live in the private `education` repository. This check stops the
// private side from being committed here, in CI (`npm run lint`) and in `bin/lint-changed`.
//
//   - paths: an `exams/` directory, a `grading-g<N>/` directory (grading work per grade), an
//     `exam.md` file, or a file name with 期末試験 / 定期テスト.
//   - words in the public worksheet sources: `assignments/src/check-public.mjs` owns the list of
//     words (references to the private sample programs, exams, textbook publishers) and checks
//     `assignments/src/`; this script runs it when it exists, so the list lives in one place.
//
// The classroom feature's own "grading" code (`classroom-evaluation/grading-*.js`) is a product
// feature, not grading work, so plain `grading` in a file name passes.
//
// CLI:
//   node scripts/check-education-content.mjs           -> tracked files in the working tree
//   node scripts/check-education-content.mjs --staged  -> staged contents (pre-commit)

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PRIVATE_PATH_RES = [
    /(^|\/)exams\//,
    /(^|\/)grading-g\d+\//,
    /(^|\/)exam\.md$/,
    /期末試験|定期テスト/,
];

/**
 * Tracked paths that belong to the private education repository.
 * @param {string[]} paths tracked file paths
 * @returns {string[]} the offending paths
 */
const findPrivatePaths = (paths) => paths.filter((p) => PRIVATE_PATH_RES.some((re) => re.test(p)));

const git = (args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const trackedPaths = (staged) =>
    git(['-c', 'core.quotePath=false', 'ls-files', '-z', ...(staged ? ['--cached'] : [])])
        .split('\0')
        .filter(Boolean);

// The public worksheet sources check themselves (assignments/src/check-public.mjs owns the words).
const publicSourceProblems = async (root) => {
    const checker = join(root, 'assignments', 'src', 'check-public.mjs');
    if (!existsSync(checker)) return null;
    const { assertPublic } = await import(pathToFileURL(checker).href);
    try {
        assertPublic(join(root, 'assignments', 'src'));
        return null;
    } catch (e) {
        return e.message;
    }
};

const main = async () => {
    const staged = process.argv.includes('--staged');
    const paths = findPrivatePaths(trackedPaths(staged));
    const root = git(['rev-parse', '--show-toplevel']).trim();
    const words = await publicSourceProblems(root);
    if (!paths.length && !words) return 0;
    if (paths.length) {
        console.error('試験・採点のファイルがリポジトリに入っています:');
        for (const p of paths) console.error(`  ${p}`);
    }
    if (words) {
        console.error('公開の教材の原本（assignments/src/）に、非公開の側への言及があります:');
        console.error(words);
    }
    console.error(
        '試験の問題・解答・採点基準と、生徒の採点の作業は private の education リポジトリに置きます（.claude/rules/education-content.md）。',
    );
    return 1;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = await main();
}

export { findPrivatePaths };
