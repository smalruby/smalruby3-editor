import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { checkPackage, findHardCodedZIndex } from './check-z-index.mjs';

describe('findHardCodedZIndex', () => {
    test('finds a z-index of 3 digits or more', () => {
        assert.deepEqual(findHardCodedZIndex('.a {\n    z-index: 9000;\n}\n.b { z-index: 10000 !important; }'), [
            { line: 2, value: '9000' },
            { line: 4, value: '10000' },
        ]);
    });

    test('allows 1 or 2 digits, tokens and keywords', () => {
        assert.deepEqual(
            findHardCodedZIndex(
                '.a { z-index: 1; } .b { z-index: 42; } .c { z-index: $z-index-mobile-bar; } .d { z-index: auto; }',
            ),
            [],
        );
    });

    test('skips comments but keeps the line numbers', () => {
        assert.deepEqual(findHardCodedZIndex('/*\n z-index: 9000\n */\n.a { z-index: 500; }'), [
            { line: 4, value: '500' },
        ]);
    });

    test('finds a negative value', () => {
        assert.deepEqual(findHardCodedZIndex('.a { z-index: -100; }'), [{ line: 1, value: '-100' }]);
    });
});

describe('checkPackage', () => {
    const makePackage = (files) => {
        const root = mkdtempSync(join(tmpdir(), 'check-z-index-'));
        for (const [file, css] of Object.entries(files)) {
            mkdirSync(dirname(join(root, file)), { recursive: true });
            writeFileSync(join(root, file), css);
        }
        return root;
    };

    test('fails on a Smalruby file, not on an upstream file or a token file', async () => {
        const root = makePackage({
            'src/components/mine/mine.css': '.a { z-index: 9000; }',
            'src/components/upstream/upstream.css': '.a { z-index: 510; }',
            'src/css/smalruby-z-index.css': '$z-index-mobile-bar: 9000;\n.probe { z-index: 9000; }',
            'src/components/ok/ok.css': '.a { z-index: $z-index-mobile-bar; }',
        });
        try {
            const isIgnored = async (file) => file.includes('/upstream/');
            assert.deepEqual(await checkPackage(root, isIgnored), [
                { file: 'src/components/mine/mine.css', line: 1, value: '9000' },
            ]);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
