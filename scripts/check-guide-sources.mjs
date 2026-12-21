// Fail when a guide page (guide/<dir>/index.html, smalruby.app/guide/) was not built from the current
// Markdown of its source in docs/ (docs/docs-site/README.md).
//
// The sources of the guides live in docs/, and ci-cd.yml does not run for a pull request that changes
// docs/** only, so the unit test that rebuilds the pages (guide-pages.test.js) does not catch a source
// fixed without rebuilding its page. guide/src/build.mjs writes the sha256 of the source into each page
// (sourceStamp); this script compares it with the source, with node only (no marked, no node_modules),
// so that the commit hook can run it.
//
// CLI:
//   node scripts/check-guide-sources.mjs           -> the files in the working tree
//   node scripts/check-guide-sources.mjs --staged  -> the staged contents (pre-commit)

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STAMP_RE = /<!-- Built by guide\/src\/build\.mjs from (\S+) \(sha256:([0-9a-f]{64})\)\. Do not edit by hand\. -->/;

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

/**
 * The comment a guide page carries: the source it was built from, and the sha256 of that source.
 * @param {string} source the Markdown file (relative to the repository)
 * @param {string} text the content of the Markdown
 * @returns {string} the HTML comment
 */
export const sourceStamp = (source, text) =>
    `<!-- Built by guide/src/build.mjs from ${source} (sha256:${sha256(text)}). Do not edit by hand. -->`;

/**
 * The guide pages that do not match their source.
 * guide/index.html (the list) has no source in docs/; every other page needs a stamp.
 * @param {{path: string, html: string}[]} pages the HTML files under guide/ (paths relative to the repository)
 * @param {(source: string) => (string|null)} readSource the content of a source, or null when it is missing
 * @returns {string[]} one line per page that is stale
 */
export const staleGuidePages = (pages, readSource) =>
    pages
        .filter((p) => /^guide\/.+\/index\.html$/.test(p.path) && !p.path.startsWith('guide/src/'))
        .flatMap(({ path, html }) => {
            const m = STAMP_RE.exec(html);
            if (!m) return [`${path}: no stamp of its source (build it with node guide/src/build.mjs)`];
            const text = readSource(m[1]);
            if (text === null) return [`${path}: its source ${m[1]} is missing`];
            return sha256(text) === m[2] ? [] : [`${path}: ${m[1]} changed after the page was built`];
        });

const git = (args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// The content of a file in the index (staged) or in the working tree, or null when it is missing.
const reader = (staged) => (rel) => {
    try {
        return staged
            ? execFileSync('git', ['show', `:${rel}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
            : readFileSync(rel, 'utf8');
    } catch {
        return null;
    }
};

const main = () => {
    const staged = process.argv.includes('--staged');
    process.chdir(git(['rev-parse', '--show-toplevel']).trim());
    const paths = git(['-c', 'core.quotePath=false', 'ls-files', '-z', ...(staged ? ['--cached'] : []), '--', 'guide'])
        .split('\0')
        .filter((p) => p.endsWith('.html'));
    const read = reader(staged);
    const pages = paths.map((path) => ({ path, html: read(path) ?? '' }));
    const stale = staleGuidePages(pages, read);
    if (!stale.length) return 0;
    console.error('使い方のページ（guide/）が、docs/ の原本から作り直されていません:');
    for (const s of stale) console.error(`  ${s}`);
    console.error('node guide/src/build.mjs で作り直し、原本と同じコミットに入れてください（docs/docs-site/README.md）。');
    return 1;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
