import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';

import {
    HISTORY_FILE,
    RETENTION_DAYS,
    isRetained,
    nextHistory,
    parseHistory,
    listLocalFiles,
    planPrune,
    toDeleteBatches,
    writeDeleteBatches,
} from './prune-old-assets.mjs';

const NOW = Date.parse('2026-11-27T04:00:00Z');
const daysAgo = days => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString();

test('isRetained keeps hashed names and versioned Monaco files', () => {
    assert.equal(isRetained('gui.6edcb0b762080afd68f0.js'), true);
    assert.equal(isRetained('gui.6edcb0b762080afd68f0.js.br'), true);
    assert.equal(isRetained('chunks/31.0123abcd.js'), true);
    assert.equal(isRetained('manifest.0123456789abcdef.json'), true);
    assert.equal(isRetained('static/assets/smalrubot-s1.0123456789.png'), true);
    assert.equal(isRetained('static/monaco/0.52.2/vs/loader.js'), true);
    assert.equal(isRetained('index.html'), false);
    assert.equal(isRetained('gui.js'), false);
    assert.equal(isRetained('static/monaco/vs/loader.js'), false);
    assert.equal(isRetained('static/favicon.ico'), false);
});

test('planPrune keeps what the new build has', () => {
    const plan = planPrune({
        objects: [{Key: 'index.html', LastModified: daysAgo(100)}],
        localFiles: new Set(['index.html']),
        now: NOW,
    });
    assert.deepEqual(plan.delete, []);
});

test('planPrune removes stale plain files at once', () => {
    const plan = planPrune({
        objects: [{Key: 'old-page.html', LastModified: daysAgo(0)}],
        localFiles: new Set(['index.html']),
        now: NOW,
    });
    assert.deepEqual(plan.delete, ['old-page.html']);
});

test('planPrune keeps hashed files of an old build until the retention passes', () => {
    const plan = planPrune({
        objects: [
            {Key: 'chunks/31.aaaaaaaa.js', LastModified: daysAgo(RETENTION_DAYS - 1)},
            {Key: 'chunks/31.bbbbbbbb.js', LastModified: daysAgo(RETENTION_DAYS + 1)},
            {Key: 'static/monaco/0.50.0/vs/loader.js', LastModified: daysAgo(3)},
        ],
        localFiles: new Set(),
        now: NOW,
    });
    assert.deepEqual(plan.delete, ['chunks/31.bbbbbbbb.js']);
    assert.deepEqual(plan.retained, ['chunks/31.aaaaaaaa.js', 'static/monaco/0.50.0/vs/loader.js']);
});

test('planPrune keeps the build just replaced after a long break without deploys', () => {
    const plan = planPrune({
        objects: [
            // The previous deploy was 30 days ago (its files went up over a few minutes).
            {Key: 'gui.aaaaaaaa.js', LastModified: daysAgo(30)},
            {Key: 'chunks/31.aaaaaaaa.js', LastModified: daysAgo(30.003)},
            // A build before it.
            {Key: 'gui.bbbbbbbb.js', LastModified: daysAgo(45)},
            {Key: 'old-page.html', LastModified: daysAgo(30)},
        ],
        localFiles: new Set(),
        now: NOW,
    });
    assert.deepEqual(plan.retained, ['gui.aaaaaaaa.js', 'chunks/31.aaaaaaaa.js']);
    assert.deepEqual(plan.delete, ['gui.bbbbbbbb.js', 'old-page.html']);
});

test('planPrune refuses a retention that is not a number of days', () => {
    for (const retentionDays of [NaN, -1, Infinity]) {
        assert.throws(() => planPrune({objects: [], localFiles: new Set(), now: NOW, retentionDays}));
    }
});

test('planPrune works under a prefix and skips excluded prefixes and names', () => {
    const plan = planPrune({
        objects: [
            {Key: 'slug/index.html', LastModified: daysAgo(1)},
            {Key: 'slug/old.html', LastModified: daysAgo(1)},
            {Key: 'slug/admin/index.html', LastModified: daysAgo(1)},
            {Key: 'slug/.DS_Store', LastModified: daysAgo(1)},
            {Key: 'slug/sub/CNAME', LastModified: daysAgo(1)},
            {Key: 'other/old.html', LastModified: daysAgo(1)},
        ],
        localFiles: new Set(['index.html']),
        prefix: 'slug/',
        excludePrefixes: ['admin/'],
        now: NOW,
    });
    assert.deepEqual(plan.delete, ['slug/old.html']);
});

test('planPrune treats an unreadable date as new (never deletes by mistake)', () => {
    const plan = planPrune({
        objects: [{Key: 'chunks/1.aaaaaaaa.js', LastModified: 'not a date'}],
        localFiles: new Set(),
        now: NOW,
    });
    assert.deepEqual(plan.delete, []);
});

