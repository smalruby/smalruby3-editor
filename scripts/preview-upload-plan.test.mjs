import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';

import {MULTIPART_CHUNKSIZE, MULTIPART_THRESHOLD, etagOf, planUpload, uploadFingerprint} from './preview-upload-plan.mjs';

const md5 = buffer => createHash('md5').update(buffer).digest();

test('etagOf is the MD5 of a file uploaded in one part', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'upload-plan-'));
    try {
        await writeFile(path.join(dir, 'a.txt'), 'hello');
        assert.equal(await etagOf(path.join(dir, 'a.txt')), md5('hello').toString('hex'));
    } finally {
        await rm(dir, {recursive: true, force: true});
    }
});

test('etagOf is the multipart ETag at the multipart threshold and above', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'upload-plan-'));
    try {
        const body = Buffer.alloc(MULTIPART_THRESHOLD + 5, 7);
        await writeFile(path.join(dir, 'big.js'), body);
        const expected = md5(
            Buffer.concat([md5(body.subarray(0, MULTIPART_CHUNKSIZE)), md5(body.subarray(MULTIPART_CHUNKSIZE))]),
        );
        assert.equal(await etagOf(path.join(dir, 'big.js')), `${expected.toString('hex')}-2`);
    } finally {
        await rm(dir, {recursive: true, force: true});
    }
});

test('planUpload uploads only new and changed files', () => {
    const fingerprint = uploadFingerprint();
    const plan = planUpload({
        localEtags: {'index.html': 'new', 'gui.js': 'same', 'chunks/1.0123abcd.js': 'c1'},
        objects: [
            {Key: 'slug/index.html', ETag: '"old"'},
            {Key: 'slug/gui.js', ETag: '"same"'},
            {Key: 'other/chunks/1.0123abcd.js', ETag: '"c1"'},
        ],
        prefix: 'slug/',
        history: {fingerprint},
        fingerprint,
    });
    assert.deepEqual(plan, {upload: ['chunks/1.0123abcd.js', 'index.html'], unchanged: 1, all: false});
});

test('planUpload uploads every file when the upload rules changed (or there is no history)', () => {
    const plan = planUpload({
        localEtags: {'a.js': 'x'},
        objects: [{Key: 'a.js', ETag: '"x"'}],
        history: {fingerprint: ''},
        fingerprint: uploadFingerprint(),
    });
    assert.deepEqual(plan, {upload: ['a.js'], unchanged: 0, all: true});
});

test('uploadFingerprint is stable', () => {
    assert.equal(uploadFingerprint(), uploadFingerprint());
    assert.match(uploadFingerprint(), /^[0-9a-f]{16}$/);
});
