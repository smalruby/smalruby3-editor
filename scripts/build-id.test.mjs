import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';

import {
    BUILD_ID_META,
    COMMIT_ID_META,
    computeBuildId,
    injectBuildMeta,
    isHashed,
    parseArgs,
    stampBuild,
    stripBuildMeta,
} from './build-id.mjs';

const INDEX = '<!DOCTYPE html>\n<html>\n  <head>\n    <title>Smalruby</title>\n  </head>\n  <body></body>\n</html>\n';

const makeBuild = async (files) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'build-id-'));
    for (const [rel, body] of Object.entries(files)) {
        const file = path.join(dir, rel);
        await mkdir(path.dirname(file), {recursive: true});
        await writeFile(file, body);
    }
    return dir;
};

const SAMPLE = {
    'index.html': INDEX,
    'gui.0123456789abcdef.js': 'console.log("gui");',
    'chunks/a.js': 'console.log("a");',
    'static/favicon.ico': Buffer.from([0, 1, 2, 3]),
};

test('isHashed leaves out the files written after the build or by this script', () => {
    assert.equal(isHashed('index.html'), true);
    assert.equal(isHashed('gui.0123456789abcdef.js'), true);
    assert.equal(isHashed('chunks/a.js'), true);
    assert.equal(isHashed('version.json'), false);
    assert.equal(isHashed('gui.0123456789abcdef.js.br'), false);
    assert.equal(isHashed('gui.0123456789abcdef.js.gz'), false);
    assert.equal(isHashed('static/version.json'), true);
});

test('injectBuildMeta adds the commit and build id before </head>, and stripBuildMeta removes them', () => {
    const html = injectBuildMeta(INDEX, {commitId: 'abc1234', buildId: 'f00d'});
    assert.match(html, new RegExp(`<meta name="${COMMIT_ID_META}" content="abc1234">`));
    assert.match(html, new RegExp(`<meta name="${BUILD_ID_META}" content="f00d">`));
    assert.ok(html.indexOf(BUILD_ID_META) < html.indexOf('</head>'));
    assert.equal(stripBuildMeta(html), INDEX);
});

test('injectBuildMeta replaces earlier values instead of adding them twice', () => {
    const once = injectBuildMeta(INDEX, {commitId: 'old', buildId: 'old-id'});
    const twice = injectBuildMeta(once, {commitId: 'new', buildId: 'new-id'});
    assert.equal(twice.split(BUILD_ID_META).length, 2);
    assert.equal(twice, injectBuildMeta(INDEX, {commitId: 'new', buildId: 'new-id'}));
});

test('injectBuildMeta leaves out the commit meta when there is no commit', () => {
    const html = injectBuildMeta(INDEX, {commitId: '', buildId: 'f00d'});
    assert.doesNotMatch(html, new RegExp(COMMIT_ID_META));
    assert.match(html, new RegExp(BUILD_ID_META));
});

