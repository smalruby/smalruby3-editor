// node --test scripts/release-gate-editor.test.mjs
//
// Compares the release gate's reading of CLASS_HOURS with the editor's
// (`packages/scratch-gui/src/lib/class-hours.js`).
//
// This file is kept apart from `release-gate.test.mjs` on purpose: the scheduled run of the
// `release-gate` job in `.github/workflows/ci-cd.yml` runs `release-gate.test.mjs` before it
// deploys, so that file must not depend on the editor's files. This one runs only in
// `npm run test:ci-scripts` (the lint of a PR).
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {DEFAULT_CLASS_HOURS, parseClassHours} from './release-gate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLASS_HOURS_JS = path.join(ROOT, 'packages/scratch-gui/src/lib/class-hours.js');

// `class-hours.js` imports `./url-params.js`, which imports `./settings/ruby-version` without an
// extension: plain node cannot load it (ERR_UNSUPPORTED_DIR_IMPORT). The comparison needs only
// `parseClassHours` and `DEFAULT_CLASS_HOURS`, so that import is replaced with a stub.
const URL_PARAMS_IMPORT = /^\s*import\s*\{\s*parseUrlParams\s*\}\s*from\s*['"]\.\/url-params(?:\.js)?['"];?\s*$/m;
const RELATIVE_IMPORT = /^\s*import\b[^;]*?from\s*['"]\.{1,2}\//m;

/**
 * Load the editor's `class-hours.js` from its source, with `./url-params.js` replaced by a stub.
 * Throws (does not skip) when the source has another relative import, so the comparison never
 * passes without comparing.
 * @param {string} source - The text of `class-hours.js`.
 * @returns {Promise<object>} The module.
 */
export const loadEditorClassHours = async source => {
    const replaced = source.replace(URL_PARAMS_IMPORT, 'const parseUrlParams = () => ({});');
    if (RELATIVE_IMPORT.test(replaced)) {
        throw new Error('class-hours.js has a relative import other than ./url-params.js; ' +
            'update loadEditorClassHours in scripts/release-gate-editor.test.mjs');
    }
    return import(`data:text/javascript;base64,${Buffer.from(replaced).toString('base64')}`);
};

const CASES = ['mon-fri 08:00-17:00', 'sat 9:30-12:00', 'fri-mon 08:00-24:00', ' MON-FRI 08:00-17:00 ',
    '', 'off', 'mon-fri', 'mon-fri 17:00-08:00', 'xyz 08:00-17:00', 'mon-fri 25:00-26:00', 'sun-sat 0:00-23:59'];

test('loadEditorClassHours replaces the url-params import (the form class-hours.js uses)', async () => {
    const source = [
        "import { parseUrlParams } from './url-params.js';",
        "const DEFAULT_CLASS_HOURS = 'mon-fri 08:00-17:00';",
        'const parseClassHours = t => (typeof t === "string" ? {t, p: parseUrlParams()} : null);',
        'export { DEFAULT_CLASS_HOURS, parseClassHours };'
    ].join('\n');
    const m = await loadEditorClassHours(source);
    assert.equal(m.DEFAULT_CLASS_HOURS, 'mon-fri 08:00-17:00');
    assert.deepEqual(m.parseClassHours('x'), {t: 'x', p: {}});
});

test('loadEditorClassHours fails loudly on another relative import', async () => {
    const source = "import log from './log.js';\nexport const x = 1;";
    await assert.rejects(loadEditorClassHours(source), /relative import other than/);
});

test('parseClassHours gives the same result as the editor (class-hours.js)', {
    skip: existsSync(CLASS_HOURS_JS) ? false : 'class-hours.js is not on this branch yet'
}, async () => {
    const editor = await loadEditorClassHours(readFileSync(CLASS_HOURS_JS, 'utf8'));
    assert.equal(editor.DEFAULT_CLASS_HOURS, DEFAULT_CLASS_HOURS);
    for (const v of CASES) {
        assert.deepEqual(parseClassHours(v), editor.parseClassHours(v), v);
    }
});