test('toDeleteBatches splits into delete-objects payloads of up to 1000 keys', () => {
    const keys = Array.from({length: 2001}, (_, i) => `k${i}`);
    const batches = toDeleteBatches(keys);
    assert.deepEqual(
        batches.map(b => b.Objects.length),
        [1000, 1000, 1],
    );
    assert.equal(batches[0].Quiet, true);
    assert.deepEqual(batches[2].Objects[0], {Key: 'k2000'});
});

test('listLocalFiles lists files relative to the directory', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'prune-'));
    try {
        await mkdir(path.join(dir, 'chunks'));
        await writeFile(path.join(dir, 'index.html'), '');
        await writeFile(path.join(dir, 'chunks', '1.aaaaaaaa.js'), '');
        assert.deepEqual([...(await listLocalFiles(dir))].sort(), ['chunks/1.aaaaaaaa.js', 'index.html']);
    } finally {
        await rm(dir, {recursive: true, force: true});
    }
});

test('writeDeleteBatches writes one JSON file per batch', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'prune-'));
    try {
        await writeDeleteBatches(['a', 'b'], dir);
        assert.deepEqual(await readdir(dir), ['delete-0.json']);
        const body = JSON.parse(await readFile(path.join(dir, 'delete-0.json'), 'utf8'));
        assert.deepEqual(body, {Objects: [{Key: 'a'}, {Key: 'b'}], Quiet: true});
    } finally {
        await rm(dir, {recursive: true, force: true});
    }
});

const at = days => NOW - days * 24 * 60 * 60 * 1000;

test('planPrune with a history keeps a file the build just replaced had, even with an old LastModified', () => {
    // The preview uploads only changed files, so chunks/1 kept the LastModified of its first upload
    // (30 days ago) although the build just replaced (2 days ago) still had it.
    const plan = planPrune({
        objects: [
            {Key: 'chunks/1.0123abcd.js', LastModified: daysAgo(30)},
            {Key: 'chunks/2.4567cdef.js', LastModified: daysAgo(30)},
        ],
        localFiles: new Set(['index.html']),
        now: NOW,
        history: {files: {'chunks/1.0123abcd.js': at(2), 'chunks/2.4567cdef.js': at(20)}},
    });
    assert.deepEqual(plan.retained, ['chunks/1.0123abcd.js']);
    assert.deepEqual(plan.delete, ['chunks/2.4567cdef.js']);
});

test('planPrune without a history still reads LastModified alone (production)', () => {
    const plan = planPrune({
        objects: [{Key: 'chunks/1.0123abcd.js', LastModified: daysAgo(30)}, {Key: 'x.89abcdef.js', LastModified: daysAgo(1)}],
        localFiles: new Set(),
        now: NOW,
    });
    assert.deepEqual(plan.delete, ['chunks/1.0123abcd.js']);
});

test('planPrune never removes the deploy history', () => {
    const plan = planPrune({
        objects: [{Key: `slug/${HISTORY_FILE}`, LastModified: daysAgo(100)}],
        localFiles: new Set(['index.html']),
        prefix: 'slug/',
        now: NOW,
        history: {files: {}},
    });
    assert.deepEqual(plan.delete, []);
});

test('parseHistory reads a history and treats anything else as empty', () => {
    assert.deepEqual(parseHistory(''), {schema: 1, fingerprint: '', files: {}});
    assert.deepEqual(parseHistory('{broken'), {schema: 1, fingerprint: '', files: {}});
    assert.deepEqual(parseHistory('{"schema":2,"files":{}}'), {schema: 1, fingerprint: '', files: {}});
    assert.deepEqual(parseHistory('{"schema":1,"fingerprint":"ab","files":{"a.js":5,"b.js":"x"}}'), {
        schema: 1,
        fingerprint: 'ab',
        files: {'a.js': 5},
    });
});

test('nextHistory marks the new build as seen now and keeps what the prune may still keep', () => {
    const next = nextHistory({
        history: {
            files: {
                'index.html': at(2),
                'chunks/prev.0123abcd.js': at(2),
                'chunks/recent.4567cdef.js': at(10),
                'chunks/old.89abcdef.js': at(20),
            },
        },
        localFiles: new Set(['index.html', 'chunks/new.fedcba98.js', '.DS_Store']),
        now: NOW,
        fingerprint: 'fp',
    });
    assert.deepEqual(next, {
        schema: 1,
        fingerprint: 'fp',
        files: {
            'chunks/prev.0123abcd.js': at(2),
            'chunks/recent.4567cdef.js': at(10),
            'chunks/new.fedcba98.js': NOW,
            'index.html': NOW,
        },
    });
});

test('nextHistory keeps the build just replaced after a long break without deploys', () => {
    const next = nextHistory({
        history: {files: {'chunks/prev.0123abcd.js': at(40), 'chunks/older.4567cdef.js': at(60)}},
        localFiles: new Set(['index.html']),
        now: NOW,
    });
    assert.deepEqual(Object.keys(next.files).sort(), ['chunks/prev.0123abcd.js', 'index.html']);
});