test('injectBuildMeta escapes the values', () => {
    const html = injectBuildMeta(INDEX, {commitId: '"><script>', buildId: 'f00d'});
    assert.doesNotMatch(html, /"><script>/);
});

test('computeBuildId is the same for the same content, whatever the commit', async () => {
    const a = await makeBuild(SAMPLE);
    const b = await makeBuild(SAMPLE);
    try {
        await stampBuild(a, {commitId: '1111111111111111111111111111111111111111'});
        assert.equal(await computeBuildId(a), await computeBuildId(b));
    } finally {
        await rm(a, {recursive: true, force: true});
        await rm(b, {recursive: true, force: true});
    }
});

test('computeBuildId ignores version.json and the pre-compressed files', async () => {
    const a = await makeBuild(SAMPLE);
    const b = await makeBuild({
        ...SAMPLE,
        'version.json': '{"commitId":"x"}',
        'gui.0123456789abcdef.js.br': 'br',
        'gui.0123456789abcdef.js.gz': 'gz',
    });
    try {
        assert.equal(await computeBuildId(a), await computeBuildId(b));
    } finally {
        await rm(a, {recursive: true, force: true});
        await rm(b, {recursive: true, force: true});
    }
});

test('computeBuildId changes when a file of the editor changes, is added or is renamed', async () => {
    const base = await makeBuild(SAMPLE);
    const changed = await makeBuild({...SAMPLE, 'chunks/a.js': 'console.log("A");'});
    const added = await makeBuild({...SAMPLE, 'chunks/b.js': ''});
    const {'chunks/a.js': aBody, ...rest} = SAMPLE;
    const renamed = await makeBuild({...rest, 'chunks/c.js': aBody});
    try {
        const id = await computeBuildId(base);
        assert.match(id, /^[0-9a-f]{64}$/);
        assert.notEqual(await computeBuildId(changed), id);
        assert.notEqual(await computeBuildId(added), id);
        assert.notEqual(await computeBuildId(renamed), id);
    } finally {
        for (const dir of [base, changed, added, renamed]) await rm(dir, {recursive: true, force: true});
    }
});

test('stampBuild writes version.json with commitId and buildId, and the meta into index.html', async () => {
    const dir = await makeBuild(SAMPLE);
    try {
        const commitId = '0123456789abcdef0123456789abcdef01234567';
        const buildId = await stampBuild(dir, {commitId});
        assert.equal(buildId, await computeBuildId(dir));
        const version = JSON.parse(await readFile(path.join(dir, 'version.json'), 'utf8'));
        assert.deepEqual(version, {commitId, buildId});
        const html = await readFile(path.join(dir, 'index.html'), 'utf8');
        assert.match(html, new RegExp(`<meta name="${BUILD_ID_META}" content="${buildId}">`));
        assert.match(html, new RegExp(`<meta name="${COMMIT_ID_META}" content="${commitId}">`));
        // Running it again gives the same result (CI may stamp build/ and dist/ more than once).
        assert.equal(await stampBuild(dir, {commitId: 'ffffffffffffffffffffffffffffffffffffffff'}), buildId);
    } finally {
        await rm(dir, {recursive: true, force: true});
    }
});

test('stampBuild fails when the directory has no index.html', async () => {
    const dir = await makeBuild({'gui.js': ''});
    try {
        await assert.rejects(stampBuild(dir, {commitId: 'abc'}), /index\.html/);
    } finally {
        await rm(dir, {recursive: true, force: true});
    }
});

test('parseArgs reads --commit and the directories', () => {
    assert.deepEqual(parseArgs(['node', 'build-id.mjs', '--commit', 'abc', 'a', 'b']), {
        commitId: 'abc',
        dirs: ['a', 'b'],
    });
    assert.throws(() => parseArgs(['node', 'build-id.mjs', '--commit', 'abc']), /directory/);
    assert.throws(() => parseArgs(['node', 'build-id.mjs', '--commit']), /--commit/);
});

test('stampBuild writes the meta into the English page (en/index.html) too, and leaves it out of the id', async () => {
    const withEn = {...SAMPLE, 'en/index.html': INDEX};
    const dir = await makeBuild(withEn);
    const fresh = await makeBuild(withEn);
    try {
        const buildId = await stampBuild(dir, {commitId: 'abc1234'});
        const html = await readFile(path.join(dir, 'en/index.html'), 'utf8');
        assert.match(html, new RegExp(`<meta name="${BUILD_ID_META}" content="${buildId}">`));
        assert.match(html, new RegExp(`<meta name="${COMMIT_ID_META}" content="abc1234">`));
        // The meta of the English page do not change the id: stamped and fresh give the same one.
        assert.equal(await computeBuildId(dir), await computeBuildId(fresh));
    } finally {
        await rm(dir, {recursive: true, force: true});
        await rm(fresh, {recursive: true, force: true});
    }
});
