// The parts of the Japanese mode in src/lib do not depend on src/containers (#2827)
//
// src/lib/dncl/ and src/lib/command-list/ are the parts that the containers use;
// an import the other way (from src/lib into src/containers) ties a part to the
// editor and makes a cycle easy to make.
import fs from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '../../../../src');

// `import x from '...'`, `import '...'`, `import('...')` and `require('...')`
const IMPORT_FROM_CONTAINERS = /(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"][^'"]*containers\//;

/**
 * The files under a directory, recursively.
 * @param {string} dir - The directory.
 * @returns {string[]} The paths of the files.
 */
const filesUnder = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? filesUnder(full) : [full];
    });

describe('the parts of the Japanese mode in src/lib', () => {
    test.each(['lib/dncl', 'lib/command-list'])('%s does not import from src/containers', (dir) => {
        const offenders = filesUnder(path.join(SRC, dir))
            .filter((file) => /\.jsx?$/.test(file))
            .filter((file) => IMPORT_FROM_CONTAINERS.test(fs.readFileSync(file, 'utf8')))
            .map((file) => path.relative(SRC, file));
        expect(offenders).toEqual([]);
    });
});
