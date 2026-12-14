// Fail when a Smalruby CSS file hard-codes a z-index of 3 digits or more (#3781).
//
// The order of the layers of the whole page (the global stack) lives in one place:
// src/css/smalruby-z-index.css (Smalruby's layers, on top of upstream's src/css/z-index.css). A layer
// written as a bare number elsewhere drifts out of that order unseen: the Google Picker (#3779) was
// hidden under the phone's modal overlay because the overlay had been lifted to 10000 in one file.
//
// - Checked: the CSS files of src/ that Prettier checks (the whitelist in .prettierignore = the
//   Smalruby files). Upstream files keep their own numbers.
// - Allowed: 1 or 2 digits (the order inside one component), and the token files themselves.
// - The table of layers and the rules are in docs/design-system/tokens.md ("重なり順（z-index）").
//
// CLI (from packages/scratch-gui): node scripts/check-z-index.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The files that define the z-index tokens (they hold the numbers). */
const TOKEN_FILES = ['src/css/smalruby-z-index.css', 'src/css/smalruby-tokens.css'];

/**
 * Hard-coded z-index values of 3 digits or more in a CSS source. Comments are skipped.
 * @param {string} css The CSS source.
 * @returns {{line: number, value: string}[]} The 1-based line and the value of each one.
 */
const findHardCodedZIndex = (css) => {
    // Blank out comments but keep the line breaks, so the line numbers stay right.
    const code = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
    const found = [];
    for (const match of code.matchAll(/z-index\s*:\s*(-?\d{3,})\b/g)) {
        found.push({ line: code.slice(0, match.index).split('\n').length, value: match[1] });
    }
    return found;
};

/**
 * The CSS files under a directory (relative to the package root, with "/").
 * @param {string} root The package root.
 * @param {string} dir The directory to walk, relative to the root.
 * @returns {string[]} The files.
 */
const cssFiles = (root, dir) =>
    readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) return cssFiles(root, path);
        return entry.name.endsWith('.css') ? [path] : [];
    });

/**
 * The hard-coded z-index values in the Smalruby CSS files of a package.
 * @param {string} root The package root.
 * @param {(file: string) => Promise<boolean>} isIgnored Whether Prettier ignores the file (= an upstream file).
 * @returns {Promise<{file: string, line: number, value: string}[]>} The problems.
 */
const checkPackage = async (root, isIgnored) => {
    const problems = [];
    for (const file of cssFiles(root, 'src').sort()) {
        if (TOKEN_FILES.includes(file) || (await isIgnored(file))) continue;
        for (const found of findHardCodedZIndex(readFileSync(join(root, file), 'utf8'))) {
            problems.push({ file, ...found });
        }
    }
    return problems;
};

const main = async () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const prettier = await import('prettier');
    const ignorePath = join(root, '.prettierignore');
    const isIgnored = async (file) => (await prettier.getFileInfo(join(root, file), { ignorePath })).ignored;
    const problems = await checkPackage(root, isIgnored);
    if (!problems.length) return 0;
    console.error('z-index を数で直書きしています（3 桁以上はトークンで書く）:');
    for (const { file, line, value } of problems) {
        console.error(`  ${relative(process.cwd(), join(root, file))}:${line}  z-index: ${value}`);
    }
    console.error(
        'src/css/smalruby-z-index.css に意味の名前のトークンを足して使ってください。層の表は docs/design-system/tokens.md の「重なり順（z-index）」。',
    );
    return 1;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = await main();
}

export { TOKEN_FILES, checkPackage, findHardCodedZIndex };
