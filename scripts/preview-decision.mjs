// Decide whether a CI run deploys the branch preview (P3 of the preview cost fix).
//
// Every preview deploy costs S3 requests, and the PR CI runs many times a day (autopilot pushes
// often). The preview is skipped when:
//
// - the message of the commit that started the run has a line that is just `[skip preview]`
//   (SKIP_PREVIEW_MARK; a message that only mentions the mark in a sentence still deploys). The
//   autopilot workers put it on pushes that only an AI review reads (docs/autopilot/README.md).
// - the run is for a pull request whose files cannot change the editor the preview serves (only
//   tests, docs, lint settings, other workflows, the scripts that do not take part in the build...).
//   The rule lists the paths that surely do not change the build (isNonBuildPath): any other file
//   deploys the preview, so a new folder the build reads is never missed (at worst it deploys).
//
// Pushes (develop) and a manual run (Run workflow of CI/CD, preview_only) always deploy, unless
// the push has the mark. A manual run is the way to force a preview.
//
// CLI: node scripts/preview-decision.mjs --event <github.event_name> [--message-file <file>]
//        [--files-file <file>]
//   -> prints `deploy=true|false` and `reason=<reason>` (for $GITHUB_OUTPUT) and a line to stderr.
//      --files-file has one path per line (both names of a rename). Leave it out when the files are
//      not known: the preview is then deployed.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

/** Mark in a commit message that skips the preview of that run. */
export const SKIP_PREVIEW_MARK = '[skip preview]';

/**
 * Whether a commit message has the mark on a line of its own (case and the spaces around it do not matter).
 * @param {string} message - The commit message.
 * @returns {boolean} True when the preview is skipped.
 */
export const hasSkipMark = message =>
    String(message)
        .split(/\r?\n/)
        .some(line => line.trim().toLowerCase() === SKIP_PREVIEW_MARK);

/** The pulls/<n>/files API lists at most this many files; a list this long may be cut. */
export const PR_FILES_LIMIT = 3000;

/** Root scripts the preview job runs (a change to one of them must deploy to be tried). */
export const PREVIEW_JOB_SCRIPTS = new Set([
    'scripts/build-id.mjs',
    'scripts/cache-policy.mjs',
    'scripts/precompress-assets.mjs',
    'scripts/preview-decision.mjs',
    'scripts/preview-slug.mjs',
    'scripts/preview-upload-plan.mjs',
    'scripts/prune-old-assets.mjs',
]);

/** Workflow files the preview depends on. */
const PREVIEW_WORKFLOW_FILES = new Set(['.github/workflows/ci-cd.yml']);

const TEST_DIR = /(?:^|\/)(?:test|tests|__tests__|__mocks__)\//;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const LINT_FILE = /(?:^|\/)(?:eslint\.config\.[cm]?js|\.eslintrc(?:\.[a-z]+)?|\.eslintignore|\.prettierrc(?:\.[a-z]+)?|\.prettierignore|\.stylelintrc(?:\.[a-z]+)?)$/;
/** Folders the editor build reads (webpack copies them), where a Markdown file can be served. */
const SERVED_ROOTS = /^(?:assignments|school|guide|packages\/[^/]+\/(?:static|pages|legal|extensions))\//;

/**
 * Whether a changed file surely does not change the editor the preview serves.
 * @param {string} rel - Path relative to the repository, `/`-separated.
 * @returns {boolean} True when the file can be left out of the decision.
 */
export const isNonBuildPath = rel => {
    if (rel.startsWith('.github/')) {
        return !(PREVIEW_WORKFLOW_FILES.has(rel) || rel.startsWith('.github/actions/'));
    }
    if (rel.startsWith('scripts/')) return !PREVIEW_JOB_SCRIPTS.has(rel);
    if (TEST_DIR.test(rel) || TEST_FILE.test(rel) || LINT_FILE.test(rel)) return true;
    if (rel.endsWith('.md') && !SERVED_ROOTS.test(rel)) return true;
    // Folders CI ignores anyway (paths-ignore) or the build never reads.
    return /^(?:\.claude|\.devcontainer|\.githooks|\.husky|docs|tools|bin|infra|ruby)\//.test(rel);
};

/**
 * Whether this run deploys the preview.
 * @param {object} options - Options.
 * @param {string} options.event - `github.event_name`.
 * @param {string} [options.message] - Message of the commit that started the run.
 * @param {string[]|null} [options.files] - Files of the pull request (null when unknown).
 * @returns {{deploy: boolean, reason: string, file?: string}} The decision; `file` is the first
 *     file that needs the preview.
 */
export const previewDecision = ({event, message = '', files = null}) => {
    // A manual run is the way to force a preview, so it wins over the mark.
    if (event === 'workflow_dispatch') return {deploy: true, reason: 'manual'};
    if (hasSkipMark(message)) return {deploy: false, reason: 'skip-mark'};
    if (event !== 'pull_request') return {deploy: true, reason: 'push'};
    if (!Array.isArray(files) || files.length === 0 || files.length >= PR_FILES_LIMIT) {
        return {deploy: true, reason: 'files-unknown'};
    }
    const file = files.find(rel => !isNonBuildPath(rel));
    return file ? {deploy: true, reason: 'build-change', file} : {deploy: false, reason: 'no-build-change'};
};

/** What the job prints for each reason (a GitHub notice). */
export const REASON_TEXT = {
    'skip-mark': 'コミットメッセージに [skip preview] があるので、プレビューを出しません。',
    'no-build-change': 'この PR はエディタのビルドに関わるファイルを変えていないので、プレビューを出しません（手で出すときは Actions の CI/CD の Run workflow で、このブランチを選ぶ）。',
    'manual': '手で起動したので、プレビューを出します。',
    'push': 'push なので、プレビューを出します。',
    'files-unknown': 'PR のファイルの一覧が分からないので、プレビューを出します。',
    'build-change': 'エディタのビルドに関わるファイルが変わったので、プレビューを出します。',
};

const main = async () => {
    const {values} = parseArgs({
        options: {
            'event': {type: 'string', default: ''},
            'message-file': {type: 'string'},
            'files-file': {type: 'string'},
        },
    });
    const message = values['message-file'] ? await readFile(values['message-file'], 'utf8') : '';
    const files = values['files-file']
        ? (await readFile(values['files-file'], 'utf8'))
              .split('\n')
              .map(line => line.trim())
              .filter(Boolean)
        : null;
    const decision = previewDecision({event: values.event, message, files});
    console.log(`deploy=${decision.deploy}`);
    console.log(`reason=${decision.reason}`);
    console.error(`${REASON_TEXT[decision.reason]}${decision.file ? ` (${decision.file})` : ''}`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main().catch(error => {
        console.error(error);
        process.exit(1);
    });
}
