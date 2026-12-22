// Stamp the editor's build with an id made from the content of the build (#3887).
//
// The editor tells the user about a new version when `version.json` differs from what it was built
// with (`packages/scratch-gui/src/lib/version-checker.js`). That used to be the commit sha, so every
// deploy showed the notification, even one that only changed `.github/**` or `scripts/**`. The
// build id is the sha-256 of every file of the build (path and content), so the same editor gives
// the same id and the notification only shows when the editor really changed.
//
// The commit sha is not baked into the JS any more (it would make the JS differ on every commit):
// this script writes it, with the build id, as `<meta>` tags into `index.html`, where the editor
// reads them (`packages/scratch-gui/src/lib/build-info.js`). The tags are left out of the hash, so
// stamping twice gives the same id. Left out as well: `version.json` (written here) and the
// pre-compressed `.br` / `.gz` (written after this, by `precompress-assets.mjs`).
//
// `version.json` keeps `commitId` for editors built before this change, which compare only that.
//
// CLI: node scripts/build-id.mjs --commit <sha> <dir>...
//        -> prints `<dir> <build id>`, one per line
import {createHash} from 'node:crypto';
import {readdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** `<meta name>` of the commit sha in `index.html`. */
export const COMMIT_ID_META = 'smalruby-commit-id';

/** `<meta name>` of the build id in `index.html`. */
export const BUILD_ID_META = 'smalruby-build-id';

const META_NAMES = [COMMIT_ID_META, BUILD_ID_META];

/**
 * The pages of the editor that carry the meta tags: `index.html` at the top, and the English page
 * `en/index.html` when the build has it (the same editor, docs/seo/README.md). `index.html` is required.
 */
export const ENTRY_PAGES = ['index.html', 'en/index.html'];

/** One meta tag written by this script, with the newline and indent before it. */
const META_TAG_PATTERN = new RegExp(`\\n?[ \\t]*<meta name="(?:${META_NAMES.join('|')})" content="[^"]*">`, 'g');

/**
 * Whether a file (relative to the build directory, `/`-separated) is part of the build id.
 * @param {string} rel - Path relative to the directory.
 * @returns {boolean} False for `version.json` at the top and for the pre-compressed files.
 */
export const isHashed = rel => rel !== 'version.json' && !/\.(?:br|gz)$/.test(rel);

/**
 * Remove the meta tags written by `injectBuildMeta`.
 * @param {string} html - The HTML.
 * @returns {string} The HTML without them.
 */
export const stripBuildMeta = html => html.replace(META_TAG_PATTERN, '');

const escapeAttribute = value =>
    String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Write the commit sha and the build id as meta tags just before `</head>` (replacing earlier ones).
 * @param {string} html - The HTML.
 * @param {object} ids - The values.
 * @param {string} [ids.commitId] - The commit sha. Left out when empty.
 * @param {string} ids.buildId - The build id.
 * @returns {string} The HTML with the tags.
 */
export const injectBuildMeta = (html, {commitId, buildId}) => {
    const stripped = stripBuildMeta(html);
    const tags = [];
    if (commitId) tags.push(`<meta name="${COMMIT_ID_META}" content="${escapeAttribute(commitId)}">`);
    tags.push(`<meta name="${BUILD_ID_META}" content="${escapeAttribute(buildId)}">`);
    const index = stripped.indexOf('</head>');
    if (index < 0) throw new Error('no </head> in the HTML');
    const lineStart = stripped.lastIndexOf('\n', index) + 1;
    const before = stripped.slice(lineStart, index);
    if (/^[ \t]*$/.test(before)) {
        // `</head>` on its own line: put each tag on its own line, indented one step more.
        const indent = `${before}  `;
        return `${stripped.slice(0, lineStart)}${tags.map(tag => `${indent}${tag}\n`).join('')}${stripped.slice(lineStart)}`;
    }
    return `${stripped.slice(0, index)}${tags.join('')}${stripped.slice(index)}`;
};

const listFiles = async (dir, prefix = '') => {
    const entries = await readdir(path.join(dir, prefix), {withFileTypes: true});
    const files = [];
    for (const entry of entries) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
            files.push(...(await listFiles(dir, rel)));
        } else if (entry.isFile()) {
            files.push(rel);
        }
    }
    return files;
};

/**
 * The build id of a directory: sha-256 over the sorted paths and the sha-256 of their content.
 * The meta tags of the entry pages are left out, so a stamped and an unstamped build give the same id.
 * @param {string} dir - The build directory.
 * @returns {Promise<string>} 64 hex characters.
 */
export const computeBuildId = async dir => {
    const files = (await listFiles(dir)).filter(isHashed).sort();
    const hash = createHash('sha256');
    for (const rel of files) {
        let body = await readFile(path.join(dir, rel));
        if (ENTRY_PAGES.includes(rel)) body = Buffer.from(stripBuildMeta(body.toString('utf8')), 'utf8');
        hash.update(rel);
        hash.update('\0');
        hash.update(createHash('sha256').update(body).digest('hex'));
        hash.update('\n');
    }
    return hash.digest('hex');
};

/**
 * Compute the build id and write it, with the commit sha, into the entry pages and `version.json`.
 * @param {string} dir - The build directory (with `index.html` at the top).
 * @param {object} options - Options.
 * @param {string} [options.commitId] - The commit sha (kept in `version.json` for older editors).
 * @returns {Promise<string>} The build id.
 */
export const stampBuild = async (dir, {commitId = ''} = {}) => {
    const indexPath = path.join(dir, 'index.html');
    let html;
    try {
        html = await readFile(indexPath, 'utf8');
    } catch (error) {
        throw new Error(`no index.html in ${dir}: ${error.message}`);
    }
    const buildId = await computeBuildId(dir);
    await writeFile(indexPath, injectBuildMeta(html, {commitId, buildId}));
    for (const rel of ENTRY_PAGES.slice(1)) {
        const page = path.join(dir, rel);
        let other;
        try {
            other = await readFile(page, 'utf8');
        } catch (error) {
            if (error.code === 'ENOENT') continue;
            throw error;
        }
        await writeFile(page, injectBuildMeta(other, {commitId, buildId}));
    }
    await writeFile(path.join(dir, 'version.json'), `${JSON.stringify({commitId, buildId})}\n`);
    return buildId;
};

/**
 * Read the command line.
 * @param {string[]} argv - `process.argv`.
 * @returns {{commitId: string, dirs: string[]}} The options.
 */
export const parseArgs = argv => {
    const args = argv.slice(2);
    let commitId = '';
    const dirs = [];
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--commit') {
            if (i + 1 >= args.length) throw new Error('--commit needs a value');
            commitId = args[++i];
        } else {
            dirs.push(args[i]);
        }
    }
    if (dirs.length === 0) throw new Error('usage: node scripts/build-id.mjs --commit <sha> <directory>...');
    return {commitId, dirs};
};

const main = async argv => {
    const {commitId, dirs} = parseArgs(argv);
    for (const dir of dirs) {
        const buildId = await stampBuild(dir, {commitId});
        console.log(`${dir} ${buildId}`);
    }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main(process.argv).catch(error => {
        console.error(error.message);
        process.exit(1);
    });
}
