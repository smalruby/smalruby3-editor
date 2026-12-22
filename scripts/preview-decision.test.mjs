import assert from 'node:assert/strict';
import {test} from 'node:test';

import {PR_FILES_LIMIT, isNonBuildPath, previewDecision} from './preview-decision.mjs';

test('the [skip preview] mark skips any run', () => {
    assert.deepEqual(previewDecision({event: 'push', message: 'fix: a\n\n[skip preview]'}), {
        deploy: false,
        reason: 'skip-mark',
    });
    assert.equal(previewDecision({event: 'pull_request', message: 'x\n  [Skip Preview]  ', files: ['packages/a.js']}).deploy, false);
});

test('a message that only mentions the mark in a sentence deploys', () => {
    const message = 'ci: honor [skip preview]\n\n- workers push with [skip preview]; verify builds it';
    assert.equal(previewDecision({event: 'push', message}).deploy, true);
    assert.equal(previewDecision({event: 'pull_request', message, files: ['packages/a.js']}).reason, 'build-change');
});

test('pushes and manual runs deploy', () => {
    assert.deepEqual(previewDecision({event: 'push', message: 'feat: x'}), {deploy: true, reason: 'push'});
    assert.deepEqual(previewDecision({event: 'workflow_dispatch'}), {deploy: true, reason: 'manual'});
    assert.deepEqual(previewDecision({event: 'workflow_dispatch', message: '[skip preview]'}), {
        deploy: true,
        reason: 'manual',
    });
});

test('a pull request that only changes tests, docs and other workflows skips the preview', () => {
    const files = [
        'packages/scratch-gui/test/unit/lib/a.test.js',
        'packages/scratch-vm/test/unit/b.js',
        'scripts/check-rule-paths.mjs',
        '.github/workflows/ci-infra.yml',
        'packages/scratch-gui/README.md',
        'packages/scratch-gui/eslint.config.mjs',
        '.devcontainer/proxy/allowlist.txt',
    ];
    assert.deepEqual(previewDecision({event: 'pull_request', files}), {deploy: false, reason: 'no-build-change'});
});

test('a pull request that changes the build deploys the preview', () => {
    const decision = previewDecision({
        event: 'pull_request',
        files: ['packages/scratch-gui/test/a.test.js', 'packages/scratch-gui/src/lib/a.js'],
    });
    assert.deepEqual(decision, {deploy: true, reason: 'build-change', file: 'packages/scratch-gui/src/lib/a.js'});
});

test('files the build reads, the preview job and unknown paths count as build changes', () => {
    for (const rel of [
        'package-lock.json',
        'package.json',
        '.nvmrc',
        'assignments/src/pages/site.json',
        'assignments/README.md',
        'school/index.html',
        'guide/teacher.md',
        'packages/scratch-gui/static/a.md',
        'packages/scratch-gui/webpack.config.js',
        '.github/workflows/ci-cd.yml',
        '.github/actions/install-dependencies/action.yml',
        'scripts/cache-policy.mjs',
        'scripts/preview-decision.mjs',
        'some-new-folder/file.txt',
    ]) {
        assert.equal(isNonBuildPath(rel), false, rel);
    }
});

test('an unknown or cut list of files deploys the preview', () => {
    assert.equal(previewDecision({event: 'pull_request', files: null}).reason, 'files-unknown');
    assert.equal(previewDecision({event: 'pull_request', files: []}).reason, 'files-unknown');
    const many = Array.from({length: PR_FILES_LIMIT}, (_, i) => `docs/${i}.md`);
    assert.equal(previewDecision({event: 'pull_request', files: many}).reason, 'files-unknown');
});
